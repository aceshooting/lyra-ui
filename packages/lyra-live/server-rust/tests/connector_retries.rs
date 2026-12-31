//! End-to-end HTTP and SSE retry behavior for OpenAI-compatible (including Mistral) and Anthropic
//! connectors: `Retry-After` clamping, bounded exponential backoff, cancellation during backoff,
//! pre-output stream error / length-cut retries, and the strict invariant that retries never run
//! once any visible output or provider block has been yielded.

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::Router;
use axum::body::Bytes;
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::IntoResponse;
use axum::routing::post;
use futures::StreamExt;
use lyra_live_server::{
    AnthropicConnector, Connector, Effort, ErrorCode, Json, Message, ModelRequest, OpenAiPreset,
    Reasoning, RetryPolicy, Role, StopReason, StreamEvent, Usage,
};

const ANTHROPIC_OK: &str = concat!(
    "event: message_start\n",
    "data: {\"type\":\"message_start\",\"message\":{\"usage\":{\"input_tokens\":10,\"output_tokens\":0}}}\n\n",
    "event: content_block_start\n",
    "data: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}}\n\n",
    "event: content_block_delta\n",
    "data: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"Recovered.\"}}\n\n",
    "event: content_block_stop\n",
    "data: {\"type\":\"content_block_stop\",\"index\":0}\n\n",
    "event: message_delta\n",
    "data: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\"},\"usage\":{\"output_tokens\":4}}\n\n",
    "event: message_stop\n",
    "data: {\"type\":\"message_stop\"}\n\n",
);

const MISTRAL_OK: &str = concat!(
    "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"Recovered.\"},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":10,\"completion_tokens\":4}}\n\n",
    "data: [DONE]\n\n",
);

struct ScriptedReply {
    status: u16,
    retry_after: Option<&'static str>,
    body: String,
}

impl ScriptedReply {
    fn status(status: u16, retry_after: Option<&'static str>) -> Self {
        Self {
            status,
            retry_after,
            body: String::new(),
        }
    }

    fn sse(body: impl Into<String>) -> Self {
        Self {
            status: 200,
            retry_after: None,
            body: body.into(),
        }
    }
}

async fn spawn_upstream(
    path: &'static str,
    replies: Vec<ScriptedReply>,
) -> (String, Arc<Mutex<Vec<Json>>>, tokio::task::JoinHandle<()>) {
    let seen = Arc::new(Mutex::new(Vec::new()));
    let queue = Arc::new(Mutex::new(std::collections::VecDeque::from(replies)));
    let seen_clone = Arc::clone(&seen);
    let app = Router::new().route(
        path,
        post(move |body: Bytes| {
            let seen = Arc::clone(&seen_clone);
            let queue = Arc::clone(&queue);
            async move {
                let parsed: Json = serde_json::from_slice(&body).unwrap_or(Json::Null);
                seen.lock().unwrap().push(parsed);
                let reply = queue
                    .lock()
                    .unwrap()
                    .pop_front()
                    .unwrap_or_else(|| ScriptedReply::status(500, None));
                let mut headers = HeaderMap::new();
                headers.insert(
                    "content-type",
                    HeaderValue::from_static("text/event-stream"),
                );
                if let Some(after) = reply.retry_after {
                    headers.insert("retry-after", HeaderValue::from_str(after).unwrap());
                }
                (
                    StatusCode::from_u16(reply.status).unwrap(),
                    headers,
                    reply.body,
                )
                    .into_response()
            }
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    (url, seen, handle)
}

fn fast_policy(max_retries: u32, downgrade_effort_on_retry: bool) -> RetryPolicy {
    RetryPolicy {
        max_retries,
        base_delay: Duration::from_millis(10),
        max_delay: Duration::from_millis(40),
        downgrade_effort_on_retry,
    }
}

fn request(model: &str, effort: Option<Effort>, reasoning: Reasoning) -> ModelRequest {
    ModelRequest {
        model: model.into(),
        system: "System.".into(),
        messages: vec![Message::text(Role::User, "Hi")],
        tools: vec![],
        max_tokens: 1000,
        effort,
        reasoning,
        server_tools: false,
        prompt_cache_key: Some("conv-12345678".into()),
    }
}

#[tokio::test]
async fn mistral_retries_transient_http_overload_and_respects_retry_after() {
    let (url, seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![
            ScriptedReply::status(429, Some("0")),
            ScriptedReply::status(503, Some("999")),
            ScriptedReply::sse(MISTRAL_OK),
        ],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap()
        .retry_policy(fast_policy(2, true));
    let started = Instant::now();
    let events: Vec<_> = connector
        .stream(request(
            "mistral-large-4-0",
            Some(Effort::High),
            Reasoning::Off,
        ))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    assert!(
        started.elapsed() < Duration::from_secs(2),
        "Retry-After 999 must clamp to max_delay (40ms)"
    );
    assert_eq!(seen.lock().unwrap().len(), 3);
    // HTTP overload retries preserve the configured effort and prompt_cache_key.
    for body in seen.lock().unwrap().iter() {
        assert_eq!(body["reasoning_effort"], "high");
        assert_eq!(body["prompt_cache_key"], "conv-12345678");
    }
    assert!(events.contains(&StreamEvent::TextDelta("Recovered.".into())));
    assert!(matches!(
        events.last(),
        Some(StreamEvent::Stop {
            reason: StopReason::End,
            ..
        })
    ));
}

#[tokio::test]
async fn mistral_retries_pre_text_length_cut_with_light_effort_and_never_retries_after_text() {
    let rambling_cut = concat!(
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":[{\"type\":\"thinking\",\"thinking\":[{\"type\":\"text\",\"text\":\"long thought\"}]}]},\"finish_reason\":null}]}\n\n",
        "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"length\"}],\"usage\":{\"prompt_tokens\":10,\"completion_tokens\":9000}}\n\n",
        "data: [DONE]\n\n",
    );
    // Small 4, Medium 3.5 and their -latest aliases downgrade to "none"; Large 4 downgrades to "low".
    for (model, expected_light) in [
        ("mistral-small-2603", "none"),
        ("mistral-medium-3-5", "none"),
        ("mistral-medium-3-5-2603", "none"),
        ("mistral-small-latest", "none"),
        ("Mistral-Medium-Latest", "none"),
        ("mistral-large-4-0", "low"),
    ] {
        let (url, seen, server) = spawn_upstream(
            "/v1/chat/completions",
            vec![
                ScriptedReply::sse(rambling_cut),
                ScriptedReply::sse(MISTRAL_OK),
            ],
        )
        .await;
        let connector = OpenAiPreset::Mistral
            .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
            .unwrap()
            .retry_policy(fast_policy(2, true));
        let events: Vec<_> = connector
            .stream(request(model, Some(Effort::High), Reasoning::Off))
            .collect::<Vec<_>>()
            .await
            .into_iter()
            .collect::<Result<_, _>>()
            .unwrap();
        server.abort();
        let bodies = seen.lock().unwrap();
        assert_eq!(bodies.len(), 2, "{model}");
        assert_eq!(bodies[0]["reasoning_effort"], "high");
        assert_eq!(bodies[1]["reasoning_effort"], expected_light);
        assert_eq!(
            events
                .iter()
                .filter(|e| matches!(e, StreamEvent::TextDelta(_)))
                .count(),
            1
        );
    }

    // When Reasoning::Summary is enabled, ReasoningDelta IS visible output: never retry!
    let (url, seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![
            ScriptedReply::sse(rambling_cut),
            ScriptedReply::sse(MISTRAL_OK),
        ],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap()
        .retry_policy(fast_policy(2, true));
    let events: Vec<_> = connector
        .stream(request(
            "mistral-large-4-0",
            Some(Effort::High),
            Reasoning::Summary,
        ))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    assert_eq!(seen.lock().unwrap().len(), 1);
    assert!(events.contains(&StreamEvent::ReasoningDelta("long thought".into())));
    assert!(matches!(
        events.last(),
        Some(StreamEvent::Stop {
            reason: StopReason::MaxTokens,
            ..
        })
    ));

    // Once TextDelta is emitted, a mid-stream error must NEVER retry.
    let mid_stream_fail = concat!(
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"Partial\"},\"finish_reason\":null}]}\n\n",
        "data: {\"object\":\"error\",\"type\":\"server_error\",\"message\":\"boom\"}\n\n",
    );
    let (url, seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![
            ScriptedReply::sse(mid_stream_fail),
            ScriptedReply::sse(MISTRAL_OK),
        ],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap()
        .retry_policy(fast_policy(2, true));
    let items: Vec<_> = connector
        .stream(request(
            "mistral-large-4-0",
            Some(Effort::High),
            Reasoning::Off,
        ))
        .collect()
        .await;
    server.abort();
    assert_eq!(seen.lock().unwrap().len(), 1);
    assert_eq!(items[0], Ok(StreamEvent::TextDelta("Partial".into())));
    assert_eq!(
        items[1].as_ref().unwrap_err().code,
        ErrorCode::ProviderUnavailable
    );
}

#[tokio::test]
async fn anthropic_retries_transient_http_and_pre_content_stream_overload_only() {
    let pre_content_overload = concat!(
        "event: message_start\n",
        "data: {\"type\":\"message_start\",\"message\":{\"usage\":{\"input_tokens\":10,\"output_tokens\":0}}}\n\n",
        "event: error\n",
        "data: {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\",\"message\":\"busy\"}}\n\n",
    );
    let (url, seen, server) = spawn_upstream(
        "/v1/messages",
        vec![
            ScriptedReply::status(529, Some("0")),
            ScriptedReply::sse(pre_content_overload),
            ScriptedReply::sse(ANTHROPIC_OK),
        ],
    )
    .await;
    let connector = AnthropicConnector::new("sk-ant-test", "2023-06-01")
        .unwrap()
        .base_url(&url)
        .unwrap()
        .retry_policy(fast_policy(2, false));
    let events: Vec<_> = connector
        .stream(request("claude-sonnet-5-5", None, Reasoning::Off))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    assert_eq!(seen.lock().unwrap().len(), 3);
    assert!(events.contains(&StreamEvent::TextDelta("Recovered.".into())));

    // Never retry 401/400 or mid-stream error after visible text.
    let mid_stream_overload = concat!(
        "event: message_start\n",
        "data: {\"type\":\"message_start\",\"message\":{\"usage\":{\"input_tokens\":10,\"output_tokens\":0}}}\n\n",
        "event: content_block_start\n",
        "data: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"Shown\"}}\n\n",
        "event: error\n",
        "data: {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\"}}\n\n",
    );
    let (url, seen, server) = spawn_upstream(
        "/v1/messages",
        vec![
            ScriptedReply::sse(mid_stream_overload),
            ScriptedReply::sse(ANTHROPIC_OK),
        ],
    )
    .await;
    let connector = AnthropicConnector::new("sk-ant-test", "2023-06-01")
        .unwrap()
        .base_url(&url)
        .unwrap()
        .retry_policy(fast_policy(2, false));
    let items: Vec<_> = connector
        .stream(request("claude-sonnet-5-5", None, Reasoning::Off))
        .collect()
        .await;
    server.abort();
    assert_eq!(seen.lock().unwrap().len(), 1);
    assert!(items.contains(&Ok(StreamEvent::TextDelta("Shown".into()))));
    assert_eq!(
        items.last().unwrap().as_ref().unwrap_err().code,
        ErrorCode::ProviderRateLimit
    );

    // 401 is never retried even with retries enabled.
    let (url, seen, server) = spawn_upstream(
        "/v1/messages",
        vec![
            ScriptedReply::status(401, None),
            ScriptedReply::sse(ANTHROPIC_OK),
        ],
    )
    .await;
    let connector = AnthropicConnector::new("sk-ant-test", "2023-06-01")
        .unwrap()
        .base_url(&url)
        .unwrap()
        .retry_policy(fast_policy(2, false));
    let items: Vec<_> = connector
        .stream(request("claude-sonnet-5-5", None, Reasoning::Off))
        .collect()
        .await;
    server.abort();
    assert_eq!(seen.lock().unwrap().len(), 1);
    assert_eq!(items[0].as_ref().unwrap_err().code, ErrorCode::ProviderAuth);
}

#[tokio::test]
async fn dropping_the_stream_cancels_backoff_immediately() {
    let (url, seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![
            ScriptedReply::status(429, Some("10")),
            ScriptedReply::sse(MISTRAL_OK),
        ],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap()
        .retry_policy(RetryPolicy {
            max_retries: 2,
            base_delay: Duration::from_secs(5),
            max_delay: Duration::from_secs(10),
            downgrade_effort_on_retry: false,
        });
    let mut stream = connector.stream(request("mistral-large-4-0", None, Reasoning::Off));
    let started = Instant::now();
    let outcome = tokio::time::timeout(Duration::from_millis(80), stream.next()).await;
    assert!(outcome.is_err(), "stream must still be sleeping in backoff");
    drop(stream);
    tokio::time::sleep(Duration::from_millis(40)).await;
    server.abort();
    assert!(started.elapsed() < Duration::from_secs(1));
    assert_eq!(
        seen.lock().unwrap().len(),
        1,
        "cancelled before second attempt"
    );
}

#[tokio::test]
async fn mistral_downgrades_effort_on_final_stream_error_retry_and_anthropic_cancels_backoff() {
    let pre_text_err =
        "data: {\"object\":\"error\",\"type\":\"server_error\",\"message\":\"busy\"}\n\n";
    let (url, seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![
            ScriptedReply::sse(pre_text_err),
            ScriptedReply::sse(pre_text_err),
            ScriptedReply::sse(MISTRAL_OK),
        ],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap()
        .retry_policy(fast_policy(2, true));
    let events: Vec<_> = connector
        .stream(request(
            "mistral-small-2603",
            Some(Effort::High),
            Reasoning::Off,
        ))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    {
        let bodies = seen.lock().unwrap();
        assert_eq!(bodies.len(), 3);
        assert_eq!(bodies[0]["reasoning_effort"], "high");
        assert_eq!(bodies[1]["reasoning_effort"], "high");
        assert_eq!(bodies[2]["reasoning_effort"], "none");
    }
    assert!(events.contains(&StreamEvent::TextDelta("Recovered.".into())));

    // Anthropic stream drop cancels backoff sleep immediately.
    let (url, seen, server) = spawn_upstream(
        "/v1/messages",
        vec![
            ScriptedReply::status(529, Some("10")),
            ScriptedReply::sse(ANTHROPIC_OK),
        ],
    )
    .await;
    let connector = AnthropicConnector::new("sk-ant-test", "2023-06-01")
        .unwrap()
        .base_url(&url)
        .unwrap()
        .retry_policy(RetryPolicy {
            max_retries: 2,
            base_delay: Duration::from_secs(5),
            max_delay: Duration::from_secs(10),
            downgrade_effort_on_retry: false,
        });
    let mut stream = connector.stream(request("claude-sonnet-5-5", None, Reasoning::Off));
    let started = Instant::now();
    assert!(
        tokio::time::timeout(Duration::from_millis(80), stream.next())
            .await
            .is_err()
    );
    drop(stream);
    tokio::time::sleep(Duration::from_millis(40)).await;
    server.abort();
    assert!(started.elapsed() < Duration::from_secs(1));
    assert_eq!(seen.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn mistral_without_reasoning_effort_never_injects_one_on_retry_or_retries_length_cut() {
    // (a) HTTP 503 and pre-text stream error retry without injecting reasoning_effort.
    let pre_text_err =
        "data: {\"object\":\"error\",\"type\":\"server_error\",\"message\":\"busy\"}\n\n";
    let (url, seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![
            ScriptedReply::status(503, Some("0")),
            ScriptedReply::sse(pre_text_err),
            ScriptedReply::sse(MISTRAL_OK),
        ],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap()
        .retry_policy(fast_policy(2, true));
    let events: Vec<_> = connector
        .stream(request("mistral-large-4-0", None, Reasoning::Off))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    {
        let bodies = seen.lock().unwrap();
        assert_eq!(bodies.len(), 3);
        for body in bodies.iter() {
            assert!(
                body.get("reasoning_effort").is_none(),
                "must not inject reasoning_effort when attempt 1 sent none: {body}"
            );
        }
    }
    assert!(events.contains(&StreamEvent::TextDelta("Recovered.".into())));

    // (b) MaxTokens cut without reasoning_effort must NOT retry (1 HTTP call, StopReason::MaxTokens).
    let rambling_cut = concat!(
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":[{\"type\":\"thinking\",\"thinking\":[{\"type\":\"text\",\"text\":\"thought\"}]}]},\"finish_reason\":null}]}\n\n",
        "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"length\"}],\"usage\":{\"prompt_tokens\":10,\"completion_tokens\":9000}}\n\n",
        "data: [DONE]\n\n",
    );
    let (url, seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![
            ScriptedReply::sse(rambling_cut),
            ScriptedReply::sse(MISTRAL_OK),
        ],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap()
        .retry_policy(fast_policy(2, true));
    let events: Vec<_> = connector
        .stream(request("mistral-large-4-0", None, Reasoning::Off))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    assert_eq!(seen.lock().unwrap().len(), 1);
    assert!(matches!(
        events.last(),
        Some(StreamEvent::Stop {
            reason: StopReason::MaxTokens,
            ..
        })
    ));
}

#[tokio::test]
async fn dropped_attempt_usage_accumulates_onto_success_and_emits_before_terminal_error() {
    // (a) Mistral dropped max-tokens attempt + succeeding retry sums all usage fields.
    let rambling_cut = concat!(
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":[{\"type\":\"thinking\",\"thinking\":[{\"type\":\"text\",\"text\":\"thought\"}]}]},\"finish_reason\":null}]}\n\n",
        "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"length\"}],\"usage\":{\"prompt_tokens\":100,\"completion_tokens\":9000,\"prompt_tokens_details\":{\"cached_tokens\":30}}}\n\n",
        "data: [DONE]\n\n",
    );
    let ok_with_cache = concat!(
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"Done.\"},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":100,\"completion_tokens\":40,\"prompt_tokens_details\":{\"cached_tokens\":80}}}\n\n",
        "data: [DONE]\n\n",
    );
    let (url, _seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![
            ScriptedReply::sse(rambling_cut),
            ScriptedReply::sse(ok_with_cache),
        ],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap()
        .retry_policy(fast_policy(2, true));
    let events: Vec<_> = connector
        .stream(request(
            "mistral-large-4-0",
            Some(Effort::High),
            Reasoning::Off,
        ))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    let final_usage = events
        .iter()
        .rev()
        .find_map(|e| match e {
            StreamEvent::Usage(u) => Some(u.clone()),
            _ => None,
        })
        .expect("usage event present");
    assert_eq!(
        final_usage,
        Usage {
            input: 90,
            output: 9040,
            cache_read: Some(110),
            ..Usage::default()
        }
    );

    // (b1) Mistral dropped chunk with unemitted usage + failing final HTTP 503 emits usage before error.
    let err_with_usage = "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"error\"}],\"usage\":{\"prompt_tokens\":60,\"completion_tokens\":15}}\n\n";
    let (url, _seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![
            ScriptedReply::sse(err_with_usage),
            ScriptedReply::status(503, None),
        ],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap()
        .retry_policy(fast_policy(1, true));
    let items: Vec<_> = connector
        .stream(request(
            "mistral-large-4-0",
            Some(Effort::High),
            Reasoning::Off,
        ))
        .collect()
        .await;
    server.abort();
    assert_eq!(
        items[0],
        Ok(StreamEvent::Usage(Usage {
            input: 60,
            output: 15,
            ..Usage::default()
        }))
    );
    assert_eq!(
        items[1].as_ref().unwrap_err().code,
        ErrorCode::ProviderUnavailable
    );

    // (b2) Anthropic dropped attempt with usage + failing final attempt with usage emits combined usage before terminal error.
    let overload_a = concat!(
        "event: message_start\n",
        "data: {\"type\":\"message_start\",\"message\":{\"usage\":{\"input_tokens\":100,\"output_tokens\":2,\"cache_read_input_tokens\":40,\"cache_creation_input_tokens\":10}}}\n\n",
        "event: error\n",
        "data: {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\"}}\n\n",
    );
    let overload_b = concat!(
        "event: message_start\n",
        "data: {\"type\":\"message_start\",\"message\":{\"usage\":{\"input_tokens\":50,\"output_tokens\":3,\"cache_read_input_tokens\":20,\"cache_creation_input_tokens\":5}}}\n\n",
        "event: error\n",
        "data: {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\"}}\n\n",
    );
    let (url, _seen, server) = spawn_upstream(
        "/v1/messages",
        vec![
            ScriptedReply::sse(overload_a),
            ScriptedReply::sse(overload_b),
        ],
    )
    .await;
    let connector = AnthropicConnector::new("sk-ant-test", "2023-06-01")
        .unwrap()
        .base_url(&url)
        .unwrap()
        .retry_policy(fast_policy(1, false));
    let items: Vec<_> = connector
        .stream(request("claude-sonnet-5-5", None, Reasoning::Off))
        .collect()
        .await;
    server.abort();
    let last_usage = items
        .iter()
        .rev()
        .find_map(|item| match item {
            Ok(StreamEvent::Usage(u)) => Some(u.clone()),
            _ => None,
        })
        .expect("combined usage emitted before terminal error");
    assert_eq!(
        last_usage,
        Usage {
            input: 150,
            output: 5,
            cache_read: Some(60),
            cache_write: Some(15),
            ..Usage::default()
        }
    );
    assert_eq!(
        items.last().unwrap().as_ref().unwrap_err().code,
        ErrorCode::ProviderRateLimit
    );
}

#[tokio::test]
async fn buffered_thinking_blocks_allow_pre_output_retries_and_preserve_exact_order() {
    use lyra_live_server::Part;
    use serde_json::json;

    // 1. Mistral: two closed thinking blocks + finish_reason "length" with Reasoning::Off
    // retries with light effort and drops attempt 1's thinking blocks cleanly.
    let closed_thinking_cut = concat!(
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":[{\"type\":\"thinking\",\"thinking\":[{\"type\":\"text\",\"text\":\"first thought\"}],\"closed\":true}]},\"finish_reason\":null}]}\n\n",
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":[{\"type\":\"thinking\",\"thinking\":[{\"type\":\"text\",\"text\":\"second thought\"}],\"closed\":true}]},\"finish_reason\":null}]}\n\n",
        "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"length\"}],\"usage\":{\"prompt_tokens\":10,\"completion_tokens\":9000}}\n\n",
        "data: [DONE]\n\n",
    );
    let (url, seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![
            ScriptedReply::sse(closed_thinking_cut),
            ScriptedReply::sse(MISTRAL_OK),
        ],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap()
        .retry_policy(fast_policy(2, true));
    let events: Vec<_> = connector
        .stream(request(
            "mistral-large-4-0",
            Some(Effort::High),
            Reasoning::Off,
        ))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    {
        let bodies = seen.lock().unwrap();
        assert_eq!(bodies.len(), 2);
        assert_eq!(bodies[0]["reasoning_effort"], "high");
        assert_eq!(bodies[1]["reasoning_effort"], "low");
    }
    assert!(
        !events
            .iter()
            .any(|e| matches!(e, StreamEvent::ProviderBlock(_))),
        "dropped attempt 1 thinking blocks must not leak: {events:?}"
    );
    assert!(events.contains(&StreamEvent::TextDelta("Recovered.".into())));

    // 2. Same closed-thinking Mistral stream with Reasoning::Summary emits ReasoningDelta -> NO retry!
    let (url, seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![
            ScriptedReply::sse(closed_thinking_cut),
            ScriptedReply::sse(MISTRAL_OK),
        ],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap()
        .retry_policy(fast_policy(2, true));
    let events: Vec<_> = connector
        .stream(request(
            "mistral-large-4-0",
            Some(Effort::High),
            Reasoning::Summary,
        ))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    assert_eq!(seen.lock().unwrap().len(), 1);
    assert!(events.contains(&StreamEvent::ReasoningDelta("first thought".into())));
    assert!(matches!(
        events.last(),
        Some(StreamEvent::Stop {
            reason: StopReason::MaxTokens,
            ..
        })
    ));

    // 3. Anthropic: closed thinking block with signature + redacted_thinking + overloaded_error
    // with Reasoning::Off retries cleanly and drops attempt 1's thinking blocks.
    let anthropic_thinking_overload = concat!(
        "event: message_start\n",
        "data: {\"type\":\"message_start\",\"message\":{\"usage\":{\"input_tokens\":10,\"output_tokens\":0}}}\n\n",
        "event: content_block_start\n",
        "data: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"thinking\",\"thinking\":\"\"}}\n\n",
        "event: content_block_delta\n",
        "data: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"thinking_delta\",\"thinking\":\"secret thought\"}}\n\n",
        "event: content_block_delta\n",
        "data: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"signature_delta\",\"signature\":\"sig-dropped\"}}\n\n",
        "event: content_block_stop\n",
        "data: {\"type\":\"content_block_stop\",\"index\":0}\n\n",
        "event: content_block_start\n",
        "data: {\"type\":\"content_block_start\",\"index\":1,\"content_block\":{\"type\":\"redacted_thinking\",\"data\":\"opaque\"}}\n\n",
        "event: content_block_stop\n",
        "data: {\"type\":\"content_block_stop\",\"index\":1}\n\n",
        "event: error\n",
        "data: {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\"}}\n\n",
    );
    let (url, seen, server) = spawn_upstream(
        "/v1/messages",
        vec![
            ScriptedReply::sse(anthropic_thinking_overload),
            ScriptedReply::sse(ANTHROPIC_OK),
        ],
    )
    .await;
    let connector = AnthropicConnector::new("sk-ant-test", "2023-06-01")
        .unwrap()
        .base_url(&url)
        .unwrap()
        .retry_policy(fast_policy(2, false));
    let events: Vec<_> = connector
        .stream(request("claude-sonnet-5-5", None, Reasoning::Off))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    assert_eq!(seen.lock().unwrap().len(), 2);
    assert!(
        !events
            .iter()
            .any(|e| matches!(e, StreamEvent::ProviderBlock(_))),
        "attempt 1 thinking blocks must be dropped on retry: {events:?}"
    );
    assert!(events.contains(&StreamEvent::TextDelta("Recovered.".into())));

    // 4. Anthropic tool-use round: closed thinking block with signature followed by tool_use
    // emits thinking block + signature BEFORE ToolCall and replays unchanged on the next turn.
    let anthropic_thinking_tool = concat!(
        "event: message_start\n",
        "data: {\"type\":\"message_start\",\"message\":{\"usage\":{\"input_tokens\":10,\"output_tokens\":0}}}\n\n",
        "event: content_block_start\n",
        "data: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"thinking\",\"thinking\":\"\"}}\n\n",
        "event: content_block_delta\n",
        "data: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"thinking_delta\",\"thinking\":\"plan\"}}\n\n",
        "event: content_block_delta\n",
        "data: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"signature_delta\",\"signature\":\"sig-keep\"}}\n\n",
        "event: content_block_stop\n",
        "data: {\"type\":\"content_block_stop\",\"index\":0}\n\n",
        "event: content_block_start\n",
        "data: {\"type\":\"content_block_start\",\"index\":1,\"content_block\":{\"type\":\"tool_use\",\"id\":\"toolu_1\",\"name\":\"lookup\",\"input\":{}}}\n\n",
        "event: content_block_delta\n",
        "data: {\"type\":\"content_block_delta\",\"index\":1,\"delta\":{\"type\":\"input_json_delta\",\"partial_json\":\"{\\\"q\\\":\\\"a\\\"}\"}}\n\n",
        "event: content_block_stop\n",
        "data: {\"type\":\"content_block_stop\",\"index\":1}\n\n",
        "event: message_delta\n",
        "data: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"tool_use\"},\"usage\":{\"output_tokens\":12}}\n\n",
        "event: message_stop\n",
        "data: {\"type\":\"message_stop\"}\n\n",
    );
    let (url, seen, server) = spawn_upstream(
        "/v1/messages",
        vec![
            ScriptedReply::sse(anthropic_thinking_tool),
            ScriptedReply::sse(ANTHROPIC_OK),
        ],
    )
    .await;
    let connector = AnthropicConnector::new("sk-ant-test", "2023-06-01")
        .unwrap()
        .base_url(&url)
        .unwrap()
        .retry_policy(fast_policy(2, false));
    let events: Vec<_> = connector
        .stream(request("claude-sonnet-5-5", None, Reasoning::Off))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    let expected_thinking =
        json!({ "type": "thinking", "thinking": "plan", "signature": "sig-keep" });
    let content_events: Vec<&StreamEvent> = events
        .iter()
        .filter(|e| !matches!(e, StreamEvent::Usage(_) | StreamEvent::Stop { .. }))
        .collect();
    assert_eq!(
        content_events,
        vec![
            &StreamEvent::ProviderBlock(expected_thinking.clone()),
            &StreamEvent::ToolCall {
                id: "toolu_1".into(),
                name: "lookup".into(),
                input: json!({ "q": "a" }),
            },
        ]
    );
    // Replay into turn 2 and assert the thinking block + signature is sent back verbatim before tool_use.
    let mut turn2 = request("claude-sonnet-5-5", None, Reasoning::Off);
    turn2.messages.push(Message {
        role: Role::Assistant,
        parts: vec![
            Part::Provider {
                provider: "anthropic".into(),
                block: expected_thinking.clone(),
            },
            Part::ToolCall {
                id: "toolu_1".into(),
                name: "lookup".into(),
                input: json!({ "q": "a" }),
            },
        ],
    });
    turn2.messages.push(Message {
        role: Role::Tool,
        parts: vec![Part::ToolResult {
            id: "toolu_1".into(),
            name: "lookup".into(),
            output: json!("done"),
            is_error: false,
        }],
    });
    let _ = connector
        .stream(turn2)
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<Vec<_>, _>>()
        .unwrap();
    server.abort();
    {
        let bodies = seen.lock().unwrap();
        assert_eq!(bodies[1]["messages"][1]["content"][0], expected_thinking);
        assert_eq!(bodies[1]["messages"][1]["content"][1]["type"], "tool_use");
    }

    // 5. Interleaved [thinking1, text1, thinking2, text2] preserves exact order in Anthropic & Mistral.
    let anthropic_interleaved = concat!(
        "event: message_start\n",
        "data: {\"type\":\"message_start\",\"message\":{\"usage\":{\"input_tokens\":5,\"output_tokens\":0}}}\n\n",
        "event: content_block_start\n",
        "data: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"thinking\",\"thinking\":\"\"}}\n\n",
        "event: content_block_delta\n",
        "data: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"thinking_delta\",\"thinking\":\"t1\"}}\n\n",
        "event: content_block_delta\n",
        "data: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"signature_delta\",\"signature\":\"s1\"}}\n\n",
        "event: content_block_stop\n",
        "data: {\"type\":\"content_block_stop\",\"index\":0}\n\n",
        "event: content_block_start\n",
        "data: {\"type\":\"content_block_start\",\"index\":1,\"content_block\":{\"type\":\"text\",\"text\":\"first\"}}\n\n",
        "event: content_block_stop\n",
        "data: {\"type\":\"content_block_stop\",\"index\":1}\n\n",
        "event: content_block_start\n",
        "data: {\"type\":\"content_block_start\",\"index\":2,\"content_block\":{\"type\":\"thinking\",\"thinking\":\"\"}}\n\n",
        "event: content_block_delta\n",
        "data: {\"type\":\"content_block_delta\",\"index\":2,\"delta\":{\"type\":\"thinking_delta\",\"thinking\":\"t2\"}}\n\n",
        "event: content_block_delta\n",
        "data: {\"type\":\"content_block_delta\",\"index\":2,\"delta\":{\"type\":\"signature_delta\",\"signature\":\"s2\"}}\n\n",
        "event: content_block_stop\n",
        "data: {\"type\":\"content_block_stop\",\"index\":2}\n\n",
        "event: content_block_start\n",
        "data: {\"type\":\"content_block_start\",\"index\":3,\"content_block\":{\"type\":\"text\",\"text\":\"second\"}}\n\n",
        "event: content_block_stop\n",
        "data: {\"type\":\"content_block_stop\",\"index\":3}\n\n",
        "event: message_delta\n",
        "data: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\"},\"usage\":{\"output_tokens\":8}}\n\n",
        "event: message_stop\n",
        "data: {\"type\":\"message_stop\"}\n\n",
    );
    let (url, _seen, server) = spawn_upstream(
        "/v1/messages",
        vec![ScriptedReply::sse(anthropic_interleaved)],
    )
    .await;
    let connector = AnthropicConnector::new("sk-ant-test", "2023-06-01")
        .unwrap()
        .base_url(&url)
        .unwrap();
    let events: Vec<_> = connector
        .stream(request("claude-sonnet-5-5", None, Reasoning::Off))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    let ordered: Vec<&StreamEvent> = events
        .iter()
        .filter(|e| !matches!(e, StreamEvent::Usage(_) | StreamEvent::Stop { .. }))
        .collect();
    assert_eq!(
        ordered,
        vec![
            &StreamEvent::ProviderBlock(
                json!({ "type": "thinking", "thinking": "t1", "signature": "s1" })
            ),
            &StreamEvent::TextDelta("first".into()),
            &StreamEvent::ProviderBlock(
                json!({ "type": "thinking", "thinking": "t2", "signature": "s2" })
            ),
            &StreamEvent::TextDelta("second".into()),
        ]
    );

    let mistral_interleaved = concat!(
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":[{\"type\":\"thinking\",\"thinking\":[{\"type\":\"text\",\"text\":\"t1\"}],\"closed\":true}]}}]}\n\n",
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":[{\"type\":\"text\",\"text\":\"first\"}]}}]}\n\n",
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":[{\"type\":\"thinking\",\"thinking\":[{\"type\":\"text\",\"text\":\"t2\"}],\"closed\":true}]}}]}\n\n",
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":[{\"type\":\"text\",\"text\":\"second\"}]},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":5,\"completion_tokens\":8}}\n\n",
        "data: [DONE]\n\n",
    );
    let (url, _seen, server) = spawn_upstream(
        "/v1/chat/completions",
        vec![ScriptedReply::sse(mistral_interleaved)],
    )
    .await;
    let connector = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&format!("{url}/v1")))
        .unwrap();
    let events: Vec<_> = connector
        .stream(request("mistral-large-4-0", None, Reasoning::Off))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    server.abort();
    let ordered: Vec<&StreamEvent> = events
        .iter()
        .filter(|e| !matches!(e, StreamEvent::Usage(_) | StreamEvent::Stop { .. }))
        .collect();
    assert_eq!(
        ordered,
        vec![
            &StreamEvent::ProviderBlock(
                json!({ "type": "thinking", "thinking": [{ "type": "text", "text": "t1" }], "closed": true })
            ),
            &StreamEvent::TextDelta("first".into()),
            &StreamEvent::ProviderBlock(
                json!({ "type": "thinking", "thinking": [{ "type": "text", "text": "t2" }], "closed": true })
            ),
            &StreamEvent::TextDelta("second".into()),
        ]
    );
}

#[tokio::test]
async fn loopback_connectors_never_follow_redirects_to_another_host() {
    use std::sync::atomic::{AtomicUsize, Ordering};

    use axum::http::header::LOCATION;
    use lyra_live_server::OpenAiResponsesConnector;

    let target_hits = Arc::new(AtomicUsize::new(0));
    let target_hits_clone = Arc::clone(&target_hits);
    let target_app = Router::new().fallback(move || {
        let hits = Arc::clone(&target_hits_clone);
        async move {
            hits.fetch_add(1, Ordering::Relaxed);
            (StatusCode::OK, "reached")
        }
    });
    let target_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let target_url = format!(
        "http://{}/v1/chat/completions",
        target_listener.local_addr().unwrap()
    );
    let target_server = tokio::spawn(async move {
        let _ = axum::serve(target_listener, target_app).await;
    });

    let loc = HeaderValue::from_str(&target_url).unwrap();
    let redirect_app = Router::new().fallback(move || {
        let loc = loc.clone();
        async move { (StatusCode::FOUND, [(LOCATION, loc)]).into_response() }
    });
    let redirect_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let redirect_base = format!("http://{}", redirect_listener.local_addr().unwrap());
    let redirect_server = tokio::spawn(async move {
        let _ = axum::serve(redirect_listener, redirect_app).await;
    });

    let connectors: Vec<Box<dyn Connector>> = vec![
        Box::new(
            OpenAiPreset::Custom
                .connector(Some("sk-test".into()), Some(&format!("{redirect_base}/v1")))
                .unwrap(),
        ),
        Box::new(
            AnthropicConnector::new("sk-ant-test", "2023-06-01")
                .unwrap()
                .base_url(&redirect_base)
                .unwrap(),
        ),
        Box::new(
            OpenAiResponsesConnector::new("sk-test")
                .unwrap()
                .base_url(&format!("{redirect_base}/v1"))
                .unwrap(),
        ),
    ];
    for connector in connectors {
        let items: Vec<_> = connector
            .stream(request("model-a", None, Reasoning::Off))
            .collect()
            .await;
        let err = items[0].as_ref().unwrap_err();
        assert_eq!(err.code, ErrorCode::ProviderRejected);
        assert_eq!(err.status, Some(302));
    }
    assert_eq!(
        target_hits.load(Ordering::Relaxed),
        0,
        "loopback connector must never follow a 302 redirect"
    );

    target_server.abort();
    redirect_server.abort();
}
