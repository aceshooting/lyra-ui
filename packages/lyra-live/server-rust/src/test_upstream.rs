//! A local upstream that stays silent for a while on the paused clock, for connector tests.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::mpsc;
use std::time::Duration;

use futures::TryStreamExt;
use tokio::sync::oneshot;

use crate::connector::{Connector, ModelRequest, ProviderError, StreamEvent};
use crate::types::{Message, Reasoning, Role};

/// What the connector made by `connect` (given the upstream's URL) streams when the upstream
/// answers `reply` only after `silence`. Needs `#[tokio::test(start_paused = true)]`.
pub(crate) async fn events_after<C: Connector>(
    silence: Duration,
    connect: impl FnOnce(String) -> C,
    reply: &'static str,
) -> Result<Vec<StreamEvent>, ProviderError> {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let (asked, was_asked) = oneshot::channel();
    let (answer, may_answer) = mpsc::channel::<()>();
    // While a blocking task runs, the paused clock only moves when told to; so this one lasts
    // until the client is done.
    let upstream = tokio::task::spawn_blocking(move || {
        let (socket, _) = listener.accept().unwrap();
        let mut request = BufReader::new(socket);
        let mut length = 0_usize;
        loop {
            let mut line = String::new();
            request.read_line(&mut line).unwrap();
            let line = line.trim_end().to_ascii_lowercase();
            if line.is_empty() {
                break;
            }
            if let Some(value) = line.strip_prefix("content-length:") {
                length = value.trim().parse().unwrap();
            }
        }
        request.read_exact(&mut vec![0; length]).unwrap();
        asked.send(()).unwrap();
        may_answer.recv().unwrap();
        // A client that gave up reports it itself.
        let _ = write!(
            request.get_mut(),
            "HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ncontent-length: {}\r\n\r\n{reply}",
            reply.len()
        );
        let _ = may_answer.recv();
    });
    let request = ModelRequest {
        model: "model-a".into(),
        system: "S".into(),
        messages: vec![Message::text(Role::User, "Hi")],
        tools: vec![],
        max_tokens: 100,
        effort: None,
        reasoning: Reasoning::Off,
        server_tools: false,
        prompt_cache_key: None,
    };
    let events = tokio::spawn(connect(url).stream(request).try_collect::<Vec<_>>());
    was_asked.await.unwrap();
    tokio::time::advance(silence).await;
    answer.send(()).unwrap();
    let events = events.await.unwrap();
    drop(answer);
    upstream.await.unwrap();
    events
}
