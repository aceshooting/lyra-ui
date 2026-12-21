/**
 * HTTP plumbing shared by the handler's routes: fixed-code JSON responses, the authorize and
 * rate-limit gates, and the bounded JSON body reader. Every response is `no-store`, and no error
 * body ever carries a message, a provider body or a secret: only `{ error: code }`.
 */
import type { LiveOwner, LiveOwnerScope } from './history.js';
import type { HandlerSettings, LiveRateLimitKind } from './server-options.js';
import type { LiveErrorCode } from './types.js';

const NO_STORE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } as const;

/** A JSON response with the no-store headers. */
export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...NO_STORE, ...headers } });
}

/** An empty 204 response. */
export function noContent(): Response {
  return new Response(null, { status: 204, headers: { ...NO_STORE } });
}

/** A fixed `{ error: code }` response. */
export function failure(status: number, code: LiveErrorCode, headers: Record<string, string> = {}): Response {
  return json({ error: code }, status, headers);
}

/** A streamed NDJSON response; proxies are told not to buffer it. */
export function ndjsonResponse(body: ReadableStream<Uint8Array>): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'application/x-ndjson', 'x-accel-buffering': 'no', ...NO_STORE } });
}

/** A failed gate or body read, carried to the router as an early response. */
export class Refusal extends Error {
  constructor(readonly response: Response) {
    super('request refused');
  }
}

const refuse = (status: number, code: LiveErrorCode, headers?: Record<string, string>): never => {
  throw new Refusal(failure(status, code, headers));
};

/** 403 when `allowedOrigins` is set and the request's `Origin` header is not listed. */
export function checkOrigin(settings: HandlerSettings, request: Request): void {
  const allowed = settings.options.allowedOrigins;
  const origin = request.headers.get('origin');
  if (allowed && origin !== null && !allowed.includes(origin)) refuse(403, 'forbidden');
}

/** The caller's owner from `identify`, if configured: a string of 1 to 200 characters or a JSON copy of an object of at most 2048 characters, else none. A throw is 401. */
export async function identifyCaller(settings: HandlerSettings, request: Request): Promise<LiveOwner | undefined> {
  const identify = settings.options.identify;
  if (!identify) return undefined;
  let owner: unknown;
  try {
    owner = await identify.call(settings.options, request);
  } catch {
    return refuse(401, 'unauthorized');
  }
  if (typeof owner === 'string') return owner.length > 0 && owner.length <= 200 ? owner : undefined;
  if (!isRecord(owner)) return undefined;
  try {
    const text = JSON.stringify(owner);
    const copy: unknown = text.length <= 2048 ? JSON.parse(text) : undefined;
    return isRecord(copy) ? copy as LiveOwner : undefined;
  } catch {
    return undefined;
  }
}

/** The scope of this caller's store calls: none without an `identify` hook, else the owner it named or `null`. */
export function ownerScope(settings: HandlerSettings, owner: LiveOwner | undefined): LiveOwnerScope | undefined {
  return settings.options.identify ? { owner: owner ?? null } : undefined;
}

/** 401 unless `authorize` resolves to exactly `true`; a throwing authorize refuses too. */
export async function checkAuthorized(settings: HandlerSettings, request: Request): Promise<void> {
  let verdict: unknown;
  try {
    verdict = await settings.options.authorize(request, request.signal);
  } catch {
    verdict = false;
  }
  if (verdict !== true) refuse(401, 'unauthorized');
}

/** What an admitting limiter reported: the turns left, and `release`, safe to call more than once (it runs once). */
export interface RateLimitGrant {
  remaining?: number;
  release(): void;
}

function grant(remaining: unknown, release: unknown): RateLimitGrant {
  let pending = typeof release === 'function';
  return {
    ...(typeof remaining === 'number' && Number.isFinite(remaining) && remaining >= 0 ? { remaining: Math.floor(remaining) } : {}),
    release() {
      if (!pending) return;
      pending = false;
      try {
        (release as () => void)();
      } catch {
        // A limiter failure must not affect the response.
      }
    },
  };
}

/**
 * Run `rateLimit` for `kind`. A refusal (or a throw) is 429 with `retry-after` in whole seconds
 * when the limiter gave a delay. Returns the turns left the limiter reported, if any, and its
 * `release` callback (a no-op when it gave none).
 */
export async function checkRateLimit(settings: HandlerSettings, request: Request, kind: LiveRateLimitKind): Promise<RateLimitGrant> {
  const limiter = settings.options.rateLimit;
  if (!limiter) return grant(undefined, undefined);
  let verdict: unknown;
  try {
    verdict = await limiter.call(settings.options, request, kind, request.signal);
  } catch {
    verdict = false;
  }
  if (verdict === true) return grant(undefined, undefined);
  if (typeof verdict === 'object' && verdict !== null) {
    const { ok, retryAfterMs, remaining, release } = verdict as { ok?: unknown; retryAfterMs?: unknown; remaining?: unknown; release?: unknown };
    if (ok === true) return grant(remaining, release);
    if (typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs >= 0) {
      refuse(429, 'rate-limited', { 'retry-after': String(Math.ceil(retryAfterMs / 1000)) });
    }
  }
  return refuse(429, 'rate-limited');
}

function isJson(request: Request): boolean {
  const type = request.headers.get('content-type') ?? '';
  return type.split(';')[0]?.trim().toLowerCase() === 'application/json';
}

/**
 * Read a JSON body of at most `maxBodyBytes`: 415 for another content type, 413 `too-large` for a
 * declared or streamed overflow (stopping the read), 400 `request` for an empty or unparseable body.
 */
export async function readJsonBody(settings: HandlerSettings, request: Request): Promise<unknown> {
  if (!isJson(request)) return refuse(415, 'request');
  const max = settings.limits.maxBodyBytes;
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) return refuse(413, 'too-large');
  if (!request.body) return refuse(400, 'request');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      void reader.cancel().catch(() => undefined);
      return refuse(413, 'too-large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
  } catch {
    return refuse(400, 'request');
  }
}

/** True for a non-array object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
