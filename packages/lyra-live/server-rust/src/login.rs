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
use http_body_util::{BodyExt, Limited};
use serde_json::json;

use crate::host::RequestInfo;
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
            Self::RealIpHeader => request.header("x-real-ip").filter(|v| !v.is_empty()),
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
    origin: Option<String>,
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
            .field("origin", &self.origin)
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
            origin: None,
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
        self.origin = Some(origin.into());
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
                };
                if let (Some(origin), Some(sent)) = (&self.origin, info.header("origin"))
                    && sent != origin
                {
                    return Ok(plain(
                        StatusCode::FORBIDDEN,
                        &json!({ "error": "bad_origin" }),
                    ));
                }
                if logout {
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
        let json_type = info.header("content-type").is_some_and(|v| {
            v.len() >= 16
                && v[..16].eq_ignore_ascii_case("application/json")
                && !v[16..].starts_with(|c: char| c.is_alphanumeric() || c == '_')
        });
        if !json_type {
            return plain(
                StatusCode::UNSUPPORTED_MEDIA_TYPE,
                &json!({ "error": "json_required" }),
            );
        }
        let text = Limited::new(body, MAX_LOGIN_BODY + 1)
            .collect()
            .await
            .map(|c| c.to_bytes())
            .unwrap_or_default();
        let password = (text.len() <= MAX_LOGIN_BODY)
            .then(|| serde_json::from_slice::<serde_json::Value>(&text).ok())
            .flatten()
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
