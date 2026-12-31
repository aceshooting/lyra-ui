//! What a request may not do and what a failure may say: rate limits, body and turn bounds,
//! malformed requests, stopping a running tool, and stores that fail.

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::body::{Body, Bytes};
use axum::http::Request;
use axum::response::Response;
use futures::StreamExt;
use lyra_live_server::{
    AnthropicConnector, AuthVerdict, BoxFuture, ChatBody, Connector, ConversationStore, Effort,
    ErrorCode, HistoryRecord, HistorySummary, Host, Json, Limits, ListQuery, LiveServer,
    LiveServerBuilder, ModelInfo, OpenAiPreset, OwnerScope, ProviderConfig, RateGrant,
    RateLimitKind, RateVerdict, RequestInfo, ScriptedConnector, StoreError, Tool, ToolContext,
    ToolError, ToolOutput, Transcript, TranscriptStore, TurnReport,
};
use serde_json::json;
use tokio_util::sync::CancellationToken;

#[derive(Default)]
struct Shared {
    /// Every rate-limited action asked about.
    asked: Mutex<Vec<RateLimitKind>>,
    released: AtomicUsize,
    reports: Mutex<Vec<TurnReport>>,
}

/// Admits everybody, and refuses rate-limited actions with `refuse` when it is set.
#[derive(Default)]
struct LimitHost {
    shared: Arc<Shared>,
    refuse: Option<Option<Duration>>,
    context: Option<String>,
}

impl Host for LimitHost {
    fn authorize(&self, _request: &RequestInfo) -> AuthVerdict {
        AuthVerdict::Allow
    }
    fn rate_limit(&self, _request: &RequestInfo, kind: RateLimitKind) -> RateVerdict {
        self.shared.asked.lock().unwrap().push(kind);
        if let Some(retry_after) = self.refuse {
            return RateVerdict::Refuse { retry_after };
        }
        let shared = Arc::clone(&self.shared);
        RateVerdict::Allow(RateGrant::new(None, move || {
            shared.released.fetch_add(1, Ordering::SeqCst);
        }))
    }
    fn context(&self, _request: &RequestInfo, _body: &ChatBody) -> Option<String> {
        self.context.clone()
    }
    fn on_turn(&self, report: &TurnReport) {
        self.shared.reports.lock().unwrap().push(report.clone());
    }
}

/// Counts its runs and keeps the cancellation token of the last; with `waits` it never ends.
#[derive(Debug, Default)]
struct Probe {
    waits: bool,
    runs: AtomicUsize,
    cancel: Mutex<CancellationToken>,
}

impl Tool for Probe {
    fn name(&self) -> &str {
        "probe"
    }
    fn description(&self) -> &str {
        "A test tool."
    }
    fn input_schema(&self) -> &Json {
        static SCHEMA: std::sync::LazyLock<Json> =
            std::sync::LazyLock::new(|| json!({ "type": "object" }));
        &SCHEMA
    }
    fn run<'a>(
        &'a self,
        _input: Json,
        ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>> {
        *self.cancel.lock().unwrap() = ctx.cancel;
        self.runs.fetch_add(1, Ordering::SeqCst);
        if self.waits {
            return Box::pin(std::future::pending());
        }
        Box::pin(async { Ok(ToolOutput::text("ran")) })
    }
}

/// A store and transcript store whose every call fails, by an error or by a panic.
#[derive(Debug)]
struct Broken {
    panics: bool,
    /// Whether a new conversation can still be started.
    saves_empty: bool,
}

impl Broken {
    fn fail<T>(&self) -> Result<T, StoreError> {
        assert!(!self.panics, "SECRET-STORE-DETAIL");
        Err(StoreError::Failed)
    }
}

impl ConversationStore for Broken {
    fn append(&self, _record: &HistoryRecord, _owner: Option<&str>) -> Result<(), StoreError> {
        self.fail()
    }
    fn list(&self, _: ListQuery, _: OwnerScope<'_>) -> Result<Vec<HistorySummary>, StoreError> {
        self.fail()
    }
    fn read(&self, _id: &str, _: OwnerScope<'_>) -> Result<Vec<HistoryRecord>, StoreError> {
        self.fail()
    }
    fn delete(&self, _id: &str, _: OwnerScope<'_>) -> Result<(), StoreError> {
        self.fail()
    }
}

impl TranscriptStore for Broken {
    fn load(&self, _id: &str, _owner: Option<&str>) -> Result<Option<Transcript>, StoreError> {
        self.fail()
    }
    fn save(&self, _id: &str, saved: Transcript, _owner: Option<&str>) -> Result<(), StoreError> {
        if self.saves_empty && saved.history.is_empty() {
            return Ok(());
        }
        self.fail()
    }
    fn exists(&self, _id: &str) -> Result<bool, StoreError> {
        self.fail()
    }
}

fn scripted(rounds: Vec<Vec<Json>>) -> Arc<ScriptedConnector> {
    Arc::new(ScriptedConnector::new("fake", rounds))
}

fn server(host: LimitHost, connector: Arc<ScriptedConnector>) -> LiveServerBuilder<LimitHost> {
    let mut model = ModelInfo::new("model-a", "A");
    model.efforts = vec![Effort::Low];
    LiveServer::builder(host)
        .base_path("/live")
        .provider(ProviderConfig::new("fake", connector).models(vec![model]))
}

fn request(method: &str, path: &str, body: impl Into<Body>) -> Request<Body> {
    Request::builder()
        .method(method)
        .uri(path)
        .header("content-type", "application/json")
        .header("x-lyra-live", "1")
        .body(body.into())
        .unwrap()
}

async fn post(server: &LiveServer, path: &str, body: &Json) -> Response {
    server
        .handle(request("POST", path, body.to_string()), None)
        .await
}

async fn text_of(response: Response) -> String {
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    String::from_utf8(bytes.to_vec()).unwrap()
}

/// The status and the whole body, which for a refusal is only its code.
async fn refusal(response: Response) -> (u16, Json) {
    let status = response.status().as_u16();
    let body = text_of(response).await;
    (status, serde_json::from_str(&body).unwrap_or(json!(body)))
}

fn refused(status: u16, code: &str) -> (u16, Json) {
    (status, json!({ "error": code }))
}

async fn events(server: &LiveServer, body: &Json) -> Vec<Json> {
    let response = post(server, "/live/chat", body).await;
    assert_eq!(response.status(), 200);
    text_of(response)
        .await
        .lines()
        .filter(|line| !line.is_empty())
        .map(|line| serde_json::from_str(line).unwrap())
        .collect()
}

fn hello() -> Json {
    json!({ "model": "model-a", "prompt": "hi" })
}

fn stop(reason: &str) -> Json {
    json!({ "type": "stop", "reason": reason })
}

fn call(id: &str, name: &str, input: Json) -> Json {
    json!({ "type": "tool-call", "id": id, "name": name, "input": input })
}

fn answer() -> Vec<Json> {
    vec![json!({ "type": "text-delta", "text": "ok" }), stop("end")]
}

#[tokio::test]
async fn a_refused_rate_limit_is_429_and_reaches_no_model_or_tool() {
    let delay = Duration::from_millis(1500);
    for (retry_after, header) in [(Some(delay), Some("2")), (None, None)] {
        let host = LimitHost {
            refuse: Some(retry_after),
            ..LimitHost::default()
        };
        let shared = Arc::clone(&host.shared);
        let connector = scripted(vec![answer()]);
        let probe = Arc::new(Probe::default());
        let store = Arc::new(lyra_live_server::MemoryStore::new(2));
        let server = server(host, connector.clone())
            .tool(probe.clone())
            .shared_history(true)
            .store(store)
            .build()
            .unwrap();
        // A malformed question does not count as a turn: the limiter is not even asked.
        let malformed = post(&server, "/live/chat", &json!({ "model": "model-a" })).await;
        assert_eq!(refusal(malformed).await, refused(400, "request"));
        assert!(shared.asked.lock().unwrap().is_empty());
        for (path, body) in [
            ("/live/chat", hello()),
            ("/live/tools", json!({ "name": "probe", "input": {} })),
            ("/live/history", json!({})),
        ] {
            let response = post(&server, path, &body).await;
            let sent = response.headers().get("retry-after");
            assert_eq!(sent.map(|v| v.to_str().unwrap()), header, "{path}");
            assert_eq!(refusal(response).await, refused(429, "rate-limited"));
        }
        assert_eq!(
            *shared.asked.lock().unwrap(),
            [
                RateLimitKind::Chat,
                RateLimitKind::Tool,
                RateLimitKind::HistoryAppend
            ]
        );
        assert_eq!(connector.requests().len(), 0);
        assert_eq!(probe.runs.load(Ordering::SeqCst), 0);
    }
}

#[tokio::test]
async fn a_body_over_the_limit_is_413_declared_or_streamed_and_a_broken_one_400() {
    let limits = Limits {
        max_body_bytes: 1024,
        ..Limits::default()
    };
    let connector = scripted(vec![answer()]);
    let server = server(LimitHost::default(), connector.clone())
        .limits(limits)
        .build()
        .unwrap();
    let mut declared = request("POST", "/live/chat", hello().to_string());
    let length = "1025".parse().unwrap();
    declared.headers_mut().insert("content-length", length);
    let pieces = (0..3).map(|_| Ok::<_, std::io::Error>(Bytes::from(vec![b' '; 600])));
    let streamed = Body::from_stream(futures::stream::iter(pieces));
    let reset = std::io::Error::other("SECRET-DETAIL");
    let broken = Body::from_stream(futures::stream::iter([Ok(Bytes::from("{")), Err(reset)]));
    for (request, expected) in [
        (declared, refused(413, "too-large")),
        (
            request("POST", "/live/chat", streamed),
            refused(413, "too-large"),
        ),
        (
            request("POST", "/live/chat", broken),
            refused(400, "request"),
        ),
    ] {
        assert_eq!(refusal(server.handle(request, None).await).await, expected);
    }
    assert_eq!(connector.requests().len(), 0);
}

#[tokio::test]
async fn malformed_requests_are_400_before_any_model_call() {
    let connector = scripted(vec![answer()]);
    let store = Arc::new(lyra_live_server::MemoryStore::new(2));
    let server = server(LimitHost::default(), connector.clone())
        .shared_history(true)
        .store(store)
        .build()
        .unwrap();
    let part = |part: Json| json!([{ "role": "user", "parts": [part] }]);
    for (key, value) in [
        ("conversationId", json!("../../etc/passwd")),
        ("conversationId", json!(7)),
        ("locale", json!(7)),
        ("effort", json!("extreme")),
        ("effort", json!("high")),
        ("history", json!({})),
        ("history", json!([{ "role": "system", "parts": [] }])),
        ("history", json!([{ "role": "user" }])),
        ("history", part(json!({ "type": "image" }))),
        (
            "history",
            part(
                json!({ "type": "tool-result", "id": "c", "name": "n", "output": 1, "isError": "no" }),
            ),
        ),
    ] {
        let mut body = hello();
        body[key] = value;
        let answered = refusal(post(&server, "/live/chat", &body).await).await;
        assert_eq!(answered, refused(400, "request"), "{body}");
    }
    for (path, body) in [
        ("/live/tools", json!({ "name": "probe" })),
        ("/live/dashboard-result", json!([])),
        ("/live/history", json!([])),
    ] {
        let answered = refusal(post(&server, path, &body).await).await;
        assert_eq!(answered, refused(400, "request"), "{path}");
    }
    for (path, status) in [
        ("/live/history?limit=0", 400),
        ("/live/history?limit=x", 400),
        ("/live/history?limit=99999999", 400),
        ("/live/history?offset=-1", 400),
        ("/live/history?mode=all", 400),
        ("/live/history?limit=1&offset=0&mode=hosted&other=1", 200),
        ("/live/history/..%2Fsecret", 400),
        ("/live/history/conversation-1/export/more", 404),
        ("/live", 404),
        ("/liveness/config", 404),
        ("/config", 404),
    ] {
        let response = server.handle(request("GET", path, ""), None).await;
        assert_eq!(response.status(), status, "{path}");
    }
    assert_eq!(connector.requests().len(), 0);
}

#[tokio::test]
async fn a_turn_ends_at_its_bounds_and_retries_the_network_once() {
    let asks = || vec![call("c1", "probe", json!({})), stop("tool-use")];
    let fails = |code: &str| vec![json!({ "type": "fail", "code": code })];
    let searched = json!({ "type": "usage", "usage": { "input": 1, "output": 1, "serverTools": { "web_search": 3 } } });
    let refusing = json!({ "type": "stop", "reason": "refusal", "category": "SECRET-CATEGORY" });
    for (rounds, end, calls) in [
        (vec![asks(), asks(), answer()], "too-many-rounds", 2),
        (vec![vec![searched, stop("end")]], "search-limit", 1),
        (vec![vec![refusing]], "refusal", 1),
        (vec![vec![stop("context-full")]], "context-full", 1),
        (
            vec![vec![json!({ "type": "text-delta", "text": "half" })]],
            "provider-stream",
            1,
        ),
        (vec![fails("network"), answer()], "done", 2),
        (
            vec![fails("network"), fails("network"), answer()],
            "network",
            2,
        ),
        (vec![fails("provider-auth"), answer()], "provider-auth", 1),
    ] {
        let host = LimitHost::default();
        let shared = Arc::clone(&host.shared);
        let connector = scripted(rounds);
        let limits = Limits {
            max_rounds: 2,
            max_server_tool_uses: 2,
            ..Limits::default()
        };
        let server = server(host, connector.clone())
            .tool(Arc::new(Probe::default()))
            .limits(limits)
            .build()
            .unwrap();
        let sent = events(&server, &hello()).await;
        let last = sent.last().unwrap();
        let expected = if end == "done" {
            json!("done")
        } else {
            last["code"].clone()
        };
        assert_eq!(last["type"], if end == "done" { "done" } else { "error" });
        assert_eq!(expected, end);
        assert_eq!(connector.requests().len(), calls, "{end}");
        assert!(!json!(sent).to_string().contains("SECRET"));
        let reports = shared.reports.lock().unwrap();
        let code = ErrorCode::parse(end);
        assert_eq!(reports[0].error_code, code);
        let category = (end == "refusal").then(|| "SECRET-CATEGORY".to_owned());
        assert_eq!(reports[0].refusal_category, category);
        assert_eq!(shared.released.load(Ordering::SeqCst), 1, "{end}");
    }
}

#[tokio::test]
async fn calls_over_the_cap_unknown_tools_and_broken_input_never_run() {
    let name = "n".repeat(500);
    let connector = scripted(vec![
        vec![
            call("c1", "probe", json!({})),
            call("c2", &name, json!({})),
            call("c3", "probe", json!("{\"a\": ")),
            call("c4", "probe", json!({})),
            stop("tool-use"),
        ],
        answer(),
    ]);
    let probe = Arc::new(Probe::default());
    let limits = Limits {
        max_tool_calls_per_round: 3,
        ..Limits::default()
    };
    let server = server(LimitHost::default(), connector)
        .tool(probe.clone())
        .limits(limits)
        .build()
        .unwrap();
    let mut ended: Vec<(String, String)> = events(&server, &hello())
        .await
        .iter()
        .filter(|e| e["type"] == "tool" && e["state"] != "running")
        .map(|e| {
            let text = |key: &str| e[key].as_str().unwrap_or("").to_owned();
            (text("id"), text("summary"))
        })
        .collect();
    ended.sort();
    let unknown = format!("unknown tool: {}", "n".repeat(64));
    let expected = [
        ("c1", ""),
        ("c2", unknown.as_str()),
        ("c3", "tool input is not valid JSON; send a JSON object"),
        ("c4", "too many tool calls"),
    ];
    assert_eq!(
        ended,
        expected.map(|(id, text)| (id.to_owned(), text.to_owned()))
    );
    assert_eq!(probe.runs.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn a_reader_that_leaves_ends_the_running_tool_and_frees_the_rate_limit_slot() {
    let host = LimitHost::default();
    let shared = Arc::clone(&host.shared);
    let connector = scripted(vec![
        vec![call("c1", "probe", json!({})), stop("tool-use")],
        answer(),
    ]);
    let probe = Arc::new(Probe {
        waits: true,
        ..Probe::default()
    });
    let server = server(host, connector.clone())
        .tool(probe.clone())
        .build()
        .unwrap();
    let mut body = post(&server, "/live/chat", &hello())
        .await
        .into_body()
        .into_data_stream();
    while probe.runs.load(Ordering::SeqCst) == 0 {
        body.next().await.unwrap().unwrap();
    }
    assert_eq!(shared.released.load(Ordering::SeqCst), 0);
    drop(body);
    tokio::time::timeout(Duration::from_secs(5), async {
        while shared.released.load(Ordering::SeqCst) == 0 {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    })
    .await
    .expect("the turn ends long before the 15 s tool timeout");
    assert!(probe.cancel.lock().unwrap().is_cancelled());
    assert_eq!(connector.requests().len(), 1, "no further model call");
    let reports = shared.reports.lock().unwrap();
    assert_eq!(reports[0].error_code, Some(ErrorCode::Aborted));
}

#[tokio::test]
async fn a_store_that_fails_or_panics_is_500_failed_without_its_reason() {
    let record = json!({
        "id": "record-0001", "conversationId": "conversation-1", "createdAt": "2026-12-18T10:00:00.000Z",
        "mode": "byok", "provider": "p", "model": "m", "prompt": "hi", "reply": "ok", "dashboards": [],
        "toolCalls": [], "usage": { "input": 1, "output": 1 }, "usageSource": "browser",
    });
    for panics in [false, true] {
        let store = Arc::new(Broken {
            panics,
            saves_empty: true,
        });
        let build = || {
            let connector = Arc::new(ScriptedConnector::repeating("fake", "ok"));
            server(LimitHost::default(), connector).shared_history(true)
        };
        let stateless = build().store(store.clone()).build().unwrap();
        for (method, path, body) in [
            ("GET", "/live/history", String::new()),
            ("GET", "/live/history/conversation-1", String::new()),
            ("GET", "/live/history/conversation-1/export", String::new()),
            ("DELETE", "/live/history/conversation-1", String::new()),
            ("POST", "/live/history", record.to_string()),
        ] {
            let response = stateless.handle(request(method, path, body), None).await;
            let answered = refusal(response).await;
            assert_eq!(answered, refused(500, "failed"), "{method} {path}");
        }
        // The answer was already given, so a record that is lost only says so.
        let sent = events(&stateless, &hello()).await;
        let last = sent.last().unwrap();
        assert_eq!(
            (&last["type"], &last["saved"]),
            (&json!("done"), &json!(false))
        );

        // Without its transcript the next turn would forget this one, so the turn fails.
        let stateful = build().transcripts(store).build().unwrap();
        let sent = events(&stateful, &hello()).await;
        let failed = json!({ "type": "error", "code": "failed" });
        assert_eq!(*sent.last().unwrap(), failed);
        let mut next = hello();
        next["conversationId"] = json!("conversation-1");
        let answered = refusal(post(&stateful, "/live/chat", &next).await).await;
        assert_eq!(answered, refused(500, "failed"));
    }
}

#[tokio::test]
async fn an_unlisted_provider_is_502_and_an_oversized_host_context_500() {
    let connector = scripted(vec![answer()]);
    let unlisted = LiveServer::builder(LimitHost::default())
        .provider(ProviderConfig::new("fake", connector.clone()))
        .build()
        .unwrap();
    let config = unlisted.handle(request("GET", "/config", ""), None).await;
    let unavailable = refused(502, "provider-unavailable");
    assert_eq!(refusal(config).await, unavailable);
    let chat = post(&unlisted, "/chat", &hello()).await;
    assert_eq!(refusal(chat).await, unavailable);

    let host = LimitHost {
        context: Some("x".repeat(2049)),
        ..LimitHost::default()
    };
    let server = server(host, connector.clone()).build().unwrap();
    let answered = refusal(post(&server, "/live/chat", &hello()).await).await;
    assert_eq!(answered, refused(500, "failed"));
    assert_eq!(connector.requests().len(), 0);
}

/// Answers one request with `reply` and closes; with `None` nobody listens at its address.
async fn upstream(reply: Option<&'static str>) -> String {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    if let Some(reply) = reply {
        tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut seen = Vec::new();
            // Both connectors send one JSON object, which ends the request.
            while !seen.ends_with(b"}") {
                assert_ne!(socket.read_buf(&mut seen).await.unwrap(), 0);
            }
            socket.write_all(reply.as_bytes()).await.unwrap();
        });
    }
    url
}

#[tokio::test]
async fn a_provider_that_fails_gives_only_a_code() {
    const KEY: &str = "sk-SECRET-KEY";
    for (reply, code) in [
        ("401 Unauthorized", "provider-auth"),
        ("403 Forbidden", "provider-auth"),
        ("429 Too Many Requests", "provider-rate-limit"),
        ("529 Overloaded", "provider-rate-limit"),
        ("503 Service Unavailable", "provider-unavailable"),
        ("400 Bad Request", "provider-rejected"),
        ("302 Found", "provider-rejected"),
        ("200 OK", "provider-stream"),
        ("", "network"),
    ] {
        let body = "SECRET-DETAIL of the provider";
        let answer = format!(
            "HTTP/1.1 {reply}\r\nlocation: http://127.0.0.1:1/\r\ncontent-type: text/event-stream\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
            body.len()
        );
        let answer: Option<&'static str> = (!reply.is_empty()).then(|| &*answer.leak());
        for anthropic in [true, false] {
            let url = upstream(answer).await;
            let connector: Arc<dyn Connector> = if anthropic {
                let connector = AnthropicConnector::new(KEY, "2023-06-01").unwrap();
                Arc::new(connector.base_url(&url).unwrap())
            } else {
                let key = Some(KEY.to_owned());
                Arc::new(OpenAiPreset::Custom.connector(key, Some(&url)).unwrap())
            };
            let server = LiveServer::builder(LimitHost::default())
                .base_path("/live")
                .provider(
                    ProviderConfig::new("p", connector)
                        .models(vec![ModelInfo::new("model-a", "A")]),
                )
                .build()
                .unwrap();
            let sent = json!(events(&server, &hello()).await);
            let last = sent.as_array().unwrap().last().unwrap();
            assert_eq!(*last, json!({ "type": "error", "code": code }), "{reply}");
            assert!(!sent.to_string().contains("SECRET"), "{sent}");
        }
    }
}

#[tokio::test]
async fn per_provider_max_tokens_overrides_limits_clamps_and_persists_across_retries() {
    use axum::Router;
    use axum::http::{HeaderMap, HeaderValue, StatusCode};
    use axum::response::IntoResponse;
    use axum::routing::post as axum_post;
    use lyra_live_server::RetryPolicy;

    let custom = scripted(vec![answer()]);
    let default = scripted(vec![answer()]);
    let zero_fallback = scripted(vec![answer()]);
    let capped = scripted(vec![answer()]);
    let mut direct_clamped =
        ProviderConfig::new("direct", capped.clone()).models(vec![ModelInfo::new("model-a", "A")]);
    direct_clamped.max_tokens = Some(100_000);

    let zero_cfg = ProviderConfig::new("zero", zero_fallback.clone())
        .models(vec![ModelInfo::new("model-a", "A")])
        .max_tokens(0);
    assert_eq!(zero_cfg.max_tokens, None);

    let server = LiveServer::builder(LimitHost::default())
        .base_path("/live")
        .limits(Limits {
            max_tokens: 16_000,
            ..Limits::default()
        })
        .provider(
            ProviderConfig::new("custom", custom.clone())
                .models(vec![ModelInfo::new("model-a", "A")])
                .max_tokens(9_000),
        )
        .provider(
            ProviderConfig::new("default", default.clone())
                .models(vec![ModelInfo::new("model-a", "A")]),
        )
        .provider(zero_cfg)
        .provider(direct_clamped)
        .build()
        .unwrap();

    for (provider, expected, conn) in [
        ("custom", 9_000_u32, &custom),
        ("default", 16_000_u32, &default),
        ("zero", 16_000_u32, &zero_fallback),
        ("direct", 64_000_u32, &capped),
    ] {
        let evs = events(
            &server,
            &json!({ "provider": provider, "model": "model-a", "prompt": "hi" }),
        )
        .await;
        assert_eq!(evs.last().unwrap()["type"], "done", "{provider}");
        assert_eq!(conn.requests()[0].max_tokens, expected, "{provider}");
    }

    // Mistral cut (finish_reason: "length") + low-effort retry keeps provider max_tokens on BOTH attempts.
    let rambling_cut = concat!(
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":[{\"type\":\"thinking\",\"thinking\":[{\"type\":\"text\",\"text\":\"deep thought\"}],\"closed\":true}]},\"finish_reason\":null}]}\n\n",
        "data: {\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"length\"}],\"usage\":{\"prompt_tokens\":10,\"completion_tokens\":9000}}\n\n",
        "data: [DONE]\n\n",
    );
    let recovered = concat!(
        "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"Recovered.\"},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":10,\"completion_tokens\":4}}\n\n",
        "data: [DONE]\n\n",
    );
    let seen = Arc::new(Mutex::new(Vec::<Json>::new()));
    let queue = Arc::new(Mutex::new(std::collections::VecDeque::from([
        rambling_cut,
        recovered,
    ])));
    let seen_clone = Arc::clone(&seen);
    let app = Router::new().route(
        "/v1/chat/completions",
        axum_post(move |body: Bytes| {
            let seen = Arc::clone(&seen_clone);
            let queue = Arc::clone(&queue);
            async move {
                seen.lock()
                    .unwrap()
                    .push(serde_json::from_slice(&body).unwrap_or(Json::Null));
                let payload = queue.lock().unwrap().pop_front().unwrap_or("");
                let mut headers = HeaderMap::new();
                headers.insert(
                    "content-type",
                    HeaderValue::from_static("text/event-stream"),
                );
                (StatusCode::OK, headers, payload).into_response()
            }
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/v1", listener.local_addr().unwrap());
    let upstream_task = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    let mistral = OpenAiPreset::Mistral
        .connector(Some("sk-test".into()), Some(&url))
        .unwrap()
        .retry_policy(RetryPolicy {
            max_retries: 2,
            base_delay: Duration::from_millis(10),
            max_delay: Duration::from_millis(40),
            downgrade_effort_on_retry: true,
        });
    let mut model = ModelInfo::new("mistral-large-4-0", "Mistral Large 4");
    model.efforts = vec![Effort::High];
    let server = LiveServer::builder(LimitHost::default())
        .base_path("/live")
        .limits(Limits {
            max_tokens: 16_000,
            ..Limits::default()
        })
        .provider(
            ProviderConfig::new("mistral", Arc::new(mistral))
                .models(vec![model])
                .max_tokens(9_000),
        )
        .build()
        .unwrap();

    let evs = events(
        &server,
        &json!({
            "provider": "mistral",
            "model": "mistral-large-4-0",
            "effort": "high",
            "prompt": "hi"
        }),
    )
    .await;
    upstream_task.abort();
    assert_eq!(evs.last().unwrap()["type"], "done");
    let bodies = seen.lock().unwrap();
    assert_eq!(bodies.len(), 2, "must retry after length cut");
    assert_eq!(bodies[0]["max_tokens"], 9_000);
    assert_eq!(bodies[0]["reasoning_effort"], "high");
    assert_eq!(bodies[1]["max_tokens"], 9_000);
    assert_eq!(bodies[1]["reasoning_effort"], "low");
}
