//! OpenAI Responses and compatible Chat Completions connectors over HTTPS and SSE. Shared transport serves
//! OpenAI, Mistral, OVHcloud AI Endpoints, Gemini's compatibility endpoint and self-hosted servers
//! (Ollama, vLLM, llama.cpp and similar): the differences are request options, and the stream
//! reader tolerates the dialects.
//!
//! Self-hosted servers: vLLM needs `--enable-auto-tool-choice --tool-call-parser <parser>` for
//! tool calls. A server that rejects a tools request fails with `provider-rejected`.

mod preset;
mod responses;
mod wire;

use std::collections::VecDeque;
use std::fmt;
use std::pin::Pin;
use std::time::Duration;

use bytes::Bytes;
use futures::{Stream, StreamExt, stream};
use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, HeaderMap, HeaderValue};

use crate::connector::{
    BoxFuture, Connector, EventStream, ModelInfo, ModelRequest, ProviderError, StreamEvent,
};
use crate::settings::{ConfigError, MAX_TURN_TIMEOUT, is_plain_http_url};
use crate::sse::{self, SseError, SseEvent};
use crate::types::{ErrorCode, Json};

pub use preset::{OpenAiPreset, is_loopback_url};
pub use responses::OpenAiResponsesConnector;
use wire::{BodyOptions, ChunkReader, Flow, MaxTokensParam};

/// Ceiling for a model-list response body.
const MAX_MODELS_BYTES: usize = 4_194_304;
const MAX_ERROR_BYTES: usize = 16_384;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
/// Also covers the wait for the first token, which a self-hosted model can need minutes for, so it
/// never ends a request before the turn timeout does.
const READ_TIMEOUT: Duration = MAX_TURN_TIMEOUT;
const MODELS_TIMEOUT: Duration = Duration::from_secs(30);

/// An OpenAI-compatible connector. Its constructor selects Chat Completions. The OpenAI preset
/// selects Responses on the official host. Requests carry only
/// `Authorization` (when a key is given) and `Content-Type`. Every failure is a [`ProviderError`]
/// naming only a code and HTTP status. Its `Debug` output never shows the key.
#[derive(Clone)]
pub struct OpenAiCompatibleConnector {
    provider: String,
    base_url: String,
    headers: HeaderMap,
    client: reqwest::Client,
    options: BodyOptions,
    responses: bool,
}

impl fmt::Debug for OpenAiCompatibleConnector {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("OpenAiCompatibleConnector")
            .field("provider", &self.provider)
            .field("base_url", &self.base_url)
            .field(
                "api_key",
                &self
                    .headers
                    .contains_key(AUTHORIZATION)
                    .then_some("<redacted>"),
            )
            .field("options", &self.options)
            .field("responses", &self.responses)
            .finish_non_exhaustive()
    }
}

/// A trimmed `http`/`https` base URL without trailing slashes.
fn normalize_base_url(value: &str) -> Result<String, ConfigError> {
    let trimmed = value.trim();
    if !is_plain_http_url(trimmed) {
        return Err(ConfigError::new(
            "the OpenAI-compatible connector needs an http or https base URL without credentials, query or fragment",
        ));
    }
    Ok(trimmed.trim_end_matches('/').to_owned())
}

impl OpenAiCompatibleConnector {
    /// A connector named `provider_id` (for example a preset id) for the API root `base_url`
    /// (for example `https://api.openai.com/v1`). The key is sent as `Authorization: Bearer` to
    /// `base_url` only; `None` or an empty key omits the header, for self-hosted servers that run
    /// without one. The request options start at the plainest dialect: `max_tokens`, no usage
    /// chunk, no effort, and strict tool-call ids for Mistral only; [`OpenAiPreset::connector`]
    /// applies a preset's options.
    ///
    /// # Errors
    ///
    /// [`ConfigError`] when the provider id is empty, the base URL is not `http`/`https` or
    /// carries credentials, a query or a fragment, the key cannot be a header value, or the HTTP
    /// client cannot be built.
    pub fn new(
        provider_id: &str,
        api_key: Option<String>,
        base_url: &str,
    ) -> Result<Self, ConfigError> {
        if provider_id.is_empty() {
            return Err(ConfigError::new(
                "the OpenAI-compatible connector needs a provider name",
            ));
        }
        let base_url = normalize_base_url(base_url)?;
        let mut headers = HeaderMap::new();
        headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
        if let Some(key) = api_key.filter(|key| !key.is_empty()) {
            let mut value = HeaderValue::try_from(format!("Bearer {key}")).map_err(|_| {
                ConfigError::new("the API key holds characters a header cannot carry")
            })?;
            value.set_sensitive(true);
            headers.insert(AUTHORIZATION, value);
        }
        let client = crate::http_client::build(|builder| {
            builder
                .connect_timeout(CONNECT_TIMEOUT)
                .read_timeout(READ_TIMEOUT)
                .redirect(reqwest::redirect::Policy::none())
        })
        .map_err(|_| ConfigError::new("the HTTP client could not be built"))?;
        Ok(Self {
            responses: false,
            options: BodyOptions {
                strict_call_ids: is_mistral(provider_id, &base_url),
                ..BodyOptions::default()
            },
            provider: provider_id.to_owned(),
            base_url,
            headers,
            client,
        })
    }

    /// Metadata for a configured model. Only the Responses API supplies model-specific efforts.
    #[must_use]
    pub fn model_info(&self, id: &str) -> ModelInfo {
        let mut info = ModelInfo::new(id, id);
        if self.responses {
            info.efforts = responses::model_efforts(id).to_vec();
        }
        info
    }

    /// Use the Responses API even at a custom base URL. Chat Completions options are ignored.
    #[must_use]
    pub fn with_responses(mut self) -> Self {
        self.responses = true;
        self
    }

    /// Use Chat Completions even on the OpenAI host. No request is retried on another API.
    #[must_use]
    pub fn with_chat_completions(mut self) -> Self {
        self.responses = false;
        self
    }

    /// Asks for a final usage chunk with `stream_options.include_usage`.
    #[must_use]
    pub fn with_usage_chunk(mut self) -> Self {
        self.options.include_usage = true;
        self
    }

    /// Sends the effort as `reasoning_effort`; efforts above `high` are clamped to `high`.
    #[must_use]
    pub fn with_reasoning_effort(mut self) -> Self {
        self.options.reasoning_effort = true;
        self
    }

    /// Sends the output-token cap as `max_completion_tokens` instead of `max_tokens`.
    #[must_use]
    pub fn with_max_completion_tokens(mut self) -> Self {
        self.options.max_tokens_param = MaxTokensParam::MaxCompletionTokens;
        self
    }

    /// Sends every tool-call id as nine letters and digits, the only form Mistral accepts; ids
    /// another provider gave are renamed. The provider `mistral` and a `mistral.ai` host do so
    /// already; call it for a gateway to Mistral or a self-hosted server that checks ids the same
    /// way.
    #[must_use]
    pub fn with_strict_call_ids(mut self) -> Self {
        self.options.strict_call_ids = true;
        self
    }

    /// The normalized API root.
    #[must_use]
    pub fn base_url(&self) -> &str {
        &self.base_url
    }
}

/// Maps failures to a code and status. Only Responses can refine a 400 using the error body.
async fn send(
    builder: reqwest::RequestBuilder,
    responses: bool,
) -> Result<reqwest::Response, ProviderError> {
    let response = builder
        .send()
        .await
        .map_err(|_| ProviderError::new(ErrorCode::Network))?;
    let status = response.status();
    if status.is_success() {
        Ok(response)
    } else {
        let mut error = ProviderError::from_status(status.as_u16());
        if responses
            && status == reqwest::StatusCode::BAD_REQUEST
            && read_bounded_json(response, MAX_ERROR_BYTES)
                .await
                .is_some_and(|body| body["error"]["code"] == "context_length_exceeded")
        {
            error.code = ErrorCode::ContextFull;
        }
        Err(error)
    }
}

type SseStream = Pin<Box<dyn Stream<Item = Result<SseEvent, SseError>> + Send>>;

fn official_host(url: &str) -> bool {
    reqwest::Url::parse(url).is_ok_and(|parsed| parsed.host_str() == Some("api.openai.com"))
}

/// Whether `provider_id` or the host of `base_url` is Mistral's, which checks tool-call ids.
fn is_mistral(provider_id: &str, base_url: &str) -> bool {
    provider_id == OpenAiPreset::Mistral.id()
        || reqwest::Url::parse(base_url).is_ok_and(|url| {
            url.host_str()
                .is_some_and(|host| host == "mistral.ai" || host.ends_with(".mistral.ai"))
        })
}

trait Reader: Default + Send + 'static {
    const LIMIT: usize = sse::DEFAULT_MAX_EVENT_BYTES;

    fn feed(&mut self, data: &str, out: &mut Vec<StreamEvent>) -> Result<Flow, ProviderError>;
    fn feed_event(
        &mut self,
        event: &SseEvent,
        out: &mut Vec<StreamEvent>,
    ) -> Result<Flow, ProviderError> {
        self.feed(&event.data, out)
    }
    fn finish(self, flow: Flow) -> Result<Vec<StreamEvent>, ProviderError>;
}

struct ReadState<R> {
    sse: Option<SseStream>,
    reader: R,
    queue: VecDeque<Result<StreamEvent, ProviderError>>,
}

/// Neutral events `reader` finds in an SSE body. Any body or decoding failure is
/// `provider-stream`; the stream ends after its first error.
fn read_events<S, E: 'static, R: Reader>(
    body: S,
    reader: R,
) -> impl Stream<Item = Result<StreamEvent, ProviderError>> + Send
where
    S: Stream<Item = Result<Bytes, E>> + Send + Unpin + 'static,
{
    let state = ReadState {
        sse: Some(Box::pin(sse::decode(body, R::LIMIT))),
        reader,
        queue: VecDeque::new(),
    };
    stream::unfold(state, |mut state| async move {
        loop {
            if let Some(item) = state.queue.pop_front() {
                return Some((item, state));
            }
            let next = state.sse.as_mut()?.next().await;
            let mut out = Vec::new();
            let outcome = match next {
                Some(Ok(event)) => state
                    .reader
                    .feed_event(&event, &mut out)
                    .map(|flow| (flow == Flow::Done).then_some(flow)),
                Some(Err(_)) => Err(wire::stream_failure()),
                None => Ok(Some(Flow::More)),
            };
            state.queue.extend(out.into_iter().map(Ok));
            match outcome {
                Ok(None) => {}
                Ok(Some(flow)) => {
                    state.sse = None;
                    match std::mem::take(&mut state.reader).finish(flow) {
                        Ok(events) => state.queue.extend(events.into_iter().map(Ok)),
                        Err(error) => state.queue.push_back(Err(error)),
                    }
                }
                Err(error) => {
                    state.sse = None;
                    state.queue.push_back(Err(error));
                }
            }
        }
    })
}

impl OpenAiCompatibleConnector {
    fn post(&self, endpoint: &str, body: Json, mut reader: impl Reader) -> EventStream {
        let builder = self
            .client
            .post(format!("{}/{endpoint}", self.base_url))
            .headers(self.headers.clone())
            .body(body.to_string());
        let response = stream::once(send(builder, endpoint == "responses"));
        Box::pin(response.flat_map(move |response| match response {
            Ok(response) => {
                let reader = std::mem::take(&mut reader);
                read_events(Box::pin(response.bytes_stream()), reader).boxed()
            }
            Err(error) => stream::iter([Err(error)]).boxed(),
        }))
    }
}

impl Connector for OpenAiCompatibleConnector {
    fn provider(&self) -> &str {
        &self.provider
    }

    fn stream(&self, request: ModelRequest) -> EventStream {
        if self.responses {
            return responses::stream(self, &request, responses::body(&request, self, false));
        }
        self.post(
            "chat/completions",
            wire::request_body(&request, &self.provider, self.options),
            ChunkReader::after(&request.messages),
        )
    }

    fn list_models(&self) -> Option<BoxFuture<'_, Result<Vec<ModelInfo>, ProviderError>>> {
        let builder = self
            .client
            .get(format!("{}/models", self.base_url))
            .headers(self.headers.clone())
            .timeout(MODELS_TIMEOUT);
        let list = if self.responses {
            wire::ModelList::Responses {
                official: official_host(self.base_url()),
            }
        } else {
            wire::ModelList::Chat
        };
        Some(Box::pin(async move {
            read_models(send(builder, false).await?, list).await
        }))
    }
}

/// A model-list body: byte-capped and parsed, or `provider-rejected` with the status.
async fn read_models(
    response: reqwest::Response,
    list: wire::ModelList,
) -> Result<Vec<ModelInfo>, ProviderError> {
    let rejected = ProviderError {
        code: ErrorCode::ProviderRejected,
        status: Some(response.status().as_u16()),
    };
    let body = read_bounded_json(response, MAX_MODELS_BYTES)
        .await
        .ok_or(rejected)?;
    Ok(wire::models_from(&body, list))
}

async fn read_bounded_json(response: reqwest::Response, limit: usize) -> Option<Json> {
    if response
        .content_length()
        .is_some_and(|length| length > limit as u64)
    {
        return None;
    }
    let mut body = Vec::new();
    let mut chunks = response.bytes_stream();
    while let Some(chunk) = chunks.next().await {
        let chunk = chunk.ok()?;
        if chunk.len() > limit - body.len() {
            return None;
        }
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).ok()
}

#[cfg(test)]
mod tests;
