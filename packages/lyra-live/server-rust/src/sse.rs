//! A bounded Server-Sent Events decoder for provider streams. It accepts `\n`, `\r\n` and `\r`
//! line endings, ignores comments and unknown fields, and refuses an event over the byte limit.

use std::collections::VecDeque;

use bytes::Bytes;
use futures::{Stream, StreamExt};

/// One decoded event.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SseEvent {
    /// The `event` field, `message` when absent.
    pub event: String,
    /// The `data` lines joined with `\n`.
    pub data: String,
}

/// Why decoding stopped.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SseError {
    /// The body failed to arrive.
    Body,
    /// One event exceeded the byte limit.
    TooLarge,
}

/// The default per-event byte ceiling.
pub const DEFAULT_MAX_EVENT_BYTES: usize = 1_048_576;

#[derive(Debug, Default)]
struct Pending {
    event: String,
    data: Vec<String>,
    bytes: usize,
}

/// An incremental decoder: feed byte chunks, take complete events.
#[derive(Debug)]
pub struct SseDecoder {
    buffer: Vec<u8>,
    pending: Pending,
    gap_bytes: usize,
    limit: usize,
    after_cr: bool,
    /// Whether the first line, which may start with a byte order mark, was read.
    started: bool,
}

impl SseDecoder {
    /// A decoder refusing events over `limit` bytes.
    #[must_use]
    pub fn new(limit: usize) -> Self {
        Self {
            buffer: Vec::new(),
            pending: Pending::default(),
            gap_bytes: 0,
            limit,
            after_cr: false,
            started: false,
        }
    }

    /// Feeds a chunk and returns the events it completed.
    ///
    /// # Errors
    ///
    /// [`SseError::TooLarge`] when an event or an unterminated line grows past the limit.
    pub fn feed(&mut self, chunk: &[u8]) -> Result<Vec<SseEvent>, SseError> {
        let mut events = Vec::new();
        for &byte in chunk {
            if self.after_cr {
                self.after_cr = false;
                if byte == b'\n' {
                    continue;
                }
            }
            match byte {
                b'\n' | b'\r' => {
                    self.after_cr = byte == b'\r';
                    let line = std::mem::take(&mut self.buffer);
                    if let Some(event) = self.line(&line)? {
                        events.push(event);
                    }
                }
                _ => {
                    self.buffer.push(byte);
                    if self.pending.bytes.saturating_add(self.buffer.len()) > self.limit {
                        return Err(SseError::TooLarge);
                    }
                }
            }
        }
        Ok(events)
    }

    /// Ends the input: an unterminated last line and event still count.
    ///
    /// # Errors
    ///
    /// [`SseError::TooLarge`] as for [`SseDecoder::feed`].
    pub fn finish(&mut self) -> Result<Option<SseEvent>, SseError> {
        let line = std::mem::take(&mut self.buffer);
        if !line.is_empty()
            && let Some(event) = self.line(&line)?
        {
            return Ok(Some(event));
        }
        Ok(self.flush())
    }

    /// The finished event, or `None` without a `data` line: such an event is not sent.
    fn flush(&mut self) -> Option<SseEvent> {
        let pending = std::mem::take(&mut self.pending);
        (!pending.data.is_empty()).then(|| SseEvent {
            event: if pending.event.is_empty() {
                "message".to_owned()
            } else {
                pending.event
            },
            data: pending.data.join("\n"),
        })
    }

    fn line(&mut self, raw: &[u8]) -> Result<Option<SseEvent>, SseError> {
        let raw = if std::mem::replace(&mut self.started, true) {
            raw
        } else {
            raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(raw)
        };
        if raw.is_empty() {
            let pending_bytes = self.pending.bytes;
            if let Some(event) = self.flush() {
                self.gap_bytes = 0;
                return Ok(Some(event));
            }
            self.gap_bytes = self
                .gap_bytes
                .saturating_add(pending_bytes)
                .saturating_add(1);
            if self.gap_bytes > self.limit {
                return Err(SseError::TooLarge);
            }
            return Ok(None);
        }
        self.pending.bytes = self
            .pending
            .bytes
            .saturating_add(raw.len().saturating_add(1));
        if self.pending.bytes > self.limit {
            return Err(SseError::TooLarge);
        }
        if raw[0] == b':' {
            return Ok(None);
        }
        let line = String::from_utf8_lossy(raw);
        let (field, value) = match line.split_once(':') {
            Some((field, value)) => (field, value.strip_prefix(' ').unwrap_or(value)),
            None => (line.as_ref(), ""),
        };
        match field {
            "data" => self.pending.data.push(value.to_owned()),
            "event" => value.clone_into(&mut self.pending.event),
            _ => {}
        }
        Ok(None)
    }
}

/// Decodes a byte stream into events; the stream ends after the first error.
pub fn decode<S, E>(body: S, limit: usize) -> impl Stream<Item = Result<SseEvent, SseError>> + Send
where
    S: Stream<Item = Result<Bytes, E>> + Send + Unpin + 'static,
{
    let state = (
        body,
        SseDecoder::new(limit),
        VecDeque::<SseEvent>::new(),
        false,
    );
    futures::stream::unfold(
        state,
        |(mut body, mut decoder, mut ready, done)| async move {
            loop {
                if let Some(event) = ready.pop_front() {
                    return Some((Ok(event), (body, decoder, ready, done)));
                }
                if done {
                    return None;
                }
                match body.next().await {
                    Some(Ok(chunk)) => match decoder.feed(&chunk) {
                        Ok(events) => ready.extend(events),
                        Err(error) => return Some((Err(error), (body, decoder, ready, true))),
                    },
                    Some(Err(_)) => {
                        return Some((Err(SseError::Body), (body, decoder, ready, true)));
                    }
                    None => match decoder.finish() {
                        Ok(Some(event)) => {
                            return Some((Ok(event), (body, decoder, VecDeque::new(), true)));
                        }
                        Ok(None) => return None,
                        Err(error) => return Some((Err(error), (body, decoder, ready, true))),
                    },
                }
            }
        },
    )
}

#[cfg(test)]
mod tests {
    use std::convert::Infallible;

    use super::*;

    #[test]
    fn decodes_events_across_chunks_and_line_endings() {
        let mut decoder = SseDecoder::new(DEFAULT_MAX_EVENT_BYTES);
        let mut events = decoder.feed(b"event: a\r\ndata: 1\r").unwrap();
        events.extend(
            decoder
                .feed(b"\n\r\n: comment\ndata: x\ndata:y\n\n")
                .unwrap(),
        );
        assert_eq!(
            events,
            vec![
                SseEvent {
                    event: "a".into(),
                    data: "1".into()
                },
                SseEvent {
                    event: "message".into(),
                    data: "x\ny".into()
                },
            ]
        );
        assert_eq!(decoder.feed(b"data: tail").unwrap(), vec![]);
        assert_eq!(
            decoder.finish().unwrap(),
            Some(SseEvent {
                event: "message".into(),
                data: "tail".into()
            })
        );
    }

    #[test]
    fn skips_events_without_data_and_a_leading_byte_order_mark() {
        let mut decoder = SseDecoder::new(DEFAULT_MAX_EVENT_BYTES);
        let events = decoder
            .feed(b"\xef\xbb\xbfevent: a\ndata: 1\n\nevent: ping\n\nid: 7\n\ndata\n\n")
            .unwrap();
        assert_eq!(
            events,
            vec![
                SseEvent {
                    event: "a".into(),
                    data: "1".into()
                },
                SseEvent {
                    event: "message".into(),
                    data: String::new()
                },
            ]
        );
    }

    #[test]
    fn refuses_an_event_over_the_limit() {
        let mut decoder = SseDecoder::new(8);
        assert_eq!(decoder.feed(b"data: 0123456789\n"), Err(SseError::TooLarge));
    }

    #[test]
    fn counts_comments_and_unterminated_line_against_pending_budget() {
        // Comment lines inside an event count toward the byte limit.
        let mut decoder = SseDecoder::new(20);
        assert_eq!(decoder.feed(b": 1234567890\n"), Ok(vec![]));
        assert_eq!(decoder.feed(b"data: abcdef\n"), Err(SseError::TooLarge));

        // Unterminated line cannot buffer a second `limit` past already-pending bytes.
        let mut decoder = SseDecoder::new(16);
        assert_eq!(decoder.feed(b"data: 1234\n"), Ok(vec![]));
        // pending.bytes is 11; 5 more bytes fit (16), the 6th fails before any newline.
        assert_eq!(decoder.feed(b"data:"), Ok(vec![]));
        assert_eq!(decoder.feed(b"x"), Err(SseError::TooLarge));

        // Repeated comment-only gaps separated by blank lines are bounded too.
        let mut decoder = SseDecoder::new(32);
        let mut failed = false;
        for _ in 0..10 {
            if decoder.feed(b": ping\n\n") == Err(SseError::TooLarge) {
                failed = true;
                break;
            }
        }
        assert!(failed, "comment-only keepalive flood must fail");
    }

    #[tokio::test]
    async fn decode_stream_drains_multiple_events_per_chunk_in_order() {
        let mut payload = String::new();
        for i in 0..100 {
            payload.push_str(&format!("data: {i}\n\n"));
        }
        let chunks: Vec<Result<Bytes, Infallible>> = vec![Ok(Bytes::from(payload))];
        let events: Vec<SseEvent> = decode(futures::stream::iter(chunks), DEFAULT_MAX_EVENT_BYTES)
            .map(|r| r.unwrap())
            .collect()
            .await;
        assert_eq!(events.len(), 100);
        assert_eq!(events[0].data, "0");
        assert_eq!(events[99].data, "99");
    }
}
