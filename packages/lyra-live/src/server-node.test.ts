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

type NodeRequest = Parameters<ReturnType<typeof toNodeListener>>[0];

/** Run `handler` behind the adapter without a socket and return what the client would have seen. */
async function exchange(handler: (request: Request, leave: () => void) => Promise<Response>, req: Partial<NodeRequest> = {}, full = false, leaveAtHead = false) {
  const seen = { status: 0, headers: {} as Record<string, string | string[]>, written: 0, ended: undefined as string | undefined | null, destroyed: false, waits: 0 };
  let left = (): void => undefined;
  seen.ended = null;
  await toNodeListener(request => handler(request, left))({ headers: {}, async *[Symbol.asyncIterator]() { yield 'te'; yield new TextEncoder().encode('xt'); }, ...req }, {
    get headersSent() { return seen.status > 0; },
    writableFinished: false,
    writeHead(status, headers) { Object.assign(seen, { status, headers }); if (leaveAtHead) left(); },
    write() { seen.written += 1; return !full; },
    end(chunk) { seen.ended = chunk; },
    destroy() { seen.destroyed = true; },
    on(_event, listener) { left = listener; },
    once(event, listener) { if (event === 'drain') { seen.waits += 1; queueMicrotask(listener); } },
    off() {},
  });
  return seen;
}

test('requests without a method or path, with repeated headers and text chunks become plain Fetch requests', async () => {
  let seen: unknown[] = [];
  await exchange(async request => { seen = [request.method, new URL(request.url).pathname, request.headers.get('x-many'), request.headers.get('connection')]; return new Response(null, { status: 204 }); }, { url: '*', headers: { 'x-many': ['a', 'b'], connection: 'close', gone: undefined } });
  assert.deepEqual(seen, ['GET', '/', 'a, b', null]);
  let body = '';
  const answer = await exchange(async request => { body = await request.text(); return new Response(null, { status: 204, headers: [['set-cookie', 'a=1'], ['set-cookie', 'b=2']] }); }, { method: 'POST', url: '/tools' });
  assert.equal(body, 'text');
  assert.deepEqual([answer.status, answer.headers['set-cookie'], answer.ended], [204, ['a=1', 'b=2'], undefined]);
});

test('a slow client is waited for, a body that breaks ends the connection, and an unread request body is let go', async () => {
  const chunks = () => new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(1)); controller.enqueue(new Uint8Array(1)); controller.close(); } });
  const slow = await exchange(async () => new Response(chunks()), {}, true);
  assert.deepEqual([slow.written, slow.waits, slow.ended], [2, 2, undefined]);
  const broken = await exchange(async () => new Response(new ReadableStream({ start(controller) { controller.error(new Error('cut')); } })));
  assert.deepEqual([broken.destroyed, broken.ended], [true, null]);

  let returned = 0;
  const source = { next: async () => ({ done: false as const, value: 'x' }), return: async () => { returned += 1; return { done: true as const, value: undefined }; } };
  await exchange(async request => { await request.body!.cancel(); return new Response(null); }, { method: 'POST', [Symbol.asyncIterator]: () => source });
  await exchange(async request => { await request.body!.cancel(); return new Response(null); }, { method: 'POST', [Symbol.asyncIterator]: () => ({ next: source.next }) });
  assert.equal(returned, 1);
});

test('nothing is written to a client that left while the handler failed or its body streamed', async () => {
  const failed = await exchange(async (_request, leave) => { leave(); throw new Error('stopped'); });
  assert.deepEqual([failed.status, failed.ended], [0, null]);
  const streaming = await exchange(async (_request, leave) => new Response(new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(1)); leave(); } }, { highWaterMark: 0 })));
  assert.deepEqual([streaming.status, streaming.ended, streaming.destroyed], [200, null, false]);
  let cancelled = false;
  const gone = await exchange(async () => new Response(new ReadableStream({ cancel() { cancelled = true; } }, { highWaterMark: 0 })), {}, false, true);
  assert.deepEqual([gone.status, gone.written, gone.ended, cancelled], [200, 0, null, true], 'a client that leaves with the head ends the body unread');
});
