//! The pure Chat Completions mapping: neutral history and request to a JSON body, streamed chunks
//! to neutral events, and a model list to [`ModelInfo`]. No I/O happens here.

use std::collections::HashMap;

use serde_json::{Map, json};

use crate::call_ids::{NewCallIds, SentCallIds};
use crate::connector::{ModelInfo, ModelRequest, ProviderError, StopReason, StreamEvent};
use crate::types::{Effort, ErrorCode, Json, Message, Part, Role, Usage};

/// Ceiling for the tool-call argument text (UTF-16 units, as the TypeScript connector counts) a
/// single streamed reply may accumulate.
pub(super) const MAX_ARGUMENT_CHARS: usize = 4_194_304;

/// Ceiling for the tool calls a single streamed reply may carry.
pub(super) const MAX_TOOL_CALLS: usize = 64;

/// Provider block for what an endpoint attaches to a call and wants back with it, such as Gemini's
/// thought signature.
const CALL_EXTRA: &str = "tool-call-extra";

/// Request field for the output-token cap.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum MaxTokensParam {
    /// `max_tokens`, which every compatible endpoint accepts.
    MaxTokens,
    /// `max_completion_tokens`, which OpenAI's reasoning models require.
    MaxCompletionTokens,
}

impl MaxTokensParam {
    fn as_str(self) -> &'static str {
        match self {
            Self::MaxTokens => "max_tokens",
            Self::MaxCompletionTokens => "max_completion_tokens",
        }
    }
}

/// The opt-in request options that differ between compatible endpoints.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct BodyOptions {
    /// Ask for a final usage chunk with `stream_options.include_usage`.
    pub include_usage: bool,
    /// Send the effort as `reasoning_effort`.
    pub reasoning_effort: bool,
    /// The output-token field.
    pub max_tokens_param: MaxTokensParam,
    /// Send every tool-call id as nine letters and digits, the only form Mistral accepts.
    pub strict_call_ids: bool,
}

impl Default for BodyOptions {
    fn default() -> Self {
        Self {
            include_usage: false,
            reasoning_effort: false,
            max_tokens_param: MaxTokensParam::MaxTokens,
            strict_call_ids: false,
        }
    }
}

pub(super) fn stream_failure() -> ProviderError {
    ProviderError::new(ErrorCode::ProviderStream)
}

/// Efforts above `high` clamp to `high`, the strongest value every compatible endpoint accepts.
fn effort_value(effort: Effort) -> &'static str {
    match effort {
        Effort::Low => "low",
        Effort::Medium => "medium",
        Effort::High | Effort::Xhigh | Effort::Max => "high",
    }
}

pub(super) fn tool_content(output: &Json, is_error: bool) -> String {
    let text = match output {
        Json::String(text) => text.clone(),
        other => other.to_string(),
    };
    // Chat Completions has no error flag on tool messages, so the model reads it from the content.
    if is_error {
        format!("Error: {text}")
    } else {
        text
    }
}

fn is_strict_call_id(id: &str) -> bool {
    id.len() == 9 && id.bytes().all(|b| b.is_ascii_alphanumeric())
}

/// Ids every other endpoint accepts: OpenAI's limit is 40 characters.
fn is_call_id(id: &str) -> bool {
    (1..=40).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_graphic())
}

/// What `provider` attached to the calls of one reply, by call id.
fn call_extras<'a>(message: &'a Message, provider: &str) -> HashMap<&'a str, &'a Json> {
    if message.role != Role::Assistant {
        return HashMap::new();
    }
    message
        .parts
        .iter()
        .filter_map(|part| match part {
            Part::Provider {
                provider: by,
                block,
            } if by == provider => Some(block),
            _ => None,
        })
        .filter(|block| block.get("type").and_then(Json::as_str) == Some(CALL_EXTRA))
        .filter_map(|block| {
            let extra = block
                .get("extraContent")
                .filter(|extra| extra.is_object())?;
            Some((block.get("callId")?.as_str()?, extra))
        })
        .collect()
}

/// Neutral history to Chat Completions messages: text parts join into one `content` string, tool
/// calls become `assistant.tool_calls` (non-object input sent as `{}`), each tool result its own
/// `role: "tool"` message, and opaque `provider` parts are dropped, except what the endpoint named
/// `provider` attached to its own calls. Ids it would refuse are renamed.
pub(super) fn to_openai_messages(
    system: &str,
    messages: &[Message],
    provider: &str,
    opts: BodyOptions,
) -> Vec<Json> {
    let mut ids = SentCallIds::new(if opts.strict_call_ids {
        is_strict_call_id
    } else {
        is_call_id
    });
    let mut out = Vec::new();
    if !system.is_empty() {
        out.push(json!({ "role": "system", "content": system }));
    }
    for message in messages {
        let mut text = String::new();
        let mut calls = Vec::new();
        let extras = call_extras(message, provider);
        for part in &message.parts {
            match part {
                Part::Text { text: piece } => text.push_str(piece),
                Part::ToolCall { id, name, input } => {
                    let args = if input.is_object() {
                        input.to_string()
                    } else {
                        "{}".to_owned()
                    };
                    let mut call = json!({ "id": ids.call(id), "type": "function", "function": { "name": name, "arguments": args } });
                    if let Some(extra) = extras.get(id.as_str()) {
                        call["extra_content"] = (*extra).clone();
                    }
                    calls.push(call);
                }
                Part::ToolResult {
                    id,
                    output,
                    is_error,
                    ..
                } => {
                    out.push(json!({ "role": "tool", "tool_call_id": ids.result(id), "content": tool_content(output, *is_error) }));
                }
                Part::Provider { .. } => {}
            }
        }
        match message.role {
            Role::Assistant if !text.is_empty() || !calls.is_empty() => {
                let mut entry = Map::new();
                entry.insert("role".into(), json!("assistant"));
                if !text.is_empty() {
                    entry.insert("content".into(), Json::String(text));
                }
                if !calls.is_empty() {
                    entry.insert("tool_calls".into(), Json::Array(calls));
                }
                out.push(Json::Object(entry));
            }
            Role::User if !text.is_empty() => out.push(json!({ "role": "user", "content": text })),
            _ => {}
        }
    }
    out
}

/// The streamed Chat Completions request body for the endpoint named `provider`.
pub(super) fn request_body(req: &ModelRequest, provider: &str, opts: BodyOptions) -> Json {
    let mut body = Map::new();
    body.insert("model".into(), json!(req.model));
    body.insert("stream".into(), json!(true));
    body.insert(
        "messages".into(),
        Json::Array(to_openai_messages(
            &req.system,
            &req.messages,
            provider,
            opts,
        )),
    );
    body.insert(opts.max_tokens_param.as_str().into(), json!(req.max_tokens));
    if !req.tools.is_empty() {
        let mut specs: Vec<_> = req.tools.iter().collect();
        specs.sort_by(|a, b| a.name.cmp(&b.name));
        let tools = specs
            .into_iter()
            .map(|tool| {
                json!({ "type": "function", "function": {
                    "name": tool.name, "description": tool.description, "parameters": tool.input_schema,
                } })
            })
            .collect();
        body.insert("tools".into(), Json::Array(tools));
    }
    if opts.include_usage {
        body.insert("stream_options".into(), json!({ "include_usage": true }));
    }
    if let (true, Some(effort)) = (opts.reasoning_effort, req.effort) {
        body.insert("reasoning_effort".into(), json!(effort_value(effort)));
    }
    Json::Object(body)
}

/// A finite, non-negative count, else `None`.
pub(super) fn count(value: Option<&Json>) -> Option<u64> {
    let value = value?;
    value.as_u64().or_else(|| {
        let float = value.as_f64().filter(|n| n.is_finite() && *n >= 0.0)?;
        #[expect(
            clippy::cast_possible_truncation,
            clippy::cast_sign_loss,
            reason = "a finite non-negative token count; saturating truncation is the intent"
        )]
        Some(float as u64)
    })
}

/// Usage parsed defensively: a missing or malformed count reads 0 and marks the total estimated.
fn to_usage(raw: Option<&Map<String, Json>>) -> Usage {
    let Some(raw) = raw else {
        return Usage {
            estimated: Some(true),
            ..Usage::default()
        };
    };
    let prompt = count(raw.get("prompt_tokens"));
    let output = count(raw.get("completion_tokens"));
    let cached = count(
        raw.get("prompt_tokens_details")
            .and_then(|d| d.get("cached_tokens")),
    );
    Usage {
        // `prompt_tokens` includes cached tokens; the neutral `input` counts only uncached ones.
        input: prompt.unwrap_or(0).saturating_sub(cached.unwrap_or(0)),
        output: output.unwrap_or(0),
        cache_read: cached.filter(|n| *n > 0),
        estimated: (prompt.is_none() || output.is_none()).then_some(true),
        ..Usage::default()
    }
}

fn stop_reason(finish: &str) -> StopReason {
    match finish {
        "stop" => StopReason::End,
        "tool_calls" | "function_call" => StopReason::ToolUse,
        "length" => StopReason::MaxTokens,
        "content_filter" => StopReason::Refusal,
        "model_length" => StopReason::ContextFull,
        _ => StopReason::Other,
    }
}

/// Tool-call argument text: blank is `{}`, unparseable stays the raw string for the loop to reject.
pub(super) fn parse_arguments(text: String) -> Json {
    if text.trim().is_empty() {
        return json!({});
    }
    serde_json::from_str(&text).unwrap_or(Json::String(text))
}

#[derive(Debug, Default)]
struct PendingCall {
    id: String,
    name: String,
    args: String,
    extra: Option<Json>,
}

/// Accumulates streamed tool-call fragments. A fragment joins the call with the same `index`, else
/// the same `id`; a keyless fragment with a name starts a new call and one without continues the
/// last. A reused `index` that brings a different `id` starts a new call, and so does a named
/// fragment with a new `index`, even when its `id` repeats.
#[derive(Debug, Default)]
struct CallAccumulator {
    calls: Vec<PendingCall>,
    keys: HashMap<String, usize>,
    chars: usize,
}

impl CallAccumulator {
    fn add(&mut self, fragment: &Json) -> Result<(), ProviderError> {
        let Json::Object(fragment) = fragment else {
            return Err(stream_failure());
        };
        let function = fragment.get("function").filter(|f| f.is_object());
        let field = |key: &str| {
            function
                .and_then(|f| f.get(key))
                .and_then(Json::as_str)
                .unwrap_or("")
        };
        let (name, args) = (field("name"), field("arguments"));
        let id = fragment
            .get("id")
            .and_then(Json::as_str)
            .filter(|id| !id.is_empty());
        let by_index = match fragment.get("index") {
            Some(Json::Number(index)) => Some(format!("i:{index}")),
            _ => None,
        };
        let by_id = id.map(|id| format!("id:{id}"));
        let mut slot = match by_index.as_ref().or(by_id.as_ref()) {
            None if name.is_empty() => self.calls.len().checked_sub(1),
            None => None,
            Some(key) => self.keys.get(key).copied(),
        };
        if let (Some(at), Some(id)) = (slot, id)
            && !self.calls[at].id.is_empty()
            && self.calls[at].id != id
        {
            slot = None;
        }
        if let (None, Some(key), true) = (slot, &by_id, name.is_empty()) {
            slot = self.keys.get(key).copied();
        }
        let at = match slot {
            Some(at) => at,
            None => {
                if self.calls.len() >= MAX_TOOL_CALLS {
                    return Err(stream_failure());
                }
                self.calls.push(PendingCall {
                    id: id.unwrap_or("").to_owned(),
                    ..PendingCall::default()
                });
                self.calls.len() - 1
            }
        };
        for key in [by_index, by_id].into_iter().flatten() {
            self.keys.insert(key, at);
        }
        let call = &mut self.calls[at];
        if let Some(id) = id
            && call.id.is_empty()
        {
            id.clone_into(&mut call.id);
        }
        if !name.is_empty() && call.name.is_empty() {
            name.clone_into(&mut call.name);
        }
        call.args.push_str(args);
        self.chars += args.encode_utf16().count();
        if let Some(extra) = fragment.get("extra_content").filter(|e| e.is_object()) {
            self.chars += extra.to_string().encode_utf16().count();
            call.extra = Some(extra.clone());
        }
        if self.chars > MAX_ARGUMENT_CHARS {
            return Err(stream_failure());
        }
        Ok(())
    }

    /// The calls, each after the block that holds what the endpoint attached to it.
    fn into_events(self, mut ids: NewCallIds) -> Result<Vec<StreamEvent>, ProviderError> {
        let mut events = Vec::with_capacity(self.calls.len());
        for call in self.calls {
            if call.name.is_empty() {
                return Err(stream_failure());
            }
            let id = ids.assign(call.id);
            if let Some(extra) = call.extra {
                events.push(StreamEvent::ProviderBlock(
                    json!({ "type": CALL_EXTRA, "callId": id, "extraContent": extra }),
                ));
            }
            events.push(StreamEvent::ToolCall {
                id,
                name: call.name,
                input: parse_arguments(call.args),
            });
        }
        Ok(events)
    }
}

/// Visible text of a delta: a string, or the `text` items of a content array (thinking skipped).
fn delta_text(content: Option<&Json>) -> String {
    match content {
        Some(Json::String(text)) => text.clone(),
        Some(Json::Array(items)) => items
            .iter()
            .filter(|item| item.get("type").and_then(Json::as_str) == Some("text"))
            .filter_map(|item| item.get("text").and_then(Json::as_str))
            .collect(),
        _ => String::new(),
    }
}

/// An in-stream `error` object: rate-limit-like fields map to `provider-rate-limit`, anything else
/// to `provider-unavailable`. The provider's message is never read.
fn stream_error(error: &Json) -> ProviderError {
    let fields: String = ["type", "code", "status"]
        .iter()
        .filter_map(|key| match error.get(key) {
            Some(Json::String(text)) => Some(text.to_lowercase()),
            Some(Json::Number(number)) => Some(number.to_string()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join(" ");
    let limited = ["rate", "429", "exhausted", "overload"]
        .iter()
        .any(|needle| fields.contains(needle));
    ProviderError::new(if limited {
        ErrorCode::ProviderRateLimit
    } else {
        ErrorCode::ProviderUnavailable
    })
}

/// What one SSE `data` payload meant.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Flow {
    /// Keep reading.
    More,
    /// A terminal event arrived.
    Done,
}

/// Streamed chunk reader. It tolerates the dialects: missing `index`/`id`, whole calls in one
/// chunk, usage in any chunk or none, no `[DONE]` after a finish reason.
#[derive(Debug, Default)]
pub(super) struct ChunkReader {
    ids: NewCallIds,
    calls: CallAccumulator,
    /// The last usage reported.
    usage: Option<Usage>,
    finish: Option<String>,
}

impl ChunkReader {
    /// A reader for the reply that follows `messages`.
    pub(super) fn after(messages: &[Message]) -> Self {
        Self {
            ids: NewCallIds::after(messages),
            ..Self::default()
        }
    }
}

impl super::Reader for ChunkReader {
    /// Reads one SSE `data` payload, pushing the text and new token counts it carries onto `out`.
    fn feed(&mut self, data: &str, out: &mut Vec<StreamEvent>) -> Result<Flow, ProviderError> {
        if data.trim() == "[DONE]" {
            return Ok(Flow::Done);
        }
        let Ok(Json::Object(mut chunk)) = serde_json::from_str::<Json>(data) else {
            return Err(stream_failure());
        };
        if let Some(error) = chunk.get("error").filter(|e| !e.is_null()) {
            return Err(stream_error(error));
        }
        if let Some(Json::Object(usage)) = chunk.remove("usage") {
            let usage = to_usage(Some(&usage));
            // At once, so a reply that breaks off still counts it.
            if self.usage.as_ref() != Some(&usage) {
                self.usage = Some(usage.clone());
                out.push(StreamEvent::Usage(usage));
            }
        }
        let Some(Json::Object(choice)) = chunk.get("choices").and_then(|c| c.get(0)) else {
            return Ok(Flow::More);
        };
        let delta = choice.get("delta").filter(|d| d.is_object());
        let text = delta_text(delta.and_then(|d| d.get("content")));
        if !text.is_empty() {
            out.push(StreamEvent::TextDelta(text));
        }
        if let Some(Json::Array(fragments)) = delta.and_then(|d| d.get("tool_calls")) {
            for fragment in fragments {
                self.calls.add(fragment)?;
            }
        }
        if let Some(finish) = choice
            .get("finish_reason")
            .and_then(Json::as_str)
            .filter(|f| !f.is_empty())
        {
            if finish == "error" {
                return Err(ProviderError::new(ErrorCode::ProviderUnavailable));
            }
            self.finish = Some(finish.to_owned());
        }
        Ok(Flow::More)
    }

    /// Ends the call: the tool calls, an estimated usage when none was reported, and the stop. Without `[DONE]`, only an end after
    /// a finish reason is complete.
    fn finish(self, flow: Flow) -> Result<Vec<StreamEvent>, ProviderError> {
        if flow == Flow::More && self.finish.is_none() {
            return Err(stream_failure());
        }
        let mut events = self.calls.into_events(self.ids)?;
        let reason = self
            .finish
            .as_deref()
            .map_or(StopReason::Other, stop_reason);
        // Some endpoints report `stop` for a reply that carries calls.
        let reason = if !events.is_empty() && reason == StopReason::End {
            StopReason::ToolUse
        } else {
            reason
        };
        if self.usage.is_none() {
            events.push(StreamEvent::Usage(to_usage(None)));
        }
        events.push(StreamEvent::Stop {
            reason,
            category: None,
        });
        Ok(events)
    }
}

#[derive(Debug, Clone, Copy)]
pub(super) enum ModelList {
    Chat,
    Responses { official: bool },
}

fn model_info(entry: &Json, list: ModelList) -> Option<ModelInfo> {
    let id = entry
        .get("id")
        .and_then(Json::as_str)
        .filter(|id| !id.is_empty())?;
    if let Some(Json::Object(capabilities)) = entry.get("capabilities")
        && (capabilities.get("function_calling") == Some(&json!(false))
            || (matches!(list, ModelList::Chat)
                && capabilities.get("completion_chat") == Some(&json!(false))))
    {
        return None;
    }
    let label = ["display_name", "name"]
        .iter()
        .find_map(|key| {
            entry
                .get(*key)
                .and_then(Json::as_str)
                .filter(|l| !l.is_empty())
        })
        .unwrap_or(id);
    let info = ModelInfo::new(id, label);
    if let ModelList::Responses { official } = list {
        super::responses::select_model(info, official)
    } else {
        Some(info)
    }
}

/// The models of a `/models` body that can chat and call tools.
pub(super) fn models_from(body: &Json, list: ModelList) -> Vec<ModelInfo> {
    body.get("data")
        .and_then(Json::as_array)
        .into_iter()
        .flatten()
        .filter_map(|entry| model_info(entry, list))
        .collect()
}
