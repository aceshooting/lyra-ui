import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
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

function setup(chat: () => Response, cfg: Record<string, unknown> | number = config(), catalog: LiveCatalogSource = liveDashboardCatalog) {
  const captured: Captured[] = [];
  const spy = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    captured.push({ url: href, init: init ?? {} });
    if (href === `${BASE}/config`) return typeof cfg === 'number' ? new Response(null, { status: cfg }) : Response.json(cfg);
    if (href === `${BASE}/chat`) return chat();
    if (href === `${BASE}/dashboard-result`) return new Response(null, { status: 204 });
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
  ].join('');
  let loads = 0;
  const { transport, captured } = setup(() => chunked(body, 64), config({ dashboardValidation: 'client' }), async () => {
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

test('config keeps provider and model defaults, model tags and maxContextBytes; an empty provider list is kept', async () => {
  const { transport } = setup(() => chunked(''), config({
    providers: [{ id: 'p', label: 'P', models: [{ id: 'm1', label: 'M1', tags: ['fast', 'Bad Tag', 3] }, { id: 'm2', label: 'M2' }], efforts: ['low'], defaultModel: 'm2', defaultEffort: 'low', dataLeavesHost: true }],
    limits: { maxContextBytes: 8192 },
  }));
  const loaded = await transport.config!(new AbortController().signal);
  assert.deepEqual(loaded.providers[0], {
    id: 'p', label: 'P', models: [{ id: 'm1', label: 'M1', tags: ['fast'] }, { id: 'm2', label: 'M2' }], efforts: ['low'], defaultModel: 'm2', defaultEffort: 'low', dataLeavesHost: true,
  });
  assert.equal(loaded.limits?.maxContextBytes, 8192);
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
  ].join('');
  const { transport, captured } = setup(() => chunked(body, 64), config({ dashboardValidation: 'client' }));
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
    catalog: liveDashboardCatalog,
    fetch: (async (input: string | URL | Request) => {
      const target = String(input);
      if (target.endsWith('/config')) return Response.json(config({ dashboardValidation: 'client' }));
      if (target.endsWith('/dashboard-result')) {
        controller.abort();
        throw new DOMException('aborted', 'AbortError');
      }
      return chunked(body, 64);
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
