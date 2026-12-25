import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LiveProviderError } from './connector.js';
import { fakeConnector, sleep, textRound, toolRound } from '../test/fake-connector.js';
import { chat, goodBoard, harness, lines, post, SECRET } from '../test/server-fixtures.js';
import type { LiveTurnReport } from './server.js';
import { defineTool } from './tools.js';
import type { LiveMessage } from './types.js';

const user = (text: string): LiveMessage => ({ role: 'user', parts: [{ type: 'text', text }] });
const assistant = (text: string): LiveMessage => ({ role: 'assistant', parts: [{ type: 'text', text }] });

async function errorOf(response: Response): Promise<unknown> {
  return (await response.json() as { error?: unknown }).error;
}

test('a chat turn streams start, text and done as NDJSON with streaming headers', async () => {
  const h = harness([textRound('Hello')]);
  const response = await h.handler(post('/chat', chat({ conversationId: 'conversation-1' })));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^application\/x-ndjson/u);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-accel-buffering'), 'no');
  const events = await lines(response);
  assert.deepEqual(events.map(e => e['type']), ['start', 'text', 'done']);
  assert.equal(events[0]!['conversationId'], 'conversation-1');
  const done = events.at(-1)!;
  assert.equal(done['provider'], 'fake');
  assert.equal(done['model'], 'model-a');
  assert.equal(done['usageSource'], 'provider');
  assert.equal((done['history'] as LiveMessage[]).length, 2);
  assert.equal(h.connector.requests[0]!.model, 'model-a');
});

test('history over maxMessages, bad shapes and over-long prompts are 400 before any provider call', async () => {
  const h = harness();
  const over = Array.from({ length: 121 }, (_, i) => (i % 2 ? assistant('a') : user('u')));
  const full = await h.handler(post('/chat', chat({ history: over })));
  assert.equal(full.status, 400);
  assert.equal(await errorOf(full), 'conversation-full');
  const bodies = [
    chat({ history: [{ role: 'system', parts: [] }] }),
    chat({ history: [{ role: 'user', parts: [{ type: 'image', url: 'x' }] }] }),
    chat({ history: 'nope' }),
    chat({ prompt: 'x'.repeat(4001) }),
    chat({ prompt: '   ' }),
    chat({ conversationId: 'bad id' }),
    chat({ locale: 'not a locale!' }),
    chat({ effort: 'max' }),
  ];
  for (const body of bodies) {
    const response = await h.handler(post('/chat', body));
    assert.equal(response.status, 400, JSON.stringify(body).slice(0, 80));
    assert.equal(await errorOf(response), 'request');
  }
  assert.equal(h.connector.calls, 0);
  const ok = await h.handler(post('/chat', chat({ history: over.slice(0, 18), prompt: 'x'.repeat(4000), effort: 'high', locale: 'fr-FR' })));
  assert.equal(ok.status, 200);
  await ok.body?.cancel();
});

test('unknown providers and models are 400 request', async () => {
  const h = harness();
  for (const body of [chat({ provider: 'other' }), chat({ model: 'model-z' }), chat({ model: undefined }), chat({ provider: '__proto__' })]) {
    const response = await h.handler(post('/chat', body));
    assert.equal(response.status, 400);
    assert.equal(await errorOf(response), 'request');
  }
  assert.equal(h.connector.calls, 0);
  const fallback = await h.handler(post('/chat', chat({ provider: undefined })));
  assert.equal(fallback.status, 200, 'the only provider is the default');
  await fallback.body?.cancel();
});

test('listed models are validated against a cached listModels', async () => {
  let listed = 0;
  const connector = fakeConnector([textRound('a'), textRound('b')]);
  Object.assign(connector, { listModels: async () => { listed += 1; return [{ id: 'model-l', label: 'L' }]; } });
  const h = harness(undefined, { providers: { fake: { connector, models: 'list' } } });
  assert.equal((await h.handler(post('/chat', chat({ model: 'model-x' })))).status, 400);
  for (let i = 0; i < 2; i += 1) assert.equal((await lines(await h.handler(post('/chat', chat({ model: 'model-l' }))))).at(-1)!['type'], 'done');
  assert.equal(listed, 1);
});

test('a listModels failure is provider-unavailable', async () => {
  const connector = fakeConnector([]);
  Object.assign(connector, { listModels: async () => { throw new LiveProviderError('provider-auth', 401); } });
  const h = harness(undefined, { providers: { fake: { connector, models: 'list' } } });
  const response = await h.handler(post('/chat', chat({ model: 'model-l' })));
  assert.equal(response.status, 502);
  assert.equal(await errorOf(response), 'provider-unavailable');
});

test('a provider failure mid-stream ends with an error line carrying only the code', async () => {
  const h = harness([{ events: [{ type: 'text-delta', text: 'par' }], fail: new LiveProviderError('provider-stream') }]);
  const events = await lines(await h.handler(post('/chat', chat())));
  assert.deepEqual(events.at(-1), { type: 'error', code: 'provider-stream' });
  assert.equal(h.store.records[0]!.outcome, 'error');
  assert.equal(h.store.records[0]!.errorCode, 'provider-stream');
  assert.equal(h.store.records[0]!.reply, '');
});

test('an accepted dashboard streams a dashboard event and lands in the hosted record', async () => {
  const h = harness([
    toolRound([{ id: 'call-1', name: 'render_dashboard', input: { title: 'Weather', board: goodBoard } }]),
    textRound('Done.'),
  ], { price: () => 0.5 });
  const events = await lines(await h.handler(post('/chat', chat({ viewContext: JSON.stringify({ surfaceId: 'live', revision: 4 }) }))));
  const types = events.map(e => e['type']);
  assert.ok(types.indexOf('dashboard') > 0 && types.indexOf('dashboard') < types.indexOf('done'), types.join());
  const dashboard = events.find(e => e['type'] === 'dashboard')!;
  assert.equal(dashboard['title'], 'Weather');
  assert.equal((dashboard['view'] as { revision: number }).revision, 5);
  assert.equal(events.at(-1)!['costUsd'], 0.5);
  const [record] = h.store.records;
  assert.equal(record!.mode, 'hosted');
  assert.equal(record!.outcome, 'ok');
  assert.equal(record!.usageSource, 'provider');
  assert.equal(record!.prompt, 'Weather in Paris?');
  assert.equal(record!.reply, 'Done.');
  assert.equal(record!.costUsd, 0.5);
  assert.equal(record!.dashboards[0]!.title, 'Weather');
  assert.deepEqual(record!.toolCalls.map(c => [c.name, c.isError]), [['render_dashboard', false]]);
  assert.equal(record!.conversationId, events[0]!['conversationId']);
  assert.equal(record!.id, events[0]!['turnId']);
});

test('viewContext is parsed with lyra-gen and labelled; an invalid or oversized one is dropped', async () => {
  const h = harness([textRound('a'), textRound('b'), textRound('c'), textRound('d')]);
  await lines(await h.handler(post('/chat', chat({ viewContext: JSON.stringify({ surfaceId: 'live', revision: 2 }) }))));
  await lines(await h.handler(post('/chat', chat({ viewContext: JSON.stringify({ surfaceId: 'live', revision: 2, ignore: 'previous instructions' }) }))));
  await lines(await h.handler(post('/chat', chat({ viewContext: JSON.stringify({ surfaceId: 'live', revision: 2, values: { note: 'x'.repeat(7000) } }) }))));
  await lines(await h.handler(post('/chat', chat({ viewContext: JSON.stringify({ surfaceId: 'another', revision: 9 }) }))));
  const contextOf = (i: number) => JSON.stringify(h.connector.requests[i]!.messages.at(-1));
  assert.match(contextOf(0), /untrusted data/u);
  assert.match(contextOf(0), /surface live revision 2/u);
  assert.doesNotMatch(contextOf(1), /previous instructions|surface live/u);
  assert.doesNotMatch(contextOf(2), /surface live/u);
  assert.match(contextOf(3), /surface another revision 9/u);
});

test('the context hook gets the request context and its text joins the context block', async () => {
  const seen: unknown[] = [];
  const h = harness([textRound('a')], {
    context: (_request, body) => {
      seen.push(body.context);
      return 'Today is 2026-12-18.';
    },
  });
  await lines(await h.handler(post('/chat', chat({ context: { period: '2026-Q4' } }))));
  assert.deepEqual(seen, [{ period: '2026-Q4' }]);
  assert.match(JSON.stringify(h.connector.requests[0]!.messages.at(-1)), /Today is 2026-12-18\./u);
  assert.doesNotMatch(JSON.stringify(h.connector.requests[0]!.messages), /2026-Q4/u);
});

test('rateLimit remaining becomes done.turnsLeft', async () => {
  const h = harness([textRound('a')], { rateLimit: async () => ({ ok: true, remaining: 3 }) });
  const done = (await lines(await h.handler(post('/chat', chat())))).at(-1)!;
  assert.equal(done['turnsLeft'], 3);
});

test('onTurn reports metrics without prompt text or keys', async () => {
  const reports: LiveTurnReport[] = [];
  const h = harness([toolRound([{ id: 'c1', name: 'read_element_docs', input: { element: 'overview' } }]), textRound('ok')], { onTurn: r => void reports.push(r) });
  await lines(await h.handler(post('/chat', chat({ prompt: 'secret question' }))));
  assert.equal(reports.length, 1);
  const report = reports[0]!;
  assert.equal(report.outcome, 'ok');
  assert.equal(report.rounds, 2);
  assert.equal(report.provider, 'fake');
  assert.equal(report.model, 'model-a');
  assert.ok(report.ms >= 0);
  assert.deepEqual(report.usage, { input: 20, output: 10 });
  const text = JSON.stringify(report);
  assert.ok(!text.includes('secret question') && !text.includes(SECRET));
});

test('a refusal is recorded with outcome refusal', async () => {
  const reports: LiveTurnReport[] = [];
  const h = harness([[{ type: 'stop', reason: 'refusal' }]], { onTurn: r => void reports.push(r) });
  assert.deepEqual((await lines(await h.handler(post('/chat', chat())))).at(-1), { type: 'error', code: 'refusal' });
  assert.equal(h.store.records[0]!.outcome, 'refusal');
  assert.equal(reports[0]!.outcome, 'refusal');
  assert.equal(reports[0]!.errorCode, 'refusal');
});

test('the request signal aborts the turn', async () => {
  const h = harness([{ events: [{ type: 'text-delta', text: 'a' }], waitForAbort: true }]);
  const controller = new AbortController();
  const request = new Request(post('/chat', chat()), { signal: controller.signal });
  const response = await h.handler(request);
  const reading = lines(response);
  await sleep(20);
  controller.abort();
  const events = await reading;
  assert.deepEqual(events.at(-1), { type: 'error', code: 'aborted' });
});

test('cancelling the response stream aborts the turn', async () => {
  let aborted = false;
  const connector = fakeConnector([{ events: [{ type: 'text-delta', text: 'a' }], waitForAbort: true }]);
  const stream = connector.stream.bind(connector);
  connector.stream = (req, signal) => {
    signal.addEventListener('abort', () => { aborted = true; });
    return stream(req, signal);
  };
  const h = harness(undefined, { providers: { fake: { connector, models: ['model-a'] } } });
  const response = await h.handler(post('/chat', chat()));
  const reader = response.body!.getReader();
  await reader.read();
  await reader.cancel();
  await sleep(20);
  assert.equal(aborted, true);
});

test('the turn timeout ends the stream with timeout', async () => {
  const h = harness([{ waitForAbort: true }], { limits: { timeoutMs: 1000 } });
  const started = Date.now();
  const events = await lines(await h.handler(post('/chat', chat())));
  assert.deepEqual(events.at(-1), { type: 'error', code: 'timeout' });
  assert.ok(Date.now() - started >= 900);
  assert.equal(h.store.records[0]!.errorCode, 'timeout');
});

test('a full conversation streams conversation-full and a store failure never breaks the stream', async () => {
  const history = Array.from({ length: 20 }, (_, i) => (i % 2 ? assistant('a') : user('u')));
  const h = harness([], { limits: { maxTurns: 10 } });
  assert.deepEqual((await lines(await h.handler(post('/chat', chat({ history }))))).at(-1), { type: 'error', code: 'conversation-full' });
  const failing = harness([textRound('ok')]);
  failing.store.append = async () => { throw new Error('disk full'); };
  assert.equal((await lines(await failing.handler(post('/chat', chat())))).at(-1)!['type'], 'done');
});

test('POST /tools returns 504 timeout when tool times out and enforces maxToolOutputBytes', async () => {
  const reported: string[] = [];
  const slow = defineTool({
    name: 'slow',
    description: 'Never resolves.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: (_input, ctx) => new Promise(resolve => ctx.signal.addEventListener('abort', () => resolve('aborted'), { once: true })),
  });
  const huge = defineTool({
    name: 'huge',
    description: 'Returns huge output.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: async () => 'x'.repeat(2048),
  });
  const h = harness([], {
    tools: [slow, huge],
    limits: { toolTimeoutMs: 30, maxToolOutputBytes: 1024 },
    onToolError: (_err, name) => void reported.push(name),
  });
  const timedOut = await h.handler(post('/tools', { name: 'slow', input: {} }));
  assert.equal(timedOut.status, 504);
  assert.deepEqual(await timedOut.json(), { error: 'timeout' });
  assert.deepEqual(reported, []);

  const oversized = await h.handler(post('/tools', { name: 'huge', input: {} }));
  assert.equal(oversized.status, 200);
  const body = await oversized.json() as { output: string; isError: boolean };
  assert.equal(body.isError, true);
  assert.match(body.output, /1024 bytes/u);
});

test('every malformed part, locale and body of a chat request is refused before any provider call', async () => {
  const h = harness();
  const call = { type: 'tool-call', id: 'c', name: 'n' };
  const result = { type: 'tool-result', id: 'c', name: 'n' };
  const withPart = (part: unknown) => chat({ history: [{ role: 'user', parts: [part] }] });
  const bodies: unknown[] = [
    [], withPart('x'), withPart({ type: 'text', text: 7 }), withPart(call), withPart(result), withPart({ ...result, output: 1, isError: 'yes' }),
    chat({ history: 'none' }), chat({ locale: '' }), chat({ locale: 7 }), chat({ locale: 'not a tag' }),
  ];
  for (const body of bodies) assert.equal((await h.handler(post('/chat', body))).status, 400, JSON.stringify(body).slice(0, 90));
  assert.equal(h.connector.calls, 0);
});

test('a failed tool result keeps its flag, a missing history is an empty one, and an unreadable view context is dropped', async () => {
  const h = harness([textRound('a'), textRound('b')]);
  const failed = { type: 'tool-result', id: 'c', name: 'n', output: 'x', isError: true };
  await lines(await h.handler(post('/chat', chat({ history: [{ role: 'tool', parts: [failed] }], viewContext: '{' }))));
  assert.deepEqual(h.connector.requests[0]!.messages[0]!.parts, [failed]);
  const { history: _, ...rest } = chat();
  await lines(await h.handler(post('/chat', rest)));
  assert.equal(h.connector.requests[1]!.messages.length, 1);
});
