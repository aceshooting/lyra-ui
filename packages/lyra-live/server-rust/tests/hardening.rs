//! Integration tests for server security gates, schema ceilings, backpressure, cancellation,
//! blocking store offloading, stateful FileStore continuity, and direct tool enforcement.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::body::Body;
use axum::http::{HeaderValue, Request, StatusCode, header};
use axum::response::Response;
use futures::StreamExt;
use lyra_live_server::{
    Access, AuthVerdict, BoxFuture, Connector, EventStream, FileStore, Host, Json, Limits,
    LiveServer, MemoryStore, ModelInfo, ModelRequest, OpenHost, PasswordLogin, PasswordSessions,
    ProviderConfig, ProviderError, RequestInfo, ScriptedConnector, StopReason, StoreError,
    StreamEvent, Tool, ToolContext, ToolError, ToolOutput, Transcript, TranscriptStore,
};
use serde_json::json;
use tokio::sync::Notify;
use tokio_util::sync::CancellationToken;

fn scratch() -> PathBuf {
    Path::new(env!("CARGO_TARGET_TMPDIR")).join(uuid::Uuid::new_v4().to_string())
}

async fn json_of(response: Response) -> Json {
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

fn byok_record(conversation_id: &str) -> Json {
    json!({
        "id": "record-0001",
        "conversationId": conversation_id,
        "createdAt": "2026-12-18T10:00:00.000Z",
        "mode": "byok",
        "provider": "fake",
        "model": "model-a",
        "prompt": "hi",
        "reply": "ok",
        "dashboards": [],
        "toolCalls": [],
        "usage": { "input": 1, "output": 1 },
        "usageSource": "browser",
        "outcome": "ok"
    })
}

struct SessionHost {
    sessions: Arc<PasswordSessions>,
}

impl Host for SessionHost {
    fn authorize(&self, request: &RequestInfo) -> AuthVerdict {
        if self.sessions.session(request).is_some() {
            AuthVerdict::Allow
        } else {
            AuthVerdict::Unauthorized
        }
    }
}

#[test]
fn a_server_that_stores_conversations_builds_only_with_a_decision_about_whose_they_are() {
    /// Names callers; `declared` is what `identifies_callers` answers.
    struct NamingHost {
        declared: bool,
    }
    impl Host for NamingHost {
        fn authorize(&self, _request: &RequestInfo) -> AuthVerdict {
            AuthVerdict::Allow
        }
        fn identify(&self, request: &RequestInfo) -> Option<String> {
            request.header("x-user").map(str::to_owned)
        }
        fn identifies_callers(&self) -> bool {
            self.declared
        }
    }
    let base = |declared| {
        let connector = Arc::new(ScriptedConnector::repeating("fake", "ok"));
        LiveServer::builder(NamingHost { declared })
            .provider(ProviderConfig::new("fake", connector).models(vec![ModelInfo::new("m", "M")]))
    };
    let memory = || Arc::new(MemoryStore::new(2));
    for refused in [
        base(false).store(memory()).build(),
        base(false).transcripts(memory()).build(),
        base(false).store(memory()).shared_history(false).build(),
    ] {
        let message = refused.expect_err("no decision").to_string();
        assert!(message.contains("shared_history(true)"), "{message}");
        assert!(message.contains("identifies_callers"), "{message}");
    }
    assert!(base(false).build().is_ok(), "nothing is stored");
    assert!(
        base(false)
            .store(memory())
            .transcripts(memory())
            .shared_history(true)
            .build()
            .is_ok()
    );
    assert!(base(true).store(memory()).build().is_ok());
}

#[tokio::test]
async fn password_protected_server_refuses_anonymous_history_append_and_accepts_signed_in_session()
{
    let sessions = Arc::new(
        PasswordSessions::new(
            "correct horse",
            &"s".repeat(32),
            "lyra-live",
            "/api/live",
            Duration::from_secs(3600),
        )
        .unwrap(),
    );
    let store = Arc::new(MemoryStore::new(2));
    let connector = Arc::new(ScriptedConnector::repeating("fake", "ok"));
    let server = LiveServer::builder(SessionHost {
        sessions: Arc::clone(&sessions),
    })
    .base_path("/api/live")
    .provider(ProviderConfig::new("fake", connector).models(vec![ModelInfo::new("model-a", "A")]))
    .shared_history(true)
    .store(store.clone())
    .build()
    .unwrap();
    let login =
        PasswordLogin::new(Arc::clone(&sessions), "/api/live").failure_delay(Duration::ZERO);

    // Anonymous POST /history must be rejected with 401 so callers cannot poison or evict history.
    let anon = Request::builder()
        .method("POST")
        .uri("/api/live/history")
        .header("content-type", "application/json")
        .body(Body::from(byok_record("conversation-anon").to_string()))
        .unwrap();
    let anon_resp = server.handle(anon, None).await;
    assert_eq!(anon_resp.status(), StatusCode::UNAUTHORIZED);

    // Signing in produces a cookie that authorizes POST /history.
    let sign_in = Request::builder()
        .method("POST")
        .uri("/api/live/login")
        .header("content-type", "application/json")
        .body(Body::from(r#"{"password":"correct horse"}"#))
        .unwrap();
    let login_resp = login.handle(sign_in, None).await.unwrap();
    assert_eq!(login_resp.status(), StatusCode::OK);
    let cookie_pair = login_resp.headers()[header::SET_COOKIE]
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_owned();

    let authed = Request::builder()
        .method("POST")
        .uri("/api/live/history")
        .header("content-type", "application/json")
        .header(header::COOKIE, cookie_pair)
        .body(Body::from(byok_record("conversation-auth").to_string()))
        .unwrap();
    let authed_resp = server.handle(authed, None).await;
    assert_eq!(authed_resp.status(), StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn server_origin_check_fails_closed_on_non_ascii_and_duplicate_origin_headers() {
    let connector = Arc::new(ScriptedConnector::repeating("fake", "ok"));
    let server = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("fake", connector).models(vec![ModelInfo::new("m", "M")]))
        .allowed_origins(vec!["https://allowed.example".to_owned()])
        .build()
        .unwrap();

    // Allowed single origin passes.
    let ok = Request::builder()
        .method("GET")
        .uri("/config")
        .header(header::ORIGIN, "https://allowed.example")
        .body(Body::empty())
        .unwrap();
    assert_eq!(server.handle(ok, None).await.status(), StatusCode::OK);

    // Non-ASCII Origin fails closed (403).
    let mut non_ascii = Request::builder()
        .method("GET")
        .uri("/config")
        .body(Body::empty())
        .unwrap();
    non_ascii.headers_mut().insert(
        header::ORIGIN,
        HeaderValue::from_bytes(b"https://allowed.example/\x80").unwrap(),
    );
    assert_eq!(
        server.handle(non_ascii, None).await.status(),
        StatusCode::FORBIDDEN
    );

    // Duplicate Origin headers fail closed (403) even when the first matches.
    let mut duplicate = Request::builder()
        .method("GET")
        .uri("/config")
        .body(Body::empty())
        .unwrap();
    duplicate.headers_mut().append(
        header::ORIGIN,
        HeaderValue::from_static("https://allowed.example"),
    );
    duplicate.headers_mut().append(
        header::ORIGIN,
        HeaderValue::from_static("https://evil.example"),
    );
    assert_eq!(
        server.handle(duplicate, None).await.status(),
        StatusCode::FORBIDDEN
    );
}

#[derive(Debug)]
struct ManyModelsConnector {
    models: Vec<ModelInfo>,
}

impl Connector for ManyModelsConnector {
    fn provider(&self) -> &str {
        "many"
    }
    fn stream(&self, _request: ModelRequest) -> EventStream {
        futures::stream::empty().boxed()
    }
    fn list_models(&self) -> Option<BoxFuture<'_, Result<Vec<ModelInfo>, ProviderError>>> {
        let models = self.models.clone();
        Some(Box::pin(async move { Ok(models) }))
    }
}

#[tokio::test]
async fn config_shortens_its_lists_to_what_clients_read() {
    // Long names cut the model lists; names that JSON writes six times as long cut the providers too.
    for (count, fill, all_providers) in [(30, "m", true), (200, "\u{1}", false)] {
        let models: Vec<ModelInfo> = (0..200)
            .map(|i| {
                let id = format!("{i:03}{}", fill.repeat(197));
                ModelInfo::new(id.clone(), id)
            })
            .collect();
        let last = format!("p{:03}{}", count - 1, fill.repeat(196));
        let mut builder = LiveServer::builder(OpenHost).default_provider(last.clone());
        for i in 0..count {
            let connector = Arc::new(ManyModelsConnector {
                models: models.clone(),
            });
            builder = builder.provider(
                ProviderConfig::new(format!("p{i:03}{}", fill.repeat(196)), connector)
                    .default_model(models[199].id.clone()),
            );
        }
        let asked = Request::builder()
            .uri("/config")
            .body(Body::empty())
            .unwrap();
        let body = json_of(builder.build().unwrap().handle(asked, None).await).await;
        assert!(serde_json::to_vec(&body).unwrap().len() <= 1_048_576);
        let providers = body["providers"].as_array().unwrap();
        assert_eq!(providers.len() == count, all_providers);
        assert_eq!(body["defaultProvider"], json!(last));
        assert_eq!(providers.last().unwrap()["id"], json!(last));
        for provider in providers {
            assert_eq!(provider["modelsTruncated"], true);
            assert_eq!(provider["defaultModel"], json!(models[199].id));
        }
    }
}

#[tokio::test]
async fn config_enforces_schema_ceilings_and_builder_rejects_excess_providers_or_bad_model_ids() {
    use lyra_live_server::Effort::{High, Low, Max, Medium, Xhigh};

    let mut models: Vec<ModelInfo> = (0..250)
        .map(|i| ModelInfo::new(format!("model-{i:03}"), format!("{}-{i}", "L".repeat(280))))
        .collect();
    models[0].efforts = vec![High, Low, High, Xhigh, Max, Low, Medium];
    let connector = Arc::new(ManyModelsConnector { models });
    let server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("many", connector)
                .label("P".repeat(300))
                .efforts(vec![Max, Low, Medium, Low, Xhigh, High])
                .default_model("model-240"),
        )
        .build()
        .unwrap();

    let resp = server
        .handle(
            Request::builder()
                .method("GET")
                .uri("/config")
                .body(Body::empty())
                .unwrap(),
            None,
        )
        .await;
    assert_eq!(resp.status(), StatusCode::OK);
    let body = json_of(resp).await;
    let provider = &body["providers"][0];
    let listed = provider["models"].as_array().unwrap();
    assert_eq!(listed.len(), 200);
    let inherited = json!(["max", "low", "medium", "xhigh", "high"]);
    assert_eq!(provider["efforts"], inherited);
    assert_eq!(listed[1]["efforts"], inherited);
    assert_eq!(
        listed[0]["efforts"],
        json!(["high", "low", "xhigh", "max", "medium"])
    );
    assert_eq!(listed[199]["id"], "model-240");
    assert_eq!(provider["modelsTruncated"], true);
    // A model left out of the list still answers.
    for (model, status) in [
        ("model-230", StatusCode::OK),
        ("model-999", StatusCode::BAD_REQUEST),
    ] {
        let asked = Request::builder()
            .method("POST")
            .uri("/chat")
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "model": model, "prompt": "hi" }).to_string(),
            ))
            .unwrap();
        assert_eq!(server.handle(asked, None).await.status(), status, "{model}");
    }
    assert_eq!(provider["defaultModel"], "model-240");
    assert_eq!(
        provider["label"].as_str().unwrap().encode_utf16().count(),
        200
    );
    assert_eq!(
        listed[0]["label"].as_str().unwrap().encode_utf16().count(),
        200
    );

    // Validate the /config response directly against protocol/config.schema.json.
    let protocol_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../protocol");
    let common: Json = serde_json::from_str(
        &std::fs::read_to_string(protocol_dir.join("common.schema.json"))
            .unwrap()
            .replace("\"#/$defs/", "\"#/$defs/common-"),
    )
    .unwrap();
    let mut config_schema: Json = serde_json::from_str(
        &std::fs::read_to_string(protocol_dir.join("config.schema.json"))
            .unwrap()
            .replace("common.schema.json#/$defs/", "#/$defs/common-"),
    )
    .unwrap();
    let defs = config_schema
        .as_object_mut()
        .unwrap()
        .entry("$defs")
        .or_insert_with(|| json!({}));
    for (k, v) in common["$defs"].as_object().unwrap() {
        defs[format!("common-{k}")] = v.clone();
    }
    let validator = jsonschema::validator_for(&config_schema).unwrap();
    let errors: Vec<String> = validator
        .iter_errors(&body)
        .map(|e| format!("{e} at {}", e.instance_path()))
        .collect();
    assert!(errors.is_empty(), "config schema violations: {errors:?}");

    // The builder takes 200 providers and rejects more.
    for (count, accepted) in [(200, true), (201, false)] {
        let mut many = LiveServer::builder(OpenHost);
        for i in 0..count {
            let c = Arc::new(ScriptedConnector::repeating("fake", "ok"));
            many = many.provider(
                ProviderConfig::new(format!("p-{i}"), c).models(vec![ModelInfo::new("m", "M")]),
            );
        }
        assert_eq!(many.build().is_ok(), accepted, "{count} providers");
    }

    // Builder rejects empty or > 200-unit static model IDs.
    for bad_id in [String::new(), "m".repeat(201)] {
        let c = Arc::new(ScriptedConnector::repeating("fake", "ok"));
        assert!(
            LiveServer::builder(OpenHost)
                .provider(ProviderConfig::new("fake", c).models(vec![ModelInfo::new(bad_id, "M")]))
                .build()
                .is_err()
        );
    }
}

#[derive(Debug)]
struct CountingBurstConnector {
    total: usize,
    produced: Arc<AtomicUsize>,
}

impl Connector for CountingBurstConnector {
    fn provider(&self) -> &str {
        "burst"
    }
    fn stream(&self, _request: ModelRequest) -> EventStream {
        let total = self.total;
        let produced = Arc::clone(&self.produced);
        futures::stream::unfold(0usize, move |step| {
            let produced = Arc::clone(&produced);
            async move {
                if step < total {
                    produced.fetch_add(1, Ordering::SeqCst);
                    Some((Ok(StreamEvent::TextDelta("x".to_owned())), step + 1))
                } else if step == total {
                    Some((
                        Ok(StreamEvent::Stop {
                            reason: StopReason::End,
                            category: None,
                        }),
                        step + 1,
                    ))
                } else {
                    None
                }
            }
        })
        .boxed()
    }
}

#[tokio::test]
async fn bounded_ndjson_channel_applies_backpressure_to_upstream_connector() {
    let produced = Arc::new(AtomicUsize::new(0));
    let connector = Arc::new(CountingBurstConnector {
        total: 200,
        produced: Arc::clone(&produced),
    });
    let server = LiveServer::builder(OpenHost)
        .provider(ProviderConfig::new("burst", connector).models(vec![ModelInfo::new("m", "M")]))
        .build()
        .unwrap();

    let resp = server
        .handle(
            Request::builder()
                .method("POST")
                .uri("/chat")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "model": "m", "prompt": "go" }).to_string(),
                ))
                .unwrap(),
            None,
        )
        .await;
    assert_eq!(resp.status(), StatusCode::OK);

    // Yield long enough for an unbounded channel to have drained all 200 deltas.
    tokio::time::sleep(Duration::from_millis(50)).await;
    let buffered = produced.load(Ordering::SeqCst);
    assert!(
        buffered < 100,
        "bounded stream channel must apply backpressure instead of racing ahead (produced {buffered})"
    );

    // Draining the response body allows the turn to complete with all 200 deltas intact.
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX)
        .await
        .unwrap();
    let text = String::from_utf8(bytes.to_vec()).unwrap();
    let lines: Vec<Json> = text
        .lines()
        .filter(|l| !l.is_empty())
        .map(|l| serde_json::from_str(l).unwrap())
        .collect();
    assert_eq!(produced.load(Ordering::SeqCst), 200);
    assert_eq!(lines.last().unwrap()["type"], "done");
}

#[tokio::test]
async fn stateful_file_store_blocks_byok_hijack_and_survives_restart() {
    let dir = scratch();
    let files = Arc::new(FileStore::open(&dir, 10).unwrap());
    let connector = Arc::new(ScriptedConnector::new(
        "fake",
        vec![
            vec![json!({ "type": "fail", "code": "provider-unavailable" })],
            vec![
                json!({ "type": "text-delta", "text": "first ok" }),
                json!({ "type": "stop", "reason": "end" }),
            ],
            vec![
                json!({ "type": "text-delta", "text": "after restart" }),
                json!({ "type": "stop", "reason": "end" }),
            ],
        ],
    ));
    let server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("fake", connector.clone())
                .models(vec![ModelInfo::new("model-a", "A")]),
        )
        .shared_history(true)
        .store(files.clone())
        .transcripts(files)
        .history_append(Access::Public)
        .build()
        .unwrap();

    // First turn fails, leaving an empty transcript saved in FileStore.
    let failed = server
        .handle(
            Request::builder()
                .method("POST")
                .uri("/chat")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "model": "model-a", "prompt": "hi" }).to_string(),
                ))
                .unwrap(),
            None,
        )
        .await;
    let bytes = axum::body::to_bytes(failed.into_body(), usize::MAX)
        .await
        .unwrap();
    let events: Vec<Json> = std::str::from_utf8(&bytes)
        .unwrap()
        .lines()
        .filter(|l| !l.is_empty())
        .map(|l| serde_json::from_str(l).unwrap())
        .collect();
    let conv_id = events[0]["conversationId"].as_str().unwrap().to_owned();

    // A BYOK append against that conversation id must return 409 Conflict (cannot hijack).
    let hijack = server
        .handle(
            Request::builder()
                .method("POST")
                .uri("/history")
                .header("content-type", "application/json")
                .body(Body::from(byok_record(&conv_id).to_string()))
                .unwrap(),
            None,
        )
        .await;
    assert_eq!(hijack.status(), StatusCode::CONFLICT);

    // Retrying the hosted turn succeeds and persists both history and transcript.
    let retry = server
        .handle(
            Request::builder()
                .method("POST")
                .uri("/chat")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "model": "model-a", "prompt": "hi", "conversationId": conv_id })
                        .to_string(),
                ))
                .unwrap(),
            None,
        )
        .await;
    let bytes = axum::body::to_bytes(retry.into_body(), usize::MAX)
        .await
        .unwrap();
    let done: Json = serde_json::from_str(
        std::str::from_utf8(&bytes)
            .unwrap()
            .lines()
            .rfind(|l| !l.is_empty())
            .unwrap(),
    )
    .unwrap();
    assert_eq!(done["type"], "done");
    assert_eq!(done["saved"], true);

    // Reopen FileStore (simulating process restart) and continue the same conversation.
    let reopened = Arc::new(FileStore::open(&dir, 10).unwrap());
    let restarted = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("fake", connector.clone())
                .models(vec![ModelInfo::new("model-a", "A")]),
        )
        .shared_history(true)
        .store(reopened.clone())
        .transcripts(reopened)
        .build()
        .unwrap();
    let continued = restarted
        .handle(
            Request::builder()
                .method("POST")
                .uri("/chat")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "model": "model-a", "prompt": "next", "conversationId": conv_id })
                        .to_string(),
                ))
                .unwrap(),
            None,
        )
        .await;
    assert_eq!(continued.status(), StatusCode::OK);
    let bytes = axum::body::to_bytes(continued.into_body(), usize::MAX)
        .await
        .unwrap();
    let events: Vec<Json> = std::str::from_utf8(&bytes)
        .unwrap()
        .lines()
        .filter(|l| !l.is_empty())
        .map(|l| serde_json::from_str(l).unwrap())
        .collect();
    assert!(
        events
            .iter()
            .any(|e| e["type"] == "text" && e["text"] == "after restart")
    );
    assert_eq!(events.last().unwrap()["type"], "done");
    // The model gets the turn from before the restart.
    let sent = format!("{:?}", connector.requests().last().unwrap().messages);
    assert!(sent.contains("first ok") && sent.contains("next"), "{sent}");

    // Even when a host wires separate store & transcripts, server::append checks transcripts.exists.
    let sep_files = Arc::new(FileStore::open(scratch(), 10).unwrap());
    let sep_mem = Arc::new(MemoryStore::new(10));
    sep_mem
        .save("conv-separate1", Transcript::default(), Some("ada"))
        .unwrap();
    let sep_server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("fake", Arc::new(ScriptedConnector::repeating("fake", "ok")))
                .models(vec![ModelInfo::new("model-a", "A")]),
        )
        .shared_history(true)
        .store(sep_files)
        .transcripts(sep_mem)
        .history_append(Access::Public)
        .build()
        .unwrap();
    let sep_conflict = sep_server
        .handle(
            Request::builder()
                .method("POST")
                .uri("/history")
                .header("content-type", "application/json")
                .body(Body::from(byok_record("conv-separate1").to_string()))
                .unwrap(),
            None,
        )
        .await;
    assert_eq!(sep_conflict.status(), StatusCode::CONFLICT);
    let _ = std::fs::remove_dir_all(&dir);
}

#[derive(Debug)]
struct BlockingTranscriptStore {
    delay: Duration,
    inner: MemoryStore,
}

impl TranscriptStore for BlockingTranscriptStore {
    fn load(
        &self,
        conversation_id: &str,
        owner: Option<&str>,
    ) -> Result<Option<Transcript>, StoreError> {
        std::thread::sleep(self.delay);
        self.inner.load(conversation_id, owner)
    }

    fn save(
        &self,
        conversation_id: &str,
        transcript: Transcript,
        owner: Option<&str>,
    ) -> Result<(), StoreError> {
        std::thread::sleep(self.delay);
        self.inner.save(conversation_id, transcript, owner)
    }

    fn exists(&self, conversation_id: &str) -> Result<bool, StoreError> {
        self.inner.exists(conversation_id)
    }
}

#[tokio::test(flavor = "current_thread")]
async fn blocking_transcript_store_does_not_stall_tokio_async_worker() {
    let store = Arc::new(BlockingTranscriptStore {
        delay: Duration::from_millis(80),
        inner: MemoryStore::new(10),
    });
    store
        .inner
        .save("conv-async-01", Transcript::default(), None)
        .unwrap();
    let server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("fake", Arc::new(ScriptedConnector::repeating("fake", "ok")))
                .models(vec![ModelInfo::new("m", "M")]),
        )
        .shared_history(true)
        .transcripts(store)
        .build()
        .unwrap();

    // Run a concurrent async heartbeat while TranscriptStore::load sleeps on a blocking thread.
    let ticks = Arc::new(AtomicUsize::new(0));
    let ticks_bg = Arc::clone(&ticks);
    let ticker = tokio::spawn(async move {
        for _ in 0..5 {
            tokio::time::sleep(Duration::from_millis(10)).await;
            ticks_bg.fetch_add(1, Ordering::SeqCst);
        }
    });

    let resp = server
        .handle(
            Request::builder()
                .method("POST")
                .uri("/chat")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "model": "m", "prompt": "hi", "conversationId": "conv-async-01" })
                        .to_string(),
                ))
                .unwrap(),
            None,
        )
        .await;
    assert_eq!(resp.status(), StatusCode::OK);
    // If TranscriptStore::load had blocked the current_thread worker, ticks would be 0.
    assert!(
        ticks.load(Ordering::SeqCst) >= 2,
        "TranscriptStore::load must run on spawn_blocking so async tasks make progress"
    );
    ticker.await.unwrap();
    let _ = axum::body::to_bytes(resp.into_body(), usize::MAX)
        .await
        .unwrap();
}

#[derive(Debug)]
struct WaitCancelTool {
    started: Arc<Notify>,
    captured: Arc<Mutex<Option<CancellationToken>>>,
}

impl Tool for WaitCancelTool {
    fn name(&self) -> &str {
        "wait_cancel"
    }
    fn description(&self) -> &str {
        "Waits for cancellation."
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
        let started = Arc::clone(&self.started);
        let captured = Arc::clone(&self.captured);
        Box::pin(async move {
            *captured.lock().unwrap() = Some(ctx.cancel.clone());
            started.notify_one();
            ctx.cancel.cancelled().await;
            Ok(ToolOutput::text("cancelled"))
        })
    }
}

#[tokio::test]
async fn dropping_direct_tool_request_cancels_tool_context() {
    let started = Arc::new(Notify::new());
    let captured = Arc::new(Mutex::new(None::<CancellationToken>));
    let server = LiveServer::builder(OpenHost)
        .tool(Arc::new(WaitCancelTool {
            started: Arc::clone(&started),
            captured: Arc::clone(&captured),
        }))
        .build()
        .unwrap();

    let mut fut = Box::pin(
        server.handle(
            Request::builder()
                .method("POST")
                .uri("/tools")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "name": "wait_cancel", "input": {} }).to_string(),
                ))
                .unwrap(),
            None,
        ),
    );
    tokio::select! {
        _ = &mut fut => panic!("tool should still be waiting"),
        () = started.notified() => {}
    }
    let token = captured.lock().unwrap().clone().expect("tool started");
    assert!(!token.is_cancelled());
    drop(fut);
    assert!(
        token.is_cancelled(),
        "dropping POST /tools future must cancel ToolContext::cancel"
    );
}

#[derive(Debug)]
struct CountingGuidedErrorTool {
    validations: Arc<AtomicUsize>,
    error_text: String,
}

impl Tool for CountingGuidedErrorTool {
    fn name(&self) -> &str {
        "guided_big"
    }
    fn description(&self) -> &str {
        "Returns a large guided error and counts validate() calls."
    }
    fn input_schema(&self) -> &Json {
        static SCHEMA: std::sync::LazyLock<Json> =
            std::sync::LazyLock::new(|| json!({ "type": "object" }));
        &SCHEMA
    }
    fn validate(&self, input: &Json) -> Result<(), String> {
        self.validations.fetch_add(1, Ordering::SeqCst);
        lyra_live_server::validate_schema(input, self.input_schema())
    }
    fn run<'a>(
        &'a self,
        _input: Json,
        _ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>> {
        let text = self.error_text.clone();
        Box::pin(async move { Err(ToolError::Guided(text)) })
    }
}

#[tokio::test]
async fn direct_tools_clamps_guided_errors_to_max_tool_output_bytes_and_validates_once() {
    let validations = Arc::new(AtomicUsize::new(0));
    let server = LiveServer::builder(OpenHost)
        .limits(Limits {
            max_tool_output_bytes: 1024,
            ..Limits::default()
        })
        .tool(Arc::new(CountingGuidedErrorTool {
            validations: Arc::clone(&validations),
            error_text: "e".repeat(4096),
        }))
        .build()
        .unwrap();

    let resp = server
        .handle(
            Request::builder()
                .method("POST")
                .uri("/tools")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "name": "guided_big", "input": {} }).to_string(),
                ))
                .unwrap(),
            None,
        )
        .await;
    assert_eq!(resp.status(), StatusCode::OK);
    let body = json_of(resp).await;
    assert_eq!(body["isError"], true);
    let output = body["output"].as_str().unwrap();
    assert!(
        output.len() <= 1024 && output.contains("1024"),
        "4 KiB guided error must be clamped to max_tool_output_bytes: {output}"
    );
    assert_eq!(
        validations.load(Ordering::SeqCst),
        1,
        "POST /tools must validate input exactly once"
    );
}

#[tokio::test]
async fn history_append_rejects_incomplete_or_overly_deep_dashboard_views() {
    let store = Arc::new(MemoryStore::new(10));
    let server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("fake", Arc::new(ScriptedConnector::repeating("fake", "ok")))
                .models(vec![ModelInfo::new("m", "M")]),
        )
        .shared_history(true)
        .store(store)
        .history_append(Access::Public)
        .build()
        .unwrap();

    let mut incomplete = byok_record("conversation-v1");
    incomplete["dashboards"] = json!([{
        "title": "Bad",
        "view": { "version": "1", "root": { "id": "b", "type": "board" } }
    }]);
    let bad_resp = server
        .handle(
            Request::builder()
                .method("POST")
                .uri("/history")
                .header("content-type", "application/json")
                .body(Body::from(incomplete.to_string()))
                .unwrap(),
            None,
        )
        .await;
    assert_eq!(bad_resp.status(), StatusCode::BAD_REQUEST);

    // A valid envelope whose nodes are nested too deeply is refused as well.
    let mut root = json!({ "id": "leaf", "type": "text" });
    for level in 0..40 {
        root = json!({ "id": format!("n{level}"), "type": "stack", "children": [root] });
    }
    let mut deep = byok_record("conversation-v3");
    deep["dashboards"] = json!([{
        "title": "Deep",
        "view": {
            "version": "1",
            "catalog": { "id": "lyra-reviewed+dashboard/live", "version": "1" },
            "surfaceId": "live",
            "revision": 1,
            "root": root
        }
    }]);
    let deep_resp = server
        .handle(
            Request::builder()
                .method("POST")
                .uri("/history")
                .header("content-type", "application/json")
                .body(Body::from(deep.to_string()))
                .unwrap(),
            None,
        )
        .await;
    assert_eq!(deep_resp.status(), StatusCode::BAD_REQUEST);

    // Valid view envelope succeeds.
    let mut valid = byok_record("conversation-v2");
    valid["dashboards"] = json!([{
        "title": "Good",
        "view": {
            "version": "1",
            "catalog": { "id": "lyra-reviewed+dashboard/live", "version": "1" },
            "surfaceId": "live",
            "revision": 1,
            "root": { "id": "b", "type": "board" }
        }
    }]);
    let ok_resp = server
        .handle(
            Request::builder()
                .method("POST")
                .uri("/history")
                .header("content-type", "application/json")
                .body(Body::from(valid.to_string()))
                .unwrap(),
            None,
        )
        .await;
    assert_eq!(ok_resp.status(), StatusCode::NO_CONTENT);
}

/// Refuses the empty first save of a conversation and remembers its id.
#[derive(Debug)]
struct RefusesFirstSave {
    refused: Mutex<Vec<String>>,
    inner: MemoryStore,
}

impl TranscriptStore for RefusesFirstSave {
    fn load(
        &self,
        conversation_id: &str,
        owner: Option<&str>,
    ) -> Result<Option<Transcript>, StoreError> {
        self.inner.load(conversation_id, owner)
    }

    fn save(
        &self,
        conversation_id: &str,
        transcript: Transcript,
        owner: Option<&str>,
    ) -> Result<(), StoreError> {
        if transcript.history.is_empty() {
            self.refused
                .lock()
                .unwrap()
                .push(conversation_id.to_owned());
            return Err(StoreError::Failed);
        }
        self.inner.save(conversation_id, transcript, owner)
    }

    fn exists(&self, conversation_id: &str) -> Result<bool, StoreError> {
        self.inner.exists(conversation_id)
    }
}

#[tokio::test]
async fn a_failed_first_save_gives_the_conversation_another_id() {
    let store = Arc::new(RefusesFirstSave {
        refused: Mutex::new(Vec::new()),
        inner: MemoryStore::new(10),
    });
    let server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("fake", Arc::new(ScriptedConnector::repeating("fake", "ok")))
                .models(vec![ModelInfo::new("m", "M")]),
        )
        .shared_history(true)
        .transcripts(store.clone())
        .build()
        .unwrap();
    let response = server
        .handle(
            Request::builder()
                .method("POST")
                .uri("/chat")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "model": "m", "prompt": "hi" }).to_string(),
                ))
                .unwrap(),
            None,
        )
        .await;
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let events: Vec<Json> = std::str::from_utf8(&bytes)
        .unwrap()
        .lines()
        .filter(|l| !l.is_empty())
        .map(|l| serde_json::from_str(l).unwrap())
        .collect();
    assert_eq!(events.last().unwrap()["type"], "done");
    let id = events[0]["conversationId"].as_str().unwrap();
    let refused = store.refused.lock().unwrap().clone();
    assert_eq!(refused.len(), 1);
    assert_ne!(refused[0], id, "a late empty save must not reach this id");
    assert!(store.inner.load(id, None).unwrap().is_some());
}

/// Answers at once, but a prompt "slow" only after a permit of `gate`; counts the messages it gets.
#[derive(Debug, Default)]
struct GatedConnector {
    gate: Arc<Notify>,
    messages: Mutex<Vec<usize>>,
}

impl Connector for GatedConnector {
    fn provider(&self) -> &str {
        "gated"
    }
    fn stream(&self, request: ModelRequest) -> EventStream {
        let slow = format!("{:?}", request.messages.last()).contains("slow");
        self.messages.lock().unwrap().push(request.messages.len());
        let gate = Arc::clone(&self.gate);
        let events = futures::stream::iter([
            Ok(StreamEvent::TextDelta("ok".to_owned())),
            Ok(StreamEvent::Stop {
                reason: StopReason::End,
                category: None,
            }),
        ]);
        futures::stream::once(async move {
            if slow {
                gate.notified().await;
            }
            events
        })
        .flatten()
        .boxed()
    }
}

#[tokio::test]
async fn overlapping_turns_of_a_stateful_conversation_lose_no_exchange() {
    let connector = Arc::new(GatedConnector::default());
    let store = Arc::new(MemoryStore::new(10));
    let server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("gated", connector.clone()).models(vec![ModelInfo::new("m", "M")]),
        )
        .shared_history(true)
        .transcripts(store.clone())
        .store(store.clone())
        .build()
        .unwrap();
    let send = async |prompt: &str, id: Option<&str>| {
        let mut body = json!({ "model": "m", "prompt": prompt });
        if let Some(id) = id {
            body["conversationId"] = json!(id);
        }
        let request = Request::builder()
            .method("POST")
            .uri("/chat")
            .header("content-type", "application/json")
            .body(Body::from(body.to_string()))
            .unwrap();
        server.handle(request, None).await
    };
    let finish = async |response: Response| {
        assert_eq!(response.status(), StatusCode::OK);
        let bytes = axum::body::to_bytes(response.into_body(), usize::MAX);
        String::from_utf8(bytes.await.unwrap().to_vec()).unwrap()
    };
    let remove = async |id: &str| {
        let request = Request::builder()
            .method("DELETE")
            .uri(format!("/history/{id}"))
            .header("x-lyra-live", "1")
            .body(Body::empty())
            .unwrap();
        server.handle(request, None).await
    };
    let first = finish(send("first", None).await).await;
    let start: Json = serde_json::from_str(first.lines().next().unwrap()).unwrap();
    let id = start["conversationId"].as_str().unwrap();

    // Both turns would load the same transcript; the second is refused, and so is a deletion.
    let running = send("slow", Some(id)).await;
    for refused in [send("third", Some(id)).await, remove(id).await] {
        assert_eq!(refused.status(), StatusCode::TOO_MANY_REQUESTS);
        assert_eq!(refused.headers()[header::RETRY_AFTER], "2");
        assert_eq!(json_of(refused).await, json!({ "error": "rate-limited" }));
    }
    connector.gate.notify_one();
    assert!(finish(running).await.contains("\"done\""));
    finish(send("third", Some(id)).await).await;

    // One that comes shortly before the end waits for it.
    let running = send("slow", Some(id)).await;
    let gate = Arc::clone(&connector.gate);
    let (next, done) = tokio::join!(send("fifth", Some(id)), async {
        tokio::time::sleep(Duration::from_millis(100)).await;
        gate.notify_one();
        finish(running).await
    });
    assert!(done.contains("\"done\""));
    finish(next).await;
    assert_eq!(*connector.messages.lock().unwrap(), [1, 3, 5, 7, 9]);
    assert_eq!(remove(id).await.status(), StatusCode::NO_CONTENT);
    assert!(store.load(id, None).unwrap().is_none());
}
