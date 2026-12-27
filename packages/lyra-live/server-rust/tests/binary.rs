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
    ] {
        let output = command(&env).output().unwrap();
        let said = String::from_utf8(output.stderr).unwrap();
        assert_eq!(output.status.code(), Some(1), "{said}");
        assert!(said.contains(reason), "{said}");
        assert!(!said.contains(PASSWORD.1), "{said}");
    }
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
