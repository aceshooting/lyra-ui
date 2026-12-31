//! The neutral conversation, usage, error-code and wire-event types of the `lyra-live/1` protocol
//! (`docs/protocol.md`). They serialize to exactly the JSON the published schemas describe.

use std::collections::BTreeMap;
use std::fmt;

use serde::{Deserialize, Serialize};

/// Any JSON value: tool inputs and outputs, dashboard boards and views, provider blocks.
pub type Json = serde_json::Value;

/// Who wrote a message.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    /// The person, plus the turn's context block.
    User,
    /// The model.
    Assistant,
    /// Tool results fed back to the model.
    Tool,
}

/// One part of a message.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum Part {
    /// Visible text.
    Text {
        /// The text.
        text: String,
    },
    /// A tool call the model made.
    ToolCall {
        /// The provider's call id.
        id: String,
        /// The tool name.
        name: String,
        /// The call input; a JSON string when the model's arguments did not parse.
        input: Json,
    },
    /// A tool's answer.
    ToolResult {
        /// The call id it answers.
        id: String,
        /// The tool name.
        name: String,
        /// What the tool returned, or its error text.
        output: Json,
        /// Whether `output` is an error result.
        #[serde(rename = "isError", default, skip_serializing_if = "is_false")]
        is_error: bool,
    },
    /// An opaque provider block (reasoning, server-tool call or result) for provider-specific replay.
    Provider {
        /// The provider that wrote it; other providers drop it.
        provider: String,
        /// The block as the provider sent it.
        block: Json,
    },
}

#[expect(
    clippy::trivially_copy_pass_by_ref,
    reason = "serde's skip_serializing_if passes a reference"
)]
fn is_false(value: &bool) -> bool {
    !*value
}

/// One message of the neutral conversation.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Message {
    /// Who wrote it.
    pub role: Role,
    /// Its parts, in order.
    pub parts: Vec<Part>,
}

impl Message {
    /// A message of one text part.
    #[must_use]
    pub fn text(role: Role, text: impl Into<String>) -> Self {
        Self {
            role,
            parts: vec![Part::Text { text: text.into() }],
        }
    }
}

/// Token counts of one model call or a whole turn.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    /// Uncached input tokens.
    pub input: u64,
    /// Output tokens.
    pub output: u64,
    /// Input tokens read from the provider's prompt cache.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cache_read: Option<u64>,
    /// Input tokens written to the provider's prompt cache.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cache_write: Option<u64>,
    /// The part of `cache_write` written with a one-hour lifetime.
    #[serde(
        rename = "cacheWrite1h",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub cache_write_1h: Option<u64>,
    /// Provider-run server-tool uses by tool name (for example `web_search`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub server_tools: Option<BTreeMap<String, u64>>,
    /// Whether the counts are estimates.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub estimated: Option<bool>,
}

impl Usage {
    /// The sum of two usages; an optional count appears when either side has it.
    #[must_use]
    pub fn add(&self, other: &Self) -> Self {
        let sum = |a: Option<u64>, b: Option<u64>| match (a, b) {
            (None, None) => None,
            (a, b) => Some(a.unwrap_or(0).saturating_add(b.unwrap_or(0))),
        };
        let server_tools = match (&self.server_tools, &other.server_tools) {
            (None, None) => None,
            (a, b) => {
                let mut tools = a.clone().unwrap_or_default();
                for (name, count) in b.iter().flatten() {
                    let entry = tools.entry(name.clone()).or_insert(0);
                    *entry = entry.saturating_add(*count);
                }
                Some(tools)
            }
        };
        Self {
            input: self.input.saturating_add(other.input),
            output: self.output.saturating_add(other.output),
            cache_read: sum(self.cache_read, other.cache_read),
            cache_write: sum(self.cache_write, other.cache_write),
            cache_write_1h: sum(self.cache_write_1h, other.cache_write_1h),
            server_tools,
            estimated: (self.estimated == Some(true) || other.estimated == Some(true))
                .then_some(true),
        }
    }

    /// Provider-run server-tool uses summed over every tool.
    #[must_use]
    pub fn server_tool_uses(&self) -> u64 {
        self.server_tools
            .iter()
            .flatten()
            .fold(0u64, |total, (_, n)| total.saturating_add(*n))
    }
}

/// A reasoning effort a model may offer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Effort {
    /// Least reasoning.
    Low,
    /// Moderate reasoning.
    Medium,
    /// Much reasoning.
    High,
    /// More than high.
    Xhigh,
    /// The most the model offers.
    Max,
}

impl Effort {
    /// Every effort, in ascending order.
    pub const ALL: [Self; 5] = [Self::Low, Self::Medium, Self::High, Self::Xhigh, Self::Max];

    /// The wire name.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Low => "low",
            Self::Medium => "medium",
            Self::High => "high",
            Self::Xhigh => "xhigh",
            Self::Max => "max",
        }
    }

    /// Parses a wire name.
    #[must_use]
    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|effort| effort.as_str() == name)
    }
}

/// What the reader sees of the model's reasoning.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Reasoning {
    /// Nothing.
    #[default]
    Off,
    /// Short titles while the model thinks, or automatic summaries on OpenAI Responses.
    Titles,
    /// The provider's summary.
    Summary,
}

impl Reasoning {
    /// Parses `off`, `titles` or `summary`.
    #[must_use]
    pub fn parse(name: &str) -> Option<Self> {
        match name {
            "off" => Some(Self::Off),
            "titles" => Some(Self::Titles),
            "summary" => Some(Self::Summary),
            _ => None,
        }
    }
}

macro_rules! error_codes {
    ($($variant:ident => $code:literal),* $(,)?) => {
        /// A protocol error code: the body of every non-2xx response and of every `error` event.
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
        #[non_exhaustive]
        pub enum ErrorCode {
            $(#[doc = concat!("`", $code, "`")] $variant,)*
        }

        impl ErrorCode {
            /// The wire code.
            #[must_use]
            pub fn as_str(self) -> &'static str {
                match self {
                    $(Self::$variant => $code,)*
                }
            }

            /// Parses a wire code.
            #[must_use]
            pub fn parse(code: &str) -> Option<Self> {
                match code {
                    $($code => Some(Self::$variant),)*
                    _ => None,
                }
            }
        }
    };
}

error_codes! {
    Request => "request",
    TooLarge => "too-large",
    ContextTooLarge => "context-too-large",
    Conflict => "conflict",
    Unauthorized => "unauthorized",
    Forbidden => "forbidden",
    RateLimited => "rate-limited",
    Timeout => "timeout",
    Failed => "failed",
    ProviderUnavailable => "provider-unavailable",
    ProviderAuth => "provider-auth",
    ProviderRateLimit => "provider-rate-limit",
    ProviderRejected => "provider-rejected",
    ProviderStream => "provider-stream",
    TooManyRounds => "too-many-rounds",
    TooLong => "too-long",
    ContextFull => "context-full",
    Refusal => "refusal",
    ToolFailed => "tool-failed",
    ConversationFull => "conversation-full",
    SearchLimit => "search-limit",
    TokenLimit => "token-limit",
    Aborted => "aborted",
    Network => "network",
}

impl fmt::Display for ErrorCode {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

impl Serialize for ErrorCode {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.as_str())
    }
}

impl<'de> Deserialize<'de> for ErrorCode {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let code = String::deserialize(deserializer)?;
        Self::parse(&code).ok_or_else(|| serde::de::Error::custom("unknown error code"))
    }
}

/// The state a `tool` event reports.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ToolState {
    /// The call started.
    Running,
    /// The call answered.
    Done,
    /// The call answered with an error result.
    Error,
}

/// One NDJSON event of the chat stream.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
#[non_exhaustive]
pub enum WireEvent {
    /// The first event of a turn.
    Start {
        /// The conversation the turn belongs to.
        conversation_id: String,
        /// An unguessable id the dashboard verdicts name.
        turn_id: String,
    },
    /// A fragment of the visible reply.
    Text {
        /// The fragment.
        text: String,
    },
    /// A further piece of the model's reasoning, never empty. No record holds it and `done` has
    /// no member for it, but the provider's own signed block in the history may contain it and
    /// goes back unchanged.
    Reasoning {
        /// The piece.
        text: String,
    },
    /// The named tool started working.
    Status {
        /// The tool name.
        tool: String,
    },
    /// A tool call opened or closed.
    Tool {
        /// The call id.
        id: String,
        /// The tool name.
        name: String,
        /// Running, done or error.
        state: ToolState,
        /// The call input.
        #[serde(skip_serializing_if = "Option::is_none")]
        input: Option<Json>,
        /// A short description (at most 200 UTF-16 code units).
        #[serde(skip_serializing_if = "Option::is_none")]
        summary: Option<String>,
        /// The call's duration in milliseconds.
        #[serde(skip_serializing_if = "Option::is_none")]
        ms: Option<u64>,
        /// Optional browser-facing tool result (omitted when absent or too large for the wire).
        #[serde(skip_serializing_if = "Option::is_none")]
        result: Option<Json>,
    },
    /// A board the element validates and answers on `POST {base}/dashboard-result`.
    DashboardCandidate {
        /// The turn's id.
        turn_id: String,
        /// The `render_dashboard` call id.
        call_id: String,
        /// The board title.
        title: String,
        /// The board as the model sent it.
        board: Json,
        /// The revision the board gets if accepted.
        revision: u64,
    },
    /// The turn finished.
    Done {
        /// The provider id.
        provider: String,
        /// The model id.
        model: String,
        /// Usage summed over the turn's model calls.
        usage: Usage,
        /// Always `provider` for server turns.
        usage_source: &'static str,
        /// The last call's stop reason.
        stop_reason: String,
        /// Stateless: the appended conversation; stateful: empty.
        history: Vec<Message>,
        /// The host's price for the turn.
        #[serde(skip_serializing_if = "Option::is_none")]
        cost_usd: Option<f64>,
        /// Turns the caller has left.
        #[serde(skip_serializing_if = "Option::is_none")]
        turns_left: Option<u64>,
        /// With a conversation store: whether the turn's record was stored.
        #[serde(skip_serializing_if = "Option::is_none")]
        saved: Option<bool>,
    },
    /// The turn failed.
    Error {
        /// Why.
        code: ErrorCode,
    },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usage_addition_and_server_tool_totals_saturate_without_wrapping() {
        let max = Usage {
            input: u64::MAX,
            output: u64::MAX - 1,
            cache_read: Some(u64::MAX),
            cache_write: Some(u64::MAX),
            cache_write_1h: Some(u64::MAX - 2),
            server_tools: Some(BTreeMap::from([
                ("web_search".to_owned(), u64::MAX),
                ("web_fetch".to_owned(), 5),
            ])),
            estimated: Some(true),
        };
        let extra = Usage {
            input: 10,
            output: 10,
            cache_read: Some(1),
            cache_write: Some(42),
            cache_write_1h: Some(10),
            server_tools: Some(BTreeMap::from([("web_search".to_owned(), 3)])),
            estimated: None,
        };
        let combined = max.add(&extra);
        assert_eq!(combined.input, u64::MAX);
        assert_eq!(combined.output, u64::MAX);
        assert_eq!(combined.cache_read, Some(u64::MAX));
        assert_eq!(combined.cache_write, Some(u64::MAX));
        assert_eq!(combined.cache_write_1h, Some(u64::MAX));
        assert_eq!(
            combined.server_tools.as_ref().unwrap()["web_search"],
            u64::MAX
        );
        assert_eq!(combined.server_tools.as_ref().unwrap()["web_fetch"], 5);
        assert_eq!(combined.server_tool_uses(), u64::MAX);
        assert_eq!(max.server_tool_uses(), u64::MAX);
    }
}
