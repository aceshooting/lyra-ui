//! `get_crypto_prices` (CoinGecko) and `get_football` (OpenLigaDB).

use futures::future::try_join_all;
use serde_json::{Map, json};

use super::Net;
use super::fetch::OpenDataError;
use super::shape::{
    MAX_POINTS, change_percent, child, elements, int, is_coin_id, iso_date, js_number_text, label,
    one_of, opt_num, pick, price, record, sample_indices, string_list, truthy,
};
use crate::types::Json;

/// One point per date, in first-seen date order, keeping each date's last price. A point needs
/// a finite timestamp inside the JavaScript date range and a finite price.
pub(crate) fn daily_points(prices: &[Json]) -> Vec<(String, f64, f64)> {
    let mut points: Vec<(String, f64, f64)> = Vec::new();
    for point in prices {
        let Some(pair) = point.as_array() else {
            continue;
        };
        let (Some(stamp), Some(value)) = (
            pair.first().and_then(Json::as_f64),
            pair.get(1).and_then(Json::as_f64),
        ) else {
            continue;
        };
        if !stamp.is_finite() || !value.is_finite() || stamp.abs() >= 8.64e15 {
            continue;
        }
        let Some(date) = iso_date(stamp) else {
            continue;
        };
        match points.iter_mut().find(|(existing, _, _)| *existing == date) {
            Some(slot) => *slot = (date, stamp, value),
            None => points.push((date, stamp, value)),
        }
    }
    points
}

/// `get_crypto_prices`.
pub(crate) async fn crypto(input: &Json, net: &Net) -> Result<Json, OpenDataError> {
    let args = record(input)?;
    let coins = string_list(args.get("coins"), "coins", 4, is_coin_id)?;
    let days = int(args.get("days"), "days", 1, 365, Some(30))?;
    let currency = one_of(
        args.get("currency"),
        "currency",
        &["usd", "eur"],
        Some("usd"),
    )?;
    let series = try_join_all(coins.iter().map(|coin| async move {
        let url = format!(
            "https://api.coingecko.com/api/v3/coins/{coin}/market_chart?vs_currency={currency}&days={days}&interval=daily"
        );
        let body = net.get_json(&url).await?;
        // The last point is the live price and can share a date with the day before; keep one per date.
        let points = daily_points(elements(child(Some(&body)).get("prices")));
        if points.is_empty() {
            return Err(OpenDataError::new(format!("No prices for {coin}.")));
        }
        let indices = sample_indices(points.len(), MAX_POINTS);
        let values: Vec<f64> = points.iter().map(|(_, _, value)| *value).collect();
        let high = values.iter().copied().reduce(f64::max);
        let low = values.iter().copied().reduce(f64::min);
        let dates: Vec<Json> = pick(&points, &indices)
            .into_iter()
            .map(|(date, _, _)| Json::String(date))
            .collect();
        let sampled: Vec<Json> = pick(&values, &indices)
            .into_iter()
            .map(|value| opt_num(price(Some(value))))
            .collect();
        Ok(json!({
            "coin": coin,
            "currency": currency.to_uppercase(),
            "last": opt_num(price(values.last().copied())),
            "changePercent": opt_num(change_percent(values.first().copied(), values.last().copied())),
            "high": opt_num(price(high)),
            "low": opt_num(price(low)),
            "dates": dates,
            "price": sampled,
        }))
    }))
    .await?;
    Ok(json!({ "days": days, "series": series }))
}

const LEAGUES: [&str; 3] = ["bl1", "bl2", "bl3"];

fn league_name(league: &str) -> &'static str {
    match league {
        "bl1" => "Bundesliga",
        "bl2" => "2. Bundesliga",
        _ => "3. Liga",
    }
}

/// A finite number or `null`, and its template-literal text (`null` when absent).
fn number(value: Option<&Json>) -> (Json, String) {
    match value.and_then(Json::as_f64).filter(|n| n.is_finite()) {
        Some(n) => (opt_num(Some(n)), js_number_text(n)),
        None => (Json::Null, "null".to_owned()),
    }
}

fn score(first: Option<&Json>, second: Option<&Json>) -> String {
    format!("{}:{}", number(first).1, number(second).1)
}

/// The table rows, at most 20.
pub(crate) fn table_rows(table: &[Json]) -> Vec<Json> {
    table
        .iter()
        .take(20)
        .enumerate()
        .map(|(index, row)| {
            let row = child(Some(row));
            let field = |key: &str| number(row.get(key)).0;
            json!({
                "rank": index + 1,
                "team": label(row.get("teamName")),
                "played": field("matches"),
                "won": field("won"),
                "draw": field("draw"),
                "lost": field("lost"),
                "goals": score(row.get("goals"), row.get("opponentGoals")),
                "goalDiff": field("goalDiff"),
                "points": field("points"),
            })
        })
        .collect()
}

/// The matchday's fixtures, at most 20; the score is the final result, else the latest one.
pub(crate) fn match_rows(matches: &[Json]) -> Vec<Json> {
    matches
        .iter()
        .take(20)
        .map(|entry| {
            let entry = child(Some(entry));
            let results = elements(entry.get("matchResults"));
            let last = results
                .iter()
                .find(|result| {
                    child(Some(*result))
                        .get("resultTypeID")
                        .and_then(Json::as_f64)
                        == Some(2.0)
                })
                .or_else(|| results.last());
            let final_score = truthy(last).then(|| {
                let fields = child(last);
                score(fields.get("pointsTeam1"), fields.get("pointsTeam2"))
            });
            json!({
                "kickoffUtc": label(entry.get("matchDateTimeUTC")),
                "home": label(child(entry.get("team1")).get("teamName")),
                "away": label(child(entry.get("team2")).get("teamName")),
                "finished": entry.get("matchIsFinished") == Some(&Json::Bool(true)),
                "score": final_score,
            })
        })
        .collect()
}

/// `get_football`.
pub(crate) async fn football(input: &Json, net: &Net) -> Result<Json, OpenDataError> {
    let args = record(input)?;
    let league = one_of(args.get("league"), "league", &LEAGUES, Some("bl1"))?;
    let include = one_of(
        args.get("include"),
        "include",
        &["table", "matches", "both"],
        Some("both"),
    )?;
    let (year, month) = net.year_month();
    let default_season = if month >= 7 { year } else { year - 1 };
    let season = int(
        args.get("season"),
        "season",
        2005,
        default_season,
        Some(default_season),
    )?;
    let next = (season + 1).to_string();
    let mut result = Map::new();
    result.insert("league".to_owned(), json!(league_name(league)));
    result.insert(
        "season".to_owned(),
        json!(format!("{season}/{}", next.get(2..).unwrap_or_default())),
    );
    if include != "matches" {
        let table = net
            .get_json(&format!(
                "https://api.openligadb.de/getbltable/{league}/{season}"
            ))
            .await?;
        let Json::Array(table) = table else {
            return Err(OpenDataError::new("OpenLigaDB sent no table."));
        };
        result.insert("table".to_owned(), Json::Array(table_rows(&table)));
    }
    if include != "table" {
        let matchday = match args.get("matchday") {
            Some(value) => int(Some(value), "matchday", 1, 38, None)?,
            None => {
                let current = net
                    .get_json(&format!(
                        "https://api.openligadb.de/getcurrentgroup/{league}"
                    ))
                    .await?;
                int(
                    child(Some(&current)).get("groupOrderID"),
                    "current matchday",
                    1,
                    38,
                    None,
                )?
            }
        };
        let matches = net
            .get_json(&format!(
                "https://api.openligadb.de/getmatchdata/{league}/{season}/{matchday}"
            ))
            .await?;
        let Json::Array(matches) = matches else {
            return Err(OpenDataError::new("OpenLigaDB sent no matches."));
        };
        result.insert("matchday".to_owned(), json!(matchday));
        result.insert("matches".to_owned(), Json::Array(match_rows(&matches)));
    }
    Ok(Json::Object(result))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_one_point_per_date() {
        let body: Json = serde_json::from_str(include_str!(
            "../../../test/fixtures/open-data/coingecko.json"
        ))
        .expect("fixture");
        let points = daily_points(elements(body.get("prices")));
        let values: Vec<f64> = points.iter().map(|(_, _, value)| *value).collect();
        assert_eq!(values, vec![100.123, 120.75]);
        let junk = json!([[1, "x"], "y", [f64::MAX, 1], [9e15, 1], [0, 2]]);
        assert_eq!(daily_points(elements(Some(&junk))).len(), 1);
    }

    #[test]
    fn shapes_table_and_match_rows() {
        let table: Json = serde_json::from_str(include_str!(
            "../../../test/fixtures/open-data/openliga-table.json"
        ))
        .expect("fixture");
        let rows = table_rows(elements(Some(&table)));
        assert_eq!(rows[0]["team"], json!("Bayern"));
        assert_eq!(rows[0]["goals"], json!("45:9"));
        assert_eq!(rows[1]["rank"], json!(2));
        let matches: Json = serde_json::from_str(include_str!(
            "../../../test/fixtures/open-data/openliga-matches.json"
        ))
        .expect("fixture");
        let rows = match_rows(elements(Some(&matches)));
        assert_eq!(rows[0]["score"], json!("3:1"));
        assert_eq!(rows[0]["finished"], json!(true));
        let partial = json!([{ "matchResults": [{ "pointsTeam1": 1 }] }, { "matchResults": [] }]);
        let rows = match_rows(elements(Some(&partial)));
        assert_eq!(rows[0]["score"], json!("1:null"));
        assert_eq!(rows[1]["score"], Json::Null);
        assert_eq!(rows[1]["home"], Json::Null);
    }
}
