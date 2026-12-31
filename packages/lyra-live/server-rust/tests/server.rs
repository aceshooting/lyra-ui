//! Behaviour of [`LiveServer`] that the protocol fixtures do not replay: caller scoping, what the
//! stores keep, retrying a first turn, the conversation and line bounds, keep-alive lines, tool
//! failures and the model lists. Every test sends HTTP requests to a server over a scripted
//! provider.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::response::Response;
use futures::StreamExt;
use lyra_live_server::{
    Access, AuthVerdict, BoxFuture, Connector, ConversationStore, ErrorCode, EventStream,
    FileStore, Host, Json, Limits, LiveServer, LiveServerBuilder, MemoryStore, ModelInfo,
    ModelRequest, Part, ProviderConfig, ProviderError, Reasoning, RequestInfo, ScriptedConnector,
    StopReason, StreamEvent, Tool, ToolContext, ToolError, ToolOutput, TurnReport, Usage,
};
use serde_json::json;

/// The tool names and texts [`Host::on_tool_error`] received.
type ToolErrors = Arc<Mutex<Vec<(String, String)>>>;
type Reports = Arc<Mutex<Vec<TurnReport>>>;

/// Admits every request without an `x-anonymous` header and names the caller after `x-user`.
#[derive(Default)]
struct TestHost {
    tool_errors: ToolErrors,
    reports: Reports,
}

impl Host for TestHost {
    fn authorize(&self, request: &RequestInfo) -> AuthVerdict {
        if request.header("x-anonymous").is_none() {
            AuthVerdict::Allow
        } else {
            AuthVerdict::Unauthorized
        }
    }
    fn identify(&self, request: &RequestInfo) -> Option<String> {
        request.header("x-user").map(str::to_owned)
    }
    fn identifies_callers(&self) -> bool {
        true
    }
    fn on_tool_error(&self, tool: &str, error: &str) {
        let mut errors = self.tool_errors.lock().unwrap();
        errors.push((tool.to_owned(), error.to_owned()));
    }
    fn on_turn(&self, report: &TurnReport) {
        self.reports.lock().unwrap().push(report.clone());
    }
}

type Run = fn(ToolContext) -> Result<Json, ToolError>;

#[derive(Debug)]
struct TestTool {
    name: &'static str,
    schema: Json,
    run: Run,
}

fn tool(name: &'static str, run: Run) -> Arc<dyn Tool> {
    Arc::new(TestTool {
        name,
        schema: json!({ "type": "object" }),
        run,
    })
}

impl Tool for TestTool {
    fn name(&self) -> &str {
        self.name
    }
    fn description(&self) -> &str {
        "A test tool."
    }
    fn input_schema(&self) -> &Json {
        &self.schema
    }
    fn run<'a>(
        &'a self,
        _input: Json,
        ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>> {
        Box::pin(async move { (self.run)(ctx).map(ToolOutput::new) })
    }
}

/// Says nothing on its first call and answers every later one.
#[derive(Debug, Default)]
struct Stalling(AtomicUsize);

impl Connector for Stalling {
    fn provider(&self) -> &str {
        "fake"
    }
    fn stream(&self, _request: ModelRequest) -> EventStream {
        if self.0.fetch_add(1, Ordering::SeqCst) == 0 {
            return futures::stream::pending().boxed();
        }
        let stop = StreamEvent::Stop {
            reason: StopReason::End,
            category: None,
        };
        futures::stream::iter([Ok(StreamEvent::TextDelta("ok".to_owned())), Ok(stop)]).boxed()
    }
}

/// Reports the prompt it was sent, starts to answer and never finishes.
#[derive(Debug)]
struct Unfinished;

impl Connector for Unfinished {
    fn provider(&self) -> &str {
        "fake"
    }
    fn stream(&self, _request: ModelRequest) -> EventStream {
        let usage = Usage {
            input: 500,
            output: 1,
            ..Usage::default()
        };
        let text = StreamEvent::TextDelta("Let me".to_owned());
        futures::stream::iter([Ok(StreamEvent::Usage(usage)), Ok(text)])
            .chain(futures::stream::pending())
            .boxed()
    }
}

fn answer() -> Vec<Json> {
    vec![
        json!({ "type": "text-delta", "text": "ok" }),
        json!({ "type": "stop", "reason": "end" }),
    ]
}

/// One model call that runs the named tools.
fn asks(tools: &[&str]) -> Vec<Json> {
    let mut round: Vec<Json> = tools
        .iter()
        .enumerate()
        .map(|(i, name)| json!({ "type": "tool-call", "id": format!("c{i}"), "name": name, "input": {} }))
        .collect();
    round.push(json!({ "type": "stop", "reason": "tool-use" }));
    round
}

fn scripted(rounds: Vec<Vec<Json>>) -> Arc<ScriptedConnector> {
    Arc::new(ScriptedConnector::new("fake", rounds))
}

fn hosted(host: TestHost, connector: Arc<dyn Connector>) -> LiveServerBuilder<TestHost> {
    LiveServer::builder(host).provider(
        ProviderConfig::new("fake", connector).models(vec![ModelInfo::new("model-a", "A")]),
    )
}

fn with(connector: Arc<dyn Connector>) -> LiveServerBuilder<TestHost> {
    hosted(TestHost::default(), connector)
}

fn answering() -> LiveServerBuilder<TestHost> {
    with(Arc::new(ScriptedConnector::repeating("fake", "ok")))
}

/// A new directory for one test's file store.
fn scratch() -> PathBuf {
    Path::new(env!("CARGO_TARGET_TMPDIR")).join(uuid::Uuid::new_v4().to_string())
}

/// One store of each kind, keeping `max` conversations.
fn stores(max: usize) -> [Arc<dyn ConversationStore>; 2] {
    [
        Arc::new(MemoryStore::new(max)),
        Arc::new(FileStore::open(scratch(), max).unwrap()),
    ]
}

async fn send(
    server: &LiveServer,
    method: &str,
    path: &str,
    headers: &[(&str, &str)],
    body: Option<Json>,
) -> Response {
    let mut request = Request::builder()
        .method(method)
        .uri(format!("https://live.example{path}"))
        .header("content-type", "application/json")
        .header("x-lyra-live", "1");
    for (name, value) in headers {
        request = request.header(*name, *value);
    }
    let body = body.map_or_else(Body::empty, |body| Body::from(body.to_string()));
    server.handle(request.body(body).unwrap(), None).await
}

fn named(user: Option<&'static str>) -> Vec<(&'static str, &'static str)> {
    user.map(|user| ("x-user", user)).into_iter().collect()
}

async fn text_of(response: Response) -> String {
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    String::from_utf8(bytes.to_vec()).unwrap()
}

async fn json_of(response: Response) -> Json {
    serde_json::from_str(&text_of(response).await).unwrap()
}

/// The events of a finished stream, empty lines skipped.
async fn events(response: Response) -> Vec<Json> {
    assert_eq!(response.status(), 200);
    let text = tokio::time::timeout(Duration::from_secs(20), text_of(response))
        .await
        .expect("the stream ends");
    text.lines()
        .filter(|line| !line.is_empty())
        .map(|line| serde_json::from_str(line).unwrap())
        .collect()
}

/// A chat body with `extra` members.
fn chat(extra: Json) -> Json {
    let mut body = json!({ "model": "model-a", "prompt": "hi" });
    for (key, value) in extra.as_object().unwrap() {
        body[key] = value.clone();
    }
    body
}

async fn ask(server: &LiveServer, user: Option<&'static str>, extra: Json) -> Response {
    send(server, "POST", "/chat", &named(user), Some(chat(extra))).await
}

async fn listed(server: &LiveServer, user: Option<&'static str>) -> Vec<String> {
    let list = json_of(send(server, "GET", "/history", &named(user), None).await).await;
    list.as_array()
        .unwrap()
        .iter()
        .map(|entry| entry["conversationId"].as_str().unwrap().to_owned())
        .collect()
}

fn record(conversation_id: &str, created_at: &str) -> Json {
    json!({
        "id": "record-0001", "conversationId": conversation_id, "createdAt": created_at, "mode": "byok",
        "provider": "p", "model": "m", "prompt": "hi", "reply": "ok", "dashboards": [], "toolCalls": [],
        "usage": { "input": 1, "output": 1 }, "usageSource": "browser", "outcome": "ok",
    })
}

async fn append(server: &LiveServer, user: Option<&'static str>, record: Json) -> u16 {
    send(server, "POST", "/history", &named(user), Some(record))
        .await
        .status()
        .as_u16()
}

/// `count` alternating user and assistant messages.
fn exchanges(count: usize) -> Vec<Json> {
    (0..count)
        .map(|i| {
            let role = if i % 2 == 0 { "user" } else { "assistant" };
            json!({ "role": role, "parts": [{ "type": "text", "text": "x" }] })
        })
        .collect()
}

#[tokio::test]
async fn a_caller_reaches_only_their_own_conversations() {
    for store in stores(10) {
        let server = answering().store(store).build().unwrap();
        for (user, id) in [
            (Some("ada"), "conversation-ada"),
            (Some("bob"), "conversation-bob"),
            (None, "conversation-any"),
        ] {
            events(ask(&server, user, json!({ "conversationId": id })).await).await;
        }
        assert_eq!(listed(&server, Some("bob")).await, ["conversation-bob"]);
        assert_eq!(listed(&server, None).await, ["conversation-any"]);
        let ada = "/history/conversation-ada";
        let export = "/history/conversation-ada/export";
        for user in [Some("bob"), None] {
            for (method, path) in [("GET", ada), ("GET", export), ("DELETE", ada)] {
                let response = send(&server, method, path, &named(user), None).await;
                assert_eq!(response.status(), 404, "{method} {path} as {user:?}");
                assert_eq!(json_of(response).await, json!({ "error": "request" }));
            }
        }
        assert_eq!(listed(&server, Some("ada")).await, ["conversation-ada"]);
        for (method, path, status) in [
            ("GET", ada, 200),
            ("GET", export, 200),
            ("DELETE", ada, 204),
        ] {
            let response = send(&server, method, path, &named(Some("ada")), None).await;
            assert_eq!(response.status(), status, "{method} {path}");
        }
        assert!(listed(&server, Some("ada")).await.is_empty());
        let unknown = send(&server, "DELETE", "/history/conversation-9", &[], None).await;
        assert_eq!(
            unknown.status(),
            204,
            "without an owner an unknown id stays 204"
        );
    }
}

#[tokio::test]
async fn an_owner_can_delete_a_conversation_file_too_large_to_read() {
    let dir = scratch();
    let files = FileStore::open(&dir, 10).unwrap();
    let store = Arc::new(files.with_max_file_bytes(4096));
    let server = answering().store(store).build().unwrap();
    let file = dir.join("conversation-old.json");
    let reply = "x".repeat(5000);
    let document = json!({ "owner": "ada", "records": [{ "reply": reply }] });
    std::fs::write(&file, document.to_string()).unwrap();
    let path = "/history/conversation-old";
    for (user, status) in [(Some("bob"), 404), (None, 404), (Some("ada"), 204)] {
        assert!(file.exists());
        let response = send(&server, "DELETE", path, &named(user), None).await;
        assert_eq!(response.status(), status, "as {user:?}");
    }
    assert!(!file.exists());
}

#[tokio::test]
async fn the_file_store_keeps_owners_and_order_across_a_restart() {
    let dir = scratch();
    let open = || {
        let store = Arc::new(FileStore::open(&dir, 10).unwrap());
        answering().store(store).build().unwrap()
    };
    let first = open();
    // In an order neither the ids nor the user names have.
    for (user, id) in [
        (None, "conversation-3"),
        (Some("ada"), "conversation-ada"),
        (None, "conversation-1"),
        (None, "conversation-2"),
    ] {
        events(ask(&first, user, json!({ "conversationId": id })).await).await;
    }
    let plain = std::fs::read_to_string(dir.join("conversation-1.json")).unwrap();
    assert!(
        plain.starts_with('['),
        "without an owner a file stays a list of records"
    );
    let second = open();
    assert_eq!(listed(&second, Some("ada")).await, ["conversation-ada"]);
    assert_eq!(
        listed(&second, None).await,
        ["conversation-2", "conversation-1", "conversation-3"]
    );
    std::fs::remove_dir_all(&dir).unwrap();
}

#[tokio::test]
async fn a_stateful_conversation_is_continued_only_by_the_caller_who_started_it() {
    let memory = Arc::new(MemoryStore::new(10));
    let server = answering().transcripts(memory).build().unwrap();
    let started = events(ask(&server, Some("ada"), json!({})).await).await;
    let body = json!({ "conversationId": started[0]["conversationId"] });
    for user in [Some("bob"), None] {
        assert_eq!(ask(&server, user, body.clone()).await.status(), 404);
    }
    let next = events(ask(&server, Some("ada"), body).await).await;
    assert_eq!(next.last().unwrap()["type"], "done");
}

#[tokio::test]
async fn an_append_never_joins_a_conversation_of_another_caller() {
    for store in stores(10) {
        let server = answering()
            .store(store)
            .history_append(Access::Public)
            .build()
            .unwrap();
        events(
            ask(
                &server,
                Some("ada"),
                json!({ "conversationId": "conversation-1" }),
            )
            .await,
        )
        .await;
        let to = |id: &str| record(id, "2026-12-01T10:00:00.000Z");
        assert_eq!(
            append(&server, Some("bob"), to("conversation-1")).await,
            409,
            "hosted turns"
        );
        assert_eq!(
            append(&server, Some("ada"), to("conversation-2")).await,
            204
        );
        assert_eq!(
            append(&server, Some("bob"), to("conversation-2")).await,
            409,
            "another caller"
        );
        assert_eq!(
            append(&server, Some("ada"), to("conversation-2")).await,
            204
        );
    }
}

#[tokio::test]
async fn a_record_says_when_a_part_of_its_turn_was_left_out() {
    let server = with(scripted(vec![answer()]))
        .store(Arc::new(MemoryStore::new(10)))
        .build()
        .unwrap();
    let body = json!({ "conversationId": "conversation-whole" });
    events(ask(&server, None, body).await).await;
    let path = "/history/conversation-whole";
    let stored = json_of(send(&server, "GET", path, &[], None).await).await;
    assert_eq!(stored[0]["outcome"], "ok");
    assert_eq!(stored[0].get("truncated"), None, "a complete turn");

    for (value, status, kept) in [
        (json!(true), 204, Some(json!(true))),
        (json!(false), 204, None),
        (json!("yes"), 400, None),
    ] {
        let id = format!("conversation-{status}-{}", kept.is_some());
        let mut sent = record(&id, "2026-12-18T10:00:00.000Z");
        sent["truncated"] = value;
        assert_eq!(append(&server, None, sent).await, status);
        if status == 204 {
            let path = format!("/history/{id}");
            let stored = json_of(send(&server, "GET", &path, &[], None).await).await;
            assert_eq!(stored[0].get("truncated"), kept.as_ref());
        }
    }
}

#[tokio::test]
async fn appends_need_authorize_unless_the_host_opens_them() {
    let body = record("conversation-1", "2026-12-01T10:00:00.000Z");
    let anonymous = [("x-anonymous", "1")];
    let status = async |server: LiveServer| {
        send(&server, "POST", "/history", &anonymous, Some(body.clone()))
            .await
            .status()
            .as_u16()
    };
    let store = || Arc::new(MemoryStore::new(10));
    assert_eq!(
        status(answering().store(store()).build().unwrap()).await,
        401
    );
    let open = answering().store(store()).history_append(Access::Public);
    assert_eq!(status(open.build().unwrap()).await, 204);
}

#[tokio::test]
async fn a_conversation_keeps_its_last_50_records() {
    for store in stores(10) {
        let server = answering()
            .store(store)
            .history_append(Access::Public)
            .build()
            .unwrap();
        for n in 1..=52 {
            let mut turn = record("conversation-1", "2026-12-01T10:00:00.000Z");
            turn["id"] = json!(format!("record-{n:04}"));
            assert_eq!(append(&server, None, turn).await, 204, "record {n}");
        }
        let read = send(&server, "GET", "/history/conversation-1", &[], None).await;
        let kept = json_of(read).await;
        let kept = kept.as_array().unwrap();
        assert_eq!(kept.len(), 50);
        assert_eq!(kept[0]["id"], "record-0003");
        assert_eq!(kept[49]["id"], "record-0052");
    }
}

#[tokio::test]
async fn conversations_are_listed_and_dropped_by_when_they_were_stored() {
    for store in stores(2) {
        let server = answering()
            .store(store)
            .history_append(Access::Public)
            .build()
            .unwrap();
        // The claimed times run backwards, the first one far into the future.
        append(
            &server,
            None,
            record("conversation-1", "2999-01-01T00:00:00.000Z"),
        )
        .await;
        append(
            &server,
            None,
            record("conversation-2", "2026-01-02T00:00:00.000Z"),
        )
        .await;
        assert_eq!(
            listed(&server, None).await,
            ["conversation-2", "conversation-1"]
        );
        append(
            &server,
            None,
            record("conversation-3", "2026-01-01T00:00:00.000Z"),
        )
        .await;
        assert_eq!(
            listed(&server, None).await,
            ["conversation-3", "conversation-2"]
        );
    }
}

#[tokio::test]
async fn a_stateful_server_continues_a_conversation_whose_first_turn_failed_or_was_stopped() {
    let failing = scripted(vec![
        vec![json!({ "type": "fail", "code": "provider-unavailable" })],
        answer(),
    ]);
    let server = with(failing.clone())
        .transcripts(Arc::new(MemoryStore::new(10)))
        .build()
        .unwrap();
    let failed = events(ask(&server, None, json!({})).await).await;
    assert_eq!(failed.last().unwrap()["code"], "provider-unavailable");
    let body = json!({ "conversationId": failed[0]["conversationId"] });
    let retried = events(ask(&server, None, body).await).await;
    assert_eq!(retried[0]["conversationId"], failed[0]["conversationId"]);
    assert_eq!(retried.last().unwrap()["type"], "done");
    let sent = failing.requests();
    assert_eq!(
        sent[1].messages.len(),
        1,
        "the failed exchange is not part of the retry"
    );

    let server = with(Arc::new(Stalling::default()))
        .transcripts(Arc::new(MemoryStore::new(10)))
        .build()
        .unwrap();
    let mut body = ask(&server, None, json!({}))
        .await
        .into_body()
        .into_data_stream();
    let start: Json = serde_json::from_slice(&body.next().await.unwrap().unwrap()).unwrap();
    drop(body);
    let again = json!({ "conversationId": start["conversationId"] });
    let retried = events(ask(&server, None, again).await).await;
    assert_eq!(retried.last().unwrap()["type"], "done");
}

#[tokio::test]
async fn the_memory_store_drops_the_conversation_unused_longest() {
    let server = answering()
        .transcripts(Arc::new(MemoryStore::new(2)))
        .build()
        .unwrap();
    let start = async || {
        events(ask(&server, None, json!({})).await).await[0]["conversationId"]
            .as_str()
            .unwrap()
            .to_owned()
    };
    let mut ids = [start().await, start().await];
    ids.sort();
    let [used, idle] = ids;
    let resume = async |id: &str| ask(&server, None, json!({ "conversationId": id })).await;
    events(resume(&used).await).await;
    let newest = start().await;
    assert_eq!(resume(&idle).await.status(), 404);
    for id in [used, newest] {
        events(resume(&id).await).await;
    }
}

#[tokio::test]
async fn a_well_formed_history_over_the_bound_is_conversation_full() {
    let limits = Limits {
        max_messages: 4,
        ..Limits::default()
    };
    let small = answering().limits(limits).build().unwrap();
    let full = ask(&small, None, json!({ "history": exchanges(6) })).await;
    assert_eq!(full.status(), 400);
    assert_eq!(json_of(full).await, json!({ "error": "conversation-full" }));
    let mut malformed = exchanges(5);
    malformed.push(json!({ "role": "system", "parts": [] }));
    let refused = ask(&small, None, json!({ "history": malformed })).await;
    assert_eq!(json_of(refused).await, json!({ "error": "request" }));

    // Nine earlier turns of the default six rounds: a question, five tool exchanges, an answer.
    let mut history = Vec::new();
    for turn in 0..9 {
        history.push(json!({ "role": "user", "parts": [{ "type": "text", "text": "q" }] }));
        for call in 0..5 {
            let id = format!("c{turn}-{call}");
            history.push(json!({ "role": "assistant", "parts": [{ "type": "tool-call", "id": id, "name": "echo", "input": {} }] }));
            history.push(json!({ "role": "tool", "parts": [{ "type": "tool-result", "id": id, "name": "echo", "output": "ok" }] }));
        }
        history.push(json!({ "role": "assistant", "parts": [{ "type": "text", "text": "a" }] }));
    }
    let done = events(
        ask(
            &answering().build().unwrap(),
            None,
            json!({ "history": history }),
        )
        .await,
    )
    .await;
    assert_eq!(done.last().unwrap()["type"], "done");
    assert_eq!(done.last().unwrap()["turnsLeft"], 0);
}

#[tokio::test]
async fn turns_left_never_promises_a_turn_the_message_bound_would_refuse() {
    let limits = Limits {
        max_messages: 6,
        max_rounds: 2,
        ..Limits::default()
    };
    let server = answering().limits(limits).build().unwrap();
    // Two more turns of up to four messages fit; a full history is still accepted once.
    for (sent, left) in [(0, 2), (4, 1), (6, 0)] {
        let events = events(ask(&server, None, json!({ "history": exchanges(sent) })).await).await;
        assert_eq!(
            events.last().unwrap()["turnsLeft"],
            left,
            "after {sent} messages"
        );
    }
}

#[tokio::test]
async fn a_cut_reply_is_done_when_it_is_text_and_too_long_otherwise() {
    let text = json!({ "type": "text-delta", "text": "Here:" });
    let call = json!({ "type": "tool-call", "id": "c1", "name": "echo", "input": "{\"a\": " });
    for (said, stop, end) in [
        (vec![text.clone()], "max-tokens", json!("max-tokens")),
        (vec![text.clone(), call], "max-tokens", json!("too-long")),
        (vec![], "max-tokens", json!("too-long")),
        (vec![text], "other", json!("other")),
        (vec![], "other", json!("provider-stream")),
    ] {
        let mut round = said.clone();
        round.push(json!({ "type": "stop", "reason": stop }));
        let connector = scripted(vec![round, answer()]);
        let server = with(connector.clone())
            .tool(tool("echo", |_| Ok(json!("ran"))))
            .build()
            .unwrap();
        let sent = events(ask(&server, None, json!({})).await).await;
        let last = sent.last().unwrap();
        let key = if last["type"] == "done" {
            "stopReason"
        } else {
            "code"
        };
        assert_eq!(last[key], end, "{said:?} then {stop}");
        assert_eq!(connector.requests().len(), 1, "never written again");
    }
}

#[tokio::test(start_paused = true)]
async fn a_turn_that_times_out_or_is_stopped_reports_what_it_spent() {
    let host = TestHost::default();
    let reports = host.reports.clone();
    let limits = Limits {
        timeout: Duration::from_secs(10),
        ..Limits::default()
    };
    let server = hosted(host, Arc::new(Unfinished))
        .limits(limits)
        .build()
        .unwrap();
    let sent = events(ask(&server, None, json!({})).await).await;
    assert_eq!(
        *sent.last().unwrap(),
        json!({ "type": "error", "code": "timeout" })
    );
    let mut body = ask(&server, None, json!({}))
        .await
        .into_body()
        .into_data_stream();
    for _ in 0..2 {
        body.next().await.unwrap().unwrap();
    }
    drop(body);
    while reports.lock().unwrap().len() < 2 {
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    let spent = Usage {
        input: 500,
        output: 1,
        estimated: Some(true),
        ..Usage::default()
    };
    let reports = reports.lock().unwrap();
    for (report, code) in reports.iter().zip([ErrorCode::Timeout, ErrorCode::Aborted]) {
        assert_eq!(report.usage, spent);
        assert_eq!((report.rounds, report.error_code), (1, Some(code)));
    }
}

fn big(_: ToolContext) -> Result<Json, ToolError> {
    Ok(json!("x".repeat(120_000)))
}

#[tokio::test]
async fn a_done_event_that_would_not_fit_one_line_ends_the_turn_with_too_large() {
    let script = || scripted(vec![asks(&["big"; 6]), answer()]);
    let store = Arc::new(MemoryStore::new(10));
    let server = with(script())
        .tool(tool("big", big))
        .store(store)
        .build()
        .unwrap();
    let body = json!({ "conversationId": "conversation-1" });
    let sent = events(ask(&server, None, body).await).await;
    assert_eq!(
        *sent.last().unwrap(),
        json!({ "type": "error", "code": "too-large" })
    );
    let stored = json_of(send(&server, "GET", "/history/conversation-1", &[], None).await).await;
    assert_eq!(stored[0]["outcome"], "error");
    assert_eq!(stored[0]["errorCode"], "too-large");

    let stateful = with(script())
        .tool(tool("big", big))
        .transcripts(Arc::new(MemoryStore::new(10)))
        .build()
        .unwrap();
    let sent = events(ask(&stateful, None, json!({})).await).await;
    assert_eq!(
        sent.last().unwrap()["type"],
        "done",
        "a stateful done carries no history"
    );
}

#[tokio::test]
async fn turns_left_is_0_once_the_history_no_longer_fits_in_another_question() {
    for (results, left, next) in [
        (2, 9, StatusCode::OK),
        (3, 0, StatusCode::PAYLOAD_TOO_LARGE),
    ] {
        let script = || scripted(vec![asks(&vec!["big"; results]), answer(), answer()]);
        let server = with(script()).tool(tool("big", big)).build().unwrap();
        let sent = events(ask(&server, None, json!({})).await).await;
        let done = sent.last().unwrap();
        assert_eq!(done["turnsLeft"], json!(left), "{results} results");
        let again = ask(&server, None, json!({ "history": done["history"] })).await;
        assert_eq!(again.status(), next, "{results} results");

        let stateful = with(script())
            .tool(tool("big", big))
            .transcripts(Arc::new(MemoryStore::new(10)))
            .build()
            .unwrap();
        let sent = events(ask(&stateful, None, json!({})).await).await;
        assert_eq!(
            sent.last().unwrap()["turnsLeft"],
            json!(9),
            "the server keeps the history"
        );
    }
}

#[tokio::test]
async fn turns_left_counts_what_the_caller_sends_with_each_question() {
    // The size of the next question, the turns left and the answer to that question.
    async fn after(reply: usize, extra: &Json) -> (usize, u64, StatusCode) {
        let said = vec![
            json!({ "type": "text-delta", "text": "x".repeat(reply) }),
            json!({ "type": "stop", "reason": "end" }),
        ];
        let limits = Limits {
            max_body_bytes: 1024,
            max_context_bytes: 256,
            ..Limits::default()
        };
        let server = with(scripted(vec![said, answer()]))
            .limits(limits)
            .build()
            .unwrap();
        let sent = events(ask(&server, None, extra.clone()).await).await;
        let done = sent.last().unwrap();
        let mut next = extra.clone();
        next["history"] = done["history"].clone();
        let size = chat(next.clone()).to_string().len();
        let again = ask(&server, None, next).await;
        (size, done["turnsLeft"].as_u64().unwrap(), again.status())
    }
    for (key, value) in [("locale", "en"), ("provider", "fake")] {
        let mut extra = json!({ "prompt": "?", "conversationId": "conversation-1" });
        extra[key] = json!(value);
        let (size, _, _) = after(1, &extra).await;
        let room = 1024 - size + 1;
        let (size, left, status) = after(room, &extra).await;
        assert_eq!((size, status), (1024, StatusCode::OK), "{extra}");
        assert!(left > 0, "{extra}");
        let refused = (1025, 0, StatusCode::PAYLOAD_TOO_LARGE);
        assert_eq!(after(room + 1, &extra).await, refused, "{extra}");
    }
}

/// The outputs of the last tool message the model received.
fn outputs(connector: &ScriptedConnector) -> Vec<Json> {
    let requests = connector.requests();
    let last = requests.last().unwrap().messages.last().unwrap();
    last.parts
        .iter()
        .map(|part| match part {
            Part::ToolResult { output, .. } => output.clone(),
            other => panic!("not a tool result: {other:?}"),
        })
        .collect()
}

#[tokio::test]
async fn a_tool_output_over_the_bound_becomes_an_error_result() {
    let connector = scripted(vec![asks(&["huge", "big"]), answer()]);
    let server = with(connector.clone())
        .tool(tool("huge", |_| Ok(json!("x".repeat(131_072)))))
        .tool(tool("big", big))
        .build()
        .unwrap();
    let sent = events(ask(&server, None, json!({})).await).await;
    assert_eq!(sent.last().unwrap()["type"], "done");
    let refused = "tool output is over 131072 bytes; ask for less data";
    assert_eq!(
        outputs(&connector),
        [json!(refused), json!("x".repeat(120_000))]
    );
}

#[tokio::test(start_paused = true)]
async fn a_silent_turn_writes_an_empty_line_every_15_seconds() {
    let server = with(Arc::new(Stalling::default())).build().unwrap();
    let mut body = ask(&server, None, json!({}))
        .await
        .into_body()
        .into_data_stream();
    let start = body.next().await.unwrap().unwrap();
    assert!(start.starts_with(b"{\"type\":\"start\""));
    for _ in 0..2 {
        let silent = tokio::time::Instant::now();
        assert_eq!(body.next().await.unwrap().unwrap().as_ref(), b"\n");
        assert_eq!(silent.elapsed(), Duration::from_secs(15));
    }
}

#[tokio::test]
async fn provider_blocks_are_accepted_in_assistant_messages_only() {
    let block = json!({ "type": "provider", "provider": "fake", "block": { "type": "document" } });
    let server = answering().build().unwrap();
    for (role, status) in [("user", 400), ("tool", 400), ("assistant", 200)] {
        let history = json!({ "history": [{ "role": role, "parts": [block] }] });
        assert_eq!(ask(&server, None, history).await.status(), status, "{role}");
    }
}

fn unreachable_database(_: ToolContext) -> Result<Json, ToolError> {
    Err(ToolError::Failed(
        "connect db.internal:5432 refused".to_owned(),
    ))
}

#[tokio::test]
async fn an_unexpected_tool_error_reaches_the_host_and_nobody_else() {
    let connector = scripted(vec![asks(&["broken", "picky"]), answer()]);
    let host = TestHost::default();
    let tool_errors = host.tool_errors.clone();
    let server = hosted(host, connector.clone())
        .tool(tool("broken", unreachable_database))
        .tool(tool("picky", |_| {
            Err(ToolError::Guided("Pick a city first.".to_owned()))
        }))
        .build()
        .unwrap();
    let sent = events(ask(&server, None, json!({})).await).await;
    assert_eq!(sent.last().unwrap()["type"], "done");
    assert!(!json!(sent).to_string().contains("db.internal"));
    assert_eq!(outputs(&connector), ["tool failed", "Pick a city first."]);
    let body = json!({ "name": "broken", "input": {} });
    let direct = json_of(send(&server, "POST", "/tools", &[], Some(body)).await).await;
    assert_eq!(direct, json!({ "output": "tool failed", "isError": true }));
    let reported = (
        "broken".to_owned(),
        "connect db.internal:5432 refused".to_owned(),
    );
    assert_eq!(*tool_errors.lock().unwrap(), [reported.clone(), reported]);
}

#[tokio::test]
async fn tools_receive_the_owner_but_not_on_a_public_route() {
    let whoami = || tool("whoami", |ctx| Ok(json!(ctx.owner)));
    let connector = scripted(vec![asks(&["whoami"]), answer()]);
    let server = with(connector.clone()).tool(whoami()).build().unwrap();
    events(ask(&server, Some("ada"), json!({})).await).await;
    assert_eq!(outputs(&connector), ["ada"]);
    let open = answering().tool(whoami()).tools_access(Access::Public);
    let user = named(Some("ada"));
    for (server, owner) in [(server, json!("ada")), (open.build().unwrap(), Json::Null)] {
        let body = json!({ "name": "whoami", "input": {} });
        let answer = json_of(send(&server, "POST", "/tools", &user, Some(body)).await).await;
        assert_eq!(answer, json!({ "output": owner }));
    }
}

#[tokio::test]
async fn a_panic_during_a_turn_ends_the_stream_with_an_error_event() {
    let server = with(scripted(vec![asks(&["broken"])]))
        .tool(tool("broken", |_| panic!("a bug in this tool")))
        .build()
        .unwrap();
    let sent = events(ask(&server, None, json!({})).await).await;
    assert_eq!(sent[0]["type"], "start");
    assert_eq!(
        *sent.last().unwrap(),
        json!({ "type": "error", "code": "failed" })
    );
}

/// Lists one model named after the listings so far, once `together` callers wait, or fails.
#[derive(Debug)]
struct Listing {
    together: Arc<tokio::sync::Barrier>,
    listings: AtomicUsize,
    broken: AtomicBool,
}

impl Listing {
    fn new(together: Arc<tokio::sync::Barrier>) -> Arc<Self> {
        Arc::new(Self {
            together,
            listings: AtomicUsize::new(0),
            broken: AtomicBool::new(false),
        })
    }
}

impl Connector for Listing {
    fn provider(&self) -> &str {
        "listing"
    }
    fn stream(&self, _request: ModelRequest) -> EventStream {
        futures::stream::empty().boxed()
    }
    fn list_models(&self) -> Option<BoxFuture<'_, Result<Vec<ModelInfo>, ProviderError>>> {
        Some(Box::pin(async {
            self.together.wait().await;
            let count = self.listings.fetch_add(1, Ordering::SeqCst) + 1;
            if self.broken.load(Ordering::SeqCst) {
                return Err(ProviderError::new(ErrorCode::ProviderUnavailable));
            }
            Ok(vec![ModelInfo::new(format!("model-{count}"), "Listed")])
        }))
    }
}

#[tokio::test(start_paused = true)]
async fn config_lists_the_providers_side_by_side() {
    let together = Arc::new(tokio::sync::Barrier::new(3));
    let mut builder = LiveServer::builder(TestHost::default());
    for id in ["one", "two", "three"] {
        builder = builder.provider(ProviderConfig::new(id, Listing::new(together.clone())));
    }
    let response = send(&builder.build().unwrap(), "GET", "/config", &[], None).await;
    assert_eq!(response.status(), 200);
    let config = json_of(response).await;
    let ids: Vec<&Json> = config["providers"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| &p["id"])
        .collect();
    assert_eq!(ids, ["one", "two", "three"], "in their configured order");
}

#[tokio::test(start_paused = true)]
async fn a_failed_refresh_keeps_the_last_model_list_and_is_tried_again_a_minute_later() {
    let connector = Listing::new(Arc::new(tokio::sync::Barrier::new(1)));
    let provider = ProviderConfig::new("listing", connector.clone());
    let server = LiveServer::builder(TestHost::default())
        .provider(provider)
        .build()
        .unwrap();
    let model = async || {
        let config = json_of(send(&server, "GET", "/config", &[], None).await).await;
        config["providers"][0]["models"][0]["id"].clone()
    };
    assert_eq!(model().await, "model-1");
    connector.broken.store(true, Ordering::SeqCst);
    for wait in [600, 30] {
        tokio::time::advance(Duration::from_secs(wait)).await;
        assert_eq!(model().await, "model-1");
    }
    assert_eq!(
        connector.listings.load(Ordering::SeqCst),
        2,
        "no retry storm"
    );
    connector.broken.store(false, Ordering::SeqCst);
    tokio::time::advance(Duration::from_secs(30)).await;
    assert_eq!(model().await, "model-3");
}

#[derive(Debug)]
struct SlowTool {
    delay: Duration,
}

impl Tool for SlowTool {
    fn name(&self) -> &str {
        "slow"
    }
    fn description(&self) -> &str {
        "Sleeps past the tool timeout."
    }
    fn input_schema(&self) -> &Json {
        static SCHEMA: std::sync::LazyLock<Json> =
            std::sync::LazyLock::new(|| json!({ "type": "object" }));
        &SCHEMA
    }
    fn run<'a>(
        &'a self,
        _input: Json,
        _ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>> {
        let delay = self.delay;
        Box::pin(async move {
            tokio::time::sleep(delay).await;
            Ok(ToolOutput::text("late"))
        })
    }
}

#[tokio::test]
async fn direct_tool_timeout_returns_504_timeout_and_bounds_output() {
    let limits = Limits {
        tool_timeout: Duration::from_millis(25),
        max_tool_output_bytes: 1024,
        ..Limits::default()
    };
    let host = TestHost::default();
    let tool_errors = host.tool_errors.clone();
    let server = hosted(host, Arc::new(ScriptedConnector::repeating("fake", "ok")))
        .limits(limits)
        .tool(Arc::new(SlowTool {
            delay: Duration::from_millis(200),
        }))
        .tool(tool("huge", |_| Ok(json!("x".repeat(2048)))))
        .build()
        .unwrap();
    let timed_out = send(
        &server,
        "POST",
        "/tools",
        &[],
        Some(json!({ "name": "slow", "input": {} })),
    )
    .await;
    assert_eq!(timed_out.status(), 504);
    assert_eq!(json_of(timed_out).await, json!({ "error": "timeout" }));
    assert!(tool_errors.lock().unwrap().is_empty());

    let oversized = send(
        &server,
        "POST",
        "/tools",
        &[],
        Some(json!({ "name": "huge", "input": {} })),
    )
    .await;
    assert_eq!(oversized.status(), 200);
    let body = json_of(oversized).await;
    assert_eq!(body["isError"], true);
    assert!(body["output"].as_str().unwrap().contains("1024"));
}

#[tokio::test]
async fn non_bmp_reply_and_overlong_dashboard_title_stay_within_protocol_bounds() {
    let reply_text = format!("{}{}", "a".repeat(65_535), "😀");
    let connector = scripted(vec![vec![
        json!({ "type": "text-delta", "text": reply_text }),
        json!({ "type": "stop", "reason": "end" }),
    ]]);
    let store = Arc::new(MemoryStore::new(10));
    let server = with(connector).store(store).build().unwrap();
    let sent = events(
        ask(
            &server,
            None,
            json!({ "conversationId": "conversation-emoji" }),
        )
        .await,
    )
    .await;
    let done = sent.last().unwrap();
    assert_eq!(done["type"], "done");
    assert_eq!(done["saved"], true);
    let stored = send(&server, "GET", "/history/conversation-emoji", &[], None).await;
    let stored = json_of(stored).await;
    assert_eq!(stored[0]["reply"].as_str().unwrap().len(), 65_535);
    assert_eq!(stored[0]["truncated"], true);

    // A render_dashboard call with a >120-char title must be rejected during validation
    // rather than emitting an overlong dashboard-candidate.
    let overlong_title = "x".repeat(250);
    let board = json!({ "id": "board", "type": "board", "children": [] });
    let bad_call = vec![
        json!({
            "type": "tool-call",
            "id": "c1",
            "name": "render_dashboard",
            "input": { "title": overlong_title, "board": board }
        }),
        json!({ "type": "stop", "reason": "tool-use" }),
    ];
    let connector = scripted(vec![bad_call, answer()]);
    let server = with(connector).build().unwrap();
    let sent = events(ask(&server, None, json!({})).await).await;
    assert!(
        !sent.iter().any(|e| e["type"] == "dashboard-candidate"),
        "overlong title must not emit dashboard-candidate"
    );
    let tool_end = sent
        .iter()
        .find(|e| e["type"] == "tool" && e["state"] == "error")
        .expect("validation error closed the call");
    assert_eq!(tool_end["id"], "c1");
}

#[tokio::test]
async fn oversized_wire_events_do_not_drop_or_stall_stream() {
    let huge_board = json!({
        "id": "board",
        "type": "board",
        "children": [{ "id": "n1", "type": "text", "props": { "text": "x".repeat(600_000) } }]
    });
    let big_text = "b".repeat(600_000);
    let connector = scripted(vec![
        vec![
            json!({
                "type": "tool-call",
                "id": "c-big",
                "name": "render_dashboard",
                "input": { "title": "Huge", "board": huge_board }
            }),
            json!({ "type": "stop", "reason": "tool-use" }),
        ],
        vec![
            json!({ "type": "text-delta", "text": big_text }),
            json!({ "type": "stop", "reason": "end" }),
        ],
    ]);
    let limits = Limits {
        tool_timeout: Duration::from_secs(10),
        ..Limits::default()
    };
    let server = with(connector).limits(limits).build().unwrap();
    let start = std::time::Instant::now();
    let sent = events(ask(&server, None, json!({})).await).await;
    assert!(
        start.elapsed() < Duration::from_secs(2),
        "oversized dashboard candidate must reject immediately, not wait tool_timeout"
    );
    assert!(
        !sent.iter().any(|e| e["type"] == "dashboard-candidate"),
        "oversized dashboard candidate must not be emitted"
    );
    let running = sent
        .iter()
        .find(|e| e["type"] == "tool" && e["id"] == "c-big" && e["state"] == "running");
    let ended = sent
        .iter()
        .find(|e| e["type"] == "tool" && e["id"] == "c-big" && e["state"] == "error");
    assert!(running.is_some(), "tool running event must not be dropped");
    assert!(ended.is_some(), "tool error event must not be dropped");
    let joined_text: String = sent
        .iter()
        .filter(|e| e["type"] == "text")
        .filter_map(|e| e["text"].as_str())
        .collect();
    assert_eq!(joined_text.len(), 600_000);
}

#[tokio::test]
async fn file_store_skips_corrupt_files_in_list_and_blocks_mixed_modes_atomically() {
    let dir = scratch();
    let store = Arc::new(FileStore::open(&dir, 10).unwrap());
    let server = answering()
        .store(store.clone())
        .history_append(Access::Public)
        .build()
        .unwrap();
    events(
        ask(
            &server,
            Some("ada"),
            json!({ "conversationId": "conversation-ada" }),
        )
        .await,
    )
    .await;
    // Drop a malformed JSON file with a valid conversation id in the shared directory.
    std::fs::write(dir.join("corrupt0001.json"), b"{not valid json").unwrap();
    // Other users' history listings still succeed.
    assert_eq!(listed(&server, Some("ada")).await, ["conversation-ada"]);

    // Atomic single-mode enforcement on both FileStore and MemoryStore:
    for s in stores(10) {
        let mut byok: lyra_live_server::HistoryRecord =
            serde_json::from_value(record("conversation-mix", "2026-12-01T10:00:00.000Z")).unwrap();
        s.append(&byok, Some("ada")).unwrap();
        byok.id = "record-0002".to_owned();
        byok.mode = lyra_live_server::Mode::Hosted;
        assert_eq!(
            s.append(&byok, Some("ada")),
            Err(lyra_live_server::StoreError::Conflict)
        );
    }
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn a_refused_turn_does_not_move_its_conversation_in_the_list() {
    let memory = Arc::new(MemoryStore::new(10));
    let server = answering()
        .store(memory.clone())
        .transcripts(memory)
        .build()
        .unwrap();
    for _ in 0..2 {
        events(ask(&server, None, json!({})).await).await;
    }
    let before = listed(&server, None).await;
    let body = json!({ "conversationId": before[1], "model": "unknown" });
    assert_eq!(ask(&server, None, body).await.status(), 400);
    assert_eq!(listed(&server, None).await, before);
}

#[tokio::test]
async fn reasoning_reaches_the_page_only_when_asked_for_and_is_kept_nowhere() {
    let thinking = |text: String| json!({ "type": "reasoning-delta", "text": text });
    let script = || {
        let mut first = vec![thinking("Look it up\n".to_owned()), thinking(String::new())];
        first.extend(asks(&["missing"]));
        // The turn's bound cuts this one, and nothing follows it.
        let mut second = vec![thinking("x".repeat(40_000)), thinking("y".to_owned())];
        second.extend(answer());
        scripted(vec![first, second])
    };
    for reasoning in [Reasoning::Off, Reasoning::Titles, Reasoning::Summary] {
        let connector = script();
        let store = Arc::new(MemoryStore::new(10));
        let server = with(connector.clone())
            .store(store)
            .reasoning(reasoning)
            .build()
            .unwrap();
        let sent =
            events(ask(&server, None, json!({ "conversationId": "conversation-1" })).await).await;
        let shown: Vec<&str> = sent
            .iter()
            .filter(|event| event["type"] == "reasoning")
            .map(|event| event["text"].as_str().unwrap())
            .collect();
        let rest = "x".repeat(32_768 - 11);
        let expected = match reasoning {
            Reasoning::Off => vec![],
            _ => vec!["Look it up\n", rest.as_str()],
        };
        assert_eq!(shown, expected);
        assert!(
            connector
                .requests()
                .iter()
                .all(|request| request.reasoning == reasoning)
        );
        let done = sent.last().unwrap();
        assert_eq!(done["type"], "done");
        let stored =
            json_of(send(&server, "GET", "/history/conversation-1", &[], None).await).await;
        for kept in [done.to_string(), stored.to_string()] {
            assert!(kept.contains("ok") && !kept.contains("Look it up") && !kept.contains("xxx"));
        }
    }
}
