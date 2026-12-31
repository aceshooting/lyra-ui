//! The tool contract shared by the agent loop and `POST {base}/tools`: a name, a description, an
//! input schema and an async `run`. [`run_tool`] validates the input, bounds the run with a
//! timeout and the turn's cancellation, and turns every failure into an error result the model
//! can read, so one failing tool never ends a turn.

use std::fmt;
use std::sync::Arc;
use std::time::Duration;

use tokio_util::sync::CancellationToken;

use crate::connector::{BoxFuture, ToolSpec};
use crate::host::RequestExtensions;
use crate::schema;
use crate::types::{Json, Message};

const DEFAULT_TIMEOUT: Duration = Duration::from_millis(15_000);
const MAX_TIMEOUT: Duration = Duration::from_millis(300_000);
const MAX_ERROR_CHARS: usize = 500;
const MAX_GUIDED_ERROR_CHARS: usize = 8000;
const MAX_VALIDATION_CHARS: usize = 2000;

/// What a running tool may observe.
#[derive(Debug, Clone, Default)]
pub struct ToolContext {
    /// The model's call id (empty for a direct `POST {base}/tools` run).
    pub call_id: String,
    /// Cancelled when the turn is aborted or the tool times out.
    pub cancel: CancellationToken,
    /// The caller, as named by `identify`; always `None` on a public `POST {base}/tools`.
    pub owner: Option<String>,
    /// The conversation so far, read-only.
    pub conversation: Arc<Vec<Message>>,
    /// Validated `context` JSON from the HTTP request (`requestContext` on `<lr-live-chat>`).
    /// Untrusted client page data; never populated from model tool arguments.
    pub request_context: Option<Arc<Json>>,
    /// Canonicalized BCP 47 `locale` from the HTTP request, if present.
    pub locale: Option<String>,
    /// Trusted server-side request extensions from HTTP middleware and/or [`crate::Host::authorize`].
    pub extensions: RequestExtensions,
    /// `true` for direct `POST {base}/tools` invocations; `false` during a `/chat` turn.
    pub direct: bool,
}

impl ToolContext {
    /// Looks up a typed server-side extension attached by HTTP middleware or [`crate::Host::authorize`].
    #[must_use]
    pub fn extension<T: Send + Sync + 'static>(&self) -> Option<&T> {
        self.extensions.get::<T>()
    }
}

/// Why a tool failed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ToolError {
    /// A message written for the model (for example a repair list), kept up to 8000 characters.
    /// The browser sees it too, so it must never hold a secret or an upstream response body.
    Guided(String),
    /// Any other failure. The model and the browser only learn that the tool failed; the text
    /// goes to [`Host::on_tool_error`](crate::Host::on_tool_error).
    Failed(String),
}

impl fmt::Display for ToolError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Guided(text) | Self::Failed(text) => f.write_str(text),
        }
    }
}

impl std::error::Error for ToolError {}

/// A candidate dashboard emitted directly by a host tool during a `/chat` turn.
#[derive(Debug, Clone, PartialEq)]
pub struct ToolDashboard {
    /// Canvas heading (1..=120 UTF-16 code units after trimming).
    pub title: String,
    /// Complete board JSON object (`{ id, type: "board", children: [...] }`).
    pub board: Json,
    /// Optional extra sentence folded into the automatic acceptance note appended to the tool's
    /// model output after acceptance.
    pub model_note: Option<String>,
    /// Optional override for the client verdict wait (clamped to the turn's verdict wait).
    pub verdict_timeout: Option<Duration>,
}

impl ToolDashboard {
    /// Creates a candidate dashboard with `title` and `board`.
    #[must_use]
    pub fn new(title: impl Into<String>, board: Json) -> Self {
        Self {
            title: title.into(),
            board,
            model_note: None,
            verdict_timeout: None,
        }
    }

    /// Sets an optional extra sentence folded into the model acceptance note.
    #[must_use]
    pub fn with_model_note(mut self, note: impl Into<String>) -> Self {
        self.model_note = Some(note.into());
        self
    }

    /// Sets an optional client verdict wait override (clamped to the turn's verdict wait).
    #[must_use]
    pub fn with_verdict_timeout(mut self, timeout: Duration) -> Self {
        self.verdict_timeout = Some(timeout);
        self
    }
}

/// Structured output returned by [`Tool::run`].
#[derive(Debug, Clone, PartialEq)]
pub struct ToolOutput {
    /// Payload returned to the model in `Part::ToolResult` (subject to `max_tool_output_bytes`).
    /// For `POST {base}/tools`, this is the `output` response field.
    pub output: Json,
    /// Optional browser-facing payload emitted as `tool.result` on `state: "done"` during `/chat`.
    /// Omitted on the wire when `None` or over 384 KiB. Never sent to the model.
    pub result: Option<Json>,
    /// Optional short success summary emitted as `tool.summary` on `state: "done"` (truncated to
    /// 200 UTF-16 code units; omitted when absent or empty).
    pub summary: Option<String>,
    /// Optional candidate dashboard produced directly by the tool during `/chat`.
    pub dashboard: Option<ToolDashboard>,
    /// Optional hint marking whether the turn has chart-worthy data.
    pub drawable: Option<bool>,
}

impl ToolOutput {
    /// Creates a plain output carrying `output` for the model and no browser result, summary or
    /// candidate dashboard.
    #[must_use]
    pub fn new(output: Json) -> Self {
        Self {
            output,
            result: None,
            summary: None,
            dashboard: None,
            drawable: None,
        }
    }

    /// Creates a plain text output for the model.
    #[must_use]
    pub fn text(text: impl Into<String>) -> Self {
        Self::new(Json::String(text.into()))
    }

    /// Attaches a browser-facing `tool.result` payload (never sent to the model).
    #[must_use]
    pub fn with_result(mut self, result: Json) -> Self {
        self.result = Some(result);
        self
    }

    /// Attaches a short success summary emitted as `tool.summary` on `state: "done"`.
    #[must_use]
    pub fn with_summary(mut self, summary: impl Into<String>) -> Self {
        self.summary = Some(summary.into());
        self
    }

    /// Attaches a candidate dashboard emitted during `/chat`.
    #[must_use]
    pub fn with_dashboard(mut self, dashboard: ToolDashboard) -> Self {
        self.dashboard = Some(dashboard);
        self
    }

    /// Marks whether the turn has chart-worthy data.
    #[must_use]
    pub fn with_drawable(mut self, drawable: bool) -> Self {
        self.drawable = Some(drawable);
        self
    }
}

impl From<Json> for ToolOutput {
    fn from(output: Json) -> Self {
        Self::new(output)
    }
}

impl From<String> for ToolOutput {
    fn from(text: String) -> Self {
        Self::text(text)
    }
}

impl From<&str> for ToolOutput {
    fn from(text: &str) -> Self {
        Self::text(text)
    }
}

/// A model-callable tool.
pub trait Tool: Send + Sync + fmt::Debug {
    /// 1 to 64 ASCII letters, digits, underscores or hyphens.
    fn name(&self) -> &str;

    /// What the tool does, for the model.
    fn description(&self) -> &str;

    /// The JSON-schema input advertised to providers.
    fn input_schema(&self) -> &Json;

    /// Checks an input before `run`; the message reaches the model. The default checks
    /// [`Tool::input_schema`] with the supported JSON-schema subset.
    ///
    /// # Errors
    ///
    /// Returns a short description of the first problem.
    fn validate(&self, input: &Json) -> Result<(), String> {
        schema::validate(input, self.input_schema())
    }

    /// Runs the tool on an input that passed [`Tool::validate`].
    fn run<'a>(
        &'a self,
        input: Json,
        ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>>;

    /// The tool as the model sees it.
    fn spec(&self) -> ToolSpec {
        ToolSpec {
            name: self.name().to_owned(),
            description: self.description().to_owned(),
            input_schema: self.input_schema().clone(),
        }
    }
}

/// Whether `name` is usable by every supported provider.
#[must_use]
pub fn is_valid_tool_name(name: &str) -> bool {
    (1..=64).contains(&name.len())
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// The outcome of one tool call, ready to travel back to the model (with optional structured
/// metadata for the browser and dashboard pipeline).
#[derive(Debug, Clone, PartialEq)]
pub struct ToolResult {
    /// The output, or the error text.
    pub output: Json,
    /// Whether `output` is an error result.
    pub is_error: bool,
    /// Optional browser-facing payload from [`ToolOutput::result`]; always `None` on error.
    pub result: Option<Json>,
    /// Optional short success summary from [`ToolOutput::summary`]; always `None` on error.
    pub summary: Option<String>,
    /// Optional candidate dashboard from [`ToolOutput::dashboard`]; always `None` on error.
    pub dashboard: Option<ToolDashboard>,
    /// Optional drawable hint from [`ToolOutput::drawable`]; always `None` on error.
    pub drawable: Option<bool>,
}

impl ToolResult {
    /// An error result cut to `limit` characters.
    #[must_use]
    pub fn error(message: &str, limit: usize) -> Self {
        Self {
            output: Json::String(truncate(message, limit)),
            is_error: true,
            result: None,
            summary: None,
            dashboard: None,
            drawable: None,
        }
    }
}

/// The first `limit` characters of `text`.
#[must_use]
pub fn truncate(text: &str, limit: usize) -> String {
    match text.char_indices().nth(limit) {
        Some((end, _)) => text[..end].to_owned(),
        None => text.to_owned(),
    }
}

/// The longest prefix of `text` whose UTF-16 encoding fits in `max_units` code units.
#[must_use]
pub fn truncate_utf16(text: &str, max_units: usize) -> String {
    let mut units = 0;
    for (index, ch) in text.char_indices() {
        let next = units + ch.len_utf16();
        if next > max_units {
            return text[..index].to_owned();
        }
        units = next;
    }
    text.to_owned()
}

/// The per-tool timeout: `timeout` clamped to 300 s, 15 s when zero.
#[must_use]
pub fn clamp_timeout(timeout: Duration) -> Duration {
    if timeout.is_zero() {
        DEFAULT_TIMEOUT
    } else {
        timeout.min(MAX_TIMEOUT)
    }
}

/// The result, or an error result when its serialized output is over `max` bytes.
pub(crate) fn fit_output(result: ToolResult, max: usize) -> ToolResult {
    if result.output.to_string().len() <= max {
        return result;
    }
    ToolResult::error(
        &format!("tool output is over {max} bytes; ask for less data"),
        MAX_ERROR_CHARS,
    )
}

/// Outcome of one tool run, distinguishing timeout from ordinary tool errors.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ToolOutcome {
    pub result: ToolResult,
    pub timed_out: bool,
}

/// Runs `tool` on an input that has already passed [`Tool::validate`], bounded by `cancel` and a
/// timeout. Dropping the returned future before the tool finishes cancels `ctx.cancel`.
pub(crate) async fn run_validated_tool_outcome(
    tool: &dyn Tool,
    input: Json,
    ctx: ToolContext,
    timeout: Duration,
    on_failed: &(dyn Fn(&str) + Sync),
) -> ToolOutcome {
    if ctx.cancel.is_cancelled() {
        return ToolOutcome {
            result: ToolResult::error("tool aborted", MAX_ERROR_CHARS),
            timed_out: false,
        };
    }
    let parent = ctx.cancel.clone();
    let own = parent.child_token();
    let cancel_on_drop = own.clone().drop_guard();
    let run_ctx = ToolContext {
        cancel: own.clone(),
        ..ctx
    };
    let outcome = tokio::select! {
        result = tool.run(input, run_ctx) => Some(result),
        () = tokio::time::sleep(clamp_timeout(timeout)) => None,
        () = parent.cancelled() => {
            own.cancel();
            return ToolOutcome {
                result: ToolResult::error("tool aborted", MAX_ERROR_CHARS),
                timed_out: false,
            };
        }
    };
    match outcome {
        None => {
            own.cancel();
            ToolOutcome {
                result: ToolResult::error("tool timed out", MAX_ERROR_CHARS),
                timed_out: true,
            }
        }
        Some(Ok(output)) => {
            cancel_on_drop.disarm();
            ToolOutcome {
                result: ToolResult {
                    output: output.output,
                    is_error: false,
                    result: output.result,
                    summary: output.summary,
                    dashboard: output.dashboard,
                    drawable: output.drawable,
                },
                timed_out: false,
            }
        }
        Some(Err(ToolError::Guided(text))) if !text.is_empty() => {
            cancel_on_drop.disarm();
            ToolOutcome {
                result: ToolResult::error(&text, MAX_GUIDED_ERROR_CHARS),
                timed_out: false,
            }
        }
        Some(Err(error)) => {
            cancel_on_drop.disarm();
            // A tool that gives up because it was cancelled did not fail by itself.
            if let ToolError::Failed(text) = &error
                && !own.is_cancelled()
            {
                on_failed(text);
            }
            ToolOutcome {
                result: ToolResult::error("tool failed", MAX_ERROR_CHARS),
                timed_out: false,
            }
        }
    }
}

/// Validates `input`, then runs `tool` under `cancel` and a timeout, reporting whether the run
/// expired its timeout.
pub(crate) async fn run_tool_outcome(
    tool: &dyn Tool,
    input: Json,
    ctx: ToolContext,
    timeout: Duration,
    on_failed: &(dyn Fn(&str) + Sync),
) -> ToolOutcome {
    if ctx.cancel.is_cancelled() {
        return ToolOutcome {
            result: ToolResult::error("tool aborted", MAX_ERROR_CHARS),
            timed_out: false,
        };
    }
    if let Err(message) = tool.validate(&input) {
        let message = if message.is_empty() {
            "invalid input"
        } else {
            &message
        };
        return ToolOutcome {
            result: ToolResult::error(message, MAX_VALIDATION_CHARS),
            timed_out: false,
        };
    }
    run_validated_tool_outcome(tool, input, ctx, timeout, on_failed).await
}

/// Validates `input`, then runs `tool` under `cancel` and a timeout. Never fails: schema
/// failures, tool errors, timeouts and aborts become error results, and a timeout or abort also
/// cancels the token the tool received. The text of a [`ToolError::Failed`] goes to `on_failed`,
/// never into the result.
pub async fn run_tool(
    tool: &dyn Tool,
    input: Json,
    ctx: ToolContext,
    timeout: Duration,
    on_failed: &(dyn Fn(&str) + Sync),
) -> ToolResult {
    run_tool_outcome(tool, input, ctx, timeout, on_failed)
        .await
        .result
}
