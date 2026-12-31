//! OpenAI Responses and compatible Chat Completions connectors over HTTPS and SSE. Shared transport serves
//! OpenAI, Mistral, DeepSeek, Kimi (Moonshot AI), OVHcloud AI Endpoints, Gemini's compatibility
//! endpoint and self-hosted servers (Ollama, vLLM, llama.cpp and similar): the differences are
//! request options, and the stream reader tolerates the dialects.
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

#[cfg(test)]
use bytes::Bytes;
use futures::{Stream, StreamExt, stream};
use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, HeaderMap, HeaderValue};

use crate::connector::{
    BoxFuture, Connector, EventStream, HttpFailure, ModelInfo, ModelRequest, ProviderError,
    RetryPolicy, RetryUsage, StopReason, StreamEvent, is_retryable_http_failure,
    is_retryable_stream_error, is_visible_content_event, parse_retry_after, push_buffered_events,
    retry_delay,
};
use crate::settings::{ConfigError, MAX_TURN_TIMEOUT, is_plain_http_url};
use crate::sse::{self, SseError, SseEvent};
use crate::types::{Effort, ErrorCode, Json};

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
    retry: RetryPolicy,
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
            .field("retry", &self.retry)
            .field("responses", &self.responses)
            .finish_non_exhaustive()
    }
}

fn build_connector_client(base_url: &str) -> Result<reqwest::Client, ConfigError> {
    crate::http_client::build_for_url(base_url, |builder| {
        builder
            .connect_timeout(CONNECT_TIMEOUT)
            .read_timeout(READ_TIMEOUT)
    })
    .map_err(|_| ConfigError::new("the HTTP client could not be built"))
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
        let client = build_connector_client(&base_url)?;
        Ok(Self {
            responses: false,
            options: BodyOptions {
                strict_call_ids: is_mistral(provider_id, &base_url),
                ..BodyOptions::default()
            },
            retry: RetryPolicy::none(),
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

    /// Enables or disables sending `reasoning_effort` on Chat Completions requests.
    #[must_use]
    pub fn reasoning_effort(mut self, enabled: bool) -> Self {
        self.options.reasoning_effort = enabled;
        self
    }

    /// Sets the default reasoning effort used when a Chat Completions request omits `effort`.
    /// Passing `Some(_)` also enables sending `reasoning_effort`.
    #[must_use]
    pub fn default_reasoning_effort(mut self, effort: Option<Effort>) -> Self {
        self.options.default_reasoning_effort = effort;
        if effort.is_some() {
            self.options.reasoning_effort = true;
        }
        self
    }

    /// Enables or disables sending `prompt_cache_key` when a request carries one.
    #[must_use]
    pub fn prompt_cache_key(mut self, enabled: bool) -> Self {
        self.options.prompt_cache_key = enabled;
        self
    }

    /// Sets the bounded retry policy for transient overload and pre-output stream failures.
    /// Out-of-range values clamp to safe ceilings.
    #[must_use]
    pub fn retry_policy(mut self, policy: RetryPolicy) -> Self {
        self.retry = policy.clamped();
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

    pub(super) fn set_base_url(&mut self, url: &str) -> Result<(), ConfigError> {
        let base_url = normalize_base_url(url)?;
        self.client = build_connector_client(&base_url)?;
        self.base_url = base_url;
        Ok(())
    }
}

/// Maps failures to a code and status. Only Responses can refine a 400 using the error body.
async fn send(
    builder: reqwest::RequestBuilder,
    responses: bool,
    max_retry_delay: Duration,
) -> Result<reqwest::Response, HttpFailure> {
    let response = builder.send().await.map_err(|_| HttpFailure {
        error: ProviderError::new(ErrorCode::Network),
        retry_after: None,
    })?;
    let status = response.status();
    if status.is_success() {
        Ok(response)
    } else {
        let retry_after = parse_retry_after(response.headers(), max_retry_delay);
        let mut error = ProviderError::from_status(status.as_u16());
        if responses
            && status == reqwest::StatusCode::BAD_REQUEST
            && read_bounded_json(response, MAX_ERROR_BYTES)
                .await
                .is_some_and(|body| body["error"]["code"] == "context_length_exceeded")
        {
            error.code = ErrorCode::ContextFull;
        }
        Err(HttpFailure { error, retry_after })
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

#[cfg(test)]
struct ReadState<R> {
    sse: Option<SseStream>,
    reader: R,
    queue: VecDeque<Result<StreamEvent, ProviderError>>,
}

/// Neutral events `reader` finds in an SSE body. Any body or decoding failure is
/// `provider-stream`; the stream ends after its first error.
#[cfg(test)]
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

enum StreamPhase<R> {
    Connect {
        attempt: u32,
        light_retry: bool,
        delay: Option<Duration>,
    },
    Reading {
        attempt: u32,
        light_retry: bool,
        emitted_content: bool,
        pending_thinking: Vec<StreamEvent>,
        sse: SseStream,
        reader: Box<R>,
    },
    Done,
}

type AttemptFactory<R> = Box<dyn Fn(bool) -> (reqwest::RequestBuilder, R) + Send>;

struct RetryStreamState<R> {
    phase: StreamPhase<R>,
    queue: VecDeque<Result<StreamEvent, ProviderError>>,
    usage: RetryUsage,
    retry: RetryPolicy,
    can_downgrade: bool,
    responses: bool,
    make_attempt: AttemptFactory<R>,
}

fn record_dropped_usage(usage: &mut RetryUsage, events: &[StreamEvent]) {
    for event in events {
        if let StreamEvent::Usage(u) = event {
            usage.record(u.clone());
        }
    }
}

fn stream_with_retries<R: Reader>(
    retry: RetryPolicy,
    can_downgrade: bool,
    responses: bool,
    make_attempt: AttemptFactory<R>,
) -> EventStream {
    let state = RetryStreamState {
        phase: StreamPhase::Connect {
            attempt: 0,
            light_retry: false,
            delay: None,
        },
        queue: VecDeque::new(),
        usage: RetryUsage::default(),
        retry,
        can_downgrade,
        responses,
        make_attempt,
    };
    Box::pin(stream::unfold(state, |mut state| async move {
        loop {
            if let Some(item) = state.queue.pop_front() {
                return Some((item, state));
            }
            match std::mem::replace(&mut state.phase, StreamPhase::Done) {
                StreamPhase::Done => return None,
                StreamPhase::Connect {
                    attempt,
                    light_retry,
                    delay,
                } => {
                    if let Some(wait) = delay
                        && !wait.is_zero()
                    {
                        tokio::time::sleep(wait).await;
                    }
                    let (builder, reader) = (state.make_attempt)(light_retry);
                    match send(builder, state.responses, state.retry.max_delay).await {
                        Ok(response) => {
                            state.phase = StreamPhase::Reading {
                                attempt,
                                light_retry,
                                emitted_content: false,
                                pending_thinking: Vec::new(),
                                sse: Box::pin(sse::decode(
                                    Box::pin(response.bytes_stream()),
                                    R::LIMIT,
                                )),
                                reader: Box::new(reader),
                            };
                        }
                        Err(failure) => {
                            if attempt < state.retry.max_retries
                                && is_retryable_http_failure(&failure)
                            {
                                let wait = retry_delay(state.retry, attempt, failure.retry_after);
                                state.phase = StreamPhase::Connect {
                                    attempt: attempt + 1,
                                    light_retry,
                                    delay: Some(wait),
                                };
                            } else {
                                if let Some(u) = state.usage.flush_before_error() {
                                    state.queue.push_back(Ok(u));
                                }
                                state.queue.push_back(Err(failure.error));
                            }
                        }
                    }
                }
                StreamPhase::Reading {
                    attempt,
                    light_retry,
                    mut emitted_content,
                    mut pending_thinking,
                    mut sse,
                    mut reader,
                } => {
                    let next = sse.next().await;
                    let mut out = Vec::new();
                    let outcome = match next {
                        Some(Ok(event)) => reader
                            .feed_event(&event, &mut out)
                            .map(|flow| (flow == Flow::Done).then_some(flow)),
                        Some(Err(_)) => Err(wire::stream_failure()),
                        None => Ok(Some(Flow::More)),
                    };
                    let chunk_has_content = out.iter().any(is_visible_content_event);
                    match outcome {
                        Ok(None) => {
                            push_buffered_events(
                                out,
                                &mut emitted_content,
                                &mut pending_thinking,
                                &mut state.usage,
                                &mut state.queue,
                            );
                            state.phase = StreamPhase::Reading {
                                attempt,
                                light_retry,
                                emitted_content,
                                pending_thinking,
                                sse,
                                reader,
                            };
                        }
                        Ok(Some(flow)) => {
                            let had_visible = emitted_content || chunk_has_content;
                            match reader.finish(flow) {
                                Ok(final_events) => {
                                    let stop_reason =
                                        final_events.iter().find_map(|event| match event {
                                            StreamEvent::Stop { reason, .. } => Some(*reason),
                                            _ => None,
                                        });
                                    let has_calls = final_events
                                        .iter()
                                        .any(|event| matches!(event, StreamEvent::ToolCall { .. }));
                                    let has_text = final_events
                                        .iter()
                                        .any(|event| matches!(event, StreamEvent::TextDelta(_)));
                                    if !had_visible
                                        && !has_text
                                        && attempt < state.retry.max_retries
                                        && stop_reason == Some(StopReason::MaxTokens)
                                        && state.can_downgrade
                                    {
                                        record_dropped_usage(&mut state.usage, &out);
                                        record_dropped_usage(&mut state.usage, &final_events);
                                        state.usage.drop_attempt();
                                        state.phase = StreamPhase::Connect {
                                            attempt: attempt + 1,
                                            light_retry: true,
                                            delay: None,
                                        };
                                    } else if !had_visible
                                        && !has_text
                                        && attempt < state.retry.max_retries
                                        && stop_reason == Some(StopReason::ToolUse)
                                        && !has_calls
                                    {
                                        record_dropped_usage(&mut state.usage, &out);
                                        record_dropped_usage(&mut state.usage, &final_events);
                                        state.usage.drop_attempt();
                                        let next_light = light_retry
                                            || (state.can_downgrade
                                                && attempt + 1 == state.retry.max_retries);
                                        let wait = retry_delay(state.retry, attempt, None);
                                        state.phase = StreamPhase::Connect {
                                            attempt: attempt + 1,
                                            light_retry: next_light,
                                            delay: Some(wait),
                                        };
                                    } else {
                                        push_buffered_events(
                                            out.into_iter().chain(final_events),
                                            &mut emitted_content,
                                            &mut pending_thinking,
                                            &mut state.usage,
                                            &mut state.queue,
                                        );
                                        for event in pending_thinking.drain(..) {
                                            state.queue.push_back(Ok(event));
                                        }
                                    }
                                }
                                Err(error) => {
                                    if !had_visible
                                        && attempt < state.retry.max_retries
                                        && is_retryable_stream_error(error.code)
                                    {
                                        record_dropped_usage(&mut state.usage, &out);
                                        state.usage.drop_attempt();
                                        let next_light = light_retry
                                            || (state.can_downgrade
                                                && attempt + 1 == state.retry.max_retries);
                                        let wait = retry_delay(state.retry, attempt, None);
                                        state.phase = StreamPhase::Connect {
                                            attempt: attempt + 1,
                                            light_retry: next_light,
                                            delay: Some(wait),
                                        };
                                    } else {
                                        if had_visible {
                                            push_buffered_events(
                                                out,
                                                &mut emitted_content,
                                                &mut pending_thinking,
                                                &mut state.usage,
                                                &mut state.queue,
                                            );
                                        } else {
                                            record_dropped_usage(&mut state.usage, &out);
                                        }
                                        if let Some(u) = state.usage.flush_before_error() {
                                            state.queue.push_back(Ok(u));
                                        }
                                        state.queue.push_back(Err(error));
                                    }
                                }
                            }
                        }
                        Err(error) => {
                            if !emitted_content
                                && !chunk_has_content
                                && attempt < state.retry.max_retries
                                && is_retryable_stream_error(error.code)
                            {
                                record_dropped_usage(&mut state.usage, &out);
                                state.usage.drop_attempt();
                                let next_light = light_retry
                                    || (state.can_downgrade
                                        && attempt + 1 == state.retry.max_retries);
                                let wait = retry_delay(state.retry, attempt, None);
                                state.phase = StreamPhase::Connect {
                                    attempt: attempt + 1,
                                    light_retry: next_light,
                                    delay: Some(wait),
                                };
                            } else {
                                if emitted_content || chunk_has_content {
                                    push_buffered_events(
                                        out,
                                        &mut emitted_content,
                                        &mut pending_thinking,
                                        &mut state.usage,
                                        &mut state.queue,
                                    );
                                } else {
                                    record_dropped_usage(&mut state.usage, &out);
                                }
                                if let Some(u) = state.usage.flush_before_error() {
                                    state.queue.push_back(Ok(u));
                                }
                                state.queue.push_back(Err(error));
                            }
                        }
                    }
                }
            }
        }
    }))
}

impl OpenAiCompatibleConnector {
    fn post_with<R: Reader>(
        &self,
        endpoint: &'static str,
        make_body: impl Fn(bool) -> Json + Send + 'static,
        make_reader: impl Fn() -> R + Send + 'static,
        can_downgrade: bool,
    ) -> EventStream {
        let client = self.client.clone();
        let url = format!("{}/{endpoint}", self.base_url);
        let headers = self.headers.clone();
        let retry = self.retry;
        stream_with_retries(
            retry,
            can_downgrade,
            endpoint == "responses",
            Box::new(move |light_retry| {
                let builder = client
                    .post(&url)
                    .headers(headers.clone())
                    .body(make_body(light_retry).to_string());
                (builder, make_reader())
            }),
        )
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
        let provider = self.provider.clone();
        let options = self.options;
        let can_downgrade = self.retry.downgrade_effort_on_retry
            && wire::can_downgrade_reasoning_effort(&request, options);
        let request_for_reader = request.clone();
        self.post_with(
            "chat/completions",
            move |light_retry| wire::request_body_for(&request, &provider, options, light_retry),
            move || ChunkReader::for_request(&request_for_reader),
            can_downgrade,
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
            let response = send(builder, false, Duration::ZERO)
                .await
                .map_err(|failure| failure.error)?;
            read_models(response, list).await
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
