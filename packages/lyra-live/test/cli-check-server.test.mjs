import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { createLiveChatHandler } from '../dist/server.js';

const cli = fileURLToPath(new URL('../bin/lyra-live.mjs', import.meta.url));
const packageDir = fileURLToPath(new URL('..', import.meta.url));
const scratchRoot = fileURLToPath(new URL('../.test-output/', import.meta.url));
/** A fake credential: it must never appear in the checker's output. */
const PASSWORD = 'test-pass-not-real';
/** The child processes get no inherited environment beyond PATH, so no real provider key can leak in. */
const cleanEnv = { PATH: process.env.PATH ?? '' };

/** Run the CLI without blocking the event loop (the servers under test live in this process). */
function check(...args) {
  return new Promise(resolve => {
    execFile(process.execPath, [cli, 'check-server', ...args], { encoding: 'utf8', env: cleanEnv, timeout: 60_000 }, (error, stdout, stderr) => {
      resolve({ status: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stdout, stderr });
    });
  });
}
const byId = report => Object.fromEntries(report.checks.map(c => [c.id, c]));
const failing = report => report.checks.filter(c => c.status === 'fail').map(c => c.id).sort();

/** Serve a Fetch-API handler (or a raw Node listener) on a loopback port. */
async function serve(handler, raw = undefined) {
  const server = createServer(raw ?? (async (req, res) => {
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const hopByHop = new Set(['host', 'connection', 'keep-alive', 'transfer-encoding', 'upgrade']);
    const headers = Object.entries(req.headers).filter(([name, value]) => typeof value === 'string' && !hopByHop.has(name));
    const request = new Request(`http://127.0.0.1${req.url}`, { method: req.method, headers, ...(hasBody ? { body: Readable.toWeb(req), duplex: 'half' } : {}) });
    const response = await handler(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) await pipeline(Readable.fromWeb(response.body), res);
    else res.end();
  }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => server.close(resolve)) };
}

function fakeConnector() {
  const state = { calls: 0 };
  return {
    state,
    connector: {
      provider: 'fake',
      async *stream() {
        state.calls += 1;
        yield { type: 'text-delta', text: 'ok' };
        yield { type: 'usage', usage: { input: 3, output: 1 } };
        yield { type: 'stop', reason: 'end' };
      },
    },
  };
}

function referenceHandler(authorize = async () => true) {
  const fake = fakeConnector();
  const handler = createLiveChatHandler({
    providers: { fake: { connector: fake.connector, label: 'Fake', models: ['model-a', 'model-b'], dataLeavesHost: false } },
    catalog: liveDashboardCatalog,
    authorize,
    basePath: '/api/live',
  });
  return { handler, fake };
}

test('the reference handler passes the non-mutating probes without calling the model', async () => {
  const { handler, fake } = referenceHandler();
  const server = await serve(handler);
  try {
    const result = await check(`${server.url}/api/live/`, '--json');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.url, `${server.url}/api/live`);
    assert.deepEqual(failing(report), []);
    const checks = byId(report);
    for (const id of ['config-status', 'config-headers', 'config-schema', 'unknown-route', 'wrong-method']) assert.equal(checks[id]?.status, 'pass', id);
    assert.equal(checks['history']?.status, 'skip', 'no store: history routes not probed');
    assert.equal(checks['chat']?.status, 'skip', 'chat only with --chat');
    assert.equal(fake.state.calls, 0, 'no model call without --chat');
  } finally { await server.close(); }
});

test('--chat sends one prompt and checks the stream; the human table is the default output', async () => {
  const { handler, fake } = referenceHandler();
  const server = await serve(handler);
  try {
    const result = await check(`${server.url}/api/live`, '--chat', '--provider', 'fake', '--model', 'model-b');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(fake.state.calls, 1);
    assert.match(result.stdout, /^check\s+result\s+detail$/mu);
    assert.match(result.stdout, /^chat-ordering\s+pass\s/mu);
    assert.match(result.stdout, /^chat-events\s+pass\s/mu);
    assert.match(result.stdout, /fake \/ model-b/u);
    assert.match(result.stdout, /^ok: \d+ passed, 0 failed/mu);
    const unknown = await check(`${server.url}/api/live`, '--chat', '--json', '--model', 'model-z');
    assert.equal(unknown.status, 1);
    assert.equal(byId(JSON.parse(unknown.stdout))['chat'].status, 'fail', 'an unlisted model is reported, not sent');
    assert.equal(fake.state.calls, 1);
  } finally { await server.close(); }
});

test('--model may name a model that a shortened list leaves out', async () => {
  const { connector, state } = fakeConnector();
  const models = Array.from({ length: 201 }, (_, index) => `model-${index}`);
  const server = await serve(createLiveChatHandler({ providers: { fake: { connector, models } }, catalog: liveDashboardCatalog, authorize: async () => true }));
  try {
    for (const [model, status, calls] of [['model-200', 0, 1], ['model-201', 1, 1]]) {
      const result = await check(server.url, '--chat', '--model', model);
      assert.deepEqual([result.status, state.calls], [status, calls], result.stdout);
    }
  } finally { await server.close(); }
});

test('a tools-only server passes the probes and --chat is skipped, not failed', async () => {
  const handler = createLiveChatHandler({
    providers: {},
    tools: [{ name: 'echo', description: 'Echo.', inputSchema: { type: 'object', properties: {} }, run: async () => 'ok' }],
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  });
  const server = await serve(handler);
  try {
    const result = await check(server.url, '--chat', '--json');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const checks = byId(JSON.parse(result.stdout));
    assert.equal(checks['config-schema'].status, 'pass');
    assert.equal(checks['chat'].status, 'skip');
    assert.match(checks['chat'].detail, /tools-only/u);
  } finally { await server.close(); }
});

test('401 is reported as auth required; --header authenticates and is never echoed', async () => {
  const { handler } = referenceHandler(async request => request.headers.get('authorization') === `Bearer ${PASSWORD}`);
  const server = await serve(handler);
  try {
    const anonymous = await check(`${server.url}/api/live`, '--json');
    assert.equal(anonymous.status, 3);
    const report = JSON.parse(anonymous.stdout);
    assert.equal(report.ok, false);
    assert.equal(report.authRequired, true);
    assert.equal(report.checks.some(c => c.status === 'fail'), false);
    assert.equal(byId(report)['config-status'].status, 'auth');
    assert.match(byId(report)['config-status'].detail, /auth required/u);
    assert.equal(byId(report)['config-schema'].status, 'skip');
    const human = await check(`${server.url}/api/live`);
    assert.match(human.stdout, /auth required/u);
    assert.match(human.stdout, /needs credentials: .*pass --header/u);
    const authorized = await check(`${server.url}/api/live`, '--json', '--chat', '--header', `authorization: Bearer ${PASSWORD}`);
    assert.equal(authorized.status, 0, authorized.stdout);
    assert.equal(authorized.stdout.includes(PASSWORD) || authorized.stderr.includes(PASSWORD), false);
  } finally { await server.close(); }
});

test('a non-conformant server fails the header, schema and route checks', async () => {
  const server = await serve(undefined, (req, res) => {
    if (req.url === '/api/config') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'server', providers: [{ id: 'p', label: 'P', models: [{ id: 'm', label: 'M' }], dataLeavesHost: true, apiKey: 'test-key-not-real' }] }));
      return;
    }
    if (req.url === '/api/chat' && req.method === 'POST') {
      res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      res.end('{"type":"text","text":"a"}\nnot json\n{"type":"start","conversationId":"conversation-1"}\n');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<p>hi</p>');
  });
  try {
    const result = await check(`${server.url}/api`, '--json', '--chat');
    assert.equal(result.status, 1);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(failing(report), ['chat-events', 'chat-ordering', 'chat-outcome', 'config-headers', 'config-schema', 'unknown-route', 'wrong-method']);
    const checks = byId(report);
    assert.match(checks['config-schema'].detail, /additionalProperties apiKey/u);
    assert.match(checks['config-headers'].detail, /cache-control/u);
    assert.match(checks['chat-events'].detail, /1 malformed line/u);
    assert.match(checks['chat-ordering'].detail, /the first event is start/u);
    assert.equal(result.stdout.includes('test-key-not-real'), false, 'response bodies are never echoed');
  } finally { await server.close(); }
});

test('usage errors exit 2', async () => {
  for (const args of [['ftp://example.test'], ['not a url'], ['http://127.0.0.1:9', '--model'], ['http://127.0.0.1:9', '--header', 'no-colon'], ['http://127.0.0.1:9', 'extra']]) {
    const result = await check(...args);
    assert.equal(result.status, 2, args.join(' '));
    assert.match(result.stderr, /lyra-live check-server <url>/u);
  }
  const down = await check('http://127.0.0.1:9', '--json');
  assert.equal(down.status, 1);
  assert.match(byId(JSON.parse(down.stdout))['config-status'].detail, /unreachable/u);
});

/** An OpenAI-compatible upstream standing in for a local model server. */
function fakeUpstream() {
  return serve(undefined, (req, res) => {
    req.resume();
    if (req.url === '/v1/chat/completions') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end('data: {"choices":[{"index":0,"delta":{"content":"ok"}}]}\n\ndata: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":1}}\n\ndata: [DONE]\n\n');
      return;
    }
    res.writeHead(404);
    res.end();
  });
}

test('the generated server starter passes check-server --chat end to end', async () => {
  await mkdir(scratchRoot, { recursive: true });
  const base = await mkdtemp(join(scratchRoot, 'starter-'));
  const upstream = await fakeUpstream();
  let child;
  try {
    const app = join(base, 'app');
    assert.equal(spawnSync(process.execPath, [cli, 'init', app], { encoding: 'utf8' }).status, 0);
    await mkdir(join(app, 'node_modules', '@aceshooting'), { recursive: true });
    await symlink(packageDir, join(app, 'node_modules', '@aceshooting', 'lyra-live'), 'dir');
    await symlink(dirname(fileURLToPath(import.meta.resolve('@aceshooting/lyra-gen/package.json'))), join(app, 'node_modules', '@aceshooting', 'lyra-gen'), 'dir');
    child = spawn(process.execPath, ['server.mjs'], {
      cwd: app,
      env: { ...cleanEnv, LYRA_LIVE_PORT: '0', LYRA_LIVE_OLLAMA_URL: `${upstream.url}/v1`, LYRA_LIVE_OLLAMA_MODELS: 'model-a', LYRA_LIVE_HISTORY_DIR: join(base, 'history') },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const address = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no address: ${output}`)), 20_000);
      const read = chunk => {
        output += chunk;
        const match = /(http:\/\/127\.0\.0\.1:\d+\/api\/live)/u.exec(output);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      };
      child.stdout.on('data', read);
      child.stderr.on('data', read);
      child.on('exit', code => { clearTimeout(timer); reject(new Error(`server exited ${code}: ${output}`)); });
    });
    const result = await check(address, '--chat', '--json');
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const checks = byId(JSON.parse(result.stdout));
    assert.equal(checks['history'].status, 'pass', 'the JSON-file store serves the history routes');
    assert.equal(checks['chat-ordering'].status, 'pass');
  } finally {
    child?.kill();
    await upstream.close();
    await rm(base, { recursive: true, force: true });
  }
});

test('check-server discards the full tail of an oversized multi-chunk line and accepts exact 512 KiB CRLF lines', async () => {
  const { checkServer } = await import('../bin/check-server.mjs');
  const encoder = new TextEncoder();
  const makeConfig = () => new Response(JSON.stringify({
    protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'server',
    providers: [{ id: 'p', label: 'P', models: [{ id: 'm', label: 'M' }], dataLeavesHost: true }],
  }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  const makeErr = (status, headers = {}) => new Response(JSON.stringify({ error: 'request' }), {
    status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });
  const start = '{"type":"start","conversationId":"conv-0001-fixture"}\n';
  const done = '{"type":"done","provider":"p","model":"m","usage":{"input":1,"output":1},"usageSource":"provider","stopReason":"end","history":[]}\n';

  // Case 1: 600 KiB line split into 64 KiB chunks reports 1 oversized line and 0 malformed lines.
  const hugeLine = `${JSON.stringify({ type: 'text', text: 'x'.repeat(600_000) })}\n`;
  const hugeBytes = encoder.encode(`${start}${hugeLine}${done}`);
  const oversizedReport = await checkServer({
    url: 'http://fake.test',
    chat: true,
    fetch: async (input, init) => {
      const path = new URL(String(input)).pathname;
      if (path === '/config') return makeConfig();
      if (path === '/chat' && init?.method === 'POST') {
        const body = new ReadableStream({
          start(controller) {
            for (let off = 0; off < hugeBytes.byteLength; off += 65_536) {
              controller.enqueue(hugeBytes.subarray(off, Math.min(off + 65_536, hugeBytes.byteLength)));
            }
            controller.close();
          },
        });
        return new Response(body, { status: 200, headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
      }
      if (path === '/chat') return makeErr(405, { allow: 'POST' });
      return makeErr(404);
    },
  });
  const oversizedDetail = byId(oversizedReport)['chat-events'].detail;
  assert.match(oversizedDetail, /1 line over 512 KiB/u);
  assert.doesNotMatch(oversizedDetail, /malformed/u);

  // Case 2: exact 524,288-byte JSON line terminated with CRLF (\r\n) passes without oversized error.
  const prefix = '{"type":"text","text":"';
  const suffix = '"}';
  const exactLine = `${prefix}${'a'.repeat(524_288 - prefix.length - suffix.length)}${suffix}\r\n`;
  const exactReport = await checkServer({
    url: 'http://fake.test',
    chat: true,
    fetch: async (input, init) => {
      const path = new URL(String(input)).pathname;
      if (path === '/config') return makeConfig();
      if (path === '/chat' && init?.method === 'POST') {
        return new Response(`${start}${exactLine}${done}`, {
          status: 200, headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' },
        });
      }
      if (path === '/chat') return makeErr(405, { allow: 'POST' });
      return makeErr(404);
    },
  });
  assert.equal(byId(exactReport)['chat-events'].status, 'pass', byId(exactReport)['chat-events'].detail);
});
