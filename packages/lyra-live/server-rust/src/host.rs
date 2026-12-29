//! The host hooks: who may call (`authorize`), who the caller is (`identify`), rate limits, per
//! turn options, host context, pricing and per-turn reports. Every hook is synchronous and must
//! not block; a host that needs I/O keeps its own state in memory.

use std::fmt;
use std::net::SocketAddr;
use std::time::Duration;

use axum::http::{HeaderMap, Method, Uri};
use serde::Serialize;

use crate::types::{Effort, ErrorCode, Json, Usage};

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

/// The host's decisions. Only [`Host::authorize`] is required.
pub trait Host: Send + Sync + 'static {
    /// Runs before any body read; `false` answers 401 `unauthorized`.
    fn authorize(&self, request: &RequestInfo) -> bool;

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
    fn authorize(&self, _request: &RequestInfo) -> bool {
        true
    }
}
