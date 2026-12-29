//! The guarded fetch behind the keyless open-data tools. Every request goes to an allowlisted
//! HTTPS host with a timeout, no redirects and a byte ceiling checked on `content-length` and again
//! while streaming. A network failure, 429 or 5xx is retried once after 400 ms. Responses are
//! untrusted data, and error messages never include a response body.

use std::fmt;
use std::pin::Pin;
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use bytes::Bytes;
use futures::{Stream, StreamExt, stream};
use tokio::time::Instant;
use tokio_util::sync::CancellationToken;

use crate::connector::BoxFuture;
use crate::types::Json;

const RETRY_DELAY: Duration = Duration::from_millis(400);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);

/// A failure the tools may show the model: fixed wording, never a response body or raw error.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpenDataError(String);

impl OpenDataError {
    /// An error with the given model-facing message.
    #[must_use]
    pub fn new(message: impl Into<String>) -> Self {
        Self(message.into())
    }

    /// The model-facing message.
    #[must_use]
    pub fn message(&self) -> &str {
        &self.0
    }
}

impl fmt::Display for OpenDataError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for OpenDataError {}

/// Why one HTTP attempt produced no usable response.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransportError {
    /// The attempt ran out of time.
    Timeout,
    /// The host could not be reached, or the transfer broke.
    Unreachable,
}

impl fmt::Display for TransportError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Timeout => "timed out",
            Self::Unreachable => "unreachable",
        })
    }
}

impl std::error::Error for TransportError {}

/// A response body, chunk by chunk.
pub type BodyStream = Pin<Box<dyn Stream<Item = Result<Bytes, TransportError>> + Send>>;

/// One HTTP response as the guarded fetch sees it.
pub struct HttpResponse {
    /// The status code.
    pub status: u16,
    /// The declared `content-length`, when there is one.
    pub content_length: Option<u64>,
    /// The body.
    pub body: BodyStream,
}

impl HttpResponse {
    /// A response with a single-chunk body and a matching `content-length`.
    #[must_use]
    pub fn new(status: u16, body: impl Into<Bytes>) -> Self {
        let body: Bytes = body.into();
        Self {
            status,
            content_length: Some(body.len() as u64),
            body: Box::pin(stream::iter([Ok(body)])),
        }
    }
}

impl fmt::Debug for HttpResponse {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("HttpResponse")
            .field("status", &self.status)
            .field("content_length", &self.content_length)
            .finish_non_exhaustive()
    }
}

/// The transport under the guarded fetch: one credential-free GET, redirects not followed. The
/// default sends with `reqwest`; tests inject canned responses.
pub trait HttpGet: Send + Sync + fmt::Debug {
    /// GETs `url` with the given `accept` header. Timeouts and cancellation are applied by the
    /// caller, which drops the future.
    fn get<'a>(
        &'a self,
        url: &'a str,
        accept: &'a str,
    ) -> BoxFuture<'a, Result<HttpResponse, TransportError>>;
}

/// The default transport: a shared `reqwest` client without redirects or cookies.
#[derive(Debug)]
struct ReqwestHttp {
    client: reqwest::Client,
}

impl HttpGet for ReqwestHttp {
    fn get<'a>(
        &'a self,
        url: &'a str,
        accept: &'a str,
    ) -> BoxFuture<'a, Result<HttpResponse, TransportError>> {
        Box::pin(async move {
            let response = self
                .client
                .get(url)
                .header(reqwest::header::ACCEPT, accept)
                .send()
                .await
                .map_err(|error| {
                    if error.is_timeout() {
                        TransportError::Timeout
                    } else {
                        TransportError::Unreachable
                    }
                })?;
            Ok(HttpResponse {
                status: response.status().as_u16(),
                content_length: response.content_length(),
                body: Box::pin(
                    response
                        .bytes_stream()
                        .map(|chunk| chunk.map_err(|_| TransportError::Unreachable)),
                ),
            })
        })
    }
}

fn default_http() -> Option<Arc<dyn HttpGet>> {
    static CLIENT: OnceLock<Option<Arc<dyn HttpGet>>> = OnceLock::new();
    CLIENT
        .get_or_init(|| {
            crate::http_client::build(|builder| {
                builder
                    .connect_timeout(CONNECT_TIMEOUT)
                    .redirect(reqwest::redirect::Policy::none())
                    // The user agent Node's fetch sends, so upstreams see the same client either way.
                    .user_agent("node")
            })
            .ok()
            .map(|client| Arc::new(ReqwestHttp { client }) as Arc<dyn HttpGet>)
        })
        .clone()
}

/// Options for [`safe_json_fetch`] and [`safe_text_fetch`].
#[derive(Debug, Clone)]
pub struct FetchOptions {
    /// Host names (no port) that may be contacted.
    pub allowed_hosts: &'static [&'static str],
    /// Response byte ceiling.
    pub max_bytes: u64,
    /// Per-attempt timeout, covering the body as well.
    pub timeout: Duration,
    /// The caller's cancellation; a cancelled request is never retried.
    pub cancel: CancellationToken,
    /// The transport; `None` uses the shared `reqwest` client.
    pub http: Option<Arc<dyn HttpGet>>,
}

/// The host of `url` when it is an allowed https URL without port or credentials.
pub(crate) fn check_url(url: &str, allowed_hosts: &[&str]) -> Result<String, OpenDataError> {
    let parsed =
        reqwest::Url::parse(url).map_err(|_| OpenDataError::new("The data URL is invalid."))?;
    let host = parsed.host_str().unwrap_or_default().to_owned();
    if parsed.scheme() != "https"
        || parsed.port().is_some()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || !allowed_hosts.contains(&host.as_str())
    {
        return Err(OpenDataError::new(format!("Host not allowed: {host}")));
    }
    Ok(host)
}

/// The statuses a redirect-refusing fetch treats as a network error.
fn is_redirect(status: u16) -> bool {
    matches!(status, 301 | 302 | 303 | 307 | 308)
}

async fn attempt(
    http: &dyn HttpGet,
    url: &str,
    accept: &str,
    deadline: Instant,
    cancel: &CancellationToken,
) -> Result<HttpResponse, TransportError> {
    let response = tokio::select! {
        result = tokio::time::timeout_at(deadline, http.get(url, accept)) => {
            result.map_err(|_| TransportError::Timeout)??
        }
        () = cancel.cancelled() => return Err(TransportError::Unreachable),
    };
    if is_redirect(response.status) {
        return Err(TransportError::Unreachable);
    }
    Ok(response)
}

/// Why a body was not read to its end.
enum ReadError {
    /// Final: another attempt would end the same way.
    Refused(OpenDataError),
    Broken(TransportError),
}

async fn read_bounded(
    mut response: HttpResponse,
    host: &str,
    max_bytes: u64,
    deadline: Instant,
    cancel: &CancellationToken,
) -> Result<String, ReadError> {
    let refused =
        |problem: &str| ReadError::Refused(OpenDataError::new(format!("{host} {problem}")));
    let too_large = || refused("response is too large.");
    if response
        .content_length
        .is_some_and(|declared| declared > max_bytes)
    {
        return Err(too_large());
    }
    if matches!(response.status, 204 | 205) {
        return Err(refused("sent no body."));
    }
    let mut bytes: Vec<u8> = Vec::new();
    loop {
        let chunk = tokio::select! {
            chunk = tokio::time::timeout_at(deadline, response.body.next()) => {
                chunk.map_err(|_| ReadError::Broken(TransportError::Timeout))?
            }
            () = cancel.cancelled() => return Err(refused("request was cancelled.")),
        };
        let Some(chunk) = chunk else { break };
        let chunk = chunk.map_err(ReadError::Broken)?;
        if (bytes.len() + chunk.len()) as u64 > max_bytes {
            return Err(too_large());
        }
        bytes.extend_from_slice(&chunk);
    }
    let text = String::from_utf8_lossy(&bytes);
    Ok(text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned())
}

/// GETs `url` and returns the body text under the same rules as [`safe_json_fetch`]; `accept` is
/// the request's accept header.
///
/// # Errors
///
/// Returns an [`OpenDataError`] for a refused URL, an unreachable or slow host, a non-2xx
/// status, an oversized body or a cancelled request. The message never holds response content.
pub async fn safe_text_fetch(
    url: &str,
    accept: &str,
    options: &FetchOptions,
) -> Result<String, OpenDataError> {
    let host = check_url(url, options.allowed_hosts)?;
    let unreachable = || OpenDataError::new(format!("{host} could not be reached."));
    let http = match &options.http {
        Some(http) => Arc::clone(http),
        None => default_http().ok_or_else(unreachable)?,
    };
    let cancel = &options.cancel;
    for retry in [false, true] {
        if retry {
            tokio::select! {
                () = tokio::time::sleep(RETRY_DELAY) => {}
                () = cancel.cancelled() => {}
            }
        }
        if cancel.is_cancelled() {
            return Err(OpenDataError::new(format!("{host} request was cancelled.")));
        }
        let deadline = Instant::now() + options.timeout;
        let error = match attempt(http.as_ref(), url, accept, deadline, cancel).await {
            Err(error) => error,
            Ok(response) if (200..300).contains(&response.status) => {
                match read_bounded(response, &host, options.max_bytes, deadline, cancel).await {
                    Ok(text) => return Ok(text),
                    Err(ReadError::Refused(error)) => return Err(error),
                    Err(ReadError::Broken(error)) => error,
                }
            }
            // The failed upstream body and socket are released before the wait for the retry.
            Ok(HttpResponse { status, .. }) => {
                if !retry && (status == 429 || status >= 500) {
                    continue;
                }
                return Err(OpenDataError::new(format!(
                    "{host} answered HTTP {status}."
                )));
            }
        };
        if retry || cancel.is_cancelled() {
            let timed_out = error == TransportError::Timeout && !cancel.is_cancelled();
            return Err(if timed_out {
                OpenDataError::new(format!("{host} did not respond in time."))
            } else {
                unreachable()
            });
        }
    }
    Err(unreachable())
}

/// GETs `url` as JSON. Refuses non-https URLs, hosts outside `allowed_hosts`, redirects, bodies
/// over `max_bytes` (declared or streamed) and attempts slower than `timeout`; retries once on a
/// network failure, also one during the transfer, 429 or 5xx.
///
/// # Errors
///
/// Returns an [`OpenDataError`] as [`safe_text_fetch`] does, or when the body is not JSON. The
/// message never holds response content.
pub async fn safe_json_fetch(url: &str, options: &FetchOptions) -> Result<Json, OpenDataError> {
    let text = safe_text_fetch(url, "application/json", options).await?;
    serde_json::from_str(&text).map_err(|_| {
        let host = check_url(url, options.allowed_hosts).unwrap_or_default();
        OpenDataError::new(format!("{host} sent malformed JSON."))
    })
}

#[cfg(test)]
pub(crate) mod test_support {
    use std::sync::Mutex;

    use super::*;

    type Route = Box<dyn Fn(&str) -> Result<HttpResponse, TransportError> + Send + Sync>;

    /// A transport that answers from a closure and records every URL.
    pub(crate) struct FakeHttp {
        pub(crate) calls: Mutex<Vec<String>>,
        route: Route,
    }

    impl fmt::Debug for FakeHttp {
        fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
            f.debug_struct("FakeHttp").finish_non_exhaustive()
        }
    }

    impl FakeHttp {
        pub(crate) fn new(
            route: impl Fn(&str) -> Result<HttpResponse, TransportError> + Send + Sync + 'static,
        ) -> Arc<Self> {
            Arc::new(Self {
                calls: Mutex::new(Vec::new()),
                route: Box::new(route),
            })
        }

        pub(crate) fn count(&self) -> usize {
            self.calls.lock().expect("calls lock").len()
        }
    }

    impl HttpGet for FakeHttp {
        fn get<'a>(
            &'a self,
            url: &'a str,
            _accept: &'a str,
        ) -> BoxFuture<'a, Result<HttpResponse, TransportError>> {
            self.calls.lock().expect("calls lock").push(url.to_owned());
            let result = (self.route)(url);
            Box::pin(async move { result })
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicUsize, Ordering};

    use super::test_support::FakeHttp;
    use super::*;

    const SECRET: &str = "SECRET-BODY-MARKER";
    const URL: &str = "https://api.worldbank.org/x";

    fn options(http: Arc<FakeHttp>) -> FetchOptions {
        FetchOptions {
            allowed_hosts: &["api.worldbank.org"],
            max_bytes: 1000,
            timeout: Duration::from_millis(1000),
            cancel: CancellationToken::new(),
            http: Some(http),
        }
    }

    async fn fails(http: Arc<FakeHttp>) -> String {
        match safe_json_fetch(URL, &options(http)).await {
            Ok(value) => panic!("expected an error, got {value}"),
            Err(error) => error.to_string(),
        }
    }

    #[tokio::test]
    async fn refuses_urls_off_the_allowlist_before_fetching() {
        let http = FakeHttp::new(|_| Ok(HttpResponse::new(200, "{}")));
        for url in [
            "http://api.worldbank.org/x",
            "https://evil.example/x",
            "https://api.worldbank.org:8443/x",
            "https://user@api.worldbank.org/x",
            "https://user:pw@api.worldbank.org/x",
            "not a url",
        ] {
            assert!(
                safe_json_fetch(url, &options(Arc::clone(&http)))
                    .await
                    .is_err(),
                "{url}"
            );
        }
        assert_eq!(http.count(), 0);
        assert_eq!(
            check_url("https://evil.example/x", &["api.worldbank.org"]),
            Err(OpenDataError::new("Host not allowed: evil.example"))
        );
        assert_eq!(
            check_url("not a url", &["api.worldbank.org"]),
            Err(OpenDataError::new("The data URL is invalid."))
        );
        assert_eq!(
            check_url("https://api.worldbank.org:443/x", &["api.worldbank.org"]).as_deref(),
            Ok("api.worldbank.org")
        );
    }

    #[tokio::test]
    async fn a_redirect_is_an_error_and_is_not_followed() {
        let http = FakeHttp::new(|_| Ok(HttpResponse::new(302, "")));
        assert_eq!(
            fails(Arc::clone(&http)).await,
            "api.worldbank.org could not be reached."
        );
        assert_eq!(http.count(), 2);
    }

    #[tokio::test]
    async fn bodies_over_the_cap_fail_declared_or_streamed() {
        let declared = FakeHttp::new(|_| {
            let mut response = HttpResponse::new(200, "{}");
            response.content_length = Some(5000);
            Ok(response)
        });
        assert_eq!(
            fails(declared).await,
            "api.worldbank.org response is too large."
        );
        let streamed = FakeHttp::new(|_| {
            let chunks = [
                Ok(Bytes::from(vec![b' '; 600])),
                Ok(Bytes::from(vec![b' '; 600])),
            ];
            Ok(HttpResponse {
                status: 200,
                content_length: None,
                body: Box::pin(stream::iter(chunks)),
            })
        });
        assert_eq!(
            fails(streamed).await,
            "api.worldbank.org response is too large."
        );
    }

    #[tokio::test]
    async fn retries_once_on_503() {
        let attempts = Arc::new(AtomicUsize::new(0));
        let counter = Arc::clone(&attempts);
        let flaky = FakeHttp::new(move |_| {
            if counter.fetch_add(1, Ordering::SeqCst) == 0 {
                Ok(HttpResponse::new(503, SECRET))
            } else {
                Ok(HttpResponse::new(200, r#"{"ok":1}"#))
            }
        });
        let value = safe_json_fetch(URL, &options(Arc::clone(&flaky))).await;
        assert_eq!(value, Ok(serde_json::json!({ "ok": 1 })));
        assert_eq!(flaky.count(), 2);
        let down = FakeHttp::new(|_| Ok(HttpResponse::new(503, SECRET)));
        assert_eq!(
            fails(Arc::clone(&down)).await,
            "api.worldbank.org answered HTTP 503."
        );
        assert_eq!(down.count(), 2);
    }

    #[tokio::test]
    async fn a_404_is_not_retried_and_errors_never_hold_the_body() {
        let missing = FakeHttp::new(|_| Ok(HttpResponse::new(404, SECRET)));
        let message = fails(Arc::clone(&missing)).await;
        assert_eq!(message, "api.worldbank.org answered HTTP 404.");
        assert_eq!(missing.count(), 1);
        let bad = FakeHttp::new(|_| Ok(HttpResponse::new(200, format!("not json {SECRET}"))));
        assert_eq!(fails(bad).await, "api.worldbank.org sent malformed JSON.");
    }

    #[tokio::test]
    async fn a_network_failure_is_retried_once() {
        let down = FakeHttp::new(|_| Err(TransportError::Unreachable));
        assert_eq!(
            fails(Arc::clone(&down)).await,
            "api.worldbank.org could not be reached."
        );
        assert_eq!(down.count(), 2);
        let slow = FakeHttp::new(|_| Err(TransportError::Timeout));
        assert_eq!(
            fails(slow).await,
            "api.worldbank.org did not respond in time."
        );
    }

    #[tokio::test]
    async fn a_transfer_that_breaks_off_is_retried_once() {
        let broken = || HttpResponse {
            status: 200,
            content_length: None,
            body: Box::pin(stream::iter([Err(TransportError::Unreachable)])),
        };
        let attempts = AtomicUsize::new(0);
        let flaky = FakeHttp::new(move |_| {
            Ok(if attempts.fetch_add(1, Ordering::SeqCst) == 0 {
                broken()
            } else {
                HttpResponse::new(200, r#"{"ok":1}"#)
            })
        });
        let value = safe_json_fetch(URL, &options(Arc::clone(&flaky))).await;
        assert_eq!(value, Ok(serde_json::json!({ "ok": 1 })));
        let down = FakeHttp::new(move |_| Ok(broken()));
        assert_eq!(
            fails(Arc::clone(&down)).await,
            "api.worldbank.org could not be reached."
        );
        assert_eq!((flaky.count(), down.count()), (2, 2));
    }

    #[tokio::test]
    async fn a_cancelled_request_is_not_retried() {
        let cancel = CancellationToken::new();
        let inner = cancel.clone();
        let http = FakeHttp::new(move |_| {
            inner.cancel();
            Err(TransportError::Unreachable)
        });
        let opts = FetchOptions {
            cancel,
            ..options(Arc::clone(&http))
        };
        let error = safe_json_fetch(URL, &opts).await;
        assert_eq!(
            error,
            Err(OpenDataError::new(
                "api.worldbank.org could not be reached."
            ))
        );
        assert_eq!(http.count(), 1);
        let before = FetchOptions {
            cancel: CancellationToken::new(),
            ..options(Arc::clone(&http))
        };
        before.cancel.cancel();
        assert_eq!(
            safe_json_fetch(URL, &before).await,
            Err(OpenDataError::new(
                "api.worldbank.org request was cancelled."
            ))
        );
        assert_eq!(http.count(), 1);
    }

    #[tokio::test]
    async fn a_stalled_body_times_out() {
        let http = FakeHttp::new(|_| {
            Ok(HttpResponse {
                status: 200,
                content_length: None,
                body: Box::pin(stream::pending()),
            })
        });
        let opts = FetchOptions {
            timeout: Duration::from_millis(50),
            ..options(http)
        };
        assert_eq!(
            safe_json_fetch(URL, &opts).await,
            Err(OpenDataError::new(
                "api.worldbank.org did not respond in time."
            ))
        );
    }

    #[tokio::test]
    async fn a_leading_byte_order_mark_is_ignored() {
        let http = FakeHttp::new(|_| Ok(HttpResponse::new(200, "\u{feff}[1]")));
        assert_eq!(
            safe_json_fetch(URL, &options(http)).await,
            Ok(serde_json::json!([1]))
        );
    }

    #[tokio::test]
    async fn drops_retryable_response_before_retrying_and_reports_body_cancellation() {
        use std::sync::atomic::AtomicBool;
        use std::task::{Context, Poll};

        struct TrackDrop {
            dropped: Arc<AtomicBool>,
        }
        impl Drop for TrackDrop {
            fn drop(&mut self) {
                self.dropped.store(true, Ordering::SeqCst);
            }
        }
        impl Stream for TrackDrop {
            type Item = Result<Bytes, TransportError>;
            fn poll_next(self: Pin<&mut Self>, _cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
                Poll::Ready(None)
            }
        }

        let dropped = Arc::new(AtomicBool::new(false));
        let seen_dropped_before_retry = Arc::new(AtomicBool::new(false));
        let attempts = Arc::new(AtomicUsize::new(0));
        let d1 = Arc::clone(&dropped);
        let d2 = Arc::clone(&seen_dropped_before_retry);
        let c = Arc::clone(&attempts);
        let http = FakeHttp::new(move |_| {
            if c.fetch_add(1, Ordering::SeqCst) == 0 {
                Ok(HttpResponse {
                    status: 503,
                    content_length: None,
                    body: Box::pin(TrackDrop {
                        dropped: Arc::clone(&d1),
                    }),
                })
            } else {
                d2.store(d1.load(Ordering::SeqCst), Ordering::SeqCst);
                Ok(HttpResponse::new(200, r#"{"ok":true}"#))
            }
        });
        assert_eq!(
            safe_json_fetch(URL, &options(http)).await,
            Ok(serde_json::json!({ "ok": true }))
        );
        assert!(
            seen_dropped_before_retry.load(Ordering::SeqCst),
            "attempt 0's failed 503 body must be dropped before retry sleep"
        );

        // Cancelling while streaming the body reports cancellation, not timeout.
        let cancel = CancellationToken::new();
        let stopper = cancel.clone();
        let streaming = FakeHttp::new(move |_| {
            let stopper = stopper.clone();
            let body = stream::unfold(0u8, move |step| {
                let stopper = stopper.clone();
                async move {
                    if step == 0 {
                        stopper.cancel();
                        Some((Ok(Bytes::from_static(b"{")), 1))
                    } else {
                        std::future::pending::<()>().await;
                        None
                    }
                }
            });
            Ok(HttpResponse {
                status: 200,
                content_length: None,
                body: Box::pin(body),
            })
        });
        let opts = FetchOptions {
            cancel,
            ..options(streaming)
        };
        assert_eq!(
            safe_json_fetch(URL, &opts).await,
            Err(OpenDataError::new(
                "api.worldbank.org request was cancelled."
            ))
        );
    }
}
