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
  if (line === '') return;
  const lineBytes = utf8Bytes(line) + 1;
  if (line.startsWith(':')) {
    if (lineBytes > limit || pending.bytes + lineBytes > limit) throw new SseLimitError();
    return;
  }
  const colon = line.indexOf(':');
  const field = colon === -1 ? line : line.slice(0, colon);
  let value = colon === -1 ? '' : line.slice(colon + 1);
  if (value.startsWith(' ')) value = value.slice(1);
  pending.bytes += lineBytes;
  if (pending.bytes > limit) throw new SseLimitError();
  if (field === 'data') {
    pending.data.push(value);
    pending.touched = true;
  } else if (field === 'event') {
    pending.event = value;
    pending.touched = true;
  } else if (field === 'id') {
    pending.id = value;
    pending.touched = true;
  }
}

/** Parses an SSE byte stream into events; cancels the reader when iteration stops or the signal aborts. */
export async function* parseSse(
  body: ReadableStream<Uint8Array>,
  opts: { maxEventBytes?: number; signal?: AbortSignal } = {},
): AsyncGenerator<SseEvent, void, undefined> {
  const limit = opts.maxEventBytes ?? DEFAULT_MAX_EVENT_BYTES;
  const signal = opts.signal;
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  const onAbort = (): void => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener('abort', onAbort, { once: true });
  let buffer = '';
  let pending = freshPending();
  let finished = false;
  try {
    if (signal?.aborted) return;
    for (;;) {
      let result: ReadableStreamReadResult<Uint8Array>;
      try {
        result = await reader.read();
      } catch (error) {
        if (signal?.aborted) return;
        throw error;
      }
      if (signal?.aborted) return;
      if (result.done) {
        buffer += decoder.decode();
        finished = true;
      } else {
        buffer += decoder.decode(result.value, { stream: true });
      }
      let start = 0;
      for (;;) {
        let end = -1;
        let skip = 1;
        for (let i = start; i < buffer.length; i++) {
          const code = buffer.charCodeAt(i);
          if (code === 10) { end = i; break; }
          if (code === 13) {
            if (i + 1 >= buffer.length && !finished) break;
            end = i;
            if (buffer.charCodeAt(i + 1) === 10) skip = 2;
            break;
          }
        }
        if (end === -1) break;
        const line = buffer.slice(start, end);
        start = end + skip;
        if (line === '') {
          const event = flush(pending);
          pending = freshPending();
          if (event) yield event;
          if (signal?.aborted) return;
        } else {
          applyLine(pending, line, limit);
        }
      }
      buffer = buffer.slice(start);
      const remaining = limit - pending.bytes;
      if (buffer.length > remaining || (buffer.length * 3 > remaining && utf8Bytes(buffer) > remaining)) throw new SseLimitError();
      if (finished) {
        if (buffer) applyLine(pending, buffer, limit);
        const event = flush(pending);
        if (event) yield event;
        return;
      }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
    await reader.cancel().catch(() => undefined);
  }
}
