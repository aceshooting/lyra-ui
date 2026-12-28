import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { fakeConnector, textRound, unanswered } from '../test/fake-connector.js';
import { chat, get, harness, memoryStore, ORIGIN, post, SECRET, url } from '../test/server-fixtures.js';
import { createLiveChatHandler, LIVE_PROTOCOL } from './server.js';
import { sameOwner } from './server-http.js';
import { defineTool, LiveToolError } from './tools.js';

const echoTool = defineTool({
  name: 'echo',
  description: 'Echo the text.',
  inputSchema: { type: 'object', properties: { text: { type: 'string', maxLength: 20 } }, required: ['text'], additionalProperties: false },
  async run(input) {
    return { echoed: (input as { text: string }).text };
  },
});

async function errorOf(response: Response): Promise<unknown> {
  return (await response.json() as { error?: unknown }).error;
}

test('authorize runs before the body is read; a refusal leaves the body untouched', async () => {
  const h = harness(undefined, { authorize: async () => false });
  const request = post('/chat', chat());
  const response = await h.handler(request);
  assert.equal(response.status, 401);
  assert.equal(await errorOf(response), 'unauthorized');
  assert.equal(request.bodyUsed, false);
  assert.equal(h.connector.calls, 0);
});

test('authorize must return exactly true', async () => {
  for (const verdict of ['yes', 1, {}, undefined]) {
    const h = harness(undefined, { authorize: async () => verdict as boolean });
    assert.equal((await h.handler(post('/chat', chat()))).status, 401);
  }
  const throwing = harness(undefined, { authorize: async () => { throw new Error('boom'); } });
  assert.equal((await throwing.handler(post('/chat', chat()))).status, 401);
});

test('a disallowed origin is forbidden before authorize runs', async () => {
  const h = harness(undefined, { allowedOrigins: [ORIGIN] });
  const response = await h.handler(post('/chat', chat(), { origin: 'https://evil.example.test' }));
  assert.equal(response.status, 403);
  assert.equal(await errorOf(response), 'forbidden');
  assert.equal(h.authorizeCalls.length, 0);
  assert.equal((await h.handler(post('/chat', chat()))).status, 200);
});

test('rateLimit refusals are 429 with retry-after; a throwing limiter fails closed', async () => {
  const kinds: string[] = [];
  const h = harness(undefined, { rateLimit: async (_request, kind) => { kinds.push(kind); return { ok: false, retryAfterMs: 1500 }; } });
  const response = await h.handler(post('/chat', chat()));
  assert.equal(response.status, 429);
  assert.equal(await errorOf(response), 'rate-limited');
  assert.equal(response.headers.get('retry-after'), '2');
  assert.deepEqual(kinds, ['chat']);
  assert.equal(h.connector.calls, 0);
  const plain = harness(undefined, { rateLimit: async () => false });
  const refused = await plain.handler(post('/chat', chat()));
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get('retry-after'), null);
  const throwing = harness(undefined, { rateLimit: async () => { throw new Error('down'); } });
  assert.equal((await throwing.handler(post('/chat', chat()))).status, 429);
});

test('POST routes need a JSON content type and a parseable body', async () => {
  const h = harness();
  const wrongType = await h.handler(post('/chat', JSON.stringify(chat()), { 'content-type': 'text/plain' }));
  assert.equal(wrongType.status, 415);
  assert.equal(await errorOf(wrongType), 'request');
  const broken = await h.handler(post('/chat', '{"prompt":'));
  assert.equal(broken.status, 400);
  assert.equal(await errorOf(broken), 'request');
  assert.equal((await h.handler(post('/chat', chat(), { 'content-type': 'application/json; charset=utf-8' }))).status, 200);
});

test('a body over 256 KiB is 413 too-large, declared or streamed', async () => {
  const h = harness();
  const big = chat({ prompt: 'x', padding: 'y'.repeat(300 * 1024) });
  const streamed = await h.handler(post('/chat', big));
  assert.equal(streamed.status, 413);
  assert.equal(await errorOf(streamed), 'too-large');
  const declared = new Request(url('/chat'), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'content-length': String(300 * 1024) },
    body: new ReadableStream({ start(controller) { controller.close(); } }),
    duplex: 'half',
  } as RequestInit);
  const early = await h.handler(declared);
  assert.equal(early.status, 413);
  assert.equal(declared.bodyUsed, false);
  assert.equal(h.connector.calls, 0);
});

test('unknown routes, wrong methods and dashboard-result are rejected with fixed codes', async () => {
  const h = harness();
  const missing = await h.handler(get('/nope'));
  assert.equal(missing.status, 404);
  assert.equal(await errorOf(missing), 'request');
  assert.equal((await h.handler(new Request(`${ORIGIN}/elsewhere/chat`, { method: 'POST' }))).status, 404);
  assert.equal((await h.handler(post('/dashboard-result', { turnId: 't', callId: 'c', ok: true }))).status, 404);
  const wrong = await h.handler(get('/chat'));
  assert.equal(wrong.status, 405);
  assert.equal(wrong.headers.get('allow'), 'POST');
});

test('/config lists every provider, its models and disclosure without any key', async () => {
  const listing = fakeConnector([], 'ollama');
  Object.assign(listing, { listModels: async () => [{ id: 'local-a', label: 'Local A', efforts: ['low'] }] });
  const handler = createLiveChatHandler({
    providers: {
      fake: { connector: Object.assign(fakeConnector([]), { key: SECRET }), label: 'Fake', models: ['model-a'], efforts: ['high'] },
      local: { connector: listing, models: 'list', preset: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1' },
      remote: { connector: fakeConnector([], 'custom'), models: ['model-r'], preset: 'custom', baseUrl: 'https://llm.example.test/v1' },
    },
    defaultProvider: 'local',
    tools: [echoTool],
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  });
  const response = await handler(new Request(`${ORIGIN}/config`));
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.ok(!text.includes(SECRET));
  const config = JSON.parse(text);
  assert.equal(config.protocol, LIVE_PROTOCOL);
  assert.equal(config.stateful, false);
  assert.equal(config.dashboardValidation, 'server');
  assert.equal(config.defaultProvider, 'local');
  assert.deepEqual(config.providers, [
    { id: 'fake', label: 'Fake', models: [{ id: 'model-a', label: 'model-a', efforts: ['high'] }], efforts: ['high'], dataLeavesHost: true },
    { id: 'local', label: 'Ollama (local)', models: [{ id: 'local-a', label: 'Local A', efforts: ['low'] }], dataLeavesHost: false },
    { id: 'remote', label: 'OpenAI-compatible', models: [{ id: 'model-r', label: 'model-r' }], dataLeavesHost: true },
  ]);
  assert.equal(config.history, false);
  assert.equal('limits' in config, false, 'default limits are not repeated');
  const limited = createLiveChatHandler({ providers: { a: { connector: fakeConnector([]), models: ['m'] } }, catalog: liveDashboardCatalog, authorize: async () => true, limits: { maxPromptChars: 2000, maxMessages: 120 } });
  assert.deepEqual((await (await limited(new Request(`${ORIGIN}/config`))).json() as { limits: unknown }).limits, { maxPromptChars: 2000 });
});

test('/config is authorize-gated', async () => {
  const h = harness(undefined, { authorize: async () => false });
  assert.equal((await h.handler(get('/config'))).status, 401);
});

test('invalid configuration throws at construction', () => {
  const base = { catalog: liveDashboardCatalog, authorize: async () => true };
  assert.throws(() => createLiveChatHandler({ ...base, providers: {} }), TypeError);
  assert.throws(() => createLiveChatHandler({ ...base, providers: { a: { connector: fakeConnector([]), models: 'list' } } }), TypeError);
  assert.throws(() => createLiveChatHandler({ ...base, providers: { a: { connector: fakeConnector([]), models: ['m'] } }, defaultProvider: 'b' }), TypeError);
  assert.throws(() => createLiveChatHandler({ ...base, providers: { a: { connector: fakeConnector([]), models: ['m'] } }, tools: [echoTool, echoTool] }), TypeError);
  assert.throws(() => createLiveChatHandler({ ...base, providers: { a: { connector: fakeConnector([]), models: ['m'] } }, tools: [{ ...echoTool, name: 'render_dashboard' }] }), TypeError);
});

test('/tools runs a configured tool without any model call', async () => {
  const kinds: string[] = [];
  const h = harness([textRound('unused')], { tools: [echoTool], rateLimit: async (_r, kind) => { kinds.push(kind); return true; } });
  const response = await h.handler(post('/tools', { name: 'echo', input: { text: 'hi' } }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { output: { echoed: 'hi' } });
  assert.deepEqual(kinds, ['tool']);
  const invalid = await h.handler(post('/tools', { name: 'echo', input: { text: 5 } }));
  assert.equal(invalid.status, 400);
  assert.equal(await errorOf(invalid), 'request');
  const failing = harness(undefined, { tools: [defineTool({ ...echoTool, name: 'broken', run: async () => { throw new LiveToolError('upstream down'); } })] });
  assert.deepEqual(await (await failing.handler(post('/tools', { name: 'broken', input: { text: 'a' } }))).json(), { output: 'upstream down', isError: true });
  assert.equal(h.connector.calls, 0);
});

test('/tools refuses unknown tools, built-in dashboard tools and malformed bodies', async () => {
  const h = harness(undefined, { tools: [echoTool] });
  for (const body of [{ name: 'nope', input: {} }, { name: 'render_dashboard', input: {} }, { name: 'read_element_docs', input: { element: 'overview' } }]) {
    const response = await h.handler(post('/tools', body));
    assert.equal(response.status, 404);
    assert.equal(await errorOf(response), 'request');
  }
  assert.equal((await h.handler(post('/tools', { input: {} }))).status, 400);
  assert.equal((await h.handler(post('/tools', []))).status, 400);
});

test('every response carries cache-control no-store', async () => {
  const h = harness(undefined, { tools: [echoTool] });
  const responses = [
    await h.handler(get('/config')),
    await h.handler(get('/nope')),
    await h.handler(post('/chat', chat())),
    await h.handler(post('/chat', chat({ model: 'nope' }))),
    await h.handler(post('/tools', { name: 'echo', input: { text: 'a' } })),
    await h.handler(get('/history')),
    await h.handler(new Request(url('/history/conversation-1'), { method: 'DELETE' })),
    await harness(undefined, { authorize: async () => false }).handler(get('/config')),
  ];
  for (const response of responses) {
    assert.equal(response.headers.get('cache-control'), 'no-store', `status ${response.status}`);
    await response.body?.cancel();
  }
});

test('readJsonBody enforces chunk cap and copies reused chunk buffers safely', async () => {
  const h = harness(undefined, { tools: [echoTool] });
  // Reused single Uint8Array backing buffer across two reads:
  const shared = new Uint8Array(32);
  const encoder = new TextEncoder();
  const part1 = '{"name":"echo","input":';
  const part2 = '{"text":"ok"}}';
  let step = 0;
  const reusedBody = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (step === 0) {
        step = 1;
        shared.set(encoder.encode(part1));
        controller.enqueue(shared.subarray(0, part1.length));
      } else if (step === 1) {
        step = 2;
        shared.set(encoder.encode(part2));
        controller.enqueue(shared.subarray(0, part2.length));
      } else {
        controller.close();
      }
    },
  }, new CountQueuingStrategy({ highWaterMark: 0 }));
  const ok = await h.handler(new Request(url('/tools'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: reusedBody,
    duplex: 'half',
  } as RequestInit));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { output: { echoed: 'ok' } });

  // Stream exceeding MAX_STREAM_CHUNKS (65536) 1-byte chunks returns 413 too-large even under maxBodyBytes.
  let emitted = 0;
  const tinyChunks = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (emitted < 65_540) {
        emitted += 1;
        controller.enqueue(new Uint8Array([0x20]));
      } else {
        controller.close();
      }
    },
  }, new CountQueuingStrategy({ highWaterMark: 0 }));
  const capped = await h.handler(new Request(url('/tools'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: tinyChunks,
    duplex: 'half',
  } as RequestInit));
  assert.equal(capped.status, 413);
  assert.equal(await errorOf(capped), 'too-large');
});

test('/config leaves out a provider without models and falls back to the first one that has some', async t => {
  const empty = { ...fakeConnector([]), listModels: async () => [] };
  const silent = { ...fakeConnector([]), listModels: () => unanswered() };
  const listed = { ...fakeConnector([]), listModels: async () => [{ id: 'm', label: '' }] };
  t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort());
  const h = harness([], { defaultProvider: 'empty', providers: {
    empty: { connector: empty, models: 'list' }, silent: { connector: silent, models: 'list' },
    local: { connector: fakeConnector([]), models: ['a'], baseUrl: 'http://localhost:1234/v1' },
  } });
  const config = await (await h.handler(get('/config'))).json() as { defaultProvider: string; providers: { id: string; dataLeavesHost: boolean }[] };
  assert.deepEqual([config.defaultProvider, config.providers.map(p => [p.id, p.dataLeavesHost])], ['local', [['local', false]]]);
  assert.deepEqual([(await harness([], { providers: { empty: { connector: empty, models: 'list' } } }).handler(get('/config'))).status], [502]);
  t.mock.restoreAll();
  const labelled = await (await harness([], { providers: { listed: { connector: listed, models: 'list' } } }).handler(get('/config'))).json() as { providers: { models: unknown[] }[] };
  assert.deepEqual(labelled.providers[0]!.models, [{ id: 'm', label: 'm' }]);
});

test('paths with malformed or unknown segments are refused without asking the store', async () => {
  const h = harness();
  for (const [path, status] of [['', 404], ['/history/%E0%A4%A', 400], ['/history/short/export', 400], ['/history/conversation-1/other', 404]] as const) {
    assert.equal((await h.handler(get(path))).status, status, path);
  }
});

test('a body that is missing, untyped or breaks off is refused, and a fault of the host answers 500 without a reason', async () => {
  const h = harness();
  const send = (init: RequestInit) => h.handler(new Request(url('/tools'), { method: 'POST', ...init }));
  const cut = new ReadableStream({ start(controller) { controller.error(new Error('reset')); } });
  assert.equal((await send({})).status, 415);
  assert.equal((await send({ headers: { 'content-type': 'application/json' } })).status, 400);
  assert.equal((await send({ headers: { 'content-type': 'application/json' }, body: cut, duplex: 'half' } as RequestInit)).status, 400);
  for (const path of ['/chat', '/history']) assert.equal((await h.handler(post(path, []))).status, 400, path);
  const fault = harness([], { get historyAppend(): 'public' { return 'public'; }, store: { ...memoryStore(), get list(): never { throw new Error('secret'); } } });
  const response = await fault.handler(get('/history'));
  assert.deepEqual([response.status, await response.json()], [500, { error: 'failed' }]);
});

test('owners are equal by value whatever their key order, and never across shapes', () => {
  const pairs: [unknown, unknown, boolean][] = [
    [undefined, null, true], ['a', 'a', true], ['a', 'b', false], ['a', null, false], [{ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 }, true],
    [{ a: 1 }, { a: 1, b: 2 }, false], [{ a: undefined }, { b: undefined }, false], [[1], [2], false], [[1], { 0: 1 }, false], [[1], [1, 2], false], [1, { a: 1 }, false],
  ];
  for (const [a, b, equal] of pairs) assert.deepEqual([sameOwner(a, b), sameOwner(b, a)], [equal, equal], `${JSON.stringify(a)} ${JSON.stringify(b)}`);
});

test('POST /tools enforces requiresApproval and approveTool fail-closed under both public and authorized access', async () => {
  let runs = 0;
  const destructive = defineTool({
    name: 'wipe_db',
    description: 'Wipe database.',
    inputSchema: { type: 'object', properties: { dryRun: { type: 'boolean' } }, additionalProperties: false },
    requiresApproval: true,
    async run() {
      runs += 1;
      return 'wiped';
    },
  });
  const conditional = defineTool({
    name: 'mutate',
    description: 'Mutate rows.',
    inputSchema: { type: 'object', properties: { dryRun: { type: 'boolean' } }, additionalProperties: false },
    requiresApproval: args => (args as { dryRun?: boolean }).dryRun !== true,
    async run(input) {
      runs += 1;
      return input;
    },
  });
  const throwingPredicate = defineTool({
    name: 'risky',
    description: 'Throwing predicate.',
    inputSchema: { type: 'object', properties: {} },
    requiresApproval: () => { throw new Error('predicate boom'); },
    async run() {
      runs += 1;
      return 'ran';
    },
  });

  // Without approveTool, flagged tools fail closed with 403 forbidden (both public and authorized).
  for (const toolsAccess of ['public', 'authorized'] as const) {
    runs = 0;
    const h = harness(undefined, { tools: [destructive, conditional, throwingPredicate], toolsAccess });
    const denied = await h.handler(post('/tools', { name: 'wipe_db', input: {} }));
    assert.equal(denied.status, 403);
    assert.equal(await errorOf(denied), 'forbidden');
    const condDenied = await h.handler(post('/tools', { name: 'mutate', input: { dryRun: false } }));
    assert.equal(condDenied.status, 403);
    assert.equal(await errorOf(condDenied), 'forbidden');
    const throwDenied = await h.handler(post('/tools', { name: 'risky', input: {} }));
    assert.equal(throwDenied.status, 403);
    assert.equal(await errorOf(throwDenied), 'forbidden');
    assert.equal(runs, 0);
    // Predicate returning false does not require approval.
    const safe = await h.handler(post('/tools', { name: 'mutate', input: { dryRun: true } }));
    assert.equal(safe.status, 200);
    assert.deepEqual(await safe.json(), { output: { dryRun: true } });
  }

  // With approveTool returning false, non-boolean truthy, or throwing -> 403 forbidden.
  runs = 0;
  for (const hook of [async () => false, async () => 'yes' as unknown as boolean, async () => { throw new Error('boom'); }]) {
    const h = harness(undefined, { tools: [destructive], approveTool: hook });
    const res = await h.handler(post('/tools', { name: 'wipe_db', input: {} }));
    assert.equal(res.status, 403);
    assert.equal(await errorOf(res), 'forbidden');
  }
  assert.equal(runs, 0);

  // With approveTool returning strictly true -> runs and returns 200.
  const asked: Array<{ name: string; args: unknown }> = [];
  const approved = harness(undefined, {
    tools: [destructive],
    async approveTool(req) {
      asked.push({ name: req.name, args: req.args });
      return true;
    },
  });
  const ok = await approved.handler(post('/tools', { name: 'wipe_db', input: { dryRun: false } }));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { output: 'wiped' });
  assert.equal(runs, 1);
  assert.deepEqual(asked, [{ name: 'wipe_db', args: { dryRun: false } }]);
});

test('POST /tools waits for an approval that takes longer than other host hooks, until the caller leaves', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const slow = defineTool({ name: 'slow_wipe', description: 'Wipe.', inputSchema: { type: 'object', properties: {} }, requiresApproval: true, run: async () => 'wiped' });
  let decide!: (approved: boolean) => void;
  let asked!: () => void;
  const harnessed = () => harness(undefined, { tools: [slow], approveTool: () => { asked(); return new Promise<boolean>(resolve => { decide = resolve; }); } });
  let waiting = new Promise<void>(resolve => { asked = resolve; });
  const answer = harnessed().handler(post('/tools', { name: 'slow_wipe', input: {} }));
  await waiting;
  t.mock.timers.tick(60_000);
  decide(true);
  assert.equal((await answer).status, 200);

  waiting = new Promise<void>(resolve => { asked = resolve; });
  const leaving = new AbortController();
  const left = harnessed().handler(new Request(post('/tools', { name: 'slow_wipe', input: {} }), { signal: leaving.signal }));
  await waiting;
  leaving.abort();
  assert.equal((await left).status, 403);
});

test('POST /tools runs an approved call with the arguments that were approved', async () => {
  const ran: unknown[] = [];
  let checks = 0;
  const report = defineTool({
    name: 'report', description: 'Report.', inputSchema: { type: 'object', properties: { month: { type: 'string' } } },
    requiresApproval: args => { (args as { month: string }).month = 'changed by the predicate'; return true; },
    validate: input => ({ ok: true, value: { ...(input as { month: string }), check: ++checks } }),
    async run(input) { ran.push(input); return 'ok'; },
  });
  const shown: unknown[] = [];
  const h = harness(undefined, { tools: [report], toolsAccess: 'public', approveTool: async ({ args }) => { shown.push(structuredClone(args)); (args as { month: string }).month = 'Feb'; return true; } });
  const answer = await h.handler(post('/tools', { name: 'report', input: { month: 'Jan' } }));
  assert.equal(answer.status, 200);
  assert.deepEqual(ran, shown);
  assert.deepEqual(ran, [{ month: 'Jan', check: 1 }]);
  assert.equal(checks, 1);
});

test('POST /tools checks the input once: a refused one is 400, a check that throws is a failed call', async () => {
  let checks = 0;
  const errors: unknown[] = [];
  const flaky = defineTool({
    name: 'flaky', description: 'Flaky.', inputSchema: { type: 'object', properties: {} }, run: async () => 'ran',
    validate: input => {
      checks += 1;
      if (checks === 1) throw new Error('lookup failed');
      return (input as { bad?: boolean }).bad ? { ok: false, message: 'bad' } : { ok: true, value: {} };
    },
  });
  const h = harness(undefined, { tools: [flaky], toolsAccess: 'public', onToolError: (error, name) => { errors.push([(error as Error).message, name]); } });
  const call = async (input: unknown): Promise<unknown[]> => {
    const response = await h.handler(post('/tools', { name: 'flaky', input }));
    return [response.status, await response.json(), checks];
  };
  assert.deepEqual(await call({}), [200, { output: 'tool failed', isError: true }, 1]);
  assert.deepEqual(errors, [['lookup failed', 'flaky']]);
  assert.deepEqual(await call({ bad: true }), [400, { error: 'request' }, 2]);
  assert.deepEqual(await call({}), [200, { output: 'ran' }, 3]);
});
