//! Integration tests for structured `ToolOutput` (`output`, `result`, `summary`, `dashboard`,
//! `drawable`), host-tool candidate dashboards (`ToolDashboard`), and `Host::check_dashboard`
//! (`Accept`, `Reject`, `Abort`) on both `render_dashboard` and host tools.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::response::Response;
use futures::StreamExt;
use lyra_live_server::{
    AuthVerdict, BoxFuture, Connector, ConversationStore, DashboardCheck, DashboardCheckContext,
    DashboardSource, ErrorCode, EventStream, Host, Json, Limits, LiveServer, MemoryStore,
    ModelInfo, ModelRequest, Outcome, Part, ProviderConfig, RequestExtensions, RequestInfo, Role,
    ScriptedConnector, StopReason, StreamEvent, Tool, ToolContext, ToolDashboard, ToolError,
    ToolOutput, TranscriptStore, TurnReport, Usage,
};
use serde_json::json;
use tokio::sync::Notify;

#[derive(Clone, Debug, PartialEq, Eq)]
struct Workspace(&'static str);

#[derive(Clone, Debug, PartialEq, Eq)]
struct Principal(&'static str);

#[derive(Debug, Clone)]
struct RecordedCheck {
    title: String,
    board: Json,
    source_kind: String,
    owner: Option<String>,
    locale: Option<String>,
    request_context: Option<Json>,
    workspace: Option<Workspace>,
    principal: Option<Principal>,
    conversation_len: usize,
    has_assistant_call: bool,
}

type CheckFn = dyn Fn(&DashboardCheckContext<'_>) -> DashboardCheck + Send + Sync;

struct TestHost {
    checks: Arc<Mutex<Vec<RecordedCheck>>>,
    checker: Arc<CheckFn>,
    tool_errors: Arc<Mutex<Vec<(String, String)>>>,
    reports: Arc<Mutex<Vec<TurnReport>>>,
}

impl TestHost {
    fn new(
        checker: impl Fn(&DashboardCheckContext<'_>) -> DashboardCheck + Send + Sync + 'static,
    ) -> Self {
        Self {
            checks: Arc::new(Mutex::new(Vec::new())),
            checker: Arc::new(checker),
            tool_errors: Arc::new(Mutex::new(Vec::new())),
            reports: Arc::new(Mutex::new(Vec::new())),
        }
    }

    fn accepting() -> Self {
        Self::new(|_| DashboardCheck::Accept)
    }
}

impl Host for TestHost {
    fn authorize(&self, request: &RequestInfo) -> AuthVerdict {
        if request.header("authorization") == Some("Bearer ok") {
            AuthVerdict::allow_with(RequestExtensions::with(Principal("alice")))
        } else {
            AuthVerdict::Unauthorized
        }
    }

    fn identify(&self, request: &RequestInfo) -> Option<String> {
        request.extension::<Principal>().map(|p| p.0.to_owned())
    }

    fn identifies_callers(&self) -> bool {
        true
    }

    fn check_dashboard(&self, ctx: &DashboardCheckContext<'_>) -> DashboardCheck {
        let source_kind = match ctx.source {
            DashboardSource::RenderTool => "render_tool".to_owned(),
            DashboardSource::HostTool(name) => format!("host_tool:{name}"),
        };
        let has_assistant_call = ctx.conversation.iter().any(|msg| {
            msg.role == Role::Assistant
                && msg
                    .parts
                    .iter()
                    .any(|part| matches!(part, Part::ToolCall { .. }))
        });
        self.checks.lock().unwrap().push(RecordedCheck {
            title: ctx.title.to_owned(),
            board: ctx.board.clone(),
            source_kind,
            owner: ctx.owner.map(str::to_owned),
            locale: ctx.locale.map(str::to_owned),
            request_context: ctx.request_context.cloned(),
            workspace: ctx.extensions.get::<Workspace>().cloned(),
            principal: ctx.extensions.get::<Principal>().cloned(),
            conversation_len: ctx.conversation.len(),
            has_assistant_call,
        });
        (self.checker)(ctx)
    }

    fn on_tool_error(&self, tool: &str, error: &str) {
        self.tool_errors
            .lock()
            .unwrap()
            .push((tool.to_owned(), error.to_owned()));
    }

    fn on_turn(&self, report: &TurnReport) {
        self.reports.lock().unwrap().push(report.clone());
    }
}

/// Connector that captures every [`ModelRequest`] so tests can inspect exact tool results.
#[derive(Debug)]
struct RecordingConnector {
    rounds: Mutex<Vec<Vec<StreamEvent>>>,
    requests: Arc<Mutex<Vec<ModelRequest>>>,
}

impl RecordingConnector {
    fn new(rounds: Vec<Vec<StreamEvent>>) -> (Arc<Self>, Arc<Mutex<Vec<ModelRequest>>>) {
        let requests = Arc::new(Mutex::new(Vec::new()));
        let conn = Arc::new(Self {
            rounds: Mutex::new(rounds),
            requests: Arc::clone(&requests),
        });
        (conn, requests)
    }
}

impl Connector for RecordingConnector {
    fn provider(&self) -> &str {
        "fake"
    }

    fn stream(&self, request: ModelRequest) -> EventStream {
        self.requests.lock().unwrap().push(request);
        let events = {
            let mut rounds = self.rounds.lock().unwrap();
            if rounds.is_empty() {
                vec![
                    StreamEvent::TextDelta("done".to_owned()),
                    StreamEvent::Usage(Usage {
                        input: 1,
                        output: 1,
                        ..Usage::default()
                    }),
                    StreamEvent::Stop {
                        reason: StopReason::End,
                        category: None,
                    },
                ]
            } else {
                rounds.remove(0)
            }
        };
        futures::stream::iter(events.into_iter().map(Ok)).boxed()
    }
}

type ToolFn =
    dyn Fn(Json, ToolContext) -> BoxFuture<'static, Result<ToolOutput, ToolError>> + Send + Sync;

struct FnTool {
    name: &'static str,
    schema: Json,
    func: Box<ToolFn>,
}

impl std::fmt::Debug for FnTool {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("FnTool").field("name", &self.name).finish()
    }
}

impl FnTool {
    fn boxed(
        name: &'static str,
        func: impl Fn(Json, ToolContext) -> BoxFuture<'static, Result<ToolOutput, ToolError>>
        + Send
        + Sync
        + 'static,
    ) -> Arc<dyn Tool> {
        Arc::new(Self {
            name,
            schema: json!({ "type": "object" }),
            func: Box::new(func),
        })
    }
}

impl Tool for FnTool {
    fn name(&self) -> &str {
        self.name
    }

    fn description(&self) -> &str {
        "Test host tool."
    }

    fn input_schema(&self) -> &Json {
        &self.schema
    }

    fn run<'a>(
        &'a self,
        input: Json,
        ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>> {
        (self.func)(input, ctx)
    }
}

fn tool_call_round(calls: Vec<(&str, &str, Json)>) -> Vec<StreamEvent> {
    let mut events: Vec<StreamEvent> = calls
        .into_iter()
        .map(|(id, name, input)| StreamEvent::ToolCall {
            id: id.to_owned(),
            name: name.to_owned(),
            input,
        })
        .collect();
    events.push(StreamEvent::Usage(Usage {
        input: 10,
        output: 5,
        ..Usage::default()
    }));
    events.push(StreamEvent::Stop {
        reason: StopReason::ToolUse,
        category: None,
    });
    events
}

fn text_round(text: &str) -> Vec<StreamEvent> {
    vec![
        StreamEvent::TextDelta(text.to_owned()),
        StreamEvent::Usage(Usage {
            input: 5,
            output: 3,
            ..Usage::default()
        }),
        StreamEvent::Stop {
            reason: StopReason::End,
            category: None,
        },
    ]
}

fn sample_board(label: &str) -> Json {
    json!({
        "id": "board",
        "type": "board",
        "children": [
            { "id": "s1", "type": "stat", "props": { "label": label, "value": 42 } }
        ]
    })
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

fn post_json(uri: &str, body: &Json) -> Request<Body> {
    let mut req = Request::builder()
        .method("POST")
        .uri(uri)
        .header("content-type", "application/json")
        .header("authorization", "Bearer ok")
        .body(Body::from(body.to_string()))
        .unwrap();
    req.extensions_mut().insert(Workspace("ws-alpha"));
    req
}

async fn read_json(response: Response) -> Json {
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

async fn read_ndjson(response: Response) -> Vec<Json> {
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    String::from_utf8(bytes.to_vec())
        .unwrap()
        .lines()
        .filter(|line| !line.trim().is_empty())
        .map(|line| serde_json::from_str::<Json>(line).unwrap())
        .collect()
}

/// Streams a chat response and invokes `on_candidate` whenever a `dashboard-candidate` arrives,
/// returning all parsed wire events.
async fn stream_chat_with_verdicts<F, Fut>(
    server: &LiveServer,
    body: &Json,
    mut on_candidate: F,
) -> Vec<Json>
where
    F: FnMut(Json) -> Fut,
    Fut: std::future::Future<Output = ()>,
{
    let response = server.handle(post_json("/chat", body), None).await;
    assert_eq!(response.status(), StatusCode::OK);
    let mut stream = response.into_body().into_data_stream();
    let mut buffer = Vec::new();
    let mut events = Vec::new();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.unwrap();
        buffer.extend_from_slice(&bytes);
        while let Some(pos) = buffer.iter().position(|&b| b == b'\n') {
            let line_bytes: Vec<u8> = buffer.drain(..=pos).collect();
            let text = std::str::from_utf8(&line_bytes).unwrap().trim();
            if text.is_empty() {
                continue;
            }
            let event: Json = serde_json::from_str(text).unwrap();
            if event["type"] == "dashboard-candidate" {
                on_candidate(event.clone()).await;
            }
            events.push(event);
        }
    }
    events
}

fn provider_config(connector: Arc<dyn Connector>) -> ProviderConfig {
    ProviderConfig::new("fake", connector).models(vec![ModelInfo::new("m1", "Model 1")])
}

#[test]
fn tool_output_and_dashboard_builders_and_from_impls() {
    let from_json: ToolOutput = json!({ "n": 1 }).into();
    assert_eq!(from_json, ToolOutput::new(json!({ "n": 1 })));
    let from_str: ToolOutput = "hello".into();
    let from_string: ToolOutput = String::from("hello").into();
    assert_eq!(from_str, ToolOutput::text("hello"));
    assert_eq!(from_string, ToolOutput::text("hello"));

    let dash = ToolDashboard::new("Sales", sample_board("Rev"))
        .with_model_note("Series 0 is Q1.")
        .with_verdict_timeout(Duration::from_secs(3));
    assert_eq!(dash.title, "Sales");
    assert_eq!(dash.model_note.as_deref(), Some("Series 0 is Q1."));
    assert_eq!(dash.verdict_timeout, Some(Duration::from_secs(3)));

    let rich = ToolOutput::new(json!({ "preview": true }))
        .with_result(json!({ "columns": ["a"], "rows": [[1]] }))
        .with_summary("1 row")
        .with_dashboard(dash.clone())
        .with_drawable(true);
    assert_eq!(rich.output, json!({ "preview": true }));
    assert_eq!(
        rich.result,
        Some(json!({ "columns": ["a"], "rows": [[1]] }))
    );
    assert_eq!(rich.summary.as_deref(), Some("1 row"));
    assert_eq!(rich.dashboard, Some(dash));
    assert_eq!(rich.drawable, Some(true));
}

#[tokio::test]
async fn structured_tool_output_emits_wire_result_and_summary_and_direct_returns_output() {
    let store = Arc::new(MemoryStore::new(16));
    let (conn, requests) = RecordingConnector::new(vec![
        tool_call_round(vec![
            ("c1", "plain", json!({})),
            ("c2", "rich", json!({})),
            ("c3", "empty_summary_and_null_result", json!({})),
            ("c4", "long_summary", json!({})),
            ("c5", "oversized_result", json!({})),
            ("c6", "failing", json!({})),
        ]),
        text_round("All done."),
    ]);

    let long_emoji = "😀".repeat(120); // 240 UTF-16 code units -> truncates cleanly to 100 emoji (200 UTF-16 units)
    let server = LiveServer::builder(TestHost::accepting())
        .provider(provider_config(conn))
        .store(Arc::clone(&store) as Arc<dyn ConversationStore>)
        .tool(FnTool::boxed("plain", |_, _| {
            Box::pin(async { Ok(ToolOutput::new(json!({ "rows": 2 }))) })
        }))
        .tool(FnTool::boxed("rich", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::new(json!({ "preview": "2 rows" }))
                    .with_result(json!({ "columns": ["city"], "rows": [["Paris"], ["Lyon"]] }))
                    .with_summary("2 rows")
                    .with_drawable(true))
            })
        }))
        .tool(FnTool::boxed("empty_summary_and_null_result", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::text("ok")
                    .with_summary("")
                    .with_result(Json::Null))
            })
        }))
        .tool(FnTool::boxed("long_summary", move |_, _| {
            let s = long_emoji.clone();
            Box::pin(async move { Ok(ToolOutput::text("ok").with_summary(s)) })
        }))
        .tool(FnTool::boxed("oversized_result", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::text("compact")
                    .with_summary("capped")
                    .with_result(json!({ "blob": "x".repeat(393_300) })))
            })
        }))
        .tool(FnTool::boxed("failing", |_, _| {
            Box::pin(async { Err(ToolError::Guided("bad query".to_owned())) })
        }))
        .build()
        .unwrap();

    let events = read_ndjson(
        server
            .handle(
                post_json(
                    "/chat",
                    &json!({
                        "provider": "fake",
                        "model": "m1",
                        "prompt": "Run tools",
                        "conversationId": "conv-toolout-0001"
                    }),
                ),
                None,
            )
            .await,
    )
    .await;

    let closing = |id: &str| {
        events
            .iter()
            .find(|e| e["type"] == "tool" && e["id"] == id && e["state"] != "running")
            .unwrap_or_else(|| panic!("missing closing tool event for {id}"))
    };

    // Plain tool omits result and summary.
    let c1 = closing("c1");
    assert_eq!(c1["state"], "done");
    assert!(c1.get("result").is_none());
    assert!(c1.get("summary").is_none());

    // Rich tool emits result + summary on the wire, while model receives only `output`.
    let c2 = closing("c2");
    assert_eq!(c2["state"], "done");
    assert_eq!(c2["summary"], "2 rows");
    assert_eq!(
        c2["result"],
        json!({ "columns": ["city"], "rows": [["Paris"], ["Lyon"]] })
    );

    // Empty summary is omitted; explicit null result IS emitted.
    let c3 = closing("c3");
    assert_eq!(c3["state"], "done");
    assert!(c3.get("summary").is_none());
    assert_eq!(c3.get("result"), Some(&Json::Null));

    // Long UTF-16 summary truncates cleanly to <= 200 UTF-16 code units.
    let c4 = closing("c4");
    let c4_summary = c4["summary"].as_str().unwrap();
    assert_eq!(c4_summary.encode_utf16().count(), 200);
    assert_eq!(c4_summary.chars().count(), 100);

    // Result over 384 KiB is omitted on the wire, summary & done remain intact.
    let c5 = closing("c5");
    assert_eq!(c5["state"], "done");
    assert_eq!(c5["summary"], "capped");
    assert!(c5.get("result").is_none());

    // Error event never emits result, keeps guided error summary.
    let c6 = closing("c6");
    assert_eq!(c6["state"], "error");
    assert_eq!(c6["summary"], "bad query");
    assert!(c6.get("result").is_none());

    // Model saw only `output` for `rich`, never `result`.
    {
        let reqs = requests.lock().unwrap();
        let tool_msg = reqs[1].messages.last().unwrap();
        let rich_part = tool_msg
            .parts
            .iter()
            .find_map(|p| match p {
                Part::ToolResult { id, output, .. } if id == "c2" => Some(output),
                _ => None,
            })
            .unwrap();
        assert_eq!(rich_part, &json!({ "preview": "2 rows" }));
    }

    // HistoryRecord.toolCalls stores { name, input, isError } and NEVER stores `result`.
    let records = store
        .read("conv-toolout-0001", lyra_live_server::OwnerScope::Any)
        .unwrap();
    assert_eq!(records.len(), 1);
    let record_json = serde_json::to_value(&records[0]).unwrap();
    for call in record_json["toolCalls"].as_array().unwrap() {
        assert!(call.get("result").is_none());
    }

    // Direct POST /tools returns `{ output: output }` (never `result`), ignores dashboard/summary.
    let direct = server
        .handle(
            post_json("/tools", &json!({ "name": "rich", "input": {} })),
            None,
        )
        .await;
    assert_eq!(direct.status(), StatusCode::OK);
    assert_eq!(
        read_json(direct).await,
        json!({ "output": { "preview": "2 rows" } })
    );
}

#[tokio::test]
async fn oversized_tool_line_drops_result_first_then_input_without_dropping_closing_event() {
    let input_200k = json!({ "payload": "i".repeat(200_000) });
    let input_560k = json!({ "payload": "j".repeat(560_000) });
    let (conn, _) = RecordingConnector::new(vec![
        tool_call_round(vec![
            ("c1", "drop_result_only", input_200k.clone()),
            ("c2", "drop_result_and_input", input_560k),
        ]),
        text_round("Done."),
    ]);

    let server = LiveServer::builder(TestHost::accepting())
        .provider(provider_config(conn))
        .tool(FnTool::boxed("drop_result_only", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::text("ok")
                    .with_summary("kept input")
                    .with_result(json!({ "data": "r".repeat(360_000) })))
            })
        }))
        .tool(FnTool::boxed("drop_result_and_input", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::text("ok")
                    .with_summary("dropped both")
                    .with_result(json!({ "data": "r".repeat(360_000) })))
            })
        }))
        .build()
        .unwrap();

    let events = read_ndjson(
        server
            .handle(
                post_json(
                    "/chat",
                    &json!({ "provider": "fake", "model": "m1", "prompt": "Big line" }),
                ),
                None,
            )
            .await,
    )
    .await;

    let c1 = events
        .iter()
        .find(|e| e["type"] == "tool" && e["id"] == "c1" && e["state"] == "done")
        .expect("c1 closing tool event must not be dropped");
    assert_eq!(c1["summary"], "kept input");
    assert!(c1.get("result").is_none(), "result must be dropped first");
    assert_eq!(
        c1["input"], input_200k,
        "input stays when dropping result suffices"
    );

    let c2 = events
        .iter()
        .find(|e| e["type"] == "tool" && e["id"] == "c2" && e["state"] == "done")
        .expect("c2 closing tool event must not be dropped");
    assert_eq!(c2["summary"], "dropped both");
    assert!(c2.get("result").is_none(), "result must be dropped");
    assert!(
        c2.get("input").is_none(),
        "input must also be dropped when still > 512 KiB"
    );
}

#[tokio::test]
async fn host_tool_emitted_dashboard_ordering_acceptance_note_and_persistence() {
    let store = Arc::new(MemoryStore::new(16));
    let (conn, requests) = RecordingConnector::new(vec![
        tool_call_round(vec![(
            "call-sim",
            "simulate",
            json!({ "scenario": "base" }),
        )]),
        text_round("Simulation complete."),
    ]);

    let server = LiveServer::builder(TestHost::accepting())
        .provider(provider_config(conn))
        .store(Arc::clone(&store) as Arc<dyn ConversationStore>)
        .transcripts(Arc::clone(&store) as Arc<dyn TranscriptStore>)
        .tool(FnTool::boxed("simulate", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::new(json!({ "total": 120 }))
                    .with_summary("simulated")
                    .with_result(json!({ "columns": ["metric", "val"], "rows": [["total", 120]] }))
                    .with_dashboard(
                        ToolDashboard::new("  Forecast  ", sample_board("Total"))
                            .with_model_note("Series 0 is baseline."),
                    ))
            })
        }))
        .build()
        .unwrap();

    let events = stream_chat_with_verdicts(
        &server,
        &json!({ "provider": "fake", "model": "m1", "prompt": "Run simulation" }),
        |candidate| {
            let server = server.clone();
            async move {
                assert_eq!(candidate["callId"], "call-sim");
                assert_eq!(candidate["title"], "Forecast");
                assert_eq!(candidate["revision"], 1);
                let resp = server
                    .handle(
                        post_json(
                            "/dashboard-result",
                            &json!({
                                "turnId": candidate["turnId"],
                                "callId": candidate["callId"],
                                "ok": true,
                                "view": valid_view(1)
                            }),
                        ),
                        None,
                    )
                    .await;
                assert_eq!(resp.status(), StatusCode::NO_CONTENT);
            }
        },
    )
    .await;

    // Ordering: tool(running) < dashboard-candidate < tool(done) < done
    let idx_running = events
        .iter()
        .position(|e| e["type"] == "tool" && e["id"] == "call-sim" && e["state"] == "running")
        .unwrap();
    let idx_candidate = events
        .iter()
        .position(|e| e["type"] == "dashboard-candidate" && e["callId"] == "call-sim")
        .unwrap();
    let idx_done_tool = events
        .iter()
        .position(|e| e["type"] == "tool" && e["id"] == "call-sim" && e["state"] == "done")
        .unwrap();
    assert!(idx_running < idx_candidate && idx_candidate < idx_done_tool);
    assert_eq!(events[idx_done_tool]["summary"], "simulated");
    assert_eq!(
        events[idx_done_tool]["result"],
        json!({ "columns": ["metric", "val"], "rows": [["total", 120]] })
    );
    assert_eq!(events.last().unwrap()["type"], "done");

    // Model receives compact JSON + exact acceptance note with model_note.
    let reqs = requests.lock().unwrap();
    let tool_msg = reqs[1].messages.last().unwrap();
    let part = match &tool_msg.parts[0] {
        Part::ToolResult {
            output, is_error, ..
        } => {
            assert!(!is_error);
            output.as_str().unwrap()
        }
        other => panic!("unexpected part: {other:?}"),
    };
    assert_eq!(
        part,
        "{\"total\":120}\n\n[Dashboard revision 1 (Forecast) was rendered automatically from these results. Series 0 is baseline. Do not redraw the same summary; call render_dashboard only if the user asked for a different view.]"
    );

    // Persisted in both HistoryRecord and TranscriptStore revision.
    let conv_id = events[0]["conversationId"].as_str().unwrap();
    let records = store
        .read(conv_id, lyra_live_server::OwnerScope::Owned(Some("alice")))
        .unwrap();
    assert_eq!(records[0].dashboards.len(), 1);
    assert_eq!(records[0].dashboards[0].title, "Forecast");
    let transcript = store.load(conv_id, Some("alice")).unwrap().unwrap();
    assert_eq!(transcript.revision, 1);
}

#[tokio::test]
async fn host_tool_dashboard_soft_fails_on_bad_envelope_timeout_and_reject() {
    let store = Arc::new(MemoryStore::new(16));
    let (conn, requests) = RecordingConnector::new(vec![
        tool_call_round(vec![
            ("c-bad-title", "bad_title", json!({})),
            ("c-bad-board", "bad_board", json!({})),
            ("c-timeout", "verdict_timeout", json!({})),
            ("c-reject", "client_reject", json!({})),
        ]),
        text_round("Continued smoothly."),
    ]);

    let server = LiveServer::builder(TestHost::accepting())
        .provider(provider_config(conn))
        .store(Arc::clone(&store) as Arc<dyn ConversationStore>)
        .tool(FnTool::boxed("bad_title", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::text("t-data")
                    .with_summary("ok-1")
                    .with_dashboard(ToolDashboard::new("   ", sample_board("x"))))
            })
        }))
        .tool(FnTool::boxed("bad_board", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::text("b-data")
                    .with_summary("ok-2")
                    .with_dashboard(ToolDashboard::new("Valid", json!("{not json"))))
            })
        }))
        .tool(FnTool::boxed("verdict_timeout", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::text("to-data")
                    .with_summary("ok-3")
                    .with_result(json!({ "kept": true }))
                    .with_dashboard(
                        ToolDashboard::new("Slow", sample_board("x"))
                            .with_verdict_timeout(Duration::from_millis(60)),
                    ))
            })
        }))
        .tool(FnTool::boxed("client_reject", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::text("rj-data")
                    .with_summary("ok-4")
                    .with_dashboard(ToolDashboard::new("Rejected", sample_board("x"))))
            })
        }))
        .build()
        .unwrap();

    let late_verdict_info = Arc::new(Mutex::new(None::<(String, String)>));
    let late_ref = Arc::clone(&late_verdict_info);
    let events = stream_chat_with_verdicts(
        &server,
        &json!({
            "provider": "fake",
            "model": "m1",
            "prompt": "Soft fail checks",
            "conversationId": "conv-softfail-01"
        }),
        |candidate| {
            let server = server.clone();
            let late_ref = Arc::clone(&late_ref);
            async move {
                let call_id = candidate["callId"].as_str().unwrap().to_owned();
                if call_id == "c-timeout" {
                    *late_ref.lock().unwrap() =
                        Some((candidate["turnId"].as_str().unwrap().to_owned(), call_id));
                    // Intentionally do not answer so verdict_timeout expires.
                    return;
                }
                if call_id == "c-reject" {
                    let resp = server
                        .handle(
                            post_json(
                                "/dashboard-result",
                                &json!({
                                    "turnId": candidate["turnId"],
                                    "callId": call_id,
                                    "ok": false,
                                    "repairMessage": "Invalid node"
                                }),
                            ),
                            None,
                        )
                        .await;
                    assert_eq!(resp.status(), StatusCode::NO_CONTENT);
                }
            }
        },
    )
    .await;

    // Bad-envelope tools never even emit dashboard-candidate; all 4 host tools succeed with state "done".
    let candidates: Vec<&str> = events
        .iter()
        .filter(|e| e["type"] == "dashboard-candidate")
        .map(|e| e["callId"].as_str().unwrap())
        .collect();
    assert!(!candidates.contains(&"c-bad-title"));
    assert!(!candidates.contains(&"c-bad-board"));
    assert!(candidates.contains(&"c-timeout"));
    assert!(candidates.contains(&"c-reject"));

    for (id, expected_out) in [
        ("c-bad-title", "t-data"),
        ("c-bad-board", "b-data"),
        ("c-timeout", "to-data"),
        ("c-reject", "rj-data"),
    ] {
        let ev = events
            .iter()
            .find(|e| e["type"] == "tool" && e["id"] == id && e["state"] != "running")
            .unwrap();
        assert_eq!(ev["state"], "done", "{id} must stay done on soft-fail");
        let tool_msg = requests.lock().unwrap()[1].messages.last().unwrap().clone();
        let part_out = tool_msg
            .parts
            .iter()
            .find_map(|p| match p {
                Part::ToolResult {
                    id: pid,
                    output,
                    is_error,
                    ..
                } if pid == id => {
                    assert!(!is_error);
                    output.as_str().map(str::to_owned)
                }
                _ => None,
            })
            .unwrap();
        assert_eq!(part_out, expected_out, "no acceptance note on soft-fail");
    }

    // Late verdict for timed-out host tool gets 404.
    let (turn_id, call_id) = late_verdict_info.lock().unwrap().clone().unwrap();
    let late = server
        .handle(
            post_json(
                "/dashboard-result",
                &json!({ "turnId": turn_id, "callId": call_id, "ok": true, "view": valid_view(1) }),
            ),
            None,
        )
        .await;
    assert_eq!(late.status(), StatusCode::NOT_FOUND);

    // No dashboards persisted.
    let records = store
        .read("conv-softfail-01", lyra_live_server::OwnerScope::Any)
        .unwrap();
    assert!(records[0].dashboards.is_empty());
}

#[tokio::test]
async fn parallel_host_tool_and_render_dashboard_share_revision_gate_monotonically() {
    let store = Arc::new(MemoryStore::new(16));
    let (conn, requests) = RecordingConnector::new(vec![
        tool_call_round(vec![
            ("c-host-1", "sim_a", json!({})),
            ("c-host-2", "sim_b", json!({})),
            (
                "c-render",
                "render_dashboard",
                json!({ "title": "Model Board", "board": sample_board("M") }),
            ),
        ]),
        text_round("All three rendered."),
    ]);

    let server = LiveServer::builder(TestHost::accepting())
        .provider(provider_config(conn))
        .store(Arc::clone(&store) as Arc<dyn ConversationStore>)
        .tool(FnTool::boxed("sim_a", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::text("a")
                    .with_dashboard(ToolDashboard::new("Host A", sample_board("A"))))
            })
        }))
        .tool(FnTool::boxed("sim_b", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::text("b")
                    .with_dashboard(ToolDashboard::new("Host B", sample_board("B"))))
            })
        }))
        .build()
        .unwrap();

    let seen_revisions = Arc::new(Mutex::new(Vec::<u64>::new()));
    let rev_ref = Arc::clone(&seen_revisions);
    let events = stream_chat_with_verdicts(
        &server,
        &json!({
            "provider": "fake",
            "model": "m1",
            "prompt": "Parallel boards",
            "conversationId": "conv-parallel-01"
        }),
        |candidate| {
            let server = server.clone();
            let rev_ref = Arc::clone(&rev_ref);
            async move {
                let rev = candidate["revision"].as_u64().unwrap();
                rev_ref.lock().unwrap().push(rev);
                let resp = server
                    .handle(
                        post_json(
                            "/dashboard-result",
                            &json!({
                                "turnId": candidate["turnId"],
                                "callId": candidate["callId"],
                                "ok": true,
                                "view": valid_view(rev)
                            }),
                        ),
                        None,
                    )
                    .await;
                assert_eq!(resp.status(), StatusCode::NO_CONTENT);
            }
        },
    )
    .await;

    assert_eq!(*seen_revisions.lock().unwrap(), vec![1, 2, 3]);
    assert_eq!(events.last().unwrap()["type"], "done");
    let records = store
        .read("conv-parallel-01", lyra_live_server::OwnerScope::Any)
        .unwrap();
    assert_eq!(records[0].dashboards.len(), 3);

    // Host tools without model_note get clean acceptance note without extra space.
    let tool_msg = requests.lock().unwrap()[1].messages.last().unwrap().clone();
    for id in ["c-host-1", "c-host-2"] {
        let text = tool_msg
            .parts
            .iter()
            .find_map(|p| match p {
                Part::ToolResult {
                    id: pid, output, ..
                } if pid == id => output.as_str(),
                _ => None,
            })
            .unwrap();
        assert!(text.contains("was rendered automatically from these results. Do not redraw"));
    }
}

#[tokio::test]
async fn check_dashboard_context_and_reject_on_render_tool_and_host_tool() {
    let host = TestHost::new(|ctx| match ctx.source {
        DashboardSource::RenderTool => {
            if ctx.title == "Needs Repair" {
                DashboardCheck::Reject("Use decimal 0.12 for percent style.".to_owned())
            } else {
                DashboardCheck::Accept
            }
        }
        DashboardSource::HostTool("bad_builder") => {
            DashboardCheck::Reject("Host builder emitted doubled percent.".to_owned())
        }
        DashboardSource::HostTool(_) => DashboardCheck::Accept,
    });
    let checks = Arc::clone(&host.checks);
    let tool_errors = Arc::clone(&host.tool_errors);

    let (conn, requests) = RecordingConnector::new(vec![
        tool_call_round(vec![
            (
                "r1",
                "render_dashboard",
                json!({ "title": "  Needs Repair ", "board": sample_board("Bad") }),
            ),
            ("h1", "bad_builder", json!({})),
        ]),
        tool_call_round(vec![(
            "r2",
            "render_dashboard",
            json!({ "title": "Fixed", "board": sample_board("Good") }),
        )]),
        text_round("Fixed and shown."),
    ]);

    let server = LiveServer::builder(host)
        .provider(provider_config(conn))
        .tool(FnTool::boxed("bad_builder", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::text("raw-table")
                    .with_summary("3 rows")
                    .with_result(json!({ "rows": 3 }))
                    .with_dashboard(ToolDashboard::new("Auto Bad", sample_board("Bad"))))
            })
        }))
        .build()
        .unwrap();

    let emitted_candidates = Arc::new(Mutex::new(Vec::<String>::new()));
    let cand_ref = Arc::clone(&emitted_candidates);
    let events = stream_chat_with_verdicts(
        &server,
        &json!({
            "provider": "fake",
            "model": "m1",
            "prompt": "Show metrics",
            "locale": "fr-fr",
            "context": { "period": "2026-Q4" }
        }),
        |candidate| {
            let server = server.clone();
            let cand_ref = Arc::clone(&cand_ref);
            async move {
                cand_ref
                    .lock()
                    .unwrap()
                    .push(candidate["callId"].as_str().unwrap().to_owned());
                let rev = candidate["revision"].as_u64().unwrap();
                let resp = server
                    .handle(
                        post_json(
                            "/dashboard-result",
                            &json!({
                                "turnId": candidate["turnId"],
                                "callId": candidate["callId"],
                                "ok": true,
                                "view": valid_view(rev)
                            }),
                        ),
                        None,
                    )
                    .await;
                assert_eq!(resp.status(), StatusCode::NO_CONTENT);
            }
        },
    )
    .await;

    assert_eq!(events.last().unwrap()["type"], "done");
    // Only the repaired r2 candidate reached the client (revision stayed 1!).
    assert_eq!(*emitted_candidates.lock().unwrap(), vec!["r2"]);
    let r2_candidate = events
        .iter()
        .find(|e| e["type"] == "dashboard-candidate")
        .unwrap();
    assert_eq!(r2_candidate["revision"], 1);

    // r1 received guided error for model self-correction.
    let r1_tool_ev = events
        .iter()
        .find(|e| e["type"] == "tool" && e["id"] == "r1" && e["state"] != "running")
        .unwrap();
    assert_eq!(r1_tool_ev["state"], "error");
    assert_eq!(r1_tool_ev["summary"], "Use decimal 0.12 for percent style.");

    // HostTool h1 soft-failed its auto-board, stayed done with output/summary/result, and reported via on_tool_error.
    let h1_tool_ev = events
        .iter()
        .find(|e| e["type"] == "tool" && e["id"] == "h1" && e["state"] != "running")
        .unwrap();
    assert_eq!(h1_tool_ev["state"], "done");
    assert_eq!(h1_tool_ev["summary"], "3 rows");
    assert_eq!(h1_tool_ev["result"], json!({ "rows": 3 }));
    assert_eq!(
        *tool_errors.lock().unwrap(),
        vec![(
            "bad_builder".to_owned(),
            "Host builder emitted doubled percent.".to_owned()
        )]
    );

    // Model saw exact raw-table (no acceptance note) for h1 and guided error for r1.
    let req1_tool_msg = requests.lock().unwrap()[1].messages.last().unwrap().clone();
    for part in &req1_tool_msg.parts {
        if let Part::ToolResult {
            id,
            output,
            is_error,
            ..
        } = part
        {
            if id == "r1" {
                assert!(is_error);
                assert_eq!(output, "Use decimal 0.12 for percent style.");
            } else if id == "h1" {
                assert!(!is_error);
                assert_eq!(output, "raw-table");
            }
        }
    }

    // Verify full DashboardCheckContext contents across all 3 invocations.
    let recorded = checks.lock().unwrap();
    assert_eq!(recorded.len(), 3);
    for check in recorded.iter() {
        assert_eq!(check.owner.as_deref(), Some("alice"));
        assert_eq!(check.locale.as_deref(), Some("fr-FR"));
        assert_eq!(check.request_context, Some(json!({ "period": "2026-Q4" })));
        assert_eq!(check.workspace, Some(Workspace("ws-alpha")));
        assert_eq!(check.principal, Some(Principal("alice")));
        assert!(check.board.is_object());
        assert!(check.conversation_len >= 2);
        assert!(check.has_assistant_call);
    }
    assert!(
        recorded
            .iter()
            .any(|c| c.source_kind == "render_tool" && c.title == "Needs Repair")
    );
    assert!(
        recorded
            .iter()
            .any(|c| c.source_kind == "host_tool:bad_builder" && c.title == "Auto Bad")
    );
    assert!(
        recorded
            .iter()
            .any(|c| c.source_kind == "render_tool" && c.title == "Fixed")
    );
}

#[tokio::test]
async fn check_dashboard_abort_ends_turn_with_exact_error_code_and_cancels_siblings() {
    for (source_is_host, expected_code, expected_outcome) in [
        (false, ErrorCode::Forbidden, Outcome::Error),
        (true, ErrorCode::Refusal, Outcome::Refusal),
    ] {
        let sibling_started = Arc::new(Notify::new());
        let sibling_token = Arc::new(Mutex::new(None::<tokio_util::sync::CancellationToken>));
        let host = TestHost::new(move |_| DashboardCheck::Abort(expected_code));
        let tool_errors = Arc::clone(&host.tool_errors);
        let reports = Arc::clone(&host.reports);

        let calls = if source_is_host {
            vec![
                ("c-abort", "abort_host", json!({})),
                ("c-sib", "wait_sibling", json!({})),
            ]
        } else {
            vec![
                (
                    "c-abort",
                    "render_dashboard",
                    json!({ "title": "Stop", "board": sample_board("X") }),
                ),
                ("c-sib", "wait_sibling", json!({})),
            ]
        };

        let (conn, _) = RecordingConnector::new(vec![tool_call_round(calls), text_round("never")]);
        let started_ref = Arc::clone(&sibling_started);
        let token_ref = Arc::clone(&sibling_token);
        let server = LiveServer::builder(host)
            .provider(provider_config(conn))
            .tool(FnTool::boxed("abort_host", move |_, _| {
                let started_ref = Arc::clone(&started_ref);
                Box::pin(async move {
                    // Wait until sibling has started so we prove Abort cancels running siblings.
                    started_ref.notified().await;
                    Ok(ToolOutput::text("ok")
                        .with_dashboard(ToolDashboard::new("Stop", sample_board("X"))))
                })
            }))
            .tool(FnTool::boxed("wait_sibling", move |_, ctx| {
                let sibling_started = Arc::clone(&sibling_started);
                let token_ref = Arc::clone(&token_ref);
                Box::pin(async move {
                    *token_ref.lock().unwrap() = Some(ctx.cancel.clone());
                    sibling_started.notify_one();
                    ctx.cancel.cancelled().await;
                    Ok(ToolOutput::text("stopped"))
                })
            }))
            .build()
            .unwrap();

        let events = read_ndjson(
            server
                .handle(
                    post_json(
                        "/chat",
                        &json!({ "provider": "fake", "model": "m1", "prompt": "Abort test" }),
                    ),
                    None,
                )
                .await,
        )
        .await;

        assert!(
            !events.iter().any(|e| e["type"] == "dashboard-candidate"),
            "aborted board must never be emitted"
        );
        assert_eq!(
            events.last().unwrap(),
            &json!({ "type": "error", "code": expected_code.as_str() })
        );
        assert!(
            tool_errors.lock().unwrap().is_empty(),
            "Abort must not trigger on_tool_error"
        );
        let reports_guard = reports.lock().unwrap();
        assert_eq!(reports_guard.len(), 1);
        assert_eq!(reports_guard[0].outcome, expected_outcome);
        assert_eq!(reports_guard[0].error_code, Some(expected_code));
        if source_is_host {
            let token = sibling_token
                .lock()
                .unwrap()
                .clone()
                .expect("sibling started");
            assert!(
                token.is_cancelled(),
                "sibling cancel token must be cancelled"
            );
        }
    }
}

#[tokio::test]
async fn host_tool_dashboard_verdict_runs_outside_tool_timeout() {
    // Tool sleeps 120ms inside a 200ms tool_timeout, then waits 140ms for client verdict.
    // Total 260ms > tool_timeout (200ms), proving verdict wait runs outside tool_timeout.
    let (conn, _) = RecordingConnector::new(vec![
        tool_call_round(vec![("c1", "slow_builder", json!({}))]),
        text_round("Done."),
    ]);
    let server = LiveServer::builder(TestHost::accepting())
        .provider(provider_config(conn))
        .limits(Limits {
            tool_timeout: Duration::from_millis(350),
            ..Limits::default()
        })
        .tool(FnTool::boxed("slow_builder", |_, _| {
            Box::pin(async {
                tokio::time::sleep(Duration::from_millis(200)).await;
                Ok(ToolOutput::text("built")
                    .with_dashboard(ToolDashboard::new("Delayed", sample_board("D"))))
            })
        }))
        .build()
        .unwrap();

    let events = stream_chat_with_verdicts(
        &server,
        &json!({ "provider": "fake", "model": "m1", "prompt": "Slow" }),
        |candidate| {
            let server = server.clone();
            async move {
                tokio::time::sleep(Duration::from_millis(180)).await;
                let resp = server
                    .handle(
                        post_json(
                            "/dashboard-result",
                            &json!({
                                "turnId": candidate["turnId"],
                                "callId": candidate["callId"],
                                "ok": true,
                                "view": valid_view(1)
                            }),
                        ),
                        None,
                    )
                    .await;
                assert_eq!(resp.status(), StatusCode::NO_CONTENT);
            }
        },
    )
    .await;

    assert_eq!(events.last().unwrap()["type"], "done");
    let closing = events
        .iter()
        .find(|e| e["type"] == "tool" && e["id"] == "c1" && e["state"] != "running")
        .unwrap();
    assert_eq!(closing["state"], "done");
}

#[tokio::test]
async fn scripted_connector_direct_tool_smoke_ignores_dashboard_and_summary() {
    let server = LiveServer::builder(TestHost::accepting())
        .provider(provider_config(Arc::new(ScriptedConnector::repeating(
            "fake", "ok",
        ))))
        .tool(FnTool::boxed("sim", |_, _| {
            Box::pin(async {
                Ok(ToolOutput::new(json!({ "direct": 1 }))
                    .with_result(json!({ "browser_only": 2 }))
                    .with_summary("hidden on direct")
                    .with_dashboard(ToolDashboard::new("Ignored", sample_board("I")))
                    .with_drawable(true))
            })
        }))
        .build()
        .unwrap();
    let resp = server
        .handle(
            post_json("/tools", &json!({ "name": "sim", "input": {} })),
            None,
        )
        .await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(read_json(resp).await, json!({ "output": { "direct": 1 } }));
}

#[tokio::test]
async fn host_tool_dashboard_drops_acceptance_note_at_max_tool_output_bytes_without_failing_tool() {
    let exact_string = "x".repeat(1022);
    assert_eq!(
        Json::String(exact_string.clone()).to_string().len(),
        1024,
        "serialized string output must sit exactly at max_tool_output_bytes"
    );
    let near_limit_object = json!({ "payload": "y".repeat(980) });
    assert!(
        near_limit_object.to_string().len() <= 1024,
        "serialized object output must fit max_tool_output_bytes"
    );

    let (conn, requests) = RecordingConnector::new(vec![
        tool_call_round(vec![
            ("c-str", "exact_str_tool", json!({})),
            ("c-obj", "near_obj_tool", json!({})),
        ]),
        text_round("Both succeeded."),
    ]);
    let store = Arc::new(MemoryStore::new(16));
    let exact_for_tool = exact_string.clone();
    let obj_for_tool = near_limit_object.clone();
    let server = LiveServer::builder(TestHost::accepting())
        .provider(provider_config(conn))
        .store(Arc::clone(&store) as Arc<dyn ConversationStore>)
        .shared_history(true)
        .limits(Limits {
            max_tool_output_bytes: 1024,
            ..Limits::default()
        })
        .tool(FnTool::boxed("exact_str_tool", move |_, _| {
            let text = exact_for_tool.clone();
            Box::pin(async move {
                Ok(ToolOutput::text(text)
                    .with_result(json!({ "rows": 1 }))
                    .with_summary("exact-limit-str")
                    .with_dashboard(
                        ToolDashboard::new("Exact Limit String", sample_board("S"))
                            .with_model_note("Extra sentence."),
                    ))
            })
        }))
        .tool(FnTool::boxed("near_obj_tool", move |_, _| {
            let value = obj_for_tool.clone();
            Box::pin(async move {
                Ok(ToolOutput::new(value)
                    .with_result(json!({ "rows": 2 }))
                    .with_summary("near-limit-obj")
                    .with_dashboard(ToolDashboard::new("Near Limit Object", sample_board("O"))))
            })
        }))
        .build()
        .unwrap();

    let events = stream_chat_with_verdicts(
        &server,
        &json!({
            "provider": "fake",
            "model": "m1",
            "prompt": "Run exact-limit tools",
            "conversationId": "conv-exact-limit"
        }),
        |candidate| {
            let server = server.clone();
            async move {
                let rev = candidate["revision"].as_u64().unwrap();
                let resp = server
                    .handle(
                        post_json(
                            "/dashboard-result",
                            &json!({
                                "turnId": candidate["turnId"],
                                "callId": candidate["callId"],
                                "ok": true,
                                "view": valid_view(rev)
                            }),
                        ),
                        None,
                    )
                    .await;
                assert_eq!(resp.status(), StatusCode::NO_CONTENT);
            }
        },
    )
    .await;

    assert_eq!(events.last().unwrap()["type"], "done");
    for (id, expected_summary, expected_rows) in [
        ("c-str", "exact-limit-str", 1),
        ("c-obj", "near-limit-obj", 2),
    ] {
        let closing = events
            .iter()
            .find(|e| e["type"] == "tool" && e["id"] == id && e["state"] != "running")
            .unwrap();
        assert_eq!(
            closing["state"], "done",
            "tool {id} must stay done when acceptance note overflows max_tool_output_bytes"
        );
        assert_eq!(closing["summary"], expected_summary);
        assert_eq!(closing["result"], json!({ "rows": expected_rows }));
    }

    let reqs = requests.lock().unwrap();
    assert_eq!(reqs.len(), 2);
    let tool_msg = reqs[1]
        .messages
        .iter()
        .find(|m| m.role == Role::Tool)
        .unwrap();
    let str_part = tool_msg
        .parts
        .iter()
        .find_map(|p| match p {
            Part::ToolResult {
                id,
                output,
                is_error,
                ..
            } if id == "c-str" => Some((output, *is_error)),
            _ => None,
        })
        .unwrap();
    assert!(!str_part.1);
    assert_eq!(str_part.0, &Json::String(exact_string));

    let obj_part = tool_msg
        .parts
        .iter()
        .find_map(|p| match p {
            Part::ToolResult {
                id,
                output,
                is_error,
                ..
            } if id == "c-obj" => Some((output, *is_error)),
            _ => None,
        })
        .unwrap();
    assert!(!obj_part.1);
    assert_eq!(obj_part.0, &near_limit_object);

    let stored = store
        .read("conv-exact-limit", lyra_live_server::OwnerScope::Any)
        .unwrap();
    assert_eq!(stored[0].dashboards.len(), 2);
}
