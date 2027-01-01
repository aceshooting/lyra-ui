//! Integration tests for configurable turn/direct-tool bounds, server-side `default_effort`,
//! `token-limit`, parallel dashboard deadline enforcement, and opt-in `TurnEndings` (`wrap_up`,
//! `draw_reminder`, `preserve_accepted_dashboard`).

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::response::Response;
use futures::StreamExt;
use lyra_live_server::{
    AnthropicConnector, AuthVerdict, BoxFuture, Connector, ConversationStore, DrawReminderConfig,
    Effort, ErrorCode, EventStream, Host, Json, Limits, LiveServer, MemoryStore, ModelInfo,
    ModelRequest, OpenAiCompatibleConnector, OpenAiPreset, OpenHost, Outcome, Part, ProviderConfig,
    ProviderError, RequestInfo, Role, ScriptedConnector, StopReason, StoreError, StreamEvent, Tool,
    ToolContext, ToolDashboard, ToolError, ToolOutput, Transcript, TranscriptStore, TurnEndings,
    TurnReport, Usage, WrapUpConfig,
};
use serde_json::json;

#[derive(Debug)]
enum ScriptedStep {
    Events(Vec<StreamEvent>),
    Fail {
        before: Vec<StreamEvent>,
        code: ErrorCode,
    },
    Delayed {
        delay: Duration,
        events: Vec<StreamEvent>,
    },
}

#[derive(Debug)]
struct FlexConnector {
    steps: Mutex<Vec<ScriptedStep>>,
    requests: Arc<Mutex<Vec<ModelRequest>>>,
}

impl FlexConnector {
    fn new(steps: Vec<ScriptedStep>) -> (Arc<Self>, Arc<Mutex<Vec<ModelRequest>>>) {
        let requests = Arc::new(Mutex::new(Vec::new()));
        let conn = Arc::new(Self {
            steps: Mutex::new(steps),
            requests: Arc::clone(&requests),
        });
        (conn, requests)
    }
}

impl Connector for FlexConnector {
    fn provider(&self) -> &str {
        "fake"
    }

    fn stream(&self, request: ModelRequest) -> EventStream {
        self.requests.lock().unwrap().push(request);
        let step = {
            let mut steps = self.steps.lock().unwrap();
            if steps.is_empty() {
                ScriptedStep::Events(text_step("done", 1, 1))
            } else {
                steps.remove(0)
            }
        };
        match step {
            ScriptedStep::Events(events) => {
                Box::pin(futures::stream::iter(events.into_iter().map(Ok)))
            }
            ScriptedStep::Fail { before, code } => {
                let mut items: Vec<Result<StreamEvent, ProviderError>> =
                    before.into_iter().map(Ok).collect();
                items.push(Err(ProviderError::new(code)));
                Box::pin(futures::stream::iter(items))
            }
            ScriptedStep::Delayed { delay, events } => Box::pin(futures::stream::unfold(
                (Some(delay), events.into_iter()),
                |(delay, mut iter)| async move {
                    if let Some(wait) = delay {
                        tokio::time::sleep(wait).await;
                    }
                    iter.next().map(|event| (Ok(event), (None, iter)))
                },
            )),
        }
    }
}

struct RecordingHost {
    reports: Arc<Mutex<Vec<TurnReport>>>,
}

impl RecordingHost {
    fn new() -> (Self, Arc<Mutex<Vec<TurnReport>>>) {
        let reports = Arc::new(Mutex::new(Vec::new()));
        (
            Self {
                reports: Arc::clone(&reports),
            },
            reports,
        )
    }
}

impl Host for RecordingHost {
    fn authorize(&self, _request: &RequestInfo) -> AuthVerdict {
        AuthVerdict::Allow
    }

    fn on_turn(&self, report: &TurnReport) {
        self.reports.lock().unwrap().push(report.clone());
    }
}

#[derive(Debug)]
struct FailingSaveTranscripts {
    inner: MemoryStore,
}

impl TranscriptStore for FailingSaveTranscripts {
    fn load(
        &self,
        conversation_id: &str,
        owner: Option<&str>,
    ) -> Result<Option<Transcript>, StoreError> {
        self.inner.load(conversation_id, owner)
    }

    fn save(
        &self,
        _conversation_id: &str,
        _transcript: Transcript,
        _owner: Option<&str>,
    ) -> Result<(), StoreError> {
        Err(StoreError::Failed)
    }

    fn exists(&self, conversation_id: &str) -> Result<bool, StoreError> {
        self.inner.exists(conversation_id)
    }
}

type ToolRunFn =
    dyn Fn(Json, ToolContext) -> BoxFuture<'static, Result<ToolOutput, ToolError>> + Send + Sync;

struct FnTool {
    name: &'static str,
    schema: Json,
    run_fn: Arc<ToolRunFn>,
}

impl std::fmt::Debug for FnTool {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("FnTool").field("name", &self.name).finish()
    }
}

impl FnTool {
    fn new<F>(name: &'static str, f: F) -> Arc<Self>
    where
        F: Fn(Json, ToolContext) -> BoxFuture<'static, Result<ToolOutput, ToolError>>
            + Send
            + Sync
            + 'static,
    {
        Arc::new(Self {
            name,
            schema: json!({ "type": "object", "properties": {}, "additionalProperties": true }),
            run_fn: Arc::new(f),
        })
    }
}

impl Tool for FnTool {
    fn name(&self) -> &str {
        self.name
    }

    fn description(&self) -> &str {
        "Test tool."
    }

    fn input_schema(&self) -> &Json {
        &self.schema
    }

    fn run<'a>(
        &'a self,
        input: Json,
        ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>> {
        (self.run_fn)(input, ctx)
    }
}

fn text_step(text: &str, input: u64, output: u64) -> Vec<StreamEvent> {
    vec![
        StreamEvent::TextDelta(text.to_owned()),
        StreamEvent::Usage(Usage {
            input,
            output,
            ..Usage::default()
        }),
        StreamEvent::Stop {
            reason: StopReason::End,
            category: None,
        },
    ]
}

fn tool_step(calls: Vec<(&str, &str, Json)>, input: u64, output: u64) -> Vec<StreamEvent> {
    let mut events: Vec<StreamEvent> = calls
        .into_iter()
        .map(|(id, name, args)| StreamEvent::ToolCall {
            id: id.to_owned(),
            name: name.to_owned(),
            input: args,
        })
        .collect();
    events.push(StreamEvent::Usage(Usage {
        input,
        output,
        ..Usage::default()
    }));
    events.push(StreamEvent::Stop {
        reason: StopReason::ToolUse,
        category: None,
    });
    events
}

fn sample_board(id: &str) -> Json {
    json!({ "id": id, "type": "board", "children": [] })
}

fn valid_view(revision: u64) -> Json {
    json!({
        "version": "1",
        "catalog": { "id": "lyra-reviewed+dashboard/live", "version": "1" },
        "surfaceId": "live",
        "revision": revision,
        "root": { "id": "board", "type": "board" }
    })
}

fn json_request(method: &str, uri: &str, body: Option<&Json>) -> Request<Body> {
    let mut builder = Request::builder().method(method).uri(uri);
    let body = match body {
        Some(value) => {
            builder = builder.header("content-type", "application/json");
            Body::from(value.to_string())
        }
        None => Body::empty(),
    };
    builder.body(body).unwrap()
}

async fn body_bytes(response: Response) -> Vec<u8> {
    use http_body_util::BodyExt;
    response
        .into_body()
        .collect()
        .await
        .unwrap()
        .to_bytes()
        .to_vec()
}

async fn body_json(response: Response) -> Json {
    serde_json::from_slice(&body_bytes(response).await).unwrap()
}

async fn stream_events(response: Response) -> Vec<Json> {
    let text = String::from_utf8(body_bytes(response).await).unwrap();
    text.lines()
        .filter(|line| !line.trim().is_empty())
        .map(|line| serde_json::from_str(line).unwrap())
        .collect()
}

/// Streams a `/chat` response while answering every `dashboard-candidate` event via
/// `POST /dashboard-result` according to `decide`.
async fn drive_chat_with_verdicts<F>(server: &LiveServer, body: &Json, mut decide: F) -> Vec<Json>
where
    F: FnMut(&str, &str, u64) -> Option<Json>,
{
    use http_body_util::BodyExt;
    let response = server
        .handle(json_request("POST", "/chat", Some(body)), None)
        .await;
    assert_eq!(response.status(), StatusCode::OK);
    let mut stream = response.into_body();
    let mut buf = String::new();
    let mut events = Vec::new();
    while let Some(frame) = stream.frame().await {
        let frame = frame.unwrap();
        let Some(bytes) = frame.data_ref() else {
            continue;
        };
        buf.push_str(&String::from_utf8_lossy(bytes));
        while let Some(pos) = buf.find('\n') {
            let line = buf[..pos].trim().to_owned();
            buf.drain(..=pos);
            if line.is_empty() {
                continue;
            }
            let event: Json = serde_json::from_str(&line).unwrap();
            if event["type"] == "dashboard-candidate" {
                let turn_id = event["turnId"].as_str().unwrap();
                let call_id = event["callId"].as_str().unwrap();
                let revision = event["revision"].as_u64().unwrap();
                if let Some(verdict) = decide(turn_id, call_id, revision) {
                    let server = server.clone();
                    tokio::spawn(async move {
                        let _ = server
                            .handle(
                                json_request("POST", "/dashboard-result", Some(&verdict)),
                                None,
                            )
                            .await;
                    });
                }
            }
            events.push(event);
        }
    }
    events
}

#[test]
fn limits_and_turn_endings_clamp_defaults_and_hard_ceilings() {
    let defaults = Limits::default().clamped();
    assert_eq!(defaults.max_rounds, 6);
    assert_eq!(defaults.tool_timeout, Duration::from_secs(15));
    assert_eq!(defaults.direct_tool_timeout, None);
    assert_eq!(defaults.dashboard_verdict_timeout, None);
    assert_eq!(defaults.max_tool_calls_per_turn, None);
    assert_eq!(defaults.max_turn_input_tokens, None);
    assert_eq!(defaults.max_turn_output_tokens, None);
    assert_eq!(defaults.max_direct_tool_output_bytes, None);
    assert_eq!(defaults.max_messages, 120);

    // Auto-computed max_messages must clamp to 1200 even when max_rounds = 24 and max_turns = 50.
    let high_turns = Limits {
        max_rounds: 24,
        max_turns: 50,
        ..Limits::default()
    }
    .clamped();
    assert_eq!(high_turns.max_rounds, 24);
    assert_eq!(high_turns.max_messages, 1200);

    // Upper ceilings clamp cleanly.
    let capped = Limits {
        max_rounds: 99,
        tool_timeout: Duration::from_secs(999),
        direct_tool_timeout: Some(Duration::from_secs(999)),
        dashboard_verdict_timeout: Some(Duration::from_secs(120)),
        max_tool_calls_per_turn: Some(999),
        max_turn_input_tokens: Some(99_000_000),
        max_turn_output_tokens: Some(9_000_000),
        max_direct_tool_output_bytes: Some(9_000_000),
        ..Limits::default()
    }
    .clamped();
    assert_eq!(capped.max_rounds, 24);
    assert_eq!(capped.tool_timeout, Duration::from_secs(300));
    assert_eq!(capped.direct_tool_timeout, Some(Duration::from_secs(300)));
    assert_eq!(
        capped.dashboard_verdict_timeout,
        Some(Duration::from_secs(60))
    );
    assert_eq!(capped.max_tool_calls_per_turn, Some(256));
    assert_eq!(capped.max_turn_input_tokens, Some(10_000_000));
    assert_eq!(capped.max_turn_output_tokens, Some(500_000));
    assert_eq!(capped.max_direct_tool_output_bytes, Some(2_097_152));

    // Below-minimum / zero optional values fall back to None.
    let floored = Limits {
        max_rounds: 0,
        tool_timeout: Duration::ZERO,
        direct_tool_timeout: Some(Duration::ZERO),
        dashboard_verdict_timeout: Some(Duration::from_millis(10)),
        max_tool_calls_per_turn: Some(0),
        max_turn_input_tokens: Some(0),
        max_turn_output_tokens: Some(0),
        max_direct_tool_output_bytes: Some(512),
        ..Limits::default()
    }
    .clamped();
    assert_eq!(floored.max_rounds, 6);
    assert_eq!(floored.tool_timeout, Duration::from_secs(15));
    assert_eq!(floored.direct_tool_timeout, None);
    assert_eq!(floored.dashboard_verdict_timeout, None);
    assert_eq!(floored.max_tool_calls_per_turn, None);
    assert_eq!(floored.max_turn_input_tokens, None);
    assert_eq!(floored.max_turn_output_tokens, None);
    assert_eq!(floored.max_direct_tool_output_bytes, None);

    // TurnEndings clamping.
    let endings = TurnEndings {
        wrap_up: Some(WrapUpConfig {
            rounds_left: 2,
            calls_left: 0,
            time_left: Duration::ZERO,
            light_effort: Some(Effort::Low),
            note: Some("x".repeat(1500)),
        }),
        draw_reminder: Some(DrawReminderConfig {
            timeout: Duration::from_secs(1),
            min_rounds_left: 0,
            light_effort: Some(Effort::Low),
            message: Some("   ".to_owned()),
        }),
        preserve_accepted_dashboard: true,
    }
    .clamped();
    assert_eq!(
        endings
            .wrap_up
            .as_ref()
            .unwrap()
            .note
            .as_deref()
            .unwrap()
            .len(),
        1000
    );
    let rem = endings.draw_reminder.as_ref().unwrap();
    assert_eq!(rem.timeout, Duration::from_secs(5));
    assert_eq!(rem.min_rounds_left, 2);
    assert_eq!(rem.message, None);

    let rem_high = TurnEndings {
        draw_reminder: Some(DrawReminderConfig {
            timeout: Duration::from_secs(300),
            min_rounds_left: 1,
            light_effort: None,
            message: Some("y".repeat(1200)),
        }),
        ..TurnEndings::default()
    }
    .clamped();
    assert_eq!(
        rem_high.draw_reminder.as_ref().unwrap().timeout,
        Duration::from_secs(120)
    );
    assert_eq!(rem_high.draw_reminder.as_ref().unwrap().min_rounds_left, 1);
    assert_eq!(
        rem_high
            .draw_reminder
            .as_ref()
            .unwrap()
            .message
            .as_deref()
            .unwrap()
            .len(),
        1000
    );
}

#[tokio::test]
async fn chat_omitting_effort_applies_default_effort_with_and_without_advertised_picker_efforts() {
    // Case A: Provider advertises picker efforts + default_effort.
    let (conn_a, reqs_a) = FlexConnector::new(vec![
        ScriptedStep::Events(text_step("first", 1, 1)),
        ScriptedStep::Events(text_step("second", 1, 1)),
    ]);
    let server_a = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", conn_a)
                .models(vec![ModelInfo::new("m1", "Model 1")])
                .efforts(vec![Effort::Low, Effort::Medium, Effort::High])
                .default_effort(Effort::Medium),
        )
        .build()
        .unwrap();

    let cfg_a = body_json(
        server_a
            .handle(json_request("GET", "/config", None), None)
            .await,
    )
    .await;
    assert_eq!(cfg_a["providers"][0]["defaultEffort"], "medium");
    assert_eq!(
        cfg_a["providers"][0]["efforts"],
        json!(["low", "medium", "high"])
    );

    let events = stream_events(
        server_a
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "hi", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    assert_eq!(events.last().unwrap()["type"], "done");
    // Explicit effort overrides default_effort.
    let events2 = stream_events(
        server_a
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "effort": "high", "prompt": "hi", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    assert_eq!(events2.last().unwrap()["type"], "done");
    let captured_a = reqs_a.lock().unwrap().clone();
    assert_eq!(captured_a[0].effort, Some(Effort::Medium));
    assert_eq!(captured_a[1].effort, Some(Effort::High));

    // Case B: Provider with EMPTY efforts (hidden picker) + default_effort.
    let (conn_b, reqs_b) = FlexConnector::new(vec![ScriptedStep::Events(text_step("ok", 1, 1))]);
    let server_b = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", conn_b)
                .models(vec![ModelInfo::new("m1", "Model 1")])
                .default_effort(Effort::High),
        )
        .build()
        .unwrap();

    let cfg_b = body_json(
        server_b
            .handle(json_request("GET", "/config", None), None)
            .await,
    )
    .await;
    assert!(
        cfg_b["providers"][0].get("efforts").is_none(),
        "hidden picker omits efforts"
    );
    assert!(
        cfg_b["providers"][0].get("defaultEffort").is_none(),
        "hidden picker omits defaultEffort from /config"
    );
    let events_b = stream_events(
        server_b
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "hi", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    assert_eq!(events_b.last().unwrap()["type"], "done");
    assert_eq!(reqs_b.lock().unwrap()[0].effort, Some(Effort::High));

    // Case C: Non-empty efforts still reject invalid default_effort at build time.
    let invalid = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", Arc::new(ScriptedConnector::new("p", vec![])))
                .models(vec![ModelInfo::new("m1", "Model 1")])
                .efforts(vec![Effort::Low])
                .default_effort(Effort::Max),
        )
        .build();
    assert!(invalid.is_err());

    // Case D: Per-model efforts only apply default_effort on models that offer it.
    let mut m_low = ModelInfo::new("m-low", "Low");
    m_low.efforts = vec![Effort::Low];
    let mut m_both = ModelInfo::new("m-both", "Both");
    m_both.efforts = vec![Effort::Low, Effort::High];
    let (conn_d, reqs_d) = FlexConnector::new(vec![
        ScriptedStep::Events(text_step("low", 1, 1)),
        ScriptedStep::Events(text_step("both", 1, 1)),
    ]);
    let server_d = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", conn_d)
                .models(vec![m_low, m_both])
                .default_effort(Effort::High),
        )
        .build()
        .unwrap();
    let cfg_d = body_json(
        server_d
            .handle(json_request("GET", "/config", None), None)
            .await,
    )
    .await;
    assert_eq!(cfg_d["providers"][0]["defaultEffort"], "high");
    let _ = stream_events(
        server_d
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m-low", "prompt": "hi", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    let _ = stream_events(
        server_d
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m-both", "prompt": "hi", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    let captured_d = reqs_d.lock().unwrap();
    assert_eq!(captured_d[0].effort, None);
    assert_eq!(captured_d[1].effort, Some(Effort::High));
}

#[tokio::test]
async fn direct_tools_820kb_output_arrives_whole_while_chat_stays_capped() {
    let payload_820k = "x".repeat(820_000);
    let payload_200k = "y".repeat(200_000);
    let p_direct = payload_820k.clone();
    let p_chat = payload_200k.clone();
    let tool = FnTool::new("dump", move |_input, ctx| {
        let out = if ctx.direct {
            p_direct.clone()
        } else {
            p_chat.clone()
        };
        Box::pin(async move { Ok(ToolOutput::text(out)) })
    });
    let (conn, reqs) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "dump", json!({}))], 10, 5)),
        ScriptedStep::Events(text_step("done", 10, 5)),
    ]);
    let server = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn).models(vec![ModelInfo::new("m1", "M1")]))
        .tool(tool)
        .limits(Limits {
            max_direct_tool_output_bytes: Some(1_000_000),
            ..Limits::default()
        })
        .build()
        .unwrap();

    // Direct POST /tools receives full 820,000-byte payload.
    let res = server
        .handle(
            json_request(
                "POST",
                "/tools",
                Some(&json!({ "name": "dump", "input": {} })),
            ),
            None,
        )
        .await;
    assert_eq!(res.status(), StatusCode::OK);
    let body = body_json(res).await;
    assert!(body.get("isError").is_none());
    assert_eq!(body["output"].as_str().unwrap().len(), 820_000);

    // Chat tool output stays capped at default max_tool_output_bytes (131,072).
    let events = stream_events(
        server
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "run dump", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    assert_eq!(events.last().unwrap()["type"], "done");
    let tool_done = events
        .iter()
        .find(|e| e["type"] == "tool" && e["state"] == "error")
        .unwrap();
    assert!(tool_done["summary"].as_str().unwrap().contains("131072"));
    let second_req = &reqs.lock().unwrap()[1];
    assert!(matches!(
        second_req.messages.last().unwrap().parts.first(),
        Some(Part::ToolResult { is_error: true, .. })
    ));
}

#[tokio::test]
async fn direct_tool_timeout_and_config_advertisement_are_decoupled_from_chat_tool_timeout() {
    // Default config omits directToolTimeoutMs.
    let default_server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", Arc::new(ScriptedConnector::new("p", vec![])))
                .models(vec![ModelInfo::new("m1", "M1")]),
        )
        .build()
        .unwrap();
    let default_cfg = body_json(
        default_server
            .handle(json_request("GET", "/config", None), None)
            .await,
    )
    .await;
    assert!(default_cfg.get("limits").is_none());

    // Configured direct_tool_timeout advertises limits.directToolTimeoutMs.
    let advertised = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", Arc::new(ScriptedConnector::new("p", vec![])))
                .models(vec![ModelInfo::new("m1", "M1")]),
        )
        .limits(Limits {
            direct_tool_timeout: Some(Duration::from_secs(150)),
            ..Limits::default()
        })
        .build()
        .unwrap();
    let cfg = body_json(
        advertised
            .handle(json_request("GET", "/config", None), None)
            .await,
    )
    .await;
    assert_eq!(cfg["limits"]["directToolTimeoutMs"], 150_000);

    // tool_timeout > 60 s without direct_tool_timeout also advertises limits.directToolTimeoutMs.
    let inherited = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", Arc::new(ScriptedConnector::new("p", vec![])))
                .models(vec![ModelInfo::new("m1", "M1")]),
        )
        .limits(Limits {
            tool_timeout: Duration::from_secs(90),
            ..Limits::default()
        })
        .build()
        .unwrap();
    let cfg_inherited = body_json(
        inherited
            .handle(json_request("GET", "/config", None), None)
            .await,
    )
    .await;
    assert_eq!(cfg_inherited["limits"]["directToolTimeoutMs"], 90_000);

    // Short direct_tool_timeout times out POST /tools with 504 while /chat succeeds.
    let slow = FnTool::new("slow", |_input, _ctx| {
        Box::pin(async {
            tokio::time::sleep(Duration::from_millis(120)).await;
            Ok(ToolOutput::text("finished"))
        })
    });
    let (conn, _) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "slow", json!({}))], 5, 5)),
        ScriptedStep::Events(text_step("ok", 5, 5)),
    ]);
    let decoupled = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn).models(vec![ModelInfo::new("m1", "M1")]))
        .tool(slow)
        .limits(Limits {
            tool_timeout: Duration::from_secs(5),
            direct_tool_timeout: Some(Duration::from_millis(40)),
            ..Limits::default()
        })
        .build()
        .unwrap();

    let direct_res = decoupled
        .handle(
            json_request(
                "POST",
                "/tools",
                Some(&json!({ "name": "slow", "input": {} })),
            ),
            None,
        )
        .await;
    assert_eq!(direct_res.status(), StatusCode::GATEWAY_TIMEOUT);
    assert_eq!(body_json(direct_res).await, json!({ "error": "timeout" }));

    let chat_events = stream_events(
        decoupled
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "go", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    assert!(
        chat_events
            .iter()
            .any(|e| e["type"] == "tool" && e["state"] == "done")
    );
}

#[tokio::test]
async fn dashboard_verdict_timeout_decouples_from_tool_timeout_and_parallel_boards_share_single_deadline()
 {
    // Part 1: dashboard_verdict_timeout LONGER than tool_timeout succeeds without preemption.
    let (conn2, _) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(
            vec![(
                "c-dash",
                "render_dashboard",
                json!({ "title": "Board", "board": sample_board("b1") }),
            )],
            10,
            5,
        )),
        ScriptedStep::Events(text_step("shown", 10, 5)),
    ]);
    let server2 = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", conn2)
                .models(vec![ModelInfo::new("m1", "M1")])
                .efforts(vec![Effort::Low, Effort::Medium, Effort::High]),
        )
        .limits(Limits {
            tool_timeout: Duration::from_millis(60),
            dashboard_verdict_timeout: Some(Duration::from_millis(450)),
            ..Limits::default()
        })
        .build()
        .unwrap();

    use http_body_util::BodyExt;
    let response = server2
        .handle(
            json_request(
                "POST",
                "/chat",
                Some(&json!({ "provider": "p", "model": "m1", "prompt": "draw", "history": [] })),
            ),
            None,
        )
        .await;
    let mut stream = response.into_body();
    let mut buf = String::new();
    let mut seen = Vec::new();
    while let Some(frame) = stream.frame().await {
        let Some(bytes) = frame.unwrap().data_ref().cloned() else {
            continue;
        };
        buf.push_str(&String::from_utf8_lossy(&bytes));
        while let Some(pos) = buf.find('\n') {
            let line = buf[..pos].trim().to_owned();
            buf.drain(..=pos);
            if line.is_empty() {
                continue;
            }
            let event: Json = serde_json::from_str(&line).unwrap();
            if event["type"] == "dashboard-candidate" {
                let s = server2.clone();
                let verdict = json!({
                    "turnId": event["turnId"],
                    "callId": event["callId"],
                    "ok": true,
                    "view": valid_view(event["revision"].as_u64().unwrap())
                });
                tokio::spawn(async move {
                    tokio::time::sleep(Duration::from_millis(120)).await;
                    let _ = s
                        .handle(
                            json_request("POST", "/dashboard-result", Some(&verdict)),
                            None,
                        )
                        .await;
                });
            }
            seen.push(event);
        }
    }
    assert!(
        seen.iter().any(|e| e["type"] == "tool"
            && e["name"] == "render_dashboard"
            && e["state"] == "done"),
        "render_dashboard must survive past 60 ms tool_timeout and accept 120 ms verdict: {seen:?}"
    );

    // Part 2 (single-deadline concurrency test): Two parallel host-tool boards in the same step
    // where the first never gets a verdict MUST both finish within ~1x verdict_timeout (well under 2x).
    let board_tool = |name: &'static str| {
        FnTool::new(name, move |_input, _ctx| {
            Box::pin(async move {
                Ok(ToolOutput::text("data")
                    .with_dashboard(ToolDashboard::new("Auto", sample_board(name))))
            })
        })
    };
    let (conn_par, _) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(
            vec![("c-a", "sim_a", json!({})), ("c-b", "sim_b", json!({}))],
            10,
            5,
        )),
        ScriptedStep::Events(text_step("finished", 10, 5)),
    ]);
    let server_par = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn_par).models(vec![ModelInfo::new("m1", "M1")]))
        .tool(board_tool("sim_a"))
        .tool(board_tool("sim_b"))
        .limits(Limits {
            tool_timeout: Duration::from_secs(5),
            dashboard_verdict_timeout: Some(Duration::from_millis(180)),
            ..Limits::default()
        })
        .build()
        .unwrap();

    let started = Instant::now();
    let par_events = drive_chat_with_verdicts(
        &server_par,
        &json!({ "provider": "p", "model": "m1", "prompt": "run both", "history": [] }),
        |_turn_id, _call_id, _rev| None, // Never answer any candidate verdict!
    )
    .await;
    let elapsed = started.elapsed();
    assert!(
        elapsed < Duration::from_millis(320),
        "two parallel host-tool boards must share one 180 ms deadline, not stack 2x (took {elapsed:?})"
    );
    let done_tools: Vec<&Json> = par_events
        .iter()
        .filter(|e| e["type"] == "tool" && e["state"] == "done")
        .collect();
    assert_eq!(
        done_tools.len(),
        2,
        "both data tools soft-fail their boards and close as done"
    );
    assert_eq!(par_events.last().unwrap()["type"], "done");
}

#[tokio::test]
async fn max_tool_calls_per_turn_blocks_extra_host_tools_while_exempting_render_dashboard() {
    let runs = Arc::new(AtomicUsize::new(0));
    let runs_ref = Arc::clone(&runs);
    let lookup = FnTool::new("lookup", move |_input, _ctx| {
        let runs_ref = Arc::clone(&runs_ref);
        Box::pin(async move {
            let n = runs_ref.fetch_add(1, Ordering::SeqCst) + 1;
            Ok(ToolOutput::text(format!("hit-{n}")))
        })
    });
    let (conn, reqs) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "lookup", json!({}))], 10, 5)),
        ScriptedStep::Events(tool_step(
            vec![
                ("c2", "lookup", json!({})),
                ("c3", "lookup", json!({})),
                (
                    "c4",
                    "render_dashboard",
                    json!({ "title": "Chart", "board": sample_board("b1") }),
                ),
            ],
            10,
            5,
        )),
        ScriptedStep::Events(text_step("all done", 10, 5)),
    ]);
    let server = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn).models(vec![ModelInfo::new("m1", "M1")]))
        .tool(lookup)
        .limits(Limits {
            max_tool_calls_per_turn: Some(2),
            ..Limits::default()
        })
        .build()
        .unwrap();

    let events = drive_chat_with_verdicts(
        &server,
        &json!({ "provider": "p", "model": "m1", "prompt": "go", "history": [] }),
        |turn_id, call_id, rev| {
            Some(json!({
                "turnId": turn_id,
                "callId": call_id,
                "ok": true,
                "view": valid_view(rev)
            }))
        },
    )
    .await;

    assert_eq!(
        runs.load(Ordering::SeqCst),
        2,
        "3rd lookup must not execute"
    );
    assert_eq!(events.last().unwrap()["type"], "done");
    let blocked = events
        .iter()
        .find(|e| e["type"] == "tool" && e["id"] == "c3" && e["state"] == "error")
        .unwrap();
    assert_eq!(blocked["summary"], "tool-call limit reached");
    assert_eq!(blocked["ms"], 0);
    let dash_done = events
        .iter()
        .find(|e| e["type"] == "tool" && e["id"] == "c4" && e["state"] == "done")
        .unwrap();
    assert_eq!(dash_done["name"], "render_dashboard");

    let third_req = &reqs.lock().unwrap()[2];
    let tool_msg = third_req.messages.last().unwrap();
    assert!(matches!(
        &tool_msg.parts[1],
        Part::ToolResult { id, output, is_error: true, .. }
            if id == "c3" && output == "Not run: this turn reached its tool-call limit."
    ));
}

#[tokio::test]
async fn token_limits_enforce_cumulative_input_with_cache_and_output() {
    // Input limit includes input + cache_read + cache_write.
    let (conn_in, _) = FlexConnector::new(vec![ScriptedStep::Events(vec![
        StreamEvent::TextDelta("hi".to_owned()),
        StreamEvent::Usage(Usage {
            input: 400,
            output: 20,
            cache_read: Some(400),
            cache_write: Some(300),
            ..Usage::default()
        }),
        StreamEvent::Stop {
            reason: StopReason::End,
            category: None,
        },
    ])]);
    let server_in = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn_in).models(vec![ModelInfo::new("m1", "M1")]))
        .limits(Limits {
            max_turn_input_tokens: Some(1000),
            ..Limits::default()
        })
        .build()
        .unwrap();
    let events_in = stream_events(
        server_in
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "hi", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    assert_eq!(
        events_in.last().unwrap(),
        &json!({ "type": "error", "code": "token-limit" })
    );

    // Output limit accumulates across model calls.
    let tool = FnTool::new("ping", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::text("pong")) })
    });
    let (conn_out, _) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "ping", json!({}))], 100, 300)),
        ScriptedStep::Events(text_step("done", 100, 250)),
    ]);
    let server_out = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn_out).models(vec![ModelInfo::new("m1", "M1")]))
        .tool(tool)
        .limits(Limits {
            max_turn_output_tokens: Some(500),
            ..Limits::default()
        })
        .build()
        .unwrap();
    let events_out = stream_events(
        server_out
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "hi", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    assert_eq!(
        events_out.last().unwrap(),
        &json!({ "type": "error", "code": "token-limit" })
    );
}

#[tokio::test]
async fn max_rounds_above_12_succeeds_up_to_24() {
    let tool = FnTool::new("step", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::text("ok")) })
    });
    let mut steps = Vec::new();
    for i in 1..=13 {
        steps.push(ScriptedStep::Events(tool_step(
            vec![(&format!("c{i}"), "step", json!({}))],
            1,
            1,
        )));
    }
    steps.push(ScriptedStep::Events(text_step("fourteenth", 1, 1)));
    let (conn, reqs) = FlexConnector::new(steps);
    let server = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn).models(vec![ModelInfo::new("m1", "M1")]))
        .tool(tool)
        .limits(Limits {
            max_rounds: 14,
            ..Limits::default()
        })
        .build()
        .unwrap();
    let events = stream_events(
        server
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "go", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    assert_eq!(events.last().unwrap()["type"], "done");
    assert_eq!(reqs.lock().unwrap().len(), 14);
}

#[tokio::test]
async fn wrap_up_triggers_on_rounds_calls_and_time_lowers_effort_and_stays_off_wire() {
    // Non-string JSON output gets converted to compact JSON before appending the note.
    let tool = FnTool::new("fetch", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::new(json!({ "rows": 5 }))) })
    });
    let (conn, reqs) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "fetch", json!({}))], 10, 5)),
        ScriptedStep::Events(tool_step(vec![("c2", "fetch", json!({}))], 10, 5)),
        ScriptedStep::Events(text_step("summary", 10, 5)),
    ]);
    let server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", conn)
                .models(vec![ModelInfo::new("m1", "M1")])
                .efforts(vec![Effort::Low, Effort::High])
                .default_effort(Effort::High),
        )
        .tool(tool)
        .limits(Limits {
            max_rounds: 4,
            ..Limits::default()
        })
        .turn_endings(TurnEndings {
            wrap_up: Some(WrapUpConfig {
                rounds_left: 2,
                calls_left: 0,
                time_left: Duration::ZERO,
                light_effort: Some(Effort::Low),
                note: Some("Wrap up now ({rounds_left} left).".to_owned()),
            }),
            ..TurnEndings::default()
        })
        .build()
        .unwrap();

    let events = stream_events(
        server
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "go", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    assert_eq!(events.last().unwrap()["type"], "done");
    // Wire tool events never carry the wrap-up note.
    assert!(
        !events
            .iter()
            .filter(|e| e["type"] == "tool")
            .any(|e| e.to_string().contains("Wrap up now"))
    );

    let captured = reqs.lock().unwrap().clone();
    // First model call uses default High; after first tool step remaining_rounds = 3 (> 2), no note.
    assert_eq!(captured[0].effort, Some(Effort::High));
    assert_eq!(captured[1].effort, Some(Effort::High));
    assert_eq!(
        captured[1].messages.last().unwrap().parts[0],
        Part::ToolResult {
            id: "c1".to_owned(),
            name: "fetch".to_owned(),
            output: json!({ "rows": 5 }),
            is_error: false,
        }
    );
    // After second tool step remaining_rounds = 2 (<= 2): note appended and effort lowered to Low.
    assert_eq!(captured[2].effort, Some(Effort::Low));
    match &captured[2].messages.last().unwrap().parts[0] {
        Part::ToolResult { output, .. } => {
            assert_eq!(
                output.as_str().unwrap(),
                "{\"rows\":5}\n\nWrap up now (2 left)."
            );
        }
        other => panic!("unexpected part: {other:?}"),
    }

    // Trigger via calls_left AND time_left, with default note and effort starting absent.
    let tool2 = FnTool::new("fetch", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::text("raw")) })
    });
    let (conn2, reqs2) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "fetch", json!({}))], 10, 5)),
        ScriptedStep::Events(text_step("done", 10, 5)),
    ]);
    let server2 = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", conn2)
                .models(vec![ModelInfo::new("m1", "M1")])
                .efforts(vec![Effort::Low, Effort::Medium, Effort::High]),
        )
        .tool(tool2)
        .limits(Limits {
            max_rounds: 6,
            max_tool_calls_per_turn: Some(2),
            ..Limits::default()
        })
        .turn_endings(TurnEndings {
            wrap_up: Some(WrapUpConfig {
                rounds_left: 0,
                calls_left: 1,
                time_left: Duration::ZERO,
                light_effort: Some(Effort::Medium),
                note: None,
            }),
            ..TurnEndings::default()
        })
        .build()
        .unwrap();
    let _ = stream_events(
        server2
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "go", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    let captured2 = reqs2.lock().unwrap().clone();
    assert_eq!(captured2[0].effort, None);
    assert_eq!(captured2[1].effort, Some(Effort::Medium));
    match &captured2[1].messages.last().unwrap().parts[0] {
        Part::ToolResult { output, .. } => {
            assert!(
                output
                    .as_str()
                    .unwrap()
                    .contains("[Step budget: 5 steps left")
            );
        }
        other => panic!("unexpected part: {other:?}"),
    }

    // Trigger via time_left (turn timeout 5 s, time_left 10 s -> remaining < 10 s).
    let tool3 = FnTool::new("fetch", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::text("raw")) })
    });
    let (conn3, reqs3) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "fetch", json!({}))], 10, 5)),
        ScriptedStep::Events(text_step("done", 10, 5)),
    ]);
    let server3 = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", conn3)
                .models(vec![ModelInfo::new("m1", "M1")])
                .default_effort(Effort::Low),
        )
        .tool(tool3)
        .limits(Limits {
            timeout: Duration::from_secs(5),
            ..Limits::default()
        })
        .turn_endings(TurnEndings {
            wrap_up: Some(WrapUpConfig {
                rounds_left: 0,
                calls_left: 0,
                time_left: Duration::from_secs(10),
                light_effort: Some(Effort::High), // must NOT raise Low -> High!
                note: None,
            }),
            ..TurnEndings::default()
        })
        .build()
        .unwrap();
    let _ = stream_events(
        server3
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "go", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    let captured3 = reqs3.lock().unwrap();
    assert_eq!(
        captured3[1].effort,
        Some(Effort::Low),
        "must not raise effort"
    );
    match &captured3[1].messages.last().unwrap().parts[0] {
        Part::ToolResult { output, .. } => {
            assert!(output.as_str().unwrap().contains("[Step budget:"));
        }
        other => panic!("unexpected part: {other:?}"),
    }
}

#[tokio::test]
async fn draw_reminder_preserves_the_visible_reply_output_limit() {
    let query = FnTool::new("query", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::text("series").with_drawable(true)) })
    });
    let (conn, requests) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "query", json!({}))], 10, 5)),
        ScriptedStep::Events(vec![
            StreamEvent::TextDelta("The total is".to_owned()),
            StreamEvent::Stop {
                reason: StopReason::MaxTokens,
                category: None,
            },
        ]),
        ScriptedStep::Events(text_step("No board needed.", 10, 5)),
    ]);
    let store = Arc::new(MemoryStore::new(10));
    let server = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn).models(vec![ModelInfo::new("m1", "M1")]))
        .tool(query)
        .store(Arc::clone(&store) as Arc<dyn ConversationStore>)
        .shared_history(true)
        .turn_endings(TurnEndings {
            draw_reminder: Some(DrawReminderConfig::default()),
            ..TurnEndings::default()
        })
        .build()
        .unwrap();
    let events = drive_chat_with_verdicts(
        &server,
        &json!({ "provider": "p", "model": "m1", "prompt": "go", "history": [] }),
        |_, _, _| None,
    )
    .await;
    assert_eq!(requests.lock().unwrap().len(), 3);
    let done = events.last().unwrap();
    assert_eq!(done["type"], "done");
    assert_eq!(done["history"][3]["parts"][0]["text"], "The total is");
    let id = events[0]["conversationId"].as_str().unwrap();
    let records = store.read(id, lyra_live_server::OwnerScope::Any).unwrap();
    assert_eq!(records[0].reply, "The total is");
    assert_eq!(done["stopReason"], "max-tokens");
}

#[tokio::test]
async fn draw_reminder_honors_drawable_flag_mutes_text_closes_on_accept_and_rolls_back_on_failure()
{
    // Case 1: drawable = true -> fires once, mutes text, applies light_effort, closes on accept.
    let chartable = FnTool::new("query", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::text("series").with_drawable(true)) })
    });
    let store = Arc::new(MemoryStore::new(10));
    let (conn, reqs) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "query", json!({}))], 10, 5)),
        ScriptedStep::Events(text_step("Here is the analysis.", 10, 10)),
        // Reminder response: emits muted text + render_dashboard call.
        ScriptedStep::Events(vec![
            StreamEvent::TextDelta("MUTED CHATTER".to_owned()),
            StreamEvent::ToolCall {
                id: "c-rem".to_owned(),
                name: "render_dashboard".to_owned(),
                input: json!({ "title": "Reminded Board", "board": sample_board("b-rem") }),
            },
            StreamEvent::Usage(Usage {
                input: 5,
                output: 5,
                ..Usage::default()
            }),
            StreamEvent::Stop {
                reason: StopReason::ToolUse,
                category: None,
            },
        ]),
    ]);
    let server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", conn)
                .models(vec![ModelInfo::new("m1", "M1")])
                .default_effort(Effort::High),
        )
        .tool(chartable)
        .store(Arc::clone(&store) as Arc<dyn ConversationStore>)
        .shared_history(true)
        .turn_endings(TurnEndings {
            draw_reminder: Some(DrawReminderConfig {
                timeout: Duration::from_secs(30),
                min_rounds_left: 2,
                light_effort: Some(Effort::Low),
                message: None,
            }),
            ..TurnEndings::default()
        })
        .build()
        .unwrap();

    let events = drive_chat_with_verdicts(
        &server,
        &json!({ "provider": "p", "model": "m1", "prompt": "analyze", "history": [] }),
        |turn_id, call_id, rev| {
            Some(json!({
                "turnId": turn_id,
                "callId": call_id,
                "ok": true,
                "view": valid_view(rev)
            }))
        },
    )
    .await;

    let done = events.last().unwrap();
    assert_eq!(done["type"], "done");
    assert_eq!(done["stopReason"], "end");
    let visible_text: String = events
        .iter()
        .filter(|e| e["type"] == "text")
        .map(|e| e["text"].as_str().unwrap())
        .collect();
    assert_eq!(
        visible_text, "Here is the analysis.",
        "follow-up text is muted"
    );
    // Stored history record also omits muted text.
    let conv_id = events[0]["conversationId"].as_str().unwrap();
    let records = store
        .read(conv_id, lyra_live_server::OwnerScope::Any)
        .unwrap();
    assert_eq!(records[0].reply, "Here is the analysis.");
    assert_eq!(records[0].dashboards.len(), 1);
    // Final history strips the hidden reminder user message and keeps the written reply cleanly.
    let history = done["history"].as_array().unwrap();
    assert_eq!(history.len(), 4);
    assert_eq!(
        history.iter().filter(|m| m["role"] == "user").count(),
        1,
        "accepted draw reminder must leave strictly one user message"
    );
    assert!(
        !done["history"].to_string().contains("[Server note"),
        "hidden reminder note must never leak into returned history"
    );
    assert_eq!(history.last().unwrap()["role"], "assistant");
    assert_eq!(
        history.last().unwrap()["parts"][0]["text"],
        "Here is the analysis."
    );
    // Reminder request used light_effort Low and did NOT call the model a 4th time.
    let captured = reqs.lock().unwrap().clone();
    assert_eq!(captured.len(), 3);
    assert_eq!(captured[2].effort, Some(Effort::Low));

    // Case 2: drawable cleared by a later tool with Some(false) -> reminder does NOT fire.
    let set_true = FnTool::new("set_true", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::text("a").with_drawable(true)) })
    });
    let set_false = FnTool::new("set_false", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::text("b").with_drawable(false)) })
    });
    let (conn_clear, reqs_clear) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(
            vec![
                ("c1", "set_true", json!({})),
                ("c2", "set_false", json!({})),
            ],
            5,
            5,
        )),
        ScriptedStep::Events(text_step("plain text", 5, 5)),
    ]);
    let server_clear = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn_clear).models(vec![ModelInfo::new("m1", "M1")]))
        .tool(set_true)
        .tool(set_false)
        .turn_endings(TurnEndings {
            draw_reminder: Some(DrawReminderConfig::default()),
            ..TurnEndings::default()
        })
        .build()
        .unwrap();
    let events_clear = stream_events(
        server_clear
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "go", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    assert_eq!(events_clear.last().unwrap()["type"], "done");
    assert_eq!(
        reqs_clear.lock().unwrap().len(),
        2,
        "reminder must not fire when cleared"
    );

    // Case 3: Non-aborted failure during reminder rolls back to reply_checkpoint and preserves reply.
    let chartable2 = FnTool::new("query", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::text("series").with_drawable(true)) })
    });
    let (conn_fail, _) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "query", json!({}))], 10, 5)),
        ScriptedStep::Events(text_step("Preserved prose.", 10, 10)),
        ScriptedStep::Fail {
            before: vec![],
            code: ErrorCode::ProviderUnavailable,
        },
    ]);
    let server_fail = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn_fail).models(vec![ModelInfo::new("m1", "M1")]))
        .tool(chartable2)
        .turn_endings(TurnEndings {
            draw_reminder: Some(DrawReminderConfig {
                message: Some("Custom draw prompt.".to_owned()),
                ..DrawReminderConfig::default()
            }),
            ..TurnEndings::default()
        })
        .build()
        .unwrap();
    let events_fail = stream_events(
        server_fail
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "go", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    let done_fail = events_fail.last().unwrap();
    assert_eq!(done_fail["type"], "done");
    assert_eq!(done_fail["stopReason"], "end");
    let hist_fail = done_fail["history"].as_array().unwrap();
    assert_eq!(hist_fail.len(), 4, "reminder prompt stripped on rollback");
    assert_eq!(hist_fail.last().unwrap()["role"], "assistant");
    assert_eq!(
        hist_fail.last().unwrap()["parts"][0]["text"],
        "Preserved prose."
    );
}

#[tokio::test]
async fn preserve_accepted_dashboard_recovers_recoverable_errors_and_rejects_timeout_and_non_recoverable()
 {
    // Recoverable codes recover cleanly and persist stateful transcript + history + Ok report.
    for code in [
        ErrorCode::ProviderUnavailable,
        ErrorCode::ProviderRateLimit,
        ErrorCode::ProviderStream,
        ErrorCode::Network,
        ErrorCode::TooLong,
    ] {
        let store = Arc::new(MemoryStore::new(10));
        let (host, reports) = RecordingHost::new();
        let (conn, _) = FlexConnector::new(vec![
            ScriptedStep::Events(tool_step(
                vec![(
                    "c1",
                    "render_dashboard",
                    json!({ "title": "Board", "board": sample_board("b1") }),
                )],
                20,
                10,
            )),
            ScriptedStep::Fail {
                before: vec![StreamEvent::Usage(Usage {
                    input: 30,
                    output: 5,
                    ..Usage::default()
                })],
                code,
            },
        ]);
        let server = LiveServer::builder(host)
            .provider(ProviderConfig::new("p", conn).models(vec![ModelInfo::new("m1", "M1")]))
            .store(Arc::clone(&store) as Arc<dyn ConversationStore>)
            .transcripts(Arc::clone(&store) as Arc<dyn TranscriptStore>)
            .shared_history(true)
            .turn_endings(TurnEndings {
                preserve_accepted_dashboard: true,
                ..TurnEndings::default()
            })
            .build()
            .unwrap();

        let events = drive_chat_with_verdicts(
            &server,
            &json!({ "provider": "p", "model": "m1", "prompt": "show board", "history": [] }),
            |turn_id, call_id, rev| {
                Some(json!({
                    "turnId": turn_id,
                    "callId": call_id,
                    "ok": true,
                    "view": valid_view(rev)
                }))
            },
        )
        .await;
        let done = events.last().unwrap();
        assert_eq!(done["type"], "done", "must recover {code}");
        assert_eq!(done["stopReason"], "end");
        assert_eq!(done["saved"], true);
        assert_eq!(done["usage"]["input"], 50, "includes failed call usage");
        assert_eq!(done["usage"]["output"], 15);

        let conv_id = events[0]["conversationId"].as_str().unwrap();
        let saved_transcript = store.load(conv_id, None).unwrap().unwrap();
        assert_eq!(saved_transcript.revision, 1);
        assert_eq!(
            saved_transcript.history.last().unwrap().role,
            Role::Assistant
        );
        assert_eq!(
            saved_transcript.history.last().unwrap().parts[0],
            Part::Text {
                text: "(dashboard rendered)".to_owned()
            }
        );
        let history_records = store
            .read(conv_id, lyra_live_server::OwnerScope::Any)
            .unwrap();
        assert_eq!(history_records[0].outcome, Some(Outcome::Ok));
        assert_eq!(history_records[0].dashboards.len(), 1);
        let report = &reports.lock().unwrap()[0];
        assert_eq!(report.outcome, Outcome::Ok);
        assert_eq!(report.error_code, None);
    }

    // Recovering from TooManyRounds strips the dangling ToolCall from the final model message.
    let (conn_rounds, _) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(
            vec![(
                "c1",
                "render_dashboard",
                json!({ "title": "Board", "board": sample_board("b1") }),
            )],
            10,
            5,
        )),
        ScriptedStep::Events(tool_step(vec![("c-dangling", "unknown", json!({}))], 10, 5)),
    ]);
    let server_rounds = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn_rounds).models(vec![ModelInfo::new("m1", "M1")]))
        .limits(Limits {
            max_rounds: 2,
            ..Limits::default()
        })
        .turn_endings(TurnEndings {
            preserve_accepted_dashboard: true,
            ..TurnEndings::default()
        })
        .build()
        .unwrap();
    let events_rounds = drive_chat_with_verdicts(
        &server_rounds,
        &json!({ "provider": "p", "model": "m1", "prompt": "draw", "history": [] }),
        |turn_id, call_id, rev| {
            Some(json!({
                "turnId": turn_id,
                "callId": call_id,
                "ok": true,
                "view": valid_view(rev)
            }))
        },
    )
    .await;
    let done_rounds = events_rounds.last().unwrap();
    assert_eq!(done_rounds["type"], "done");
    let hist = done_rounds["history"].as_array().unwrap();
    assert!(
        !hist.iter().any(|m| m.to_string().contains("c-dangling")),
        "dangling tool-call must be truncated on recovery"
    );
    assert_eq!(hist.last().unwrap()["role"], "assistant");

    // Recovering from TokenLimit after an accepted board also preserves the board.
    let (conn_tok, _) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(
            vec![(
                "c1",
                "render_dashboard",
                json!({ "title": "Board", "board": sample_board("b1") }),
            )],
            50,
            20,
        )),
        ScriptedStep::Events(text_step("overflow", 500, 20)),
    ]);
    let server_tok = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn_tok).models(vec![ModelInfo::new("m1", "M1")]))
        .limits(Limits {
            max_turn_input_tokens: Some(100),
            ..Limits::default()
        })
        .turn_endings(TurnEndings {
            preserve_accepted_dashboard: true,
            ..TurnEndings::default()
        })
        .build()
        .unwrap();
    let events_tok = drive_chat_with_verdicts(
        &server_tok,
        &json!({ "provider": "p", "model": "m1", "prompt": "draw", "history": [] }),
        |turn_id, call_id, rev| {
            Some(json!({
                "turnId": turn_id,
                "callId": call_id,
                "ok": true,
                "view": valid_view(rev)
            }))
        },
    )
    .await;
    assert_eq!(events_tok.last().unwrap()["type"], "done");

    // If TranscriptStore::save itself fails on recovery, server STILL emits error { code: "failed" }.
    let (conn_save_fail, _) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(
            vec![(
                "c1",
                "render_dashboard",
                json!({ "title": "Board", "board": sample_board("b1") }),
            )],
            10,
            5,
        )),
        ScriptedStep::Fail {
            before: vec![],
            code: ErrorCode::ProviderUnavailable,
        },
    ]);
    let server_save_fail = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn_save_fail).models(vec![ModelInfo::new("m1", "M1")]))
        .transcripts(Arc::new(FailingSaveTranscripts {
            inner: MemoryStore::new(10),
        }))
        .shared_history(true)
        .turn_endings(TurnEndings {
            preserve_accepted_dashboard: true,
            ..TurnEndings::default()
        })
        .build()
        .unwrap();
    let events_save_fail = drive_chat_with_verdicts(
        &server_save_fail,
        &json!({ "provider": "p", "model": "m1", "prompt": "draw", "history": [] }),
        |turn_id, call_id, rev| {
            Some(json!({
                "turnId": turn_id,
                "callId": call_id,
                "ok": true,
                "view": valid_view(rev)
            }))
        },
    )
    .await;
    assert_eq!(
        events_save_fail.last().unwrap(),
        &json!({ "type": "error", "code": "failed" })
    );

    // Non-recoverable errors (including Timeout!) ALWAYS emit error and roll back.
    let (conn_timeout, _) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(
            vec![(
                "c1",
                "render_dashboard",
                json!({ "title": "Board", "board": sample_board("b1") }),
            )],
            10,
            5,
        )),
        ScriptedStep::Delayed {
            delay: Duration::from_secs(5),
            events: text_step("late", 1, 1),
        },
    ]);
    let server_timeout = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn_timeout).models(vec![ModelInfo::new("m1", "M1")]))
        .limits(Limits {
            timeout: Duration::from_secs(1),
            ..Limits::default()
        })
        .turn_endings(TurnEndings {
            preserve_accepted_dashboard: true,
            ..TurnEndings::default()
        })
        .build()
        .unwrap();
    let events_timeout = drive_chat_with_verdicts(
        &server_timeout,
        &json!({ "provider": "p", "model": "m1", "prompt": "draw", "history": [] }),
        |turn_id, call_id, rev| {
            Some(json!({
                "turnId": turn_id,
                "callId": call_id,
                "ok": true,
                "view": valid_view(rev)
            }))
        },
    )
    .await;
    assert_eq!(
        events_timeout.last().unwrap(),
        &json!({ "type": "error", "code": "timeout" }),
        "Timeout must stay non-recoverable even when preserve_accepted_dashboard is true"
    );

    // Refusal and ProviderAuth also stay non-recoverable.
    for non_rec in [ErrorCode::ProviderAuth, ErrorCode::ContextFull] {
        let (conn_nr, _) = FlexConnector::new(vec![
            ScriptedStep::Events(tool_step(
                vec![(
                    "c1",
                    "render_dashboard",
                    json!({ "title": "Board", "board": sample_board("b1") }),
                )],
                10,
                5,
            )),
            ScriptedStep::Fail {
                before: vec![],
                code: non_rec,
            },
        ]);
        let server_nr = LiveServer::builder(OpenHost)
            .provider(ProviderConfig::new("p", conn_nr).models(vec![ModelInfo::new("m1", "M1")]))
            .turn_endings(TurnEndings {
                preserve_accepted_dashboard: true,
                ..TurnEndings::default()
            })
            .build()
            .unwrap();
        let events_nr = drive_chat_with_verdicts(
            &server_nr,
            &json!({ "provider": "p", "model": "m1", "prompt": "draw", "history": [] }),
            |turn_id, call_id, rev| {
                Some(json!({
                    "turnId": turn_id,
                    "callId": call_id,
                    "ok": true,
                    "view": valid_view(rev)
                }))
            },
        )
        .await;
        assert_eq!(
            events_nr.last().unwrap(),
            &json!({ "type": "error", "code": non_rec.as_str() })
        );
    }
}

#[tokio::test]
async fn accepted_draw_reminder_keeps_one_user_turn_survives_max_turns_reload_and_provider_serialization()
 {
    let store = Arc::new(MemoryStore::new(10));
    let query = FnTool::new("query", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::text("series").with_drawable(true)) })
    });
    let (conn, _) = FlexConnector::new(vec![
        // First turn: tool -> text -> reminder accepts board.
        ScriptedStep::Events(tool_step(vec![("c1", "query", json!({}))], 10, 5)),
        ScriptedStep::Events(text_step("First written reply.", 10, 10)),
        ScriptedStep::Events(tool_step(
            vec![(
                "c-rem-1",
                "render_dashboard",
                json!({ "title": "Board One", "board": sample_board("b1") }),
            )],
            5,
            5,
        )),
        // Second turn on the same conversation under max_turns: 2.
        ScriptedStep::Events(tool_step(vec![("c2", "query", json!({}))], 10, 5)),
        ScriptedStep::Events(text_step("Second written reply.", 10, 10)),
        ScriptedStep::Events(tool_step(
            vec![(
                "c-rem-2",
                "render_dashboard",
                json!({ "title": "Board Two", "board": sample_board("b2") }),
            )],
            5,
            5,
        )),
    ]);
    let server = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn).models(vec![ModelInfo::new("m1", "M1")]))
        .tool(query)
        .store(Arc::clone(&store) as Arc<dyn ConversationStore>)
        .transcripts(Arc::clone(&store) as Arc<dyn TranscriptStore>)
        .shared_history(true)
        .limits(Limits {
            max_turns: 2,
            max_rounds: 6,
            ..Limits::default()
        })
        .turn_endings(TurnEndings {
            draw_reminder: Some(DrawReminderConfig {
                min_rounds_left: 2,
                ..DrawReminderConfig::default()
            }),
            ..TurnEndings::default()
        })
        .build()
        .unwrap();

    let accept_all = |turn_id: &str, call_id: &str, rev: u64| {
        Some(json!({
            "turnId": turn_id,
            "callId": call_id,
            "ok": true,
            "view": valid_view(rev)
        }))
    };

    let ev1 = drive_chat_with_verdicts(
        &server,
        &json!({ "provider": "p", "model": "m1", "prompt": "First question", "history": [] }),
        accept_all,
    )
    .await;
    let conv_id = ev1[0]["conversationId"].as_str().unwrap().to_owned();
    let done1 = ev1.last().unwrap();
    assert_eq!(done1["type"], "done");
    assert_eq!(
        done1["turnsLeft"], 1,
        "one reminded turn must consume strictly one user turn"
    );
    let saved1 = store.load(&conv_id, None).unwrap().unwrap();
    assert_eq!(saved1.revision, 1);
    assert_eq!(
        saved1
            .history
            .iter()
            .filter(|m| m.role == Role::User)
            .count(),
        1
    );
    assert!(!json!(saved1.history).to_string().contains("[Server note"));
    assert_eq!(
        saved1.history.last().unwrap().parts[0],
        Part::Text {
            text: "First written reply.".to_owned()
        }
    );

    let ev2 = drive_chat_with_verdicts(
        &server,
        &json!({
            "provider": "p",
            "model": "m1",
            "prompt": "Second question",
            "conversationId": conv_id,
        }),
        accept_all,
    )
    .await;
    let done2 = ev2.last().unwrap();
    assert_eq!(
        done2["type"], "done",
        "second turn must succeed under max_turns: 2 without hitting conversation-full"
    );
    assert_eq!(done2["turnsLeft"], 0);
    let reloaded = store.load(&conv_id, None).unwrap().unwrap();
    assert_eq!(reloaded.revision, 2);
    assert_eq!(
        reloaded
            .history
            .iter()
            .filter(|m| m.role == Role::User)
            .count(),
        2
    );
    assert!(!json!(reloaded.history).to_string().contains("[Server note"));

    // Verify the reloaded history plus a follow-up question serializes cleanly through real
    // Anthropic, OpenAI-compatible, and Gemini connectors.
    let captured_bodies: Arc<Mutex<Vec<(String, Json)>>> = Arc::new(Mutex::new(Vec::new()));
    let capture_ref = Arc::clone(&captured_bodies);
    let capture_app = axum::Router::new().fallback(move |req: Request<Body>| {
        let capture_ref = Arc::clone(&capture_ref);
        async move {
            let path = req.uri().path().to_owned();
            let bytes = axum::body::to_bytes(req.into_body(), 1024 * 1024)
                .await
                .unwrap();
            let body: Json = serde_json::from_slice(&bytes).unwrap();
            capture_ref.lock().unwrap().push((path, body));
            Response::builder()
                .status(StatusCode::BAD_REQUEST)
                .body(Body::empty())
                .unwrap()
        }
    });
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base_url = format!("http://{}", listener.local_addr().unwrap());
    let server_task = tokio::spawn(async move {
        let _ = axum::serve(listener, capture_app).await;
    });

    let mut next_messages = reloaded.history.clone();
    next_messages.push(lyra_live_server::Message::text(Role::User, "Follow-up"));
    let req = ModelRequest {
        model: "m1".to_owned(),
        system: "System prompt".to_owned(),
        messages: next_messages,
        tools: Vec::new(),
        max_tokens: 1024,
        effort: None,
        reasoning: lyra_live_server::Reasoning::Off,
        server_tools: false,
        prompt_cache_key: None,
    };

    let anthropic = AnthropicConnector::new("sk-ant-test", "2023-06-01")
        .unwrap()
        .base_url(&base_url)
        .unwrap();
    let _ = anthropic.stream(req.clone()).next().await;

    let openai =
        OpenAiCompatibleConnector::new("openai", Some("sk-test".to_owned()), &base_url).unwrap();
    let _ = openai.stream(req.clone()).next().await;

    let gemini = OpenAiPreset::GeminiOpenAi
        .connector(Some("sk-gem".to_owned()), Some(&base_url))
        .unwrap();
    let _ = gemini.stream(req).next().await;

    server_task.abort();
    let bodies = captured_bodies.lock().unwrap().clone();
    assert_eq!(bodies.len(), 3);

    // Anthropic: strictly alternating user/assistant messages ending in user, zero [Server note.
    let ant_msgs = bodies[0].1["messages"].as_array().unwrap();
    assert!(!bodies[0].1.to_string().contains("[Server note"));
    for pair in ant_msgs.windows(2) {
        assert_ne!(
            pair[0]["role"], pair[1]["role"],
            "Anthropic roles must alternate"
        );
    }
    assert_eq!(ant_msgs.last().unwrap()["role"], "user");

    // OpenAI-compatible and Gemini: matched tool calls/results, zero [Server note, ends in user.
    for (_, body) in &bodies[1..] {
        assert!(!body.to_string().contains("[Server note"));
        let msgs = body["messages"].as_array().unwrap();
        assert_eq!(msgs.last().unwrap()["role"], "user");
        let call_ids: Vec<&str> = msgs
            .iter()
            .filter(|m| m["role"] == "assistant")
            .filter_map(|m| m["tool_calls"].as_array())
            .flatten()
            .filter_map(|tc| tc["id"].as_str())
            .collect();
        let result_ids: Vec<&str> = msgs
            .iter()
            .filter(|m| m["role"] == "tool")
            .filter_map(|m| m["tool_call_id"].as_str())
            .collect();
        assert_eq!(
            result_ids, call_ids,
            "every tool call must have its matching tool result"
        );
    }
}

#[tokio::test]
async fn server_light_effort_respects_model_offered_efforts_and_provider_default() {
    let query = || {
        FnTool::new("query", |_input, _ctx| {
            Box::pin(async { Ok(ToolOutput::text("rows").with_drawable(true)) })
        })
    };

    // Case A: Model with NO advertised efforts and NO default_effort keeps effort None under both
    // wrap_up and draw_reminder.
    let (conn_none, reqs_none) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "query", json!({}))], 10, 5)),
        ScriptedStep::Events(text_step("Plain analysis.", 10, 5)),
        ScriptedStep::Events(tool_step(
            vec![(
                "c-rem",
                "render_dashboard",
                json!({ "title": "Board", "board": sample_board("b1") }),
            )],
            5,
            5,
        )),
    ]);
    let server_none = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn_none).models(vec![ModelInfo::new("m-plain", "M")]))
        .tool(query())
        .limits(Limits {
            max_rounds: 5,
            ..Limits::default()
        })
        .turn_endings(TurnEndings {
            wrap_up: Some(WrapUpConfig {
                rounds_left: 4,
                light_effort: Some(Effort::Low),
                ..WrapUpConfig::default()
            }),
            draw_reminder: Some(DrawReminderConfig {
                min_rounds_left: 1,
                light_effort: Some(Effort::Low),
                ..DrawReminderConfig::default()
            }),
            ..TurnEndings::default()
        })
        .build()
        .unwrap();
    let ev_none = drive_chat_with_verdicts(
        &server_none,
        &json!({ "provider": "p", "model": "m-plain", "prompt": "go", "history": [] }),
        |turn_id, call_id, rev| {
            Some(json!({ "turnId": turn_id, "callId": call_id, "ok": true, "view": valid_view(rev) }))
        },
    )
    .await;
    assert_eq!(ev_none.last().unwrap()["type"], "done");
    let cap_none = reqs_none.lock().unwrap().clone();
    assert_eq!(cap_none.len(), 3);
    for req in &cap_none {
        assert_eq!(
            req.effort, None,
            "model with no efforts and no default_effort must never receive light_effort"
        );
    }

    // Case B: Model offering ONLY [Effort::High] keeps High and never receives unsupported Low.
    let (conn_high, reqs_high) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "query", json!({}))], 10, 5)),
        ScriptedStep::Events(text_step("High-only analysis.", 10, 5)),
        ScriptedStep::Events(tool_step(
            vec![(
                "c-rem",
                "render_dashboard",
                json!({ "title": "Board", "board": sample_board("b1") }),
            )],
            5,
            5,
        )),
    ]);
    let server_high = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("p", conn_high)
                .models(vec![ModelInfo::new("m-high", "M")])
                .efforts(vec![Effort::High])
                .default_effort(Effort::High),
        )
        .tool(query())
        .limits(Limits {
            max_rounds: 5,
            ..Limits::default()
        })
        .turn_endings(TurnEndings {
            wrap_up: Some(WrapUpConfig {
                rounds_left: 4,
                light_effort: Some(Effort::Low),
                ..WrapUpConfig::default()
            }),
            draw_reminder: Some(DrawReminderConfig {
                min_rounds_left: 1,
                light_effort: Some(Effort::Low),
                ..DrawReminderConfig::default()
            }),
            ..TurnEndings::default()
        })
        .build()
        .unwrap();
    let ev_high = drive_chat_with_verdicts(
        &server_high,
        &json!({ "provider": "p", "model": "m-high", "prompt": "go", "history": [] }),
        |turn_id, call_id, rev| {
            Some(json!({ "turnId": turn_id, "callId": call_id, "ok": true, "view": valid_view(rev) }))
        },
    )
    .await;
    assert_eq!(ev_high.last().unwrap()["type"], "done");
    let cap_high = reqs_high.lock().unwrap().clone();
    assert_eq!(cap_high.len(), 3);
    for req in &cap_high {
        assert_eq!(
            req.effort,
            Some(Effort::High),
            "model offering only High must keep High and never receive unsupported Low"
        );
    }
}

#[tokio::test]
async fn preserve_accepted_dashboard_never_advances_clean_checkpoint_past_pause_stop() {
    let store = Arc::new(MemoryStore::new(10));
    let (conn, _) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(
            vec![(
                "c1",
                "render_dashboard",
                json!({ "title": "Board", "board": sample_board("b1") }),
            )],
            10,
            5,
        )),
        ScriptedStep::Events(vec![
            StreamEvent::TextDelta("Paused halfway.".to_owned()),
            StreamEvent::ProviderBlock(json!({
                "type": "server_tool_use",
                "id": "srv_paused_1",
                "name": "web_search",
                "input": { "query": "q" }
            })),
            StreamEvent::Usage(Usage {
                input: 10,
                output: 5,
                ..Usage::default()
            }),
            StreamEvent::Stop {
                reason: StopReason::Pause,
                category: None,
            },
        ]),
        ScriptedStep::Fail {
            before: vec![],
            code: ErrorCode::ProviderUnavailable,
        },
    ]);
    let server = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn).models(vec![ModelInfo::new("m1", "M1")]))
        .transcripts(Arc::clone(&store) as Arc<dyn TranscriptStore>)
        .shared_history(true)
        .turn_endings(TurnEndings {
            preserve_accepted_dashboard: true,
            ..TurnEndings::default()
        })
        .build()
        .unwrap();

    let events = drive_chat_with_verdicts(
        &server,
        &json!({ "provider": "p", "model": "m1", "prompt": "draw", "history": [] }),
        |turn_id, call_id, rev| {
            Some(json!({ "turnId": turn_id, "callId": call_id, "ok": true, "view": valid_view(rev) }))
        },
    )
    .await;
    let done = events.last().unwrap();
    assert_eq!(done["type"], "done");
    assert_eq!(done["stopReason"], "end");
    let conv_id = events[0]["conversationId"].as_str().unwrap();
    let saved = store.load(conv_id, None).unwrap().unwrap();
    let saved_json = json!(saved.history).to_string();
    assert!(
        !saved_json.contains("srv_paused_1"),
        "paused provider block must be truncated on recovery"
    );
    assert!(
        !saved_json.contains("Paused halfway."),
        "paused assistant message must be truncated on recovery"
    );
    assert_eq!(saved.history.last().unwrap().role, Role::Assistant);
    assert_eq!(
        saved.history.last().unwrap().parts[0],
        Part::Text {
            text: "(dashboard rendered)".to_owned()
        }
    );
}

#[tokio::test]
async fn draw_reminder_preserves_written_reply_when_connector_reports_aborted_without_outer_cancel()
{
    let query = FnTool::new("query", |_input, _ctx| {
        Box::pin(async { Ok(ToolOutput::text("series").with_drawable(true)) })
    });
    let (conn, _) = FlexConnector::new(vec![
        ScriptedStep::Events(tool_step(vec![("c1", "query", json!({}))], 10, 5)),
        ScriptedStep::Events(text_step("Preserved despite connector abort.", 10, 10)),
        // Connector itself returns ErrorCode::Aborted while outer caller cancel is NOT cancelled.
        ScriptedStep::Fail {
            before: vec![],
            code: ErrorCode::Aborted,
        },
    ]);
    let server = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("p", conn).models(vec![ModelInfo::new("m1", "M1")]))
        .tool(query)
        .turn_endings(TurnEndings {
            draw_reminder: Some(DrawReminderConfig {
                min_rounds_left: 1,
                ..DrawReminderConfig::default()
            }),
            ..TurnEndings::default()
        })
        .build()
        .unwrap();

    let events = stream_events(
        server
            .handle(
                json_request(
                    "POST",
                    "/chat",
                    Some(&json!({ "provider": "p", "model": "m1", "prompt": "go", "history": [] })),
                ),
                None,
            )
            .await,
    )
    .await;
    let done = events.last().unwrap();
    assert_eq!(done["type"], "done");
    assert_eq!(done["stopReason"], "end");
    let history = done["history"].as_array().unwrap();
    assert_eq!(history.len(), 4);
    assert_eq!(
        history.last().unwrap()["parts"][0]["text"],
        "Preserved despite connector abort."
    );
}
