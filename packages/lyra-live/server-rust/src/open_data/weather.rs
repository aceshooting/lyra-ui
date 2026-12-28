//! `get_weather_forecast` and `get_weather_history`: Open-Meteo geocoding, forecast and archive,
//! rounded to one decimal and downsampled or aggregated by week or month.

use std::time::Duration;

use futures::future::try_join_all;
use serde_json::{Map, json};

use super::Net;
use super::fetch::OpenDataError;
use super::shape::{
    child, date_arg, elements, encode_uri_component, finite, int, is_place, is_valid_calendar_date,
    iso_day, js_number_text, js_trim, label, one_of, opt_num, parse_day, pick, record, round,
    round_to, sample_indices, string_list,
};
use crate::types::Json;

const DAILY: &str = "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max";

/// The WMO weather interpretation codes Open-Meteo reports, as short words.
fn wmo(code: f64) -> Option<&'static str> {
    let words = match code {
        0.0 => "clear",
        1.0 => "mainly clear",
        2.0 => "partly cloudy",
        3.0 => "overcast",
        45.0 | 48.0 => "fog",
        51.0 | 53.0 | 55.0 => "drizzle",
        61.0 => "light rain",
        63.0 => "rain",
        65.0 => "heavy rain",
        66.0 | 67.0 => "freezing rain",
        71.0 => "light snow",
        73.0 => "snow",
        75.0 => "heavy snow",
        77.0 => "snow grains",
        80.0 | 81.0 => "showers",
        82.0 => "heavy showers",
        85.0 | 86.0 => "snow showers",
        95.0 | 96.0 | 99.0 => "thunderstorm",
        _ => return None,
    };
    Some(words)
}

fn units() -> Json {
    json!({ "temperature": "°C", "precipitation": "mm", "wind": "km/h" })
}

/// A geocoded place.
struct Place {
    name: String,
    latitude: f64,
    longitude: f64,
}

/// Common, former and easily confused country names, with the country code in upper case, which
/// matches nothing but a country: "SD" is Sudan here, and "sd" from a question also South Dakota. The
/// Node server has the same two tables.
const COUNTRY_NAMES: &[(&str, &str)] = &[
    ("uk", "GB"),
    ("great britain", "GB"),
    ("usa", "US"),
    ("united states of america", "US"),
    ("uae", "AE"),
    ("holland", "NL"),
    ("turkey", "TR"),
    ("czech republic", "CZ"),
    ("burma", "MM"),
    ("swaziland", "SZ"),
    ("cape verde", "CV"),
    ("cote d'ivoire", "CI"),
    ("côte d'ivoire", "CI"),
    ("republic of the congo", "CG"),
    ("republic of congo", "CG"),
    ("democratic republic of the congo", "CD"),
    ("republic of korea", "KR"),
    ("republic of ireland", "IE"),
    ("republic of the sudan", "SD"),
    ("republic of sudan", "SD"),
    ("republic of georgia", "GE"),
];
const US_STATES: &str = "al alabama,ak alaska,az arizona,ar arkansas,ca california,co colorado,\
    ct connecticut,de delaware,dc district of columbia,fl florida,ga georgia,hi hawaii,id idaho,\
    il illinois,in indiana,ia iowa,ks kansas,ky kentucky,la louisiana,me maine,md maryland,\
    ma massachusetts,mi michigan,mn minnesota,ms mississippi,mo missouri,mt montana,ne nebraska,\
    nv nevada,nh new hampshire,nj new jersey,nm new mexico,ny new york,nc north carolina,\
    nd north dakota,oh ohio,ok oklahoma,or oregon,pa pennsylvania,ri rhode island,\
    sc south carolina,sd south dakota,tn tennessee,tx texas,ut utah,vt vermont,va virginia,\
    wa washington,wv west virginia,wi wisconsin,wy wyoming";

/// A region name in lower case, without dots and a leading "the".
fn region_name(name: &str) -> String {
    let name = name.to_lowercase().replace('.', "");
    name.strip_prefix("the ").unwrap_or(&name).to_owned()
}

/// The same without a leading "republic of" too.
fn plain_region(name: &str) -> String {
    let name = region_name(name);
    name.strip_prefix("republic of ")
        .map_or(name.as_str(), |rest| {
            rest.strip_prefix("the ").unwrap_or(rest)
        })
        .to_owned()
}

/// The country code of a listed name, or the plain name. The full name goes first: the Republic of
/// the Congo is not the other Congo.
fn qualifier_of(part: &str) -> String {
    let plain = plain_region(part);
    [region_name(part).as_str(), &plain]
        .iter()
        .find_map(|name| COUNTRY_NAMES.iter().find(|(listed, _)| listed == name))
        .map_or_else(|| plain.clone(), |(_, code)| (*code).to_owned())
}

/// Whether `field` has `words` as whole words. "New Mexico" is not in Mexico, nor "West Virginia"
/// in Virginia.
fn has_words(field: &str, words: &str) -> bool {
    format!(" {field} ")
        .split_once(&format!(" {words} "))
        .is_some_and(|(before, _)| {
            ![" new", " west", " equatorial"]
                .iter()
                .any(|other| before.ends_with(other))
        })
}

/// Whether `place` lies in the region `qualifier`: by its full name or country code, then also by a
/// US state code, then also by whole words.
fn lies_in(place: &Map<String, Json>, qualifier: &str, step: u8) -> bool {
    let field = |key: &str| plain_region(place.get(key).and_then(Json::as_str).unwrap_or(""));
    let (country, code, region) = (field("country"), field("country_code"), field("admin1"));
    if [country.as_str(), &code, &region, &code.to_uppercase()].contains(&qualifier) {
        return true;
    }
    if step > 0
        && code == "us"
        && US_STATES
            .split(',')
            .any(|state| state.split_once(' ') == Some((qualifier, region.as_str())))
    {
        return true;
    }
    // Two letters are a code, never a word such as the "de" of a region name.
    step > 1
        && qualifier.encode_utf16().count() > 2
        && (has_words(&country, qualifier) || has_words(&region, qualifier))
}

fn place_name(place: &Map<String, Json>, keys: &[&str]) -> String {
    keys.iter()
        .filter_map(|key| label(place.get(*key)))
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(", ")
}

async fn geocode(query: &str, net: &Net) -> Result<Place, OpenDataError> {
    let parts: Vec<&str> = query
        .split(',')
        .map(js_trim)
        .filter(|part| !part.is_empty())
        .collect();
    let name = parts.first().copied().unwrap_or(query);
    let qualifiers: Vec<String> = parts
        .iter()
        .skip(1)
        .map(|part| qualifier_of(part))
        .collect();
    let url = format!(
        "https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&name={}",
        encode_uri_component(name)
    );
    let body = net.get_json(&url).await?;
    let results = elements(child(Some(&body)).get("results"));
    // Every qualifier has to fit; without one the first place counts.
    let found = (0..3).find_map(|step| {
        results
            .iter()
            .map(|result| child(Some(result)))
            .find(|place| {
                qualifiers
                    .iter()
                    .all(|qualifier| lies_in(place, qualifier, step))
            })
    });
    let coordinate = |key: &str| {
        found
            .and_then(|place| place.get(key))
            .and_then(Json::as_f64)
    };
    let (Some(place), Some(latitude), Some(longitude)) =
        (found, coordinate("latitude"), coordinate("longitude"))
    else {
        let mut names: Vec<String> = Vec::new();
        if found.is_none() {
            for result in results {
                let name = place_name(child(Some(result)), &["name", "admin1", "country"]);
                if !name.is_empty() && !names.contains(&name) && names.len() < 5 {
                    names.push(name);
                }
            }
        }
        let hint = if names.is_empty() {
            String::new()
        } else {
            format!(" Found: {}.", names.join("; "))
        };
        return Err(OpenDataError::new(format!(
            "No place found for \"{query}\".{hint}"
        )));
    };
    let named = place_name(place, &["name", "country"]);
    Ok(Place {
        name: if named.is_empty() {
            query.to_owned()
        } else {
            named
        },
        latitude,
        longitude,
    })
}

/// The daily columns, downsampled to `max_points` and rounded to one decimal.
pub(crate) fn daily_series(daily: &Map<String, Json>, max_points: usize) -> Json {
    let time: Vec<Json> = elements(daily.get("time"))
        .iter()
        .map(|day| label(Some(day)).map_or(Json::Null, Json::String))
        .collect();
    let indices = sample_indices(time.len(), max_points);
    let series = |key: &str| -> Json {
        match daily.get(key) {
            Some(Json::Array(values)) => indices
                .iter()
                .map(|&index| opt_num(round(values.get(index), 1)))
                .collect(),
            _ => Json::Array(Vec::new()),
        }
    };
    json!({
        "date": pick(&time, &indices),
        "tmax": series("temperature_2m_max"),
        "tmin": series("temperature_2m_min"),
        "precip": series("precipitation_sum"),
        "windMax": series("wind_speed_10m_max"),
    })
}

/// Aggregates daily rows into Monday-start weeks or calendar months, skipping invalid dates
/// while preserving each valid row's original column index (matching Node's `aggregateDaily`).
pub(crate) fn aggregate_daily(
    daily: &Map<String, Json>,
    by_week: bool,
) -> Result<Json, OpenDataError> {
    let mut groups: Vec<(String, Vec<usize>)> = Vec::new();
    for (index, entry) in elements(daily.get("time")).iter().enumerate() {
        let Some(day) = entry.as_str().filter(|d| is_valid_calendar_date(d)) else {
            continue;
        };
        let key = if by_week {
            let days =
                parse_day(day).ok_or_else(|| OpenDataError::new("The data source failed."))?;
            let weekday = (days + 4).rem_euclid(7);
            iso_day(days - (weekday + 6) % 7)
        } else {
            day[..7].to_owned()
        };
        match groups.iter_mut().find(|(existing, _)| *existing == key) {
            Some((_, indices)) => indices.push(index),
            None => groups.push((key, vec![index])),
        }
    }
    let column = |key: &str| elements(daily.get(key));
    let values = |source: &[Json], indices: &[usize]| -> Vec<f64> {
        indices
            .iter()
            .filter_map(|&index| finite(source.get(index)))
            .collect()
    };
    let mean = |list: Vec<f64>| -> Json {
        if list.is_empty() {
            Json::Null
        } else {
            opt_num(Some(round_to(
                list.iter().sum::<f64>() / list.len() as f64,
                1,
            )))
        }
    };
    let total = |list: Vec<f64>| -> Json {
        if list.is_empty() {
            Json::Null
        } else {
            opt_num(Some(round_to(list.iter().sum::<f64>(), 1)))
        }
    };
    let highest = |list: Vec<f64>| -> Json {
        list.into_iter()
            .reduce(f64::max)
            .map_or(Json::Null, |max| opt_num(Some(round_to(max, 1))))
    };
    let per_group = |key: &str, reduce: &dyn Fn(Vec<f64>) -> Json| -> Json {
        groups
            .iter()
            .map(|(_, indices)| reduce(values(column(key), indices)))
            .collect()
    };
    let mut out = Map::new();
    let keys: Vec<Json> = groups
        .iter()
        .map(|(key, _)| Json::String(key.clone()))
        .collect();
    out.insert(
        (if by_week { "week" } else { "month" }).to_owned(),
        Json::Array(keys),
    );
    out.insert(
        "tmaxMean".to_owned(),
        per_group("temperature_2m_max", &mean),
    );
    out.insert(
        "tminMean".to_owned(),
        per_group("temperature_2m_min", &mean),
    );
    out.insert(
        "precipTotal".to_owned(),
        per_group("precipitation_sum", &total),
    );
    out.insert(
        "windMax".to_owned(),
        per_group("wind_speed_10m_max", &highest),
    );
    out.insert(
        "days".to_owned(),
        groups
            .iter()
            .map(|(_, indices)| Json::from(indices.len()))
            .collect(),
    );
    Ok(Json::Object(out))
}

/// `get_weather_forecast`.
pub(crate) async fn forecast(input: &Json, net: &Net) -> Result<Json, OpenDataError> {
    let args = record(input)?;
    let places = string_list(args.get("places"), "places", 4, is_place)?;
    let days = int(args.get("days"), "days", 1, 16, Some(7))?;
    let past_days = int(args.get("past_days"), "past_days", 0, 31, Some(0))?;
    let results = try_join_all(places.iter().map(|query| async move {
        let place = geocode(query, net).await?;
        let url = format!(
            "https://api.open-meteo.com/v1/forecast?latitude={}&longitude={}&daily={DAILY}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto&forecast_days={days}&past_days={past_days}",
            js_number_text(place.latitude),
            js_number_text(place.longitude),
        );
        let body = net.get_json(&url).await?;
        let body = child(Some(&body));
        let current = child(body.get("current"));
        Ok::<_, OpenDataError>(json!({
            "place": place.name,
            "current": {
                "temperature": opt_num(round(current.get("temperature_2m"), 1)),
                "wind": opt_num(round(current.get("wind_speed_10m"), 1)),
                "condition": current.get("weather_code").and_then(Json::as_f64).and_then(wmo),
            },
            "daily": daily_series(child(body.get("daily")), 47),
        }))
    }))
    .await?;
    Ok(json!({ "units": units(), "places": results }))
}

/// `get_weather_history`.
pub(crate) async fn history(input: &Json, net: &Net) -> Result<Json, OpenDataError> {
    let args = record(input)?;
    let places = string_list(args.get("places"), "places", 4, is_place)?;
    let start = date_arg(args.get("start_date"), "start_date")?;
    let end = date_arg(args.get("end_date"), "end_date")?;
    let span = match (parse_day(start), parse_day(end)) {
        (Some(start), Some(end)) => end - start,
        _ => return Err(OpenDataError::new("start_date must be a YYYY-MM-DD date.")),
    };
    if !(0..=3660).contains(&span) {
        return Err(OpenDataError::new(
            "The date range must be ascending and at most ten years.",
        ));
    }
    let today = net.today();
    if end >= today.as_str() {
        return Err(OpenDataError::new(
            "end_date must be before today; use get_weather_forecast for recent and future days.",
        ));
    }
    let default = if span > 92 { "month" } else { "day" };
    let resolution = one_of(
        args.get("resolution"),
        "resolution",
        &["day", "week", "month"],
        Some(default),
    )?;
    if resolution == "day" && span > 92 {
        return Err(OpenDataError::new(
            "Daily resolution requires dates at most 92 days apart (up to 93 daily rows). Use week or month.",
        ));
    }
    if resolution == "week" && span > 731 {
        return Err(OpenDataError::new(
            "Weekly resolution covers at most two years; use month.",
        ));
    }
    let key_name = match resolution {
        "day" => "daily",
        "week" => "weekly",
        _ => "monthly",
    };
    let timeout = net.fetch.timeout.max(Duration::from_millis(15_000));
    let results = try_join_all(places.iter().map(|query| async move {
        let place = geocode(query, net).await?;
        let url = format!(
            "https://archive-api.open-meteo.com/v1/archive?latitude={}&longitude={}&start_date={start}&end_date={end}&daily={DAILY}&timezone=auto",
            js_number_text(place.latitude),
            js_number_text(place.longitude),
        );
        let body = net.get_json_with(&url, 4_000_000, timeout).await?;
        let daily = child(child(Some(&body)).get("daily"));
        let series = match resolution {
            "day" => daily_series(daily, 93),
            other => aggregate_daily(daily, other == "week")?,
        };
        let mut entry = Map::new();
        entry.insert("place".to_owned(), Json::String(place.name));
        entry.insert(key_name.to_owned(), series);
        Ok::<_, OpenDataError>(Json::Object(entry))
    }))
    .await?;
    Ok(json!({ "units": units(), "resolution": resolution, "places": results }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aggregates_months_and_monday_weeks() {
        let body: Json = serde_json::from_str(include_str!(
            "../../../test/fixtures/open-data/archive.json"
        ))
        .expect("fixture");
        let daily = child(child(Some(&body)).get("daily"));
        let month = aggregate_daily(daily, false).expect("months");
        assert_eq!(month["month"], json!(["2026-01", "2026-02"]));
        assert_eq!(month["tmaxMean"], json!([10, 6]));
        assert_eq!(month["precipTotal"], json!([3, 3]));
        assert_eq!(month["windMax"], json!([30, 5]));
        assert_eq!(month["days"], json!([3, 1]));
        let week = aggregate_daily(daily, true).expect("weeks");
        assert_eq!(
            week["week"],
            json!(["2025-12-29", "2026-01-05", "2026-01-26"])
        );
    }

    #[test]
    fn skips_invalid_and_rollover_dates_without_shifting_columns() {
        let daily = json!({
            "time": [null, "2026-02-30", "2026-13-01", "2026-03-02"],
            "temperature_2m_max": [99.0, 88.0, 77.0, 12.5],
            "temperature_2m_min": [90.0, 80.0, 70.0, 4.0],
            "precipitation_sum": [50.0, 40.0, 30.0, 1.5],
            "wind_speed_10m_max": [100.0, 90.0, 80.0, 20.0],
        });
        let month = aggregate_daily(child(Some(&daily)), false).expect("months");
        assert_eq!(month["month"], json!(["2026-03"]));
        assert_eq!(month["tmaxMean"], json!([12.5]));
        assert_eq!(month["tminMean"], json!([4]));
        assert_eq!(month["precipTotal"], json!([1.5]));
        assert_eq!(month["windMax"], json!([20]));
        assert_eq!(month["days"], json!([1]));

        let week = aggregate_daily(child(Some(&daily)), true).expect("weeks");
        assert_eq!(week["week"], json!(["2026-03-02"]));
        assert_eq!(week["tmaxMean"], json!([12.5]));
        assert_eq!(week["days"], json!([1]));
    }

    #[test]
    fn daily_series_rounds_and_tolerates_short_columns() {
        let daily = json!({
            "time": ["2026-12-18", "2026-12-19"],
            "temperature_2m_max": [10.04, 11.56],
            "temperature_2m_min": [1],
        });
        let series = daily_series(child(Some(&daily)), 47);
        assert_eq!(
            series,
            json!({
                "date": ["2026-12-18", "2026-12-19"],
                "tmax": [10, 11.6],
                "tmin": [1, null],
                "precip": [],
                "windMax": [],
            })
        );
    }

    #[test]
    fn weather_codes_map_to_words() {
        assert_eq!(wmo(3.0), Some("overcast"));
        assert_eq!(wmo(f64::NAN), None);
        assert_eq!(wmo(4.0), None);
    }
}
