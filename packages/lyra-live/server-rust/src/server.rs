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
use crate::claims::{CLAIM_WAIT, Claim, Claims};
use crate::connector::ModelInfo;
use crate::dashboard::{PendingVerdicts, VerdictAnswer, deliver};
use crate::history::{
    ConversationStore, HistoryRecord, ListQuery, Mode, OwnerScope, Reject, StoreError, is_id,
    validate_record,
};
use crate::host::{
    Access, AuthVerdict, Host, RateGrant, RateLimitKind, RateVerdict, RequestExtensions,
    RequestInfo,
};
use crate::http::{self, Refusal, failure, no_content, refuse};
use crate::settings::{
    Limits, LiveServerBuilder, MAX_CONFIG_BYTES, MAX_CONFIG_MODELS, MAX_LABEL_LEN, Provider,
    Settings, model_tags,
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

/// Caps a `/config` list to `max` entries, keeping the one `is_default` names in the last slot when
/// it comes later.
fn bounded<T>(entries: &[T], max: usize, is_default: impl Fn(&T) -> bool) -> Vec<&T> {
    let mut capped: Vec<&T> = entries.iter().take(max).collect();
    if !capped.iter().any(|entry| is_default(entry))
        && let Some(default) = entries.iter().skip(max).find(|entry| is_default(entry))
        && let Some(last) = capped.last_mut()
    {
        *last = default;
    }
    capped
}

/// One `/config` provider entry with at most `max_models` of its `models`.
fn config_provider(provider: &Provider, models: &[ModelInfo], max_models: usize) -> Json {
    let config = &provider.config;
    let label = |label: &str, id: &str| {
        let shown = if label.is_empty() { id } else { label };
        json!(truncate_utf16(shown, MAX_LABEL_LEN))
    };
    let is_default = |model: &ModelInfo| config.default_model.as_ref() == Some(&model.id);
    let listed = bounded(models, max_models, is_default);
    let mut entry = Map::new();
    entry.insert("id".into(), json!(config.id));
    entry.insert("label".into(), label(&config.label, &config.id));
    let items = listed.iter().map(|model| {
        let mut item = Map::new();
        item.insert("id".into(), json!(model.id));
        item.insert("label".into(), label(&model.label, &model.id));
        let efforts = provider.efforts(model);
        if !efforts.is_empty() {
            item.insert("efforts".into(), json!(efforts));
        }
        let tags = model_tags(&model.tags);
        if !tags.is_empty() {
            item.insert("tags".into(), json!(tags));
        }
        Json::Object(item)
    });
    entry.insert("models".into(), items.collect());
    if listed.len() < models.len() {
        entry.insert("modelsTruncated".into(), json!(true));
    }
    if !config.efforts.is_empty() {
        entry.insert("efforts".into(), json!(config.efforts));
    }
    if let Some(model) = listed.iter().find(|model| is_default(model)) {
        entry.insert("defaultModel".into(), json!(model.id));
    }
    if let Some(effort) = config.default_effort
        && listed
            .iter()
            .any(|model| provider.efforts(model).contains(&effort))
    {
        entry.insert("defaultEffort".into(), json!(effort));
    }
    entry.insert("dataLeavesHost".into(), json!(config.data_leaves_host));
    Json::Object(entry)
}

pub(crate) struct Inner {
    pub host: Box<dyn Host>,
    pub settings: Settings,
    pub verdicts: Arc<PendingVerdicts>,
    /// Stored conversations with a running turn or deletion.
    pub claims: Arc<Claims>,
}

impl Inner {
    /// Claims a conversation of a server with transcripts; 429 while a turn of it still runs.
    pub(crate) async fn claim(
        &self,
        id: &str,
        owner: Option<&str>,
    ) -> Result<Option<Arc<Claim>>, Refusal> {
        if self.settings.transcripts.is_none() {
            return Ok(None);
        }
        let claim = self.claims.claim(id, owner).await;
        claim
            .map(Some)
            .ok_or_else(|| rate_limited(Some(CLAIM_WAIT)))
    }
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
                claims: Arc::new(Claims::default()),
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
        let peer = peer.or_else(|| peer_of(&request));
        let (parts, body) = request.into_parts();
        let mut info = RequestInfo {
            method: parts.method,
            uri: parts.uri,
            headers: parts.headers,
            peer,
            extensions: RequestExtensions::from(parts.extensions),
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
        if !public_tools && !public_append {
            match inner.host.authorize(&info) {
                AuthVerdict::Allow => {}
                AuthVerdict::AllowWith(extra) => {
                    info.extensions = info.extensions.merge(&extra);
                }
                AuthVerdict::Unauthorized => {
                    return failure(StatusCode::UNAUTHORIZED, ErrorCode::Unauthorized);
                }
                AuthVerdict::Forbidden => {
                    return failure(StatusCode::FORBIDDEN, ErrorCode::Forbidden);
                }
            }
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

    /// `GET {base}/config`: protocol, capabilities, providers and the non-default limits. An answer
    /// over [`MAX_CONFIG_BYTES`] gets shorter model lists, then fewer providers, until it fits.
    async fn config(&self) -> Response {
        let settings = &self.inner.settings;
        let listings = settings.providers.iter().map(Provider::models);
        let listings = futures::future::join_all(listings).await;
        let offered: Vec<(&Provider, Vec<ModelInfo>)> = settings
            .providers
            .iter()
            .zip(listings)
            .filter_map(|(provider, models)| Some((provider, models.filter(|m| !m.is_empty())?)))
            .collect();
        if offered.is_empty() && !settings.providers.is_empty() {
            return failure(StatusCode::BAD_GATEWAY, ErrorCode::ProviderUnavailable);
        }
        let mut max_providers = offered.len();
        let mut max_models = MAX_CONFIG_MODELS;
        loop {
            let body = self.config_body(&offered, max_providers, max_models);
            let bytes = serde_json::to_vec(&body).map_or(0, |text| text.len());
            if bytes <= MAX_CONFIG_BYTES || (max_providers <= 1 && max_models == 1) {
                return http::json(StatusCode::OK, &body);
            }
            let share = |count: usize| (count * MAX_CONFIG_BYTES / bytes).max(1);
            if max_models > 1 {
                max_models = share(max_models);
            } else {
                max_providers = share(max_providers);
            }
        }
    }

    /// The `/config` body with at most `max_providers` providers of at most `max_models` models.
    fn config_body(
        &self,
        offered: &[(&Provider, Vec<ModelInfo>)],
        max_providers: usize,
        max_models: usize,
    ) -> Map<String, Json> {
        let settings = &self.inner.settings;
        let is_default = |(provider, _): &(&Provider, Vec<ModelInfo>)| {
            settings.default_provider.as_ref() == Some(&provider.config.id)
        };
        let listed = bounded(offered, max_providers, is_default);
        let mut body = Map::new();
        body.insert("protocol".into(), json!(crate::PROTOCOL));
        body.insert("stateful".into(), json!(settings.transcripts.is_some()));
        body.insert("dashboardValidation".into(), json!("client"));
        body.insert("history".into(), json!(settings.store.is_some()));
        let default = listed.iter().find(|entry| is_default(entry));
        if let Some((provider, _)) = default.or(listed.first()) {
            body.insert("defaultProvider".into(), json!(provider.config.id));
        }
        let entries = listed.iter();
        let entries =
            entries.map(|(provider, models)| config_provider(provider, models, max_models));
        body.insert("providers".into(), entries.collect());
        let limits = reported_limits(&settings.limits);
        if !limits.is_empty() {
            body.insert("limits".into(), Json::Object(limits));
        }
        body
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
            extensions: info.extensions,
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
        let Some(map) = body.as_object() else {
            return Err(refuse(StatusCode::BAD_REQUEST, ErrorCode::Request));
        };
        let (Some(name), Some(input)) = (map.get("name").and_then(Json::as_str), map.get("input"))
        else {
            return Err(refuse(StatusCode::BAD_REQUEST, ErrorCode::Request));
        };
        let locale = chat::parse_locale(map.get("locale"))?;
        let request_context =
            chat::parse_context(map.get("context"), settings.limits.max_context_bytes)?;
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
            request_context: request_context.map(Arc::new),
            locale,
            extensions: info.extensions.clone(),
            direct: true,
        };
        let outcome = run_validated_tool_outcome(
            tool.as_ref(),
            input.clone(),
            ctx,
            settings.limits.effective_direct_tool_timeout(),
            &|error| self.inner.host.on_tool_error(name, error),
        )
        .await;
        if outcome.timed_out {
            return Ok(failure(StatusCode::GATEWAY_TIMEOUT, ErrorCode::Timeout));
        }
        let result = fit_output(
            outcome.result,
            settings.limits.effective_direct_tool_output_bytes(),
        );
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
    /// host that names nobody keeps the plain 204. While a stateful turn of it runs it is 429, as
    /// that turn would store the conversation again.
    async fn delete(&self, id: &str, owner: Option<&str>) -> Result<Response, Refusal> {
        let claim = self.inner.claim(id, owner).await?;
        let id = id.to_owned();
        let owned = owner.map(str::to_owned);
        let deleted = self
            .run_store(move |store| {
                let _claim = claim;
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
    let mut map: Map<String, Json> = pairs
        .into_iter()
        .filter(|(_, value, fallback)| value != fallback)
        .map(|(key, value, _)| (key.to_owned(), json!(value)))
        .collect();
    if limits.direct_tool_timeout.is_some() || limits.tool_timeout > Duration::from_secs(60) {
        let ms =
            u64::try_from(limits.effective_direct_tool_timeout().as_millis()).unwrap_or(u64::MAX);
        map.insert("directToolTimeoutMs".into(), json!(ms));
    }
    map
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
