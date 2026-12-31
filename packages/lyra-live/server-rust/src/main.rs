//! `lyra-live-server`: a `lyra-live/1` server configured from the environment.
//!
//! Providers come from `LYRA_LIVE_<PROVIDER>_API_KEY` (`ANTHROPIC`, `OPENAI`, `MISTRAL`,
//! `DEEPSEEK`, `KIMI`, `OVH`, `GEMINI_OPENAI`; self-hosted `OLLAMA`, `VLLM` and `CUSTOM` from
//! `LYRA_LIVE_<PROVIDER>_BASE_URL`), with optional `_MODELS` (comma list; otherwise the
//! provider's listing) and `_BASE_URL`.
//! `LYRA_LIVE_OPENAI_API` overrides the host-based choice of `responses` or `chat-completions`.
//! `LYRA_LIVE_FAKE_REPLY` adds a `fake` provider that answers that text, for tests. See the
//! package README for the rest (`LYRA_LIVE_PASSWORD`, history, rate limits).

use std::collections::HashSet;
use std::process::ExitCode;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use lyra_live_server::{
    Access, AddressSource, AnthropicConnector, AnthropicServerTool, AuthVerdict, ConfigError,
    FileStore, Host, LiveServer, LoginEvent, MemoryStore, ModelInfo, OpenAiPreset, PasswordLogin,
    PasswordSessions, ProviderConfig, RateGrant, RateLimitKind, RateVerdict, Reasoning,
    RequestInfo, ScriptedConnector, SlidingWindowLimiter, TurnReport,
};

const DEFAULT_PORT: u16 = 8787;
const HOUR: Duration = Duration::from_secs(3600);
/// Full turn windows one client address may use by default: a small team behind one address.
const ADDRESS_SESSIONS: usize = 4;

fn env(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|v| v.trim().to_owned())
        .filter(|v| !v.is_empty())
}

fn env_number<T: std::str::FromStr>(name: &str, fallback: T) -> Result<T, ConfigError> {
    match env(name) {
        None => Ok(fallback),
        Some(text) => text
            .parse()
            .map_err(|_| config_error(format!("{name} must be a number"))),
    }
}

fn env_reasoning(value: Option<&str>) -> Result<Reasoning, ConfigError> {
    Reasoning::parse(value.unwrap_or("off")).ok_or_else(|| {
        config_error("LYRA_LIVE_REASONING must be off, titles or summary".to_owned())
    })
}

fn config_error(message: String) -> ConfigError {
    ConfigError::from(message)
}

fn models(prefix: &str, info: impl Fn(&str) -> ModelInfo) -> Option<Vec<ModelInfo>> {
    env(&format!("{prefix}_MODELS")).map(|list| {
        list.split(',')
            .map(str::trim)
            .filter(|m| !m.is_empty())
            .map(info)
            .collect()
    })
}

fn providers() -> Result<Vec<ProviderConfig>, ConfigError> {
    let mut out = Vec::new();
    if let Some(key) = env("LYRA_LIVE_ANTHROPIC_API_KEY") {
        let mut connector = AnthropicConnector::new(
            key,
            env("LYRA_LIVE_ANTHROPIC_VERSION").unwrap_or_else(|| "2023-06-01".to_owned()),
        )?;
        if let Some(url) = env("LYRA_LIVE_ANTHROPIC_BASE_URL") {
            connector = connector.base_url(&url)?;
        }
        if env("LYRA_LIVE_WEB_SEARCH").as_deref() == Some("1") {
            connector = connector.server_tools(
                Some(AnthropicServerTool::web_search(5)),
                Some(AnthropicServerTool::web_fetch(3)),
            );
        }
        let mut config = ProviderConfig::new("anthropic", Arc::new(connector)).label("Anthropic");
        if let Some(models) = models("LYRA_LIVE_ANTHROPIC", |m| ModelInfo::new(m, m)) {
            config = config.models(models);
        }
        out.push(config);
    }
    for preset in OpenAiPreset::ALL {
        let prefix = format!(
            "LYRA_LIVE_{}",
            preset.id().to_ascii_uppercase().replace('-', "_")
        );
        let key = env(&format!("{prefix}_API_KEY"));
        let base_url = env(&format!("{prefix}_BASE_URL"));
        let wanted = if preset.is_self_hosted() {
            base_url.is_some()
        } else {
            key.is_some()
        };
        if !wanted {
            continue;
        }
        let url = base_url
            .clone()
            .unwrap_or_else(|| preset.base_url().to_owned());
        let mut connector = preset.connector(key, base_url.as_deref())?;
        if preset == OpenAiPreset::OpenAi {
            connector = match env("LYRA_LIVE_OPENAI_API").as_deref() {
                None => connector,
                Some("responses") => connector.with_responses(),
                Some("chat-completions") => connector.with_chat_completions(),
                Some(_) => {
                    return Err(config_error(
                        "LYRA_LIVE_OPENAI_API must be responses or chat-completions".to_owned(),
                    ));
                }
            };
        }
        let configured = models(&prefix, |m| connector.model_info(m));
        let mut config = ProviderConfig::new(preset.id(), Arc::new(connector))
            .label(preset.label())
            .data_leaves_host(preset.data_leaves_host(&url));
        if let Some(models) = configured {
            config = config.models(models);
        }
        out.push(config);
    }
    if let Some(reply) = env("LYRA_LIVE_FAKE_REPLY") {
        let connector = ScriptedConnector::repeating("fake", reply);
        out.push(
            ProviderConfig::new("fake", Arc::new(connector))
                .label("Fake provider")
                .models(vec![ModelInfo::new("fake-model", "Fake model")])
                .data_leaves_host(false),
        );
    }
    Ok(out)
}

/// Access and limits from the environment: an optional shared password, then per-caller turn
/// and tool windows, a turn window per client address and one turn in flight per caller.
struct EnvHost {
    sessions: Option<Arc<PasswordSessions>>,
    address: AddressSource,
    chats: SlidingWindowLimiter,
    /// Turns per client address: signing in again starts a new session, not a new address.
    address_chats: SlidingWindowLimiter,
    tools: SlidingWindowLimiter,
    appends: SlidingWindowLimiter,
    busy: Arc<Mutex<HashSet<String>>>,
}

impl EnvHost {
    fn caller(&self, request: &RequestInfo) -> String {
        match self
            .sessions
            .as_ref()
            .and_then(|s| s.session(request).map(|session| (s, session)))
        {
            Some((sessions, session)) => {
                format!("s:{}", sessions.tag(&format!("sid:{}", session.id)))
            }
            None => format!("a:{}", self.address.address(request)),
        }
    }
}

fn refuse(limiter: &SlidingWindowLimiter, key: &str) -> RateVerdict {
    RateVerdict::Refuse {
        retry_after: Some(limiter.retry_after(key).max(Duration::from_secs(1))),
    }
}

impl Host for EnvHost {
    fn authorize(&self, request: &RequestInfo) -> AuthVerdict {
        if self
            .sessions
            .as_ref()
            .is_none_or(|s| s.session(request).is_some())
        {
            AuthVerdict::Allow
        } else {
            AuthVerdict::Unauthorized
        }
    }

    // No `identify`: one shared password names nobody, so everyone who signs in shares one history,
    // which also outlives their sessions. The operator accepts that with LYRA_LIVE_SHARED_HISTORY=1.

    fn rate_limit(&self, request: &RequestInfo, kind: RateLimitKind) -> RateVerdict {
        let key = self.caller(request);
        let limiter = match kind {
            RateLimitKind::Tool => &self.tools,
            RateLimitKind::HistoryAppend => &self.appends,
            _ => &self.chats,
        };
        if kind != RateLimitKind::Chat {
            return if limiter.take(&key) {
                RateVerdict::Allow(RateGrant::default())
            } else {
                refuse(limiter, &key)
            };
        }
        let address = self.address.address(request);
        let mut busy = self.busy.lock().expect("busy set poisoned");
        if !self.address_chats.allows(&address) {
            return refuse(&self.address_chats, &address);
        }
        if busy.contains(&key) || !limiter.take(&key) {
            return refuse(limiter, &key);
        }
        self.address_chats.take(&address);
        busy.insert(key.clone());
        let remaining = limiter
            .remaining(&key)
            .min(self.address_chats.remaining(&address)) as u64;
        let release = Arc::clone(&self.busy);
        RateVerdict::Allow(RateGrant::new(Some(remaining), move || {
            release.lock().expect("busy set poisoned").remove(&key);
        }))
    }

    fn on_tool_error(&self, tool: &str, error: &str) {
        let line = serde_json::json!({ "event": "tool_failed", "tool": tool, "error": error });
        eprintln!("{line}");
    }

    fn on_turn(&self, report: &TurnReport) {
        let line = serde_json::json!({
            "event": "turn", "provider": report.provider, "model": report.model, "outcome": report.outcome,
            "code": report.error_code.map(|c| c.as_str()), "rounds": report.rounds, "ms": report.ms,
            "input": report.usage.input, "output": report.usage.output,
        });
        eprintln!("{line}");
    }
}

fn normalize_base_path(raw: Option<String>) -> String {
    let Some(raw) = raw else {
        return String::new();
    };
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        String::new()
    } else if trimmed.starts_with('/') {
        trimmed.to_owned()
    } else {
        format!("/{trimmed}")
    }
}

fn resolve_history_append(public_opt_in: Option<&str>) -> Access {
    if public_opt_in == Some("1") {
        Access::Public
    } else {
        Access::Authorized
    }
}

/// The operator's statement that all callers share the stored conversations. A shared password names
/// nobody, so a server that stores conversations refuses to start without it.
fn resolve_shared_history(stores: bool, opt_in: Option<&str>) -> Result<bool, ConfigError> {
    let shared = opt_in == Some("1");
    if stores && !shared {
        return Err(config_error(
            "LYRA_LIVE_HISTORY and LYRA_LIVE_STATEFUL store conversations that every admitted caller can read, continue and delete: set LYRA_LIVE_SHARED_HISTORY=1 to accept that, or unset them".to_owned(),
        ));
    }
    Ok(shared)
}

async fn run() -> Result<(), Box<dyn std::error::Error>> {
    let base_path = normalize_base_path(env("LYRA_LIVE_BASE_PATH"));
    let address = if env("LYRA_LIVE_TRUST_PROXY").as_deref() == Some("1") {
        AddressSource::RealIpHeader
    } else {
        AddressSource::Peer
    };
    let sessions = match (env("LYRA_LIVE_PASSWORD"), env("LYRA_LIVE_SESSION_SECRET")) {
        (Some(password), Some(secret)) => {
            let hours: u64 = env_number("LYRA_LIVE_SESSION_HOURS", 12)?;
            let path = if base_path.is_empty() {
                "/"
            } else {
                base_path.as_str()
            };
            let mut sessions = PasswordSessions::new(
                &password,
                &secret,
                "lyra-live",
                path,
                HOUR * u32::try_from(hours.clamp(1, 168)).unwrap_or(12),
            )?;
            if env("LYRA_LIVE_INSECURE_COOKIES").as_deref() == Some("1") {
                sessions = sessions.insecure_cookies();
            }
            Some(Arc::new(sessions))
        }
        (None, None) => None,
        _ => {
            return Err(config_error(
                "set both LYRA_LIVE_PASSWORD and LYRA_LIVE_SESSION_SECRET, or neither".to_owned(),
            )
            .into());
        }
    };
    let turns: usize = env_number("LYRA_LIVE_TURNS_PER_HOUR", 30)?;
    let address_turns = env_number(
        "LYRA_LIVE_ADDRESS_TURNS_PER_HOUR",
        turns.saturating_mul(ADDRESS_SESSIONS),
    )?;
    let host = EnvHost {
        sessions: sessions.clone(),
        address,
        chats: SlidingWindowLimiter::new(turns, HOUR),
        address_chats: SlidingWindowLimiter::new(address_turns, HOUR),
        tools: SlidingWindowLimiter::new(env_number("LYRA_LIVE_TOOLS_PER_HOUR", 120)?, HOUR),
        appends: SlidingWindowLimiter::new(env_number("LYRA_LIVE_APPENDS_PER_HOUR", 60)?, HOUR),
        busy: Arc::default(),
    };
    // POST /history passes the same check as every other route unless the operator opens it.
    let history_append = resolve_history_append(env("LYRA_LIVE_PUBLIC_HISTORY_APPEND").as_deref());
    let stateful = env("LYRA_LIVE_STATEFUL").as_deref() == Some("1");
    let history = env("LYRA_LIVE_HISTORY");
    let shared_history = resolve_shared_history(
        stateful || history.is_some(),
        env("LYRA_LIVE_SHARED_HISTORY").as_deref(),
    )?;
    let mut builder = LiveServer::builder(host)
        .base_path(&base_path)
        .shared_history(shared_history)
        .reasoning(env_reasoning(env("LYRA_LIVE_REASONING").as_deref())?)
        .history_append(history_append);
    for provider in providers()? {
        builder = builder.provider(provider);
    }
    let allowed_origins = env("LYRA_LIVE_ALLOWED_ORIGINS").map(|origins| {
        origins
            .split(',')
            .map(|o| o.trim().to_owned())
            .filter(|o| !o.is_empty())
            .collect::<Vec<_>>()
    });
    if let Some(origins) = &allowed_origins {
        builder = builder.allowed_origins(origins.clone());
    }
    #[cfg(feature = "open-data")]
    if env("LYRA_LIVE_OPEN_DATA").as_deref() == Some("1") {
        for tool in lyra_live_server::open_data::open_data_tools(Default::default()) {
            builder = builder.tool(tool);
        }
    }
    let max_conversations = env_number("LYRA_LIVE_MAX_CONVERSATIONS", 1000)?;
    match history.as_deref() {
        None => {
            if stateful {
                builder = builder.transcripts(Arc::new(MemoryStore::new(max_conversations)));
            }
        }
        Some("memory") => {
            let memory = Arc::new(MemoryStore::new(max_conversations));
            builder = builder.store(memory.clone());
            if stateful {
                builder = builder.transcripts(memory);
            }
        }
        Some(dir) => {
            let files = Arc::new(FileStore::open(dir, max_conversations)?);
            builder = builder.store(files.clone());
            if stateful {
                builder = builder.transcripts(files);
            }
        }
    }
    let server = builder.build()?;
    let router = match sessions {
        Some(sessions) => {
            let mut login = PasswordLogin::new(sessions, &base_path)
                .address_source(address)
                .on_event(|event| {
                    if event == LoginEvent::Failed {
                        eprintln!("{}", serde_json::json!({ "event": "login_failed" }));
                    }
                });
            if let Some(origins) = allowed_origins {
                login = login.allowed_origins(origins);
            } else if let Some(origin) = env("LYRA_LIVE_LOGIN_ORIGIN") {
                login = login.origin(origin);
            }
            login.router(server)
        }
        None => server.router(),
    };
    let host = env("LYRA_LIVE_HOST").unwrap_or_else(|| "127.0.0.1".to_owned());
    let port: u16 = env_number("LYRA_LIVE_PORT", DEFAULT_PORT)?;
    let listener = tokio::net::TcpListener::bind((host.as_str(), port)).await?;
    eprintln!(
        "{}",
        serde_json::json!({ "event": "listening", "address": listener.local_addr()?.to_string(), "basePath": base_path })
    );
    if lyra_live_server::ca_certificates_missing() {
        eprintln!(
            "{}",
            serde_json::json!({
                "event": "ca_certificates_missing",
                "message": "This system has no CA certificates, so every HTTPS request to a provider fails. \
                    Install them (the ca-certificates package on Debian and Alpine) and restart the server.",
            })
        );
    }
    lyra_live_server::serve(router, listener).await?;
    Ok(())
}

#[tokio::main]
async fn main() -> ExitCode {
    match run().await {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("lyra-live-server: {error}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use axum::http::{HeaderMap, Method, Uri, header};
    use lyra_live_server::RequestExtensions;

    use super::*;

    fn signed_in(sessions: &PasswordSessions, peer: &str) -> RequestInfo {
        let cookie = sessions.cookie(&sessions.issue());
        let pair = cookie.split(';').next().expect("a name and a token");
        let headers = HeaderMap::from_iter([(header::COOKIE, pair.parse().expect("a header"))]);
        RequestInfo {
            method: Method::POST,
            uri: Uri::from_static("/chat"),
            headers,
            peer: Some(peer.parse().expect("an address")),
            extensions: RequestExtensions::default(),
        }
    }

    #[test]
    fn signing_in_again_does_not_renew_the_turns_of_an_address() {
        let sessions = PasswordSessions::new("a-password", &"s".repeat(32), "live", "/", HOUR)
            .map(Arc::new)
            .expect("sessions");
        let host = EnvHost {
            sessions: Some(Arc::clone(&sessions)),
            address: AddressSource::Peer,
            chats: SlidingWindowLimiter::new(2, HOUR),
            address_chats: SlidingWindowLimiter::new(3, HOUR),
            tools: SlidingWindowLimiter::new(1, HOUR),
            appends: SlidingWindowLimiter::new(1, HOUR),
            busy: Arc::default(),
        };
        let left = |request: &RequestInfo| match host.rate_limit(request, RateLimitKind::Chat) {
            RateVerdict::Allow(grant) => grant.remaining,
            RateVerdict::Refuse { .. } => None,
        };
        let first = signed_in(&sessions, "192.0.2.1:1");
        assert_eq!([(); 3].map(|()| left(&first)), [Some(1), Some(0), None]);
        let again = signed_in(&sessions, "192.0.2.1:2");
        assert_eq!([(); 2].map(|()| left(&again)), [Some(0), None]);
        assert_eq!(left(&signed_in(&sessions, "192.0.2.2:1")), Some(1));
    }

    #[test]
    fn reasoning_is_off_unless_named_and_a_misspelled_value_stops_the_start() {
        assert_eq!(env_reasoning(None), Ok(Reasoning::Off));
        assert_eq!(env_reasoning(Some("titles")), Ok(Reasoning::Titles));
        assert_eq!(env_reasoning(Some("summary")), Ok(Reasoning::Summary));
        assert!(env_reasoning(Some("Summary")).is_err());
    }

    #[test]
    fn normalizes_base_path_and_history_append_defaults() {
        assert_eq!(normalize_base_path(None), "");
        assert_eq!(normalize_base_path(Some("/".to_owned())), "");
        assert_eq!(
            normalize_base_path(Some("api/live/".to_owned())),
            "/api/live"
        );
        assert_eq!(
            normalize_base_path(Some(" /api/live/// ".to_owned())),
            "/api/live"
        );

        assert_eq!(resolve_history_append(None), Access::Authorized);
        assert_eq!(resolve_history_append(Some("0")), Access::Authorized);
        assert_eq!(resolve_history_append(Some("1")), Access::Public);
    }

    #[test]
    fn a_server_that_stores_conversations_needs_the_shared_history_statement() {
        for opt_in in [None, Some("0"), Some("true")] {
            let refused = resolve_shared_history(true, opt_in).expect_err("no statement");
            assert!(refused.to_string().contains("LYRA_LIVE_SHARED_HISTORY=1"));
            assert!(!resolve_shared_history(false, opt_in).expect("nothing stored"));
        }
        assert!(resolve_shared_history(true, Some("1")).expect("stated"));
    }
}
