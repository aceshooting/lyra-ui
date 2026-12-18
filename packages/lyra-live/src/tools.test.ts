import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defineTool, remoteTool, runTool, type JsonSchema, type LiveTool, type LiveToolContext } from './tools.js';
import type { JsonValue } from './types.js';

function context(signal = new AbortController().signal): LiveToolContext {
  return { signal, conversation: [] };
}

function echoTool(run: LiveTool['run'] = async input => input): LiveTool {
  return defineTool({ name: 'echo', description: 'Echo the input.', inputSchema: { type: 'object', required: ['q'], properties: { q: { type: 'string' } } }, run });
}

const anyObject: JsonSchema = { type: 'object', properties: {} };

interface Captured { url: string; init: RequestInit }

function fakeFetch(response: () => Response, captured: Captured[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    captured.push({ url: String(url), init: init ?? {} });
    return response();
  }) as typeof fetch;
}

test('defineTool accepts provider-safe names and rejects others', () => {
  for (const name of ['a', 'get_weather', 'tool-2', 'x'.repeat(64)]) assert.equal(defineTool({ ...echoTool(), name }).name, name);
  for (const name of ['', 'has space', 'dot.name', 'x'.repeat(65), 'caf\u00e9']) {
    assert.throws(() => defineTool({ ...echoTool(), name }), TypeError);
  }
});

test('runTool passes validated input and the conversation to run', async () => {
  let seen: { input: JsonValue; conversationLength: number } | undefined;
  const tool = echoTool(async (input, ctx) => {
    seen = { input, conversationLength: ctx.conversation.length };
    return { ok: true };
  });
  const result = await runTool(tool, { q: 'x' }, { signal: new AbortController().signal, conversation: [{ role: 'user', parts: [] }] }, 1000);
  assert.deepEqual(result, { output: { ok: true }, isError: false });
  assert.deepEqual(seen, { input: { q: 'x' }, conversationLength: 1 });
});

test('runTool returns a schema failure as an error result without running the tool', async () => {
  let ran = false;
  const tool = echoTool(async () => {
    ran = true;
    return null;
  });
  const result = await runTool(tool, { q: 1 }, context(), 1000);
  assert.equal(result.isError, true);
  assert.equal(result.output, 'invalid input at /q: Expected a string.');
  assert.equal(ran, false);
  const strict = defineTool({ name: 'strict', description: 'd', inputSchema: { type: 'object', properties: { n: { type: 'integer', maximum: 3 } }, required: ['n'], additionalProperties: false }, run: async () => null });
  for (const input of [{}, { n: 4 }, { n: 1, extra: true }, 'text']) assert.equal((await runTool(strict, input, context(), 1000)).isError, true);
  assert.deepEqual(await runTool(strict, { n: 3 }, context(), 1000), { output: null, isError: false });
});

test('defineTool and remoteTool reject schemas outside the supported subset', () => {
  const unsupported = [{ type: 'string', pattern: '^a' }, { type: 'object' }, {}, { type: 'array' }] as unknown as JsonSchema[];
  for (const inputSchema of unsupported) {
    assert.throws(() => defineTool({ ...echoTool(), inputSchema }), TypeError);
    assert.throws(() => remoteTool({ name: 'r', description: 'd', inputSchema, url: '/t' }), TypeError);
  }
  assert.equal(defineTool({ ...echoTool(), inputSchema: { type: 'string', enum: ['a', 'b'] } }).name, 'echo');
});

test('runTool returns a thrown error message truncated to 500 characters', async () => {
  const long = await runTool(echoTool(async () => { throw new Error('e'.repeat(2000)); }), { q: 'x' }, context(), 1000);
  assert.equal(long.isError, true);
  assert.equal(typeof long.output === 'string' && long.output.length <= 500, true);
  const thrownValue = await runTool(echoTool(async () => { throw 42; }), { q: 'x' }, context(), 1000);
  assert.deepEqual(thrownValue, { output: 'tool failed', isError: true });
});

test('runTool times out and aborts the run signal', async () => {
  let aborted = false;
  const tool = echoTool((_input, ctx) => new Promise(() => {
    ctx.signal.addEventListener('abort', () => { aborted = true; });
  }));
  const result = await runTool(tool, { q: 'x' }, context(), 20);
  assert.deepEqual(result, { output: 'tool timed out', isError: true });
  assert.equal(aborted, true);
});

test('runTool propagates the caller abort to the run signal', async () => {
  const controller = new AbortController();
  let aborted = false;
  const tool = echoTool((_input, ctx) => new Promise(() => {
    ctx.signal.addEventListener('abort', () => { aborted = true; });
  }));
  const pending = runTool(tool, { q: 'x' }, context(controller.signal), 10_000);
  setTimeout(() => controller.abort(), 10);
  assert.deepEqual(await pending, { output: 'tool aborted', isError: true });
  assert.equal(aborted, true);
});

test('runTool does not start a tool when the caller already aborted', async () => {
  const controller = new AbortController();
  controller.abort();
  let ran = false;
  const result = await runTool(echoTool(async () => { ran = true; return null; }), { q: 'x' }, context(controller.signal), 1000);
  assert.deepEqual(result, { output: 'tool aborted', isError: true });
  assert.equal(ran, false);
});

test('remoteTool posts exactly name and input with only content-type and same-origin credentials', async () => {
  const captured: Captured[] = [];
  const tool = remoteTool({ name: 'lookup', description: 'Look up.', inputSchema: { type: 'object', properties: { q: { type: 'string' } } }, url: '/api/live/tools', fetch: fakeFetch(() => Response.json({ output: { rows: 2 } }), captured) });
  const result = await runTool(tool, { q: 'x' }, context(), 1000);
  assert.deepEqual(result, { output: { rows: 2 }, isError: false });
  assert.equal(captured.length, 1);
  const { url, init } = captured[0]!;
  assert.equal(url, '/api/live/tools');
  assert.equal(init.method, 'POST');
  assert.equal(init.credentials, 'same-origin');
  assert.deepEqual(Object.keys(init.headers as Record<string, string>), ['content-type']);
  assert.equal((init.headers as Record<string, string>)['content-type'], 'application/json');
  assert.equal(init.body, '{"name":"lookup","input":{"q":"x"}}');
  assert.equal(init.signal instanceof AbortSignal, true);
});

test('remoteTool relays a remote error result as an error', async () => {
  const tool = remoteTool({ name: 'lookup', description: 'Look up.', inputSchema: anyObject, url: '/t', fetch: fakeFetch(() => Response.json({ output: 'upstream said no', isError: true })) });
  assert.deepEqual(await runTool(tool, {}, context(), 1000), { output: 'upstream said no', isError: true });
});

test('remoteTool maps non-2xx to a status-only error without the body', async () => {
  const tool = remoteTool({ name: 'lookup', description: 'Look up.', inputSchema: anyObject, url: '/t', fetch: fakeFetch(() => new Response('secret detail', { status: 502 })) });
  assert.deepEqual(await runTool(tool, {}, context(), 1000), { output: 'remote tool failed (502)', isError: true });
});

test('remoteTool rejects bodies over maxResponseBytes and malformed bodies', async () => {
  const big = remoteTool({ name: 'lookup', description: 'Look up.', inputSchema: anyObject, url: '/t', maxResponseBytes: 64, fetch: fakeFetch(() => Response.json({ output: 'x'.repeat(100) })) });
  assert.deepEqual(await runTool(big, {}, context(), 1000), { output: 'remote tool response too large', isError: true });
  const declared = remoteTool({ name: 'lookup', description: 'Look up.', inputSchema: anyObject, url: '/t', maxResponseBytes: 64, fetch: fakeFetch(() => new Response('{}', { headers: { 'content-length': '999' } })) });
  assert.deepEqual(await runTool(declared, {}, context(), 1000), { output: 'remote tool response too large', isError: true });
  for (const body of ['not json', '[1]', '{"result":1}']) {
    const malformed = remoteTool({ name: 'lookup', description: 'Look up.', inputSchema: anyObject, url: '/t', fetch: fakeFetch(() => new Response(body)) });
    assert.deepEqual(await runTool(malformed, {}, context(), 1000), { output: 'remote tool response invalid', isError: true });
  }
});

test('remoteTool aborts its fetch when the caller aborts', async () => {
  const controller = new AbortController();
  let fetchSignal: AbortSignal | undefined;
  const hanging = (async (_url: string | URL | Request, init?: RequestInit) => {
    fetchSignal = init?.signal ?? undefined;
    return new Promise<Response>(() => {});
  }) as typeof fetch;
  const tool = remoteTool({ name: 'lookup', description: 'Look up.', inputSchema: anyObject, url: '/t', fetch: hanging });
  const pending = runTool(tool, {}, context(controller.signal), 10_000);
  setTimeout(() => controller.abort(), 10);
  assert.deepEqual(await pending, { output: 'tool aborted', isError: true });
  assert.equal(fetchSignal?.aborted, true);
});

test('remoteTool validates its name', () => {
  assert.throws(() => remoteTool({ name: 'bad name', description: 'd', inputSchema: anyObject, url: '/t' }), TypeError);
});
