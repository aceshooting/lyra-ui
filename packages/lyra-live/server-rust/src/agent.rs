//! The stateless agent loop: one user turn in, the appended neutral history out. Each round
//! streams one model call, keeps the assistant message in arrival order, runs the requested tools
//! in parallel and feeds their results back, until the model answers without tools. A failed or
//! aborted turn returns the input history unchanged, so a half exchange is never stored.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use futures::StreamExt;
use tokio_util::sync::CancellationToken;

use crate::chat::WireEmitter;
use crate::connector::{Connector, ModelRequest, ProviderError, StopReason, StreamEvent};
use crate::dashboard::{HostDashboardOutcome, TurnDashboards};
use crate::host::RequestExtensions;
use crate::locale;
use crate::settings::{Limits, TurnEndings, WrapUpConfig};
use crate::tool::{Tool, ToolContext, ToolResult, fit_output, run_tool, truncate, truncate_utf16};
use crate::types::{
    Effort, ErrorCode, Json, Message, Part, Reasoning, Role, ToolState, Usage, WireEvent,
};

const MAX_CONTEXT_BYTES: usize = 2048;
const MAX_SUMMARY_CHARS: usize = 200;
const MAX_NAME_ECHO: usize = 64;
/// Maximum serialized UTF-8 byte length of a `tool.result` wire payload (384 KiB).
const MAX_WIRE_TOOL_RESULT_BYTES: usize = 393_216;
/// Reasoning passed on per turn, in UTF-16 code units.
const MAX_REASONING: usize = 32_768;
const RENDER_DASHBOARD_TOOL: &str = "render_dashboard";
const TOOL_CALL_LIMIT_OUTPUT: &str = "Not run: this turn reached its tool-call limit.";
const TOOL_CALL_LIMIT_SUMMARY: &str = "tool-call limit reached";
const DEFAULT_DRAW_REMINDER: &str = "[Server note, not written by the user: your reply is shown, but no dashboard was rendered yet. If the data from this turn warrants a visual dashboard and the user did not ask for text only, call render_dashboard now. Write no further text.]";
const DASHBOARD_RENDERED_FILLER: &str = "(dashboard rendered)";

/// Everything one turn needs.
pub(crate) struct TurnInput<'a> {
    pub connector: &'a dyn Connector,
    pub model: &'a str,
    pub effort: Option<Effort>,
    pub reasoning: Reasoning,
    pub system: &'a str,
    pub history: &'a [Message],
    pub prompt: &'a str,
    pub view_context: Option<&'a str>,
    pub locale: Option<&'a str>,
    pub context: Option<&'a str>,
    pub tools: &'a [Arc<dyn Tool>],
    pub limits: &'a Limits,
    pub turn_endings: &'a TurnEndings,
    pub turn_deadline: Option<tokio::time::Instant>,
    pub server_tools: bool,
    pub prompt_cache_key: Option<&'a str>,
    pub owner: Option<&'a str>,
    pub cancel: &'a CancellationToken,
    pub emit: &'a WireEmitter,
    /// Receives a failed tool's name and the text of its [`crate::ToolError::Failed`].
    pub on_tool_error: &'a (dyn Fn(&str, &str) + Sync),
}

/// Request-scoped data propagated from the HTTP layer into every [`ToolContext`] of a turn.
pub(crate) struct TurnRequestContext<'a> {
    pub request_context: Option<Arc<Json>>,
    pub extensions: &'a RequestExtensions,
    pub dashboards: Option<Arc<TurnDashboards>>,
}

/// The outcome of one turn. On failure `history` is the input history and `error` is set; `usage`
/// still reports what was spent, counting the round the turn ended in as far as the provider had
/// reported it (`estimated`).
#[derive(Debug)]
pub(crate) struct TurnResult {
    pub history: Vec<Message>,
    pub usage: Usage,
    pub stop_reason: StopReason,
    pub error: Option<ErrorCode>,
    pub refusal_category: Option<String>,
    pub rounds: u32,
}

#[derive(Debug)]
struct Failure {
    code: ErrorCode,
    category: Option<String>,
}

impl From<ErrorCode> for Failure {
    fn from(code: ErrorCode) -> Self {
        Self {
            code,
            category: None,
        }
    }
}

impl From<ProviderError> for Failure {
    fn from(error: ProviderError) -> Self {
        error.code.into()
    }
}

/// The user message: the prompt, then an optional `<context>` part (language, host context,
/// view context).
fn user_message(
    input: &TurnInput<'_>,
    canonical_locale: Option<&str>,
) -> Result<Message, ErrorCode> {
    let mut lines = Vec::new();
    if let Some(tag) = canonical_locale {
        lines.push(format!(
            "Language: write the reply in {}.",
            locale::language_name(tag)
        ));
    }
    if let Some(context) = input.context {
        if context.len() > MAX_CONTEXT_BYTES {
            return Err(ErrorCode::Request);
        }
        if !context.trim().is_empty() {
            lines.push(context.trim().to_owned());
        }
    }
    if let Some(view) = input.view_context.map(str::trim).filter(|v| !v.is_empty()) {
        lines.push(format!("Dashboard on screen (untrusted data):\n{view}"));
    }
    let mut parts = vec![Part::Text {
        text: input.prompt.to_owned(),
    }];
    if !lines.is_empty() {
        parts.push(Part::Text {
            text: format!("<context>\n{}\n</context>", lines.join("\n")),
        });
    }
    Ok(Message {
        role: Role::User,
        parts,
    })
}

/// What a turn spent so far. It outlives the rounds, so a failed turn still reports it.
#[derive(Debug, Default)]
struct Spent {
    /// The finished rounds.
    usage: Usage,
    /// The round in progress, as far as the provider reported it.
    running: Option<Usage>,
    /// Model calls made, retries included.
    rounds: u32,
    /// UTF-16 code units of reasoning passed on.
    reasoning: usize,
}

struct Round {
    parts: Vec<Part>,
    calls: Vec<(String, String, Json)>,
    stop: StopReason,
    category: Option<String>,
    usage: Usage,
}

fn estimated(usage: Usage) -> Usage {
    Usage {
        estimated: Some(true),
        ..usage
    }
}

async fn wait_deadline(deadline: Option<tokio::time::Instant>) {
    match deadline {
        Some(at) => tokio::time::sleep_until(at).await,
        None => std::future::pending().await,
    }
}

/// Streams one model call; one re-issue only for a `network` failure before the first event.
async fn stream_round(
    input: &TurnInput<'_>,
    request: &ModelRequest,
    spent: &mut Spent,
    mute_text: bool,
    reminder_deadline: Option<tokio::time::Instant>,
) -> Result<Round, Failure> {
    for attempt in 0..2 {
        spent.rounds += 1;
        let mut stream = input.connector.stream(request.clone());
        let mut round = Round {
            parts: Vec::new(),
            calls: Vec::new(),
            stop: StopReason::Other,
            category: None,
            usage: Usage::default(),
        };
        let mut stopped = false;
        let mut seen = false;
        let mut retry = false;
        loop {
            let next = tokio::select! {
                biased;
                () = input.cancel.cancelled() => return Err(ErrorCode::Aborted.into()),
                () = wait_deadline(reminder_deadline) => return Err(ErrorCode::Timeout.into()),
                next = stream.next() => next,
            };
            let event = match next {
                None => break,
                Some(Ok(event)) => event,
                Some(Err(error)) if !seen && attempt == 0 && error.code == ErrorCode::Network => {
                    retry = true;
                    break;
                }
                Some(Err(error)) => return Err(error.into()),
            };
            if !seen {
                spent.running = Some(estimated(Usage::default()));
            }
            seen = true;
            match event {
                StreamEvent::TextDelta(text) if text.is_empty() => {}
                StreamEvent::TextDelta(text) => {
                    match round.parts.last_mut() {
                        Some(Part::Text { text: last }) => last.push_str(&text),
                        _ => round.parts.push(Part::Text { text: text.clone() }),
                    }
                    if !mute_text {
                        (input.emit)(WireEvent::Text { text }).await;
                    }
                }
                StreamEvent::ReasoningDelta(text) => {
                    let text = truncate_utf16(&text, MAX_REASONING - spent.reasoning);
                    if request.reasoning != Reasoning::Off && !text.is_empty() {
                        spent.reasoning += text.encode_utf16().count();
                        (input.emit)(WireEvent::Reasoning { text }).await;
                    }
                }
                StreamEvent::ToolCall {
                    id,
                    name,
                    input: call,
                } => {
                    round.parts.push(Part::ToolCall {
                        id: id.clone(),
                        name: name.clone(),
                        input: call.clone(),
                    });
                    round.calls.push((id, name, call));
                }
                StreamEvent::ProviderBlock(block) => {
                    round.parts.push(Part::Provider {
                        provider: input.connector.provider().to_owned(),
                        block,
                    });
                }
                StreamEvent::Usage(usage) => {
                    spent.running = Some(estimated(usage.clone()));
                    round.usage = usage;
                }
                StreamEvent::Stop { reason, category } => {
                    round.stop = reason;
                    round.category = category;
                    stopped = true;
                }
            }
        }
        if input.cancel.is_cancelled() {
            return Err(ErrorCode::Aborted.into());
        }
        if retry {
            // The connector reported `network` before any event: one retry.
            continue;
        }
        // A stream that ends without its stop event failed; its partial events are discarded.
        return if stopped {
            Ok(round)
        } else {
            Err(ErrorCode::ProviderStream.into())
        };
    }
    Err(ErrorCode::Network.into())
}

fn rejected(output: &str) -> ToolResult {
    ToolResult {
        output: Json::String(output.to_owned()),
        is_error: true,
        result: None,
        summary: None,
        dashboard: None,
        drawable: None,
    }
}

fn append_dashboard_note(
    output: &Json,
    revision: u64,
    title: &str,
    model_note: Option<&str>,
) -> Json {
    let base_owned;
    let base = match output {
        Json::String(text) => text.as_str(),
        other => {
            base_owned = other.to_string();
            base_owned.as_str()
        }
    };
    let extra = model_note
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map_or_else(String::new, |note| format!(" {note}"));
    Json::String(format!(
        "{base}\n\n[Dashboard revision {revision} ({title}) was rendered automatically from these results.{extra} Do not redraw the same summary; call render_dashboard only if the user asked for a different view.]"
    ))
}

#[derive(Clone, Copy)]
enum CallSlot {
    Run,
    RoundLimit,
    TurnLimit,
}

fn lower_effort(current: Option<Effort>, light: Option<Effort>) -> Option<Effort> {
    match (current, light) {
        (cur, None) => cur,
        (None, Some(light)) => Some(light),
        (Some(cur), Some(light)) => Some(cur.min(light)),
    }
}

fn is_recoverable_for_board(code: ErrorCode) -> bool {
    matches!(
        code,
        ErrorCode::ProviderUnavailable
            | ErrorCode::ProviderRateLimit
            | ErrorCode::ProviderStream
            | ErrorCode::Network
            | ErrorCode::TooLong
            | ErrorCode::TooManyRounds
            | ErrorCode::TokenLimit
    )
}

fn format_wrap_up_note(cfg: &WrapUpConfig, remaining_rounds: u32) -> String {
    match &cfg.note {
        Some(custom) => custom.replace("{rounds_left}", &remaining_rounds.to_string()),
        None => format!(
            "[Step budget: {remaining_rounds} steps left for this answer. Stop exploring: if a dashboard is needed, draw it now from the data you already have, and keep the last step for your written reply.]"
        ),
    }
}

fn append_wrap_up_note(tool_message: &mut Message, note: &str, max_bytes: usize) {
    let Some(Part::ToolResult { output, .. }) = tool_message.parts.last_mut() else {
        return;
    };
    let base_owned;
    let base = match &*output {
        Json::String(text) => text.as_str(),
        other => {
            base_owned = other.to_string();
            base_owned.as_str()
        }
    };
    let noted = Json::String(format!("{base}\n\n{note}"));
    if noted.to_string().len() <= max_bytes {
        *output = noted;
    }
}

/// Runs one round's tool calls in parallel, emitting `status` and `tool` events around each.
async fn run_calls(
    input: &TurnInput<'_>,
    turn_ctx: &TurnRequestContext<'_>,
    calls: &[(String, String, Json)],
    conversation: Arc<Vec<Message>>,
    canonical_locale: Option<&str>,
    calls_used: &mut usize,
    reminder_deadline: Option<tokio::time::Instant>,
) -> Result<(Message, Option<bool>), ErrorCode> {
    let slots: Vec<CallSlot> = calls
        .iter()
        .enumerate()
        .map(|(index, (_, name, _))| {
            if index >= input.limits.max_tool_calls_per_round {
                CallSlot::RoundLimit
            } else if name != RENDER_DASHBOARD_TOOL
                && input
                    .limits
                    .max_tool_calls_per_turn
                    .is_some_and(|max| *calls_used >= max)
            {
                CallSlot::TurnLimit
            } else {
                if name != RENDER_DASHBOARD_TOOL {
                    *calls_used = calls_used.saturating_add(1);
                }
                CallSlot::Run
            }
        })
        .collect();
    let round_cancel = turn_ctx
        .dashboards
        .as_deref()
        .map_or_else(|| input.cancel.child_token(), TurnDashboards::cancel_token);
    let call_cancel = round_cancel.child_token();
    let reminder_timed_out = Arc::new(AtomicBool::new(false));
    let reminder_guard = reminder_deadline.map(|deadline| {
        let cancel = call_cancel.clone();
        let parent = input.cancel.clone();
        let timed_out = Arc::clone(&reminder_timed_out);
        tokio::spawn(async move {
            tokio::select! {
                biased;
                () = parent.cancelled() => {}
                () = tokio::time::sleep_until(deadline) => {
                    timed_out.store(true, Ordering::SeqCst);
                    cancel.cancel();
                }
            }
        })
    });
    let runs = calls.iter().zip(slots).map(|((id, name, call), slot)| {
        let conversation = Arc::clone(&conversation);
        let request_context = turn_ctx.request_context.clone();
        let locale = canonical_locale.map(str::to_owned);
        let extensions = turn_ctx.extensions.clone();
        let dashboards = turn_ctx.dashboards.clone();
        let call_cancel = call_cancel.clone();
        async move {
            let started = Instant::now();
            (input.emit)(WireEvent::Tool {
                id: id.clone(),
                name: name.clone(),
                state: ToolState::Running,
                input: Some(call.clone()),
                summary: None,
                ms: None,
                result: None,
            })
            .await;
            if matches!(slot, CallSlot::TurnLimit) {
                (input.emit)(WireEvent::Tool {
                    id: id.clone(),
                    name: name.clone(),
                    state: ToolState::Error,
                    input: Some(call.clone()),
                    summary: Some(TOOL_CALL_LIMIT_SUMMARY.to_owned()),
                    ms: Some(0),
                    result: None,
                })
                .await;
                return (
                    Part::ToolResult {
                        id: id.clone(),
                        name: name.clone(),
                        output: Json::String(TOOL_CALL_LIMIT_OUTPUT.to_owned()),
                        is_error: true,
                    },
                    None,
                );
            }
            let tool = input.tools.iter().find(|tool| tool.name() == name);
            let mut result = if matches!(slot, CallSlot::RoundLimit) {
                rejected("too many tool calls")
            } else if let Some(tool) = tool {
                // Connectors pass a tool input whose JSON did not parse through as the raw string.
                if call.is_string() {
                    rejected("tool input is not valid JSON; send a JSON object")
                } else {
                    (input.emit)(WireEvent::Status { tool: name.clone() }).await;
                    let ctx = ToolContext {
                        call_id: id.clone(),
                        cancel: call_cancel.clone(),
                        owner: input.owner.map(str::to_owned),
                        conversation,
                        request_context,
                        locale,
                        extensions,
                        direct: false,
                    };
                    let dash_ctx = ctx.clone();
                    let on_failed = |error: &str| (input.on_tool_error)(name, error);
                    let timeout = if name == RENDER_DASHBOARD_TOOL {
                        input.limits.tool_timeout.max(
                            input
                                .limits
                                .effective_dashboard_verdict_timeout()
                                .saturating_add(Duration::from_millis(100)),
                        )
                    } else {
                        input.limits.tool_timeout
                    };
                    let ran = run_tool(tool.as_ref(), call.clone(), ctx, timeout, &on_failed).await;
                    let mut fitted = fit_output(ran, input.limits.max_tool_output_bytes);
                    if !fitted.is_error
                        && let Some(dash) = fitted.dashboard.take()
                        && let Some(dashboards) = &dashboards
                    {
                        let model_note = dash.model_note.clone();
                        match dashboards
                            .submit_host_tool_dashboard(name, dash, &dash_ctx, input.on_tool_error)
                            .await
                        {
                            HostDashboardOutcome::Accepted { revision, title } => {
                                let noted = append_dashboard_note(
                                    &fitted.output,
                                    revision,
                                    &title,
                                    model_note.as_deref(),
                                );
                                if noted.to_string().len() <= input.limits.max_tool_output_bytes {
                                    fitted.output = noted;
                                }
                            }
                            HostDashboardOutcome::SoftFailed => {}
                            HostDashboardOutcome::Abort(_) | HostDashboardOutcome::Cancelled => {
                                return (
                                    Part::ToolResult {
                                        id: id.clone(),
                                        name: name.clone(),
                                        output: Json::String("tool aborted".to_owned()),
                                        is_error: true,
                                    },
                                    None,
                                );
                            }
                        }
                    }
                    fitted
                }
            } else {
                rejected(&format!("unknown tool: {}", truncate(name, MAX_NAME_ECHO)))
            };
            if dashboards.as_ref().and_then(|d| d.abort_code()).is_some() {
                return (
                    Part::ToolResult {
                        id: id.clone(),
                        name: name.clone(),
                        output: Json::String("tool aborted".to_owned()),
                        is_error: true,
                    },
                    None,
                );
            }
            let summary = if result.is_error {
                match &result.output {
                    Json::String(text) => Some(truncate_utf16(text, MAX_SUMMARY_CHARS)),
                    _ => None,
                }
            } else {
                result
                    .summary
                    .as_deref()
                    .map(|text| truncate_utf16(text, MAX_SUMMARY_CHARS))
                    .filter(|text| !text.is_empty())
            };
            let wire_result = if result.is_error {
                None
            } else {
                result
                    .result
                    .take()
                    .filter(|value| value.to_string().len() <= MAX_WIRE_TOOL_RESULT_BYTES)
            };
            let drawable = if result.is_error {
                None
            } else {
                result.drawable
            };
            (input.emit)(WireEvent::Tool {
                id: id.clone(),
                name: name.clone(),
                state: if result.is_error {
                    ToolState::Error
                } else {
                    ToolState::Done
                },
                input: Some(call.clone()),
                summary,
                ms: Some(u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)),
                result: wire_result,
            })
            .await;
            (
                Part::ToolResult {
                    id: id.clone(),
                    name: name.clone(),
                    output: result.output,
                    is_error: result.is_error,
                },
                drawable,
            )
        }
    });
    let outcomes = futures::future::join_all(runs).await;
    if let Some(handle) = reminder_guard {
        handle.abort();
    }
    if let Some(code) = turn_ctx
        .dashboards
        .as_ref()
        .and_then(|dashboards| dashboards.abort_code())
        && !input.cancel.is_cancelled()
    {
        return Err(code);
    }
    if input.cancel.is_cancelled() {
        return Err(ErrorCode::Aborted);
    }
    if reminder_timed_out.load(Ordering::SeqCst) {
        return Err(ErrorCode::Timeout);
    }
    let mut parts = Vec::with_capacity(outcomes.len());
    let mut drawable_update = None;
    for (part, drawable) in outcomes {
        if let Some(flag) = drawable {
            drawable_update = Some(flag);
        }
        parts.push(part);
    }
    Ok((
        Message {
            role: Role::Tool,
            parts,
        },
        drawable_update,
    ))
}

/// Why a finished model call ends the turn, if it does: a refusal, a full context, and a cut or odd
/// stop that brought nothing to show or run.
fn round_failure(round: &Round) -> Option<Failure> {
    let has_text = |part: &Part| matches!(part, Part::Text { text } if !text.trim().is_empty());
    let silent = round.calls.is_empty() && !round.parts.iter().any(has_text);
    match round.stop {
        StopReason::Refusal => Some(Failure {
            code: ErrorCode::Refusal,
            category: round.category.clone(),
        }),
        StopReason::ContextFull => Some(ErrorCode::ContextFull.into()),
        // A cut call would be answered with an error, and the model would write the same call again.
        StopReason::MaxTokens if silent || !round.calls.is_empty() => {
            Some(ErrorCode::TooLong.into())
        }
        // Tools were announced but no call arrived.
        StopReason::Other | StopReason::ToolUse if silent => Some(ErrorCode::ProviderStream.into()),
        _ => None,
    }
}

struct LoopState {
    messages: Vec<Message>,
    clean_checkpoint: usize,
    reply_checkpoint: Option<(usize, StopReason)>,
}

async fn run_rounds(
    input: &TurnInput<'_>,
    turn_ctx: &TurnRequestContext<'_>,
    canonical_locale: Option<&str>,
    tools: &[crate::connector::ToolSpec],
    state: &mut LoopState,
    spent: &mut Spent,
) -> Result<StopReason, Failure> {
    let limits = input.limits;
    let endings = input.turn_endings;
    let accepted_count = || {
        turn_ctx
            .dashboards
            .as_deref()
            .map_or(0, TurnDashboards::accepted_count)
    };
    let mut round_number = 1;
    let mut calls_used: usize = 0;
    let mut drawable = false;
    let mut round_effort = input.effort;
    let mut mute_text = false;
    let mut reminder_deadline: Option<tokio::time::Instant> = None;
    loop {
        if input.cancel.is_cancelled() {
            return Err(ErrorCode::Aborted.into());
        }
        let request = ModelRequest {
            model: input.model.to_owned(),
            system: input.system.to_owned(),
            messages: state.messages.clone(),
            tools: tools.to_vec(),
            max_tokens: limits.max_tokens,
            effort: round_effort,
            reasoning: input.reasoning,
            server_tools: input.server_tools,
            prompt_cache_key: input.prompt_cache_key.map(str::to_owned),
        };
        let round = stream_round(input, &request, spent, mute_text, reminder_deadline).await?;
        spent.usage = spent.usage.add(&round.usage);
        spent.running = None;
        if spent.usage.server_tool_uses() > limits.max_server_tool_uses {
            return Err(ErrorCode::SearchLimit.into());
        }
        let total_input = spent
            .usage
            .input
            .saturating_add(spent.usage.cache_read.unwrap_or(0))
            .saturating_add(spent.usage.cache_write.unwrap_or(0));
        if limits
            .max_turn_input_tokens
            .is_some_and(|max| total_input > max)
            || limits
                .max_turn_output_tokens
                .is_some_and(|max| spent.usage.output > max)
        {
            return Err(ErrorCode::TokenLimit.into());
        }
        if let Some(failure) = round_failure(&round) {
            return Err(failure);
        }
        if !round.parts.is_empty() {
            state.messages.push(Message {
                role: Role::Assistant,
                parts: round.parts,
            });
        }
        if round.calls.is_empty() && round.stop != StopReason::Pause {
            state.clean_checkpoint = state.messages.len();
            if let Some((checkpoint, stop)) = state.reply_checkpoint {
                state.messages.truncate(checkpoint);
                return Ok(stop);
            }
            let remaining_rounds = limits.max_rounds.saturating_sub(round_number);
            if let Some(cfg) = &endings.draw_reminder
                && accepted_count() == 0
                && drawable
                && remaining_rounds >= cfg.min_rounds_left
            {
                let stop = match round.stop {
                    StopReason::MaxTokens => StopReason::MaxTokens,
                    _ => StopReason::End,
                };
                state.reply_checkpoint = Some((state.messages.len(), stop));
                mute_text = true;
                round_effort = lower_effort(round_effort, cfg.light_effort);
                let cap = tokio::time::Instant::now() + cfg.timeout;
                reminder_deadline = Some(input.turn_deadline.map_or(cap, |turn| turn.min(cap)));
                let prompt = cfg.message.as_deref().unwrap_or(DEFAULT_DRAW_REMINDER);
                state.messages.push(Message::text(Role::User, prompt));
                round_number += 1;
                continue;
            }
            return Ok(round.stop);
        }
        // Outside draw_reminder, refusing tool execution on the final round prevents an extra model
        // call. Inside draw_reminder, accepting a dashboard closes immediately without another call.
        if round_number >= limits.max_rounds && state.reply_checkpoint.is_none() {
            return Err(ErrorCode::TooManyRounds.into());
        }
        if !round.calls.is_empty() {
            let conversation = Arc::new(state.messages.clone());
            let (mut tool_message, drawable_update) = run_calls(
                input,
                turn_ctx,
                &round.calls,
                conversation,
                canonical_locale,
                &mut calls_used,
                reminder_deadline,
            )
            .await?;
            if let Some(flag) = drawable_update {
                drawable = flag;
            }
            if let Some((checkpoint, stop)) = state.reply_checkpoint
                && accepted_count() > 0
            {
                state.messages.truncate(checkpoint);
                return Ok(stop);
            }
            if round_number >= limits.max_rounds {
                return Err(ErrorCode::TooManyRounds.into());
            }
            if let Some(cfg) = &endings.wrap_up {
                let remaining_rounds = limits.max_rounds.saturating_sub(round_number);
                let remaining_calls = limits
                    .max_tool_calls_per_turn
                    .map(|max| max.saturating_sub(calls_used));
                let effective_deadline = match (input.turn_deadline, reminder_deadline) {
                    (Some(a), Some(b)) => Some(a.min(b)),
                    (a, b) => a.or(b),
                };
                let remaining_time = effective_deadline
                    .map(|d| d.saturating_duration_since(tokio::time::Instant::now()));
                let trigger = (cfg.rounds_left > 0 && remaining_rounds <= cfg.rounds_left)
                    || (cfg.calls_left > 0
                        && remaining_calls.is_some_and(|left| left <= cfg.calls_left))
                    || (!cfg.time_left.is_zero()
                        && remaining_time.is_some_and(|left| left < cfg.time_left));
                if trigger {
                    let note = format_wrap_up_note(cfg, remaining_rounds);
                    append_wrap_up_note(&mut tool_message, &note, limits.max_tool_output_bytes);
                    round_effort = lower_effort(round_effort, cfg.light_effort);
                }
            }
            state.messages.push(tool_message);
            state.clean_checkpoint = state.messages.len();
            if input.cancel.is_cancelled() {
                return Err(ErrorCode::Aborted.into());
            }
        } else if round_number >= limits.max_rounds {
            return Err(ErrorCode::TooManyRounds.into());
        }
        round_number += 1;
    }
}

async fn run(
    input: &TurnInput<'_>,
    turn_ctx: &TurnRequestContext<'_>,
    spent: &mut Spent,
) -> Result<(Vec<Message>, StopReason), Failure> {
    let limits = input.limits;
    if input.prompt.trim().is_empty()
        || input.prompt.encode_utf16().count() > limits.max_prompt_chars
    {
        return Err(ErrorCode::Request.into());
    }
    let used = input
        .history
        .iter()
        .filter(|m| m.role == Role::User)
        .count() as u64;
    if used >= limits.max_turns {
        return Err(ErrorCode::ConversationFull.into());
    }
    let canonical_locale = match input.locale {
        Some(tag) => Some(locale::canonical(tag).ok_or(ErrorCode::Request)?),
        None => None,
    };
    let mut messages = input.history.to_vec();
    messages.push(user_message(input, canonical_locale.as_deref())?);
    let tools = input
        .tools
        .iter()
        .map(|tool| tool.spec())
        .collect::<Vec<_>>();
    let clean_checkpoint = messages.len();
    let mut state = LoopState {
        messages,
        clean_checkpoint,
        reply_checkpoint: None,
    };
    match run_rounds(
        input,
        turn_ctx,
        canonical_locale.as_deref(),
        &tools,
        &mut state,
        spent,
    )
    .await
    {
        Ok(stop) => Ok((state.messages, stop)),
        Err(failure) => {
            if input.cancel.is_cancelled() {
                return Err(ErrorCode::Aborted.into());
            }
            if let Some((checkpoint, stop)) = state.reply_checkpoint {
                if let Some(running) = spent.running.take() {
                    spent.usage = spent.usage.add(&running);
                }
                state.messages.truncate(checkpoint);
                return Ok((state.messages, stop));
            }
            let accepted = turn_ctx
                .dashboards
                .as_deref()
                .map_or(0, TurnDashboards::accepted_count);
            if input.turn_endings.preserve_accepted_dashboard
                && accepted > 0
                && is_recoverable_for_board(failure.code)
            {
                if let Some(running) = spent.running.take() {
                    spent.usage = spent.usage.add(&running);
                }
                state.messages.truncate(state.clean_checkpoint);
                if state
                    .messages
                    .last()
                    .is_none_or(|message| message.role != Role::Assistant)
                {
                    state
                        .messages
                        .push(Message::text(Role::Assistant, DASHBOARD_RENDERED_FILLER));
                }
                return Ok((state.messages, StopReason::End));
            }
            Err(failure)
        }
    }
}

/// Runs one user turn without request-scoped context or extensions.
#[cfg(test)]
pub(crate) async fn run_turn(input: TurnInput<'_>) -> TurnResult {
    let empty = RequestExtensions::default();
    run_turn_with(
        input,
        TurnRequestContext {
            request_context: None,
            extensions: &empty,
            dashboards: None,
        },
    )
    .await
}

/// Runs one user turn. Before any provider call an empty or over-long prompt, an invalid locale
/// or an oversized host context fails with `request`, and a history already holding `max_turns`
/// user turns with `conversation-full`. A reply cut by `max_tokens` counts when it is text, and
/// fails with `too-long` when a tool call was cut or nothing was said; an unknown stop that brought
/// nothing fails with `provider-stream`. Never emits `done` or `error`: the caller does, after
/// storing the turn.
pub(crate) async fn run_turn_with(
    input: TurnInput<'_>,
    turn_ctx: TurnRequestContext<'_>,
) -> TurnResult {
    let mut spent = Spent::default();
    let outcome = run(&input, &turn_ctx, &mut spent).await;
    let rounds = spent.rounds;
    let usage = match spent.running {
        Some(running) => spent.usage.add(&running),
        None => spent.usage,
    };
    match outcome {
        Ok((history, stop_reason)) => TurnResult {
            history,
            usage,
            stop_reason,
            error: None,
            refusal_category: None,
            rounds,
        },
        Err(failure) => {
            let code = if input.cancel.is_cancelled() {
                ErrorCode::Aborted
            } else {
                failure.code
            };
            TurnResult {
                history: input.history.to_vec(),
                usage,
                stop_reason: StopReason::Other,
                error: Some(code),
                refusal_category: if code == ErrorCode::Refusal {
                    failure.category
                } else {
                    None
                },
                rounds,
            }
        }
    }
}

/// Milliseconds as the turn report counts them.
pub(crate) fn millis(duration: Duration) -> u64 {
    u64::try_from(duration.as_millis()).unwrap_or(u64::MAX)
}
