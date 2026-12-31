//! Client-side dashboard validation (`dashboardValidation: "client"`): the `render_dashboard`
//! tool emits a `dashboard-candidate` event and waits for the element's verdict on
//! `POST {base}/dashboard-result`, then words the tool result as lyra-gen's
//! `describeDashboardInputOutcome()` does. The first verdict for a call wins; a repeated, late or
//! unknown one is 404, and every pending candidate is dropped when its turn ends.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Map, json};
use tokio::sync::oneshot;
use tokio_util::sync::CancellationToken;

use crate::chat::WireEmitter;
use crate::connector::BoxFuture;
use crate::history::{RecordDashboard, is_id, view_ok};
use crate::host::{DashboardCheck, DashboardCheckContext, DashboardSource};
use crate::tool::{Tool, ToolContext, ToolDashboard, ToolError, ToolOutput, truncate};
use crate::types::{ErrorCode, Json, WireEvent};

const MAX_CALL_ID: usize = 200;
const MAX_REPAIR: usize = 4000;
const MAX_GUIDED_REPAIR: usize = 8000;
const MAX_ENTRIES: usize = 16;
const MAX_NODE_ID: usize = 200;
const MAX_WARNING_CODE: usize = 64;
const MAX_ENTRY_TEXT: usize = 1000;
const TITLE_MAX_LENGTH: usize = 120;
const TIMED_OUT: &str = "dashboard validation timed out";
const DEFAULT_REJECT_MESSAGE: &str = "The dashboard did not pass validation.";
const DOCS_TOOL: &str = "read_element_docs";
const RENDER_TOOL: &str = "render_dashboard";

/// Host check callback invoked before emitting any `dashboard-candidate`.
pub(crate) type DashboardChecker =
    Arc<dyn Fn(&DashboardCheckContext<'_>) -> DashboardCheck + Send + Sync>;

/// Outcome of submitting a host-tool emitted candidate dashboard.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum HostDashboardOutcome {
    /// Accepted by the client at `revision` with trimmed `title`.
    Accepted { revision: u64, title: String },
    /// Soft-failed (invalid envelope, host reject, oversized, timeout or client rejection).
    SoftFailed,
    /// Host check requested terminal turn abort.
    Abort(ErrorCode),
    /// Turn was cancelled while waiting.
    Cancelled,
}

enum CandidateOutcome {
    Verdict {
        verdict: Verdict,
        revision: u64,
        title: String,
    },
    TooLarge,
    DuplicateCall,
    TimedOut,
    Cancelled,
}

/// A layout warning the element reported.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Warning {
    message: String,
    blocking: bool,
}

/// The element's verdict on one candidate.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Verdict {
    ok: bool,
    view: Option<Json>,
    repair: Option<String>,
    isolated: Vec<(String, String)>,
    warnings: Vec<Warning>,
}

/// A pending verdict entry bound to the caller that started the turn.
#[derive(Debug)]
struct PendingEntry {
    owner: Option<String>,
    sender: oneshot::Sender<Verdict>,
}

/// Candidates awaiting a verdict, keyed by turn and call id.
#[derive(Debug, Default)]
pub(crate) struct PendingVerdicts(Mutex<HashMap<(String, String), PendingEntry>>);

impl PendingVerdicts {
    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<(String, String), PendingEntry>> {
        self.0.lock().expect("pending verdicts poisoned")
    }
}

/// Removes a pending candidate when its wait ends, whatever ended it.
struct Registration<'a> {
    pending: &'a PendingVerdicts,
    key: (String, String),
}

impl Drop for Registration<'_> {
    fn drop(&mut self) {
        self.pending.lock().remove(&self.key);
    }
}

/// The tool result text for a verdict and whether it is an error result.
fn outcome(verdict: &Verdict) -> (String, bool) {
    let blocking: Vec<&str> = verdict
        .warnings
        .iter()
        .filter(|w| w.blocking)
        .map(|w| w.message.as_str())
        .collect();
    let isolated: &[(String, String)] = if verdict.ok { &[] } else { &verdict.isolated };
    let rejected =
        verdict.repair.is_some() || (!verdict.ok && isolated.is_empty() && blocking.is_empty());
    if rejected {
        let repair = verdict
            .repair
            .as_deref()
            .unwrap_or("The client did not render the board.");
        return (format!("Not rendered; see {DOCS_TOOL}. {repair}"), true);
    }
    if !isolated.is_empty() {
        let ids: Vec<&str> = isolated.iter().map(|(id, _)| id.as_str()).collect();
        let notes: Vec<String> = isolated
            .iter()
            .map(|(id, repair)| format!("{id}: {repair}"))
            .collect();
        return (
            format!(
                "Not rendered. These components are broken: {}. Fix them and call {RENDER_TOOL} again with the whole board.\n{}",
                ids.join(", "),
                notes.join("\n")
            ),
            false,
        );
    }
    if blocking.is_empty() {
        return ("Dashboard accepted and rendered.".to_owned(), false);
    }
    let lead = if verdict.ok {
        "Rendered for now, but"
    } else {
        "Not rendered yet:"
    };
    let text = format!(
        "{lead} the layout needs a change. {} Call {RENDER_TOOL} once more with the adjusted board.",
        blocking.join(" ")
    );
    (text.split_whitespace().collect::<Vec<_>>().join(" "), false)
}

/// One turn's dashboard state, shared by `render_dashboard` and host-tool candidate boards.
pub(crate) struct TurnDashboards {
    pub turn_id: String,
    pub emit: WireEmitter,
    pub pending: Arc<PendingVerdicts>,
    pub wait: Duration,
    checker: DashboardChecker,
    /// Child of the turn's cancel token; cancelled on turn cancel OR `DashboardCheck::Abort`.
    cancel: CancellationToken,
    abort: Mutex<Option<ErrorCode>>,
    /// Serializes concurrent dashboard submissions within one turn so revisions increase
    /// strictly monotonically.
    gate: tokio::sync::Mutex<()>,
    revision: Mutex<u64>,
    accepted: Mutex<Vec<RecordDashboard>>,
}

impl std::fmt::Debug for TurnDashboards {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("TurnDashboards")
            .field("turn_id", &self.turn_id)
            .finish_non_exhaustive()
    }
}

fn parse_envelope(title: &str, board: Json) -> Option<(String, Json)> {
    let trimmed = title.trim().to_owned();
    if trimmed.is_empty() || trimmed.encode_utf16().count() > TITLE_MAX_LENGTH {
        return None;
    }
    let parsed = match board {
        Json::String(text) => serde_json::from_str::<Json>(&text).ok(),
        other => Some(other),
    };
    Some((trimmed, parsed.filter(Json::is_object)?))
}

fn repair_message(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        DEFAULT_REJECT_MESSAGE.to_owned()
    } else {
        truncate(trimmed, MAX_GUIDED_REPAIR)
    }
}

impl TurnDashboards {
    pub fn new(
        turn_id: String,
        emit: WireEmitter,
        pending: Arc<PendingVerdicts>,
        wait: Duration,
        revision: u64,
        checker: DashboardChecker,
        cancel: CancellationToken,
    ) -> Self {
        Self {
            turn_id,
            emit,
            pending,
            wait,
            checker,
            cancel,
            abort: Mutex::new(None),
            gate: tokio::sync::Mutex::new(()),
            revision: Mutex::new(revision),
            accepted: Mutex::new(Vec::new()),
        }
    }

    /// Child cancel token shared across tool calls of this turn.
    pub fn cancel_token(&self) -> CancellationToken {
        self.cancel.clone()
    }

    /// Records the first terminal abort code and cancels sibling tool work.
    pub fn record_abort(&self, code: ErrorCode) {
        let mut slot = self.abort.lock().expect("abort code poisoned");
        if slot.is_none() {
            *slot = Some(code);
        }
        drop(slot);
        self.cancel.cancel();
    }

    /// Terminal abort code triggered by [`crate::Host::check_dashboard`], if any.
    pub fn abort_code(&self) -> Option<ErrorCode> {
        *self.abort.lock().expect("abort code poisoned")
    }

    /// The revision of the last accepted board.
    pub fn revision(&self) -> u64 {
        *self.revision.lock().expect("revision poisoned")
    }

    /// The accepted boards, oldest first.
    pub fn accepted(&self) -> Vec<RecordDashboard> {
        self.accepted
            .lock()
            .expect("accepted boards poisoned")
            .clone()
    }

    /// Number of dashboards accepted so far in this turn.
    pub fn accepted_count(&self) -> usize {
        self.accepted
            .lock()
            .expect("accepted boards poisoned")
            .len()
    }

    async fn submit_candidate(
        &self,
        call_id: &str,
        owner: Option<&str>,
        title: String,
        board: Json,
        wait: Duration,
        cancel: &CancellationToken,
    ) -> CandidateOutcome {
        let deadline = tokio::time::Instant::now() + wait;
        let _turn_guard = tokio::select! {
            biased;
            () = cancel.cancelled() => return CandidateOutcome::Cancelled,
            () = tokio::time::sleep_until(deadline) => return CandidateOutcome::TimedOut,
            guard = self.gate.lock() => guard,
        };
        if cancel.is_cancelled() {
            return CandidateOutcome::Cancelled;
        }
        if tokio::time::Instant::now() >= deadline {
            return CandidateOutcome::TimedOut;
        }
        let revision = self.revision() + 1;
        let candidate = WireEvent::DashboardCandidate {
            turn_id: self.turn_id.clone(),
            call_id: call_id.to_owned(),
            title: title.clone(),
            board,
            revision,
        };
        if !crate::chat::fits_line(&candidate) {
            return CandidateOutcome::TooLarge;
        }
        let key = (self.turn_id.clone(), call_id.to_owned());
        let (sender, receiver) = oneshot::channel();
        {
            let mut map = self.pending.lock();
            if map.contains_key(&key) {
                return CandidateOutcome::DuplicateCall;
            }
            map.insert(
                key.clone(),
                PendingEntry {
                    owner: owner.map(str::to_owned),
                    sender,
                },
            );
        }
        let _registration = Registration {
            pending: &self.pending,
            key,
        };
        (self.emit)(candidate).await;
        let verdict = tokio::select! {
            biased;
            () = cancel.cancelled() => return CandidateOutcome::Cancelled,
            result = tokio::time::timeout_at(deadline, receiver) => match result {
                Ok(Ok(verdict)) => verdict,
                Ok(Err(_)) | Err(_) => return CandidateOutcome::TimedOut,
            },
        };
        if verdict.ok {
            let mut current = self.revision.lock().expect("revision poisoned");
            *current = (*current).max(revision);
            self.accepted
                .lock()
                .expect("accepted boards poisoned")
                .push(RecordDashboard {
                    title: title.clone(),
                    view: verdict.view.clone().unwrap_or(Json::Null),
                });
        }
        CandidateOutcome::Verdict {
            verdict,
            revision,
            title,
        }
    }

    /// Validates, checks and emits a host-tool candidate dashboard before the tool's
    /// closing event. Never fails the data tool unless [`crate::Host::check_dashboard`] returns
    /// [`DashboardCheck::Abort`].
    pub(crate) async fn submit_host_tool_dashboard(
        &self,
        tool_name: &str,
        dash: ToolDashboard,
        ctx: &ToolContext,
        on_tool_error: &(dyn Fn(&str, &str) + Sync),
    ) -> HostDashboardOutcome {
        if self.cancel.is_cancelled() {
            return self
                .abort_code()
                .map_or(HostDashboardOutcome::Cancelled, HostDashboardOutcome::Abort);
        }
        let Some((title, board)) = parse_envelope(&dash.title, dash.board) else {
            return HostDashboardOutcome::SoftFailed;
        };
        let check_ctx = DashboardCheckContext {
            title: &title,
            board: &board,
            source: DashboardSource::HostTool(tool_name),
            owner: ctx.owner.as_deref(),
            locale: ctx.locale.as_deref(),
            request_context: ctx.request_context.as_deref(),
            extensions: &ctx.extensions,
            conversation: &ctx.conversation,
        };
        match (self.checker)(&check_ctx) {
            DashboardCheck::Accept => {}
            DashboardCheck::Reject(message) => {
                on_tool_error(tool_name, &repair_message(&message));
                return HostDashboardOutcome::SoftFailed;
            }
            DashboardCheck::Abort(code) => {
                self.record_abort(code);
                return HostDashboardOutcome::Abort(code);
            }
        }
        let wait = dash
            .verdict_timeout
            .filter(|duration| !duration.is_zero())
            .map_or(self.wait, |duration| duration.min(self.wait));
        match self
            .submit_candidate(
                &ctx.call_id,
                ctx.owner.as_deref(),
                title,
                board,
                wait,
                &self.cancel,
            )
            .await
        {
            CandidateOutcome::Verdict {
                verdict,
                revision,
                title,
            } if verdict.ok => HostDashboardOutcome::Accepted { revision, title },
            CandidateOutcome::Verdict { .. }
            | CandidateOutcome::TooLarge
            | CandidateOutcome::DuplicateCall
            | CandidateOutcome::TimedOut => HostDashboardOutcome::SoftFailed,
            CandidateOutcome::Cancelled => self
                .abort_code()
                .map_or(HostDashboardOutcome::Cancelled, HostDashboardOutcome::Abort),
        }
    }
}

/// The client-validated `render_dashboard` tool of one turn.
#[derive(Debug)]
pub(crate) struct CandidateTool {
    turn: Arc<TurnDashboards>,
    schema: Json,
}

impl CandidateTool {
    pub fn new(turn: Arc<TurnDashboards>) -> Self {
        Self {
            turn,
            schema: json!({
                "type": "object",
                "properties": {
                    "title": { "type": "string", "minLength": 1, "maxLength": TITLE_MAX_LENGTH },
                    "board": { "type": "object", "description": "The complete board: an object with id, type \"board\" and children." }
                },
                "required": ["title", "board"],
                "additionalProperties": false
            }),
        }
    }
}

impl Tool for CandidateTool {
    fn name(&self) -> &str {
        RENDER_TOOL
    }

    fn description(&self) -> &str {
        "Render the complete dashboard. Input: title and the whole board as an object. Use read_element_docs for roles you are unsure about."
    }

    fn input_schema(&self) -> &Json {
        &self.schema
    }

    // The board is an open node tree, so this checks only the envelope; the element does the rest.
    fn validate(&self, input: &Json) -> Result<(), String> {
        let Some(input) = input.as_object() else {
            return Err("Input must be an object with title and board.".to_owned());
        };
        let Some(title) = input.get("title").and_then(Json::as_str) else {
            return Err("Input must be { title: string, board: object }.".to_owned());
        };
        let trimmed = title.trim();
        if trimmed.is_empty() || trimmed.encode_utf16().count() > TITLE_MAX_LENGTH {
            return Err(format!(
                "title must be a non-empty string of at most {TITLE_MAX_LENGTH} characters."
            ));
        }
        let board_ok = input
            .get("board")
            .is_some_and(|b| b.is_string() || b.is_object());
        if board_ok {
            Ok(())
        } else {
            Err("Input must be { title: string, board: object }.".to_owned())
        }
    }

    fn run<'a>(
        &'a self,
        input: Json,
        ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>> {
        Box::pin(async move {
            let turn = &self.turn;
            let board = match input.get("board") {
                Some(Json::String(text)) => serde_json::from_str::<Json>(text).ok(),
                other => other.cloned(),
            };
            let Some(board) = board.filter(Json::is_object) else {
                return Err(ToolError::Guided(
                    "board must be an object with id, type \"board\" and children.".to_owned(),
                ));
            };
            let title = input
                .get("title")
                .and_then(Json::as_str)
                .unwrap_or("")
                .trim()
                .to_owned();
            if title.is_empty() || title.encode_utf16().count() > TITLE_MAX_LENGTH {
                return Err(ToolError::Guided(format!(
                    "title must be a non-empty string of at most {TITLE_MAX_LENGTH} characters."
                )));
            }
            let check_ctx = DashboardCheckContext {
                title: &title,
                board: &board,
                source: DashboardSource::RenderTool,
                owner: ctx.owner.as_deref(),
                locale: ctx.locale.as_deref(),
                request_context: ctx.request_context.as_deref(),
                extensions: &ctx.extensions,
                conversation: &ctx.conversation,
            };
            match (turn.checker)(&check_ctx) {
                DashboardCheck::Accept => {}
                DashboardCheck::Reject(message) => {
                    return Err(ToolError::Guided(repair_message(&message)));
                }
                DashboardCheck::Abort(code) => {
                    turn.record_abort(code);
                    ctx.cancel.cancel();
                    return Err(ToolError::Failed(String::new()));
                }
            }
            match turn
                .submit_candidate(
                    &ctx.call_id,
                    ctx.owner.as_deref(),
                    title,
                    board,
                    turn.wait,
                    &ctx.cancel,
                )
                .await
            {
                CandidateOutcome::Verdict { verdict, .. } => {
                    let (text, is_error) = outcome(&verdict);
                    if is_error {
                        return Err(ToolError::Guided(text));
                    }
                    Ok(ToolOutput::text(text))
                }
                CandidateOutcome::TooLarge => Err(ToolError::Guided(
                    "dashboard is too large to send".to_owned(),
                )),
                CandidateOutcome::DuplicateCall => Err(ToolError::Guided(
                    "a dashboard verdict is already pending for this call".to_owned(),
                )),
                CandidateOutcome::TimedOut | CandidateOutcome::Cancelled => {
                    Err(ToolError::Guided(TIMED_OUT.to_owned()))
                }
            }
        })
    }
}

fn bounded_text(value: Option<&Json>, min: usize, max: usize) -> Option<String> {
    value
        .and_then(Json::as_str)
        .filter(|t| {
            let units = t.encode_utf16().count();
            units >= min && units <= max
        })
        .map(str::to_owned)
}

/// `Ok(None)` for an absent list, `Err` for a malformed one.
fn entries<T>(
    value: Option<&Json>,
    pick: impl Fn(&Map<String, Json>) -> Option<T>,
) -> Result<Vec<T>, ()> {
    match value {
        None => Ok(Vec::new()),
        Some(Json::Array(items)) if items.len() <= MAX_ENTRIES => items
            .iter()
            .map(|item| item.as_object().and_then(&pick).ok_or(()))
            .collect(),
        Some(_) => Err(()),
    }
}

/// Parses a posted verdict; `None` when malformed.
fn parse_verdict(body: &Map<String, Json>) -> Option<Verdict> {
    let ok = body.get("ok")?.as_bool()?;
    let warnings = entries(body.get("warnings"), |e| {
        let blocking = match e.get("blocking") {
            None => false,
            Some(Json::Bool(b)) => *b,
            Some(_) => return None,
        };
        let _code = bounded_text(e.get("code"), 1, MAX_WARNING_CODE)?;
        Some(Warning {
            message: bounded_text(e.get("message"), 0, MAX_ENTRY_TEXT)?,
            blocking,
        })
    })
    .ok()?;
    if ok {
        let view = body
            .get("view")
            .filter(|v| v.is_object() && view_ok(v))?
            .clone();
        return Some(Verdict {
            ok,
            view: Some(view),
            repair: None,
            isolated: Vec::new(),
            warnings,
        });
    }
    let repair = match body.get("repairMessage") {
        None => None,
        Some(value) => Some(bounded_text(Some(value), 1, MAX_REPAIR)?),
    };
    let isolated = entries(body.get("isolated"), |e| {
        Some((
            bounded_text(e.get("nodeId"), 1, MAX_NODE_ID)?,
            bounded_text(e.get("repair"), 0, MAX_ENTRY_TEXT)?,
        ))
    })
    .ok()?;
    Some(Verdict {
        ok,
        view: None,
        repair,
        isolated,
        warnings,
    })
}

/// What `POST {base}/dashboard-result` answers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum VerdictAnswer {
    /// 204.
    Accepted,
    /// 400 `request`.
    Malformed,
    /// 404 `request`.
    Unknown,
}

/// Delivers a verdict to its pending candidate.
pub(crate) fn deliver(
    pending: &PendingVerdicts,
    body: &Json,
    owner: Option<&str>,
) -> VerdictAnswer {
    let Some(body) = body.as_object() else {
        return VerdictAnswer::Malformed;
    };
    let (Some(turn_id), Some(call_id)) = (
        body.get("turnId").and_then(Json::as_str),
        body.get("callId").and_then(Json::as_str),
    ) else {
        return VerdictAnswer::Malformed;
    };
    if !is_id(turn_id) || call_id.is_empty() || call_id.encode_utf16().count() > MAX_CALL_ID {
        return VerdictAnswer::Malformed;
    }
    let key = (turn_id.to_owned(), call_id.to_owned());
    let mut map = pending.lock();
    let Some(existing) = map.get(&key) else {
        return VerdictAnswer::Unknown;
    };
    if existing.owner.as_deref() != owner {
        return VerdictAnswer::Unknown;
    }
    let Some(verdict) = parse_verdict(body) else {
        return VerdictAnswer::Malformed;
    };
    match map.remove(&key) {
        Some(entry) if entry.sender.is_closed() => VerdictAnswer::Unknown,
        Some(entry) => {
            // The receiver can still close between the check and the send; the wait then ends
            // anyway, so the verdict is simply dropped.
            let _ = entry.sender.send(verdict);
            VerdictAnswer::Accepted
        }
        None => VerdictAnswer::Unknown,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn verdict(body: Json) -> Verdict {
        parse_verdict(body.as_object().unwrap()).unwrap()
    }

    fn valid_view(revision: u64) -> Json {
        json!({
            "version": "1",
            "catalog": { "id": "lyra-reviewed+dashboard/live", "version": "1" },
            "surfaceId": "live",
            "revision": revision,
            "root": { "id": "board", "type": "board" }
        })
    }

    #[test]
    fn words_outcomes_as_lyra_gen() {
        let view = valid_view(1);
        assert_eq!(
            outcome(&verdict(json!({ "ok": true, "view": view }))),
            ("Dashboard accepted and rendered.".to_owned(), false)
        );
        assert_eq!(
            outcome(&verdict(
                json!({ "ok": false, "repairMessage": "Fix /root." })
            )),
            (
                "Not rendered; see read_element_docs. Fix /root.".to_owned(),
                true
            )
        );
        assert_eq!(
            outcome(&verdict(json!({ "ok": false }))),
            (
                "Not rendered; see read_element_docs. The client did not render the board."
                    .to_owned(),
                true
            )
        );
        assert_eq!(
            outcome(&verdict(
                json!({ "ok": false, "isolated": [{ "nodeId": "c1", "repair": "bad data" }] })
            ))
            .0,
            "Not rendered. These components are broken: c1. Fix them and call render_dashboard again with the whole board.\nc1: bad data"
        );
        let warned = json!({ "ok": true, "view": view, "warnings": [{ "code": "layout.last-row", "message": "Fill  the row.", "blocking": true }] });
        assert_eq!(
            outcome(&verdict(warned)).0,
            "Rendered for now, but the layout needs a change. Fill the row. Call render_dashboard once more with the adjusted board."
        );
    }

    #[test]
    fn refuses_malformed_and_unknown_verdicts() {
        let pending = PendingVerdicts::default();
        assert_eq!(
            deliver(&pending, &json!([]), None),
            VerdictAnswer::Malformed
        );
        assert_eq!(
            deliver(&pending, &json!({ "turnId": "short", "callId": "c" }), None),
            VerdictAnswer::Malformed
        );
        assert_eq!(
            deliver(
                &pending,
                &json!({ "turnId": "turn-0001", "callId": "c", "ok": true }),
                None
            ),
            VerdictAnswer::Unknown
        );
        let (sender, mut receiver) = oneshot::channel();
        pending.lock().insert(
            ("turn-0001".into(), "c".into()),
            PendingEntry {
                owner: Some("ada".into()),
                sender,
            },
        );
        assert_eq!(
            deliver(
                &pending,
                &json!({ "turnId": "turn-0001", "callId": "c", "ok": false }),
                Some("bob")
            ),
            VerdictAnswer::Unknown
        );
        assert_eq!(
            deliver(
                &pending,
                &json!({ "turnId": "turn-0001", "callId": "c", "ok": true }),
                Some("ada")
            ),
            VerdictAnswer::Malformed
        );
        assert_eq!(
            deliver(
                &pending,
                &json!({ "turnId": "turn-0001", "callId": "c", "ok": false }),
                Some("ada")
            ),
            VerdictAnswer::Accepted
        );
        assert!(receiver.try_recv().is_ok());
        assert_eq!(
            deliver(
                &pending,
                &json!({ "turnId": "turn-0001", "callId": "c", "ok": false }),
                Some("ada")
            ),
            VerdictAnswer::Unknown
        );
    }

    #[test]
    fn verdict_and_view_enforce_protocol_schema_bounds() {
        // Incomplete views are rejected.
        for bad_view in [
            json!({ "version": "1", "root": { "id": "board", "type": "board" } }),
            json!({ "version": "2", "catalog": { "id": "c", "version": "1" }, "surfaceId": "live", "revision": 1, "root": { "id": "b", "type": "board" } }),
            json!({ "version": "1", "catalog": { "id": "", "version": "1" }, "surfaceId": "live", "revision": 1, "root": { "id": "b", "type": "board" } }),
            json!({ "version": "1", "catalog": { "id": "c", "version": "1" }, "surfaceId": "", "revision": 1, "root": { "id": "b", "type": "board" } }),
            json!({ "version": "1", "catalog": { "id": "c", "version": "1" }, "surfaceId": "live", "revision": -1, "root": { "id": "b", "type": "board" } }),
            json!({ "version": "1", "catalog": { "id": "c", "version": "1" }, "surfaceId": "live", "revision": 1, "root": { "id": "b", "type": "" } }),
        ] {
            assert!(
                parse_verdict(json!({ "ok": true, "view": bad_view }).as_object().unwrap())
                    .is_none(),
                "bad view must fail: {bad_view}"
            );
        }
        // Overly deep views (> 64) are rejected.
        let mut deep = json!({ "leaf": 1 });
        for _ in 0..70 {
            deep = json!({ "nested": deep });
        }
        let mut too_deep = valid_view(1);
        too_deep["root"]["props"] = deep;
        assert!(
            parse_verdict(json!({ "ok": true, "view": too_deep }).as_object().unwrap()).is_none()
        );

        // Schema bounds on warnings, isolated and repairMessage.
        let too_many_warnings: Vec<Json> = (0..17)
            .map(|i| json!({ "code": format!("w{i}"), "message": "m" }))
            .collect();
        assert!(
            parse_verdict(
                json!({ "ok": false, "warnings": too_many_warnings })
                    .as_object()
                    .unwrap()
            )
            .is_none()
        );
        let too_many_isolated: Vec<Json> = (0..17)
            .map(|i| json!({ "nodeId": format!("n{i}"), "repair": "fix" }))
            .collect();
        assert!(
            parse_verdict(
                json!({ "ok": false, "isolated": too_many_isolated })
                    .as_object()
                    .unwrap()
            )
            .is_none()
        );
        assert!(
            parse_verdict(
                json!({ "ok": false, "warnings": [{ "code": "", "message": "m" }] })
                    .as_object()
                    .unwrap()
            )
            .is_none()
        );
        assert!(
            parse_verdict(
                json!({ "ok": false, "warnings": [{ "code": "c".repeat(65), "message": "m" }] })
                    .as_object()
                    .unwrap()
            )
            .is_none()
        );
        assert!(
            parse_verdict(
                json!({ "ok": false, "isolated": [{ "nodeId": "", "repair": "r" }] })
                    .as_object()
                    .unwrap()
            )
            .is_none()
        );
        assert!(
            parse_verdict(
                json!({ "ok": false, "isolated": [{ "nodeId": "n".repeat(201), "repair": "r" }] })
                    .as_object()
                    .unwrap()
            )
            .is_none()
        );
        assert!(
            parse_verdict(
                json!({ "ok": false, "repairMessage": "" })
                    .as_object()
                    .unwrap()
            )
            .is_none()
        );
        assert!(
            parse_verdict(
                json!({ "ok": false, "repairMessage": "x".repeat(4001) })
                    .as_object()
                    .unwrap()
            )
            .is_none()
        );
        assert!(
            parse_verdict(
                json!({ "ok": false, "repairMessage": "x".repeat(4000) })
                    .as_object()
                    .unwrap()
            )
            .is_some()
        );
    }

    #[tokio::test]
    async fn concurrent_render_dashboard_calls_sequence_revisions_monotonically() {
        let pending = Arc::new(PendingVerdicts::default());
        let emitted = Arc::new(Mutex::new(Vec::<(String, u64)>::new()));
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<(String, u64)>();
        let emitted_ref = Arc::clone(&emitted);
        let emit: WireEmitter = Arc::new(move |event| {
            let emitted_ref = Arc::clone(&emitted_ref);
            let tx = tx.clone();
            Box::pin(async move {
                if let WireEvent::DashboardCandidate {
                    call_id, revision, ..
                } = event
                {
                    emitted_ref
                        .lock()
                        .unwrap()
                        .push((call_id.clone(), revision));
                    let _ = tx.send((call_id, revision));
                }
            })
        });
        let turn = Arc::new(TurnDashboards::new(
            "turn-parallel".to_owned(),
            emit,
            Arc::clone(&pending),
            Duration::from_secs(5),
            0,
            Arc::new(|_| DashboardCheck::Accept),
            CancellationToken::new(),
        ));
        let tool = Arc::new(CandidateTool::new(Arc::clone(&turn)));
        let input =
            json!({ "title": "Board", "board": { "id": "b", "type": "board", "children": [] } });
        let ctx_for = |call_id: &str| ToolContext {
            call_id: call_id.to_owned(),
            ..ToolContext::default()
        };

        let t1 = Arc::clone(&tool);
        let t2 = Arc::clone(&tool);
        let in1 = input.clone();
        let in2 = input;
        let run1 = tokio::spawn(async move { t1.run(in1, ctx_for("call-a")).await });
        let run2 = tokio::spawn(async move { t2.run(in2, ctx_for("call-b")).await });

        // First candidate arrives with revision 1; second cannot race ahead until verdict 1 lands.
        let (first_call, first_rev) = rx.recv().await.unwrap();
        assert_eq!(first_rev, 1);
        assert!(rx.try_recv().is_err(), "second call must wait for gate");
        assert_eq!(
            deliver(
                &pending,
                &json!({ "turnId": "turn-parallel", "callId": first_call, "ok": true, "view": valid_view(1) }),
                None,
            ),
            VerdictAnswer::Accepted
        );
        let (second_call, second_rev) = rx.recv().await.unwrap();
        assert_eq!(second_rev, 2);
        assert_ne!(first_call, second_call);
        assert_eq!(
            deliver(
                &pending,
                &json!({ "turnId": "turn-parallel", "callId": second_call, "ok": true, "view": valid_view(2) }),
                None,
            ),
            VerdictAnswer::Accepted
        );

        assert!(run1.await.unwrap().is_ok());
        assert!(run2.await.unwrap().is_ok());
        assert_eq!(turn.revision(), 2);
        assert_eq!(turn.accepted().len(), 2);
    }

    #[tokio::test]
    async fn duplicate_pending_call_id_is_rejected_without_clobbering_existing_waiter() {
        let pending = Arc::new(PendingVerdicts::default());
        let (existing_tx, mut existing_rx) = oneshot::channel();
        pending.lock().insert(
            ("turn-dup01".to_owned(), "call-dup".to_owned()),
            PendingEntry {
                owner: None,
                sender: existing_tx,
            },
        );
        let emit: WireEmitter = Arc::new(|_| Box::pin(async {}));
        let turn = Arc::new(TurnDashboards::new(
            "turn-dup01".to_owned(),
            emit,
            Arc::clone(&pending),
            Duration::from_secs(5),
            0,
            Arc::new(|_| DashboardCheck::Accept),
            CancellationToken::new(),
        ));
        let tool = CandidateTool::new(turn);
        let input =
            json!({ "title": "Board", "board": { "id": "b", "type": "board", "children": [] } });
        let ctx = ToolContext {
            call_id: "call-dup".to_owned(),
            ..ToolContext::default()
        };
        assert!(tool.run(input, ctx).await.is_err());
        // Original waiter must still be registered and open.
        assert_eq!(
            deliver(
                &pending,
                &json!({ "turnId": "turn-dup01", "callId": "call-dup", "ok": false }),
                None
            ),
            VerdictAnswer::Accepted
        );
        assert!(existing_rx.try_recv().is_ok());
    }
}
