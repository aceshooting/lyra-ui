//! Pure helpers shared by the open-data tools: JavaScript-compatible rounding, number formatting
//! and coercion, UTC calendar arithmetic, downsampling and the in-run input checks. Every output
//! number and message matches the Node implementation, so both servers send the model the same
//! bytes.

use serde_json::{Map, Number};

use super::fetch::OpenDataError;
use crate::types::Json;

/// The most points one series carries.
pub(crate) const MAX_POINTS: usize = 70;

/// Milliseconds in a day.
pub(crate) const DAY_MS: f64 = 86_400_000.0;

/// The largest magnitude a JavaScript `Date` accepts, in milliseconds.
const MAX_DATE_MS: f64 = 8.64e15;

/// `Math.round`: halves round towards positive infinity.
pub(crate) fn js_round(value: f64) -> f64 {
    let floor = value.floor();
    if value - floor >= 0.5 {
        floor + 1.0
    } else {
        floor
    }
}

/// `value` rounded to `digits` decimals as JavaScript computes it.
pub(crate) fn round_to(value: f64, digits: i32) -> f64 {
    let factor = 10f64.powi(digits);
    js_round(value * factor) / factor
}

/// A finite number rounded to `digits` decimals, else `None`.
pub(crate) fn round(value: Option<&Json>, digits: i32) -> Option<f64> {
    finite(value).map(|number| round_to(number, digits))
}

/// The value when it is a finite JSON number.
pub(crate) fn finite(value: Option<&Json>) -> Option<f64> {
    value
        .and_then(Json::as_f64)
        .filter(|number| number.is_finite())
}

/// A price at a readable precision for its magnitude.
pub(crate) fn price(value: Option<f64>) -> Option<f64> {
    let value = value.filter(|number| number.is_finite())?;
    let magnitude = value.abs();
    let digits = if magnitude >= 1000.0 {
        0
    } else if magnitude >= 1.0 {
        2
    } else {
        6
    };
    Some(round_to(value, digits))
}

/// Large figures as whole numbers, the rest to two decimals.
pub(crate) fn figure(value: f64) -> f64 {
    if value.abs() >= 1000.0 {
        js_round(value)
    } else {
        round_to(value, 2)
    }
}

/// The percentage change from `first` to `last`, two decimals; `None` when `first` is zero.
pub(crate) fn change_percent(first: Option<f64>, last: Option<f64>) -> Option<f64> {
    match (first, last) {
        (Some(first), Some(last)) if first != 0.0 => {
            Some(round_to((last - first) / first.abs() * 100.0, 2))
        }
        _ => None,
    }
}

/// A number as `JSON.stringify` writes it: integral values without a fraction.
pub(crate) fn num(value: f64) -> Json {
    const SAFE: f64 = 9_007_199_254_740_992.0;
    if value.fract() == 0.0 && value.abs() < SAFE {
        return Json::from(value as i64);
    }
    Number::from_f64(value).map_or(Json::Null, Json::Number)
}

/// An optional number, `null` when absent.
pub(crate) fn opt_num(value: Option<f64>) -> Json {
    value.map_or(Json::Null, num)
}

/// A number as JavaScript's `String(n)` writes it.
pub(crate) fn js_number_text(value: f64) -> String {
    if value.is_nan() {
        return "NaN".to_owned();
    }
    if value.is_infinite() {
        return if value > 0.0 { "Infinity" } else { "-Infinity" }.to_owned();
    }
    if value == 0.0 {
        return "0".to_owned();
    }
    let magnitude = value.abs();
    if (1e-6..1e21).contains(&magnitude) {
        return format!("{value}");
    }
    let text = format!("{value:e}");
    match text.split_once('e') {
        Some((mantissa, exponent)) if !exponent.starts_with('-') => {
            format!("{mantissa}e+{exponent}")
        }
        _ => text,
    }
}

/// Untrusted text from a response: a string cut to 80 UTF-16 units, else `None`.
pub(crate) fn label(value: Option<&Json>) -> Option<String> {
    value
        .and_then(Json::as_str)
        .map(|text| utf16_prefix(text, 80))
}

/// The longest prefix of `text` within `limit` UTF-16 code units.
pub(crate) fn utf16_prefix(text: &str, limit: usize) -> String {
    let mut units = 0;
    let mut end = text.len();
    for (index, ch) in text.char_indices() {
        units += ch.len_utf16();
        if units > limit {
            end = index;
            break;
        }
    }
    text[..end].to_owned()
}

/// At most `max` evenly spaced indices, always including the first and last.
pub(crate) fn sample_indices(length: usize, max: usize) -> Vec<usize> {
    if length <= max {
        return (0..length).collect();
    }
    let step = (length - 1) as f64 / (max - 1) as f64;
    (0..max)
        .map(|index| js_round(index as f64 * step) as usize)
        .collect()
}

/// The values at `indices`.
pub(crate) fn pick<T: Clone>(values: &[T], indices: &[usize]) -> Vec<T> {
    indices
        .iter()
        .filter_map(|&index| values.get(index).cloned())
        .collect()
}

/// The object members of `value`, or none.
pub(crate) fn child(value: Option<&Json>) -> &Map<String, Json> {
    static EMPTY: std::sync::OnceLock<Map<String, Json>> = std::sync::OnceLock::new();
    match value {
        Some(Json::Object(members)) => members,
        _ => EMPTY.get_or_init(Map::new),
    }
}

/// The elements of `value` when it is an array, else none.
pub(crate) fn elements(value: Option<&Json>) -> &[Json] {
    match value {
        Some(Json::Array(items)) => items,
        _ => &[],
    }
}

/// JavaScript truthiness of an optional value.
pub(crate) fn truthy(value: Option<&Json>) -> bool {
    match value {
        None | Some(Json::Null) => false,
        Some(Json::Bool(flag)) => *flag,
        Some(Json::Number(number)) => number.as_f64().is_some_and(|n| n != 0.0 && !n.is_nan()),
        Some(Json::String(text)) => !text.is_empty(),
        Some(_) => true,
    }
}

/// Whether `ch` is JavaScript whitespace or a line terminator, as `String.prototype.trim` sees it.
fn is_js_space(ch: char) -> bool {
    ch == '\u{feff}' || (ch.is_whitespace() && ch != '\u{85}')
}

/// `String.prototype.trim`.
pub(crate) fn js_trim(text: &str) -> &str {
    text.trim_matches(is_js_space)
}

/// `String(value)`, with `None` as `undefined`.
pub(crate) fn js_string(value: Option<&Json>) -> String {
    match value {
        None => "undefined".to_owned(),
        Some(Json::Null) => "null".to_owned(),
        Some(Json::Bool(flag)) => flag.to_string(),
        Some(Json::Number(number)) => js_number_text(number.as_f64().unwrap_or(f64::NAN)),
        Some(Json::String(text)) => text.clone(),
        Some(Json::Array(items)) => items
            .iter()
            .map(|item| match item {
                Json::Null => String::new(),
                other => js_string(Some(other)),
            })
            .collect::<Vec<_>>()
            .join(","),
        Some(Json::Object(_)) => "[object Object]".to_owned(),
    }
}

/// `Number(value)`, with `None` as `undefined`.
pub(crate) fn js_number(value: Option<&Json>) -> f64 {
    match value {
        None => f64::NAN,
        Some(Json::Null) => 0.0,
        Some(Json::Bool(flag)) => f64::from(u8::from(*flag)),
        Some(Json::Number(number)) => number.as_f64().unwrap_or(f64::NAN),
        Some(Json::String(text)) => js_parse_number(text),
        Some(other) => js_parse_number(&js_string(Some(other))),
    }
}

/// `Number(text)` for a string.
pub(crate) fn js_parse_number(text: &str) -> f64 {
    let text = js_trim(text);
    if text.is_empty() {
        return 0.0;
    }
    let radix = match text.get(..2) {
        Some("0x" | "0X") => 16,
        Some("0o" | "0O") => 8,
        Some("0b" | "0B") => 2,
        _ => 10,
    };
    if radix != 10 {
        let digits = &text[2..];
        if digits.is_empty() || !digits.chars().all(|ch| ch.is_digit(radix)) {
            return f64::NAN;
        }
        return digits
            .chars()
            .filter_map(|ch| ch.to_digit(radix))
            .fold(0.0, |acc, digit| acc * f64::from(radix) + f64::from(digit));
    }
    let unsigned = text.strip_prefix(['+', '-']).unwrap_or(text);
    if unsigned == "Infinity" {
        return if text.starts_with('-') {
            f64::NEG_INFINITY
        } else {
            f64::INFINITY
        };
    }
    let shaped = unsigned
        .chars()
        .all(|ch| ch.is_ascii_digit() || matches!(ch, '.' | 'e' | 'E' | '+' | '-'))
        && unsigned.starts_with(|ch: char| ch.is_ascii_digit() || ch == '.');
    if !shaped {
        return f64::NAN;
    }
    text.parse().unwrap_or(f64::NAN)
}

/// Days since 1970-01-01 of a proleptic Gregorian date; `day` may overflow its month.
pub(crate) fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let year_of_era = year - era * 400;
    let month_index = (month + 9) % 12;
    let day_of_year = (153 * month_index + 2) / 5;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    era * 146_097 + day_of_era - 719_468 + day - 1
}

/// The proleptic Gregorian `(year, month, day)` of a day count since 1970-01-01.
pub(crate) fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let shifted = days + 719_468;
    let era = shifted.div_euclid(146_097);
    let day_of_era = shifted - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_index = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * month_index + 2) / 5 + 1;
    let month = if month_index < 10 {
        month_index + 3
    } else {
        month_index - 9
    };
    let year = year_of_era + era * 400 + i64::from(month <= 2);
    (year, month, day)
}

/// The day count of a millisecond timestamp, `None` outside JavaScript's date range.
pub(crate) fn day_of(ms: f64) -> Option<i64> {
    if !ms.is_finite() || ms.abs() > MAX_DATE_MS {
        return None;
    }
    Some((ms / DAY_MS).floor() as i64)
}

/// `date.toISOString().slice(0, 10)` for a day count.
pub(crate) fn iso_day(days: i64) -> String {
    let (year, month, day) = civil_from_days(days);
    let year = if (0..=9999).contains(&year) {
        format!("{year:04}")
    } else {
        format!("{}{:06}", if year < 0 { '-' } else { '+' }, year.abs())
    };
    let full = format!("{year}-{month:02}-{day:02}");
    full[..10].to_owned()
}

/// `new Date(ms).toISOString().slice(0, 10)`, `None` where JavaScript throws.
pub(crate) fn iso_date(ms: f64) -> Option<String> {
    day_of(ms).map(iso_day)
}

/// The day count of a `YYYY-MM-DD` string as `Date.parse` reads it (a day past the month's end
/// rolls over), `None` where it yields `NaN`.
pub(crate) fn parse_day(text: &str) -> Option<i64> {
    if !is_iso_date(text) {
        return None;
    }
    let field = |range: std::ops::Range<usize>| text[range].parse::<i64>().ok();
    let (year, month, day) = (field(0..4)?, field(5..7)?, field(8..10)?);
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    Some(days_from_civil(year, month, day))
}

/// Whether `text` matches `^\d{4}-\d{2}-\d{2}$`.
pub(crate) fn is_iso_date(text: &str) -> bool {
    let bytes = text.as_bytes();
    bytes.len() == 10
        && bytes.iter().enumerate().all(|(index, byte)| match index {
            4 | 7 => *byte == b'-',
            _ => byte.is_ascii_digit(),
        })
}

/// Whether `text` is a valid proleptic Gregorian `YYYY-MM-DD` calendar date (no rollover like
/// `2026-02-30`).
pub(crate) fn is_valid_calendar_date(text: &str) -> bool {
    parse_day(text).is_some_and(|days| iso_day(days) == text)
}

/// `encodeURIComponent`.
pub(crate) fn encode_uri_component(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// The input object, or the Node error for anything else.
pub(crate) fn record(input: &Json) -> Result<&Map<String, Json>, OpenDataError> {
    input
        .as_object()
        .ok_or_else(|| OpenDataError::new("Input must be an object."))
}

/// 1 to `max` trimmed strings that each satisfy `accepts`.
pub(crate) fn string_list(
    value: Option<&Json>,
    name: &str,
    max: usize,
    accepts: fn(&str) -> bool,
) -> Result<Vec<String>, OpenDataError> {
    let items = match value {
        Some(Json::Array(items)) if !items.is_empty() && items.len() <= max => items,
        _ => {
            return Err(OpenDataError::new(format!(
                "{name} must list 1 to {max} values."
            )));
        }
    };
    items
        .iter()
        .map(|item| match item.as_str().map(js_trim) {
            Some(text) if accepts(text) => Ok(text.to_owned()),
            _ => Err(OpenDataError::new(format!(
                "{name} contains an invalid value."
            ))),
        })
        .collect()
}

/// An integer in `min..=max`; `fallback` when absent and given.
pub(crate) fn int(
    value: Option<&Json>,
    name: &str,
    min: i64,
    max: i64,
    fallback: Option<i64>,
) -> Result<i64, OpenDataError> {
    if let (None, Some(fallback)) = (value, fallback) {
        return Ok(fallback);
    }
    let error = || OpenDataError::new(format!("{name} must be an integer from {min} to {max}."));
    let number = value.and_then(Json::as_f64).ok_or_else(error)?;
    let inside = (min as f64..=max as f64).contains(&number);
    if number.fract() != 0.0 || !inside {
        return Err(error());
    }
    Ok(number as i64)
}

/// One of `allowed`; `fallback` when absent and given.
pub(crate) fn one_of<'a>(
    value: Option<&Json>,
    name: &str,
    allowed: &[&'a str],
    fallback: Option<&'a str>,
) -> Result<&'a str, OpenDataError> {
    if let (None, Some(fallback)) = (value, fallback) {
        return Ok(fallback);
    }
    value
        .and_then(Json::as_str)
        .and_then(|text| allowed.iter().find(|option| **option == text).copied())
        .ok_or_else(|| OpenDataError::new(format!("{name} must be one of {}.", allowed.join(", "))))
}

/// A real `YYYY-MM-DD` calendar date argument (matches Node's `isValidCalendarDate`).
pub(crate) fn date_arg<'a>(value: Option<&'a Json>, name: &str) -> Result<&'a str, OpenDataError> {
    value
        .and_then(Json::as_str)
        .filter(|text| is_valid_calendar_date(text))
        .ok_or_else(|| OpenDataError::new(format!("{name} must be a YYYY-MM-DD date.")))
}

/// Whether `ch` is a combining mark (`\p{M}`) in the blocks place names use.
fn is_mark(ch: char) -> bool {
    matches!(
        ch,
        '\u{0300}'..='\u{036F}'
            | '\u{0483}'..='\u{0489}'
            | '\u{0591}'..='\u{05BD}'
            | '\u{0610}'..='\u{061A}'
            | '\u{064B}'..='\u{065F}'
            | '\u{0900}'..='\u{0903}'
            | '\u{093A}'..='\u{094F}'
            | '\u{0E31}'..='\u{0E3A}'
            | '\u{0E47}'..='\u{0E4E}'
            | '\u{1AB0}'..='\u{1AFF}'
            | '\u{1DC0}'..='\u{1DFF}'
            | '\u{20D0}'..='\u{20FF}'
            | '\u{3099}'..='\u{309A}'
            | '\u{FE20}'..='\u{FE2F}'
    )
}

/// `^[\p{L}\p{M}0-9 .,'()-]{2,60}$` with the `u` flag.
pub(crate) fn is_place(text: &str) -> bool {
    let count = text.chars().count();
    (2..=60).contains(&count)
        && text.chars().all(|ch| {
            ch.is_alphabetic() || is_mark(ch) || ch.is_ascii_digit() || " .,'()-".contains(ch)
        })
}

/// `^[a-z0-9-]{2,40}$`.
pub(crate) fn is_coin_id(text: &str) -> bool {
    (2..=40).contains(&text.len())
        && text
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

/// `^[A-Za-z]{3}$`.
pub(crate) fn is_country_code(text: &str) -> bool {
    text.len() == 3 && text.bytes().all(|byte| byte.is_ascii_alphabetic())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn rounds_like_javascript() {
        assert_eq!(js_round(2.5), 3.0);
        assert_eq!(js_round(-2.5), -2.0);
        assert_eq!(js_round(0.499_999_999_999_999_94), 0.0);
        assert_eq!(round_to(12.34, 1), 12.3);
        assert_eq!(round_to(1.005, 2), 1.0);
        assert_eq!(price(Some(1234.5)), Some(1235.0));
        assert_eq!(price(Some(100.123)), Some(100.12));
        assert_eq!(price(Some(0.123_456_78)), Some(0.123_457));
        assert_eq!(price(Some(f64::INFINITY)), None);
        assert_eq!(figure(128_000.9), 128_001.0);
        assert_eq!(figure(44.456), 44.46);
        assert_eq!(change_percent(Some(100.123), Some(120.75)), Some(20.6));
        assert_eq!(change_percent(Some(0.0), Some(1.0)), None);
    }

    #[test]
    fn numbers_serialize_like_json_stringify() {
        assert_eq!(num(10.0).to_string(), "10");
        assert_eq!(num(-0.0).to_string(), "0");
        assert_eq!(num(11.5).to_string(), "11.5");
        assert_eq!(js_number_text(48.85), "48.85");
        assert_eq!(js_number_text(2.0), "2");
        assert_eq!(js_number_text(-1e-7), "-1e-7");
        assert_eq!(js_number_text(1e21), "1e+21");
        assert_eq!(js_number_text(0.1 + 0.2), "0.30000000000000004");
    }

    #[test]
    fn coerces_like_javascript() {
        assert_eq!(js_number(Some(&json!("2024"))), 2024.0);
        assert_eq!(js_number(Some(&json!(""))), 0.0);
        assert_eq!(js_number(Some(&Json::Null)), 0.0);
        assert!(js_number(None).is_nan());
        assert!(js_number(Some(&json!("inf"))).is_nan());
        assert!(js_number(Some(&json!("12abc"))).is_nan());
        assert_eq!(js_number(Some(&json!(" 0x1A "))), 26.0);
        assert_eq!(js_number(Some(&json!(["7"]))), 7.0);
        assert_eq!(js_string(Some(&json!([1, null, "a"]))), "1,,a");
        assert_eq!(js_trim("\u{feff} x \u{a0}"), "x");
        assert_eq!(js_trim("\u{85}x"), "\u{85}x");
    }

    #[test]
    fn samples_at_most_max_points_keeping_both_ends() {
        assert_eq!(sample_indices(3, 70), vec![0, 1, 2]);
        let sampled = sample_indices(200, 70);
        assert_eq!(sampled.len(), 70);
        assert_eq!(sampled.first(), Some(&0));
        assert_eq!(sampled.last(), Some(&199));
        assert!(sampled.windows(2).all(|pair| pair[0] < pair[1]));
        assert_eq!(sample_indices(5, 3), vec![0, 2, 4]);
    }

    #[test]
    fn calendar_matches_javascript_dates() {
        assert_eq!(iso_date(1_766_016_000_000.0).as_deref(), Some("2025-12-18"));
        assert_eq!(
            iso_date(-62_167_219_200_000.0).as_deref(),
            Some("0000-01-01")
        );
        assert_eq!(iso_date(8.64e15).as_deref(), Some("+275760-09"));
        assert_eq!(iso_date(f64::NAN), None);
        assert_eq!(parse_day("2026-02-30"), parse_day("2026-03-02"));
        assert_eq!(
            parse_day("2026-02-30").map(|d| d * 86_400_000),
            Some(1_772_409_600_000)
        );
        assert_eq!(parse_day("2026-00-10"), None);
        assert_eq!(parse_day("2026-01-32"), None);
        assert_eq!(parse_day("2026/01/01"), None);
        for days in [-800_000, -1, 0, 1, 20_000, 2_000_000] {
            let (year, month, day) = civil_from_days(days);
            assert_eq!(days_from_civil(year, month, day), days);
        }
    }

    #[test]
    fn text_helpers_match_javascript() {
        assert_eq!(encode_uri_component("Zürich a/b"), "Z%C3%BCrich%20a%2Fb");
        assert_eq!(encode_uri_component("A-Z_.!~*'()"), "A-Z_.!~*'()");
        assert_eq!(
            label(Some(&json!("x".repeat(90)))).map(|t| t.len()),
            Some(80)
        );
        assert_eq!(label(Some(&json!(3))), None);
        assert_eq!(utf16_prefix(&"😀".repeat(41), 80), "😀".repeat(40));
    }

    #[test]
    fn input_patterns_match_the_schema_patterns() {
        assert!(is_place("Paris, France"));
        assert!(is_place("São Paulo"));
        assert!(is_place("Zu\u{301}rich"));
        assert!(!is_place("<script>"));
        assert!(!is_place("P"));
        assert!(is_coin_id("bitcoin"));
        assert!(!is_coin_id("Bit coin/../x"));
        assert!(is_country_code("lux"));
        assert!(!is_country_code("LU1"));
    }

    #[test]
    fn argument_checks_use_the_node_messages() {
        let input = json!({ "days": 3.0, "bad": 2.5, "list": [" a ", "b"] });
        let args = record(&input).expect("object");
        assert_eq!(int(args.get("days"), "days", 1, 16, Some(7)), Ok(3));
        assert_eq!(int(None, "days", 1, 16, Some(7)), Ok(7));
        assert_eq!(
            int(args.get("bad"), "bad", 1, 16, None),
            Err(OpenDataError::new("bad must be an integer from 1 to 16."))
        );
        assert_eq!(
            int(Some(&Json::Null), "days", 1, 16, Some(7)).map_err(|e| e.to_string()),
            Err("days must be an integer from 1 to 16.".to_owned())
        );
        assert_eq!(
            string_list(args.get("list"), "list", 4, |_| true),
            Ok(vec!["a".to_owned(), "b".to_owned()])
        );
        assert_eq!(
            string_list(args.get("list"), "list", 1, |_| true),
            Err(OpenDataError::new("list must list 1 to 1 values."))
        );
        assert_eq!(
            one_of(Some(&json!("x")), "currency", &["usd", "eur"], Some("usd")),
            Err(OpenDataError::new("currency must be one of usd, eur."))
        );
        assert_eq!(
            record(&json!([])),
            Err(OpenDataError::new("Input must be an object."))
        );
        assert_eq!(
            date_arg(Some(&json!("2024/01/01")), "start_date"),
            Err(OpenDataError::new("start_date must be a YYYY-MM-DD date."))
        );
        assert_eq!(
            date_arg(Some(&json!("2026-02-30")), "start_date"),
            Err(OpenDataError::new("start_date must be a YYYY-MM-DD date."))
        );
        assert_eq!(
            date_arg(Some(&json!("2026-02-29")), "start_date"),
            Err(OpenDataError::new("start_date must be a YYYY-MM-DD date."))
        );
        assert_eq!(
            date_arg(Some(&json!("2024-02-29")), "start_date"),
            Ok("2024-02-29")
        );
    }
}
