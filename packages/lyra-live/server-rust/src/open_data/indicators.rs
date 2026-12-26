//! `get_world_bank_indicator` (World Bank API) and `get_fao_agriculture` (UN FAO statistics
//! served as CSV by Our World in Data).

use serde_json::json;

use super::Net;
use super::fetch::OpenDataError;
use super::shape::{
    MAX_POINTS, child, figure, int, is_country_code, js_number, js_parse_number, js_trim, label,
    num, one_of, pick, record, sample_indices, string_list, utf16_prefix,
};
use crate::types::Json;

/// World Bank indicator names the tool accepts, mapped to indicator codes.
pub const WORLD_BANK_INDICATORS: [(&str, &str); 6] = [
    ("gdp_per_capita_usd", "NY.GDP.PCAP.CD"),
    ("gdp_usd", "NY.GDP.MKTP.CD"),
    ("population", "SP.POP.TOTL"),
    ("inflation_percent", "FP.CPI.TOTL.ZG"),
    ("life_expectancy_years", "SP.DYN.LE00.IN"),
    ("unemployment_percent", "SL.UEM.TOTL.ZS"),
];

/// FAO series names the tool accepts, mapped to Our World in Data chart slugs.
pub const FAO_SERIES: [(&str, &str); 14] = [
    ("cattle_head", "cattle-livestock-count-heads"),
    ("pigs_head", "pig-livestock-count-heads"),
    ("poultry_head", "poultry-livestock-count"),
    ("milk_tonnes", "milk-production-tonnes"),
    ("meat_tonnes", "meat-production-tonnes"),
    ("eggs_thousand_tonnes", "egg-production-thousand-tonnes"),
    ("wheat_tonnes", "wheat-production"),
    ("rice_tonnes", "rice-production"),
    ("maize_tonnes", "maize-production"),
    ("soybean_tonnes", "soybean-production"),
    ("potato_tonnes", "potato-production"),
    ("sugar_cane_tonnes", "sugar-cane-production"),
    ("banana_tonnes", "banana-production"),
    ("cocoa_bean_tonnes", "cocoa-bean-production"),
];

/// The names of a name-to-code table, in order.
pub(crate) fn names(table: &[(&'static str, &'static str)]) -> Vec<&'static str> {
    table.iter().map(|(name, _)| *name).collect()
}

fn code_of(table: &[(&'static str, &'static str)], name: &str) -> &'static str {
    table
        .iter()
        .find(|(key, _)| *key == name)
        .map_or("", |(_, code)| *code)
}

fn countries(value: Option<&Json>) -> Result<Vec<String>, OpenDataError> {
    Ok(string_list(value, "countries", 6, is_country_code)?
        .into_iter()
        .map(|code| code.to_uppercase())
        .collect())
}

/// One country's yearly series, in arrival order.
struct Yearly {
    code: String,
    country: Json,
    years: Vec<Json>,
    values: Vec<Json>,
}

/// Groups World Bank rows (newest first) by country, oldest year first.
pub(crate) fn world_bank_series(body: &Json) -> Vec<Json> {
    let rows = match body {
        Json::Array(parts) => match parts.get(1) {
            Some(Json::Array(rows)) => rows.as_slice(),
            _ => &[],
        },
        _ => &[],
    };
    let mut groups: Vec<Yearly> = Vec::new();
    for row in rows.iter().rev() {
        let row = child(Some(row));
        let code = label(row.get("countryiso3code")).unwrap_or_default();
        let index = match groups.iter().position(|group| group.code == code) {
            Some(index) => index,
            None => {
                let country =
                    label(child(row.get("country")).get("value")).unwrap_or_else(|| code.clone());
                groups.push(Yearly {
                    code: code.clone(),
                    country: Json::String(country),
                    years: Vec::new(),
                    values: Vec::new(),
                });
                groups.len() - 1
            }
        };
        let group = &mut groups[index];
        let year = js_number(row.get("date"));
        group.years.push(if year.is_finite() {
            num(year)
        } else {
            Json::Null
        });
        let value = row
            .get("value")
            .and_then(Json::as_f64)
            .filter(|v| v.is_finite());
        group
            .values
            .push(value.map_or(Json::Null, |v| num(figure(v))));
    }
    groups
        .into_iter()
        .map(|group| json!({ "country": group.country, "years": group.years, "values": group.values }))
        .collect()
}

/// `get_world_bank_indicator`.
pub(crate) async fn world_bank(input: &Json, net: &Net) -> Result<Json, OpenDataError> {
    let args = record(input)?;
    let countries = countries(args.get("countries"))?;
    let indicator = one_of(
        args.get("indicator"),
        "indicator",
        &names(&WORLD_BANK_INDICATORS),
        None,
    )?;
    let this_year = net.year_month().0;
    let end = int(
        args.get("end_year"),
        "end_year",
        1960,
        this_year,
        Some(this_year),
    )?;
    let start = int(
        args.get("start_year"),
        "start_year",
        1960,
        end,
        Some((end - 10).max(1960)),
    )?;
    let url = format!(
        "https://api.worldbank.org/v2/country/{}/indicator/{}?format=json&per_page=1000&date={start}:{end}",
        countries.join(";"),
        code_of(&WORLD_BANK_INDICATORS, indicator),
    );
    let body = net.get_json(&url).await?;
    Ok(
        json!({ "indicator": indicator, "source": "World Bank", "series": world_bank_series(&body) }),
    )
}

/// Splits one CSV line, honouring double-quoted fields.
pub(crate) fn csv_fields(line: &str) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut quoted = false;
    let mut chars = line.chars().peekable();
    while let Some(ch) = chars.next() {
        if quoted {
            if ch == '"' && chars.peek() == Some(&'"') {
                current.push('"');
                chars.next();
            } else if ch == '"' {
                quoted = false;
            } else {
                current.push(ch);
            }
        } else if ch == '"' {
            quoted = true;
        } else if ch == ',' {
            fields.push(std::mem::take(&mut current));
        } else {
            current.push(ch);
        }
    }
    fields.push(current);
    fields
}

/// The requested countries' numeric rows of an Our World in Data CSV, sampled to 70 points each.
pub(crate) fn fao_rows(csv: &str, countries: &[String]) -> Vec<Json> {
    let mut groups: Vec<Yearly> = Vec::new();
    let lines = csv
        .split('\n')
        .map(|line| line.strip_suffix('\r').unwrap_or(line))
        .filter(|line| !line.is_empty())
        .skip(1);
    for line in lines {
        let fields = csv_fields(line);
        let field = |index: usize| fields.get(index).map(String::as_str);
        let (Some(code), Some(value)) = (field(1), field(3)) else {
            continue;
        };
        let trimmed = js_trim(value);
        let numeric = js_parse_number(trimmed);
        let year = field(2).map_or(f64::NAN, js_parse_number);
        if code.is_empty()
            || !countries.iter().any(|wanted| wanted == code)
            || trimmed.is_empty()
            || !numeric.is_finite()
            || !year.is_finite()
        {
            continue;
        }
        let index = match groups.iter().position(|group| group.code == code) {
            Some(index) => index,
            None => {
                let entity = field(0).filter(|e| !e.is_empty()).unwrap_or(code);
                groups.push(Yearly {
                    code: code.to_owned(),
                    country: Json::String(utf16_prefix(entity, 80)),
                    years: Vec::new(),
                    values: Vec::new(),
                });
                groups.len() - 1
            }
        };
        groups[index].years.push(num(year));
        groups[index].values.push(num(figure(numeric)));
    }
    groups
        .into_iter()
        .map(|group| {
            let indices = sample_indices(group.years.len(), MAX_POINTS);
            json!({
                "country": group.country,
                "years": pick(&group.years, &indices),
                "values": pick(&group.values, &indices),
            })
        })
        .collect()
}

/// `get_fao_agriculture`.
pub(crate) async fn fao(input: &Json, net: &Net) -> Result<Json, OpenDataError> {
    let args = record(input)?;
    let series = one_of(args.get("series"), "series", &names(&FAO_SERIES), None)?;
    let countries = countries(args.get("countries"))?;
    let this_year = net.year_month().0;
    let end = int(
        args.get("end_year"),
        "end_year",
        1961,
        this_year,
        Some(this_year),
    )?;
    let start = int(
        args.get("start_year"),
        "start_year",
        1961,
        end,
        Some((end - 15).max(1961)),
    )?;
    let url = format!(
        "https://ourworldindata.org/grapher/{}.csv?csvType=filtered&useColumnShortNames=true&tab=chart&country=~{}&time={start}..{end}",
        code_of(&FAO_SERIES, series),
        countries.join("~"),
    );
    let csv = net.get_text(&url, "text/csv, text/plain", 500_000).await?;
    let data = fao_rows(&csv, &countries);
    if data.is_empty() {
        return Err(OpenDataError::new(format!(
            "No FAO {series} data for {}.",
            countries.join(", ")
        )));
    }
    let unit = if series.ends_with("_head") {
        "animals (head)"
    } else if series.ends_with("thousand_tonnes") {
        "thousand tonnes"
    } else {
        "tonnes"
    };
    Ok(json!({
        "series": series,
        "unit": unit,
        "source": "UN FAO (FAOSTAT), via Our World in Data",
        "data": data,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn world_bank_rows_become_ascending_rounded_series() {
        let body: Json = serde_json::from_str(include_str!(
            "../../../test/fixtures/open-data/worldbank.json"
        ))
        .expect("fixture");
        let series = world_bank_series(&body);
        assert_eq!(
            series,
            vec![
                json!({ "country": "France", "years": [2024], "values": [44.46] }),
                json!({ "country": "Luxembourg", "years": [2023, 2024], "values": [128_001, 135_000] }),
            ]
        );
        assert!(world_bank_series(&json!({ "message": "x" })).is_empty());
    }

    #[test]
    fn fao_csv_keeps_requested_countries_and_numbers_only() {
        let csv = include_str!("../../../test/fixtures/open-data/owid.csv");
        let wanted = ["CHN".to_owned(), "NLD".to_owned()];
        let rows = fao_rows(csv, &wanted);
        assert_eq!(
            rows,
            vec![
                json!({ "country": "China", "years": [2022, 2023], "values": [60_000_000, 61_000_000] }),
                json!({ "country": "Netherlands", "years": [2023], "values": [3_500_000] }),
            ]
        );
        assert!(fao_rows(csv, &["XYZ".to_owned()]).is_empty());
        let quirky = "h\r\n\"Côte d'Ivoire, Rep\",CIV,2020,12.346\r\nX,CIV,2021,\nX,CIV,2022,   \nX,CIV,abc,5\n,LUX,2023,42.5\n";
        assert_eq!(
            fao_rows(quirky, &["CIV".to_owned(), "LUX".to_owned()]),
            vec![
                json!({ "country": "Côte d'Ivoire, Rep", "years": [2020], "values": [12.35] }),
                json!({ "country": "LUX", "years": [2023], "values": [42.5] }),
            ]
        );
    }

    #[test]
    fn csv_fields_honour_quotes() {
        assert_eq!(csv_fields(r#"a,"b,""c""",d"#), vec!["a", "b,\"c\"", "d"]);
        assert_eq!(csv_fields(""), vec![""]);
    }
}
