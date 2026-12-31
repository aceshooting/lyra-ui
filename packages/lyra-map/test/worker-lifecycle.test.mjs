import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { completePlugin, src } from '../scripts/complete-transform.mjs';

async function loadTransformed(relative, names, dependencies) {
  const id = join(src, relative);
  const original = await readFile(id, 'utf8');
  const result = await completePlugin.transform(original, id);
  const javascript = stripTypeScriptTypes(result?.code ?? original, { mode: 'transform' })
    .replace(/^import[\s\S]*?;\n/gm, '')
    .replaceAll('import.meta.url', "'https://app.example.com/map.mjs'")
    .replace(/^export /gm, '');
  return new Function(...Object.keys(dependencies), `${javascript}\nreturn {${names.join(',')}};`)(...Object.values(dependencies));
}

test('WorkerPool clears workersPromise on rejection with prewarm and terminates partial Safari workers', async () => {
  let attempt = 0;
  const created = [];
  const { WorkerPool, PRELOAD_POOL_ID } = await loadTransformed('util/worker_pool.ts', ['WorkerPool', 'PRELOAD_POOL_ID'], {
    Evented: class { fire() {} },
    browser: { hardwareConcurrency: 4 },
    isSafari: () => false,
    warnOnce() {},
    respondedWorkers: new WeakSet(),
    workerFactory: async () => {
      attempt++;
      if (attempt === 1) throw new Error('Missing worker URL');
      if (attempt === 2) {
        const w = { id: 'partial', terminated: false, addEventListener() {}, terminate() { this.terminated = true; } };
        created.push(w);
        return w;
      }
      if (attempt === 3) throw new Error('Second worker failed');
      const w = { id: `ok-${attempt}`, terminated: false, addEventListener() {}, terminate() { this.terminated = true; } };
      created.push(w);
      return w;
    }
  });

  const pool = new WorkerPool();
  WorkerPool.workerCount = 1;
  // Simulate prewarm() holding PRELOAD_POOL_ID while workerFactory() rejects.
  await assert.rejects(pool.acquire(PRELOAD_POOL_ID), /Missing worker URL/);
  assert.equal(pool.numActive(), 1);

  // Multi-worker partial failure must terminate the already-created worker and reset workersPromise.
  WorkerPool.workerCount = 2;
  await assert.rejects(pool.acquire('map-1'), /Second worker failed/);
  assert.equal(created[0].terminated, true, 'settled worker in partial failure must be terminated');

  // Once worker URL is fixed, subsequent acquire succeeds without permanent pool poison.
  const workers = await pool.acquire('map-2');
  assert.equal(workers.length, 2);
  assert.equal(workers[0].terminated, false);
  assert.equal(workers[1].terminated, false);
});

test('createWorkerFromBlobUrl revokes the blob URL when terminate() runs before message or error', async () => {
  const revoked = [];
  let createdWorker;
  class FakeWorker {
    constructor(url) {
      this.url = url;
      this.listeners = new Map();
      this.terminated = false;
      createdWorker = this;
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) {
      this.listeners.get(type)?.delete(fn);
    }
    terminate() {
      this.terminated = true;
    }
  }
  class FakeURL extends globalThis.URL {
    static createObjectURL() { return 'blob:https://app.example.com/test-worker'; }
    static revokeObjectURL(url) { revoked.push(url); }
  }
  const { workerFactory } = await loadTransformed('util/web_worker.ts', ['workerFactory'], {
    packageJSON: { version: '6.23.1' },
    config: { WORKER_URL: 'https://cdn.example.com/worker.mjs' },
    createTrustedScriptURL: (url) => url,
    Worker: FakeWorker,
    Blob: globalThis.Blob,
    URL: FakeURL,
    globalThis: { origin: 'https://app.example.com', location: { href: 'https://app.example.com/' } },
    fetch: async () => new Response('')
  });
  const worker = await workerFactory();
  assert.equal(worker, createdWorker);
  assert.deepEqual(revoked, []);
  worker.terminate();
  assert.equal(worker.terminated, true);
  assert.deepEqual(revoked, ['blob:https://app.example.com/test-worker']);
  // Idempotent on second terminate.
  worker.terminate();
  assert.deepEqual(revoked, ['blob:https://app.example.com/test-worker']);
});

test('Actor rejects and drains pending requests on worker error and remove() while cleaning abort listeners', async () => {
  class FakeAbortError extends Error {
    constructor(msg) { super(String(msg ?? 'aborted')); this.name = 'AbortError'; }
  }
  class FakeErrorEvent { constructor(error) { this.error = error; } }
  const { Actor, createActors } = await loadTransformed('util/actor.ts', ['Actor', 'createActors'], {
    ensureError: (e) => (e instanceof Error ? e : new Error(String(e))),
    isWorker: () => false,
    subscribe: (target, type, listener, opts) => {
      target.addEventListener(type, listener, opts);
      return { unsubscribe: () => target.removeEventListener(type, listener, opts) };
    },
    ErrorEvent: FakeErrorEvent,
    AbortError: FakeAbortError,
    serialize(value) {
      if (value === 'bad request') throw new Error('Request encoding failed');
      if (value instanceof Error && typeof value.detail === 'function') throw new Error('Error encoding failed');
      return value;
    },
    deserialize(value) {
      if (value === 'bad data') throw new Error('Message decoding failed');
      return value;
    },
    ThrottledInvoker: class { trigger() {} remove() {} },
    location: { origin: 'https://app.example.com' },
    self: {},
    window: {}
  });

  function makeWorker() {
    const target = new EventTarget();
    target.postMessage = () => {};
    return target;
  }

  // A codec failure must settle the request and its listener, including before the first post.
  const worker = makeWorker(), messages = [];
  worker.postMessage = message => messages.push(message);
  const actor = new Actor(worker, 'map');
  const controller = new AbortController();
  await assert.rejects(actor.sendAsync({ type: 'PF', data: 'bad request' }, controller), /Request encoding failed/);
  assert.equal(messages.length, 0);
  assert.equal(Object.keys(actor.resolveRejects).length, 0);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  for (const field of ['data', 'error']) {
    const reply = actor.sendAsync({ type: 'PF', data: {} }, controller);
    const rejected = assert.rejects(reply, /Message decoding failed/);
    await actor.processTask(messages.at(-1).id, { type: '<response>', [field]: 'bad data' });
    await rejected;
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  }
  actor.registerMessageHandler('PF', () => assert.fail('Undecodable requests must skip the handler'));
  await actor.processTask('inbound', { type: 'PF', data: 'bad data' });
  assert.equal(messages.at(-1).id, 'inbound');
  assert.match(messages.at(-1).error.message, /Message decoding failed/);

  // An error can fail in the codec or later in structured cloning at postMessage.
  worker.postMessage = (message, options) => messages.push(structuredClone(message, options));
  for (const failure of [
    new TypeError('Invalid tile', { cause: () => {} }),
    Object.assign(new Error('Invalid layer'), { detail: () => {} })
  ]) {
    actor.registerMessageHandler('PF', () => { throw failure; });
    const pending = actor.sendAsync({ type: 'PF', data: {} }, controller);
    const request = messages.at(-1);
    assert.equal(getEventListeners(controller.signal, 'abort').length, 1);
    await actor.processTask(request.id, request);
    const response = messages.at(-1);
    assert.equal(response.type, '<response>');
    assert.equal(response.id, request.id);
    assert.equal(response.error.cause, undefined);
    assert.equal(Object.keys(actor.abortControllers).length, 0);
    const rejected = assert.rejects(pending, { name: failure.name, message: failure.message });
    await actor.processTask(response.id, response);
    await rejected;
    assert.equal(Object.keys(actor.resolveRejects).length, 0);
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  }
  actor.registerMessageHandler('PF', () => 'ok');
  const followup = actor.sendAsync({ type: 'PF', data: {} }, controller);
  await actor.processTask(messages.at(-1).id, messages.at(-1));
  await actor.processTask(messages.at(-1).id, messages.at(-1));
  assert.equal(await followup, 'ok');
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  actor.remove();

  // Case 1: worker error event rejects pending RPCs and cleans up AbortSignal listeners.
  const worker1 = makeWorker();
  const firedErrors = [];
  const { actors: [actor1] } = createActors([worker1], 'map-1', { fire: (e) => firedErrors.push(e) });
  const abort1 = new AbortController();
  const pending1 = actor1.sendAsync({ type: 'PF', data: {} }, abort1);
  assert.equal(getEventListeners(abort1.signal, 'abort').length, 1);
  worker1.dispatchEvent(new Event('error'));
  await assert.rejects(pending1, /Worker failed to load/);
  assert.equal(getEventListeners(abort1.signal, 'abort').length, 0);
  assert.equal(firedErrors.length, 1);
  // Subsequent sendAsync on the failed actor also fails closed immediately instead of hanging.
  await assert.rejects(actor1.sendAsync({ type: 'PF', data: {} }), /Worker failed to load/);

  // Case 2: actor.remove() rejects pending RPCs with AbortError and cleans up AbortSignal listeners.
  const worker2 = makeWorker();
  const actor2 = new Actor(worker2, 'map-2');
  const abort2 = new AbortController();
  const pending2 = actor2.sendAsync({ type: 'PF', data: {} }, abort2);
  assert.equal(getEventListeners(abort2.signal, 'abort').length, 1);
  actor2.remove();
  await assert.rejects(pending2, { name: 'AbortError' });
  assert.equal(getEventListeners(abort2.signal, 'abort').length, 0);

  // Case 3: an uncaught error in a worker that already answered is reported, and the worker stays in use.
  const worker3 = makeWorker();
  const posted = [];
  worker3.postMessage = message => posted.push(message);
  const reported = [];
  const { actors: [actor3] } = createActors([worker3], 'map-3', { fire: e => reported.push(e) });
  worker3.dispatchEvent(new MessageEvent('message', { data: { id: 'other', type: '<response>', origin: 'https://app.example.com' } }));
  worker3.dispatchEvent(new Event('error'));
  assert.equal(reported.length, 1);
  const pending3 = actor3.sendAsync({ type: 'PF', data: {} });
  assert.equal(posted.length, 1);
  actor3.remove();
  await assert.rejects(pending3, { name: 'AbortError' });
});

test('Actor removal reports nothing as unhandled, and callers still learn about it', async (t) => {
  const { Actor } = await loadTransformed('util/actor.ts', ['Actor'], {
    ensureError: error => error,
    isWorker: () => false,
    subscribe: (target, type, listener, options) => {
      target.addEventListener(type, listener, options);
      return { unsubscribe: () => target.removeEventListener(type, listener, options) };
    },
    ErrorEvent: class {},
    AbortError: class extends Error { name = 'AbortError'; },
    serialize: value => value,
    deserialize: value => value,
    ThrottledInvoker: class { trigger() {} remove() {} },
    location: { origin: 'https://app.example.com' },
    self: {},
    window: {}
  });
  const unhandled = [];
  // The test runner fails a test on any unhandled rejection; this one counts them itself.
  const runnerListeners = process.listeners('unhandledRejection');
  process.removeAllListeners('unhandledRejection');
  process.on('unhandledRejection', reason => unhandled.push(reason.message));
  t.after(() => {
    process.removeAllListeners('unhandledRejection');
    for (const listener of runnerListeners) process.on('unhandledRejection', listener);
  });
  const actor = new Actor(Object.assign(new EventTarget(), { postMessage() {} }), 'map');
  const failing = new Actor(Object.assign(new EventTarget(), { postMessage() {} }), 'map');

  const pending = actor.sendAsync({ type: 'RS', data: {} });
  actor.remove();
  const late = actor.sendAsync({ type: 'RS', data: {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(unhandled, []);
  await assert.rejects(pending, { name: 'AbortError', message: 'Actor removed' });
  await assert.rejects(late, { name: 'AbortError', message: 'Actor removed' });

  // A real failure that nobody handles is still reported.
  failing.sendAsync({ type: 'RS', data: {} });
  failing._fail(new Error('Worker failed to load'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(unhandled, ['Worker failed to load']);
});

test('WorkerPool drops a set whose script never loaded and keeps one that already answered', async () => {
  const respondedWorkers = new WeakSet();
  const created = [];
  const events = [];
  const { WorkerPool } = await loadTransformed('util/worker_pool.ts', ['WorkerPool'], {
    Evented: class { fire(type) { events.push(type); } },
    browser: { hardwareConcurrency: 4 },
    isSafari: () => false,
    warnOnce() {},
    respondedWorkers,
    workerFactory: async () => {
      const worker = new EventTarget();
      worker.terminated = false;
      worker.terminate = () => { worker.terminated = true; };
      created.push(worker);
      return worker;
    }
  });
  const pool = new WorkerPool();
  WorkerPool.workerCount = 2;
  const dead = await pool.acquire('map-a');
  respondedWorkers.add(dead[1]);
  let peerErrors = 0;
  dead[1].addEventListener('error', () => { if (!respondedWorkers.has(dead[1])) peerErrors++; });
  dead[0].dispatchEvent(new Event('error'));
  assert.deepEqual(dead.map(worker => worker.terminated), [true, true]);
  assert.equal(peerErrors, 1, 'the other worker of the set fails its maps too');
  assert.deepEqual(events, ['create', 'terminate']);

  const fresh = await pool.acquire('map-b');
  assert.equal(created.length, 4);
  assert.equal(pool.numActive(), 2, 'both maps keep their claims');
  for (const worker of fresh) respondedWorkers.add(worker);
  fresh[0].dispatchEvent(new Event('error'));
  assert.deepEqual(fresh.map(worker => worker.terminated), [false, false]);
  assert.equal((await pool.acquire('map-c'))[0], fresh[0]);
});
