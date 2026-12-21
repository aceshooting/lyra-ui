/**
 * The guarded fetch behind the keyless open-data tools. Every request goes to an allowlisted
 * HTTPS host with a timeout, no redirects and a byte ceiling checked on `content-length` and again
 * while streaming. A network failure, 429 or 5xx is retried once after 400 ms. Responses are
 * untrusted data, and error messages never include a response body.
 */
import { LiveToolError } from './tools.js';

/** A failure the tools may show the model: fixed wording, never a response body or raw error. */
export class OpenDataError extends LiveToolError {
  constructor(message: string) {
    super(message);
    this.name = 'OpenDataError';
  }
}

/** Options for {@link safeJsonFetch}. */
export interface SafeFetchOptions {
  /** Host names (no port) that may be contacted. */
  allowedHosts: readonly string[];
  /** Response byte ceiling. */
  maxBytes: number;
  /** Per-attempt timeout in milliseconds. */
  timeoutMs: number;
  /** The caller's abort signal; an abort is never retried. */
  signal: AbortSignal;
  /** Fetch implementation; defaults to the global one. */
  fetch?: typeof fetch;
}

const RETRY_DELAY_MS = 400;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    const timer = setTimeout(done, ms);
    function done(): void {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });
}

function checkUrl(url: string, allowedHosts: readonly string[]): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new OpenDataError('The data URL is invalid.');
  }
  if (parsed.protocol !== 'https:' || parsed.port || parsed.username || parsed.password || !allowedHosts.includes(parsed.hostname)) {
    throw new OpenDataError(`Host not allowed: ${parsed.hostname}`);
  }
  return parsed;
}

async function discard(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

async function readBounded(response: Response, host: string, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await discard(response);
    throw new OpenDataError(`${host} response is too large.`);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new OpenDataError(`${host} sent no body.`);
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new OpenDataError(`${host} response is too large.`);
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    if (error instanceof OpenDataError) throw error;
    throw new OpenDataError(`${host} did not respond in time.`);
  }
  return text + decoder.decode();
}

/**
 * GET `url` and return the body text, applying the same rules as {@link safeJsonFetch}. `accept`
 * is the request's accept header.
 */
export async function safeTextFetch(url: string, accept: string, o: SafeFetchOptions): Promise<string> {
  const parsed = checkUrl(url, o.allowedHosts);
  const host = parsed.hostname;
  const send = o.fetch ?? globalThis.fetch;
  let response: Response | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await sleep(RETRY_DELAY_MS, o.signal);
    if (o.signal.aborted) throw new OpenDataError(`${host} request was cancelled.`);
    try {
      response = await send(parsed.href, {
        redirect: 'error',
        credentials: 'omit',
        signal: AbortSignal.any([o.signal, AbortSignal.timeout(o.timeoutMs)]),
        headers: { accept },
      });
    } catch (error) {
      response = undefined;
      if (attempt || o.signal.aborted) {
        const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError') && !o.signal.aborted;
        throw new OpenDataError(timedOut ? `${host} did not respond in time.` : `${host} could not be reached.`);
      }
      continue;
    }
    if (response.ok || (response.status !== 429 && response.status < 500) || attempt) break;
    await discard(response);
  }
  if (!response) throw new OpenDataError(`${host} could not be reached.`);
  if (!response.ok) {
    await discard(response);
    throw new OpenDataError(`${host} answered HTTP ${response.status}.`);
  }
  return readBounded(response, host, o.maxBytes);
}

/**
 * GET `url` as JSON. Refuses non-https URLs, hosts outside `allowedHosts`, redirects, bodies over
 * `maxBytes` (declared or streamed) and attempts slower than `timeoutMs`; retries once on a
 * network failure, 429 or 5xx. Rejects with an {@link OpenDataError} whose message never contains
 * response content.
 */
export async function safeJsonFetch(url: string, o: SafeFetchOptions): Promise<unknown> {
  const text = await safeTextFetch(url, 'application/json', o);
  try {
    return JSON.parse(text);
  } catch {
    throw new OpenDataError(`${new URL(url).hostname} sent malformed JSON.`);
  }
}
