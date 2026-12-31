//! Shared-password sign-in in front of a [`LiveServer`]: `GET {base}/health`, `POST {base}/login`
//! and `POST {base}/logout`, everything else handed to the server. A sign-in is limited to 8
//! attempts per address in 15 minutes and 60 failures overall per hour, waits after a wrong
//! password and never says why beyond a fixed code.

use std::fmt;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::extract::{Request, State};
use axum::http::{HeaderValue, Method, StatusCode, header};
use axum::response::Response;
use bytes::Bytes;
use http_body_util::{BodyExt, LengthLimitError, Limited};
use serde_json::json;

use crate::host::{RequestExtensions, RequestInfo};
use crate::http;
use crate::rate_limit::SlidingWindowLimiter;
use crate::server::LiveServer;
use crate::session::PasswordSessions;

const MAX_LOGIN_BODY: usize = 1024;
const MINUTE: Duration = Duration::from_secs(60);
const MAX_ADDRESS_CHARS: usize = 64;

/// Where the client address comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum AddressSource {
    /// The TCP peer.
    #[default]
    Peer,
    /// The `x-real-ip` header a reverse proxy overwrites (falls back to the peer). Use it only
    /// when the port is reachable through that proxy alone.
    RealIpHeader,
}

impl AddressSource {
    /// The request's client address, at most 64 characters, or `unknown`.
    #[must_use]
    pub fn address(self, request: &RequestInfo) -> String {
        let header = match self {
            Self::RealIpHeader => request
                .headers
                .get_all("x-real-ip")
                .iter()
                .filter_map(|v| v.to_str().ok())
                .map(str::trim)
                .rfind(|v| !v.is_empty()),
            Self::Peer => None,
        };
        header
            .map(|v| v.chars().take(MAX_ADDRESS_CHARS).collect())
            .or_else(|| request.peer.map(|p| p.ip().to_string()))
            .unwrap_or_else(|| "unknown".to_owned())
    }
}

/// A sign-in event worth logging; never carries the password or the address.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LoginEvent {
    /// A wrong password.
    Failed,
}

type LoginLog = Arc<dyn Fn(LoginEvent) + Send + Sync>;

/// The sign-in routes. Cheap to clone.
#[derive(Clone)]
pub struct PasswordLogin {
    sessions: Arc<PasswordSessions>,
    base_path: String,
    allowed_origins: Option<Vec<String>>,
    address: AddressSource,
    failure_delay: Duration,
    per_address: Arc<SlidingWindowLimiter>,
    failures: Arc<SlidingWindowLimiter>,
    log: LoginLog,
}

impl fmt::Debug for PasswordLogin {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("PasswordLogin")
            .field("base_path", &self.base_path)
            .field("allowed_origins", &self.allowed_origins)
            .finish_non_exhaustive()
    }
}

fn plain(status: StatusCode, body: &serde_json::Value) -> Response {
    http::json(status, body)
}

impl PasswordLogin {
    /// Sign-in routes under `base_path` (for example `/live-api`) for `sessions`.
    #[must_use]
    pub fn new(sessions: Arc<PasswordSessions>, base_path: &str) -> Self {
        Self {
            sessions,
            base_path: base_path.trim_end_matches('/').to_owned(),
            allowed_origins: None,
            address: AddressSource::Peer,
            failure_delay: Duration::from_millis(400),
            per_address: Arc::new(SlidingWindowLimiter::new(8, 15 * MINUTE)),
            failures: Arc::new(SlidingWindowLimiter::new(60, 60 * MINUTE)),
            log: Arc::new(|_| {}),
        }
    }

    /// Refuses a sign-in or sign-out whose `Origin` header is present and differs (403 `bad_origin`).
    #[must_use]
    pub fn origin(mut self, origin: impl Into<String>) -> Self {
        self.allowed_origins = Some(vec![origin.into()]);
        self
    }

    /// Refuses a sign-in or sign-out whose `Origin` header is present and not listed (403 `bad_origin`).
    #[must_use]
    pub fn allowed_origins(mut self, origins: Vec<String>) -> Self {
        self.allowed_origins = Some(origins);
        self
    }

    /// Where client addresses come from.
    #[must_use]
    pub fn address_source(mut self, source: AddressSource) -> Self {
        self.address = source;
        self
    }

    /// The wait after a wrong password; default 400 ms.
    #[must_use]
    pub fn failure_delay(mut self, delay: Duration) -> Self {
        self.failure_delay = delay;
        self
    }

    /// Receives sign-in events for logging.
    #[must_use]
    pub fn on_event(mut self, log: impl Fn(LoginEvent) + Send + Sync + 'static) -> Self {
        self.log = Arc::new(log);
        self
    }

    /// One router: these routes first, then `server` for everything else.
    pub fn router(self, server: LiveServer) -> axum::Router {
        axum::Router::new()
            .fallback(dispatch)
            .with_state((self, server))
    }

    /// Answers a sign-in route, or hands the request back.
    ///
    /// # Errors
    ///
    /// The untouched request when it is not a sign-in route.
    pub async fn handle(
        &self,
        request: Request,
        peer: Option<SocketAddr>,
    ) -> Result<Response, Box<Request>> {
        let path = request.uri().path();
        let Some(route) = path.strip_prefix(self.base_path.as_str()) else {
            return Err(Box::new(request));
        };
        let method = request.method().clone();
        match (route, method) {
            ("/health", Method::GET) => Ok(plain(StatusCode::OK, &json!({ "status": "ok" }))),
            ("/login" | "/logout", Method::POST) => {
                let logout = route == "/logout";
                let (parts, body) = request.into_parts();
                let info = RequestInfo {
                    method: parts.method,
                    uri: parts.uri,
                    headers: parts.headers,
                    peer,
                    extensions: RequestExtensions::from(parts.extensions),
                };
                if let Some(allowed) = &self.allowed_origins
                    && !http::origin_allowed(&info.headers, allowed)
                {
                    return Ok(plain(
                        StatusCode::FORBIDDEN,
                        &json!({ "error": "bad_origin" }),
                    ));
                }
                if logout {
                    if !http::is_json(&info.headers) && info.header("x-lyra-live") != Some("1") {
                        return Ok(plain(
                            StatusCode::FORBIDDEN,
                            &json!({ "error": "forbidden" }),
                        ));
                    }
                    return Ok(with_cookie(
                        plain(StatusCode::OK, &json!({ "ok": true })),
                        &self.sessions.cleared_cookie(),
                    ));
                }
                Ok(self.login(&info, body).await)
            }
            _ => Err(Box::new(request)),
        }
    }

    async fn login(&self, info: &RequestInfo, body: Body) -> Response {
        let address = format!("chat:{}", self.address.address(info));
        if !self.failures.allows("all") || !self.per_address.take(&address) {
            let wait = self
                .per_address
                .retry_after(&address)
                .max(self.failures.retry_after("all"))
                .max(Duration::from_secs(1));
            let mut response = plain(
                StatusCode::TOO_MANY_REQUESTS,
                &json!({ "error": "too_many_attempts" }),
            );
            if let Ok(value) = HeaderValue::from_str(&wait.as_millis().div_ceil(1000).to_string()) {
                response.headers_mut().insert(header::RETRY_AFTER, value);
            }
            return response;
        }
        if !http::is_json(&info.headers) {
            return plain(
                StatusCode::UNSUPPORTED_MEDIA_TYPE,
                &json!({ "error": "json_required" }),
            );
        }
        let declared = info
            .headers
            .get(header::CONTENT_LENGTH)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<u64>().ok());
        if declared.is_some_and(|n| n > MAX_LOGIN_BODY as u64) {
            return plain(
                StatusCode::PAYLOAD_TOO_LARGE,
                &json!({ "error": "too_large" }),
            );
        }
        let text = match Limited::new(body, MAX_LOGIN_BODY).collect().await {
            Ok(collected) => collected.to_bytes(),
            Err(error) if error.is::<LengthLimitError>() => {
                return plain(
                    StatusCode::PAYLOAD_TOO_LARGE,
                    &json!({ "error": "too_large" }),
                );
            }
            Err(_) => Bytes::new(),
        };
        let password = serde_json::from_slice::<serde_json::Value>(&text)
            .ok()
            .and_then(|v| {
                v.get("password")
                    .and_then(|p| p.as_str())
                    .map(str::to_owned)
            });
        if !password.is_some_and(|p| self.sessions.password_matches(&p)) {
            let _ = self.failures.take("all");
            (self.log)(LoginEvent::Failed);
            tokio::time::sleep(self.failure_delay).await;
            return plain(
                StatusCode::UNAUTHORIZED,
                &json!({ "error": "wrong_password" }),
            );
        }
        self.per_address.reset(&address);
        let token = self.sessions.issue();
        with_cookie(
            plain(StatusCode::OK, &json!({ "ok": true })),
            &self.sessions.cookie(&token),
        )
    }
}

fn with_cookie(mut response: Response, cookie: &str) -> Response {
    if let Ok(value) = HeaderValue::from_str(cookie) {
        response.headers_mut().insert(header::SET_COOKIE, value);
    }
    response
}

async fn dispatch(
    State((login, server)): State<(PasswordLogin, LiveServer)>,
    request: Request,
) -> Response {
    let peer = crate::server::peer_of(&request);
    match login.handle(request, peer).await {
        Ok(response) => response,
        Err(request) => server.handle(*request, peer).await,
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicUsize, Ordering};

    use axum::http::{HeaderMap, HeaderName, Uri};

    use super::*;

    fn test_sessions() -> Arc<PasswordSessions> {
        Arc::new(
            PasswordSessions::new(
                "correct horse",
                &"s".repeat(32),
                "lyra-live",
                "/api/live",
                Duration::from_secs(3600),
            )
            .unwrap(),
        )
    }

    fn test_login() -> PasswordLogin {
        PasswordLogin::new(test_sessions(), "/api/live/").failure_delay(Duration::ZERO)
    }

    fn req(method: Method, path: &str, headers: &[(&str, &str)], body: impl Into<Body>) -> Request {
        let mut builder = Request::builder().method(method).uri(path);
        for (name, value) in headers {
            builder = builder.header(*name, *value);
        }
        builder.body(body.into()).unwrap()
    }

    async fn json_body(response: Response) -> serde_json::Value {
        let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .unwrap();
        serde_json::from_slice(&bytes).unwrap()
    }

    #[tokio::test]
    async fn health_and_unmatched_routes() {
        let login = test_login();
        let health = login
            .handle(
                req(Method::GET, "/api/live/health", &[], Body::empty()),
                None,
            )
            .await
            .expect("health is handled");
        assert_eq!(health.status(), StatusCode::OK);
        assert_eq!(json_body(health).await, json!({ "status": "ok" }));

        for (method, path) in [
            (Method::GET, "/api/live/config"),
            (Method::GET, "/api/live/login"),
            (Method::POST, "/other/login"),
        ] {
            assert!(
                login
                    .handle(req(method, path, &[], Body::empty()), None)
                    .await
                    .is_err(),
                "{path} must pass through"
            );
        }
    }

    #[tokio::test]
    async fn login_sets_verified_cookie_and_logout_clears_it() {
        let sessions = test_sessions();
        let login =
            PasswordLogin::new(Arc::clone(&sessions), "/api/live").failure_delay(Duration::ZERO);
        let peer: SocketAddr = "192.0.2.10:1234".parse().unwrap();

        let ok = login
            .handle(
                req(
                    Method::POST,
                    "/api/live/login",
                    &[("content-type", " application/json ; charset=utf-8")],
                    r#"{"password":"correct horse"}"#,
                ),
                Some(peer),
            )
            .await
            .unwrap();
        assert_eq!(ok.status(), StatusCode::OK);
        let cookie = ok.headers()[header::SET_COOKIE]
            .to_str()
            .unwrap()
            .to_owned();
        assert!(cookie.contains("Path=/api/live; HttpOnly; SameSite=Strict; Max-Age=3600; Secure"));
        let token = cookie
            .split(';')
            .next()
            .unwrap()
            .strip_prefix("lyra-live=")
            .unwrap();
        assert!(sessions.verify(token).is_some());
        assert_eq!(json_body(ok).await, json!({ "ok": true }));

        // Plain form-POST logout without JSON or x-lyra-live is refused (CSRF guard).
        let bare_logout = login
            .handle(
                req(
                    Method::POST,
                    "/api/live/logout",
                    &[("content-type", "application/x-www-form-urlencoded")],
                    "",
                ),
                Some(peer),
            )
            .await
            .unwrap();
        assert_eq!(bare_logout.status(), StatusCode::FORBIDDEN);

        // Logout succeeds with either x-lyra-live: 1 or application/json.
        for headers in [
            vec![("x-lyra-live", "1")],
            vec![("content-type", "application/json")],
        ] {
            let out = login
                .handle(
                    req(Method::POST, "/api/live/logout", &headers, Body::empty()),
                    Some(peer),
                )
                .await
                .unwrap();
            assert_eq!(out.status(), StatusCode::OK);
            let cleared = out.headers()[header::SET_COOKIE].to_str().unwrap();
            assert!(
                cleared
                    .contains("lyra-live=; Path=/api/live; HttpOnly; SameSite=Strict; Max-Age=0")
            );
        }
    }

    #[tokio::test]
    async fn content_type_and_oversized_body_validation() {
        let failures = Arc::new(AtomicUsize::new(0));
        let counter = Arc::clone(&failures);
        let login = test_login().on_event(move |_| {
            counter.fetch_add(1, Ordering::SeqCst);
        });
        let peer: SocketAddr = "192.0.2.11:1".parse().unwrap();

        for bad_ct in [
            "text/plain",
            "application/json-patch+json",
            "application/json+evil",
        ] {
            let resp = login
                .handle(
                    req(
                        Method::POST,
                        "/api/live/login",
                        &[("content-type", bad_ct)],
                        r#"{"password":"correct horse"}"#,
                    ),
                    Some(peer),
                )
                .await
                .unwrap();
            assert_eq!(
                resp.status(),
                StatusCode::UNSUPPORTED_MEDIA_TYPE,
                "{bad_ct}"
            );
            assert_eq!(json_body(resp).await, json!({ "error": "json_required" }));
        }

        // Oversized body returns 413 without incrementing global failures.
        let huge = format!(r#"{{"password":"{}"}}"#, "x".repeat(MAX_LOGIN_BODY + 10));
        let streamed_too_big = login
            .handle(
                req(
                    Method::POST,
                    "/api/live/login",
                    &[("content-type", "application/json")],
                    huge,
                ),
                Some("192.0.2.12:1".parse().unwrap()),
            )
            .await
            .unwrap();
        assert_eq!(streamed_too_big.status(), StatusCode::PAYLOAD_TOO_LARGE);

        let declared_too_big = login
            .handle(
                req(
                    Method::POST,
                    "/api/live/login",
                    &[
                        ("content-type", "application/json"),
                        ("content-length", "2048"),
                    ],
                    "{}",
                ),
                Some("192.0.2.13:1".parse().unwrap()),
            )
            .await
            .unwrap();
        assert_eq!(declared_too_big.status(), StatusCode::PAYLOAD_TOO_LARGE);
        assert_eq!(
            failures.load(Ordering::SeqCst),
            0,
            "oversized bodies must not count toward failed-password lockout"
        );
    }

    #[tokio::test]
    async fn origin_validation_fails_closed_on_mismatched_non_ascii_and_duplicate_headers() {
        let login = test_login().allowed_origins(vec![
            "https://app.example".to_owned(),
            "https://admin.example".to_owned(),
        ]);
        for route in ["/api/live/login", "/api/live/logout"] {
            // Listed origin passes origin check.
            let ok = login
                .handle(
                    req(
                        Method::POST,
                        route,
                        &[
                            ("origin", "https://admin.example"),
                            ("content-type", "application/json"),
                        ],
                        r#"{"password":"correct horse"}"#,
                    ),
                    None,
                )
                .await
                .unwrap();
            assert_eq!(ok.status(), StatusCode::OK, "{route}");

            // Unlisted origin is 403.
            let bad = login
                .handle(
                    req(
                        Method::POST,
                        route,
                        &[
                            ("origin", "https://evil.example"),
                            ("content-type", "application/json"),
                        ],
                        r#"{"password":"correct horse"}"#,
                    ),
                    None,
                )
                .await
                .unwrap();
            assert_eq!(bad.status(), StatusCode::FORBIDDEN, "{route} unlisted");
            assert_eq!(json_body(bad).await, json!({ "error": "bad_origin" }));

            // Non-ASCII Origin bytes must fail closed (403), never skip the check.
            let mut non_ascii = req(
                Method::POST,
                route,
                &[("content-type", "application/json")],
                r#"{"password":"correct horse"}"#,
            );
            non_ascii.headers_mut().insert(
                header::ORIGIN,
                HeaderValue::from_bytes(b"https://a\x80.example").unwrap(),
            );
            let resp = login.handle(non_ascii, None).await.unwrap();
            assert_eq!(resp.status(), StatusCode::FORBIDDEN, "{route} non-ASCII");

            // Duplicate Origin headers (even when the first is allowed) must fail closed (403).
            let mut duplicate = req(
                Method::POST,
                route,
                &[("content-type", "application/json")],
                r#"{"password":"correct horse"}"#,
            );
            duplicate.headers_mut().append(
                header::ORIGIN,
                HeaderValue::from_static("https://app.example"),
            );
            duplicate.headers_mut().append(
                header::ORIGIN,
                HeaderValue::from_static("https://evil.example"),
            );
            let resp = login.handle(duplicate, None).await.unwrap();
            assert_eq!(resp.status(), StatusCode::FORBIDDEN, "{route} duplicate");
        }
    }

    #[tokio::test]
    async fn enforces_per_address_and_global_failure_limits_and_resets_on_success() {
        let failed_events = Arc::new(AtomicUsize::new(0));
        let counter = Arc::clone(&failed_events);
        let login = test_login().on_event(move |ev| {
            if ev == LoginEvent::Failed {
                counter.fetch_add(1, Ordering::SeqCst);
            }
        });
        let peer: SocketAddr = "192.0.2.20:1".parse().unwrap();

        // 7 wrong attempts still allow a valid login, which resets the per-address bucket.
        for _ in 0..7 {
            let r = login
                .handle(
                    req(
                        Method::POST,
                        "/api/live/login",
                        &[("content-type", "application/json")],
                        r#"{"password":"wrong password"}"#,
                    ),
                    Some(peer),
                )
                .await
                .unwrap();
            assert_eq!(r.status(), StatusCode::UNAUTHORIZED);
        }
        let ok = login
            .handle(
                req(
                    Method::POST,
                    "/api/live/login",
                    &[("content-type", "application/json")],
                    r#"{"password":"correct horse"}"#,
                ),
                Some(peer),
            )
            .await
            .unwrap();
        assert_eq!(ok.status(), StatusCode::OK);

        // Now 8 failed attempts from the same address exhaust the per-address window; 9th is 429.
        for _ in 0..8 {
            let r = login
                .handle(
                    req(
                        Method::POST,
                        "/api/live/login",
                        &[("content-type", "application/json")],
                        r#"{"password":"wrong"}"#,
                    ),
                    Some(peer),
                )
                .await
                .unwrap();
            assert_eq!(r.status(), StatusCode::UNAUTHORIZED);
        }
        let limited = login
            .handle(
                req(
                    Method::POST,
                    "/api/live/login",
                    &[("content-type", "application/json")],
                    r#"{"password":"correct horse"}"#,
                ),
                Some(peer),
            )
            .await
            .unwrap();
        assert_eq!(limited.status(), StatusCode::TOO_MANY_REQUESTS);
        assert!(limited.headers().contains_key(header::RETRY_AFTER));
        assert_eq!(failed_events.load(Ordering::SeqCst), 15);

        // Global lockout after 60 failures across distinct addresses.
        let global_login = test_login();
        for i in 0..60u16 {
            let addr: SocketAddr = format!("198.51.100.{}:{}", (i / 4) + 1, i + 1)
                .parse()
                .unwrap();
            let r = global_login
                .handle(
                    req(
                        Method::POST,
                        "/api/live/login",
                        &[("content-type", "application/json")],
                        r#"{"password":"nope"}"#,
                    ),
                    Some(addr),
                )
                .await
                .unwrap();
            assert_eq!(r.status(), StatusCode::UNAUTHORIZED);
        }
        let locked = global_login
            .handle(
                req(
                    Method::POST,
                    "/api/live/login",
                    &[("content-type", "application/json")],
                    r#"{"password":"correct horse"}"#,
                ),
                Some("203.0.113.9:9".parse().unwrap()),
            )
            .await
            .unwrap();
        assert_eq!(locked.status(), StatusCode::TOO_MANY_REQUESTS);
    }

    #[test]
    fn address_source_trims_and_picks_last_real_ip_header() {
        let info_with = |values: &[&[u8]], peer: Option<&str>| {
            let mut headers = HeaderMap::new();
            for value in values {
                headers.append(
                    HeaderName::from_static("x-real-ip"),
                    HeaderValue::from_bytes(value).unwrap(),
                );
            }
            RequestInfo {
                method: Method::POST,
                uri: Uri::from_static("/login"),
                headers,
                peer: peer.map(|p| p.parse().unwrap()),
                extensions: RequestExtensions::default(),
            }
        };

        assert_eq!(
            AddressSource::Peer.address(&info_with(&[b"198.51.100.1"], Some("192.0.2.1:99"))),
            "192.0.2.1"
        );
        assert_eq!(
            AddressSource::RealIpHeader
                .address(&info_with(&[b" 198.51.100.2 "], Some("192.0.2.1:99"))),
            "198.51.100.2"
        );
        // Proxy-appended last header wins over spoofed earlier header.
        assert_eq!(
            AddressSource::RealIpHeader.address(&info_with(
                &[b"203.0.113.99", b" 198.51.100.7 "],
                Some("192.0.2.1:99")
            )),
            "198.51.100.7"
        );
        // Blank or non-ASCII headers fall back to peer, or "unknown".
        assert_eq!(
            AddressSource::RealIpHeader
                .address(&info_with(&[b"   ", b"\x80"], Some("192.0.2.1:99"))),
            "192.0.2.1"
        );
        assert_eq!(
            AddressSource::RealIpHeader.address(&info_with(&[], None)),
            "unknown"
        );
        // Values over 64 characters are truncated.
        let long = "a".repeat(100);
        assert_eq!(
            AddressSource::RealIpHeader
                .address(&info_with(&[long.as_bytes()], None))
                .len(),
            64
        );
    }
}
