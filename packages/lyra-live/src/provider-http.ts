/**
 * HTTP plumbing shared by the provider connectors: one guarded `fetch`
 * that reduces every failure to a `LiveProviderError` code, a byte-capped JSON reader for model
 * lists, and the JSON guards used by each stream reader. Nothing here reads a key, a request or
 * a response body into an error.
 */
import { newCallIds } from './call-ids.js';
import { LiveProviderError, type LiveConnector, type LiveModelInfo, type LiveModelRequest, type LiveStreamEvent } from './connector.js';
import type { JsonValue, LiveErrorCode, LiveUsage } from './types.js';
import { withoutTrailingSlashes } from './url-path.js';
import { readBoundedResponseText } from './utf8.js';

/** A parsed JSON object. */
export type JsonObject = { [k: string]: JsonValue };

/** The `fetch` a connector calls; defaults to the global one, bound late so tests can replace it. */
export type FetchLike = typeof fetch;

/** Ceiling for a model-list response body. */
const MAX_MODELS_BYTES = 4_194_304;

/** Ceiling for the tool-call argument text a single streamed reply may accumulate. */
export const MAX_ARGUMENT_CHARS = 4_194_304;

/** Ceiling for the tool calls a single streamed reply may carry. */
export const MAX_TOOL_CALLS = 64;

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A finite, non-negative count, else `undefined`. */
export function count(value: JsonValue | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** HTTP status to the neutral code: auth, rate limit, server trouble, everything else rejected. */
function statusCode(status: number): LiveErrorCode {
  if (status === 401 || status === 403) return 'provider-auth';
  if (status === 429 || status === 529) return 'provider-rate-limit';
  if (status >= 500) return 'provider-unavailable';
  return 'provider-rejected';
}

/**
 * The usage events of one reply: each new count at once, so a reply that breaks off still counts what
 * was reported, and nothing for a count that repeats the last one.
 */
export function usageChanges(): (usage: Partial<LiveUsage>) => Extract<LiveStreamEvent, { type: 'usage' }>[] {
  let last: string | undefined;
  return usage => {
    const text = JSON.stringify(usage);
    if (text === last) return [];
    last = text;
    return [{ type: 'usage', usage }];
  };
}

export function streamFailure(): LiveProviderError {
  return new LiveProviderError('provider-stream');
}

/** The error to raise when a stream ends early: an abort is the caller's doing, anything else a cut. */
export function endedEarly(signal: AbortSignal): LiveProviderError {
  return signal.aborted ? new LiveProviderError('aborted') : streamFailure();
}

/** A trimmed `http:`/`https:` base URL without trailing slashes, credentials, query, or fragment, or a `TypeError`. */
export function normalizeBaseUrl(value: unknown, who: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  let url: URL | undefined;
  try {
    url = trimmed ? new URL(trimmed) : undefined;
  } catch {
    url = undefined;
  }
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) throw new TypeError(`${who} needs an http or https baseUrl.`);
  if (url.username || url.password || url.search || url.hash || trimmed.includes('?') || trimmed.includes('#')) {
    throw new TypeError(`${who} baseUrl must not contain credentials, query parameters, or fragments.`);
  }
  return withoutTrailingSlashes(trimmed);
}

/** Parse tool-call argument text: blank is `{}`, unparseable stays the raw string for the loop to reject. */
export function parseArguments(text: string): JsonValue | string {
  if (!text.trim()) return {};
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return text;
  }
}

/** Optional hook that refines the code of a non-OK response from a bounded peek at its body. */
export type RefineStatus = (response: Response, code: LiveErrorCode) => Promise<LiveErrorCode>;

/**
 * `fetch` with the connector's headers and signal. A rejected fetch is `network` (or `aborted`); a
 * non-OK status cancels the body and maps to a code carrying only the status. A redirect is such a
 * status and is never followed: `manual`, since many edge runtimes throw on `redirect: 'error'`.
 */
export async function guardedFetch(
  send: FetchLike,
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  refine?: RefineStatus,
): Promise<Response> {
  let response: Response;
  try {
    response = await send(url, { ...init, redirect: 'manual', credentials: 'omit', signal });
  } catch {
    throw new LiveProviderError(signal.aborted ? 'aborted' : 'network');
  }
  if (!response.ok) {
    let code = statusCode(response.status);
    if (refine) code = await refine(response, code).catch(() => code);
    void response.body?.cancel().catch(() => undefined);
    // A browser answers a refused redirect with status 0, which says nothing.
    throw new LiveProviderError(code, response.status || undefined);
  }
  return response;
}

/** Read at most `maxBytes` of a body as text; `undefined` when it is larger or unreadable. */
export async function readBoundedText(response: Response, maxBytes: number): Promise<string | undefined> {
  const result = await readBoundedResponseText(response, maxBytes);
  return result.ok ? result.text : undefined;
}

/** A model-list body: byte-capped and parsed, or `provider-rejected` (`aborted` after an abort). */
export async function readModelsJson(response: Response, signal: AbortSignal): Promise<unknown> {
  try {
    const text = await readBoundedText(response, MAX_MODELS_BYTES);
    if (text === undefined) throw new Error('unreadable');
    return JSON.parse(text) as unknown;
  } catch {
    throw new LiveProviderError(signal.aborted ? 'aborted' : 'provider-rejected', response.status);
  }
}

/** One JSON object from the provider's event stream. Never put its content in a parse error. */
export function streamObject(text: string): JsonObject {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw streamFailure();
  }
  if (!isObject(data)) throw streamFailure();
  return data;
}

/** Model lists returned as a single data array, filtered by each provider's capabilities. */
export async function listProviderModels(
  send: FetchLike,
  url: string,
  headers: HeadersInit,
  signal: AbortSignal,
  modelInfo: (entry: unknown) => LiveModelInfo | undefined,
): Promise<LiveModelInfo[]> {
  const response = await guardedFetch(send, url, { method: 'GET', headers }, signal);
  const body = await readModelsJson(response, signal);
  const data = isObject(body) && Array.isArray(body['data']) ? body['data'] : [];
  return data.map(modelInfo).filter((info): info is LiveModelInfo => info !== undefined);
}

/** Defer request construction until iteration, and guard it as well as HTTP and stream failures. Reasoning nobody asked for is left out. */
export function providerStream(
  send: FetchLike,
  request: (req: LiveModelRequest) => { url: string; headers: HeadersInit; body: JsonObject },
  readEvents: (body: ReadableStream<Uint8Array>, signal: AbortSignal, newId: (own?: string) => string) => AsyncIterable<LiveStreamEvent>,
  refine?: RefineStatus,
): LiveConnector['stream'] {
  return async function* (req, signal) {
    let url: string;
    let init: RequestInit;
    try {
      const { headers, body, ...target } = request(req);
      url = target.url;
      init = { method: 'POST', headers, body: JSON.stringify(body) };
    } catch (error) {
      // A host callback such as `extraBody` failed, or a value cannot be sent. Its message stays here.
      throw error instanceof LiveProviderError ? error : new LiveProviderError(signal.aborted ? 'aborted' : 'failed');
    }
    const response = await guardedFetch(send, url, init, signal, refine);
    if (!response.body) throw streamFailure();
    try {
      for await (const event of readEvents(response.body, signal, newCallIds(req.messages))) {
        if (event.type !== 'reasoning-delta' || req.reasoning) yield event;
      }
    } catch (error) {
      if (error instanceof LiveProviderError) throw error;
      throw endedEarly(signal);
    }
  };
}
