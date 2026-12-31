/**
 * Tests for request `context`/`locale` propagation into `LiveToolContext` (both `/chat` and
 * `/tools`), `LiveAuthorizeResult` (401/403 + `extensions`, fail-closed), `LiveRequestExtensions`
 * opacity/immutability, middleware extension forwarding (`handler(req, { extensions })` &
 * `toNodeListener`), and origin-separation / non-leakage security invariants.
 */
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { inspect } from 'node:util';
import { textRound, toolRound } from '../test/fake-connector.js';
import { chat, get, harness, lines, post } from '../test/server-fixtures.js';
import type { LiveConnector, LiveModelRequest, LiveStreamEvent } from './connector.js';
import {
  createRequestExtensions,
  isRequestExtensions,
  LiveRequestExtensions,
  liveRequestExtensions,
  toNodeListener,
  type LiveAuthorizeResult,
  type LiveTranscript,
  type LiveTranscriptStore,
  type LiveTurnReport,
} from './server.js';
import { defineTool, type LiveToolContext } from './tools.js';
import type { JsonValue } from './types.js';

const WORKSPACE = Symbol('workspace');
const PRINCIPAL = Symbol('principal');

interface ObservedToolCall {
  input: JsonValue;
  requestContext: JsonValue | undefined;
  locale: string | undefined;
  owner: unknown;
  direct: boolean | undefined;
  workspace: unknown;
  principal: unknown;
  rawExtensions: LiveRequestExtensions | undefined;
}

function deeplyNested(levels: number): JsonValue {
  let value: JsonValue = 1;
  for (let i = 0; i < levels; i += 1) value = [value];
  return value;
}

async function errorOf(response: Response): Promise<unknown> {
  return (await response.json() as { error?: unknown }).error;
}

test('LiveRequestExtensions is immutable, opaque to JSON/inspect/enumeration, and merges cleanly', () => {
  const secretToken = 'SECRET_API_TOKEN_98765';
  const base = createRequestExtensions({
    [WORKSPACE]: { id: 'ws-1', token: secretToken },
    role: 'viewer',
  });
  assert.equal(isRequestExtensions(base), true);
  assert.equal(createRequestExtensions(base), base);
  assert.equal(createRequestExtensions().size, 0);
  assert.equal(createRequestExtensions(new Map()).size, 0);
  assert.equal(createRequestExtensions({}).size, 0);
  const withHidden = Object.defineProperty({ visible: 1 }, 'hidden', { value: 2, enumerable: false });
  assert.equal(createRequestExtensions(withHidden).has('visible'), true);
  assert.equal(createRequestExtensions(withHidden).has('hidden'), false);
  assert.equal(base.size, 2);
  assert.equal(base.has(WORKSPACE), true);
  assert.equal(base.has('role'), true);
  assert.equal(base.get('role'), 'viewer');
  assert.deepEqual(base.get(WORKSPACE), { id: 'ws-1', token: secretToken });

  // Opaque to JSON.stringify, Object.keys, symbols, String(), util.inspect().
  assert.equal(JSON.stringify(base), undefined);
  assert.equal(JSON.stringify({ ok: true, ext: base }), '{"ok":true}');
  assert.deepEqual(Object.keys(base), []);
  assert.deepEqual(Object.getOwnPropertyNames(base), []);
  assert.deepEqual(Object.getOwnPropertySymbols(base), []);
  assert.equal(String(base), 'LiveRequestExtensions(..)');
  assert.equal(inspect(base), 'LiveRequestExtensions(..)');
  assert.equal(inspect(base).includes(secretToken), false);
  assert.equal(Object.isFrozen(base), true);

  // Merge and with() never mutate the original instance; overlay wins on collision.
  const auth = createRequestExtensions(new Map<symbol | string, unknown>([
    ['role', 'admin'],
    [PRINCIPAL, { subject: 'alice' }],
  ]));
  const merged = base.merge(auth);
  assert.equal(merged.get('role'), 'admin');
  assert.deepEqual(merged.get(WORKSPACE), { id: 'ws-1', token: secretToken });
  assert.deepEqual(merged.get(PRINCIPAL), { subject: 'alice' });
  assert.equal(base.get('role'), 'viewer', 'base was not mutated');
  assert.equal(base.has(PRINCIPAL), false);

  const extended = base.with('extra', 42);
  assert.equal(extended.get('extra'), 42);
  assert.equal(base.has('extra'), false);
  assert.throws(() => base.with(123 as never, 'bad'), TypeError);

  const empty = createRequestExtensions();
  assert.equal(empty.merge(auth), auth);
  assert.equal(base.merge(empty), base);

  // Private brand check rejects forged prototypes and invalid constructor calls.
  const forged = Object.create(LiveRequestExtensions.prototype) as LiveRequestExtensions;
  assert.equal(isRequestExtensions(forged), false);
  assert.equal(forged.size, 0);
  assert.equal(forged.has('role'), false);
  assert.equal(forged.get('role'), undefined);
  assert.throws(() => new LiveRequestExtensions(Symbol('fake'), new Map()), TypeError);
  assert.throws(() => createRequestExtensions('bad' as never), TypeError);
  assert.throws(() => createRequestExtensions([] as never), TypeError);
  assert.throws(() => createRequestExtensions(new Map([[123 as never, 'bad']])), TypeError);
});

test('/chat and /tools propagate deep-cloned requestContext, canonical locale, and direct flag', async () => {
  const seen: ObservedToolCall[] = [];
  const makeTool = (name: string, mutateValue: string) => defineTool({
    name,
    description: 'Inspects LiveToolContext and attempts to mutate requestContext.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(input, ctx: LiveToolContext) {
      seen.push({
        input,
        requestContext: ctx.requestContext === undefined ? undefined : structuredClone(ctx.requestContext),
        locale: ctx.locale,
        owner: ctx.owner,
        direct: ctx.direct,
        workspace: ctx.extensions?.get(WORKSPACE),
        principal: ctx.extensions?.get(PRINCIPAL),
        rawExtensions: ctx.extensions,
      });
      // Mutate ctx.requestContext in place: must NOT corrupt parallel siblings or later rounds.
      if (ctx.requestContext && typeof ctx.requestContext === 'object' && !Array.isArray(ctx.requestContext)) {
        (ctx.requestContext as Record<string, JsonValue>)['period'] = mutateValue;
      }
      return { ok: true };
    },
  });

  const h = harness([
    toolRound([
      { id: 'c1', name: 'tool_a', input: {} },
      { id: 'c2', name: 'tool_b', input: {} },
    ]),
    toolRound([{ id: 'c3', name: 'tool_a', input: {} }]),
    textRound('All done.'),
  ], {
    tools: [makeTool('tool_a', 'MUTATED_A'), makeTool('tool_b', 'MUTATED_B')],
  });

  const chatRes = await h.handler(post('/chat', chat({
    locale: 'FR-be',
    context: { period: '2026-Q4', filters: { region: 'EU' } },
  })));
  assert.equal(chatRes.status, 200);
  const events = await lines(chatRes);
  assert.equal(events.at(-1)?.['type'], 'done');

  assert.equal(seen.length, 3);
  for (const call of seen) {
    assert.deepEqual(call.requestContext, { period: '2026-Q4', filters: { region: 'EU' } });
    assert.equal(call.locale, 'fr-BE');
    assert.equal(call.direct, false);
  }

  // Direct POST /tools receives validated requestContext, canonical locale, and direct: true.
  const directRes = await h.handler(post('/tools', {
    name: 'tool_a',
    input: {},
    locale: 'EN-us',
    context: { period: '2026-Q1' },
  }));
  assert.equal(directRes.status, 200);
  assert.deepEqual(await directRes.json(), { output: { ok: true } });

  const directCall = seen.at(-1)!;
  assert.deepEqual(directCall.requestContext, { period: '2026-Q1' });
  assert.equal(directCall.locale, 'en-US');
  assert.equal(directCall.direct, true);
});

test('/chat and /tools validate context nesting depth, byte limit, and locale identically', async () => {
  let toolRuns = 0;
  const probe = defineTool({
    name: 'probe',
    description: 'Counts runs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run() {
      toolRuns += 1;
      return 'ok';
    },
  });
  const h = harness([], { tools: [probe], limits: { maxContextBytes: 512 } });

  // Depth 65 -> 400 request on both /chat and /tools.
  const deep = deeplyNested(65);
  for (const [path, body] of [['/chat', chat({ context: deep })], ['/tools', { name: 'probe', input: {}, context: deep }]] as const) {
    const res = await h.handler(post(path, body));
    assert.equal(res.status, 400, `${path} deep context`);
    assert.equal(await errorOf(res), 'request');
  }

  // Oversized context -> 413 context-too-large on both /chat and /tools.
  const big = { blob: 'x'.repeat(600) };
  for (const [path, body] of [['/chat', chat({ context: big })], ['/tools', { name: 'probe', input: {}, context: big }]] as const) {
    const res = await h.handler(post(path, body));
    assert.equal(res.status, 413, `${path} oversized context`);
    assert.equal(await errorOf(res), 'context-too-large');
  }

  // Malformed locales on /tools -> 400 request.
  for (const badLocale of ['not a locale', '', 42, 'en-Latn-US-x-abcdefghijklmnopqrstuvwx']) {
    const res = await h.handler(post('/tools', { name: 'probe', input: {}, locale: badLocale }));
    assert.equal(res.status, 400);
    assert.equal(await errorOf(res), 'request');
  }

  assert.equal(toolRuns, 0);
  assert.equal(h.connector.calls, 0);
});

test('model tool arguments never spoof requestContext, locale, owner, extensions, or direct', async () => {
  const spoofedArgs: JsonValue = {
    requestContext: { period: 'SPOOFED' },
    context: { period: 'SPOOFED' },
    locale: 'de-DE',
    extensions: { admin: true },
    owner: 'victim-owner',
    user: 'victim-user',
    direct: true,
  };
  const seen: ObservedToolCall[] = [];
  const probe = defineTool({
    name: 'inspect',
    description: 'Inspects LiveToolContext.',
    inputSchema: {
      type: 'object',
      properties: {
        requestContext: { type: 'object', properties: { period: { type: 'string' } } },
        context: { type: 'object', properties: { period: { type: 'string' } } },
        locale: { type: 'string' },
        extensions: { type: 'object', properties: { admin: { type: 'boolean' } } },
        owner: { type: 'string' },
        user: { type: 'string' },
        direct: { type: 'boolean' },
      },
    },
    async run(input, ctx) {
      seen.push({
        input,
        requestContext: ctx.requestContext,
        locale: ctx.locale,
        owner: ctx.owner,
        direct: ctx.direct,
        workspace: ctx.extensions?.get(WORKSPACE),
        principal: ctx.extensions?.get(PRINCIPAL),
        rawExtensions: ctx.extensions,
      });
      return { ok: true };
    },
  });

  const h = harness([
    toolRound([{ id: 'c1', name: 'inspect', input: spoofedArgs }]),
    textRound('First done.'),
    toolRound([{ id: 'c2', name: 'inspect', input: spoofedArgs }]),
    textRound('Second done.'),
  ], {
    tools: [probe],
    authorize: async () => ({ ok: true, extensions: createRequestExtensions({ [PRINCIPAL]: { subject: 'real-user', role: 'analyst' } }) }),
    identify: request => liveRequestExtensions(request)?.get<{ subject: string }>(PRINCIPAL)?.subject,
  });

  // Turn 1: explicit request context + locale.
  await lines(await h.handler(post('/chat', chat({ locale: 'fr-FR', context: { period: 'REAL-2026' } }))));
  // Turn 2: omitted request context + locale.
  await lines(await h.handler(post('/chat', chat())));

  assert.equal(seen.length, 2);
  assert.deepEqual(seen[0]!.input, spoofedArgs);
  assert.deepEqual(seen[0]!.requestContext, { period: 'REAL-2026' });
  assert.equal(seen[0]!.locale, 'fr-FR');
  assert.equal(seen[0]!.owner, 'real-user');
  assert.equal(seen[0]!.direct, false);
  assert.deepEqual(seen[0]!.principal, { subject: 'real-user', role: 'analyst' });

  assert.deepEqual(seen[1]!.input, spoofedArgs);
  assert.equal(seen[1]!.requestContext, undefined);
  assert.equal(seen[1]!.locale, undefined);
  assert.equal(seen[1]!.owner, 'real-user');
  assert.equal(seen[1]!.direct, false);
  assert.deepEqual(seen[1]!.principal, { subject: 'real-user', role: 'analyst' });
});

test('authorize supports 403 forbidden and fails closed on every malformed verdict', async () => {
  const probe = defineTool({
    name: 'probe',
    description: 'Probe.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run() { return 'ok'; },
  });

  // 403 forbidden before body read across routes.
  const h403 = harness([], {
    tools: [probe],
    authorize: async () => ({ ok: false, status: 403 }),
  });
  for (const request of [
    get('/config'),
    post('/chat', '{not-json'),
    post('/tools', '{not-json'),
    get('/history'),
  ]) {
    const res = await h403.handler(request);
    assert.equal(res.status, 403, request.url);
    assert.equal(await errorOf(res), 'forbidden');
    assert.equal(request.bodyUsed, false);
  }

  // Every malformed verdict fails closed with 401 unauthorized.
  const invalidVerdicts: unknown[] = [
    false,
    null,
    undefined,
    'yes',
    1,
    {},
    [],
    new Date(),
    { ok: 'yes' },
    { ok: 1 },
    { ok: true, status: 403 },
    { ok: true, extra: 1 },
    { ok: true, extension: { typo: true } },
    { ok: true, extensions: null },
    { ok: true, extensions: 'bad' },
    { ok: true, extensions: [] },
    { ok: true, extensions: new Date() },
    { ok: true, extensions: new Map([[1 as unknown as string, 'x']]) },
    { ok: false },
    { ok: false, status: 401 },
    { ok: false, status: 200 },
    { ok: false, status: 500 },
    { ok: false, status: '403' },
    { ok: false, status: 403, extra: true },
  ];
  for (const verdict of invalidVerdicts) {
    const h = harness([textRound('never')], { authorize: () => verdict as LiveAuthorizeResult });
    const res = await h.handler(post('/chat', chat()));
    assert.equal(res.status, 401, `expected 401 for ${inspect(verdict)}`);
    assert.equal(await errorOf(res), 'unauthorized');
    assert.equal(h.connector.calls, 0);
  }

  // Runtime 2nd arguments (Deno ServeHandlerInfo, Bun Server, Worker env, router params) are ignored:
  // only `{ extensions: createRequestExtensions(...) }` attaches middleware extensions; nothing else fails with 500.
  class ServeHandlerInfo {
    readonly remoteAddr = { hostname: '127.0.0.1' };
  }
  const observedRuntimeExt: (LiveRequestExtensions | undefined)[] = [];
  const runtimeProbe = defineTool({
    name: 'probe',
    description: 'Probe.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_input, ctx) {
      observedRuntimeExt.push(ctx.extensions);
      return 'ok';
    },
  });
  const hRuntime = harness([], {
    tools: [runtimeProbe],
    authorize: request => {
      observedRuntimeExt.push(liveRequestExtensions(request));
      return true;
    },
  });
  const runtimeArgs: unknown[] = [
    new ServeHandlerInfo(),
    { params: { id: '1' } },
    { extensions: 'prod' },
    { extensions: { token: 'x' } },
    { extensions: Object.create(LiveRequestExtensions.prototype) },
    null,
    'runtime-arg',
  ];
  for (const arg of runtimeArgs) {
    const res = await hRuntime.handler(post('/tools', { name: 'probe', input: {} }), arg as never);
    assert.equal(res.status, 200, `expected 200 when 2nd arg is ${inspect(arg)}`);
  }
  assert.equal(observedRuntimeExt.length, runtimeArgs.length * 2);
  assert.ok(observedRuntimeExt.every(ext => ext === undefined), 'runtime 2nd args must never attach extensions');
});

test('middleware and authorize extensions merge without mutating, isolate callers, and never leak', async () => {
  const secretAlpha = 'SECRET_WORKSPACE_KEY_ALPHA_999';
  const secretBeta = 'SECRET_WORKSPACE_KEY_BETA_888';
  const hookSeen: { hook: string; principal: unknown; workspace: unknown }[] = [];
  const reports: LiveTurnReport[] = [];
  const seenCalls: ObservedToolCall[] = [];
  const storedTranscripts = new Map<string, LiveTranscript>();
  const transcripts: LiveTranscriptStore = {
    async load(id) { return storedTranscripts.get(id); },
    async save(id, transcript) { storedTranscripts.set(id, structuredClone(transcript)); },
  };

  const inspectTool = defineTool({
    name: 'inspect',
    description: 'Inspects extensions.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(input, ctx) {
      seenCalls.push({
        input,
        requestContext: ctx.requestContext,
        locale: ctx.locale,
        owner: ctx.owner,
        direct: ctx.direct,
        workspace: ctx.extensions?.get(WORKSPACE),
        principal: ctx.extensions?.get(PRINCIPAL),
        rawExtensions: ctx.extensions,
      });
      return { ok: true };
    },
  });

  const connectorRequests: LiveModelRequest[] = [];
  let callSeq = 0;
  const concurrentConnector: LiveConnector = {
    provider: 'fake',
    async *stream(req: LiveModelRequest): AsyncIterable<LiveStreamEvent> {
      connectorRequests.push(structuredClone(req));
      const last = req.messages.at(-1);
      if (last?.role === 'user') {
        callSeq += 1;
        yield { type: 'tool-call', id: `c${callSeq}`, name: 'inspect', input: {} };
        yield { type: 'usage', usage: { input: 10, output: 5 } };
        yield { type: 'stop', reason: 'tool-use' };
      } else {
        yield { type: 'text-delta', text: 'Done.' };
        yield { type: 'usage', usage: { input: 8, output: 4 } };
        yield { type: 'stop', reason: 'end' };
      }
    },
  };

  const h = harness([], {
    providers: { fake: { connector: concurrentConnector, label: 'Fake', models: ['model-a'] } },
    tools: [inspectTool],
    transcripts,
    authorize: request => {
      const mwWs = liveRequestExtensions(request)?.get(WORKSPACE);
      hookSeen.push({ hook: 'authorize', principal: liveRequestExtensions(request)?.get(PRINCIPAL), workspace: mwWs });
      const token = request.headers.get('x-token');
      if (!token) return { ok: false, status: 401 };
      return {
        ok: true,
        // Overrides middleware PRINCIPAL while preserving middleware WORKSPACE.
        extensions: createRequestExtensions({ [PRINCIPAL]: { subject: `user-${token}`, role: `role-${token}` } }),
      };
    },
    identify: request => {
      const principal = liveRequestExtensions(request)?.get<{ subject: string }>(PRINCIPAL);
      hookSeen.push({ hook: 'identify', principal, workspace: liveRequestExtensions(request)?.get(WORKSPACE) });
      return principal?.subject;
    },
    rateLimit: request => {
      hookSeen.push({ hook: 'rateLimit', principal: liveRequestExtensions(request)?.get(PRINCIPAL), workspace: liveRequestExtensions(request)?.get(WORKSPACE) });
      return true;
    },
    turnOptions: request => {
      hookSeen.push({ hook: 'turnOptions', principal: liveRequestExtensions(request)?.get(PRINCIPAL), workspace: liveRequestExtensions(request)?.get(WORKSPACE) });
      return {};
    },
    context: request => {
      hookSeen.push({ hook: 'context', principal: liveRequestExtensions(request)?.get(PRINCIPAL), workspace: liveRequestExtensions(request)?.get(WORKSPACE) });
      return undefined;
    },
    onTurn: report => { reports.push(report); },
  });

  const sharedBaseExt = createRequestExtensions({
    [WORKSPACE]: { id: 'ws-alpha', token: secretAlpha },
    [PRINCIPAL]: { subject: 'mw-placeholder', role: 'guest' },
  });
  const betaExt = createRequestExtensions({
    [WORKSPACE]: { id: 'ws-beta', token: secretBeta },
  });

  const [resA, resB] = await Promise.all([
    h.handler(post('/chat', { provider: 'fake', model: 'model-a', prompt: 'Hi alpha' }, { 'x-token': 'alpha' }), { extensions: sharedBaseExt }),
    h.handler(post('/chat', { provider: 'fake', model: 'model-a', prompt: 'Hi beta' }, { 'x-token': 'beta' }), { extensions: betaExt }),
  ]);
  assert.equal(resA.status, 200);
  assert.equal(resB.status, 200);
  const [wireA, wireB] = await Promise.all([lines(resA), lines(resB)]);

  // Shared middleware LiveRequestExtensions was NOT mutated by authorize merge.
  assert.deepEqual(sharedBaseExt.get(PRINCIPAL), { subject: 'mw-placeholder', role: 'guest' });

  // Direct /tools also receives merged middleware + auth extensions.
  const directRes = await h.handler(
    post('/tools', { name: 'inspect', input: {} }, { 'x-token': 'alpha' }),
    { extensions: createRequestExtensions({ [WORKSPACE]: { id: 'ws-direct', token: secretAlpha } }) },
  );
  assert.equal(directRes.status, 200);
  const directText = await directRes.text();

  // Every hook saw the merged auth principal.
  for (const name of ['identify', 'rateLimit', 'turnOptions', 'context']) {
    assert.ok(hookSeen.some(entry => entry.hook === name && (entry.principal as { subject?: string })?.subject === 'user-alpha'), `hook ${name} saw auth principal`);
  }

  // Exact per-caller isolation in tools.
  const alphaChat = seenCalls.find(c => c.direct === false && c.owner === 'user-alpha')!;
  const betaChat = seenCalls.find(c => c.direct === false && c.owner === 'user-beta')!;
  const alphaDirect = seenCalls.find(c => c.direct === true)!;
  assert.deepEqual(alphaChat.workspace, { id: 'ws-alpha', token: secretAlpha });
  assert.deepEqual(alphaChat.principal, { subject: 'user-alpha', role: 'role-alpha' });
  assert.deepEqual(betaChat.workspace, { id: 'ws-beta', token: secretBeta });
  assert.deepEqual(betaChat.principal, { subject: 'user-beta', role: 'role-beta' });
  assert.deepEqual(alphaDirect.workspace, { id: 'ws-direct', token: secretAlpha });
  assert.deepEqual(alphaDirect.principal, { subject: 'user-alpha', role: 'role-alpha' });

  // Zero leakage invariant: secrets NEVER appear in connector requests, wire events, history, transcripts, or turn reports.
  const dumps = [
    JSON.stringify(connectorRequests),
    JSON.stringify(wireA),
    JSON.stringify(wireB),
    directText,
    JSON.stringify(h.store.records),
    JSON.stringify([...storedTranscripts.values()]),
    JSON.stringify(reports),
  ];
  for (const secret of [secretAlpha, secretBeta, 'ws-alpha', 'ws-beta', 'role-alpha', 'role-beta']) {
    for (const dump of dumps) {
      assert.equal(dump.includes(secret), false, `secret ${secret} must never leak`);
    }
  }
});

test('public /tools receives middleware extensions without running authorize or setting owner, and toNodeListener forwards extensions', async () => {
  const seen: { workspace: unknown; owner: unknown; direct: boolean | undefined }[] = [];
  const probe = defineTool({
    name: 'probe',
    description: 'Probe.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(_input, ctx) {
      seen.push({ workspace: ctx.extensions?.get('workspace'), owner: ctx.owner, direct: ctx.direct });
      return 'ok';
    },
  });
  const h = harness([], {
    tools: [probe],
    toolsAccess: 'public',
    authorize: () => ({ ok: true, extensions: { workspace: 'from-auth' } }),
    identify: () => 'should-not-attach',
  });

  const direct = await h.handler(
    post('/tools', { name: 'probe', input: {} }),
    { extensions: createRequestExtensions({ workspace: 'from-middleware' }) },
  );
  assert.equal(direct.status, 200);
  assert.deepEqual(seen.pop(), { workspace: 'from-middleware', owner: undefined, direct: true });

  // toNodeListener converts LiveRequestExtensionsInput and fails closed with 500 on an invalid hook return.
  const server: Server = createServer(toNodeListener(h.handler, {
    extensions: req => {
      if (req.headers['x-ws'] === 'invalid') return 'bad-shape' as never;
      return { workspace: `node:${String(req.headers['x-ws'] ?? 'none')}` };
    },
  }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const res = await fetch(`${base}/api/live/tools`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ws': 'tenant-7' },
      body: JSON.stringify({ name: 'probe', input: {} }),
    });
    assert.equal(res.status, 200);
    assert.deepEqual(seen.pop(), { workspace: 'node:tenant-7', owner: undefined, direct: true });

    const invalid = await fetch(`${base}/api/live/tools`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ws': 'invalid' },
      body: JSON.stringify({ name: 'probe', input: {} }),
    });
    assert.equal(invalid.status, 500);
    assert.deepEqual(await invalid.json(), { error: 'failed' });
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
