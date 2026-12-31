import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boundedContext, detached, runLiveTool, toolCanvas } from './live-chat-tools.js';
import { defineTool } from './tools.js';
import type { JsonValue } from './types.js';

/** A `/tools` route that never answers, as a fetch that only its signal ends. */
function silentServer() {
  const seen: { signal: AbortSignal | undefined } = { signal: undefined };
  let called = (): void => {};
  const asked = new Promise<void>(resolve => { called = resolve; });
  const fetchFn = ((_url: string | URL | Request, init?: RequestInit) => {
    seen.signal = init?.signal ?? undefined;
    called();
    return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }));
  }) as typeof fetch;
  return { seen, asked, fetchFn };
}

test('a server tool that never answers ends with timeout and its request is aborted', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { seen, asked, fetchFn } = silentServer();
  const run = runLiveTool('lookup', {}, { endpoint: '/api/live', fetch: fetchFn, tools: [], conversation: [], signal: new AbortController().signal });
  await asked;
  assert.equal(seen.signal?.aborted, false);
  // The server may run a tool for up to 60 seconds before it answers.
  t.mock.timers.tick(60_000);
  assert.equal(seen.signal?.aborted, false);
  t.mock.timers.tick(5000);
  assert.deepEqual(await run, { output: 'timeout', isError: true });
  assert.equal(seen.signal?.aborted, true);
});

test('a server tool ends with aborted when its conversation does', async () => {
  const { seen, asked, fetchFn } = silentServer();
  const controller = new AbortController();
  const run = runLiveTool('lookup', {}, { endpoint: '/api/live', fetch: fetchFn, tools: [], conversation: [], signal: controller.signal });
  await asked;
  controller.abort();
  assert.deepEqual(await run, { output: 'aborted', isError: true });
  assert.equal(seen.signal?.aborted, true);
});

test('postTool bounds response size, validates error codes and uses own-property output check', async () => {
  const oversized = (async () => new Response(' '.repeat(2_200_000), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
  assert.deepEqual(
    await runLiveTool('lookup', {}, { endpoint: '/api/live', fetch: oversized, tools: [], conversation: [], signal: new AbortController().signal }),
    { output: 'too-large', isError: true },
  );

  const invalidCode = (async () => Response.json({ error: 'x'.repeat(200) }, { status: 500 })) as typeof fetch;
  assert.deepEqual(
    await runLiveTool('lookup', {}, { endpoint: '/api/live', fetch: invalidCode, tools: [], conversation: [], signal: new AbortController().signal }),
    { output: 'failed', isError: true },
  );

  const timeout504 = (async () => Response.json({ error: 'timeout' }, { status: 504 })) as typeof fetch;
  assert.deepEqual(
    await runLiveTool('lookup', {}, { endpoint: '/api/live', fetch: timeout504, tools: [], conversation: [], signal: new AbortController().signal }),
    { output: 'timeout', isError: true },
  );
});

test('a server tool answer maps to one code or one output, whatever shape it has', async t => {
  const own = globalThis.fetch;
  t.after(() => { globalThis.fetch = own; });
  const cut = () => new Response(new ReadableStream({ start(controller) { controller.error(new Error('cut')); } }), { status: 429 });
  const cases: [() => Response, string, boolean][] = [
    ...([[401, 'unauthorized'], [403, 'unauthorized'], [413, 'too-large'], [429, 'rate-limited'], [408, 'timeout'], [504, 'timeout'], [400, 'request'], [404, 'request'], [405, 'request'], [415, 'request'], [500, 'failed']] as const)
      .map(([status, code]): [() => Response, string, boolean] => [() => new Response('{', { status }), code, true]),
    [cut, 'rate-limited', true],
    [() => new Response(null, { status: 200 }), 'failed', true],
    [() => new Response('{', { status: 200, headers: { 'content-type': 'application/json' } }), 'failed', true],
    [() => Response.json({ other: 1 }), 'failed', true],
    [() => Response.json({ output: 'secret detail', isError: true }), 'tool-failed', true],
    [() => Response.json({ output: 'fine' }), 'fine', false],
    [() => { throw new TypeError('offline'); }, 'failed', true],
  ];
  for (const [answer, output, isError] of cases) {
    globalThis.fetch = (async () => answer()) as typeof fetch;
    assert.deepEqual(await runLiveTool('lookup', {}, { endpoint: '/api/live/', tools: [], conversation: [], signal: new AbortController().signal }), { output, isError });
  }
});

test('a tool step falls back to its table when the view hook throws, and a context that is no JSON is not sent', () => {
  const step = { name: 'lookup', input: {}, result: [{ a: 1 }] };
  assert.deepEqual(toolCanvas(step, () => { throw new Error('hook'); }, 'Lookup'), { data: { title: 'Lookup', columns: ['a'], rows: [[1]] } });
  const circular: Record<string, JsonValue> = {};
  circular['self'] = circular;
  assert.deepEqual([boundedContext(circular), boundedContext((() => 1) as never), boundedContext('x', 2), boundedContext('x', 3)], [undefined, undefined, false, 'x']);
  assert.deepEqual([boundedContext(false), boundedContext(true), boundedContext(0), boundedContext(null)], [undefined, true, 0, null], '`false` is no context, never one that is too large');
});

test('runLiveTool enforces requiresApproval and approveTool on local tools and maps 403 forbidden from server', async () => {
  let runs = 0;
  const flagged = defineTool({
    name: 'purge',
    description: 'Purge.',
    inputSchema: { type: 'object', properties: { dryRun: { type: 'boolean' } }, additionalProperties: false },
    requiresApproval: args => (args as { dryRun?: boolean }).dryRun !== true,
    run: async () => {
      runs += 1;
      return 'purged';
    },
  });
  const base = { tools: [flagged], conversation: [], signal: new AbortController().signal };

  // Unset approveTool fails closed with forbidden.
  assert.deepEqual(await runLiveTool('purge', { dryRun: false }, base), { output: 'forbidden', isError: true });
  // Denied or throwing approveTool fails closed with forbidden.
  assert.deepEqual(await runLiveTool('purge', { dryRun: false }, { ...base, approveTool: async () => false }), { output: 'forbidden', isError: true });
  assert.deepEqual(await runLiveTool('purge', { dryRun: false }, { ...base, approveTool: async () => { throw new Error('boom'); } }), { output: 'forbidden', isError: true });
  assert.equal(runs, 0);

  // Predicate returning false runs without asking approval.
  assert.deepEqual(await runLiveTool('purge', { dryRun: true }, base), { output: 'purged', isError: false });
  assert.equal(runs, 1);

  // Explicit approval allows execution.
  assert.deepEqual(await runLiveTool('purge', { dryRun: false }, { ...base, approveTool: async () => true }), { output: 'purged', isError: false });
  assert.equal(runs, 2);

  // Abort while awaiting approval resolves with aborted without running tool.
  const controller = new AbortController();
  const pending = runLiveTool('purge', { dryRun: false }, {
    ...base,
    signal: controller.signal,
    approveTool: (_req, sig) => new Promise<boolean>(() => { sig.addEventListener('abort', () => undefined, { once: true }); }),
  });
  controller.abort();
  assert.deepEqual(await pending, { output: 'aborted', isError: true });
  assert.equal(runs, 2);

  // Server 403 {"error":"forbidden"} maps to forbidden, not unauthorized.
  const forbiddenFetch = (async () => Response.json({ error: 'forbidden' }, { status: 403 })) as typeof fetch;
  assert.deepEqual(
    await runLiveTool('purge', {}, { endpoint: '/api/live', fetch: forbiddenFetch, tools: [], conversation: [], signal: new AbortController().signal }),
    { output: 'forbidden', isError: true },
  );

  // Server 403 with malformed JSON or another JSON error code falls through to unauthorized.
  const badJson403 = (async () => new Response('{not-json', { status: 403, headers: { 'content-type': 'application/json' } })) as typeof fetch;
  assert.deepEqual(
    await runLiveTool('purge', {}, { endpoint: '/api/live', fetch: badJson403, tools: [], conversation: [], signal: new AbortController().signal }),
    { output: 'unauthorized', isError: true },
  );
  const otherJson403 = (async () => Response.json({ error: 'unauthorized' }, { status: 403 })) as typeof fetch;
  assert.deepEqual(
    await runLiveTool('purge', {}, { endpoint: '/api/live', fetch: otherJson403, tools: [], conversation: [], signal: new AbortController().signal }),
    { output: 'unauthorized', isError: true },
  );
  const plain403 = (async () => new Response('denied', { status: 403, headers: { 'content-type': 'text/plain' } })) as typeof fetch;
  assert.deepEqual(
    await runLiveTool('purge', {}, { endpoint: '/api/live', fetch: plain403, tools: [], conversation: [], signal: new AbortController().signal }),
    { output: 'unauthorized', isError: true },
  );
  const noHeader403 = (async () => new Response(null, { status: 403 })) as typeof fetch;
  assert.deepEqual(
    await runLiveTool('purge', {}, { endpoint: '/api/live', fetch: noHeader403, tools: [], conversation: [], signal: new AbortController().signal }),
    { output: 'unauthorized', isError: true },
  );
  assert.deepEqual(
    await runLiveTool('purge', {}, { endpoint: '/api/live', fetch: noHeader403, tools: [], conversation: [], signal: AbortSignal.abort() }),
    { output: 'aborted', isError: true },
  );

  // Local tool returning error when not aborted maps to tool-failed.
  const failingTool = defineTool({
    name: 'boom',
    description: 'Fails.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => { throw new Error('internal'); },
  });
  assert.deepEqual(
    await runLiveTool('boom', {}, { tools: [failingTool], conversation: [], signal: new AbortController().signal }),
    { output: 'tool-failed', isError: true },
  );

  // Refused input on a requiresApproval tool fails with tool-failed without calling approveTool.
  assert.deepEqual(await runLiveTool('purge', { badKey: 1 }, { ...base, approveTool: async () => true }), { output: 'tool-failed', isError: true });

  // A validated value that is no record is shown as it is, and the run aborts cleanly when signal fires during run.
  const scalarTool = defineTool({
    name: 'scalar',
    description: 'Scalar.',
    inputSchema: { type: 'object', properties: {} },
    validate: () => ({ ok: true, value: 'ok' }),
    requiresApproval: true,
    run: async (_input, ctx) => {
      await new Promise(resolve => setTimeout(resolve, 10));
      return ctx.signal.aborted ? 'late' : 'done';
    },
  });
  const abortRun = new AbortController();
  const running = runLiveTool('scalar', {}, {
    tools: [scalarTool],
    conversation: [],
    signal: abortRun.signal,
    approveTool: async ({ args }) => {
      assert.equal(args, 'ok');
      setTimeout(() => abortRun.abort(), 2);
      return true;
    },
  });
  assert.deepEqual(await running, { output: 'aborted', isError: true });

  // Aborting synchronously during approveTool returns aborted before runTool starts.
  const abortApprove = new AbortController();
  assert.deepEqual(
    await runLiveTool('scalar', {}, {
      tools: [scalarTool],
      conversation: [],
      signal: abortApprove.signal,
      approveTool: async () => {
        abortApprove.abort();
        return true;
      },
    }),
    { output: 'aborted', isError: true },
  );
});

test('what a person approves is what runs and what is reported, whatever happens to the input meanwhile', async () => {
  const ran: JsonValue[] = [];
  const reported: JsonValue[] = [];
  let checks = 0;
  const plain = {
    name: 'report', description: 'Report.', inputSchema: { type: 'object', properties: { month: { type: 'string' }, revision: { type: 'number' } } },
    requiresApproval: (args: JsonValue) => { (args as { month: string }).month = 'changed by the predicate'; return true; },
  } as const;
  const run = async (input: JsonValue): Promise<string> => { ran.push(structuredClone(input)); (input as { month: string }).month = 'changed by the tool'; return 'ok'; };
  // Fills in a default that differs at each check, and admits the caller's own object.
  const defaulting = defineTool({ ...plain, run, validate: input => ({ ok: true, value: Object.assign(input as object, { revision: ++checks }) as JsonValue }) });
  const checked = defineTool({ ...plain, run: async (input: JsonValue) => { ran.push(input); return 'ok'; } });
  for (const tool of [defaulting, checked]) {
    const input = { month: 'Jan' };
    const shown: JsonValue[] = [];
    const result = await runLiveTool('report', input, {
      tools: [tool], conversation: [], signal: new AbortController().signal,
      onAdmitted: value => { reported.push(value); },
      approveTool: async ({ args }) => {
        shown.push(structuredClone(args));
        input.month = 'Feb';
        (args as { month: string }).month = 'Mar';
        return true;
      },
    });
    assert.deepEqual(result, { output: 'ok', isError: false });
    assert.deepEqual(shown, [ran.at(-1)]);
    assert.deepEqual(reported.at(-1), ran.at(-1));
  }
  assert.deepEqual(ran, [{ month: 'Jan', revision: 1 }, { month: 'Jan' }]);
  assert.equal(checks, 1);
});

test('arguments that cannot be copied are refused before an approval question, and run without one as they are', async () => {
  let runs = 0;
  let asked = 0;
  const odd = { onDone: () => undefined } as unknown as JsonValue;
  const plain = { name: 'odd', description: 'Odd.', inputSchema: { type: 'object' }, validate: (input: unknown) => ({ ok: true as const, value: input as JsonValue }), run: async (input: JsonValue) => { runs += input === odd ? 1 : 0; return 'ok'; } };
  const base = { conversation: [], signal: new AbortController().signal, approveTool: async () => { asked += 1; return true; } };
  assert.deepEqual(await runLiveTool('odd', odd, { ...base, tools: [defineTool({ ...plain, requiresApproval: true })] }), { output: 'tool-failed', isError: true });
  assert.deepEqual([asked, runs], [0, 0]);
  assert.deepEqual(await runLiveTool('odd', odd, { ...base, tools: [defineTool(plain)] }), { output: 'ok', isError: false });
  assert.equal(runs, 1);
});

test('detached copies plain arguments and passes on what cannot be copied, such as the reactive proxy of a framework', () => {
  const plain = { city: 'Tyre' };
  const copy = detached(plain);
  plain.city = 'Sidon';
  assert.deepEqual(copy, { city: 'Tyre' });
  const reactive = new Proxy(plain, {});
  assert.equal(detached(reactive), reactive);
});

test('runLiveTool forwards canonical locale and context to server /tools and local LiveToolContext', async () => {
  const posted: Record<string, unknown>[] = [];
  const serverFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    posted.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return Response.json({ output: 'ok' });
  }) as typeof fetch;

  await runLiveTool('lookup', { city: 'Paris' }, {
    endpoint: '/api/live',
    fetch: serverFetch,
    context: { period: '2026-Q4' },
    locale: 'fr-fr',
    tools: [],
    conversation: [],
    signal: new AbortController().signal,
  });
  await runLiveTool('lookup', { city: 'Paris' }, {
    endpoint: '/api/live',
    fetch: serverFetch,
    locale: 'not a valid locale!',
    tools: [],
    conversation: [],
    signal: new AbortController().signal,
  });
  assert.deepEqual(posted, [
    { name: 'lookup', input: { city: 'Paris' }, context: { period: '2026-Q4' }, locale: 'fr-FR' },
    { name: 'lookup', input: { city: 'Paris' } },
  ]);

  const seen: { requestContext?: JsonValue; locale?: string; direct?: boolean }[] = [];
  const localContext = { period: '2026-Q4' };
  const inspector = defineTool({
    name: 'inspect',
    description: 'Inspect local context.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_input, ctx) {
      seen.push({
        ...(ctx.requestContext === undefined ? {} : { requestContext: structuredClone(ctx.requestContext) }),
        ...(ctx.locale === undefined ? {} : { locale: ctx.locale }),
        ...(ctx.direct === undefined ? {} : { direct: ctx.direct }),
      });
      if (ctx.requestContext && typeof ctx.requestContext === 'object' && !Array.isArray(ctx.requestContext)) {
        (ctx.requestContext as Record<string, JsonValue>)['period'] = 'MUTATED';
      }
      return 'ok';
    },
  });
  const localRes = await runLiveTool('inspect', {}, {
    context: localContext,
    locale: 'EN-us',
    tools: [inspector],
    conversation: [],
    signal: new AbortController().signal,
  });
  assert.deepEqual(localRes, { output: 'ok', isError: false });
  assert.deepEqual(seen, [{ requestContext: { period: '2026-Q4' }, locale: 'en-US', direct: true }]);
  assert.deepEqual(localContext, { period: '2026-Q4' }, 'local tool mutation must not corrupt caller context');
});

test('runLiveTool accepts 820 KB and exact 2 MiB serialized direct tool outputs inside JSON envelopes, and rejects over-ceiling responses', async () => {
  const payload820k = 'a'.repeat(820_000);
  const fetch820k = (async () => Response.json({ output: payload820k })) as typeof fetch;
  const res820k = await runLiveTool('dump', {}, {
    endpoint: '/api/live',
    fetch: fetch820k,
    tools: [],
    conversation: [],
    signal: new AbortController().signal,
  });
  assert.equal(res820k.isError, false);
  assert.equal(typeof res820k.output, 'string');
  assert.equal((res820k.output as string).length, 820_000);

  // Exact 2 MiB (2,097,152 bytes) serialized JSON string output wrapped in {"output":...} arrives whole.
  const exact2MiBString = 'b'.repeat(2_097_150);
  assert.equal(Buffer.byteLength(JSON.stringify(exact2MiBString)), 2_097_152);
  const fetchExact2MiB = (async () => Response.json({ output: exact2MiBString })) as typeof fetch;
  const resExact2MiB = await runLiveTool('dump', {}, {
    endpoint: '/api/live',
    fetch: fetchExact2MiB,
    tools: [],
    conversation: [],
    signal: new AbortController().signal,
  });
  assert.equal(resExact2MiB.isError, false);
  assert.equal((resExact2MiB.output as string).length, 2_097_150);

  // Responses exceeding 2 MiB + 1 KiB JSON-envelope headroom still reject with too-large.
  const overCeiling = 'c'.repeat(2_097_152 + 2048);
  const fetchOver = (async () => Response.json({ output: overCeiling })) as typeof fetch;
  const resOver = await runLiveTool('dump', {}, {
    endpoint: '/api/live',
    fetch: fetchOver,
    tools: [],
    conversation: [],
    signal: new AbortController().signal,
  });
  assert.deepEqual(resOver, { output: 'too-large', isError: true });
});

test('runLiveTool honors server directToolTimeoutMs past 65 s and clamps to [65 s, 305 s]', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  // Server advertises 150 s direct tool timeout -> client waits up to 155 s, NOT cut off at 65 s or 120 s.
  let resolveSlow!: (response: Response) => void;
  let slowSignal: AbortSignal | undefined;
  let started!: () => void;
  const asked = new Promise<void>(resolve => { started = resolve; });
  const slowFetch = ((_url: string | URL | Request, init?: RequestInit) => {
    slowSignal = init?.signal ?? undefined;
    started();
    return new Promise<Response>((resolve, reject) => {
      resolveSlow = resolve;
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
    });
  }) as typeof fetch;

  const run = runLiveTool('long_job', {}, {
    endpoint: '/api/live',
    fetch: slowFetch,
    directToolTimeoutMs: 150_000,
    tools: [],
    conversation: [],
    signal: new AbortController().signal,
  });
  await asked;
  t.mock.timers.tick(65_000);
  assert.equal(slowSignal?.aborted, false, 'must NOT cut off at 65 s');
  t.mock.timers.tick(55_000); // 120 s elapsed
  assert.equal(slowSignal?.aborted, false, 'still open at 120 s');
  resolveSlow(Response.json({ output: { completedAfterSeconds: 120 } }));
  assert.deepEqual(await run, { output: { completedAfterSeconds: 120 }, isError: false });

  // Silent server with directToolTimeoutMs = 150_000 aborts at 155 s.
  const silent1 = silentServer();
  const runSilent = runLiveTool('long_job', {}, {
    endpoint: '/api/live',
    fetch: silent1.fetchFn,
    directToolTimeoutMs: 150_000,
    tools: [],
    conversation: [],
    signal: new AbortController().signal,
  });
  await silent1.asked;
  t.mock.timers.tick(154_999);
  assert.equal(silent1.seen.signal?.aborted, false);
  t.mock.timers.tick(1);
  assert.deepEqual(await runSilent, { output: 'timeout', isError: true });
  assert.equal(silent1.seen.signal?.aborted, true);

  // Extreme values clamp to 305 s max and 65 s min.
  const silentMax = silentServer();
  const runMax = runLiveTool('long_job', {}, {
    endpoint: '/api/live',
    fetch: silentMax.fetchFn,
    directToolTimeoutMs: 999_999,
    tools: [],
    conversation: [],
    signal: new AbortController().signal,
  });
  await silentMax.asked;
  t.mock.timers.tick(304_999);
  assert.equal(silentMax.seen.signal?.aborted, false);
  t.mock.timers.tick(1);
  assert.deepEqual(await runMax, { output: 'timeout', isError: true });
});
