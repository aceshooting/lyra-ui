/**
 * HTTP plumbing shared by the OpenAI-compatible and native Gemini connectors: one guarded `fetch`
 * that reduces every failure to a `LiveProviderError` code, a byte-capped JSON reader for model
 * lists, and the small JSON guards both stream readers use. Nothing here reads a key, a request or
 * a response body into an error.
 */
import { LiveProviderError } from './connector.js';
import type { JsonValue, LiveErrorCode } from './types.js';
import { withoutTrailingSlashes } from './url-path.js';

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

export function streamFailure(): LiveProviderError {
  return new LiveProviderError('provider-stream');
}

/** The error to raise when a stream ends early: an abort is the caller's doing, anything else a cut. */
export function endedEarly(signal: AbortSignal): LiveProviderError {
  return signal.aborted ? new LiveProviderError('aborted') : streamFailure();
}

/** A trimmed `http:`/`https:` base URL without trailing slashes, or a `TypeError`. */
export function normalizeBaseUrl(value: unknown, who: string): string {
  let url: URL | undefined;
  try {
    url = typeof value === 'string' && value ? new URL(value) : undefined;
  } catch {
    url = undefined;
  }
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) throw new TypeError(`${who} needs an http or https baseUrl.`);
  return withoutTrailingSlashes(String(value).trim());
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
 * non-OK status cancels the body and maps to a code carrying only the status.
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
    response = await send(url, { ...init, signal });
  } catch {
    throw new LiveProviderError(signal.aborted ? 'aborted' : 'network');
  }
  if (!response.ok) {
    let code = statusCode(response.status);
    if (refine) code = await refine(response, code).catch(() => code);
    void response.body?.cancel().catch(() => undefined);
    throw new LiveProviderError(code, response.status);
  }
  return response;
}

/** Read at most `maxBytes` of a body as text; `undefined` when it is larger or unreadable. */
export async function readBoundedText(response: Response, maxBytes: number): Promise<string | undefined> {
  if (!response.body) return undefined;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      void reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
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
