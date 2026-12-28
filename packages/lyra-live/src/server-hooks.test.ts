/**
 * Host hooks and per-turn extras of `createLiveChatHandler`: `identify` owners, `turnOptions`,
 * rate-limit ordering and `release()`, `done.turnsLeft`/`done.saved`, refusal categories, the
 * `context` bound, tools-only servers, `/config` defaults and tags, and history-append conflicts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { afterMs, fakeConnector, settled, textRound, toolRound, unanswered } from '../test/fake-connector.js';
import { chat, get, goodBoard, harness, lines, post } from '../test/server-fixtures.js';
import { createHistoryRecord, LiveHistoryConflictError, type HistoryRecord } from './history.js';
import { validateProtocolValue, type ProtocolSchemaKind } from './protocol.js';
import { createLiveChatHandler, type LiveTurnReport } from './server.js';
import { serverTransport } from './server-transport.js';
import { defineTool } from './tools.js';
import type { JsonValue, LiveMessage } from './types.js';

const schemas = new Map((['common', 'config', 'history-record'] as const).map(name => {
  const file = `${name}.schema.json`;
  return [file, JSON.parse(readFileSync(new URL(`../../protocol/${file}`, import.meta.url), 'utf8')) as Record<string, unknown>];
}));
const schemaErrors = (kind: ProtocolSchemaKind, value: unknown): string[] => validateProtocolValue(kind, value, schemas);

async function errorOf(response: Response): Promise<unknown> {
  return (await response.json() as { error?: unknown }).error;
}

const user = (text: string): LiveMessage => ({ role: 'user', parts: [{ type: 'text', text }] });
const assistant = (text: string): LiveMessage => ({ role: 'assistant', parts: [{ type: 'text', text }] });

const echoTool = defineTool({
  name: 'echo',
  description: 'Echo the text.',
  inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false },
  async run(input) {
    return { echoed: (input as { text: string }).text };
  },
});

const byokRecord = (overrides: Partial<HistoryRecord> = {}): HistoryRecord => ({
  ...createHistoryRecord({
    conversationId: 'conversation-1', mode: 'byok', provider: 'p', model: 'model-a', prompt: 'hi', reply: 'ok',
    dashboards: [], toolCalls: [], usage: { input: 1, output: 2 }, usageSource: 'browser', outcome: 'ok',
  }),
  ...overrides,
});

test('identify names the owner in the turn report and in the store append', async () => {
  const reports: LiveTurnReport[] = [];
  const owners: unknown[] = [];
  const h = harness([textRound('a')], { identify: async request => request.headers.get('x-user') ?? undefined, onTurn: r => void reports.push(r) });
  const append = h.store.append.bind(h.store);
  h.store.append = async (record, options) => {
    owners.push(options?.owner);
    return append(record, options);
  };
  await lines(await h.handler(post('/chat', chat(), { 'x-user': 'user-7' })));
  assert.equal(reports[0]!.owner, 'user-7');
  assert.deepEqual(owners, ['user-7']);
  await h.handler(post('/history', byokRecord({ conversationId: 'conversation-2' }), { 'x-user': 'user-8' }));
  assert.deepEqual(owners, ['user-7', 'user-8']);
});

test('a throwing identify refuses the request with 401 before the body is read', async () => {
  const h = harness([textRound('a')], { identify: () => { throw new Error('no session'); } });
  const request = post('/chat', chat());
  assert.equal((await h.handler(request)).status, 401);
  assert.equal(request.bodyUsed, false);
});

test('turnOptions can strip server tools for one turn', async () => {
  const h = harness([textRound('a'), textRound('b')], { turnOptions: (_request, body) => (body.prompt.includes('offline') ? { serverTools: false } : {}) });
  await lines(await h.handler(post('/chat', chat({ prompt: 'offline please' }))));
  await lines(await h.handler(post('/chat', chat())));
  assert.equal(h.connector.requests[0]!.serverTools, false);
  assert.equal(h.connector.requests[1]!.serverTools, undefined);
});

test('the chat rate limit runs after body validation, and release() runs once the turn ends', async () => {
  const kinds: string[] = [];
  let released = 0;
  const h = harness([textRound('a')], { rateLimit: (_request, kind) => { kinds.push(kind); return { ok: true, release: () => { released += 1; } }; } });
  assert.equal((await h.handler(post('/chat', chat({ prompt: '' })))).status, 400);
  assert.deepEqual(kinds, [], 'an invalid body never consumes a turn');
  const response = await h.handler(post('/chat', chat()));
  assert.equal(released, 0, 'the turn still holds its slot while streaming');
  await lines(response);
  assert.deepEqual(kinds, ['chat']);
  assert.equal(released, 1);
});

test('release() also runs when a tool call or history append fails after the limiter admitted it', async () => {
  let released = 0;
  const h = harness([textRound('a')], { tools: [echoTool], rateLimit: () => ({ ok: true, release: () => { released += 1; } }) });
  assert.equal((await h.handler(post('/tools', { name: 'echo', input: { nope: 1 } }))).status, 400);
  assert.equal((await h.handler(post('/tools', { name: 'echo', input: { text: 'hi' } }))).status, 200);
  assert.equal((await h.handler(post('/history', { ...byokRecord(), conversationId: 'bad id' }))).status, 400);
  assert.equal(released, 3);
});

test('done.turnsLeft is the smaller of the limiter remaining and the conversation turns left', async () => {
  const history = [user('one'), assistant('1'), user('two'), assistant('2')];
  const plain = harness([textRound('a')]);
  assert.equal((await lines(await plain.handler(post('/chat', chat({ history }))))).at(-1)!['turnsLeft'], 7);
  const limited = harness([textRound('a')], { rateLimit: () => ({ ok: true, remaining: 2 }) });
  assert.equal((await lines(await limited.handler(post('/chat', chat({ history }))))).at(-1)!['turnsLeft'], 2);
  const roomy = harness([textRound('a')], { rateLimit: () => ({ ok: true, remaining: 50 }), limits: { maxTurns: 4 } });
  assert.equal((await lines(await roomy.handler(post('/chat', chat({ history }))))).at(-1)!['turnsLeft'], 1);
});

test('done.saved reports whether the hosted record was stored; without a store it is absent', async () => {
  const h = harness([textRound('a'), textRound('b')]);
  const first = (await lines(await h.handler(post('/chat', chat())))).at(-1)!;
  assert.equal(first['saved'], true);
  assert.equal(h.store.records.length, 1, 'the record is stored before done');
  h.store.append = async () => { throw new Error('disk full'); };
  const second = (await lines(await h.handler(post('/chat', chat())))).at(-1)!;
  assert.equal(second['type'], 'done');
  assert.equal(second['saved'], false);
  const bare = harness([textRound('a')], { store: undefined });
  assert.equal('saved' in (await lines(await bare.handler(post('/chat', chat())))).at(-1)!, false);
});

test('a hosted record says that a part of the turn was left out, and nothing when it is complete', async () => {
  const stored = async (rounds: Parameters<typeof harness>[0], limits = {}, prompt = 'Hi', overrides: Parameters<typeof harness>[1] = {}): Promise<HistoryRecord> => {
    const h = harness(rounds, { tools: [echoTool], limits, ...overrides });
    assert.equal((await lines(await h.handler(post('/chat', chat({ prompt }))))).at(-1)!['saved'], true);
    const record = h.store.records[0]!;
    assert.deepEqual(schemaErrors('history-record', record), []);
    return record;
  };
  const calls = (count: number, text = 'hi') => toolRound(Array.from({ length: count }, (_, i) => ({ id: `c${i}`, name: 'echo', input: { text } })));
  const many = { maxToolCallsPerRound: 32 };
  assert.equal('truncated' in await stored([textRound('a'.repeat(65_536))]), false);
  assert.equal('truncated' in await stored([calls(32), textRound('done')], many), false);

  const long = await stored([textRound('a'.repeat(65_537))]);
  assert.deepEqual([long.reply.length, long.truncated], [65_536, true]);
  const busy = await stored([calls(20), calls(20), textRound('done')], many);
  assert.deepEqual([busy.toolCalls.length, busy.truncated], [32, true]);
  const asked = await stored([textRound('ok')], { maxPromptChars: 5000 }, 'q'.repeat(4001));
  assert.deepEqual([asked.prompt.length, asked.truncated], [4000, true]);
  // The record is over its size bound, so the calls go without their input.
  const transcripts = { load: async () => undefined, save: async () => undefined };
  const heavy = await stored([calls(6, 'x'.repeat(100_000)), textRound('done')], {}, 'Hi', { transcripts });
  assert.deepEqual([heavy.toolCalls.map(call => call.input), heavy.truncated], [Array(6).fill(null), true]);
});

test('/config says when a provider has more models than it lists, and an unlisted one still answers', async () => {
  for (const count of [200, 201]) {
    const h = harness([], { providers: { fake: { connector: fakeConnector([textRound('Hello')]), models: Array.from({ length: count }, (_, i) => `model-${i}`), defaultModel: `model-${count - 1}` } } });
    const config = await (await h.handler(get('/config'))).json() as { providers: { models: unknown[]; modelsTruncated?: boolean }[] };
    assert.deepEqual(schemaErrors('config', config), []);
    assert.deepEqual([config.providers[0]!.models.length, config.providers[0]!.modelsTruncated], [200, count > 200 ? true : undefined]);
    const events = await lines(await h.handler(post('/chat', chat({ model: 'model-199' }))));
    assert.equal(events.at(-1)!['type'], 'done');
    assert.equal((await h.handler(post('/chat', chat({ model: 'model-999' })))).status, 400);
  }
});

test('a refusal category reaches the turn report but never the client', async () => {
  const reports: LiveTurnReport[] = [];
  const h = harness([[{ type: 'stop', reason: 'refusal', category: 'cyber' }]], { onTurn: r => void reports.push(r) });
  const events = await lines(await h.handler(post('/chat', chat())));
  assert.deepEqual(events.at(-1), { type: 'error', code: 'refusal' });
  assert.equal(reports[0]!.refusalCategory, 'cyber');
  assert.doesNotMatch(JSON.stringify(events), /cyber/u);
});

test('an oversized context is 413 context-too-large; maxContextBytes moves the bound and /config reports it', async () => {
  const h = harness([textRound('a')]);
  const big = await h.handler(post('/chat', chat({ context: { blob: 'x'.repeat(4100) } })));
  assert.equal(big.status, 413);
  assert.equal(await errorOf(big), 'context-too-large');
  assert.equal(h.connector.calls, 0);
  const wide = harness([textRound('a')], { limits: { maxContextBytes: 16384 } });
  assert.equal((await wide.handler(post('/chat', chat({ context: { blob: 'x'.repeat(4100) } })))).status, 200);
  const config = await (await wide.handler(get('/config'))).json() as { limits?: Record<string, number> };
  assert.equal(config.limits?.['maxContextBytes'], 16384);
  const clamped = harness([textRound('a')], { limits: { maxContextBytes: 1_000_000, maxBodyBytes: 8192 } });
  const limits = (await (await clamped.handler(get('/config'))).json() as { limits: Record<string, number> }).limits;
  assert.equal(limits['maxContextBytes'], 8192, 'never above the body bound');
});

test('a tools-only server lists no providers, serves its tools and refuses chat', async () => {
  const handler = createLiveChatHandler({ providers: {}, tools: [echoTool], catalog: liveDashboardCatalog, authorize: async () => true });
  const config = await (await handler(new Request('https://app.example.test/config'))).json() as Record<string, unknown>;
  assert.deepEqual(config['providers'], []);
  assert.equal('defaultProvider' in config, false);
  const tool = await handler(new Request('https://app.example.test/tools', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'echo', input: { text: 'hi' } }) }));
  assert.deepEqual(await tool.json(), { output: { echoed: 'hi' } });
  const turn = await handler(new Request('https://app.example.test/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'm', prompt: 'hi' }) }));
  assert.equal(turn.status, 400);
  assert.throws(() => createLiveChatHandler({ providers: {}, catalog: liveDashboardCatalog, authorize: async () => true }), TypeError);
});

test('/config carries defaultModel, defaultEffort and model tags', async () => {
  const connector = fakeConnector([]);
  const handler = createLiveChatHandler({
    providers: { fake: { connector, models: [{ id: 'model-a', label: 'A', tags: ['fast'] }, { id: 'model-b', label: 'B', tags: ['recommended', 'vision'] }], efforts: ['low', 'high'], defaultModel: 'model-b', defaultEffort: 'high' } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  });
  const config = await (await handler(new Request('https://app.example.test/config'))).json() as { providers: Record<string, unknown>[] };
  const provider = config.providers[0]!;
  assert.equal(provider['defaultModel'], 'model-b');
  assert.equal(provider['defaultEffort'], 'high');
  assert.deepEqual((provider['models'] as Record<string, unknown>[]).map(model => model['tags']), [['fast'], ['recommended', 'vision']]);
  assert.throws(() => createLiveChatHandler({ providers: { fake: { connector, models: ['model-a'], defaultModel: 'model-z' } }, catalog: liveDashboardCatalog, authorize: async () => true }), TypeError);
  assert.throws(() => createLiveChatHandler({ providers: { fake: { connector, models: ['model-a'], efforts: ['low'], defaultEffort: 'max' } }, catalog: liveDashboardCatalog, authorize: async () => true }), TypeError);
});

test('a public BYOK append that targets a hosted conversation is 409 conflict', async () => {
  const h = harness([textRound('a')]);
  const start = (await lines(await h.handler(post('/chat', chat({ conversationId: 'hosted-conversation-1' })))))[0]!;
  assert.equal(start['conversationId'], 'hosted-conversation-1');
  const response = await h.handler(post('/history', byokRecord({ conversationId: 'hosted-conversation-1' })));
  assert.equal(response.status, 409);
  assert.equal(await errorOf(response), 'conflict');
  assert.equal(h.store.records.length, 1, 'the hosted conversation is untouched');
  assert.equal((await h.handler(post('/history', byokRecord({ conversationId: 'byok-conversation-1' })))).status, 204);
});

test('a store that throws LiveHistoryConflictError answers 409 conflict', async () => {
  const h = harness();
  h.store.append = async () => { throw new LiveHistoryConflictError(); };
  const response = await h.handler(post('/history', byokRecord()));
  assert.equal(response.status, 409);
  assert.equal(await errorOf(response), 'conflict');
  h.store.append = async () => { throw new Error('disk /var/data is full'); };
  const broken = await h.handler(post('/history', byokRecord()));
  assert.equal(broken.status, 500);
  assert.equal(await errorOf(broken), 'failed', 'the cause stays on the server');
});

test('renderWith shows a board with layout warnings while asking the model for a fix', async () => {
  const board = JSON.parse(JSON.stringify(goodBoard).replace('"span":"full"', '"span":2')) as JsonValue;
  const h = harness([toolRound([{ id: 'c1', name: 'render_dashboard', input: { title: 'Weather', board } }]), textRound('done')], { renderWith: { warnings: true } });
  const events = await lines(await h.handler(post('/chat', chat())));
  const dashboard = events.find(event => event['type'] === 'dashboard');
  assert.equal(dashboard?.['provisional'], true);
  const result = (h.connector.requests[1]!.messages.at(-1)!.parts[0] as { output: unknown }).output;
  assert.match(String(result), /once more/u);
});

test('defaultEffort may name an effort only a static model offers', async () => {
  const connector = fakeConnector([]);
  const handler = createLiveChatHandler({
    providers: { fake: { connector, models: [{ id: 'model-a', label: 'A', efforts: ['low', 'high'] }], defaultEffort: 'high' } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  });
  const config = await (await handler(new Request('https://app.example.test/config'))).json() as { providers: Record<string, unknown>[] };
  assert.equal(config.providers[0]!['defaultEffort'], 'high');
  assert.throws(() => createLiveChatHandler({ providers: { fake: { connector, models: [{ id: 'model-a', label: 'A', efforts: ['low'] }], defaultEffort: 'high' } }, catalog: liveDashboardCatalog, authorize: async () => true }), TypeError);
});

test('toolsAccess public serves /tools without authorize, still rate-limited', async () => {
  const kinds: string[] = [];
  const closed = harness(undefined, { tools: [echoTool], authorize: async () => false });
  assert.equal((await closed.handler(post('/tools', { name: 'echo', input: { text: 'hi' } }))).status, 401);
  const open = harness(undefined, { tools: [echoTool], authorize: async () => false, toolsAccess: 'public', rateLimit: async (_r, kind) => { kinds.push(kind); return true; } });
  const response = await open.handler(post('/tools', { name: 'echo', input: { text: 'hi' } }));
  assert.deepEqual(await response.json(), { output: { echoed: 'hi' } });
  assert.deepEqual(kinds, ['tool']);
  assert.equal((await open.handler(post('/chat', chat()))).status, 401);
});

test('identify may name the owner with a bounded JSON object', async () => {
  const reports: LiveTurnReport[] = [];
  const owners: unknown[] = [];
  let owner: unknown = { user: 'u-1', org: 'o-2' };
  const h = harness([textRound('a'), textRound('b')], { identify: () => owner as never, onTurn: r => void reports.push(r) });
  const append = h.store.append.bind(h.store);
  h.store.append = async (record, options) => {
    owners.push(options?.owner);
    return append(record, options);
  };
  await lines(await h.handler(post('/chat', chat())));
  assert.deepEqual(reports[0]!.owner, { user: 'u-1', org: 'o-2' });
  owner = { blob: 'x'.repeat(4096) };
  await lines(await h.handler(post('/chat', chat({ conversationId: 'conversation-9' }))));
  assert.equal(reports[1]!.owner, undefined);
  assert.deepEqual(owners, [{ user: 'u-1', org: 'o-2' }, undefined]);
});

test('host hooks that never answer time out after 10 seconds with their documented failure and release rate-limit slots', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const authHang = harness([textRound('a')], { authorize: unanswered });
  const authPending = authHang.handler(post('/chat', chat()));
  assert.equal(await afterMs(t, 9999, authPending), undefined);
  const authRes = await afterMs(t, 1, authPending);
  assert.equal(authRes?.status, 401);
  assert.equal(await errorOf(authRes!), 'unauthorized');

  const idHang = harness([textRound('a')], { identify: unanswered });
  const idPending = idHang.handler(post('/chat', chat()));
  assert.equal(await afterMs(t, 9999, idPending), undefined);
  const idRes = await afterMs(t, 1, idPending);
  assert.equal(idRes?.status, 401);
  assert.equal(await errorOf(idRes!), 'unauthorized');

  let resolveLateLimit!: (value: { ok: true; release: () => void }) => void;
  let lateReleased = 0;
  const limitHang = harness([textRound('a')], {
    rateLimit: () => new Promise(resolve => { resolveLateLimit = resolve; }),
  });
  const limitPending = limitHang.handler(post('/chat', chat()));
  assert.equal(await afterMs(t, 9999, limitPending), undefined);
  const limitRes = await afterMs(t, 1, limitPending);
  assert.equal(limitRes?.status, 429);
  assert.equal(await errorOf(limitRes!), 'rate-limited');
  // A slot granted after the timeout is released immediately so it never leaks.
  resolveLateLimit({ ok: true, release: () => { lateReleased += 1; } });
  await settled();
  assert.equal(lateReleased, 1);

  for (const hook of ['turnOptions', 'context'] as const) {
    let released = 0;
    const h = harness([textRound('a')], {
      rateLimit: () => ({ ok: true, release: () => { released += 1; } }),
      [hook]: unanswered,
    });
    const pending = h.handler(post('/chat', chat()));
    assert.equal(await afterMs(t, 9999, pending), undefined, hook);
    const res = await afterMs(t, 1, pending);
    assert.equal(res?.status, 500, hook);
    assert.equal(await errorOf(res!), 'failed', hook);
    assert.equal(released, 1, `${hook} timeout releases rate-limit slot`);
  }
});

test('a connector that ignores its abort signal ends at limits.timeoutMs with timeout and releases its rate-limit slot', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let released = 0;
  const h = harness([], {
    limits: { timeoutMs: 2000 },
    rateLimit: () => ({ ok: true, release: () => { released += 1; } }),
  });
  h.connector.stream = () => ({ [Symbol.asyncIterator]: () => ({ next: unanswered }) });
  const pending = h.handler(post('/chat', chat())).then(lines);
  assert.equal(await afterMs(t, 1999, pending), undefined);
  assert.equal(released, 0);
  const events = await afterMs(t, 1, pending);
  assert.deepEqual(events?.map(e => e['type']), ['start', 'error']);
  assert.equal(events?.at(-1)?.['code'], 'timeout');
  assert.equal(released, 1);
});

test('async onTurn, onToolError and price rejections are ignored without unhandled rejections', async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown): void => { unhandled.push(reason); };
  process.on('unhandledRejection', onUnhandled);
  try {
    const broken = defineTool({ name: 'broken', description: 'Fails.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, run: async () => { throw new Error('db down'); } });
    const h = harness([toolRound([{ id: 'c1', name: 'broken', input: {} }]), textRound('Done.')], {
      tools: [broken],
      onTurn: (async () => { throw new Error('metrics db down'); }) as unknown as (report: LiveTurnReport) => void,
      onToolError: (async () => { throw new Error('error log down'); }) as unknown as (error: unknown, tool: string) => void,
      price: (async () => { throw new Error('pricing down'); }) as unknown as () => number | undefined,
    });
    const events = await lines(await h.handler(post('/chat', chat())));
    assert.equal(events.at(-1)!['type'], 'done');
    assert.equal('costUsd' in events.at(-1)!, false);
    const direct = await h.handler(post('/tools', { name: 'broken', input: {} }));
    assert.deepEqual(await direct.json(), { output: 'tool failed', isError: true });
    await settled();
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('an owner that is empty, no object or no JSON names nobody', async () => {
  for (const owner of ['', 'x'.repeat(201), 7, [1], { id: 1n }, { id: 'x'.repeat(3000) }]) {
    const reports: LiveTurnReport[] = [];
    const h = harness([textRound('Hi')], { identify: () => owner as string, onTurn: report => { reports.push(report); } });
    await lines(await h.handler(post('/chat', chat())));
    assert.equal('owner' in reports[0]!, false, String(owner).slice(0, 20));
  }
});

test('the context hook sees effort and locale, and may answer nothing', async () => {
  let body: unknown;
  const h = harness([textRound('Hi')], { context: async (_request, given) => { body = given; return undefined; } });
  const events = await lines(await h.handler(post('/chat', chat({ effort: 'low', locale: 'fr', conversationId: 'conversation-1' }))));
  assert.equal(events.at(-1)!['type'], 'done');
  assert.deepEqual(body, { provider: 'fake', model: 'model-a', prompt: 'Weather in Paris?', conversationId: 'conversation-1', effort: 'low', locale: 'fr' });
});

test('a handler without an authorize function, a usable connector or a model is refused at construction', () => {
  const connector = fakeConnector([]);
  const base = { catalog: liveDashboardCatalog, authorize: async () => true };
  const cases: [unknown, RegExp][] = [
    [{ ...base, providers: { p: { connector: {}, models: ['m'] } } }, /needs a connector/u],
    [{ ...base, providers: { p: { connector, models: [] } } }, /at least one model/u],
    [{ catalog: liveDashboardCatalog, tools: [echoTool] }, /authorize function/u],
    [base, /provider or tool/u],
  ];
  for (const [options, message] of cases) assert.throws(() => createLiveChatHandler(options as never), message);
});

test('a request stopped before its stream starts ends as aborted, and a call without input is recorded as null', async () => {
  const controller = new AbortController();
  const h = harness([textRound('never')]);
  const { url, headers } = post('/chat', chat());
  // The reader stops while the last part of the prompt arrives.
  const body = new ReadableStream({ pull(stream) {
    stream.enqueue(new TextEncoder().encode(JSON.stringify(chat())));
    stream.close();
    controller.abort();
  } }, { highWaterMark: 0 });
  const stopped = new Request(url, { method: 'POST', headers, body, duplex: 'half', signal: controller.signal } as RequestInit);
  assert.deepEqual((await lines(await h.handler(stopped))).map(event => event['code'] ?? event['type']), ['start', 'aborted']);
  assert.equal(h.connector.calls, 0);
  const bare = harness([toolRound([{ id: 'c1', name: 'render_dashboard' } as never]), textRound('Sorry.')]);
  const events = await lines(await bare.handler(post('/chat', chat())));
  assert.equal(events.at(-1)!['type'], 'done');
  assert.deepEqual(bare.store.records[0]!.toolCalls, [{ name: 'render_dashboard', input: null, isError: true }]);
});

test('/config lists at most 200 providers and keeps the default one', async () => {
  const connector = fakeConnector([textRound('Hello')]);
  const providers = Object.fromEntries(Array.from({ length: 240 }, (_, index) => [`p${index}`, { connector, models: ['m'] }]));
  const h = harness([], { providers, defaultProvider: 'p239' });
  const config = await (await h.handler(get('/config'))).json() as { defaultProvider: string; providers: { id: string }[] };
  assert.deepEqual(schemaErrors('config', config), []);
  assert.deepEqual([config.defaultProvider, config.providers.length, config.providers.at(-1)!.id], ['p239', 200, 'p239']);
  const events = await lines(await h.handler(post('/chat', chat({ provider: 'p220', model: 'm' }))));
  assert.equal(events.at(-1)!['type'], 'done', 'a provider left out of the list still answers');
});

test('/config shortens its lists to what the transport reads', async () => {
  const connector = fakeConnector([]);
  // Long names cut the model lists; names that JSON writes six times as long cut the providers too.
  for (const [count, fill, allProviders] of [[30, 'm', true], [200, '\u0001', false]] as const) {
    const models = Array.from({ length: 200 }, (_, index) => `${String(index).padStart(3, '0')}${fill.repeat(197)}`);
    const ids = Array.from({ length: count }, (_, index) => `p${String(index).padStart(3, '0')}${fill.repeat(196)}`);
    const h = harness([], { defaultProvider: ids.at(-1)!, providers: Object.fromEntries(ids.map(id => [id, { connector, models, defaultModel: models[199]! }])) });
    const response = await h.handler(get('/config'));
    const text = await response.clone().text();
    assert.ok(Buffer.byteLength(text) <= 1_048_576);
    assert.deepEqual(schemaErrors('config', JSON.parse(text)), []);
    const config = await serverTransport({ url: 'https://app.example', fetch: async () => response }).config!(new AbortController().signal);
    assert.deepEqual([config.providers.length === count, config.defaultProvider, config.providers.at(-1)!.id], [allProviders, ids.at(-1), ids.at(-1)]);
    assert.ok(config.providers.every(entry => entry.modelsTruncated && entry.defaultModel === models[199]));
  }
});

test('a rate-limit slot granted in the moment the caller leaves is given back once', async () => {
  const caller = new AbortController();
  let released = 0;
  const h = harness([textRound('a')], {
    rateLimit: () => {
      queueMicrotask(() => caller.abort());
      return { ok: true, release: () => { released += 1; } };
    },
  });
  assert.equal((await h.handler(new Request(post('/chat', chat()), { signal: caller.signal }))).status, 429);
  await settled();
  assert.equal(released, 1);
});

test('/config leaves out a provider or model whose id no chat request could name', async () => {
  const connector = fakeConnector([]);
  const longest = 'x'.repeat(200);
  const h = harness([], { providers: {
    [`${longest}x`]: { connector, models: ['m'] },
    [longest]: { connector, models: [`${longest}x`, '', longest] },
    none: { connector, models: [`${longest}x`] },
  } });
  const config = await (await h.handler(get('/config'))).json() as { defaultProvider: string; providers: { id: string; models: { id: string }[]; modelsTruncated?: boolean }[] };
  assert.deepEqual(schemaErrors('config', config), []);
  assert.equal(config.defaultProvider, longest);
  assert.deepEqual(config.providers.map(({ id, models, modelsTruncated }) => [id, models.map(model => model.id), modelsTruncated]), [[longest, [longest], undefined]]);
});

test('/chat without a provider uses the first provider with a usable id and model', async () => {
  const long = 'x'.repeat(201);
  for (const [id, models] of [['', ['m']], [long, ['m']], ['empty', ['', long]]] as const) {
    const skipped = fakeConnector([]);
    const offered = fakeConnector([textRound('Hello')]);
    const h = harness([], { providers: { [id]: { connector: skipped, models: [...models] }, good: { connector: offered, models: ['m'] } } });
    const config = await (await h.handler(get('/config'))).json() as { defaultProvider: string };
    assert.equal(config.defaultProvider, 'good');
    const events = await lines(await h.handler(post('/chat', { model: 'm', prompt: 'Hi' })));
    assert.equal(events.at(-1)?.['type'], 'done');
    assert.deepEqual([skipped.calls, offered.calls], [0, 1]);
  }
});

test('/chat refuses an unusable provider id even as the only or explicit default', async () => {
  for (const id of ['', 'x'.repeat(201)]) {
    const connector = fakeConnector([]);
    const provider = { connector, models: ['m'] };
    const only = harness([], { providers: { [id]: provider } });
    assert.equal((await only.handler(get('/config'))).status, 502);
    const explicit = harness([], { providers: { good: provider, [id]: provider }, defaultProvider: id });
    for (const h of [only, explicit]) {
      const body = { model: 'm', prompt: 'Hi' };
      assert.equal((await h.handler(post('/chat', body))).status, 400);
      assert.equal((await h.handler(post('/chat', { ...body, provider: id }))).status, 400);
    }
    assert.equal(connector.calls, 0);
  }
});

test('a failed model listing never redirects an unnamed chat to another provider', async () => {
  const fallback = fakeConnector([]);
  const listed = { ...fakeConnector([]), listModels: async () => { throw new Error('offline'); } };
  const h = harness([], { providers: { first: { connector: listed, models: 'list' }, other: { connector: fallback, models: ['m'] } } });
  const config = await (await h.handler(get('/config'))).json() as { defaultProvider: string };
  assert.equal(config.defaultProvider, 'other');
  const response = await h.handler(post('/chat', { model: 'm', prompt: 'Hi' }));
  assert.equal(response.status, 502);
  assert.equal(fallback.calls, 0);
});
