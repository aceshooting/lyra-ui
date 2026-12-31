//! The pure Chat Completions mapping: neutral history and request to a JSON body, streamed chunks
//! to neutral events, and a model list to [`ModelInfo`]. No I/O happens here.

use std::collections::HashMap;

use serde_json::{Map, json};

use crate::call_ids::{NewCallIds, SentCallIds};
use crate::connector::{ModelInfo, ModelRequest, ProviderError, StopReason, StreamEvent};
use crate::types::{Effort, ErrorCode, Json, Message, Part, Reasoning, Role, Usage};

/// Ceiling for the tool-call argument text (UTF-16 units, as the TypeScript connector counts) a
/// single streamed reply may accumulate.
pub(super) const MAX_ARGUMENT_CHARS: usize = 4_194_304;

/// Ceiling for the thinking text (UTF-16 units) a single streamed reply may accumulate.
pub(super) const MAX_THINKING_CHARS: usize = 4_194_304;

/// Ceiling for the thinking blocks a single streamed reply may accumulate.
pub(super) const MAX_THINKING_BLOCKS: usize = 256;

/// Ceiling for the tool calls a single streamed reply may carry.
pub(super) const MAX_TOOL_CALLS: usize = 64;

/// Provider block for what an endpoint attaches to a call and wants back with it, such as Gemini's
/// thought signature.
const CALL_EXTRA: &str = "tool-call-extra";

/// Provider block for streamed Chat Completions `reasoning_content` (DeepSeek, Kimi and other
/// thinking models) that must be replayed verbatim on subsequent assistant turns.
const REASONING_CONTENT: &str = "reasoning-content";

/// Placeholder text inserted when replaying an empty assistant message without tool calls to
/// endpoints (such as Mistral) that reject empty assistant turns.
const DONE_PLACEHOLDER: &str = "(done)";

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
    /// Default effort sent when the request omits `effort`.
    pub default_reasoning_effort: Option<Effort>,
    /// Send `prompt_cache_key` when the request provides one.
    pub prompt_cache_key: bool,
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
            default_reasoning_effort: None,
            prompt_cache_key: false,
            max_tokens_param: MaxTokensParam::MaxTokens,
            strict_call_ids: false,
        }
    }
}

pub(super) fn stream_failure() -> ProviderError {
    ProviderError::new(ErrorCode::ProviderStream)
}

/// Models that only switch reasoning on (`"high"`) or off (`"none"`), rejecting intermediate
/// values such as `"low"` or `"medium"`.
fn is_binary_reasoning_model(model: &str) -> bool {
    let lower = model.to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "mistral-small-2603"
            | "mistral-small-4"
            | "mistral-medium-3-5"
            | "mistral-small-latest"
            | "mistral-medium-latest"
    ) || lower.starts_with("mistral-small-2603-")
        || lower.starts_with("mistral-small-4-")
        || lower.starts_with("mistral-medium-3-5-")
}

/// Least reasoning accepted by `model` when retrying after a cut or pre-output stream failure.
pub(super) fn light_effort_value(model: &str) -> &'static str {
    if is_binary_reasoning_model(model) {
        "none"
    } else {
        "low"
    }
}

/// Efforts above `high` clamp to `high`, the strongest value every compatible endpoint accepts.
/// Models that only switch reasoning on or off map `low` and `medium` to `none`.
fn effort_value(model: &str, effort: Effort) -> &'static str {
    if is_binary_reasoning_model(model) {
        match effort {
            Effort::Low | Effort::Medium => "none",
            Effort::High | Effort::Xhigh | Effort::Max => "high",
        }
    } else {
        match effort {
            Effort::Low => "low",
            Effort::Medium => "medium",
            Effort::High | Effort::Xhigh | Effort::Max => "high",
        }
    }
}

/// Whether the first attempt sends `reasoning_effort` with an active (non-`"none"`) level that
/// can be lowered on retry.
pub(super) fn can_downgrade_reasoning_effort(req: &ModelRequest, opts: BodyOptions) -> bool {
    opts.reasoning_effort
        && req
            .effort
            .or(opts.default_reasoning_effort)
            .is_some_and(|effort| effort_value(&req.model, effort) != "none")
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

/// Validates a stored `thinking` provider block before replaying it in an assistant `content`
/// array. Only `type: "thinking"` blocks carrying text sub-items (and optional `closed` or
/// `signature` metadata) are accepted, so untrusted history cannot smuggle images, documents,
/// audio or forged tool calls.
fn replayed_thinking(block: &Json) -> Option<Json> {
    let obj = block.as_object()?;
    if obj.get("type").and_then(Json::as_str) != Some("thinking") {
        return None;
    }
    let items = obj.get("thinking").and_then(Json::as_array)?;
    let mut clean_items = Vec::with_capacity(items.len());
    for item in items {
        let item_obj = item.as_object()?;
        if item_obj.len() != 2 || item_obj.get("type").and_then(Json::as_str) != Some("text") {
            return None;
        }
        let text = item_obj.get("text").and_then(Json::as_str)?;
        clean_items.push(json!({ "type": "text", "text": text }));
    }
    let mut clean = Map::new();
    clean.insert("type".into(), json!("thinking"));
    clean.insert("thinking".into(), Json::Array(clean_items));
    for (key, value) in obj {
        match key.as_str() {
            "type" | "thinking" => {}
            "closed" => {
                clean.insert("closed".into(), Json::Bool(value.as_bool()?));
            }
            "signature" => {
                clean.insert("signature".into(), Json::String(value.as_str()?.to_owned()));
            }
            _ => return None,
        }
    }
    Some(Json::Object(clean))
}

/// Validates a stored `reasoning-content` provider block before replaying it as the top-level
/// `reasoning_content` string on an assistant message (required by DeepSeek and Kimi thinking
/// models on multi-turn tool calls). Only an object carrying `type: "reasoning-content"` and a
/// string `text` is accepted.
fn replayed_reasoning_content(block: &Json) -> Option<&str> {
    let obj = block.as_object()?;
    if obj.len() != 2 || obj.get("type").and_then(Json::as_str) != Some(REASONING_CONTENT) {
        return None;
    }
    obj.get("text").and_then(Json::as_str)
}

/// Neutral history to Chat Completions messages: text parts join into one `content` string (or an
/// ordered content array when the assistant message carries validated `thinking` blocks from this
/// provider), tool calls become `assistant.tool_calls` (non-object input sent as `{}`), each tool
/// result its own `role: "tool"` message, and opaque `provider` parts are dropped except what the
/// endpoint named `provider` attached to its own calls or streamed as `thinking` or
/// `reasoning_content`. Ids it would refuse are renamed.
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
        let mut pending_text = String::new();
        let mut content_blocks = Vec::new();
        let mut has_thinking = false;
        let mut reasoning_content = String::new();
        let mut calls = Vec::new();
        let extras = call_extras(message, provider);
        for part in &message.parts {
            match part {
                Part::Text { text: piece } => {
                    text.push_str(piece);
                    pending_text.push_str(piece);
                }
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
                    name,
                    output,
                    is_error,
                } => {
                    let mut entry = Map::new();
                    entry.insert("role".into(), json!("tool"));
                    entry.insert("tool_call_id".into(), json!(ids.result(id)));
                    if opts.strict_call_ids && !name.is_empty() {
                        entry.insert("name".into(), json!(name));
                    }
                    entry.insert("content".into(), json!(tool_content(output, *is_error)));
                    out.push(Json::Object(entry));
                }
                Part::Provider {
                    provider: by,
                    block,
                } if message.role == Role::Assistant && by == provider => {
                    if let Some(thinking) = replayed_thinking(block) {
                        if !pending_text.is_empty() {
                            content_blocks.push(
                                json!({ "type": "text", "text": std::mem::take(&mut pending_text) }),
                            );
                        }
                        has_thinking = true;
                        content_blocks.push(thinking);
                    } else if let Some(reasoning) = replayed_reasoning_content(block) {
                        reasoning_content.push_str(reasoning);
                    }
                }
                Part::Provider { .. } => {}
            }
        }
        match message.role {
            Role::Assistant => {
                if has_thinking {
                    if !pending_text.is_empty() {
                        content_blocks.push(json!({ "type": "text", "text": pending_text }));
                    }
                    if opts.strict_call_ids && calls.is_empty() && text.trim().is_empty() {
                        content_blocks
                            .retain(|item| item.get("type").and_then(Json::as_str) != Some("text"));
                        content_blocks.push(json!({ "type": "text", "text": DONE_PLACEHOLDER }));
                    }
                    let mut entry = Map::new();
                    entry.insert("role".into(), json!("assistant"));
                    entry.insert("content".into(), Json::Array(content_blocks));
                    if !reasoning_content.is_empty() {
                        entry.insert("reasoning_content".into(), Json::String(reasoning_content));
                    }
                    if !calls.is_empty() {
                        entry.insert("tool_calls".into(), Json::Array(calls));
                    }
                    out.push(Json::Object(entry));
                } else if !text.is_empty() || !calls.is_empty() || !reasoning_content.is_empty() {
                    let mut entry = Map::new();
                    entry.insert("role".into(), json!("assistant"));
                    if !text.is_empty() {
                        let content =
                            if opts.strict_call_ids && calls.is_empty() && text.trim().is_empty() {
                                DONE_PLACEHOLDER.to_owned()
                            } else {
                                text
                            };
                        entry.insert("content".into(), Json::String(content));
                    } else if opts.strict_call_ids && calls.is_empty() {
                        entry.insert("content".into(), Json::String(DONE_PLACEHOLDER.to_owned()));
                    }
                    if !reasoning_content.is_empty() {
                        entry.insert("reasoning_content".into(), Json::String(reasoning_content));
                    }
                    if !calls.is_empty() {
                        entry.insert("tool_calls".into(), Json::Array(calls));
                    }
                    out.push(Json::Object(entry));
                } else if opts.strict_call_ids {
                    out.push(json!({ "role": "assistant", "content": DONE_PLACEHOLDER }));
                }
            }
            Role::User if !text.is_empty() => out.push(json!({ "role": "user", "content": text })),
            _ => {}
        }
    }
    out
}

/// The streamed Chat Completions request body for the endpoint named `provider`.
#[cfg(test)]
pub(super) fn request_body(req: &ModelRequest, provider: &str, opts: BodyOptions) -> Json {
    request_body_for(req, provider, opts, false)
}

/// Like [`request_body`], optionally lowering `reasoning_effort` for a retry.
pub(super) fn request_body_for(
    req: &ModelRequest,
    provider: &str,
    opts: BodyOptions,
    light_retry: bool,
) -> Json {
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
    if opts.reasoning_effort
        && let Some(effort) = req.effort.or(opts.default_reasoning_effort)
    {
        let initial = effort_value(&req.model, effort);
        let value = if light_retry && initial != "none" {
            light_effort_value(&req.model)
        } else {
            initial
        };
        body.insert("reasoning_effort".into(), json!(value));
    }
    if opts.prompt_cache_key
        && let Some(key) = req
            .prompt_cache_key
            .as_deref()
            .filter(|key| !key.is_empty())
    {
        body.insert("prompt_cache_key".into(), json!(key));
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
    let details = raw.get("prompt_tokens_details").and_then(Json::as_object);
    let cached = count(details.and_then(|d| d.get("cached_tokens")))
        .or_else(|| count(raw.get("prompt_cache_hit_tokens")))
        .or_else(|| count(raw.get("cached_tokens")));
    let cache_write = count(details.and_then(|d| d.get("cache_write_tokens")));
    Usage {
        // `prompt_tokens` includes cached reads and writes; the neutral `input` counts only uncached ones.
        input: prompt
            .unwrap_or(0)
            .saturating_sub(cached.unwrap_or(0))
            .saturating_sub(cache_write.unwrap_or(0)),
        output: output.unwrap_or(0),
        cache_read: cached.filter(|n| *n > 0),
        cache_write: cache_write.filter(|n| *n > 0),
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
/// chunk, usage in any chunk or none, no `[DONE]` after a finish reason, `delta.reasoning_content`
/// (DeepSeek, Kimi and similar) and Mistral's structured `thinking` content chunks.
#[derive(Debug, Default)]
pub(super) struct ChunkReader {
    ids: NewCallIds,
    calls: CallAccumulator,
    /// Currently open Mistral `thinking` chunk merged across consecutive deltas.
    open_thinking: Option<Map<String, Json>>,
    /// Currently open `delta.reasoning_content` text merged across consecutive deltas.
    open_reasoning: Option<String>,
    thinking_blocks: usize,
    thinking_chars: usize,
    /// Whether streamed thinking text is forwarded as [`StreamEvent::ReasoningDelta`].
    emit_reasoning: bool,
    /// The last usage reported.
    usage: Option<Usage>,
    finish: Option<String>,
}

impl ChunkReader {
    /// A reader for the reply that follows `messages`.
    #[cfg(test)]
    pub(super) fn after(messages: &[Message]) -> Self {
        Self {
            ids: NewCallIds::after(messages),
            ..Self::default()
        }
    }

    /// A reader configured for `request`.
    pub(super) fn for_request(request: &ModelRequest) -> Self {
        Self {
            ids: NewCallIds::after(&request.messages),
            emit_reasoning: request.reasoning != Reasoning::Off,
            ..Self::default()
        }
    }

    fn flush_thinking(&mut self, out: &mut Vec<StreamEvent>) {
        if let Some(block) = self.open_thinking.take() {
            out.push(StreamEvent::ProviderBlock(Json::Object(block)));
        }
    }

    fn flush_reasoning(&mut self, out: &mut Vec<StreamEvent>) {
        if let Some(text) = self.open_reasoning.take() {
            out.push(StreamEvent::ProviderBlock(
                json!({ "type": REASONING_CONTENT, "text": text }),
            ));
        }
    }

    fn push_reasoning_content(
        &mut self,
        value: Option<&Json>,
        out: &mut Vec<StreamEvent>,
    ) -> Result<(), ProviderError> {
        let Some(Json::String(text)) = value else {
            return Ok(());
        };
        if text.is_empty() {
            return Ok(());
        }
        self.thinking_chars = self
            .thinking_chars
            .saturating_add(text.encode_utf16().count());
        if self.thinking_chars > MAX_THINKING_CHARS {
            return Err(stream_failure());
        }
        if self.open_reasoning.is_none() {
            self.thinking_blocks += 1;
            if self.thinking_blocks > MAX_THINKING_BLOCKS {
                return Err(stream_failure());
            }
            self.open_reasoning = Some(String::new());
        }
        if let Some(buf) = self.open_reasoning.as_mut() {
            buf.push_str(text);
        }
        if self.emit_reasoning {
            out.push(StreamEvent::ReasoningDelta(text.clone()));
        }
        Ok(())
    }

    fn push_thinking(
        &mut self,
        item: &Map<String, Json>,
        out: &mut Vec<StreamEvent>,
    ) -> Result<(), ProviderError> {
        if self
            .open_thinking
            .as_ref()
            .and_then(|block| block.get("closed"))
            == Some(&Json::Bool(true))
        {
            self.flush_thinking(out);
        }
        if self.open_thinking.is_none() {
            self.thinking_blocks += 1;
            if self.thinking_blocks > MAX_THINKING_BLOCKS {
                return Err(stream_failure());
            }
            let mut block = Map::new();
            block.insert("type".into(), json!("thinking"));
            block.insert("thinking".into(), Json::Array(Vec::new()));
            self.open_thinking = Some(block);
        }
        let block = self
            .open_thinking
            .as_mut()
            .expect("open_thinking initialized above");
        if let Some(Json::Array(pieces)) = item.get("thinking") {
            let Some(Json::Array(parts)) = block.get_mut("thinking") else {
                return Err(stream_failure());
            };
            for piece in pieces {
                let Some(piece_obj) = piece.as_object() else {
                    continue;
                };
                if piece_obj.get("type").and_then(Json::as_str) != Some("text") {
                    continue;
                }
                let Some(text) = piece_obj.get("text").and_then(Json::as_str) else {
                    continue;
                };
                self.thinking_chars = self
                    .thinking_chars
                    .saturating_add(text.encode_utf16().count());
                if self.thinking_chars > MAX_THINKING_CHARS {
                    return Err(stream_failure());
                }
                if self.emit_reasoning && !text.is_empty() {
                    out.push(StreamEvent::ReasoningDelta(text.to_owned()));
                }
                if let Some(Json::Object(last)) = parts.last_mut()
                    && last.get("type").and_then(Json::as_str) == Some("text")
                    && let Some(Json::String(existing)) = last.get_mut("text")
                {
                    existing.push_str(text);
                } else {
                    self.thinking_blocks += 1;
                    if self.thinking_blocks > MAX_THINKING_BLOCKS {
                        return Err(stream_failure());
                    }
                    parts.push(json!({ "type": "text", "text": text }));
                }
            }
        }
        if let Some(Json::Bool(closed)) = item.get("closed") {
            block.insert("closed".into(), Json::Bool(*closed));
        }
        if let Some(Json::String(signature)) = item.get("signature") {
            self.thinking_chars = self
                .thinking_chars
                .saturating_add(signature.encode_utf16().count());
            if self.thinking_chars > MAX_THINKING_CHARS {
                return Err(stream_failure());
            }
            block.insert("signature".into(), Json::String(signature.clone()));
        }
        Ok(())
    }

    fn push_content(
        &mut self,
        content: Option<&Json>,
        out: &mut Vec<StreamEvent>,
    ) -> Result<(), ProviderError> {
        match content {
            Some(Json::String(text)) if !text.is_empty() => {
                self.flush_thinking(out);
                self.flush_reasoning(out);
                out.push(StreamEvent::TextDelta(text.clone()));
            }
            Some(Json::Array(items)) => {
                for item in items {
                    let Some(obj) = item.as_object() else {
                        continue;
                    };
                    match obj.get("type").and_then(Json::as_str) {
                        Some("text") => {
                            if let Some(text) = obj
                                .get("text")
                                .and_then(Json::as_str)
                                .filter(|t| !t.is_empty())
                            {
                                self.flush_thinking(out);
                                self.flush_reasoning(out);
                                out.push(StreamEvent::TextDelta(text.to_owned()));
                            }
                        }
                        Some("thinking") => self.push_thinking(obj, out)?,
                        _ => {}
                    }
                }
            }
            _ => {}
        }
        Ok(())
    }
}

impl super::Reader for ChunkReader {
    /// Reads one SSE `data` payload, pushing the text, thinking and new token counts it carries onto `out`.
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
        if chunk.get("object").and_then(Json::as_str) == Some("error") {
            return Err(stream_error(&Json::Object(chunk)));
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
        self.push_reasoning_content(delta.and_then(|d| d.get("reasoning_content")), out)?;
        self.push_content(delta.and_then(|d| d.get("content")), out)?;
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

    /// Ends the call: any open thinking block, the tool calls, an estimated usage when none was
    /// reported, and the stop. Without `[DONE]`, only an end after a finish reason is complete.
    fn finish(mut self, flow: Flow) -> Result<Vec<StreamEvent>, ProviderError> {
        if flow == Flow::More && self.finish.is_none() {
            return Err(stream_failure());
        }
        let mut events = Vec::new();
        self.flush_thinking(&mut events);
        self.flush_reasoning(&mut events);
        let call_events = self.calls.into_events(self.ids)?;
        let has_calls = call_events
            .iter()
            .any(|event| matches!(event, StreamEvent::ToolCall { .. }));
        events.extend(call_events);
        let reason = self
            .finish
            .as_deref()
            .map_or(StopReason::Other, stop_reason);
        // Some endpoints report `stop` for a reply that carries calls.
        let reason = if has_calls && reason == StopReason::End {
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
