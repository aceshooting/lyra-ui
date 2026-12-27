import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advance, afterMs, settled, sleep, unanswered } from '../test/fake-connector.js';
import { get, harness, ORIGIN, post, url } from '../test/server-fixtures.js';
import { createHistoryRecord, type ConversationStore, type HistoryRecord } from './history.js';

const record = (overrides: Partial<HistoryRecord> = {}): HistoryRecord => ({
  ...createHistoryRecord({
    conversationId: 'conversation-1', mode: 'hosted', provider: 'p', model: 'model-a', prompt: 'hi', reply: 'ok',
    dashboards: [], toolCalls: [], usage: { input: 1, output: 2 }, usageSource: 'provider', outcome: 'ok',
  }),
  ...overrides,
});

async function errorOf(response: Response): Promise<unknown> {
  return (await response.json() as { error?: unknown }).error;
}

const del = (path: string, headers: Record<string, string> = { 'x-lyra-live': '1' }) => new Request(url(path), { method: 'DELETE', headers });

test('a BYOK append is stored as byok with browser usage whatever the body claims, keys stripped', async () => {
  const kinds: string[] = [];
  const h = harness(undefined, { authorize: async () => false, historyAppend: 'public', rateLimit: async (_r, kind) => { kinds.push(kind); return true; } });
  const response = await h.handler(post('/history', { ...record(), apiKey: 'sk-leak', mode: 'hosted', usageSource: 'provider' }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(h.store.records.length, 1);
  assert.equal(h.store.records[0]!.mode, 'byok');
  assert.equal(h.store.records[0]!.usageSource, 'browser');
  assert.ok(!JSON.stringify(h.store.records).includes('sk-leak'));
  assert.deepEqual(kinds, ['history-append']);
});

test('an invalid or oversized append is refused with the validator code', async () => {
  const h = harness();
  const invalid = await h.handler(post('/history', { ...record(), conversationId: 'bad id' }));
  assert.equal(invalid.status, 400);
  assert.equal(await errorOf(invalid), 'request');
  const tooLong = await h.handler(post('/history', { ...record(), prompt: 'x'.repeat(4001) }));
  assert.equal(tooLong.status, 413);
  assert.equal(await errorOf(tooLong), 'too-large');
  assert.equal(h.store.records.length, 0);
});

test('historyAppend authorized gates the append behind authorize; rateLimit refusals are 429', async () => {
  const gated = harness(undefined, { historyAppend: 'authorized', authorize: async () => false });
  assert.equal((await gated.handler(post('/history', record()))).status, 401);
  const limited = harness(undefined, { rateLimit: async () => false });
  assert.equal((await limited.handler(post('/history', record()))).status, 429);
  assert.equal(limited.store.records.length + gated.store.records.length, 0);
});

test('a public append to a hosted conversation whose first turn is not stored yet is a conflict', async () => {
  const saved = new Map([['conversation-1', { history: [], revision: 0 }]]);
  const h = harness(undefined, {
    authorize: async () => false, historyAppend: 'public',
    transcripts: { load: async (id, scope) => (scope === undefined ? saved.get(id) : undefined), save: async () => undefined },
  });
  const refused = await h.handler(post('/history', record()));
  assert.deepEqual([refused.status, await errorOf(refused), h.store.records.length], [409, 'conflict', 0]);
  assert.equal((await h.handler(post('/history', record({ conversationId: 'conversation-2' })))).status, 204);
});

test('only the exact public setting opens appends', async () => {
  const refuse = { authorize: async () => false, rateLimit: () => true };
  for (const historyAppend of [undefined, 'authorized', 'Public', true]) {
    const h = harness(undefined, { ...refuse, historyAppend } as never);
    assert.equal((await h.handler(post('/history', record()))).status, 401, String(historyAppend));
    assert.equal(h.store.records.length, 0);
  }
  const open = harness(undefined, { ...refuse, historyAppend: 'public' });
  assert.equal((await open.handler(post('/history', record()))).status, 204);
  assert.equal((await open.handler(get('/history'))).status, 401, 'reading stays authorized');
});

test('reading, listing, exporting and deleting history require authorize', async () => {
  const h = harness(undefined, { authorize: async () => false });
  for (const request of [get('/history'), get('/history/conversation-1'), get('/history/conversation-1/export'), del('/history/conversation-1')]) {
    const response = await h.handler(request);
    assert.equal(response.status, 401, request.method + request.url);
    assert.equal(await errorOf(response), 'unauthorized');
  }
  assert.equal(h.store.deleted.length, 0);
});

test('list, read and export answer from the store with validated queries', async () => {
  const h = harness();
  await h.store.append(record());
  await h.store.append(record({ mode: 'byok', conversationId: 'conversation-2' }));
  assert.deepEqual((await (await h.handler(get('/history?limit=1&offset=1&mode=byok'))).json() as unknown[]).length, 0);
  const listed = await (await h.handler(get('/history?mode=byok'))).json() as { conversationId: string }[];
  assert.deepEqual(listed.map(s => s.conversationId), ['conversation-2']);
  for (const query of ['limit=0', 'limit=101', 'offset=-1', 'limit=x', 'mode=other']) {
    assert.equal((await h.handler(get(`/history?${query}`))).status, 400, query);
  }
  const read = await (await h.handler(get('/history/conversation-1'))).json() as HistoryRecord[];
  assert.equal(read.length, 1);
  const exported = await h.handler(get('/history/conversation-1/export'));
  assert.equal(exported.status, 200);
  assert.equal(await exported.text(), '# conversation-1');
  assert.match(exported.headers.get('content-disposition') ?? '', /attachment/u);
  assert.equal(exported.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await h.handler(get('/history/bad%20id'))).status, 400);
});

test('DELETE needs the x-lyra-live header and then deletes', async () => {
  const h = harness();
  const missing = await h.handler(del('/history/conversation-1', {}));
  assert.equal(missing.status, 403);
  assert.equal(await errorOf(missing), 'forbidden');
  assert.equal(h.store.deleted.length, 0);
  assert.equal((await h.handler(del('/history/conversation-1'))).status, 204);
  assert.deepEqual(h.store.deleted, ['conversation-1']);
});

test('without a store the history routes are 404 and a store failure is a generic 500', async () => {
  const none = harness(undefined, { store: undefined });
  assert.equal((await none.handler(get('/history'))).status, 404);
  assert.equal((await none.handler(post('/history', record()))).status, 404);
  const failing = harness();
  failing.store.list = async () => { throw new Error('database password wrong'); };
  const response = await failing.handler(get('/history'));
  assert.equal(response.status, 500);
  const text = await response.text();
  assert.equal(JSON.parse(text).error, 'failed');
  assert.ok(!text.includes('password'));
});

test('a cross-origin DELETE is forbidden when allowedOrigins is set', async () => {
  const h = harness(undefined, { allowedOrigins: [ORIGIN] });
  assert.equal((await h.handler(del('/history/conversation-1', { 'x-lyra-live': '1', origin: 'https://evil.example.test' }))).status, 403);
  assert.equal(h.store.deleted.length, 0);
});

for (const [method, request] of [
  ['list', get('/history')],
  ['read', get('/history/conversation-1')],
  ['export', get('/history/conversation-1/export')],
  ['delete', del('/history/conversation-1')],
  ['append', post('/history', record())],
] as [keyof ConversationStore, Request][]) {
  test(`a store that never answers ${method} makes the history request 500 failed after 10 seconds`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let held = 0;
    const h = harness(undefined, { rateLimit: () => { held += 1; return { ok: true, release: () => { held -= 1; } }; } });
    if (method === 'export') h.store.read = async () => [record()];
    h.store[method] = unanswered;
    const answer = h.handler(request);
    assert.equal(await afterMs(t, 9999, answer), undefined);
    const response = await afterMs(t, 1, answer);
    assert.equal(response?.status, 500);
    assert.equal(await errorOf(response!), 'failed');
    assert.equal(held, 0, 'the limiter has its slot back');
  });
}

test('a history request has 10 seconds for all its store calls together', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [seconds, status] of [[4, 204], [6, 500]] as const) {
    const h = harness();
    h.store.read = async () => {
      await sleep(seconds * 1000);
      return [];
    };
    h.store.append = async () => sleep(seconds * 1000);
    const answer = h.handler(post('/history', record()));
    assert.equal(await afterMs(t, seconds * 1000, answer), undefined);
    assert.equal((await afterMs(t, 4000, answer))?.status, status);
  }
});

test('a store that answers a history request too late is asked for nothing more', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const request of [del('/history/conversation-1'), get('/history/conversation-1/export'), post('/history', record())]) {
    const h = harness(undefined, { identify: () => 'ada' });
    const calls: string[] = [];
    h.store.read = async () => {
      await sleep(11_000);
      calls.push('read');
      return [record({ mode: 'byok' })];
    };
    h.store.append = async () => void calls.push('append');
    h.store.delete = async () => void calls.push('delete');
    h.store.export = async () => {
      calls.push('export');
      return '[]';
    };
    assert.equal((await afterMs(t, 10_000, h.handler(request)))?.status, 500, request.method);
    await advance(t, 1000);
    assert.deepEqual(calls, ['read'], request.method);
  }
});

test('a store that fails a history request after its 10 seconds changes nothing any more', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness();
  let fail = (): void => {};
  h.store.list = () => new Promise((_, reject) => { fail = () => reject(new Error('connection lost')); });
  assert.equal((await afterMs(t, 10_000, h.handler(get('/history'))))?.status, 500);
  fail();
  // The runner fails a test that leaves a rejection unhandled.
  await settled();
});

test('exporting an unknown conversation answers 404 like reading it, also when nobody is named', async () => {
  const h = harness();
  h.store.export = async () => '[]';
  for (const path of ['/history/conversation-9', '/history/conversation-9/export']) {
    const response = await h.handler(get(path));
    assert.deepEqual([response.status, await errorOf(response)], [404, 'request'], path);
  }
});
