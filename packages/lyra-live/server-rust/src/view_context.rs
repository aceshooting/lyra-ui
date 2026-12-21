//! The request's `viewContext`: the serialized state of the dashboard on screen. It is untrusted,
//! so it is parsed again with lyra-gen's `parseModelContext` rules (no trusted view to compare
//! with) and written as lyra-gen's `toPromptText` block; anything that fails is dropped.

use serde_json::Map;

use crate::types::Json;

/// The protocol's `viewContext` bound in UTF-8 bytes.
pub(crate) const MAX_VIEW_CONTEXT_BYTES: usize = 6144;
const MAX_NODES: usize = 200;
const MAX_DEPTH: usize = 16;
const CONTEXT_KEYS: [&str; 8] = [
    "surfaceId",
    "revision",
    "nodes",
    "values",
    "dirty",
    "selection",
    "liveData",
    "truncated",
];
const NODE_KEYS: [&str; 4] = ["id", "type", "label", "children"];

/// The prompt text of a parsed view context and its revision.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ViewContext {
    pub text: String,
    pub surface_id: String,
    pub revision: u64,
}

fn id_text(text: &str) -> bool {
    let mut chars = text.chars();
    text.len() <= 128
        && chars.next().is_some_and(|c| c.is_ascii_alphanumeric())
        && chars.all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | ':' | '-'))
}

fn role_text(text: &str) -> bool {
    let mut chars = text.chars();
    text.len() <= 64
        && chars.next().is_some_and(|c| c.is_ascii_alphabetic())
        && chars.all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | ':' | '-'))
}

fn depth(value: &Json) -> usize {
    match value {
        Json::Array(items) => 1 + items.iter().map(depth).max().unwrap_or(0),
        Json::Object(members) => 1 + members.values().map(depth).max().unwrap_or(0),
        _ => 0,
    }
}

fn pointer_ok(pointer: &str) -> bool {
    if pointer.encode_utf16().count() > 256 || !(pointer.is_empty() || pointer.starts_with('/')) {
        return false;
    }
    let segments: Vec<&str> = if pointer.is_empty() {
        Vec::new()
    } else {
        pointer[1..].split('/').collect()
    };
    segments.len() <= 64
        && segments.iter().all(|segment| {
            let bytes = segment.as_bytes();
            bytes
                .iter()
                .enumerate()
                .all(|(i, b)| *b != b'~' || matches!(bytes.get(i + 1), Some(b'0' | b'1')))
        })
        && segments
            .iter()
            .map(|s| s.replace("~1", "/").replace("~0", "~"))
            .all(|s| !matches!(s.as_str(), "__proto__" | "constructor" | "prototype"))
}

/// JSON text that cannot carry markup or line separators into a prompt.
fn json_text(value: &Json) -> String {
    let mut out = String::new();
    for c in value.to_string().chars() {
        match c {
            '<' | '>' | '&' | '\u{2028}' | '\u{2029}' => {
                out.push_str(&format!("\\u{:04x}", c as u32))
            }
            _ => out.push(c),
        }
    }
    out
}

/// An identifier as plain text when it is plain, otherwise an escaped JSON string.
fn token(text: &str) -> String {
    let safe = (1..=256).contains(&text.chars().count())
        && text
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | ':' | '/' | '~' | '-'));
    if safe {
        text.to_owned()
    } else {
        json_text(&Json::String(text.to_owned()))
    }
}

/// One `node <id> <type> [label] [> children]` line per node; `None` when any node is malformed.
fn node_lines(nodes: &Json) -> Option<Vec<String>> {
    let nodes = nodes.as_array().filter(|n| n.len() <= MAX_NODES)?;
    let mut seen = std::collections::HashSet::new();
    nodes
        .iter()
        .map(|node| {
            let node = node
                .as_object()
                .filter(|n| n.keys().all(|k| NODE_KEYS.contains(&k.as_str())))?;
            let id = node
                .get("id")?
                .as_str()
                .filter(|id| id_text(id) && seen.insert(id.to_owned()))?;
            let kind = node.get("type")?.as_str().filter(|t| role_text(t))?;
            let label = match node.get("label") {
                None => None,
                Some(Json::String(label)) if label.encode_utf16().count() <= 1000 => {
                    Some(label.clone())
                }
                Some(_) => return None,
            };
            let children = match node.get("children") {
                None => None,
                Some(Json::Array(children)) if children.len() <= 256 => Some(
                    children
                        .iter()
                        .map(|c| c.as_str().filter(|c| id_text(c)).map(str::to_owned))
                        .collect::<Option<Vec<_>>>()?,
                ),
                Some(_) => return None,
            };
            let label = label
                .map(|l| format!(" {}", json_text(&Json::String(l))))
                .unwrap_or_default();
            let children = children
                .map(|c| {
                    format!(
                        " > {}",
                        c.iter().map(|c| token(c)).collect::<Vec<_>>().join(",")
                    )
                })
                .unwrap_or_default();
            Some(format!(
                "node {} {}{label}{children}",
                token(id),
                token(kind)
            ))
        })
        .collect()
}

fn parse(raw: &Map<String, Json>) -> Option<ViewContext> {
    if raw.keys().any(|key| !CONTEXT_KEYS.contains(&key.as_str())) {
        return None;
    }
    let surface_id = raw
        .get("surfaceId")?
        .as_str()
        .filter(|s| id_text(s))?
        .to_owned();
    let revision = raw
        .get("revision")?
        .as_u64()
        .filter(|r| *r <= 9_007_199_254_740_991)?;
    let truncated = match raw.get("truncated") {
        None => false,
        Some(Json::Bool(true)) => true,
        Some(_) => return None,
    };
    let mut lines = vec![format!(
        "surface {} revision {revision}{}",
        token(&surface_id),
        if truncated { " (truncated)" } else { "" }
    )];
    if let Some(nodes) = raw.get("nodes") {
        lines.extend(node_lines(nodes)?);
    }
    if let Some(values) = raw.get("values") {
        if !values.is_object() {
            return None;
        }
        lines.push(format!("values {}", json_text(values)));
    }
    if let Some(dirty) = raw.get("dirty") {
        let dirty = dirty.as_array().filter(|d| d.len() <= 1000)?;
        let pointers: Vec<&str> = dirty
            .iter()
            .map(|p| p.as_str().filter(|p| pointer_ok(p)))
            .collect::<Option<_>>()?;
        if !pointers.is_empty() {
            lines.push(format!(
                "edited {}",
                pointers
                    .iter()
                    .map(|p| token(p))
                    .collect::<Vec<_>>()
                    .join(" ")
            ));
        }
    }
    for (key, label) in [("selection", "selection"), ("liveData", "live")] {
        if let Some(value) = raw.get(key) {
            lines.push(format!("{label} {}", json_text(value)));
        }
    }
    Some(ViewContext {
        text: lines.join("\n"),
        surface_id,
        revision,
    })
}

/// Parses a request's `viewContext` string; `None` drops it.
pub(crate) fn parse_view_context(value: Option<&Json>) -> Option<ViewContext> {
    let text = value?.as_str()?;
    if text.len() > MAX_VIEW_CONTEXT_BYTES {
        return None;
    }
    let raw: Json = serde_json::from_str(text).ok()?;
    if depth(&raw) > MAX_DEPTH {
        return None;
    }
    parse(raw.as_object()?)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn writes_the_prompt_block() {
        let raw = json!({
            "surfaceId": "live", "revision": 2,
            "nodes": [{ "id": "board", "type": "board", "children": ["s1"] }, { "id": "s1", "type": "stat", "label": "Paris <b>" }],
            "values": { "period": "week" }, "dirty": ["/period"]
        });
        let context = parse_view_context(Some(&Json::String(raw.to_string()))).unwrap();
        assert_eq!(context.revision, 2);
        assert_eq!(
            context.text,
            "surface live revision 2\nnode board board > s1\nnode s1 stat \"Paris \\u003cb\\u003e\"\nvalues {\"period\":\"week\"}\nedited /period"
        );
        assert_eq!(parse_view_context(Some(&json!("{not json"))), None);
        assert_eq!(
            parse_view_context(Some(&json!(
                "{\"surfaceId\":\"live\",\"revision\":1,\"x\":1}"
            ))),
            None
        );
        assert_eq!(parse_view_context(Some(&json!(5))), None);
    }
}
