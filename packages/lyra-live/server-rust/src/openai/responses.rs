//! Stateless Responses requests. Only encrypted reasoning and message phases belonging to this
//! provider are sent back alongside the neutral history.

mod reader;
#[cfg(test)]
mod tests;

use std::fmt;
use std::sync::Arc;

use serde_json::{Map, json};

use super::{OpenAiCompatibleConnector, OpenAiPreset, wire};
use crate::call_ids::SentCallIds;
use crate::connector::{BoxFuture, Connector, EventStream, ModelInfo, ModelRequest, ProviderError};
use crate::settings::ConfigError;
use crate::types::{Effort, Json, Message, Part, Reasoning, Role};
use reader::ResponseReader;

type BodyHook = Arc<dyn Fn(&str) -> Option<Map<String, Json>> + Send + Sync>;

/// A streaming OpenAI Responses connector. The API root defaults to
/// <https://api.openai.com/v1>. Requests disable provider storage and carry the conversation,
/// including encrypted reasoning from earlier rounds. Model discovery uses GET /models.
/// Use [crate::ProviderConfig::models] and [crate::ProviderConfig::label] for a curated
/// model list and display name.
#[derive(Clone)]
pub struct OpenAiResponsesConnector {
    inner: OpenAiCompatibleConnector,
    extra: Option<BodyHook>,
    no_reasoning: bool,
}

impl fmt::Debug for OpenAiResponsesConnector {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("OpenAiResponsesConnector")
            .field("base_url", &self.inner.base_url())
            .finish_non_exhaustive()
    }
}

impl OpenAiResponsesConnector {
    /// A native Responses connector for the OpenAI API.
    ///
    /// # Errors
    ///
    /// Returns [ConfigError] for an empty or invalid key or if the client cannot be built.
    pub fn new(api_key: impl Into<String>) -> Result<Self, ConfigError> {
        Ok(Self {
            inner: OpenAiPreset::OpenAi.connector(Some(api_key.into()), None)?,
            extra: None,
            no_reasoning: false,
        })
    }

    /// Override the API root, keeping the Responses protocol even on a gateway.
    ///
    /// # Errors
    ///
    /// Returns [ConfigError] for an invalid HTTP(S) URL, credentials, query or fragment.
    pub fn base_url(mut self, url: &str) -> Result<Self, ConfigError> {
        self.inner.set_base_url(url)?;
        Ok(self)
    }

    /// Add model-specific top-level fields. The model, conversation, tool definitions,
    /// reasoning, streaming, storage and output limit remain under connector control.
    #[must_use]
    pub fn extra_body(
        mut self,
        extra: impl Fn(&str) -> Option<Map<String, Json>> + Send + Sync + 'static,
    ) -> Self {
        self.extra = Some(Arc::new(extra));
        self
    }

    /// Metadata for a configured model, including known Responses reasoning efforts.
    #[must_use]
    pub fn model_info(&self, id: &str) -> ModelInfo {
        self.inner.model_info(id)
    }

    /// Request effort "none" on supported models when the caller supplied no effort.
    #[must_use]
    pub fn with_no_reasoning(mut self) -> Self {
        self.no_reasoning = true;
        self
    }

    fn body(&self, request: &ModelRequest) -> Json {
        let mut result = body(request, &self.inner, self.no_reasoning);
        if let Some(fields) = self.extra.as_ref().and_then(|hook| hook(&request.model)) {
            for (key, value) in fields {
                if !matches!(
                    key.as_str(),
                    "model"
                        | "input"
                        | "instructions"
                        | "previous_response_id"
                        | "conversation"
                        | "tools"
                        | "reasoning"
                        | "include"
                        | "store"
                        | "stream"
                        | "max_output_tokens"
                        | "background"
                ) {
                    result[key] = value;
                }
            }
        }
        result
    }
}

impl Connector for OpenAiResponsesConnector {
    fn provider(&self) -> &str {
        self.inner.provider()
    }

    fn stream(&self, request: ModelRequest) -> EventStream {
        stream(&self.inner, &request, self.body(&request))
    }

    fn list_models(&self) -> Option<BoxFuture<'_, Result<Vec<ModelInfo>, ProviderError>>> {
        self.inner.list_models()
    }
}

pub(super) fn stream(
    connector: &OpenAiCompatibleConnector,
    request: &ModelRequest,
    body: Json,
) -> EventStream {
    let messages = request.messages.clone();
    connector.post_with(
        "responses",
        move |_| body.clone(),
        move || ResponseReader::after(&messages),
        false,
    )
}

/// Normalize only a dated snapshot suffix. A gateway alias with a similar prefix may have
/// entirely different capabilities.
fn family(model: &str) -> &str {
    let Some((base, suffix)) = model.split_at_checked(model.len().saturating_sub(11)) else {
        return model;
    };
    if suffix.len() == 11
        && suffix.bytes().enumerate().all(|(i, b)| match i {
            0 | 5 | 8 => b == b'-',
            _ => b.is_ascii_digit(),
        })
    {
        base
    } else {
        model
    }
}

fn supports_max(model: &str) -> bool {
    matches!(
        model,
        "gpt-5.6-terra"
            | "gpt-6-luna"
            | "gpt-6.1-terra"
            | "gpt-6.1-sol"
            | "gpt-6.2-sol"
            | "gpt-6.2-astra"
            | "gpt-6.3-astra"
    )
}

pub(super) fn model_efforts(id: &str) -> &'static [Effort] {
    match family(id) {
        "gpt-5-pro" => &[Effort::High],
        "gpt-5" | "gpt-5-mini" | "gpt-5-nano" | "gpt-5.1" => &Effort::ALL[..3],
        "gpt-5.2-pro" | "gpt-5.4-pro" | "gpt-5.5-pro" => &Effort::ALL[1..4],
        "gpt-5.2" | "gpt-5.4" | "gpt-5.4-mini" | "gpt-5.4-nano" | "gpt-5.5" => &Effort::ALL[..4],
        name if supports_max(name) => &Effort::ALL,
        _ => &[],
    }
}

pub(super) fn select_model(mut model: ModelInfo, official: bool) -> Option<ModelInfo> {
    let id = model.id.to_ascii_lowercase();
    if official
        && (id.starts_with("text-")
            || id.starts_with("computer-use-")
            || id.split(['-', '.', '_', ':', '/']).any(|segment| {
                matches!(
                    segment,
                    "audio"
                        | "image"
                        | "embedding"
                        | "embeddings"
                        | "realtime"
                        | "transcribe"
                        | "transcription"
                        | "tts"
                        | "moderation"
                        | "whisper"
                        | "sora"
                        | "dall"
                        | "search"
                        | "deep"
                        | "diarize"
                )
            }))
    {
        return None;
    }
    model.efforts = model_efforts(&model.id).to_vec();
    Some(model)
}

fn effort(id: &str, chosen: Option<Effort>, none: bool) -> Option<&'static str> {
    if let Some(value) = chosen {
        let levels = model_efforts(id);
        let min = levels.first().copied().unwrap_or(Effort::Low);
        let max = levels.last().copied().unwrap_or(Effort::Xhigh);
        return Some(value.clamp(min, max).as_str());
    }
    (none
        && matches!(
            family(id),
            "gpt-5.1"
                | "gpt-5.2"
                | "gpt-5.4"
                | "gpt-5.4-mini"
                | "gpt-5.4-nano"
                | "gpt-5.5"
                | "gpt-5.6-terra"
                | "gpt-6-luna"
                | "gpt-6.1-terra"
        ))
    .then_some("none")
}

pub(super) fn body(req: &ModelRequest, connector: &OpenAiCompatibleConnector, none: bool) -> Json {
    let model = family(&req.model);
    let mut input = Vec::new();
    if !req.system.is_empty() {
        let mut text = json!({"type":"input_text","text":req.system});
        if supports_max(model) && super::official_host(connector.base_url()) {
            text["prompt_cache_breakpoint"] = json!({"mode":"explicit"});
        }
        input.push(json!({"role":"developer","content":[text]}));
    }
    input.extend(input_items(&req.messages, connector.provider()));
    let mut body = json!({
        "model": req.model, "input": input, "max_output_tokens": req.max_tokens,
        "store": false, "stream": true, "include": ["reasoning.encrypted_content"],
    });
    let mut reasoning = Map::new();
    if let Some(value) = effort(&req.model, req.effort, none) {
        reasoning.insert("effort".into(), json!(value));
    }
    if req.reasoning != Reasoning::Off {
        reasoning.insert("summary".into(), json!("auto"));
    }
    if !reasoning.is_empty() {
        body["reasoning"] = Json::Object(reasoning);
    }
    if !req.tools.is_empty() {
        let mut tools: Vec<_> = req.tools.iter().collect();
        tools.sort_by(|a, b| a.name.cmp(&b.name));
        body["tools"] = tools
            .into_iter()
            .map(|tool| {
                json!({
                    "type":"function", "name":tool.name, "description":tool.description,
                    "parameters":tool.input_schema, "strict":false,
                })
            })
            .collect();
    }
    body
}

const PHASE: &str = "message-phase";

fn phase(item: &Json) -> Option<&str> {
    item["phase"]
        .as_str()
        .filter(|value| matches!(*value, "commentary" | "final_answer"))
}

fn encrypted(item: &Json) -> Option<Json> {
    let id = item["id"].as_str()?;
    let encrypted = item["encrypted_content"].as_str()?;
    if item["type"] != "reasoning" || id.is_empty() || encrypted.is_empty() {
        return None;
    }
    let mut summary = Vec::new();
    for part in item["summary"].as_array()? {
        if part["type"] != "summary_text" {
            return None;
        }
        let text = part["text"].as_str()?;
        summary.push(json!({"type":"summary_text","text":text}));
    }
    Some(json!({"type":"reasoning","id":id,"summary":summary,"encrypted_content":encrypted}))
}

fn input_items(messages: &[Message], provider: &str) -> Vec<Json> {
    let mut ids = SentCallIds::new(|id| {
        (1..=64).contains(&id.len())
            && id
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
    });
    let mut input = Vec::new();
    for message in messages {
        let start = input.len();
        let assistant = message.role == Role::Assistant;
        let role = if assistant { "assistant" } else { "user" };
        let mut pending_phase = None;
        let mut content = String::new();
        let mut late = Vec::new();
        let flush = |input: &mut Vec<Json>, text: &mut String, phase: Option<&str>| {
            if !text.is_empty() {
                let mut item = json!({"role":role,"content":text.as_str()});
                if let Some(value) = phase {
                    item["phase"] = json!(value);
                }
                input.push(item);
                text.clear();
            }
        };
        for part in &message.parts {
            match part {
                Part::Provider {
                    provider: owner,
                    block,
                } if assistant && owner == provider => {
                    if block["type"] == PHASE {
                        // Invalid markers have no effect. A valid trailing marker consumes
                        // the pending phase even when the message contains no text.
                        let Some(value) = phase(block) else { continue };
                        if block["position"] == "after" {
                            flush(&mut input, &mut content, Some(value));
                            pending_phase = None;
                        } else {
                            flush(&mut input, &mut content, pending_phase.take());
                            pending_phase = Some(value);
                        }
                    } else if let Some(item) = encrypted(block) {
                        if !block["output_index"].is_null() {
                            late.push(item["id"].clone());
                        }
                        // Late reasoning carries a position among replayable items only.
                        // Keep unflushed text available for a phase arriving after it.
                        if let Some(at) = block["output_index"]
                            .as_u64()
                            .and_then(|i| usize::try_from(i).ok())
                            .and_then(|i| start.checked_add(i))
                            .filter(|i| *i <= input.len())
                        {
                            input.insert(at, item);
                        } else {
                            flush(&mut input, &mut content, pending_phase.take());
                            input.push(item);
                        }
                    }
                }
                Part::Text { text } if message.role != Role::Tool => content.push_str(text),
                Part::ToolCall {
                    id,
                    name,
                    input: args,
                } if assistant => {
                    flush(&mut input, &mut content, pending_phase.take());
                    let arguments = if args.is_object() {
                        args.to_string()
                    } else {
                        "{}".into()
                    };
                    input.push(json!({"type":"function_call","name":name,
                        "call_id":ids.call(id),"arguments":arguments}));
                }
                Part::ToolResult {
                    id,
                    output,
                    is_error,
                    ..
                } if message.role == Role::Tool => {
                    input.push(
                        json!({"type":"function_call_output","call_id":ids.result(id),
                        "output":wire::tool_content(output,*is_error)}),
                    );
                }
                _ => {}
            }
        }
        flush(&mut input, &mut content, pending_phase);
        // An interrupted reasoning item has no following assistant message or call to replay. Late
        // reasoning always had one: its text was joined with the text before it, so it goes before both.
        let mut kept = Vec::new();
        while let Some(item) = input.pop_if(|item| item["type"] == "reasoning") {
            if late.contains(&item["id"]) {
                kept.insert(0, item);
            }
        }
        if input.len() > start && input.last().is_some_and(|item| item["role"] == "assistant") {
            let at = input.len() - 1;
            input.splice(at..at, kept);
        }
    }
    input
}
