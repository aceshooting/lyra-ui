import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { afterMs, settled, sleep, unanswered } from '../test/fake-connector.js';
import { callsStream, PRIVATE_REASONING, textStream } from '../test/browser/openai-responses.js';
import { browserTransport, type BrowserTransportOptions } from './browser-transport.js';
import type { ConversationStore, HistoryRecord } from './history.js';
import { httpConversationStore } from './history.js';
import { createKeyStorage, type LiveKeyStorage } from './key-storage.js';
import { defineTool, remoteTool, type LiveTool } from './tools.js';
import type { LiveCatalogSource, LiveSendRequest } from './transports.js';
import type { LiveWireEvent } from './types.js';

const KEY = 'sk-browser-secret-1234';
const OPENAI = 'https://api.openai.com/v1';
const HOST = 'https://host.example/api';

const stat = { id: 's1', type: 'stat', props: { label: 'Paris', value: 8 } };
const board = { id: 'board', type: 'board', children: [
  { id: 'kpis', type: 'metric-row', children: [stat, { id: 's2', type: 'stat', props: { label: 'Lux', value: 4 } }] },
  { id: 'p1', type: 'panel', props: { label: 'Highs', span: 'full' }, children: [
    { id: 'c1', type: 'series-chart', props: { label: 'Daily high', type: 'line', labels: ['Mon', 'Tue'], datasets: [{ label: 'Paris', data: [9, 8] }] } },
  ] },
] };

const chunk = (body: unknown): string => `data: ${JSON.stringify(body)}\n\n`;
const delta = (d: unknown, finish: string | null = null) => chunk({ choices: [{ index: 0, delta: d, finish_reason: finish }] });
const usage = chunk({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } });

function toolRound(): string {
  const call = (index: number, id: string, name: string, args: unknown) => delta({ tool_calls: [{ index, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
  return call(0, 'call_1', 'lookup', { city: 'Paris' }) + call(1, 'call_2', 'render_dashboard', { title: 'Weather', board }) + delta({}, 'tool_calls') + usage + 'data: [DONE]\n\n';
}
const textRound = (text: string) => delta({ content: text }) + delta({}, 'stop') + usage + 'data: [DONE]\n\n';
const sse = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });

interface Captured { url: string; init: RequestInit }

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: key => map.get(key) ?? null,
    key: index => [...map.keys()][index] ?? null,
    removeItem: key => void map.delete(key),
    setItem: (key, value) => void map.set(key, value),
  };
}

function keyStore(): LiveKeyStorage {
  return createKeyStorage({ session: memoryStorage(), local: memoryStorage() });
}

function setup(rounds: string[], opts: { history?: ConversationStore; historyStatus?: number; catalog?: LiveCatalogSource } = {}) {
  const captured: Captured[] = [];
  let modelCalls = 0;
  const spy = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    captured.push({ url: href, init: init ?? {} });
    if (href === `${OPENAI}/chat/completions`) return sse(rounds[modelCalls++] ?? '');
    if (href === `${OPENAI}/models`) return Response.json({ data: [{ id: 'model-a' }] });
    if (href === `${HOST}/tools`) return Response.json({ output: { city: 'Paris', temperature: 9 } });
    if (href === `${HOST}/history`) return new Response(null, { status: opts.historyStatus ?? 204 });
    return new Response(null, { status: 404 });
  }) as typeof fetch;
  const keys = keyStore();
  const lookup = remoteTool({
    name: 'lookup',
    description: 'Weather for a city.',
    inputSchema: { type: 'object', properties: { city: { type: 'string', maxLength: 80 } }, required: ['city'], additionalProperties: false },
    url: `${HOST}/tools`,
    fetch: spy,
  });
  const transport = browserTransport({
    presets: ['openai', 'ollama'],
    openai: { api: 'chat-completions' },
    keys,
    catalog: opts.catalog ?? liveDashboardCatalog,
    tools: [lookup],
    history: opts.history ?? httpConversationStore(HOST, { fetch: spy }),
    fetch: spy,
    price: (_provider, _model, u) => (u.input + u.output) / 1000,
  });
  return { transport, keys, captured };
}

const request = (extra: Partial<LiveSendRequest> = {}): LiveSendRequest => ({
  prompt: 'Weather in Paris?', history: [], provider: 'openai', model: 'model-a', conversationId: 'conversation-1', ...extra,
});

async function collect(events: AsyncIterable<LiveWireEvent>): Promise<LiveWireEvent[]> {
  const out: LiveWireEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}

function headerEntries(init: RequestInit): [string, string][] {
  return [...new Headers(init.headers).entries()];
}

test('a browser conversation can move from Chat Completions to Responses and back without forwarding private reasoning', async () => {
  const { transport: chat, keys, captured } = setup([textRound('Earlier answer.'), textRound('Last answer.')]);
  keys.set('openai', KEY, false);
  const signal = new AbortController().signal;
  const first = (await collect(chat.send(request(), signal))).at(-1);
  assert.ok(first?.type === 'done' && first.history);

  const rounds = [callsStream([{ name: 'lookup', id: 'call_weather', args: {} }], true), textStream('Sunny today.')];
  const sent: Captured[] = [];
  const lookup = defineTool({ name: 'lookup', description: 'Today’s weather', inputSchema: { type: 'object', properties: {} }, run: async () => 'sunshine' });
  const responses = browserTransport({
    presets: ['openai'], keys, catalog: liveDashboardCatalog, tools: [lookup],
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({ url: String(url), init: init ?? {} });
      return sse(rounds.shift() ?? '');
    }) as typeof fetch,
  });
  const second = (await collect(responses.send(request({ prompt: 'And today?', history: first.history }), signal))).at(-1);
  assert.ok(second?.type === 'done' && second.history);
  assert.deepEqual(sent.map(entry => entry.url), [`${OPENAI}/responses`, `${OPENAI}/responses`]);
  assert.match(String(sent[0]!.init.body), /Earlier answer\./u);
  assert.ok(String(sent[1]!.init.body).includes(PRIVATE_REASONING));
  assert.deepEqual([second.usage.input, second.usage.output], [10, 14]);

  const last = (await collect(chat.send(request({ prompt: 'Summarize', history: second.history }), signal))).at(-1);
  assert.equal(last?.type, 'done');
  const completions = captured.filter(entry => entry.url === `${OPENAI}/chat/completions`);
  assert.equal(completions.length, 2);
  const body = String(completions[1]!.init.body);
  assert.match(body, /Sunny today\./u);
  assert.match(body, /sunshine/u);
  assert.ok(!body.includes(PRIVATE_REASONING));
});

test('a catalog given as a function loads with the first turn, once, and a failed load ends only that turn', async () => {
  let loads = 0;
  const { transport, keys, captured } = setup([toolRound(), textRound('Done.'), textRound('Again.')], {
    catalog: async () => {
      loads += 1;
      if (loads === 1) throw new TypeError('offline');
      return liveDashboardCatalog;
    },
  });
  keys.set('openai', KEY, false);
  await transport.config?.(new AbortController().signal);
  assert.equal(loads, 0);
  const send = async () => (await collect(transport.send(request(), new AbortController().signal))).map(event => event.type);
  assert.deepEqual(await collect(transport.send(request(), new AbortController().signal)), [{ type: 'error', code: 'failed' }]);
  assert.equal(captured.some(entry => entry.url.endsWith('/chat/completions')), false);
  assert.ok((await send()).includes('dashboard'));
  assert.equal((await send()).at(-1), 'done');
  assert.equal(loads, 2);
});

test('the key reaches only the provider; remote tool and history requests carry no key or authorization', async () => {
  const { transport, keys, captured } = setup([toolRound(), textRound('Done.')]);
  keys.set('openai', KEY, false);
  const events = await collect(transport.send(request(), new AbortController().signal));
  const types = events.map(event => event.type);
  assert.ok(types.includes('dashboard'), types.join());
  assert.equal(types.at(-1), 'done');
  const dashboard = events.find(event => event.type === 'dashboard') as Extract<LiveWireEvent, { type: 'dashboard' }>;
  assert.equal(dashboard.title, 'Weather');
  const done = events.at(-1) as Extract<LiveWireEvent, { type: 'done' }>;
  assert.equal(done.usageSource, 'browser');
  assert.equal(done.costUsd, 0.03);

  const withKey = captured.filter(entry => JSON.stringify([entry.url, headerEntries(entry.init), String(entry.init.body ?? '')]).includes(KEY));
  assert.ok(withKey.length >= 2);
  for (const entry of withKey) assert.ok(entry.url.startsWith(`${OPENAI}/`), entry.url);
  const others = captured.filter(entry => !entry.url.startsWith(`${OPENAI}/`));
  assert.deepEqual(others.map(entry => entry.url).sort(), [`${HOST}/history`, `${HOST}/tools`]);
  for (const entry of others) {
    assert.ok(!headerEntries(entry.init).some(([name]) => name === 'authorization'), entry.url);
    assert.ok(!String(entry.init.body ?? '').includes(KEY), entry.url);
  }

  const historyPost = captured.find(entry => entry.url === `${HOST}/history`);
  const record = JSON.parse(String(historyPost?.init.body)) as HistoryRecord & { outcome?: string; costUsd?: number };
  assert.equal(record.mode, 'byok');
  assert.equal(record.usageSource, 'browser');
  assert.equal(record.prompt, 'Weather in Paris?');
  assert.equal(record.reply, 'Done.');
  assert.equal(record.dashboards.length, 1);
  assert.deepEqual(record.toolCalls.map(call => `${call.name}:${call.isError}`).sort(), ['lookup:false', 'render_dashboard:false']);
  assert.equal(record.outcome, 'ok');
  assert.ok(!JSON.stringify(record).toLowerCase().includes('authorization'));
});

test('a missing key for a hosted preset is provider-auth before any request', async () => {
  const { transport, captured } = setup([textRound('x')]);
  const events = await collect(transport.send(request(), new AbortController().signal));
  assert.deepEqual(events, [{ type: 'error', code: 'provider-auth' }]);
  assert.equal(captured.length, 0);
});

test('a provider not in the presets, or a missing model, is a request error', async () => {
  const { transport, keys } = setup([textRound('x')]);
  keys.set('mistral', KEY, false);
  assert.deepEqual(await collect(transport.send(request({ provider: 'mistral' }), new AbortController().signal)), [{ type: 'error', code: 'request' }]);
  keys.set('openai', KEY, false);
  assert.deepEqual(await collect(transport.send(request({ model: '' }), new AbortController().signal)), [{ type: 'error', code: 'request' }]);
});

test('a history append failure is a trailing status event and never fails the turn', async () => {
  const { transport, keys } = setup([textRound('Hi.')], { historyStatus: 500 });
  keys.set('openai', KEY, false);
  const events = await collect(transport.send(request(), new AbortController().signal));
  assert.deepEqual(events.slice(-2).map(event => event.type), ['done', 'status']);
  assert.deepEqual(events.at(-1), { type: 'status', tool: 'history-failed' });
});

test('a history conflict is a trailing history-conflict status', async () => {
  const { transport, keys } = setup([textRound('Hi.')], { historyStatus: 409 });
  keys.set('openai', KEY, false);
  const events = await collect(transport.send(request(), new AbortController().signal));
  assert.deepEqual(events.at(-1), { type: 'status', tool: 'history-conflict' });
});

test('a failed turn is recorded with its outcome and code, without a reply', async () => {
  const appended: HistoryRecord[] = [];
  const store = { append: async (r: HistoryRecord) => void appended.push(r) } as unknown as ConversationStore;
  const { transport, keys } = setup([delta({ content: 'partial' })], { history: store });
  keys.set('openai', KEY, false);
  const events = await collect(transport.send(request(), new AbortController().signal));
  assert.equal(events.at(-1)?.type, 'error');
  assert.equal(appended.length, 1);
  const record = appended[0] as HistoryRecord & { outcome?: string; errorCode?: string };
  assert.equal(record.outcome, 'error');
  assert.equal(record.errorCode, 'provider-stream');
  assert.equal(record.reply, '');
  assert.deepEqual(record.dashboards, []);
});

test('a self-hosted preset runs without a key and sends no authorization header', async () => {
  const captured: Captured[] = [];
  const spy = (async (url: string | URL | Request, init?: RequestInit) => {
    captured.push({ url: String(url), init: init ?? {} });
    return sse(textRound('Local.'));
  }) as typeof fetch;
  const transport = browserTransport({ presets: ['ollama'], keys: keyStore(), catalog: liveDashboardCatalog, fetch: spy });
  const events = await collect(transport.send(request({ provider: 'ollama' }), new AbortController().signal));
  assert.equal(events.at(-1)?.type, 'done');
  assert.equal(captured.length, 1);
  assert.ok(captured[0]?.url.startsWith('http://localhost:11434/v1/'));
  assert.ok(!headerEntries(captured[0]!.init).some(([name]) => name === 'authorization'));
});

test('config lists presets with key needs and data disclosure, and models only once a key exists', async () => {
  const { transport, keys } = setup([]);
  const before = await transport.config!(new AbortController().signal);
  assert.equal(before.protocol, 'lyra-live/1');
  assert.equal(before.stateful, false);
  const openai = before.providers.find(p => p.id === 'openai');
  const ollama = before.providers.find(p => p.id === 'ollama');
  assert.deepEqual([openai?.keyRequired, openai?.dataLeavesHost, openai?.models], [true, true, []]);
  assert.deepEqual([ollama?.keyRequired, ollama?.dataLeavesHost], [false, false]);
  keys.set('openai', KEY, false);
  const after = await transport.config!(new AbortController().signal);
  assert.deepEqual(after.providers.find(p => p.id === 'openai')?.models.map(m => m.id), ['model-a']);
  assert.ok(!JSON.stringify(after).includes(KEY));
});

test('config never probes a local preset unless it is selected (the first preset by default)', async () => {
  const urls: string[] = [];
  const spy = (async (url: string | URL | Request) => {
    const href = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    urls.push(href);
    return href.startsWith('http://localhost:11434/') ? Response.json({ data: [{ id: 'llama' }] }) : new Response(null, { status: 404 });
  }) as typeof fetch;
  const transport = browserTransport({ presets: ['anthropic', 'ollama'], keys: keyStore(), catalog: liveDashboardCatalog, fetch: spy });
  const cloud = await transport.config!(new AbortController().signal);
  assert.deepEqual(urls, []);
  assert.deepEqual(cloud.providers.find(p => p.id === 'ollama')?.models, []);
  const picked = await transport.config!(new AbortController().signal, 'ollama');
  assert.deepEqual(urls, ['http://localhost:11434/v1/models']);
  assert.deepEqual(picked.providers.find(p => p.id === 'ollama')?.models.map(m => m.id), ['llama']);
  const local = browserTransport({ presets: ['ollama'], keys: keyStore(), catalog: liveDashboardCatalog, fetch: spy });
  await local.config!(new AbortController().signal);
  assert.equal(urls.length, 2);
});

test('abort ends iteration with an aborted error and records nothing', async () => {
  const appended: HistoryRecord[] = [];
  const store = { append: async (r: HistoryRecord) => void appended.push(r) } as unknown as ConversationStore;
  const controller = new AbortController();
  const spy = (async (_url: string | URL | Request, init?: RequestInit) => {
    await new Promise<void>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }));
    return sse('');
  }) as typeof fetch;
  const keys = keyStore();
  keys.set('openai', KEY, false);
  const transport = browserTransport({ presets: ['openai'], keys, catalog: liveDashboardCatalog, history: store, fetch: spy });
  setTimeout(() => controller.abort(), 10);
  const events = await collect(transport.send(request(), controller.signal));
  assert.deepEqual(events, [{ type: 'error', code: 'aborted' }]);
  assert.equal(appended.length, 0);
});

/** A transport whose model calls `calls` in one round, then answers. */
function toolTurn(tools: LiveTool[], calls: { name: string; args: unknown }[], options: Partial<BrowserTransportOptions> = {}) {
  const rounds = [
    callsStream(calls.map((call, index) => ({ ...call, id: `call_${index}` }))),
    textStream('Done.'),
  ];
  let round = 0;
  const spy = (async () => sse(rounds[round++] ?? '')) as unknown as typeof fetch;
  const keys = keyStore();
  keys.set('openai', KEY, false);
  return browserTransport({ presets: ['openai'], keys, catalog: liveDashboardCatalog, tools, fetch: spy, ...options });
}
const finished = (events: LiveWireEvent[]) => events.flatMap(event => (event.type === 'tool' && event.state !== 'running' ? [event] : []));

test('a finished host tool step carries its result, matched to its own call', async () => {
  const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
  const lookup = defineTool({ name: 'lookup', description: 'Lookup', inputSchema: { type: 'object', properties: { city: { type: 'string' }, ms: { type: 'number' } } }, run: async input => {
    const { city, ms } = input as { city: string; ms: number };
    await wait(ms);
    return { city };
  } });
  const events = finished(await collect(toolTurn([lookup], [{ name: 'lookup', args: { city: 'Byblos', ms: 20 } }, { name: 'lookup', args: { city: 'Tyre', ms: 1 } }]).send(request(), new AbortController().signal)));
  assert.deepEqual(Object.fromEntries(events.map(event => [event.id, event.result])), { call_0: { city: 'Byblos' }, call_1: { city: 'Tyre' } });
});

test('a tool that rewrites its input in validate still reports its result', async () => {
  const lookup: LiveTool = { name: 'lookup', description: 'Lookup', inputSchema: { type: 'object' }, validate: () => ({ ok: true, value: { city: 'BYBLOS' } }), run: async input => input };
  const [event] = finished(await collect(toolTurn([lookup], [{ name: 'lookup', args: { city: 'byblos' } }]).send(request(), new AbortController().signal)));
  assert.deepEqual(event?.result, { city: 'BYBLOS' });
});

test('a tool that throws reports only a failure, and its error goes to onToolError', async () => {
  const down = new Error('connection refused');
  const broken = defineTool({ name: 'broken', description: 'Broken', inputSchema: { type: 'object', properties: {} }, run: async () => { throw down; } });
  const seen: unknown[] = [];
  const transport = toolTurn([broken], [{ name: 'broken', args: {} }], { onToolError: (error, tool) => { seen.push([tool, error]); throw new Error('ignored'); } });
  const [event] = finished(await collect(transport.send(request(), new AbortController().signal)));
  assert.deepEqual([event?.state, event?.summary], ['error', 'tool failed']);
  assert.deepEqual(seen, [['broken', down]]);
});

test('async onToolError and price rejections in browserTransport are ignored without unhandled rejections', async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown): void => { unhandled.push(reason); };
  process.on('unhandledRejection', onUnhandled);
  try {
    const broken = defineTool({ name: 'broken', description: 'Broken', inputSchema: { type: 'object', properties: {} }, run: async () => { throw new Error('boom'); } });
    const seen: string[] = [];
    const transport = toolTurn([broken], [{ name: 'broken', args: {} }], {
      onToolError: (async (_error: unknown, tool: string) => {
        seen.push(tool);
        throw new Error('async logger down');
      }) as unknown as NonNullable<BrowserTransportOptions['onToolError']>,
      price: (async () => {
        throw new Error('async price down');
      }) as unknown as NonNullable<BrowserTransportOptions['price']>,
    });
    const events = await collect(transport.send(request(), new AbortController().signal));
    assert.equal(events.at(-1)?.type, 'done');
    assert.deepEqual(seen, ['broken']);
    await settled();
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('a failed or oversized tool result and the built-in tools report no result', async () => {
  const tools = [
    defineTool({ name: 'large', description: 'Large', inputSchema: { type: 'object', properties: {} }, run: async () => 'x'.repeat(70_000) }),
    defineTool({ name: 'broken', description: 'Broken', inputSchema: { type: 'object', properties: {} }, run: async () => { throw new Error('down'); } }),
  ];
  const events = finished(await collect(toolTurn(tools, [{ name: 'large', args: {} }, { name: 'broken', args: {} }, { name: 'render_dashboard', args: { title: 'Weather', board } }]).send(request(), new AbortController().signal)));
  assert.deepEqual(events.map(event => [event.name, event.state, 'result' in event]).sort(), [['broken', 'error', false], ['large', 'done', false], ['render_dashboard', 'done', false]]);
});

test('config says why a provider lists no models, and a turn without a model repeats it', async () => {
  const keys = keyStore();
  keys.set('openai', KEY, false);
  let status = 401;
  const spy = (async () => (status === 200 ? Response.json({ data: [{ id: 'gpt-4o' }] }) : new Response(null, { status }))) as unknown as typeof fetch;
  const transport = browserTransport({ presets: ['openai'], keys, catalog: liveDashboardCatalog, fetch: spy });
  const refused = await transport.config!(new AbortController().signal);
  assert.deepEqual([refused.providers[0]?.models, refused.providers[0]?.modelsError], [[], 'provider-auth']);
  assert.deepEqual(await collect(transport.send(request({ model: '' }), new AbortController().signal)), [{ type: 'error', code: 'provider-auth' }]);
  status = 200;
  const listed = await transport.config!(new AbortController().signal);
  assert.equal('modelsError' in listed.providers[0]!, false);
  assert.deepEqual(await collect(transport.send(request({ model: '' }), new AbortController().signal)), [{ type: 'error', code: 'request' }]);
});

test('config reports a model list whose request failed as a network failure, without the reason', async () => {
  const keys = keyStore();
  keys.set('openai', KEY, false);
  const config = await browserTransport({ presets: ['openai'], keys, catalog: liveDashboardCatalog, fetch: (async () => { throw new Error('socket'); }) as typeof fetch }).config!(new AbortController().signal);
  assert.equal(JSON.stringify(config).includes('socket'), false);
  assert.equal(config.providers[0]?.modelsError, 'network');
});

test('config stops waiting for a model list that never arrives', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const keys = keyStore();
  keys.set('openai', KEY, false);
  let asked = (): void => {};
  const listing = new Promise<void>(resolve => { asked = resolve; });
  const spy = ((_url: string | URL | Request, init?: RequestInit) => {
    asked();
    return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }));
  }) as typeof fetch;
  const loading = browserTransport({ presets: ['openai'], keys, catalog: liveDashboardCatalog, fetch: spy }).config!(new AbortController().signal);
  await listing;
  t.mock.timers.tick(10_000);
  const config = await loading;
  assert.deepEqual([config.providers[0]?.models, config.providers[0]?.modelsError], [[], 'timeout']);
});

test('config reports its context bound and a larger context fails before any request', async () => {
  const { transport, keys, captured } = setup([textRound('Hi.')]);
  keys.set('openai', KEY, false);
  const bound = (await transport.config!(new AbortController().signal)).limits?.maxContextBytes ?? 0;
  assert.equal(bound, 2048);
  captured.length = 0;
  assert.deepEqual(await collect(transport.send(request({ context: 'x'.repeat(bound + 1) }), new AbortController().signal)), [{ type: 'error', code: 'context-too-large' }]);
  assert.equal(captured.length, 0);
  assert.equal((await collect(transport.send(request({ context: 'x'.repeat(bound) }), new AbortController().signal))).at(-1)?.type, 'done');
});

test('the store sees one append at a time, in the order the turns finished', async () => {
  const log: string[] = [];
  let release = (): void => {};
  const slow = new Promise<void>(resolve => { release = resolve; });
  const store = { append: async (record: HistoryRecord) => {
    log.push(`start ${record.prompt}`);
    if (record.prompt === 'One') await slow;
    log.push(`end ${record.prompt}`);
  } } as unknown as ConversationStore;
  const { transport, keys } = setup([textRound('1'), textRound('2')], { history: store });
  keys.set('openai', KEY, false);
  const first = collect(transport.send(request({ prompt: 'One' }), new AbortController().signal));
  while (!log.length) await new Promise(resolve => setTimeout(resolve, 1));
  const second = collect(transport.send(request({ prompt: 'Two' }), new AbortController().signal));
  await new Promise(resolve => setTimeout(resolve, 20));
  release();
  await Promise.all([first, second]);
  assert.deepEqual(log, ['start One', 'end One', 'start Two', 'end Two']);
});

test('an append answered after 20 seconds, as over a slow connection, still counts', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [status, last] of [[204, 'done'], [409, 'history-conflict']] as const) {
    let asked!: () => void;
    const appending = new Promise<void>(resolve => { asked = resolve; });
    const slow = (async () => {
      asked();
      await sleep(20_000);
      return new Response(null, { status });
    }) as typeof fetch;
    const { transport, keys } = setup([textRound('Hi.')], { history: httpConversationStore(HOST, { fetch: slow }) });
    keys.set('openai', KEY, false);
    const turn = collect(transport.send(request(), new AbortController().signal));
    await appending;
    const event = (await afterMs(t, 20_000, turn))?.at(-1);
    assert.equal(event?.type === 'status' ? event.tool : event?.type, last);
  }
});

test('a history store that never answers ends the turn after 30 seconds, and the next turn is stored', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const asked: string[] = [];
  let store!: ConversationStore;
  const firstAppend = new Promise<void>(resolve => {
    store = { append: (record: HistoryRecord) => {
      asked.push(record.prompt);
      resolve();
      return record.prompt === 'One' ? unanswered() : Promise.resolve();
    } } as unknown as ConversationStore;
  });
  const { transport, keys } = setup([textRound('1'), textRound('2')], { history: store });
  keys.set('openai', KEY, false);
  const send = (prompt: string) => collect(transport.send(request({ prompt }), new AbortController().signal));
  const first = send('One');
  await firstAppend;
  const second = send('Two');
  assert.equal(await afterMs(t, 29_999, first), undefined);
  assert.deepEqual((await afterMs(t, 1, first))?.slice(-2).map(event => (event.type === 'status' ? event.tool : event.type)), ['done', 'history-failed']);
  assert.equal((await second).at(-1)?.type, 'done');
  assert.deepEqual(asked, ['One', 'Two']);
});

test('browserTransport rejects reserved and duplicate host tool names', () => {
  const keys = keyStore();
  const make = (name: string): LiveTool => ({ name, description: 'T', inputSchema: { type: 'object', properties: {} }, run: async () => 'ok' });
  assert.throws(() => browserTransport({ keys, catalog: liveDashboardCatalog, tools: [make('render_dashboard')] }), TypeError);
  assert.throws(() => browserTransport({ keys, catalog: liveDashboardCatalog, tools: [make('read_element_docs')] }), TypeError);
  assert.throws(() => browserTransport({ keys, catalog: liveDashboardCatalog, tools: [make('dup'), make('dup')] }), TypeError);
});

test('presets that cannot be used are left out or refused, and the hosted ones are the default', async () => {
  const signal = new AbortController().signal;
  const plain = browserTransport({ keys: keyStore(), catalog: liveDashboardCatalog });
  const defaults = (await plain.config!(signal)).providers;
  assert.ok(defaults.length > 1 && defaults.every(provider => provider.keyRequired));
  const broken = browserTransport({ presets: ['ollama'], baseUrls: { ollama: 'not a url' }, keys: keyStore(), catalog: liveDashboardCatalog });
  const config = await broken.config!(signal);
  assert.deepEqual([config.providers, config.defaultProvider], [[], undefined]);
  assert.deepEqual(await collect(broken.send({ prompt: 'Hi', history: [], model: 'm' }, signal)), [{ type: 'error', code: 'request' }]);

  const keys = keyStore();
  keys.set('anthropic', KEY, false);
  const unversioned = browserTransport({ presets: ['anthropic'], keys, catalog: liveDashboardCatalog });
  assert.equal((await unversioned.config!(signal)).providers[0]!.modelsError, 'request');
  const sent: Captured[] = [];
  const versioned = browserTransport({ presets: ['anthropic'], anthropicVersion: 'v1', keys, catalog: liveDashboardCatalog, fetch: (async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), init: init ?? {} });
    return Response.json({ data: [] });
  }) as typeof fetch });
  await versioned.config!(signal);
  assert.equal(new Headers(sent[0]!.init.headers).get('anthropic-version'), 'v1');
});

test('effort, view context and limits reach the model, and a refusal without a conversation id is stored as one', async () => {
  const records: HistoryRecord[] = [];
  const history = { append: async (record: HistoryRecord) => { records.push(record); } } as unknown as ConversationStore;
  const keys = keyStore();
  keys.set('openai', KEY, false);
  let body: Record<string, unknown> = {};
  const transport = browserTransport({ presets: ['openai'], openai: { api: 'chat-completions' }, keys, catalog: liveDashboardCatalog, history, limits: { maxTokens: 321 }, fetch: (async (_url: string | URL | Request, init?: RequestInit) => {
    body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return sse(`${delta({}, 'content_filter')}data: [DONE]\n\n`);
  }) as typeof fetch });
  const { conversationId: _, provider: __, ...rest } = request({ effort: 'high', viewContext: 'view text' });
  assert.equal((await collect(transport.send(rest, new AbortController().signal))).some(event => event.type === 'error' && event.code === 'refusal'), true);
  assert.match(JSON.stringify(body), /321/u);
  assert.match(JSON.stringify(body['messages']), /view text/u);
  assert.deepEqual([records[0]!.outcome, records[0]!.errorCode], ['refusal', 'refusal']);
  assert.match(records[0]!.conversationId, /^[0-9a-f-]{36}$/u);
});

test('a tool that returns nothing reports null; one whose result is no JSON reports none', async () => {
  const circular: Record<string, unknown> = {};
  circular['self'] = circular;
  const inputSchema = { type: 'object', properties: {} } as const;
  const tools: LiveTool[] = [
    defineTool({ name: 'quiet', description: 'd', inputSchema, run: async () => undefined as unknown as string }),
    defineTool({ name: 'circular', description: 'd', inputSchema, run: async () => circular as never }),
    { name: 'rewritten', description: 'd', inputSchema, validate: () => ({ ok: true, value: 'same' }), run: async () => 'ok' },
  ];
  const calls = [{ name: 'quiet', args: {} }, { name: 'circular', args: {} }, { name: 'rewritten', args: { a: 1 } }, { name: 'rewritten', args: { a: 2 } }];
  const events = finished(await collect(toolTurn(tools, calls).send(request(), new AbortController().signal)));
  assert.deepEqual(events.map(event => [event.name, event.state, 'result' in event ? event.result : 'none']), [
    ['quiet', 'done', null], ['circular', 'error', 'none'], ['rewritten', 'done', 'ok'], ['rewritten', 'done', 'ok'],
  ]);
});

test('parallel calls keep their own result when validate turns the input of one into that of another', async () => {
  const page = (value: unknown): number => (value as { page: number }).page;
  const list: LiveTool = { name: 'list', description: 'd', inputSchema: { type: 'object' }, validate: input => ({ ok: true, value: { page: page(input) - 1 } }), run: async input => `index ${page(input)}` };
  const events = finished(await collect(toolTurn([list], [{ name: 'list', args: { page: 2 } }, { name: 'list', args: { page: 1 } }]).send(request(), new AbortController().signal)));
  assert.deepEqual(Object.fromEntries(events.map(event => [page(event.input), event.result])), { 1: 'index 0', 2: 'index 1' });
});

test('a caller that stops while the first catalog loads gets no reply', async () => {
  const controller = new AbortController();
  const { transport, keys, captured } = setup([textRound('late')], { catalog: async () => { controller.abort(); return liveDashboardCatalog; } });
  keys.set('openai', KEY, false);
  assert.deepEqual(await collect(transport.send(request(), controller.signal)), [{ type: 'error', code: 'aborted' }]);
  assert.equal(captured.length, 0);
});

test('browserTransport handles empty valid presets and an already-aborted send signal cleanly', async () => {
  const keys = keyStore();
  // Unknown preset resolves to undefined, leaving zero providers and no defaultProvider.
  const empty = browserTransport({ presets: ['unknown' as never], keys, catalog: liveDashboardCatalog });
  const cfg = await empty.config!(new AbortController().signal);
  assert.deepEqual(cfg.providers, []);
  assert.equal('defaultProvider' in cfg, false);

  const { transport, keys: sendKeys } = setup([textRound('late')]);
  sendKeys.set('openai', KEY, false);
  const events = await collect(transport.send(request(), AbortSignal.abort()));
  assert.deepEqual(events, [{ type: 'error', code: 'aborted' }]);

  // listModels throwing an uncoded TypeError (non-Response) falls back to modelsError 'failed'.
  const uncoded = browserTransport({
    presets: ['openai'],
    keys: sendKeys,
    catalog: liveDashboardCatalog,
    fetch: (async () => ({ ok: true, status: 200, headers: new Headers(), get body() { throw new Error('uncoded'); } }) as unknown as Response) as typeof fetch,
  });
  const uncodedCfg = await uncoded.config!(new AbortController().signal);
  assert.equal(uncodedCfg.providers[0]?.modelsError, 'provider-rejected');

  const nullResponse = browserTransport({
    presets: ['openai'],
    keys: sendKeys,
    catalog: liveDashboardCatalog,
    fetch: (async () => null as unknown as Response) as typeof fetch,
  });
  const nullCfg = await nullResponse.config!(new AbortController().signal);
  assert.equal(nullCfg.providers[0]?.modelsError, 'failed');
});

test('browserTransport forwards requestContext, canonical locale and direct: false to host tools', async () => {
  const seen: { requestContext?: unknown; locale?: string; direct?: boolean }[] = [];
  const inspect = defineTool({
    name: 'inspect',
    description: 'Inspect.',
    inputSchema: { type: 'object', properties: {} },
    run: async (_input, ctx) => {
      seen.push({ requestContext: ctx.requestContext, locale: ctx.locale, direct: ctx.direct });
      return { ok: true };
    },
  });
  const transport = toolTurn([inspect], [{ name: 'inspect', args: {} }]);
  const events = await collect(transport.send(request({ context: { period: '2026-Q4' }, locale: 'fr-fr' }), new AbortController().signal));
  assert.equal(events.at(-1)?.type, 'done');
  const transportNull = toolTurn([inspect], [{ name: 'inspect', args: {} }]);
  const eventsNull = await collect(transportNull.send(request({ context: null }), new AbortController().signal));
  assert.equal(eventsNull.at(-1)?.type, 'done');
  assert.deepEqual(seen, [
    { requestContext: { period: '2026-Q4' }, locale: 'fr-FR', direct: false },
    { requestContext: null, locale: undefined, direct: false },
  ]);
});
