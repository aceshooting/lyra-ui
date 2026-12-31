/**
 * Cached UTF-8 encoding/decoding and bounded Web-stream reading shared across `lyra-live`.
 * Reuses single module-level `TextEncoder`/`TextDecoder` instances on hot streaming paths, and
 * bounds every non-streaming HTTP body by both byte count and chunk count while copying out of
 * each chunk synchronously so backing-buffer reuse cannot corrupt buffered bytes.
 */

import type { LiveErrorCode } from './types.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const fatalDecoder = new TextDecoder('utf-8', { fatal: true });

/** Maximum chunks admitted from a single bounded body stream (guards 1-byte chunk DoS). */
const MAX_STREAM_CHUNKS = 65_536;

/** Encode `text` to UTF-8 bytes with the shared encoder. */
export const encodeUtf8 = (text: string): Uint8Array => encoder.encode(text);

/** Byte length of `text` in UTF-8 using the shared encoder. */
export const utf8Bytes = (text: string): number => encoder.encode(text).byteLength;

/** The first `max` UTF-16 code units of `text`, one fewer when that would cut a character in half. */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  if (max <= 0) return '';
  const last = text.codePointAt(max - 1) ?? 0;
  return text.slice(0, last > 0xffff ? max - 1 : max);
}

/** Decode UTF-8 bytes with replacement for invalid sequences using the shared decoder. */
export const decodeUtf8 = (bytes: Uint8Array): string => decoder.decode(bytes);

/** Decode UTF-8 bytes strictly, throwing `TypeError` on invalid UTF-8. */
export const decodeUtf8Fatal = (bytes: Uint8Array): string => fatalDecoder.decode(bytes);

/** Outcome of {@link readBoundedBytes}. */
export type BoundedBytesResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: 'too-large' | 'read-error' };

/** Outcome of {@link readBoundedResponseText}. */
export type BoundedTextResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'no-body' | 'too-large' | 'read-error' };

/**
 * Read at most `maxBytes` bytes and `maxChunks` chunks from `body`. Copies every chunk into a
 * geometrically grown buffer before the next read, cancels without awaiting on early exit so a
 * stalling `cancel()` cannot hang the caller, and always releases the reader lock.
 */
export async function readBoundedBytes(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
  maxChunks = MAX_STREAM_CHUNKS,
): Promise<BoundedBytesResult> {
  const reader = body.getReader();
  const limit = Math.max(0, Math.floor(maxBytes));
  let buffer = new Uint8Array(Math.min(limit, 4096));
  let total = 0;
  let chunks = 0;
  let finished = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        finished = true;
        break;
      }
      chunks += 1;
      if (chunks > maxChunks) return { ok: false, reason: 'too-large' };
      const next = total + value.byteLength;
      if (next > limit) return { ok: false, reason: 'too-large' };
      if (next > buffer.byteLength) {
        const grown = new Uint8Array(Math.min(limit, Math.max(next, buffer.byteLength * 2)));
        grown.set(buffer.subarray(0, total));
        buffer = grown;
      }
      buffer.set(value, total);
      total = next;
    }
    return { ok: true, bytes: buffer.subarray(0, total) };
  } catch {
    return { ok: false, reason: 'read-error' };
  } finally {
    if (!finished) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/**
 * Read a `Response` body as UTF-8 text under `maxBytes`. Checks `content-length`
 * up front and cancels the body without awaiting on overflow.
 */
export async function readBoundedResponseText(
  response: Response,
  maxBytes: number,
): Promise<BoundedTextResult> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    return { ok: false, reason: 'too-large' };
  }
  if (!response.body) return { ok: false, reason: 'no-body' };
  const read = await readBoundedBytes(response.body, maxBytes);
  return read.ok ? { ok: true, text: decodeUtf8(read.bytes) } : read;
}

const MAX_LOCALE_LENGTH = 35;

/** Canonical form of a BCP 47 locale tag of 1 to 35 characters, or `undefined` when invalid. */
export function canonicalLocale(locale: unknown): string | undefined {
  if (typeof locale !== 'string' || !locale || locale.length > MAX_LOCALE_LENGTH) return undefined;
  try {
    return Intl.getCanonicalLocales(locale)[0];
  } catch {
    return undefined;
  }
}

/** The largest `GET /config` answer in bytes: what the transport reads, and what the handler shortens its lists to. */
export const MAX_CONFIG_BYTES = 1_048_576;

const STATUS_CODES: Readonly<Record<number, LiveErrorCode>> = {
  400: 'request', 404: 'request', 405: 'request', 415: 'request',
  401: 'unauthorized', 403: 'unauthorized',
  408: 'timeout', 504: 'timeout',
  413: 'too-large', 429: 'rate-limited',
};

/** What the HTTP status of a `lyra-live/1` answer means when its body carries no usable error code. */
export const statusErrorCode = (status: number): LiveErrorCode => STATUS_CODES[status] ?? 'failed';
