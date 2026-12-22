//! Tool-call ids across providers. One conversation may hold calls of several of them, so a call
//! that arrives without an id gets one no other call has, and a provider is sent only ids it
//! accepts.

use std::collections::{HashMap, HashSet};

use crate::types::{Message, Part};

/// Ids for the calls of the next reply: the provider's own, unless it sent none or one the
/// conversation already has.
#[derive(Debug, Default)]
pub(crate) struct NewCallIds {
    used: HashSet<String>,
    next: usize,
}

impl NewCallIds {
    /// Ids for the reply that follows `messages`.
    pub(crate) fn after(messages: &[Message]) -> Self {
        let used: HashSet<String> = messages
            .iter()
            .flat_map(|message| &message.parts)
            .filter_map(|part| match part {
                Part::ToolCall { id, .. } => Some(id.clone()),
                _ => None,
            })
            .collect();
        Self {
            next: used.len(),
            used,
        }
    }

    /// The id of a call the provider named `own`, which is empty when it sent none.
    pub(crate) fn assign(&mut self, own: String) -> String {
        let mut id = own;
        while id.is_empty() || self.used.contains(&id) {
            id = format!("call_{}", self.next);
            self.next += 1;
        }
        self.used.insert(id.clone());
        id
    }
}

/// The ids of one request. A call keeps its own id when `accepted` takes it and no earlier call has
/// it, and gets nine letters and digits otherwise, which every provider takes. Its results follow
/// it.
#[derive(Debug)]
pub(crate) struct SentCallIds<'history> {
    accepted: fn(&str) -> bool,
    sent: HashMap<&'history str, String>,
    used: HashSet<String>,
    made: u32,
}

impl<'history> SentCallIds<'history> {
    pub(crate) fn new(accepted: fn(&str) -> bool) -> Self {
        Self {
            accepted,
            sent: HashMap::new(),
            used: HashSet::new(),
            made: 0,
        }
    }

    /// The id to send for the call `id`.
    pub(crate) fn call(&mut self, id: &'history str) -> String {
        let mut out = id.to_owned();
        while !(self.accepted)(&out) || self.used.contains(&out) {
            self.made += 1;
            out = format!("c{:08x}", self.made);
        }
        self.used.insert(out.clone());
        self.sent.insert(id, out.clone());
        out
    }

    /// The id to send for a result of the call `id`.
    pub(crate) fn result<'a>(&'a self, id: &'a str) -> &'a str {
        self.sent.get(id).map_or(id, String::as_str)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::types::Role;

    #[test]
    fn a_new_call_never_takes_the_id_of_another_one() {
        let call = |id: &str| Part::ToolCall {
            id: id.to_owned(),
            name: "t".to_owned(),
            input: json!({}),
        };
        let earlier = Message {
            role: Role::Assistant,
            parts: vec![call("call_0"), call("call_3"), call("own")],
        };
        let mut ids = NewCallIds::after(&[earlier]);
        let own = ["", "own", "other", "other", ""];
        assert_eq!(
            own.map(|id| ids.assign(id.to_owned())),
            ["call_4", "call_5", "other", "call_6", "call_7"]
        );
    }

    #[test]
    fn a_sent_id_is_accepted_and_unique_and_its_result_follows_it() {
        let mut ids = SentCallIds::new(|id| id.len() == 9);
        assert_eq!(ids.call("D681PevKs"), "D681PevKs");
        assert_eq!(ids.call("c00000001"), "c00000001");
        assert_eq!(ids.call("call_0"), "c00000002");
        assert_eq!(ids.result("call_0"), "c00000002");
        assert_eq!(ids.call("call_0"), "c00000003", "a repeated id");
        assert_eq!(ids.result("call_0"), "c00000003", "the latest call");
        assert_eq!(ids.result("unknown"), "unknown");
    }
}
