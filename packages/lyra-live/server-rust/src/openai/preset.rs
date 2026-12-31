//! The OpenAI-compatible provider presets: each endpoint's base URL, label and request options,
//! plus the loopback check behind [`OpenAiPreset::data_leaves_host`].

use super::wire::{BodyOptions, MaxTokensParam};
use super::{OpenAiCompatibleConnector, normalize_base_url};
use crate::connector::RetryPolicy;
use crate::settings::ConfigError;

/// A built-in OpenAI-compatible endpoint. Anthropic and native Gemini have their own connectors
/// and are not listed here.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[non_exhaustive]
pub enum OpenAiPreset {
    /// OpenAI (`openai`).
    OpenAi,
    /// Mistral AI (`mistral`).
    Mistral,
    /// DeepSeek (`deepseek`); server-side / proxy only (no browser CORS).
    DeepSeek,
    /// Kimi / Moonshot AI (`kimi`); server-side / proxy only (no browser CORS).
    Kimi,
    /// OVHcloud AI Endpoints (`ovh`).
    Ovh,
    /// Google Gemini through its OpenAI-compatible endpoint (`gemini-openai`).
    GeminiOpenAi,
    /// A local Ollama server (`ollama`); the key is optional.
    Ollama,
    /// A local vLLM server (`vllm`); the key is optional.
    Vllm,
    /// Any OpenAI-compatible endpoint (`custom`); it needs a base URL and the key is optional.
    Custom,
}

impl OpenAiPreset {
    /// Every preset, in the order the TypeScript package lists them.
    pub const ALL: [Self; 9] = [
        Self::OpenAi,
        Self::Mistral,
        Self::DeepSeek,
        Self::Kimi,
        Self::Ovh,
        Self::GeminiOpenAi,
        Self::Ollama,
        Self::Vllm,
        Self::Custom,
    ];

    /// The preset id, also the connector's provider name.
    #[must_use]
    pub fn id(self) -> &'static str {
        match self {
            Self::OpenAi => "openai",
            Self::Mistral => "mistral",
            Self::DeepSeek => "deepseek",
            Self::Kimi => "kimi",
            Self::Ovh => "ovh",
            Self::GeminiOpenAi => "gemini-openai",
            Self::Ollama => "ollama",
            Self::Vllm => "vllm",
            Self::Custom => "custom",
        }
    }

    /// Parses a preset id.
    #[must_use]
    pub fn parse(id: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|preset| preset.id() == id)
    }

    /// The English display name; brand names stay as they are.
    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Self::OpenAi => "OpenAI",
            Self::Mistral => "Mistral AI",
            Self::DeepSeek => "DeepSeek",
            Self::Kimi => "Kimi",
            Self::Ovh => "OVHcloud AI Endpoints",
            Self::GeminiOpenAi => "Google Gemini (OpenAI-compatible)",
            Self::Ollama => "Ollama (local)",
            Self::Vllm => "vLLM (local)",
            Self::Custom => "OpenAI-compatible",
        }
    }

    /// The API root for generation and model discovery. Empty for [`OpenAiPreset::Custom`].
    #[must_use]
    pub fn base_url(self) -> &'static str {
        match self {
            Self::OpenAi => "https://api.openai.com/v1",
            Self::Mistral => "https://api.mistral.ai/v1",
            Self::DeepSeek => "https://api.deepseek.com",
            Self::Kimi => "https://api.moonshot.ai/v1",
            Self::Ovh => "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1",
            Self::GeminiOpenAi => "https://generativelanguage.googleapis.com/v1beta/openai",
            Self::Ollama => "http://localhost:11434/v1",
            Self::Vllm => "http://localhost:8000/v1",
            Self::Custom => "",
        }
    }

    /// Where a user gets a key; empty when the server is the user's own.
    #[must_use]
    pub fn key_url(self) -> &'static str {
        match self {
            Self::OpenAi => "https://platform.openai.com/api-keys",
            Self::Mistral => "https://console.mistral.ai/api-keys",
            Self::DeepSeek => "https://platform.deepseek.com/api_keys",
            Self::Kimi => "https://platform.kimi.ai/console/api-keys",
            Self::Ovh => "https://endpoints.ai.cloud.ovh.net/",
            Self::GeminiOpenAi => "https://aistudio.google.com/apikey",
            Self::Ollama | Self::Vllm | Self::Custom => "",
        }
    }

    /// Whether the server is one the user runs, so the key is optional.
    #[must_use]
    pub fn is_self_hosted(self) -> bool {
        matches!(self, Self::Ollama | Self::Vllm | Self::Custom)
    }

    /// Whether questions and tool results sent to `base_url` leave the machine: false only for a
    /// self-hosted preset on a loopback host. A hosted provider always does, even through a local
    /// proxy.
    #[must_use]
    pub fn data_leaves_host(self, base_url: &str) -> bool {
        !self.is_self_hosted() || !is_loopback_url(base_url)
    }

    pub(super) fn body_options(self) -> BodyOptions {
        BodyOptions {
            include_usage: matches!(
                self,
                Self::OpenAi
                    | Self::DeepSeek
                    | Self::Kimi
                    | Self::GeminiOpenAi
                    | Self::Ollama
                    | Self::Vllm
            ),
            reasoning_effort: matches!(
                self,
                Self::OpenAi | Self::Mistral | Self::DeepSeek | Self::Kimi | Self::GeminiOpenAi
            ),
            default_reasoning_effort: None,
            prompt_cache_key: self == Self::Mistral,
            max_tokens_param: if matches!(self, Self::OpenAi | Self::Kimi) {
                MaxTokensParam::MaxCompletionTokens
            } else {
                MaxTokensParam::MaxTokens
            },
            strict_call_ids: self == Self::Mistral,
        }
    }

    /// The connector this preset describes, at `base_url` or the preset's own. Its provider name is
    /// the preset id. OpenAI uses Responses on `api.openai.com`. Other hosts and other presets
    /// use Chat Completions. Override the choice for a gateway with
    /// [`OpenAiCompatibleConnector::with_responses`] or [`OpenAiCompatibleConnector::with_chat_completions`].
    ///
    /// # Errors
    ///
    /// [`ConfigError`] when a hosted preset has no key, the base URL is missing (always for
    /// [`OpenAiPreset::Custom`] without one) or not `http`/`https`, or the HTTP client cannot be
    /// built.
    pub fn connector(
        self,
        api_key: Option<String>,
        base_url: Option<&str>,
    ) -> Result<OpenAiCompatibleConnector, ConfigError> {
        let api_key = api_key.filter(|key| !key.is_empty());
        if api_key.is_none() && !self.is_self_hosted() {
            return Err(ConfigError::new(
                "this OpenAI-compatible provider needs an API key",
            ));
        }
        let base_url = normalize_base_url(base_url.unwrap_or(self.base_url()))?;
        let mut connector = OpenAiCompatibleConnector::new(self.id(), api_key, &base_url)?;
        connector.responses = self == Self::OpenAi && super::official_host(&base_url);
        connector.options = BodyOptions {
            // Also for a gateway at a Mistral host.
            strict_call_ids: connector.options.strict_call_ids,
            ..self.body_options()
        };
        if self == Self::Mistral {
            connector.retry = RetryPolicy::mistral();
        }
        Ok(connector)
    }
}

/// True only for an `http`/`https` URL whose host is `127.0.0.1`, `localhost` or `::1`.
#[must_use]
pub fn is_loopback_url(url: &str) -> bool {
    let Ok(parsed) = reqwest::Url::parse(url) else {
        return false;
    };
    matches!(parsed.scheme(), "http" | "https")
        && matches!(parsed.host_str(), Some("127.0.0.1" | "localhost" | "[::1]"))
}
