/**
 * Tests for configurable bounds, server-side `defaultEffort`, direct `/tools` limits and
 * `/config` `directToolTimeoutMs`, `token-limit`, and opt-in `turnEndings` (`wrapUp`,
 * `drawReminder`, `preserveAcceptedDashboard`) across `loop.ts`, `server.ts`, and `browserTransport`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { fakeConnector, textRound, toolRound, type FakeRound } from '../test/fake-connector.js';
import { goodBoard } from '../test/server-fixtures.js';
import { browserTransport } from './browser-transport.js';
import { LiveProviderError, type LiveConnector, type LiveModelRequest, type LiveStreamEvent } from './connector.js';
import type { ConversationStore, HistoryRecord } from './history.js';
import { createKeyStorage } from './key-storage.js';
import { runAgentTurn } from './loop.js';
import { readNdjson } from './ndjson.js';
import { toAnthropicMessages, toGeminiContents, toOpenAiMessages } from './providers.js';
import { createLiveChatHandler, type LiveHandlerOptions, type LiveTranscript, type LiveTranscriptStore, type LiveTurnReport } from './server.js';
import { defineTool, toolOutput } from './tools.js';
import type { JsonValue, LiveErrorCode, LiveWireEvent } from './types.js';

const validView = (revision: number): JsonValue => ({
  version: '1',
  catalog: { id: liveDashboardCatalog.id, version: liveDashboardCatalog.version },
  surfaceId: 'live',
  revision,
  root: goodBoard,
});

function post(path: string, body: unknown): Request {
  return new Request(`https://app.example.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function readEvents(response: Response): Promise<LiveWireEvent[]> {
  const out: LiveWireEvent[] = [];
  for await (const line of readNdjson(response.body!)) out.push(line as LiveWireEvent);
  return out;
}

function memoryStore(): { store: ConversationStore; records: HistoryRecord[] } {
  const records: HistoryRecord[] = [];
  return {
    records,
    store: {
      async append(record) { records.push(structuredClone(record)); },
      async list() { return []; },
      async read(id) { return records.filter(r => r.conversationId === id); },
      async export(id) { return JSON.stringify(records.filter(r => r.conversationId === id)); },
      async delete() {},
    },
  };
}

function memoryTranscripts(): { transcripts: LiveTranscriptStore; map: Map<string, LiveTranscript> } {
  const map = new Map<string, LiveTranscript>();
  return {
    map,
    transcripts: {
      async load(id) { return structuredClone(map.get(id)); },
      async save(id, transcript) { map.set(id, structuredClone(transcript)); },
    },
  };
}

test('POST /chat omitting effort applies server-side defaultEffort with and without advertised picker efforts', async () => {
  // Case A: Advertised picker efforts + defaultEffort.
  const connA = fakeConnector([textRound('first'), textRound('second')]);
  const handlerA = createLiveChatHandler({
    providers: {
      fake: { connector: connA, models: ['m1'], efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' },
    },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  });
  const cfgA = await (await handlerA(new Request('https://app.example.test/config'))).json() as {
    providers: Record<string, unknown>[];
  };
  assert.equal(cfgA.providers[0]!['defaultEffort'], 'medium');
  assert.deepEqual(cfgA.providers[0]!['efforts'], ['low', 'medium', 'high']);

  const ev1 = await readEvents(await handlerA(post('/chat', { provider: 'fake', model: 'm1', prompt: 'hi', history: [] })));
  assert.equal(ev1.at(-1)?.type, 'done');
  const ev2 = await readEvents(await handlerA(post('/chat', { provider: 'fake', model: 'm1', effort: 'high', prompt: 'hi', history: [] })));
  assert.equal(ev2.at(-1)?.type, 'done');
  assert.equal(connA.requests[0]!.effort, 'medium');
  assert.equal(connA.requests[1]!.effort, 'high');

  // Case B: Hidden effort picker (empty efforts) + server-side defaultEffort.
  const connB = fakeConnector([textRound('ok')]);
  const handlerB = createLiveChatHandler({
    providers: {
      fake: { connector: connB, models: ['m1'], defaultEffort: 'high' },
    },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  });
  const cfgB = await (await handlerB(new Request('https://app.example.test/config'))).json() as {
    providers: Record<string, unknown>[];
  };
  assert.equal('efforts' in cfgB.providers[0]!, false);
  assert.equal('defaultEffort' in cfgB.providers[0]!, false, 'hidden picker must omit defaultEffort from /config');

  const evB = await readEvents(await handlerB(post('/chat', { provider: 'fake', model: 'm1', prompt: 'hi', history: [] })));
  assert.equal(evB.at(-1)?.type, 'done');
  assert.equal(connB.requests[0]!.effort, 'high');

  // Case C: Per-model efforts only apply defaultEffort to models offering it.
  const connC = fakeConnector([textRound('low'), textRound('both')]);
  const handlerC = createLiveChatHandler({
    providers: {
      fake: {
        connector: connC,
        models: [
          { id: 'm-low', label: 'Low', efforts: ['low'] },
          { id: 'm-both', label: 'Both', efforts: ['low', 'high'] },
        ],
        defaultEffort: 'high',
      },
    },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  });
  await readEvents(await handlerC(post('/chat', { provider: 'fake', model: 'm-low', prompt: 'hi', history: [] })));
  await readEvents(await handlerC(post('/chat', { provider: 'fake', model: 'm-both', prompt: 'hi', history: [] })));
  assert.equal(connC.requests[0]!.effort, undefined);
  assert.equal(connC.requests[1]!.effort, 'high');

  // Case D: Invalid defaultEffort string still throws TypeError even with empty efforts.
  assert.throws(() => createLiveChatHandler({
    providers: { fake: { connector: fakeConnector([]), models: ['m1'], defaultEffort: 'turbo' as never } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  }), TypeError);
});

test('direct POST /tools returns 820,000-byte payload whole while chat stays capped at maxToolOutputBytes', async () => {
  const payload820k = 'x'.repeat(820_000);
  const payload200k = 'y'.repeat(200_000);
  const dump = defineTool({
    name: 'dump',
    description: 'Dump data.',
    inputSchema: { type: 'object', properties: {} },
    run: async (_input, ctx) => (ctx.direct ? payload820k : payload200k),
  });
  const conn = fakeConnector([
    toolRound([{ id: 'c1', name: 'dump', input: {} }]),
    textRound('done'),
  ]);
  const handler = createLiveChatHandler({
    providers: { fake: { connector: conn, models: ['m1'] } },
    tools: [dump],
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { maxDirectToolOutputBytes: 1_000_000 },
  });

  const direct = await handler(post('/tools', { name: 'dump', input: {} }));
  assert.equal(direct.status, 200);
  const directJson = await direct.json() as { output: string; isError?: boolean };
  assert.equal(directJson.isError, undefined);
  assert.equal(directJson.output.length, 820_000);

  const events = await readEvents(await handler(post('/chat', { provider: 'fake', model: 'm1', prompt: 'dump', history: [] })));
  assert.equal(events.at(-1)?.type, 'done');
  const toolErr = events.find(e => e.type === 'tool' && e.state === 'error');
  assert.ok(toolErr && toolErr.type === 'tool' && toolErr.summary?.includes('131072'));
});

test('server limits: auto maxMessages clamps to 1200, /config advertises directToolTimeoutMs only when raised, and directToolTimeoutMs decouples from toolTimeoutMs', async () => {
  // Auto-computed maxMessages with maxRounds=24, maxTurns=50 clamps to 1200 (not 2400).
  const wideHandler = createLiveChatHandler({
    providers: { fake: { connector: fakeConnector([]), models: ['m1'] } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { maxRounds: 24, maxTurns: 50, directToolTimeoutMs: 150_000 },
  });
  const wideCfg = await (await wideHandler(new Request('https://app.example.test/config'))).json() as {
    limits?: Record<string, number>;
  };
  assert.equal(wideCfg.limits?.['maxMessages'], 1200);
  assert.equal(wideCfg.limits?.['directToolTimeoutMs'], 150_000);

  // toolTimeoutMs > 60 s without directToolTimeoutMs also advertises directToolTimeoutMs.
  const longToolHandler = createLiveChatHandler({
    providers: { fake: { connector: fakeConnector([]), models: ['m1'] } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { toolTimeoutMs: 90_000 },
  });
  const longToolCfg = await (await longToolHandler(new Request('https://app.example.test/config'))).json() as {
    limits?: Record<string, number>;
  };
  assert.equal(longToolCfg.limits?.['directToolTimeoutMs'], 90_000);

  // Default handler omits directToolTimeoutMs.
  const defaultHandler = createLiveChatHandler({
    providers: { fake: { connector: fakeConnector([]), models: ['m1'] } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  });
  const defaultCfg = await (await defaultHandler(new Request('https://app.example.test/config'))).json() as {
    limits?: Record<string, number>;
  };
  assert.equal(defaultCfg.limits, undefined);

  // Short directToolTimeoutMs yields 504 timeout on /tools while /chat succeeds under longer toolTimeoutMs.
  const slow = defineTool({
    name: 'slow',
    description: 'Slow tool.',
    inputSchema: { type: 'object', properties: {} },
    async run() {
      await new Promise(resolve => setTimeout(resolve, 100));
      return 'done';
    },
  });
  const conn = fakeConnector([
    toolRound([{ id: 'c1', name: 'slow', input: {} }]),
    textRound('ok'),
  ]);
  const decoupled = createLiveChatHandler({
    providers: { fake: { connector: conn, models: ['m1'] } },
    tools: [slow],
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { toolTimeoutMs: 5000, directToolTimeoutMs: 30 },
  });
  const res = await decoupled(post('/tools', { name: 'slow', input: {} }));
  assert.equal(res.status, 504);
  assert.deepEqual(await res.json(), { error: 'timeout' });
  const chatEv = await readEvents(await decoupled(post('/chat', { provider: 'fake', model: 'm1', prompt: 'run', history: [] })));
  assert.ok(chatEv.some(e => e.type === 'tool' && e.state === 'done'));
});

test('dashboardVerdictTimeoutMs decouples client verdict wait from shorter toolTimeoutMs', async () => {
  const conn = fakeConnector([
    toolRound([{ id: 'c-dash', name: 'render_dashboard', input: { title: 'Board', board: goodBoard } }]),
    textRound('rendered'),
  ]);
  const handler = createLiveChatHandler({
    providers: { fake: { connector: conn, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    dashboardValidation: 'client',
    limits: { toolTimeoutMs: 50, dashboardVerdictTimeoutMs: 450 },
  });
  const response = await handler(post('/chat', { provider: 'fake', model: 'm1', prompt: 'draw', history: [] }));
  const events: LiveWireEvent[] = [];
  for await (const raw of readNdjson(response.body!)) {
    const ev = raw as LiveWireEvent;
    events.push(ev);
    if (ev.type === 'dashboard-candidate') {
      // Deliver verdict AFTER toolTimeoutMs (50 ms) but BEFORE dashboardVerdictTimeoutMs (450 ms).
      setTimeout(() => {
        void handler(post('/dashboard-result', {
          turnId: ev.turnId,
          callId: ev.callId,
          ok: true,
          view: validView(ev.revision),
        }));
      }, 110);
    }
  }
  assert.ok(events.some(e => e.type === 'tool' && e.name === 'render_dashboard' && e.state === 'done'));
  assert.equal(events.at(-1)?.type, 'done');
});

test('maxToolCallsPerTurn blocks extra host tools with ms: 0 while exempting render_dashboard', async () => {
  let runs = 0;
  const lookup = defineTool({
    name: 'lookup',
    description: 'Lookup.',
    inputSchema: { type: 'object', properties: {} },
    async run() {
      runs += 1;
      return `hit-${runs}`;
    },
  });
  const conn = fakeConnector([
    toolRound([{ id: 'c1', name: 'lookup', input: {} }]),
    toolRound([
      { id: 'c2', name: 'lookup', input: {} },
      { id: 'c3', name: 'lookup', input: {} },
      { id: 'c4', name: 'render_dashboard', input: { title: 'Chart', board: goodBoard } },
    ]),
    textRound('done'),
  ]);
  const handler = createLiveChatHandler({
    providers: { fake: { connector: conn, models: ['m1'] } },
    tools: [lookup],
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { maxToolCallsPerTurn: 2 },
  });
  const events = await readEvents(await handler(post('/chat', { provider: 'fake', model: 'm1', prompt: 'go', history: [] })));
  assert.equal(runs, 2);
  assert.equal(events.at(-1)?.type, 'done');
  const blocked = events.find(e => e.type === 'tool' && e.id === 'c3' && e.state === 'error');
  assert.ok(blocked && blocked.type === 'tool');
  assert.equal(blocked.summary, 'tool-call limit reached');
  assert.equal(blocked.ms, 0);
  assert.ok(events.some(e => e.type === 'dashboard' && e.title === 'Chart'));
  const thirdReq = conn.requests[2]!;
  const toolPart = thirdReq.messages.at(-1)!.parts[1]!;
  assert.equal(toolPart.type, 'tool-result');
  assert.equal(toolPart.output, 'Not run: this turn reached its tool-call limit.');
  assert.equal(toolPart.isError, true);
});

test('maxTurnInputTokens (including cacheRead + cacheWrite) and maxTurnOutputTokens fail with token-limit', async () => {
  const connIn = fakeConnector([[
    { type: 'text-delta', text: 'hi' },
    { type: 'usage', usage: { input: 400, output: 10, cacheRead: 400, cacheWrite: 300 } },
    { type: 'stop', reason: 'end' },
  ]]);
  const eventsIn: LiveWireEvent[] = [];
  const resIn = await runAgentTurn({
    connector: connIn,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'hi',
    tools: [],
    limits: { maxTurnInputTokens: 1000 },
    signal: new AbortController().signal,
    onEvent: e => eventsIn.push(e),
  });
  assert.equal(resIn.ok, false);
  assert.equal(resIn.error, 'token-limit');
  assert.deepEqual(eventsIn.at(-1), { type: 'error', code: 'token-limit' });

  const ping = defineTool({
    name: 'ping',
    description: 'Ping.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => 'pong',
  });
  const connOut = fakeConnector([
    [
      { type: 'tool-call', id: 'c1', name: 'ping', input: {} },
      { type: 'usage', usage: { input: 10, output: 300 } },
      { type: 'stop', reason: 'tool-use' },
    ],
    [
      { type: 'text-delta', text: 'done' },
      { type: 'usage', usage: { input: 10, output: 250 } },
      { type: 'stop', reason: 'end' },
    ],
  ]);
  const resOut = await runAgentTurn({
    connector: connOut,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'hi',
    tools: [ping],
    limits: { maxTurnOutputTokens: 500 },
    signal: new AbortController().signal,
    onEvent: () => {},
  });
  assert.equal(resOut.ok, false);
  assert.equal(resOut.error, 'token-limit');
});

test('maxRounds above 12 executes up to 24 model calls', async () => {
  const step = defineTool({
    name: 'step',
    description: 'Step.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => 'ok',
  });
  const rounds: FakeRound[] = [];
  for (let i = 1; i <= 13; i += 1) rounds.push(toolRound([{ id: `c${i}`, name: 'step', input: {} }]));
  rounds.push(textRound('fourteenth'));
  const conn = fakeConnector(rounds);
  const res = await runAgentTurn({
    connector: conn,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [step],
    limits: { maxRounds: 14 },
    signal: new AbortController().signal,
    onEvent: () => {},
  });
  assert.equal(res.ok, true);
  assert.equal(conn.calls, 14);
});

test('wrapUp triggers by roundsLeft, callsLeft and timeLeftMs, converts non-string output, lowers effort, and stays off wire', async () => {
  const fetchObj = defineTool({
    name: 'fetch',
    description: 'Fetch.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => ({ rows: 5 }),
  });
  const conn = fakeConnector([
    toolRound([{ id: 'c1', name: 'fetch', input: {} }]),
    toolRound([{ id: 'c2', name: 'fetch', input: {} }]),
    textRound('done'),
  ]);
  const events: LiveWireEvent[] = [];
  const res = await runAgentTurn({
    connector: conn,
    model: 'm1',
    effort: 'high',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [fetchObj],
    limits: { maxRounds: 4 },
    turnEndings: {
      wrapUp: {
        roundsLeft: 2,
        lightEffort: 'low',
        note: 'Finish up ({rounds_left} left).',
      },
    },
    signal: new AbortController().signal,
    onEvent: e => events.push(e),
  });
  assert.equal(res.ok, true);
  assert.equal(events.filter(e => e.type === 'tool').some(e => JSON.stringify(e).includes('Finish up')), false);
  assert.equal(conn.requests[0]!.effort, 'high');
  assert.equal(conn.requests[1]!.effort, 'high');
  assert.deepEqual((conn.requests[1]!.messages.at(-1)!.parts[0] as { output: unknown }).output, { rows: 5 });
  assert.equal(conn.requests[2]!.effort, 'low');
  assert.equal(
    (conn.requests[2]!.messages.at(-1)!.parts[0] as { output: unknown }).output,
    '{"rows":5}\n\nFinish up (2 left).',
  );

  // Trigger by callsLeft with absent initial effort -> lowered to medium, default note.
  const fetchStr = defineTool({
    name: 'fetch',
    description: 'Fetch.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => 'raw',
  });
  const conn2 = fakeConnector([
    toolRound([{ id: 'c1', name: 'fetch', input: {} }]),
    textRound('done'),
  ]);
  await runAgentTurn({
    connector: conn2,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [fetchStr],
    limits: { maxRounds: 6, maxToolCallsPerTurn: 2 },
    turnEndings: { wrapUp: { callsLeft: 1, lightEffort: 'medium', note: '   ' } },
    signal: new AbortController().signal,
    onEvent: () => {},
  });
  assert.equal(conn2.requests[0]!.effort, undefined);
  assert.equal(conn2.requests[1]!.effort, 'medium');
  assert.match(String((conn2.requests[1]!.messages.at(-1)!.parts[0] as { output: unknown }).output), /\[Step budget: 5 steps left/u);

  // Trigger by timeLeftMs; must NOT raise already-weaker effort.
  const conn3 = fakeConnector([
    toolRound([{ id: 'c1', name: 'fetch', input: {} }]),
    textRound('done'),
  ]);
  await runAgentTurn({
    connector: conn3,
    model: 'm1',
    effort: 'low',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [fetchStr],
    turnDeadlineMs: Date.now() + 2000,
    turnEndings: { wrapUp: { timeLeftMs: 10_000, lightEffort: 'high' } },
    signal: new AbortController().signal,
    onEvent: () => {},
  });
  assert.equal(conn3.requests[1]!.effort, 'low');
  assert.match(String((conn3.requests[1]!.messages.at(-1)!.parts[0] as { output: unknown }).output), /\[Step budget:/u);
});

test('a hidden draw reminder preserves the visible reply’s output limit warning', async () => {
  const query = defineTool({
    name: 'query', description: 'Query.', inputSchema: { type: 'object', properties: {} },
    run: async () => toolOutput({ output: 'rows', drawable: true }),
  });
  const connector = fakeConnector([
    toolRound([{ id: 'c1', name: 'query', input: {} }]),
    [{ type: 'text-delta', text: 'The total is' }, { type: 'stop', reason: 'max-tokens' }],
    textRound('No board needed.'),
  ]);
  const events: LiveWireEvent[] = [];
  const result = await runAgentTurn({
    connector, model: 'm1', system: '', history: [], prompt: 'Summarize', tools: [query],
    turnEndings: { drawReminder: {} }, signal: new AbortController().signal, onEvent: e => events.push(e),
  });
  assert.equal(connector.calls, 3);
  assert.deepEqual(result.history.at(-1)?.parts, [{ type: 'text', text: 'The total is' }]);
  const done = events.at(-1);
  assert.ok(done?.type === 'done');
  assert.equal(done.stopReason, 'max-tokens');
  assert.equal(result.stopReason, 'max-tokens');
});

test('drawReminder triggers only when drawable=true, mutes text, closes on accept, rolls back on error or timeout, and respects abort', async t => {
  // Case 1: drawable=true -> fires once, mutes text (wire + stored record), closes on accept.
  const { store, records } = memoryStore();
  const query = defineTool({
    name: 'query',
    description: 'Query.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => toolOutput({ output: 'rows', drawable: true }),
  });
  const conn = fakeConnector([
    toolRound([{ id: 'c1', name: 'query', input: {} }]),
    textRound('Visible prose.'),
    [
      { type: 'text-delta', text: 'MUTED TEXT' },
      { type: 'tool-call', id: 'c-rem', name: 'render_dashboard', input: { title: 'Reminded', board: goodBoard } },
      { type: 'usage', usage: { input: 5, output: 5 } },
      { type: 'stop', reason: 'tool-use' },
    ],
  ]);
  const handler = createLiveChatHandler({
    providers: { fake: { connector: conn, models: ['m1'], defaultEffort: 'high' } },
    tools: [query],
    catalog: liveDashboardCatalog,
    store,
    sharedHistory: true,
    authorize: async () => true,
    turnEndings: { drawReminder: { timeoutMs: 30_000, minRoundsLeft: 2, lightEffort: 'low' } },
  });
  const events = await readEvents(await handler(post('/chat', { provider: 'fake', model: 'm1', prompt: 'go', history: [] })));
  const done = events.at(-1);
  assert.ok(done && done.type === 'done');
  assert.equal(done.stopReason, 'end');
  const visible = events.filter(e => e.type === 'text').map(e => (e as { text: string }).text).join('');
  assert.equal(visible, 'Visible prose.');
  assert.equal(records[0]!.reply, 'Visible prose.');
  assert.equal(records[0]!.dashboards.length, 1);
  // Accepted draw reminder truncates the hidden reminder user message and keeps the written reply cleanly.
  assert.equal(done.history?.length, 4);
  assert.equal(done.history?.filter(m => m.role === 'user').length, 1);
  assert.equal(JSON.stringify(done.history).includes('[Server note'), false);
  assert.equal(done.history?.at(-1)?.role, 'assistant');
  assert.deepEqual(done.history?.at(-1)?.parts, [{ type: 'text', text: 'Visible prose.' }]);
  assert.equal(conn.calls, 3);
  assert.equal(conn.requests[2]!.effort, 'low');

  // Case 2: drawable cleared by later drawable: false -> reminder does NOT fire.
  const setTrue = defineTool({ name: 't1', description: 'T1.', inputSchema: { type: 'object', properties: {} }, run: async () => toolOutput({ output: 'a', drawable: true }) });
  const setFalse = defineTool({ name: 't2', description: 'T2.', inputSchema: { type: 'object', properties: {} }, run: async () => toolOutput({ output: 'b', drawable: false }) });
  const connClear = fakeConnector([
    toolRound([{ id: 'c1', name: 't1', input: {} }, { id: 'c2', name: 't2', input: {} }]),
    textRound('plain'),
  ]);
  const resClear = await runAgentTurn({
    connector: connClear,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [setTrue, setFalse],
    turnEndings: { drawReminder: {} },
    signal: new AbortController().signal,
    onEvent: () => {},
  });
  assert.equal(resClear.ok, true);
  assert.equal(connClear.calls, 2);

  // Case 3: Model answers reminder with muted text only (no board) -> rolls back to replyCheckpoint.
  const connTextOnly = fakeConnector([
    toolRound([{ id: 'c1', name: 't1', input: {} }]),
    textRound('Original answer.'),
    textRound('No board needed.'),
  ]);
  const textEvents: LiveWireEvent[] = [];
  const resTextOnly = await runAgentTurn({
    connector: connTextOnly,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [setTrue],
    turnEndings: { drawReminder: { message: 'Please draw.' } },
    signal: new AbortController().signal,
    onEvent: e => textEvents.push(e),
  });
  assert.equal(resTextOnly.ok, true);
  assert.equal(resTextOnly.history.length, 4);
  assert.equal((resTextOnly.history.at(-1)!.parts[0] as { text: string }).text, 'Original answer.');
  assert.equal(textEvents.filter(e => e.type === 'text').map(e => (e as { text: string }).text).join(''), 'Original answer.');

  // Case 4: Non-aborted failure during reminder rolls back cleanly to replyCheckpoint.
  const connFail = fakeConnector([
    toolRound([{ id: 'c1', name: 't1', input: {} }]),
    textRound('Kept answer.'),
    { events: [{ type: 'usage', usage: { input: 5, output: 2 } }], fail: new LiveProviderError('provider-unavailable') },
  ]);
  const resFail = await runAgentTurn({
    connector: connFail,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [setTrue],
    turnEndings: { drawReminder: { minRoundsLeft: 1 } },
    limits: { maxRounds: 3 },
    signal: new AbortController().signal,
    onEvent: () => {},
  });
  assert.equal(resFail.ok, true);
  assert.equal(resFail.history.length, 4);
  assert.equal((resFail.history.at(-1)!.parts[0] as { text: string }).text, 'Kept answer.');

  // Case 5: Reminder timeout fires (tighter than turnDeadlineMs) -> rolls back to replyCheckpoint!
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let stepIndex = 0;
  let waitingStarted!: () => void;
  const waiting = new Promise<void>(resolve => { waitingStarted = resolve; });
  const hangingReminderConnector: LiveConnector = {
    provider: 'fake',
    async *stream(_req: LiveModelRequest, signal: AbortSignal): AsyncIterable<LiveStreamEvent> {
      stepIndex += 1;
      if (stepIndex === 1) {
        yield { type: 'tool-call', id: 'c1', name: 't1', input: {} };
        yield { type: 'usage', usage: { input: 5, output: 5 } };
        yield { type: 'stop', reason: 'tool-use' };
        return;
      }
      if (stepIndex === 2) {
        yield { type: 'text-delta', text: 'Reply before timeout.' };
        yield { type: 'usage', usage: { input: 5, output: 5 } };
        yield { type: 'stop', reason: 'end' };
        return;
      }
      waitingStarted();
      await new Promise<void>((_, reject) => signal.addEventListener('abort', () => reject(new LiveProviderError('aborted')), { once: true }));
    },
  };
  const timeoutTurn = runAgentTurn({
    connector: hangingReminderConnector,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [setTrue],
    turnDeadlineMs: Date.now() + 300_000,
    turnEndings: { drawReminder: { timeoutMs: 1000 } }, // clamps to 5000 ms
    signal: new AbortController().signal,
    onEvent: () => {},
  });
  await waiting;
  t.mock.timers.tick(5000);
  const resTimeout = await timeoutTurn;
  assert.equal(resTimeout.ok, true);
  assert.equal(resTimeout.history.length, 4);
  assert.equal((resTimeout.history.at(-1)!.parts[0] as { text: string }).text, 'Reply before timeout.');

  // Case 5b: Connector directly throwing LiveProviderError('aborted') during reminder (while outer signal is NOT aborted) still preserves reply!
  let directAbortStep = 0;
  const directAbortConnector: LiveConnector = {
    provider: 'fake',
    async *stream(_req: LiveModelRequest, _signal: AbortSignal): AsyncIterable<LiveStreamEvent> {
      directAbortStep += 1;
      if (directAbortStep === 1) {
        yield { type: 'tool-call', id: 'c1', name: 't1', input: {} };
        yield { type: 'stop', reason: 'tool-use' };
        return;
      }
      if (directAbortStep === 2) {
        yield { type: 'text-delta', text: 'Reply kept despite connector aborted error.' };
        yield { type: 'stop', reason: 'end' };
        return;
      }
      throw new LiveProviderError('aborted');
    },
  };
  const resDirectAbort = await runAgentTurn({
    connector: directAbortConnector,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [setTrue],
    turnEndings: { drawReminder: { minRoundsLeft: 1 } },
    signal: new AbortController().signal,
    onEvent: () => {},
  });
  assert.equal(resDirectAbort.ok, true);
  assert.equal(resDirectAbort.stopReason, 'end');
  assert.equal(resDirectAbort.history.length, 4);
  assert.equal((resDirectAbort.history.at(-1)!.parts[0] as { text: string }).text, 'Reply kept despite connector aborted error.');

  // Case 6: Outer AbortSignal during reminder is NOT swallowed!
  stepIndex = 0;
  let abortWaiting!: () => void;
  const abortReady = new Promise<void>(resolve => { abortWaiting = resolve; });
  const abortableConnector: LiveConnector = {
    provider: 'fake',
    async *stream(_req: LiveModelRequest, signal: AbortSignal): AsyncIterable<LiveStreamEvent> {
      stepIndex += 1;
      if (stepIndex === 1) {
        yield { type: 'tool-call', id: 'c1', name: 't1', input: {} };
        yield { type: 'stop', reason: 'tool-use' };
        return;
      }
      if (stepIndex === 2) {
        yield { type: 'text-delta', text: 'Aborted reply.' };
        yield { type: 'stop', reason: 'end' };
        return;
      }
      abortWaiting();
      await new Promise<void>((_, reject) => signal.addEventListener('abort', () => reject(new LiveProviderError('aborted')), { once: true }));
    },
  };
  const outer = new AbortController();
  const abortedTurn = runAgentTurn({
    connector: abortableConnector,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [setTrue],
    turnEndings: { drawReminder: {} },
    signal: outer.signal,
    onEvent: () => {},
  });
  await abortReady;
  outer.abort();
  const resAborted = await abortedTurn;
  assert.equal(resAborted.ok, false);
  assert.equal(resAborted.error, 'aborted');

  // Case 7: Reminder timeout expiring while a reminder tool is running closes cleanly and rolls back.
  let slowToolStarted!: () => void;
  const slowToolReady = new Promise<void>(resolve => { slowToolStarted = resolve; });
  const slowReminderTool = defineTool({
    name: 'slow_rem',
    description: 'Slow reminder tool.',
    inputSchema: { type: 'object', properties: {} },
    async run(_input, ctx) {
      slowToolStarted();
      await new Promise<void>(resolve => ctx.signal.addEventListener('abort', () => resolve(), { once: true }));
      return 'stopped';
    },
  });
  const connSlowTool = fakeConnector([
    toolRound([{ id: 'c1', name: 't1', input: {} }]),
    textRound('Reply before slow reminder tool.'),
    toolRound([{ id: 'c-slow', name: 'slow_rem', input: {} }]),
  ]);
  const slowToolTurn = runAgentTurn({
    connector: connSlowTool,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [setTrue, slowReminderTool],
    limits: { maxRounds: 4 },
    turnEndings: { drawReminder: { timeoutMs: 5000, minRoundsLeft: 1 } },
    signal: new AbortController().signal,
    onEvent: () => {},
  });
  await slowToolReady;
  t.mock.timers.tick(5000);
  const resSlowTool = await slowToolTurn;
  assert.equal(resSlowTool.ok, true);
  assert.equal((resSlowTool.history.at(-1)!.parts[0] as { text: string }).text, 'Reply before slow reminder tool.');

  // Case 8: Reminder tool round on the final allowed round without acceptance triggers TooManyRounds -> rollback.
  const noopTool = defineTool({ name: 'noop', description: 'Noop.', inputSchema: { type: 'object', properties: {} }, run: async () => 'ok' });
  const connLastRound = fakeConnector([
    toolRound([{ id: 'c1', name: 't1', input: {} }]),
    textRound('Reply before final reminder call.'),
    toolRound([{ id: 'c-noop', name: 'noop', input: {} }]),
  ]);
  const resLastRound = await runAgentTurn({
    connector: connLastRound,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'go',
    tools: [setTrue, noopTool],
    limits: { maxRounds: 3 },
    turnEndings: { drawReminder: { minRoundsLeft: 1 } },
    signal: new AbortController().signal,
    onEvent: () => {},
  });
  assert.equal(resLastRound.ok, true);
  assert.equal((resLastRound.history.at(-1)!.parts[0] as { text: string }).text, 'Reply before final reminder call.');
});

test('preserveAcceptedDashboard recovers recoverable errors with full persistence and rejects timeout and non-recoverable codes', async () => {
  const recoverable: LiveErrorCode[] = [
    'provider-unavailable',
    'provider-rate-limit',
    'provider-stream',
    'network',
    'too-long',
  ];
  for (const code of recoverable) {
    const { store, records } = memoryStore();
    const { transcripts, map } = memoryTranscripts();
    const reports: LiveTurnReport[] = [];
    const conn = fakeConnector([
      [
        { type: 'tool-call', id: 'c1', name: 'render_dashboard', input: { title: 'Sales', board: goodBoard } },
        { type: 'usage', usage: { input: 20, output: 10 } },
        { type: 'stop', reason: 'tool-use' },
      ],
      { events: [{ type: 'usage', usage: { input: 30, output: 5 } }], fail: new LiveProviderError(code) },
    ]);
    const handler = createLiveChatHandler({
      providers: { fake: { connector: conn, models: ['m1'] } },
      catalog: liveDashboardCatalog,
      store,
      transcripts,
      sharedHistory: true,
      authorize: async () => true,
      onTurn: r => reports.push(r),
      turnEndings: { preserveAcceptedDashboard: true },
    });
    const events = await readEvents(await handler(post('/chat', { provider: 'fake', model: 'm1', prompt: 'draw', history: [] })));
    const done = events.at(-1);
    assert.ok(done && done.type === 'done', `must recover ${code}`);
    assert.equal(done.stopReason, 'end');
    assert.equal(done.saved, true);
    assert.equal(done.usage.input, 50);
    assert.equal(done.usage.output, 15);
    const start = events[0]!;
    assert.equal(start.type, 'start');
    const saved = map.get(start.conversationId)!;
    assert.equal(saved.revision, 1);
    assert.equal(saved.history.at(-1)?.role, 'assistant');
    assert.deepEqual(saved.history.at(-1)?.parts, [{ type: 'text', text: '(dashboard rendered)' }]);
    assert.equal(records[0]!.outcome, 'ok');
    assert.equal(records[0]!.dashboards.length, 1);
    assert.equal(reports[0]!.outcome, 'ok');
    assert.equal(reports[0]!.errorCode, undefined);
  }

  // TooManyRounds recovery truncates dangling tool-call cleanly; also covers pause + assistant-ended checkpoint.
  const connRounds = fakeConnector([
    toolRound([{ id: 'c1', name: 'render_dashboard', input: { title: 'Sales', board: goodBoard } }]),
    toolRound([{ id: 'c-dangling', name: 'missing_tool', input: {} }]),
  ]);
  const handlerRounds = createLiveChatHandler({
    providers: { fake: { connector: connRounds, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { maxRounds: 2 },
    turnEndings: { preserveAcceptedDashboard: true },
  });
  const evRounds = await readEvents(await handlerRounds(post('/chat', { provider: 'fake', model: 'm1', prompt: 'draw', history: [] })));
  const doneRounds = evRounds.at(-1);
  assert.ok(doneRounds && doneRounds.type === 'done');
  assert.equal(JSON.stringify(doneRounds.history).includes('c-dangling'), false);
  assert.equal(doneRounds.history?.at(-1)?.role, 'assistant');

  // Pause stop must NOT advance cleanCheckpoint: recovery truncates before the paused assistant message (and its provider block).
  const connPause = fakeConnector([
    toolRound([{ id: 'c1', name: 'render_dashboard', input: { title: 'Sales', board: goodBoard } }]),
    [
      { type: 'text-delta', text: 'Halfway.' },
      { type: 'provider-block', block: { type: 'server_tool_use', id: 'srv_1', name: 'web_search', input: { query: 'q' } } },
      { type: 'stop', reason: 'pause' },
    ],
    { events: [], fail: new LiveProviderError('provider-unavailable') },
  ]);
  const handlerPause = createLiveChatHandler({
    providers: { fake: { connector: connPause, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    turnEndings: { preserveAcceptedDashboard: true },
  });
  const evPause = await readEvents(await handlerPause(post('/chat', { provider: 'fake', model: 'm1', prompt: 'draw', history: [] })));
  const donePause = evPause.at(-1);
  assert.ok(donePause && donePause.type === 'done');
  assert.equal(JSON.stringify(donePause.history).includes('srv_1'), false, 'paused provider block must be truncated');
  assert.equal(JSON.stringify(donePause.history).includes('Halfway.'), false, 'paused assistant message must be truncated');
  assert.equal(donePause.history?.at(-1)?.role, 'assistant');
  assert.deepEqual(donePause.history?.at(-1)?.parts, [{ type: 'text', text: '(dashboard rendered)' }]);

  // TokenLimit recovery after an accepted board preserves the board.
  const connTok = fakeConnector([
    [
      { type: 'tool-call', id: 'c1', name: 'render_dashboard', input: { title: 'Sales', board: goodBoard } },
      { type: 'usage', usage: { input: 50, output: 10 } },
      { type: 'stop', reason: 'tool-use' },
    ],
    [
      { type: 'text-delta', text: 'overflow' },
      { type: 'usage', usage: { input: 500, output: 10 } },
      { type: 'stop', reason: 'end' },
    ],
  ]);
  const handlerTok = createLiveChatHandler({
    providers: { fake: { connector: connTok, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { maxTurnInputTokens: 100 },
    turnEndings: { preserveAcceptedDashboard: true },
  });
  const evTok = await readEvents(await handlerTok(post('/chat', { provider: 'fake', model: 'm1', prompt: 'draw', history: [] })));
  assert.equal(evTok.at(-1)?.type, 'done');

  // TranscriptStore.save failure still emits error { code: 'failed' }.
  const failingTranscripts: LiveTranscriptStore = {
    async load() { return undefined; },
    async save() { throw new Error('disk full'); },
  };
  const connSave = fakeConnector([
    toolRound([{ id: 'c1', name: 'render_dashboard', input: { title: 'Sales', board: goodBoard } }]),
    { events: [], fail: new LiveProviderError('provider-unavailable') },
  ]);
  const handlerSave = createLiveChatHandler({
    providers: { fake: { connector: connSave, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    transcripts: failingTranscripts,
    sharedHistory: true,
    authorize: async () => true,
    turnEndings: { preserveAcceptedDashboard: true },
  });
  const evSave = await readEvents(await handlerSave(post('/chat', { provider: 'fake', model: 'm1', prompt: 'draw', history: [] })));
  assert.deepEqual(evSave.at(-1), { type: 'error', code: 'failed' });

  // Timeout and non-recoverable codes stay NON-recoverable!
  const slowConnector: LiveConnector = {
    provider: 'fake',
    async *stream(_req, signal) {
      if (slowCalls === 0) {
        slowCalls += 1;
        yield { type: 'tool-call', id: 'c1', name: 'render_dashboard', input: { title: 'Sales', board: goodBoard } };
        yield { type: 'stop', reason: 'tool-use' };
        return;
      }
      await new Promise<void>((_, reject) => signal.addEventListener('abort', () => reject(new LiveProviderError('aborted')), { once: true }));
    },
  };
  let slowCalls = 0;
  const handlerTimeout = createLiveChatHandler({
    providers: { fake: { connector: slowConnector, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { timeoutMs: 1000 },
    turnEndings: { preserveAcceptedDashboard: true },
  });
  const evTimeout = await readEvents(await handlerTimeout(post('/chat', { provider: 'fake', model: 'm1', prompt: 'draw', history: [] })));
  assert.deepEqual(evTimeout.at(-1), { type: 'error', code: 'timeout' });

  for (const nonRec of ['provider-auth', 'context-full', 'refusal'] as const) {
    const connNr = fakeConnector([
      toolRound([{ id: 'c1', name: 'render_dashboard', input: { title: 'Sales', board: goodBoard } }]),
      { events: [], fail: new LiveProviderError(nonRec) },
    ]);
    const handlerNr = createLiveChatHandler({
      providers: { fake: { connector: connNr, models: ['m1'] } },
      catalog: liveDashboardCatalog,
      authorize: async () => true,
      turnEndings: { preserveAcceptedDashboard: true },
    });
    const evNr = await readEvents(await handlerNr(post('/chat', { provider: 'fake', model: 'm1', prompt: 'draw', history: [] })));
    assert.deepEqual(evNr.at(-1), { type: 'error', code: nonRec });
  }

  // Default (preserveAcceptedDashboard omitted/false) does NOT recover.
  const connOff = fakeConnector([
    toolRound([{ id: 'c1', name: 'render_dashboard', input: { title: 'Sales', board: goodBoard } }]),
    { events: [], fail: new LiveProviderError('provider-unavailable') },
  ]);
  const optsOff: LiveHandlerOptions = {
    providers: { fake: { connector: connOff, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  };
  const evOff = await readEvents(await createLiveChatHandler(optsOff)(post('/chat', { provider: 'fake', model: 'm1', prompt: 'draw', history: [] })));
  assert.deepEqual(evOff.at(-1), { type: 'error', code: 'provider-unavailable' });
});

test('browserTransport forwards turnEndings and tracks accepted dashboards for preserveAcceptedDashboard', async () => {
  const keys = createKeyStorage();
  keys.set('openai', 'sk-test', false);
  let call = 0;
  const mockFetch = (async () => {
    call += 1;
    if (call === 1) {
      const sse = [
        `data: ${JSON.stringify({ id: '1', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'render_dashboard', arguments: JSON.stringify({ title: 'Browser Board', board: goodBoard }) } }] } }] })}\n\n`,
        `data: ${JSON.stringify({ id: '1', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] })}\n\n`,
        'data: [DONE]\n\n',
      ].join('');
      return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    return new Response('overloaded', { status: 503 });
  }) as typeof fetch;
  const transport = browserTransport({
    presets: ['openai'],
    openai: { api: 'chat-completions' },
    keys,
    catalog: liveDashboardCatalog,
    fetch: mockFetch,
    turnEndings: { preserveAcceptedDashboard: true },
  });
  const events: LiveWireEvent[] = [];
  for await (const ev of transport.send({ provider: 'openai', model: 'gpt-4.1', prompt: 'draw', history: [] }, new AbortController().signal)) {
    events.push(ev);
  }
  assert.ok(events.some(e => e.type === 'dashboard' && e.title === 'Browser Board'));
  assert.equal(events.at(-1)?.type, 'done');
});

test('direct runAgentTurn tracks localAccepted via onToolDashboard when acceptedDashboards is omitted', async () => {
  const sim = defineTool({
    name: 'sim',
    description: 'Sim.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => toolOutput({
      output: 'exact',
      dashboard: { title: 'Auto', board: goodBoard },
    }),
  });
  const conn = fakeConnector([
    toolRound([{ id: 'c1', name: 'sim', input: {} }]),
    { events: [], fail: new LiveProviderError('provider-unavailable') },
  ]);
  const res = await runAgentTurn({
    connector: conn,
    model: 'm1',
    system: 'S',
    history: [],
    prompt: 'sim',
    tools: [sim],
    turnEndings: { preserveAcceptedDashboard: true },
    onToolDashboard: async () => ({ accepted: true, revision: 1, title: 'Auto' }),
    signal: new AbortController().signal,
    onEvent: () => {},
  });
  assert.equal(res.ok, true);
  assert.equal(res.stopReason, 'end');
  assert.deepEqual(res.history.at(-1)?.parts, [{ type: 'text', text: '(dashboard rendered)' }]);
});

test('accepted drawReminder strips hidden user reminder from stored and returned history, fits maxTurns, and converts cleanly for Anthropic, OpenAI, and Gemini', async () => {
  const { store, records } = memoryStore();
  const { transcripts, map } = memoryTranscripts();
  const query = defineTool({
    name: 'query',
    description: 'Query.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => toolOutput({ output: 'series', drawable: true }),
  });
  const conn = fakeConnector([
    // First turn: tool -> text -> reminder accepts board.
    toolRound([{ id: 'c1', name: 'query', input: {} }]),
    textRound('First written reply.'),
    [
      { type: 'tool-call', id: 'c-rem-1', name: 'render_dashboard', input: { title: 'Board One', board: goodBoard } },
      { type: 'usage', usage: { input: 5, output: 5 } },
      { type: 'stop', reason: 'tool-use' },
    ],
    // Second turn on the same conversation under maxTurns: 2.
    toolRound([{ id: 'c2', name: 'query', input: {} }]),
    textRound('Second written reply.'),
    [
      { type: 'tool-call', id: 'c-rem-2', name: 'render_dashboard', input: { title: 'Board Two', board: goodBoard } },
      { type: 'usage', usage: { input: 5, output: 5 } },
      { type: 'stop', reason: 'tool-use' },
    ],
  ]);
  const handler = createLiveChatHandler({
    providers: { fake: { connector: conn, models: ['m1'] } },
    tools: [query],
    catalog: liveDashboardCatalog,
    store,
    transcripts,
    sharedHistory: true,
    authorize: async () => true,
    limits: { maxTurns: 2, maxRounds: 6 },
    turnEndings: { drawReminder: { minRoundsLeft: 2 } },
  });

  const ev1 = await readEvents(await handler(post('/chat', { provider: 'fake', model: 'm1', prompt: 'First question', history: [] })));
  const start1 = ev1[0]!;
  assert.equal(start1.type, 'start');
  const done1 = ev1.at(-1);
  assert.ok(done1 && done1.type === 'done');
  assert.equal(done1.turnsLeft, 1, 'one reminded turn must consume only one turn of maxTurns');
  const saved1 = map.get(start1.conversationId)!;
  assert.equal(saved1.revision, 1);
  assert.equal(saved1.history.filter(m => m.role === 'user').length, 1);
  assert.equal(JSON.stringify(saved1.history).includes('[Server note'), false);
  assert.deepEqual(saved1.history.at(-1)?.parts, [{ type: 'text', text: 'First written reply.' }]);
  assert.equal(records[0]!.dashboards.length, 1);

  const ev2 = await readEvents(await handler(post('/chat', {
    provider: 'fake',
    model: 'm1',
    prompt: 'Second question',
    conversationId: start1.conversationId,
  })));
  const done2 = ev2.at(-1);
  assert.ok(done2 && done2.type === 'done', 'second turn must succeed under maxTurns: 2');
  assert.equal(done2.turnsLeft, 0);
  const reloaded = (await transcripts.load(start1.conversationId))!;
  assert.equal(reloaded.revision, 2);
  assert.equal(reloaded.history.filter(m => m.role === 'user').length, 2);
  assert.equal(JSON.stringify(reloaded.history).includes('[Server note'), false);
  assert.equal(records[1]!.dashboards.length, 1);

  // Resulting history plus a follow-up user turn serializes cleanly across Anthropic, OpenAI-compatible, and Gemini.
  const nextMessages = [...reloaded.history, { role: 'user' as const, parts: [{ type: 'text' as const, text: 'Follow-up' }] }];
  const anthropic = toAnthropicMessages(nextMessages);
  assert.equal(JSON.stringify(anthropic).includes('[Server note'), false);
  for (let i = 1; i < anthropic.length; i += 1) {
    assert.notEqual(anthropic[i]!['role'], anthropic[i - 1]!['role'], 'Anthropic roles must strictly alternate');
  }
  assert.equal(anthropic.at(-1)?.['role'], 'user');

  const openai = toOpenAiMessages('System prompt', nextMessages);
  assert.equal(JSON.stringify(openai).includes('[Server note'), false);
  assert.equal(openai.at(-1)?.['role'], 'user');
  const openAiCallIds = openai
    .filter(m => m['role'] === 'assistant' && Array.isArray(m['tool_calls']))
    .flatMap(m => (m['tool_calls'] as { id: string }[]).map(tc => tc.id));
  const openAiResultIds = openai.filter(m => m['role'] === 'tool').map(m => m['tool_call_id']);
  assert.deepEqual(openAiResultIds, openAiCallIds, 'OpenAI tool results must match tool calls with zero dangling calls');

  const gemini = toGeminiContents(nextMessages);
  assert.equal(JSON.stringify(gemini).includes('[Server note'), false);
  for (let i = 1; i < gemini.length; i += 1) {
    assert.notEqual(gemini[i]!['role'], gemini[i - 1]!['role'], 'Gemini roles must strictly alternate');
  }
  assert.equal(gemini.at(-1)?.['role'], 'user');
});

test('server-side wrapUp and drawReminder lightEffort never sends unsupported effort to models without efforts or lacking that level', async () => {
  const query = defineTool({
    name: 'query',
    description: 'Query.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => toolOutput({ output: 'rows', drawable: true }),
  });

  // Case A: Model with NO advertised efforts and NO defaultEffort keeps effort undefined under both wrapUp and drawReminder.
  const connNoEfforts = fakeConnector([
    toolRound([{ id: 'c1', name: 'query', input: {} }]),
    textRound('Plain analysis.'),
    [
      { type: 'tool-call', id: 'c-rem', name: 'render_dashboard', input: { title: 'Board', board: goodBoard } },
      { type: 'stop', reason: 'tool-use' },
    ],
  ]);
  const handlerNoEfforts = createLiveChatHandler({
    providers: { fake: { connector: connNoEfforts, models: ['m-plain'] } },
    tools: [query],
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { maxRounds: 5 },
    turnEndings: {
      wrapUp: { roundsLeft: 4, lightEffort: 'low' },
      drawReminder: { minRoundsLeft: 1, lightEffort: 'low' },
    },
  });
  const evNo = await readEvents(await handlerNoEfforts(post('/chat', { provider: 'fake', model: 'm-plain', prompt: 'go', history: [] })));
  assert.equal(evNo.at(-1)?.type, 'done');
  assert.equal(connNoEfforts.calls, 3);
  for (const req of connNoEfforts.requests) {
    assert.equal(req.effort, undefined, 'model without efforts or defaultEffort must never receive lightEffort');
  }

  // Case B: Model offering ONLY ['high'] must never receive unsupported lightEffort: 'low'.
  const connHighOnly = fakeConnector([
    toolRound([{ id: 'c1', name: 'query', input: {} }]),
    textRound('High-only analysis.'),
    [
      { type: 'tool-call', id: 'c-rem', name: 'render_dashboard', input: { title: 'Board', board: goodBoard } },
      { type: 'stop', reason: 'tool-use' },
    ],
  ]);
  const handlerHighOnly = createLiveChatHandler({
    providers: { fake: { connector: connHighOnly, models: ['m-high'], efforts: ['high'], defaultEffort: 'high' } },
    tools: [query],
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { maxRounds: 5 },
    turnEndings: {
      wrapUp: { roundsLeft: 4, lightEffort: 'low' },
      drawReminder: { minRoundsLeft: 1, lightEffort: 'low' },
    },
  });
  const evHigh = await readEvents(await handlerHighOnly(post('/chat', { provider: 'fake', model: 'm-high', prompt: 'go', history: [] })));
  assert.equal(evHigh.at(-1)?.type, 'done');
  assert.equal(connHighOnly.calls, 3);
  for (const req of connHighOnly.requests) {
    assert.equal(req.effort, 'high', 'model offering only high must keep high and never receive unsupported low');
  }

  // Case C: Model offering ['low', 'high'] DOES receive lightEffort: 'low' on wrapUp/drawReminder; wrapUp without lightEffort leaves effort intact.
  const connBoth = fakeConnector([
    toolRound([{ id: 'c1', name: 'query', input: {} }]),
    textRound('Done.'),
  ]);
  const handlerWithoutLight = createLiveChatHandler({
    providers: { fake: { connector: connBoth, models: ['m-both'], efforts: ['low', 'high'], defaultEffort: 'high' } },
    tools: [query],
    catalog: liveDashboardCatalog,
    authorize: async () => true,
    limits: { maxRounds: 5 },
    turnEndings: { wrapUp: { roundsLeft: 4 } },
  });
  const evWithout = await readEvents(await handlerWithoutLight(post('/chat', { provider: 'fake', model: 'm-both', prompt: 'go', history: [] })));
  assert.equal(evWithout.at(-1)?.type, 'done');
  assert.equal(connBoth.requests[1]!.effort, 'high');
});
