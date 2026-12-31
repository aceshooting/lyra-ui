use super::*;
use crate::connector::{StopReason, StreamEvent, ToolSpec};
use crate::types::{ErrorCode, Usage};
use bytes::Bytes;
use futures::{StreamExt, stream};

fn request() -> ModelRequest {
    ModelRequest {
        model: "gpt-5.4".into(),
        system: "Instructions".into(),
        messages: vec![Message::text(Role::User, "Hello")],
        tools: vec![ToolSpec {
            name: "lookup".into(),
            description: "Look up a value".into(),
            input_schema: json!({"type":"object"}),
        }],
        max_tokens: 500,
        effort: Some(Effort::Xhigh),
        reasoning: Reasoning::Summary,
        server_tools: false,
        prompt_cache_key: None,
    }
}

fn provider(block: Json) -> Part {
    Part::Provider {
        provider: "openai".into(),
        block,
    }
}

#[test]
fn protects_stateless_fields_and_allows_model_specific_options() {
    assert!(OpenAiResponsesConnector::new("").is_err());
    let connector = OpenAiResponsesConnector::new("example-key").unwrap();
    assert!(!format!("{connector:?}").contains("example-key"));
    assert!(connector.clone().base_url("https://x:y@gateway/").is_err());
    let connector = connector
        .base_url("https://gateway.example/v1/")
        .unwrap()
        .extra_body(|model| {
            assert_eq!(model, "gpt-5.4");
            Some(
                json!({
                    "metadata":{"app":"sample"}, "previous_response_id":"bad",
                    "conversation":"bad", "store":true, "input":[], "tools":[],
                    "stream":false, "instructions":"wrong", "max_output_tokens":1,
                    "model":"other", "include":[], "reasoning":{"effort":"low"}
                })
                .as_object()
                .unwrap()
                .clone(),
            )
        });
    assert_eq!(connector.provider(), "openai");
    let body = connector.body(&request());
    assert!(body.get("instructions").is_none());
    assert_eq!(
        body["input"][0],
        json!({"role":"developer","content":[{"type":"input_text","text":"Instructions"}]})
    );
    assert_eq!(body["input"][1], json!({"role":"user","content":"Hello"}));
    assert_eq!(body["metadata"]["app"], "sample");
    assert_eq!(body["model"], "gpt-5.4");
    assert_eq!(body["stream"], true);
    assert_eq!(body["store"], false);
    assert_eq!(body["max_output_tokens"], 500);
    assert_eq!(body["include"], json!(["reasoning.encrypted_content"]));
    assert_eq!(
        body["reasoning"],
        json!({"effort":"xhigh","summary":"auto"})
    );
    assert!(body.get("conversation").is_none());
    assert!(body.get("previous_response_id").is_none());
    assert_eq!(
        body["tools"],
        json!([{"type":"function","name":"lookup","description":"Look up a value",
                "parameters":{"type":"object"},"strict":false}])
    );
}

#[test]
fn preserves_omitted_effort_and_maps_supported_levels() {
    let connector = OpenAiResponsesConnector::new("key").unwrap();
    let mut req = request();
    req.reasoning = Reasoning::Off;
    req.effort = None;
    req.tools.clear();
    let body = connector.body(&req);
    assert!(body.get("reasoning").is_none());
    assert!(body.get("tools").is_none());
    let connector = connector.with_no_reasoning();
    assert_eq!(connector.body(&req)["reasoning"]["effort"], "none");
    for model in [
        "gpt-5",
        "gpt-5.2-pro",
        "gpt-6.3-astra",
        "gpt-6.2-sol",
        "custom",
    ] {
        req.model = model.into();
        assert!(connector.body(&req).get("reasoning").is_none(), "{model}");
    }
    for model in [
        "gpt-5.1",
        "gpt-5.2",
        "gpt-5.4-mini",
        "gpt-5.5",
        "gpt-5.6-terra",
        "gpt-6-luna",
        "gpt-6.1-terra",
    ] {
        req.model = model.into();
        assert_eq!(
            connector.body(&req)["reasoning"]["effort"],
            "none",
            "{model}"
        );
    }
    for (model, selected, sent) in [
        ("gpt-5", Effort::Max, "high"),
        ("gpt-5-mini", Effort::Xhigh, "high"),
        ("gpt-5-nano", Effort::Max, "high"),
        ("gpt-5-pro", Effort::Low, "high"),
        ("gpt-5-pro", Effort::Max, "high"),
        ("gpt-5.1", Effort::Xhigh, "high"),
        ("gpt-5.2", Effort::Max, "xhigh"),
        ("gpt-5.2-pro", Effort::Low, "medium"),
        ("custom", Effort::Max, "xhigh"),
        ("gpt-5.4", Effort::Low, "low"),
        ("gpt-5.4-pro-2026-03-05", Effort::Low, "medium"),
        ("gpt-5.5-pro", Effort::Low, "medium"),
        ("gpt-5.5", Effort::High, "high"),
        ("gpt-5.5", Effort::Max, "xhigh"),
        ("gpt-6.3-astra", Effort::Max, "max"),
        ("gpt-6.2-sol", Effort::Max, "max"),
    ] {
        req.model = model.into();
        req.effort = Some(selected);
        assert_eq!(connector.body(&req)["reasoning"]["effort"], sent);
    }
}

#[test]
fn configured_models_get_the_same_efforts_only_on_responses() {
    let connector = OpenAiResponsesConnector::new("key").unwrap();
    let efforts = |id| connector.model_info(id).efforts;
    assert_eq!(efforts("gpt-5-pro"), [Effort::High]);
    assert_eq!(efforts("gpt-5.1"), Effort::ALL[..3]);
    assert_eq!(efforts("gpt-5.2-pro"), Effort::ALL[1..4]);
    assert_eq!(efforts("gpt-5.4-mini"), Effort::ALL[..4]);
    assert_eq!(efforts("gpt-6.3-astra-2026-10-01"), Effort::ALL);
    assert!(efforts("gpt-6.3-astra-abc").is_empty());
    assert!(efforts("gateway/model-v2").is_empty());
    assert_eq!(connector.model_info("image-analysis").id, "image-analysis");
    let chat = connector.inner.with_chat_completions();
    assert!(chat.model_info("gpt-6.3-astra").efforts.is_empty());
}

#[test]
fn explicit_breakpoints_are_limited_to_supported_models_on_the_official_api() {
    let connector = OpenAiResponsesConnector::new("key").unwrap();
    let mut req = request();
    let mark = |c: &OpenAiResponsesConnector, r: &ModelRequest| {
        c.body(r)["input"][0]["content"][0]["prompt_cache_breakpoint"].clone()
    };
    assert!(mark(&connector, &req).is_null());
    req.model = "gpt-6.3-astra".into();
    assert_eq!(mark(&connector, &req), json!({"mode":"explicit"}));
    let proxy = connector.base_url("https://proxy.example/").unwrap();
    assert!(mark(&proxy, &req).is_null());
}

#[test]
fn replays_only_matching_reasoning_and_phases_and_preserves_old_tool_pairs() {
    let mut req = request();
    let block = json!({"type":"reasoning","id":"rs_a","encrypted_content":"opaque","summary":[]});
    req.messages.push(Message {
        role: Role::Assistant,
        parts: vec![
            Part::Provider {
                provider: "other".into(),
                block: block.clone(),
            },
            provider(json!({"type":"tool-call-extra","extraContent":{"ignored":true}})),
            provider(json!({"type":"reasoning","id":"missing"})),
            provider(block.clone()),
            provider(json!({"type":"message-phase","phase":"commentary"})),
            Part::Text {
                text: "Looking".into(),
            },
            Part::ToolCall {
                id: "legacy id".into(),
                name: "lookup".into(),
                input: json!({"key":2}),
            },
            provider(block.clone()),
        ],
    });
    req.messages.push(Message {
        role: Role::Tool,
        parts: vec![Part::ToolResult {
            id: "legacy id".into(),
            name: "lookup".into(),
            output: json!("Missing"),
            is_error: true,
        }],
    });
    let items = input_items(&req.messages, "openai");
    assert_eq!(items.len(), 5);
    assert_eq!(items[1], block);
    assert_eq!(items[2]["phase"], "commentary");
    assert_eq!(items[2]["content"], "Looking");
    assert_eq!(items[3]["type"], "function_call");
    assert_eq!(items[3]["arguments"], r#"{"key":2}"#);
    assert_ne!(items[3]["call_id"], "legacy id");
    assert_eq!(items[4]["type"], "function_call_output");
    assert_eq!(items[4]["call_id"], items[3]["call_id"]);
    assert_eq!(items[4]["output"], "Error: Missing");
    let chat =
        super::super::wire::to_openai_messages("", &req.messages, "openai", Default::default());
    assert!(!json!(chat).to_string().contains("opaque"));
    assert_eq!(chat[1]["tool_calls"][0]["id"], chat[2]["tool_call_id"]);
}

#[test]
fn replay_rebuilds_reasoning_and_resets_phase_at_each_boundary() {
    let text = |s: &str| Part::Text { text: s.into() };
    let phase = |p: &str| provider(json!({"type":"message-phase","phase":p}));
    let clean = json!({"type":"reasoning","id":"rs_a","encrypted_content":"opaque",
        "summary":[{"type":"summary_text","text":"Thinking"}]});
    let mut dirty = clean.clone();
    dirty["status"] = json!("completed");
    dirty["extra"] = json!("discard");
    dirty["summary"][0]["extra"] = json!("discard");
    let history = [
        Message {
            role: Role::User,
            parts: vec![text("One "), text("two")],
        },
        Message {
            role: Role::Assistant,
            parts: vec![
                phase("final_answer"),
                provider(dirty),
                text("Plan"),
                phase("commentary"),
                text("Look"),
                text("ing"),
                phase("final_answer"),
                Part::ToolCall {
                    id: "c".into(),
                    name: "lookup".into(),
                    input: json!({}),
                },
                text("Wait"),
            ],
        },
        Message {
            role: Role::Tool,
            parts: vec![
                text("ignored"),
                Part::ToolResult {
                    id: "c".into(),
                    name: "lookup".into(),
                    output: json!("found"),
                    is_error: false,
                },
            ],
        },
        Message {
            role: Role::Assistant,
            parts: vec![
                phase("final_answer"),
                text("All "),
                text("done"),
                provider(clean.clone()),
            ],
        },
        Message::text(Role::User, "Next"),
    ];
    assert_eq!(
        input_items(&history, "openai"),
        vec![
            json!({"role":"user","content":"One two"}),
            clean.clone(),
            json!({"role":"assistant","content":"Plan"}),
            json!({"role":"assistant","content":"Looking","phase":"commentary"}),
            json!({"type":"function_call","call_id":"c","name":"lookup","arguments":"{}"}),
            json!({"role":"assistant","content":"Wait"}),
            json!({"type":"function_call_output","call_id":"c","output":"found"}),
            json!({"role":"assistant","content":"All done","phase":"final_answer"}),
            json!({"role":"user","content":"Next"}),
        ]
    );
    for (field, invalid) in [
        ("id", json!("")),
        ("id", Json::Null),
        ("encrypted_content", json!("")),
        ("summary", Json::Null),
        ("summary", json!([{"type":"input_text","text":"ignored"}])),
        ("summary", json!([{"type":"summary_text","text":false}])),
    ] {
        let mut bad = clean.clone();
        bad[field] = invalid;
        assert!(encrypted(&bad).is_none());
    }
}

async fn read(events: &[Json]) -> Vec<Result<StreamEvent, ProviderError>> {
    read_after(events, &[]).await
}

async fn read_after(
    events: &[Json],
    history: &[Message],
) -> Vec<Result<StreamEvent, ProviderError>> {
    let body: String = events
        .iter()
        .map(|event| format!("data: {event}\r\n\r\n"))
        .collect();
    let bytes = body
        .into_bytes()
        .into_iter()
        .map(|b| Ok::<_, ()>(Bytes::from(vec![b])));
    super::super::read_events(stream::iter(bytes), ResponseReader::after(history))
        .collect()
        .await
}

#[tokio::test]
async fn split_events_keep_reasoning_phase_and_calls_in_order_without_repeating_the_final_output() {
    let reasoning = json!({"type":"reasoning","id":"rs_x","status":"completed",
        "summary":[],"encrypted_content":"ciphertext"});
    let call = json!({"type":"function_call","name":"lookup","id":"fc_item",
        "call_id":"call_one","arguments":"{\"n\":2}"});
    let events = read(&[
        json!({"type":"response.created"}),
        json!({"type":"response.reasoning_summary_text.delta","delta":"Résumé"}),
        json!({"type":"response.output_item.done","item":reasoning}),
        json!({"type":"response.output_item.added","item":{"type":"message","phase":"commentary"}}),
        json!({"type":"response.output_text.delta","delta":"Check 東京"}),
        json!({"type":"response.output_item.added","output_index":2,"item":{
            "type":"function_call","call_id":"call_one","id":"fc_item","name":"lookup","arguments":""}}),
        json!({"type":"response.function_call_arguments.delta","output_index":2,"delta":"{\"n\":"}),
        json!({"type":"response.function_call_arguments.delta","output_index":2,"delta":"2}"}),
        json!({"type":"response.function_call_arguments.done","output_index":2,"arguments":"{\"n\":2}"}),
        json!({"type":"response.output_item.done","output_index":2,"item":call}),
        json!({"type":"response.completed","response":{"status":"completed","output":[reasoning,{"type":"message","content":[{"type":"output_text","text":"Check 東京"}]},call],
            "usage":{"input_tokens":100,"output_tokens":20,"input_tokens_details":{"cached_tokens":30,"cache_write_tokens":5}}}}),
    ]).await;
    assert_eq!(
        events,
        vec![
            Ok(StreamEvent::ReasoningDelta("Résumé".into())),
            Ok(StreamEvent::ProviderBlock(
                json!({"type":"reasoning","id":"rs_x","summary":[],"encrypted_content":"ciphertext"})
            )),
            Ok(StreamEvent::ProviderBlock(
                json!({"type":"message-phase","phase":"commentary"})
            )),
            Ok(StreamEvent::TextDelta("Check 東京".into())),
            Ok(StreamEvent::ToolCall {
                id: "call_one".into(),
                name: "lookup".into(),
                input: json!({"n":2})
            }),
            Ok(StreamEvent::Usage(Usage {
                input: 65,
                output: 20,
                cache_read: Some(30),
                cache_write: Some(5),
                ..Default::default()
            })),
            Ok(StreamEvent::Stop {
                reason: StopReason::ToolUse,
                category: None
            }),
        ]
    );
}

#[tokio::test]
async fn terminal_reasons_and_stream_failures_stay_distinct() {
    for (event, reason) in [
        (
            json!({"type":"response.incomplete","response":{"incomplete_details":{"reason":"max_output_tokens"}}}),
            StopReason::MaxTokens,
        ),
        (
            json!({"type":"response.incomplete","response":{"incomplete_details":{"reason":"content_filter"}}}),
            StopReason::Refusal,
        ),
        (
            json!({"type":"response.incomplete","response":{"incomplete_details":{"reason":"context_length_exceeded"}}}),
            StopReason::ContextFull,
        ),
        (
            json!({"type":"response.failed","response":{"error":{"code":"context_length_exceeded"}}}),
            StopReason::ContextFull,
        ),
    ] {
        assert_eq!(
            read(&[event]).await.last(),
            Some(&Ok(StreamEvent::Stop {
                reason,
                category: None
            }))
        );
    }
    for (event, code) in [
        (
            json!({"type":"response.output_text.delta","delta":"partial"}),
            ErrorCode::ProviderStream,
        ),
        (
            json!({"type":"response.failed","response":{"error":{"code":"server_error"}}}),
            ErrorCode::ProviderUnavailable,
        ),
        (
            json!({"type":"error","code":"rate_limit_exceeded","message":"private detail"}),
            ErrorCode::ProviderRateLimit,
        ),
        (
            json!({"type":"response.output_item.done","item":{"type":"function_call","name":"bad"}}),
            ErrorCode::ProviderStream,
        ),
        (
            json!({"type":"response.completed"}),
            ErrorCode::ProviderStream,
        ),
        (
            json!({"type":"response.completed","response":{"output":[]}}),
            ErrorCode::ProviderStream,
        ),
        (
            json!({"type":"response.completed","response":{"output":[{"type":"function_call","name":"x".repeat(65),"arguments":"{}","call_id":"c"}]}}),
            ErrorCode::ProviderStream,
        ),
        (
            json!({"type":"response.completed","response":{"output":[{"type":"function_call","name":"x","arguments":"{}","call_id":"c".repeat(257)}]}}),
            ErrorCode::ProviderStream,
        ),
        (
            json!({"type":"response.completed","response":{"status":"failed"}}),
            ErrorCode::ProviderStream,
        ),
        (
            json!({"type":"response.completed","response":{"output":{}}}),
            ErrorCode::ProviderStream,
        ),
        (
            json!({"type":"response.completed","response":{"output":[{"type":"function_call","status":"incomplete"}]}}),
            ErrorCode::ProviderStream,
        ),
    ] {
        let events = read(&[event]).await;
        assert_eq!(events.last(), Some(&Err(ProviderError::new(code))));
        assert_eq!(events.iter().filter(|e| e.is_err()).count(), 1);
    }
}

#[tokio::test]
async fn corrupted_or_broken_streams_never_complete() {
    for chunks in [
        vec![Ok(Bytes::from_static(b"data: {bad}\n\n"))],
        vec![Ok(Bytes::from_static(b"data: [DONE]\n\n"))],
        vec![
            Ok(Bytes::from_static(
                b"data: {\"type\":\"response.created\"}\n\n",
            )),
            Err(()),
        ],
    ] {
        let events: Vec<_> =
            super::super::read_events(stream::iter(chunks), ResponseReader::default())
                .collect()
                .await;
        assert_eq!(
            events,
            vec![Err(ProviderError::new(ErrorCode::ProviderStream))]
        );
    }
}

#[tokio::test]
async fn terminal_encrypted_content_keeps_its_place_before_streamed_text() {
    let item = json!({"type":"reasoning","id":"rs_final","summary":[]});
    let mut full = item.clone();
    full["encrypted_content"] = json!("opaque");
    let message = json!({"type":"message","content":[{"type":"output_text","text":"Ready."}]});
    let events = read(&[
        json!({"type":"response.output_item.done","item":item,"output_index":0}),
        json!({"type":"response.output_text.delta","output_index":1,"delta":"Ready."}),
        json!({"type":"response.completed","response":{"output":[full,message]}}),
    ])
    .await;
    let Ok(StreamEvent::ProviderBlock(block)) = &events[1] else {
        panic!("missing encrypted reasoning");
    };
    let text = Part::Text {
        text: "Ready.".into(),
    };
    let history = [Message {
        role: Role::Assistant,
        parts: vec![text, provider(block.clone())],
    }];
    assert_eq!(
        input_items(&history, "openai"),
        vec![full, json!({"role":"assistant","content":"Ready."})]
    );
}

#[tokio::test]
async fn terminal_calls_keep_raw_invalid_arguments_and_enforce_the_call_limit() {
    let terminal = |count| {
        let output = (0..count).map(|i| json!({
            "type":"function_call","name":"lookup","call_id":format!("call_{i}"),"arguments":"{"
        })).collect::<Vec<_>>();
        json!({"type":"response.completed","response":{"output":output}})
    };
    let events = read(&[terminal(2)]).await;
    assert_eq!(
        events[0],
        Ok(StreamEvent::ToolCall {
            id: "call_0".into(),
            name: "lookup".into(),
            input: json!("{")
        })
    );
    assert!(matches!(&events[1], Ok(StreamEvent::ToolCall {id, ..}) if id == "call_1"));
    assert!(matches!(
        events.last(),
        Some(Ok(StreamEvent::Stop {
            reason: StopReason::ToolUse,
            ..
        }))
    ));
    let too_many = read(&[terminal(wire::MAX_TOOL_CALLS + 1)]).await;
    assert_eq!(
        too_many.last(),
        Some(&Err(ProviderError::new(ErrorCode::ProviderStream)))
    );
}

#[test]
fn models_filter_non_chat_families_and_advertise_supported_efforts() {
    let gateway = wire::models_from(
        &json!({"data":[{"id":"image-analysis"}]}),
        wire::ModelList::Responses { official: false },
    );
    assert_eq!(
        gateway,
        [ModelInfo::new("image-analysis", "image-analysis")]
    );
    let models = super::super::wire::models_from(
        &json!({"data":[
            {"id":"gpt-6.3-astra","display_name":"Astra","capabilities":{"completion_chat":false}},
            {"id":"gpt-5.4-pro"}, {"id":"gpt-audio-mini"}, {"id":"gpt-image-1"},
            {"id":"text-embedding-3-small"}, {"id":"gpt-realtime"}, {"id":"gpt-4o-transcribe"},
            {"id":"custom-v1"}, {"id":"no-tools","capabilities":{"function_calling":false}}
        ]}),
        wire::ModelList::Responses { official: true },
    );
    assert_eq!(models.len(), 3);
    assert_eq!(models[0].label, "Astra");
    assert_eq!(models[0].efforts, Effort::ALL);
    assert_eq!(
        models[1].efforts,
        [Effort::Medium, Effort::High, Effort::Xhigh]
    );
    assert_eq!(models[2], ModelInfo::new("custom-v1", "custom-v1"));
}

#[tokio::test]
async fn terminal_only_response_and_refusal() {
    let output = json!([{"type":"message","phase":"final_answer","content":[
        {"type":"output_text","text":"Answer"}]}]);
    let events = read(&[json!({"type":"response.completed","response":{"output":output}})]).await;
    assert_eq!(
        events[0],
        Ok(StreamEvent::ProviderBlock(
            json!({"type":"message-phase","phase":"final_answer"})
        ))
    );
    assert_eq!(events[1], Ok(StreamEvent::TextDelta("Answer".into())));
    assert_eq!(
        events.last(),
        Some(&Ok(StreamEvent::Stop {
            reason: StopReason::End,
            category: None
        }))
    );
    let refused = read(&[
        json!({"type":"response.refusal.delta","delta":"Declined"}),
        json!({"type":"response.completed","response":{}}),
    ])
    .await;
    assert!(
        !refused
            .iter()
            .any(|e| matches!(e, Ok(StreamEvent::TextDelta(_))))
    );
    assert_eq!(
        refused.last(),
        Some(&Ok(StreamEvent::Stop {
            reason: StopReason::Refusal,
            category: None
        }))
    );
}

#[tokio::test]
async fn completed_supplements_streamed_items_without_repeating_calls_or_messages() {
    let call = |id| json!({"type":"function_call","name":"lookup","call_id":id,"arguments":"{}"});
    let first = json!({"type":"response.output_item.done","output_index":1,"item":call("first")});
    let message = json!({"type":"message","content":[{"type":"output_text","text":"Checking"}]});
    let reasoning =
        json!({"type":"reasoning","id":"rs_a","encrypted_content":"opaque","summary":[]});
    let events = read(&[
        json!({"type":"response.output_text.delta","delta":"Checking"}),
        json!({"type":"response.output_item.done","output_index":0,"item":message}),
        first.clone(), first,
        json!({"type":"response.output_item.done","item":call("second")}),
        json!({"type":"response.output_item.done","item":call("third")}),
        json!({"type":"response.completed","response":{"output":[message,call("first"),call("second"),call("third"),reasoning,call("last")]}}),
    ]).await;
    let events = events.into_iter().collect::<Result<Vec<_>, _>>().unwrap();
    assert_eq!(events[0], StreamEvent::TextDelta("Checking".into()));
    assert_eq!(events[4], StreamEvent::ProviderBlock(reasoning));
    let ids = events
        .iter()
        .filter_map(|e| match e {
            StreamEvent::ToolCall { id, .. } => Some(id.as_str()),
            _ => None,
        })
        .collect::<Vec<_>>();
    assert_eq!(ids, ["first", "second", "third", "last"]);
    assert_eq!(events.len(), 8);
}

#[tokio::test]
async fn incomplete_calls_and_refusal_messages_never_publish_their_payloads() {
    let events = read(&[
        json!({"type":"response.output_item.done","item":{"type":"function_call","status":"incomplete","call_id":"c","name":"lookup","arguments":"{}"}}),
        json!({"type":"response.incomplete","response":{"incomplete_details":{"reason":"max_output_tokens"}}}),
    ]).await;
    assert_eq!(events.len(), 2);
    assert_eq!(events[1], Err(ProviderError::new(ErrorCode::TooLong)));
    let events = read(&[json!({"type":"response.completed","response":{"output":[{"type":"message","content":[{"type":"refusal","refusal":"Private"}]}]}})]).await;
    assert_eq!(events.len(), 2);
    assert_eq!(
        events[1],
        Ok(StreamEvent::Stop {
            reason: StopReason::Refusal,
            category: None
        })
    );
}

#[tokio::test]
async fn mixed_unindexed_output_and_repeated_item_ids_do_not_execute_twice() {
    let message = json!({"type":"message","content":[{"type":"output_text","text":"Checking"}]});
    let call = json!({"type":"function_call","name":"lookup","arguments":"{}","call_id":"c"});
    let mut second = call.clone();
    second["id"] = json!("fc_second");
    second["call_id"] = json!("prior");
    let history = [Message {
        role: Role::Assistant,
        parts: vec![Part::ToolCall {
            id: "prior".into(),
            name: "lookup".into(),
            input: json!({}),
        }],
    }];
    let events = read_after(
        &[
            json!({"type":"response.output_text.delta","delta":"Checking"}),
            json!({"type":"response.output_item.done","item":call}),
            json!({"type":"response.output_item.done","item":second}),
            json!({"type":"response.output_item.done","item":second}),
            json!({"type":"response.completed","response":{"output":[message,call,second]}}),
        ],
        &history,
    )
    .await;
    assert_eq!(events.len(), 5);
    assert!(matches!(&events[1], Ok(StreamEvent::ToolCall {id, ..}) if id == "c"));
    assert!(
        matches!(&events[2], Ok(StreamEvent::ToolCall {id, ..}) if id != "c" && id != "prior" && !id.is_empty())
    );
    assert!(matches!(
        events.last(),
        Some(Ok(StreamEvent::Stop {
            reason: StopReason::ToolUse,
            ..
        }))
    ));
}

#[tokio::test]
async fn late_phase_and_message_suffix_round_trip_without_leaking_to_the_next_message() {
    let phase = json!({"type":"message-phase","phase":"final_answer","position":"after"});
    let events = read(&[
        json!({"type":"response.output_text.delta","delta":"Re"}),
        json!({"type":"response.output_item.done","item":{"type":"message","phase":"final_answer","content":[{"type":"output_text","text":"Ready."}]}}),
        json!({"type":"response.completed","response":{}}),
    ]).await;
    assert_eq!(events[0], Ok(StreamEvent::TextDelta("Re".into())));
    assert_eq!(events[1], Ok(StreamEvent::TextDelta("ady.".into())));
    assert_eq!(events[2], Ok(StreamEvent::ProviderBlock(phase.clone())));
    let message = Message {
        role: Role::Assistant,
        parts: vec![
            provider(phase.clone()),
            Part::Text {
                text: "Ready.".into(),
            },
            provider(phase),
            Part::Text {
                text: "Second".into(),
            },
            provider(json!({"type":"message-phase","position":"after","phase":"invalid"})),
            Part::Text { text: ".".into() },
        ],
    };
    assert_eq!(
        input_items(&[message], "openai"),
        vec![
            json!({"role":"assistant","content":"Ready.","phase":"final_answer"}),
            json!({"role":"assistant","content":"Second."}),
        ]
    );
    let events = read(&[
        json!({"type":"response.output_text.delta","delta":"Re"}),
        json!({"type":"response.completed","response":{"output":[{"type":"message","content":[{"type":"output_text","text":"Different"}]}]}}),
    ]).await;
    assert_eq!(
        events.last(),
        Some(&Err(ProviderError::new(ErrorCode::ProviderStream)))
    );
}

#[tokio::test]
async fn reported_usage_precedes_failures_and_cut_tools_do_not_succeed_after_text() {
    for event in [
        json!({"type":"response.output_item.added","item":{"type":"function_call"}}),
        json!({"type":"response.function_call_arguments.delta","delta":"{"}),
        json!({"type":"response.output_item.done","item":{"type":"function_call","status":"incomplete"}}),
    ] {
        let events = read(&[
            json!({"type":"response.output_text.delta","delta":"Working"}), event,
            json!({"type":"response.incomplete","response":{"incomplete_details":{"reason":"max_output_tokens"}}}),
        ]).await;
        assert_eq!(
            events.last(),
            Some(&Err(ProviderError::new(ErrorCode::TooLong)))
        );
    }
    let cut = read(&[
        json!({"type":"response.output_text.delta","delta":"Working"}),
        json!({"type":"response.incomplete","response":{"output":[{"type":"function_call","status":"incomplete"}],"incomplete_details":{"reason":"max_output_tokens"}}}),
    ]).await;
    assert_eq!(
        cut.last(),
        Some(&Err(ProviderError::new(ErrorCode::TooLong)))
    );
    let events = read(&[json!({"type":"response.failed","response":{
        "usage":{"input_tokens":11,"output_tokens":5},"error":{"code":"server_error"}}})])
    .await;
    assert_eq!(
        events,
        vec![
            Ok(StreamEvent::Usage(Usage {
                input: 11,
                output: 5,
                ..Default::default()
            })),
            Err(ProviderError::new(ErrorCode::ProviderUnavailable)),
        ]
    );
}

#[tokio::test]
async fn output_tracking_rejects_excess_slots_and_oversized_item_ids() {
    for event in [
        json!({"type":"response.output_text.delta","delta":"x","output_index":1024}),
        json!({"type":"response.output_item.done","item":{"type":"message","id":"a".repeat(257)}}),
    ] {
        let terminal = json!({"type":"response.completed","response":{"output":[
            {"type":"message","content":[]},{"type":"message","content":[{"type":"output_text","text":"ok"}]}
        ]}});
        assert_eq!(
            read(&[event, terminal]).await,
            vec![Err(ProviderError::new(ErrorCode::ProviderStream))]
        );
    }
}

// The TypeScript connector consumes the same SSE frames and neutral history. Expand large
// frames here so the byte-limit cases need neither large fixtures nor one allocation per byte.
fn parity_frames(frames: Vec<Json>) -> impl Iterator<Item = Result<Bytes, ()>> {
    frames.into_iter().flat_map(|mut frame| {
        let data = frame.as_object_mut().unwrap();
        let event = data.remove("$event").map_or_else(String::new, |name| {
            format!("event: {}\r\n", name.as_str().unwrap())
        });
        let count = data
            .remove("$repeat")
            .map_or(1, |n| n.as_u64().unwrap() as usize);
        assert!(count > 0);
        if let Some(size) = data.remove("$bytes") {
            data.insert(
                "delta".into(),
                json!("x".repeat(size.as_u64().unwrap() as usize)),
            );
        }
        let bytes = Bytes::from(format!("{event}data: {frame}\r\n\r\n"));
        std::iter::repeat_n(Ok(bytes), count)
    })
}

#[tokio::test]
async fn shared_responses_stream_and_history_parity() {
    let cases: Vec<Json> = serde_json::from_str(include_str!(
        "../../../../test/fixtures/openai-responses-parity.json"
    ))
    .unwrap();
    assert!(!cases.is_empty());
    let mut failures = Vec::new();
    for mut case in cases {
        let mut parts = Vec::new();
        let mut actual = json!({});
        if case.get("stream").is_some() {
            assert!(case.get("history").is_none());
            let frames = serde_json::from_value(case["stream"].take()).unwrap();
            let events = super::super::read_events(
                stream::iter(parity_frames(frames)),
                ResponseReader::default(),
            );
            futures::pin_mut!(events);
            let mut calls = Vec::new();
            let mut text = String::new();
            while let Some(event) = events.next().await {
                assert!(
                    actual["stop"].is_null() && actual["error"].is_null(),
                    "event after terminal in {}",
                    case["name"]
                );
                match event {
                    Ok(StreamEvent::TextDelta(delta)) => {
                        text.push_str(&delta);
                        parts.push(Part::Text { text: delta });
                    }
                    Ok(StreamEvent::ProviderBlock(block)) => parts.push(provider(block)),
                    Ok(StreamEvent::ToolCall { id, name, input }) => {
                        calls.push(id.clone());
                        parts.push(Part::ToolCall { id, name, input });
                    }
                    Ok(StreamEvent::Usage(usage)) => {
                        actual["usage"] = json!({"input":usage.input,"output":usage.output});
                    }
                    Ok(StreamEvent::Stop { reason, .. }) => actual["stop"] = json!(reason.as_str()),
                    Ok(StreamEvent::ReasoningDelta(_)) => {}
                    Err(error) => actual["error"] = json!(error.code.as_str()),
                }
            }
            actual["text"] = Json::String(text);
            actual["calls"] = json!(calls);
            if case.get("error").is_none() && actual["stop"].is_null() {
                failures.push(format!("{}: missing stop", case["name"]));
            }
        } else {
            parts = serde_json::from_value(case["history"].take()).unwrap();
            assert!(case["replay"].is_array());
        }
        if case.get("replay").is_some() {
            let history = [Message {
                role: Role::Assistant,
                parts,
            }];
            actual["replay"] = json!(input_items(&history, "openai"));
        }
        // Report every mismatch in one run, without dumping multi-megabyte payloads.
        for key in ["error", "stop", "text", "calls", "usage", "replay"] {
            if (key == "error" || case.get(key).is_some()) && actual[key] != case[key] {
                failures.push(format!("{}: {key}", case["name"]));
            }
        }
    }
    assert!(failures.is_empty(), "{}", failures.join(", "));
}
