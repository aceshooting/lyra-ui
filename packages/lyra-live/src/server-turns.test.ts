/**
 * Turn life cycle of `createLiveChatHandler`: retrying a failed first turn on a stateful server,
 * the conversation bounds behind `conversation-full` and `done.turnsLeft`, a `done` that does not
 * fit one line, keep-alive lines, tool failures, and the provider model lists.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { fakeConnector, sleep, textRound, toolRound } from '../test/fake-connector.js';
import { chat, get, harness, lines, post } from '../test/server-fixtures.js';
import { LiveProviderError } from './connector.js';
import { createLiveChatHandler, type LiveTranscript, type LiveTranscriptStore } from './server.js';
import { providerModels, resolveSettings } from './server-options.js';
import { defineTool, LiveToolError } from './tools.js';
import type { LiveMessage } from './types.js';

const user = (text: string): LiveMessage => ({ role: 'user', parts: [{ type: 'text', text }] });
const assistant = (text: string): LiveMessage => ({ role: 'assistant', parts: [{ type: 'text', text }] });
const exchanges = (messages: number): LiveMessage[] => Array.from({ length: messages }, (_, i) => (i % 2 ? assistant('a') : user('u')));
const anyInput = { type: 'object', properties: {}, additionalProperties: false } as const;

function transcripts(): LiveTranscriptStore & { saved: Map<string, LiveTranscript> } {
  const saved = new Map<string, LiveTranscript>();
  return {
    saved,
    async load(id) {
      return saved.get(id);
    },
    async save(id, transcript) {
      saved.set(id, structuredClone(transcript));
    },
  };
}

test('a stateful server continues a conversation whose first turn failed', async () => {
  const h = harness([{ fail: new LiveProviderError('provider-unavailable') }, textRound('Hello')], { transcripts: transcripts() });
  const failed = await lines(await h.handler(post('/chat', chat({ history: undefined }))));
  assert.deepEqual(failed.at(-1), { type: 'error', code: 'provider-unavailable' });
  const conversationId = failed[0]!['conversationId'];
  const retried = await h.handler(post('/chat', chat({ history: undefined, conversationId })));
  assert.equal(retried.status, 200);
  const events = await lines(retried);
  assert.deepEqual(events.map(e => e['type']), ['start', 'text', 'done']);
  assert.equal(events[0]!['conversationId'], conversationId);
  assert.equal(h.connector.requests[1]!.messages.length, 1, 'the failed exchange is not part of the retry');
});

test('a stateful server continues a conversation whose first turn was stopped', async () => {
  const h = harness([{ events: [{ type: 'text-delta', text: 'par' }], waitForAbort: true }, textRound('Hello')], { transcripts: transcripts() });
  const response = await h.handler(post('/chat', chat({ history: undefined })));
  const reader = response.body!.getReader();
  const start = JSON.parse(new TextDecoder().decode((await reader.read()).value)) as { conversationId: string };
  await reader.cancel();
  const events = await lines(await h.handler(post('/chat', chat({ history: undefined, conversationId: start.conversationId }))));
  assert.equal(events.at(-1)!['type'], 'done');
});

test('a well-formed history over maxMessages is conversation-full, and the default fits ten turns with tools', async () => {
  const small = harness([textRound('a')], { limits: { maxMessages: 4 } });
  const full = await small.handler(post('/chat', chat({ history: exchanges(6) })));
  assert.equal(full.status, 400);
  assert.deepEqual(await full.json(), { error: 'conversation-full' });
  const malformed = await small.handler(post('/chat', chat({ history: [...exchanges(5), { role: 'system', parts: [] }] })));
  assert.deepEqual(await malformed.json(), { error: 'request' });
  assert.equal(small.connector.calls, 0);

  // Nine earlier turns of the default six rounds: a question, five tool exchanges and an answer each.
  const turnWithTools = (n: number): LiveMessage[] => [
    user(`q${n}`),
    ...Array.from({ length: 5 }, (_, i): LiveMessage[] => [
      { role: 'assistant', parts: [{ type: 'tool-call', id: `c${n}-${i}`, name: 'echo', input: {} }] },
      { role: 'tool', parts: [{ type: 'tool-result', id: `c${n}-${i}`, name: 'echo', output: 'ok' }] },
    ]).flat(),
    assistant('a'),
  ];
  const roomy = harness([textRound('a')]);
  const history = Array.from({ length: 9 }, (_, n) => turnWithTools(n)).flat();
  assert.equal(history.length, 108);
  const events = await lines(await roomy.handler(post('/chat', chat({ history }))));
  assert.equal(events.at(-1)!['type'], 'done');
  assert.equal(events.at(-1)!['turnsLeft'], 0);
});

test('turnsLeft never promises a turn the message bound would refuse', async () => {
  const limits = { maxMessages: 6, maxRounds: 2 };
  const at = async (messages: number) => (await lines(await harness([textRound('a')], { limits }).handler(post('/chat', chat({ history: exchanges(messages) }))))).at(-1)!['turnsLeft'];
  assert.equal(await at(0), 2, 'two more turns of up to four messages fit');
  assert.equal(await at(4), 1, 'a full history is still accepted once');
  assert.equal(await at(6), 0);
});

test('a done event that would not fit one line ends the turn with too-large instead', async () => {
  const big = defineTool({ name: 'big', description: 'Many rows.', inputSchema: anyInput, run: async () => 'x'.repeat(120_000) });
  const calls = Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, name: 'big', input: {} }));
  const h = harness([toolRound(calls), textRound('Here.')], { tools: [big], limits: { maxBodyBytes: 4_194_304 } });
  const events = await lines(await h.handler(post('/chat', chat())));
  assert.deepEqual(events.at(-1), { type: 'error', code: 'too-large' });
  assert.equal(h.store.records.length, 1);
  assert.equal(h.store.records[0]!.outcome, 'error');
  assert.equal(h.store.records[0]!.errorCode, 'too-large');
  const kept = harness([toolRound(calls), textRound('Here.')], { tools: [big], transcripts: transcripts() });
  assert.equal((await lines(await kept.handler(post('/chat', chat({ history: undefined }))))).at(-1)!['type'], 'done', 'a stateful done carries no history');
});

test('a silent turn writes an empty line every 15 seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness([{ events: [], waitForAbort: true }]);
  const reader = (await h.handler(post('/chat', chat()))).body!.getReader();
  const read = async () => new TextDecoder().decode((await reader.read()).value);
  assert.match(await read(), /^\{"type":"start"/u);
  let next = read();
  let early = false;
  void next.then(() => { early = true; });
  t.mock.timers.tick(14_999);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(early, false);
  t.mock.timers.tick(1);
  assert.equal(await next, '\n');
  next = read();
  t.mock.timers.tick(15_000);
  assert.equal(await next, '\n');
  await reader.cancel();
});

test('a turn that fails to end after its timeout stops writing keep-alive lines', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = transcripts();
  const h = harness([textRound('a')], { transcripts: store, limits: { timeoutMs: 20_000 } });
  let saves = 0;
  store.save = () => ((saves += 1) === 1 ? Promise.resolve() : new Promise(() => undefined));
  const reader = (await h.handler(post('/chat', chat({ history: undefined })))).body!.getReader();
  const chunks: string[] = [];
  const reading = (async () => {
    for (let next = await reader.read(); !next.done; next = await reader.read()) chunks.push(new TextDecoder().decode(next.value));
  })();
  for (let i = 0; i < 6; i += 1) {
    await new Promise(resolve => setImmediate(resolve));
    t.mock.timers.tick(10_000);
  }
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(chunks.filter(chunk => chunk === '\n').length, 1, 'one line before the timeout, none after');
  await reader.cancel();
  await reading;
});

test('provider blocks are accepted in assistant messages only', async () => {
  const block = { type: 'provider', provider: 'fake', block: { type: 'document', source: { type: 'url', url: 'https://example.com/a.pdf' } } };
  const h = harness([textRound('a')]);
  for (const role of ['user', 'tool']) {
    const response = await h.handler(post('/chat', chat({ history: [{ role, parts: [block] }, assistant('a')] })));
    assert.equal(response.status, 400, role);
    assert.deepEqual(await response.json(), { error: 'request' });
  }
  assert.equal(h.connector.calls, 0);
  const accepted = await lines(await h.handler(post('/chat', chat({ history: [user('u'), { role: 'assistant', parts: [block] }] }))));
  assert.equal(accepted.at(-1)!['type'], 'done');
});

test('an unexpected tool error stays on the server and reaches the host hook', async () => {
  const failures: [unknown, string][] = [];
  const cause = new Error('connect ECONNREFUSED db.internal:5432 password=example');
  const broken = defineTool({ name: 'broken', description: 'Fails.', inputSchema: anyInput, run: async () => { throw cause; } });
  const guided = defineTool({ name: 'guided', description: 'Refuses.', inputSchema: anyInput, run: async () => { throw new LiveToolError('Pick a city first.'); } });
  const h = harness([toolRound([{ id: 'c1', name: 'broken', input: {} }, { id: 'c2', name: 'guided', input: {} }]), textRound('Sorry.')], {
    tools: [broken, guided],
    onToolError: (error, tool) => {
      failures.push([error, tool]);
      throw new Error('a failing hook must not end the turn');
    },
  });
  const events = await lines(await h.handler(post('/chat', chat())));
  assert.equal(events.at(-1)!['type'], 'done');
  assert.doesNotMatch(JSON.stringify(events), /ECONNREFUSED|password/u);
  assert.deepEqual(h.connector.requests[1]!.messages.at(-1)!.parts.map(part => (part.type === 'tool-result' ? part.output : '')), ['tool failed', 'Pick a city first.']);
  const direct = await h.handler(post('/tools', { name: 'broken', input: {} }));
  assert.deepEqual(await direct.json(), { output: 'tool failed', isError: true });
  assert.deepEqual(failures, [[cause, 'broken'], [cause, 'broken']], 'the host sees the original error, and nothing for a guided one');
});

test('a tool whose validate hook throws fails that call, not the turn or the request', async () => {
  const failures: string[] = [];
  const picky = defineTool({ name: 'picky', description: 'Checks.', inputSchema: { type: 'object' }, validate: () => { throw new TypeError('undefined is not a function'); }, run: async () => 'ok' });
  const h = harness([toolRound([{ id: 'c1', name: 'picky', input: {} }]), textRound('Sorry.')], { tools: [picky], onToolError: (_error, tool) => void failures.push(tool) });
  const events = await lines(await h.handler(post('/chat', chat())));
  assert.deepEqual(events.map(e => e['type']), ['start', 'tool', 'status', 'tool', 'text', 'done']);
  assert.equal(events[3]!['summary'], 'tool failed');
  const direct = await h.handler(post('/tools', { name: 'picky', input: {} }));
  assert.equal(direct.status, 200);
  assert.deepEqual(await direct.json(), { output: 'tool failed', isError: true });
  assert.deepEqual(failures, ['picky', 'picky']);
});

test('browser-mode appends need authorize unless a rate limiter is configured', async () => {
  const record = { id: 'record-0001', conversationId: 'conversation-1', createdAt: '2026-12-01T10:00:00.000Z', mode: 'byok', provider: 'p', model: 'm', prompt: 'hi', reply: 'ok', dashboards: [], toolCalls: [], usage: { input: 1, output: 1 }, usageSource: 'browser', outcome: 'ok' };
  const refused = async () => false;
  const closed = harness(undefined, { authorize: refused });
  assert.equal((await closed.handler(post('/history', record))).status, 401);
  assert.equal(closed.store.records.length, 0);
  assert.equal((await harness(undefined, { authorize: refused, rateLimit: () => true }).handler(post('/history', record))).status, 204);
  assert.equal((await harness(undefined, { authorize: refused, historyAppend: 'public' }).handler(post('/history', record))).status, 204);
  assert.equal((await harness().handler(post('/history', record))).status, 204);
});

test('/config lists the providers side by side', async () => {
  let running = 0;
  let most = 0;
  const listed = (id: string) => ({
    connector: Object.assign(fakeConnector([], id), {
      listModels: async () => {
        running += 1;
        most = Math.max(most, running);
        await sleep(30);
        running -= 1;
        return [{ id: `${id}-model`, label: id }];
      },
    }),
    models: 'list' as const,
  });
  const handler = createLiveChatHandler({ providers: { one: listed('one'), two: listed('two'), three: listed('three') }, catalog: liveDashboardCatalog, authorize: async () => true, basePath: '/api/live' });
  const config = await (await handler(get('/config'))).json() as { providers: { id: string }[] };
  assert.deepEqual(config.providers.map(p => p.id), ['one', 'two', 'three'], 'in their configured order');
  assert.equal(most, 3);
});

test('a failed refresh keeps the last model list and is tried again a minute later', async () => {
  let calls = 0;
  let broken = false;
  const connector = Object.assign(fakeConnector([]), {
    listModels: async () => {
      calls += 1;
      if (broken) throw new LiveProviderError('provider-unavailable');
      return [{ id: `model-${calls}`, label: 'Listed' }];
    },
  });
  const settings = resolveSettings({ providers: { fake: { connector, models: 'list' } }, catalog: liveDashboardCatalog, authorize: async () => true });
  const provider = settings.providers.get('fake')!;
  const at = async (now: number) => (await providerModels(provider, now)).map(model => model.id);
  assert.deepEqual(await at(0), ['model-1']);
  broken = true;
  assert.deepEqual(await at(600_000), ['model-1']);
  assert.deepEqual(await at(630_000), ['model-1']);
  assert.equal(calls, 2, 'no retry storm while the provider is down');
  broken = false;
  // A second on top: the wait counts from when the refresh failed, a few real milliseconds after it started.
  assert.deepEqual(await at(661_000), ['model-3']);
  broken = true;
  const fresh = resolveSettings({ providers: { fake: { connector, models: 'list' } }, catalog: liveDashboardCatalog, authorize: async () => true });
  const first = fresh.providers.get('fake')!;
  calls = 0;
  await assert.rejects(providerModels(first, 0), LiveProviderError, 'without an earlier list the failure is reported');
  await assert.rejects(providerModels(first, 5000), LiveProviderError);
  assert.equal(calls, 1, 'pages opened meanwhile do not ask again');
  broken = false;
  assert.deepEqual((await providerModels(first, 20_000)).map(model => model.id), ['model-2']);
});
