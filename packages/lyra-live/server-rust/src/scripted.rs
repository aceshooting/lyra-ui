//! A scripted connector: replays the neutral stream events of the protocol fixtures' `model`
//! arrays, one array per model call. It backs the conformance tests and the binary's
//! `LYRA_LIVE_FAKE_REPLY` mode, so a server can be exercised without a provider key or credit.

use std::collections::VecDeque;
use std::sync::Mutex;

use futures::StreamExt;

use crate::connector::{
    Connector, EventStream, ModelRequest, ProviderError, StopReason, StreamEvent,
};
use crate::types::{ErrorCode, Json, Usage};

/// A connector that answers model calls from a script.
#[derive(Debug)]
pub struct ScriptedConnector {
    provider: String,
    rounds: Mutex<VecDeque<Vec<Json>>>,
    repeat: Option<String>,
    requests: Mutex<Vec<ModelRequest>>,
}

impl ScriptedConnector {
    /// Replays `rounds` in order: each is one call's fixture events (`text-delta`,
    /// `reasoning-delta`, `tool-call`, `usage`, `stop`, or `fail` with a `code`). A call past the script fails with
    /// `provider-stream`.
    #[must_use]
    pub fn new(provider: impl Into<String>, rounds: Vec<Vec<Json>>) -> Self {
        Self {
            provider: provider.into(),
            rounds: Mutex::new(rounds.into()),
            repeat: None,
            requests: Mutex::new(Vec::new()),
        }
    }

    /// Answers every call with `reply` as a finished text turn.
    #[must_use]
    pub fn repeating(provider: impl Into<String>, reply: impl Into<String>) -> Self {
        Self {
            repeat: Some(reply.into()),
            ..Self::new(provider, Vec::new())
        }
    }

    /// The requests received so far.
    ///
    /// # Panics
    ///
    /// When the request log lock was poisoned by a panicking thread.
    #[must_use]
    pub fn requests(&self) -> Vec<ModelRequest> {
        self.requests
            .lock()
            .expect("scripted request log poisoned")
            .clone()
    }
}

fn stop(name: &str) -> StopReason {
    match name {
        "end" => StopReason::End,
        "tool-use" => StopReason::ToolUse,
        "max-tokens" => StopReason::MaxTokens,
        "pause" => StopReason::Pause,
        "refusal" => StopReason::Refusal,
        "context-full" => StopReason::ContextFull,
        _ => StopReason::Other,
    }
}

fn event(raw: &Json) -> Result<StreamEvent, ProviderError> {
    let text = |key: &str| raw.get(key).and_then(Json::as_str).unwrap_or("").to_owned();
    match raw.get("type").and_then(Json::as_str) {
        Some("text-delta") => Ok(StreamEvent::TextDelta(text("text"))),
        Some("reasoning-delta") => Ok(StreamEvent::ReasoningDelta(text("text"))),
        Some("tool-call") => Ok(StreamEvent::ToolCall {
            id: text("id"),
            name: text("name"),
            input: raw.get("input").cloned().unwrap_or(Json::Null),
        }),
        Some("provider-block") => Ok(StreamEvent::ProviderBlock(
            raw.get("block").cloned().unwrap_or(Json::Null),
        )),
        Some("usage") => Ok(StreamEvent::Usage(
            raw.get("usage")
                .and_then(|usage| serde_json::from_value::<Usage>(usage.clone()).ok())
                .unwrap_or_default(),
        )),
        Some("stop") => Ok(StreamEvent::Stop {
            reason: stop(&text("reason")),
            category: raw
                .get("category")
                .and_then(Json::as_str)
                .map(str::to_owned),
        }),
        Some("fail") => Err(ProviderError::new(
            ErrorCode::parse(&text("code")).unwrap_or(ErrorCode::ProviderStream),
        )),
        _ => Err(ProviderError::new(ErrorCode::ProviderStream)),
    }
}

impl Connector for ScriptedConnector {
    fn provider(&self) -> &str {
        &self.provider
    }

    fn stream(&self, request: ModelRequest) -> EventStream {
        self.requests
            .lock()
            .expect("scripted request log poisoned")
            .push(request);
        let round = match &self.repeat {
            Some(reply) => vec![
                serde_json::json!({ "type": "text-delta", "text": reply }),
                serde_json::json!({ "type": "usage", "usage": { "input": 1, "output": 1 } }),
                serde_json::json!({ "type": "stop", "reason": "end" }),
            ],
            None => self
                .rounds
                .lock()
                .expect("scripted rounds poisoned")
                .pop_front()
                .unwrap_or_else(|| {
                    vec![serde_json::json!({ "type": "fail", "code": "provider-stream" })]
                }),
        };
        let mut failed = false;
        let events: Vec<Result<StreamEvent, ProviderError>> = round
            .iter()
            .map(event)
            .take_while(|item| {
                let keep = !failed;
                failed |= item.is_err();
                keep
            })
            .collect();
        futures::stream::iter(events).boxed()
    }
}
