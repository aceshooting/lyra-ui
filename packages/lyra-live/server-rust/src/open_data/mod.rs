//! Keyless open-data example tools: weather (Open-Meteo), World Bank indicators, FAO agriculture
//! (via Our World in Data), cryptocurrency prices (CoinGecko) and German football (OpenLigaDB).
//!
//! Results are trimmed and rounded, and prices and agriculture downsampled to at most 70 points per
//! series, so only the numbers a dashboard needs reach the model. Responses are untrusted data; text
//! from them is length-capped. Each string input declares its bounded `pattern` in the tool schema,
//! and `run` checks the same patterns again. Names, descriptions, schemas, outputs and error texts
//! match the Node `openDataTools()`.

pub mod fetch;
mod indicators;
mod markets;
mod shape;
mod specs;
#[cfg(test)]
mod tests;
mod weather;

use std::fmt;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use self::fetch::{FetchOptions, HttpGet, OpenDataError, safe_json_fetch, safe_text_fetch};
pub use self::indicators::{FAO_SERIES, WORLD_BANK_INDICATORS};
use crate::connector::BoxFuture;
use crate::tool::{Tool, ToolContext, ToolError, ToolOutput};
use crate::types::Json;

/// Hosts the open-data tools may contact.
pub const OPEN_DATA_HOSTS: &[&str] = &[
    "geocoding-api.open-meteo.com",
    "api.open-meteo.com",
    "archive-api.open-meteo.com",
    "api.coingecko.com",
    "api.openligadb.de",
    "api.worldbank.org",
    "ourworldindata.org",
];

const DEFAULT_TIMEOUT: Duration = Duration::from_millis(10_000);
const DEFAULT_MAX_BYTES: u64 = 1_000_000;

/// A clock for default date ranges.
pub type Clock = Arc<dyn Fn() -> SystemTime + Send + Sync>;

/// Options for [`open_data_tools`].
#[derive(Clone, Default)]
pub struct OpenDataOptions {
    /// The transport; `None` uses the shared `reqwest` client.
    pub http: Option<Arc<dyn HttpGet>>,
    /// Per-attempt timeout; `None` or zero uses 10 s.
    pub timeout: Option<Duration>,
    /// The clock behind default date ranges; `None` uses the system clock.
    pub now: Option<Clock>,
}

impl fmt::Debug for OpenDataOptions {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("OpenDataOptions")
            .field("http", &self.http)
            .field("timeout", &self.timeout)
            .field("now", &self.now.as_ref().map(|_| "custom"))
            .finish()
    }
}

/// Milliseconds since the Unix epoch, negative before it.
fn epoch_ms(time: SystemTime) -> f64 {
    match time.duration_since(UNIX_EPOCH) {
        Ok(after) => after.as_millis() as f64,
        Err(before) => -(before.duration().as_millis() as f64),
    }
}

/// What one tool run may use: the guarded fetch and the clock reading taken at its start.
pub(crate) struct Net {
    fetch: FetchOptions,
    now_ms: f64,
}

impl Net {
    async fn get_json(&self, url: &str) -> Result<Json, OpenDataError> {
        safe_json_fetch(url, &self.fetch).await
    }

    async fn get_json_with(
        &self,
        url: &str,
        max_bytes: u64,
        timeout: Duration,
    ) -> Result<Json, OpenDataError> {
        let options = FetchOptions {
            max_bytes,
            timeout,
            ..self.fetch.clone()
        };
        safe_json_fetch(url, &options).await
    }

    async fn get_text(
        &self,
        url: &str,
        accept: &str,
        max_bytes: u64,
    ) -> Result<String, OpenDataError> {
        let options = FetchOptions {
            max_bytes,
            ..self.fetch.clone()
        };
        safe_text_fetch(url, accept, &options).await
    }

    /// Today's UTC date as `YYYY-MM-DD`.
    fn today(&self) -> String {
        shape::iso_date(self.now_ms).unwrap_or_default()
    }

    /// The current UTC year and month (1 to 12).
    fn year_month(&self) -> (i64, i64) {
        let day = shape::day_of(self.now_ms).unwrap_or_default();
        let (year, month, _) = shape::civil_from_days(day);
        (year, month)
    }
}

type Run = for<'a> fn(&'a Json, &'a Net) -> BoxFuture<'a, Result<Json, OpenDataError>>;

/// One open-data tool.
struct OpenDataTool {
    spec: specs::Spec,
    run: Run,
    http: Option<Arc<dyn HttpGet>>,
    timeout: Duration,
    now: Option<Clock>,
}

impl fmt::Debug for OpenDataTool {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("OpenDataTool")
            .field("name", &self.spec.name)
            .field("timeout", &self.timeout)
            .finish_non_exhaustive()
    }
}

impl Tool for OpenDataTool {
    fn name(&self) -> &str {
        self.spec.name
    }

    fn description(&self) -> &str {
        self.spec.description
    }

    fn input_schema(&self) -> &Json {
        &self.spec.input_schema
    }

    fn run<'a>(
        &'a self,
        input: Json,
        ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>> {
        Box::pin(async move {
            let now = self
                .now
                .as_ref()
                .map_or_else(SystemTime::now, |clock| clock());
            let net = Net {
                fetch: FetchOptions {
                    allowed_hosts: OPEN_DATA_HOSTS,
                    max_bytes: DEFAULT_MAX_BYTES,
                    timeout: self.timeout,
                    cancel: ctx.cancel,
                    http: self.http.clone(),
                },
                now_ms: epoch_ms(now),
            };
            (self.run)(&input, &net)
                .await
                .map(ToolOutput::new)
                .map_err(|error| ToolError::Guided(error.to_string()))
        })
    }
}

fn run_crypto<'a>(input: &'a Json, net: &'a Net) -> BoxFuture<'a, Result<Json, OpenDataError>> {
    Box::pin(markets::crypto(input, net))
}

fn run_fao<'a>(input: &'a Json, net: &'a Net) -> BoxFuture<'a, Result<Json, OpenDataError>> {
    Box::pin(indicators::fao(input, net))
}

fn run_football<'a>(input: &'a Json, net: &'a Net) -> BoxFuture<'a, Result<Json, OpenDataError>> {
    Box::pin(markets::football(input, net))
}

fn run_forecast<'a>(input: &'a Json, net: &'a Net) -> BoxFuture<'a, Result<Json, OpenDataError>> {
    Box::pin(weather::forecast(input, net))
}

fn run_history<'a>(input: &'a Json, net: &'a Net) -> BoxFuture<'a, Result<Json, OpenDataError>> {
    Box::pin(weather::history(input, net))
}

fn run_world_bank<'a>(input: &'a Json, net: &'a Net) -> BoxFuture<'a, Result<Json, OpenDataError>> {
    Box::pin(indicators::world_bank(input, net))
}

/// The keyless open-data example tools, sorted by name: `get_crypto_prices`,
/// `get_fao_agriculture`, `get_football`, `get_weather_forecast`, `get_weather_history` and
/// `get_world_bank_indicator`.
///
/// Each request is https-only, host-allowlisted, redirect-free, byte-capped and retried once;
/// outputs carry numbers and short labels (at most 70 points per series of prices and agriculture,
/// 47 days of a forecast, 93 days of daily weather history) and failures never expose response
/// bodies. A failure reaches the model as [`ToolError::Guided`].
#[must_use]
pub fn open_data_tools(options: OpenDataOptions) -> Vec<Arc<dyn Tool>> {
    let timeout = options
        .timeout
        .filter(|timeout| !timeout.is_zero())
        .unwrap_or(DEFAULT_TIMEOUT);
    let tools: [(specs::Spec, Run); 6] = [
        (specs::crypto(), run_crypto),
        (specs::fao(), run_fao),
        (specs::football(), run_football),
        (specs::weather_forecast(), run_forecast),
        (specs::weather_history(), run_history),
        (specs::world_bank(), run_world_bank),
    ];
    tools
        .into_iter()
        .map(|(spec, run)| {
            Arc::new(OpenDataTool {
                spec,
                run,
                http: options.http.clone(),
                timeout,
                now: options.now.clone(),
            }) as Arc<dyn Tool>
        })
        .collect()
}
