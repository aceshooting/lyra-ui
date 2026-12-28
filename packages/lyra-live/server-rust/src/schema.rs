//! Tool input validation over the bounded JSON-schema subset lyra-live tools use: `type`,
//! `properties`, `required`, `additionalProperties: false`, `items`, primitive `enum`, length,
//! item and numeric bounds, and `anyOf`. Other keywords (`description`, `title`) are ignored.

use serde_json::{Map, Number};

use crate::types::Json;

/// Checks `value` against `schema`.
///
/// # Errors
///
/// Returns `invalid input at <path>: <problem>` (or `invalid input: <problem>` at the root) for
/// the first violation found.
pub fn validate(value: &Json, schema: &Json) -> Result<(), String> {
    check(value, schema, "").map_err(|(path, problem)| {
        if path.is_empty() {
            format!("invalid input: {problem}")
        } else {
            format!("invalid input at {path}: {problem}")
        }
    })
}

type Failure = (String, String);

fn fail<T>(path: &str, problem: impl Into<String>) -> Result<T, Failure> {
    Err((path.to_owned(), problem.into()))
}

fn type_matches(value: &Json, name: &str) -> bool {
    match name {
        "string" => value.is_string(),
        "number" => value.is_number(),
        "integer" => value.as_f64().is_some_and(|n| n.fract() == 0.0),
        "boolean" => value.is_boolean(),
        "object" => value.is_object(),
        "array" => value.is_array(),
        "null" => value.is_null(),
        _ => false,
    }
}

/// The integer a number stands for, however it is written: `1` and `1.0` are the same.
fn integer(number: &Number) -> Option<i128> {
    let whole = |n: &f64| n.fract() == 0.0 && n.abs() < 1e30;
    let exact = number.as_i64().map(i128::from);
    exact
        .or_else(|| number.as_u64().map(i128::from))
        .or_else(|| number.as_f64().filter(whole).map(|n| n as i128))
}

/// Whether two JSON values are equal, numbers by their value.
fn same_value(a: &Json, b: &Json) -> bool {
    match (a, b) {
        (Json::Number(a), Json::Number(b)) => match (integer(a), integer(b)) {
            (None, None) => a.as_f64() == b.as_f64(),
            (a, b) => a == b,
        },
        _ => a == b,
    }
}

fn bound(schema: &Map<String, Json>, key: &str) -> Option<f64> {
    schema.get(key).and_then(Json::as_f64)
}

/// Counts as JavaScript does: UTF-16 code units.
fn js_length(text: &str) -> usize {
    text.encode_utf16().count()
}

fn check(value: &Json, schema: &Json, path: &str) -> Result<(), Failure> {
    let Some(schema) = schema.as_object() else {
        return Ok(());
    };
    if let Some(any) = schema.get("anyOf").and_then(Json::as_array)
        && !any.iter().any(|option| check(value, option, path).is_ok())
    {
        return fail(path, "matches none of the allowed shapes");
    }
    match schema.get("type") {
        Some(Json::String(name)) if !type_matches(value, name) => {
            return fail(path, format!("expected {name}"));
        }
        Some(Json::Array(names))
            if !names
                .iter()
                .filter_map(Json::as_str)
                .any(|name| type_matches(value, name)) =>
        {
            return fail(path, "has the wrong type");
        }
        _ => {}
    }
    if let Some(options) = schema.get("enum").and_then(Json::as_array)
        && !options.iter().any(|option| same_value(option, value))
    {
        return fail(path, "is not one of the allowed values");
    }
    match value {
        Json::String(text) => check_length(text, schema, path),
        Json::Number(number) => check_number(number.as_f64().unwrap_or(f64::NAN), schema, path),
        Json::Array(items) => check_array(items, schema, path),
        Json::Object(members) => check_object(members, schema, path),
        Json::Null | Json::Bool(_) => Ok(()),
    }
}

fn check_length(text: &str, schema: &Map<String, Json>, path: &str) -> Result<(), Failure> {
    let length = js_length(text) as f64;
    if bound(schema, "minLength").is_some_and(|min| length < min) {
        return fail(path, "is too short");
    }
    if bound(schema, "maxLength").is_some_and(|max| length > max) {
        return fail(path, "is too long");
    }
    if let Some(source) = schema.get("pattern").and_then(Json::as_str)
        && !pattern_matches(source, text)
    {
        return fail(path, "does not match the pattern");
    }
    Ok(())
}

/// ECMAScript's `\\d` and `\\w` are ASCII even under the `u` flag; Rust's are Unicode.
fn ecmascript_classes(source: &str) -> String {
    let mut out = String::with_capacity(source.len());
    let mut chars = source.chars();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match chars.next() {
            Some('d') => out.push_str("[0-9]"),
            Some('D') => out.push_str("[^0-9]"),
            Some('w') => out.push_str("[0-9A-Za-z_]"),
            Some('W') => out.push_str("[^0-9A-Za-z_]"),
            Some(other) => {
                out.push('\\');
                out.push(other);
            }
            None => out.push('\\'),
        }
    }
    out
}

/// Longest accepted pattern source, as lyra-gen bounds it.
const MAX_PATTERN_CHARS: usize = 256;

/// An unanchored search, as JSON Schema and an ECMAScript `u` regex run it. A pattern that does
/// not compile (or is too long) matches nothing, so a bad schema fails closed. Compiled patterns
/// are cached; the regex engine runs in linear time, so no pattern can backtrack.
fn pattern_matches(source: &str, text: &str) -> bool {
    static CACHE: std::sync::OnceLock<
        std::sync::Mutex<std::collections::HashMap<String, Option<regex::Regex>>>,
    > = std::sync::OnceLock::new();
    if source.encode_utf16().count() > MAX_PATTERN_CHARS {
        return false;
    }
    let cache = CACHE.get_or_init(Default::default);
    let mut cache = cache.lock().expect("pattern cache poisoned");
    let compiled = cache
        .entry(source.to_owned())
        .or_insert_with(|| regex::Regex::new(&ecmascript_classes(source)).ok());
    compiled.as_ref().is_some_and(|re| re.is_match(text))
}

fn check_number(number: f64, schema: &Map<String, Json>, path: &str) -> Result<(), Failure> {
    if bound(schema, "minimum").is_some_and(|min| number < min)
        || bound(schema, "exclusiveMinimum").is_some_and(|min| number <= min)
    {
        return fail(path, "is too small");
    }
    if bound(schema, "maximum").is_some_and(|max| number > max)
        || bound(schema, "exclusiveMaximum").is_some_and(|max| number >= max)
    {
        return fail(path, "is too large");
    }
    Ok(())
}

fn check_array(items: &[Json], schema: &Map<String, Json>, path: &str) -> Result<(), Failure> {
    let count = items.len() as f64;
    if bound(schema, "minItems").is_some_and(|min| count < min) {
        return fail(path, "has too few items");
    }
    if bound(schema, "maxItems").is_some_and(|max| count > max) {
        return fail(path, "has too many items");
    }
    if let Some(item_schema) = schema.get("items") {
        for (index, item) in items.iter().enumerate() {
            check(item, item_schema, &format!("{path}/{index}"))?;
        }
    }
    Ok(())
}

fn check_object(
    members: &Map<String, Json>,
    schema: &Map<String, Json>,
    path: &str,
) -> Result<(), Failure> {
    let properties = schema.get("properties").and_then(Json::as_object);
    for name in schema
        .get("required")
        .and_then(Json::as_array)
        .into_iter()
        .flatten()
        .filter_map(Json::as_str)
    {
        if !members.contains_key(name) {
            return fail(&format!("{path}/{name}"), "is required");
        }
    }
    let closed = schema.get("additionalProperties") == Some(&Json::Bool(false));
    for (name, member) in members {
        match properties.and_then(|props| props.get(name)) {
            Some(member_schema) => check(member, member_schema, &format!("{path}/{name}"))?,
            None if closed => return fail(&format!("{path}/{name}"), "is not allowed"),
            None => {}
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn checks_the_subset() {
        let schema = json!({
            "type": "object",
            "properties": {
                "city": { "type": "string", "minLength": 1, "maxLength": 3 },
                "days": { "type": "integer", "minimum": 1, "maximum": 16 },
                "units": { "type": "string", "enum": ["c", "f"] },
                "tags": { "type": "array", "items": { "type": "string" }, "maxItems": 2 }
            },
            "required": ["city"],
            "additionalProperties": false
        });
        assert!(validate(&json!({ "city": "Rom" }), &schema).is_ok());
        assert_eq!(
            validate(&json!({ "city": 5 }), &schema),
            Err("invalid input at /city: expected string".to_owned())
        );
        assert!(validate(&json!({}), &schema).is_err());
        assert!(validate(&json!({ "city": "Rome" }), &schema).is_err());
        assert!(validate(&json!({ "city": "R", "days": 1.5 }), &schema).is_err());
        assert!(validate(&json!({ "city": "R", "days": 17 }), &schema).is_err());
        assert!(validate(&json!({ "city": "R", "units": "k" }), &schema).is_err());
        assert!(validate(&json!({ "city": "R", "tags": ["a", 1] }), &schema).is_err());
        assert!(validate(&json!({ "city": "R", "extra": 1 }), &schema).is_err());
        assert!(validate(&json!([]), &schema).is_err());
    }

    #[test]
    fn any_of_accepts_one_matching_shape() {
        let schema = json!({ "anyOf": [{ "type": "string" }, { "type": "number" }] });
        assert!(validate(&json!("x"), &schema).is_ok());
        assert!(validate(&json!(2), &schema).is_ok());
        assert!(validate(&json!(true), &schema).is_err());
    }

    #[test]
    fn searches_patterns_and_fails_closed() {
        let schema = json!({ "type": "string", "pattern": "^[\\p{L}\\p{M} .'-]{1,60}$" });
        assert!(validate(&json!("Saint-Étienne"), &schema).is_ok());
        assert!(validate(&json!("Paris<script>"), &schema).is_err());
        assert!(validate(&json!("abc"), &json!({ "type": "string", "pattern": "b" })).is_ok());
        assert!(validate(&json!("abc"), &json!({ "type": "string", "pattern": "(" })).is_err());
        let date = json!({ "type": "string", "pattern": "^\\d{4}$" });
        assert!(validate(&json!("2026"), &date).is_ok());
        assert!(validate(&json!("٢٠٢٦"), &date).is_err());
    }

    #[test]
    fn enum_numbers_are_compared_by_value() {
        let schema = json!({ "enum": [1, 2.0, 0.5, 9_007_199_254_740_993_u64, "3"] });
        for value in ["1", "1.0", "1e0", "2", "0.5", "9007199254740993"] {
            let value = serde_json::from_str(value).unwrap();
            assert!(validate(&value, &schema).is_ok(), "{value}");
        }
        for value in ["1.5", "3", "9007199254740992", "\"1\"", "true"] {
            let value = serde_json::from_str(value).unwrap();
            assert!(validate(&value, &schema).is_err(), "{value}");
        }
    }
}
