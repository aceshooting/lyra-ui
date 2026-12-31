//! Replays every `lyra-live/1` conformance transcript in `packages/lyra-live/protocol/fixtures/`
//! against [`LiveServer`], configured as each fixture's `server` says, and validates every
//! response body and stream event against the protocol's JSON schemas.
//!
//! This server always validates dashboards in the client, so `server-dashboard.json` (which
//! needs lyra-gen on the server) is skipped, and the other fixtures that declare
//! `dashboardValidation: "server"` (none of which renders a dashboard) expect `"client"` in their
//! `/config` body instead.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::http::Request;
use futures::StreamExt;
use lyra_live_server::{
    AuthVerdict, BoxFuture, ConversationStore, Effort, Host, Json, Limits, LiveServer, MemoryStore,
    ModelInfo, ProviderConfig, Reasoning, RequestInfo, ScriptedConnector, Tool, ToolContext,
    ToolError, ToolOutput, validate_history_record,
};
use serde_json::{Map, json};
use tokio::sync::watch;

const SKIPPED: [&str; 1] = ["server-dashboard.json"];
const ORIGIN: &str = "https://conformance.example";

fn protocol_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../protocol")
}

/// Every schema with `common.schema.json`'s `$defs` inlined under a `common-` prefix.
fn validators() -> HashMap<&'static str, jsonschema::Validator> {
    let read = |name: &str| std::fs::read_to_string(protocol_dir().join(name)).unwrap();
    let common: Json = serde_json::from_str(
        &read("common.schema.json").replace("\"#/$defs/", "\"#/$defs/common-"),
    )
    .unwrap();
    let common_defs = common["$defs"].as_object().unwrap().clone();
    let names = [
        "config",
        "event",
        "error",
        "history-record",
        "history-summary",
        "tool-response",
    ];
    names
        .into_iter()
        .map(|name| {
            let text = read(&format!("{name}.schema.json"))
                .replace("common.schema.json#/$defs/", "#/$defs/common-");
            let mut schema: Json = serde_json::from_str(&text).unwrap();
            let defs = schema
                .as_object_mut()
                .unwrap()
                .entry("$defs")
                .or_insert_with(|| json!({}));
            for (key, value) in &common_defs {
                defs[format!("common-{key}")] = value.clone();
            }
            (
                name,
                jsonschema::validator_for(&schema).unwrap_or_else(|e| panic!("{name}: {e}")),
            )
        })
        .collect()
}

fn check(validators: &HashMap<&str, jsonschema::Validator>, schema: &str, value: &Json, at: &str) {
    let validator = &validators[schema];
    let errors: Vec<String> = validator
        .iter_errors(value)
        .map(|e| format!("{} at {}", e, e.instance_path()))
        .collect();
    assert!(
        errors.is_empty(),
        "{at}: {schema} schema: {errors:?}\n{value}"
    );
}

#[derive(Debug)]
struct FixtureHost {
    header: String,
    value: String,
}

impl Host for FixtureHost {
    fn authorize(&self, request: &RequestInfo) -> AuthVerdict {
        if request.header(&self.header) == Some(self.value.as_str()) {
            AuthVerdict::Allow
        } else {
            AuthVerdict::Unauthorized
        }
    }
}

#[derive(Debug)]
struct FixtureTool {
    name: String,
    description: String,
    schema: Json,
    output: Json,
    error: Option<String>,
}

impl Tool for FixtureTool {
    fn name(&self) -> &str {
        &self.name
    }
    fn description(&self) -> &str {
        &self.description
    }
    fn input_schema(&self) -> &Json {
        &self.schema
    }
    fn run<'a>(
        &'a self,
        _input: Json,
        _ctx: ToolContext,
    ) -> BoxFuture<'a, Result<ToolOutput, ToolError>> {
        Box::pin(async move {
            match &self.error {
                Some(message) => Err(ToolError::Guided(message.clone())),
                None => Ok(ToolOutput::new(self.output.clone())),
            }
        })
    }
}

fn server_for(fixture: &Json) -> LiveServer {
    let server = &fixture["server"];
    let host = FixtureHost {
        header: server["auth"]["header"].as_str().unwrap().to_owned(),
        value: server["auth"]["value"].as_str().unwrap().to_owned(),
    };
    let rounds: Vec<Vec<Json>> = serde_json::from_value(fixture["model"].clone()).unwrap();
    let connector = Arc::new(ScriptedConnector::new("fixture", rounds));
    let mut builder = LiveServer::builder(host).shared_history(true);
    for entry in server["providers"].as_array().unwrap() {
        let models: Vec<ModelInfo> = entry["models"]
            .as_array()
            .unwrap()
            .iter()
            .map(|m| {
                let mut model =
                    ModelInfo::new(m["id"].as_str().unwrap(), m["label"].as_str().unwrap_or(""));
                if let Some(efforts) = m.get("efforts").and_then(Json::as_array) {
                    model.efforts = efforts
                        .iter()
                        .filter_map(|e| e.as_str().and_then(Effort::parse))
                        .collect();
                }
                if let Some(tags) = m.get("tags").and_then(Json::as_array) {
                    model.tags = tags
                        .iter()
                        .filter_map(|t| t.as_str().map(str::to_owned))
                        .collect();
                }
                model
            })
            .collect();
        let mut config = ProviderConfig::new(entry["id"].as_str().unwrap(), connector.clone())
            .label(entry["label"].as_str().unwrap())
            .models(models)
            .data_leaves_host(entry["dataLeavesHost"].as_bool().unwrap());
        if let Some(efforts) = entry.get("efforts").and_then(Json::as_array) {
            config = config.efforts(
                efforts
                    .iter()
                    .filter_map(|e| e.as_str().and_then(Effort::parse))
                    .collect(),
            );
        }
        if let Some(model) = entry.get("defaultModel").and_then(Json::as_str) {
            config = config.default_model(model);
        }
        if let Some(effort) = entry
            .get("defaultEffort")
            .and_then(Json::as_str)
            .and_then(Effort::parse)
        {
            config = config.default_effort(effort);
        }
        builder = builder.provider(config);
    }
    for tool in server["tools"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|t| t.is_object())
    {
        builder = builder.tool(Arc::new(FixtureTool {
            name: tool["name"].as_str().unwrap().to_owned(),
            description: tool["description"].as_str().unwrap().to_owned(),
            schema: tool["inputSchema"].clone(),
            output: tool.get("output").cloned().unwrap_or(Json::Null),
            error: tool.get("error").and_then(Json::as_str).map(str::to_owned),
        }));
    }
    if let Some(surface) = server.get("surfaceId").and_then(Json::as_str) {
        builder = builder.surface_id(surface);
    }
    if let Some(origins) = server.get("allowedOrigins").and_then(Json::as_array) {
        builder = builder.allowed_origins(
            origins
                .iter()
                .map(|o| o.as_str().unwrap().to_owned())
                .collect(),
        );
    }
    if let Some(reasoning) = server.get("reasoning").and_then(Json::as_str) {
        builder = builder.reasoning(Reasoning::parse(reasoning).unwrap());
    }
    if let Some(limits) = server.get("limits").and_then(Json::as_object) {
        let mut set = Limits::default();
        for (key, value) in limits {
            let n = value.as_u64().unwrap();
            match key.as_str() {
                "toolTimeoutMs" => set.tool_timeout = Duration::from_millis(n),
                "directToolTimeoutMs" => set.direct_tool_timeout = Some(Duration::from_millis(n)),
                "dashboardVerdictTimeoutMs" => {
                    set.dashboard_verdict_timeout = Some(Duration::from_millis(n));
                }
                "maxToolCallsPerTurn" => {
                    set.max_tool_calls_per_turn = Some(usize::try_from(n).unwrap())
                }
                "maxTurnInputTokens" => set.max_turn_input_tokens = Some(n),
                "maxTurnOutputTokens" => set.max_turn_output_tokens = Some(n),
                "maxDirectToolOutputBytes" => {
                    set.max_direct_tool_output_bytes = Some(usize::try_from(n).unwrap());
                }
                "maxContextBytes" => set.max_context_bytes = usize::try_from(n).unwrap(),
                "maxTurns" => set.max_turns = n,
                "maxPromptChars" => set.max_prompt_chars = usize::try_from(n).unwrap(),
                "maxMessages" => set.max_messages = usize::try_from(n).unwrap(),
                "maxBodyBytes" => set.max_body_bytes = usize::try_from(n).unwrap(),
                other => panic!("unmapped fixture limit {other}"),
            }
        }
        builder = builder.limits(set);
    }
    let memory = Arc::new(MemoryStore::new(100));
    if server.get("history").and_then(Json::as_bool) == Some(true) {
        for record in server
            .get("store")
            .and_then(Json::as_array)
            .into_iter()
            .flatten()
        {
            let record = validate_history_record(record).expect("seed records are valid");
            memory.append(&record, None).unwrap();
        }
        builder = builder.store(memory.clone());
    }
    if server["stateful"].as_bool() == Some(true) {
        builder = builder.transcripts(memory);
    }
    builder.build().expect("fixture server builds")
}

/// A stream read in the background; `seen` waits until `count` events arrived.
struct Stream {
    events: watch::Receiver<(Vec<Json>, bool)>,
}

impl Stream {
    fn start(body: Body) -> Self {
        let (sender, events) = watch::channel((Vec::new(), false));
        tokio::spawn(async move {
            let mut stream = body.into_data_stream();
            let mut buffer = Vec::new();
            while let Some(chunk) = stream.next().await {
                let chunk = chunk.expect("the stream does not break off");
                buffer.extend_from_slice(&chunk);
                while let Some(end) = buffer.iter().position(|b| *b == b'\n') {
                    let line: Vec<u8> = buffer.drain(..=end).collect();
                    let event: Json = serde_json::from_slice(&line).expect("each line is JSON");
                    sender.send_modify(|(events, _)| events.push(event));
                }
            }
            assert!(
                buffer.iter().all(u8::is_ascii_whitespace),
                "stream ends with a newline"
            );
            sender.send_modify(|(_, done)| *done = true);
        });
        Self { events }
    }

    async fn seen(&mut self, count: usize) {
        let _ = self
            .events
            .wait_for(|(events, done)| *done || events.len() >= count)
            .await;
    }

    async fn finished(&mut self) -> Vec<Json> {
        // The reader drops its sender when it panics.
        let _ = self
            .events
            .wait_for(|(_, done)| *done)
            .await
            .expect("the stream reads to its end");
        self.events.borrow().0.clone()
    }

    fn member(&self, kind: &str, field: &str) -> Json {
        self.events
            .borrow()
            .0
            .iter()
            .find(|e| e["type"] == kind)
            .and_then(|e| e.get(field).cloned())
            .unwrap_or(Json::Null)
    }
}

fn resolve(value: &Json, streams: &HashMap<String, Stream>) -> Json {
    match value {
        Json::String(text) if text.starts_with("{{") && text.ends_with("}}") => {
            let reference: Vec<&str> = text[2..text.len() - 2].split('.').collect();
            streams[reference[0]].member(reference[1], reference[2])
        }
        Json::Array(items) => Json::Array(items.iter().map(|i| resolve(i, streams)).collect()),
        Json::Object(members) => Json::Object(
            members
                .iter()
                .map(|(k, v)| (k.clone(), resolve(v, streams)))
                .collect(),
        ),
        other => other.clone(),
    }
}

fn request_for(fixture: &Json, step: &Json, streams: &HashMap<String, Stream>) -> Request<Body> {
    let request = &step["request"];
    let mut builder = Request::builder()
        .method(request["method"].as_str().unwrap())
        .uri(format!("{ORIGIN}{}", request["path"].as_str().unwrap()));
    for (name, value) in request
        .get("headers")
        .and_then(Json::as_object)
        .into_iter()
        .flatten()
    {
        builder = builder.header(name.as_str(), value.as_str().unwrap());
    }
    if step.get("anonymous").and_then(Json::as_bool) != Some(true) {
        let auth = &fixture["server"]["auth"];
        builder = builder.header(
            auth["header"].as_str().unwrap(),
            auth["value"].as_str().unwrap(),
        );
    }
    let mut body = request
        .get("rawBody")
        .and_then(Json::as_str)
        .map(str::to_owned);
    if let Some(value) = request.get("body") {
        let mut value = resolve(value, streams);
        if let Some(generate) = request.get("generate") {
            let count = usize::try_from(generate["count"].as_u64().unwrap()).unwrap();
            let repeat = &generate["repeat"];
            let generated = match repeat {
                Json::String(text) => Json::String(text.repeat(count)),
                other => Json::Array(vec![other.clone(); count]),
            };
            value[&generate["pointer"].as_str().unwrap()[1..]] = generated;
        }
        body = Some(value.to_string());
    }
    builder
        .body(body.map_or_else(Body::empty, Body::from))
        .unwrap()
}

/// Drops the `<event type>.<field>` members a fixture marks volatile.
fn stable(events: &[Json], volatile: &[String]) -> Vec<Json> {
    events
        .iter()
        .map(|event| {
            let mut copy: Map<String, Json> = event.as_object().unwrap().clone();
            for entry in volatile {
                if let Some((kind, field)) = entry.split_once('.')
                    && copy.get("type").and_then(Json::as_str) == Some(kind)
                {
                    copy.remove(field);
                }
            }
            Json::Object(copy)
        })
        .collect()
}

fn schema_for_body(method: &str, path: &str, status: u16) -> Option<&'static str> {
    let path = path.split('?').next().unwrap_or(path);
    match (status, method) {
        (400.., _) => Some("error"),
        (200, "GET") if path == "/config" => Some("config"),
        (200, "POST") if path == "/tools" => Some("tool-response"),
        (200, "GET") if path == "/history" => Some("history-summary"),
        (200, "GET") if path.starts_with("/history/") => Some("history-record"),
        _ => None,
    }
}

async fn replay(file: &str, validators: &HashMap<&str, jsonschema::Validator>) {
    let dir = protocol_dir().join("fixtures");
    let mut fixture: Json =
        serde_json::from_str(&std::fs::read_to_string(dir.join(file)).unwrap()).unwrap();
    let server_side = fixture["server"]["dashboardValidation"] == "server";
    let volatile: Vec<String> =
        serde_json::from_value(fixture["volatile"].clone()).unwrap_or_default();
    let server = server_for(&fixture);
    let steps = fixture["steps"].as_array_mut().map(std::mem::take).unwrap();
    let mut streams: HashMap<String, Stream> = HashMap::new();
    let mut expected_streams: Vec<(String, String)> = Vec::new();
    for step in &steps {
        let id = step["id"].as_str().unwrap();
        let at = format!("{file} step {id}");
        if let Some(after) = step.get("afterEvent") {
            let index = usize::try_from(after["index"].as_u64().unwrap()).unwrap();
            streams
                .get_mut(after["step"].as_str().unwrap())
                .unwrap()
                .seen(index + 1)
                .await;
        } else {
            for stream in streams.values_mut() {
                stream.finished().await;
            }
        }
        let request = request_for(&fixture, step, &streams);
        let (method, path) = (
            request.method().to_string(),
            request.uri().path_and_query().unwrap().to_string(),
        );
        let response = tokio::time::timeout(Duration::from_secs(20), server.handle(request, None))
            .await
            .expect("answers");
        let expected = &step["response"];
        let status = response.status().as_u16();
        assert_eq!(
            u64::from(status),
            expected["status"].as_u64().unwrap(),
            "{at} status"
        );
        for (name, value) in expected
            .get("headers")
            .and_then(Json::as_object)
            .into_iter()
            .flatten()
        {
            let got = response
                .headers()
                .get(name.as_str())
                .and_then(|v| v.to_str().ok());
            assert_eq!(got, value.as_str(), "{at} header {name}");
        }
        if let Some(events) = expected.get("events").and_then(Json::as_str) {
            streams.insert(id.to_owned(), Stream::start(response.into_body()));
            expected_streams.push((id.to_owned(), events.to_owned()));
            continue;
        }
        let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .unwrap();
        match expected.get("body") {
            Some(want) => {
                let got: Json =
                    serde_json::from_slice(&bytes).unwrap_or_else(|_| panic!("{at}: JSON body"));
                let mut want = want.clone();
                if server_side && path == "/config" && status == 200 {
                    want["dashboardValidation"] = json!("client");
                }
                assert_eq!(got, want, "{at} body");
                if let Some(schema) = schema_for_body(&method, &path, status) {
                    match &got {
                        Json::Array(items) if schema.starts_with("history") => {
                            for item in items {
                                check(validators, schema, item, &at);
                            }
                        }
                        _ => check(validators, schema, &got, &at),
                    }
                }
            }
            None => assert!(bytes.is_empty(), "{at} has no body"),
        }
    }
    for (id, file_name) in expected_streams {
        let at = format!("{file} stream {id}");
        let got = streams.get_mut(&id).unwrap().finished().await;
        let want: Vec<Json> = std::fs::read_to_string(dir.join(&file_name))
            .unwrap()
            .lines()
            .filter(|l| !l.trim().is_empty())
            .map(|l| serde_json::from_str(l).unwrap())
            .collect();
        for event in &got {
            check(validators, "event", event, &at);
        }
        assert_eq!(stable(&got, &volatile), stable(&want, &volatile), "{at}");
        let turn_id = got[0]["turnId"].as_str().unwrap_or("");
        assert!(
            (8..=64).contains(&turn_id.len())
                && turn_id
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-'),
            "{at} turnId"
        );
    }
    for pair in fixture
        .get("same")
        .and_then(Json::as_array)
        .into_iter()
        .flatten()
    {
        let refs: Vec<Vec<&str>> = pair
            .as_array()
            .unwrap()
            .iter()
            .map(|r| r.as_str().unwrap().split('.').collect())
            .collect();
        let value = |r: &Vec<&str>| streams[r[0]].member(r[1], r[2]);
        assert_eq!(value(&refs[0]), value(&refs[1]), "{file}: {pair}");
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn replays_every_fixture() {
    let validators = validators();
    let mut files: Vec<String> = std::fs::read_dir(protocol_dir().join("fixtures"))
        .unwrap()
        .filter_map(|e| e.ok()?.file_name().into_string().ok())
        .filter(|name| name.ends_with(".json"))
        .collect();
    files.sort();
    assert!(
        files.len() >= 11,
        "protocol/fixtures holds the lyra-live/1 transcripts"
    );
    let mut replayed = 0;
    for file in &files {
        if SKIPPED.contains(&file.as_str()) {
            continue;
        }
        replay(file, &validators).await;
        replayed += 1;
    }
    assert_eq!(replayed, files.len() - SKIPPED.len());
}
