import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { textRound, toolRound } from '../test/fake-connector.js';
import { chat, get, goodBoard, harness, lines, post, readStream } from '../test/server-fixtures.js';
import type { LiveHandlerOptions, LiveTranscript, LiveTranscriptStore } from './server.js';
import { awaitClientApproval, createClientDashboardPipeline } from './server-client-dashboard.js';
import { providerModels, resolveSettings } from './server-options.js';
import { defineTool } from './tools.js';
import type { JsonValue, LiveMessage } from './types.js';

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

test('a stateful handler owns the history: done.history is empty and the next turn continues it', async () => {
  const store = transcripts();
  const h = harness([textRound('one'), textRound('two')], { transcripts: store });
  const config = await (await h.handler(get('/config'))).json() as { stateful: boolean };
  assert.equal(config.stateful, true);
  const first = await lines(await h.handler(post('/chat', chat({ history: [{ role: 'user', parts: [{ type: 'text', text: 'ignored' }] }] }))));
  const conversationId = String(first[0]!['conversationId']);
  assert.deepEqual(first.at(-1)!['history'], []);
  assert.equal(store.saved.get(conversationId)!.history.length, 2, 'the client-sent history is ignored');
  await lines(await h.handler(post('/chat', chat({ conversationId }))));
  const sent = h.connector.requests[1]!.messages as LiveMessage[];
  assert.equal(sent.length, 3);
  assert.equal(store.saved.get(conversationId)!.history.length, 4);
});

test('a stateful handler answers 404 for an unknown conversation and fails the turn when saving fails', async () => {
  const store = transcripts();
  const h = harness([textRound('one')], { transcripts: store });
  const unknown = await h.handler(post('/chat', chat({ conversationId: 'conversation-unknown' })));
  assert.equal(unknown.status, 404);
  store.save = async () => { throw new Error('disk full'); };
  const events = await lines(await h.handler(post('/chat', chat())));
  assert.deepEqual(events.map(e => e['type']), ['start', 'text', 'error']);
  assert.equal(h.store.records[0]!.outcome, 'error');
});

test('client validation: a candidate waits for one verdict; malformed, repeated and unknown verdicts are refused', async () => {
  const h = harness([toolRound([{ id: 'call-1', name: 'render_dashboard', input: { title: 'Weather', board: goodBoard } }]), textRound('Done.')], { dashboardValidation: 'client' });
  const reader = readStream(await h.handler(post('/chat', chat())));
  const candidate = await reader.until('dashboard-candidate');
  assert.equal(candidate['revision'], 1);
  const turnId = String(candidate['turnId']);
  assert.equal((await h.handler(post('/dashboard-result', { turnId, callId: 'call-1', ok: true }))).status, 400, 'an accepted verdict needs a valid view');
  assert.equal((await h.handler(post('/dashboard-result', { turnId, callId: 'call-9', ok: false }))).status, 404);
  const view = { version: '1', catalog: { id: 'lyra-reviewed+dashboard/live', version: '1' }, surfaceId: 'live', revision: 1, root: goodBoard };
  assert.equal((await h.handler(post('/dashboard-result', { turnId, callId: 'call-1', ok: true, view }))).status, 204);
  assert.equal((await h.handler(post('/dashboard-result', { turnId, callId: 'call-1', ok: true, view }))).status, 404);
  const events = await reader.rest();
  assert.equal(events.some(e => e['type'] === 'dashboard'), false, 'the element renders client-validated boards itself');
  assert.equal(events.at(-1)!['type'], 'done');
  assert.equal(h.store.records[0]!.dashboards[0]!.title, 'Weather');
});

test('client validation: the boards of one reply follow one another, and only an accepted one takes a revision', async () => {
  const input = (title: string) => ({ title, board: goodBoard });
  const h = harness([toolRound(['A', 'B', 'C'].map(title => ({ id: `call-${title}`, name: 'render_dashboard', input: input(title) }))), textRound('Done.')], { dashboardValidation: 'client' });
  const reader = readStream(await h.handler(post('/chat', chat())));
  const seen: unknown[] = [];
  for (const ok of [true, false, true]) {
    const { turnId, callId, revision } = await reader.until('dashboard-candidate');
    seen.push([callId, revision]);
    const view = { version: '1', catalog: { id: 'lyra-reviewed+dashboard/live', version: '1' }, surfaceId: 'live', revision, root: goodBoard };
    assert.equal((await h.handler(post('/dashboard-result', { turnId, callId, ...(ok ? { ok, view } : { ok, repairMessage: 'Fix it.' }) }))).status, 204);
  }
  assert.equal((await reader.rest()).at(-1)!['type'], 'done');
  assert.deepEqual(seen, [['call-A', 1], ['call-B', 2], ['call-C', 2]]);
  assert.deepEqual(h.store.records[0]!.dashboards.map(({ title }) => title), ['A', 'C']);
});

test('client validation: a board that waits behind an unanswered one is never sent once the turn stops', async () => {
  const settings = resolveSettings({ providers: {}, tools: [defineTool({ name: 'noop', description: 'Noop.', inputSchema: { type: 'object', properties: {} }, run: async () => 'ok' })], catalog: liveDashboardCatalog, authorize: async () => true, limits: { toolTimeoutMs: 1_000 } });
  for (const stop of ['before', 'while waiting'] as const) {
    const sent: unknown[] = [];
    let calls = 0;
    const { tool } = createClientDashboardPipeline(settings, {
      turnId: 'turn-1234', emit: event => { sent.push(event.type === 'dashboard-candidate' && event.callId); return true; },
      claim: () => `call-${calls += 1}`, nextRevision: () => 1, accept: () => assert.fail('nothing was accepted'),
    });
    const input = { title: 'T', board: goodBoard };
    const controller = new AbortController();
    const context = { signal: controller.signal, conversation: [] };
    const first = assert.rejects(tool.run(input, { signal: new AbortController().signal, conversation: [] }), /Stop\./u);
    if (stop === 'before') controller.abort();
    const second = assert.rejects(tool.run(input, context), /timed out/u);
    controller.abort();
    await second;
    assert.deepEqual(sent, ['call-1'], stop);
    settings.verdicts.forEach(pending => pending.resolve({ ok: false, repairMessage: 'Stop.' }));
    await first;
    assert.deepEqual(sent, ['call-1'], stop);
    assert.equal(settings.verdicts.size, 0, stop);
  }
});

test('client validation: no verdict times out into an error result and the turn continues', async () => {
  const h = harness([toolRound([{ id: 'call-1', name: 'render_dashboard', input: { title: 'Weather', board: goodBoard } }]), textRound('Sorry.')], {
    dashboardValidation: 'client', limits: { toolTimeoutMs: 300 },
  });
  const events = await lines(await h.handler(post('/chat', chat())));
  const closing = events.find(e => e['type'] === 'tool' && e['state'] !== 'running')!;
  assert.equal(closing['state'], 'error');
  assert.equal(closing['summary'], 'dashboard validation timed out');
  assert.equal(events.at(-1)!['type'], 'done');
});

test('client validation: an accepted verdict with layout warnings is rendered and the model is asked for one more render', async () => {
  const h = harness([toolRound([{ id: 'call-1', name: 'render_dashboard', input: { title: 'Weather', board: goodBoard } }]), textRound('Done.')], { dashboardValidation: 'client' });
  const reader = readStream(await h.handler(post('/chat', chat())));
  const candidate = await reader.until('dashboard-candidate');
  const view = { version: '1', catalog: { id: 'lyra-reviewed+dashboard/live', version: '1' }, surfaceId: 'live', revision: 1, root: goodBoard };
  const warnings = [{ code: 'layout.last-row', message: 'Widen the last panel.', blocking: true }];
  assert.equal((await h.handler(post('/dashboard-result', { turnId: candidate['turnId'], callId: 'call-1', ok: true, view, warnings }))).status, 204);
  const events = await reader.rest();
  assert.equal(events.find(e => e['type'] === 'tool' && e['state'] !== 'running')!['state'], 'done');
  const result = (h.connector.requests[1]!.messages.at(-1)!.parts[0] as { output: unknown }).output;
  assert.match(String(result), /^Rendered for now.*Widen the last panel\..*once more/su);
  assert.equal(h.store.records[0]!.dashboards.length, 1);
});

test('client validation: a non-blocking warning leaves an accepted verdict final', async () => {
  const h = harness([toolRound([{ id: 'call-1', name: 'render_dashboard', input: { title: 'Weather', board: goodBoard } }]), textRound('Done.')], { dashboardValidation: 'client' });
  const reader = readStream(await h.handler(post('/chat', chat())));
  const candidate = await reader.until('dashboard-candidate');
  const view = { version: '1', catalog: { id: 'lyra-reviewed+dashboard/live', version: '1' }, surfaceId: 'live', revision: 1, root: goodBoard };
  const warnings = [{ code: 'layout.last-row', message: 'Widen the last panel.', blocking: false }];
  assert.equal((await h.handler(post('/dashboard-result', { turnId: candidate['turnId'], callId: 'call-1', ok: true, view, warnings }))).status, 204);
  await reader.rest();
  const result = (h.connector.requests[1]!.messages.at(-1)!.parts[0] as { output: unknown }).output;
  assert.equal(result, 'Dashboard accepted and rendered.');
});

const weather = { title: 'Weather', board: goodBoard };
const candidateTurn = (input: JsonValue = weather, extra: Partial<LiveHandlerOptions> = {}) =>
  harness([toolRound([{ id: 'call-1', name: 'render_dashboard', input }]), textRound('Done.')], { dashboardValidation: 'client', ...extra });
const answered = (h: ReturnType<typeof harness>) => String((h.connector.requests[1]!.messages.at(-1)!.parts[0] as { output: unknown }).output);

test('client validation: every malformed verdict is refused and the call keeps waiting for a good one', async () => {
  const h = candidateTurn();
  const reader = readStream(await h.handler(post('/chat', chat())));
  const { turnId } = await reader.until('dashboard-candidate');
  const verdict = (extra: unknown) => ({ turnId, callId: 'call-1', ok: false, ...(extra as object) });
  const long = 'x'.repeat(100_000);
  const bodies: unknown[] = [
    [], { turnId: 'x', callId: 'call-1', ok: false }, verdict({ callId: '' }), verdict({ ok: 'no' }), verdict({ repairMessage: 7 }), verdict({ repairMessage: long }),
    verdict({ warnings: 'none' }), verdict({ warnings: ['x'] }), verdict({ warnings: [{ code: 'c', message: 'm', blocking: 'yes' }] }), verdict({ isolated: [{ nodeId: 'n' }] }),
  ];
  for (const body of bodies) assert.equal((await h.handler(post('/dashboard-result', body))).status, 400, JSON.stringify(body).slice(0, 80));
  assert.equal((await h.handler(post('/dashboard-result', verdict({ repairMessage: '' })))).status, 204);
  await reader.rest();
  assert.match(answered(h), /did not render the board/u);
});

test('client validation: isolated components and blocking advice of a refused board reach the model', async () => {
  const cases: [object, RegExp][] = [
    [{ isolated: [{ nodeId: 's1', repair: 'Give s1 a value.' }] }, /Give s1 a value\./u],
    [{ warnings: [{ code: 'layout.last-row', message: 'Widen the last panel.', blocking: true }] }, /Widen the last panel\./u],
  ];
  for (const [extra, message] of cases) {
    const h = candidateTurn();
    const reader = readStream(await h.handler(post('/chat', chat())));
    const { turnId } = await reader.until('dashboard-candidate');
    assert.equal((await h.handler(post('/dashboard-result', { turnId, callId: 'call-1', ok: false, ...extra }))).status, 204);
    await reader.rest();
    assert.match(answered(h), message);
    assert.equal(h.store.records[0]!.dashboards.length, 0, 'a refused board is not stored');
  }
});

test('client validation: a board sent as JSON text is parsed; text that is no board, or a blank title, never reaches the page', async () => {
  const text = candidateTurn({ title: ' Weather ', board: JSON.stringify(goodBoard) });
  const reader = readStream(await text.handler(post('/chat', chat())));
  const candidate = await reader.until('dashboard-candidate');
  assert.deepEqual([candidate['title'], candidate['board']], ['Weather', goodBoard]);
  await text.handler(post('/dashboard-result', { turnId: candidate['turnId'], callId: 'call-1', ok: false }));
  await reader.rest();
  for (const [input, message] of [[{ title: 'T', board: '{' }, /board must be an object/u], [{ title: ' ', board: goodBoard }, /title must be/u], [{ title: 7, board: goodBoard }, /title/u], ['text', /not valid JSON/u], [[], /must be an object/u]] as [JsonValue, RegExp][]) {
    const h = candidateTurn(input);
    const events = await lines(await h.handler(post('/chat', chat())));
    assert.equal(events.some(e => e['type'] === 'dashboard-candidate'), false);
    assert.match(answered(h), message);
  }
});

test('an approval waits for one well-formed decision; no decision or a stop denies the call', async () => {
  const wipe = defineTool({ name: 'wipe', description: 'Wipe.', inputSchema: { type: 'object', properties: {} }, requiresApproval: true, run: async () => 'wiped' });
  const h = harness([toolRound([{ id: 'c1', name: 'wipe', input: {} }]), textRound('ok')], { tools: [wipe], limits: { toolTimeoutMs: 100 } });
  const reader = readStream(await h.handler(post('/chat', chat())));
  const { turnId } = await reader.until('approval-request');
  for (const body of [[], { turnId, callId: 'c1' }, { turnId, callId: '', approved: true }]) assert.equal((await h.handler(post('/approval-decision', body))).status, 400);
  assert.equal((await h.handler(post('/approval-decision', { turnId, callId: 'c2', approved: true }))).status, 404);
  assert.equal((await reader.rest()).find(e => e['type'] === 'approval-decision')!['approved'], false, 'nobody answered in time');

  const own = harness([toolRound([{ id: 'c1', name: 'wipe', input: {} }]), textRound('ok')], { tools: [wipe], async approveTool() { return this.basePath === '/api/live'; } });
  assert.equal((await lines(await own.handler(post('/chat', chat())))).find(e => e['type'] === 'approval-decision')!['approved'], true, 'the host hook decides instead of the page');

  const settings = resolveSettings({ providers: {}, tools: [wipe], catalog: liveDashboardCatalog, authorize: async () => true });
  assert.equal(await awaitClientApproval(settings, 'turn', 'call', undefined, AbortSignal.abort()), false);
  assert.equal(settings.approvals.size, 0);

  // Aborting an in-flight approval wait settles false and cleans up the pending entry.
  const abortApproval = new AbortController();
  const pendingApproval = awaitClientApproval(settings, 'turn-live', 'call-live', undefined, abortApproval.signal);
  assert.equal(settings.approvals.size, 1);
  abortApproval.abort();
  assert.equal(await pendingApproval, false);
  assert.equal(settings.approvals.size, 0);
});

test('server abort, direct tool approval validation, keepalive, malformed history URI and unexpected route throw are handled cleanly', async t => {
  // Abort while awaiting a client-validated dashboard candidate cleans up pending verdict.
  const candidateAbort = new AbortController();
  const hCandidate = harness([toolRound([{ id: 'call-1', name: 'render_dashboard', input: { title: 'Weather', board: goodBoard } }]), textRound('Done.')], { dashboardValidation: 'client' });
  const candidateReq = new Request('https://app.example/api/live/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(chat()),
    signal: candidateAbort.signal,
  });
  const candidateReader = readStream(await hCandidate.handler(candidateReq));
  const { turnId: abortedTurn, callId: abortedCall } = await candidateReader.until('dashboard-candidate');
  candidateAbort.abort();
  assert.equal((await candidateReader.rest()).some(event => event['type'] === 'dashboard'), false);
  assert.equal((await hCandidate.handler(post('/dashboard-result', { turnId: abortedTurn, callId: abortedCall, ok: false }))).status, 404, 'no verdict is awaited any more');

  // Direct /tools route: throwing validator is caught by admitToolInput and returns tool error; false predicate skips approval.
  const throwingValidator = defineTool({
    name: 'bad_validate',
    description: 'Validate throws.',
    inputSchema: { type: 'object', properties: {} },
    requiresApproval: true,
    validate: () => { throw new Error('boom'); },
    run: async () => 'never',
  });
  const conditionalApproval = defineTool({
    name: 'cond_tool',
    description: 'Conditional approval.',
    inputSchema: { type: 'object', properties: { safe: { type: 'boolean' } } },
    requiresApproval: args => (args as { safe?: boolean }).safe !== true,
    run: async () => 'ran-safe',
  });
  const hTools = harness([], { tools: [throwingValidator, conditionalApproval], toolsAccess: 'public' });
  const badRes = await hTools.handler(post('/tools', { name: 'bad_validate', input: {} }));
  assert.equal(badRes.status, 200);
  assert.equal((await badRes.json() as { isError: boolean }).isError, true);
  const safeRes = await hTools.handler(post('/tools', { name: 'cond_tool', input: { safe: true } }));
  assert.equal(safeRes.status, 200);
  assert.deepEqual(await safeRes.json(), { output: 'ran-safe' });

  // Malformed percent-encoding in history path returns 400; unexpected non-Refusal throw returns 500 failed.
  const badIdRes = await hTools.handler(get('/history/%E0%A4%A'));
  assert.equal(badIdRes.status, 400);
  const brokenReq = new Request('https://app.example/api/live/config', { method: 'GET' });
  Object.defineProperty(brokenReq, 'headers', { get() { throw new Error('unexpected header fault'); } });
  const err500 = await hTools.handler(brokenReq);
  assert.equal(err500.status, 500);
  assert.deepEqual(await err500.json(), { error: 'failed' });

  // Negative usage causes validateHistoryRecord (and fitRecord) to decline storing without failing the turn.
  const hUnfit = harness([[
    { type: 'text-delta', text: 'ok' },
    { type: 'usage', usage: { input: -1, output: 0 } },
    { type: 'stop', reason: 'end' },
  ]]);
  const unfitEvents = await lines(await hUnfit.handler(post('/chat', chat())));
  assert.equal(unfitEvents.at(-1)!['type'], 'done');
  assert.equal(unfitEvents.at(-1)!['saved'], false);

  // Idle keep-alive emits a blank newline while a turn waits on a slow provider.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let releaseSlow!: () => void;
  const slowConnector = {
    provider: 'fake',
    async *stream() {
      await new Promise<void>(resolve => { releaseSlow = resolve; });
      yield { type: 'text-delta' as const, text: 'after idle' };
      yield { type: 'usage' as const, usage: { input: 1, output: 1 } };
      yield { type: 'stop' as const, reason: 'end' as const };
    },
  };
  const hIdle = harness([], {
    providers: { fake: { connector: slowConnector, label: 'Fake', models: [{ id: 'model-a', label: 'A' }], dataLeavesHost: true } },
  });
  const idleRes = await hIdle.handler(post('/chat', chat()));
  const reader = idleRes.body!.getReader();
  const firstChunk = await reader.read();
  assert.match(new TextDecoder().decode(firstChunk.value), /"type":"start"/u);
  t.mock.timers.tick(15_000);
  const keepAliveChunk = await reader.read();
  assert.equal(new TextDecoder().decode(keepAliveChunk.value), '\n');
  releaseSlow();
  while (!(await reader.read()).done) { /* drain */ }
  t.mock.timers.reset();

  // providerModels returns [] when a provider has neither static models nor connector.listModels.
  const noListSettings = resolveSettings({
    providers: {
      p: {
        connector: { provider: 'p', async *stream() { yield { type: 'stop', reason: 'end' }; } },
        label: 'P',
        models: [{ id: 'm', label: 'M' }],
        dataLeavesHost: true,
      },
    },
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  });
  const resolvedProv = noListSettings.providers.get('p')!;
  assert.deepEqual(await providerModels({ ...resolvedProv, models: undefined }), []);

  // Direct /tools with requiresApproval where validate returns a non-record asks about that value.
  let seenApprovalArgs: unknown;
  const scalarApprove = defineTool({
    name: 'scalar_approve',
    description: 'Scalar approve.',
    inputSchema: { type: 'object', properties: {} },
    validate: () => ({ ok: true, value: 'plain' }),
    requiresApproval: true,
    run: async () => 'approved-scalar',
  });
  const hScalar = harness([], {
    tools: [scalarApprove],
    toolsAccess: 'public',
    approveTool: async req => { seenApprovalArgs = req.args; return true; },
  });
  const scalarRes = await hScalar.handler(post('/tools', { name: 'scalar_approve', input: {} }));
  assert.equal(scalarRes.status, 200);
  assert.equal(seenApprovalArgs, 'plain');

  // Direct guard checks of the client-validated render_dashboard tool: unclaimed call, non-string title, and accepted verdict with null view fallback.
  const settingsForCandidate = noListSettings;
  let acceptedView: unknown;
  const { tool: unclaimed } = createClientDashboardPipeline(settingsForCandidate, { turnId: 'turn-1234', emit() {}, claim: () => undefined, nextRevision: () => 1, accept() {} });
  await assert.rejects(unclaimed.run({ title: 'T', board: goodBoard }, { signal: new AbortController().signal, conversation: [] }), /matched/u);
  const { tool: claimed } = createClientDashboardPipeline(settingsForCandidate, {
    turnId: 'turn-1234',
    emit(ev) {
      if (ev.type === 'dashboard-candidate') {
        const pending = [...settingsForCandidate.verdicts.values()][0];
        pending?.resolve({ ok: true });
      }
    },
    claim: () => 'call-1',
    nextRevision: () => 1,
    accept(d) { acceptedView = d.view; },
  });
  await assert.rejects(claimed.run({ title: 123 as unknown as string, board: goodBoard }, { signal: new AbortController().signal, conversation: [] }), /title must be/u);
  await claimed.run({ title: 'Board', board: goodBoard }, { signal: new AbortController().signal, conversation: [] });
  assert.equal(acceptedView, null);

  // Cancelling a streaming turn response stops writes cleanly without unhandled errors.
  let emitMore!: () => void;
  const slowCancel = {
    provider: 'fake',
    async *stream() {
      yield { type: 'text-delta' as const, text: 'first' };
      await new Promise<void>(resolve => { emitMore = resolve; });
      yield { type: 'text-delta' as const, text: 'after-cancel' };
      yield { type: 'stop' as const, reason: 'end' as const };
    },
  };
  const hCancel = harness([], {
    providers: { fake: { connector: slowCancel, label: 'Fake', models: [{ id: 'model-a', label: 'A' }], dataLeavesHost: true } },
  });
  const cancelRes = await hCancel.handler(post('/chat', chat()));
  const cancelReader = cancelRes.body!.getReader();
  await cancelReader.read(); // start
  await cancelReader.read(); // first text-delta (stream now paused at emitMore)
  await cancelReader.cancel();
  emitMore();
  await new Promise(resolve => setTimeout(resolve, 10));
});
