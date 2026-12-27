//! The `lyra-live/1` router. Gate order on every route: route match (404), method (405), allowed
//! origins (403), the `x-lyra-live: 1` guard on DELETE (403), `authorize` (401; not on public
//! history appends or public tools), `identify` (not on public tools), then the route's own rate
//! limit, content type (415), bounded body read (413) and validation (400). On `/chat` the rate
//! limit runs after validation, so a malformed request never consumes a turn. Keys never appear in
//! any response.

use std::fmt;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::extract::{ConnectInfo, Request, State};
use axum::http::{HeaderValue, Method, StatusCode, header};
use axum::response::Response;
use serde_json::{Map, json};
use tokio_util::sync::CancellationToken;

use crate::chat;
use crate::connector::ModelInfo;
use crate::dashboard::{PendingVerdicts, VerdictAnswer, deliver};
use crate::history::{
    ConversationStore, HistoryRecord, ListQuery, Mode, OwnerScope, Reject, StoreError, is_id,
    validate_record,
};
use crate::host::{Access, Host, RateGrant, RateLimitKind, RateVerdict, RequestInfo};
use crate::http::{self, Refusal, failure, no_content, refuse};
use crate::settings::{
    Limits, LiveServerBuilder, MAX_CONFIG_MODELS, MAX_LABEL_LEN, Provider, Settings, model_tags,
};
use crate::tool::{ToolContext, fit_output, run_validated_tool_outcome, truncate_utf16};
use crate::types::{ErrorCode, Json};

const DEFAULT_LIST_LIMIT: usize = 20;
const MAX_LIST_LIMIT: usize = 100;
const MAX_OFFSET: usize = 1_000_000;
const STORE_TIMEOUT: Duration = Duration::from_secs(10);

/// Offloads a synchronous store operation onto Tokio's blocking pool with a bounded wait.
pub(crate) async fn run_blocking_store<T, F>(work: F) -> Result<T, StoreError>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, StoreError> + Send + 'static,
{
    match tokio::time::timeout(STORE_TIMEOUT, tokio::task::spawn_blocking(work)).await {
        Ok(Ok(result)) => result,
        Ok(Err(_)) | Err(_) => Err(StoreError::Failed),
    }
}

/// Caps `/config` models to the protocol ceiling (200), keeping `default_model` in the last slot
/// when present beyond index 199.
fn bounded_config_models<'a>(
    models: &'a [ModelInfo],
    default_model: Option<&str>,
) -> Vec<&'a ModelInfo> {
    if models.len() <= MAX_CONFIG_MODELS {
        return models.iter().collect();
    }
    let mut capped: Vec<&ModelInfo> = models.iter().take(MAX_CONFIG_MODELS).collect();
    if let Some(default_id) = default_model
        && !capped.iter().any(|model| model.id == default_id)
        && let Some(matched) = models.iter().find(|model| model.id == default_id)
    {
        capped[MAX_CONFIG_MODELS - 1] = matched;
    }
    capped
}

pub(crate) struct Inner {
    pub host: Box<dyn Host>,
    pub settings: Settings,
    pub verdicts: Arc<PendingVerdicts>,
}

/// A `lyra-live/1` server. Cheap to clone; every clone serves the same state.
#[derive(Clone)]
pub struct LiveServer {
    inner: Arc<Inner>,
}

impl fmt::Debug for LiveServer {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("LiveServer")
            .field("base_path", &self.inner.settings.base_path)
            .finish_non_exhaustive()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Route<'a> {
    Config,
    Chat,
    Tools,
    DashboardResult,
    History,
    Conversation(&'a str),
    Export(&'a str),
}

impl Route<'_> {
    fn methods(self) -> &'static [Method] {
        match self {
            Self::Config | Self::Export(_) => &[Method::GET],
            Self::Chat | Self::Tools | Self::DashboardResult => &[Method::POST],
            Self::History => &[Method::GET, Method::POST],
            Self::Conversation(_) => &[Method::GET, Method::DELETE],
        }
    }
}

fn rate_limited(retry_after: Option<Duration>) -> Refusal {
    let mut response = failure(StatusCode::TOO_MANY_REQUESTS, ErrorCode::RateLimited);
    if let Some(delay) = retry_after {
        let seconds = delay.as_millis().div_ceil(1000);
        if let Ok(value) = HeaderValue::from_str(&seconds.to_string()) {
            response.headers_mut().insert(header::RETRY_AFTER, value);
        }
    }
    Box::new(response)
}

fn parse_integer(raw: Option<&str>, fallback: usize, min: usize, max: usize) -> Option<usize> {
    let Some(raw) = raw else {
        return Some(fallback);
    };
    if raw.is_empty() || raw.len() > 7 || !raw.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    raw.parse().ok().filter(|value| (min..=max).contains(value))
}

fn store_failure(error: StoreError) -> Response {
    match error {
        StoreError::Conflict => failure(StatusCode::CONFLICT, ErrorCode::Conflict),
        StoreError::Failed => failure(StatusCode::INTERNAL_SERVER_ERROR, ErrorCode::Failed),
    }
}

fn owner(host: &dyn Host, info: &RequestInfo) -> Option<String> {
    host.identify(info)
        .filter(|o| !o.is_empty() && o.chars().count() <= 200)
}

impl LiveServer {
    /// Starts configuring a server whose access decisions `host` makes.
    pub fn builder<H: Host>(host: H) -> LiveServerBuilder<H> {
        LiveServerBuilder::new(host)
    }

    pub(crate) fn new<H: Host>(host: H, settings: Settings) -> Self {
        Self {
            inner: Arc::new(Inner {
                host: Box::new(host),
                settings,
                verdicts: Arc::new(PendingVerdicts::default()),
            }),
        }
    }

    /// An axum router serving every route (as a fallback, so it composes with a host's own routes).
    pub fn router(&self) -> axum::Router {
        axum::Router::new()
            .fallback(fallback)
            .with_state(self.clone())
    }

    /// Serves on `listener` until Ctrl-C or SIGTERM.
    ///
    /// # Errors
    ///
    /// The listener's I/O error.
    pub async fn serve(self, listener: tokio::net::TcpListener) -> std::io::Result<()> {
        serve(self.router(), listener).await
    }

    /// Answers one request; `peer` is the TCP peer when known.
    pub async fn handle(&self, request: Request, peer: Option<SocketAddr>) -> Response {
        let (parts, body) = request.into_parts();
        let info = RequestInfo {
            method: parts.method,
            uri: parts.uri,
            headers: parts.headers,
            peer,
        };
        let inner = &self.inner;
        let settings = &inner.settings;
        let path = info.uri.path().to_owned();
        let relative = match path.strip_prefix(settings.base_path.as_str()) {
            Some("") => "/",
            Some(rest) if rest.starts_with('/') => rest,
            _ => return failure(StatusCode::NOT_FOUND, ErrorCode::Request),
        };
        let Some(route) = self.route(relative) else {
            return failure(StatusCode::NOT_FOUND, ErrorCode::Request);
        };
        let methods = route.methods();
        if !methods.contains(&info.method) {
            let mut response = failure(StatusCode::METHOD_NOT_ALLOWED, ErrorCode::Request);
            let allow = methods
                .iter()
                .map(Method::as_str)
                .collect::<Vec<_>>()
                .join(", ");
            if let Ok(value) = HeaderValue::from_str(&allow) {
                response.headers_mut().insert(header::ALLOW, value);
            }
            return response;
        }
        if let Some(allowed) = &settings.allowed_origins
            && !http::origin_allowed(&info.headers, allowed)
        {
            return failure(StatusCode::FORBIDDEN, ErrorCode::Forbidden);
        }
        if info.method == Method::DELETE && info.header("x-lyra-live") != Some("1") {
            return failure(StatusCode::FORBIDDEN, ErrorCode::Forbidden);
        }
        let public_tools = route == Route::Tools && settings.tools_access == Access::Public;
        let public_append = route == Route::History
            && info.method == Method::POST
            && settings.history_append == Access::Public;
        if !public_tools && !public_append && !inner.host.authorize(&info) {
            return failure(StatusCode::UNAUTHORIZED, ErrorCode::Unauthorized);
        }
        // Nothing vouches for the caller of a public tool.
        let owner = if public_tools {
            None
        } else {
            owner(inner.host.as_ref(), &info)
        };
        let own = owner.as_deref();
        let result = match route {
            Route::Config => Ok(self.config().await),
            Route::Chat => self.chat(info, owner, body).await,
            Route::Tools => self.tools(&info, owner, body).await,
            Route::DashboardResult => self.dashboard_result(&info, own, body).await,
            Route::History if info.method == Method::GET => Ok(self.list(&info, own).await),
            Route::History => self.append(&info, own, body).await,
            Route::Conversation(id) | Route::Export(id) if !is_id(id) => {
                Err(refuse(StatusCode::BAD_REQUEST, ErrorCode::Request))
            }
            Route::Conversation(id) if info.method == Method::GET => self.read(id, own).await,
            Route::Conversation(id) => self.delete(id, own).await,
            Route::Export(id) => self.export(id, own).await,
        };
        result.unwrap_or_else(|refusal| *refusal)
    }

    fn route<'a>(&self, path: &'a str) -> Option<Route<'a>> {
        let settings = &self.inner.settings;
        match path {
            "/config" => Some(Route::Config),
            "/chat" => Some(Route::Chat),
            "/tools" => Some(Route::Tools),
            "/dashboard-result" => Some(Route::DashboardResult),
            _ if settings.store.is_none() => None,
            "/history" => Some(Route::History),
            _ => {
                let rest = path.strip_prefix("/history/")?;
                match rest.split('/').collect::<Vec<_>>().as_slice() {
                    [id] => Some(Route::Conversation(id)),
                    [id, "export"] => Some(Route::Export(id)),
                    _ => None,
                }
            }
        }
    }

    fn store(&self) -> Arc<dyn ConversationStore> {
        Arc::clone(
            self.inner
                .settings
                .store
                .as_ref()
                .expect("history routes exist only with a store"),
        )
    }

    async fn run_store<T, F>(&self, work: F) -> Result<T, StoreError>
    where
        T: Send + 'static,
        F: FnOnce(&dyn ConversationStore) -> Result<T, StoreError> + Send + 'static,
    {
        let store = self.store();
        run_blocking_store(move || work(store.as_ref())).await
    }

    /// `GET {base}/config`: protocol, capabilities, providers and the non-default limits.
    async fn config(&self) -> Response {
        let settings = &self.inner.settings;
        let listings = settings.providers.iter().map(Provider::models);
        let listings = futures::future::join_all(listings).await;
        let mut providers = Vec::new();
        for (provider, listing) in settings.providers.iter().zip(listings) {
            let Some(models) = listing.filter(|m| !m.is_empty()) else {
                continue;
            };
            let config = &provider.config;
            let available = models.len();
            let models = bounded_config_models(&models, config.default_model.as_deref());
            let mut entry = Map::new();
            entry.insert("id".into(), json!(config.id));
            let provider_label = if config.label.is_empty() {
                &config.id
            } else {
                &config.label
            };
            entry.insert(
                "label".into(),
                json!(truncate_utf16(provider_label, MAX_LABEL_LEN)),
            );
            let listed: Vec<Json> = models
                .iter()
                .map(|model| {
                    let mut item = Map::new();
                    item.insert("id".into(), json!(model.id));
                    let model_label = if model.label.is_empty() {
                        &model.id
                    } else {
                        &model.label
                    };
                    item.insert(
                        "label".into(),
                        json!(truncate_utf16(model_label, MAX_LABEL_LEN)),
                    );
                    let efforts = provider.efforts(model);
                    if !efforts.is_empty() {
                        item.insert("efforts".into(), json!(efforts));
                    }
                    let tags = model_tags(&model.tags);
                    if !tags.is_empty() {
                        item.insert("tags".into(), json!(tags));
                    }
                    Json::Object(item)
                })
                .collect();
            if listed.len() < available {
                entry.insert("modelsTruncated".into(), json!(true));
            }
            entry.insert("models".into(), Json::Array(listed));
            if !config.efforts.is_empty() {
                entry.insert("efforts".into(), json!(config.efforts));
            }
            if let Some(model) = config
                .default_model
                .as_ref()
                .filter(|m| models.iter().any(|x| &&x.id == m))
            {
                entry.insert("defaultModel".into(), json!(model));
            }
            if let Some(effort) = config.default_effort {
                entry.insert("defaultEffort".into(), json!(effort));
            }
            entry.insert("dataLeavesHost".into(), json!(config.data_leaves_host));
            providers.push(Json::Object(entry));
        }
        if providers.is_empty() && !settings.providers.is_empty() {
            return failure(StatusCode::BAD_GATEWAY, ErrorCode::ProviderUnavailable);
        }
        let mut body = Map::new();
        body.insert("protocol".into(), json!(crate::PROTOCOL));
        body.insert("stateful".into(), json!(settings.transcripts.is_some()));
        body.insert("dashboardValidation".into(), json!("client"));
        body.insert("history".into(), json!(settings.store.is_some()));
        let listed = |id: &str| providers.iter().any(|p| p["id"] == id);
        let default = settings
            .default_provider
            .clone()
            .filter(|id| listed(id))
            .or_else(|| {
                providers
                    .first()
                    .and_then(|p| p["id"].as_str())
                    .map(str::to_owned)
            });
        if let Some(default) = default {
            body.insert("defaultProvider".into(), json!(default));
        }
        body.insert("providers".into(), Json::Array(providers));
        let limits = reported_limits(&settings.limits);
        if !limits.is_empty() {
            body.insert("limits".into(), Json::Object(limits));
        }
        http::json(StatusCode::OK, &body)
    }

    async fn chat(
        &self,
        info: RequestInfo,
        owner: Option<String>,
        body: Body,
    ) -> Result<Response, Refusal> {
        let inner = &self.inner;
        let body =
            http::read_json(&info.headers, body, inner.settings.limits.max_body_bytes).await?;
        let chat = chat::parse(inner, owner.as_deref(), &body).await?;
        let grant = self.rate_limit(&info, RateLimitKind::Chat)?;
        let options = inner.host.turn_options(&info, &chat.body);
        let context = chat::host_context(inner.host.context(&info, &chat.body))?;
        let extras = chat::TurnExtras {
            context,
            owner,
            server_tools: options.server_tools,
            grant,
        };
        Ok(chat::stream(Arc::clone(&self.inner), chat, extras))
    }

    fn rate_limit(&self, info: &RequestInfo, kind: RateLimitKind) -> Result<RateGrant, Refusal> {
        match self.inner.host.rate_limit(info, kind) {
            RateVerdict::Allow(grant) => Ok(grant),
            RateVerdict::Refuse { retry_after } => Err(rate_limited(retry_after)),
        }
    }

    /// `POST {base}/tools`: runs one configured host tool, never a dashboard tool or a model.
    async fn tools(
        &self,
        info: &RequestInfo,
        owner: Option<String>,
        body: Body,
    ) -> Result<Response, Refusal> {
        let _grant = self.rate_limit(info, RateLimitKind::Tool)?;
        let settings = &self.inner.settings;
        let body = http::read_json(&info.headers, body, settings.limits.max_body_bytes).await?;
        let (Some(name), Some(input)) =
            (body.get("name").and_then(Json::as_str), body.get("input"))
        else {
            return Err(refuse(StatusCode::BAD_REQUEST, ErrorCode::Request));
        };
        let tool = settings
            .tools
            .get(name)
            .ok_or_else(|| refuse(StatusCode::NOT_FOUND, ErrorCode::Request))?;
        if tool.validate(input).is_err() {
            return Err(refuse(StatusCode::BAD_REQUEST, ErrorCode::Request));
        }
        let ctx = ToolContext {
            call_id: String::new(),
            cancel: CancellationToken::new(),
            owner,
            conversation: Arc::new(Vec::new()),
        };
        let outcome = run_validated_tool_outcome(
            tool.as_ref(),
            input.clone(),
            ctx,
            settings.limits.tool_timeout,
            &|error| self.inner.host.on_tool_error(name, error),
        )
        .await;
        if outcome.timed_out {
            return Ok(failure(StatusCode::GATEWAY_TIMEOUT, ErrorCode::Timeout));
        }
        let result = fit_output(outcome.result, settings.limits.max_tool_output_bytes);
        let body = if result.is_error {
            json!({ "output": result.output, "isError": true })
        } else {
            json!({ "output": result.output })
        };
        Ok(http::json(StatusCode::OK, &body))
    }

    async fn dashboard_result(
        &self,
        info: &RequestInfo,
        owner: Option<&str>,
        body: Body,
    ) -> Result<Response, Refusal> {
        let body = http::read_json(
            &info.headers,
            body,
            self.inner.settings.limits.max_body_bytes,
        )
        .await?;
        Ok(match deliver(&self.inner.verdicts, &body, owner) {
            VerdictAnswer::Accepted => no_content(),
            VerdictAnswer::Malformed => failure(StatusCode::BAD_REQUEST, ErrorCode::Request),
            VerdictAnswer::Unknown => failure(StatusCode::NOT_FOUND, ErrorCode::Request),
        })
    }

    /// `GET {base}/history?limit&offset&mode`: the caller's own conversations.
    async fn list(&self, info: &RequestInfo, owner: Option<&str>) -> Response {
        let (mut limit, mut offset, mut mode) = (None, None, None);
        for pair in info
            .uri
            .query()
            .unwrap_or("")
            .split('&')
            .filter(|p| !p.is_empty())
        {
            let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
            match key {
                "limit" => limit = Some(value),
                "offset" => offset = Some(value),
                "mode" => mode = Some(value),
                _ => {}
            }
        }
        let limit = parse_integer(limit, DEFAULT_LIST_LIMIT, 1, MAX_LIST_LIMIT);
        let offset = parse_integer(offset, 0, 0, MAX_OFFSET);
        let mode = match mode {
            None => Some(None),
            Some("byok") => Some(Some(Mode::Byok)),
            Some("hosted") => Some(Some(Mode::Hosted)),
            Some(_) => None,
        };
        let (Some(limit), Some(offset), Some(mode)) = (limit, offset, mode) else {
            return failure(StatusCode::BAD_REQUEST, ErrorCode::Request);
        };
        let query = ListQuery {
            limit,
            offset,
            mode,
        };
        let owned = owner.map(str::to_owned);
        self.run_store(move |store| store.list(query, OwnerScope::Owned(owned.as_deref())))
            .await
            .map_or_else(store_failure, |list| http::json(StatusCode::OK, &list))
    }

    /// The records of a conversation in `scope`; empty when it is unknown there.
    async fn records(
        &self,
        id: &str,
        any_owner: bool,
        owner: Option<&str>,
    ) -> Result<Vec<HistoryRecord>, Refusal> {
        let id = id.to_owned();
        let owned = owner.map(str::to_owned);
        self.run_store(move |store| {
            let scope = if any_owner {
                OwnerScope::Any
            } else {
                OwnerScope::Owned(owned.as_deref())
            };
            store.read(&id, scope)
        })
        .await
        .map_err(|error| Box::new(store_failure(error)))
    }

    /// The caller's own records of a conversation, or 404.
    async fn own_records(
        &self,
        id: &str,
        owner: Option<&str>,
    ) -> Result<Vec<HistoryRecord>, Refusal> {
        let records = self.records(id, false, owner).await?;
        if records.is_empty() {
            return Err(refuse(StatusCode::NOT_FOUND, ErrorCode::Request));
        }
        Ok(records)
    }

    async fn read(&self, id: &str, owner: Option<&str>) -> Result<Response, Refusal> {
        Ok(http::json(
            StatusCode::OK,
            &self.own_records(id, owner).await?,
        ))
    }

    async fn export(&self, id: &str, owner: Option<&str>) -> Result<Response, Refusal> {
        self.own_records(id, owner).await?;
        let owned_id = id.to_owned();
        let owned = owner.map(str::to_owned);
        let text = self
            .run_store(move |store| store.export(&owned_id, OwnerScope::Owned(owned.as_deref())))
            .await
            .map_err(|error| Box::new(store_failure(error)))?;
        let mut response = http::json(StatusCode::OK, &Json::Null);
        *response.body_mut() = Body::from(text);
        if let Ok(value) =
            HeaderValue::from_str(&format!("attachment; filename=\"conversation-{id}.json\""))
        {
            response
                .headers_mut()
                .insert(header::CONTENT_DISPOSITION, value);
        }
        Ok(response)
    }

    /// Deleting another caller's conversation is 404, as is any unknown one for a named caller; a
    /// host that names nobody keeps the plain 204.
    async fn delete(&self, id: &str, owner: Option<&str>) -> Result<Response, Refusal> {
        let id = id.to_owned();
        let owned = owner.map(str::to_owned);
        let deleted = self
            .run_store(move |store| {
                let own = OwnerScope::Owned(owned.as_deref());
                if !store.contains(&id, own)?
                    && (owned.is_some() || store.contains(&id, OwnerScope::Any)?)
                {
                    return Ok(false);
                }
                store.delete(&id, own).map(|()| true)
            })
            .await;
        match deleted {
            Ok(true) => Ok(no_content()),
            Ok(false) => Err(refuse(StatusCode::NOT_FOUND, ErrorCode::Request)),
            Err(error) => Ok(store_failure(error)),
        }
    }

    /// `POST {base}/history`: one browser-mode record, stored as `byok` with `usageSource:
    /// "browser"` whatever the body claims; never into a conversation holding hosted turns.
    async fn append(
        &self,
        info: &RequestInfo,
        owner: Option<&str>,
        body: Body,
    ) -> Result<Response, Refusal> {
        let inner = &self.inner;
        let _grant = self.rate_limit(info, RateLimitKind::HistoryAppend)?;
        let body =
            http::read_json(&info.headers, body, inner.settings.limits.max_body_bytes).await?;
        let Json::Object(mut record) = body else {
            return Err(refuse(StatusCode::BAD_REQUEST, ErrorCode::Request));
        };
        record.insert("mode".into(), json!("byok"));
        record.insert("usageSource".into(), json!("browser"));
        let record = validate_record(&record).map_err(|reject| match reject {
            Reject::Request => refuse(StatusCode::BAD_REQUEST, ErrorCode::Request),
            Reject::TooLarge => refuse(StatusCode::PAYLOAD_TOO_LARGE, ErrorCode::TooLarge),
        })?;
        // Whoever owns them: hosted turns or active stateful transcripts conflict too.
        let existing = self.records(&record.conversation_id, true, None).await?;
        if existing.iter().any(|r| r.mode == Mode::Hosted) {
            return Err(refuse(StatusCode::CONFLICT, ErrorCode::Conflict));
        }
        if let Some(transcripts) = &inner.settings.transcripts {
            let transcripts = Arc::clone(transcripts);
            let id = record.conversation_id.clone();
            let exists = run_blocking_store(move || transcripts.exists(&id))
                .await
                .map_err(|error| Box::new(store_failure(error)))?;
            if exists {
                return Err(refuse(StatusCode::CONFLICT, ErrorCode::Conflict));
            }
        }
        let owned = owner.map(str::to_owned);
        Ok(self
            .run_store(move |store| store.append(&record, owned.as_deref()))
            .await
            .map_or_else(store_failure, |()| no_content()))
    }
}

fn reported_limits(limits: &Limits) -> Map<String, Json> {
    let d = Limits::default().clamped();
    let pairs = [
        (
            "maxPromptChars",
            limits.max_prompt_chars as u64,
            d.max_prompt_chars as u64,
        ),
        (
            "maxMessages",
            limits.max_messages as u64,
            d.max_messages as u64,
        ),
        (
            "maxBodyBytes",
            limits.max_body_bytes as u64,
            d.max_body_bytes as u64,
        ),
        ("maxTurns", limits.max_turns, d.max_turns),
        (
            "maxContextBytes",
            limits.max_context_bytes as u64,
            d.max_context_bytes as u64,
        ),
    ];
    pairs
        .into_iter()
        .filter(|(_, value, fallback)| value != fallback)
        .map(|(key, value, _)| (key.to_owned(), json!(value)))
        .collect()
}

/// The TCP peer `axum::serve` recorded, when served with connect info.
pub(crate) fn peer_of(request: &Request) -> Option<SocketAddr> {
    request
        .extensions()
        .get::<ConnectInfo<SocketAddr>>()
        .map(|ConnectInfo(addr)| *addr)
}

async fn fallback(State(server): State<LiveServer>, request: Request) -> Response {
    let peer = peer_of(&request);
    server.handle(request, peer).await
}

/// Serves `router` on `listener` with peer addresses until Ctrl-C or SIGTERM.
///
/// # Errors
///
/// The listener's I/O error.
pub async fn serve(router: axum::Router, listener: tokio::net::TcpListener) -> std::io::Result<()> {
    axum::serve(
        listener,
        router.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await
}

async fn shutdown_signal() {
    let interrupt = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut signal) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            signal.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        () = interrupt => {}
        () = terminate => {}
    }
}
