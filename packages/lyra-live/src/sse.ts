/** Bounded Server-Sent Events parser over a byte stream. */

export interface SseEvent {
  event: string;
  data: string;
  id?: string;
}

/** Raised when a single event (or an unterminated line or comment flood) exceeds the configured byte ceiling. */
export class SseLimitError extends Error {
  constructor(message = 'SSE event exceeds the size limit') {
    super(message);
    this.name = 'SseLimitError';
  }
}

const DEFAULT_MAX_EVENT_BYTES = 1_048_576;
const MAX_EVENT_BYTES_CAP = 16_777_216;
const LF = 0x0a;
const CR = 0x0d;

const bomDecoder = new TextDecoder('utf-8');
const lineDecoder = new TextDecoder('utf-8', { ignoreBOM: true });

interface Pending {
  event: string;
  data: string[];
  id: string | undefined;
  bytes: number;
}

function freshPending(): Pending {
  return { event: '', data: [], id: undefined, bytes: 0 };
}

/** The finished event, or undefined without a `data` line: such an event is not sent. */
function flush(pending: Pending): SseEvent | undefined {
  if (!pending.data.length) return undefined;
  const event: SseEvent = { event: pending.event || 'message', data: pending.data.join('\n') };
  if (pending.id !== undefined) event.id = pending.id;
  return event;
}

function applyLine(pending: Pending, line: string, rawBytes: number, limit: number): void {
  const bytes = pending.bytes + rawBytes + 1;
  if (bytes > limit) throw new SseLimitError();
  // Count every line (comments and ignored fields included) against the event byte budget.
  pending.bytes = bytes;
  if (line.startsWith(':')) return;
  const colon = line.indexOf(':');
  const field = colon === -1 ? line : line.slice(0, colon);
  let value = colon === -1 ? '' : line.slice(colon + 1);
  if (value.startsWith(' ')) value = value.slice(1);
  if (field === 'data') pending.data.push(value);
  else if (field === 'event') pending.event = value;
  else if (field === 'id') pending.id = value;
}

/**
 * Parses an SSE byte stream into events; cancels the reader without blocking when iteration stops or the signal aborts.
 * `maxEventBytes` (default 1 MiB, at most 16 MiB) bounds each event with all its lines, and also everything between
 * two events with data: comments, blank lines and events without data. More raises `SseLimitError`.
 */
export async function* parseSse(
  body: ReadableStream<Uint8Array>,
  opts: { maxEventBytes?: number; signal?: AbortSignal } = {},
): AsyncGenerator<SseEvent, void, undefined> {
  const rawLimit = opts.maxEventBytes;
  const limit = typeof rawLimit === 'number' && Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(Math.floor(rawLimit), MAX_EVENT_BYTES_CAP)
    : DEFAULT_MAX_EVENT_BYTES;
  const signal = opts.signal;
  const reader = body.getReader();
  const onAbort = (): void => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  // Raw-byte line accumulator: bounds memory before any TextDecoder allocation and preserves
  // linear-time reads across arbitrarily small chunks without splitting multi-byte UTF-8 characters.
  let lineBuf = new Uint8Array(Math.min(limit, 1024));
  let lineBytes = 0;
  let isFirstLine = true;
  // A CR ends its line at once; the LF of a CRLF pair may arrive at byte 0 of the next chunk.
  let afterCr = false;
  let pending = freshPending();
  // Bytes of comments/empty lines accumulated without yielding any event; caps keepalive floods.
  let gapBytes = 0;
  let finished = false;

  const decodeLine = (bytes: Uint8Array): string => {
    const decoder = isFirstLine ? bomDecoder : lineDecoder;
    isFirstLine = false;
    return decoder.decode(bytes);
  };

  const appendLineBytes = (slice: Uint8Array): void => {
    const next = lineBytes + slice.byteLength;
    if (next > lineBuf.byteLength) {
      const grown = new Uint8Array(Math.min(limit, Math.max(next, lineBuf.byteLength * 2)));
      grown.set(lineBuf.subarray(0, lineBytes));
      lineBuf = grown;
    }
    lineBuf.set(slice, lineBytes);
    lineBytes = next;
  };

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
        finished = true;
        break;
      }
      const value = result.value;
      if (!value || value.byteLength === 0) continue;
      let start = 0;
      if (afterCr) {
        afterCr = false;
        if (value[0] === LF) start = 1;
      }
      while (start < value.byteLength) {
        const remaining = limit - pending.bytes - lineBytes;
        const scanEnd = Math.min(value.byteLength, start + Math.max(0, remaining));
        let pos = start;
        while (pos < scanEnd && value[pos] !== LF && value[pos] !== CR) pos += 1;
        const found = pos < value.byteLength && (value[pos] === LF || value[pos] === CR);
        if (!found) {
          if (pos < value.byteLength) throw new SseLimitError();
          appendLineBytes(value.subarray(start, pos));
          break;
        }
        const segLen = pos - start;
        const totalLineBytes = lineBytes + segLen;
        let line: string;
        if (totalLineBytes === 0) {
          line = '';
          isFirstLine = false;
        } else if (lineBytes === 0) {
          line = decodeLine(value.subarray(start, pos));
        } else {
          if (segLen > 0) appendLineBytes(value.subarray(start, pos));
          line = decodeLine(lineBuf.subarray(0, lineBytes));
          lineBytes = 0;
        }
        const term = value[pos];
        if (term === CR) {
          if (pos + 1 < value.byteLength) {
            start = value[pos + 1] === LF ? pos + 2 : pos + 1;
          } else {
            afterCr = true;
            start = pos + 1;
          }
        } else {
          start = pos + 1;
        }

        if (line) {
          applyLine(pending, line, totalLineBytes, limit);
        } else {
          const event = flush(pending);
          if (event) {
            gapBytes = 0;
            pending = freshPending();
            yield event;
            if (signal?.aborted) return;
          } else {
            gapBytes += pending.bytes + 1;
            pending = freshPending();
            if (gapBytes > limit) throw new SseLimitError();
          }
        }
      }
    }
    if (lineBytes > 0) {
      const line = decodeLine(lineBuf.subarray(0, lineBytes));
      if (line) applyLine(pending, line, lineBytes, limit);
    }
    const event = flush(pending);
    if (event) yield event;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (!finished) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
