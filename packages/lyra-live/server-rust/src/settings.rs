//! Server configuration: providers, tools, bounds and stores, validated once by
//! [`LiveServerBuilder::build`] into the frozen settings every route reads.

use std::collections::{BTreeSet, HashMap};
use std::fmt;
use std::sync::Arc;
use std::time::Duration;

use tokio::sync::Mutex;
use tokio::time::Instant;

use crate::connector::{Connector, ModelInfo};
use crate::docs::CatalogDocs;
use crate::history::{ConversationStore, TranscriptStore};
use crate::host::{Access, Host};
use crate::server::LiveServer;
use crate::tool::{Tool, is_valid_tool_name};
use crate::types::{Effort, Reasoning};

const LIST_TTL: Duration = Duration::from_secs(600);
/// How long the last good list serves after a failed refresh.
const LIST_RETRY: Duration = Duration::from_secs(60);
/// A provider that never answered is asked again soon, but not by every page that opens meanwhile.
const LIST_FAILED: Duration = Duration::from_secs(10);
const LIST_TIMEOUT: Duration = Duration::from_secs(10);
const RESERVED_TOOLS: [&str; 2] = ["render_dashboard", "read_element_docs"];
const MAX_TAGS: usize = 8;
const MAX_MESSAGES: usize = 1200;
/// The longest whole-turn timeout [`Limits::timeout`] can be set to.
pub(crate) const MAX_TURN_TIMEOUT: Duration = Duration::from_secs(600);
pub(crate) const MAX_PROVIDERS: usize = 200;
pub(crate) const MAX_CONFIG_MODELS: usize = 200;
/// The largest `/config` answer in bytes: more is refused by the clients of the npm package.
pub(crate) const MAX_CONFIG_BYTES: usize = 1_048_576;
pub(crate) const MAX_LABEL_LEN: usize = 200;

/// The default system prompt: lyra-gen's dashboard agent prompt over its live dashboard catalog.
pub const DEFAULT_SYSTEM_PROMPT: &str = include_str!("../assets/system-prompt.txt");

/// An unusable configuration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfigError(String);

impl ConfigError {
    pub(crate) fn new(message: impl Into<String>) -> Self {
        Self(message.into())
    }
}

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for ConfigError {}

impl From<String> for ConfigError {
    fn from(message: String) -> Self {
        Self(message)
    }
}

/// Whether `url` is an `http` or `https` address without credentials, query or fragment, to which a
/// connector can append its paths.
pub(crate) fn is_plain_http_url(url: &str) -> bool {
    !url.contains(['?', '#'])
        && reqwest::Url::parse(url).is_ok_and(|url| {
            matches!(url.scheme(), "http" | "https")
                && url.username().is_empty()
                && url.password().is_none()
        })
}

/// Which models a provider allows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Models {
    /// A fixed list.
    Static(Vec<ModelInfo>),
    /// What the connector's `list_models` reports, cached for 10 minutes.
    Listed,
}

/// One server-held provider. Adding a key is a configuration change: one more provider.
#[derive(Debug, Clone)]
pub struct ProviderConfig {
    pub(crate) id: String,
    pub(crate) label: String,
    pub(crate) connector: Arc<dyn Connector>,
    pub(crate) models: Models,
    pub(crate) efforts: Vec<Effort>,
    pub(crate) data_leaves_host: bool,
    pub(crate) default_model: Option<String>,
    pub(crate) default_effort: Option<Effort>,
}

impl ProviderConfig {
    /// A provider labelled with its id, listing its models from the connector, whose data
    /// leaves the host.
    #[must_use]
    pub fn new(id: impl Into<String>, connector: Arc<dyn Connector>) -> Self {
        let id = id.into();
        Self {
            label: id.clone(),
            id,
            connector,
            models: Models::Listed,
            efforts: Vec::new(),
            data_leaves_host: true,
            default_model: None,
            default_effort: None,
        }
    }

    /// The picker label.
    #[must_use]
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.label = label.into();
        self
    }

    /// A fixed model list.
    #[must_use]
    pub fn models(mut self, models: Vec<ModelInfo>) -> Self {
        self.models = Models::Static(models);
        self
    }

    /// Efforts for models that list none of their own.
    #[must_use]
    pub fn efforts(mut self, efforts: Vec<Effort>) -> Self {
        self.efforts = distinct_efforts(&efforts);
        self
    }

    /// Whether prompts and tool results leave this machine (`false` for a loopback model).
    #[must_use]
    pub fn data_leaves_host(mut self, leaves: bool) -> Self {
        self.data_leaves_host = leaves;
        self
    }

    /// The model the picker preselects.
    #[must_use]
    pub fn default_model(mut self, model: impl Into<String>) -> Self {
        self.default_model = Some(model.into());
        self
    }

    /// The effort the picker preselects.
    #[must_use]
    pub fn default_effort(mut self, effort: Effort) -> Self {
        self.default_effort = Some(effort);
        self
    }
}

/// Server bounds. Out-of-range values clamp to the protocol's ranges at build time.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Limits {
    /// Model calls per turn; default 6, 1 to 12.
    pub max_rounds: u32,
    /// Tool calls run per round; default 8, 1 to 32.
    pub max_tool_calls_per_round: usize,
    /// Per-tool timeout (also the dashboard verdict wait); default 15 s, at most 60 s.
    pub tool_timeout: Duration,
    /// Output tokens per model call; default 16000, 1 to 64000.
    pub max_tokens: u32,
    /// Prompt characters; default 4000, 1 to 16000.
    pub max_prompt_chars: usize,
    /// User turns per conversation; default 10, 1 to 50.
    pub max_turns: u64,
    /// Provider server-tool uses per turn; default 6, 0 to 50.
    pub max_server_tool_uses: u64,
    /// Request body bytes; default 262144, 1024 to 4194304.
    pub max_body_bytes: usize,
    /// History messages per request, at most 1200; one more is 400 `conversation-full`. 0, the
    /// default, allows what `max_turns` turns of `max_rounds` rounds can write: 120 with the
    /// defaults.
    pub max_messages: usize,
    /// Whole-turn timeout; default 120 s, 1 s to 600 s.
    pub timeout: Duration,
    /// Serialized `context` bytes; default 4096, 256 to `max_body_bytes`.
    pub max_context_bytes: usize,
    /// Serialized bytes of one tool output; default 131072, 1024 to 524288. The model gets an
    /// error result asking for less data instead of a larger one.
    pub max_tool_output_bytes: usize,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            max_rounds: 6,
            max_tool_calls_per_round: 8,
            tool_timeout: Duration::from_millis(15_000),
            max_tokens: 16_000,
            max_prompt_chars: 4000,
            max_turns: 10,
            max_server_tool_uses: 6,
            max_body_bytes: 262_144,
            max_messages: 0,
            timeout: Duration::from_millis(120_000),
            max_context_bytes: 4096,
            max_tool_output_bytes: 131_072,
        }
    }
}

fn clamp<T: PartialOrd + Copy>(value: T, fallback: T, min: T, max: T) -> T {
    if value < min {
        fallback
    } else if value > max {
        max
    } else {
        value
    }
}

impl Limits {
    /// The most messages one turn adds: the prompt and, per round, a model message and its tool
    /// results, except that the last round has none.
    pub(crate) fn turn_messages(&self) -> usize {
        2 * self.max_rounds as usize
    }

    /// The limits with every value inside its range: below the minimum falls back to the
    /// default, above the maximum clamps.
    #[must_use]
    pub fn clamped(self) -> Self {
        let d = Self::default();
        let max_body_bytes = clamp(self.max_body_bytes, d.max_body_bytes, 1024, 4_194_304);
        let max_rounds = clamp(self.max_rounds, d.max_rounds, 1, 12);
        let max_turns = clamp(self.max_turns, d.max_turns, 1, 50);
        let limits = Self {
            max_rounds,
            max_tool_calls_per_round: clamp(
                self.max_tool_calls_per_round,
                d.max_tool_calls_per_round,
                1,
                32,
            ),
            tool_timeout: clamp(
                self.tool_timeout,
                d.tool_timeout,
                Duration::from_millis(1),
                Duration::from_secs(60),
            ),
            max_tokens: clamp(self.max_tokens, d.max_tokens, 1, 64_000),
            max_prompt_chars: clamp(self.max_prompt_chars, d.max_prompt_chars, 1, 16_000),
            max_turns,
            max_server_tool_uses: self.max_server_tool_uses.min(50),
            max_body_bytes,
            max_messages: self.max_messages.min(MAX_MESSAGES),
            timeout: clamp(
                self.timeout,
                d.timeout,
                Duration::from_secs(1),
                MAX_TURN_TIMEOUT,
            ),
            max_context_bytes: clamp(self.max_context_bytes, d.max_context_bytes, 256, 4_194_304)
                .min(max_body_bytes),
            max_tool_output_bytes: clamp(
                self.max_tool_output_bytes,
                d.max_tool_output_bytes,
                1024,
                524_288,
            ),
        };
        if limits.max_messages > 0 {
            return limits;
        }
        Self {
            max_messages: max_turns as usize * limits.turn_messages(),
            ..limits
        }
    }
}

/// The last answer to a provider's model listing, `None` after a failure, and when to ask again.
#[derive(Debug)]
struct ListCache {
    expires: Instant,
    models: Option<Vec<ModelInfo>>,
}

/// A provider as resolved at build time.
#[derive(Debug)]
pub(crate) struct Provider {
    pub config: ProviderConfig,
    cache: Mutex<Option<ListCache>>,
}

impl Provider {
    /// The models this provider allows; a listed provider asks its connector at most every 10
    /// minutes. A failed refresh keeps the last good list for another minute; without one the
    /// answer is `None`, for 10 seconds without asking again.
    pub async fn models(&self) -> Option<Vec<ModelInfo>> {
        if let Models::Static(models) = &self.config.models {
            return Some(models.clone());
        }
        // Held while listing, so callers that arrive meanwhile share the answer.
        let mut cache = self.cache.lock().await;
        if let Some(list) = &*cache
            && Instant::now() < list.expires
        {
            return list.models.clone();
        }
        let listed = self.list_models().await;
        let last = cache.take().and_then(|list| list.models);
        let keep = match (&listed, &last) {
            (Some(_), _) => LIST_TTL,
            (None, Some(_)) => LIST_RETRY,
            (None, None) => LIST_FAILED,
        };
        let models = listed.or(last);
        *cache = Some(ListCache {
            expires: Instant::now() + keep,
            models: models.clone(),
        });
        models
    }

    async fn list_models(&self) -> Option<Vec<ModelInfo>> {
        let listing = self.config.connector.list_models()?;
        let models = tokio::time::timeout(LIST_TIMEOUT, listing).await.ok()?;
        let valid =
            |m: &ModelInfo| !m.id.is_empty() && m.id.encode_utf16().count() <= MAX_LABEL_LEN;
        Some(models.ok()?.into_iter().filter(valid).collect())
    }

    /// The efforts a model accepts: its own, else the provider's.
    pub fn efforts(&self, model: &ModelInfo) -> Vec<Effort> {
        if model.efforts.is_empty() {
            self.config.efforts.clone()
        } else {
            distinct_efforts(&model.efforts)
        }
    }
}

/// Keep picker order and emit each protocol effort at most once.
fn distinct_efforts(efforts: &[Effort]) -> Vec<Effort> {
    let mut distinct = Vec::with_capacity(efforts.len().min(Effort::ALL.len()));
    for &effort in efforts {
        if !distinct.contains(&effort) {
            distinct.push(effort);
        }
    }
    distinct
}

/// A model's tags reduced to the protocol shape: at most 8 distinct lowercase codes.
pub(crate) fn model_tags(tags: &[String]) -> Vec<String> {
    let mut seen = BTreeSet::new();
    tags.iter()
        .filter(|tag| {
            tag.len() <= 32
                && tag.starts_with(|c: char| c.is_ascii_lowercase())
                && tag
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        })
        .filter(|tag| seen.insert(tag.as_str()))
        .take(MAX_TAGS)
        .cloned()
        .collect()
}

/// Everything the routes read.
#[derive(Debug)]
pub(crate) struct Settings {
    pub providers: Vec<Provider>,
    pub default_provider: Option<String>,
    pub tools: HashMap<String, Arc<dyn Tool>>,
    pub tool_order: Vec<String>,
    pub docs: Arc<CatalogDocs>,
    pub system: String,
    pub surface_id: String,
    pub store: Option<Arc<dyn ConversationStore>>,
    pub transcripts: Option<Arc<dyn TranscriptStore>>,
    pub history_append: Access,
    pub tools_access: Access,
    pub allowed_origins: Option<Vec<String>>,
    pub base_path: String,
    pub limits: Limits,
    pub reasoning: Reasoning,
}

/// Builds a [`LiveServer`]; see [`LiveServer::builder`].
pub struct LiveServerBuilder<H> {
    host: H,
    providers: Vec<ProviderConfig>,
    default_provider: Option<String>,
    tools: Vec<Arc<dyn Tool>>,
    docs: Option<CatalogDocs>,
    system: Option<String>,
    surface_id: String,
    store: Option<Arc<dyn ConversationStore>>,
    transcripts: Option<Arc<dyn TranscriptStore>>,
    shared_history: bool,
    history_append: Access,
    tools_access: Access,
    allowed_origins: Option<Vec<String>>,
    base_path: String,
    limits: Limits,
    reasoning: Reasoning,
}

impl<H> fmt::Debug for LiveServerBuilder<H> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("LiveServerBuilder")
            .field("providers", &self.providers.len())
            .field("tools", &self.tools.len())
            .field("base_path", &self.base_path)
            .finish_non_exhaustive()
    }
}

impl<H: Host> LiveServerBuilder<H> {
    pub(crate) fn new(host: H) -> Self {
        Self {
            host,
            providers: Vec::new(),
            default_provider: None,
            tools: Vec::new(),
            docs: None,
            system: None,
            surface_id: "live".to_owned(),
            store: None,
            transcripts: None,
            shared_history: false,
            history_append: Access::Authorized,
            tools_access: Access::Authorized,
            allowed_origins: None,
            base_path: String::new(),
            limits: Limits::default(),
            reasoning: Reasoning::Off,
        }
    }

    /// Adds a provider; the first is the default unless [`Self::default_provider`] names another.
    #[must_use]
    pub fn provider(mut self, provider: ProviderConfig) -> Self {
        self.providers.push(provider);
        self
    }

    /// The provider used when a request names none.
    #[must_use]
    pub fn default_provider(mut self, id: impl Into<String>) -> Self {
        self.default_provider = Some(id.into());
        self
    }

    /// Adds a host tool, offered to the model and served by `POST {base}/tools`.
    #[must_use]
    pub fn tool(mut self, tool: Arc<dyn Tool>) -> Self {
        self.tools.push(tool);
        self
    }

    /// The catalog reference `read_element_docs` answers; default: lyra-gen's live dashboard
    /// catalog.
    #[must_use]
    pub fn docs(mut self, docs: CatalogDocs) -> Self {
        self.docs = Some(docs);
        self
    }

    /// The system prompt; default [`DEFAULT_SYSTEM_PROMPT`].
    #[must_use]
    pub fn system(mut self, system: impl Into<String>) -> Self {
        self.system = Some(system.into());
        self
    }

    /// The surface id of generated views; default `live`.
    #[must_use]
    pub fn surface_id(mut self, surface_id: impl Into<String>) -> Self {
        self.surface_id = surface_id.into();
        self
    }

    /// Stores hosted turns and serves the history routes.
    #[must_use]
    pub fn store(mut self, store: Arc<dyn ConversationStore>) -> Self {
        self.store = Some(store);
        self
    }

    /// Keeps conversations on the server (stateful mode).
    #[must_use]
    pub fn transcripts(mut self, transcripts: Arc<dyn TranscriptStore>) -> Self {
        self.transcripts = Some(transcripts);
        self
    }

    /// States that every caller [`Host::authorize`] admits may list, read, export, delete and
    /// continue every stored conversation. Required with a store or transcripts unless
    /// [`Host::identifies_callers`] is `true`, where it has no effect.
    #[must_use]
    pub fn shared_history(mut self, shared: bool) -> Self {
        self.shared_history = shared;
        self
    }

    /// Whether `POST {base}/history` needs `authorize`; default authorized. Open it with
    /// [`Access::Public`] for browser-mode pages without a sign-in, and only with a
    /// [`Host::rate_limit`]: anyone can then store records.
    #[must_use]
    pub fn history_append(mut self, access: Access) -> Self {
        self.history_append = access;
        self
    }

    /// Whether `POST {base}/tools` needs `authorize`; default authorized.
    #[must_use]
    pub fn tools_access(mut self, access: Access) -> Self {
        self.tools_access = access;
        self
    }

    /// Origins allowed to call; another `Origin` header answers 403.
    #[must_use]
    pub fn allowed_origins(mut self, origins: Vec<String>) -> Self {
        self.allowed_origins = Some(origins);
        self
    }

    /// The path prefix of every route, for example `/api/live`.
    #[must_use]
    pub fn base_path(mut self, base_path: &str) -> Self {
        base_path
            .trim_end_matches('/')
            .clone_into(&mut self.base_path);
        self
    }

    /// The bounds.
    #[must_use]
    pub fn limits(mut self, limits: Limits) -> Self {
        self.limits = limits;
        self
    }

    /// Streams reasoning as `reasoning` events. Defaults to [`Reasoning::Off`].
    /// Anthropic supports titles and summaries. OpenAI Responses requests automatic summaries
    /// for either setting. Provider blocks in `done.history` or transcripts may contain these
    /// summaries even though display history records omit reasoning events.
    #[must_use]
    pub fn reasoning(mut self, reasoning: Reasoning) -> Self {
        self.reasoning = reasoning;
        self
    }

    /// Validates the configuration.
    ///
    /// # Errors
    ///
    /// [`ConfigError`] for a configuration that could never serve a request: neither a provider
    /// nor a tool, an unknown default provider, a provider without models, an unknown default
    /// model or effort, a repeated, reserved or invalid tool name, or a store or transcripts
    /// without a decision about whose conversations they are (see [`Self::shared_history`]).
    pub fn build(self) -> Result<LiveServer, ConfigError> {
        if self.providers.is_empty() && self.tools.is_empty() {
            return Err(ConfigError::new(
                "the server needs at least one provider or tool",
            ));
        }
        if (self.store.is_some() || self.transcripts.is_some())
            && !self.shared_history
            && !self.host.identifies_callers()
        {
            return Err(ConfigError::new(
                "the server stores conversations but does not know whose they are: implement Host::identify and Host::identifies_callers to keep them per caller, or call shared_history(true) to let every admitted caller read, continue and delete all of them",
            ));
        }
        if self.providers.len() > MAX_PROVIDERS {
            return Err(ConfigError::new(format!(
                "at most {MAX_PROVIDERS} providers may be configured"
            )));
        }
        let mut ids = BTreeSet::new();
        for provider in &self.providers {
            check_provider(provider)?;
            if !ids.insert(provider.id.clone()) {
                return Err(ConfigError::new(format!(
                    "provider {} is repeated",
                    provider.id
                )));
            }
        }
        let default_provider = self
            .default_provider
            .or_else(|| self.providers.first().map(|p| p.id.clone()));
        if let Some(id) = &default_provider
            && !ids.contains(id)
        {
            return Err(ConfigError::new("the default provider is not configured"));
        }
        let mut tools = HashMap::new();
        let mut tool_order = Vec::new();
        for tool in self.tools {
            let name = tool.name().to_owned();
            if !is_valid_tool_name(&name)
                || RESERVED_TOOLS.contains(&name.as_str())
                || tools.contains_key(&name)
            {
                return Err(ConfigError::new(format!(
                    "tool name {name} is invalid, reserved or repeated"
                )));
            }
            tool_order.push(name.clone());
            tools.insert(name, tool);
        }
        let settings = Settings {
            providers: self
                .providers
                .into_iter()
                .map(|config| Provider {
                    config,
                    cache: Mutex::new(None),
                })
                .collect(),
            default_provider,
            tools,
            tool_order,
            docs: Arc::new(self.docs.unwrap_or_else(CatalogDocs::default_catalog)),
            system: self
                .system
                .unwrap_or_else(|| DEFAULT_SYSTEM_PROMPT.to_owned()),
            surface_id: self.surface_id,
            store: self.store,
            transcripts: self.transcripts,
            history_append: self.history_append,
            tools_access: self.tools_access,
            allowed_origins: self.allowed_origins,
            base_path: self.base_path,
            limits: self.limits.clamped(),
            reasoning: self.reasoning,
        };
        Ok(LiveServer::new(self.host, settings))
    }
}

fn check_provider(provider: &ProviderConfig) -> Result<(), ConfigError> {
    let id = &provider.id;
    if id.is_empty() || id.encode_utf16().count() > MAX_LABEL_LEN {
        return Err(ConfigError::new(
            "a provider id must have 1 to 200 characters",
        ));
    }
    let offered: Vec<Effort> = match &provider.models {
        Models::Static(models) if models.is_empty() => {
            return Err(ConfigError::new(format!(
                "provider {id} needs at least one model"
            )));
        }
        Models::Static(models) => {
            if models
                .iter()
                .any(|m| m.id.is_empty() || m.id.encode_utf16().count() > MAX_LABEL_LEN)
            {
                return Err(ConfigError::new(format!(
                    "provider {id} has a model id outside 1 to {MAX_LABEL_LEN} characters"
                )));
            }
            if let Some(model) = &provider.default_model
                && !models.iter().any(|m| &m.id == model)
            {
                return Err(ConfigError::new(format!(
                    "provider {id} has an unknown default model"
                )));
            }
            provider
                .efforts
                .iter()
                .copied()
                .chain(models.iter().flat_map(|m| m.efforts.iter().copied()))
                .collect()
        }
        Models::Listed => Effort::ALL.to_vec(),
    };
    if let Some(effort) = provider.default_effort
        && !offered.contains(&effort)
    {
        return Err(ConfigError::new(format!(
            "provider {id} has a default effort no model offers"
        )));
    }
    Ok(())
}
