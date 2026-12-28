/**
 * The guarded fetch behind the keyless open-data tools. Every request goes to an allowlisted
 * HTTPS host with a timeout, no redirects and a byte ceiling checked on `content-length` and again
 * while streaming. A network failure, also one during the transfer, 429 or 5xx is retried once after
 * 400 ms. Responses are untrusted data, and error messages never include a response body.
 */
import { LiveToolError } from './tools.js';
import { readBoundedResponseText } from './utf8.js';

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
  if (ms <= 0 || signal.aborted) return Promise.resolve();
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

function discard(response: Response): void {
  void response.body?.cancel().catch(() => undefined);
}

/**
 * GET `url` and return the body text, applying the same rules as {@link safeJsonFetch}. `accept`
 * is the request's accept header.
 */
export async function safeTextFetch(url: string, accept: string, o: SafeFetchOptions): Promise<string> {
  const parsed = checkUrl(url, o.allowedHosts);
  const host = parsed.hostname;
  const send = o.fetch ?? globalThis.fetch;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await sleep(RETRY_DELAY_MS, o.signal);
    if (o.signal.aborted) throw new OpenDataError(`${host} request was cancelled.`);
    const limit = AbortSignal.timeout(o.timeoutMs);
    let timedOut: boolean;
    try {
      const response = await send(parsed.href, {
        // A redirect then fails as a non-OK answer, with status 0 in a browser; many edge runtimes throw on `error`.
        redirect: 'manual',
        credentials: 'omit',
        signal: AbortSignal.any([o.signal, limit]),
        headers: { accept },
      });
      if (!response.ok) {
        discard(response);
        if (!attempt && (response.status === 429 || response.status >= 500)) continue;
        throw new OpenDataError(response.status === 0 ? `${host} answered with a redirect.` : `${host} answered HTTP ${response.status}.`);
      }
      const result = await readBoundedResponseText(response, o.maxBytes);
      if (result.ok) return result.text;
      if (result.reason === 'too-large') throw new OpenDataError(`${host} response is too large.`);
      if (result.reason === 'no-body') throw new OpenDataError(`${host} sent no body.`);
      // The transfer broke off, or took too long.
      timedOut = limit.aborted;
    } catch (error) {
      if (error instanceof OpenDataError) throw error;
      timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    }
    if (attempt || o.signal.aborted) {
      throw new OpenDataError(timedOut && !o.signal.aborted ? `${host} did not respond in time.` : `${host} could not be reached.`);
    }
  }
  throw new OpenDataError(`${host} could not be reached.`);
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
