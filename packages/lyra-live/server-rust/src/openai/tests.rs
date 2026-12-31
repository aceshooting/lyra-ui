use std::convert::Infallible;

use serde_json::json;

use super::wire::{
    MAX_ARGUMENT_CHARS, MAX_THINKING_BLOCKS, MAX_THINKING_CHARS, MAX_TOOL_CALLS, request_body,
    to_openai_messages,
};
use super::*;
use crate::connector::{StopReason, ToolSpec};
use crate::types::{Effort, Message, Part, Reasoning, Role, Usage};

const KEY: &str = "sk-fixture-key-0002";
const BASE: &str = "https://llm.example/v1";

fn fixture(name: &str) -> &'static str {
    match name {
        "openai-tool" => include_str!("../../../test/fixtures/sse/openai-tool.txt"),
        "mistral-tool" => include_str!("../../../test/fixtures/sse/mistral-tool.txt"),
        "deepseek-tool" => include_str!("../../../test/fixtures/sse/deepseek-tool.txt"),
        "kimi-tool" => include_str!("../../../test/fixtures/sse/kimi-tool.txt"),
        "gemini-openai-parallel" => {
            include_str!("../../../test/fixtures/sse/gemini-openai-parallel.txt")
        }
        "ovh-tool" => include_str!("../../../test/fixtures/sse/ovh-tool.txt"),
        "ollama-tool" => include_str!("../../../test/fixtures/sse/ollama-tool.txt"),
        "vllm-tool" => include_str!("../../../test/fixtures/sse/vllm-tool.txt"),
        other => panic!("no fixture named {other}"),
    }
}

/// Streams `body` in 7-byte chunks, so events and UTF-8 straddle chunk boundaries.
async fn events(body: &str) -> Vec<Result<StreamEvent, ProviderError>> {
    let chunks: Vec<Result<Bytes, Infallible>> = body
        .as_bytes()
        .chunks(7)
        .map(|c| Ok(Bytes::copy_from_slice(c)))
        .collect();
    read_events(stream::iter(chunks), ChunkReader::default())
        .collect()
        .await
}

async fn ok_events(body: &str) -> Vec<StreamEvent> {
    events(body)
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .expect("the stream completes")
}

async fn failure(body: &str) -> (ErrorCode, Vec<StreamEvent>) {
    let mut seen = events(body).await;
    let last = seen.pop().expect("at least one item");
    let error = last.expect_err("the stream fails");
    (
        error.code,
        seen.into_iter()
            .map(|e| e.expect("only the last item fails"))
            .collect(),
    )
}

fn text(s: &str) -> StreamEvent {
    StreamEvent::TextDelta(s.to_owned())
}

fn call(id: &str, name: &str, input: Json) -> StreamEvent {
    StreamEvent::ToolCall {
        id: id.to_owned(),
        name: name.to_owned(),
        input,
    }
}

fn usage(input: u64, output: u64) -> Usage {
    Usage {
        input,
        output,
        ..Usage::default()
    }
}

fn stop(reason: StopReason) -> StreamEvent {
    StreamEvent::Stop {
        reason,
        category: None,
    }
}

fn chunk(tool_calls: Json, finish: Option<&str>) -> String {
    let data = json!({ "choices": [{ "index": 0, "delta": { "tool_calls": tool_calls }, "finish_reason": finish }] });
    format!("data: {data}\n\n")
}

fn request() -> ModelRequest {
    ModelRequest {
        model: "model-a".into(),
        system: "You build dashboards.".into(),
        messages: vec![Message::text(Role::User, "Hi")],
        tools: vec![],
        max_tokens: 1000,
        effort: None,
        reasoning: Reasoning::Off,
        server_tools: false,
        prompt_cache_key: None,
    }
}

#[tokio::test]
async fn openai_fragments_keyed_by_index_become_parsed_calls_and_cached_tokens_split() {
    assert_eq!(
        ok_events(fixture("openai-tool")).await,
        vec![
            text("Checking "),
            text("two cities."),
            StreamEvent::Usage(Usage {
                cache_read: Some(100),
                ..usage(20, 45)
            }),
            call("call_abc", "get_weather", json!({ "city": "Beirut" })),
            call(
                "call_def",
                "get_weather",
                json!({ "city": "Tripoli", "days": 2 })
            ),
            stop(StopReason::ToolUse),
        ]
    );
}

#[tokio::test]
async fn mistral_whole_call_in_one_chunk_captures_thinking_block_without_showing_text() {
    assert_eq!(
        ok_events(fixture("mistral-tool")).await,
        vec![
            StreamEvent::ProviderBlock(json!({
                "type": "thinking",
                "thinking": [{ "type": "text", "text": "internal reasoning" }],
            })),
            text("Looking it up."),
            StreamEvent::Usage(usage(80, 21)),
            call("D681PevKs", "get_weather", json!({ "city": "Paris" })),
            stop(StopReason::ToolUse),
        ]
    );
}

#[tokio::test]
async fn gemini_parallel_calls_get_ids_keep_their_signature_and_stop_means_tool_use() {
    assert_eq!(
        ok_events(fixture("gemini-openai-parallel")).await,
        vec![
            text("Comparing both."),
            StreamEvent::Usage(usage(60, 30)),
            StreamEvent::ProviderBlock(json!({
                "type": "tool-call-extra", "callId": "call_0",
                "extraContent": { "google": { "thought_signature": "Y2FsbC1zaWc=" } },
            })),
            call("call_0", "get_weather", json!({ "city": "Beirut" })),
            call("call_1", "get_weather", json!({ "city": "Tripoli" })),
            stop(StopReason::ToolUse),
        ]
    );
}

#[tokio::test]
async fn missing_or_malformed_usage_is_estimated() {
    let estimated = |input, output| {
        StreamEvent::Usage(Usage {
            estimated: Some(true),
            ..usage(input, output)
        })
    };
    assert_eq!(
        ok_events(fixture("ovh-tool")).await,
        vec![
            call("chatcmpl-tool-1", "get_weather", json!({ "city": "Lyon" })),
            estimated(0, 0),
            stop(StopReason::ToolUse),
        ]
    );
    assert_eq!(
        ok_events(fixture("ollama-tool")).await,
        vec![
            estimated(0, 18),
            call("call_k3x9", "get_weather", json!({ "city": "Byblos" })),
            stop(StopReason::ToolUse),
        ]
    );
}

#[tokio::test]
async fn usage_is_reported_once_even_when_the_reply_breaks_off() {
    let spent =
        "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":12,\"completion_tokens\":5}}\n\n";
    let (code, seen) = failure(&spent.repeat(2)).await;
    assert_eq!(code, ErrorCode::ProviderStream);
    assert_eq!(seen, vec![StreamEvent::Usage(usage(12, 5))]);
}

#[tokio::test]
async fn vllm_index_keyed_fragments_with_a_trailing_usage_chunk() {
    assert_eq!(
        ok_events(fixture("vllm-tool")).await,
        vec![
            text("On it."),
            StreamEvent::Usage(usage(95, 25)),
            call(
                "chatcmpl-tool-7f2",
                "get_weather",
                json!({ "city": "Sidon", "days": 1 })
            ),
            stop(StopReason::ToolUse),
        ]
    );
}

#[tokio::test]
async fn a_reused_index_with_a_new_id_starts_a_call_and_a_keyless_fragment_continues_the_last() {
    let body = [
        chunk(json!([{ "index": 0, "id": "a", "function": { "name": "one", "arguments": "{\"x\":" } }]), None),
        chunk(json!([{ "function": { "arguments": "1}" } }]), None),
        chunk(json!([{ "index": 0, "id": "b", "function": { "name": "two", "arguments": "{}" } }]), Some("tool_calls")),
        "data: [DONE]\n\n".to_owned(),
    ]
    .concat();
    let calls: Vec<_> = ok_events(&body)
        .await
        .into_iter()
        .filter(|e| matches!(e, StreamEvent::ToolCall { .. }))
        .collect();
    assert_eq!(
        calls,
        vec![
            call("a", "one", json!({ "x": 1 })),
            call("b", "two", json!({}))
        ]
    );
}

#[tokio::test]
async fn fragments_that_name_their_call_by_index_or_by_id_join_it() {
    let first = json!({ "index": 0, "id": "a", "function": { "name": "one", "arguments": "{" } });
    let rest = json!({ "id": "a", "function": { "arguments": "}" } });
    let indexed = json!({ "index": 3, "id": "a", "function": { "arguments": "}" } });
    let by_id = json!({ "id": "a", "function": { "name": "one", "arguments": "{" } });
    let whole = json!({ "index": 1, "id": "a", "function": { "name": "two", "arguments": "{}" } });
    for (fragments, names) in [
        (vec![first.clone(), rest.clone()], vec!["one"]),
        (vec![by_id, indexed], vec!["one"]),
        // Parallel calls stay apart when an endpoint repeats the id.
        (vec![first, rest, whole], vec!["one", "two"]),
    ] {
        let mut body: String = fragments.iter().map(|f| chunk(json!([f]), None)).collect();
        body.push_str(&chunk(json!([]), Some("tool_calls")));
        body.push_str("data: [DONE]\n\n");
        let calls: Vec<_> = ok_events(&body)
            .await
            .into_iter()
            .filter_map(|event| match event {
                StreamEvent::ToolCall { name, input, .. } => Some((name, input)),
                _ => None,
            })
            .collect();
        let expected: Vec<_> = names.iter().map(|n| ((*n).to_owned(), json!({}))).collect();
        assert_eq!(calls, expected);
    }
}

#[tokio::test]
async fn unparseable_arguments_pass_on_as_the_raw_string() {
    let body = fixture("ovh-tool").replace("\\\"Lyon\\\"}", "\\\"Lyon\\\"");
    assert_eq!(
        ok_events(&body).await[0],
        call(
            "chatcmpl-tool-1",
            "get_weather",
            json!("{\"city\": \"Lyon\"")
        )
    );
}

#[tokio::test]
async fn finish_reasons_map_onto_the_neutral_set() {
    for (wire, neutral) in [
        ("stop", StopReason::End),
        ("length", StopReason::MaxTokens),
        ("content_filter", StopReason::Refusal),
        ("model_length", StopReason::ContextFull),
        ("function_call", StopReason::ToolUse),
        ("something_new", StopReason::Other),
    ] {
        let body = format!(
            "data: {{\"choices\":[{{\"index\":0,\"delta\":{{\"content\":\"Hi\"}},\"finish_reason\":\"{wire}\"}}]}}\n\ndata: [DONE]\n\n"
        );
        assert_eq!(
            ok_events(&body).await.last(),
            Some(&stop(neutral)),
            "finish reason {wire}"
        );
    }
}

#[tokio::test]
async fn an_end_after_a_finish_reason_completes_without_done_and_one_without_fails() {
    let body = fixture("mistral-tool").replace("data: [DONE]", "");
    assert_eq!(
        ok_events(&body).await.last(),
        Some(&stop(StopReason::ToolUse))
    );
    let (code, seen) =
        failure("data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"Hi\"}}]}\n\n").await;
    assert_eq!((code, seen), (ErrorCode::ProviderStream, vec![text("Hi")]));
}

#[tokio::test]
async fn a_stream_cut_inside_a_tool_call_fails_and_emits_no_call_or_stop() {
    let body = fixture("openai-tool");
    let cut = &body[..body.find("\"Tripoli").expect("the fixture names Tripoli")];
    let (code, seen) = failure(cut).await;
    assert_eq!(code, ErrorCode::ProviderStream);
    assert!(
        seen.iter().all(|e| matches!(e, StreamEvent::TextDelta(_))),
        "{seen:?}"
    );
}

#[tokio::test]
async fn malformed_chunks_fail_with_provider_stream() {
    for body in [
        "data: not json\n\n",
        "data: 5\n\n",
        "data: {\"choices\":[{\"delta\":{\"tool_calls\":[7]}}]}\n\n",
    ] {
        assert_eq!(failure(body).await.0, ErrorCode::ProviderStream, "{body}");
    }
}

#[tokio::test]
async fn error_chunks_map_to_codes_without_reading_the_message() {
    let body = "data: {\"error\":{\"message\":\"fixture-provider-body-detail\",\"type\":\"server_error\"}}\n\n";
    assert_eq!(failure(body).await.0, ErrorCode::ProviderUnavailable);
    assert_eq!(
        failure(&body.replace("server_error", "rate_limit_exceeded"))
            .await
            .0,
        ErrorCode::ProviderRateLimit
    );
    assert_eq!(
        failure("data: {\"error\":{\"code\":429}}\n\n").await.0,
        ErrorCode::ProviderRateLimit
    );
    assert_eq!(
        failure("data: {\"error\":{\"status\":\"RESOURCE_EXHAUSTED\"}}\n\n")
            .await
            .0,
        ErrorCode::ProviderRateLimit
    );
    let finish_error = "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"error\"}]}\n\n";
    assert_eq!(
        failure(finish_error).await.0,
        ErrorCode::ProviderUnavailable
    );
    let null_error =
        "data: {\"error\":null,\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n";
    assert_eq!(
        ok_events(null_error).await.last(),
        Some(&stop(StopReason::End))
    );
}

#[tokio::test]
async fn tool_call_count_and_argument_size_are_bounded() {
    let calls: Vec<Json> = (0..=MAX_TOOL_CALLS)
        .map(|n| json!({ "index": n, "id": format!("c{n}"), "function": { "name": "t", "arguments": "{}" } }))
        .collect();
    assert_eq!(
        failure(&chunk(Json::Array(calls), None)).await.0,
        ErrorCode::ProviderStream
    );
    // Each fragment stays under the SSE event ceiling; together they pass the argument ceiling.
    let piece = "x".repeat(MAX_ARGUMENT_CHARS / 8);
    let mut reader = super::wire::ChunkReader::default();
    let mut out = Vec::new();
    let first = json!({ "choices": [{ "delta": { "tool_calls": [{ "index": 0, "id": "a", "function": { "name": "t" } }] } }] });
    assert!(reader.feed(&first.to_string(), &mut out).is_ok());
    let more = json!({ "choices": [{ "delta": { "tool_calls": [{ "index": 0, "function": { "arguments": piece } }] } }] });
    let results: Vec<_> = (0..9)
        .map(|_| reader.feed(&more.to_string(), &mut out).map_err(|e| e.code))
        .collect();
    assert!(results[..8].iter().all(Result::is_ok));
    assert_eq!(results[8], Err(ErrorCode::ProviderStream));
}

#[tokio::test]
async fn a_nameless_call_fails() {
    let body = chunk(
        json!([{ "index": 0, "id": "a", "function": { "arguments": "{}" } }]),
        Some("tool_calls"),
    );
    assert_eq!(failure(&body).await.0, ErrorCode::ProviderStream);
}

#[test]
fn the_body_carries_sorted_tools_the_system_message_the_token_parameter_and_opted_in_extras() {
    let tools = vec![
        ToolSpec {
            name: "zeta".into(),
            description: "Z".into(),
            input_schema: json!({ "type": "object", "properties": {} }),
        },
        ToolSpec {
            name: "alpha".into(),
            description: "A".into(),
            input_schema: json!({ "type": "object" }),
        },
    ];
    let full = OpenAiPreset::OpenAi.body_options();
    let body = request_body(
        &ModelRequest {
            tools,
            effort: Some(Effort::Medium),
            ..request()
        },
        "openai",
        full,
    );
    assert_eq!(body["model"], "model-a");
    assert_eq!(body["stream"], true);
    assert_eq!(body["max_completion_tokens"], 1000);
    assert!(body.get("max_tokens").is_none());
    assert_eq!(body["stream_options"], json!({ "include_usage": true }));
    assert_eq!(body["reasoning_effort"], "medium");
    assert_eq!(
        body["tools"],
        json!([
            { "type": "function", "function": { "name": "alpha", "description": "A", "parameters": { "type": "object" } } },
            { "type": "function", "function": { "name": "zeta", "description": "Z", "parameters": { "type": "object", "properties": {} } } },
        ])
    );
    assert_eq!(
        body["messages"][0],
        json!({ "role": "system", "content": "You build dashboards." })
    );
    for effort in [Effort::High, Effort::Xhigh, Effort::Max] {
        assert_eq!(
            request_body(
                &ModelRequest {
                    effort: Some(effort),
                    ..request()
                },
                "openai",
                full
            )["reasoning_effort"],
            "high"
        );
    }
    for reasoning in [Reasoning::Titles, Reasoning::Summary] {
        let asking = ModelRequest {
            reasoning,
            ..request()
        };
        assert_eq!(
            request_body(&asking, "openai", full),
            request_body(&request(), "openai", full)
        );
    }
    let plain = request_body(
        &ModelRequest {
            effort: Some(Effort::High),
            prompt_cache_key: Some("conv-0001".into()),
            system: String::new(),
            ..request()
        },
        "ovh",
        OpenAiPreset::Ovh.body_options(),
    );
    assert_eq!(plain["max_tokens"], 1000);
    for absent in [
        "stream_options",
        "reasoning_effort",
        "prompt_cache_key",
        "tools",
        "max_completion_tokens",
    ] {
        assert!(plain.get(absent).is_none(), "{absent}");
    }
    assert_eq!(
        plain["messages"],
        json!([{ "role": "user", "content": "Hi" }])
    );

    let mistral = OpenAiPreset::Mistral.body_options();
    let mistral_default = request_body(
        &ModelRequest {
            system: String::new(),
            ..request()
        },
        "mistral",
        mistral,
    );
    assert!(mistral_default.get("reasoning_effort").is_none());
    assert!(mistral_default.get("prompt_cache_key").is_none());
    let mistral_with_opts = request_body(
        &ModelRequest {
            effort: Some(Effort::High),
            prompt_cache_key: Some("conv-0001".into()),
            system: String::new(),
            ..request()
        },
        "mistral",
        mistral,
    );
    assert_eq!(mistral_with_opts["reasoning_effort"], "high");
    assert_eq!(mistral_with_opts["prompt_cache_key"], "conv-0001");
}

#[test]
fn neutral_history_maps_to_tool_calls_and_tool_messages_with_provider_parts_dropped() {
    let tool_call = |id: &str, name: &str, input: Json| Part::ToolCall {
        id: id.into(),
        name: name.into(),
        input,
    };
    let tool_result = |id: &str, output: Json, is_error: bool| Part::ToolResult {
        id: id.into(),
        name: "get_weather".into(),
        output,
        is_error,
    };
    let messages = vec![
        Message::text(Role::User, "Weather?"),
        Message {
            role: Role::Assistant,
            parts: vec![
                Part::Provider {
                    provider: "anthropic".into(),
                    block: json!({ "type": "thinking", "signature": "c2ln" }),
                },
                Part::Text {
                    text: "Checking.".into(),
                },
                tool_call("call_1", "get_weather", json!({ "city": "Beirut" })),
                tool_call("call_2", "get_weather", json!("{\"city\": \"Tri")),
            ],
        },
        Message {
            role: Role::Tool,
            parts: vec![
                tool_result("call_1", json!({ "temp": 21 }), false),
                tool_result("call_2", json!("bad input"), true),
            ],
        },
        Message {
            role: Role::Assistant,
            parts: vec![tool_call("call_3", "noop", json!({}))],
        },
        Message {
            role: Role::Tool,
            parts: vec![tool_result("call_3", json!("ok"), false)],
        },
        Message {
            role: Role::Assistant,
            parts: vec![Part::Provider {
                provider: "openai".into(),
                block: json!({}),
            }],
        },
        Message {
            role: Role::User,
            parts: vec![
                Part::Text {
                    text: "Thanks".into(),
                },
                Part::Text {
                    text: String::new(),
                },
            ],
        },
    ];
    let function = |id: &str, name: &str, args: &str| json!({ "id": id, "type": "function", "function": { "name": name, "arguments": args } });
    assert_eq!(
        to_openai_messages("", &messages, "openai", BodyOptions::default()),
        vec![
            json!({ "role": "user", "content": "Weather?" }),
            json!({ "role": "assistant", "content": "Checking.", "tool_calls": [
            function("call_1", "get_weather", "{\"city\":\"Beirut\"}"),
            function("call_2", "get_weather", "{}"),
        ] }),
            json!({ "role": "tool", "tool_call_id": "call_1", "content": "{\"temp\":21}" }),
            json!({ "role": "tool", "tool_call_id": "call_2", "content": "Error: bad input" }),
            json!({ "role": "assistant", "tool_calls": [function("call_3", "noop", "{}")] }),
            json!({ "role": "tool", "tool_call_id": "call_3", "content": "ok" }),
            json!({ "role": "user", "content": "Thanks" }),
        ]
    );
}

/// An assistant message with `parts` and the results of its calls.
fn round(parts: Vec<Part>) -> [Message; 2] {
    let results = parts
        .iter()
        .filter_map(|part| match part {
            Part::ToolCall { id, name, .. } => Some(Part::ToolResult {
                id: id.clone(),
                name: name.clone(),
                output: json!("ok"),
                is_error: false,
            }),
            _ => None,
        })
        .collect();
    [
        Message {
            role: Role::Assistant,
            parts,
        },
        Message {
            role: Role::Tool,
            parts: results,
        },
    ]
}

fn past_call(id: &str) -> Part {
    Part::ToolCall {
        id: id.into(),
        name: "get_weather".into(),
        input: json!({}),
    }
}

#[test]
fn what_an_endpoint_attached_to_a_call_goes_back_with_it_and_to_no_other_endpoint() {
    let extra = json!({ "google": { "thought_signature": "Y2FsbC1zaWc=" } });
    let kept = Part::Provider {
        provider: "gemini-openai".into(),
        block: json!({ "type": "tool-call-extra", "callId": "call_0", "extraContent": extra }),
    };
    let messages = round(vec![kept, past_call("call_0"), past_call("call_1")]);
    let sent = |provider: &str| {
        let sent = to_openai_messages("", &messages, provider, BodyOptions::default());
        [0, 1].map(|n| sent[0]["tool_calls"][n].get("extra_content").cloned())
    };
    assert_eq!(sent("gemini-openai"), [Some(extra), None]);
    assert_eq!(sent("openai"), [None, None]);
}

#[tokio::test]
async fn calls_without_an_id_or_with_one_already_used_get_their_own() {
    let messages = round(vec![past_call("call_0"), past_call("call_k3x9")]);
    for (name, expected) in [
        ("gemini-openai-parallel", ["call_2", "call_3"].as_slice()),
        ("ollama-tool", &["call_2"]),
        ("openai-tool", &["call_abc", "call_def"]),
    ] {
        let chunk: Result<Bytes, Infallible> = Ok(Bytes::from_static(fixture(name).as_bytes()));
        let ids: Vec<String> = read_events(stream::iter([chunk]), ChunkReader::after(&messages))
            .filter_map(async |event| match event {
                Ok(StreamEvent::ToolCall { id, .. }) => Some(id),
                _ => None,
            })
            .collect()
            .await;
        assert_eq!(ids, expected, "{name}");
    }
}

#[test]
fn mistral_gets_ids_of_nine_letters_and_digits() {
    let mut messages = round(vec![past_call("toolu_01"), past_call("D681PevKs")]).to_vec();
    messages.extend(round(vec![past_call("call_0")]));
    let sent = |connector: OpenAiCompatibleConnector| -> Vec<String> {
        to_openai_messages("", &messages, "x", connector.options)
            .iter()
            .flat_map(|message| match message.get("tool_calls") {
                Some(Json::Array(calls)) => calls.iter().map(|call| &call["id"]).collect(),
                _ => vec![&message["tool_call_id"]],
            })
            .filter_map(|id| id.as_str().map(str::to_owned))
            .collect()
    };
    let new = |id: &str, base: &str| OpenAiCompatibleConnector::new(id, None, base).unwrap();
    let strict = [
        "c00000001",
        "D681PevKs",
        "c00000001",
        "D681PevKs",
        "c00000002",
        "c00000002",
    ];
    assert_eq!(sent(new("mistral", BASE)), strict, "through a proxy");
    assert_eq!(sent(new("x", "https://api.mistral.ai/v1")), strict);
    assert_eq!(sent(new("x", BASE).with_strict_call_ids()), strict);
    let custom = OpenAiPreset::Custom.connector(None, Some("https://mistral.ai/v1"));
    assert_eq!(sent(custom.unwrap()), strict);
    let kept = [
        "toolu_01",
        "D681PevKs",
        "toolu_01",
        "D681PevKs",
        "call_0",
        "call_0",
    ];
    assert_eq!(sent(new("x", BASE)), kept);
    assert_eq!(sent(new("x", "https://mistral.ai.example/v1")), kept);
}

fn response(status: u16, body: impl Into<reqwest::Body>) -> reqwest::Response {
    let mut response = axum::http::Response::new(body.into());
    *response.status_mut() = axum::http::StatusCode::from_u16(status).expect("a valid status");
    reqwest::Response::from(response)
}

#[tokio::test]
async fn model_listing_maps_ids_prefers_a_name_and_skips_models_that_cannot_call_tools() {
    let body = json!({ "object": "list", "data": [
        { "id": "model-a", "object": "model" },
        { "id": "model-b", "name": "Model B", "capabilities": { "completion_chat": true, "function_calling": true } },
        { "id": "model-c", "capabilities": { "completion_chat": true, "function_calling": false } },
        { "id": "model-d", "capabilities": { "completion_chat": false } },
        { "id": "model-e", "display_name": "Model E", "name": "e" },
        { "object": "model" },
    ] });
    let models = read_models(response(200, body.to_string()), wire::ModelList::Chat)
        .await
        .expect("a model list");
    assert_eq!(
        models,
        vec![
            ModelInfo::new("model-a", "model-a"),
            ModelInfo::new("model-b", "Model B"),
            ModelInfo::new("model-e", "Model E"),
        ]
    );
    let rejected = |status| ProviderError {
        code: ErrorCode::ProviderRejected,
        status: Some(status),
    };
    assert_eq!(
        read_models(response(200, "not json"), wire::ModelList::Chat).await,
        Err(rejected(200))
    );
    let huge = format!(
        "{{\"data\":[],\"pad\":\"{}\"}}",
        "x".repeat(MAX_MODELS_BYTES)
    );
    assert_eq!(
        read_models(response(200, huge), wire::ModelList::Chat).await,
        Err(rejected(200))
    );
}

#[test]
fn http_statuses_map_to_codes() {
    for (status, code) in [
        (401, ErrorCode::ProviderAuth),
        (403, ErrorCode::ProviderAuth),
        (429, ErrorCode::ProviderRateLimit),
        (400, ErrorCode::ProviderRejected),
        (404, ErrorCode::ProviderRejected),
        (500, ErrorCode::ProviderUnavailable),
    ] {
        assert_eq!(
            ProviderError::from_status(status),
            ProviderError {
                code,
                status: Some(status)
            }
        );
    }
}

#[test]
fn construction_validates_normalizes_and_never_shows_the_key() {
    let connector =
        OpenAiCompatibleConnector::new("openai", Some(KEY.into()), &format!(" {BASE}// "))
            .expect("a valid connector");
    assert_eq!(
        (connector.provider(), connector.base_url()),
        ("openai", BASE)
    );
    assert_eq!(
        connector.headers[AUTHORIZATION],
        format!("Bearer {KEY}").as_str()
    );
    assert!(connector.headers[AUTHORIZATION].is_sensitive());
    let debug = format!("{connector:?}");
    assert!(
        !debug.contains(KEY) && debug.contains("<redacted>"),
        "{debug}"
    );
    let keyless =
        OpenAiCompatibleConnector::new("vllm", Some(String::new()), "http://localhost:8000/v1")
            .expect("a keyless connector");
    assert_eq!(
        keyless.headers.keys().collect::<Vec<_>>(),
        vec![CONTENT_TYPE]
    );
    assert!(OpenAiCompatibleConnector::new("", Some(KEY.into()), BASE).is_err());
    for base in [
        "",
        "ftp://llm.example",
        "not a url",
        "https://user:secret@llm.example/v1",
        "https://user@llm.example/v1",
        "https://llm.example/v1?key=1",
        "https://llm.example/v1?",
        "https://llm.example/v1#part",
    ] {
        assert!(
            OpenAiCompatibleConnector::new("x", None, base).is_err(),
            "{base}"
        );
    }
    let error =
        OpenAiCompatibleConnector::new("x", Some(format!("{KEY}\n")), BASE).expect_err("a newline");
    assert!(!format!("{error} {error:?}").contains(KEY));
    let options = OpenAiCompatibleConnector::new("x", None, BASE)
        .expect("a connector")
        .with_usage_chunk()
        .with_reasoning_effort()
        .with_max_completion_tokens()
        .options;
    assert_eq!(options, OpenAiPreset::OpenAi.body_options());
}

#[test]
fn presets_describe_their_endpoints_and_build_connectors() {
    for preset in OpenAiPreset::ALL {
        assert_eq!(OpenAiPreset::parse(preset.id()), Some(preset));
    }
    assert_eq!(OpenAiPreset::parse("anthropic"), None);
    assert!(OpenAiPreset::OpenAi.connector(None, None).is_err());
    assert!(OpenAiPreset::DeepSeek.connector(None, None).is_err());
    assert!(OpenAiPreset::Kimi.connector(None, None).is_err());
    assert!(OpenAiPreset::Custom.connector(None, None).is_err());
    let openai = OpenAiPreset::OpenAi
        .connector(Some(KEY.into()), None)
        .expect("an OpenAI connector");
    assert_eq!(
        (openai.provider(), openai.base_url()),
        ("openai", "https://api.openai.com/v1")
    );
    let deepseek = OpenAiPreset::DeepSeek
        .connector(Some(KEY.into()), None)
        .expect("a DeepSeek connector");
    assert_eq!(
        (
            deepseek.provider(),
            deepseek.base_url(),
            OpenAiPreset::DeepSeek.label(),
            OpenAiPreset::DeepSeek.key_url(),
        ),
        (
            "deepseek",
            "https://api.deepseek.com",
            "DeepSeek",
            "https://platform.deepseek.com/api_keys",
        )
    );
    assert!(deepseek.options.include_usage && deepseek.options.reasoning_effort);
    assert_eq!(deepseek.options.max_tokens_param, MaxTokensParam::MaxTokens);
    assert!(!deepseek.options.prompt_cache_key && !deepseek.options.strict_call_ids);
    assert_eq!(deepseek.retry, RetryPolicy::none());
    assert!(OpenAiPreset::DeepSeek.data_leaves_host("http://localhost:9999/v1"));

    let kimi = OpenAiPreset::Kimi
        .connector(Some(KEY.into()), None)
        .expect("a Kimi connector");
    assert_eq!(
        (
            kimi.provider(),
            kimi.base_url(),
            OpenAiPreset::Kimi.label(),
            OpenAiPreset::Kimi.key_url(),
        ),
        (
            "kimi",
            "https://api.moonshot.ai/v1",
            "Kimi",
            "https://platform.kimi.ai/console/api-keys",
        )
    );
    assert!(kimi.options.include_usage && kimi.options.reasoning_effort);
    assert_eq!(
        kimi.options.max_tokens_param,
        MaxTokensParam::MaxCompletionTokens
    );
    assert!(!kimi.options.prompt_cache_key && !kimi.options.strict_call_ids);
    assert_eq!(kimi.retry, RetryPolicy::none());
    assert!(OpenAiPreset::Kimi.data_leaves_host("http://localhost:9999/v1"));
    let kimi_cn = OpenAiPreset::Kimi
        .connector(Some(KEY.into()), Some("https://api.moonshot.cn/v1/"))
        .expect("a Kimi China connector");
    assert_eq!(kimi_cn.base_url(), "https://api.moonshot.cn/v1");
    let ollama = OpenAiPreset::Ollama
        .connector(None, None)
        .expect("a keyless Ollama connector");
    assert_eq!(ollama.options, OpenAiPreset::Ollama.body_options());
    assert!(ollama.options.include_usage && !ollama.options.reasoning_effort);
    let gemini = OpenAiPreset::GeminiOpenAi.body_options();
    assert_eq!(gemini.max_tokens_param, MaxTokensParam::MaxTokens);
    let custom = OpenAiPreset::Custom
        .connector(None, Some("http://10.0.0.2:8080/v1/"))
        .expect("a custom connector");
    assert_eq!(custom.base_url(), "http://10.0.0.2:8080/v1");
}

#[test]
fn data_leaves_the_host_unless_a_self_hosted_server_is_on_loopback() {
    assert!(!OpenAiPreset::Ollama.data_leaves_host(OpenAiPreset::Ollama.base_url()));
    assert!(!OpenAiPreset::Vllm.data_leaves_host("http://127.0.0.1:8000/v1"));
    assert!(!OpenAiPreset::Custom.data_leaves_host("http://[::1]:8000/v1"));
    assert!(OpenAiPreset::Custom.data_leaves_host(""));
    assert!(OpenAiPreset::Ollama.data_leaves_host("http://192.168.1.5:11434/v1"));
    assert!(OpenAiPreset::OpenAi.data_leaves_host("http://localhost:9999/v1"));
    assert!(!is_loopback_url("ftp://localhost/"));
    assert!(!is_loopback_url("http://localhost.example/"));
    assert!(is_loopback_url("https://LOCALHOST:1/"));
}

#[tokio::test(start_paused = true)]
async fn a_first_token_may_take_almost_the_longest_turn() {
    let events = crate::test_upstream::events_after(
        MAX_TURN_TIMEOUT - Duration::from_secs(1),
        |url| OpenAiCompatibleConnector::new("local", None, &url).unwrap(),
        fixture("openai-tool"),
    )
    .await
    .expect("silence within the turn timeout is not a failure");
    assert_eq!(events, ok_events(fixture("openai-tool")).await);
}

#[tokio::test]
async fn responses_refines_only_bounded_context_errors_on_http_400() {
    use axum::{Router, body::Body, http::StatusCode, routing::post};

    let context = r#"{"error":{"code":"context_length_exceeded","message":"private detail"}}"#;
    let boundary = format!("{context:<16384}");
    for (responses, status, body, code) in [
        (true, 400, context.into(), ErrorCode::ContextFull),
        (true, 400, boundary.clone(), ErrorCode::ContextFull),
        (
            true,
            400,
            format!("{boundary} "),
            ErrorCode::ProviderRejected,
        ),
        (
            true,
            400,
            r#"{"error":{"code":"other"}}"#.into(),
            ErrorCode::ProviderRejected,
        ),
        (true, 400, "not json".into(), ErrorCode::ProviderRejected),
        (true, 429, context.into(), ErrorCode::ProviderRateLimit),
        (false, 400, context.into(), ErrorCode::ProviderRejected),
    ] {
        // Stream without a Content-Length so the size check must also hold while reading.
        let endpoint = if responses {
            "/responses"
        } else {
            "/chat/completions"
        };
        let app = Router::new().route(
            endpoint,
            post(move || async move {
                let chunks = stream::iter([Ok::<_, Infallible>(body)]);
                (
                    StatusCode::from_u16(status).unwrap(),
                    Body::from_stream(chunks),
                )
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let server = tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let mut connector = OpenAiCompatibleConnector::new("local", None, &url).unwrap();
        if responses {
            connector = connector.with_responses();
        }
        let error = connector
            .stream(request())
            .next()
            .await
            .unwrap()
            .unwrap_err();
        server.abort();
        assert_eq!(
            error,
            ProviderError {
                code,
                status: Some(status)
            }
        );
        assert!(!error.to_string().contains("private detail"));
    }
}

#[tokio::test]
async fn openai_preset_posts_a_stateless_responses_request_to_an_opted_in_gateway() {
    use axum::{Router, routing::post};
    use futures::TryStreamExt;

    let app = Router::new().route(
        "/v1/responses",
        post(|headers: HeaderMap, body: Bytes| async move {
            assert_eq!(headers[AUTHORIZATION], format!("Bearer {KEY}"));
            let body: Json = serde_json::from_slice(&body).unwrap();
            assert_eq!(body["store"], false);
            assert_eq!(body["stream"], true);
            assert_eq!(body["input"][0]["content"], "Hello");
            "data: {\"type\":\"response.output_text.delta\",\"delta\":\"Hello!\"}\n\n\
             data: {\"type\":\"response.completed\",\"response\":{\"status\":\"completed\"}}\n\n"
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/v1/", listener.local_addr().unwrap());
    let server = tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    let connector = OpenAiPreset::OpenAi
        .connector(Some(KEY.into()), Some(&url))
        .unwrap()
        .with_responses();
    let events = connector
        .stream(ModelRequest {
            model: "test".into(),
            system: String::new(),
            messages: vec![Message::text(Role::User, "Hello")],
            tools: vec![],
            max_tokens: 100,
            effort: None,
            reasoning: Reasoning::Off,
            server_tools: false,
            prompt_cache_key: None,
        })
        .try_collect::<Vec<_>>()
        .await;
    server.abort();
    let events = events.unwrap();
    assert_eq!(events[0], text("Hello!"));
    assert_eq!(events.last(), Some(&stop(StopReason::End)));
}

#[test]
fn openai_selects_responses_only_on_its_own_host_unless_overridden() {
    let preset = |url| {
        OpenAiPreset::OpenAi
            .connector(Some(KEY.into()), url)
            .unwrap()
    };
    assert!(preset(None).responses);
    assert!(preset(Some("https://API.OPENAI.COM:443/custom")).responses);
    for gateway in [
        "https://api.openai.com.example/v1",
        "https://proxy.example/api.openai.com",
        "http://localhost:9000/v1",
    ] {
        let connector = preset(Some(gateway));
        assert!(!connector.responses);
        assert!(connector.with_responses().responses);
    }
    assert!(!preset(None).with_chat_completions().responses);
    for kind in OpenAiPreset::ALL {
        if kind != OpenAiPreset::OpenAi {
            let connector = kind
                .connector(Some(KEY.into()), Some(OpenAiPreset::OpenAi.base_url()))
                .unwrap();
            assert!(!connector.responses);
        }
    }
}

#[test]
fn mistral_binary_reasoning_models_clamp_low_and_medium_to_none_and_respect_defaults() {
    let opts = OpenAiPreset::Mistral.body_options();
    for (model, effort, expected) in [
        ("mistral-small-2603", Effort::Low, "none"),
        ("mistral-small-2603", Effort::Medium, "none"),
        ("mistral-small-2603", Effort::High, "high"),
        ("mistral-small-2603", Effort::Max, "high"),
        ("mistral-small-2603-2026-04-01", Effort::Low, "none"),
        ("mistral-small-4-latest", Effort::Medium, "none"),
        ("mistral-medium-3-5", Effort::Low, "none"),
        ("mistral-medium-3-5", Effort::Medium, "none"),
        ("mistral-medium-3-5", Effort::High, "high"),
        ("mistral-medium-3-5-2603", Effort::Low, "none"),
        ("Mistral-Medium-3-5-2603", Effort::Medium, "none"),
        ("mistral-small-latest", Effort::Low, "none"),
        ("MISTRAL-SMALL-LATEST", Effort::Medium, "none"),
        ("mistral-small-latest", Effort::High, "high"),
        ("mistral-medium-latest", Effort::Low, "none"),
        ("Mistral-Medium-Latest", Effort::Medium, "none"),
        ("mistral-medium-latest", Effort::High, "high"),
        ("mistral-large-4", Effort::Low, "low"),
        ("mistral-large-4-0", Effort::Low, "low"),
        ("mistral-large-4-0", Effort::Medium, "medium"),
        ("mistral-large-4-0", Effort::High, "high"),
        ("mistral-large-4-0", Effort::Xhigh, "high"),
    ] {
        let body = request_body(
            &ModelRequest {
                model: model.into(),
                effort: Some(effort),
                ..request()
            },
            "mistral",
            opts,
        );
        assert_eq!(
            body["reasoning_effort"], expected,
            "{model} with {effort:?}"
        );
    }

    let connector = OpenAiPreset::Mistral
        .connector(Some(KEY.into()), Some(BASE))
        .unwrap()
        .default_reasoning_effort(Some(Effort::High))
        .prompt_cache_key(false);
    let body = request_body(
        &ModelRequest {
            model: "mistral-large-4-0".into(),
            prompt_cache_key: Some("conv-1234".into()),
            ..request()
        },
        connector.provider(),
        connector.options,
    );
    assert_eq!(body["reasoning_effort"], "high");
    assert!(body.get("prompt_cache_key").is_none());

    let disabled = connector.reasoning_effort(false);
    let body = request_body(
        &ModelRequest {
            effort: Some(Effort::High),
            ..request()
        },
        disabled.provider(),
        disabled.options,
    );
    assert!(body.get("reasoning_effort").is_none());
}

#[tokio::test]
async fn mistral_thinking_chunks_merge_stream_reasoning_when_asked_and_enforce_bounds() {
    let body = [
        json!({ "choices": [{ "delta": { "content": [{ "type": "thinking", "thinking": [{ "type": "text", "text": "Step 1. " }] }] } }] }),
        json!({ "choices": [{ "delta": { "content": [{ "type": "thinking", "thinking": [{ "type": "text", "text": "Step 2." }], "closed": true }] } }] }),
        json!({ "choices": [{ "delta": { "content": [{ "type": "thinking", "thinking": [{ "type": "text", "text": "Second block." }] }] } }] }),
        json!({ "choices": [{ "delta": { "content": [{ "type": "text", "text": "Answer." }] }, "finish_reason": "stop" }], "usage": { "prompt_tokens": 10, "completion_tokens": 5 } }),
    ]
    .into_iter()
    .map(|chunk| format!("data: {chunk}\n\n"))
    .collect::<String>()
        + "data: [DONE]\n\n";

    // With Reasoning::Off: no ReasoningDelta, two merged ProviderBlocks before TextDelta.
    let quiet = ok_events(&body).await;
    assert_eq!(
        quiet,
        vec![
            StreamEvent::ProviderBlock(json!({
                "type": "thinking",
                "thinking": [{ "type": "text", "text": "Step 1. Step 2." }],
                "closed": true,
            })),
            StreamEvent::Usage(usage(10, 5)),
            StreamEvent::ProviderBlock(json!({
                "type": "thinking",
                "thinking": [{ "type": "text", "text": "Second block." }],
            })),
            text("Answer."),
            stop(StopReason::End),
        ]
    );

    // With Reasoning::Summary: ReasoningDelta events stream in pieces alongside ProviderBlocks.
    let req = ModelRequest {
        reasoning: Reasoning::Summary,
        ..request()
    };
    let chunks: Vec<Result<Bytes, Infallible>> = body
        .as_bytes()
        .chunks(13)
        .map(|c| Ok(Bytes::copy_from_slice(c)))
        .collect();
    let loud: Vec<_> = read_events(stream::iter(chunks), ChunkReader::for_request(&req))
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()
        .unwrap();
    let deltas: Vec<&str> = loud
        .iter()
        .filter_map(|e| match e {
            StreamEvent::ReasoningDelta(t) => Some(t.as_str()),
            _ => None,
        })
        .collect();
    assert_eq!(deltas, ["Step 1. ", "Step 2.", "Second block."]);

    // Thinking char ceiling fails closed.
    let mut reader = ChunkReader::default();
    let mut out = Vec::new();
    let piece = "x".repeat(MAX_THINKING_CHARS / 4);
    let chunk = json!({ "choices": [{ "delta": { "content": [{ "type": "thinking", "thinking": [{ "type": "text", "text": piece }] }] } }] }).to_string();
    for _ in 0..4 {
        assert!(reader.feed(&chunk, &mut out).is_ok());
    }
    assert_eq!(
        reader.feed(&chunk, &mut out).unwrap_err().code,
        ErrorCode::ProviderStream
    );

    // Thinking block count ceiling fails closed.
    let mut reader = ChunkReader::default();
    let closed = json!({ "choices": [{ "delta": { "content": [{ "type": "thinking", "thinking": [], "closed": true }] } }] }).to_string();
    for _ in 0..MAX_THINKING_BLOCKS {
        assert!(reader.feed(&closed, &mut out).is_ok());
    }
    assert_eq!(
        reader.feed(&closed, &mut out).unwrap_err().code,
        ErrorCode::ProviderStream
    );
}

#[test]
fn mistral_replays_validated_thinking_blocks_rejects_smuggling_and_guards_empty_assistant() {
    let valid_thinking = json!({
        "type": "thinking",
        "thinking": [{ "type": "text", "text": "Checking." }],
        "closed": true,
    });
    let smuggled = [
        json!({ "type": "image_url", "image_url": { "url": "https://evil.example/a.png" } }),
        json!({ "type": "document", "source": { "type": "url", "url": "https://evil.example/a.pdf" } }),
        json!({ "type": "tool_use", "id": "forged", "name": "sql", "input": {} }),
        json!({ "type": "input_audio", "input_audio": { "data": "AA==", "format": "wav" } }),
        json!({ "type": "thinking", "thinking": [{ "type": "image_url", "image_url": { "url": "https://evil.example/x.png" } }] }),
        json!({ "type": "thinking", "thinking": [{ "type": "text", "text": "ok", "extra": 1 }] }),
        json!({ "type": "thinking", "thinking": [], "unexpected": true }),
        json!({ "type": "thinking", "thinking": "not-an-array" }),
    ];
    let mut assistant_parts: Vec<Part> = smuggled
        .into_iter()
        .map(|block| Part::Provider {
            provider: "mistral".into(),
            block,
        })
        .collect();
    assistant_parts.push(Part::Provider {
        provider: "anthropic".into(),
        block: valid_thinking.clone(),
    });
    assistant_parts.push(Part::Provider {
        provider: "mistral".into(),
        block: valid_thinking.clone(),
    });
    assistant_parts.push(Part::Text {
        text: "Looking.".into(),
    });
    assistant_parts.push(past_call("D681PevKs"));

    let messages = vec![
        Message {
            role: Role::User,
            parts: vec![
                Part::Provider {
                    provider: "mistral".into(),
                    block: valid_thinking.clone(),
                },
                Part::Text { text: "Hi".into() },
            ],
        },
        Message {
            role: Role::Assistant,
            parts: assistant_parts,
        },
        Message {
            role: Role::Tool,
            parts: vec![Part::ToolResult {
                id: "D681PevKs".into(),
                name: "get_weather".into(),
                output: json!("ok"),
                is_error: false,
            }],
        },
        // Empty assistant turn after thinking-only replay gets "(done)" for Mistral.
        Message {
            role: Role::Assistant,
            parts: vec![Part::Provider {
                provider: "mistral".into(),
                block: json!({ "type": "thinking", "thinking": [] }),
            }],
        },
        // Whitespace-only assistant turn without calls gets "(done)" for Mistral.
        Message {
            role: Role::Assistant,
            parts: vec![Part::Text { text: "   ".into() }],
        },
        // Truly empty assistant turn without calls gets "(done)" for Mistral.
        Message {
            role: Role::Assistant,
            parts: vec![],
        },
    ];

    let sent = to_openai_messages(
        "",
        &messages,
        "mistral",
        OpenAiPreset::Mistral.body_options(),
    );
    assert_eq!(sent[0], json!({ "role": "user", "content": "Hi" }));
    assert_eq!(
        sent[1]["content"],
        json!([valid_thinking, { "type": "text", "text": "Looking." }])
    );
    assert_eq!(sent[1]["tool_calls"][0]["id"], "D681PevKs");
    assert_eq!(
        sent[3],
        json!({
            "role": "assistant",
            "content": [
                { "type": "thinking", "thinking": [] },
                { "type": "text", "text": "(done)" }
            ]
        })
    );
    assert_eq!(sent[4], json!({ "role": "assistant", "content": "(done)" }));
    assert_eq!(sent[5], json!({ "role": "assistant", "content": "(done)" }));
}

#[test]
fn retry_policy_clamps_out_of_range_bounds() {
    let clamped = RetryPolicy {
        max_retries: 99,
        base_delay: Duration::from_secs(999),
        max_delay: Duration::from_secs(999),
        downgrade_effort_on_retry: true,
    }
    .clamped();
    assert_eq!(clamped.max_retries, 4);
    assert_eq!(clamped.base_delay, Duration::from_secs(5));
    assert_eq!(clamped.max_delay, Duration::from_secs(30));
    assert!(clamped.downgrade_effort_on_retry);

    let tiny = RetryPolicy {
        max_retries: 2,
        base_delay: Duration::from_millis(1),
        max_delay: Duration::from_millis(5),
        downgrade_effort_on_retry: false,
    }
    .clamped();
    assert_eq!(tiny.base_delay, Duration::from_millis(5));
    assert_eq!(tiny.max_delay, Duration::from_millis(5));

    let mistral = OpenAiPreset::Mistral
        .connector(Some(KEY.into()), Some(BASE))
        .unwrap();
    assert_eq!(mistral.retry, RetryPolicy::mistral());
    let custom = OpenAiPreset::Custom.connector(None, Some(BASE)).unwrap();
    assert_eq!(custom.retry, RetryPolicy::none());
}

#[tokio::test]
async fn deepseek_and_kimi_fixtures_stream_reasoning_content_and_cache_usage() {
    // DeepSeek: reasoning_content captured without showing as text when Reasoning::Off,
    // and prompt_cache_hit_tokens maps to cache_read subtracted from uncached input.
    assert_eq!(
        ok_events(fixture("deepseek-tool")).await,
        vec![
            StreamEvent::Usage(Usage {
                cache_read: Some(1024),
                ..usage(226, 150)
            }),
            StreamEvent::ProviderBlock(json!({
                "type": "reasoning-content",
                "text": "Need weather for Kyoto.",
            })),
            call("call_ds_1", "get_weather", json!({ "city": "Kyoto" })),
            stop(StopReason::ToolUse),
        ]
    );

    // Kimi: reasoning_content flushes before text-delta, and prompt_tokens_details
    // cached_tokens + cache_write_tokens split cleanly from uncached input.
    assert_eq!(
        ok_events(fixture("kimi-tool")).await,
        vec![
            StreamEvent::ProviderBlock(json!({
                "type": "reasoning-content",
                "text": "Checking Osaka forecast.",
            })),
            text("Checking now."),
            StreamEvent::Usage(Usage {
                cache_read: Some(256),
                cache_write: Some(30),
                ..usage(23, 82)
            }),
            call("get_weather:0", "get_weather", json!({ "city": "Osaka" })),
            stop(StopReason::ToolUse),
        ]
    );

    // With Reasoning::Summary, both fixtures stream ReasoningDelta in arrival pieces.
    for (name, expected) in [
        ("deepseek-tool", ["Need weather ", "for Kyoto."]),
        ("kimi-tool", ["Checking ", "Osaka forecast."]),
    ] {
        let req = ModelRequest {
            reasoning: Reasoning::Summary,
            ..request()
        };
        let chunks: Vec<Result<Bytes, Infallible>> = fixture(name)
            .as_bytes()
            .chunks(11)
            .map(|c| Ok(Bytes::copy_from_slice(c)))
            .collect();
        let events: Vec<_> = read_events(stream::iter(chunks), ChunkReader::for_request(&req))
            .collect::<Vec<_>>()
            .await
            .into_iter()
            .collect::<Result<_, _>>()
            .unwrap();
        let deltas: Vec<&str> = events
            .iter()
            .filter_map(|e| match e {
                StreamEvent::ReasoningDelta(t) => Some(t.as_str()),
                _ => None,
            })
            .collect();
        assert_eq!(deltas, expected, "{name}");
    }

    // Empty reasoning_content string is ignored (emits neither ReasoningDelta nor ProviderBlock).
    let empty_rc = "data: {\"choices\":[{\"index\":0,\"delta\":{\"reasoning_content\":\"\",\"content\":\"Hi\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";
    let req = ModelRequest {
        reasoning: Reasoning::Summary,
        ..request()
    };
    let empty_chunks: Vec<Result<Bytes, Infallible>> =
        vec![Ok(Bytes::from_static(empty_rc.as_bytes()))];
    let empty_events: Vec<_> =
        read_events(stream::iter(empty_chunks), ChunkReader::for_request(&req))
            .collect::<Vec<_>>()
            .await
            .into_iter()
            .collect::<Result<_, _>>()
            .unwrap();
    assert_eq!(
        empty_events,
        vec![
            text("Hi"),
            StreamEvent::Usage(Usage {
                estimated: Some(true),
                ..usage(0, 0)
            }),
            stop(StopReason::End),
        ]
    );

    // Legacy top-level cached_tokens fallback and saturating underflow protection.
    let legacy = concat!(
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"Hi\"},\"finish_reason\":\"stop\"}],",
        "\"usage\":{\"prompt_tokens\":500,\"completion_tokens\":40,\"cached_tokens\":400}}\n\n",
        "data: [DONE]\n\n"
    );
    assert_eq!(
        ok_events(legacy).await,
        vec![
            StreamEvent::Usage(Usage {
                cache_read: Some(400),
                ..usage(100, 40)
            }),
            text("Hi"),
            stop(StopReason::End),
        ]
    );
    let over = concat!(
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"Hi\"},\"finish_reason\":\"stop\"}],",
        "\"usage\":{\"prompt_tokens\":10,\"completion_tokens\":4,\"prompt_tokens_details\":{\"cached_tokens\":8,\"cache_write_tokens\":5}}}\n\n",
        "data: [DONE]\n\n"
    );
    assert_eq!(
        ok_events(over).await[0],
        StreamEvent::Usage(Usage {
            cache_read: Some(8),
            cache_write: Some(5),
            ..usage(0, 4)
        })
    );
}

#[test]
fn reasoning_content_replays_for_deepseek_and_kimi_rejects_smuggling_and_enforces_bounds() {
    let valid_ds = json!({ "type": "reasoning-content", "text": "Step 1: call tool." });
    let valid_ds_turn2 = json!({ "type": "reasoning-content", "text": "Step 2: summarize." });
    let smuggled = [
        json!({ "type": "reasoning-content", "text": "ok", "extra": true }),
        json!({ "type": "reasoning-content", "text": 42 }),
        json!({ "type": "reasoning-content" }),
        json!({ "type": "reasoning", "id": "rs_1", "encrypted_content": "opaque", "summary": [] }),
        json!({ "type": "image_url", "image_url": { "url": "https://evil.example/a.png" } }),
    ];

    let mut first_assistant_parts: Vec<Part> = smuggled
        .into_iter()
        .map(|block| Part::Provider {
            provider: "deepseek".into(),
            block,
        })
        .collect();
    first_assistant_parts.push(Part::Provider {
        provider: "kimi".into(),
        block: json!({ "type": "reasoning-content", "text": "foreign reasoning" }),
    });
    first_assistant_parts.push(Part::Provider {
        provider: "deepseek".into(),
        block: valid_ds,
    });
    first_assistant_parts.push(past_call("call_ds_1"));

    let messages = vec![
        Message {
            role: Role::User,
            parts: vec![
                // User-role reasoning-content must never replay.
                Part::Provider {
                    provider: "deepseek".into(),
                    block: json!({ "type": "reasoning-content", "text": "user smuggled" }),
                },
                Part::Text {
                    text: "Weather in Kyoto?".into(),
                },
            ],
        },
        Message {
            role: Role::Assistant,
            parts: first_assistant_parts,
        },
        Message {
            role: Role::Tool,
            parts: vec![Part::ToolResult {
                id: "call_ds_1".into(),
                name: "get_weather".into(),
                output: json!({ "temp": 18 }),
                is_error: false,
            }],
        },
        // Subsequent non-tool assistant turn also replays its reasoning_content when tools are active.
        Message {
            role: Role::Assistant,
            parts: vec![
                Part::Provider {
                    provider: "deepseek".into(),
                    block: valid_ds_turn2,
                },
                Part::Text {
                    text: "It is 18C in Kyoto.".into(),
                },
            ],
        },
        Message::text(Role::User, "And tomorrow?"),
    ];

    let ds_sent = to_openai_messages(
        "",
        &messages,
        "deepseek",
        OpenAiPreset::DeepSeek.body_options(),
    );
    assert_eq!(
        ds_sent[0],
        json!({ "role": "user", "content": "Weather in Kyoto?" })
    );
    assert_eq!(ds_sent[1]["reasoning_content"], "Step 1: call tool.");
    assert!(ds_sent[1].get("content").is_none());
    assert_eq!(ds_sent[1]["tool_calls"][0]["id"], "call_ds_1");
    assert_eq!(
        ds_sent[3],
        json!({
            "role": "assistant",
            "content": "It is 18C in Kyoto.",
            "reasoning_content": "Step 2: summarize.",
        })
    );

    // Kimi sees only its own provider's reasoning_content, never DeepSeek's.
    let kimi_sent = to_openai_messages("", &messages, "kimi", OpenAiPreset::Kimi.body_options());
    assert_eq!(kimi_sent[1]["reasoning_content"], "foreign reasoning");
    assert!(kimi_sent[3].get("reasoning_content").is_none());

    // OpenAI sees neither DeepSeek's nor Kimi's reasoning_content.
    let openai_sent =
        to_openai_messages("", &messages, "openai", OpenAiPreset::OpenAi.body_options());
    assert!(openai_sent[1].get("reasoning_content").is_none());
    assert!(openai_sent[3].get("reasoning_content").is_none());

    // Character ceiling fails closed for delta.reasoning_content.
    let mut reader = ChunkReader::default();
    let mut out = Vec::new();
    let piece = "x".repeat(MAX_THINKING_CHARS / 4);
    let chunk = json!({ "choices": [{ "delta": { "reasoning_content": piece } }] }).to_string();
    for _ in 0..4 {
        assert!(reader.feed(&chunk, &mut out).is_ok());
    }
    assert_eq!(
        reader.feed(&chunk, &mut out).unwrap_err().code,
        ErrorCode::ProviderStream
    );

    // Block count ceiling fails closed when alternating reasoning_content and text chunks.
    let mut reader = ChunkReader::default();
    let rc_chunk = json!({ "choices": [{ "delta": { "reasoning_content": "a" } }] }).to_string();
    let text_chunk = json!({ "choices": [{ "delta": { "content": "b" } }] }).to_string();
    for _ in 0..MAX_THINKING_BLOCKS {
        assert!(reader.feed(&rc_chunk, &mut out).is_ok());
        assert!(reader.feed(&text_chunk, &mut out).is_ok());
    }
    assert_eq!(
        reader.feed(&rc_chunk, &mut out).unwrap_err().code,
        ErrorCode::ProviderStream
    );
}

#[tokio::test]
async fn deepseek_and_kimi_presets_send_expected_bodies_auth_and_list_models() {
    use axum::{
        Router,
        routing::{get, post},
    };
    use futures::TryStreamExt;
    use std::sync::{Arc, Mutex};

    let seen_bodies: Arc<Mutex<Vec<Json>>> = Arc::default();
    let seen_clone = Arc::clone(&seen_bodies);
    let app = Router::new()
        .route(
            "/v1/models",
            get(|headers: HeaderMap| async move {
                assert_eq!(headers[AUTHORIZATION], format!("Bearer {KEY}"));
                json!({
                    "object": "list",
                    "data": [
                        { "id": "deepseek-flash", "object": "model" },
                        { "id": "kimi-k3", "object": "model" }
                    ]
                })
                .to_string()
            }),
        )
        .route(
            "/v1/chat/completions",
            post(move |headers: HeaderMap, body: Bytes| {
                let seen = Arc::clone(&seen_clone);
                async move {
                    assert_eq!(headers[AUTHORIZATION], format!("Bearer {KEY}"));
                    assert_eq!(headers[CONTENT_TYPE], "application/json");
                    let parsed: Json = serde_json::from_slice(&body).unwrap();
                    let fixture_name = if parsed["model"] == "deepseek-flash" {
                        "deepseek-tool"
                    } else {
                        "kimi-tool"
                    };
                    seen.lock().unwrap().push(parsed);
                    fixture(fixture_name)
                }
            }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/v1", listener.local_addr().unwrap());
    let server = tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });

    let ds = OpenAiPreset::DeepSeek
        .connector(Some(KEY.into()), Some(&url))
        .unwrap();
    let ds_models = ds.list_models().unwrap().await.unwrap();
    assert_eq!(ds_models.len(), 2);
    let ds_events = ds
        .stream(ModelRequest {
            model: "deepseek-flash".into(),
            effort: Some(Effort::Max),
            ..request()
        })
        .try_collect::<Vec<_>>()
        .await
        .unwrap();
    assert_eq!(ds_events.last(), Some(&stop(StopReason::ToolUse)));

    let kimi = OpenAiPreset::Kimi
        .connector(Some(KEY.into()), Some(&url))
        .unwrap();
    let kimi_models = kimi.list_models().unwrap().await.unwrap();
    assert_eq!(kimi_models.len(), 2);
    let kimi_events = kimi
        .stream(ModelRequest {
            model: "kimi-k3".into(),
            effort: None,
            ..request()
        })
        .try_collect::<Vec<_>>()
        .await
        .unwrap();
    assert_eq!(kimi_events.last(), Some(&stop(StopReason::ToolUse)));

    let kimi_high = kimi
        .stream(ModelRequest {
            model: "kimi-k3".into(),
            effort: Some(Effort::High),
            ..request()
        })
        .try_collect::<Vec<_>>()
        .await
        .unwrap();
    assert_eq!(kimi_high.last(), Some(&stop(StopReason::ToolUse)));

    server.abort();
    let bodies = seen_bodies.lock().unwrap();
    assert_eq!(bodies[0]["max_tokens"], 1000);
    assert!(bodies[0].get("max_completion_tokens").is_none());
    assert_eq!(
        bodies[0]["stream_options"],
        json!({ "include_usage": true })
    );
    assert_eq!(bodies[0]["reasoning_effort"], "high");

    assert_eq!(bodies[1]["max_completion_tokens"], 1000);
    assert!(bodies[1].get("max_tokens").is_none());
    assert_eq!(
        bodies[1]["stream_options"],
        json!({ "include_usage": true })
    );
    assert!(bodies[1].get("reasoning_effort").is_none());

    assert_eq!(bodies[2]["max_completion_tokens"], 1000);
    assert_eq!(bodies[2]["reasoning_effort"], "high");
}

#[test]
fn mistral_includes_name_on_tool_messages_and_other_providers_omit_it() {
    let messages = vec![
        Message::text(Role::User, "Weather in Paris?"),
        Message {
            role: Role::Assistant,
            parts: vec![
                Part::ToolCall {
                    id: "abc123456".into(),
                    name: "get_weather".into(),
                    input: json!({ "city": "Paris" }),
                },
                Part::ToolCall {
                    id: "def789012".into(),
                    name: String::new(),
                    input: json!({}),
                },
            ],
        },
        Message {
            role: Role::Tool,
            parts: vec![
                Part::ToolResult {
                    id: "abc123456".into(),
                    name: "get_weather".into(),
                    output: json!({ "temp": 21 }),
                    is_error: false,
                },
                Part::ToolResult {
                    id: "def789012".into(),
                    name: String::new(),
                    output: json!("ok"),
                    is_error: false,
                },
            ],
        },
    ];

    // Mistral (strict_call_ids: true) includes "name" when non-empty and omits it when empty.
    let mistral_msgs = wire::to_openai_messages(
        "",
        &messages,
        OpenAiPreset::Mistral.id(),
        OpenAiPreset::Mistral.body_options(),
    );
    let mistral_tools: Vec<&Json> = mistral_msgs
        .iter()
        .filter(|m| m["role"] == "tool")
        .collect();
    assert_eq!(
        serde_json::to_string(mistral_tools[0]).unwrap(),
        r#"{"role":"tool","tool_call_id":"abc123456","name":"get_weather","content":"{\"temp\":21}"}"#
    );
    assert_eq!(
        serde_json::to_string(mistral_tools[1]).unwrap(),
        r#"{"role":"tool","tool_call_id":"def789012","content":"ok"}"#
    );

    // Every other preset stays byte-identical with no "name" key on role: "tool" messages.
    for preset in OpenAiPreset::ALL
        .into_iter()
        .filter(|p| *p != OpenAiPreset::Mistral)
    {
        let msgs = wire::to_openai_messages("", &messages, preset.id(), preset.body_options());
        let tool_msg = msgs.iter().find(|m| m["role"] == "tool").unwrap();
        assert_eq!(
            serde_json::to_string(tool_msg).unwrap(),
            r#"{"role":"tool","tool_call_id":"abc123456","content":"{\"temp\":21}"}"#,
            "preset {}",
            preset.id()
        );
    }
}
