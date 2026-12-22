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

use crate::connector::BoxFuture;
use crate::history::{RecordDashboard, is_id};
use crate::tool::{Tool, ToolContext, ToolError};
use crate::types::{Json, WireEvent};

const MAX_CALL_ID: usize = 200;
const MAX_REPAIR: usize = 8000;
const MAX_ENTRIES: usize = 64;
const MAX_ENTRY_TEXT: usize = 1000;
const TITLE_MAX_LENGTH: usize = 120;
const TIMED_OUT: &str = "dashboard validation timed out";
const DOCS_TOOL: &str = "read_element_docs";
const RENDER_TOOL: &str = "render_dashboard";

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

/// One turn's dashboard state, shared by its `render_dashboard` calls.
pub(crate) struct TurnDashboards {
    pub turn_id: String,
    pub emit: Arc<dyn Fn(WireEvent) + Send + Sync>,
    pub pending: Arc<PendingVerdicts>,
    pub wait: Duration,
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

impl TurnDashboards {
    pub fn new(
        turn_id: String,
        emit: Arc<dyn Fn(WireEvent) + Send + Sync>,
        pending: Arc<PendingVerdicts>,
        tool_timeout: Duration,
        revision: u64,
    ) -> Self {
        Self {
            turn_id,
            emit,
            pending,
            // Ends shortly before the tool timeout, so the model reads the timeout result.
            wait: tool_timeout
                .saturating_sub(Duration::from_millis(100))
                .max(Duration::from_millis(50)),
            revision: Mutex::new(revision),
            accepted: Mutex::new(Vec::new()),
        }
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

    fn run<'a>(&'a self, input: Json, ctx: ToolContext) -> BoxFuture<'a, Result<Json, ToolError>> {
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
            let revision = turn.revision() + 1;
            let candidate = WireEvent::DashboardCandidate {
                turn_id: turn.turn_id.clone(),
                call_id: ctx.call_id.clone(),
                title: title.clone(),
                board,
                revision,
            };
            if !crate::chat::fits_line(&candidate) {
                return Err(ToolError::Guided(
                    "dashboard is too large to send".to_owned(),
                ));
            }
            let key = (turn.turn_id.clone(), ctx.call_id.clone());
            let (sender, receiver) = oneshot::channel();
            turn.pending.lock().insert(
                key.clone(),
                PendingEntry {
                    owner: ctx.owner.clone(),
                    sender,
                },
            );
            let _registration = Registration {
                pending: &turn.pending,
                key,
            };
            (turn.emit)(candidate);
            let verdict = tokio::select! {
                verdict = tokio::time::timeout(turn.wait, receiver) => verdict.ok().and_then(Result::ok),
                () = ctx.cancel.cancelled() => None,
            };
            let Some(verdict) = verdict else {
                return Err(ToolError::Guided(TIMED_OUT.to_owned()));
            };
            let (text, is_error) = outcome(&verdict);
            if is_error {
                return Err(ToolError::Guided(text));
            }
            if verdict.ok {
                *turn.revision.lock().expect("revision poisoned") = revision;
                turn.accepted
                    .lock()
                    .expect("accepted boards poisoned")
                    .push(RecordDashboard {
                        title: title.trim().to_owned(),
                        view: verdict.view.unwrap_or(Json::Null),
                    });
            }
            Ok(Json::String(text))
        })
    }
}

fn short_text(value: Option<&Json>) -> Option<String> {
    value
        .and_then(Json::as_str)
        .filter(|t| t.encode_utf16().count() <= MAX_ENTRY_TEXT)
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

/// The envelope an accepted view must have (the element validated it against its catalog).
fn view_ok(view: &Json) -> bool {
    view.get("root").is_some_and(Json::is_object)
        && view.get("version").is_some_and(Json::is_string)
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
        let _code = short_text(e.get("code"))?;
        Some(Warning {
            message: short_text(e.get("message"))?,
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
        Some(Json::String(text)) if text.encode_utf16().count() <= MAX_REPAIR => {
            Some(text.clone()).filter(|t| !t.is_empty())
        }
        Some(_) => return None,
    };
    let isolated = entries(body.get("isolated"), |e| {
        Some((short_text(e.get("nodeId"))?, short_text(e.get("repair"))?))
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

    #[test]
    fn words_outcomes_as_lyra_gen() {
        let view = json!({ "version": "1", "root": { "id": "board", "type": "board" } });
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
}
