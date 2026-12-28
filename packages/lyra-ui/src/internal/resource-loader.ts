import { finiteCount } from './numbers.js';
import { safeFetchUrl } from './safe-url.js';

/** Default cap in bytes (25 MiB) for a remote resource before a viewer hands it to a parser. */
export const DEFAULT_MAX_RESOURCE_BYTES = 26214400;
const MAX_RESOURCE_BYTES_CEILING = 250 * 1024 * 1024;

/** Clamps a viewer's configurable byte budget to one byte through 250 MiB. */
export function resolveMaxResourceBytes(value: number): number {
  return Math.max(1, finiteCount(value, DEFAULT_MAX_RESOURCE_BYTES, MAX_RESOURCE_BYTES_CEILING));
}

/** Independent CPU/object-cardinality ceiling for hostile tiny-chunk streams. */
export const MAX_RESOURCE_STREAM_CHUNKS = 65_536;
export const DEFAULT_MAX_TABLE_ROWS = 10_000;
export const DEFAULT_MAX_TABLE_COLUMNS = 1_000;

export class LyraResourceLimitError extends Error {
  constructor(message = 'The resource exceeds the configured size limit.') {
    super(message);
    this.name = 'LyraResourceLimitError';
  }
}

type ViewerLocalize = (key: string) => string;

/** Marks a deliberately localized component message safe to show to users. */
export class LyraUserFacingError extends Error {
  constructor(message: string, readonly resolveMessage?: (localize: ViewerLocalize) => string) {
    super(message);
    this.name = 'LyraUserFacingError';
  }
}

/** A validated, absolute request URL paired with the browsing context that owns the requesting
 * element. Keeping the owner alongside the URL prevents an adopted element from accidentally
 * using the parent realm's `fetch()` after resolving against a different document's base URL. */
export interface OwnerFetchTarget {
  readonly url: string;
  readonly view: Window & typeof globalThis;
}

/** Resolves a consumer-supplied fetch source against an element's current owner document.
 *
 * The source is checked both before and after URL resolution: the first check rejects executable
 * or navigation-only schemes before they reach any URL sink, while the second preserves that
 * allowlist for the absolute result. A disconnected element or detached document has no active
 * resource lifecycle (and the latter has no meaningful fetch realm), so both deliberately fail
 * closed. */
export function resolveOwnerFetchTarget(
  element: Element,
  source: unknown,
): OwnerFetchTarget | null {
  if (!element.isConnected) return null;
  const view = element.ownerDocument.defaultView;
  if (!view || typeof view.fetch !== 'function') return null;
  // The owning window's location decides which custom-scheme origin counts as same-origin.
  const location = view.location ?? null;
  const safeSource = safeFetchUrl(source, view.URL, location);
  if (safeSource === null) return null;

  try {
    const url = safeFetchUrl(
      new view.URL(safeSource, element.ownerDocument.baseURI).href,
      view.URL,
      location,
    );
    return url === null ? null : { url, view };
  } catch {
    return null;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

/** True for a superseded pdf.js render or load (`RenderingCancelledException`, `AbortException`) as well as an `AbortError`. */
export function isPdfRenderCancellation(error: unknown): boolean {
  if (isAbortError(error)) return true;
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined;
  return name === 'RenderingCancelledException' || name === 'AbortException';
}

export function isResourceLimitError(error: unknown): boolean {
  return error instanceof LyraResourceLimitError;
}

/** A usable positive cap, clamped to one byte through the 250 MiB ceiling; anything else is the default. */
function validateLimit(limit: number): number {
  return Number.isFinite(limit) && limit > 0
    ? Math.min(MAX_RESOURCE_BYTES_CEILING, Math.max(1, Math.floor(limit)))
    : DEFAULT_MAX_RESOURCE_BYTES;
}

/** Bytes a declared Content-Length may reserve before any arrive: a header alone never commits more. */
const MAX_DECLARED_PREALLOCATION = 1024 * 1024;

/** Rejects tabular dimensions before the data is retained or rendered. */
export function assertTableDimensions(rowCount: number, columnCount: number, maxRows = DEFAULT_MAX_TABLE_ROWS, maxColumns = DEFAULT_MAX_TABLE_COLUMNS): void {
  if (rowCount > maxRows) throw new LyraResourceLimitError('The table contains too many rows.');
  if (columnCount > maxColumns) throw new LyraResourceLimitError('The table contains too many columns.');
}

/** @internal Rejects parsed tabular data before it is retained or rendered. */
export function assertTableSize(rows: readonly unknown[][], maxRows = DEFAULT_MAX_TABLE_ROWS, maxColumns = DEFAULT_MAX_TABLE_COLUMNS): void {
  if (rows.length > maxRows) throw new LyraResourceLimitError('The table contains too many rows.');
  if (rows.some((row) => row.length > maxColumns)) throw new LyraResourceLimitError('The table contains too many columns.');
}

/** Cancels an unread body so the connection is released; a consumed or absent body is a no-op. */
export function discardBody(response: Response | undefined): void {
  if (!response?.body || response.bodyUsed) return;
  try {
    void response.body.cancel().catch(() => undefined);
  } catch {
    // A locked stream is already owned by a reader.
  }
}

/** Rejects a declared length over the cap; returns the declared length when it is a usable size, else 0. */
function checkContentLength(response: Response, limit: number): number {
  const headers = (response as Response & { headers?: Headers }).headers;
  const raw = headers?.get('content-length');
  const contentLength = raw === null || raw === undefined || raw.trim() === '' ? NaN : Number(raw);
  if (Number.isFinite(contentLength) && contentLength > limit) {
    discardBody(response);
    throw new LyraResourceLimitError();
  }
  return Number.isInteger(contentLength) && contentLength > 0 ? contentLength : 0;
}

/** Reads a response with a hard cap, including when the server omits Content-Length. */
export async function readResponseArrayBuffer(response: Response, maxBytes = DEFAULT_MAX_RESOURCE_BYTES): Promise<ArrayBuffer> {
  const limit = validateLimit(maxBytes);
  const declared = checkContentLength(response, limit);
  if (!response.body) {
    const source = response as Response & { arrayBuffer?: () => Promise<ArrayBuffer>; text?: () => Promise<string> };
    const buffer = source.arrayBuffer
      ? await source.arrayBuffer()
      : new TextEncoder().encode(await source.text?.() ?? '').buffer;
    if (buffer.byteLength > limit) throw new LyraResourceLimitError();
    return buffer;
  }

  const reader = response.body.getReader();
  // A declared length within the cap sizes the first reservation up to MAX_DECLARED_PREALLOCATION;
  // larger bodies grow geometrically and snap to `declared` only once it fits the next capacity.
  let output = new Uint8Array(Math.min(declared, MAX_DECLARED_PREALLOCATION));
  let total = 0;
  let chunkCount = 0;
  // Set once the stream ended or was already cancelled, so `finally` cancels only an abandoned read.
  let settled = false;
  const rejectStream = async (message?: string): Promise<never> => {
    settled = true;
    try {
      await reader.cancel();
    } catch {
      // The resource-limit failure remains authoritative even if an adversarial stream rejects
      // cancellation too.
    }
    throw new LyraResourceLimitError(message);
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        settled = true;
        break;
      }
      chunkCount += 1;
      if (chunkCount > MAX_RESOURCE_STREAM_CHUNKS) {
        await rejectStream('The resource stream contains too many chunks.');
      }
      const nextTotal = total + value.byteLength;
      if (nextTotal > limit) await rejectStream();

      if (nextTotal > output.byteLength) {
        let capacity = output.byteLength || Math.min(limit, Math.max(1_024, value.byteLength));
        while (capacity < nextTotal) capacity = Math.min(limit, Math.max(nextTotal, capacity * 2));
        if (declared >= nextTotal && declared <= capacity) capacity = declared;
        const grown = new Uint8Array(capacity);
        grown.set(output.subarray(0, total));
        output = grown;
      }
      // Copy before asking the producer for another chunk. Streams and test doubles are allowed to
      // reuse/mutate their view after read() settles; retaining every view until EOF both pins one
      // object per chunk and makes the final bytes depend on later producer mutations.
      output.set(value, total);
      total = nextTotal;
    }
  } finally {
    // Any abnormal exit (a failed read, a hostile chunk) still releases the connection; a caller's
    // later body discard sees `bodyUsed` and cannot do it. Not awaited: a stalled cancel never hangs us.
    if (!settled) {
      try {
        void reader.cancel().catch(() => undefined);
      } catch {
        // A reader that throws synchronously from cancel() is already unusable.
      }
    }
    reader.releaseLock();
  }
  return (total === output.byteLength ? output : output.slice(0, total)).buffer;
}

/** Decodes UTF-8, or UTF-16 when a byte order mark announces it; `fatal` throws for malformed bytes. */
export function decodeText(bytes: ArrayBuffer | Uint8Array, fatal = false): string {
  const [first, second] = new Uint8Array(bytes instanceof Uint8Array ? bytes.subarray(0, 2) : bytes.slice(0, 2));
  const encoding = first === 0xff && second === 0xfe ? 'utf-16le' : first === 0xfe && second === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(encoding, { fatal }).decode(bytes);
}

export async function readResponseText(response: Response, maxBytes = DEFAULT_MAX_RESOURCE_BYTES): Promise<string> {
  return decodeText(await readResponseArrayBuffer(response, maxBytes));
}

/** Gives rendering and input a turn between bounded parser passes. */
export async function yieldViewerTask(view: Window | null, isCurrent: () => boolean): Promise<void> {
  const scheduler = (view as (Window & { scheduler?: { yield(): Promise<void> } }) | null)?.scheduler;
  if (scheduler?.yield) await scheduler.yield();
  else if (view && 'requestIdleCallback' in view) {
    await new Promise<void>(resolve => view.requestIdleCallback(() => resolve(), { timeout: 50 }));
  } else await new Promise<void>(resolve => (view ?? globalThis).setTimeout(resolve, 0));
  if (!isCurrent()) throw new DOMException('The viewer source changed.', 'AbortError');
}
