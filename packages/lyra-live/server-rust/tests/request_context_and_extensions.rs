//! Integration and security tests for request `context`/`locale` propagation into `ToolContext`
//! (both `/chat` and `/tools`), `AuthVerdict` (`Allow`, `AllowWith`, `Unauthorized`, `Forbidden`),
//! and trusted server-side `RequestExtensions` isolation.

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::response::Response;
use lyra_live_server::{
    Access, AuthVerdict, BoxFuture, ChatBody, Connector, ConversationStore, EventStream, Host,
    Json, Limits, LiveServer, MemoryStore, ModelInfo, ModelRequest, OpenHost, OwnerScope,
    ProviderConfig, RateGrant, RateLimitKind, RateVerdict, RequestExtensions, RequestInfo, Role,
    ScriptedConnector, StopReason, StreamEvent, Tool, ToolContext, ToolError, ToolOutput,
    TranscriptStore, TurnOptions, TurnReport, Usage,
};
use serde_json::json;

#[derive(Clone, Debug, PartialEq, Eq)]
struct Workspace {
    id: String,
    secret_token: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct Principal {
    subject: String,
    role: String,
}

#[derive(Debug, Clone)]
struct ObservedCall {
    input: Json,
    request_context: Option<Arc<Json>>,
    locale: Option<String>,
    owner: Option<String>,
    direct: bool,
    workspace: Option<Workspace>,
    principal: Option<Principal>,
    ctx_debug: String,
}

#[derive(Debug)]
struct InspectTool {
    name: &'static str,
    schema: Json,
    observed: Arc<Mutex<Vec<ObservedCall>>>,
}

impl InspectTool {
    fn new(name: &'static str) -> (Arc<Self>, Arc<Mutex<Vec<ObservedCall>>>) {
        let observed = Arc::new(Mutex::new(Vec::new()));
        let tool = Arc::new(Self {
            name,
            schema: json!({
                "type": "object",
                "properties": {
                    "requestContext": {},
                    "context": {},
                    "locale": { "type": "string" },
                    "extensions": {},
                    "owner": { "type": "string" },
                    "user": { "type": "string" },
                    "direct": { "type": "boolean" }
                }
            }),
            observed: Arc::clone(&observed),
        });
        (tool, observed)
    }
}

impl Tool for InspectTool {
    fn name(&self) -> &str {
        self.name
    }
    fn description(&self) -> &str {
        "Records ToolContext fields for assertions."
    }
    fn input_schema(&self) -> &Json {
        &self.schema
    }
    fn run<'a>(
        &'a self,
        input: Json,
        ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>> {
        let observed = Arc::clone(&self.observed);
        Box::pin(async move {
            let record = ObservedCall {
                input,
                request_context: ctx.request_context.clone(),
                locale: ctx.locale.clone(),
                owner: ctx.owner.clone(),
                direct: ctx.direct,
                workspace: ctx.extension::<Workspace>().cloned(),
                principal: ctx.extension::<Principal>().cloned(),
                ctx_debug: format!("{ctx:?}"),
            };
            observed.lock().unwrap().push(record);
            Ok(ToolOutput::new(json!({ "ok": true })))
        })
    }
}

async fn body_text(response: Response) -> String {
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    String::from_utf8(bytes.to_vec()).unwrap()
}

async fn body_json(response: Response) -> Json {
    serde_json::from_str(&body_text(response).await).unwrap()
}

fn post_json(uri: &str, body: &Json, headers: &[(&str, &str)]) -> Request<Body> {
    let mut builder = Request::builder()
        .method("POST")
        .uri(uri)
        .header("content-type", "application/json");
    for &(name, value) in headers {
        builder = builder.header(name, value);
    }
    builder.body(Body::from(body.to_string())).unwrap()
}

fn deeply_nested(levels: usize) -> Json {
    let mut value = json!(1);
    for _ in 0..levels {
        value = json!([value]);
    }
    value
}

fn tool_round(calls: &[(&str, &str, Json)]) -> Vec<Json> {
    let mut events: Vec<Json> = calls
        .iter()
        .map(|(id, name, input)| {
            json!({ "type": "tool-call", "id": id, "name": name, "input": input })
        })
        .collect();
    events.push(json!({ "type": "usage", "usage": { "input": 10, "output": 5 } }));
    events.push(json!({ "type": "stop", "reason": "tool-use" }));
    events
}

fn final_round(text: &str) -> Vec<Json> {
    vec![
        json!({ "type": "text-delta", "text": text }),
        json!({ "type": "usage", "usage": { "input": 8, "output": 4 } }),
        json!({ "type": "stop", "reason": "end" }),
    ]
}

#[tokio::test]
async fn chat_and_tools_propagate_request_context_locale_and_direct_flag() {
    let (tool_a, seen_a) = InspectTool::new("inspect_a");
    let (tool_b, seen_b) = InspectTool::new("inspect_b");
    let connector = Arc::new(ScriptedConnector::new(
        "fake",
        vec![
            tool_round(&[
                ("c1", "inspect_a", json!({})),
                ("c2", "inspect_b", json!({})),
            ]),
            final_round("Done."),
        ],
    ));
    let server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("fake", connector).models(vec![ModelInfo::new("model-a", "A")]),
        )
        .tool(tool_a)
        .tool(tool_b)
        .build()
        .unwrap();

    // /chat: shared Arc request_context, canonical locale, direct = false across parallel calls.
    let chat_req = post_json(
        "/chat",
        &json!({
            "model": "model-a",
            "prompt": "Check both.",
            "history": [],
            "locale": "FR-be",
            "context": { "period": "2026-Q4", "scenario": "baseline" }
        }),
        &[],
    );
    let chat_res = server.handle(chat_req, None).await;
    assert_eq!(chat_res.status(), StatusCode::OK);
    let stream_text = body_text(chat_res).await;
    assert!(stream_text.contains("\"type\":\"done\""));

    let obs_a = seen_a.lock().unwrap().pop().unwrap();
    let obs_b = seen_b.lock().unwrap().pop().unwrap();
    assert_eq!(obs_a.locale.as_deref(), Some("fr-BE"));
    assert_eq!(obs_b.locale.as_deref(), Some("fr-BE"));
    assert!(!obs_a.direct);
    assert!(!obs_b.direct);
    let ctx_a = obs_a.request_context.as_ref().expect("chat context");
    let ctx_b = obs_b.request_context.as_ref().expect("chat context");
    assert_eq!(
        **ctx_a,
        json!({ "period": "2026-Q4", "scenario": "baseline" })
    );
    assert!(
        Arc::ptr_eq(ctx_a, ctx_b),
        "parallel chat tools share one Arc<Json> without re-cloning"
    );

    // /tools: validated request_context, canonical locale, direct = true.
    let direct_req = post_json(
        "/tools",
        &json!({
            "name": "inspect_a",
            "input": {},
            "locale": "EN-us",
            "context": { "period": "2026-Q1" }
        }),
        &[],
    );
    let direct_res = server.handle(direct_req, None).await;
    assert_eq!(direct_res.status(), StatusCode::OK);
    assert_eq!(
        body_json(direct_res).await,
        json!({ "output": { "ok": true } })
    );

    let obs_direct = seen_a.lock().unwrap().pop().unwrap();
    assert_eq!(obs_direct.locale.as_deref(), Some("en-US"));
    assert!(obs_direct.direct);
    assert_eq!(
        obs_direct.request_context.as_deref(),
        Some(&json!({ "period": "2026-Q1" }))
    );
}

#[tokio::test]
async fn chat_and_tools_validate_context_depth_size_and_locale_identically() {
    let (tool, seen) = InspectTool::new("inspect");
    let connector = Arc::new(ScriptedConnector::new("fake", vec![]));
    let server = LiveServer::builder(OpenHost)
        .provider(
            ProviderConfig::new("fake", connector.clone())
                .models(vec![ModelInfo::new("model-a", "A")]),
        )
        .tool(tool)
        .limits(Limits {
            max_context_bytes: 512,
            ..Limits::default()
        })
        .build()
        .unwrap();

    // Depth 65 -> 400 request on both /chat and /tools.
    let too_deep = deeply_nested(65);
    for (path, body) in [
        (
            "/chat",
            json!({ "model": "model-a", "prompt": "hi", "history": [], "context": too_deep.clone() }),
        ),
        (
            "/tools",
            json!({ "name": "inspect", "input": {}, "context": too_deep }),
        ),
    ] {
        let res = server.handle(post_json(path, &body, &[]), None).await;
        assert_eq!(res.status(), StatusCode::BAD_REQUEST, "{path} deep context");
        assert_eq!(body_json(res).await, json!({ "error": "request" }));
    }

    // Oversized context -> 413 context-too-large on both /chat and /tools.
    let too_big = json!({ "blob": "x".repeat(600) });
    for (path, body) in [
        (
            "/chat",
            json!({ "model": "model-a", "prompt": "hi", "history": [], "context": too_big.clone() }),
        ),
        (
            "/tools",
            json!({ "name": "inspect", "input": {}, "context": too_big }),
        ),
    ] {
        let res = server.handle(post_json(path, &body, &[]), None).await;
        assert_eq!(
            res.status(),
            StatusCode::PAYLOAD_TOO_LARGE,
            "{path} big context"
        );
        assert_eq!(
            body_json(res).await,
            json!({ "error": "context-too-large" })
        );
    }

    // Invalid locales (malformed, empty, non-string, >35 chars) -> 400 request on /tools.
    for bad_locale in [
        json!("not a locale"),
        json!(""),
        json!(42),
        json!("en-Latn-US-x-abcdefghijklmnopqrstuvwx"),
    ] {
        let res = server
            .handle(
                post_json(
                    "/tools",
                    &json!({ "name": "inspect", "input": {}, "locale": bad_locale }),
                    &[],
                ),
                None,
            )
            .await;
        assert_eq!(res.status(), StatusCode::BAD_REQUEST);
        assert_eq!(body_json(res).await, json!({ "error": "request" }));
    }

    assert!(seen.lock().unwrap().is_empty(), "tool must never run");
    assert!(connector.requests().is_empty(), "connector must never run");
}

#[tokio::test]
async fn model_tool_arguments_never_spoof_request_context_locale_owner_or_extensions() {
    let spoofed_args = json!({
        "requestContext": { "period": "SPOOFED" },
        "context": { "period": "SPOOFED" },
        "locale": "de-DE",
        "extensions": { "admin": true },
        "owner": "victim-owner",
        "user": "victim-user",
        "direct": true
    });
    let (tool, seen) = InspectTool::new("inspect");
    let connector = Arc::new(ScriptedConnector::new(
        "fake",
        vec![
            tool_round(&[("c1", "inspect", spoofed_args.clone())]),
            final_round("First done."),
            tool_round(&[("c2", "inspect", spoofed_args.clone())]),
            final_round("Second done."),
        ],
    ));
    struct AuthHost;
    impl Host for AuthHost {
        fn authorize(&self, _request: &RequestInfo) -> AuthVerdict {
            AuthVerdict::allow_with(RequestExtensions::with(Principal {
                subject: "real-subject".to_owned(),
                role: "analyst".to_owned(),
            }))
        }
        fn identify(&self, request: &RequestInfo) -> Option<String> {
            request.extension::<Principal>().map(|p| p.subject.clone())
        }
        fn identifies_callers(&self) -> bool {
            true
        }
    }
    let server = LiveServer::builder(AuthHost)
        .provider(
            ProviderConfig::new("fake", connector).models(vec![ModelInfo::new("model-a", "A")]),
        )
        .tool(tool)
        .build()
        .unwrap();

    // Case 1: Request has explicit context + locale; model args try to overwrite all fields.
    let res1 = server
        .handle(
            post_json(
                "/chat",
                &json!({
                    "model": "model-a",
                    "prompt": "Run tool.",
                    "history": [],
                    "locale": "fr-FR",
                    "context": { "period": "REAL-2026" }
                }),
                &[],
            ),
            None,
        )
        .await;
    assert_eq!(res1.status(), StatusCode::OK);
    let _ = body_text(res1).await;

    // Case 2: Request omits context + locale; model args try to inject them.
    let res2 = server
        .handle(
            post_json(
                "/chat",
                &json!({
                    "model": "model-a",
                    "prompt": "Run tool again.",
                    "history": []
                }),
                &[],
            ),
            None,
        )
        .await;
    assert_eq!(res2.status(), StatusCode::OK);
    let _ = body_text(res2).await;

    let calls = seen.lock().unwrap();
    assert_eq!(calls.len(), 2);

    assert_eq!(calls[0].input, spoofed_args);
    assert_eq!(
        calls[0].request_context.as_deref(),
        Some(&json!({ "period": "REAL-2026" }))
    );
    assert_eq!(calls[0].locale.as_deref(), Some("fr-FR"));
    assert_eq!(calls[0].owner.as_deref(), Some("real-subject"));
    assert!(!calls[0].direct);
    assert_eq!(
        calls[0].principal.as_ref().map(|p| p.role.as_str()),
        Some("analyst")
    );

    assert_eq!(calls[1].input, spoofed_args);
    assert_eq!(calls[1].request_context, None);
    assert_eq!(calls[1].locale, None);
    assert_eq!(calls[1].owner.as_deref(), Some("real-subject"));
    assert!(!calls[1].direct);
    assert_eq!(
        calls[1].principal.as_ref().map(|p| p.role.as_str()),
        Some("analyst")
    );
}

#[tokio::test]
async fn authorize_returns_401_and_403_layers_extensions_and_never_leaks_secrets() {
    #[derive(Default)]
    struct HookLog {
        authorize_saw_mw: Mutex<Vec<Option<String>>>,
        identify_saw_principal: Mutex<Vec<Option<String>>>,
        rate_limit_saw_principal: Mutex<Vec<Option<String>>>,
        turn_options_saw_principal: Mutex<Vec<Option<String>>>,
        context_saw_principal: Mutex<Vec<Option<String>>>,
        reports: Mutex<Vec<TurnReport>>,
    }

    struct ScopedHost {
        log: Arc<HookLog>,
    }

    impl Host for ScopedHost {
        fn authorize(&self, request: &RequestInfo) -> AuthVerdict {
            self.log
                .authorize_saw_mw
                .lock()
                .unwrap()
                .push(request.extension::<Workspace>().map(|ws| ws.id.clone()));
            match request.header("x-token") {
                None => AuthVerdict::Unauthorized,
                Some("readonly") => AuthVerdict::Forbidden,
                Some(token) => {
                    let mut builder = RequestExtensions::builder();
                    // Overrides middleware Principal while preserving middleware Workspace.
                    builder.insert(Principal {
                        subject: format!("user-{token}"),
                        role: format!("role-{token}"),
                    });
                    AuthVerdict::allow_with(builder)
                }
            }
        }

        fn identify(&self, request: &RequestInfo) -> Option<String> {
            let subject = request.extension::<Principal>().map(|p| p.subject.clone());
            self.log
                .identify_saw_principal
                .lock()
                .unwrap()
                .push(subject.clone());
            subject
        }

        fn identifies_callers(&self) -> bool {
            true
        }

        fn rate_limit(&self, request: &RequestInfo, _kind: RateLimitKind) -> RateVerdict {
            self.log
                .rate_limit_saw_principal
                .lock()
                .unwrap()
                .push(request.extension::<Principal>().map(|p| p.subject.clone()));
            RateVerdict::Allow(RateGrant::default())
        }

        fn turn_options(&self, request: &RequestInfo, _body: &ChatBody) -> TurnOptions {
            self.log
                .turn_options_saw_principal
                .lock()
                .unwrap()
                .push(request.extension::<Principal>().map(|p| p.subject.clone()));
            TurnOptions::default()
        }

        fn context(&self, request: &RequestInfo, _body: &ChatBody) -> Option<String> {
            self.log
                .context_saw_principal
                .lock()
                .unwrap()
                .push(request.extension::<Principal>().map(|p| p.subject.clone()));
            None
        }

        fn on_turn(&self, report: &TurnReport) {
            self.log.reports.lock().unwrap().push(report.clone());
        }
    }

    /// Role-aware connector so concurrent turns each run one tool round then finish deterministically.
    #[derive(Debug, Default)]
    struct ConcurrentConnector {
        requests: Mutex<Vec<ModelRequest>>,
        seq: AtomicUsize,
    }

    impl Connector for ConcurrentConnector {
        fn provider(&self) -> &'static str {
            "fake"
        }

        fn stream(&self, request: ModelRequest) -> EventStream {
            let is_user_round = request
                .messages
                .last()
                .is_some_and(|message| message.role == Role::User);
            self.requests.lock().unwrap().push(request);
            let events = if is_user_round {
                let id = format!("c{}", self.seq.fetch_add(1, Ordering::SeqCst) + 1);
                vec![
                    Ok(StreamEvent::ToolCall {
                        id,
                        name: "inspect".to_owned(),
                        input: json!({}),
                    }),
                    Ok(StreamEvent::Usage(Usage {
                        input: 10,
                        output: 5,
                        ..Usage::default()
                    })),
                    Ok(StreamEvent::Stop {
                        reason: StopReason::ToolUse,
                        category: None,
                    }),
                ]
            } else {
                vec![
                    Ok(StreamEvent::TextDelta("Done.".to_owned())),
                    Ok(StreamEvent::Usage(Usage {
                        input: 8,
                        output: 4,
                        ..Usage::default()
                    })),
                    Ok(StreamEvent::Stop {
                        reason: StopReason::End,
                        category: None,
                    }),
                ]
            };
            Box::pin(futures::stream::iter(events))
        }
    }

    let log = Arc::new(HookLog::default());
    let (tool, seen) = InspectTool::new("inspect");
    let connector = Arc::new(ConcurrentConnector::default());
    let store = Arc::new(MemoryStore::new(16));
    let server = LiveServer::builder(ScopedHost {
        log: Arc::clone(&log),
    })
    .provider(
        ProviderConfig::new("fake", connector.clone()).models(vec![ModelInfo::new("model-a", "A")]),
    )
    .tool(tool)
    .store(store.clone())
    .transcripts(store.clone())
    .build()
    .unwrap();

    // 401 unauthorized and 403 forbidden across routes before body is read.
    for path in ["/config", "/chat", "/tools", "/history"] {
        let method = if path == "/chat" || path == "/tools" {
            "POST"
        } else {
            "GET"
        };
        let unauth = Request::builder()
            .method(method)
            .uri(path)
            .body(Body::from("{not-even-json"))
            .unwrap();
        let res_401 = server.handle(unauth, None).await;
        assert_eq!(res_401.status(), StatusCode::UNAUTHORIZED, "{path} 401");
        assert_eq!(body_json(res_401).await, json!({ "error": "unauthorized" }));

        let forbidden = Request::builder()
            .method(method)
            .uri(path)
            .header("x-token", "readonly")
            .body(Body::from("{not-even-json"))
            .unwrap();
        let res_403 = server.handle(forbidden, None).await;
        assert_eq!(res_403.status(), StatusCode::FORBIDDEN, "{path} 403");
        assert_eq!(body_json(res_403).await, json!({ "error": "forbidden" }));
    }

    // Two distinct requests with different middleware Workspaces and auth Principals.
    let secret_a = "SUPER_SECRET_WORKSPACE_TOKEN_ALPHA_999";
    let secret_b = "SUPER_SECRET_WORKSPACE_TOKEN_BETA_888";

    let mut req_a = post_json(
        "/chat",
        &json!({ "model": "model-a", "prompt": "Hello alpha" }),
        &[("x-token", "alpha")],
    );
    req_a.extensions_mut().insert(Workspace {
        id: "ws-alpha".to_owned(),
        secret_token: secret_a.to_owned(),
    });
    // Middleware also inserts a placeholder Principal; AuthVerdict::AllowWith must override it.
    req_a.extensions_mut().insert(Principal {
        subject: "mw-placeholder".to_owned(),
        role: "guest".to_owned(),
    });

    let mut req_b = post_json(
        "/chat",
        &json!({ "model": "model-a", "prompt": "Hello beta" }),
        &[("x-token", "beta")],
    );
    req_b.extensions_mut().insert(Workspace {
        id: "ws-beta".to_owned(),
        secret_token: secret_b.to_owned(),
    });

    let (res_a, res_b) = tokio::join!(server.handle(req_a, None), server.handle(req_b, None));
    assert_eq!(res_a.status(), StatusCode::OK);
    assert_eq!(res_b.status(), StatusCode::OK);
    let wire_a = body_text(res_a).await;
    let wire_b = body_text(res_b).await;
    let start_id = |wire: &str| {
        let first: Json = serde_json::from_str(wire.lines().next().unwrap()).unwrap();
        first["conversationId"].as_str().unwrap().to_owned()
    };
    let conv_a = start_id(&wire_a);
    let conv_b = start_id(&wire_b);

    // Direct /tools also receives both middleware Workspace and auth Principal.
    let mut direct_req = post_json(
        "/tools",
        &json!({ "name": "inspect", "input": {} }),
        &[("x-token", "alpha")],
    );
    direct_req.extensions_mut().insert(Workspace {
        id: "ws-direct".to_owned(),
        secret_token: secret_a.to_owned(),
    });
    let direct_res = server.handle(direct_req, None).await;
    assert_eq!(direct_res.status(), StatusCode::OK);
    let direct_body = body_text(direct_res).await;

    // Verify every hook saw the merged auth Principal.
    assert!(
        log.identify_saw_principal
            .lock()
            .unwrap()
            .contains(&Some("user-alpha".to_owned()))
    );
    assert!(
        log.rate_limit_saw_principal
            .lock()
            .unwrap()
            .contains(&Some("user-alpha".to_owned()))
    );
    assert!(
        log.turn_options_saw_principal
            .lock()
            .unwrap()
            .contains(&Some("user-alpha".to_owned()))
    );
    assert!(
        log.context_saw_principal
            .lock()
            .unwrap()
            .contains(&Some("user-alpha".to_owned()))
    );

    // Verify tools saw exact per-request extensions with zero cross-request leakage.
    let calls = seen.lock().unwrap();
    assert_eq!(calls.len(), 3);
    let alpha_chat = calls
        .iter()
        .find(|c| !c.direct && c.owner.as_deref() == Some("user-alpha"))
        .expect("alpha chat call");
    let beta_chat = calls
        .iter()
        .find(|c| !c.direct && c.owner.as_deref() == Some("user-beta"))
        .expect("beta chat call");
    let alpha_direct = calls.iter().find(|c| c.direct).expect("alpha direct call");

    assert_eq!(
        alpha_chat.workspace.as_ref().map(|w| w.id.as_str()),
        Some("ws-alpha")
    );
    assert_eq!(
        alpha_chat.principal.as_ref().map(|p| p.role.as_str()),
        Some("role-alpha")
    );
    assert_eq!(
        beta_chat.workspace.as_ref().map(|w| w.id.as_str()),
        Some("ws-beta")
    );
    assert_eq!(
        beta_chat.principal.as_ref().map(|p| p.role.as_str()),
        Some("role-beta")
    );
    assert_eq!(
        alpha_direct.workspace.as_ref().map(|w| w.id.as_str()),
        Some("ws-direct")
    );
    assert_eq!(
        alpha_direct.principal.as_ref().map(|p| p.subject.as_str()),
        Some("user-alpha")
    );

    // Security invariant: secret tokens NEVER appear in connector requests, wire streams,
    // stored history records, stored transcripts, turn reports, or Debug strings!
    let connector_dump = format!("{:?}", connector.requests.lock().unwrap());
    let records_a = serde_json::to_string(
        &store
            .read(&conv_a, OwnerScope::Owned(Some("user-alpha")))
            .unwrap(),
    )
    .unwrap();
    let records_b = serde_json::to_string(
        &store
            .read(&conv_b, OwnerScope::Owned(Some("user-beta")))
            .unwrap(),
    )
    .unwrap();
    let transcript_a = format!("{:?}", store.load(&conv_a, Some("user-alpha")).unwrap());
    let transcript_b = format!("{:?}", store.load(&conv_b, Some("user-beta")).unwrap());
    let reports_dump = format!("{:?}", log.reports.lock().unwrap());

    for secret in [
        secret_a,
        secret_b,
        "ws-alpha",
        "ws-beta",
        "role-alpha",
        "role-beta",
    ] {
        assert!(
            !connector_dump.contains(secret),
            "leaked into connector: {secret}"
        );
        assert!(!wire_a.contains(secret), "leaked into wire_a: {secret}");
        assert!(!wire_b.contains(secret), "leaked into wire_b: {secret}");
        assert!(
            !direct_body.contains(secret),
            "leaked into direct_body: {secret}"
        );
        assert!(
            !records_a.contains(secret),
            "leaked into records_a: {secret}"
        );
        assert!(
            !records_b.contains(secret),
            "leaked into records_b: {secret}"
        );
        assert!(
            !transcript_a.contains(secret),
            "leaked into transcript_a: {secret}"
        );
        assert!(
            !transcript_b.contains(secret),
            "leaked into transcript_b: {secret}"
        );
        assert!(
            !reports_dump.contains(secret),
            "leaked into reports: {secret}"
        );
        for call in calls.iter() {
            assert!(
                !call.ctx_debug.contains(secret),
                "leaked into ToolContext Debug: {secret}"
            );
        }
    }
}

#[tokio::test]
async fn public_tools_receive_middleware_extensions_but_no_auth_extensions_or_owner() {
    struct RejectingHost;
    impl Host for RejectingHost {
        fn authorize(&self, _request: &RequestInfo) -> AuthVerdict {
            AuthVerdict::allow_with(RequestExtensions::with(Principal {
                subject: "should-not-run".to_owned(),
                role: "admin".to_owned(),
            }))
        }
        fn identify(&self, _request: &RequestInfo) -> Option<String> {
            Some("should-not-run".to_owned())
        }
        fn identifies_callers(&self) -> bool {
            true
        }
    }

    let (tool, seen) = InspectTool::new("inspect");
    let server = LiveServer::builder(RejectingHost)
        .tool(tool)
        .tools_access(Access::Public)
        .build()
        .unwrap();

    let mut req = post_json("/tools", &json!({ "name": "inspect", "input": {} }), &[]);
    req.extensions_mut().insert(Workspace {
        id: "ws-public".to_owned(),
        secret_token: "pub-token".to_owned(),
    });
    let res = server.handle(req, None).await;
    assert_eq!(res.status(), StatusCode::OK);

    let obs = seen.lock().unwrap().pop().unwrap();
    assert!(obs.direct);
    assert_eq!(obs.owner, None);
    assert_eq!(obs.principal, None);
    assert_eq!(
        obs.workspace.as_ref().map(|w| w.id.as_str()),
        Some("ws-public")
    );
}
