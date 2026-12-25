/** Bounded Server-Sent Events parser over a byte stream. */
import { utf8Bytes } from './utf8.js';

export interface SseEvent {
  event: string;
  data: string;
  id?: string;
}

/** Raised when a single event (or an unterminated line) exceeds the configured byte ceiling. */
export class SseLimitError extends Error {
  constructor(message = 'SSE event exceeds the size limit') {
    super(message);
    this.name = 'SseLimitError';
  }
}

const DEFAULT_MAX_EVENT_BYTES = 1_048_576;

interface Pending {
  event: string;
  data: string[];
  id: string | undefined;
  bytes: number;
  touched: boolean;
}

function freshPending(): Pending {
  return { event: '', data: [], id: undefined, bytes: 0, touched: false };
}

function flush(pending: Pending): SseEvent | undefined {
  if (!pending.touched) return undefined;
  const event: SseEvent = { event: pending.event || 'message', data: pending.data.join('\n') };
  if (pending.id !== undefined) event.id = pending.id;
  return event;
}

function applyLine(pending: Pending, line: string, limit: number): void {
  const bytes = pending.bytes + utf8Bytes(line) + 1;
  if (bytes > limit) throw new SseLimitError();
  if (line.startsWith(':')) return;
  pending.bytes = bytes;
  const colon = line.indexOf(':');
  const field = colon === -1 ? line : line.slice(0, colon);
  let value = colon === -1 ? '' : line.slice(colon + 1);
  if (value.startsWith(' ')) value = value.slice(1);
  if (field === 'data') pending.data.push(value);
  else if (field === 'event') pending.event = value;
  else if (field === 'id') pending.id = value;
  else return;
  pending.touched = true;
}

/** Parses an SSE byte stream into events; cancels the reader when iteration stops or the signal aborts. */
export async function* parseSse(
  body: ReadableStream<Uint8Array>,
  opts: { maxEventBytes?: number; signal?: AbortSignal } = {},
): AsyncGenerator<SseEvent, void, undefined> {
  const limit = opts.maxEventBytes ?? DEFAULT_MAX_EVENT_BYTES;
  const signal = opts.signal;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const onAbort = (): void => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener('abort', onAbort, { once: true });
  // The unterminated last line. Only new text is searched for a line end, so an event that arrives in
  // very small pieces costs no more than one that arrives whole.
  let tail = '';
  let tailBytes = 0;
  // A CR ends its line at once; the LF of a CRLF pair may only come with the next chunk.
  let afterCr = false;
  let pending = freshPending();
  try {
    if (signal?.aborted) return;
    for (let finished = false; !finished;) {
      let result: ReadableStreamReadResult<Uint8Array>;
      try {
        result = await reader.read();
      } catch (error) {
        if (signal?.aborted) return;
        throw error;
      }
      if (signal?.aborted) return;
      finished = result.done;
      const text = decoder.decode(result.value, { stream: !finished });
      let start = afterCr && text.startsWith('\n') ? 1 : 0;
      if (text) afterCr = text.endsWith('\r');
      const breaks = /\r\n?|\n/gu;
      breaks.lastIndex = start;
      for (let end = breaks.exec(text); end; end = breaks.exec(text)) {
        const line = tail + text.slice(start, end.index);
        start = breaks.lastIndex;
        tail = '';
        tailBytes = 0;
        if (line) applyLine(pending, line, limit);
        else {
          const event = flush(pending);
          pending = freshPending();
          if (event) yield event;
          if (signal?.aborted) return;
        }
      }
      const rest = text.slice(start);
      tail += rest;
      tailBytes += utf8Bytes(rest);
      if (tailBytes > limit - pending.bytes) throw new SseLimitError();
    }
    if (tail) applyLine(pending, tail, limit);
    const event = flush(pending);
    if (event) yield event;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    await reader.cancel().catch(() => undefined);
  }
}
