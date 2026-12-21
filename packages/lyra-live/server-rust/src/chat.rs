//! `POST {base}/chat`: request validation, then one streamed turn. Every failure before the
//! stream starts is an HTTP error with an `{error}` body; after the 200 the only way to fail is
//! the `error` event. The turn runs in its own task, so a client that disconnects cancels it and
//! the turn is still recorded.

use std::sync::Arc;
use std::time::Instant;

use axum::body::Body;
use axum::http::StatusCode;
use axum::response::Response;
use bytes::Bytes;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

use crate::agent::{self, TurnInput};
use crate::dashboard::{CandidateTool, TurnDashboards};
use crate::docs::DocsTool;
use crate::history::{HistoryRecord, RecordToolCall, Transcript, is_id, validate_record};
use crate::host::{ChatBody, Outcome, RateGrant, TurnReport};
use crate::http::{self, Refusal, refuse};
use crate::locale;
use crate::server::Inner;
use crate::settings::Provider;
use crate::tool::{Tool, truncate};
use crate::types::{Effort, ErrorCode, Json, Message, Part, Role, ToolState, WireEvent};
use crate::view_context::parse_view_context;

const MAX_LABEL: usize = 200;
const MAX_HOST_CONTEXT_BYTES: usize = 2048;
const MAX_LINE_BYTES: usize = 524_288;
const MAX_RECORD_PROMPT: usize = 4000;
const MAX_RECORD_REPLY: usize = 65_536;
const MAX_RECORD_DASHBOARDS: usize = 8;
const MAX_RECORD_TOOL_CALLS: usize = 32;

/// A chat request that passed every check.
pub(crate) struct ChatRequest {
    pub provider: usize,
    pub body: ChatBody,
    pub history: Vec<Message>,
    pub view_context: Option<String>,
    pub revision: u64,
}

fn bad() -> Refusal {
    refuse(StatusCode::BAD_REQUEST, ErrorCode::Request)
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

/// Rebuilds the client's history from known members only.
fn history(value: Option<&Json>, max_messages: usize) -> Result<Vec<Message>, Refusal> {
    let Some(value) = value else {
        return Ok(Vec::new());
    };
    let messages = value
        .as_array()
        .filter(|m| m.len() <= max_messages)
        .ok_or_else(bad)?;
    messages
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
                .ok_or_else(bad)?;
            Ok(Message {
                role,
                parts: parts.iter().map(part).collect::<Result<_, _>>()?,
            })
        })
        .collect()
}

/// Validates a parsed chat body.
pub(crate) async fn parse(inner: &Inner, body: &Json) -> Result<ChatRequest, Refusal> {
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
    let stored = match (&settings.transcripts, body.contains_key("conversationId")) {
        (Some(store), true) => match store.load(&conversation_id) {
            Ok(Some(transcript)) => Some(transcript),
            Ok(None) => return Err(refuse(StatusCode::NOT_FOUND, ErrorCode::Request)),
            Err(_) => return Err(refuse(StatusCode::INTERNAL_SERVER_ERROR, ErrorCode::Failed)),
        },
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
    let locale = match body.get("locale") {
        None => None,
        Some(Json::String(tag)) => Some(locale::canonical(tag).ok_or_else(bad)?),
        Some(_) => return Err(bad()),
    };
    let context = body.get("context").cloned();
    if context
        .as_ref()
        .is_some_and(|c| c.to_string().len() > settings.limits.max_context_bytes)
    {
        return Err(refuse(
            StatusCode::PAYLOAD_TOO_LARGE,
            ErrorCode::ContextTooLarge,
        ));
    }
    let models = provider
        .models()
        .await
        .ok_or_else(|| refuse(StatusCode::BAD_GATEWAY, ErrorCode::ProviderUnavailable))?;
    let model = models.iter().find(|m| m.id == model_id).ok_or_else(bad)?;
    let effort = match body.get("effort") {
        None => None,
        Some(value) => {
            let effort = value.as_str().and_then(Effort::parse).ok_or_else(bad)?;
            if !provider.efforts(model).contains(&effort) {
                return Err(bad());
            }
            Some(effort)
        }
    };
    let view = parse_view_context(body.get("viewContext"));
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
    })
}

/// What the route resolved before the turn.
pub(crate) struct TurnExtras {
    pub context: Option<String>,
    pub owner: Option<String>,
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

fn line(event: &WireEvent) -> Option<Bytes> {
    let mut text = serde_json::to_vec(event).ok()?;
    text.push(b'\n');
    (text.len() <= MAX_LINE_BYTES).then(|| Bytes::from(text))
}

/// Fits a record into the history bounds: drop tool inputs, then dashboards, before giving up.
fn fit_record(record: HistoryRecord) -> Option<HistoryRecord> {
    let strip_inputs = |mut r: HistoryRecord| {
        for call in &mut r.tool_calls {
            call.input = Json::Null;
        }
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

/// Starts the turn's task and returns the streamed response.
pub(crate) fn stream(inner: Arc<Inner>, chat: ChatRequest, extras: TurnExtras) -> Response {
    let (sender, receiver) = mpsc::unbounded_channel::<Bytes>();
    let cancel = CancellationToken::new();
    let watcher = {
        let (sender, cancel) = (sender.clone(), cancel.clone());
        tokio::spawn(async move {
            sender.closed().await;
            cancel.cancel();
        })
    };
    tokio::spawn(async move {
        run(&inner, chat, extras, sender, cancel).await;
        watcher.abort();
    });
    let body = futures::stream::unfold(receiver, |mut receiver| async move {
        receiver
            .recv()
            .await
            .map(|bytes| (Ok::<Bytes, std::io::Error>(bytes), receiver))
    });
    http::ndjson(Body::from_stream(body))
}

async fn run(
    inner: &Inner,
    chat: ChatRequest,
    extras: TurnExtras,
    sender: mpsc::UnboundedSender<Bytes>,
    cancel: CancellationToken,
) {
    let settings = &inner.settings;
    let started = Instant::now();
    let provider = &settings.providers[chat.provider];
    let turn_id = uuid::Uuid::new_v4().to_string();
    let reply = Arc::new(std::sync::Mutex::new(String::new()));
    let calls = Arc::new(std::sync::Mutex::new(Vec::<RecordToolCall>::new()));
    let emit: Arc<dyn Fn(WireEvent) + Send + Sync> = {
        let (sender, reply, calls) = (sender.clone(), Arc::clone(&reply), Arc::clone(&calls));
        Arc::new(move |event: WireEvent| {
            match &event {
                WireEvent::Text { text } => reply.lock().expect("reply poisoned").push_str(text),
                WireEvent::Tool {
                    name,
                    state: state @ (ToolState::Done | ToolState::Error),
                    input,
                    ..
                } => {
                    calls.lock().expect("calls poisoned").push(RecordToolCall {
                        name: name.clone(),
                        input: input.clone().unwrap_or(Json::Null),
                        is_error: *state == ToolState::Error,
                    });
                }
                _ => {}
            }
            if let Some(bytes) = line(&event) {
                // A closed stream means the client left; the cancellation watcher ends the turn.
                let _ = sender.send(bytes);
            }
        })
    };
    emit(WireEvent::Start {
        conversation_id: chat.body.conversation_id.clone(),
        turn_id: turn_id.clone(),
    });
    let dashboards = Arc::new(TurnDashboards::new(
        turn_id.clone(),
        Arc::clone(&emit),
        Arc::clone(&inner.verdicts),
        settings.limits.tool_timeout,
        chat.revision,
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
    let emit_ref = Arc::clone(&emit);
    let emit_fn = move |event: WireEvent| emit_ref(event);
    let turn = agent::run_turn(TurnInput {
        connector: provider.config.connector.as_ref(),
        model: &chat.body.model,
        effort: chat.body.effort,
        system: &settings.system,
        history: &chat.history,
        prompt: &chat.body.prompt,
        view_context: chat.view_context.as_deref(),
        locale: chat.body.locale.as_deref(),
        context: extras.context.as_deref(),
        tools: &tools,
        limits: &settings.limits,
        server_tools: extras.server_tools,
        cancel: &cancel,
        emit: &emit_fn,
    });
    let turn = tokio::select! {
        turn = turn => Some(turn),
        () = tokio::time::sleep(settings.limits.timeout) => None,
    };
    let timed_out = turn.is_none();
    let turn = turn.unwrap_or_else(|| agent::TurnResult {
        history: chat.history.clone(),
        usage: Default::default(),
        stop_reason: crate::StopReason::Other,
        error: Some(ErrorCode::Timeout),
        refusal_category: None,
        rounds: 0,
    });
    let mut error = turn.error.map(|code| {
        if timed_out && code == ErrorCode::Aborted {
            ErrorCode::Timeout
        } else {
            code
        }
    });
    if error.is_none()
        && let Some(transcripts) = &settings.transcripts
        && transcripts
            .save(
                &chat.body.conversation_id,
                Transcript {
                    history: turn.history.clone(),
                    revision: dashboards.revision(),
                },
            )
            .is_err()
    {
        error = Some(ErrorCode::Failed);
    }
    if let Some(code) = error {
        emit(WireEvent::Error { code });
    }
    let cost_usd = inner
        .host
        .price(&chat.body.provider, &chat.body.model, &turn.usage)
        .filter(|c| c.is_finite() && *c >= 0.0);
    let outcome = match error {
        None => Outcome::Ok,
        Some(ErrorCode::Refusal) => Outcome::Refusal,
        Some(_) => Outcome::Error,
    };
    let saved = settings.store.as_ref().map(|store| {
        let ok = outcome == Outcome::Ok;
        let record = HistoryRecord {
            id: turn_id.clone(),
            conversation_id: chat.body.conversation_id.clone(),
            created_at: now_iso(),
            mode: crate::history::Mode::Hosted,
            provider: chat.body.provider.clone(),
            model: chat.body.model.clone(),
            prompt: truncate(&chat.body.prompt, MAX_RECORD_PROMPT),
            reply: if ok {
                truncate(&reply.lock().expect("reply poisoned"), MAX_RECORD_REPLY)
            } else {
                String::new()
            },
            dashboards: if ok {
                let all = dashboards.accepted();
                all[all.len().saturating_sub(MAX_RECORD_DASHBOARDS)..].to_vec()
            } else {
                Vec::new()
            },
            tool_calls: if ok {
                calls
                    .lock()
                    .expect("calls poisoned")
                    .iter()
                    .take(MAX_RECORD_TOOL_CALLS)
                    .cloned()
                    .collect()
            } else {
                Vec::new()
            },
            usage: turn.usage.clone(),
            usage_source: "provider".to_owned(),
            outcome: Some(outcome),
            error_code: error.map(|code| code.as_str().to_owned()),
            cost_usd,
        };
        fit_record(record)
            .is_some_and(|record| store.append(&record, extras.owner.as_deref()).is_ok())
    });
    if error.is_none() {
        let used = turn.history.iter().filter(|m| m.role == Role::User).count() as u64;
        let left = settings.limits.max_turns.saturating_sub(used);
        let turns_left = extras
            .grant
            .remaining
            .map_or(left, |remaining| remaining.min(left));
        emit(WireEvent::Done {
            provider: chat.body.provider.clone(),
            model: chat.body.model.clone(),
            usage: turn.usage.clone(),
            usage_source: "provider",
            stop_reason: turn.stop_reason.as_str().to_owned(),
            history: if settings.transcripts.is_some() {
                Vec::new()
            } else {
                turn.history.clone()
            },
            cost_usd,
            turns_left: Some(turns_left),
            saved,
        });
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
