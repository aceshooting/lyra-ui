//! The stateless agent loop: one user turn in, the appended neutral history out. Each round
//! streams one model call, keeps the assistant message in arrival order, runs the requested tools
//! in parallel and feeds their results back, until the model answers without tools. A failed or
//! aborted turn returns the input history unchanged, so a half exchange is never stored.

use std::sync::Arc;
use std::time::{Duration, Instant};

use futures::StreamExt;
use tokio_util::sync::CancellationToken;

use crate::connector::{Connector, ModelRequest, ProviderError, StopReason, StreamEvent};
use crate::locale;
use crate::settings::Limits;
use crate::tool::{Tool, ToolContext, ToolResult, run_tool, truncate};
use crate::types::{Effort, ErrorCode, Json, Message, Part, Role, ToolState, Usage, WireEvent};

const MAX_CONTEXT_BYTES: usize = 2048;
const MAX_SUMMARY_CHARS: usize = 200;
const MAX_NAME_ECHO: usize = 64;

/// Everything one turn needs.
pub(crate) struct TurnInput<'a> {
    pub connector: &'a dyn Connector,
    pub model: &'a str,
    pub effort: Option<Effort>,
    pub system: &'a str,
    pub history: &'a [Message],
    pub prompt: &'a str,
    pub view_context: Option<&'a str>,
    pub locale: Option<&'a str>,
    pub context: Option<&'a str>,
    pub tools: &'a [Arc<dyn Tool>],
    pub limits: &'a Limits,
    pub server_tools: bool,
    pub owner: Option<&'a str>,
    pub cancel: &'a CancellationToken,
    pub emit: &'a (dyn Fn(WireEvent) + Sync),
    /// Receives a failed tool's name and the text of its [`crate::ToolError::Failed`].
    pub on_tool_error: &'a (dyn Fn(&str, &str) + Sync),
}

/// The outcome of one turn. On failure `history` is the input history and `error` is set;
/// `usage` still reports what was spent.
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
fn user_message(input: &TurnInput<'_>) -> Result<Message, ErrorCode> {
    let mut lines = Vec::new();
    if let Some(tag) = input.locale {
        let tag = locale::canonical(tag).ok_or(ErrorCode::Request)?;
        lines.push(format!(
            "Language: write the reply in {}.",
            locale::language_name(&tag)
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

struct Round {
    parts: Vec<Part>,
    calls: Vec<(String, String, Json)>,
    stop: StopReason,
    category: Option<String>,
    usage: Usage,
}

/// Streams one model call; one re-issue only for a `network` failure before the first event.
async fn stream_round(
    input: &TurnInput<'_>,
    request: &ModelRequest,
    rounds: &mut u32,
) -> Result<Round, Failure> {
    for attempt in 0..2 {
        *rounds += 1;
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
                next = stream.next() => next,
                () = input.cancel.cancelled() => return Err(ErrorCode::Aborted.into()),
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
            seen = true;
            match event {
                StreamEvent::TextDelta(text) if text.is_empty() => {}
                StreamEvent::TextDelta(text) => {
                    match round.parts.last_mut() {
                        Some(Part::Text { text: last }) => last.push_str(&text),
                        _ => round.parts.push(Part::Text { text: text.clone() }),
                    }
                    (input.emit)(WireEvent::Text { text });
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
                StreamEvent::Usage(usage) => round.usage = usage,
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
    }
}

/// The result, or an error result when its serialized output is over `max` bytes: the whole
/// conversation carries it from here on.
fn fitted(result: ToolResult, max: usize) -> ToolResult {
    if result.output.to_string().len() <= max {
        return result;
    }
    rejected(&format!(
        "tool output is over {max} bytes; ask for less data"
    ))
}

/// Runs one round's tool calls in parallel, emitting `status` and `tool` events around each.
async fn run_calls(
    input: &TurnInput<'_>,
    calls: &[(String, String, Json)],
    conversation: Arc<Vec<Message>>,
) -> Message {
    let runs = calls.iter().enumerate().map(|(index, (id, name, call))| {
        let conversation = Arc::clone(&conversation);
        async move {
            let started = Instant::now();
            (input.emit)(WireEvent::Tool {
                id: id.clone(),
                name: name.clone(),
                state: ToolState::Running,
                input: Some(call.clone()),
                summary: None,
                ms: None,
            });
            let tool = input.tools.iter().find(|tool| tool.name() == name);
            let result = if index >= input.limits.max_tool_calls_per_round {
                rejected("too many tool calls")
            } else if let Some(tool) = tool {
                // Connectors pass a tool input whose JSON did not parse through as the raw string.
                if call.is_string() {
                    rejected("tool input is not valid JSON; send a JSON object")
                } else {
                    (input.emit)(WireEvent::Status { tool: name.clone() });
                    let ctx = ToolContext {
                        call_id: id.clone(),
                        cancel: input.cancel.clone(),
                        owner: input.owner.map(str::to_owned),
                        conversation,
                    };
                    let on_failed = |error: &str| (input.on_tool_error)(name, error);
                    let timeout = input.limits.tool_timeout;
                    let result =
                        run_tool(tool.as_ref(), call.clone(), ctx, timeout, &on_failed).await;
                    fitted(result, input.limits.max_tool_output_bytes)
                }
            } else {
                rejected(&format!("unknown tool: {}", truncate(name, MAX_NAME_ECHO)))
            };
            let summary = match (&result.output, result.is_error) {
                (Json::String(text), true) => Some(truncate(text, MAX_SUMMARY_CHARS)),
                _ => None,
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
            });
            Part::ToolResult {
                id: id.clone(),
                name: name.clone(),
                output: result.output,
                is_error: result.is_error,
            }
        }
    });
    Message {
        role: Role::Tool,
        parts: futures::future::join_all(runs).await,
    }
}

async fn run(
    input: &TurnInput<'_>,
    usage: &mut Usage,
    rounds: &mut u32,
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
    let mut messages = input.history.to_vec();
    messages.push(user_message(input)?);
    let tools = input
        .tools
        .iter()
        .map(|tool| tool.spec())
        .collect::<Vec<_>>();
    let mut round_number = 1;
    loop {
        if input.cancel.is_cancelled() {
            return Err(ErrorCode::Aborted.into());
        }
        let request = ModelRequest {
            model: input.model.to_owned(),
            system: input.system.to_owned(),
            messages: messages.clone(),
            tools: tools.clone(),
            max_tokens: limits.max_tokens,
            effort: input.effort,
            server_tools: input.server_tools,
        };
        let round = stream_round(input, &request, rounds).await?;
        *usage = usage.add(&round.usage);
        if usage.server_tool_uses() > limits.max_server_tool_uses {
            return Err(ErrorCode::SearchLimit.into());
        }
        match round.stop {
            StopReason::Refusal => {
                return Err(Failure {
                    code: ErrorCode::Refusal,
                    category: round.category,
                });
            }
            StopReason::ContextFull => return Err(ErrorCode::ContextFull.into()),
            _ => {}
        }
        if !round.parts.is_empty() {
            messages.push(Message {
                role: Role::Assistant,
                parts: round.parts,
            });
        }
        if round.calls.is_empty() && round.stop != StopReason::Pause {
            return Ok((messages, round.stop));
        }
        if round_number >= limits.max_rounds {
            return Err(ErrorCode::TooManyRounds.into());
        }
        if !round.calls.is_empty() {
            let conversation = Arc::new(messages.clone());
            messages.push(run_calls(input, &round.calls, conversation).await);
            if input.cancel.is_cancelled() {
                return Err(ErrorCode::Aborted.into());
            }
        }
        round_number += 1;
    }
}

/// Runs one user turn. Before any provider call an empty or over-long prompt, an invalid locale
/// or an oversized host context fails with `request`, and a history already holding `max_turns`
/// user turns with `conversation-full`. Never emits `done` or `error`: the caller does, after
/// storing the turn.
pub(crate) async fn run_turn(input: TurnInput<'_>) -> TurnResult {
    let mut usage = Usage::default();
    let mut rounds = 0;
    match run(&input, &mut usage, &mut rounds).await {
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
