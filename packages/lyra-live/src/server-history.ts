/**
 * The history routes over the host's `ConversationStore`: browser-mode appends
 * (`POST {base}/history`) and the authorize-gated list, read, export and delete routes. Store
 * failures answer a generic 500 `failed`; nothing a store throws reaches the client.
 */
import { validateHistoryRecord, type ConversationStore } from './history.js';
import { checkRateLimit, failure, isRecord, json, noContent, readJsonBody } from './server-http.js';
import type { HandlerSettings } from './server-options.js';

const DEFAULT_LIST_LIMIT = 20;
const MAX_LIST_LIMIT = 100;
const MAX_OFFSET = 1_000_000;

async function guarded(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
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
 */
export async function appendRoute(settings: HandlerSettings, store: ConversationStore, request: Request): Promise<Response> {
  await checkRateLimit(settings, request, 'history-append');
  const body = await readJsonBody(settings, request);
  if (!isRecord(body)) return failure(400, 'request');
  const checked = validateHistoryRecord({ ...body, mode: 'byok', usageSource: 'browser' }, settings.options.catalog);
  if (!checked.ok) return failure(checked.code === 'too-large' ? 413 : 400, checked.code);
  return guarded(async () => {
    await store.append(checked.value);
    return noContent();
  });
}

/** `GET {base}/history?limit&offset&mode`: limit 1 to 100 (default 20), offset 0 to 1000000, mode `byok` or `hosted`. */
export function listRoute(store: ConversationStore, request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const limit = integer(params.get('limit'), DEFAULT_LIST_LIMIT, 1, MAX_LIST_LIMIT);
  const offset = integer(params.get('offset'), 0, 0, MAX_OFFSET);
  const mode = params.get('mode');
  if (limit === undefined || offset === undefined || (mode !== null && mode !== 'byok' && mode !== 'hosted')) return Promise.resolve(failure(400, 'request'));
  return guarded(async () => json(await store.list({ limit, offset, ...(mode === null ? {} : { mode }) })));
}

/** `GET {base}/history/:id`: the conversation's records; 404 when it has none. */
export function readRoute(store: ConversationStore, id: string): Promise<Response> {
  return guarded(async () => {
    const records = await store.read(id);
    return records.length ? json(records) : failure(404, 'request');
  });
}

/** `GET {base}/history/:id/export`: the store's JSON export as a download. */
export function exportRoute(store: ConversationStore, id: string): Promise<Response> {
  return guarded(async () => {
    const body = await store.export(id);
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

/** `DELETE {base}/history/:id` (the router has checked the `x-lyra-live: 1` guard and authorize). */
export function deleteRoute(store: ConversationStore, id: string): Promise<Response> {
  return guarded(async () => {
    await store.delete(id);
    return noContent();
  });
}
