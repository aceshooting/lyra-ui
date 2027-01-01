//! Responses SSE events. A completed function_call item carries its full arguments. Earlier
//! argument deltas and the repeated terminal output must never produce a second execution.

use std::collections::{BTreeMap, HashMap, HashSet};

use serde_json::json;

use super::super::Reader;
use super::super::wire::{
    Flow, MAX_ARGUMENT_CHARS, MAX_TOOL_CALLS, count, parse_arguments, stream_failure,
};
use super::{PHASE, encrypted, phase};
use crate::call_ids::NewCallIds;
use crate::connector::{ProviderError, StopReason, StreamEvent};
use crate::sse::SseEvent;
use crate::types::{ErrorCode, Json, Message, Usage};

const MAX_ITEMS: u64 = 1024;
const MAX_PARTS: usize = 4096;

#[derive(Default)]
struct Output {
    kind: String,
    id: Option<String>,
    done: bool,
    replayable: bool,
    phased: bool,
    text: HashMap<u64, String>,
    call: Option<Call>,
}

#[derive(Default)]
struct Call {
    name: Option<String>,
    id: Option<String>,
    fragments: usize,
    arguments: Option<String>,
    complete: bool,
}

// A full snapshot repeats earlier fragments. Charge only the part not yet accounted for.
fn charge(bytes: &mut usize, amount: usize) -> Result<(), ProviderError> {
    *bytes += amount;
    if *bytes > ResponseReader::LIMIT {
        return Err(stream_failure());
    }
    Ok(())
}

fn identity(saved: &mut Option<String>, value: &Json, limit: usize) -> Result<(), ProviderError> {
    if value.is_null() {
        return Ok(());
    }
    let raw = required(value)?;
    if raw.len() > limit || saved.as_deref().is_some_and(|previous| previous != raw) {
        return Err(stream_failure());
    }
    if saved.is_none() {
        *saved = Some(raw.to_owned());
    }
    Ok(())
}

impl Call {
    fn arguments(&mut self, value: &Json, bytes: &mut usize) -> Result<(), ProviderError> {
        let args = value.as_str().ok_or_else(stream_failure)?;
        if let Some(previous) = &self.arguments {
            if previous != args {
                return Err(stream_failure());
            }
        } else {
            charge(bytes, args.len().saturating_sub(self.fragments))?;
            self.arguments = Some(args.to_owned());
        }
        Ok(())
    }
}

#[derive(Default)]
pub(super) struct ResponseReader {
    ids: NewCallIds,
    slots: BTreeMap<u64, Output>,
    item_ids: HashMap<String, u64>,
    call_ids: HashSet<String>,
    next_index: u64,
    bytes: usize,
    parts: usize,
    visible: bool,
    refused: bool,
    reported: Option<Usage>,
}

fn usage(value: &Json) -> Usage {
    let details = &value["input_tokens_details"];
    let read = count(details.get("cached_tokens"));
    let write = count(details.get("cache_write_tokens"));
    let total = count(value.get("input_tokens"));
    let output = count(value.get("output_tokens"));
    Usage {
        input: total
            .unwrap_or(0)
            .saturating_sub(read.unwrap_or(0))
            .saturating_sub(write.unwrap_or(0)),
        output: output.unwrap_or(0),
        cache_read: read.filter(|n| *n > 0),
        cache_write: write.filter(|n| *n > 0),
        estimated: (total.is_none() || output.is_none()).then_some(true),
        ..Usage::default()
    }
}

fn failure(code: &Json) -> ProviderError {
    ProviderError::new(match code.as_str() {
        Some("rate_limit_exceeded" | "insufficient_quota") => ErrorCode::ProviderRateLimit,
        Some("server_error" | "server_overloaded") => ErrorCode::ProviderUnavailable,
        Some("invalid_api_key" | "authentication_error") => ErrorCode::ProviderAuth,
        Some("invalid_request_error") => ErrorCode::ProviderRejected,
        Some("context_length_exceeded") => ErrorCode::ContextFull,
        _ => ErrorCode::ProviderStream,
    })
}

fn required(value: &Json) -> Result<&str, ProviderError> {
    value
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(stream_failure)
}

fn index(event: &Json, key: &str) -> Result<Option<u64>, ProviderError> {
    event
        .get(key)
        .map(|value| {
            value
                .as_u64()
                .filter(|n| *n <= 9_007_199_254_740_991)
                .ok_or_else(stream_failure)
        })
        .transpose()
}

impl ResponseReader {
    pub(super) fn after(messages: &[Message]) -> Self {
        Self {
            ids: NewCallIds::after(messages),
            ..Self::default()
        }
    }

    // The item id identifies a streamed output. A call_id instead links a tool to its
    // result. A gateway may omit both output_index and item id on sequential events.
    fn slot(&mut self, index: Option<u64>, id: &Json, kind: &str) -> Result<u64, ProviderError> {
        let key = id.as_str().filter(|s| !s.is_empty());
        let known = key.and_then(|s| self.item_ids.get(s)).copied();
        if known.is_some() && index.is_some() && known != index {
            return Err(stream_failure());
        }
        let at = if let Some(at) = known.or(index) {
            at
        } else {
            let mut candidates = self
                .slots
                .iter()
                .filter(|(_, s)| !s.done && s.kind == kind && (key.is_none() || s.id.is_none()));
            let open = candidates.next().map(|(i, _)| *i);
            if candidates.next().is_some() {
                return Err(stream_failure());
            }
            open.unwrap_or(self.next_index)
        };
        if at >= MAX_ITEMS || kind.len() > 256 {
            return Err(stream_failure());
        }
        if !self.slots.contains_key(&at)
            && kind == "function_call"
            && self.slots.values().filter(|s| s.call.is_some()).count() >= MAX_TOOL_CALLS
        {
            return Err(stream_failure());
        }
        let slot = self.slots.entry(at).or_insert_with(|| Output {
            kind: kind.to_owned(),
            call: (kind == "function_call").then(Call::default),
            ..Default::default()
        });
        if slot.kind != kind {
            return Err(stream_failure());
        }
        if id != "" {
            identity(&mut slot.id, id, 256)?;
        }
        if let Some(key) = key
            && known.is_none()
        {
            self.item_ids.insert(key.to_owned(), at);
        }
        self.next_index = self.next_index.max(at + 1);
        Ok(at)
    }

    fn text(
        &mut self,
        at: u64,
        part: u64,
        value: &Json,
        delta: bool,
        out: &mut Vec<StreamEvent>,
    ) -> Result<(), ProviderError> {
        let slot = self.slots.get_mut(&at).ok_or_else(stream_failure)?;
        if slot.done {
            return Ok(());
        }
        let raw = value.as_str().ok_or_else(stream_failure)?;
        let previous = slot.text.get(&part).map_or("", String::as_str);
        let suffix = if delta {
            raw
        } else {
            raw.strip_prefix(previous).ok_or_else(stream_failure)?
        };
        if suffix.is_empty() {
            return Ok(());
        }
        if previous.is_empty() {
            self.parts += 1;
            if self.parts > MAX_PARTS {
                return Err(stream_failure());
            }
        }
        charge(&mut self.bytes, suffix.len())?;
        slot.text.entry(part).or_default().push_str(suffix);
        slot.replayable = true;
        self.visible |= !suffix.trim().is_empty();
        out.push(StreamEvent::TextDelta(suffix.to_owned()));
        Ok(())
    }

    fn message(
        &mut self,
        at: u64,
        item: &Json,
        done: bool,
        out: &mut Vec<StreamEvent>,
    ) -> Result<(), ProviderError> {
        let slot = self.slots.get_mut(&at).ok_or_else(stream_failure)?;
        let late = !slot.text.is_empty();
        let marker = phase(item).filter(|_| !slot.phased);
        if let Some(value) = marker {
            slot.phased = true;
            if !late {
                out.push(StreamEvent::ProviderBlock(
                    json!({"type":PHASE,"phase":value}),
                ));
            }
        }
        if done && let Some(parts) = item["content"].as_array() {
            for (part, content) in parts.iter().enumerate() {
                match content["type"].as_str() {
                    Some("output_text") => {
                        self.text(at, part as u64, &content["text"], false, out)?
                    }
                    Some("refusal") => self.refused = true,
                    _ => {}
                }
            }
        }
        if let Some(value) = marker
            && late
        {
            out.push(StreamEvent::ProviderBlock(
                json!({"type":PHASE,"phase":value,"position":"after"}),
            ));
        }
        Ok(())
    }

    fn item(
        &mut self,
        index: Option<u64>,
        item: &Json,
        done: bool,
        out: &mut Vec<StreamEvent>,
    ) -> Result<(), ProviderError> {
        let kind = required(&item["type"])?;
        let at = self.slot(index, &item["id"], kind)?;
        let slot = self.slots.get_mut(&at).ok_or_else(stream_failure)?;
        if let Some(call) = &mut slot.call {
            identity(&mut call.name, &item["name"], 64)?;
            let first_id = call.id.is_none();
            identity(&mut call.id, &item["call_id"], 256)?;
            if first_id
                && let Some(id) = &call.id
                && !self.call_ids.insert(id.clone())
            {
                return Err(stream_failure());
            }
            if !done {
                return Ok(());
            }
            if slot.done && !call.complete {
                return Err(stream_failure());
            }
            slot.done = true;
            if !item["status"].is_null() && item["status"] != "completed" {
                if call.complete {
                    return Err(stream_failure());
                }
                return Ok(());
            }
            let name = required(&item["name"])?;
            let id = required(&item["call_id"])?;
            call.arguments(&item["arguments"], &mut self.bytes)?;
            if !call.complete {
                call.complete = true;
                slot.replayable = true;
                out.push(StreamEvent::ToolCall {
                    id: self.ids.assign(id.to_owned()),
                    name: name.to_owned(),
                    input: parse_arguments(call.arguments.clone().ok_or_else(stream_failure)?),
                });
            }
            return Ok(());
        }
        if slot.done && (kind != "reasoning" || slot.replayable) {
            return Ok(());
        }
        if kind == "message" {
            self.message(at, item, done, out)?;
        } else if kind == "reasoning"
            && done
            && let Some(mut block) = encrypted(item)
        {
            slot.replayable = true;
            // A late encrypted envelope belongs before the already emitted items to its
            // right. Ignored outputs and empty reasoning are absent from replay.
            if self.slots.range(at + 1..).any(|(_, s)| s.replayable) {
                let position = self.slots.range(..at).filter(|(_, s)| s.replayable).count();
                block["output_index"] = json!(position);
            }
            out.push(StreamEvent::ProviderBlock(block));
        }
        if done {
            let slot = self.slots.get_mut(&at).ok_or_else(stream_failure)?;
            slot.done = true;
            slot.text.clear();
        }
        Ok(())
    }

    fn report(&mut self, value: &Json, out: &mut Vec<StreamEvent>) {
        let current = usage(value);
        if self.reported.as_ref() != Some(&current) {
            self.reported = Some(current.clone());
            out.push(StreamEvent::Usage(current));
        }
    }

    fn terminal(
        &mut self,
        kind: &str,
        response: &Json,
        out: &mut Vec<StreamEvent>,
    ) -> Result<Flow, ProviderError> {
        if !response.is_object() {
            return Err(stream_failure());
        }
        let output = &response["output"];
        let reason = match kind {
            "response.completed" => {
                if (!response["status"].is_null() && response["status"] != "completed")
                    || !response["error"].is_null()
                    || (response.get("output").is_some() && !output.is_array())
                {
                    return Err(stream_failure());
                }
                if let Some(items) = output.as_array() {
                    for (index, item) in items.iter().enumerate() {
                        self.item(Some(index as u64), item, true, out)?;
                    }
                }
                if self.pending() {
                    return Err(stream_failure());
                }
                if self.refused {
                    StopReason::Refusal
                } else if !self.call_ids.is_empty() {
                    StopReason::ToolUse
                } else if self.visible {
                    StopReason::End
                } else {
                    return Err(stream_failure());
                }
            }
            "response.incomplete" => {
                let reason = response["incomplete_details"]["reason"].as_str();
                let cut = self.slots.values().any(|slot| slot.call.is_some())
                    || output.as_array().is_some_and(|items| {
                        items.iter().any(|item| item["type"] == "function_call")
                    });
                if cut {
                    if reason == Some("max_output_tokens") {
                        if self.reported.is_none() {
                            self.report(&response["usage"], out);
                        }
                        return Err(ProviderError::new(ErrorCode::TooLong));
                    }
                    return Err(stream_failure());
                }
                match reason {
                    Some("max_output_tokens") => {
                        // The final snapshot can extend the streamed prefix or hold all the text.
                        if let Some(items) = output.as_array() {
                            for (index, item) in items.iter().enumerate() {
                                if item["type"] == "message" {
                                    self.item(Some(index as u64), item, true, out)?;
                                }
                            }
                        }
                        StopReason::MaxTokens
                    }
                    Some("content_filter") => StopReason::Refusal,
                    Some("context_length_exceeded") => StopReason::ContextFull,
                    _ => StopReason::Other,
                }
            }
            _ => {
                let code = &response["error"]["code"];
                if code != "context_length_exceeded" {
                    return Err(failure(code));
                }
                StopReason::ContextFull
            }
        };
        if self.reported.is_none() || response["usage"].is_object() {
            self.report(&response["usage"], out);
        }
        out.push(StreamEvent::Stop {
            reason,
            category: None,
        });
        Ok(Flow::Done)
    }

    fn pending(&self) -> bool {
        self.slots
            .values()
            .any(|s| s.call.as_ref().is_some_and(|call| !call.complete))
    }

    fn accept(
        &mut self,
        data: &str,
        header: &str,
        out: &mut Vec<StreamEvent>,
    ) -> Result<Flow, ProviderError> {
        let event: Json = serde_json::from_str(data).map_err(|_| stream_failure())?;
        if !event.is_object() {
            return Err(stream_failure());
        }
        let kind = if event["type"].is_null() {
            header
        } else {
            required(&event["type"])?
        };
        if kind == "message" || kind.is_empty() {
            return Err(stream_failure());
        }
        let at = index(&event, "output_index")?;
        let reported = &event["response"]["usage"];
        if kind != "response.completed" && reported.is_object() {
            self.report(reported, out);
        }
        match kind {
            "response.output_item.added" | "response.output_item.done" => {
                self.item(at, &event["item"], kind == "response.output_item.done", out)?;
            }
            "response.refusal.delta" | "response.refusal.done" => self.refused = true,
            "response.function_call_arguments.delta" | "response.function_call_arguments.done" => {
                let slot = self.slot(at, &event["item_id"], "function_call")?;
                let output = self.slots.get_mut(&slot).ok_or_else(stream_failure)?;
                let call = output.call.as_mut().ok_or_else(stream_failure)?;
                if kind == "response.function_call_arguments.done" {
                    if event.get("arguments").is_some() {
                        call.arguments(&event["arguments"], &mut self.bytes)?;
                    }
                } else {
                    let delta = event["delta"].as_str().ok_or_else(stream_failure)?;
                    charge(&mut self.bytes, delta.len())?;
                    call.fragments += delta.len();
                }
            }
            "response.output_text.delta" | "response.output_text.done" => {
                let slot = self.slot(at, &event["item_id"], "message")?;
                let delta = kind == "response.output_text.delta";
                let field = if delta { "delta" } else { "text" };
                self.text(
                    slot,
                    index(&event, "content_index")?.unwrap_or(0),
                    &event[field],
                    delta,
                    out,
                )?;
            }
            "response.reasoning_summary_text.delta" => {
                let delta = event["delta"].as_str().ok_or_else(stream_failure)?;
                out.push(StreamEvent::ReasoningDelta(delta.to_owned()));
            }
            "response.completed" | "response.incomplete" | "response.failed" => {
                return self.terminal(kind, &event["response"], out);
            }
            "error" => {
                let code = event
                    .get("code")
                    .filter(|c| !c.is_null())
                    .unwrap_or(&event["error"]["code"]);
                return Err(failure(code));
            }
            _ => {}
        }
        Ok(Flow::More)
    }
}

impl Reader for ResponseReader {
    // UTF-8 bytes bound UTF-16 code units as well, even for an all-argument response.
    const LIMIT: usize = MAX_ARGUMENT_CHARS;

    fn feed(&mut self, data: &str, out: &mut Vec<StreamEvent>) -> Result<Flow, ProviderError> {
        self.accept(data, "message", out)
    }

    fn feed_event(
        &mut self,
        event: &SseEvent,
        out: &mut Vec<StreamEvent>,
    ) -> Result<Flow, ProviderError> {
        self.accept(&event.data, &event.event, out)
    }

    fn finish(self, flow: Flow) -> Result<Vec<StreamEvent>, ProviderError> {
        if flow == Flow::Done {
            Ok(Vec::new())
        } else {
            Err(stream_failure())
        }
    }
}
