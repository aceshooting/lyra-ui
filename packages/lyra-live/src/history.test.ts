import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { unanswered } from '../test/fake-connector.js';
import { createHistoryRecord, httpConversationStore, LiveHistoryConflictError, validateHistoryRecord } from './history.js';
import type { HistoryRecord } from './history.js';

const view = { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'live', revision: 0, root: { id: 'root', type: 'text', text: 'Hello' } };
const record = (): HistoryRecord => ({
  id: 'record-0001', conversationId: 'conversation-1', createdAt: '2026-12-18T10:00:00.000Z', mode: 'byok', provider: 'p', model: 'model-a',
  prompt: 'hi', reply: 'ok', dashboards: [{ title: 'T', view }], toolCalls: [{ name: 'tool', input: { a: 1 }, isError: false }],
  usage: { input: 1, output: 2 }, usageSource: 'browser', outcome: 'ok',
});
const check = (patch: Partial<Record<keyof HistoryRecord, unknown>>) => validateHistoryRecord({ ...record(), ...patch }, initialCatalog);

test('a well-formed record round-trips', () => {
  const result = check({});
  assert.ok(result.ok);
  assert.deepEqual(result.ok && result.value, record());
});

test('truncated is an optional boolean that is kept only when true', () => {
  const kept = check({ truncated: true });
  assert.equal(kept.ok && kept.value.truncated, true);
  const complete = check({ truncated: false });
  assert.deepEqual(complete.ok && complete.value, record());
  for (const wrong of ['yes', 1, null]) assert.deepEqual(check({ truncated: wrong }), { ok: false, code: 'request' });
});

test('prompt, reply, dashboard and tool-call bounds pass at the limit and fail one past it', () => {
  assert.ok(check({ prompt: 'a'.repeat(4000) }).ok);
  assert.deepEqual(check({ prompt: 'a'.repeat(4001) }), { ok: false, code: 'too-large' });
  assert.ok(check({ reply: 'a'.repeat(65536) }).ok);
  assert.deepEqual(check({ reply: 'a'.repeat(65537) }), { ok: false, code: 'too-large' });
  assert.ok(check({ dashboards: Array.from({ length: 8 }, () => ({ title: 'T', view })) }).ok);
  assert.deepEqual(check({ dashboards: Array.from({ length: 9 }, () => ({ title: 'T', view })) }), { ok: false, code: 'too-large' });
  const call = { name: 'tool', input: null, isError: false };
  assert.ok(check({ toolCalls: Array.from({ length: 32 }, () => call) }).ok);
  assert.deepEqual(check({ toolCalls: Array.from({ length: 33 }, () => call) }), { ok: false, code: 'too-large' });
});

test('serialized size is capped at 524288 bytes', () => {
  const big = (n: number) => Array.from({ length: 32 }, () => ({ name: 'tool', input: 'x'.repeat(n), isError: false }));
  assert.ok(check({ toolCalls: big(10000) }).ok);
  assert.deepEqual(check({ toolCalls: big(17000) }), { ok: false, code: 'too-large' });
});

test('ids must match the allowed pattern', () => {
  assert.ok(check({ id: 'a'.repeat(64) }).ok);
  assert.deepEqual(check({ id: 'a'.repeat(65) }), { ok: false, code: 'request' });
  assert.deepEqual(check({ id: 'short' }), { ok: false, code: 'request' });
  assert.deepEqual(check({ conversationId: 'bad id with spaces' }), { ok: false, code: 'request' });
});

test('unknown keys are dropped at every level', () => {
  const dirty = { ...record(), apiKey: 'secret', usage: { input: 1, output: 2, token: 'x' }, toolCalls: [{ name: 'tool', input: 1, isError: false, authorization: 'y' }] };
  const result = validateHistoryRecord(dirty, initialCatalog);
  assert.ok(result.ok);
  assert.ok(!JSON.stringify(result.ok && result.value).includes('secret'));
  assert.deepEqual(result.ok && Object.keys(result.value).sort(), Object.keys(record()).sort());
  assert.deepEqual(result.ok && result.value.usage, { input: 1, output: 2 });
});

test('an invalid dashboard view is rejected as a request error', () => {
  assert.deepEqual(check({ dashboards: [{ title: 'T', view: { nope: true } }] }), { ok: false, code: 'request' });
});

test('usage numbers must be finite and non-negative', () => {
  assert.deepEqual(check({ usage: { input: -1, output: 0 } }), { ok: false, code: 'request' });
  assert.deepEqual(check({ usage: { input: Number.POSITIVE_INFINITY, output: 0 } }), { ok: false, code: 'request' });
  assert.deepEqual(check({ usage: { input: 0, output: Number.NaN } }), { ok: false, code: 'request' });
  assert.ok(check({ usage: { input: 0, output: 0, cacheRead: 1, serverTools: { web_search: 2 }, estimated: true } }).ok);
});

test('non-object input and bad enums are request errors', () => {
  assert.deepEqual(validateHistoryRecord('x', initialCatalog), { ok: false, code: 'request' });
  assert.deepEqual(check({ mode: 'other' }), { ok: false, code: 'request' });
  assert.deepEqual(check({ usageSource: 'other' }), { ok: false, code: 'request' });
});

test('outcome is optional, errorCode only on a failed turn, costUsd finite and non-negative', () => {
  const legacy = check({ outcome: undefined });
  assert.ok(legacy.ok && !('outcome' in legacy.value));
  assert.deepEqual(check({ outcome: 'other' }), { ok: false, code: 'request' });
  const failed = check({ outcome: 'error', errorCode: 'provider-stream', reply: '', dashboards: [], costUsd: 0.25 });
  assert.ok(failed.ok);
  assert.equal(failed.ok && failed.value.errorCode, 'provider-stream');
  assert.equal(failed.ok && failed.value.costUsd, 0.25);
  assert.ok(check({ outcome: 'refusal', errorCode: 'refusal' }).ok);
  assert.ok(check({ outcome: 'error', errorCode: 'host-quota' }).ok, 'host-defined codes are kept');
  assert.deepEqual(check({ outcome: 'ok', errorCode: 'failed' }), { ok: false, code: 'request' });
  assert.deepEqual(check({ outcome: 'error', errorCode: 'Not A Code' }), { ok: false, code: 'request' });
  assert.deepEqual(check({ outcome: 'error', errorCode: `a${'b'.repeat(48)}` }), { ok: false, code: 'request' });
  assert.ok(check({ outcome: 'error', errorCode: `a${'b'.repeat(47)}` }).ok);
  assert.deepEqual(check({ outcome: undefined, errorCode: 'failed' }), { ok: false, code: 'request' });
  assert.deepEqual(check({ costUsd: -1 }), { ok: false, code: 'request' });
  assert.deepEqual(check({ costUsd: Number.NaN }), { ok: false, code: 'request' });
  const plain = check({});
  assert.ok(plain.ok && !('errorCode' in plain.value) && !('costUsd' in plain.value));
});

test('createHistoryRecord assigns a UUID id and timestamp', () => {
  const { id: _id, createdAt: _createdAt, ...rest } = record();
  const made = createHistoryRecord(rest);
  assert.match(made.id, /^[0-9a-f-]{36}$/u);
  assert.ok(!Number.isNaN(Date.parse(made.createdAt)));
  assert.ok(validateHistoryRecord(made, initialCatalog).ok);
});

interface Call { url: string; init?: RequestInit }
function fakeFetch(body: unknown, status = 200): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fake = ((url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
  }) as typeof fetch;
  return { fetch: fake, calls };
}

test('httpConversationStore maps each operation to its route', async () => {
  const { fetch: f, calls } = fakeFetch([]);
  const store = httpConversationStore('https://example.test/api/', { fetch: f });
  await store.append(record());
  await store.list({ limit: 10, offset: 20, mode: 'byok' });
  await store.list({ limit: 5, offset: 0 });
  await store.read('conversation-1');
  await store.delete('conversation-1');
  assert.equal(calls[0]!.url, 'https://example.test/api/history');
  assert.equal(calls[0]!.init?.method, 'POST');
  assert.equal(JSON.parse(String(calls[0]!.init?.body)).id, 'record-0001');
  assert.equal(calls[1]!.url, 'https://example.test/api/history?limit=10&offset=20&mode=byok');
  assert.equal(calls[2]!.url, 'https://example.test/api/history?limit=5&offset=0');
  assert.equal(calls[3]!.url, 'https://example.test/api/history/conversation-1');
  assert.equal(calls[4]!.url, 'https://example.test/api/history/conversation-1');
  assert.equal(calls[4]!.init?.method, 'DELETE');
  assert.deepEqual(calls[4]!.init?.headers, { 'x-lyra-live': '1' });
});

test('export reads the export route as text', async () => {
  const { fetch: f, calls } = fakeFetch('# transcript');
  assert.equal(await httpConversationStore('https://example.test', { fetch: f }).export('conversation-1'), '# transcript');
  assert.equal(calls[0]!.url, 'https://example.test/history/conversation-1/export');
});

test('a failed response rejects without exposing its body', async () => {
  const { fetch: f } = fakeFetch('secret provider body', 500);
  await assert.rejects(httpConversationStore('https://example.test', { fetch: f }).read('conversation-1'), error => error instanceof Error && !error.message.includes('secret'));
});

test('cacheWrite1h is kept when it is a finite non-negative count', () => {
  const ok = check({ usage: { input: 1, output: 1, cacheWrite: 5, cacheWrite1h: 3 } });
  assert.ok(ok.ok && ok.value.usage.cacheWrite1h === 3);
  assert.deepEqual(check({ usage: { input: 1, output: 1, cacheWrite1h: -1 } }), { ok: false, code: 'request' });
});

test('httpConversationStore rejects a 409 append with LiveHistoryConflictError', async () => {
  const { fetch: f } = fakeFetch({ error: 'conflict' }, 409);
  await assert.rejects(httpConversationStore('https://example.test', { fetch: f }).append(record()), (error: unknown) => error instanceof LiveHistoryConflictError && error.code === 'conflict');
});

test('an append that gets no answer is given up after 30 seconds, and its request ends', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let signal: AbortSignal | null | undefined;
  const silent = ((_url: string | URL | Request, init?: RequestInit) => {
    signal = init?.signal;
    return unanswered();
  }) as typeof fetch;
  const append = httpConversationStore('https://example.test', { fetch: silent }).append(record());
  t.mock.timers.tick(29_999);
  assert.equal(signal?.aborted, false);
  t.mock.timers.tick(1);
  await assert.rejects(append);
  assert.equal(signal?.aborted, true);
});

test('httpConversationStore bounds list, read and export responses', async () => {
  let cancelled = false;
  const oversized = (async () => new Response(new ReadableStream<Uint8Array>({
    pull(controller) { controller.enqueue(new Uint8Array(65_536)); },
    cancel() { cancelled = true; },
  }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
  const store = httpConversationStore('https://example.test', { fetch: oversized });
  await assert.rejects(() => store.list({ limit: 10, offset: 0 }), /too large/u);
  assert.equal(cancelled, true);
});

test('every malformed member of an untrusted record is refused', () => {
  const nested = (depth: number): unknown => (depth ? [nested(depth - 1)] : 'x');
  const call = (input: unknown) => ({ toolCalls: [{ name: 'tool', input, isError: false }] });
  const cases: [Partial<Record<keyof HistoryRecord, unknown>>, 'request' | 'too-large'][] = [
    [{ provider: 7 }, 'request'], [{ provider: '' }, 'request'], [{ createdAt: 'soon' }, 'request'],
    [{ dashboards: 'x' }, 'request'], [{ dashboards: ['x'] }, 'request'], [{ toolCalls: [{ name: 'tool', input: 1 }] }, 'request'],
    [call(nested(70)), 'request'], [call(Number.NaN), 'request'], [call(() => 1), 'request'],
    [{ usage: 'x' }, 'request'], [{ usage: { input: 1, output: 1, estimated: 'yes' } }, 'request'],
    [{ usage: { input: 1, output: 1, serverTools: [] } }, 'request'],
    [{ usage: { input: 1, output: 1, serverTools: Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`t${i}`, 1])) } }, 'too-large'],
  ];
  for (const [patch, code] of cases) assert.deepEqual(check(patch), { ok: false, code }, JSON.stringify(patch).slice(0, 80));
});

test('a history answer that is unreadable or no list rejects, over the page fetch by default', async t => {
  const own = globalThis.fetch;
  t.after(() => { globalThis.fetch = own; });
  const store = httpConversationStore('https://example.test');
  const answers: [() => Response, RegExp][] = [[() => new Response(null), /unreadable/u], [() => new Response('{'), /malformed/u], [() => new Response('{}'), /malformed/u]];
  for (const [answer, message] of answers) {
    globalThis.fetch = (async () => answer()) as typeof fetch;
    await assert.rejects(store.list({ limit: 1, offset: 0 }), message);
    await assert.rejects(store.read('conversation-1'), message);
  }
});

test('a hostile object that throws while it is read is not mistaken for a malformed record', () => {
  assert.throws(() => check({ usage: { get input(): number { throw new RangeError('trap'); }, output: 1 } }), RangeError);
});

test('httpConversationStore times out stalled list, read, export and delete requests and aborts their signals', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const runOp = async (invoke: (store: ReturnType<typeof httpConversationStore>) => Promise<unknown>): Promise<void> => {
    let signal: AbortSignal | null | undefined;
    const silent = ((_url: string | URL | Request, init?: RequestInit) => {
      signal = init?.signal;
      return unanswered();
    }) as typeof fetch;
    const store = httpConversationStore('https://example.test', { fetch: silent });
    const pending = invoke(store);
    t.mock.timers.tick(29_999);
    assert.equal(signal?.aborted, false);
    t.mock.timers.tick(1);
    await assert.rejects(pending);
    assert.equal(signal?.aborted, true);
  };
  await runOp(store => store.list({ limit: 10, offset: 0 }));
  await runOp(store => store.read('conversation-1'));
  await runOp(store => store.export('conversation-1'));
  await runOp(store => store.delete('conversation-1'));
});

test('httpConversationStore supports custom timeoutMs, signal, credentials, and cancels delete response body', async () => {
  const controller = new AbortController();
  let seenCredentials: RequestCredentials | undefined;
  let cancelled = false;
  const spy = (async (_url: string | URL | Request, init?: RequestInit) => {
    seenCredentials = init?.credentials;
    if (init?.method === 'DELETE') {
      return new Response(new ReadableStream<Uint8Array>({
        pull() { return new Promise(() => undefined); },
        cancel() { cancelled = true; },
      }), { status: 200 });
    }
    return unanswered();
  }) as typeof fetch;
  const store = httpConversationStore('https://example.test', { fetch: spy, credentials: 'include', timeoutMs: 5000, signal: controller.signal });
  await store.delete('conversation-1');
  assert.equal(seenCredentials, 'include');
  assert.equal(cancelled, true, 'delete cancels unread response body');

  const abortedList = store.list({ limit: 5, offset: 0 });
  controller.abort();
  await assert.rejects(abortedList);
});

test('a conversation the server does not know reads as empty; other failures still reject', async () => {
  const read = (status: number): Promise<HistoryRecord[]> => httpConversationStore('https://example.test', fakeFetch({ error: 'request' }, status)).read('conversation-1');
  assert.deepEqual(await read(404), []);
  for (const status of [401, 500]) await assert.rejects(read(status));
  await assert.rejects(httpConversationStore('https://example.test', fakeFetch({ error: 'request' }, 404)).delete('conversation-1'));
});

test('httpConversationStore preserves 403 forbidden code across history routes and keeps unauthorized for unreadable 403', async () => {
  const forbiddenStore = httpConversationStore('https://example.test', {
    fetch: (async () => Response.json({ error: 'forbidden' }, { status: 403 })) as typeof fetch,
  });
  const isForbidden = (error: unknown): boolean =>
    error instanceof Error && (error as { code?: unknown; status?: unknown }).code === 'forbidden' && (error as { status?: unknown }).status === 403;
  await assert.rejects(() => forbiddenStore.list({ limit: 10, offset: 0 }), isForbidden);
  await assert.rejects(() => forbiddenStore.read('conversation-1'), isForbidden);
  await assert.rejects(() => forbiddenStore.export('conversation-1'), isForbidden);
  await assert.rejects(() => forbiddenStore.delete('conversation-1'), isForbidden);
  await assert.rejects(() => forbiddenStore.append(record()), isForbidden);

  const html403Store = httpConversationStore('https://example.test', {
    fetch: (async () => new Response('<html>Denied</html>', { status: 403, headers: { 'content-type': 'text/html' } })) as typeof fetch,
  });
  const isUnauthorized = (error: unknown): boolean =>
    error instanceof Error && (error as { code?: unknown; status?: unknown }).code === 'unauthorized' && (error as { status?: unknown }).status === 403;
  await assert.rejects(() => html403Store.list({ limit: 10, offset: 0 }), isUnauthorized);
  await assert.rejects(() => html403Store.read('conversation-1'), isUnauthorized);
});
