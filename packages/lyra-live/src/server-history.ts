/**
 * The history routes over the host's `ConversationStore`: browser-mode appends
 * (`POST {base}/history`) and the authorize-gated list, read, export and delete routes, which act
 * inside the caller's owner scope. A store that fails, or needs more than 10 seconds for a request,
 * answers a generic 500 `failed`; nothing a store throws reaches the client.
 */
import { claimConversation } from './conversation-claims.js';
import { LiveHistoryConflictError, validateHistoryRecord, type ConversationStore, type LiveOwner, type LiveOwnerScope } from './history.js';
import { checkRateLimit, failure, isRecord, json, noContent, readJsonBody } from './server-http.js';
import type { HandlerSettings } from './server-options.js';
import { askStore } from './time-limit.js';

const DEFAULT_LIST_LIMIT = 20;
const MAX_LIST_LIMIT = 100;
const MAX_OFFSET = 1_000_000;

async function guarded(work: (signal: AbortSignal) => Promise<Response>): Promise<Response> {
  try {
    return await askStore(work);
  } catch {
    return failure(500, 'failed');
  }
}

function integer(raw: string | null, fallback: number, min: number, max: number): number | undefined {
  if (raw === null) return fallback;
  if (!/^\d{1,7}$/u.test(raw)) return undefined;
  const value = Number(raw);
  return value >= min && value <= max ? value : undefined;
}

/**
 * `POST {base}/history`: a browser-mode turn. The record is validated and bounded like any
 * untrusted input, then stored with `mode: 'byok'` and `usageSource: 'browser'` whatever the body
 * claims. Rate-limited as `history-append`; `authorize` applies only with `historyAppend: 'authorized'` (checked by the router).
 * A record naming a conversation that holds hosted turns or a transcript of any owner, or one the store refuses with
 * `LiveHistoryConflictError`, is 409 `conflict`: a public append can never add turns to a hosted
 * conversation.
 */
export async function appendRoute(settings: HandlerSettings, store: ConversationStore, request: Request, owner: LiveOwner | undefined): Promise<Response> {
  const limit = await checkRateLimit(settings, request, 'history-append');
  try {
    const body = await readJsonBody(settings, request);
    if (!isRecord(body)) return failure(400, 'request');
    const checked = validateHistoryRecord({ ...body, mode: 'byok', usageSource: 'browser' }, settings.options.catalog);
    if (!checked.ok) return failure(checked.code === 'too-large' ? 413 : 400, checked.code);
    const record = checked.value;
    return await guarded(async signal => {
      // Without a scope: another owner's hosted conversation conflicts too.
      const existing = await store.read(record.conversationId);
      signal.throwIfAborted();
      if (existing.some(entry => entry.mode === 'hosted')) return failure(409, 'conflict');
      // A hosted conversation has a transcript before its first turn is stored.
      const transcript = await settings.options.transcripts?.load(record.conversationId);
      signal.throwIfAborted();
      if (transcript !== undefined) return failure(409, 'conflict');
      try {
        await store.append(record, owner === undefined ? {} : { owner });
      } catch (error) {
        if (error instanceof LiveHistoryConflictError) return failure(409, 'conflict');
        throw error;
      }
      return noContent();
    });
  } finally {
    limit.release();
  }
}

/** `GET {base}/history?limit&offset&mode`: limit 1 to 100 (default 20), offset 0 to 1000000, mode `byok` or `hosted`. */
export function listRoute(store: ConversationStore, request: Request, scope?: LiveOwnerScope): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const limit = integer(params.get('limit'), DEFAULT_LIST_LIMIT, 1, MAX_LIST_LIMIT);
  const offset = integer(params.get('offset'), 0, 0, MAX_OFFSET);
  const mode = params.get('mode');
  if (limit === undefined || offset === undefined || (mode !== null && mode !== 'byok' && mode !== 'hosted')) return Promise.resolve(failure(400, 'request'));
  return guarded(async () => json(await store.list({ limit, offset, ...(mode === null ? {} : { mode }) }, scope)));
}

/** `GET {base}/history/:id`: the conversation's records; 404 when the caller has no such conversation. */
export function readRoute(store: ConversationStore, id: string, scope?: LiveOwnerScope): Promise<Response> {
  return guarded(async () => {
    const records = await store.read(id, scope);
    return records.length ? json(records) : failure(404, 'request');
  });
}

/** Whether the caller has no such conversation. Throws when the answer came after the time limit. */
async function isUnknown(store: ConversationStore, id: string, scope: LiveOwnerScope | undefined, signal: AbortSignal): Promise<boolean> {
  const records = await store.read(id, scope);
  signal.throwIfAborted();
  return !records.length;
}

/** `GET {base}/history/:id/export`: the store's JSON export as a download; 404 when the caller has no such conversation. */
export function exportRoute(store: ConversationStore, id: string, scope?: LiveOwnerScope): Promise<Response> {
  return guarded(async signal => {
    if (await isUnknown(store, id, scope, signal)) return failure(404, 'request');
    const body = await store.export(id, scope);
    return new Response(body, {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'content-disposition': `attachment; filename="conversation-${id}.json"`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  });
}

/** `DELETE {base}/history/:id` (the router has checked the `x-lyra-live: 1` guard and authorize); 404 outside the caller's scope. Without a scope the store alone decides. While a stateful turn of the conversation runs it is 429 `rate-limited`, as that turn would store the conversation again. */
export async function deleteRoute(settings: HandlerSettings, store: ConversationStore, id: string, scope?: LiveOwnerScope): Promise<Response> {
  const claim = settings.options.transcripts && await claimConversation(settings, id, scope);
  try {
    return await guarded(async signal => {
      if (scope !== undefined && await isUnknown(store, id, scope, signal)) return failure(404, 'request');
      const deleted = store.delete(id, scope);
      await (claim?.during(deleted) ?? deleted);
      return noContent();
    });
  } finally {
    claim?.release();
  }
}
