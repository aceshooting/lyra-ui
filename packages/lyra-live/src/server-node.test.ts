import assert from 'node:assert/strict';
import { createServer, request as httpRequest, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { livePeerAddress, liveRequestHost, toNodeListener } from './server-node.js';

async function listen(handler: (request: Request) => Promise<Response>): Promise<{ server: Server; base: string }> {
  const server = createServer(toNodeListener(handler));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

const close = (server: Server) => new Promise<void>(resolve => server.close(() => resolve()));

test('toNodeListener passes method, path, headers, body and peer address, and writes the response', async () => {
  let seen: { method: string; path: string; header: string | null; body: string; peer: string | undefined; host: string | undefined } | undefined;
  const { server, base } = await listen(async request => {
    seen = { method: request.method, path: new URL(request.url).pathname, header: request.headers.get('x-test'), body: await request.text(), peer: livePeerAddress(request), host: liveRequestHost(request) };
    return new Response('{"ok":true}', { status: 201, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  });
  try {
    const response = await fetch(`${base}/api/live/tools?x=1`, { method: 'POST', headers: { 'x-test': 'yes', 'content-type': 'application/json' }, body: '{"name":"a"}' });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { ok: true });
    assert.deepEqual(seen, { method: 'POST', path: '/api/live/tools', header: 'yes', body: '{"name":"a"}', peer: '127.0.0.1', host: base.slice('http://'.length) });
    assert.equal(livePeerAddress(new Request('https://app.example.test/')), undefined);
    assert.equal(liveRequestHost(new Request('https://app.example.test/')), undefined);
  } finally {
    await close(server);
  }
});

test('toNodeListener streams the body line by line and aborts the request when the client leaves', async () => {
  let aborted!: () => void;
  const abortedSeen = new Promise<void>(resolve => { aborted = resolve; });
  const { server, base } = await listen(async request => {
    request.signal.addEventListener('abort', () => aborted(), { once: true });
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"type":"start"}\n'));
        // Never closes: only the client leaving ends it.
      },
    });
    return new Response(body, { headers: { 'content-type': 'application/x-ndjson' } });
  });
  try {
    const first = await new Promise<string>((resolve, reject) => {
      const req = httpRequest(`${base}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' } }, (res: IncomingMessage) => {
        res.once('data', (chunk: Buffer) => {
          resolve(chunk.toString('utf8'));
          req.destroy();
        });
      });
      req.on('error', () => undefined);
      req.once('error', reject);
      req.end('{}');
    });
    assert.equal(first, '{"type":"start"}\n', 'the first line arrives before the stream ends');
    await abortedSeen;
  } finally {
    server.closeAllConnections();
    await close(server);
  }
});

test('toNodeListener answers 500 failed when the handler throws', async () => {
  const { server, base } = await listen(async () => { throw new Error('boom'); });
  try {
    const response = await fetch(`${base}/config`);
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: 'failed' });
  } finally {
    await close(server);
  }
});

test('toNodeListener cancels response.body and skips writeHead when client disconnects before handler settles', async () => {
  let writeHeadCalled = false;
  let bodyCancelled = false;
  let closeListener: (() => void) | undefined;
  let releaseHandler!: () => void;
  const handler = async () => {
    await new Promise<void>(resolve => { releaseHandler = resolve; });
    const body = new ReadableStream<Uint8Array>({
      pull() { return new Promise(() => undefined); },
      cancel() { bodyCancelled = true; },
    });
    return new Response(body, { status: 200 });
  };
  const listener = toNodeListener(handler);
  const req = {
    method: 'GET',
    url: '/chat',
    headers: {},
    async *[Symbol.asyncIterator]() { /* empty */ },
  };
  const res = {
    headersSent: false,
    writableFinished: false,
    writeHead() { writeHeadCalled = true; },
    write() { return true; },
    end() {},
    destroy() {},
    on(event: 'close', fn: () => void) { if (event === 'close') closeListener = fn; },
    once() {},
    off() {},
  };
  const done = listener(req, res);
  await Promise.resolve();
  closeListener?.();
  releaseHandler();
  await done;
  assert.equal(writeHeadCalled, false);
  assert.equal(bodyCancelled, true);
});
