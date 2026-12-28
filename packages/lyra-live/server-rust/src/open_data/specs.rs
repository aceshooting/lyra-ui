//! The open-data tools' names, descriptions and input schemas, written in the Node server's key
//! order so the advertised tools serialize to the same bytes (with `serde_json`'s
//! `preserve_order`) and share the provider's prompt cache.

use serde_json::json;

use super::indicators::{FAO_SERIES, WORLD_BANK_INDICATORS, names};
use crate::types::Json;

/// The place pattern, which the run checks again.
pub(crate) const PLACE_PATTERN: &str = r"^[\p{L}\p{M}0-9 .,'()-]{2,60}$";
const DATE_PATTERN: &str = r"^\d{4}-\d{2}-\d{2}$";

fn places() -> Json {
    json!({
        "type": "array",
        "items": { "type": "string", "maxLength": 60, "pattern": PLACE_PATTERN },
        "minItems": 1,
        "maxItems": 4,
        "description": "Place names, optionally qualified by country, e.g. \"Paris, France\".",
    })
}

fn iso_countries(example: &str) -> Json {
    json!({
        "type": "array",
        "items": { "type": "string", "minLength": 3, "maxLength": 3, "pattern": "^[A-Za-z]{3}$" },
        "minItems": 1,
        "maxItems": 6,
        "description": format!("ISO 3166 alpha-3 codes, e.g. {example}."),
    })
}

fn schema(properties: Json, required: &[&str]) -> Json {
    json!({
        "type": "object",
        "properties": properties,
        "required": required,
        "additionalProperties": false,
    })
}

/// One tool's advertised surface.
pub(crate) struct Spec {
    pub(crate) name: &'static str,
    pub(crate) description: &'static str,
    pub(crate) input_schema: Json,
}

/// `get_crypto_prices`.
pub(crate) fn crypto() -> Spec {
    Spec {
        name: "get_crypto_prices",
        description: "Daily cryptocurrency prices from CoinGecko (keyless). Returns per coin: last, changePercent, high, low and up to 70 dated points.",
        input_schema: schema(
            json!({
                "coins": {
                    "type": "array",
                    "items": { "type": "string", "minLength": 2, "maxLength": 40, "pattern": "^[a-z0-9-]{2,40}$" },
                    "minItems": 1,
                    "maxItems": 4,
                    "description": "CoinGecko ids (lowercase letters, digits, hyphens), e.g. \"bitcoin\", \"ethereum\", \"solana\".",
                },
                "days": { "type": "integer", "minimum": 1, "maximum": 365, "description": "History length in days; default 30." },
                "currency": { "type": "string", "enum": ["usd", "eur"] },
            }),
            &["coins"],
        ),
    }
}

/// `get_fao_agriculture`.
pub(crate) fn fao() -> Spec {
    Spec {
        name: "get_fao_agriculture",
        description: "Yearly UN FAO (FAOSTAT) agriculture statistics for up to six countries: livestock head counts and crop or food production. Served keylessly by Our World in Data.",
        input_schema: schema(
            json!({
                "series": { "type": "string", "enum": names(&FAO_SERIES) },
                "countries": iso_countries("\"CHN\", \"NLD\""),
                "start_year": { "type": "integer" },
                "end_year": { "type": "integer" },
            }),
            &["series", "countries"],
        ),
    }
}

/// `get_football`.
pub(crate) fn football() -> Spec {
    Spec {
        name: "get_football",
        description: "German football from OpenLigaDB (keyless): league table and/or one matchday's fixtures and results. The default matchday is the current one.",
        input_schema: schema(
            json!({
                "league": { "type": "string", "enum": ["bl1", "bl2", "bl3"], "description": "bl1 Bundesliga, bl2 2. Bundesliga, bl3 3. Liga." },
                "include": { "type": "string", "enum": ["table", "matches", "both"] },
                "season": { "type": "integer", "description": "Season start year, e.g. 2026 for 2026/27; default current." },
                "matchday": { "type": "integer", "minimum": 1, "maximum": 38 },
            }),
            &[],
        ),
    }
}

/// `get_weather_forecast`.
pub(crate) fn weather_forecast() -> Spec {
    Spec {
        name: "get_weather_forecast",
        description: "Current conditions and a daily forecast from Open-Meteo (keyless): max/min temperature (°C), precipitation (mm) and max wind (km/h), optionally with recent past days.",
        input_schema: schema(
            json!({
                "places": places(),
                "days": { "type": "integer", "minimum": 1, "maximum": 16, "description": "Forecast days including today; default 7." },
                "past_days": { "type": "integer", "minimum": 0, "maximum": 31, "description": "Recent past days to include; default 0." },
            }),
            &["places"],
        ),
    }
}

/// `get_weather_history`.
pub(crate) fn weather_history() -> Spec {
    Spec {
        name: "get_weather_history",
        description: "Historical weather from the Open-Meteo archive (keyless) for one date range in a single call. For dates at most 92 days apart, day is the default and returns up to 93 daily rows including both dates (max/min temperature, precipitation and max wind). Longer ranges default to month. The week and month resolutions return mean max/min temperature, total precipitation and highest wind per period.",
        input_schema: schema(
            json!({
                "places": places(),
                "start_date": { "type": "string", "maxLength": 10, "pattern": DATE_PATTERN, "description": "YYYY-MM-DD" },
                "end_date": { "type": "string", "maxLength": 10, "pattern": DATE_PATTERN, "description": "YYYY-MM-DD, before today." },
                "resolution": { "type": "string", "enum": ["day", "week", "month"] },
            }),
            &["places", "start_date", "end_date"],
        ),
    }
}

/// `get_world_bank_indicator`.
pub(crate) fn world_bank() -> Spec {
    Spec {
        name: "get_world_bank_indicator",
        description: "Yearly World Bank development indicators (keyless) for up to six countries.",
        input_schema: schema(
            json!({
                "countries": iso_countries("\"LUX\", \"FRA\""),
                "indicator": { "type": "string", "enum": names(&WORLD_BANK_INDICATORS) },
                "start_year": { "type": "integer" },
                "end_year": { "type": "integer" },
            }),
            &["countries", "indicator"],
        ),
    }
}
