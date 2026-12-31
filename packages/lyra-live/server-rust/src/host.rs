//! The host hooks: who may call (`authorize`), who the caller is (`identify`), rate limits, per
//! turn options, host context, pricing and per-turn reports. Every hook is synchronous and must
//! not block; a host that needs I/O keeps its own state in memory.

use std::fmt;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::http::{Extensions, HeaderMap, Method, Uri};
use serde::Serialize;

use crate::types::{Effort, ErrorCode, Json, Message, Usage};

/// Mutable builder for constructing a [`RequestExtensions`] bag before freezing it (for example in
/// [`Host::authorize`] with [`AuthVerdict::AllowWith`] or in unit tests).
///
/// [`fmt::Debug`] is opaque so inserted principals or tokens are never written to logs.
#[derive(Default)]
pub struct RequestExtensionsBuilder {
    inner: Extensions,
}

impl RequestExtensionsBuilder {
    /// Creates an empty builder.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Inserts a typed value, returning any earlier value of the same type.
    pub fn insert<T: Clone + Send + Sync + 'static>(&mut self, value: T) -> Option<T> {
        self.inner.insert(value)
    }

    /// Inserts a typed value and returns `self` for chaining.
    #[must_use]
    pub fn with<T: Clone + Send + Sync + 'static>(mut self, value: T) -> Self {
        self.inner.insert(value);
        self
    }

    /// Freezes the builder into a read-only [`RequestExtensions`].
    #[must_use]
    pub fn build(self) -> RequestExtensions {
        RequestExtensions::from(self.inner)
    }
}

impl From<Extensions> for RequestExtensionsBuilder {
    fn from(inner: Extensions) -> Self {
        Self { inner }
    }
}

impl fmt::Debug for RequestExtensionsBuilder {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("RequestExtensionsBuilder(..)")
    }
}

/// Read-only, cheaply cloneable bag of trusted server-side extensions attached by HTTP middleware
/// (`axum::http::Request::extensions`) and/or [`Host::authorize`] via [`AuthVerdict::AllowWith`].
///
/// Extensions are typed (`Send + Sync + 'static`), read via [`RequestExtensions::get`], and never
/// serialized into prompts, history, wire events or error responses. [`fmt::Debug`] is opaque so
/// principals or secrets are never logged.
#[derive(Clone, Default)]
pub struct RequestExtensions {
    layers: Vec<Arc<Extensions>>,
}

impl RequestExtensions {
    /// Creates an empty extension bag.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Starts a [`RequestExtensionsBuilder`] for inserting multiple typed extensions.
    #[must_use]
    pub fn builder() -> RequestExtensionsBuilder {
        RequestExtensionsBuilder::new()
    }

    /// Creates a [`RequestExtensions`] holding a single typed value.
    #[must_use]
    pub fn with<T: Clone + Send + Sync + 'static>(value: T) -> Self {
        Self::builder().with(value).build()
    }

    /// Looks up a typed server-side extension; later layers (such as [`AuthVerdict::AllowWith`])
    /// take precedence over earlier layers (such as HTTP middleware) on the same type.
    #[must_use]
    pub fn get<T: Send + Sync + 'static>(&self) -> Option<&T> {
        self.layers.iter().rev().find_map(|layer| layer.get::<T>())
    }

    /// Whether a value of type `T` is present.
    #[must_use]
    pub fn contains<T: Send + Sync + 'static>(&self) -> bool {
        self.get::<T>().is_some()
    }

    /// Whether no extensions are attached.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.layers.is_empty()
    }

    /// Returns a new [`RequestExtensions`] with `overlay` layered on top of `self`, without
    /// mutating either bag or any shared `Arc`. Values in `overlay` win over `self` on the same
    /// type.
    #[must_use]
    pub fn merge(&self, overlay: &Self) -> Self {
        if overlay.layers.is_empty() {
            return self.clone();
        }
        if self.layers.is_empty() {
            return overlay.clone();
        }
        let mut layers = Vec::with_capacity(self.layers.len() + overlay.layers.len());
        layers.extend(self.layers.iter().cloned());
        layers.extend(overlay.layers.iter().cloned());
        Self { layers }
    }
}

impl From<Extensions> for RequestExtensions {
    fn from(extensions: Extensions) -> Self {
        if extensions.is_empty() {
            Self::default()
        } else {
            Self {
                layers: vec![Arc::new(extensions)],
            }
        }
    }
}

impl From<RequestExtensionsBuilder> for RequestExtensions {
    fn from(builder: RequestExtensionsBuilder) -> Self {
        builder.build()
    }
}

impl fmt::Debug for RequestExtensions {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("RequestExtensions(..)")
    }
}

/// Decision returned by [`Host::authorize`].
#[derive(Debug)]
#[non_exhaustive]
pub enum AuthVerdict {
    /// Admit the request, keeping any middleware extensions already on [`RequestInfo`].
    Allow,
    /// Admit the request and layer additional server-side extensions onto [`RequestInfo`] and
    /// every downstream [`ToolContext`](crate::ToolContext). Auth extensions take precedence over
    /// middleware extensions on the same type.
    AllowWith(RequestExtensions),
    /// Refuse with `401 {"error":"unauthorized"}` (missing or expired credentials).
    Unauthorized,
    /// Refuse with `403 {"error":"forbidden"}` (valid credentials lacking permission).
    Forbidden,
}

impl AuthVerdict {
    /// Admits the request and layers `extensions` onto [`RequestInfo`] and downstream
    /// [`ToolContext`](crate::ToolContext) values.
    #[must_use]
    pub fn allow_with(extensions: impl Into<RequestExtensions>) -> Self {
        Self::AllowWith(extensions.into())
    }
}

/// What a hook may read about a request. The body is never included: authorization runs before
/// it is read.
#[derive(Debug, Clone)]
pub struct RequestInfo {
    /// The HTTP method.
    pub method: Method,
    /// The request URI, base path included.
    pub uri: Uri,
    /// The request headers.
    pub headers: HeaderMap,
    /// The TCP peer, when the listener reports it.
    pub peer: Option<SocketAddr>,
    /// Trusted server-side extensions attached by HTTP middleware and/or [`Host::authorize`].
    pub extensions: RequestExtensions,
}

impl RequestInfo {
    /// A header value as text, when present and visible ASCII.
    #[must_use]
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.get(name).and_then(|value| value.to_str().ok())
    }

    /// The first cookie named `name`.
    #[must_use]
    pub fn cookie(&self, name: &str) -> Option<&str> {
        self.headers
            .get_all(axum::http::header::COOKIE)
            .iter()
            .filter_map(|value| value.to_str().ok())
            .flat_map(|header| header.split(';'))
            .find_map(|pair| {
                let (key, value) = pair.split_once('=')?;
                (key.trim() == name).then(|| value.trim())
            })
    }

    /// Looks up a typed server-side extension attached by HTTP middleware or [`Host::authorize`].
    #[must_use]
    pub fn extension<T: Send + Sync + 'static>(&self) -> Option<&T> {
        self.extensions.get::<T>()
    }
}

/// The rate-limited actions.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum RateLimitKind {
    /// A chat turn; checked after the body validated.
    Chat,
    /// A direct `POST {base}/tools` run.
    Tool,
    /// A browser-mode `POST {base}/history` append.
    HistoryAppend,
}

/// An admitted request. Dropping it runs the host's release callback once, when the admitted work
/// ends (a chat turn when its stream closes; a tool run or append when its response is ready).
#[derive(Default)]
pub struct RateGrant {
    /// Turns left as the limiter counts them; folded into `done.turnsLeft`.
    pub remaining: Option<u64>,
    release: Option<Box<dyn FnOnce() + Send>>,
}

impl RateGrant {
    /// A grant reporting `remaining` turns that calls `release` when the work ends.
    #[must_use]
    pub fn new(remaining: Option<u64>, release: impl FnOnce() + Send + 'static) -> Self {
        Self {
            remaining,
            release: Some(Box::new(release)),
        }
    }
}

impl fmt::Debug for RateGrant {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("RateGrant")
            .field("remaining", &self.remaining)
            .finish_non_exhaustive()
    }
}

impl Drop for RateGrant {
    fn drop(&mut self) {
        if let Some(release) = self.release.take() {
            release();
        }
    }
}

/// A rate limiter's answer.
#[derive(Debug)]
pub enum RateVerdict {
    /// Go ahead.
    Allow(RateGrant),
    /// 429 `rate-limited`, with `retry-after` in whole seconds when a delay is known.
    Refuse {
        /// How long until the caller may try again.
        retry_after: Option<Duration>,
    },
}

/// Whether a route needs `authorize`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Access {
    /// Rate-limited only, so the host needs a [`Host::rate_limit`].
    Public,
    /// `authorize` gates it.
    #[default]
    Authorized,
}

/// Per-turn choices from [`Host::turn_options`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TurnOptions {
    /// `false` leaves the connector's provider-run server tools (web search, fetch) out.
    pub server_tools: bool,
}

impl Default for TurnOptions {
    fn default() -> Self {
        Self { server_tools: true }
    }
}

/// A validated `POST {base}/chat` body, as the hooks see it.
#[derive(Debug, Clone, PartialEq)]
pub struct ChatBody {
    /// The provider id.
    pub provider: String,
    /// The model id.
    pub model: String,
    /// The chosen effort.
    pub effort: Option<Effort>,
    /// The prompt.
    pub prompt: String,
    /// The conversation id (sent or created).
    pub conversation_id: String,
    /// The canonical locale.
    pub locale: Option<String>,
    /// The element's `requestContext`: untrusted page data, never an authorization input.
    pub context: Option<Json>,
}

/// How a turn ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    /// It finished.
    Ok,
    /// It failed.
    Error,
    /// The model refused.
    Refusal,
}

/// Per-turn metrics for host logs: never prompt text, replies, tool data or keys.
#[derive(Debug, Clone, PartialEq)]
pub struct TurnReport {
    /// The provider id.
    pub provider: String,
    /// The model id.
    pub model: String,
    /// The conversation id.
    pub conversation_id: String,
    /// Usage summed over the turn.
    pub usage: Usage,
    /// Wall time.
    pub ms: u64,
    /// Model calls made, retries included; a request refused for titles and repeated counts once.
    pub rounds: u32,
    /// How it ended.
    pub outcome: Outcome,
    /// The failure code.
    pub error_code: Option<ErrorCode>,
    /// The host's price.
    pub cost_usd: Option<f64>,
    /// The caller, as named by `identify`.
    pub owner: Option<String>,
    /// A refusal's policy category, when the provider names one. Never sent to the client.
    pub refusal_category: Option<String>,
}

/// Where a candidate dashboard came from during a `/chat` turn.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DashboardSource<'a> {
    /// The model invoked the built-in `render_dashboard` tool.
    RenderTool,
    /// The named host tool emitted a candidate dashboard in its [`ToolOutput`](crate::ToolOutput).
    HostTool(&'a str),
}

/// Read-only context passed to [`Host::check_dashboard`] before a candidate board is sent to the
/// client for validation.
#[derive(Debug)]
pub struct DashboardCheckContext<'a> {
    /// Trimmed candidate title (1..=120 UTF-16 code units).
    pub title: &'a str,
    /// Parsed candidate board JSON object.
    pub board: &'a Json,
    /// Whether `render_dashboard` or a host tool produced the candidate.
    pub source: DashboardSource<'a>,
    /// The caller, as named by [`Host::identify`].
    pub owner: Option<&'a str>,
    /// Canonicalized BCP 47 `locale` from the HTTP request, if present.
    pub locale: Option<&'a str>,
    /// Validated `context` JSON from the HTTP request, if present.
    pub request_context: Option<&'a Json>,
    /// Trusted server-side request extensions.
    pub extensions: &'a RequestExtensions,
    /// Read-only conversation messages so far.
    pub conversation: &'a [Message],
}

/// Decision returned by [`Host::check_dashboard`].
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub enum DashboardCheck {
    /// Admit the candidate to client validation.
    Accept,
    /// Reject with a guided repair message (up to 8000 characters).
    ///
    /// For [`DashboardSource::RenderTool`], returned to the model as an error tool result for
    /// self-correction. For [`DashboardSource::HostTool`], rejection is silent for the model: it
    /// soft-fails the auto-board and reports the message via [`Host::on_tool_error`] without
    /// failing the data tool or sending the repair text to the model.
    Reject(String),
    /// Terminal turn failure (ends the turn with `error { code }`).
    Abort(ErrorCode),
}

/// The host's decisions. Only [`Host::authorize`] is required.
pub trait Host: Send + Sync + 'static {
    /// Runs before any body read. [`AuthVerdict::Unauthorized`] answers 401 `unauthorized`,
    /// [`AuthVerdict::Forbidden`] answers 403 `forbidden`, and [`AuthVerdict::AllowWith`] layers
    /// trusted server-side extensions onto [`RequestInfo`] before [`Host::identify`],
    /// [`Host::rate_limit`], [`Host::turn_options`], [`Host::context`] and every tool call.
    fn authorize(&self, request: &RequestInfo) -> AuthVerdict;

    /// Names the caller (1 to 200 characters). Each conversation belongs to the caller who started
    /// it: only they can list, read, export, delete or continue it, and callers left unnamed (the
    /// default) share the conversations without an owner. Tools and turn reports get the name too.
    ///
    /// Return only what this method verified itself: it also runs on history appends that
    /// `authorize` does not gate.
    ///
    /// A host that implements it also returns `true` from [`Host::identifies_callers`].
    fn identify(&self, request: &RequestInfo) -> Option<String> {
        let _ = request;
        None
    }

    /// Whether [`Host::identify`] tells callers apart; default `false`. A server with a store or
    /// transcripts builds only when this is `true` or
    /// [`LiveServerBuilder::shared_history`](crate::LiveServerBuilder::shared_history) is set.
    fn identifies_callers(&self) -> bool {
        false
    }

    /// The rate limiter. `Tool` and `HistoryAppend` run before the body is read; `Chat` after it
    /// validated, so a malformed request never consumes a turn.
    fn rate_limit(&self, request: &RequestInfo, kind: RateLimitKind) -> RateVerdict {
        let _ = (request, kind);
        RateVerdict::Allow(RateGrant::default())
    }

    /// Per-turn choices after validation.
    fn turn_options(&self, request: &RequestInfo, body: &ChatBody) -> TurnOptions {
        let _ = (request, body);
        TurnOptions::default()
    }

    /// Host context for a turn (for example today's date), at most 2048 UTF-8 bytes; a longer
    /// one answers 500 `failed`.
    fn context(&self, request: &RequestInfo, body: &ChatBody) -> Option<String> {
        let _ = (request, body);
        None
    }

    /// Prices a turn's usage in US dollars; becomes `done.costUsd` and the record's `costUsd`.
    fn price(&self, provider: &str, model: &str, usage: &Usage) -> Option<f64> {
        let _ = (provider, model, usage);
        None
    }

    /// Checks a candidate board before emitting `dashboard-candidate` to the client.
    ///
    /// Runs for both `render_dashboard` and host-tool emitted dashboards (after envelope parsing).
    /// Default: [`DashboardCheck::Accept`].
    fn check_dashboard(&self, ctx: &DashboardCheckContext<'_>) -> DashboardCheck {
        let _ = ctx;
        DashboardCheck::Accept
    }

    /// Receives the text of every [`ToolError::Failed`](crate::ToolError::Failed), for your logs:
    /// the model and the browser only learn that the tool failed.
    fn on_tool_error(&self, tool: &str, error: &str) {
        let _ = (tool, error);
    }

    /// Called once per chat turn with metrics only.
    fn on_turn(&self, report: &TurnReport) {
        let _ = report;
    }
}

/// A host that admits every request: for a server on a trusted network or behind a proxy that
/// authenticates.
#[derive(Debug, Clone, Copy, Default)]
pub struct OpenHost;

impl Host for OpenHost {
    fn authorize(&self, _request: &RequestInfo) -> AuthVerdict {
        AuthVerdict::Allow
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Clone, Debug, PartialEq, Eq)]
    struct Principal(&'static str);

    #[derive(Clone, Debug, PartialEq, Eq)]
    struct Workspace(&'static str);

    #[test]
    fn request_extensions_debug_is_opaque_and_merge_prefers_overlay_without_mutating() {
        let mut mw_ext = Extensions::new();
        mw_ext.insert(Principal("mw-secret-principal"));
        mw_ext.insert(Workspace("ws-shared"));
        let middleware = RequestExtensions::from(mw_ext);

        let mut builder = RequestExtensions::builder();
        assert_eq!(builder.insert(Principal("auth-secret-principal")), None);
        assert_eq!(
            format!("{builder:?}"),
            "RequestExtensionsBuilder(..)",
            "builder debug must stay opaque"
        );
        let auth = builder.build();
        let merged = middleware.merge(&auth);

        assert_eq!(
            merged.get::<Principal>(),
            Some(&Principal("auth-secret-principal"))
        );
        assert_eq!(merged.get::<Workspace>(), Some(&Workspace("ws-shared")));
        assert!(merged.contains::<Principal>());
        assert!(!merged.is_empty());
        // Middleware bag was not mutated when layered with auth extensions.
        assert_eq!(
            middleware.get::<Principal>(),
            Some(&Principal("mw-secret-principal"))
        );

        let debug = format!("{merged:?}");
        assert_eq!(debug, "RequestExtensions(..)");
        assert!(!debug.contains("secret"));

        let verdict = AuthVerdict::allow_with(RequestExtensions::with(Principal("token-xyz")));
        let verdict_debug = format!("{verdict:?}");
        assert!(!verdict_debug.contains("token-xyz"));
        assert!(verdict_debug.contains("RequestExtensions(..)"));
    }
}
