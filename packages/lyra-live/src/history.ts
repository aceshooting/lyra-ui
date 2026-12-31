/**
 * Conversation history contract: the stored record shape, its bounded validator and a store backed
 * by the `/history` routes of `createLiveChatHandler`. A record never carries credentials; unknown
 * keys are dropped on validation so a stray `apiKey` cannot be persisted.
 */
import type { LyraGenCatalog } from '@aceshooting/lyra-gen/types.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';
import { askStore, PAGE_STORE_TIMEOUT_MS, withTimeLimit } from './time-limit.js';
import type { JsonValue, LiveErrorCode, LiveUsage } from './types.js';
import { withoutTrailingSlashes } from './url-path.js';
import { readBoundedResponseText, readResponseErrorCode, utf8Bytes } from './utf8.js';

/** How a stored turn ended. */
export type HistoryOutcome = 'ok' | 'error' | 'refusal';

/** One turn, as stored by a `ConversationStore`. A failed turn keeps its prompt and an empty reply. */
export interface HistoryRecord {
  id: string;
  conversationId: string;
  createdAt: string;
  mode: 'byok' | 'hosted';
  provider: string;
  model: string;
  prompt: string;
  reply: string;
  dashboards: { title: string; view: JsonValue }[];
  toolCalls: { name: string; input: JsonValue; isError: boolean }[];
  usage: LiveUsage;
  usageSource: 'provider' | 'browser';
  /** How the turn ended; the server handler always sets it. Absent in records written before it existed. */
  outcome?: HistoryOutcome;
  /** The failure code of an `error` or `refusal` turn: a `LiveErrorCode` or a host code of the same shape. */
  errorCode?: LiveErrorCode | (string & {});
  /** Host-priced cost of the turn in US dollars, when the host supplies a price function. */
  costUsd?: number;
  /**
   * True when the turn was too large for a record, so a part of it was shortened or left out: the
   * prompt, the reply, dashboards, tool calls or their input. Absent when the record is complete or
   * was written before the member existed.
   */
  truncated?: boolean;
}

/** One conversation in a listing; stores answer the most recently stored first. */
export interface HistorySummary {
  conversationId: string;
  createdAt: string;
  updatedAt: string;
  mode: 'byok' | 'hosted';
  provider: string;
  model: string;
  firstPrompt: string;
  turns: number;
  /** Sum of the turns' `costUsd`, when any turn was priced. */
  costUsd?: number;
}

/** The caller as named by the handler's `identify` hook: an id, or a JSON object such as `{ user, org }`. */
export type LiveOwner = string | { [key: string]: JsonValue };

/**
 * The caller a store call acts for. The handler passes it only when it has an `identify` hook:
 * `owner` is the hook's answer, or `null` for a caller it did not name, who reaches only what was
 * stored without an owner. A call without a scope covers every owner. An object owner is a new copy
 * on every request, so compare owners by value.
 */
export interface LiveOwnerScope {
  owner: LiveOwner | null;
}

/** What the handler knows about an appended record beyond the record itself. */
export interface HistoryAppendOptions {
  /** The caller as named by the handler's `identify` hook, when it has one. */
  owner?: LiveOwner;
}

/**
 * Thrown by a store's `append` when the record may not join its conversation (for example a
 * browser-mode record naming a hosted conversation, or another owner's). The handler answers 409
 * `conflict`; `httpConversationStore` throws it for a 409 answer.
 */
export class LiveHistoryConflictError extends Error {
  readonly code = 'conflict' as const;
  constructor() {
    super('history append conflicts with the stored conversation');
    this.name = 'LiveHistoryConflictError';
  }
}

/**
 * Persistence for conversations; implemented by `httpConversationStore` and by host servers. A store
 * behind an `identify` hook keeps the owner of each conversation and treats one outside `scope` as
 * unknown: without that, every admitted caller reaches every conversation.
 *
 * Behind `createLiveChatHandler` a store has 10 seconds for the `append` at the end of a turn, and for
 * all calls of one history request together; in `browserTransport` it has 30 seconds for an `append`.
 * If it takes longer, that counts as a failure: the turn ends as not saved, and the history request
 * answers 500 `failed`. The call is not cancelled and may still take effect, so give your database
 * calls a shorter limit.
 */
export interface ConversationStore {
  /**
   * Store one turn. `options.owner` comes from the handler's `identify` hook; throw
   * `LiveHistoryConflictError` to refuse the record, for example when another owner has the conversation.
   */
  append(record: HistoryRecord, options?: HistoryAppendOptions): Promise<void>;
  /**
   * The conversations, most recently stored first. Order (and evict) by the time the store received
   * a turn: a browser-mode record's `createdAt` is whatever the client sent.
   */
  list(query: { limit: number; offset: number; mode?: 'byok' | 'hosted' }, scope?: LiveOwnerScope): Promise<HistorySummary[]>;
  /** The conversation's records, oldest first; empty when it is unknown or outside `scope`. */
  read(conversationId: string, scope?: LiveOwnerScope): Promise<HistoryRecord[]>;
  /** The conversation as a downloadable JSON document (the handler serves it as `application/json`). */
  export(conversationId: string, scope?: LiveOwnerScope): Promise<string>;
  delete(conversationId: string, scope?: LiveOwnerScope): Promise<void>;
}

const idPattern = /^[A-Za-z0-9_-]{8,64}$/u;
const errorCodePattern = /^[a-z][a-z0-9-]{0,47}$/u;
const MAX_PROMPT = 4000;
const MAX_REPLY = 65536;
const MAX_DASHBOARDS = 8;
const MAX_TOOL_CALLS = 32;
const MAX_BYTES = 524288;
const MAX_LABEL = 200;
const MAX_DEPTH = 64;

type Failure = 'request' | 'too-large';
class Reject extends Error {
  constructor(readonly code: Failure) { super(code); }
}
const fail = (code: Failure): never => { throw new Reject(code); };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function text(value: unknown, max: number, allowEmpty = false): string {
  if (typeof value !== 'string') return fail('request');
  if (value.length > max) return fail('too-large');
  if (!allowEmpty && value.length === 0) return fail('request');
  return value;
}

function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fail('request');
  return value;
}

/** Copy a JSON value into fresh plain objects, rejecting anything that is not JSON. */
function json(value: unknown, depth = 0): JsonValue {
  if (depth > MAX_DEPTH) return fail('request');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : fail('request');
  if (Array.isArray(value)) return value.map(item => json(item, depth + 1));
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, json(item, depth + 1)]));
  return fail('request');
}

function usage(value: unknown): LiveUsage {
  if (!isRecord(value)) return fail('request');
  const out: LiveUsage = { input: count(value['input']), output: count(value['output']) };
  if (value['cacheRead'] !== undefined) out.cacheRead = count(value['cacheRead']);
  if (value['cacheWrite'] !== undefined) out.cacheWrite = count(value['cacheWrite']);
  if (value['cacheWrite1h'] !== undefined) out.cacheWrite1h = count(value['cacheWrite1h']);
  if (value['estimated'] !== undefined) {
    if (typeof value['estimated'] !== 'boolean') return fail('request');
    out.estimated = value['estimated'];
  }
  if (value['serverTools'] !== undefined) {
    if (!isRecord(value['serverTools'])) return fail('request');
    const entries = Object.entries(value['serverTools']);
    if (entries.length > MAX_TOOL_CALLS) return fail('too-large');
    out.serverTools = Object.fromEntries(entries.map(([name, n]) => [text(name, MAX_LABEL), count(n)]));
  }
  return out;
}

function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value)) return fail('request');
  if (value.length > max) return fail('too-large');
  return value;
}

function build(input: unknown, catalog: LyraGenCatalog): HistoryRecord {
  if (!isRecord(input)) return fail('request');
  const id = input['id'];
  const conversationId = input['conversationId'];
  if (typeof id !== 'string' || !idPattern.test(id) || typeof conversationId !== 'string' || !idPattern.test(conversationId)) return fail('request');
  const createdAt = text(input['createdAt'], 40);
  if (Number.isNaN(Date.parse(createdAt))) return fail('request');
  const mode = input['mode'];
  const usageSource = input['usageSource'];
  if (mode !== 'byok' && mode !== 'hosted') return fail('request');
  if (usageSource !== 'provider' && usageSource !== 'browser') return fail('request');
  const dashboards = list(input['dashboards'], MAX_DASHBOARDS).map(entry => {
    if (!isRecord(entry)) return fail('request');
    const view = json(entry['view']);
    if (!validateView(view, catalog).ok) return fail('request');
    return { title: text(entry['title'], MAX_LABEL, true), view };
  });
  const toolCalls = list(input['toolCalls'], MAX_TOOL_CALLS).map(entry => {
    if (!isRecord(entry) || typeof entry['isError'] !== 'boolean') return fail('request');
    return { name: text(entry['name'], MAX_LABEL), input: json(entry['input']), isError: entry['isError'] };
  });
  const record: HistoryRecord = {
    id,
    conversationId,
    createdAt,
    mode,
    provider: text(input['provider'], MAX_LABEL),
    model: text(input['model'], MAX_LABEL),
    prompt: text(input['prompt'], MAX_PROMPT, true),
    reply: text(input['reply'], MAX_REPLY, true),
    dashboards,
    toolCalls,
    usage: usage(input['usage']),
    usageSource,
  };
  const { outcome, errorCode, costUsd, truncated } = input;
  if (outcome !== undefined) {
    if (outcome !== 'ok' && outcome !== 'error' && outcome !== 'refusal') return fail('request');
    record.outcome = outcome;
  }
  if (errorCode !== undefined) {
    // A code belongs to a failed turn only.
    if (typeof errorCode !== 'string' || !errorCodePattern.test(errorCode) || record.outcome === 'ok' || record.outcome === undefined) return fail('request');
    record.errorCode = errorCode;
  }
  if (costUsd !== undefined) record.costUsd = count(costUsd);
  if (truncated !== undefined) {
    if (typeof truncated !== 'boolean') return fail('request');
    if (truncated) record.truncated = true;
  }
  return record;
}

/**
 * Validate and normalize an untrusted record. `outcome` is optional; `errorCode` (lowercase
 * letters, digits and hyphens, at most 48 characters) needs an `error` or `refusal` outcome;
 * `costUsd` is finite and non-negative; `truncated` is a boolean, kept only when true. Unknown keys are dropped at every level; a count,
 * length or serialized-size overflow is `too-large`, anything malformed (including a dashboard
 * that fails `validateView` against `catalog`) is `request`.
 */
export function validateHistoryRecord(input: unknown, catalog: LyraGenCatalog): { ok: true; value: HistoryRecord } | { ok: false; code: Failure } {
  try {
    const value = build(input, catalog);
    if (utf8Bytes(JSON.stringify(value)) > MAX_BYTES) return { ok: false, code: 'too-large' };
    return { ok: true, value };
  } catch (error) {
    if (error instanceof Reject) return { ok: false, code: error.code };
    throw error;
  }
}

/** Build a record for a finished turn; `id` is a fresh UUID and `createdAt` is now. */
export function createHistoryRecord(p: Omit<HistoryRecord, 'id' | 'createdAt'>): HistoryRecord {
  return { ...p, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
}

class HttpStatusError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(`history request failed (${code}, ${status})`);
  }
}

const MAX_HISTORY_LIST_BYTES = 2_097_152;
const MAX_HISTORY_CONVERSATION_BYTES = 33_554_432;

async function readBoundedHistoryText(response: Response, maxBytes: number): Promise<string> {
  const read = await readBoundedResponseText(response, maxBytes);
  if (read.ok) return read.text;
  if (read.reason === 'too-large') throw new Error('history response too large');
  throw new Error('history response unreadable');
}

async function readBoundedHistoryJson(response: Response, maxBytes: number): Promise<unknown> {
  const text = await readBoundedHistoryText(response, maxBytes);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error('history response malformed');
  }
}

/** Options for {@link httpConversationStore}. */
export interface HttpConversationStoreOptions {
  fetch?: typeof fetch;
  /** Credentials mode for every request; default `'same-origin'` (matching `serverTransport`). */
  credentials?: RequestCredentials;
  /** Per-request timeout in milliseconds, the transfer of the answer included; default 30000. Raise it for long conversations over slow connections. */
  timeoutMs?: number;
  /** Optional abort signal cancelling in-flight store requests. */
  signal?: AbortSignal;
}

/**
 * A `ConversationStore` over the `/history` routes served by `createLiveChatHandler`. Every
 * request (`append`, `list`, `read`, `export`, `delete`) is bounded by `timeoutMs` (default 30 s)
 * and optional `signal`, cancelling stalled requests and discarding unused response bodies. A `read` that
 * answers 404 resolves with `[]`; any other failure rejects.
 */
export function httpConversationStore(baseUrl: string, opts: HttpConversationStoreOptions = {}): ConversationStore {
  const base = withoutTrailingSlashes(baseUrl);
  const credentials = opts.credentials ?? 'same-origin';
  const timeoutMs = typeof opts.timeoutMs === 'number' && Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0
    ? Math.floor(opts.timeoutMs)
    : PAGE_STORE_TIMEOUT_MS;
  const timed = <T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> =>
    opts.signal ? withTimeLimit(work, opts.signal, timeoutMs) : askStore(work, timeoutMs);
  const call = async (path: string, init?: RequestInit): Promise<Response> => {
    const response = await (opts.fetch ?? fetch)(`${base}${path}`, { credentials, ...init });
    if (!response.ok) {
      throw new HttpStatusError(response.status, await readResponseErrorCode(response));
    }
    return response;
  };
  const conversation = (id: string): string => `/history/${encodeURIComponent(id)}`;
  return {
    async append(record) {
      try {
        // The signal ends a request nobody answers, so it does not keep one of the page's few connections.
        await timed(async signal => {
          const response = await call('/history', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(record), signal });
          void response.body?.cancel().catch(() => undefined);
        });
      } catch (error) {
        throw error instanceof HttpStatusError && error.status === 409 ? new LiveHistoryConflictError() : error;
      }
    },
    async list(query) {
      return timed(async signal => {
        const params = new URLSearchParams({ limit: String(query.limit), offset: String(query.offset) });
        if (query.mode) params.set('mode', query.mode);
        const body = await readBoundedHistoryJson(await call(`/history?${params.toString()}`, { signal }), MAX_HISTORY_LIST_BYTES);
        if (!Array.isArray(body)) throw new Error('history response malformed');
        return body as HistorySummary[];
      });
    },
    async read(conversationId) {
      return timed(async signal => {
        const response = await call(conversation(conversationId), { signal }).catch((error: unknown) => {
          if (error instanceof HttpStatusError && error.status === 404) return undefined;
          throw error;
        });
        if (!response) return [];
        const body = await readBoundedHistoryJson(response, MAX_HISTORY_CONVERSATION_BYTES);
        if (!Array.isArray(body)) throw new Error('history response malformed');
        return body as HistoryRecord[];
      });
    },
    async export(conversationId) {
      return timed(async signal =>
        readBoundedHistoryText(await call(`${conversation(conversationId)}/export`, { signal }), MAX_HISTORY_CONVERSATION_BYTES));
    },
    async delete(conversationId) {
      await timed(async signal => {
        const response = await call(conversation(conversationId), { method: 'DELETE', headers: { 'x-lyra-live': '1' }, signal });
        void response.body?.cancel().catch(() => undefined);
      });
    },
  };
}
