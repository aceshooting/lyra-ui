import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { fakeConnector, textRound, toolRound } from '../test/fake-connector.js';
import { browserTransport } from './browser-transport.js';
import { renderDashboardTool, type DashboardToolResult, type LiveDashboardCheckContext, type LiveDashboardCheckResult } from './dashboard-tools.js';
import type { ConversationStore, HistoryRecord } from './history.js';
import { createKeyStorage } from './key-storage.js';
import { runAgentTurn } from './loop.js';
import { readNdjson } from './ndjson.js';
import { protocolStreamErrors } from './protocol.js';
import { createRequestExtensions } from './request-extensions.js';
import { createLiveChatHandler, type LiveHandlerOptions, type LiveTranscript } from './server.js';
import { defineTool, isToolOutput, runTool, toolOutput, type LiveTool } from './tools.js';
import type { JsonValue, LivePart, LiveWireEvent } from './types.js';

const BASE = 'https://app.example/api/live';
const objectSchema = { type: 'object', properties: {}, additionalProperties: false } as const;

const stat = { id: 's1', type: 'stat', props: { label: 'Paris', value: 8 } };
const goodBoard: JsonValue = {
  id: 'board',
  type: 'board',
  children: [
    { id: 'kpis', type: 'metric-row', children: [stat, { id: 's2', type: 'stat', props: { label: 'Lux', value: 4 } }] },
    {
      id: 'p1',
      type: 'panel',
      props: { label: 'Highs', span: 'full' },
      children: [
        { id: 'c1', type: 'series-chart', props: { label: 'Daily high', type: 'line', labels: ['Mon', 'Tue'], datasets: [{ label: 'Paris', data: [9, 8] }] } },
      ],
    },
  ],
};
const lastRowBoard: JsonValue = {
  id: 'board',
  type: 'board',
  children: [
    { id: 'kpis', type: 'metric-row', children: [stat, { id: 's2', type: 'stat', props: { label: 'Lux', value: 4 } }] },
    {
      id: 'p1',
      type: 'panel',
      props: { label: 'Highs', span: 2 },
      children: [
        { id: 'c1', type: 'series-chart', props: { label: 'Daily high', type: 'line', labels: ['Mon', 'Tue'], datasets: [{ label: 'Paris', data: [9, 8] }] } },
      ],
    },
  ],
};
const invalidBoard: JsonValue = {
  id: 'board',
  type: 'board',
  children: [{ id: 'p1', type: 'panel', props: { label: 'Bad', span: 'full' }, children: [{ id: 'z1', type: 'no-such-role' }] }],
};

function validView(revision: number): JsonValue {
  return {
    version: '1',
    catalog: { id: 'lyra-reviewed+dashboard/live', version: '1' },
    surfaceId: 'live',
    revision,
    root: { id: 'board', type: 'board', children: [{ id: 'kpis', type: 'metric-row', children: [stat] }] },
  };
}

function memoryStore() {
  const records = new Map<string, HistoryRecord[]>();
  const store: ConversationStore = {
    async append(record) {
      const list = records.get(record.conversationId) ?? [];
      list.push(record);
      records.set(record.conversationId, list);
    },
    async list() { return []; },
    async read(id) { return records.get(id) ?? []; },
    async export(id) { return JSON.stringify(records.get(id) ?? []); },
    async delete(id) { records.delete(id); },
  };
  return { store, records };
}

function memoryTranscripts() {
  const transcripts = new Map<string, LiveTranscript>();
  return {
    transcripts,
    store: {
      async load(id: string) { return transcripts.get(id); },
      async save(id: string, transcript: LiveTranscript) { transcripts.set(id, transcript); },
    },
  };
}

function postJson(path: string, body: unknown): Request {
  return new Request(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ok' },
    body: JSON.stringify(body),
  });
}

async function readEvents(response: Response): Promise<LiveWireEvent[]> {
  assert.equal(response.status, 200);
  const events: LiveWireEvent[] = [];
  for await (const value of readNdjson(response.body!)) events.push(value as LiveWireEvent);
  return events;
}

async function streamWithVerdicts(
  handler: ReturnType<typeof createLiveChatHandler>,
  body: unknown,
  onCandidate: (event: Extract<LiveWireEvent, { type: 'dashboard-candidate' }>) => Promise<void>,
  context?: { extensions: ReturnType<typeof createRequestExtensions> },
): Promise<LiveWireEvent[]> {
  const response = await handler(postJson('/chat', body), context);
  assert.equal(response.status, 200);
  const events: LiveWireEvent[] = [];
  for await (const raw of readNdjson(response.body!)) {
    const event = raw as LiveWireEvent;
    events.push(event);
    if (event.type === 'dashboard-candidate') {
      await onCandidate(event);
    }
  }
  return events;
}

function makeTool(name: string, run: LiveTool['run']): LiveTool {
  return defineTool({ name, description: `${name} tool`, inputSchema: objectSchema, run });
}

test('toolOutput() brands structured outputs cleanly without colliding with plain JSON objects', async () => {
  const plain = { output: 'a', result: { rows: 1 }, summary: '1 row', dashboard: { title: 'T', board: goodBoard } };
  assert.equal(isToolOutput(plain), false);
  assert.equal(isToolOutput(null), false);
  assert.equal(isToolOutput('text'), false);
  assert.throws(() => toolOutput(null as unknown as { output: string }), TypeError);
  assert.throws(() => toolOutput({} as unknown as { output: string }), TypeError);

  const branded = toolOutput({
    output: 'preview',
    result: { columns: ['a'], rows: [[1]] },
    summary: '1 row',
    dashboard: { title: 'Board', board: goodBoard, modelNote: 'Note', verdictTimeoutMs: 500 },
    drawable: true,
  });
  assert.equal(isToolOutput(branded), true);
  assert.equal(Object.isFrozen(branded), true);
  assert.equal(branded.output, 'preview');
  assert.equal(branded.drawable, true);

  const minimal = toolOutput({ output: undefined as unknown as JsonValue });
  assert.equal(minimal.output, null);
  assert.equal('result' in minimal, false);
  assert.equal('summary' in minimal, false);
  assert.equal('dashboard' in minimal, false);
  assert.equal('drawable' in minimal, false);

  // Plain tool returning an object with keys named output/result/summary stays plain output.
  const plainTool = makeTool('plain_keys', async () => plain);
  const res = await runTool(plainTool, {}, { signal: new AbortController().signal, conversation: [] }, 1000);
  assert.deepEqual(res, { output: plain, isError: false });
  assert.equal('result' in res, false);
});

test('structured toolOutput wire emission, 384 KiB cap, 512 KiB line fallback, history exclusion, and direct /tools', async () => {
  const { store, records } = memoryStore();
  const longSummary = '😀'.repeat(120); // 240 UTF-16 code units -> cuts cleanly to 200 UTF-16 units (100 emoji)
  const bigInput200k = { payload: 'i'.repeat(200_000) };
  const bigInput560k = { payload: 'j'.repeat(560_000) };

  const connector = fakeConnector([
    toolRound([
      { id: 'c-plain', name: 'plain', input: {} },
      { id: 'c-rich', name: 'rich', input: {} },
      { id: 'c-null', name: 'null_result', input: {} },
      { id: 'c-long', name: 'long_summary', input: {} },
      { id: 'c-over', name: 'over_result', input: {} },
      { id: 'c-badjson', name: 'bad_result', input: {} },
      { id: 'c-undefjson', name: 'undef_result', input: {} },
      { id: 'c-err', name: 'err_tool', input: {} },
    ]),
    textRound('All done.'),
  ]);

  const richTool = makeTool('rich', async () => toolOutput({
    output: { preview: '2 rows' },
    result: { columns: ['city'], rows: [['Paris'], ['Lyon']] },
    summary: '2 rows',
    drawable: true,
    dashboard: { title: 'IgnoredOnDirect', board: invalidBoard },
  }));

  const handler = createLiveChatHandler({
    providers: { fake: { connector, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    basePath: '/api/live',
    authorize: () => true,
    sharedHistory: true,
    store,
    tools: [
      makeTool('plain', async () => ({ rows: 2 })),
      richTool,
      makeTool('null_result', async () => toolOutput({ output: 'ok', summary: '', result: null })),
      makeTool('long_summary', async () => toolOutput({ output: 'ok', summary: longSummary })),
      makeTool('over_result', async () => toolOutput({ output: 'compact', summary: 'capped', result: { blob: 'x'.repeat(393_300) } })),
      makeTool('bad_result', async () => toolOutput({ output: 'ok', result: { bad: 1n } as unknown as JsonValue })),
      makeTool('undef_result', async () => toolOutput({ output: 'ok', result: (() => 1) as unknown as JsonValue })),
      makeTool('err_tool', async () => { throw new Error('boom'); }),
    ],
  });

  const events = await readEvents(await handler(postJson('/chat', {
    provider: 'fake',
    model: 'm1',
    prompt: 'Run structured tools',
    conversationId: 'conv-ts-toolout-01',
    history: [],
  })));
  assert.deepEqual(protocolStreamErrors(events, 'server'), []);

  const closing = (id: string) => events.find((e): e is Extract<LiveWireEvent, { type: 'tool' }> => e.type === 'tool' && e.id === id && e.state !== 'running')!;

  assert.equal(closing('c-plain').state, 'done');
  assert.equal('result' in closing('c-plain'), false);
  assert.equal('summary' in closing('c-plain'), false);

  assert.equal(closing('c-rich').state, 'done');
  assert.equal(closing('c-rich').summary, '2 rows');
  assert.deepEqual(closing('c-rich').result, { columns: ['city'], rows: [['Paris'], ['Lyon']] });

  assert.equal(closing('c-null').summary, undefined);
  assert.equal(closing('c-null').result, null);

  assert.equal(closing('c-long').summary?.length, 200);
  assert.equal([...closing('c-long').summary!].length, 100);

  assert.equal(closing('c-over').summary, 'capped');
  assert.equal('result' in closing('c-over'), false);

  assert.equal(closing('c-badjson').state, 'done');
  assert.equal('result' in closing('c-badjson'), false);

  assert.equal(closing('c-undefjson').state, 'done');
  assert.equal('result' in closing('c-undefjson'), false);

  assert.equal(closing('c-err').state, 'error');
  assert.equal('result' in closing('c-err'), false);

  // Model saw only `output`, never `result`.
  const toolParts = connector.requests[1]!.messages.at(-1)!.parts;
  const richPart = toolParts.find((p): p is Extract<LivePart, { type: 'tool-result' }> => p.type === 'tool-result' && p.id === 'c-rich')!;
  assert.deepEqual(richPart.output, { preview: '2 rows' });

  // HistoryRecord.toolCalls excludes `result`.
  const stored = records.get('conv-ts-toolout-01')!;
  assert.equal(stored.length, 1);
  for (const call of stored[0]!.toolCalls) {
    assert.equal('result' in call, false);
  }

  // Direct POST /tools returns `{ output }` (never `result`), ignoring dashboard/summary/drawable.
  const directResp = await handler(postJson('/tools', { name: 'rich', input: {} }));
  assert.equal(directResp.status, 200);
  assert.deepEqual(await directResp.json(), { output: { preview: '2 rows' } });

  // Oversized closing `tool` line fallback: drops `result` first, then `input`.
  const bigConnector = fakeConnector([
    toolRound([
      { id: 'c1', name: 'drop_result', input: bigInput200k },
      { id: 'c2', name: 'drop_both', input: bigInput560k },
    ]),
    textRound('Done.'),
  ]);
  const bigHandler = createLiveChatHandler({
    providers: { fake: { connector: bigConnector, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    basePath: '/api/live',
    authorize: () => true,
    tools: [
      defineTool({
        name: 'drop_result',
        description: 'd',
        inputSchema: { type: 'object', properties: { payload: { type: 'string' } } },
        validate: input => ({ ok: true, value: input as JsonValue }),
        run: async () => toolOutput({ output: 'ok', summary: 'kept-input', result: { data: 'r'.repeat(360_000) } }),
      }),
      defineTool({
        name: 'drop_both',
        description: 'd',
        inputSchema: { type: 'object', properties: { payload: { type: 'string' } } },
        validate: input => ({ ok: true, value: input as JsonValue }),
        run: async () => toolOutput({ output: 'ok', summary: 'dropped-both', result: { data: 'r'.repeat(360_000) } }),
      }),
    ],
  });
  const bigEvents = await readEvents(await bigHandler(postJson('/chat', {
    provider: 'fake',
    model: 'm1',
    prompt: 'Big line',
    history: [],
  })));
  const c1 = bigEvents.find((e): e is Extract<LiveWireEvent, { type: 'tool' }> => e.type === 'tool' && e.id === 'c1' && e.state === 'done')!;
  assert.equal(c1.summary, 'kept-input');
  assert.equal('result' in c1, false);
  assert.deepEqual(c1.input, bigInput200k);

  const c2 = bigEvents.find((e): e is Extract<LiveWireEvent, { type: 'tool' }> => e.type === 'tool' && e.id === 'c2' && e.state === 'done')!;
  assert.equal(c2.summary, 'dropped-both');
  assert.equal('result' in c2, false);
  assert.equal('input' in c2, false);
});

test('server validation: host-tool auto-board ordering, acceptance note, soft-fails, renderWith, shared revision gate, and checkDashboard', async () => {
  const { store, records } = memoryStore();
  const { transcripts, store: transcriptStore } = memoryTranscripts();
  const toolErrors: Array<[string, string]> = [];
  const checkLog: Array<{ source: LiveDashboardCheckContext['source']; title: string; locale?: string; owner?: unknown; requestContext?: JsonValue; ext?: unknown; convLen: number }> = [];
  const extKey = Symbol('workspace');

  const connector = fakeConnector([
    toolRound([
      { id: 'c-ok', name: 'sim_ok', input: {} },
      { id: 'c-prov', name: 'sim_warn', input: {} },
      { id: 'c-badenv', name: 'sim_bad_env', input: {} },
      { id: 'c-badenv-types', name: 'sim_bad_env_types', input: {} },
      { id: 'c-badenv-arr', name: 'sim_bad_env_arr', input: {} },
      { id: 'c-badboard', name: 'sim_bad_board', input: {} },
      { id: 'c-rej', name: 'sim_check_reject', input: {} },
      { id: 'c-rd-rej', name: 'render_dashboard', input: { title: 'Needs Fix', board: goodBoard } },
    ]),
    toolRound([
      { id: 'c-rd-ok', name: 'render_dashboard', input: { title: 'Model Followup', board: goodBoard } },
    ]),
    textRound('All rendered.'),
  ]);

  const handler = createLiveChatHandler({
    providers: { fake: { connector, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    basePath: '/api/live',
    authorize: () => true,
    identify: () => 'alice',
    store,
    transcripts: transcriptStore,
    renderWith: { warnings: true },
    onToolError: (err, name) => {
      toolErrors.push([name, err instanceof Error ? err.message : String(err)]);
    },
    checkDashboard: async (ctx) => {
      // Mutate cloned board and requestContext to prove isolation.
      (ctx.board as Record<string, unknown>)['mutated'] = true;
      if (ctx.requestContext && typeof ctx.requestContext === 'object' && !Array.isArray(ctx.requestContext)) {
        (ctx.requestContext as Record<string, unknown>)['mutated'] = true;
      }
      checkLog.push({
        source: ctx.source,
        title: ctx.title,
        locale: ctx.locale,
        owner: ctx.owner,
        requestContext: ctx.requestContext,
        ext: ctx.extensions?.get(extKey),
        convLen: ctx.conversation.length,
      });
      if (ctx.source.kind === 'render-tool' && ctx.title === 'Needs Fix') {
        return { ok: false, repair: 'Use 0..1 ratios.' };
      }
      if (ctx.source.kind === 'host-tool' && ctx.source.tool === 'sim_check_reject') {
        return { ok: false, repair: 'Doubled percentage in host builder.' };
      }
      return { ok: true };
    },
    tools: [
      makeTool('sim_ok', async () => toolOutput({
        output: { total: 42 },
        summary: '42 items',
        result: { columns: ['k'], rows: [[42]] },
        dashboard: { title: '  Forecast  ', board: JSON.stringify(goodBoard), modelNote: 'Series 0 is Q1.' },
      })),
      makeTool('sim_warn', async () => toolOutput({
        output: 'warn-base',
        dashboard: { title: 'Provisional', board: lastRowBoard },
      })),
      makeTool('sim_bad_env', async () => toolOutput({
        output: 'bad-env-out',
        dashboard: { title: '   ', board: goodBoard },
      })),
      makeTool('sim_bad_env_types', async () => toolOutput({
        output: 'bad-types-out',
        dashboard: { title: 42 as unknown as string, board: goodBoard },
      })),
      makeTool('sim_bad_env_arr', async () => toolOutput({
        output: 'bad-arr-out',
        dashboard: { title: 'ArrayBoard', board: [1, 2] },
      })),
      makeTool('sim_bad_board', async () => toolOutput({
        output: 'bad-board-out',
        dashboard: { title: 'Bad', board: invalidBoard },
      })),
      makeTool('sim_check_reject', async () => toolOutput({
        output: 'rej-out',
        summary: 'kept',
        result: { kept: true },
        dashboard: { title: 'Rejected Auto', board: goodBoard },
      })),
    ],
  });

  const ext = createRequestExtensions(new Map([[extKey, 'ws-1']]));
  const events = await readEvents(await handler(postJson('/chat', {
    provider: 'fake',
    model: 'm1',
    prompt: 'Simulate',
    locale: 'fr-fr',
    context: { scenario: 'base' },
  }), { extensions: ext }));

  assert.deepEqual(protocolStreamErrors(events, 'server'), []);
  assert.equal(events.at(-1)?.type, 'done');

  // Ordering: dashboards appear strictly between running and closing tool events.
  const dashboards = events.filter((e): e is Extract<LiveWireEvent, { type: 'dashboard' }> => e.type === 'dashboard');
  assert.equal(dashboards.length, 3);
  assert.deepEqual(dashboards.map(d => (d.view as { revision: number }).revision), [1, 2, 3]);
  assert.equal(dashboards.some(d => d.title === 'Forecast' && !d.provisional), true);
  assert.equal(dashboards.some(d => d.title === 'Provisional' && d.provisional === true), true);
  assert.equal(dashboards.some(d => d.title === 'Model Followup'), true);
  // Cloned board mutation did not leak into emitted view.
  assert.equal(JSON.stringify(dashboards).includes('mutated'), false);

  // Acceptance notes in the second model request.
  const r2Parts = connector.requests[1]!.messages.at(-1)!.parts;
  const partOf = (id: string) => r2Parts.find((p): p is Extract<LivePart, { type: 'tool-result' }> => p.type === 'tool-result' && p.id === id)!;
  assert.equal(
    partOf('c-ok').output,
    '{"total":42}\n\n[Dashboard revision 1 (Forecast) was rendered automatically from these results. Series 0 is Q1. Do not redraw the same summary; call render_dashboard only if the user asked for a different view.]',
  );
  assert.equal(
    partOf('c-prov').output,
    'warn-base\n\n[Dashboard revision 2 (Provisional) was rendered automatically from these results. Do not redraw the same summary; call render_dashboard only if the user asked for a different view.]',
  );
  assert.equal(partOf('c-badenv').output, 'bad-env-out');
  assert.equal(partOf('c-badenv-types').output, 'bad-types-out');
  assert.equal(partOf('c-badenv-arr').output, 'bad-arr-out');
  assert.equal(partOf('c-badboard').output, 'bad-board-out');
  assert.equal(partOf('c-rej').output, 'rej-out');
  assert.equal(partOf('c-rd-rej').isError, true);
  assert.equal(partOf('c-rd-rej').output, 'Use 0..1 ratios.');

  // HostTool reject reported via onToolError without failing tool.
  assert.deepEqual(toolErrors, [['sim_check_reject', 'Doubled percentage in host builder.']]);
  const rejEvent = events.find((e): e is Extract<LiveWireEvent, { type: 'tool' }> => e.type === 'tool' && e.id === 'c-rej' && e.state !== 'running')!;
  assert.equal(rejEvent.state, 'done');
  assert.equal(rejEvent.summary, 'kept');
  assert.deepEqual(rejEvent.result, { kept: true });

  // Check context passed to checkDashboard.
  assert.ok(checkLog.length >= 4);
  for (const entry of checkLog) {
    assert.equal(entry.owner, 'alice');
    assert.equal(entry.locale, 'fr-FR');
    assert.equal(entry.ext, 'ws-1');
    assert.ok(entry.convLen >= 2);
  }

  // Persisted to both HistoryRecord and TranscriptStore.
  const start = events[0] as Extract<LiveWireEvent, { type: 'start' }>;
  assert.equal(records.get(start.conversationId)![0]!.dashboards.length, 3);
  assert.equal(transcripts.get(start.conversationId)!.revision, 3);
});

test('client validation: host-tool candidate ordering, verdict timeout soft-fail, parallel revision gate, and checkDashboard', async () => {
  const { store, records } = memoryStore();
  const toolErrors: Array<[string, string]> = [];
  const connector = fakeConnector([
    toolRound([
      { id: 'c-sim-1', name: 'sim_1', input: {} },
      { id: 'c-sim-2', name: 'sim_2', input: {} },
      { id: 'c-to', name: 'sim_timeout', input: {} },
      { id: 'c-rej-client', name: 'sim_client_reject', input: {} },
      { id: 'c-rej-host', name: 'sim_host_reject', input: {} },
      { id: 'c-huge', name: 'sim_huge', input: {} },
      { id: 'c-badenv', name: 'sim_bad_env', input: {} },
      { id: 'c-rd', name: 'render_dashboard', input: { title: 'Model Board', board: goodBoard } },
    ]),
    textRound('Client validated.'),
  ]);

  const handler = createLiveChatHandler({
    providers: { fake: { connector, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    basePath: '/api/live',
    authorize: () => true,
    sharedHistory: true,
    dashboardValidation: 'client',
    store,
    limits: { toolTimeoutMs: 2000 },
    onToolError: (err, name) => { toolErrors.push([name, err instanceof Error ? err.message : String(err)]); },
    checkDashboard: ctx => {
      if (ctx.source.kind === 'host-tool' && ctx.source.tool === 'sim_host_reject') {
        return { ok: false, repair: '   ' }; // blank repair falls back to default message
      }
      return { ok: true };
    },
    tools: [
      makeTool('sim_1', async () => toolOutput({
        output: 'one',
        dashboard: { title: 'Auto 1', board: goodBoard },
      })),
      makeTool('sim_2', async () => toolOutput({
        output: 'two',
        dashboard: { title: 'Auto 2', board: goodBoard, modelNote: 'Note 2.' },
      })),
      makeTool('sim_timeout', async () => toolOutput({
        output: 'timed',
        summary: 'still-done',
        dashboard: { title: 'Slow', board: goodBoard, verdictTimeoutMs: 60 },
      })),
      makeTool('sim_client_reject', async () => toolOutput({
        output: 'rejected-by-client',
        dashboard: { title: 'RejectMe', board: goodBoard },
      })),
      makeTool('sim_host_reject', async () => toolOutput({
        output: 'host-rej',
        dashboard: { title: 'HostRej', board: goodBoard },
      })),
      makeTool('sim_huge', async () => toolOutput({
        output: 'huge-out',
        dashboard: { title: 'Huge', board: { id: 'b', type: 'board', blob: 'x'.repeat(530_000) } },
      })),
      makeTool('sim_bad_env', async () => toolOutput({
        output: 'bad-env',
        dashboard: { title: 'Bad', board: '{not json' },
      })),
    ],
  });

  const seenRevisions: number[] = [];
  const events = await streamWithVerdicts(
    handler,
    { provider: 'fake', model: 'm1', prompt: 'Client boards', conversationId: 'conv-client-auto', history: [] },
    async candidate => {
      if (candidate.callId === 'c-to') return; // let verdictTimeoutMs expire
      if (candidate.callId === 'c-rej-client') {
        const resp = await handler(postJson('/dashboard-result', {
          turnId: candidate.turnId,
          callId: candidate.callId,
          ok: false,
          repairMessage: 'Nope',
        }));
        assert.equal(resp.status, 204);
        return;
      }
      seenRevisions.push(candidate.revision);
      const resp = await handler(postJson('/dashboard-result', {
        turnId: candidate.turnId,
        callId: candidate.callId,
        ok: true,
        view: validView(candidate.revision),
      }));
      assert.equal(resp.status, 204);
    },
  );

  assert.deepEqual(protocolStreamErrors(events, 'client'), []);
  assert.equal(events.at(-1)?.type, 'done');
  assert.deepEqual(seenRevisions, [1, 2, 3]);
  assert.deepEqual(toolErrors, [['sim_host_reject', 'The dashboard did not pass validation.']]);

  // Every soft-failed host tool still finished with state 'done' and original output.
  const r2Parts = connector.requests[1]!.messages.at(-1)!.parts;
  const partOf = (id: string) => r2Parts.find((p): p is Extract<LivePart, { type: 'tool-result' }> => p.type === 'tool-result' && p.id === id)!;
  assert.equal(partOf('c-to').output, 'timed');
  assert.equal(partOf('c-rej-client').output, 'rejected-by-client');
  assert.equal(partOf('c-rej-host').output, 'host-rej');
  assert.equal(partOf('c-huge').output, 'huge-out');
  assert.equal(partOf('c-badenv').output, 'bad-env');
  assert.match(String(partOf('c-sim-1').output), /^one\n\n\[Dashboard revision \d+ \(Auto 1\) was rendered automatically/u);
  assert.match(String(partOf('c-sim-2').output), /Note 2\./u);
  assert.equal(records.get('conv-client-auto')![0]!.dashboards.length, 3);
});

test('checkDashboard fail-closed: abort, throw, malformed return, non-cloneable board, and client-mode reject/abort', async () => {
  const cases: Array<{
    label: string;
    validation: 'server' | 'client';
    source: 'render' | 'host';
    checker: (ctx: LiveDashboardCheckContext, signal: AbortSignal) => Promise<LiveDashboardCheckResult> | LiveDashboardCheckResult;
    expectedError: string;
  }> = [
    { label: 'server render abort forbidden', validation: 'server', source: 'render', checker: () => ({ ok: false, abort: true, code: 'forbidden' }), expectedError: 'forbidden' },
    { label: 'server host abort refusal', validation: 'server', source: 'host', checker: () => ({ ok: false, abort: true, code: 'refusal' }), expectedError: 'refusal' },
    { label: 'client render abort forbidden', validation: 'client', source: 'render', checker: () => ({ ok: false, abort: true, code: 'forbidden' }), expectedError: 'forbidden' },
    { label: 'client host abort default code', validation: 'client', source: 'host', checker: () => ({ ok: false, abort: true }), expectedError: 'failed' },
    { label: 'invalid abort code falls back to failed', validation: 'server', source: 'render', checker: () => ({ ok: false, abort: true, code: 'bogus-code' as never }), expectedError: 'failed' },
    { label: 'sync throw fails closed', validation: 'server', source: 'host', checker: () => { throw new Error('checker crash'); }, expectedError: 'failed' },
    { label: 'async reject fails closed', validation: 'client', source: 'render', checker: async () => { throw new Error('async crash'); }, expectedError: 'failed' },
    { label: 'malformed null fails closed', validation: 'server', source: 'render', checker: () => null as unknown as LiveDashboardCheckResult, expectedError: 'failed' },
    { label: 'malformed extra key on ok:true fails closed', validation: 'server', source: 'render', checker: () => ({ ok: true, extra: 1 }) as unknown as LiveDashboardCheckResult, expectedError: 'failed' },
    { label: 'malformed missing repair on ok:false fails closed', validation: 'server', source: 'host', checker: () => ({ ok: false }) as unknown as LiveDashboardCheckResult, expectedError: 'failed' },
    { label: 'malformed extra key on abort fails closed', validation: 'server', source: 'host', checker: () => ({ ok: false, abort: true, extra: 1 }) as unknown as LiveDashboardCheckResult, expectedError: 'failed' },
    { label: 'malformed extra key on reject fails closed', validation: 'server', source: 'render', checker: () => ({ ok: false, repair: 'x', extra: 1 }) as unknown as LiveDashboardCheckResult, expectedError: 'failed' },
  ];

  for (const c of cases) {
    let siblingAborted = false;
    const calls: Array<{ id: string; name: string; input: JsonValue }> = c.source === 'render'
      ? [{ id: 'c1', name: 'render_dashboard', input: { title: 'T', board: goodBoard } }, { id: 'c2', name: 'waiter', input: {} }]
      : [{ id: 'c1', name: 'auto_tool', input: {} }, { id: 'c2', name: 'waiter', input: {} }];
    const connector = fakeConnector([toolRound(calls), textRound('never')]);
    const opts: LiveHandlerOptions = {
      providers: { fake: { connector, models: ['m1'] } },
      catalog: liveDashboardCatalog,
      basePath: '/api/live',
      authorize: () => true,
      dashboardValidation: c.validation,
      checkDashboard: c.checker,
      tools: [
        makeTool('auto_tool', async () => toolOutput({ output: 'x', dashboard: { title: 'T', board: goodBoard } })),
        makeTool('waiter', async (_in, ctx) => new Promise(resolve => {
          ctx.signal.addEventListener('abort', () => { siblingAborted = true; resolve('stopped'); }, { once: true });
        })),
      ],
    };
    const handler = createLiveChatHandler(opts);
    const events = await readEvents(await handler(postJson('/chat', { provider: 'fake', model: 'm1', prompt: c.label, history: [] })));
    assert.equal(events.some(e => e.type === 'dashboard' || e.type === 'dashboard-candidate'), false, c.label);
    assert.deepEqual(events.at(-1), { type: 'error', code: c.expectedError }, c.label);
    assert.equal(siblingAborted, true, `${c.label}: sibling aborted`);
  }

  // Client-mode render_dashboard reject returns guided error to model so the second model request succeeds.
  let clientAttempts = 0;
  const retryConn = fakeConnector([
    toolRound([{ id: 'r1', name: 'render_dashboard', input: { title: 'Bad', board: goodBoard } }]),
    textRound('Got guided error.'),
  ]);
  const clientHandler = createLiveChatHandler({
    providers: { fake: { connector: retryConn, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    basePath: '/api/live',
    authorize: () => true,
    dashboardValidation: 'client',
    checkDashboard: () => {
      clientAttempts += 1;
      return { ok: false, repair: 'Fix units.', abort: false };
    },
  });
  const retryEvents = await readEvents(await clientHandler(postJson('/chat', { provider: 'fake', model: 'm1', prompt: 'Retry', history: [] })));
  assert.equal(clientAttempts, 1);
  assert.equal(retryEvents.some(e => e.type === 'dashboard-candidate'), false);
  const r1 = retryEvents.find((e): e is Extract<LiveWireEvent, { type: 'tool' }> => e.type === 'tool' && e.id === 'r1' && e.state === 'error')!;
  assert.equal(r1.summary, 'Fix units.');

  // Non-cloneable board inside host tool fails closed as terminal 'failed'.
  const badBoardConn = fakeConnector([toolRound([{ id: 'c1', name: 'fn_board', input: {} }]), textRound('never')]);
  const badBoardHandler = createLiveChatHandler({
    providers: { fake: { connector: badBoardConn, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    basePath: '/api/live',
    authorize: () => true,
    checkDashboard: () => ({ ok: true }),
    tools: [
      makeTool('fn_board', async () => toolOutput({
        output: 'ok',
        dashboard: { title: 'Bad', board: { id: 'b', fn: () => 1 } as unknown as JsonValue },
      })),
    ],
  });
  const badBoardEvents = await readEvents(await badBoardHandler(postJson('/chat', { provider: 'fake', model: 'm1', prompt: 'Bad clone', history: [] })));
  assert.deepEqual(badBoardEvents.at(-1), { type: 'error', code: 'failed' });

  // Standalone renderDashboardTool with checkDashboard (reject & accept) + pre-aborted signal.
  const accepted: DashboardToolResult[] = [];
  let rev = 0;
  const standalone = renderDashboardTool(liveDashboardCatalog, {
    surfaceId: 'live',
    nextRevision: () => rev + 1,
    onDashboard: d => { rev += 1; accepted.push(d); },
    checkDashboard: ctx => (ctx.title === 'No' ? { ok: false, repair: 'Denied' } : { ok: true }),
  });
  const denied = await runTool(standalone, { title: 'No', board: goodBoard }, { signal: new AbortController().signal, conversation: [] }, 1000);
  assert.equal(denied.isError, true);
  assert.equal(denied.output, 'Denied');
  const okStandalone = await runTool(standalone, { title: 'Yes', board: goodBoard }, { signal: new AbortController().signal, conversation: [] }, 1000);
  assert.equal(okStandalone.isError, false);
  assert.equal(accepted.length, 1);

  // Aborting while checkDashboard is awaiting settles cleanly as 'aborted'.
  const ac = new AbortController();
  const slowCheckConn = fakeConnector([toolRound([{ id: 'c1', name: 'auto', input: {} }]), textRound('never')]);
  const slowCheckHandler = createLiveChatHandler({
    providers: { fake: { connector: slowCheckConn, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    basePath: '/api/live',
    authorize: () => true,
    checkDashboard: (_ctx, sig) => new Promise(resolve => {
      ac.abort();
      sig.addEventListener('abort', () => resolve({ ok: true }), { once: true });
    }),
    tools: [makeTool('auto', async () => toolOutput({ output: 'ok', dashboard: { title: 'T', board: goodBoard } }))],
  });
  const abortReq = new Request(`${BASE}/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ok' },
    body: JSON.stringify({ provider: 'fake', model: 'm1', prompt: 'Abort check', history: [] }),
    signal: ac.signal,
  });
  const abortedEvents = await readEvents(await slowCheckHandler(abortReq));
  assert.deepEqual(abortedEvents.at(-1), { type: 'error', code: 'aborted' });

  // Non-DashboardAbortError thrown from onToolDashboard propagates and fails turn with 'failed'.
  const loopErr = await runAgentTurn({
    connector: fakeConnector([toolRound([{ id: 'c1', name: 'auto', input: {} }]), textRound('never')]),
    model: 'm1',
    system: 'sys',
    history: [],
    prompt: 'hi',
    tools: [makeTool('auto', async () => toolOutput({ output: 'ok', dashboard: { title: 'T', board: goodBoard } }))],
    signal: new AbortController().signal,
    onToolDashboard: async () => { throw new Error('unexpected pipeline bug'); },
    onEvent() {},
  });
  assert.equal(loopErr.ok, false);
  assert.equal(loopErr.error, 'failed');

  // Aborting signal after onToolDashboard resolves discards the tool output cleanly.
  const ac2 = new AbortController();
  const loopAbortAfter = await runAgentTurn({
    connector: fakeConnector([toolRound([{ id: 'c1', name: 'auto', input: {} }]), textRound('never')]),
    model: 'm1',
    system: 'sys',
    history: [],
    prompt: 'hi',
    tools: [makeTool('auto', async () => toolOutput({ output: 'ok', dashboard: { title: 'T', board: goodBoard } }))],
    signal: ac2.signal,
    onToolDashboard: async () => {
      ac2.abort();
      return { accepted: true, revision: 1, title: 'T' };
    },
    onEvent() {},
  });
  assert.equal(loopAbortAfter.ok, false);
  assert.equal(loopAbortAfter.error, 'aborted');

  // Server-mode gate abort while queued (and pre-aborted inside gate).
  const { createServerDashboardPipeline, createDashboardGate } = await import('./dashboard-tools.js');
  const pipeline = createServerDashboardPipeline(liveDashboardCatalog, {
    surfaceId: 'live',
    nextRevision: () => 1,
    onDashboard() {},
  });
  const selfAborted = await pipeline.tool.run(
    { title: 'AbortSelf', board: goodBoard },
    { signal: AbortSignal.abort(), conversation: [] },
  ).then(() => 'ok', (e: unknown) => (e instanceof Error ? e.message : String(e)));
  assert.equal(selfAborted, 'tool aborted');

  const hostTooLong = await pipeline.onToolDashboard({
    callId: 'c1',
    tool: 'sim',
    dashboard: { title: 'x'.repeat(121), board: goodBoard },
    ctx: { signal: new AbortController().signal, conversation: [] },
  });
  assert.deepEqual(hostTooLong, { accepted: false });

  const hostPreAborted = await pipeline.onToolDashboard({
    callId: 'c2',
    tool: 'sim',
    dashboard: { title: 'Ok', board: goodBoard },
    ctx: { signal: AbortSignal.abort(), conversation: [] },
  });
  assert.deepEqual(hostPreAborted, { accepted: false });

  // Gate held while a second waiter aborts asynchronously.
  let holdGate!: () => void;
  const gateHeld = new Promise<void>(resolve => { holdGate = resolve; });
  const acWaiter = new AbortController();
  const sharedGate = createDashboardGate();
  const holdPromise = sharedGate(new Promise<'ended'>(() => undefined), () => gateHeld);
  const waiterEnd = new Promise<'ended'>(resolve => {
    acWaiter.signal.addEventListener('abort', () => resolve('ended'), { once: true });
  });
  const waiterPromise = sharedGate(waiterEnd, () => 'never');
  acWaiter.abort();
  assert.deepEqual(await waiterPromise, { ran: false });
  holdGate();
  assert.deepEqual(await holdPromise, { ran: true, value: undefined });
});

test('browserTransport: explicit result override, 64 KiB plain fallback, host-tool auto-dashboard, and checkDashboard', async () => {
  const { store, records } = memoryStore();
  const keys = createKeyStorage({ namespace: 'lyra-live-browser-toolout', session: null, local: null });
  keys.set('custom', 'k', false);

  const sse = (chunks: unknown[]) => new Response(
    `${chunks.map(c => `data: ${JSON.stringify(c)}\n\n`).join('')}data: [DONE]\n\n`,
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );
  let callNum = 0;
  const fakeFetch = (async () => {
    callNum += 1;
    if (callNum === 1) {
      return sse([
        {
          choices: [{
            delta: {
              tool_calls: [
                { index: 0, id: 'c-plain', type: 'function', function: { name: 'plain_data', arguments: '{}' } },
                { index: 1, id: 'c-bigres', type: 'function', function: { name: 'explicit_100k', arguments: '{}' } },
                { index: 2, id: 'c-overres', type: 'function', function: { name: 'explicit_over', arguments: '{}' } },
                { index: 3, id: 'c-auto', type: 'function', function: { name: 'auto_board', arguments: '{}' } },
                { index: 4, id: 'c-auto-rej', type: 'function', function: { name: 'auto_reject', arguments: '{}' } },
              ],
            },
            finish_reason: null,
          }],
        },
        { choices: [{ delta: {}, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 10, completion_tokens: 5 } },
      ]);
    }
    return sse([
      { choices: [{ delta: { content: 'Done in browser.' }, finish_reason: null }] },
      { choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 15, completion_tokens: 4 } },
    ]);
  }) as typeof fetch;

  const checkedSources: LiveDashboardCheckContext['source'][] = [];
  const toolErrors: string[] = [];
  const transport = browserTransport({
    presets: ['custom'],
    baseUrls: { custom: 'http://localhost:8080/v1' },
    keys,
    catalog: liveDashboardCatalog,
    history: store,
    fetch: fakeFetch,
    onToolError: (_err, name) => { toolErrors.push(name); },
    checkDashboard: ctx => {
      checkedSources.push(ctx.source);
      if (ctx.title === 'RejectInBrowser') return { ok: false, repair: 'Rejected in browser.' };
      return { ok: true };
    },
    tools: [
      makeTool('plain_data', async () => ({ columns: ['x'], rows: [[1]] })),
      makeTool('explicit_100k', async () => toolOutput({
        output: 'short',
        summary: '100k result',
        result: { big: 'a'.repeat(100_000) },
      })),
      makeTool('explicit_over', async () => toolOutput({
        output: 'must-not-fallback',
        result: { huge: 'b'.repeat(400_000) },
      })),
      makeTool('auto_board', async () => toolOutput({
        output: 'sim-data',
        dashboard: { title: 'Browser Auto', board: goodBoard },
      })),
      makeTool('auto_reject', async () => toolOutput({
        output: 'rej-data',
        dashboard: { title: 'RejectInBrowser', board: goodBoard },
      })),
    ],
  });

  const events: LiveWireEvent[] = [];
  for await (const event of transport.send(
    { prompt: 'Go', history: [], provider: 'custom', model: 'm1', conversationId: 'conv-browser-auto' },
    new AbortController().signal,
  )) {
    events.push(event);
  }

  const closing = (id: string) => events.find((e): e is Extract<LiveWireEvent, { type: 'tool' }> => e.type === 'tool' && e.id === id && e.state === 'done')!;
  // Plain tool keeps 64 KiB implicit fallback.
  assert.deepEqual(closing('c-plain').result, { columns: ['x'], rows: [[1]] });
  // Explicit result up to 384 KiB (even > 64 KiB) is emitted.
  assert.equal((closing('c-bigres').result as { big: string }).big.length, 100_000);
  assert.equal(closing('c-bigres').summary, '100k result');
  // Explicit result > 384 KiB overrides implicit fallback -> omitted (does not emit output).
  assert.equal('result' in closing('c-overres'), false);
  // Auto-board emitted before closing tool event and persisted to BYOK history.
  const idxBoard = events.findIndex(e => e.type === 'dashboard' && e.title === 'Browser Auto');
  const idxAutoDone = events.findIndex(e => e.type === 'tool' && e.id === 'c-auto' && e.state === 'done');
  assert.ok(idxBoard !== -1 && idxBoard < idxAutoDone);
  assert.deepEqual(checkedSources, [{ kind: 'host-tool', tool: 'auto_board' }, { kind: 'host-tool', tool: 'auto_reject' }]);
  assert.deepEqual(toolErrors, ['auto_reject']);
  assert.equal(records.get('conv-browser-auto')![0]!.dashboards.length, 1);

  // browserTransport checkDashboard Abort ends turn with exact error code.
  callNum = 0;
  const abortTransport = browserTransport({
    presets: ['custom'],
    baseUrls: { custom: 'http://localhost:8080/v1' },
    keys,
    catalog: liveDashboardCatalog,
    fetch: fakeFetch,
    checkDashboard: () => ({ ok: false, abort: true, code: 'forbidden' }),
    tools: [
      makeTool('plain_data', async () => 'ok'),
      makeTool('explicit_100k', async () => 'ok'),
      makeTool('explicit_over', async () => 'ok'),
      makeTool('auto_board', async () => toolOutput({ output: 'x', dashboard: { title: 'Stop', board: goodBoard } })),
    ],
  });
  const abortEvents: LiveWireEvent[] = [];
  for await (const event of abortTransport.send({ prompt: 'Stop', history: [], provider: 'custom', model: 'm1' }, new AbortController().signal)) {
    abortEvents.push(event);
  }
  assert.equal(abortEvents.some(e => e.type === 'dashboard'), false);
  assert.deepEqual(abortEvents.at(-1), { type: 'error', code: 'forbidden' });
});

test('client validation: duplicate pending callId is refused cleanly', async () => {
  const { createClientDashboardPipeline } = await import('./server-client-dashboard.js');
  const { resolveSettings } = await import('./server-options.js');
  const settings = resolveSettings({
    providers: { fake: { connector: fakeConnector([]), models: ['m1'] } },
    catalog: liveDashboardCatalog,
    authorize: () => true,
    dashboardValidation: 'client',
  });
  // Pre-seed a pending verdict with the same (turnId, callId).
  settings.verdicts.set('turn-dup01\u0000c-dup', { resolve: () => undefined, owner: undefined });
  const pipeline = createClientDashboardPipeline(settings, {
    turnId: 'turn-dup01',
    emit() {},
    claim: () => 'c-dup',
    nextRevision: () => 1,
    accept() {},
  });
  const dupRender = await runTool(
    pipeline.tool,
    { title: 'Dup', board: goodBoard },
    { signal: new AbortController().signal, conversation: [] },
    1000,
  );
  assert.equal(dupRender.isError, true);
  assert.match(String(dupRender.output), /already pending/u);

  const dupHost = await pipeline.onToolDashboard({
    callId: 'c-dup',
    tool: 'sim',
    dashboard: { title: 'Dup', board: goodBoard },
    ctx: { signal: new AbortController().signal, conversation: [] },
  });
  assert.deepEqual(dupHost, { accepted: false });
});

test('accepted host-tool dashboard drops acceptance note when it would exceed maxToolOutputBytes', async () => {
  const exactString = 'x'.repeat(1022);
  assert.equal(Buffer.byteLength(JSON.stringify(exactString)), 1024);
  const nearLimitObject: JsonValue = { payload: 'y'.repeat(980) };
  assert.ok(Buffer.byteLength(JSON.stringify(nearLimitObject)) <= 1024);

  const connector = fakeConnector([
    toolRound([
      { id: 'c-str', name: 'exact_str_tool', input: {} },
      { id: 'c-obj', name: 'near_obj_tool', input: {} },
    ]),
    textRound('Both succeeded.'),
  ]);
  const { store, records } = memoryStore();
  const handler = createLiveChatHandler({
    providers: { fake: { connector, models: ['m1'] } },
    catalog: liveDashboardCatalog,
    basePath: '/api/live',
    authorize: () => true,
    store,
    sharedHistory: true,
    limits: { maxToolOutputBytes: 1024 },
    tools: [
      makeTool('exact_str_tool', async () => toolOutput({
        output: exactString,
        result: { rows: 1 },
        summary: 'exact-limit-str',
        dashboard: { title: 'Exact Limit String', board: goodBoard, modelNote: 'Extra sentence.' },
      })),
      makeTool('near_obj_tool', async () => toolOutput({
        output: nearLimitObject,
        result: { rows: 2 },
        summary: 'near-limit-obj',
        dashboard: { title: 'Near Limit Object', board: goodBoard },
      })),
    ],
  });

  const resp = await handler(postJson('/chat', {
    provider: 'fake',
    model: 'm1',
    prompt: 'Run exact-limit tools',
    conversationId: 'conv-exact-limit',
  }));
  const events = await readEvents(resp);
  assert.equal(events.at(-1)?.type, 'done');

  const boards = events.filter((e): e is Extract<LiveWireEvent, { type: 'dashboard' }> => e.type === 'dashboard');
  assert.equal(boards.length, 2);

  for (const [id, expectedSummary, expectedRows] of [
    ['c-str', 'exact-limit-str', 1],
    ['c-obj', 'near-limit-obj', 2],
  ] as const) {
    const closing = events.find((e): e is Extract<LiveWireEvent, { type: 'tool' }> => e.type === 'tool' && e.id === id && e.state !== 'running');
    assert.ok(closing);
    assert.equal(closing.state, 'done');
    assert.equal(closing.summary, expectedSummary);
    assert.deepEqual(closing.result, { rows: expectedRows });
  }

  assert.equal(connector.requests.length, 2);
  const toolMessage = connector.requests[1]!.messages.find(m => m.role === 'tool');
  assert.ok(toolMessage);
  const strPart = toolMessage.parts.find(p => p.type === 'tool-result' && p.id === 'c-str');
  assert.ok(strPart && strPart.type === 'tool-result');
  assert.equal(strPart.isError, undefined);
  assert.equal(strPart.output, exactString);

  const objPart = toolMessage.parts.find(p => p.type === 'tool-result' && p.id === 'c-obj');
  assert.ok(objPart && objPart.type === 'tool-result');
  assert.equal(objPart.isError, undefined);
  assert.deepEqual(objPart.output, nearLimitObject);

  assert.equal(records.get('conv-exact-limit')?.[0]?.dashboards.length, 2);
});
