/**
 * Newline-delimited JSON for the `lyra-live/1` chat stream: the server writes one wire event per
 * line and the client reads them back with a per-line byte ceiling. Reading never throws on bad
 * input: malformed, blank and oversized lines are skipped, so one corrupt line cannot end a turn.
 */
import type { LiveWireEvent } from './types.js';
import { decodeUtf8, encodeUtf8 } from './utf8.js';

const NEWLINE = 0x0a;
/** The longest event line of the protocol in UTF-8 bytes, without its line ending; clients skip a longer one. */
export const DEFAULT_MAX_LINE_BYTES = 524_288;
const MAX_LINE_BYTES_CAP = 16_777_216;

/** One wire event as a UTF-8 NDJSON line. `JSON.stringify` escapes newlines inside strings, so the line never splits. */
export function encodeNdjson(event: LiveWireEvent): Uint8Array {
  return encodeUtf8(`${JSON.stringify(event)}\n`);
}

/** Options for `readNdjson`. */
export interface ReadNdjsonOptions {
  /** Longest accepted line in UTF-8 bytes, without its line ending; default 524288, cap 16 MiB. A longer line is dropped whole. */
  maxLineBytes?: number;
}

function parseLine(bytes: Uint8Array, maxLineBytes: number): { ok: true; value: unknown } | { ok: false } {
  // A lone trailing CR comes from CRLF line endings and does not count against the ceiling.
  const end = bytes.byteLength > 0 && bytes[bytes.byteLength - 1] === 0x0d ? bytes.byteLength - 1 : bytes.byteLength;
  if (end > maxLineBytes) return { ok: false };
  const text = decodeUtf8(bytes.subarray(0, end)).trim();
  if (!text) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

/**
 * Read an NDJSON body, yielding each parsed line in order. Lines may split anywhere across chunks
 * (including inside a multi-byte character); CRLF endings and a final line without a newline are
 * accepted. Malformed, blank and over-long lines are skipped. Leaving the loop early cancels the
 * body.
 */
export async function* readNdjson(body: ReadableStream<Uint8Array>, opts: ReadNdjsonOptions = {}): AsyncIterable<unknown> {
  const raw = opts.maxLineBytes;
  const maxLineBytes = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), MAX_LINE_BYTES_CAP) : DEFAULT_MAX_LINE_BYTES;
  const reader = body.getReader();
  // The start of a line that is split across chunks. It grows by doubling, so small chunks are not copied again and
  // again, and it is a copy, since the reader may reuse the chunk's buffer.
  let pending = new Uint8Array(1024);
  let pendingBytes = 0;
  // Set while the current line has outgrown the ceiling; its bytes are dropped up to the next newline.
  let discarding = false;
  let finished = false;
  const keep = (part: Uint8Array): void => {
    const total = pendingBytes + part.byteLength;
    if (total > pending.byteLength) {
      const grown = new Uint8Array(Math.min(maxLineBytes + 1, Math.max(total, pending.byteLength * 2)));
      grown.set(pending.subarray(0, pendingBytes));
      pending = grown;
    }
    pending.set(part, pendingBytes);
    pendingBytes = total;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      let start = 0;
      while (start <= value.byteLength) {
        const newline = value.indexOf(NEWLINE, start);
        const end = newline === -1 ? value.byteLength : newline;
        // One extra byte leaves room for the CR of a CRLF ending; parseLine applies the exact ceiling.
        if (pendingBytes + (end - start) > maxLineBytes + 1) discarding = true;
        const whole = pendingBytes === 0 && newline !== -1;
        if (!discarding && !whole) keep(value.subarray(start, end));
        if (newline === -1) break;
        if (!discarding) {
          const line = parseLine(whole ? value.subarray(start, end) : pending.subarray(0, pendingBytes), maxLineBytes);
          if (line.ok) yield line.value;
        }
        pendingBytes = 0;
        discarding = false;
        start = newline + 1;
      }
    }
    finished = true;
    if (!discarding && pendingBytes > 0) {
      const line = parseLine(pending.subarray(0, pendingBytes), maxLineBytes);
      if (line.ok) yield line.value;
    }
  } finally {
    if (!finished) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
