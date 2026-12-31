import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { settled } from '../test/fake-connector.js';
import { LiveTransportError, serverTransport } from './server-transport.js';
import type { LiveCatalogSource, LiveSendRequest } from './transports.js';
import type { LiveWireEvent } from './types.js';

const BASE = 'https://app.example/api/assistant';
const encoder = new TextEncoder();

const fixture = (name: string): string => readFileSync(new URL(`../../protocol/fixtures/${name}`, import.meta.url), 'utf8');

/** Serve `body` in `size`-byte chunks so NDJSON lines split across reads. */
function chunked(body: string, size = 7, status = 200): Response {
  const bytes = encoder.encode(body);
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) controller.close();
      else {
        controller.enqueue(bytes.slice(offset, offset + size));
        offset += size;
      }
    },
  });
  return new Response(stream, { status, headers: { 'content-type': 'application/x-ndjson' } });
}

const config = (extra: Record<string, unknown> = {}) => ({
  protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'server',
  providers: [{ id: 'fixture', label: 'Fixture provider', models: [{ id: 'model-a', label: 'Model A' }], dataLeavesHost: true }],
  ...extra,
});

interface Captured { url: string; init: RequestInit }

/** A reply that sends each further part only when one more verdict was posted, as a server that waits for them does. */
function waiting(answered: (count: number) => Promise<void>, ...parts: string[]): Response {
  let sent = 0;
  return new Response(new ReadableStream<Uint8Array>({
    async pull(controller) {
      const part = parts[sent];
      if (part === undefined) return controller.close();
      await answered(sent);
      sent += 1;
      controller.enqueue(encoder.encode(part));
    },
  }), { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
}

function setup(chat: (answered: (count: number) => Promise<void>) => Response, cfg: Record<string, unknown> | number = config(), catalog: LiveCatalogSource = liveDashboardCatalog) {
  const captured: Captured[] = [];
  let verdicts = 0;
  const waiters: { count: number; go: () => void }[] = [];
  const answered = (count: number): Promise<void> => new Promise(go => (count <= verdicts ? go() : void waiters.push({ count, go })));
  const spy = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    captured.push({ url: href, init: init ?? {} });
    if (href === `${BASE}/config`) return typeof cfg === 'number' ? new Response('<html>', { status: cfg }) : Response.json(cfg);
    if (href === `${BASE}/chat`) return chat(answered);
    if (href === `${BASE}/dashboard-result`) {
      verdicts += 1;
      // The answer goes out first, then the turn goes on.
      setTimeout(() => { for (const waiter of waiters.filter(entry => entry.count <= verdicts)) waiter.go(); });
      return Response.json({});
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;
  return { transport: serverTransport({ url: `${BASE}/`, fetch: spy, catalog }), captured };
}

const request = (extra: Partial<LiveSendRequest> = {}): LiveSendRequest => ({
  prompt: 'How many people live in Paris?', history: [], provider: 'fixture', model: 'model-a', conversationId: 'conv-0001-fixture', ...extra,
});

async function collect(events: AsyncIterable<LiveWireEvent>): Promise<LiveWireEvent[]> {
  const out: LiveWireEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}

const bodyOf = (entry: Captured | undefined): Record<string, unknown> => JSON.parse(String(entry?.init.body)) as Record<string, unknown>;

test('server transport parses the protocol tool-turn transcript split across chunks', async () => {
  const transcript = fixture('tool-turn.ndjson');
  const { transport, captured } = setup(() => chunked(transcript));
  const events = await collect(transport.send(request(), new AbortController().signal));
  const expected = transcript.split('\n').filter(Boolean).map(line => JSON.parse(line) as LiveWireEvent);
  assert.deepEqual(events, expected);
  const chat = captured.find(entry => entry.url === `${BASE}/chat`);
  assert.equal(chat?.init.method, 'POST');
  assert.equal(chat?.init.credentials, 'same-origin');
  assert.deepEqual(bodyOf(chat), { provider: 'fixture', model: 'model-a', prompt: 'How many people live in Paris?', history: [], conversationId: 'conv-0001-fixture' });
});

test('HTTP 401 and 403 map to unauthorized; config rejects with LiveTransportError', async () => {
  for (const status of [401, 403]) {
    const { transport } = setup(() => new Response(null, { status }), config());
    assert.deepEqual(await collect(transport.send(request(), new AbortController().signal)), [{ type: 'error', code: 'unauthorized' }]);
  }
  const { transport } = setup(() => chunked(''), 401);
  await assert.rejects(transport.config!(new AbortController().signal), (error: unknown) => error instanceof LiveTransportError && error.code === 'unauthorized');
  assert.deepEqual(await collect(transport.send(request(), new AbortController().signal)), [{ type: 'error', code: 'unauthorized' }]);
});

test('a stateful server gets only conversationId, plus locale and context', async () => {
  const { transport, captured } = setup(() => chunked(fixture('plain-text-turn.ndjson')), config({ stateful: true }));
  const loaded = await transport.config!(new AbortController().signal);
  assert.equal(loaded.stateful, true);
  await collect(transport.send(request({ history: [{ role: 'user', parts: [{ type: 'text', text: 'old' }] }], locale: 'fr-FR', context: { period: '2026-Q4' } }), new AbortController().signal));
  const body = bodyOf(captured.find(entry => entry.url === `${BASE}/chat`));
  assert.equal(body['history'], undefined);
  assert.equal(body['conversationId'], 'conv-0001-fixture');
  assert.equal(body['locale'], 'fr-FR');
  assert.deepEqual(body['context'], { period: '2026-Q4' });
});

test('config normalizes model names and keeps dataLeavesHost', async () => {
  const { transport } = setup(() => chunked(''), config({ providers: [{ id: 'local', label: 'Local', models: ['model-b'], dataLeavesHost: false }] }));
  const loaded = await transport.config!(new AbortController().signal);
  assert.deepEqual(loaded.providers, [{ id: 'local', label: 'Local', models: [{ id: 'model-b', label: 'model-b' }], dataLeavesHost: false }]);
});

const stat = { id: 's1', type: 'stat', props: { label: 'Paris', value: 8 } };
const goodBoard = { id: 'board', type: 'board', children: [
  { id: 'kpis', type: 'metric-row', children: [stat, { id: 's2', type: 'stat', props: { label: 'Lux', value: 4 } }] },
  { id: 'p1', type: 'panel', props: { label: 'Highs', span: 'full' }, children: [
    { id: 'c1', type: 'series-chart', props: { label: 'Daily high', type: 'line', labels: ['Mon', 'Tue'], datasets: [{ label: 'Paris', data: [9, 8] }] } },
  ] },
] };
const line = (event: unknown): string => `${JSON.stringify(event)}\n`;

test('client validation: an accepted candidate is posted back and rendered, a rejected one only posted back', async () => {
  const body = [
    line({ type: 'start', conversationId: 'conv-0001-fixture', turnId: 'turn-0001-fixture' }),
    line({ type: 'dashboard-candidate', turnId: 'turn-0001-fixture', callId: 'call-1', title: 'Bad', board: { id: 'board', type: 'no-such-role' }, revision: 1 }),
    line({ type: 'dashboard-candidate', turnId: 'turn-0001-fixture', callId: 'call-2', title: ' Weather ', board: goodBoard, revision: 2 }),
    line({ type: 'done', provider: 'fixture', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end', history: [] }),
  ];
  let loads = 0;
  const { transport, captured } = setup(answered => waiting(answered, body[0]! + body[1]!, body[2]!, body[3]!), config({ dashboardValidation: 'client' }), async () => {
    loads += 1;
    return liveDashboardCatalog;
  });
  await transport.config?.(new AbortController().signal);
  assert.equal(loads, 0, 'the catalog waits for the first question');
  const events = await collect(transport.send(request(), new AbortController().signal));
  assert.equal(loads, 1);
  assert.deepEqual(events.map(event => event.type), ['start', 'dashboard', 'done']);
  const dashboard = events[1] as Extract<LiveWireEvent, { type: 'dashboard' }>;
  assert.equal(dashboard.title, 'Weather');
  assert.equal((dashboard.view as { revision: number }).revision, 2);

  const results = captured.filter(entry => entry.url === `${BASE}/dashboard-result`).map(bodyOf);
  assert.equal(results.length, 2);
  assert.deepEqual([results[0]?.['callId'], results[0]?.['ok']], ['call-1', false]);
  assert.equal(typeof results[0]?.['repairMessage'], 'string');
  assert.deepEqual([results[1]?.['callId'], results[1]?.['ok'], results[1]?.['turnId']], ['call-2', true, 'turn-0001-fixture']);
  assert.equal((results[1]?.['view'] as { revision: number }).revision, 2);
});

test('malformed lines and unknown event types are skipped', async () => {
  const body = 'not json\n' + line({ type: 'mystery', x: 1 }) + line({ type: 'text', text: 'Hi' }) + line([1, 2]) +
    line({ type: 'done', provider: 'p', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end', history: [] });
  const { transport } = setup(() => chunked(body));
  const events = await collect(transport.send(request(), new AbortController().signal));
  assert.deepEqual(events.map(event => event.type), ['text', 'done']);
});

test('error statuses map to their codes and an error event passes host codes through', async () => {
  const cases: [Response, string][] = [
    [Response.json({ error: 'rate-limited' }, { status: 429 }), 'rate-limited'],
    [new Response('<html>', { status: 413 }), 'too-large'],
    [new Response('Internal: secret stack', { status: 500 }), 'failed'],
  ];
  for (const [response, code] of cases) {
    const { transport } = setup(() => response);
    assert.deepEqual(await collect(transport.send(request(), new AbortController().signal)), [{ type: 'error', code }]);
  }
  const { transport } = setup(() => chunked(line({ type: 'error', code: 'quota-exhausted' }) + line({ type: 'error', code: 'Not A Code!' })));
  assert.deepEqual(await collect(transport.send(request(), new AbortController().signal)), [{ type: 'error', code: 'quota-exhausted' }]);
});

test('a stream that ends without done or error is a network error', async () => {
  const { transport } = setup(() => chunked(line({ type: 'text', text: 'partial' })));
  const events = await collect(transport.send(request(), new AbortController().signal));
  assert.deepEqual(events, [{ type: 'text', text: 'partial' }, { type: 'error', code: 'network' }]);
});

test('abort ends iteration', async () => {
  const controller = new AbortController();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(c) { c.enqueue(encoder.encode(line({ type: 'text', text: 'Hi' }))); },
    cancel() { cancelled = true; },
  });
  const { transport } = setup(() => new Response(stream, { status: 200 }));
  const events: LiveWireEvent[] = [];
  for await (const event of transport.send(request(), controller.signal)) {
    events.push(event);
    if (event.type === 'text') controller.abort();
  }
  assert.deepEqual(events, [{ type: 'text', text: 'Hi' }, { type: 'error', code: 'aborted' }]);
  assert.equal(cancelled, true);
});

test('a done event from a stateful server may omit history', async () => {
  const done = { type: 'done', provider: 'p', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end' };
  const { transport } = setup(() => chunked(line(done)), config({ stateful: true }));
  const events = await collect(transport.send(request(), new AbortController().signal));
  assert.deepEqual(events, [done]);
});

test('config keeps provider and model defaults, model tags, maxContextBytes and directToolTimeoutMs; an empty provider list is kept', async () => {
  const { transport } = setup(() => chunked(''), config({
    providers: [{ id: 'p', label: 'P', models: [{ id: 'm1', label: 'M1', tags: ['fast', 'Bad Tag', 3] }, { id: 'm2', label: 'M2' }], efforts: ['low'], defaultModel: 'm2', defaultEffort: 'low', dataLeavesHost: true }],
    limits: { maxContextBytes: 8192, directToolTimeoutMs: 150_000 },
  }));
  const loaded = await transport.config!(new AbortController().signal);
  assert.deepEqual(loaded.providers[0], {
    id: 'p', label: 'P', models: [{ id: 'm1', label: 'M1', tags: ['fast'] }, { id: 'm2', label: 'M2' }], efforts: ['low'], defaultModel: 'm2', defaultEffort: 'low', dataLeavesHost: true,
  });
  assert.equal(loaded.limits?.maxContextBytes, 8192);
  assert.equal(loaded.limits?.directToolTimeoutMs, 150_000);
  const provider = { id: 'p', label: 'P', models: ['m1'], dataLeavesHost: true };
  const cut = await setup(() => chunked(''), config({ providers: [true, false, 'yes'].map(modelsTruncated => ({ ...provider, modelsTruncated })) })).transport.config!(new AbortController().signal);
  assert.deepEqual(cut.providers.map(entry => entry.modelsTruncated), [true, undefined, undefined]);
  const toolsOnly = setup(() => chunked(''), config({ providers: [] }));
  assert.deepEqual((await toolsOnly.transport.config!(new AbortController().signal)).providers, []);
});

test('a context over the server bound fails with context-too-large before any chat request', async () => {
  const { transport, captured } = setup(() => chunked(fixture('plain-text-turn.ndjson')));
  const events = await collect(transport.send(request({ context: { blob: 'x'.repeat(4100) } }), new AbortController().signal));
  assert.deepEqual(events, [{ type: 'error', code: 'context-too-large' }]);
  assert.equal(captured.some(entry => entry.url === `${BASE}/chat`), false);
  const wide = setup(() => chunked(fixture('plain-text-turn.ndjson')), config({ limits: { maxContextBytes: 8192 } }));
  const ok = await collect(wide.transport.send(request({ context: { blob: 'x'.repeat(4100) } }), new AbortController().signal));
  assert.equal(ok.at(-1)?.type, 'done');
});

test('stateful conformance: the first turn sends no conversationId, the next sends the one start supplied', async () => {
  const transcript = JSON.parse(fixture('stateful-conversation.json')) as { server: Record<string, unknown>; steps: { id: string; request: { body?: Record<string, unknown> } }[] };
  let turn = 0;
  const { transport, captured } = setup(() => chunked(fixture(`stateful-turn-${++turn}.ndjson`)), config({ stateful: true }));
  const first = await collect(transport.send({ prompt: 'First question.', history: [], provider: 'fixture', model: 'model-a' }, new AbortController().signal));
  const start = first.find((event): event is Extract<LiveWireEvent, { type: 'start' }> => event.type === 'start');
  assert.ok(start);
  await collect(transport.send({ prompt: 'Second question.', history: [], provider: 'fixture', model: 'model-a', conversationId: start.conversationId }, new AbortController().signal));
  const bodies = captured.filter(entry => entry.url === `${BASE}/chat`).map(bodyOf);
  const [, turn1, turn2] = transcript.steps;
  assert.deepEqual(bodies[0], turn1?.request.body);
  assert.deepEqual(bodies[1], { ...turn2?.request.body, conversationId: 'conv-new-fixture' });
});

test('client validation: verdicts carry warning.blocking and leave isolated wording to the server', async () => {
  const lastRow = { ...goodBoard, children: [goodBoard.children[0], { ...goodBoard.children[1], props: { label: 'Highs', span: 2 } }] };
  const broken = { ...goodBoard, children: [goodBoard.children[0], goodBoard.children[1], { id: 'p2', type: 'panel', props: { label: 'Bad', span: 'full' }, children: [{ id: 'bad-chart', type: 'series-chart', props: { label: 'x', type: 'line', labels: 5, datasets: 'nope' } }] }] };
  const body = [
    line({ type: 'start', conversationId: 'conv-0001-fixture', turnId: 'turn-0001-fixture' }),
    line({ type: 'dashboard-candidate', turnId: 'turn-0001-fixture', callId: 'call-1', title: 'Row', board: lastRow, revision: 1 }),
    line({ type: 'dashboard-candidate', turnId: 'turn-0001-fixture', callId: 'call-2', title: 'Broken', board: broken, revision: 2 }),
    line({ type: 'done', provider: 'fixture', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end', history: [] }),
  ];
  const { transport, captured } = setup(answered => waiting(answered, body[0]! + body[1]!, body[2]!, body[3]!), config({ dashboardValidation: 'client' }));
  const events = await collect(transport.send(request(), new AbortController().signal));
  const [row, isolated] = captured.filter(entry => entry.url === `${BASE}/dashboard-result`).map(bodyOf);
  assert.equal(row?.['ok'], true);
  const warnings = row?.['warnings'] as { code: string; blocking: boolean }[];
  assert.ok(warnings.length > 0);
  assert.ok(warnings.every(warning => warning.blocking === (warning.code === 'layout.last-row')));
  assert.equal(isolated?.['ok'], false);
  assert.equal(isolated?.['repairMessage'], undefined);
  assert.deepEqual((isolated?.['isolated'] as { nodeId: string }[]).map(entry => entry.nodeId), ['bad-chart']);
  // Blocking layout warning emits provisional: true on the yielded dashboard event.
  const shown = events.find(e => e.type === 'dashboard');
  assert.equal(shown?.type === 'dashboard' && shown.provisional, true);
});

test('serverTransport suppresses post-abort dashboard events, settles already-aborted streams and bounds /config size', async () => {
  const controller = new AbortController();
  const body = [
    line({ type: 'start', conversationId: 'conv-0001-fixture', turnId: 'turn-0001-fixture' }),
    line({ type: 'dashboard-candidate', turnId: 'turn-0001-fixture', callId: 'call-1', title: 'Dash', board: goodBoard, revision: 1 }),
  ].join('');
  const transport = serverTransport({
    url: BASE,
    catalog: async () => { await settled(); return liveDashboardCatalog; },
    fetch: (async (input: string | URL | Request) => {
      const target = String(input);
      if (target.endsWith('/config')) return Response.json(config({ dashboardValidation: 'client' }));
      if (target.endsWith('/dashboard-result')) {
        controller.abort();
        throw new DOMException('aborted', 'AbortError');
      }
      // A server awaiting the dashboard verdict keeps the turn open while the catalog loads.
      return new Response(new ReadableStream<Uint8Array>({
        start(stream) { stream.enqueue(encoder.encode(body)); },
      }));
    }) as typeof fetch,
  });
  const events = await collect(transport.send(request(), controller.signal));
  assert.equal(events.some(e => e.type === 'dashboard'), false);
  assert.deepEqual(events.at(-1), { type: 'error', code: 'aborted' });

  // Already-aborted stream when fetch resolves must not hang in abortable().
  const controller2 = new AbortController();
  let cancelled = false;
  const stalling = serverTransport({
    url: BASE,
    fetch: (async (input: string | URL | Request) => {
      if (String(input).endsWith('/config')) return Response.json(config());
      controller2.abort();
      return new Response(new ReadableStream<Uint8Array>({
        pull() { return new Promise(() => undefined); },
        cancel() { cancelled = true; },
      }), { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
    }) as typeof fetch,
  });
  const aborted = await collect(stalling.send(request(), controller2.signal));
  assert.deepEqual(aborted, [{ type: 'error', code: 'aborted' }]);
  assert.equal(cancelled, true);

  // Oversized /config response is refused by the byte cap.
  const huge = serverTransport({
    url: BASE,
    fetch: (async () => new Response(' '.repeat(1_200_000), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch,
  });
  await assert.rejects(() => huge.config!(new AbortController().signal));
});

const signal = (): AbortSignal => new AbortController().signal;
/** The events of one turn whose chat response is `chat()`. */
const turnOf = (chat: () => Response, cfg?: Record<string, unknown>): Promise<LiveWireEvent[]> => collect(setup(chat, cfg).transport.send(request(), signal()));

test('every HTTP status has its code, and an error body only counts when it carries a well-formed one', async () => {
  const json = (body: string, status: number) => new Response(body, { status, headers: { 'content-type': 'application/json' } });
  const cases: [Response, string][] = [
    ...[400, 404, 405, 415].map((status): [Response, string] => [new Response('x', { status }), 'request']),
    ...[408, 504].map((status): [Response, string] => [new Response(null, { status }), 'timeout']),
    [new Response(null, { status: 200 }), 'failed'],
    [json('{', 429), 'rate-limited'],
    [json('[]', 413), 'too-large'],
    [json('{"error":"<b>"}', 500), 'failed'],
    [json('{"error":7}', 500), 'failed'],
    [new Response(new ReadableStream({ start(controller) { controller.error(new Error('cut')); } }), { status: 500, headers: { 'content-type': 'application/json' } }), 'failed'],
  ];
  for (const [response, code] of cases) assert.deepEqual(await turnOf(() => response), [{ type: 'error', code }], `HTTP ${response.status}`);
});

test('events of the wrong shape are skipped, and a malformed history never replaces the conversation', async () => {
  const done = { type: 'done', provider: 'fixture', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end' };
  const odd = [
    { type: 'text', text: 7 }, { type: 'dashboard', view: 'x' }, { type: 'error', code: 'Not A Code' }, { type: 'done', provider: 'fixture', model: '' },
    { type: 'approval-request', callId: 'c' }, { type: 'approval-decision', callId: 'c', approved: 'yes' },
  ];
  assert.deepEqual(await turnOf(() => chunked([...odd, { ...done, history: 'none' }].map(line).join(''))), [done]);
});

test('config drops malformed providers, models and limits, and refuses another protocol', async () => {
  const cfg = config({
    providers: ['x', { id: '' }, { id: 'a', models: 'none' }, { id: 'b', models: [null, { id: 'm', efforts: ['low', 'extreme'] }], efforts: ['high', 7], defaultEffort: 'high', defaultModel: 'gone' }],
    limits: { maxPromptChars: 10, maxMessages: -1, maxTurns: '3' },
  });
  const loaded = await setup(() => chunked(''), cfg).transport.config!(signal());
  assert.deepEqual(loaded.providers, [
    { id: 'a', label: 'a', models: [], dataLeavesHost: true },
    { id: 'b', label: 'b', models: [{ id: 'm', label: 'm', efforts: ['low'] }], efforts: ['high'], defaultEffort: 'high', dataLeavesHost: true },
  ]);
  assert.deepEqual(loaded.limits, { maxPromptChars: 10 });
  assert.deepEqual((await setup(() => chunked(''), config({ providers: null })).transport.config!(signal())).providers, []);

  for (const body of ['{', '{"protocol":"other/1"}']) {
    const transport = serverTransport({ url: BASE, fetch: (async () => new Response(body)) as typeof fetch, catalog: liveDashboardCatalog });
    await assert.rejects(transport.config!(signal()), (error: unknown) => error instanceof LiveTransportError && error.code === 'failed');
    assert.deepEqual(await collect(transport.send(request(), signal())), [{ type: 'error', code: 'failed' }], 'nothing else is asked of it');
  }
});

test('a connection that fails, breaks off or is stopped says which; the page fetch is the default', async t => {
  const own = globalThis.fetch;
  t.after(() => { globalThis.fetch = own; });
  globalThis.fetch = (async () => { throw new TypeError('offline'); }) as typeof fetch;
  const transport = serverTransport({ url: BASE, catalog: liveDashboardCatalog });
  assert.deepEqual(await collect(transport.send(request(), signal())), [{ type: 'error', code: 'network' }]);
  assert.deepEqual(await collect(transport.send(request(), AbortSignal.abort())), [{ type: 'error', code: 'aborted' }]);
  const cut = () => new Response(new ReadableStream({ start(controller) { controller.error(new Error('reset')); } }));
  assert.deepEqual(await turnOf(cut), [{ type: 'error', code: 'network' }]);

  const controller = new AbortController();
  const seen: LiveWireEvent[] = [];
  const lines = [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }].map(line).join('');
  for await (const event of setup(() => chunked(lines, 4096)).transport.send(request(), controller.signal)) { seen.push(event); controller.abort(); }
  assert.deepEqual(seen, [{ type: 'text', text: 'a' }, { type: 'error', code: 'aborted' }]);
});

test('effort and view context reach the server', async () => {
  const { transport, captured } = setup(() => chunked(''));
  await collect(transport.send(request({ effort: 'high', viewContext: '{}' }), signal()));
  const body = bodyOf(captured.at(-1));
  assert.deepEqual([body['effort'], body['viewContext']], ['high', '{}']);
});

test('an approval is given only by a host that says exactly true, and a stop or a lost answer never blocks the stream', async () => {
  const ask = { type: 'approval-request', turnId: 'turn-1', callId: 'c', name: 'wipe', args: 'none' };
  const done = { type: 'done', provider: 'fixture', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end' };
  const run = async (approveTool: Parameters<typeof serverTransport>[0]['approveTool'], controller = new AbortController(), answer: () => Response = () => new Response('ok')) => {
    const posted: unknown[] = [];
    let finishStream!: () => void;
    const waited = new Promise<void>(resolve => { finishStream = resolve; });
    const send = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith('/config')) return Response.json(config());
      if (String(url).endsWith('/chat')) {
        const stream = new ReadableStream<Uint8Array>({
          async start(c) {
            c.enqueue(encoder.encode(line(ask)));
            await waited;
            try {
              c.enqueue(encoder.encode(line(done)));
              c.close();
            } catch {
              // Stream already cancelled by client abort.
            }
          },
          cancel() {
            finishStream();
          },
        });
        return new Response(stream, { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
      }
      posted.push((JSON.parse(String(init?.body)) as { approved: unknown }).approved);
      try {
        return answer();
      } finally {
        finishStream();
      }
    }) as typeof fetch;
    const events = await collect(serverTransport({ url: BASE, fetch: send, catalog: liveDashboardCatalog, approveTool }).send(request(), controller.signal));
    return { posted, last: events.at(-1) };
  };
  let args: unknown;
  assert.deepEqual(await run(async r => { args = r.args; return true; }), { posted: [true], last: done });
  assert.equal(args, 'none', 'the arguments are shown as the server sent them');
  assert.deepEqual((await run(async () => { throw new Error('closed'); })).posted, [false]);
  assert.deepEqual(await run(async () => true, undefined, () => { throw new TypeError('offline'); }), { posted: [true], last: done });
  const controller = new AbortController();
  assert.deepEqual(await run(async () => { controller.abort(); return true; }, controller), { posted: [], last: { type: 'error', code: 'aborted' } });
});

test('editing a streamed request cannot change the call or arguments shown for approval', async () => {
  const ask = { type: 'approval-request', turnId: 'turn-1', callId: 'c', name: 'report', args: [{ month: 'Jan' }] };
  const shown: unknown[] = [];
  const posted: unknown[] = [];
  const transport = serverTransport({
    url: BASE,
    fetch: async (url, init) => {
      if (String(url).endsWith('/config')) return Response.json(config());
      if (String(url).endsWith('/chat')) return chunked(line(ask) + line({ type: 'error', code: 'aborted' }));
      posted.push(JSON.parse(String(init?.body)));
      return Response.json({});
    },
    approveTool: req => { shown.push(req); return true; },
  });
  for await (const event of transport.send(request(), signal())) {
    if (event.type !== 'approval-request') continue;
    event.callId = 'other';
    (event.args as { month: string }[])[0]!.month = 'Feb';
  }
  assert.deepEqual(shown, [{ turnId: 'turn-1', callId: 'c', name: 'report', args: [{ month: 'Jan' }] }]);
  assert.deepEqual(posted, [{ turnId: 'turn-1', callId: 'c', approved: true }]);
});

test('server-side approval timeout aborts pending approveTool immediately without blocking the stream', async () => {
  const ask = { type: 'approval-request', turnId: 'turn-1', callId: 'c1', name: 'wipe', args: { table: 'orders' } };
  const decided = { type: 'approval-decision', callId: 'c1', approved: false };
  const done = { type: 'done', provider: 'fixture', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end' };
  let approvalSignal: AbortSignal | undefined;
  let posted = 0;
  let emitTimeout!: () => void;
  const timedOut = new Promise<void>(resolve => { emitTimeout = resolve; });
  const send = (async (url: string | URL | Request) => {
    if (String(url).endsWith('/config')) return Response.json(config());
    if (String(url).endsWith('/approval-decision')) {
      posted += 1;
      return new Response(null, { status: 204 });
    }
    const stream = new ReadableStream<Uint8Array>({
      async start(c) {
        c.enqueue(encoder.encode(line(ask)));
        await timedOut;
        c.enqueue(encoder.encode(line(decided) + line(done)));
        c.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
  }) as typeof fetch;
  const transport = serverTransport({
    url: BASE,
    fetch: send,
    catalog: liveDashboardCatalog,
    approveTool: (_req, sig) => {
      approvalSignal = sig;
      emitTimeout();
      // Never resolves on its own; only the server's decision/done abort should settle it.
      return new Promise<boolean>(() => undefined);
    },
  });
  const events = await collect(transport.send(request(), signal()));
  assert.equal(approvalSignal?.aborted, true, 'pending approval signal aborted when server decided');
  assert.equal(posted, 0, 'no stale POST /approval-decision after server timeout');
  assert.deepEqual(events.map(e => e.type), ['approval-request', 'approval-decision', 'done']);
});

test('parallel approval-request events dispatch concurrently without starving the second tool', async () => {
  const ask1 = { type: 'approval-request', turnId: 'turn-1', callId: 'c1', name: 'first', args: {} };
  const ask2 = { type: 'approval-request', turnId: 'turn-1', callId: 'c2', name: 'second', args: {} };
  const done = { type: 'done', provider: 'fixture', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end' };
  const resolvers = new Map<string, (approved: boolean) => void>();
  const posted: Array<{ turnId: string; callId: string; approved: boolean }> = [];
  let finishStream!: () => void;
  const allPosted = new Promise<void>(resolve => { finishStream = resolve; });
  const send = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith('/config')) return Response.json(config());
    if (String(url).endsWith('/approval-decision')) {
      const body = JSON.parse(String(init?.body)) as { turnId: string; callId: string; approved: boolean };
      posted.push(body);
      // Only unblock c1 after c2's POST /approval-decision has actually arrived, proving c1 did not block c2.
      if (body.callId === 'c2') resolvers.get('c1')?.(false);
      if (posted.length === 2) finishStream();
      return new Response(null, { status: 204 });
    }
    const stream = new ReadableStream<Uint8Array>({
      async start(c) {
        c.enqueue(encoder.encode(line(ask1) + line(ask2)));
        await allPosted;
        c.enqueue(encoder.encode(line({ type: 'approval-decision', callId: 'c2', approved: true }) + line({ type: 'approval-decision', callId: 'c1', approved: false }) + line(done)));
        c.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
  }) as typeof fetch;
  const seen: string[] = [];
  const transport = serverTransport({
    url: BASE,
    fetch: send,
    catalog: liveDashboardCatalog,
    approveTool: req => {
      seen.push(req.callId);
      return new Promise<boolean>(resolve => {
        resolvers.set(req.callId, resolve);
        if (resolvers.size === 2) {
          // Resolve second while first stays pending; first is only resolved after second posts.
          resolvers.get('c2')!(true);
        }
      });
    },
  });
  const events = await collect(transport.send(request(), signal()));
  assert.deepEqual(seen, ['c1', 'c2']);
  assert.deepEqual(posted, [
    { turnId: 'turn-1', callId: 'c2', approved: true },
    { turnId: 'turn-1', callId: 'c1', approved: false },
  ]);
  assert.equal(events.at(-1)?.type, 'done');
});

test('unexpected stream close aborts pending approval handlers', async () => {
  const ask = { type: 'approval-request', turnId: 'turn-1', callId: 'c1', name: 'wipe', args: {} };
  let approvalSignal: AbortSignal | undefined;
  const send = (async (url: string | URL | Request) => {
    if (String(url).endsWith('/config')) return Response.json(config());
    return chunked(line(ask), 4096);
  }) as typeof fetch;
  const transport = serverTransport({
    url: BASE,
    fetch: send,
    catalog: liveDashboardCatalog,
    approveTool: (_req, sig) => {
      approvalSignal = sig;
      return new Promise<boolean>(() => undefined);
    },
  });
  const events = await collect(transport.send(request(), signal()));
  assert.equal(approvalSignal?.aborted, true);
  assert.deepEqual(events.at(-1), { type: 'error', code: 'network' });
});

test('client validation: without a catalog the model is told, and a catalog that fails to load is tried again', async () => {
  const candidate = { type: 'dashboard-candidate', turnId: 'turn-1', callId: 'c', title: 'T', board: goodBoard, revision: -1 };
  const failed = line({ type: 'error', code: 'failed' });
  const turn = (answered: (count: number) => Promise<void>) => waiting(answered, line(candidate), failed);
  const missing = setup(turn, config({ dashboardValidation: 'client' }), (async () => undefined) as unknown as LiveCatalogSource);
  await collect(missing.transport.send(request(), signal()));
  const verdict = bodyOf(missing.captured.find(entry => entry.url.endsWith('/dashboard-result')));
  assert.equal(verdict['ok'], false);
  assert.match(String(verdict['repairMessage']), /no catalog/u);

  let loads = 0;
  // The server gives up on the board of the first turn, which gets no verdict.
  let turns = 0;
  const flaky = setup(answered => ((turns += 1) === 1 ? chunked(line(candidate) + failed, 4096) : turn(answered)), config({ dashboardValidation: 'client' }), (async () => {
    loads += 1;
    if (loads <= 2) throw new Error('chunk failed');
    return liveDashboardCatalog;
  }) as LiveCatalogSource);
  const events = [await collect(flaky.transport.send(request(), signal())), await collect(flaky.transport.send(request(), signal()))];
  assert.deepEqual(events.map(list => list.some(event => event.type === 'dashboard')), [false, true]);
});

test('client validation: a check that never ends holds back neither the reply nor its end', async () => {
  const { transport, captured } = setup(() => chunked(fixture('client-dashboard-timeout.ndjson'), 64), config({ dashboardValidation: 'client' }), () => new Promise(() => undefined));
  const events = await collect(transport.send(request(), signal()));
  assert.deepEqual(events.map(event => event.type), ['start', 'tool', 'status', 'tool', 'text', 'done']);
  assert.equal(captured.some(entry => entry.url.endsWith('/dashboard-result')), false);
});

test('client validation: a board is shown when the server took it, not after a refused or expired verdict', async () => {
  const candidate = (id: string, title = id) => line({ type: 'dashboard-candidate', turnId: 'turn-1', callId: id, title, board: goodBoard, revision: 1 });
  const closed = (id: string, state: string) => line({ type: 'tool', id, name: 'render_dashboard', state, input: {} });
  const end = line({ type: 'done', provider: 'fixture', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end' });
  /** Runs a turn whose verdicts get `answer`; the stream goes on after `parts[n]` once n verdicts are posted. */
  const shown = async (answer: () => Promise<Response>, ...parts: string[]): Promise<string[]> => {
    let posted = 0;
    let go = (): void => undefined;
    const answered = async (count: number): Promise<void> => { while (posted < count) await new Promise<void>(resolve => { go = resolve; }); };
    const transport = serverTransport({ url: BASE, catalog: liveDashboardCatalog, fetch: (async (url: string | URL | Request) => {
      if (String(url).endsWith('/config')) return Response.json(config({ dashboardValidation: 'client' }));
      if (String(url).endsWith('/chat')) return waiting(answered, ...parts);
      posted += 1;
      setTimeout(go, 5);
      return answer();
    }) as typeof fetch });
    return (await collect(transport.send(request(), signal()))).map(event => (event.type === 'dashboard' ? event.title : event.type === 'tool' ? event.state : event.type));
  };
  const answer = (status: number) => async () => new Response(null, { status });
  const never = () => new Promise<Response>(() => undefined);
  assert.deepEqual(await shown(answer(204), candidate('A'), closed('A', 'done') + end), ['A', 'done', 'done'], 'taken');
  assert.deepEqual(await shown(answer(404), candidate('A'), closed('A', 'error') + end), ['error', 'done'], 'expired');
  assert.deepEqual(await shown(never, candidate('A'), closed('A', 'done') + end), ['A', 'done', 'done'], 'the answer is still on the way');
  assert.deepEqual(await shown(never, candidate('A'), closed('A', 'error') + end), ['error', 'done'], 'expired while the answer is on the way');
  assert.deepEqual(await shown(async () => { throw new TypeError('lost'); }, candidate('A'), closed('A', 'done') + end), ['A', 'done', 'done'], 'the answer was lost');
  assert.deepEqual(await shown(never, candidate('A'), end), ['done'], 'an open board ends with the turn');
  assert.deepEqual(await shown(never, candidate('A') + candidate('B'), '', closed('B', 'done') + closed('A', 'done') + end), ['done', 'A', 'B', 'done', 'done'], 'boards keep the order the server sent them in');
});

test('client validation: non-render_dashboard host tool done does not assume acceptance before POST /dashboard-result answers', async () => {
  const candidate = (id: string, title: string, revision: number) =>
    line({ type: 'dashboard-candidate', turnId: 'turn-1', callId: id, title, board: goodBoard, revision });
  const hostClosed = (id: string, state: 'done' | 'error') =>
    line({ type: 'tool', id, name: 'simulate', state, input: {} });
  const end = line({ type: 'done', provider: 'fixture', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end' });

  // Case 1: Host tool candidate times out on server -> server emits tool(done) -> client POST gets 404.
  // Board MUST NOT be shown, and a second accepted candidate in the same turn MUST still render cleanly.
  const verdictResponders: Array<(status: number) => void> = [];
  let emitStreamPart2!: () => void;
  const part2Ready = new Promise<void>(resolve => { emitStreamPart2 = resolve; });
  let emitStreamEnd!: () => void;
  const endReady = new Promise<void>(resolve => { emitStreamEnd = resolve; });

  const transport1 = serverTransport({
    url: BASE,
    catalog: liveDashboardCatalog,
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.endsWith('/config')) return Response.json(config({ dashboardValidation: 'client' }));
      if (href.endsWith('/dashboard-result')) {
        const body = JSON.parse(String(init?.body)) as { callId: string };
        return new Promise<Response>(resolve => {
          verdictResponders.push(status => resolve(new Response(null, { status })));
          if (body.callId === 'sim-1') {
            // Delay the 404 until AFTER tool(done) has already been read by the transport.
            setTimeout(() => {
              verdictResponders[0]!(404);
              emitStreamPart2();
            }, 15);
          } else if (body.callId === 'sim-2') {
            setTimeout(() => {
              verdictResponders[1]!(204);
              setTimeout(() => emitStreamEnd(), 10);
            }, 15);
          }
        });
      }
      return new Response(new ReadableStream<Uint8Array>({
        async start(c) {
          c.enqueue(encoder.encode(
            line({ type: 'start', conversationId: 'conv-host-01', turnId: 'turn-1' }) +
            line({ type: 'tool', id: 'sim-1', name: 'simulate', state: 'running', input: {} }) +
            candidate('sim-1', 'TimedOutAuto', 1) +
            hostClosed('sim-1', 'done'),
          ));
          await part2Ready;
          c.enqueue(encoder.encode(
            line({ type: 'tool', id: 'sim-2', name: 'simulate', state: 'running', input: {} }) +
            candidate('sim-2', 'AcceptedAuto', 1) +
            hostClosed('sim-2', 'done'),
          ));
          await endReady;
          c.enqueue(encoder.encode(end));
          c.close();
        },
      }), { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
    }) as typeof fetch,
  });

  const events1 = await collect(transport1.send(request(), signal()));
  const shownTitles = events1.filter((e): e is Extract<LiveWireEvent, { type: 'dashboard' }> => e.type === 'dashboard').map(e => e.title);
  assert.deepEqual(shownTitles, ['AcceptedAuto']);

  // Case 2: Host tool closes with error while POST /dashboard-result is hanging -> settled as not shown.
  const transport2 = serverTransport({
    url: BASE,
    catalog: liveDashboardCatalog,
    fetch: (async (url: string | URL | Request) => {
      const href = String(url);
      if (href.endsWith('/config')) return Response.json(config({ dashboardValidation: 'client' }));
      if (href.endsWith('/dashboard-result')) return new Promise<Response>(() => undefined);
      return chunked(
        line({ type: 'start', conversationId: 'conv-host-02', turnId: 'turn-1' }) +
        line({ type: 'tool', id: 'sim-err', name: 'simulate', state: 'running', input: {} }) +
        candidate('sim-err', 'ErroredAuto', 1) +
        hostClosed('sim-err', 'error') +
        end,
        4096,
      );
    }) as typeof fetch,
  });
  const events2 = await collect(transport2.send(request(), signal()));
  assert.equal(events2.some(e => e.type === 'dashboard'), false);
});

test('a stop while the catalog loads posts no verdict, and an approval without a turn is not answered', async () => {
  const controller = new AbortController();
  const candidate = line({ type: 'dashboard-candidate', turnId: 'turn-0001-fixture', callId: 'call-1', title: 'Weather', board: goodBoard, revision: 1 });
  const { transport, captured } = setup(() => chunked(candidate, 4096), config({ dashboardValidation: 'client' }), async () => { controller.abort(); return liveDashboardCatalog; });
  const events = await collect(transport.send(request(), controller.signal));
  assert.equal(events.some(event => event.type === 'dashboard'), false);
  assert.equal(captured.some(entry => entry.url.endsWith('/dashboard-result')), false);
  const lost = setup(() => chunked(line({ type: 'approval-request', turnId: '', callId: 'c', name: 'wipe', args: {} }), 4096));
  await collect(lost.transport.send(request(), signal()));
  assert.equal(lost.captured.some(entry => entry.url.endsWith('/approval-decision')), false);

  // Aborting while candidate() awaits loadValidation() returns early without posting a verdict.
  let resolveCatalog!: (cat: typeof liveDashboardCatalog) => void;
  const deferredCatalog = new Promise<typeof liveDashboardCatalog>(resolve => { resolveCatalog = resolve; });
  const ac2 = new AbortController();
  let chatRequested = false, verdicts = 0;
  const deferredSend = (async (url: string | URL | Request) => {
    if (String(url).endsWith('/config')) return Response.json(config({ dashboardValidation: 'client' }));
    if (String(url).endsWith('/chat')) {
      chatRequested = true;
      setTimeout(() => { ac2.abort(); resolveCatalog(liveDashboardCatalog); }, 10);
      return chunked(candidate, 4096);
    }
    if (String(url).endsWith('/dashboard-result')) verdicts += 1;
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  const deferredTransport = serverTransport({ url: BASE, fetch: deferredSend, catalog: () => deferredCatalog });
  const deferredEvents = await collect(deferredTransport.send(request(), ac2.signal));
  assert.deepEqual([chatRequested, verdicts], [true, 0]);
  assert.equal(deferredEvents.some(event => event.type === 'dashboard'), false);
});

test('an approval request without a turn is answered for the turn that start named, and a malformed tool step is skipped', async () => {
  const stream = [
    { type: 'start', conversationId: 'conversation-1', turnId: 'turn-0001-fixture' },
    { type: 'tool', id: 'c', state: 'running' }, { type: 'tool', id: 'c', name: 'wipe', state: 'later' },
    { type: 'approval-request', callId: 'c', name: 'wipe', args: {} },
  ].map(line).join('');
  const { transport, captured } = setup(() => chunked(stream, 4096));
  const events = await collect(transport.send(request(), signal()));
  assert.equal(events.some(event => event.type === 'tool'), false);
  assert.equal(bodyOf(captured.find(entry => entry.url.endsWith('/approval-decision')))['turnId'], 'turn-0001-fixture');
});

test('a done line without what a turn report needs is skipped, so the turn is not a success', async () => {
  const done = { type: 'done', provider: 'fixture', model: 'model-a', usage: { input: 1, output: 1 }, usageSource: 'browser', stopReason: 'end' };
  assert.deepEqual(await turnOf(() => chunked(line(done))), [done]);
  const patches = [{ usageSource: undefined }, { usageSource: 'guess' }, { stopReason: undefined }, { stopReason: '' }, { usage: {} }, { usage: { input: '1', output: 1 } }, { usage: { input: 1, output: -1 } }, { usage: { input: 1, output: 1, cacheRead: 'x' } }];
  for (const patch of patches) assert.deepEqual(await turnOf(() => chunked(line({ ...done, ...patch }))), [{ type: 'error', code: 'network' }], JSON.stringify(patch));
});

test('HTTP 403 {"error":"forbidden"} reports forbidden on /config and /chat while unreadable 403 keeps unauthorized', async () => {
  // /config returning 403 {"error":"forbidden"} rejects config() with forbidden and stops send() before /chat.
  const configCalls: string[] = [];
  const forbiddenConfig = serverTransport({
    url: BASE,
    fetch: (async (input: string | URL | Request) => {
      configCalls.push(String(input));
      return Response.json({ error: 'forbidden' }, { status: 403 });
    }) as typeof fetch,
  });
  await assert.rejects(
    forbiddenConfig.config!(signal()),
    (error: unknown) => error instanceof LiveTransportError && error.code === 'forbidden' && error.status === 403,
  );
  assert.deepEqual(await collect(forbiddenConfig.send(request(), signal())), [{ type: 'error', code: 'forbidden' }]);
  assert.equal(configCalls.some(url => url.endsWith('/chat')), false, 'must not call /chat after /config 403 forbidden');

  // /chat returning 403 {"error":"forbidden"} yields forbidden.
  assert.deepEqual(await turnOf(() => Response.json({ error: 'forbidden' }, { status: 403 })), [{ type: 'error', code: 'forbidden' }]);

  // 403 without a readable {"error":"forbidden"} JSON body keeps unauthorized on both /config and /chat.
  const nonForbidden403s: Array<() => Response> = [
    () => new Response(null, { status: 403 }),
    () => new Response('<html>Denied</html>', { status: 403, headers: { 'content-type': 'text/html' } }),
    () => new Response('{not-json', { status: 403, headers: { 'content-type': 'application/json' } }),
    () => Response.json({ error: 'unauthorized' }, { status: 403 }),
    () => Response.json({ error: 'other' }, { status: 403 }),
    () => new Response(`{"error":"forbidden","pad":"${'x'.repeat(70_000)}"}`, { status: 403, headers: { 'content-type': 'application/json' } }),
  ];
  for (const make of nonForbidden403s) {
    assert.deepEqual(await turnOf(make), [{ type: 'error', code: 'unauthorized' }]);
    const transport = serverTransport({ url: BASE, fetch: (async () => make()) as typeof fetch });
    await assert.rejects(
      transport.config!(signal()),
      (error: unknown) => error instanceof LiveTransportError && error.code === 'unauthorized' && error.status === 403,
    );
  }
});
