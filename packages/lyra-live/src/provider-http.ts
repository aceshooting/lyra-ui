/**
 * HTTP plumbing shared by the provider connectors: one guarded `fetch`
 * that reduces every failure to a `LiveProviderError` code, a byte-capped JSON reader for model
 * lists, and the JSON guards used by each stream reader. Nothing here reads a key, a request or
 * a response body into an error.
 */
import { newCallIds } from './call-ids.js';
import { LiveProviderError, type LiveConnector, type LiveModelInfo, type LiveModelRequest, type LiveRetryPolicy, type LiveStreamEvent } from './connector.js';
import { addUsage, type JsonValue, type LiveErrorCode, type LiveUsage } from './types.js';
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

const MAX_RETRIES = 4;
const MIN_RETRY_BASE_MS = 10;
const MAX_RETRY_BASE_MS = 5000;
const MAX_RETRY_DELAY_MS = 30_000;

/** Resolved, clamped retry settings. */
export interface ResolvedRetryPolicy {
  readonly maxRetries: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly downgradeEffortOnRetry: boolean;
}

/** Clamp optional retry settings into their safe bounds. */
export function clampRetryPolicy(policy?: LiveRetryPolicy): ResolvedRetryPolicy {
  const num = (v: number | undefined): number => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : Number.NaN);
  const rawRetries = num(policy?.maxRetries);
  const maxRetries = Number.isNaN(rawRetries) || rawRetries <= 0 ? 0 : Math.min(rawRetries, MAX_RETRIES);
  const rawBase = num(policy?.baseDelayMs);
  const base = Number.isNaN(rawBase) || rawBase <= 0 ? 2000 : Math.min(Math.max(rawBase, MIN_RETRY_BASE_MS), MAX_RETRY_BASE_MS);
  const rawMax = num(policy?.maxDelayMs);
  const maxDelayMs = Number.isNaN(rawMax) || rawMax <= 0 ? 10_000 : Math.min(rawMax, MAX_RETRY_DELAY_MS);
  return {
    maxRetries,
    baseDelayMs: Math.min(base, maxDelayMs),
    maxDelayMs,
    downgradeEffortOnRetry: policy?.downgradeEffortOnRetry === true,
  };
}

/** Internal signal thrown by a stream reader before any visible output to trigger a bounded retry. */
export class RetryStreamSignal {
  constructor(
    readonly lightEffort: boolean,
    readonly immediate: boolean,
  ) {}
}

/** Per-attempt stream reader context passed by `providerStream`. */
export interface StreamReadContext {
  readonly canRetry: boolean;
  readonly canDowngrade: boolean;
  readonly emitReasoning: boolean;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 529;
}

function isRetryableHttpError(error: LiveProviderError): boolean {
  return error.status === undefined ? error.code === 'network' : isRetryableStatus(error.status);
}

function isRetryableStreamCode(code: LiveErrorCode): boolean {
  return code === 'provider-rate-limit' || code === 'provider-unavailable' || code === 'provider-stream';
}

function isContentEvent(event: LiveStreamEvent): boolean {
  return event.type === 'text-delta' || event.type === 'reasoning-delta' || event.type === 'tool-call' || event.type === 'provider-block';
}

function isThinkingProviderBlock(event: LiveStreamEvent): boolean {
  if (event.type !== 'provider-block' || !isObject(event.block)) return false;
  const type = event.block['type'];
  return type === 'thinking' || type === 'redacted_thinking' || type === 'reasoning-content';
}

function parseRetryAfterMs(headers: Headers, maxDelayMs: number): number | undefined {
  const raw = headers.get('retry-after')?.trim();
  if (!raw || !/^\d+$/u.test(raw)) return undefined;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds)) return maxDelayMs;
  return Math.min(seconds * 1000, maxDelayMs);
}

function retryDelayMs(policy: ResolvedRetryPolicy, attempt: number, retryAfterMs?: number): number {
  const backoff = Math.min(policy.baseDelayMs * (2 ** Math.min(attempt, 10)), policy.maxDelayMs);
  return Math.min(retryAfterMs ?? backoff, policy.maxDelayMs);
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new LiveProviderError('aborted'));
    };
    const timer: ReturnType<typeof setTimeout> = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

const ZERO_USAGE: LiveUsage = { input: 0, output: 0 };

/** Shared usage accumulator across retried attempts so dropped attempts stay counted in the turn total. */
class RetryUsage {
  private dropped: LiveUsage | undefined;
  private attempt: Partial<LiveUsage> | undefined;

  onUsage(usage: Partial<LiveUsage>): Partial<LiveUsage> {
    this.attempt = usage;
    return this.dropped ? addUsage(this.dropped, usage) : usage;
  }

  dropAttempt(): void {
    if (!this.attempt) return;
    this.dropped = addUsage(this.dropped ?? ZERO_USAGE, this.attempt);
    this.attempt = undefined;
  }
}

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

/** Internal fetch helper returning any parsed `Retry-After` alongside the `LiveProviderError`. */
async function fetchForStream(
  send: FetchLike,
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  maxDelayMs: number,
  refine?: RefineStatus,
): Promise<{ ok: true; response: Response } | { ok: false; error: LiveProviderError; retryAfterMs?: number }> {
  let response: Response;
  try {
    response = await send(url, { ...init, redirect: 'manual', credentials: 'omit', signal });
  } catch {
    return { ok: false, error: new LiveProviderError(signal.aborted ? 'aborted' : 'network') };
  }
  if (!response.ok) {
    const retryAfterMs = parseRetryAfterMs(response.headers, maxDelayMs);
    let code = statusCode(response.status);
    if (refine) code = await refine(response, code).catch(() => code);
    void response.body?.cancel().catch(() => undefined);
    // A browser answers a refused redirect with status 0, which says nothing.
    return {
      ok: false,
      error: new LiveProviderError(code, response.status || undefined),
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    };
  }
  return { ok: true, response };
}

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
  const outcome = await fetchForStream(send, url, init, signal, 0, refine);
  if (!outcome.ok) throw outcome.error;
  return outcome.response;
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

/** Defer request construction until iteration, guard HTTP and stream failures, and apply bounded pre-output retries. Reasoning nobody asked for is left out. */
export function providerStream(
  send: FetchLike,
  request: (req: LiveModelRequest, lightRetry?: boolean) => { url: string; headers: HeadersInit; body: JsonObject },
  readEvents: (
    body: ReadableStream<Uint8Array>,
    signal: AbortSignal,
    newId: (own?: string) => string,
    context: StreamReadContext,
  ) => AsyncIterable<LiveStreamEvent>,
  refine?: RefineStatus,
  retry?: ResolvedRetryPolicy,
  canDowngrade: boolean | ((req: LiveModelRequest) => boolean) = false,
): LiveConnector['stream'] {
  const policy = retry ?? clampRetryPolicy();
  return async function* (req, signal) {
    const downgrade = typeof canDowngrade === 'function' ? canDowngrade(req) : canDowngrade;
    const usage = new RetryUsage();
    let lightRetry = false;
    for (let attempt = 0; ; attempt += 1) {
      let url: string;
      let init: RequestInit;
      try {
        const { headers, body, ...target } = request(req, lightRetry);
        url = target.url;
        init = { method: 'POST', headers, body: JSON.stringify(body) };
      } catch (error) {
        // A host callback such as `extraBody` failed, or a value cannot be sent. Its message stays here.
        throw error instanceof LiveProviderError ? error : new LiveProviderError(signal.aborted ? 'aborted' : 'failed');
      }
      const fetched = await fetchForStream(send, url, init, signal, policy.maxDelayMs, refine);
      if (!fetched.ok) {
        if (!signal.aborted && attempt < policy.maxRetries && isRetryableHttpError(fetched.error)) {
          await sleepWithAbort(retryDelayMs(policy, attempt, fetched.retryAfterMs), signal);
          continue;
        }
        throw fetched.error;
      }
      if (!fetched.response.body) throw streamFailure();
      let emittedContent = false;
      const pendingThinking: LiveStreamEvent[] = [];
      const context: StreamReadContext = {
        canRetry: attempt < policy.maxRetries,
        canDowngrade: downgrade,
        emitReasoning: Boolean(req.reasoning),
      };
      try {
        for await (const event of readEvents(fetched.response.body, signal, newCallIds(req.messages), context)) {
          if (event.type === 'reasoning-delta' && !req.reasoning) continue;
          if (event.type === 'usage') {
            yield { type: 'usage', usage: usage.onUsage(event.usage) };
            continue;
          }
          if (!emittedContent && isThinkingProviderBlock(event)) {
            pendingThinking.push(event);
            continue;
          }
          if (event.type === 'stop') {
            while (pendingThinking.length) yield pendingThinking.shift()!;
            yield event;
            continue;
          }
          if (isContentEvent(event)) {
            emittedContent = true;
            while (pendingThinking.length) yield pendingThinking.shift()!;
          }
          yield event;
        }
        break;
      } catch (error) {
        if (error instanceof RetryStreamSignal && !emittedContent && !signal.aborted && attempt < policy.maxRetries) {
          usage.dropAttempt();
          if (error.lightEffort || (downgrade && attempt + 1 === policy.maxRetries)) lightRetry = true;
          if (!error.immediate) await sleepWithAbort(retryDelayMs(policy, attempt), signal);
          continue;
        }
        const providerError = error instanceof LiveProviderError ? error : endedEarly(signal);
        if (!emittedContent && !signal.aborted && attempt < policy.maxRetries && isRetryableStreamCode(providerError.code)) {
          usage.dropAttempt();
          if (downgrade && attempt + 1 === policy.maxRetries) lightRetry = true;
          await sleepWithAbort(retryDelayMs(policy, attempt), signal);
          continue;
        }
        throw providerError;
      }
    }
  };
}
