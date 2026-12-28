//! End-to-end checks of the open-data tools over canned responses: every case of the Node test
//! suite that needs no network, plus parity with outputs and request URLs recorded from the Node
//! implementation on the same fixtures (`node-outputs.jsonl`) and its advertised tool specs
//! (`tool-specs.jsonl`).

use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::json;
use tokio_util::sync::CancellationToken;

use super::fetch::test_support::FakeHttp;
use super::fetch::{HttpResponse, TransportError};
use super::{OPEN_DATA_HOSTS, OpenDataOptions, open_data_tools};
use crate::tool::{Tool, ToolContext, ToolError, run_tool};
use crate::types::Json;

const SECRET: &str = "SECRET-BODY-MARKER";

macro_rules! fixture {
    ($name:literal) => {
        include_str!(concat!("../../../test/fixtures/open-data/", $name))
    };
}

/// Serves the fixtures by URL, like the Node test router.
fn router(url: &str) -> Result<HttpResponse, TransportError> {
    let body = if url.contains("geocoding-api.open-meteo.com") {
        fixture!("geocode.json")
    } else if url.contains("api.open-meteo.com/v1/forecast") {
        fixture!("forecast.json")
    } else if url.contains("archive-api.open-meteo.com") {
        fixture!("archive.json")
    } else if url.contains("api.coingecko.com") {
        fixture!("coingecko.json")
    } else if url.contains("getbltable") {
        fixture!("openliga-table.json")
    } else if url.contains("getcurrentgroup") {
        fixture!("openliga-group.json")
    } else if url.contains("getmatchdata") {
        fixture!("openliga-matches.json")
    } else if url.contains("api.worldbank.org") {
        fixture!("worldbank.json")
    } else if url.contains("ourworldindata.org") {
        fixture!("owid.csv")
    } else {
        return Ok(HttpResponse::new(404, "missing"));
    };
    Ok(HttpResponse::new(200, body))
}

/// 2026-12-18T12:00:00Z.
fn now() -> SystemTime {
    UNIX_EPOCH + Duration::from_millis(1_797_595_200_000)
}

fn tools_with(http: Arc<FakeHttp>) -> Vec<Arc<dyn Tool>> {
    open_data_tools(OpenDataOptions {
        http: Some(http),
        timeout: None,
        now: Some(Arc::new(now)),
    })
}

fn find(tools: &[Arc<dyn Tool>], name: &str) -> Arc<dyn Tool> {
    tools
        .iter()
        .find(|tool| tool.name() == name)
        .cloned()
        .unwrap_or_else(|| panic!("no tool {name}"))
}

fn ctx() -> ToolContext {
    ToolContext {
        call_id: String::new(),
        cancel: CancellationToken::new(),
        owner: None,
        conversation: Arc::new(Vec::new()),
    }
}

async fn run(http: Arc<FakeHttp>, name: &str, input: Json) -> Result<Json, ToolError> {
    find(&tools_with(http), name).run(input, ctx()).await
}

/// Whether this build's `serde_json` keeps object keys in insertion order.
fn preserves_order() -> bool {
    serde_json::to_string(&json!({ "b": 1, "a": 2 })).is_ok_and(|text| text == r#"{"b":1,"a":2}"#)
}

#[test]
fn exposes_six_tools_sorted_by_name() {
    let names: Vec<String> = open_data_tools(OpenDataOptions::default())
        .iter()
        .map(|tool| tool.name().to_owned())
        .collect();
    assert_eq!(
        names,
        [
            "get_crypto_prices",
            "get_fao_agriculture",
            "get_football",
            "get_weather_forecast",
            "get_weather_history",
            "get_world_bank_indicator",
        ]
    );
    assert_eq!(OPEN_DATA_HOSTS.len(), 7);
}

#[test]
fn specs_match_the_node_tools() {
    let tools = open_data_tools(OpenDataOptions::default());
    let expected: Vec<&str> = include_str!("tool-specs.jsonl").lines().collect();
    assert_eq!(expected.len(), tools.len());
    for (tool, line) in tools.iter().zip(expected) {
        let spec = json!({
            "name": tool.name(),
            "description": tool.description(),
            "input_schema": tool.input_schema(),
        });
        let node: Json = serde_json::from_str(line).expect("spec line");
        assert_eq!(spec, node, "{}", tool.name());
        if preserves_order() {
            assert_eq!(spec.to_string(), line, "{}", tool.name());
        }
    }
}

#[tokio::test]
async fn outputs_and_urls_match_the_node_tools() {
    for line in include_str!("node-outputs.jsonl").lines() {
        let case: Json = serde_json::from_str(line).expect("case line");
        let name = case["name"].as_str().expect("name");
        let http = FakeHttp::new(router);
        let output = run(Arc::clone(&http), name, case["input"].clone()).await;
        let output = output.unwrap_or_else(|error| panic!("{name}: {error}"));
        assert_eq!(output, case["output"], "{name} {}", case["input"]);
        let urls = http.calls.lock().expect("calls").clone();
        assert_eq!(json!(urls), case["urls"], "{name}");
        if preserves_order() {
            assert_eq!(
                output.to_string(),
                case["output"].to_string(),
                "{name} bytes"
            );
        }
    }
}

#[tokio::test]
async fn weather_history_refuses_today_or_later() {
    let input =
        json!({ "places": ["Paris"], "start_date": "2026-12-01", "end_date": "2026-12-18" });
    let result = run(FakeHttp::new(router), "get_weather_history", input).await;
    assert_eq!(
        result,
        Err(ToolError::Guided(
            "end_date must be before today; use get_weather_forecast for recent and future days."
                .to_owned()
        ))
    );
}

#[tokio::test]
async fn weather_history_explains_the_daily_limit_before_fetching() {
    let input = json!({
        "places": ["Paris"], "start_date": "2025-01-01", "end_date": "2025-04-04", "resolution": "day"
    });
    let http = FakeHttp::new(router);
    let result = run(Arc::clone(&http), "get_weather_history", input).await;
    assert_eq!(
        result,
        Err(ToolError::Guided(
            "Daily resolution requires dates at most 92 days apart (up to 93 daily rows). Use week or month."
                .to_owned()
        ))
    );
    assert_eq!(http.count(), 0);
}

#[tokio::test]
async fn run_rechecks_the_input_patterns() {
    let cases = [
        (
            "get_weather_forecast",
            json!({ "places": ["<script>"] }),
            "places",
        ),
        (
            "get_crypto_prices",
            json!({ "coins": ["Bit coin/../x"] }),
            "coins",
        ),
        (
            "get_world_bank_indicator",
            json!({ "countries": ["LU1"], "indicator": "population" }),
            "countries",
        ),
    ];
    for (name, input, field) in cases {
        let http = FakeHttp::new(router);
        let result = run(Arc::clone(&http), name, input).await;
        assert_eq!(
            result,
            Err(ToolError::Guided(format!(
                "{field} contains an invalid value."
            ))),
            "{name}"
        );
        assert_eq!(http.count(), 0, "{name}");
    }
}

#[tokio::test]
async fn fao_without_rows_for_the_countries_fails() {
    let input = json!({ "series": "cattle_head", "countries": ["XYZ"] });
    let result = run(FakeHttp::new(router), "get_fao_agriculture", input).await;
    assert_eq!(
        result,
        Err(ToolError::Guided(
            "No FAO cattle_head data for XYZ.".to_owned()
        ))
    );
}

#[tokio::test]
async fn series_stay_at_or_below_70_points() {
    let prices: Vec<Json> = (0..200_u64)
        .map(|index| json!([1_700_000_000_000_u64 + index * 86_400_000, 1 + index]))
        .collect();
    let body = json!({ "prices": prices }).to_string();
    let http = FakeHttp::new(move |_| Ok(HttpResponse::new(200, body.clone())));
    let input = json!({ "coins": ["bitcoin"], "days": 200 });
    let out = run(http, "get_crypto_prices", input).await.expect("prices");
    let series = out["series"][0]["price"].as_array().expect("price");
    assert_eq!(series.len(), 70);
    assert_eq!(series.first(), Some(&json!(1)));
    assert_eq!(series.last(), Some(&json!(200)));
}

#[tokio::test]
async fn requests_stay_on_https_allowlisted_hosts() {
    let http = FakeHttp::new(router);
    let input = json!({ "countries": ["LUX"], "indicator": "population" });
    run(Arc::clone(&http), "get_world_bank_indicator", input)
        .await
        .expect("indicator");
    let calls = http.calls.lock().expect("calls").clone();
    assert!(!calls.is_empty());
    assert!(calls.iter().all(|url| url.starts_with("https://")));
}

#[tokio::test]
async fn unexpected_failures_surface_only_safe_messages() {
    let http = FakeHttp::new(|_| Ok(HttpResponse::new(500, SECRET)));
    let input = json!({ "countries": ["LUX"], "indicator": "population" });
    let result = run(http, "get_world_bank_indicator", input).await;
    assert_eq!(
        result,
        Err(ToolError::Guided(
            "api.worldbank.org answered HTTP 500.".to_owned()
        ))
    );
}

#[tokio::test]
async fn schema_failures_are_refused_before_any_request() {
    let http = FakeHttp::new(router);
    let tools = tools_with(Arc::clone(&http));
    let bad_type = [
        ("get_weather_forecast", json!({ "places": "Paris" })),
        (
            "get_crypto_prices",
            json!({ "coins": ["bitcoin"], "currency": "gbp" }),
        ),
        ("get_football", json!({ "matchday": 39 })),
        ("get_world_bank_indicator", json!({ "countries": ["LUX"] })),
    ];
    for (name, input) in bad_type {
        let result = run_tool(
            find(&tools, name).as_ref(),
            input,
            ctx(),
            Duration::from_secs(1),
            &|error| panic!("refused before it ran: {error}"),
        )
        .await;
        assert!(result.is_error, "{name}");
    }
    assert_eq!(http.count(), 0);
}

#[tokio::test]
async fn a_cancelled_turn_stops_the_request() {
    let http = FakeHttp::new(router);
    let context = ctx();
    context.cancel.cancel();
    let tool = find(&tools_with(Arc::clone(&http)), "get_football");
    let result = tool.run(json!({}), context).await;
    assert_eq!(
        result,
        Err(ToolError::Guided(
            "api.openligadb.de request was cancelled.".to_owned()
        ))
    );
    assert_eq!(http.count(), 0);
}

#[tokio::test]
async fn world_bank_clamps_default_start_year_to_1960_and_weather_rejects_rollover_dates() {
    let http = FakeHttp::new(router);
    let input = json!({
        "countries": ["LUX"],
        "indicator": "population",
        "end_year": 1965
    });
    run(Arc::clone(&http), "get_world_bank_indicator", input)
        .await
        .expect("world bank request");
    let calls = http.calls.lock().expect("calls").clone();
    assert_eq!(calls.len(), 1);
    assert!(
        calls[0].ends_with("&date=1960:1965"),
        "expected start_year clamped to 1960, got {}",
        calls[0]
    );

    let weather_http = FakeHttp::new(router);
    let bad = json!({
        "places": ["Paris"],
        "start_date": "2026-02-30",
        "end_date": "2026-03-05"
    });
    let err = run(Arc::clone(&weather_http), "get_weather_history", bad).await;
    assert_eq!(
        err,
        Err(ToolError::Guided(
            "start_date must be a YYYY-MM-DD date.".to_owned()
        ))
    );
    assert_eq!(weather_http.count(), 0);
}

#[tokio::test]
async fn a_qualified_place_is_found_there_or_not_at_all_and_a_missing_condition_is_unknown() {
    let http = FakeHttp::new(|url| {
        let place = |country, code, admin, latitude| {
            json!({ "name": "Place", "country": country, "country_code": code, "admin1": admin,
                "latitude": latitude, "longitude": 1.0 })
        };
        let body = if url.contains("geocoding") {
            json!({ "results": [
                place("United Kingdom", "GB", "England", 1.5),
                place("United States", "US", "California", 2.5),
                place("Canada", "CA", "Ontario", 3.5),
            ] })
        } else {
            json!({ "current": { "weather_code": null }, "daily": {} })
        };
        Ok(HttpResponse::new(200, body.to_string()))
    });
    let forecast = async |place: &str| {
        let input = json!({ "places": [place] });
        run(Arc::clone(&http), "get_weather_forecast", input).await
    };
    // "CA" is the code of Canada before it is the one of California.
    for (place, latitude) in [
        ("Place", "1.5"),
        ("Place, UK", "1.5"),
        ("Place, Canada", "3.5"),
        ("Place, CA", "3.5"),
        ("Place, California", "2.5"),
        ("Place, California, USA", "2.5"),
    ] {
        let answer = forecast(place).await.unwrap();
        assert_eq!(answer["places"][0]["current"]["condition"], Json::Null);
        let asked = http.calls.lock().unwrap().last().unwrap().clone();
        assert!(
            asked.contains(&format!("latitude={latitude}&")),
            "{place}: {asked}"
        );
    }
    for place in ["Place, France", "Place, Ontario, USA"] {
        assert_eq!(
            forecast(place).await,
            Err(ToolError::Guided(format!(
                "No place found for \"{place}\". Found: Place, England, United Kingdom; \
                 Place, California, United States; Place, Ontario, Canada."
            )))
        );
    }
}

/// The cases of the Node test "qualified places are found in recorded geocoder answers".
#[tokio::test]
async fn qualified_places_are_found_in_recorded_answers_and_a_refusal_names_what_was_found() {
    let recorded: Json = serde_json::from_str(fixture!("places.json")).unwrap();
    let states = recorded["states"].as_object().unwrap().clone();
    let mut answers = recorded["answers"].as_object().unwrap().clone();
    let capital = |(index, region): (usize, &Json)| {
        json!({ "name": "Capital", "country": "United States", "country_code": "US",
            "admin1": region, "latitude": index, "longitude": 1 })
    };
    let capitals = states.values().enumerate().map(capital).collect();
    answers.insert("Capital".to_owned(), capitals);
    let http = FakeHttp::new(move |url| {
        let body = match url.split_once("&name=") {
            Some((_, name)) => json!({ "results": answers[&name.replace("%20", " ")] }),
            None => json!({}),
        };
        Ok(HttpResponse::new(200, body.to_string()))
    });
    let forecast = async |place: &str| {
        let input = json!({ "places": [place] });
        run(Arc::clone(&http), "get_weather_forecast", input).await
    };
    let mut found: Vec<(String, f64)> = serde_json::from_value(recorded["found"].clone()).unwrap();
    let codes = states.keys().enumerate();
    found.extend(codes.map(|(index, code)| (format!("Capital, {code}"), index as f64)));
    for (place, latitude) in found {
        let answer = forecast(&place).await;
        assert!(answer.is_ok(), "{place}: {answer:?}");
        let asked = http.calls.lock().unwrap().last().unwrap().clone();
        assert!(
            asked.contains(&format!("latitude={latitude}&")),
            "{place}: {asked}"
        );
    }
    let refused: Vec<(String, String)> =
        serde_json::from_value(recorded["refused"].clone()).unwrap();
    for (place, message) in refused {
        assert_eq!(forecast(&place).await, Err(ToolError::Guided(message)));
    }
}
