//! A bounded Server-Sent Events decoder for provider streams. It accepts `\n`, `\r\n` and `\r`
//! line endings, ignores comments and unknown fields, and refuses an event over the byte limit.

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
    touched: bool,
}

/// An incremental decoder: feed byte chunks, take complete events.
#[derive(Debug)]
pub struct SseDecoder {
    buffer: Vec<u8>,
    pending: Pending,
    limit: usize,
    after_cr: bool,
}

impl SseDecoder {
    /// A decoder refusing events over `limit` bytes.
    #[must_use]
    pub fn new(limit: usize) -> Self {
        Self {
            buffer: Vec::new(),
            pending: Pending::default(),
            limit,
            after_cr: false,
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
                    if self.buffer.len() > self.limit {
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

    fn flush(&mut self) -> Option<SseEvent> {
        let pending = std::mem::take(&mut self.pending);
        pending.touched.then(|| SseEvent {
            event: if pending.event.is_empty() {
                "message".to_owned()
            } else {
                pending.event
            },
            data: pending.data.join("\n"),
        })
    }

    fn line(&mut self, raw: &[u8]) -> Result<Option<SseEvent>, SseError> {
        if raw.is_empty() {
            return Ok(self.flush());
        }
        if raw[0] == b':' {
            return Ok(None);
        }
        let line = String::from_utf8_lossy(raw);
        let (field, value) = match line.split_once(':') {
            Some((field, value)) => (field, value.strip_prefix(' ').unwrap_or(value)),
            None => (line.as_ref(), ""),
        };
        self.pending.bytes += raw.len() + 1;
        if self.pending.bytes > self.limit {
            return Err(SseError::TooLarge);
        }
        match field {
            "data" => {
                self.pending.data.push(value.to_owned());
                self.pending.touched = true;
            }
            "event" => {
                value.clone_into(&mut self.pending.event);
                self.pending.touched = true;
            }
            "id" => self.pending.touched = true,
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
    let state = (body, SseDecoder::new(limit), Vec::<SseEvent>::new(), false);
    futures::stream::unfold(
        state,
        |(mut body, mut decoder, mut ready, done)| async move {
            loop {
                if !ready.is_empty() {
                    let event = ready.remove(0);
                    return Some((Ok(event), (body, decoder, ready, done)));
                }
                if done {
                    return None;
                }
                match body.next().await {
                    Some(Ok(chunk)) => match decoder.feed(&chunk) {
                        Ok(events) => ready = events,
                        Err(error) => return Some((Err(error), (body, decoder, ready, true))),
                    },
                    Some(Err(_)) => {
                        return Some((Err(SseError::Body), (body, decoder, ready, true)));
                    }
                    None => match decoder.finish() {
                        Ok(event) => {
                            ready = event.into_iter().collect();
                            return ready
                                .pop()
                                .map(|event| (Ok(event), (body, decoder, Vec::new(), true)));
                        }
                        Err(error) => return Some((Err(error), (body, decoder, ready, true))),
                    },
                }
            }
        },
    )
}

#[cfg(test)]
mod tests {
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
    fn refuses_an_event_over_the_limit() {
        let mut decoder = SseDecoder::new(8);
        assert_eq!(decoder.feed(b"data: 0123456789\n"), Err(SseError::TooLarge));
    }
}
