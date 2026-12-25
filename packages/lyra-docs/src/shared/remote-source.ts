import { ownDataRecord } from '../shared/own-data-record.js';
import { isAbortSignal, isArrayBuffer, isUint8Array } from '../shared/realm-brands.js';

/** Bounds of one download. The chunk ceiling bounds per-read work for a hostile stream of tiny chunks. */
export type RemoteLimits = Readonly<{ bytes: number; chunks: number }>;
/** The refusals a download can give; every format's own refusal type includes them. */
type RemoteRefusalCode = 'invalid-option' | 'aborted' | 'fetch-failed' | 'resource-limit';
export type RemoteResult = Readonly<{ ok: true; value: Uint8Array }> | Readonly<{ ok: false; code: RemoteRefusalCode }>;

/** Options for downloading a document. */
export interface RemoteFetchOptions {
  /** Cancels the request and any body read; the result is then `aborted`. */
  readonly signal?: AbortSignal;
  /** Absolute base for a relative URL. Defaults to the global `location`, when one exists. */
  readonly baseUrl?: string;
  /** The requesting realm's `fetch`. Defaults to `globalThis.fetch`. */
  readonly fetch?: typeof globalThis.fetch;
}

// The same resource allowlist as the core library's fetch gate: data and blob URLs stay inert as
// data, while navigation-only and executable schemes are refused before any request exists.
const fetchSchemes = new Set(['http:', 'https:', 'blob:', 'data:']);
// Input parses against fixed bases on both web schemes. A hostless `https:` or `https:doc`
// borrows a same-scheme base's authority but not the other's, so the two parses disagree on its host.
const parseBase = 'https://lyra.invalid/';
const alternateParseBase = 'http://lyra.invalid/';

// The core library's same-origin custom-scheme rule (`isFetchableProtocolUrl()` / `safeFetchUrl()`
// in lyra-ui's internal safe-url module), replicated because that module is not a public entry
// point: a document served from its own scheme (`app://host/`) may fetch exactly its own origin.
// The document must hold a real tuple origin; script-executing, `file:` and `about:` schemes and
// credentialed URLs never qualify.
const neverSameOriginSchemes = new Set(['javascript:', 'vbscript:', 'file:', 'about:']);

/** The parts of a document `location` the same-origin custom-scheme rule reads. */
export interface DocumentLocation { readonly protocol?: unknown; readonly host?: unknown; readonly origin?: unknown; readonly href?: unknown }

function isDocumentOriginUrl(href: string, place: DocumentLocation | null | undefined): boolean {
  if (!place) return false;
  let protocol: unknown, host: unknown, origin: unknown;
  // A foreign or cross-origin location can throw from its getters; it then vouches for nothing.
  try { ({ protocol, host, origin } = place); }
  catch { return false; }
  if (typeof protocol !== 'string' || typeof host !== 'string' || typeof origin !== 'string') return false;
  if (host === '' || origin === 'null' || origin !== `${protocol}//${host}` || neverSameOriginSchemes.has(protocol)) return false;
  let parsed: URL;
  try { parsed = new URL(href); }
  catch { return false; }
  if (parsed.username !== '' || parsed.password !== '') return false;
  if (parsed.protocol !== protocol || parsed.host !== host) return false;
  return parsed.origin === 'null' || parsed.origin === origin;
}

function scheme(url: string): string | null {
  try {
    const parsed = new URL(url, parseBase);
    return parsed.host === new URL(url, alternateParseBase).host ? parsed.protocol : null;
  } catch { return null; }
}

/** True for an allowlisted scheme or the document's own custom-scheme origin. */
function fetchable(url: string, place: DocumentLocation | null | undefined): boolean {
  const raw = scheme(url);
  return raw !== null && (fetchSchemes.has(raw) || isDocumentOriginUrl(url, place));
}

/**
 * Returns an absolute URL that is safe to fetch, or null. The source is checked before resolution,
 * so an executable scheme never reaches a URL sink, and again after resolution against `base`.
 * Relative input needs an absolute base: a web one, or the document's own custom-scheme origin.
 */
function safeDocumentFetchUrl(url: unknown, base: string | undefined, place: DocumentLocation | null | undefined): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || !fetchable(trimmed, place)) return null;
  try {
    const absolute = new URL(trimmed, base === undefined ? undefined : new URL(base)).href;
    return fetchable(absolute, place) ? absolute : null;
  } catch { return null; }
}

/** The final response URL: empty when unknown, else it must parse as an absolute URL. */
function finalResponseUrl(value: unknown): string | null | false {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string') return false;
  try { return new URL(value).href; }
  catch { return false; }
}

const refused = (code: RemoteRefusalCode): RemoteResult =>
  Object.freeze({ ok: false, code });

class ReadRefusal extends Error {
  constructor(readonly code: Exclude<RemoteRefusalCode, 'invalid-option'>) { super(code); }
}

/** Settles with the promise, or rejects as aborted as soon as the signal aborts. */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new ReadRefusal('aborted'));
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new ReadRefusal('aborted'));
    signal.addEventListener('abort', abort, { once: true });
    promise.then(value => { signal.removeEventListener('abort', abort); resolve(value); },
      (error: unknown) => { signal.removeEventListener('abort', abort); reject(error); });
  });
}

function cancelBody(response: Response): void {
  try { void response.body?.cancel().catch(() => {}); }
  catch { /* A locked or foreign body has nothing more to release here. */ }
}

async function readBounded(response: Response, signal: AbortSignal, limits: RemoteLimits): Promise<Uint8Array> {
  const limit = limits.bytes;
  const advertised = Number(response.headers?.get('content-length'));
  if (Number.isFinite(advertised) && advertised > limit) {
    cancelBody(response);
    throw new ReadRefusal('resource-limit');
  }
  if (!response.body) {
    // Nothing can stop a whole-buffer read midway, so only a declared, in-ceiling length is trusted to start one.
    const declared = response.headers?.get('content-length');
    if (typeof declared !== 'string' || declared.trim() === '' || !Number.isFinite(advertised)) throw new ReadRefusal('resource-limit');
    const buffer = await untilAborted(response.arrayBuffer(), signal);
    if (!isArrayBuffer(buffer)) throw new ReadRefusal('fetch-failed');
    if (buffer.byteLength > limit) throw new ReadRefusal('resource-limit');
    return new Uint8Array(buffer.slice(0));
  }
  const reader = response.body.getReader();
  let output = new Uint8Array(0), total = 0, chunks = 0;
  // Cancellation is requested but never awaited: a source whose cancel() never settles cannot hold
  // the refusal, or an abort, hostage.
  const stop = async (code: ReadRefusal['code']): Promise<never> => {
    try { void reader.cancel().catch(() => {}); }
    catch { /* The refusal stays authoritative when cancellation also fails. */ }
    throw new ReadRefusal(code);
  };
  try {
    while (true) {
      let next: ReadableStreamReadResult<Uint8Array>;
      try { next = await untilAborted(reader.read(), signal); }
      catch (error) { return await stop(error instanceof ReadRefusal ? error.code : 'fetch-failed'); }
      if (signal.aborted) return await stop('aborted');
      if (next.done) break;
      const value = next.value;
      if (!isUint8Array(value)) return await stop('fetch-failed');
      if (++chunks > limits.chunks) return await stop('resource-limit');
      const size = total + value.byteLength;
      if (size > limit) return await stop('resource-limit');
      if (size > output.byteLength) {
        let capacity = Math.max(output.byteLength, Math.min(limit, Math.max(1024, value.byteLength)));
        while (capacity < size) capacity = Math.min(limit, Math.max(size, capacity * 2));
        const grown = new Uint8Array(capacity);
        grown.set(output.subarray(0, total));
        output = grown;
      }
      // Copy before the next read: a producer may reuse its view after read() settles.
      output.set(value, total);
      total = size;
    }
  } finally {
    try { reader.releaseLock(); }
    catch { /* Released by cancellation already. */ }
  }
  return total === output.byteLength ? output : output.slice(0, total);
}

/**
 * Fetch document bytes under the shared remote-content rules: a scheme allowlist checked before and
 * after resolution, a byte ceiling enforced from Content-Length and while streaming, a chunk ceiling,
 * and cancellation. Only `fetch()` is used, with same-origin credentials. Results never carry server
 * or network messages. `place` is the requesting realm's `location`, which alone decides the
 * same-origin custom-scheme rule and the default base.
 */
export async function fetchDocumentBytes(url: string, options: RemoteFetchOptions, place: DocumentLocation | null | undefined,
  limits: RemoteLimits): Promise<RemoteResult> {
  const checked = ownDataRecord(options);
  if (!checked || Object.keys(checked).some(key => key !== 'signal' && key !== 'baseUrl' && key !== 'fetch')) return refused('invalid-option');
  const { signal, baseUrl, fetch: fetcher = globalThis.fetch } = checked as RemoteFetchOptions;
  if ((signal !== undefined && !isAbortSignal(signal)) || (baseUrl !== undefined && typeof baseUrl !== 'string') ||
    typeof fetcher !== 'function') return refused('invalid-option');
  let base: unknown = baseUrl;
  try { base ??= place?.href; }
  catch { base = undefined; }
  const target = safeDocumentFetchUrl(url, typeof base === 'string' ? base : undefined, place);
  if (target === null) return refused('invalid-option');
  if (signal?.aborted) return refused('aborted');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  let response: Response | undefined;
  try {
    let candidate: unknown;
    try {
      const request = Promise.resolve(fetcher(target, { signal: controller.signal, credentials: 'same-origin' }));
      // A response that arrives after cancellation is released unread.
      request.then(late => { if (controller.signal.aborted && late && typeof late === 'object') cancelBody(late); }, () => {});
      candidate = await untilAborted(request, controller.signal);
    } catch { return refused(controller.signal.aborted ? 'aborted' : 'fetch-failed'); }
    if (!candidate || typeof candidate !== 'object') return refused('fetch-failed');
    response = candidate as Response;
    if (typeof response.arrayBuffer !== 'function') { cancelBody(response); return refused('fetch-failed'); }
    if (controller.signal.aborted) { cancelBody(response); return refused('aborted'); }
    // A redirect cannot leave the allowlist in a browser; check anyway so a foreign fetch cannot either.
    // An unparseable final URL fails closed rather than being treated as unknown.
    const final = finalResponseUrl(response.url);
    if (!response.ok || final === false || (final !== null && !fetchable(final, place))) { cancelBody(response); return refused('fetch-failed'); }
    try { return Object.freeze({ ok: true, value: await readBounded(response, controller.signal, limits) }); }
    catch (error) { return refused(controller.signal.aborted ? 'aborted' : error instanceof ReadRefusal ? error.code : 'fetch-failed'); }
  } catch {
    if (response) cancelBody(response);
    return refused(controller.signal.aborted ? 'aborted' : 'fetch-failed');
  } finally {
    signal?.removeEventListener('abort', abort);
    controller.abort();
  }
}
