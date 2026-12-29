//! The connector contract, the only provider-specific code: one neutral model request in, a
//! stream of neutral events out. The agent loop and the server depend on this trait alone, so
//! every provider is interchangeable. Dropping the stream cancels the provider request.

use std::fmt;
use std::future::Future;
use std::pin::Pin;

use futures::Stream;

use crate::types::{Effort, ErrorCode, Json, Message, Reasoning, Usage};

/// A boxed, sendable future.
pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// A model call's events, in arrival order.
pub type EventStream = Pin<Box<dyn Stream<Item = Result<StreamEvent, ProviderError>> + Send>>;

/// One selectable model.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ModelInfo {
    /// The provider's model id.
    pub id: String,
    /// The picker label.
    pub label: String,
    /// Efforts the model offers; empty uses the provider's.
    pub efforts: Vec<Effort>,
    /// Short lowercase codes such as `fast` or `recommended`.
    pub tags: Vec<String>,
}

impl ModelInfo {
    /// A model with a label and nothing else.
    #[must_use]
    pub fn new(id: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            label: label.into(),
            ..Self::default()
        }
    }
}

/// A tool as the model sees it.
#[derive(Debug, Clone, PartialEq)]
pub struct ToolSpec {
    /// The tool name.
    pub name: String,
    /// What it does, for the model.
    pub description: String,
    /// Its JSON-schema input.
    pub input_schema: Json,
}

/// One model call: the whole conversation so far plus the frozen system prompt and tools.
#[derive(Debug, Clone, PartialEq)]
pub struct ModelRequest {
    /// The model id.
    pub model: String,
    /// The system prompt.
    pub system: String,
    /// The conversation, this turn's user message included.
    pub messages: Vec<Message>,
    /// The tools offered.
    pub tools: Vec<ToolSpec>,
    /// Output tokens allowed.
    pub max_tokens: u32,
    /// The reasoning effort, when one was chosen.
    pub effort: Option<Effort>,
    /// Reasoning to stream as [`StreamEvent::ReasoningDelta`]. A connector whose provider has
    /// nothing like it ignores this.
    pub reasoning: Reasoning,
    /// Whether the connector's provider-run server tools (web search, fetch) are offered.
    pub server_tools: bool,
}

/// Why a model call stopped.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StopReason {
    /// The model finished its answer.
    End,
    /// The model asked for tools.
    ToolUse,
    /// The output token limit was hit.
    MaxTokens,
    /// The provider paused a long server-tool turn; continue without tool results.
    Pause,
    /// The model refused.
    Refusal,
    /// The conversation no longer fits the context window.
    ContextFull,
    /// Anything else.
    Other,
}

impl StopReason {
    /// The `done.stopReason` text.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::End => "end",
            Self::ToolUse => "tool-use",
            Self::MaxTokens => "max-tokens",
            Self::Pause => "pause",
            Self::Refusal => "refusal",
            Self::ContextFull => "context-full",
            Self::Other => "other",
        }
    }
}

/// What a connector yields while a model call streams.
#[derive(Debug, Clone, PartialEq)]
pub enum StreamEvent {
    /// Visible reply text.
    TextDelta(String),
    /// Reasoning text for the reader. The agent loop drops it unless the turn asked for it.
    ReasoningDelta(String),
    /// One complete tool call; `input` is a JSON string holding the raw text when it did not parse.
    ToolCall {
        /// The call id.
        id: String,
        /// The tool name.
        name: String,
        /// The call input.
        input: Json,
    },
    /// An opaque provider block, stored as a `provider` part and replayed unchanged.
    ProviderBlock(Json),
    /// The call's token counts so far; a later event replaces an earlier one. Sent early, a turn
    /// that is stopped or breaks off still reports what it spent.
    Usage(Usage),
    /// The last event of a complete call.
    Stop {
        /// Why it stopped.
        reason: StopReason,
        /// A refusal's policy category (a short code, never explanation text).
        category: Option<String>,
    },
}

/// A provider failure reduced to a code and, for HTTP failures, the status. It never carries the
/// provider's response body, the request or a credential.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ProviderError {
    /// The protocol code.
    pub code: ErrorCode,
    /// The HTTP status, when the provider answered one.
    pub status: Option<u16>,
}

impl ProviderError {
    /// A failure without an HTTP status.
    #[must_use]
    pub fn new(code: ErrorCode) -> Self {
        Self { code, status: None }
    }

    /// The code an HTTP status maps to: auth, rate limit, server trouble, everything else rejected.
    #[must_use]
    pub fn from_status(status: u16) -> Self {
        let code = match status {
            401 | 403 => ErrorCode::ProviderAuth,
            429 | 529 => ErrorCode::ProviderRateLimit,
            500.. => ErrorCode::ProviderUnavailable,
            _ => ErrorCode::ProviderRejected,
        };
        Self {
            code,
            status: Some(status),
        }
    }
}

impl fmt::Display for ProviderError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self.status {
            Some(status) => write!(f, "provider request failed ({}, {status})", self.code),
            None => write!(f, "provider request failed ({})", self.code),
        }
    }
}

impl std::error::Error for ProviderError {}

/// A provider connector. `stream` reports failures only as [`ProviderError`]; a stream that ends
/// without its `Stop` event failed and its partial events are discarded.
pub trait Connector: Send + Sync + fmt::Debug {
    /// The provider id stored on `provider` parts (for example `anthropic`).
    fn provider(&self) -> &str;

    /// Streams one model call.
    fn stream(&self, request: ModelRequest) -> EventStream;

    /// Lists the models the key may use, when the provider can.
    fn list_models(&self) -> Option<BoxFuture<'_, Result<Vec<ModelInfo>, ProviderError>>> {
        None
    }
}
