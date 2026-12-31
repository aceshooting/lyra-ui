//! A Rust server for the `lyra-live/1` protocol (`packages/lyra-live/docs/protocol.md`), the
//! wire contract `<lr-live-chat mode="server">` speaks.
//!
//! It serves `GET /config`, the streamed `POST /chat`, `POST /tools`,
//! `POST /dashboard-result` and, with a conversation store, the history routes. Rust cannot run
//! lyra-gen, so it always declares `dashboardValidation: "client"`: each `render_dashboard` call
//! becomes a `dashboard-candidate` event that the element validates against its own catalog and
//! answers on `POST /dashboard-result`. Provider keys stay inside their connectors; no response,
//! event, record or log line carries one.
//!
//! # Examples
//!
//! ```no_run
//! use std::sync::Arc;
//! use lyra_live_server::{AnthropicConnector, LiveServer, ModelInfo, OpenHost, ProviderConfig};
//!
//! # async fn run() -> Result<(), Box<dyn std::error::Error>> {
//! let connector = AnthropicConnector::new("key from the environment", "2023-06-01")?;
//! let server = LiveServer::builder(OpenHost)
//!     .provider(ProviderConfig::new("anthropic", Arc::new(connector))
//!         .models(vec![ModelInfo::new("claude-sonnet-5-5", "Claude Sonnet 5.5")]))
//!     .base_path("/api/live")
//!     .build()?;
//! let listener = tokio::net::TcpListener::bind("127.0.0.1:8787").await?;
//! server.serve(listener).await?;
//! # Ok(())
//! # }
//! ```

mod agent;
mod anthropic;
mod call_ids;
mod chat;
mod claims;
mod connector;
mod dashboard;
mod docs;
mod file_store;
mod history;
mod host;
mod http;
mod http_client;
mod locale;
mod login;
#[cfg(feature = "open-data")]
pub mod open_data;
mod openai;
mod rate_limit;
mod schema;
mod scripted;
mod server;
mod session;
mod settings;
mod sse;
#[cfg(test)]
mod test_upstream;
mod tool;
mod types;
mod view_context;

pub use anthropic::{AnthropicConnector, AnthropicServerTool};
pub use connector::{
    BoxFuture, Connector, EventStream, ModelInfo, ModelRequest, ProviderError, RetryPolicy,
    StopReason, StreamEvent, ToolSpec,
};
pub use docs::CatalogDocs;
pub use file_store::FileStore;
pub use history::{
    ConversationStore, HistoryRecord, HistorySummary, ListQuery, MemoryStore, Mode, OwnerScope,
    RecordDashboard, RecordToolCall, StoreError, Transcript, TranscriptStore,
    validate_history_record,
};
pub use host::{
    Access, AuthVerdict, ChatBody, DashboardCheck, DashboardCheckContext, DashboardSource, Host,
    OpenHost, Outcome, RateGrant, RateLimitKind, RateVerdict, RequestExtensions,
    RequestExtensionsBuilder, RequestInfo, TurnOptions, TurnReport,
};
pub use http_client::ca_certificates_missing;
pub use login::{AddressSource, LoginEvent, PasswordLogin};
pub use openai::{
    OpenAiCompatibleConnector, OpenAiPreset, OpenAiResponsesConnector, is_loopback_url,
};
pub use rate_limit::SlidingWindowLimiter;
pub use schema::validate as validate_schema;
pub use scripted::ScriptedConnector;
pub use server::{LiveServer, serve};
pub use session::{PasswordSessions, Session};
pub use settings::{
    ConfigError, DEFAULT_SYSTEM_PROMPT, DrawReminderConfig, Limits, LiveServerBuilder, Models,
    ProviderConfig, TurnEndings, WrapUpConfig,
};
pub use tool::{
    Tool, ToolContext, ToolDashboard, ToolError, ToolOutput, ToolResult, is_valid_tool_name,
    run_tool, truncate,
};
pub use types::{
    Effort, ErrorCode, Json, Message, Part, Reasoning, Role, ToolState, Usage, WireEvent,
};

/// The `/config` protocol identifier this server speaks.
pub const PROTOCOL: &str = "lyra-live/1";
