//! Conversation history: the stored record shape, its bounded validator, the store contracts and
//! a bounded in-memory store. A record never carries credentials; unknown members are dropped
//! on validation so a stray `apiKey` cannot be persisted.

use std::collections::BTreeMap;
use std::fmt;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::Map;

use crate::host::Outcome;
use crate::types::{Json, Message, Usage};

const MAX_PROMPT: usize = 4000;
const MAX_REPLY: usize = 65_536;
const MAX_DASHBOARDS: usize = 8;
const MAX_TOOL_CALLS: usize = 32;
const MAX_BYTES: usize = 524_288;
const MAX_LABEL: usize = 200;
const MAX_DEPTH: usize = 64;

/// Whether a turn ran on the server's key or in the browser with the visitor's own.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    /// Browser mode: the visitor's own key.
    Byok,
    /// Server mode: a server-held key.
    Hosted,
}

/// One accepted dashboard of a turn.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RecordDashboard {
    /// The board title.
    pub title: String,
    /// The stored view (client-validated, so every replay validates it again).
    pub view: Json,
}

/// One tool call of a turn.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordToolCall {
    /// The tool name.
    pub name: String,
    /// The call input (`null` when dropped to fit the record bound).
    pub input: Json,
    /// Whether the call failed.
    pub is_error: bool,
}

/// One turn, as stored. A failed turn keeps its prompt and an empty reply.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryRecord {
    /// The record id.
    pub id: String,
    /// The conversation it belongs to.
    pub conversation_id: String,
    /// ISO 8601 creation time.
    pub created_at: String,
    /// Browser or server mode.
    pub mode: Mode,
    /// The provider id.
    pub provider: String,
    /// The model id.
    pub model: String,
    /// The prompt.
    pub prompt: String,
    /// The reply.
    pub reply: String,
    /// Accepted dashboards.
    pub dashboards: Vec<RecordDashboard>,
    /// Tool calls.
    pub tool_calls: Vec<RecordToolCall>,
    /// Token usage.
    pub usage: Usage,
    /// `provider` or `browser`.
    pub usage_source: String,
    /// How the turn ended.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub outcome: Option<Outcome>,
    /// The failure code of a failed turn.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
    /// The host's price.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cost_usd: Option<f64>,
}

impl<'de> Deserialize<'de> for Outcome {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        match String::deserialize(deserializer)?.as_str() {
            "ok" => Ok(Self::Ok),
            "error" => Ok(Self::Error),
            "refusal" => Ok(Self::Refusal),
            _ => Err(serde::de::Error::custom("unknown outcome")),
        }
    }
}

/// One conversation in a listing; stores answer newest `updatedAt` first.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistorySummary {
    /// The conversation id.
    pub conversation_id: String,
    /// When its first turn was stored.
    pub created_at: String,
    /// When its last turn was stored.
    pub updated_at: String,
    /// Browser or server mode.
    pub mode: Mode,
    /// The last turn's provider.
    pub provider: String,
    /// The last turn's model.
    pub model: String,
    /// The first prompt.
    pub first_prompt: String,
    /// Turns stored.
    pub turns: u64,
    /// The summed price, when any turn was priced.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cost_usd: Option<f64>,
}

/// A history listing request.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ListQuery {
    /// 1 to 100.
    pub limit: usize,
    /// 0 to 1000000.
    pub offset: usize,
    /// Only this mode, when set.
    pub mode: Option<Mode>,
}

/// A store failure.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StoreError {
    /// The record may not join its conversation (409 `conflict`).
    Conflict,
    /// Anything else (500 `failed`; the cause stays with the host).
    Failed,
}

impl fmt::Display for StoreError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Conflict => "history append conflicts with the stored conversation",
            Self::Failed => "history store failed",
        })
    }
}

impl std::error::Error for StoreError {}

/// Persistence for conversations. Methods are synchronous and should return quickly.
pub trait ConversationStore: Send + Sync + fmt::Debug {
    /// Stores one turn; `owner` comes from `identify`. Refuse a record that may not join its
    /// conversation with [`StoreError::Conflict`].
    ///
    /// # Errors
    ///
    /// [`StoreError`].
    fn append(&self, record: &HistoryRecord, owner: Option<&str>) -> Result<(), StoreError>;

    /// Conversations, newest `updatedAt` first.
    ///
    /// # Errors
    ///
    /// [`StoreError::Failed`].
    fn list(&self, query: ListQuery) -> Result<Vec<HistorySummary>, StoreError>;

    /// A conversation's records, oldest first; empty when unknown.
    ///
    /// # Errors
    ///
    /// [`StoreError::Failed`].
    fn read(&self, conversation_id: &str) -> Result<Vec<HistoryRecord>, StoreError>;

    /// The conversation as a downloadable JSON document; by default its record array.
    ///
    /// # Errors
    ///
    /// [`StoreError::Failed`].
    fn export(&self, conversation_id: &str) -> Result<String, StoreError> {
        serde_json::to_string(&self.read(conversation_id)?).map_err(|_| StoreError::Failed)
    }

    /// Deletes a conversation.
    ///
    /// # Errors
    ///
    /// [`StoreError::Failed`].
    fn delete(&self, conversation_id: &str) -> Result<(), StoreError>;
}

/// One server-held conversation: the neutral history and its last accepted dashboard revision.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Transcript {
    /// The conversation so far.
    pub history: Vec<Message>,
    /// The revision of the last accepted dashboard.
    pub revision: u64,
}

/// Server-side conversation state; configuring one makes the server stateful.
pub trait TranscriptStore: Send + Sync + fmt::Debug {
    /// The stored conversation, or `None` when unknown.
    ///
    /// # Errors
    ///
    /// [`StoreError::Failed`].
    fn load(&self, conversation_id: &str) -> Result<Option<Transcript>, StoreError>;

    /// Saves a conversation after a successful turn.
    ///
    /// # Errors
    ///
    /// [`StoreError::Failed`].
    fn save(&self, conversation_id: &str, transcript: Transcript) -> Result<(), StoreError>;
}

#[derive(Debug, Default)]
struct MemoryState {
    records: BTreeMap<String, Vec<HistoryRecord>>,
    transcripts: BTreeMap<String, Transcript>,
}

/// A bounded in-memory store of records and transcripts: past `max_conversations` the
/// least recently updated conversation is dropped. Everything is lost on restart.
#[derive(Debug)]
pub struct MemoryStore {
    max_conversations: usize,
    state: Mutex<MemoryState>,
}

impl MemoryStore {
    /// A store keeping at most `max_conversations` conversations.
    #[must_use]
    pub fn new(max_conversations: usize) -> Self {
        Self {
            max_conversations: max_conversations.max(1),
            state: Mutex::new(MemoryState::default()),
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, MemoryState> {
        self.state.lock().expect("memory store poisoned")
    }
}

fn updated_at(records: &[HistoryRecord]) -> &str {
    records.last().map_or("", |r| r.created_at.as_str())
}

/// Summaries of whole conversations (each oldest record first), newest `updatedAt` first, then
/// filtered and paged by `query`. The first prompt is kept to 300 characters.
pub(crate) fn summarize(
    conversations: Vec<Vec<HistoryRecord>>,
    query: ListQuery,
) -> Vec<HistorySummary> {
    let mut summaries: Vec<HistorySummary> = conversations
        .iter()
        .filter_map(|records| {
            let (first, last) = (records.first()?, records.last()?);
            if query.mode.is_some_and(|mode| mode != first.mode) {
                return None;
            }
            let costs: Vec<f64> = records.iter().filter_map(|r| r.cost_usd).collect();
            Some(HistorySummary {
                conversation_id: first.conversation_id.clone(),
                created_at: first.created_at.clone(),
                updated_at: last.created_at.clone(),
                mode: first.mode,
                provider: last.provider.clone(),
                model: last.model.clone(),
                first_prompt: first.prompt.chars().take(300).collect(),
                turns: records.len() as u64,
                cost_usd: (!costs.is_empty())
                    .then(|| (costs.iter().sum::<f64>() * 1e6).round() / 1e6),
            })
        })
        .collect();
    summaries.sort_by(|a, b| {
        b.updated_at
            .cmp(&a.updated_at)
            .then_with(|| b.conversation_id.cmp(&a.conversation_id))
    });
    summaries
        .into_iter()
        .skip(query.offset)
        .take(query.limit)
        .collect()
}

impl ConversationStore for MemoryStore {
    fn append(&self, record: &HistoryRecord, _owner: Option<&str>) -> Result<(), StoreError> {
        let mut state = self.lock();
        if !state.records.contains_key(&record.conversation_id)
            && state.records.len() >= self.max_conversations
        {
            let oldest = state
                .records
                .iter()
                .min_by(|a, b| updated_at(a.1).cmp(updated_at(b.1)))
                .map(|(id, _)| id.clone());
            if let Some(id) = oldest {
                state.records.remove(&id);
                state.transcripts.remove(&id);
            }
        }
        state
            .records
            .entry(record.conversation_id.clone())
            .or_default()
            .push(record.clone());
        Ok(())
    }

    fn list(&self, query: ListQuery) -> Result<Vec<HistorySummary>, StoreError> {
        Ok(summarize(
            self.lock().records.values().cloned().collect(),
            query,
        ))
    }

    fn read(&self, conversation_id: &str) -> Result<Vec<HistoryRecord>, StoreError> {
        Ok(self
            .lock()
            .records
            .get(conversation_id)
            .cloned()
            .unwrap_or_default())
    }

    fn delete(&self, conversation_id: &str) -> Result<(), StoreError> {
        let mut state = self.lock();
        state.records.remove(conversation_id);
        state.transcripts.remove(conversation_id);
        Ok(())
    }
}

impl TranscriptStore for MemoryStore {
    fn load(&self, conversation_id: &str) -> Result<Option<Transcript>, StoreError> {
        Ok(self.lock().transcripts.get(conversation_id).cloned())
    }

    fn save(&self, conversation_id: &str, transcript: Transcript) -> Result<(), StoreError> {
        let mut state = self.lock();
        if !state.transcripts.contains_key(conversation_id)
            && state.transcripts.len() >= self.max_conversations
            && let Some(first) = state.transcripts.keys().next().cloned()
        {
            state.transcripts.remove(&first);
        }
        state
            .transcripts
            .insert(conversation_id.to_owned(), transcript);
        Ok(())
    }
}

/// Why a record was refused.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Reject {
    /// Malformed: 400 `request`.
    Request,
    /// Over a bound: 413 `too-large`.
    TooLarge,
}

pub(crate) fn is_id(text: &str) -> bool {
    (8..=64).contains(&text.len())
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

pub(crate) fn is_code(text: &str) -> bool {
    (1..=48).contains(&text.len())
        && text.starts_with(|c: char| c.is_ascii_lowercase())
        && text
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn text(value: Option<&Json>, max: usize, allow_empty: bool) -> Result<String, Reject> {
    let Some(Json::String(text)) = value else {
        return Err(Reject::Request);
    };
    if text.encode_utf16().count() > max {
        return Err(Reject::TooLarge);
    }
    if !allow_empty && text.is_empty() {
        return Err(Reject::Request);
    }
    Ok(text.clone())
}

fn count(value: Option<&Json>) -> Result<u64, Reject> {
    let number = value
        .and_then(Json::as_f64)
        .filter(|n| n.is_finite() && *n >= 0.0)
        .ok_or(Reject::Request)?;
    value
        .and_then(Json::as_u64)
        .or_else(|| (number.fract() == 0.0 && number <= 9e15).then_some(number as u64))
        .ok_or(Reject::Request)
}

fn depth_ok(value: &Json, depth: usize) -> bool {
    match value {
        _ if depth > MAX_DEPTH => false,
        Json::Array(items) => items.iter().all(|item| depth_ok(item, depth + 1)),
        Json::Object(members) => members.values().all(|item| depth_ok(item, depth + 1)),
        _ => true,
    }
}

fn usage(value: Option<&Json>) -> Result<Usage, Reject> {
    let Some(Json::Object(raw)) = value else {
        return Err(Reject::Request);
    };
    let optional = |key: &str| raw.get(key).map(|v| count(Some(v))).transpose();
    let server_tools = match raw.get("serverTools") {
        None => None,
        Some(Json::Object(tools)) if tools.len() > MAX_TOOL_CALLS => return Err(Reject::TooLarge),
        Some(Json::Object(tools)) => Some(
            tools
                .iter()
                .map(|(name, n)| {
                    Ok((
                        text(Some(&Json::String(name.clone())), MAX_LABEL, false)?,
                        count(Some(n))?,
                    ))
                })
                .collect::<Result<_, Reject>>()?,
        ),
        Some(_) => return Err(Reject::Request),
    };
    let estimated = match raw.get("estimated") {
        None => None,
        Some(Json::Bool(b)) => Some(*b),
        Some(_) => return Err(Reject::Request),
    };
    Ok(Usage {
        input: count(raw.get("input"))?,
        output: count(raw.get("output"))?,
        cache_read: optional("cacheRead")?,
        cache_write: optional("cacheWrite")?,
        cache_write_1h: optional("cacheWrite1h")?,
        server_tools,
        estimated,
    })
}

fn list(value: Option<&Json>, max: usize) -> Result<&Vec<Json>, Reject> {
    let Some(Json::Array(items)) = value else {
        return Err(Reject::Request);
    };
    if items.len() > max {
        Err(Reject::TooLarge)
    } else {
        Ok(items)
    }
}

/// The envelope a stored view must have. Rust cannot validate it against the catalog, so the
/// element validates every replay again (as for any client-validated view).
fn view_ok(view: &Json) -> bool {
    view.get("root").is_some_and(Json::is_object)
        && view.get("version").is_some_and(Json::is_string)
        && depth_ok(view, 0)
}

/// Validates and normalizes an untrusted record with the protocol bounds (prompt 4000
/// characters, reply 64 KiB, at most 8 dashboards and 32 tool calls, 512 KiB in total). Unknown
/// members are dropped. Dashboard views are checked for the view envelope only.
///
/// # Errors
///
/// [`Reject::TooLarge`] for a count, length or size overflow; [`Reject::Request`] otherwise.
pub(crate) fn validate_record(input: &Map<String, Json>) -> Result<HistoryRecord, Reject> {
    let id = text(input.get("id"), 64, false)?;
    let conversation_id = text(input.get("conversationId"), 64, false)?;
    if !is_id(&id) || !is_id(&conversation_id) {
        return Err(Reject::Request);
    }
    let created_at = text(input.get("createdAt"), 40, false)?;
    if time::OffsetDateTime::parse(&created_at, &time::format_description::well_known::Rfc3339)
        .is_err()
    {
        return Err(Reject::Request);
    }
    let mode: Mode = serde_json::from_value(input.get("mode").cloned().unwrap_or(Json::Null))
        .map_err(|_| Reject::Request)?;
    let usage_source = text(input.get("usageSource"), 16, false)?;
    if usage_source != "provider" && usage_source != "browser" {
        return Err(Reject::Request);
    }
    let dashboards = list(input.get("dashboards"), MAX_DASHBOARDS)?
        .iter()
        .map(|entry| {
            let view = entry
                .get("view")
                .filter(|v| view_ok(v))
                .ok_or(Reject::Request)?;
            Ok(RecordDashboard {
                title: text(entry.get("title"), MAX_LABEL, true)?,
                view: view.clone(),
            })
        })
        .collect::<Result<Vec<_>, Reject>>()?;
    let tool_calls = list(input.get("toolCalls"), MAX_TOOL_CALLS)?
        .iter()
        .map(|entry| {
            let Some(Json::Bool(is_error)) = entry.get("isError") else {
                return Err(Reject::Request);
            };
            let input = entry.get("input").cloned().unwrap_or(Json::Null);
            if !depth_ok(&input, 0) {
                return Err(Reject::Request);
            }
            Ok(RecordToolCall {
                name: text(entry.get("name"), MAX_LABEL, false)?,
                input,
                is_error: *is_error,
            })
        })
        .collect::<Result<Vec<_>, Reject>>()?;
    let outcome = match input.get("outcome") {
        None => None,
        Some(value) => {
            Some(serde_json::from_value::<Outcome>(value.clone()).map_err(|_| Reject::Request)?)
        }
    };
    let error_code = match input.get("errorCode") {
        None => None,
        Some(Json::String(code))
            if is_code(code) && matches!(outcome, Some(Outcome::Error | Outcome::Refusal)) =>
        {
            Some(code.clone())
        }
        Some(_) => return Err(Reject::Request),
    };
    let cost_usd = match input.get("costUsd") {
        None => None,
        Some(value) => Some(
            value
                .as_f64()
                .filter(|n| n.is_finite() && *n >= 0.0)
                .ok_or(Reject::Request)?,
        ),
    };
    let record = HistoryRecord {
        id,
        conversation_id,
        created_at,
        mode,
        provider: text(input.get("provider"), MAX_LABEL, false)?,
        model: text(input.get("model"), MAX_LABEL, false)?,
        prompt: text(input.get("prompt"), MAX_PROMPT, true)?,
        reply: text(input.get("reply"), MAX_REPLY, true)?,
        dashboards,
        tool_calls,
        usage: usage(input.get("usage"))?,
        usage_source,
        outcome,
        error_code,
        cost_usd,
    };
    let size = serde_json::to_vec(&record)
        .map_err(|_| Reject::Request)?
        .len();
    if size > MAX_BYTES {
        Err(Reject::TooLarge)
    } else {
        Ok(record)
    }
}

/// Validates an untrusted record as `POST {base}/history` does; `Err` carries the protocol code
/// (`request` or `too-large`).
///
/// # Errors
///
/// The code the route would answer.
pub fn validate_history_record(input: &Json) -> Result<HistoryRecord, crate::ErrorCode> {
    let Json::Object(members) = input else {
        return Err(crate::ErrorCode::Request);
    };
    validate_record(members).map_err(|reject| match reject {
        Reject::Request => crate::ErrorCode::Request,
        Reject::TooLarge => crate::ErrorCode::TooLarge,
    })
}
