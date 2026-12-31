//! Anthropic Messages API connector over HTTPS and SSE. It maps the neutral history onto
//! Anthropic content blocks, streams one model call into neutral events, and replays reasoning
//! and server-tool blocks unchanged so their signatures and encrypted content stay valid.

use std::collections::{BTreeMap, HashMap, VecDeque};
use std::fmt;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use futures::StreamExt;
use reqwest::header::{CONTENT_TYPE, HeaderMap, HeaderName, HeaderValue};
use serde_json::{Map, json};

use crate::call_ids::{NewCallIds, SentCallIds};
use crate::connector::{
    BoxFuture, Connector, EventStream, HttpFailure, ModelInfo, ModelRequest, ProviderError,
    RetryPolicy, RetryUsage, StopReason, StreamEvent, is_retryable_http_failure,
    is_retryable_stream_error, parse_retry_after, push_buffered_events, retry_delay,
};
use crate::settings::{ConfigError, MAX_TURN_TIMEOUT, is_plain_http_url};
use crate::sse::{self, SseEvent};
use crate::types::{Effort, ErrorCode, Json, Message, Part, Reasoning, Role, Usage};

const PROVIDER: &str = "anthropic";
const DEFAULT_BASE_URL: &str = "https://api.anthropic.com";
const PROTECTED_FIELDS: [&str; 5] = ["model", "messages", "system", "tools", "stream"];
const MAX_BLOCK_CHARS: usize = 4_194_304;
const MAX_BLOCKS: usize = 256;
const TITLES_BETA: &str = "thinking-display-titles-2026-12-01";
/// How many models a connector remembers as refusing titles.
const MAX_REFUSED_MODELS: usize = 64;
const MAX_TOOL_CALLS: usize = 64;
const MAX_MODELS_BYTES: usize = 4_194_304;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
/// Also covers the wait for the first token, which a self-hosted model can need minutes for, so it
/// never ends a request before the turn timeout does.
const READ_TIMEOUT: Duration = MAX_TURN_TIMEOUT;
const MODELS_TIMEOUT: Duration = Duration::from_secs(30);
const X_API_KEY: HeaderName = HeaderName::from_static("x-api-key");
const ANTHROPIC_VERSION: HeaderName = HeaderName::from_static("anthropic-version");

/// One Anthropic server tool, such as web search. `kind` is the provider's versioned tool type;
/// `options` adds further tool fields but never replaces `type`, `name`, `max_uses` or
/// `allowed_callers`.
#[derive(Debug, Clone, PartialEq)]
pub struct AnthropicServerTool {
    /// The versioned tool type, for example `web_search_20260209`.
    pub kind: String,
    /// Uses allowed per request.
    pub max_uses: Option<u32>,
    /// Further tool fields.
    pub options: Map<String, Json>,
}

impl AnthropicServerTool {
    /// Web search (`web_search_20260209`), at most `max_uses` per request.
    #[must_use]
    pub fn web_search(max_uses: u32) -> Self {
        Self {
            kind: "web_search_20260209".to_owned(),
            max_uses: Some(max_uses),
            options: Map::new(),
        }
    }

    /// Web fetch (`web_fetch_20260209`) with cited content of at most 10000 tokens, at most
    /// `max_uses` per request.
    #[must_use]
    pub fn web_fetch(max_uses: u32) -> Self {
        let mut options = Map::new();
        options.insert("max_content_tokens".to_owned(), Json::from(10_000));
        options.insert(
            "citations".to_owned(),
            serde_json::json!({ "enabled": true }),
        );
        Self {
            kind: "web_fetch_20260209".to_owned(),
            max_uses: Some(max_uses),
            options,
        }
    }
}

type ModelHook = Arc<dyn Fn(&str) -> Vec<String> + Send + Sync>;
type BodyHook = Arc<dyn Fn(&str) -> Option<Map<String, Json>> + Send + Sync>;

/// The Anthropic connector. Its `Debug` output never shows the key.
#[derive(Clone)]
pub struct AnthropicConnector {
    version: String,
    base_url: String,
    headers: HeaderMap,
    client: reqwest::Client,
    web_search: Option<AnthropicServerTool>,
    web_fetch: Option<AnthropicServerTool>,
    betas: Option<ModelHook>,
    extra_body: Option<BodyHook>,
    retry: RetryPolicy,
    /// The models that answered 400 to a request for titles, but not to its repeat without them,
    /// ordered from least to most recently used.
    refused_titles: Arc<Mutex<Vec<String>>>,
}

impl fmt::Debug for AnthropicConnector {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("AnthropicConnector")
            .field("base_url", &self.base_url)
            .field("version", &self.version)
            .field("retry", &self.retry)
            .field("api_key", &"<redacted>")
            .finish_non_exhaustive()
    }
}

fn build_connector_client(base_url: &str) -> Result<reqwest::Client, ConfigError> {
    crate::http_client::build_for_url(base_url, |builder| {
        builder
            .connect_timeout(CONNECT_TIMEOUT)
            .read_timeout(READ_TIMEOUT)
    })
    .map_err(|_| ConfigError::new("the HTTP client could not be built"))
}

fn normalize_base_url(base_url: &str) -> Result<String, ConfigError> {
    let trimmed = base_url.trim();
    if !is_plain_http_url(trimmed) {
        return Err(ConfigError::new(
            "the Anthropic connector needs an http or https base URL without credentials, query or fragment",
        ));
    }
    Ok(trimmed.trim_end_matches('/').to_owned())
}

impl AnthropicConnector {
    /// A connector for `api_key` and the `anthropic-version` header value.
    ///
    /// # Errors
    ///
    /// [`ConfigError`] when the key or version is empty or cannot be an HTTP header value, or when
    /// the HTTP client cannot be built.
    pub fn new(
        api_key: impl Into<String>,
        version: impl Into<String>,
    ) -> Result<Self, ConfigError> {
        let api_key = api_key.into();
        let version = version.into();
        if api_key.is_empty() {
            return Err(ConfigError::new("the Anthropic connector needs an API key"));
        }
        if version.is_empty() {
            return Err(ConfigError::new(
                "the Anthropic connector needs the anthropic-version value",
            ));
        }
        let mut headers = HeaderMap::new();
        let mut key_value = HeaderValue::try_from(&api_key)
            .map_err(|_| ConfigError::new("the API key holds characters a header cannot carry"))?;
        key_value.set_sensitive(true);
        headers.insert(X_API_KEY, key_value);
        let version_value = HeaderValue::try_from(&version).map_err(|_| {
            ConfigError::new("the anthropic-version holds characters a header cannot carry")
        })?;
        headers.insert(ANTHROPIC_VERSION, version_value);
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        let client = build_connector_client(DEFAULT_BASE_URL)?;
        Ok(Self {
            version,
            base_url: DEFAULT_BASE_URL.to_owned(),
            headers,
            client,
            web_search: None,
            web_fetch: None,
            betas: None,
            extra_body: None,
            retry: RetryPolicy::none(),
            refused_titles: Arc::default(),
        })
    }

    /// Sends requests to `base_url` (a gateway or, in tests, a local fake) instead of the API.
    ///
    /// # Errors
    ///
    /// [`ConfigError`] when `base_url` is not an `http` or `https` URL or carries credentials,
    /// query parameters or a fragment.
    pub fn base_url(mut self, base_url: &str) -> Result<Self, ConfigError> {
        let base_url = normalize_base_url(base_url)?;
        self.client = build_connector_client(&base_url)?;
        self.base_url = base_url;
        Ok(self)
    }

    /// Offers provider-run web search and fetch after the caller's tools.
    #[must_use]
    pub fn server_tools(
        mut self,
        web_search: Option<AnthropicServerTool>,
        web_fetch: Option<AnthropicServerTool>,
    ) -> Self {
        self.web_search = web_search;
        self.web_fetch = web_fetch;
        self
    }

    /// Chooses `anthropic-beta` flags per model; sent comma-joined only when non-empty.
    #[must_use]
    pub fn betas(mut self, betas: impl Fn(&str) -> Vec<String> + Send + Sync + 'static) -> Self {
        self.betas = Some(Arc::new(betas));
        self
    }

    /// Adds request fields per model; they never replace `model`, `messages`, `system`, `tools`
    /// or `stream`.
    #[must_use]
    pub fn extra_body(
        mut self,
        extra: impl Fn(&str) -> Option<Map<String, Json>> + Send + Sync + 'static,
    ) -> Self {
        self.extra_body = Some(Arc::new(extra));
        self
    }

    /// Sets the bounded retry policy for transient overload and pre-output stream failures.
    /// Out-of-range values clamp to safe ceilings.
    #[must_use]
    pub fn retry_policy(mut self, policy: RetryPolicy) -> Self {
        self.retry = policy.clamped();
        self
    }

    /// The request of one model call.
    fn call(&self, req: &ModelRequest) -> reqwest::RequestBuilder {
        let beta = (req.reasoning == Reasoning::Titles).then_some(TITLES_BETA);
        self.request(reqwest::Method::POST, "/v1/messages", &req.model, beta)
            .body(self.body(req).to_string())
    }

    /// Sends one model call. A model that answers a request for titles with 400 is asked once more
    /// without them, and never again unless that is refused too.
    async fn open_once(&self, req: &mut ModelRequest) -> Result<reqwest::Response, HttpFailure> {
        let refused = || {
            self.refused_titles
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
        };
        if req.reasoning == Reasoning::Titles {
            let mut refused = refused();
            if let Some(position) = refused.iter().position(|model| model == &req.model) {
                let model = refused.remove(position);
                refused.push(model);
                req.reasoning = Reasoning::Off;
            }
        }
        match send(self.call(req), self.retry.max_delay).await {
            Err(HttpFailure { error, .. })
                if req.reasoning == Reasoning::Titles && error.status == Some(400) =>
            {
                req.reasoning = Reasoning::Off;
                let result = send(self.call(req), self.retry.max_delay).await;
                // Remember only after the plain repeat is accepted or fails without an HTTP status
                // (transport failure, so the turn's retry skips titles); an HTTP refusal without
                // titles means titles were not the reason, so leave the cache untouched.
                if matches!(
                    &result,
                    Ok(_)
                        | Err(HttpFailure {
                            error: ProviderError { status: None, .. },
                            ..
                        })
                ) {
                    let mut refused = refused();
                    if let Some(position) = refused.iter().position(|model| model == &req.model) {
                        let model = refused.remove(position);
                        refused.push(model);
                    } else {
                        if refused.len() >= MAX_REFUSED_MODELS {
                            refused.remove(0);
                        }
                        refused.push(req.model.clone());
                    }
                }
                result
            }
            result => result,
        }
    }

    fn request(
        &self,
        method: reqwest::Method,
        path: &str,
        model: &str,
        beta: Option<&str>,
    ) -> reqwest::RequestBuilder {
        let mut builder = self
            .client
            .request(method, format!("{}{path}", self.base_url))
            .headers(self.headers.clone());
        let betas = self
            .betas
            .as_ref()
            .map(|hook| hook(model))
            .unwrap_or_default();
        let betas: Vec<String> = betas
            .into_iter()
            .chain(beta.map(str::to_owned))
            .filter(|b| !b.is_empty())
            .collect();
        if !betas.is_empty() {
            builder = builder.header("anthropic-beta", betas.join(","));
        }
        builder
    }

    fn body(&self, req: &ModelRequest) -> Json {
        let mut specs = req.tools.clone();
        specs.sort_by(|a, b| a.name.cmp(&b.name));
        let mut tools: Vec<Json> = specs
            .into_iter()
            .map(|t| json!({ "name": t.name, "description": t.description, "input_schema": t.input_schema }))
            .collect();
        if req.server_tools {
            if let Some(tool) = &self.web_search {
                tools.push(server_tool("web_search", tool));
            }
            if let Some(tool) = &self.web_fetch {
                tools.push(server_tool("web_fetch", tool));
            }
        }
        let mut body = Map::new();
        body.insert("model".into(), json!(req.model));
        body.insert("max_tokens".into(), json!(req.max_tokens));
        body.insert("stream".into(), json!(true));
        // One 1-hour breakpoint after the frozen tools + system prefix; automatic caching follows the history.
        if !req.system.is_empty() {
            body.insert(
                "system".into(),
                json!([{ "type": "text", "text": req.system, "cache_control": { "type": "ephemeral", "ttl": "1h" } }]),
            );
        }
        if !tools.is_empty() {
            body.insert("tools".into(), Json::Array(tools));
        }
        body.insert(
            "messages".into(),
            Json::Array(to_anthropic_messages(&req.messages)),
        );
        body.insert("cache_control".into(), json!({ "type": "ephemeral" }));
        if req.effort.is_some() || req.reasoning != Reasoning::Off {
            let display = match req.reasoning {
                Reasoning::Off => "omitted",
                Reasoning::Titles => "titles",
                Reasoning::Summary => "summarized",
            };
            body.insert(
                "thinking".into(),
                json!({ "type": "adaptive", "display": display }),
            );
        }
        if let Some(effort) = req.effort {
            body.insert("output_config".into(), json!({ "effort": effort.as_str() }));
        }
        if let Some(extra) = self.extra_body.as_ref().and_then(|hook| hook(&req.model)) {
            for (key, value) in extra {
                if !PROTECTED_FIELDS.contains(&key.as_str()) {
                    body.insert(key, value);
                }
            }
        }
        Json::Object(body)
    }
}

fn server_tool(name: &str, tool: &AnthropicServerTool) -> Json {
    let mut out = tool.options.clone();
    out.insert("type".into(), json!(tool.kind));
    out.insert("name".into(), json!(name));
    if let Some(uses) = tool.max_uses {
        out.insert("max_uses".into(), json!(uses));
    }
    out.insert("allowed_callers".into(), json!(["direct"]));
    Json::Object(out)
}

/// Whether a stored provider block may go back to the API: only the types it streams itself, so a
/// history cannot smuggle in a document, an image or a forged tool result.
fn is_replayed(block: &Json) -> bool {
    match block.get("type").and_then(Json::as_str).unwrap_or("") {
        "thinking" | "redacted_thinking" | "server_tool_use" | "mcp_tool_use" | "compaction"
        | "fallback" => true,
        other => other.strip_suffix("_tool_result").is_some_and(|name| {
            (1..=64).contains(&name.len())
                && name.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')
        }),
    }
}

/// Whether the API accepts `id` for a call.
fn is_call_id(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn part_to_block<'a>(role: Role, part: &'a Part, ids: &mut SentCallIds<'a>) -> Option<Json> {
    match part {
        // The API rejects empty text blocks.
        Part::Text { text } => (!text.is_empty()).then(|| json!({ "type": "text", "text": text })),
        Part::ToolCall { id, name, input } => {
            // Unparseable input is kept as a string in history; the API accepts only an object.
            let input = if input.is_object() {
                input.clone()
            } else {
                json!({})
            };
            Some(json!({ "type": "tool_use", "id": ids.call(id), "name": name, "input": input }))
        }
        Part::ToolResult {
            id,
            output,
            is_error,
            ..
        } => {
            let content = match output {
                Json::String(text) => text.clone(),
                other => other.to_string(),
            };
            let mut block =
                json!({ "type": "tool_result", "tool_use_id": ids.result(id), "content": content });
            if *is_error {
                block["is_error"] = json!(true);
            }
            Some(block)
        }
        Part::Provider { provider, block } => {
            (role == Role::Assistant && provider == PROVIDER && is_replayed(block))
                .then(|| block.clone())
        }
    }
}

/// Neutral history to Anthropic messages: `tool` messages become `user` turns, consecutive turns
/// of one role merge, tool results lead their turn, and blocks of other providers, in other roles or
/// of types the API does not stream are dropped. Tool-call ids the API would refuse are renamed.
fn to_anthropic_messages(messages: &[Message]) -> Vec<Json> {
    let mut ids = SentCallIds::new(is_call_id);
    let mut out: Vec<(&str, Vec<Json>)> = Vec::new();
    for message in messages {
        let content: Vec<Json> = message
            .parts
            .iter()
            .filter_map(|part| part_to_block(message.role, part, &mut ids))
            .collect();
        if content.is_empty() {
            continue;
        }
        let role = if message.role == Role::Assistant {
            "assistant"
        } else {
            "user"
        };
        match out.last_mut() {
            Some((last, blocks)) if *last == role => blocks.extend(content),
            _ => out.push((role, content)),
        }
    }
    out.into_iter()
        .map(|(role, content)| {
            let content = if role == "user" {
                let (results, rest): (Vec<Json>, Vec<Json>) = content
                    .into_iter()
                    .partition(|b| b["type"] == "tool_result");
                results.into_iter().chain(rest).collect()
            } else {
                content
            };
            json!({ "role": role, "content": content })
        })
        .collect()
}

fn stop_reason(name: &str) -> StopReason {
    match name {
        "end_turn" | "stop_sequence" => StopReason::End,
        "tool_use" => StopReason::ToolUse,
        "max_tokens" => StopReason::MaxTokens,
        "pause_turn" => StopReason::Pause,
        "refusal" => StopReason::Refusal,
        "model_context_window_exceeded" => StopReason::ContextFull,
        _ => StopReason::Other,
    }
}

/// A refusal's policy category: a short code only; the explanation text is never kept.
fn refusal_category(details: Option<&Json>) -> Option<String> {
    let category = details?.get("category")?.as_str()?;
    let valid = category.len() <= 48
        && category.starts_with(|c: char| c.is_ascii_lowercase())
        && category
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_' || c == '-');
    valid.then(|| category.to_owned())
}

fn count(value: Option<&Json>) -> Option<u64> {
    value.and_then(Json::as_u64)
}

/// `message_delta` usage is cumulative, so the merged raw object holds the final numbers once.
fn to_usage(raw: &Map<String, Json>) -> Usage {
    let server_tools: BTreeMap<String, u64> = raw
        .get("server_tool_use")
        .and_then(Json::as_object)
        .into_iter()
        .flatten()
        .filter_map(|(key, value)| {
            let n = count(Some(value)).filter(|n| *n > 0)?;
            Some((key.strip_suffix("_requests")?.to_owned(), n))
        })
        .collect();
    Usage {
        input: count(raw.get("input_tokens")).unwrap_or(0),
        output: count(raw.get("output_tokens")).unwrap_or(0),
        cache_read: count(raw.get("cache_read_input_tokens")),
        cache_write: count(raw.get("cache_creation_input_tokens")),
        cache_write_1h: count(
            raw.get("cache_creation")
                .and_then(|c| c.get("ephemeral_1h_input_tokens")),
        ),
        server_tools: (!server_tools.is_empty()).then_some(server_tools),
        estimated: None,
    }
}

/// Adds newer counts. A later event may send `null` for a count it does not repeat; the earlier one
/// then stays, also inside a group of counts.
fn merge_usage(usage: &mut Map<String, Json>, newer: &Map<String, Json>) {
    for (key, value) in newer {
        match (usage.get_mut(key), value) {
            (_, Json::Null) => {}
            (Some(Json::Object(earlier)), Json::Object(newer)) => merge_usage(earlier, newer),
            _ => {
                usage.insert(key.clone(), value.clone());
            }
        }
    }
}

#[derive(Debug)]
struct OpenBlock {
    start: Map<String, Json>,
    json: String,
    thinking: String,
    signature: Option<String>,
}

fn failure() -> ProviderError {
    ProviderError::new(ErrorCode::ProviderStream)
}

fn close_block(
    block: OpenBlock,
    ids: &mut NewCallIds,
) -> Result<Option<StreamEvent>, ProviderError> {
    let kind = block.start.get("type").and_then(Json::as_str).unwrap_or("");
    match kind {
        "text" => Ok(None),
        "tool_use" => {
            let name = block
                .start
                .get("name")
                .and_then(Json::as_str)
                .filter(|n| !n.is_empty())
                .ok_or_else(failure)?
                .to_owned();
            let mut input = block
                .start
                .get("input")
                .filter(|v| v.is_object())
                .cloned()
                .unwrap_or(json!({}));
            if !block.json.trim().is_empty() {
                input = serde_json::from_str(&block.json).unwrap_or(Json::String(block.json));
            }
            let own_id = block
                .start
                .get("id")
                .and_then(Json::as_str)
                .unwrap_or("")
                .to_owned();
            let id = ids.assign(own_id);
            Ok(Some(StreamEvent::ToolCall { id, name, input }))
        }
        _ => {
            let thinking = kind == "thinking";
            let mut out = block.start;
            if !block.json.trim().is_empty() {
                // A server-tool call that cannot be replayed verbatim would poison the history.
                let input = serde_json::from_str(&block.json).map_err(|_| failure())?;
                out.insert("input".into(), input);
            }
            if thinking {
                let before = out
                    .get("thinking")
                    .and_then(Json::as_str)
                    .unwrap_or("")
                    .to_owned();
                out.insert("thinking".into(), Json::String(before + &block.thinking));
            }
            if let Some(signature) = block.signature {
                out.insert("signature".into(), Json::String(signature));
            }
            Ok(Some(StreamEvent::ProviderBlock(Json::Object(out))))
        }
    }
}

/// Adds a delta to its block; returns the reply text or reasoning to show at once.
fn apply_delta(
    block: &mut OpenBlock,
    delta: &Map<String, Json>,
    chars: &mut usize,
) -> Result<Option<StreamEvent>, ProviderError> {
    let kind = block.start.get("type").and_then(Json::as_str);
    let mut shown = None;
    let text = |key: &str| delta.get(key).and_then(Json::as_str).unwrap_or("");
    match delta.get("type").and_then(Json::as_str) {
        Some("text_delta") => {
            let part = text("text");
            return Ok((kind == Some("text") && !part.is_empty())
                .then(|| StreamEvent::TextDelta(part.to_owned())));
        }
        Some("input_json_delta") => {
            let part = text("partial_json");
            block.json.push_str(part);
            *chars = chars.saturating_add(part.len());
        }
        Some("thinking_delta") => {
            let part = text("thinking");
            block.thinking.push_str(part);
            *chars = chars.saturating_add(part.len());
            shown = (kind == Some("thinking") && !part.is_empty())
                .then(|| StreamEvent::ReasoningDelta(part.to_owned()));
        }
        Some("signature_delta") => {
            let part = text("signature");
            block.signature.get_or_insert_default().push_str(part);
            *chars = chars.saturating_add(part.len());
        }
        // Other delta types (for example citations) are not kept.
        _ => {}
    }
    if *chars > MAX_BLOCK_CHARS {
        return Err(failure());
    }
    Ok(shown)
}

/// The per-call SSE state machine.
#[derive(Debug, Default)]
struct Reader {
    ids: NewCallIds,
    blocks: HashMap<i64, OpenBlock>,
    total_blocks: usize,
    tool_calls: usize,
    chars: usize,
    usage: Map<String, Json>,
    reported: Option<Usage>,
    stop: Option<StopReason>,
    category: Option<String>,
    finished: bool,
}

impl Reader {
    fn after(messages: &[Message]) -> Self {
        Self {
            ids: NewCallIds::after(messages),
            ..Self::default()
        }
    }

    /// The usage so far, unless it repeats the last one reported.
    fn changed_usage(&mut self) -> Option<StreamEvent> {
        let usage = to_usage(&self.usage);
        if self.reported.as_ref() == Some(&usage) {
            return None;
        }
        self.reported = Some(usage.clone());
        Some(StreamEvent::Usage(usage))
    }

    fn event(&mut self, sse: &SseEvent) -> Result<Vec<StreamEvent>, ProviderError> {
        let data: Json = serde_json::from_str(&sse.data).map_err(|_| failure())?;
        let Json::Object(data) = data else {
            return Err(failure());
        };
        let index = data.get("index").and_then(Json::as_i64).unwrap_or(-1);
        let mut out = Vec::new();
        match data.get("type").and_then(Json::as_str) {
            Some("message_start") => {
                if let Some(usage) = data
                    .get("message")
                    .and_then(|m| m.get("usage"))
                    .and_then(Json::as_object)
                {
                    merge_usage(&mut self.usage, usage);
                    // The prompt is billed from here on, also when the reply is stopped or breaks off.
                    out.extend(self.changed_usage());
                }
            }
            Some("content_block_start") => {
                let Some(Json::Object(start)) = data.get("content_block") else {
                    return Err(failure());
                };
                self.total_blocks += 1;
                if self.total_blocks > MAX_BLOCKS {
                    return Err(failure());
                }
                if start.get("type").and_then(Json::as_str) == Some("tool_use") {
                    let has_name = start
                        .get("name")
                        .and_then(Json::as_str)
                        .is_some_and(|n| !n.is_empty());
                    self.tool_calls += 1;
                    if !has_name || self.tool_calls > MAX_TOOL_CALLS {
                        return Err(failure());
                    }
                }
                if let Some(thinking) = start.get("thinking").and_then(Json::as_str) {
                    self.chars = self.chars.saturating_add(thinking.len());
                }
                if let Some(signature) = start.get("signature").and_then(Json::as_str) {
                    self.chars = self.chars.saturating_add(signature.len());
                }
                if self.chars > MAX_BLOCK_CHARS {
                    return Err(failure());
                }
                if start.get("type").and_then(Json::as_str) == Some("text")
                    && let Some(text) = start
                        .get("text")
                        .and_then(Json::as_str)
                        .filter(|t| !t.is_empty())
                {
                    out.push(StreamEvent::TextDelta(text.to_owned()));
                }
                if start.get("type").and_then(Json::as_str) == Some("thinking")
                    && let Some(text) = start
                        .get("thinking")
                        .and_then(Json::as_str)
                        .filter(|t| !t.is_empty())
                {
                    out.push(StreamEvent::ReasoningDelta(text.to_owned()));
                }
                let initial_signature = start
                    .get("signature")
                    .and_then(Json::as_str)
                    .map(str::to_owned);
                self.blocks.insert(
                    index,
                    OpenBlock {
                        start: start.clone(),
                        json: String::new(),
                        thinking: String::new(),
                        signature: initial_signature,
                    },
                );
            }
            Some("content_block_delta") => {
                let (Some(block), Some(Json::Object(delta))) =
                    (self.blocks.get_mut(&index), data.get("delta"))
                else {
                    return Err(failure());
                };
                out.extend(apply_delta(block, delta, &mut self.chars)?);
            }
            Some("content_block_stop") => {
                let block = self.blocks.remove(&index).ok_or_else(failure)?;
                if block.start.get("type").and_then(Json::as_str) == Some("thinking") {
                    let last = if block.thinking.is_empty() {
                        block.start.get("thinking").and_then(Json::as_str)
                    } else {
                        Some(block.thinking.as_str())
                    };
                    // The next block starts on a line of its own.
                    if last.is_some_and(|text| text.ends_with(|c| c != '\n')) {
                        out.push(StreamEvent::ReasoningDelta("\n".to_owned()));
                    }
                }
                out.extend(close_block(block, &mut self.ids)?);
            }
            Some("message_delta") => {
                if let Some(usage) = data.get("usage").and_then(Json::as_object) {
                    merge_usage(&mut self.usage, usage);
                    out.extend(self.changed_usage());
                }
                if let Some(delta) = data.get("delta").and_then(Json::as_object) {
                    if let Some(reason) = delta.get("stop_reason").and_then(Json::as_str) {
                        self.stop = Some(stop_reason(reason));
                    }
                    if let Some(category) = refusal_category(delta.get("stop_details")) {
                        self.category = Some(category);
                    }
                }
            }
            Some("message_stop") => {
                // Open text has been passed on already; any other open block, or a tool stop
                // without a tool, lost its content.
                let is_text = |block: &OpenBlock| {
                    block.start.get("type").and_then(Json::as_str) == Some("text")
                };
                if !self.blocks.values().all(is_text)
                    || (self.stop == Some(StopReason::ToolUse) && self.tool_calls == 0)
                {
                    return Err(failure());
                }
                let reason = self.stop.unwrap_or(StopReason::Other);
                out.extend(self.changed_usage());
                out.push(StreamEvent::Stop {
                    reason,
                    category: if reason == StopReason::Refusal {
                        self.category.clone()
                    } else {
                        None
                    },
                });
                self.finished = true;
            }
            Some("error") => {
                let kind = data
                    .get("error")
                    .and_then(|e| e.get("type"))
                    .and_then(Json::as_str);
                let code = if matches!(kind, Some("overloaded_error" | "rate_limit_error")) {
                    ErrorCode::ProviderRateLimit
                } else {
                    ErrorCode::ProviderUnavailable
                };
                return Err(ProviderError::new(code));
            }
            // ping and future event types carry nothing the loop needs.
            _ => {}
        }
        Ok(out)
    }
}

async fn send(
    builder: reqwest::RequestBuilder,
    max_retry_delay: Duration,
) -> Result<reqwest::Response, HttpFailure> {
    let response = builder.send().await.map_err(|_| HttpFailure {
        error: ProviderError::new(ErrorCode::Network),
        retry_after: None,
    })?;
    let status = response.status();
    if status.is_success() {
        Ok(response)
    } else {
        Err(HttpFailure {
            error: ProviderError::from_status(status.as_u16()),
            retry_after: parse_retry_after(response.headers(), max_retry_delay),
        })
    }
}

fn model_info(entry: &Json) -> Option<ModelInfo> {
    let id = entry.get("id")?.as_str().filter(|id| !id.is_empty())?;
    let label = entry
        .get("display_name")
        .and_then(Json::as_str)
        .filter(|l| !l.is_empty())
        .unwrap_or(id);
    let effort = entry.get("capabilities").and_then(|c| c.get("effort"));
    let supported =
        |value: Option<&Json>| value.and_then(|v| v.get("supported")) == Some(&Json::Bool(true));
    let efforts = if supported(effort) {
        Effort::ALL
            .into_iter()
            .filter(|level| supported(effort.and_then(|e| e.get(level.as_str()))))
            .collect()
    } else {
        Vec::new()
    };
    Some(ModelInfo {
        id: id.to_owned(),
        label: label.to_owned(),
        efforts,
        tags: Vec::new(),
    })
}

type SseEvents =
    std::pin::Pin<Box<dyn futures::Stream<Item = Result<SseEvent, ProviderError>> + Send>>;

enum AnthropicPhase {
    Connect {
        attempt: u32,
        delay: Option<Duration>,
    },
    Reading {
        attempt: u32,
        emitted_content: bool,
        pending_thinking: Vec<StreamEvent>,
        events: SseEvents,
        reader: Box<Reader>,
    },
    Done,
}

struct AnthropicStreamState {
    connector: AnthropicConnector,
    request: ModelRequest,
    phase: AnthropicPhase,
    ready: VecDeque<Result<StreamEvent, ProviderError>>,
    usage: RetryUsage,
}

impl Connector for AnthropicConnector {
    fn provider(&self) -> &str {
        PROVIDER
    }

    fn stream(&self, request: ModelRequest) -> EventStream {
        let state = AnthropicStreamState {
            connector: self.clone(),
            request,
            phase: AnthropicPhase::Connect {
                attempt: 0,
                delay: None,
            },
            ready: VecDeque::new(),
            usage: RetryUsage::default(),
        };
        futures::stream::unfold(state, |mut state| async move {
            loop {
                if let Some(item) = state.ready.pop_front() {
                    return Some((item, state));
                }
                let retry = state.connector.retry;
                match std::mem::replace(&mut state.phase, AnthropicPhase::Done) {
                    AnthropicPhase::Done => return None,
                    AnthropicPhase::Connect { attempt, delay } => {
                        if let Some(wait) = delay
                            && !wait.is_zero()
                        {
                            tokio::time::sleep(wait).await;
                        }
                        match state.connector.open_once(&mut state.request).await {
                            Ok(response) => {
                                let events = sse::decode(
                                    Box::pin(response.bytes_stream()),
                                    sse::DEFAULT_MAX_EVENT_BYTES,
                                )
                                .map(|event| event.map_err(|_| failure()))
                                .boxed();
                                state.phase = AnthropicPhase::Reading {
                                    attempt,
                                    emitted_content: false,
                                    pending_thinking: Vec::new(),
                                    events,
                                    reader: Box::new(Reader::after(&state.request.messages)),
                                };
                            }
                            Err(err) => {
                                if attempt < retry.max_retries && is_retryable_http_failure(&err) {
                                    let wait = retry_delay(retry, attempt, err.retry_after);
                                    state.phase = AnthropicPhase::Connect {
                                        attempt: attempt + 1,
                                        delay: Some(wait),
                                    };
                                } else {
                                    if let Some(u) = state.usage.flush_before_error() {
                                        state.ready.push_back(Ok(u));
                                    }
                                    state.ready.push_back(Err(err.error));
                                }
                            }
                        }
                    }
                    AnthropicPhase::Reading {
                        attempt,
                        mut emitted_content,
                        mut pending_thinking,
                        mut events,
                        mut reader,
                    } => match events.next().await {
                        Some(Ok(sse)) => match reader.event(&sse) {
                            Ok(out) => {
                                let emit_reasoning = state.request.reasoning != Reasoning::Off;
                                push_buffered_events(
                                    out.into_iter().filter(|event| {
                                        emit_reasoning
                                            || !matches!(event, StreamEvent::ReasoningDelta(_))
                                    }),
                                    &mut emitted_content,
                                    &mut pending_thinking,
                                    &mut state.usage,
                                    &mut state.ready,
                                );
                                if !reader.finished {
                                    state.phase = AnthropicPhase::Reading {
                                        attempt,
                                        emitted_content,
                                        pending_thinking,
                                        events,
                                        reader,
                                    };
                                }
                            }
                            Err(error) => {
                                if !emitted_content
                                    && attempt < retry.max_retries
                                    && is_retryable_stream_error(error.code)
                                {
                                    state.usage.drop_attempt();
                                    let wait = retry_delay(retry, attempt, None);
                                    state.phase = AnthropicPhase::Connect {
                                        attempt: attempt + 1,
                                        delay: Some(wait),
                                    };
                                } else {
                                    if let Some(u) = state.usage.flush_before_error() {
                                        state.ready.push_back(Ok(u));
                                    }
                                    state.ready.push_back(Err(error));
                                }
                            }
                        },
                        Some(Err(error)) => {
                            if !emitted_content
                                && attempt < retry.max_retries
                                && is_retryable_stream_error(error.code)
                            {
                                state.usage.drop_attempt();
                                let wait = retry_delay(retry, attempt, None);
                                state.phase = AnthropicPhase::Connect {
                                    attempt: attempt + 1,
                                    delay: Some(wait),
                                };
                            } else {
                                if let Some(u) = state.usage.flush_before_error() {
                                    state.ready.push_back(Ok(u));
                                }
                                state.ready.push_back(Err(error));
                            }
                        }
                        // Ended before message_stop: whatever arrived is incomplete.
                        None => {
                            let error = failure();
                            if !emitted_content && attempt < retry.max_retries {
                                state.usage.drop_attempt();
                                let wait = retry_delay(retry, attempt, None);
                                state.phase = AnthropicPhase::Connect {
                                    attempt: attempt + 1,
                                    delay: Some(wait),
                                };
                            } else {
                                if let Some(u) = state.usage.flush_before_error() {
                                    state.ready.push_back(Ok(u));
                                }
                                state.ready.push_back(Err(error));
                            }
                        }
                    },
                }
            }
        })
        .boxed()
    }

    fn list_models(&self) -> Option<BoxFuture<'_, Result<Vec<ModelInfo>, ProviderError>>> {
        Some(Box::pin(async move {
            let response = send(
                self.request(reqwest::Method::GET, "/v1/models?limit=1000", "", None)
                    .timeout(MODELS_TIMEOUT),
                Duration::ZERO,
            )
            .await
            .map_err(|err| err.error)?;
            read_models(response).await
        }))
    }
}

async fn read_models(response: reqwest::Response) -> Result<Vec<ModelInfo>, ProviderError> {
    let rejected = ProviderError {
        code: ErrorCode::ProviderRejected,
        status: Some(response.status().as_u16()),
    };
    if response
        .content_length()
        .is_some_and(|length| length > MAX_MODELS_BYTES as u64)
    {
        return Err(rejected);
    }
    let mut body = Vec::new();
    let mut chunks = response.bytes_stream();
    while let Some(chunk) = chunks.next().await {
        body.extend_from_slice(&chunk.map_err(|_| rejected)?);
        if body.len() > MAX_MODELS_BYTES {
            return Err(rejected);
        }
    }
    let body: Json = serde_json::from_slice(&body).map_err(|_| rejected)?;
    Ok(body
        .get("data")
        .and_then(Json::as_array)
        .into_iter()
        .flatten()
        .filter_map(model_info)
        .collect())
}

#[cfg(test)]
mod tests {
    use tokio_util::sync::CancellationToken;

    use super::*;
    use crate::agent::{TurnInput, run_turn};
    use crate::settings::Limits;
    use crate::types::WireEvent;

    fn sse(data: Json) -> SseEvent {
        SseEvent {
            event: "message".into(),
            data: data.to_string(),
        }
    }

    #[test]
    fn maps_history_onto_anthropic_messages() {
        let messages = vec![
            Message::text(Role::User, "Hi"),
            Message {
                role: Role::Assistant,
                parts: vec![
                    Part::Text {
                        text: String::new(),
                    },
                    Part::ToolCall {
                        id: "c1".into(),
                        name: "t".into(),
                        input: json!("raw"),
                    },
                    Part::Provider {
                        provider: "other".into(),
                        block: json!({ "type": "x" }),
                    },
                ],
            },
            Message {
                role: Role::Tool,
                parts: vec![Part::ToolResult {
                    id: "c1".into(),
                    name: "t".into(),
                    output: json!({ "a": 1 }),
                    is_error: true,
                }],
            },
            Message::text(Role::User, "More"),
        ];
        assert_eq!(
            to_anthropic_messages(&messages),
            vec![
                json!({ "role": "user", "content": [{ "type": "text", "text": "Hi" }] }),
                json!({ "role": "assistant", "content": [{ "type": "tool_use", "id": "c1", "name": "t", "input": {} }] }),
                json!({ "role": "user", "content": [
                { "type": "tool_result", "tool_use_id": "c1", "content": "{\"a\":1}", "is_error": true },
                { "type": "text", "text": "More" }
            ] }),
            ]
        );
    }

    #[test]
    fn sends_ids_of_other_providers_in_a_form_the_api_accepts() {
        let long = "x".repeat(65);
        let round = |id: &str| {
            [
                Message {
                    role: Role::Assistant,
                    parts: vec![Part::ToolCall {
                        id: id.into(),
                        name: "t".into(),
                        input: json!({}),
                    }],
                },
                Message {
                    role: Role::Tool,
                    parts: vec![Part::ToolResult {
                        id: id.into(),
                        name: "t".into(),
                        output: json!("ok"),
                        is_error: false,
                    }],
                },
            ]
        };
        let messages: Vec<Message> = ["call_0", "call_0", "functions.t:0", &long, "toolu_01"]
            .into_iter()
            .flat_map(round)
            .collect();
        let sent = to_anthropic_messages(&messages);
        let ids = |role: &str, key: &str| -> Vec<Json> {
            sent.iter()
                .filter(|m| m["role"] == role)
                .map(|m| m["content"][0][key].clone())
                .collect()
        };
        let expected = ["call_0", "c00000001", "c00000002", "c00000003", "toolu_01"];
        assert_eq!(ids("assistant", "id"), expected);
        assert_eq!(ids("user", "tool_use_id"), expected);
    }

    #[test]
    fn replays_only_the_block_types_the_api_streams_and_only_for_the_assistant() {
        let provider = |block: Json| Part::Provider {
            provider: PROVIDER.into(),
            block,
        };
        let replayed = [
            json!({ "type": "thinking", "thinking": "", "signature": "sig" }),
            json!({ "type": "redacted_thinking", "data": "x" }),
            json!({ "type": "server_tool_use", "id": "s1", "name": "web_search", "input": {} }),
            json!({ "type": "web_search_tool_result", "tool_use_id": "s1", "content": [] }),
        ];
        let others = [
            json!({ "type": "document", "source": { "type": "url", "url": "https://example.com/a" } }),
            json!({ "type": "image" }),
            json!({ "type": "tool_result", "tool_use_id": "c1" }),
            json!({ "type": "text", "text": "x" }),
            json!({ "type": 1 }),
            json!({}),
        ];
        let parts: Vec<Part> = replayed
            .iter()
            .chain(&others)
            .cloned()
            .map(provider)
            .collect();
        let message = |role| Message {
            role,
            parts: parts.clone(),
        };
        assert_eq!(
            to_anthropic_messages(&[message(Role::Assistant)]),
            [json!({ "role": "assistant", "content": replayed })]
        );
        assert!(to_anthropic_messages(&[message(Role::User), message(Role::Tool)]).is_empty());
    }

    #[test]
    fn reads_a_tool_call_stream() {
        let mut reader = Reader::default();
        let mut events = Vec::new();
        for data in [
            json!({ "type": "message_start", "message": { "usage": { "input_tokens": 10, "cache_read_input_tokens": 4 } } }),
            json!({ "type": "content_block_start", "index": 0, "content_block": { "type": "text", "text": "" } }),
            json!({ "type": "content_block_delta", "index": 0, "delta": { "type": "text_delta", "text": "Hi" } }),
            json!({ "type": "content_block_stop", "index": 0 }),
            json!({ "type": "content_block_start", "index": 1, "content_block": { "type": "tool_use", "id": "c1", "name": "t", "input": {} } }),
            json!({ "type": "content_block_delta", "index": 1, "delta": { "type": "input_json_delta", "partial_json": "{\"a\":" } }),
            json!({ "type": "content_block_delta", "index": 1, "delta": { "type": "input_json_delta", "partial_json": "1}" } }),
            json!({ "type": "content_block_stop", "index": 1 }),
            json!({ "type": "message_delta", "delta": { "stop_reason": "tool_use" }, "usage": { "output_tokens": 7, "server_tool_use": { "web_search_requests": 2 } } }),
            json!({ "type": "message_stop" }),
        ] {
            events.extend(reader.event(&sse(data)).unwrap());
        }
        assert_eq!(
            events,
            vec![
                StreamEvent::Usage(Usage {
                    input: 10,
                    cache_read: Some(4),
                    ..Usage::default()
                }),
                StreamEvent::TextDelta("Hi".into()),
                StreamEvent::ToolCall {
                    id: "c1".into(),
                    name: "t".into(),
                    input: json!({ "a": 1 })
                },
                StreamEvent::Usage(Usage {
                    input: 10,
                    output: 7,
                    cache_read: Some(4),
                    server_tools: Some(BTreeMap::from([("web_search".to_owned(), 2)])),
                    ..Usage::default()
                }),
                StreamEvent::Stop {
                    reason: StopReason::ToolUse,
                    category: None
                },
            ]
        );
        assert!(reader.finished);
    }

    #[test]
    fn a_null_count_keeps_the_earlier_one() {
        let mut reader = Reader::default();
        let mut events = Vec::new();
        for data in [
            json!({ "type": "message_start", "message": { "usage": { "input_tokens": 1200, "cache_read_input_tokens": 800, "cache_creation_input_tokens": 300, "output_tokens": 1 } } }),
            json!({ "type": "message_delta", "delta": { "stop_reason": "end_turn" }, "usage": { "input_tokens": null, "cache_read_input_tokens": null, "cache_creation_input_tokens": null, "output_tokens": 42 } }),
            json!({ "type": "message_stop" }),
        ] {
            events.extend(reader.event(&sse(data)).unwrap());
        }
        assert_eq!(
            events[1],
            StreamEvent::Usage(Usage {
                input: 1200,
                output: 42,
                cache_read: Some(800),
                cache_write: Some(300),
                ..Usage::default()
            })
        );
    }

    #[test]
    fn a_partial_group_of_counts_keeps_the_earlier_counts() {
        for (newer, hour, tools) in [
            (json!(null), 60, vec![("web_search", 2)]),
            (json!(0), 0, vec![]),
        ] {
            let mut reader = Reader::default();
            reader.event(&sse(json!({ "type": "message_start", "message": { "usage": { "cache_creation": { "ephemeral_1h_input_tokens": 60 }, "server_tool_use": { "web_search_requests": 2 } } } }))).unwrap();
            reader.event(&sse(json!({ "type": "message_delta", "usage": { "output_tokens": 7, "cache_creation": { "ephemeral_1h_input_tokens": newer }, "server_tool_use": { "web_search_requests": newer, "web_fetch_requests": 3 } } }))).unwrap();
            let mut expected = tools;
            expected.push(("web_fetch", 3));
            let usage = to_usage(&reader.usage);
            assert_eq!((usage.output, usage.cache_write_1h), (7, Some(hour)));
            let expected = expected.into_iter().map(|(name, n)| (name.to_owned(), n));
            assert_eq!(usage.server_tools, Some(expected.collect()));
        }
    }

    #[test]
    fn a_reply_that_ends_inside_a_tool_call_is_a_broken_stream() {
        let block = |content: Json| json!({ "type": "content_block_start", "index": 0, "content_block": content });
        let open_tool = block(json!({ "type": "tool_use", "id": "t", "name": "a", "input": {} }));
        for (start, stop, ok) in [
            (Some(open_tool), "tool_use", false),
            (None, "tool_use", false),
            (
                Some(block(json!({ "type": "text", "text": "Hi" }))),
                "end_turn",
                true,
            ),
        ] {
            let mut reader = Reader::default();
            if let Some(start) = start {
                reader.event(&sse(start)).unwrap();
            }
            reader
                .event(&sse(
                    json!({ "type": "message_delta", "delta": { "stop_reason": stop } }),
                ))
                .unwrap();
            let end = reader.event(&sse(json!({ "type": "message_stop" })));
            assert_eq!(end.is_ok(), ok, "{stop}");
        }
    }

    #[test]
    fn growing_usage_is_reported_before_the_end_and_never_twice() {
        let mut reader = Reader::default();
        let outputs = |events: Vec<StreamEvent>| {
            events
                .into_iter()
                .filter_map(|event| match event {
                    StreamEvent::Usage(usage) => Some(usage.output),
                    _ => None,
                })
                .collect::<Vec<_>>()
        };
        for (data, reported) in [
            (
                json!({ "type": "message_start", "message": { "usage": { "input_tokens": 12, "output_tokens": 1 } } }),
                vec![1],
            ),
            (
                json!({ "type": "message_delta", "delta": {}, "usage": { "output_tokens": 9 } }),
                vec![9],
            ),
            (json!({ "type": "message_stop" }), vec![]),
        ] {
            assert_eq!(outputs(reader.event(&sse(data)).unwrap()), reported);
        }
    }

    #[test]
    fn keeps_reasoning_blocks_and_refusal_categories() {
        let mut reader = Reader::default();
        reader.event(&sse(json!({ "type": "content_block_start", "index": 0, "content_block": { "type": "thinking", "thinking": "" } }))).unwrap();
        reader.event(&sse(json!({ "type": "content_block_delta", "index": 0, "delta": { "type": "thinking_delta", "thinking": "hm" } }))).unwrap();
        reader.event(&sse(json!({ "type": "content_block_delta", "index": 0, "delta": { "type": "signature_delta", "signature": "sig" } }))).unwrap();
        let block = reader
            .event(&sse(json!({ "type": "content_block_stop", "index": 0 })))
            .unwrap();
        assert_eq!(
            block,
            vec![
                StreamEvent::ReasoningDelta("\n".into()),
                StreamEvent::ProviderBlock(
                    json!({ "type": "thinking", "thinking": "hm", "signature": "sig" })
                )
            ]
        );
        reader.event(&sse(json!({ "type": "message_delta", "delta": { "stop_reason": "refusal", "stop_details": { "category": "cyber", "explanation": "no" } } }))).unwrap();
        let end = reader
            .event(&sse(json!({ "type": "message_stop" })))
            .unwrap();
        assert_eq!(
            end[1],
            StreamEvent::Stop {
                reason: StopReason::Refusal,
                category: Some("cyber".into())
            }
        );
        assert_eq!(
            reader.event(&sse(
                json!({ "type": "error", "error": { "type": "overloaded_error" } })
            )),
            Err(ProviderError::new(ErrorCode::ProviderRateLimit))
        );
    }

    #[test]
    fn builds_the_cached_request_body() {
        let connector = AnthropicConnector::new("k", "2023-06-01")
            .unwrap()
            .server_tools(
                Some(AnthropicServerTool {
                    kind: "web_search_1".into(),
                    max_uses: Some(5),
                    options: Map::new(),
                }),
                None,
            )
            .extra_body(|_| {
                Some(Map::from_iter([
                    ("fallbacks".to_owned(), json!("default")),
                    ("model".to_owned(), json!("x")),
                ]))
            });
        let body = connector.body(&ModelRequest {
            model: "m".into(),
            system: "S".into(),
            messages: vec![Message::text(Role::User, "Hi")],
            tools: vec![
                crate::ToolSpec {
                    name: "b".into(),
                    description: "B".into(),
                    input_schema: json!({ "type": "object" }),
                },
                crate::ToolSpec {
                    name: "a".into(),
                    description: "A".into(),
                    input_schema: json!({ "type": "object" }),
                },
            ],
            max_tokens: 100,
            effort: Some(Effort::High),
            reasoning: Reasoning::Off,
            server_tools: true,
            prompt_cache_key: None,
        });
        assert_eq!(body["model"], "m");
        assert_eq!(body["fallbacks"], "default");
        assert_eq!(body["tools"][0]["name"], "a");
        assert_eq!(
            body["tools"][2],
            json!({ "type": "web_search_1", "name": "web_search", "max_uses": 5, "allowed_callers": ["direct"] })
        );
        assert_eq!(body["system"][0]["cache_control"]["ttl"], "1h");
        assert_eq!(body["output_config"]["effort"], "high");
        assert_eq!(
            body["thinking"],
            json!({ "type": "adaptive", "display": "omitted" })
        );
        assert!(!format!("{connector:?}").contains("\"k\""));
    }

    #[test]
    fn asks_for_the_display_the_setting_names() {
        let connector = AnthropicConnector::new("k", "2023-06-01").unwrap();
        let adaptive = |display: &str| json!({ "type": "adaptive", "display": display });
        for (effort, reasoning, thinking, beta) in [
            (None, Reasoning::Off, Json::Null, None),
            (
                Some(Effort::High),
                Reasoning::Off,
                adaptive("omitted"),
                None,
            ),
            (None, Reasoning::Summary, adaptive("summarized"), None),
            (
                Some(Effort::High),
                Reasoning::Summary,
                adaptive("summarized"),
                None,
            ),
            (
                None,
                Reasoning::Titles,
                adaptive("titles"),
                Some(TITLES_BETA),
            ),
        ] {
            let request = connector.call(&asking(effort, reasoning)).build().unwrap();
            let body: Json =
                serde_json::from_slice(request.body().unwrap().as_bytes().unwrap()).unwrap();
            assert_eq!(body["thinking"], thinking);
            assert_eq!(body.get("output_config").is_some(), effort.is_some());
            let sent = request.headers().get("anthropic-beta");
            assert_eq!(sent.map(|value| value.to_str().unwrap()), beta);
        }
        let request = connector
            .betas(|_| vec!["beta-one".to_owned()])
            .call(&asking(None, Reasoning::Titles))
            .build()
            .unwrap();
        assert_eq!(
            request.headers()["anthropic-beta"],
            format!("beta-one,{TITLES_BETA}")
        );
    }

    fn asking(effort: Option<Effort>, reasoning: Reasoning) -> ModelRequest {
        ModelRequest {
            model: "model-a".into(),
            system: "S".into(),
            messages: vec![Message::text(Role::User, "Hi")],
            tools: vec![],
            max_tokens: 100,
            effort,
            reasoning,
            server_tools: false,
            prompt_cache_key: None,
        }
    }

    #[test]
    fn thinking_streams_in_pieces_and_stays_whole_in_its_block() {
        let mut reader = Reader::default();
        let mut events = Vec::new();
        for (index, pieces) in [
            vec!["Reading the question\n", "", "Checking the map\n"],
            vec!["It asks ", "for a city."],
            vec![""],
        ]
        .into_iter()
        .enumerate()
        {
            let mut sent = vec![
                json!({ "type": "content_block_start", "index": index, "content_block": { "type": "thinking", "thinking": "" } }),
            ];
            sent.extend(pieces.iter().map(|piece| {
                json!({ "type": "content_block_delta", "index": index, "delta": { "type": "thinking_delta", "thinking": piece } })
            }));
            sent.push(json!({ "type": "content_block_stop", "index": index }));
            for data in sent {
                events.extend(reader.event(&sse(data)).unwrap());
            }
        }
        let shown = |text: &str| StreamEvent::ReasoningDelta(text.to_owned());
        let block = |text: &str| {
            StreamEvent::ProviderBlock(json!({ "type": "thinking", "thinking": text }))
        };
        assert_eq!(
            events,
            vec![
                shown("Reading the question\n"),
                shown("Checking the map\n"),
                block("Reading the question\nChecking the map\n"),
                shown("It asks "),
                shown("for a city."),
                shown("\n"),
                block("It asks for a city."),
                block(""),
            ]
        );
    }

    #[test]
    fn concatenates_multi_chunk_signatures_and_enforces_stream_wide_bounds() {
        // Multi-chunk signature_delta appends instead of overwriting.
        let mut reader = Reader::default();
        reader
            .event(&sse(json!({
                "type": "content_block_start",
                "index": 0,
                "content_block": { "type": "thinking", "thinking": "a" }
            })))
            .unwrap();
        reader
            .event(&sse(json!({
                "type": "content_block_delta",
                "index": 0,
                "delta": { "type": "signature_delta", "signature": "part1-" }
            })))
            .unwrap();
        reader
            .event(&sse(json!({
                "type": "content_block_delta",
                "index": 0,
                "delta": { "type": "signature_delta", "signature": "part2" }
            })))
            .unwrap();
        let out = reader
            .event(&sse(json!({ "type": "content_block_stop", "index": 0 })))
            .unwrap();
        assert_eq!(
            out,
            vec![
                StreamEvent::ReasoningDelta("\n".into()),
                StreamEvent::ProviderBlock(
                    json!({ "type": "thinking", "thinking": "a", "signature": "part1-part2" })
                )
            ]
        );

        // Stream-wide budget counts initial thinking/signature and deltas across blocks.
        let mut reader = Reader::default();
        let half = "x".repeat(MAX_BLOCK_CHARS / 2 + 1);
        reader
            .event(&sse(json!({
                "type": "content_block_start",
                "index": 0,
                "content_block": { "type": "thinking", "thinking": half }
            })))
            .unwrap();
        reader
            .event(&sse(json!({ "type": "content_block_stop", "index": 0 })))
            .unwrap();
        assert_eq!(
            reader.event(&sse(json!({
                "type": "content_block_start",
                "index": 1,
                "content_block": { "type": "thinking", "thinking": "", "signature": half }
            }))),
            Err(failure())
        );

        // Exceeding MAX_BLOCKS fails closed.
        let mut reader = Reader::default();
        for i in 0..MAX_BLOCKS {
            reader
                .event(&sse(json!({
                    "type": "content_block_start",
                    "index": i,
                    "content_block": { "type": "text", "text": "" }
                })))
                .unwrap();
            reader
                .event(&sse(json!({ "type": "content_block_stop", "index": i })))
                .unwrap();
        }
        assert_eq!(
            reader.event(&sse(json!({
                "type": "content_block_start",
                "index": MAX_BLOCKS,
                "content_block": { "type": "text", "text": "" }
            }))),
            Err(failure())
        );

        // Exceeding MAX_TOOL_CALLS fails closed.
        let mut reader = Reader::default();
        for i in 0..MAX_TOOL_CALLS {
            reader
                .event(&sse(json!({
                    "type": "content_block_start",
                    "index": i,
                    "content_block": { "type": "tool_use", "id": format!("t{i}"), "name": "f", "input": {} }
                })))
                .unwrap();
        }
        assert_eq!(
            reader.event(&sse(json!({
                "type": "content_block_start",
                "index": MAX_TOOL_CALLS,
                "content_block": { "type": "tool_use", "id": "extra", "name": "f", "input": {} }
            }))),
            Err(failure())
        );
    }

    #[test]
    fn deduplicates_call_ids_and_rejects_empty_tool_names() {
        let earlier = vec![Message {
            role: Role::Assistant,
            parts: vec![Part::ToolCall {
                id: "dup".into(),
                name: "f".into(),
                input: json!({}),
            }],
        }];
        let mut reader = Reader::after(&earlier);
        // Empty tool name fails immediately at start.
        assert_eq!(
            reader.event(&sse(json!({
                "type": "content_block_start",
                "index": 0,
                "content_block": { "type": "tool_use", "id": "ok", "name": "", "input": {} }
            }))),
            Err(failure())
        );
        // Missing and colliding call ids are replaced via NewCallIds.
        let mut reader = Reader::after(&earlier);
        for (idx, id) in [(0, "dup"), (1, "")] {
            reader
                .event(&sse(json!({
                    "type": "content_block_start",
                    "index": idx,
                    "content_block": { "type": "tool_use", "id": id, "name": "f", "input": {} }
                })))
                .unwrap();
        }
        let first = reader
            .event(&sse(json!({ "type": "content_block_stop", "index": 0 })))
            .unwrap();
        let second = reader
            .event(&sse(json!({ "type": "content_block_stop", "index": 1 })))
            .unwrap();
        let id_of = |ev: &[StreamEvent]| match &ev[0] {
            StreamEvent::ToolCall { id, .. } => id.clone(),
            other => panic!("expected tool call, got {other:?}"),
        };
        let id1 = id_of(&first);
        let id2 = id_of(&second);
        assert!(!id1.is_empty() && id1 != "dup");
        assert!(!id2.is_empty() && id2 != id1);
    }

    #[tokio::test]
    async fn validates_headers_base_url_and_models_content_length() {
        let connector = AnthropicConnector::new("sk-ant-fixture", "2023-06-01")
            .unwrap()
            .base_url(" https://gateway.example/anthropic/// ")
            .unwrap();
        assert_eq!(connector.base_url, "https://gateway.example/anthropic");
        assert!(connector.headers[&X_API_KEY].is_sensitive());
        let debug = format!("{connector:?}");
        assert!(!debug.contains("sk-ant-fixture") && debug.contains("<redacted>"));

        // Invalid header chars in key or version fail at construction without echoing the secret.
        let bad_key = AnthropicConnector::new("sk-ant-bad\r\n", "2023-06-01")
            .expect_err("newline in key must fail");
        assert!(!format!("{bad_key} {bad_key:?}").contains("sk-ant-bad"));
        assert!(AnthropicConnector::new("sk-ant-ok", "2023-06-01\n").is_err());

        // Invalid base URLs (non-http(s), query, fragment, credentials) fail cleanly.
        let cred_url = format!("https://{}@api.anthropic.com", ["alice", "token"].join(":"));
        for bad_url in [
            "",
            "ftp://api.anthropic.com",
            "not a url",
            "https://api.anthropic.com?x=1",
            "https://api.anthropic.com#frag",
            cred_url.as_str(),
        ] {
            assert!(
                AnthropicConnector::new("sk-ant-ok", "2023-06-01")
                    .unwrap()
                    .base_url(bad_url)
                    .is_err(),
                "{bad_url}"
            );
        }

        // list_models rejects declared content-length over MAX_MODELS_BYTES immediately.
        let mut resp = axum::http::Response::new(reqwest::Body::from(""));
        *resp.status_mut() = axum::http::StatusCode::OK;
        resp.headers_mut().insert(
            reqwest::header::CONTENT_LENGTH,
            HeaderValue::from_str(&(MAX_MODELS_BYTES + 1).to_string()).unwrap(),
        );
        assert_eq!(
            read_models(reqwest::Response::from(resp)).await,
            Err(ProviderError {
                code: ErrorCode::ProviderRejected,
                status: Some(200)
            })
        );
    }

    /// Every request a local upstream received: its beta header and body.
    type Asked = Arc<Mutex<Vec<(Option<String>, Json)>>>;

    /// A connector to a local upstream that refuses titles for `model-a` and `shaky` and, with
    /// any setting, everything for `broken`, all with `status`. For `shaky` the second request
    /// loses its connection before any reply.
    async fn refusing(status: u16) -> (AnthropicConnector, Asked) {
        let asked = Asked::default();
        let log = Arc::clone(&asked);
        let router = axum::Router::new().fallback(move |request: axum::extract::Request| {
            let log = Arc::clone(&log);
            async move {
                let beta = request.headers().get("anthropic-beta");
                let beta = beta.map(|value| value.to_str().unwrap().to_owned());
                let bytes = axum::body::to_bytes(request.into_body(), usize::MAX);
                let body: Json = serde_json::from_slice(&bytes.await.unwrap()).unwrap();
                let model = body["model"].as_str().unwrap().to_owned();
                let refused = model == "broken" || model != "model-b" && beta.is_some();
                let count = {
                    let mut log = log.lock().unwrap();
                    log.push((beta, body));
                    log.len()
                };
                // A handler that panics takes its connection with it.
                assert!(model != "shaky" || count != 2, "the connection is lost");
                let (status, reply) = if refused {
                    (status, "")
                } else {
                    (
                        200,
                        include_str!("../../test/fixtures/sse/anthropic-text.txt"),
                    )
                };
                (axum::http::StatusCode::from_u16(status).unwrap(), reply)
            }
        });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, router).await });
        let connector = AnthropicConnector::new("k", "2023-06-01")
            .and_then(|connector| connector.base_url(&url))
            .unwrap();
        (connector, asked)
    }

    async fn status_of(
        connector: &AnthropicConnector,
        model: &str,
        reasoning: Reasoning,
    ) -> Option<u16> {
        let request = ModelRequest {
            model: model.to_owned(),
            ..asking(None, reasoning)
        };
        let events: Vec<_> = connector.stream(request).collect().await;
        events
            .into_iter()
            .find_map(Result::err)
            .and_then(|error| error.status)
    }

    #[tokio::test]
    async fn a_model_that_refuses_titles_is_asked_once_more_without_them_and_never_again() {
        let (connector, asked) = refusing(400).await;
        for model in ["model-a", "model-a", "model-b"] {
            assert_eq!(status_of(&connector, model, Reasoning::Titles).await, None);
        }
        let asked = std::mem::take(&mut *asked.lock().unwrap());
        let betas: Vec<bool> = asked.iter().map(|(beta, _)| beta.is_some()).collect();
        assert_eq!(betas, [true, false, false, true]);
        let plain = connector.body(&asking(None, Reasoning::Off));
        assert_eq!([&asked[1].1, &asked[2].1], [&plain, &plain]);
    }

    #[tokio::test]
    async fn refused_titles_remember_a_65th_model_by_evicting_the_oldest() {
        let (connector, asked) = refusing(400).await;
        for index in 0..MAX_REFUSED_MODELS {
            assert_eq!(
                status_of(&connector, &format!("model-{index}"), Reasoning::Titles).await,
                None
            );
        }
        // An unrelated 400 that also fails without titles must not evict the oldest confirmed model.
        assert_eq!(
            status_of(&connector, "broken", Reasoning::Titles).await,
            Some(400)
        );
        asked.lock().unwrap().clear();
        assert_eq!(
            status_of(&connector, "model-0", Reasoning::Titles).await,
            None
        );
        let betas: Vec<bool> = std::mem::take(&mut *asked.lock().unwrap())
            .into_iter()
            .map(|(beta, _)| beta.is_some())
            .collect();
        assert_eq!(betas, [false]);
        for _ in 0..2 {
            assert_eq!(
                status_of(&connector, "model-64", Reasoning::Titles).await,
                None
            );
        }
        let asked = std::mem::take(&mut *asked.lock().unwrap());
        let betas: Vec<bool> = asked.iter().map(|(beta, _)| beta.is_some()).collect();
        assert_eq!(betas, [true, false, false]);
    }

    #[tokio::test]
    async fn nothing_but_a_refused_titles_request_is_repeated() {
        for (status, model, reasoning, calls) in [
            (400, "broken", Reasoning::Off, 1),
            (400, "broken", Reasoning::Summary, 1),
            (401, "model-a", Reasoning::Titles, 1),
            (429, "model-a", Reasoning::Titles, 1),
            (500, "model-a", Reasoning::Titles, 1),
            // Refused for another reason: the repeat fails too, and the next turn asks again.
            (400, "broken", Reasoning::Titles, 2),
        ] {
            let (connector, asked) = refusing(status).await;
            for turn in 1..=2 {
                let refused = status_of(&connector, model, reasoning).await;
                assert_eq!(refused, Some(status));
                assert_eq!(
                    asked.lock().unwrap().len(),
                    calls * turn,
                    "{status} {reasoning:?}"
                );
            }
        }
    }

    #[tokio::test]
    async fn a_turn_asks_for_refused_titles_once_even_if_the_repeat_loses_its_connection() {
        let (connector, asked) = refusing(400).await;
        let events = Arc::new(Mutex::new(Vec::new()));
        let log = Arc::clone(&events);
        let emit: crate::chat::WireEmitter = Arc::new(move |event: WireEvent| {
            log.lock().unwrap().push(event);
            Box::pin(std::future::ready(()))
        });
        let turn = run_turn(TurnInput {
            connector: &connector,
            model: "shaky",
            effort: None,
            reasoning: Reasoning::Titles,
            system: "S",
            history: &[],
            prompt: "Hi",
            view_context: None,
            locale: None,
            context: None,
            tools: &[],
            limits: &Limits::default(),
            turn_endings: &crate::settings::TurnEndings::default(),
            turn_deadline: None,
            server_tools: false,
            prompt_cache_key: None,
            owner: None,
            cancel: &CancellationToken::new(),
            emit: &emit,
            on_tool_error: &|_, _| {},
        })
        .await;
        let asked = std::mem::take(&mut *asked.lock().unwrap());
        let betas: Vec<bool> = asked.iter().map(|(beta, _)| beta.is_some()).collect();
        assert_eq!(betas, [true, false, false]);
        assert_eq!((turn.error, turn.history.len()), (None, 2));
        let events = events.lock().unwrap();
        assert!(!events.is_empty());
        assert!(events.iter().all(|e| matches!(e, WireEvent::Text { .. })));
    }

    #[tokio::test(start_paused = true)]
    async fn a_first_token_may_take_almost_the_longest_turn() {
        let events = crate::test_upstream::events_after(
            MAX_TURN_TIMEOUT - Duration::from_secs(1),
            |url| {
                AnthropicConnector::new("key", "2023-06-01")
                    .and_then(|connector| connector.base_url(&url))
                    .unwrap()
            },
            include_str!("../../test/fixtures/sse/anthropic-text.txt"),
        )
        .await
        .expect("silence within the turn timeout is not a failure");
        assert!(matches!(events.last(), Some(StreamEvent::Stop { .. })));
    }
}
