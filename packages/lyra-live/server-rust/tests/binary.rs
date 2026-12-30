//! The `lyra-live-server` program itself: what it refuses to start with, and its password, its
//! limits and its end on SIGTERM over real connections.
#![cfg(unix)]

use std::io::{BufRead, BufReader};
use std::process::{Child, ChildStderr, Command, ExitStatus, Stdio};
use std::time::{Duration, Instant};

use reqwest::{Client, StatusCode};
use serde_json::{Value, json};

const PASSWORD: (&str, &str) = ("LYRA_LIVE_PASSWORD", "correct horse");
const SECRET: (&str, &str) = (
    "LYRA_LIVE_SESSION_SECRET",
    "0123456789abcdef0123456789abcdef",
);

/// A started server, stopped when the test ends.
struct Program {
    child: Child,
    log: BufReader<ChildStderr>,
    base: String,
}

fn command(env: &[(&str, &str)]) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_lyra-live-server"));
    for (name, _) in std::env::vars().filter(|(name, _)| name.starts_with("LYRA_LIVE_")) {
        command.env_remove(name);
    }
    command
        .envs([("LYRA_LIVE_FAKE_REPLY", "ok"), ("LYRA_LIVE_PORT", "0")])
        .envs(env.iter().copied())
        .stderr(Stdio::piped());
    command
}

impl Program {
    fn start(env: &[(&str, &str)]) -> Self {
        let mut child = command(env).spawn().unwrap();
        let mut log = BufReader::new(child.stderr.take().unwrap());
        let mut line = String::new();
        log.read_line(&mut line).unwrap();
        let listening: Value = serde_json::from_str(&line).expect(&line);
        let address = listening["address"].as_str().unwrap();
        let path = listening["basePath"].as_str().unwrap();
        let base = format!("http://{address}{path}");
        Self { child, log, base }
    }

    async fn post(&self, path: &str, headers: &[(&str, &str)], body: Value) -> reqwest::Response {
        let mut request = Client::new()
            .post(format!("{}{path}", self.base))
            .header("content-type", "application/json")
            .body(body.to_string());
        for (name, value) in headers {
            request = request.header(*name, *value);
        }
        request.send().await.unwrap()
    }

    /// The status of a question, after its answer has ended.
    async fn ask(&self, headers: &[(&str, &str)]) -> (StatusCode, bool) {
        let body = json!({ "model": "fake-model", "prompt": "hi" });
        let response = self.post("/chat", headers, body).await;
        let waits = response.headers().contains_key("retry-after");
        let status = response.status();
        response.bytes().await.unwrap();
        (status, waits)
    }

    /// Asks it to stop; the exit status and what it logged since the start.
    fn stop(mut self) -> (ExitStatus, String) {
        let pid = self.child.id().to_string();
        let sent = Command::new("kill").args(["-TERM", &pid]).status().unwrap();
        assert!(sent.success());
        let deadline = Instant::now() + Duration::from_secs(10);
        let status = loop {
            if let Some(status) = self.child.try_wait().unwrap() {
                break status;
            }
            assert!(Instant::now() < deadline, "SIGTERM did not stop the server");
            std::thread::sleep(Duration::from_millis(10));
        };
        let mut log = String::new();
        std::io::Read::read_to_string(&mut self.log, &mut log).unwrap();
        (status, log)
    }
}

impl Drop for Program {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[test]
fn it_does_not_start_with_half_a_password_a_short_secret_or_a_limit_that_is_no_number() {
    for (env, reason) in [
        (vec![PASSWORD], "LYRA_LIVE_SESSION_SECRET"),
        (vec![SECRET], "LYRA_LIVE_PASSWORD"),
        (
            vec![PASSWORD, ("LYRA_LIVE_SESSION_SECRET", "short")],
            "at least 32 characters",
        ),
        (
            vec![("LYRA_LIVE_TURNS_PER_HOUR", "many")],
            "LYRA_LIVE_TURNS_PER_HOUR must be a number",
        ),
        (
            vec![("LYRA_LIVE_STATEFUL", "1")],
            "LYRA_LIVE_SHARED_HISTORY=1",
        ),
        (vec![("LYRA_LIVE_FAKE_REPLY", "")], "at least one provider"),
        (
            vec![
                ("LYRA_LIVE_OPENAI_API_KEY", "dummy"),
                ("LYRA_LIVE_OPENAI_API", "invalid"),
            ],
            "LYRA_LIVE_OPENAI_API",
        ),
    ] {
        let output = command(&env).output().unwrap();
        let said = String::from_utf8(output.stderr).unwrap();
        assert_eq!(output.status.code(), Some(1), "{said}");
        assert!(said.contains(reason), "{said}");
        assert!(!said.contains(PASSWORD.1), "{said}");
    }
}

#[tokio::test]
async fn openai_gateway_uses_chat_unless_responses_is_requested() {
    use axum::{Router, routing::post};
    let app = Router::new()
        .route("/responses", post(|bytes: bytes::Bytes| async move {
            let body: Value = serde_json::from_slice(&bytes).unwrap();
            assert_eq!(body["reasoning"]["effort"], "max");
            assert!(!body.to_string().contains("prompt_cache_breakpoint"));
            "data: {\"type\":\"response.completed\",\"response\":{\"output\":[{\"type\":\"message\",\"content\":[{\"type\":\"output_text\",\"text\":\"from-responses\"}]}]}}\n\n"
        }))
        .route("/chat/completions", post(|| async {
            "data: {\"choices\":[{\"delta\":{\"content\":\"from-chat\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n"
        }));
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let server = tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    for (mode, expected) in [
        ("", "from-chat"),
        ("chat-completions", "from-chat"),
        ("responses", "from-responses"),
    ] {
        let program = Program::start(&[
            ("LYRA_LIVE_FAKE_REPLY", ""),
            ("LYRA_LIVE_OPENAI_API_KEY", "dummy"),
            ("LYRA_LIVE_OPENAI_MODELS", "gpt-6.3-astra"),
            ("LYRA_LIVE_OPENAI_BASE_URL", &url),
            ("LYRA_LIVE_OPENAI_API", mode),
        ]);
        let mut body = json!({"model":"gpt-6.3-astra","prompt":"hi"});
        if mode == "responses" {
            body["effort"] = json!("max");
        }
        let answer = program.post("/chat", &[], body).await.text().await.unwrap();
        assert!(answer.contains(expected), "{mode}: {answer}");
        assert!(program.stop().0.success());
    }
    server.abort();
}

#[tokio::test(flavor = "multi_thread")]
async fn a_password_guards_every_route_and_a_foreign_page_cannot_sign_in() {
    let program = Program::start(&[
        PASSWORD,
        SECRET,
        ("LYRA_LIVE_BASE_PATH", "api/live/"),
        ("LYRA_LIVE_LOGIN_ORIGIN", "https://app.example"),
        ("LYRA_LIVE_HISTORY", "memory"),
        ("LYRA_LIVE_SHARED_HISTORY", "1"),
    ]);
    assert!(program.base.ends_with("/api/live"));
    let health = reqwest::get(format!("{}/health", program.base)).await;
    assert_eq!(health.unwrap().status(), 200);
    for path in ["/config", "/history", "/history/conversation-1"] {
        let response = reqwest::get(format!("{}{path}", program.base)).await;
        assert_eq!(response.unwrap().status(), 401, "{path}");
    }
    for path in ["/chat", "/tools", "/history", "/dashboard-result"] {
        let response = program.post(path, &[], json!({})).await;
        assert_eq!(response.status(), 401, "{path}");
    }
    let sign_in = json!({ "password": PASSWORD.1 });
    let foreign = [("origin", "https://evil.example")];
    let refused = program.post("/login", &foreign, sign_in.clone()).await;
    assert_eq!(refused.status(), 403);
    let wrong = program.post("/login", &[], json!({ "password": "wrong" }));
    assert_eq!(wrong.await.status(), 401);
    let own = [("origin", "https://app.example")];
    let admitted = program.post("/login", &own, sign_in).await;
    assert_eq!(admitted.status(), 200);
    let cookie = admitted.headers()["set-cookie"].to_str().unwrap();
    assert!(cookie.contains("HttpOnly; SameSite=Strict") && cookie.ends_with("Secure"));
    let cookie = cookie.split(';').next().unwrap();
    assert_eq!(program.ask(&[("cookie", cookie)]).await.0, 200);
    let forged = format!("{cookie}x");
    assert_eq!(program.ask(&[("cookie", &forged)]).await.0, 401);

    let (status, log) = program.stop();
    assert!(status.success(), "{status}");
    assert!(log.contains(r#"{"event":"login_failed"}"#), "{log}");
    assert!(log.contains(r#""event":"turn""#), "{log}");
    assert!(!log.contains("correct horse") && !log.contains("wrong\""));
}

#[tokio::test(flavor = "multi_thread")]
async fn hourly_limits_hold_for_each_address() {
    let program = Program::start(&[
        ("LYRA_LIVE_TRUST_PROXY", "1"),
        ("LYRA_LIVE_TURNS_PER_HOUR", "1"),
        ("LYRA_LIVE_TOOLS_PER_HOUR", "1"),
    ]);
    let first = [("x-real-ip", "192.0.2.1")];
    let second = [("x-real-ip", "192.0.2.2")];
    assert_eq!(program.ask(&first).await, (StatusCode::OK, false));
    let refused = (StatusCode::TOO_MANY_REQUESTS, true);
    assert_eq!(program.ask(&first).await, refused);
    assert_eq!(program.ask(&second).await, (StatusCode::OK, false));
    let tool = json!({ "name": "unknown", "input": {} });
    for (headers, status) in [(first, 404), (first, 429), (second, 404)] {
        let response = program.post("/tools", &headers, tool.clone()).await;
        assert_eq!(response.status(), status, "{headers:?}");
    }
}

/// Answers every connection with 401, as a provider that refuses the key.
fn refusing_provider() -> u16 {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for mut stream in listener.incoming().flatten() {
            let mut request = BufReader::new(stream.try_clone().unwrap());
            let mut line = String::new();
            while request.read_line(&mut line).is_ok_and(|read| read > 2) {
                line.clear();
            }
            let _ = std::io::Write::write_all(
                &mut stream,
                b"HTTP/1.1 401 Unauthorized\r\ncontent-length: 0\r\nconnection: close\r\n\r\n",
            );
        }
    });
    port
}

#[tokio::test(flavor = "multi_thread")]
async fn without_ca_certificates_it_starts_with_a_warning_and_only_https_fails() {
    let port = refusing_provider();
    for (scheme, code) in [("http", "provider-auth"), ("https", "network")] {
        let url = format!("{scheme}://127.0.0.1:{port}");
        let program = Program::start(&[
            ("SSL_CERT_FILE", "/nonexistent/certificates.pem"),
            ("SSL_CERT_DIR", "/nonexistent/certificates"),
            ("LYRA_LIVE_FAKE_REPLY", ""),
            ("LYRA_LIVE_ANTHROPIC_API_KEY", "dummy"),
            ("LYRA_LIVE_ANTHROPIC_MODELS", "a-model"),
            ("LYRA_LIVE_ANTHROPIC_BASE_URL", &url),
        ]);
        let body = json!({ "model": "a-model", "prompt": "hi" });
        let answer = program.post("/chat", &[], body).await.text().await.unwrap();
        assert!(answer.contains(&format!(r#""code":"{code}""#)), "{answer}");
        let (status, log) = program.stop();
        assert!(status.success(), "{status}");
        assert_eq!(log.matches("ca_certificates_missing").count(), 1, "{log}");
        assert!(log.contains("ca-certificates"), "{log}");
    }
}
