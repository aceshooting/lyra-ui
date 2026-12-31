//! The connector contract, the only provider-specific code: one neutral model request in, a
//! stream of neutral events out. The agent loop and the server depend on this trait alone, so
//! every provider is interchangeable. Dropping the stream cancels the provider request.

use std::collections::VecDeque;
use std::fmt;
use std::future::Future;
use std::pin::Pin;
use std::time::Duration;

use futures::Stream;
use reqwest::header::HeaderMap;

use crate::types::{Effort, ErrorCode, Json, Message, Reasoning, Usage};

/// Hard upper bound on retries per model call.
pub(crate) const MAX_RETRIES: u32 = 4;
/// Minimum base backoff delay.
pub(crate) const MIN_RETRY_BASE_DELAY: Duration = Duration::from_millis(10);
/// Maximum base backoff delay.
pub(crate) const MAX_RETRY_BASE_DELAY: Duration = Duration::from_secs(5);
/// Hard upper bound on any single wait, including `Retry-After` headers.
pub(crate) const MAX_RETRY_DELAY: Duration = Duration::from_secs(30);

/// Bounded retry settings for transient provider overload and pre-output stream failures.
/// Retries happen only before any visible event (`TextDelta`, shown `ReasoningDelta`, `ToolCall`
/// or non-thinking `ProviderBlock`) has been yielded; completed thinking blocks are buffered until
/// the first visible event or clean stream finish. Once output starts, a stream never retries.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RetryPolicy {
    /// Additional attempts after the initial request (default `0`, `2` on
    /// [`crate::OpenAiPreset::Mistral`]; hard cap `4`).
    pub max_retries: u32,
    /// Base backoff before doubling (default 2 s; clamped 10 ms..=5 s).
    pub base_delay: Duration,
    /// Upper bound on any single wait, including `Retry-After` headers (default 10 s; hard cap
    /// 30 s).
    pub max_delay: Duration,
    /// On the final retry, or after a pre-output `MaxTokens` cut, lower `reasoning_effort` to
    /// light reasoning (`"none"` on binary-reasoning models, `"low"` otherwise) when the connector
    /// sends `reasoning_effort`. Default `false` (`true` on [`crate::OpenAiPreset::Mistral`]).
    pub downgrade_effort_on_retry: bool,
}

impl Default for RetryPolicy {
    fn default() -> Self {
        Self::none()
    }
}

impl RetryPolicy {
    /// No retries (the default for `AnthropicConnector::new`, `OpenAiCompatibleConnector::new`
    /// and every preset except Mistral).
    #[must_use]
    pub const fn none() -> Self {
        Self {
            max_retries: 0,
            base_delay: Duration::from_secs(2),
            max_delay: Duration::from_secs(10),
            downgrade_effort_on_retry: false,
        }
    }

    /// Standard overload retry policy: 2 retries, 2 s base backoff, 10 s max delay.
    #[must_use]
    pub const fn transient() -> Self {
        Self {
            max_retries: 2,
            base_delay: Duration::from_secs(2),
            max_delay: Duration::from_secs(10),
            downgrade_effort_on_retry: false,
        }
    }

    /// Default retry policy for [`crate::OpenAiPreset::Mistral`]: 2 retries, 2 s base backoff,
    /// 10 s max delay, downgrading `reasoning_effort` on the final retry or a pre-output length
    /// cut.
    #[must_use]
    pub const fn mistral() -> Self {
        Self {
            downgrade_effort_on_retry: true,
            ..Self::transient()
        }
    }

    /// Clamps every field into its safe bounds.
    #[must_use]
    pub fn clamped(self) -> Self {
        let base_delay = if self.base_delay.is_zero() {
            Duration::from_secs(2)
        } else {
            self.base_delay
                .clamp(MIN_RETRY_BASE_DELAY, MAX_RETRY_BASE_DELAY)
        };
        let max_delay = if self.max_delay.is_zero() {
            Duration::from_secs(10)
        } else {
            self.max_delay.min(MAX_RETRY_DELAY)
        };
        Self {
            max_retries: self.max_retries.min(MAX_RETRIES),
            base_delay: base_delay.min(max_delay),
            max_delay,
            downgrade_effort_on_retry: self.downgrade_effort_on_retry,
        }
    }
}

/// An HTTP-stage provider failure with an optional clamped `Retry-After` hint.
#[derive(Debug, Clone, Copy)]
pub(crate) struct HttpFailure {
    pub error: ProviderError,
    pub retry_after: Option<Duration>,
}

pub(crate) fn is_retryable_status(status: u16) -> bool {
    matches!(status, 429 | 500 | 502 | 503 | 504 | 529)
}

pub(crate) fn is_retryable_http_failure(failure: &HttpFailure) -> bool {
    failure.error.status.map_or(
        failure.error.code == ErrorCode::Network,
        is_retryable_status,
    )
}

pub(crate) fn is_retryable_stream_error(code: ErrorCode) -> bool {
    matches!(
        code,
        ErrorCode::ProviderRateLimit | ErrorCode::ProviderUnavailable | ErrorCode::ProviderStream
    )
}

/// Events that change what the reader saw or what the conversation records, forbidding retry.
pub(crate) fn is_content_event(event: &StreamEvent) -> bool {
    matches!(
        event,
        StreamEvent::TextDelta(_)
            | StreamEvent::ReasoningDelta(_)
            | StreamEvent::ToolCall { .. }
            | StreamEvent::ProviderBlock(_)
    )
}

/// Whether `event` is a completed internal thinking/reasoning provider block (`thinking`,
/// `redacted_thinking` or `reasoning-content`) that carries no visible output on its own and can
/// be buffered until the first visible event or clean stream finish.
pub(crate) fn is_thinking_provider_block(event: &StreamEvent) -> bool {
    matches!(
        event,
        StreamEvent::ProviderBlock(block)
            if matches!(
                block.get("type").and_then(Json::as_str),
                Some("thinking" | "redacted_thinking" | "reasoning-content")
            )
    )
}

/// Events that immediately commit visible output or non-thinking provider state, forbidding retry.
pub(crate) fn is_visible_content_event(event: &StreamEvent) -> bool {
    is_content_event(event) && !is_thinking_provider_block(event)
}

/// Enqueues streamed events while holding thinking `ProviderBlock`s in `pending_thinking` until
/// the first visible event or clean `Stop`, preserving exact relative order.
pub(crate) fn push_buffered_events(
    events: impl IntoIterator<Item = StreamEvent>,
    emitted_content: &mut bool,
    pending_thinking: &mut Vec<StreamEvent>,
    usage: &mut RetryUsage,
    queue: &mut VecDeque<Result<StreamEvent, ProviderError>>,
) {
    for event in events {
        if !*emitted_content && is_thinking_provider_block(&event) {
            pending_thinking.push(event);
            continue;
        }
        if matches!(event, StreamEvent::Stop { .. }) {
            for pending in pending_thinking.drain(..) {
                queue.push_back(Ok(pending));
            }
            queue.push_back(Ok(event));
            continue;
        }
        if is_content_event(&event) {
            *emitted_content = true;
            for pending in pending_thinking.drain(..) {
                queue.push_back(Ok(pending));
            }
        }
        queue.push_back(Ok(usage.map_event(event)));
    }
}

/// Parses a non-negative integer-seconds `Retry-After` header, clamped to `max_delay`.
/// Non-integer, negative or malformed values are ignored.
pub(crate) fn parse_retry_after(headers: &HeaderMap, max_delay: Duration) -> Option<Duration> {
    let raw = headers.get("retry-after")?.to_str().ok()?.trim();
    if raw.is_empty() || !raw.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let seconds = raw.parse::<u64>().unwrap_or(u64::MAX);
    Some(Duration::from_secs(seconds).min(max_delay))
}

/// Wait before retry `attempt` (0-indexed: 0 is the first retry after the initial failure).
pub(crate) fn retry_delay(
    policy: RetryPolicy,
    attempt: u32,
    retry_after: Option<Duration>,
) -> Duration {
    let factor = 1_u32 << attempt.min(10);
    let backoff = policy
        .base_delay
        .saturating_mul(factor)
        .min(policy.max_delay);
    retry_after.unwrap_or(backoff).min(policy.max_delay)
}

/// Tracks token usage across retried attempts so dropped attempts are never lost from the turn
/// total. Shared by every connector that implements [`RetryPolicy`].
#[derive(Debug, Default)]
pub(crate) struct RetryUsage {
    /// Sum of the last usage snapshot reported by each dropped attempt.
    dropped: Option<Usage>,
    /// Last usage snapshot reported by the current attempt.
    attempt: Option<Usage>,
    /// Last combined usage emitted to the stream consumer.
    emitted: Option<Usage>,
}

impl RetryUsage {
    /// Records `usage` for the current attempt without emitting it (for example when an attempt's
    /// chunk failed or was discarded before yielding).
    pub(crate) fn record(&mut self, usage: Usage) {
        self.attempt = Some(usage);
    }

    /// Records `usage` for the current attempt and returns the combined usage (`dropped + attempt`)
    /// to emit.
    pub(crate) fn on_usage(&mut self, usage: Usage) -> Usage {
        self.attempt = Some(usage);
        let combined = self.combined().expect("attempt usage was just set");
        self.emitted = Some(combined.clone());
        combined
    }

    /// Maps a stream event for emission: [`StreamEvent::Usage`] carries the cumulative total across
    /// dropped attempts and the current attempt.
    pub(crate) fn map_event(&mut self, event: StreamEvent) -> StreamEvent {
        match event {
            StreamEvent::Usage(usage) => StreamEvent::Usage(self.on_usage(usage)),
            other => other,
        }
    }

    /// Folds any usage recorded on the current attempt into `dropped` before starting a retry.
    pub(crate) fn drop_attempt(&mut self) {
        if let Some(usage) = self.attempt.take() {
            self.dropped = Some(match self.dropped.take() {
                Some(prev) => prev.add(&usage),
                None => usage,
            });
        }
    }

    /// Returns a final combined [`StreamEvent::Usage`] to emit before a terminal error when
    /// non-zero usage has accumulated across dropped/current attempts and was not already emitted.
    pub(crate) fn flush_before_error(&mut self) -> Option<StreamEvent> {
        let total = self.combined()?;
        if !has_nonzero_usage(&total) || self.emitted.as_ref() == Some(&total) {
            return None;
        }
        self.emitted = Some(total.clone());
        Some(StreamEvent::Usage(total))
    }

    fn combined(&self) -> Option<Usage> {
        match (&self.dropped, &self.attempt) {
            (None, None) => None,
            (Some(dropped), None) => Some(dropped.clone()),
            (None, Some(attempt)) => Some(attempt.clone()),
            (Some(dropped), Some(attempt)) => Some(dropped.add(attempt)),
        }
    }
}

fn has_nonzero_usage(usage: &Usage) -> bool {
    usage.input > 0
        || usage.output > 0
        || usage.cache_read.is_some_and(|n| n > 0)
        || usage.cache_write.is_some_and(|n| n > 0)
        || usage.cache_write_1h.is_some_and(|n| n > 0)
        || usage.server_tool_uses() > 0
}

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
    /// Stable cache routing key (for example the conversation id) for providers that accept
    /// `prompt_cache_key`.
    pub prompt_cache_key: Option<String>,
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

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::*;

    #[test]
    fn retry_usage_accumulates_dropped_attempts_with_saturation_and_flushes_on_error() {
        let mut tracker = RetryUsage::default();
        let first = Usage {
            input: 100,
            output: 9000,
            cache_read: Some(40),
            cache_write: Some(20),
            cache_write_1h: Some(10),
            server_tools: Some(BTreeMap::from([("web_search".to_owned(), 1)])),
            estimated: None,
        };
        assert_eq!(tracker.on_usage(first.clone()), first);
        tracker.drop_attempt();

        let second = Usage {
            input: 50,
            output: 12,
            cache_read: Some(10),
            cache_write: None,
            cache_write_1h: Some(5),
            server_tools: Some(BTreeMap::from([("web_search".to_owned(), 2)])),
            estimated: None,
        };
        let combined = tracker.on_usage(second);
        assert_eq!(
            combined,
            Usage {
                input: 150,
                output: 9012,
                cache_read: Some(50),
                cache_write: Some(20),
                cache_write_1h: Some(15),
                server_tools: Some(BTreeMap::from([("web_search".to_owned(), 3)])),
                estimated: None,
            }
        );
        // Already emitted, so terminal error does not duplicate it.
        assert_eq!(tracker.flush_before_error(), None);

        // Unemitted dropped usage flushes before terminal error.
        let mut unemitted = RetryUsage::default();
        unemitted.record(Usage {
            input: u64::MAX - 5,
            output: 10,
            ..Usage::default()
        });
        unemitted.drop_attempt();
        unemitted.record(Usage {
            input: 20,
            output: 5,
            ..Usage::default()
        });
        assert_eq!(
            unemitted.flush_before_error(),
            Some(StreamEvent::Usage(Usage {
                input: u64::MAX,
                output: 15,
                ..Usage::default()
            }))
        );
        assert_eq!(unemitted.flush_before_error(), None);

        // Pure zero usage never emits a spurious event before error.
        let mut zero = RetryUsage::default();
        zero.record(Usage::default());
        zero.drop_attempt();
        assert_eq!(zero.flush_before_error(), None);
    }
}
