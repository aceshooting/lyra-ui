/**
 * Newline-delimited JSON for the `lyra-live/1` chat stream: the server writes one wire event per
 * line and the client reads them back with a per-line byte ceiling. Reading never throws on bad
 * input: malformed, blank and oversized lines are skipped, so one corrupt line cannot end a turn.
 */
import type { LiveWireEvent } from './types.js';

const NEWLINE = 0x0a;
/** The longest event line of the protocol in UTF-8 bytes, without its line ending; clients skip a longer one. */
export const DEFAULT_MAX_LINE_BYTES = 524_288;
const MAX_LINE_BYTES_CAP = 16_777_216;
const encoder = new TextEncoder();

/** One wire event as a UTF-8 NDJSON line. `JSON.stringify` escapes newlines inside strings, so the line never splits. */
export function encodeNdjson(event: LiveWireEvent): Uint8Array {
  return encoder.encode(`${JSON.stringify(event)}\n`);
}

/** Options for `readNdjson`. */
export interface ReadNdjsonOptions {
  /** Longest accepted line in UTF-8 bytes, without its line ending; default 524288, cap 16 MiB. A longer line is dropped whole. */
  maxLineBytes?: number;
}

function concat(chunks: Uint8Array[], total: number): Uint8Array {
  if (chunks.length === 1 && chunks[0]) return chunks[0];
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

function parseLine(bytes: Uint8Array, maxLineBytes: number): { ok: true; value: unknown } | { ok: false } {
  // A lone trailing CR comes from CRLF line endings and does not count against the ceiling.
  const end = bytes.byteLength > 0 && bytes[bytes.byteLength - 1] === 0x0d ? bytes.byteLength - 1 : bytes.byteLength;
  if (end > maxLineBytes) return { ok: false };
  const text = new TextDecoder().decode(bytes.subarray(0, end)).trim();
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
  let pending: Uint8Array[] = [];
  let pendingBytes = 0;
  // Set while the current line has outgrown the ceiling; its bytes are dropped up to the next newline.
  let discarding = false;
  let finished = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      let start = 0;
      while (start <= value.byteLength) {
        const newline = value.indexOf(NEWLINE, start);
        const end = newline === -1 ? value.byteLength : newline;
        if (!discarding && end > start) {
          // One extra byte leaves room for the CR of a CRLF ending; parseLine applies the exact ceiling.
          if (pendingBytes + (end - start) > maxLineBytes + 1) {
            discarding = true;
            pending = [];
            pendingBytes = 0;
          } else {
            pending.push(value.subarray(start, end));
            pendingBytes += end - start;
          }
        }
        if (newline === -1) break;
        if (!discarding) {
          const line = parseLine(concat(pending, pendingBytes), maxLineBytes);
          if (line.ok) yield line.value;
        }
        pending = [];
        pendingBytes = 0;
        discarding = false;
        start = newline + 1;
      }
      // Copy the kept tail: the reader may reuse the chunk's buffer.
      if (pending.length) {
        const tail = concat(pending, pendingBytes).slice();
        pending = [tail];
      }
    }
    finished = true;
    if (!discarding && pendingBytes > 0) {
      const line = parseLine(concat(pending, pendingBytes), maxLineBytes);
      if (line.ok) yield line.value;
    }
  } finally {
    if (!finished) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
