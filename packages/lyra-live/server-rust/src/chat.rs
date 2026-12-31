//! `POST {base}/chat`: request validation, then one streamed turn. Every failure before the
//! stream starts is an HTTP error with an `{error}` body; after the 200 the only way to fail is
//! the `error` event, also when the turn panics. The turn runs in its own task, so a client that
//! disconnects cancels it and the turn is still recorded.

use std::panic::AssertUnwindSafe;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use axum::body::Body;
use axum::http::StatusCode;
use axum::response::Response;
use bytes::Bytes;
use futures::FutureExt;
use serde_json::json;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

use crate::agent::{self, TurnInput, TurnRequestContext};
use crate::claims::Claim;
use crate::connector::BoxFuture;
use crate::dashboard::{CandidateTool, DashboardChecker, TurnDashboards};
use crate::docs::DocsTool;
use crate::history::{HistoryRecord, RecordToolCall, Transcript, is_id, validate_record};
use crate::host::{ChatBody, Outcome, RateGrant, RequestExtensions, TurnReport};
use crate::http::{self, Refusal, refuse};
use crate::locale;
use crate::server::{Inner, run_blocking_store};
use crate::settings::{DrawReminderConfig, Limits, Provider, TurnEndings, WrapUpConfig};
use crate::tool::{Tool, truncate_utf16};
use crate::types::{Effort, ErrorCode, Json, Message, Part, Role, ToolState, WireEvent};
use crate::view_context::parse_view_context;

const MAX_LABEL: usize = 200;
const MAX_HOST_CONTEXT_BYTES: usize = 2048;
const MAX_CONTEXT_DEPTH: usize = 64;
/// The longest line clients accept, its newline not counted.
const MAX_LINE_BYTES: usize = 524_288;
/// Bounded per-turn stream queue so slow readers apply backpressure to upstream LLM reads.
const STREAM_CHANNEL_CAPACITY: usize = 64;
/// How long a terminal `done` or `error` frame waits for a stalled consumer before releasing the
/// turn's resources.
const TERMINAL_SEND_TIMEOUT: Duration = Duration::from_secs(5);
/// Silence after which an empty line keeps the connection open; proxies commonly close one after 30
/// to 60 seconds.
const IDLE: Duration = Duration::from_secs(15);
const MAX_RECORD_PROMPT: usize = 4000;
const MAX_RECORD_REPLY: usize = 65_536;
const MAX_RECORD_DASHBOARDS: usize = 8;
const MAX_RECORD_TOOL_CALLS: usize = 32;

/// Async event emitter shared across the turn task and dashboard tool.
pub(crate) type WireEmitter = Arc<dyn Fn(WireEvent) -> BoxFuture<'static, ()> + Send + Sync>;

/// A chat request that passed every check.
pub(crate) struct ChatRequest {
    pub provider: usize,
    pub body: ChatBody,
    pub history: Vec<Message>,
    pub view_context: Option<String>,
    pub revision: u64,
    /// The claim on a stateful conversation; every store call of the turn holds it too.
    pub claim: Option<Arc<Claim>>,
    /// Whether the conversation starts with this turn.
    pub is_new: bool,
    /// Size of the smallest next request with the same members and no history.
    pub envelope_bytes: usize,
    /// Efforts advertised for the selected model; empty when the model offers no effort picker.
    pub offered_efforts: Vec<Effort>,
}

fn bad() -> Refusal {
    refuse(StatusCode::BAD_REQUEST, ErrorCode::Request)
}

fn context_depth_ok(value: &Json, depth: usize) -> bool {
    if depth > MAX_CONTEXT_DEPTH {
        return false;
    }
    match value {
        Json::Array(items) => items.iter().all(|item| context_depth_ok(item, depth + 1)),
        Json::Object(members) => members
            .values()
            .all(|item| context_depth_ok(item, depth + 1)),
        _ => true,
    }
}

/// Validates an optional BCP 47 `locale` field from a `/chat` or `/tools` request body.
pub(crate) fn parse_locale(value: Option<&Json>) -> Result<Option<String>, Refusal> {
    match value {
        None => Ok(None),
        Some(Json::String(tag)) => Ok(Some(locale::canonical(tag).ok_or_else(bad)?)),
        Some(_) => Err(bad()),
    }
}

/// Validates an optional `context` field from a `/chat` or `/tools` request body: depth <= 64
/// (400 `request`) and serialized UTF-8 byte length <= `max_bytes` (413 `context-too-large`).
pub(crate) fn parse_context(
    value: Option<&Json>,
    max_bytes: usize,
) -> Result<Option<Json>, Refusal> {
    let Some(context) = value else {
        return Ok(None);
    };
    if !context_depth_ok(context, 0) {
        return Err(bad());
    }
    if context.to_string().len() > max_bytes {
        return Err(refuse(
            StatusCode::PAYLOAD_TOO_LARGE,
            ErrorCode::ContextTooLarge,
        ));
    }
    Ok(Some(context.clone()))
}

fn label(value: Option<&Json>) -> Result<String, Refusal> {
    value
        .and_then(Json::as_str)
        .filter(|text| !text.is_empty() && text.encode_utf16().count() <= MAX_LABEL)
        .map(str::to_owned)
        .ok_or_else(bad)
}

fn part(value: &Json) -> Result<Part, Refusal> {
    let object = value.as_object().ok_or_else(bad)?;
    let member = |key: &str| object.get(key).cloned().ok_or_else(bad);
    match object.get("type").and_then(Json::as_str) {
        Some("text") => Ok(Part::Text {
            text: object
                .get("text")
                .and_then(Json::as_str)
                .ok_or_else(bad)?
                .to_owned(),
        }),
        Some("tool-call") => Ok(Part::ToolCall {
            id: label(object.get("id"))?,
            name: label(object.get("name"))?,
            input: member("input")?,
        }),
        Some("tool-result") => {
            let is_error = match object.get("isError") {
                None => false,
                Some(Json::Bool(flag)) => *flag,
                Some(_) => return Err(bad()),
            };
            Ok(Part::ToolResult {
                id: label(object.get("id"))?,
                name: label(object.get("name"))?,
                output: member("output")?,
                is_error,
            })
        }
        Some("provider") => Ok(Part::Provider {
            provider: label(object.get("provider"))?,
            block: member("block")?,
        }),
        _ => Err(bad()),
    }
}

/// Rebuilds the client's history from known members only. Provider blocks belong to the model, so
/// only assistant messages may hold them. A well-formed history of more than `max_messages` is
/// `conversation-full`: the client can only start a new conversation.
fn history(value: Option<&Json>, max_messages: usize) -> Result<Vec<Message>, Refusal> {
    let Some(value) = value else {
        return Ok(Vec::new());
    };
    let messages: Vec<Message> = value
        .as_array()
        .ok_or_else(bad)?
        .iter()
        .map(|message| {
            let role = match message.get("role").and_then(Json::as_str) {
                Some("user") => Role::User,
                Some("assistant") => Role::Assistant,
                Some("tool") => Role::Tool,
                _ => return Err(bad()),
            };
            let parts = message
                .get("parts")
                .and_then(Json::as_array)
                .ok_or_else(bad)?
                .iter()
                .map(part)
                .collect::<Result<Vec<_>, _>>()?;
            let is_block = |part: &Part| matches!(part, Part::Provider { .. });
            if role != Role::Assistant && parts.iter().any(is_block) {
                return Err(bad());
            }
            Ok(Message { role, parts })
        })
        .collect::<Result<_, _>>()?;
    if messages.len() > max_messages {
        return Err(refuse(StatusCode::BAD_REQUEST, ErrorCode::ConversationFull));
    }
    Ok(messages)
}

/// Validates a parsed chat body from `owner`.
pub(crate) async fn parse(
    inner: &Inner,
    owner: Option<&str>,
    body: &Json,
) -> Result<ChatRequest, Refusal> {
    let settings = &inner.settings;
    let body = body.as_object().ok_or_else(bad)?;
    let provider_id = match body.get("provider") {
        None => settings.default_provider.clone().ok_or_else(bad)?,
        Some(value) => label(Some(value))?,
    };
    let provider_index = settings
        .providers
        .iter()
        .position(|p| p.config.id == provider_id)
        .ok_or_else(bad)?;
    let provider: &Provider = &settings.providers[provider_index];
    let model_id = label(body.get("model"))?;
    let prompt = body.get("prompt").and_then(Json::as_str).ok_or_else(bad)?;
    if prompt.trim().is_empty() || prompt.encode_utf16().count() > settings.limits.max_prompt_chars
    {
        return Err(bad());
    }
    let conversation_id = match body.get("conversationId") {
        None => uuid::Uuid::new_v4().to_string(),
        Some(Json::String(id)) if is_id(id) => id.clone(),
        Some(_) => return Err(bad()),
    };
    // Before the transcript is loaded: a turn that still runs would save over what this one adds.
    let claim = inner.claim(&conversation_id, owner).await?;
    let stored = match (&settings.transcripts, body.contains_key("conversationId")) {
        (Some(store), true) => {
            let store = Arc::clone(store);
            let id = conversation_id.clone();
            let owned = owner.map(str::to_owned);
            match run_blocking_store(move || store.load(&id, owned.as_deref())).await {
                Ok(Some(transcript)) => Some(transcript),
                Ok(None) => return Err(refuse(StatusCode::NOT_FOUND, ErrorCode::Request)),
                Err(_) => return Err(refuse(StatusCode::INTERNAL_SERVER_ERROR, ErrorCode::Failed)),
            }
        }
        _ => None,
    };
    // A stateful server owns the conversation, so a client-sent history is ignored there.
    let messages = if settings.transcripts.is_some() {
        stored
            .as_ref()
            .map(|t| t.history.clone())
            .unwrap_or_default()
    } else {
        history(body.get("history"), settings.limits.max_messages)?
    };
    let locale = parse_locale(body.get("locale"))?;
    let context = parse_context(body.get("context"), settings.limits.max_context_bytes)?;
    let models = provider
        .models()
        .await
        .ok_or_else(|| refuse(StatusCode::BAD_GATEWAY, ErrorCode::ProviderUnavailable))?;
    let model = models.iter().find(|m| m.id == model_id).ok_or_else(bad)?;
    let offered_efforts = provider.efforts(model);
    let effort = match body.get("effort") {
        None => provider
            .config
            .default_effort
            .filter(|e| offered_efforts.is_empty() || offered_efforts.contains(e)),
        Some(value) => {
            let effort = value.as_str().and_then(Effort::parse).ok_or_else(bad)?;
            if !offered_efforts.contains(&effort) {
                return Err(bad());
            }
            Some(effort)
        }
    };
    let view = parse_view_context(body.get("viewContext"));
    let is_new = stored.is_none();
    let mut envelope: serde_json::Map<String, Json> = body
        .iter()
        .filter(|(name, _)| *name != "history")
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect();
    envelope.insert("prompt".to_owned(), json!("?"));
    envelope.insert("conversationId".to_owned(), json!(conversation_id));
    envelope.insert("history".to_owned(), json!([]));
    let envelope_bytes = Json::Object(envelope).to_string().len();
    let revision = match (&settings.transcripts, &view) {
        (Some(_), _) => stored.map_or(0, |t| t.revision),
        (None, Some(view)) if view.surface_id == settings.surface_id => view.revision,
        _ => 0,
    };
    Ok(ChatRequest {
        provider: provider_index,
        body: ChatBody {
            provider: provider_id,
            model: model.id.clone(),
            effort,
            prompt: prompt.to_owned(),
            conversation_id,
            locale,
            context,
        },
        history: messages,
        view_context: view.map(|v| v.text),
        revision,
        claim,
        is_new,
        envelope_bytes,
        offered_efforts,
    })
}

fn effective_light_effort(
    light: Option<Effort>,
    offered_efforts: &[Effort],
    provider_default_effort: Option<Effort>,
) -> Option<Effort> {
    let light = light?;
    let allowed = if offered_efforts.is_empty() {
        provider_default_effort.is_some()
    } else {
        offered_efforts.contains(&light)
    };
    allowed.then_some(light)
}

fn effective_turn_endings(
    endings: &TurnEndings,
    offered_efforts: &[Effort],
    provider_default_effort: Option<Effort>,
) -> TurnEndings {
    TurnEndings {
        wrap_up: endings.wrap_up.as_ref().map(|cfg| WrapUpConfig {
            light_effort: effective_light_effort(
                cfg.light_effort,
                offered_efforts,
                provider_default_effort,
            ),
            ..cfg.clone()
        }),
        draw_reminder: endings
            .draw_reminder
            .as_ref()
            .map(|cfg| DrawReminderConfig {
                light_effort: effective_light_effort(
                    cfg.light_effort,
                    offered_efforts,
                    provider_default_effort,
                ),
                ..cfg.clone()
            }),
        preserve_accepted_dashboard: endings.preserve_accepted_dashboard,
    }
}

/// What the route resolved before the turn.
pub(crate) struct TurnExtras {
    pub context: Option<String>,
    pub owner: Option<String>,
    pub extensions: RequestExtensions,
    pub server_tools: bool,
    pub grant: RateGrant,
}

/// Validates the host context hook's answer: at most 2048 UTF-8 bytes.
pub(crate) fn host_context(text: Option<String>) -> Result<Option<String>, Refusal> {
    match text {
        Some(text) if text.len() > MAX_HOST_CONTEXT_BYTES => {
            Err(refuse(StatusCode::INTERNAL_SERVER_ERROR, ErrorCode::Failed))
        }
        other => Ok(other),
    }
}

/// The event as one line, or `None` when clients would refuse its length.
fn line(event: &WireEvent) -> Option<Bytes> {
    let mut text = serde_json::to_vec(event).ok()?;
    if text.len() > MAX_LINE_BYTES {
        return None;
    }
    text.push(b'\n');
    Some(Bytes::from(text))
}

/// Whether `event` fits inside one NDJSON line.
pub(crate) fn fits_line(event: &WireEvent) -> bool {
    line(event).is_some()
}

/// The sending half of one turn's stream.
struct Output {
    sender: mpsc::Sender<Bytes>,
    cancel: CancellationToken,
    /// Whether `done` or `error`, the last event of a stream, was sent.
    ended: AtomicBool,
}

impl Output {
    async fn send_bytes(&self, bytes: Bytes, terminal: bool) {
        if terminal {
            let _ = tokio::time::timeout(TERMINAL_SEND_TIMEOUT, self.sender.send(bytes)).await;
            return;
        }
        tokio::select! {
            biased;
            () = self.cancel.cancelled() => {}
            res = self.sender.send(bytes) => {
                if res.is_err() {
                    self.cancel.cancel();
                }
            }
        }
    }

    async fn send_chunked_text(&self, mut rest: &str) {
        // Even if every byte were escaped as `\u00xx` (6x), 65_536 UTF-8 bytes fits well under 512 KiB.
        const SAFE_CHUNK: usize = 65_536;
        while !rest.is_empty() && !self.cancel.is_cancelled() {
            let mut end = rest.len().min(SAFE_CHUNK);
            while !rest.is_char_boundary(end) {
                end -= 1;
            }
            if end == 0 {
                end = rest.chars().next().map_or(0, char::len_utf8);
            }
            let chunk = &rest[..end];
            if let Some(bytes) = line(&WireEvent::Text {
                text: chunk.to_owned(),
            }) {
                self.send_bytes(bytes, false).await;
            }
            rest = &rest[end..];
        }
    }

    async fn send(&self, event: &WireEvent) {
        let terminal = matches!(event, WireEvent::Done { .. } | WireEvent::Error { .. });
        if terminal {
            self.ended.store(true, Ordering::Relaxed);
        }
        if let Some(bytes) = line(event) {
            self.send_bytes(bytes, terminal).await;
            return;
        }
        match event {
            WireEvent::Text { text } => self.send_chunked_text(text).await,
            WireEvent::Tool {
                id,
                name,
                state,
                input,
                summary,
                ms,
                result,
            } => {
                // First drop `result` (keeping `input`); if still over 512 KiB, also drop `input`
                // so running/done/error tool event pairs are never omitted silently.
                if result.is_some() {
                    let without_result = WireEvent::Tool {
                        id: id.clone(),
                        name: name.clone(),
                        state: *state,
                        input: input.clone(),
                        summary: summary.clone(),
                        ms: *ms,
                        result: None,
                    };
                    if let Some(bytes) = line(&without_result) {
                        self.send_bytes(bytes, false).await;
                        return;
                    }
                }
                if input.is_some() {
                    let compact = WireEvent::Tool {
                        id: id.clone(),
                        name: name.clone(),
                        state: *state,
                        input: None,
                        summary: summary.clone(),
                        ms: *ms,
                        result: None,
                    };
                    if let Some(bytes) = line(&compact) {
                        self.send_bytes(bytes, false).await;
                    }
                }
            }
            _ => {}
        }
    }
}

/// Bounded accumulator for the fields persisted into a `HistoryRecord` when a store is configured.
#[derive(Default)]
struct RecordTrace {
    reply: String,
    reply_utf16: usize,
    calls: Vec<RecordToolCall>,
    /// Whether a bound cut the reply or left out a call.
    truncated: bool,
}

impl RecordTrace {
    fn record(&mut self, event: &WireEvent) {
        match event {
            WireEvent::Text { text } => {
                for ch in text.chars() {
                    let units = ch.len_utf16();
                    if self.reply_utf16 + units > MAX_RECORD_REPLY {
                        self.truncated = true;
                        self.reply_utf16 = MAX_RECORD_REPLY;
                        break;
                    }
                    self.reply.push(ch);
                    self.reply_utf16 += units;
                }
            }
            WireEvent::Tool {
                name,
                state: state @ (ToolState::Done | ToolState::Error),
                input,
                ..
            } => {
                if self.calls.len() >= MAX_RECORD_TOOL_CALLS {
                    self.truncated = true;
                    return;
                }
                self.calls.push(RecordToolCall {
                    name: name.clone(),
                    input: input.clone().unwrap_or(Json::Null),
                    is_error: *state == ToolState::Error,
                });
            }
            _ => {}
        }
    }
}

/// How many more turns the conversation may take: the least of what the limiter reported,
/// `max_turns` and, for a history the client sends back, the turns that surely fit under
/// `max_messages`; none when the smallest next question, sent like this one but with that history,
/// is over `max_body_bytes`.
fn turns_left(
    limits: &Limits,
    envelope_bytes: usize,
    history: &[Message],
    stateful: bool,
    limiter: Option<u64>,
) -> u64 {
    let used = history.iter().filter(|m| m.role == Role::User).count() as u64;
    let left = limits.max_turns.saturating_sub(used);
    let left = left.min(limiter.unwrap_or(u64::MAX));
    if stateful {
        return left;
    }
    // The envelope already counts the brackets of the history.
    if envelope_bytes + json!(history).to_string().len() - 2 > limits.max_body_bytes {
        return 0;
    }
    // A history of exactly max_messages is accepted once more; each turn before that may take a
    // full turn's messages.
    let room = limits.max_messages.checked_sub(history.len());
    left.min(room.map_or(0, |room| 1 + (room / limits.turn_messages()) as u64))
}

/// Fits a record into the history bounds: drop tool inputs, then dashboards, before giving up.
/// What it drops marks the record `truncated`.
fn fit_record(record: HistoryRecord) -> Option<HistoryRecord> {
    let strip_inputs = |mut r: HistoryRecord| {
        for call in &mut r.tool_calls {
            call.input = Json::Null;
        }
        r.truncated = true;
        r
    };
    let first = record.clone();
    let second = strip_inputs(record);
    let third = HistoryRecord {
        dashboards: Vec::new(),
        ..second.clone()
    };
    [first, second, third].into_iter().find_map(|attempt| {
        let value = serde_json::to_value(&attempt).ok()?;
        validate_record(value.as_object()?).ok()
    })
}

/// Starts the turn's task and returns the streamed response, which holds an empty line after every
/// [`IDLE`] without an event; clients skip it.
pub(crate) fn stream(inner: Arc<Inner>, chat: ChatRequest, extras: TurnExtras) -> Response {
    let (sender, receiver) = mpsc::channel::<Bytes>(STREAM_CHANNEL_CAPACITY);
    let cancel = CancellationToken::new();
    let watcher = {
        let (sender, cancel) = (sender.clone(), cancel.clone());
        tokio::spawn(async move {
            sender.closed().await;
            cancel.cancel();
        })
    };
    tokio::spawn(async move {
        let output = Arc::new(Output {
            sender,
            cancel: cancel.clone(),
            ended: AtomicBool::new(false),
        });
        let turn = run(&inner, chat, extras, &output, cancel);
        let finished = AssertUnwindSafe(turn).catch_unwind().await;
        if finished.is_err() && !output.ended.load(Ordering::Relaxed) {
            output
                .send(&WireEvent::Error {
                    code: ErrorCode::Failed,
                })
                .await;
        }
        // The watcher holds a sender too: the stream ends once both are gone.
        watcher.abort();
    });
    let body = futures::stream::unfold(receiver, |mut receiver| async move {
        let bytes = match tokio::time::timeout(IDLE, receiver.recv()).await {
            Ok(bytes) => bytes?,
            Err(_) => Bytes::from_static(b"\n"),
        };
        Some((Ok::<Bytes, std::io::Error>(bytes), receiver))
    });
    http::ndjson(Body::from_stream(body))
}

async fn run(
    inner: &Arc<Inner>,
    mut chat: ChatRequest,
    extras: TurnExtras,
    output: &Arc<Output>,
    cancel: CancellationToken,
) {
    let settings = &inner.settings;
    let started = Instant::now();
    let provider = &settings.providers[chat.provider];
    let turn_id = uuid::Uuid::new_v4().to_string();
    let trace = settings
        .store
        .as_ref()
        .map(|_| Arc::new(std::sync::Mutex::new(RecordTrace::default())));
    let emit: WireEmitter = {
        let (output, trace) = (Arc::clone(output), trace.clone());
        Arc::new(move |event: WireEvent| {
            let output = Arc::clone(&output);
            let trace = trace.clone();
            Box::pin(async move {
                if let Some(trace) = &trace {
                    trace.lock().expect("trace poisoned").record(&event);
                }
                output.send(&event).await;
            })
        })
    };
    let owner = extras.owner.as_deref();
    if let Some(transcripts) = &settings.transcripts
        && chat.is_new
    {
        // The client keeps the id from `start`, so it must load even when this first turn fails or
        // is stopped. The save at the end of the turn decides whether a failing store ends it.
        let transcripts = Arc::clone(transcripts);
        let id = chat.body.conversation_id.clone();
        let owned = extras.owner.clone();
        let claim = chat.claim.clone();
        let saved = run_blocking_store(move || {
            let _claim = claim;
            transcripts.save(&id, Transcript::default(), owned.as_deref())
        })
        .await;
        if saved.is_err() {
            // A new id, as this empty save may still arrive and would replace the finished conversation.
            let id = uuid::Uuid::new_v4().to_string();
            chat.claim = inner.claim(&id, owner).await.ok().flatten();
            chat.body.conversation_id = id;
        }
    }
    emit(WireEvent::Start {
        conversation_id: chat.body.conversation_id.clone(),
        turn_id: turn_id.clone(),
    })
    .await;
    let checker: DashboardChecker = {
        let host_inner = Arc::clone(inner);
        Arc::new(move |ctx| host_inner.host.check_dashboard(ctx))
    };
    let dashboards = Arc::new(TurnDashboards::new(
        turn_id.clone(),
        Arc::clone(&emit),
        Arc::clone(&inner.verdicts),
        settings.limits.effective_dashboard_verdict_timeout(),
        chat.revision,
        checker,
        cancel.child_token(),
    ));
    let mut tools: Vec<Arc<dyn Tool>> = vec![
        Arc::new(CandidateTool::new(Arc::clone(&dashboards))),
        Arc::new(DocsTool::new(Arc::clone(&settings.docs))),
    ];
    tools.extend(
        settings
            .tool_order
            .iter()
            .filter_map(|name| settings.tools.get(name).cloned()),
    );
    let on_tool_error = |tool: &str, error: &str| inner.host.on_tool_error(tool, error);
    let request_context = chat.body.context.as_ref().map(|c| Arc::new(c.clone()));
    let turn_deadline = tokio::time::Instant::now() + settings.limits.timeout;
    let turn_endings = effective_turn_endings(
        &settings.turn_endings,
        &chat.offered_efforts,
        provider.config.default_effort,
    );
    let turn_limits = match provider.config.max_tokens {
        Some(max_tokens) => Limits {
            max_tokens,
            ..settings.limits
        },
        None => settings.limits,
    };
    let turn = agent::run_turn_with(
        TurnInput {
            connector: provider.config.connector.as_ref(),
            model: &chat.body.model,
            effort: chat.body.effort,
            reasoning: settings.reasoning,
            system: &settings.system,
            history: &chat.history,
            prompt: &chat.body.prompt,
            view_context: chat.view_context.as_deref(),
            locale: chat.body.locale.as_deref(),
            context: extras.context.as_deref(),
            tools: &tools,
            limits: &turn_limits,
            turn_endings: &turn_endings,
            turn_deadline: Some(turn_deadline),
            server_tools: extras.server_tools,
            prompt_cache_key: Some(&chat.body.conversation_id),
            owner,
            cancel: &cancel,
            emit: &emit,
            on_tool_error: &on_tool_error,
        },
        TurnRequestContext {
            request_context,
            extensions: &extras.extensions,
            dashboards: Some(Arc::clone(&dashboards)),
        },
    );
    let mut turn = std::pin::pin!(turn);
    let mut timed_out = false;
    let turn = tokio::select! {
        turn = &mut turn => turn,
        () = tokio::time::sleep_until(turn_deadline) => {
            // The turn ends itself, so its report counts what it spent.
            timed_out = true;
            cancel.cancel();
            turn.await
        }
    };
    let mut error = turn.error.map(|code| {
        if timed_out && code == ErrorCode::Aborted {
            ErrorCode::Timeout
        } else {
            code
        }
    });
    let cost_usd = inner
        .host
        .price(&chat.body.provider, &chat.body.model, &turn.usage)
        .filter(|c| c.is_finite() && *c >= 0.0);
    let stateful = settings.transcripts.is_some();
    let done = |saved: Option<bool>| WireEvent::Done {
        provider: chat.body.provider.clone(),
        model: chat.body.model.clone(),
        usage: turn.usage.clone(),
        usage_source: "provider",
        stop_reason: turn.stop_reason.as_str().to_owned(),
        history: if stateful {
            Vec::new()
        } else {
            turn.history.clone()
        },
        cost_usd,
        turns_left: Some(turns_left(
            &settings.limits,
            chat.envelope_bytes,
            &turn.history,
            stateful,
            extras.grant.remaining,
        )),
        saved,
    };
    // Measured with the longer of the two `saved` literals.
    if error.is_none() && line(&done(settings.store.as_ref().map(|_| false))).is_none() {
        error = Some(ErrorCode::TooLarge);
    }
    if error.is_none()
        && let Some(transcripts) = &settings.transcripts
    {
        let transcript = Transcript {
            history: turn.history.clone(),
            revision: dashboards.revision(),
        };
        let transcripts = Arc::clone(transcripts);
        let id = chat.body.conversation_id.clone();
        let owned = extras.owner.clone();
        let claim = chat.claim.clone();
        let saved = run_blocking_store(move || {
            let _claim = claim;
            transcripts.save(&id, transcript, owned.as_deref())
        });
        if saved.await.is_err() {
            error = Some(ErrorCode::Failed);
        }
    }
    if let Some(code) = error {
        emit(WireEvent::Error { code }).await;
    }
    let outcome = match error {
        None => Outcome::Ok,
        Some(ErrorCode::Refusal) => Outcome::Refusal,
        Some(_) => Outcome::Error,
    };
    let saved = match settings.store.as_ref() {
        None => None,
        Some(store) => {
            let ok = outcome == Outcome::Ok;
            let (reply, tool_calls, cut) = if ok {
                let mut captured = trace
                    .as_ref()
                    .expect("trace is allocated whenever store is present")
                    .lock()
                    .expect("trace poisoned");
                (
                    std::mem::take(&mut captured.reply),
                    std::mem::take(&mut captured.calls),
                    captured.truncated,
                )
            } else {
                (String::new(), Vec::new(), false)
            };
            let prompt = truncate_utf16(&chat.body.prompt, MAX_RECORD_PROMPT);
            let accepted = if ok {
                dashboards.accepted()
            } else {
                Vec::new()
            };
            let truncated = cut
                || prompt.len() < chat.body.prompt.len()
                || accepted.len() > MAX_RECORD_DASHBOARDS;
            let record = HistoryRecord {
                id: turn_id.clone(),
                conversation_id: chat.body.conversation_id.clone(),
                created_at: now_iso(),
                mode: crate::history::Mode::Hosted,
                provider: chat.body.provider.clone(),
                model: chat.body.model.clone(),
                prompt,
                reply,
                dashboards: accepted[accepted.len().saturating_sub(MAX_RECORD_DASHBOARDS)..]
                    .to_vec(),
                tool_calls,
                usage: turn.usage.clone(),
                usage_source: "provider".to_owned(),
                outcome: Some(outcome),
                error_code: error.map(|code| code.as_str().to_owned()),
                cost_usd,
                truncated,
            };
            let persisted = match fit_record(record) {
                None => false,
                Some(record) => {
                    let store = Arc::clone(store);
                    let owner = extras.owner.clone();
                    let claim = chat.claim.clone();
                    let stored = run_blocking_store(move || {
                        let _claim = claim;
                        store.append(&record, owner.as_deref())
                    });
                    stored.await.is_ok()
                }
            };
            Some(persisted)
        }
    };
    // The next turn may start as soon as the client reads `done`.
    chat.claim = None;
    if error.is_none() {
        emit(done(saved)).await;
    }
    inner.host.on_turn(&TurnReport {
        provider: chat.body.provider.clone(),
        model: chat.body.model.clone(),
        conversation_id: chat.body.conversation_id.clone(),
        usage: turn.usage,
        ms: agent::millis(started.elapsed()),
        rounds: turn.rounds,
        outcome,
        error_code: error,
        cost_usd,
        owner: extras.owner.clone(),
        refusal_category: turn.refusal_category,
    });
    drop(extras.grant);
}

/// Now as `toISOString()` writes it: `2026-12-18T09:00:00.000Z`.
pub(crate) fn now_iso() -> String {
    let now = time::OffsetDateTime::now_utc();
    let format = time::macros::format_description!(
        "[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z"
    );
    now.format(format)
        .unwrap_or_else(|_| "1970-01-01T00:00:00.000Z".to_owned())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn record_trace_caps_reply_utf16_and_tool_calls_incrementally() {
        let mut trace = RecordTrace::default();
        trace.record(&WireEvent::Text {
            text: "a".repeat(MAX_RECORD_REPLY - 1),
        });
        assert!(!trace.truncated);
        // Surrogate pair (2 UTF-16 units) exceeds the remaining 1 unit; later single-unit deltas
        // must not sneak past the cut point.
        trace.record(&WireEvent::Text {
            text: "😀".to_owned(),
        });
        trace.record(&WireEvent::Text {
            text: "z".to_owned(),
        });
        assert_eq!(trace.reply.encode_utf16().count(), MAX_RECORD_REPLY - 1);
        assert!(!trace.reply.ends_with('z'));
        assert!(std::mem::take(&mut trace.truncated));

        for i in 0..(MAX_RECORD_TOOL_CALLS + 10) {
            trace.record(&WireEvent::Tool {
                id: format!("c{i}"),
                name: format!("tool_{i}"),
                state: ToolState::Done,
                input: Some(json!({ "i": i })),
                summary: None,
                ms: Some(1),
                result: None,
            });
            assert_eq!(trace.truncated, i >= MAX_RECORD_TOOL_CALLS);
        }
        assert_eq!(trace.calls.len(), MAX_RECORD_TOOL_CALLS);
        assert_eq!(trace.calls.last().unwrap().name, "tool_31");
    }

    #[test]
    fn a_record_that_loses_its_tool_inputs_to_the_size_bound_is_truncated() {
        let fitted = |size: usize| {
            let call = json!({ "name": "t", "input": "x".repeat(size), "isError": false });
            let record = json!({
                "id": "record-0001", "conversationId": "conversation-1",
                "createdAt": "2026-12-01T10:00:00.000Z", "mode": "hosted", "provider": "p",
                "model": "m", "prompt": "hi", "reply": "ok", "dashboards": [],
                "toolCalls": vec![call; 6], "usage": { "input": 1, "output": 1 },
                "usageSource": "provider",
            });
            fit_record(serde_json::from_value(record).unwrap()).unwrap()
        };
        let whole = fitted(10);
        assert!(!whole.truncated && whole.tool_calls[0].input.is_string());
        let cut = fitted(100_000);
        assert!(cut.truncated && cut.tool_calls.iter().all(|call| call.input.is_null()));
    }
}
