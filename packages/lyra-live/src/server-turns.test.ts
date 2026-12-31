/**
 * Turn life cycle of `createLiveChatHandler`: retrying a failed first turn on a stateful server,
 * the conversation bounds behind `conversation-full` and `done.turnsLeft`, a `done` that does not
 * fit one line, keep-alive lines, stores that do not answer, tool failures, and the provider model
 * lists.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';
import { advance, afterMs, fakeConnector, settled, sleep, textRound, toolRound, unanswered } from '../test/fake-connector.js';
import { chat, get, goodBoard, harness, lines, post } from '../test/server-fixtures.js';
import { LiveProviderError } from './connector.js';
import { createLiveChatHandler, type LiveTranscript, type LiveTranscriptStore, type LiveTurnReport } from './server.js';
import { providerModels, resolveSettings } from './server-options.js';
import { defineTool, LiveToolError } from './tools.js';
import type { JsonValue, LiveMessage } from './types.js';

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

test('turnsLeft is 0 once the history no longer fits in the body of another question', async () => {
  const big = defineTool({ name: 'big', description: 'Many rows.', inputSchema: anyInput, run: async () => 'x'.repeat(120_000) });
  const after = async (results: number, options: Parameters<typeof harness>[1] = {}) => {
    const calls = Array.from({ length: results }, (_, i) => ({ id: `c${i}`, name: 'big', input: {} }));
    const h = harness([toolRound(calls), textRound('Here.'), textRound('Again.')], { tools: [big], ...options });
    const done = (await lines(await h.handler(post('/chat', chat()))) as { type: string; turnsLeft: number; history: LiveMessage[] }[]).at(-1)!;
    const next = await h.handler(post('/chat', chat({ history: options.transcripts ? [] : done.history })));
    return [done.type, done.turnsLeft, next.status];
  };
  assert.deepEqual(await after(2), ['done', 9, 200]);
  assert.deepEqual(await after(3), ['done', 0, 413]);
  assert.deepEqual((await after(3, { transcripts: transcripts() })).slice(0, 2), ['done', 9], 'a server that keeps the history has room');
});

test('turnsLeft counts what the caller sends with each question, and leaves out what it does not', async () => {
  const limits = { maxBodyBytes: 1024 };
  const withLocale = chat({ prompt: '?', conversationId: 'conversation-1', locale: 'en' });
  const withoutProvider = { ...withLocale, provider: undefined, locale: undefined };
  for (const body of [withLocale, withoutProvider]) {
    const ask = async (reply: string) => {
      const h = harness([textRound(reply), textRound('Again.')], { limits });
      const done = (await lines(await h.handler(post('/chat', body)))).at(-1)!;
      const next = { ...body, history: done['history'] };
      return { size: JSON.stringify(next).length, turnsLeft: done['turnsLeft'] as number, status: (await h.handler(post('/chat', next))).status };
    };
    const room = limits.maxBodyBytes - (await ask('x')).size + 1;
    const fits = await ask('x'.repeat(room));
    assert.deepEqual([fits.size, fits.turnsLeft > 0, fits.status], [1024, true, 200]);
    const over = await ask('x'.repeat(room + 1));
    assert.deepEqual([over.size, over.turnsLeft, over.status], [1025, 0, 413]);
  }
});

test('a stored turn is never cut in the middle of a character', async () => {
  for (const [letters, kept] of [[65_534, 65_536], [65_535, 65_535], [65_536, 65_536]] as const) {
    const h = harness([textRound(`${'a'.repeat(letters)}\u{1F600}`)], { limits: { maxPromptChars: 5000 } });
    await lines(await h.handler(post('/chat', chat({ prompt: `${'q'.repeat(letters - 61_536)}\u{1F600}` }))));
    const stored = h.store.records[0]!;
    const whole = (text: string): boolean => !/\p{Surrogate}/u.test(text);
    assert.deepEqual([stored.reply.length, whole(stored.reply), stored.prompt.length, whole(stored.prompt), stored.truncated], [kept, true, kept - 61_536, true, letters === 65_534 ? undefined : true]);
  }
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
  await settled(); // The turn clears its timers while the clock is still mocked.
});

test('a turn that fails to end after its timeout stops writing keep-alive lines', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness([], { limits: { timeoutMs: 20_000 } });
  // A connector that goes on when its signal tells it to stop.
  h.connector.stream = () => ({ [Symbol.asyncIterator]: () => ({ next: unanswered }) });
  const reader = (await h.handler(post('/chat', chat()))).body!.getReader();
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

test('a store that never answers holds a finished turn for 10 seconds, then it counts as not saved', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reports: LiveTurnReport[] = [];
  let released = 0;
  const h = harness([textRound('a')], { onTurn: report => void reports.push(report), rateLimit: () => ({ ok: true, release: () => { released += 1; } }) });
  h.store.append = unanswered;
  const turn = h.handler(post('/chat', chat())).then(lines);
  assert.equal(await afterMs(t, 9999, turn), undefined);
  assert.equal(released, 0);
  const events = await afterMs(t, 1, turn);
  assert.deepEqual(events?.map(event => event['type']), ['start', 'text', 'done']);
  assert.equal(events!.at(-1)!['saved'], false);
  assert.equal(released, 1);
  assert.equal(reports[0]?.outcome, 'ok');
});

test('a first save that is never answered only delays the turn, and the last save counts', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = transcripts();
  const { save } = store;
  store.save = (id, transcript) => (transcript.history.length ? save(id, transcript) : unanswered());
  const turn = harness([textRound('a')], { transcripts: store }).handler(post('/chat', chat({ history: undefined }))).then(lines);
  assert.equal(await afterMs(t, 9999, turn), undefined);
  const events = await afterMs(t, 1, turn);
  assert.deepEqual(events?.map(event => event['type']), ['start', 'text', 'done']);
  assert.equal(store.saved.get(String(events![0]!['conversationId']))?.history.length, 2);
});

test('an empty first save that arrives after the turn does not replace the finished conversation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // One store waits for its database as long as it takes, the other gives up after 5 seconds; both databases still run the call.
  for (const patience of [60_000, 5000]) {
    const store = transcripts();
    const { save } = store;
    let arrived = false;
    store.save = (id, transcript) => {
      if (transcript.history.length) return save(id, transcript);
      const late = sleep(12_000).then(() => {
        arrived = true;
        return save(id, transcript);
      });
      return Promise.race([late, sleep(patience).then(() => Promise.reject(new Error('timeout')))]);
    };
    const h = harness([textRound('a'), textRound('b')], { transcripts: store });
    const turn = h.handler(post('/chat', chat({ history: undefined }))).then(lines);
    const events = await afterMs(t, Math.min(patience, 10_000), turn);
    assert.equal(events?.at(-1)?.['type'], 'done');
    assert.equal(arrived, false);
    await advance(t, 12_000);
    assert.equal(arrived, true);
    await lines(await h.handler(post('/chat', chat({ history: undefined, conversationId: events![0]!['conversationId'] }))));
    assert.equal(h.connector.requests[1]?.messages.length, 3, 'the next question comes with the first exchange');
  }
});

test('a last save that is not answered within 10 seconds ends the turn with failed', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = transcripts();
  const { save } = store;
  store.save = (id, transcript) => (transcript.history.length ? unanswered() : save(id, transcript));
  const h = harness([textRound('a')], { transcripts: store });
  const turn = h.handler(post('/chat', chat({ history: undefined }))).then(lines);
  assert.equal(await afterMs(t, 9999, turn), undefined);
  const events = await afterMs(t, 1, turn);
  assert.deepEqual(events?.map(event => event['type']), ['start', 'text', 'error']);
  assert.equal(events!.at(-1)!['code'], 'failed');
  assert.deepEqual(h.store.records.map(record => [record.outcome, record.errorCode]), [['error', 'failed']]);
});

test('a conversation that is not loaded within 10 seconds answers 500 failed', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = transcripts();
  store.load = unanswered;
  const h = harness([textRound('a')], { transcripts: store });
  const answer = h.handler(post('/chat', chat({ history: undefined, conversationId: 'conversation-1' })));
  assert.equal(await afterMs(t, 9999, answer), undefined);
  const response = await afterMs(t, 1, answer);
  assert.equal(response?.status, 500);
  assert.deepEqual(await response!.json(), { error: 'failed' });
  assert.equal(h.connector.calls, 0);
});

test('a turn is stored although its reader stopped it or left while it was saved', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const slowly = <A extends unknown[]>(store: (...args: A) => Promise<void>) => async (...args: A) => {
    await sleep(5000);
    await store(...args);
  };
  const stopped = harness([{ events: [{ type: 'text-delta', text: 'par' }], waitForAbort: true }]);
  stopped.store.append = slowly(stopped.store.append);
  const stop = new AbortController();
  const reading = stopped.handler(new Request(post('/chat', chat()), { signal: stop.signal })).then(lines);
  await settled();
  stop.abort();
  assert.deepEqual((await afterMs(t, 5000, reading))?.at(-1), { type: 'error', code: 'aborted' });
  assert.deepEqual(stopped.store.records.map(record => record.errorCode), ['aborted']);

  const store = transcripts();
  store.save = slowly(store.save);
  const left = harness([textRound('a')], { transcripts: store });
  const reader = (await left.handler(post('/chat', chat({ history: undefined })))).body!.getReader();
  await advance(t, 5000); // The first save.
  await reader.cancel();
  await advance(t, 5000);
  assert.deepEqual([...store.saved.values()].map(transcript => transcript.history.length), [2]);
  assert.deepEqual(left.store.records.map(record => record.outcome), ['ok']);
});

test('a store that fails after its 10 seconds changes nothing any more', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const late: (() => void)[] = [];
  const failing = () => new Promise<never>((_, reject) => { late.push(() => reject(new Error('connection lost'))); });
  const store = transcripts();
  store.save = failing;
  const h = harness([textRound('a')], { transcripts: store });
  h.store.append = failing;
  const turn = h.handler(post('/chat', chat({ history: undefined }))).then(lines);
  for (let call = 0; call < 2; call += 1) assert.equal(await afterMs(t, 10_000, turn), undefined);
  assert.deepEqual((await afterMs(t, 10_000, turn))?.at(-1), { type: 'error', code: 'failed' });
  assert.equal(late.length, 3);
  for (const fail of late) fail();
  // The runner fails a test that leaves a rejection unhandled.
  await settled();
});

test('a store may throw at once or answer without a promise, and no timer runs on after its answer', async () => {
  const timers = () => process.getActiveResourcesInfo().filter(type => type === 'Timeout').length;
  const before = timers();
  const answers: [string, () => Promise<void>, string][] = [
    ['resolves', async () => undefined, 'done'],
    ['rejects', async () => { throw new Error('closed'); }, 'error'],
    ['throws', () => { throw new Error('closed'); }, 'error'],
    ['returns nothing', (() => undefined) as unknown as () => Promise<void>, 'done'],
  ];
  for (const [name, answer, last] of answers) {
    const h = harness([textRound('a')], { transcripts: { ...transcripts(), save: answer } });
    h.store.append = answer;
    const events = await lines(await h.handler(post('/chat', chat({ history: undefined }))));
    assert.equal(events.at(-1)!['type'], last, name);
    assert.equal(timers(), before, name);
  }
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

test('browser-mode appends need authorize unless the host opens them', async () => {
  const record = { id: 'record-0001', conversationId: 'conversation-1', createdAt: '2026-12-01T10:00:00.000Z', mode: 'byok', provider: 'p', model: 'm', prompt: 'hi', reply: 'ok', dashboards: [], toolCalls: [], usage: { input: 1, output: 1 }, usageSource: 'browser', outcome: 'ok' };
  const refused = async () => false;
  const closed = harness(undefined, { authorize: refused });
  assert.equal((await closed.handler(post('/history', record))).status, 401);
  assert.equal(closed.store.records.length, 0);
  assert.equal((await harness(undefined, { authorize: refused, rateLimit: () => true }).handler(post('/history', record))).status, 401, 'a rate limiter opens nothing');
  assert.equal((await harness(undefined, { authorize: refused, rateLimit: () => true, historyAppend: 'public' }).handler(post('/history', record))).status, 204);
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

test('renderWith isolated sends replayable storable view over NDJSON and keeps repaired dashboard in history', async () => {
  const brokenBoard: JsonValue = {
    id: 'board',
    type: 'board',
    children: [
      { id: 'kpis', type: 'metric-row', children: [{ id: 's1', type: 'stat', props: { label: 'A', value: 1 } }, { id: 's2', type: 'stat', props: { label: 'B', value: 2 } }] },
      { id: 'p1', type: 'panel', props: { label: 'Broken', span: 'full' }, children: [{ id: 'c1', type: 'series-chart', props: { label: 'x', type: 'line', labels: 5, datasets: 'bad' } }] },
    ],
  };
  const h = harness([
    toolRound([{ id: 'c1', name: 'render_dashboard', input: { title: 'Draft', board: brokenBoard } }]),
    toolRound([{ id: 'c2', name: 'render_dashboard', input: { title: 'Final', board: goodBoard } }]),
    textRound('Fixed.'),
  ], { renderWith: { isolated: true } });
  const events = await lines(await h.handler(post('/chat', chat())));
  const dashboards = events.filter(e => e['type'] === 'dashboard');
  assert.equal(dashboards.length, 2);
  assert.equal(dashboards[0]!['provisional'], true);
  // After JSON round-trip over NDJSON, the provisional view must still isolate cleanly on the client.
  const replayed = validateView(dashboards[0]!['view'], liveDashboardCatalog, { recovery: 'isolate' });
  assert.equal(replayed.ok, true);
  assert.equal(h.store.records.length, 1);
  assert.deepEqual(h.store.records[0]!.dashboards.map(d => d.title), ['Final']);
});

test('unclaimed render_dashboard calls clear from running queue and oversized candidates reject immediately', async () => {
  const echo = defineTool({ name: 'echo', description: 'Echo.', inputSchema: anyInput, run: async () => 'ok' });
  const h = harness([
    toolRound([
      { id: 'c1', name: 'echo', input: {} },
      { id: 'c2', name: 'render_dashboard', input: { title: 'Dash', board: goodBoard } },
    ]),
    toolRound([
      { id: 'c3', name: 'render_dashboard', input: { title: 'Dash', board: goodBoard } },
    ]),
    textRound('Done.'),
  ], { dashboardValidation: 'client', tools: [echo], limits: { maxToolCallsPerRound: 1, toolTimeoutMs: 500 } });
  const response = await h.handler(post('/chat', chat()));
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const seen: Record<string, unknown>[] = [];
  let answered = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split('\n');
    buf = parts.pop() ?? '';
    for (const part of parts) {
      if (!part.trim()) continue;
      const event = JSON.parse(part) as Record<string, unknown>;
      seen.push(event);
      if (event['type'] === 'dashboard-candidate' && !answered) {
        answered = true;
        assert.equal(event['callId'], 'c3', 'stale closed call c2 must not be matched');
        await h.handler(post('/dashboard-result', { turnId: event['turnId'], callId: event['callId'], ok: false, repairMessage: 'Stop.' }));
      }
    }
  }
  assert.equal(answered, true);
  assert.equal(seen.at(-1)!['type'], 'done');

  // Oversized title or >512 KiB board rejects immediately without emitting dashboard-candidate.
  const hugeBoard = { id: 'board', type: 'board', children: [{ id: 't', type: 'text', props: { text: 'x'.repeat(600_000) } }] };
  const h2 = harness([
    toolRound([
      { id: 'c-title', name: 'render_dashboard', input: { title: 't'.repeat(250), board: goodBoard } },
      { id: 'c-huge', name: 'render_dashboard', input: { title: 'Huge', board: hugeBoard } },
    ]),
    textRound('Ok.'),
  ], { dashboardValidation: 'client', transcripts: transcripts(), limits: { toolTimeoutMs: 10_000 } });
  const started = Date.now();
  const events2 = await lines(await h2.handler(post('/chat', chat({ history: undefined }))));
  assert.ok(Date.now() - started < 1000);
  assert.equal(events2.some(e => e['type'] === 'dashboard-candidate'), false);
  assert.equal(events2.at(-1)!['type'], 'done');
});

test('/config caps listed models to 200 preserving defaultModel and truncating long labels', async () => {
  const listed = Array.from({ length: 205 }, (_, i) => ({
    id: `model-${i}`,
    label: i === 0 ? 'x'.repeat(250) : `Model ${i}`,
  }));
  const connector = Object.assign(fakeConnector([]), { listModels: async () => listed });
  const handler = createLiveChatHandler({
    providers: { fake: { connector, models: 'list', defaultModel: 'model-204' } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    basePath: '/api/live',
  });
  const config = await (await handler(get('/config'))).json() as { providers: { models: { id: string; label: string }[]; defaultModel?: string }[] };
  const models = config.providers[0]!.models;
  assert.equal(models.length, 200);
  assert.equal(models[0]!.label.length, 200);
  assert.equal(config.providers[0]!.defaultModel, 'model-204');
  assert.equal(models.some(m => m.id === 'model-204'), true);
});

test('a late non-terminal event emitted after turn timeout does not reschedule keepAlive', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let releaseSave!: () => void;
  const saveGate = new Promise<void>(resolve => { releaseSave = resolve; });
  const slowStore = transcripts();
  const origSave = slowStore.save.bind(slowStore);
  let firstSave = true;
  slowStore.save = async (...args) => {
    if (firstSave) {
      firstSave = false;
      await saveGate;
    }
    return origSave(...args);
  };
  const h = harness([textRound('never')], { transcripts: slowStore, limits: { timeoutMs: 1_000 } });
  const response = await h.handler(post('/chat', chat({ history: undefined })));
  const pending = lines(response);
  await settled();
  t.mock.timers.tick(1_000);
  await settled();
  // Resolving initial transcript save after timeout emits `start` while timedOut=true -> keepAlive() exits early (server-turn.ts:156).
  releaseSave();
  const events = await pending;
  assert.equal(events.some(e => e['type'] === 'start'), true);
  assert.deepEqual(events.at(-1), { type: 'error', code: 'timeout' });
});

test('no line is longer than clients read: long text is split, a large tool input is left out and its approval denied', async () => {
  const big = 'x'.repeat(600_000);
  let ran = 0;
  const wipe = defineTool({
    name: 'wipe', description: 'Wipe.', inputSchema: { type: 'object', properties: { note: { type: 'string' } } },
    // The built-in check refuses a string this long before anybody is asked.
    validate: input => ({ ok: true, value: input as JsonValue }),
    requiresApproval: true, run: async () => { ran += 1; return 'wiped'; },
  });
  const reply = `${'a'.repeat(65_535)}\u{1F600}${'\u0001'.repeat(200_000)}`;
  const h = harness([toolRound([{ id: 'c1', name: 'wipe', input: { note: big } }]), textRound(reply)], { tools: [wipe], dashboardValidation: 'server' });
  const response = await h.handler(post('/chat', chat({ history: undefined })));
  const raw = await response.text();
  const sent = raw.split('\n').filter(line => line.trim());
  assert.ok(sent.slice(0, -1).every(line => Buffer.byteLength(line) <= 524_288), 'every line fits');
  const events = sent.map(line => JSON.parse(line) as Record<string, unknown>);
  assert.deepEqual(events.filter(e => e['type'] === 'tool').map(e => [e['state'], 'input' in e]), [['running', false], ['error', false]]);
  assert.equal(events.some(e => e['type'] === 'approval-request'), false);
  assert.equal(events.find(e => e['type'] === 'approval-decision')?.['approved'], false, 'nobody can answer a request that was not sent');
  assert.equal(events.find(e => e['state'] === 'error')?.['summary'], 'tool call denied by user');
  assert.equal(ran, 0);
  const texts = events.filter(e => e['type'] === 'text').map(e => String(e['text']));
  assert.equal(texts.join(''), reply);
  assert.ok(texts.length > 1 && texts.every(text => !/\p{Surrogate}/u.test(text)), 'a surrogate pair stays whole');
});

/** A stateful handler whose first turn is finished and whose second one waits in a tool until `open()`. */
async function overlapping(extra: Parameters<typeof harness>[1] = {}, headers: Record<string, string> = {}) {
  let open!: () => void;
  const gate = new Promise<void>(resolve => { open = resolve; });
  const wait = defineTool({ name: 'wait', description: 'Wait.', inputSchema: anyInput, run: async () => { await gate; return 'ok'; } });
  const store = transcripts();
  const h = harness([textRound('one'), toolRound([{ id: 'c1', name: 'wait', input: {} }]), textRound('two'), textRound('three'), textRound('four')], { transcripts: store, tools: [wait], ...extra });
  const send = (prompt: string, body: Record<string, unknown> = {}, as = headers) => h.handler(post('/chat', chat({ history: undefined, prompt, ...body }), as));
  const conversationId = String((await lines(await send('first')))[0]!['conversationId']);
  const running = send('second', { conversationId }).then(lines);
  while (h.connector.calls < 2) await settled();
  const asked = () => store.saved.get(conversationId)!.history.filter(message => message.role === 'user').map(message => (message.parts[0] as { text: string }).text);
  return { h, store, conversationId, open, send, running, asked };
}
const remove = (id: string) => new Request(get(`/history/${id}`), { method: 'DELETE', headers: { 'x-lyra-live': '1' } });

test('a second turn or a deletion is refused while a stateful turn runs, and no exchange is lost', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { h, conversationId, open, send, running, asked } = await overlapping();
  const refused = Promise.all([send('third', { conversationId }), h.handler(remove(conversationId))]);
  assert.equal(await afterMs(t, 1999, refused), undefined);
  for (const response of (await afterMs(t, 1, refused))!) {
    assert.deepEqual([response.status, response.headers.get('retry-after'), await response.json()], [429, '2', { error: 'rate-limited' }]);
  }
  assert.deepEqual([h.store.deleted, h.connector.calls], [[], 2]);
  assert.equal((await lines(await send('other'))).at(-1)!['type'], 'done', 'another conversation goes on');
  open();
  assert.equal((await running).at(-1)!['type'], 'done');
  assert.equal((await lines(await send('third', { conversationId }))).at(-1)!['type'], 'done');
  assert.deepEqual(asked(), ['first', 'second', 'third']);
  assert.equal((await h.handler(remove(conversationId))).status, 204);
});

test('a turn sent just before the running one ends waits for it and continues from its answer', async () => {
  const { conversationId, open, send, running, asked } = await overlapping();
  const next = send('third', { conversationId }).then(lines);
  await settled();
  open();
  assert.deepEqual([(await running).at(-1)!['type'], (await next).at(-1)!['type']], ['done', 'done']);
  assert.deepEqual(asked(), ['first', 'second', 'third']);
});

test('a save that outlasts its turn keeps the conversation taken until it ends', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { store, conversationId, open, send, running, asked } = await overlapping();
  const { save } = store;
  store.save = async (id, transcript, scope) => { await sleep(15_000); await save(id, transcript, scope); };
  open();
  await settled();
  assert.equal((await afterMs(t, 10_000, running))?.at(-1)?.['code'], 'failed');
  assert.equal((await afterMs(t, 2000, send('third', { conversationId })))?.status, 429);
  await advance(t, 3000);
  store.save = save;
  assert.equal((await lines(await send('third', { conversationId }))).at(-1)!['type'], 'done');
  assert.deepEqual(asked(), ['first', 'second', 'third']);
});

test('a refused request frees its conversation, and another caller learns nothing about a running turn', async () => {
  const owners = new Map<string, unknown>();
  const store = transcripts();
  const owned: LiveTranscriptStore = {
    load: async (id, scope) => (owners.get(id) === scope?.owner ? store.load(id) : undefined),
    save: async (id, transcript, scope) => { owners.set(id, scope?.owner); await store.save(id, transcript); },
  };
  const user = (name: string) => ({ 'x-user': name });
  const { conversationId, open, send, running } = await overlapping({ transcripts: owned, identify: request => request.headers.get('x-user')! }, user('ada'));
  assert.equal((await send('hi', { conversationId }, user('bob'))).status, 404);
  open();
  await running;
  for (const model of ['unknown', 'unknown']) assert.equal((await send('hi', { conversationId, model })).status, 400);
  assert.equal((await lines(await send('hi', { conversationId }))).at(-1)!['type'], 'done');
});

test('per-provider maxTokens overrides limits.maxTokens, clamps invalid/over-cap values and persists across Mistral low-effort retry', async () => {
  const { createConnector } = await import('./providers.js');
  const { sseResponse } = await import('./testing.js');

  const custom = fakeConnector([textRound('ok')], 'custom');
  const plain = fakeConnector([textRound('ok')], 'plain');
  const zero = fakeConnector([textRound('ok')], 'zero');
  const negative = fakeConnector([textRound('ok')], 'negative');
  const nonFinite = fakeConnector([textRound('ok')], 'non-finite');
  const fractional = fakeConnector([textRound('ok')], 'fractional');
  const capped = fakeConnector([textRound('ok')], 'capped');

  const handler = createLiveChatHandler({
    basePath: '/api/live',
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { maxTokens: 16_000 },
    providers: {
      custom: { connector: custom, models: ['m'], maxTokens: 9_000 },
      plain: { connector: plain, models: ['m'] },
      zero: { connector: zero, models: ['m'], maxTokens: 0 },
      negative: { connector: negative, models: ['m'], maxTokens: -50 },
      'non-finite': { connector: nonFinite, models: ['m'], maxTokens: Number.POSITIVE_INFINITY },
      fractional: { connector: fractional, models: ['m'], maxTokens: 0.5 },
      capped: { connector: capped, models: ['m'], maxTokens: 120_000 },
    },
  });

  for (const [id, expected, conn] of [
    ['custom', 9_000, custom],
    ['plain', 16_000, plain],
    ['zero', 16_000, zero],
    ['negative', 16_000, negative],
    ['non-finite', 16_000, nonFinite],
    ['fractional', 16_000, fractional],
    ['capped', 64_000, capped],
  ] as const) {
    const evs = await lines(await handler(post('/chat', chat({ provider: id, model: 'm' }))));
    assert.equal(evs.at(-1)!['type'], 'done', id);
    assert.equal(conn.requests[0]!.maxTokens, expected, id);
  }

  // Mistral length cut + low-effort retry sends provider maxTokens (9000) on BOTH attempt 1 and retry attempt 2.
  const cutStream = [
    'data: {"choices":[{"index":0,"delta":{"content":[{"type":"thinking","thinking":[{"type":"text","text":"deep thought"}],"closed":true}]},"finish_reason":null}]}\n\n',
    'data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}],"usage":{"prompt_tokens":10,"completion_tokens":9000}}\n\n',
    'data: [DONE]\n\n',
  ].join('');
  const okStream = 'data: {"choices":[{"index":0,"delta":{"content":"Recovered."},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":4}}\n\ndata: [DONE]\n\n';
  const bodies: Record<string, unknown>[] = [];
  const mistral = createConnector('mistral', {
    apiKey: 'sk-test',
    chatCompletions: { retryPolicy: { maxRetries: 2, baseDelayMs: 10, maxDelayMs: 40, downgradeEffortOnRetry: true } },
    fetch: (async (_url: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return sseResponse(bodies.length === 1 ? cutStream : okStream);
    }) as typeof fetch,
  });
  const mistralHandler = createLiveChatHandler({
    basePath: '/api/live',
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { maxTokens: 16_000 },
    providers: {
      mistral: {
        connector: mistral,
        models: [{ id: 'mistral-large-4-0', label: 'Mistral Large 4', efforts: ['high'] }],
        maxTokens: 9_000,
      },
    },
  });
  const evs = await lines(await mistralHandler(post('/chat', chat({ provider: 'mistral', model: 'mistral-large-4-0', effort: 'high' }))));
  assert.equal(evs.at(-1)!['type'], 'done');
  assert.equal(bodies.length, 2, 'must retry after length cut');
  assert.equal(bodies[0]!['max_tokens'], 9_000);
  assert.equal(bodies[0]!['reasoning_effort'], 'high');
  assert.equal(bodies[1]!['max_tokens'], 9_000);
  assert.equal(bodies[1]!['reasoning_effort'], 'low');
});
