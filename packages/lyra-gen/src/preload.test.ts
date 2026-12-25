import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, preloadCatalog } from './catalog.js';
import * as root from './index.js';
import { loadCatalogComponent } from './preload.js';

function counted(outcome: () => Promise<unknown>) {
  let calls = 0;
  return { load: () => { calls++; return outcome(); }, calls: () => calls };
}

test('preloadCatalog is exported from the root and catalog entry points', () => {
  assert.equal(root.preloadCatalog, preloadCatalog);
});

test('preloadCatalog loads every declared role once and shares the loader across repeated calls', async () => {
  const shared = counted(async () => undefined);
  const other = counted(async () => undefined);
  const catalog = createCatalog({ id: 'preload-all', version: '1', components: {
    a: { tag: 'p', properties: {}, text: true, load: shared.load },
    b: { tag: 'p', properties: {}, text: true, load: shared.load },
    c: { tag: 'p', properties: {}, text: true, load: other.load },
    plain: { tag: 'p', properties: {}, text: true },
  } });
  const [first, second] = await Promise.all([preloadCatalog(catalog), preloadCatalog(catalog)]);
  assert.deepEqual(first, { loaded: ['a', 'b', 'c', 'plain'], failed: [], unknown: [] });
  assert.deepEqual(second, first);
  await preloadCatalog(catalog);
  assert.equal(shared.calls(), 1);
  assert.equal(other.calls(), 1);
});

test('preloadCatalog limits work to the requested roles and reports unknown ones without throwing', async () => {
  const a = counted(async () => undefined);
  const b = counted(async () => undefined);
  const catalog = createCatalog({ id: 'preload-some', version: '1', components: {
    a: { tag: 'p', properties: {}, text: true, load: a.load },
    b: { tag: 'p', properties: {}, text: true, load: b.load },
  } });
  const result = await preloadCatalog(catalog, ['b', 'missing', 'b', '__proto__', 'constructor']);
  assert.deepEqual(result, { loaded: ['b'], failed: [], unknown: ['missing', '__proto__', 'constructor'] });
  assert.equal(a.calls(), 0);
  assert.equal(b.calls(), 1);
  assert.deepEqual(await preloadCatalog(catalog, []), { loaded: [], failed: [], unknown: [] });
});

test('preloadCatalog never rejects, reports failures and retries a failed loader on the next call', async () => {
  let attempts = 0;
  const offline = new Error('offline');
  const flaky = () => attempts++ === 0 ? Promise.reject(offline) : Promise.resolve();
  const throwing = counted(() => { throw new TypeError('sync'); });
  const catalog = createCatalog({ id: 'preload-fail', version: '1', components: {
    flaky: { tag: 'p', properties: {}, text: true, load: flaky },
    broken: { tag: 'p', properties: {}, text: true, load: throwing.load },
    fine: { tag: 'p', properties: {}, text: true, load: async () => undefined },
  } });
  const first = await preloadCatalog(catalog);
  assert.deepEqual(first.loaded, ['fine']);
  assert.deepEqual(first.failed.map(failure => failure.role), ['flaky', 'broken']);
  assert.equal(first.failed[0]!.error, offline);
  assert.ok(first.failed[1]!.error instanceof TypeError);
  const second = await preloadCatalog(catalog, ['flaky']);
  assert.deepEqual(second, { loaded: ['flaky'], failed: [], unknown: [] });
  assert.equal(attempts, 2);
  await preloadCatalog(catalog, ['broken']);
  assert.equal(throwing.calls(), 2);
});

test('preloadCatalog settles for a malformed catalog', async () => {
  const result = await preloadCatalog({ id: 'x', version: '1' } as unknown as Parameters<typeof preloadCatalog>[0]);
  assert.deepEqual(result.loaded, []);
  assert.equal(result.failed.length, 1);
});

test('a preload in flight is the same load a later render awaits', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const slow = counted(() => gate);
  const catalog = createCatalog({ id: 'preload-shared', version: '1', components: { slow: { tag: 'p', properties: {}, text: true, load: slow.load } } });
  const warming = preloadCatalog(catalog);
  const rendering = loadCatalogComponent(slow.load);
  release();
  await Promise.all([warming, rendering]);
  assert.equal(slow.calls(), 1);
});

test('loadCatalogComponent deduplicates concurrent and repeated calls, shares with preloadCatalog, and retries rejections', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const shared = counted(() => gate);
  const first = loadCatalogComponent(shared.load);
  const second = loadCatalogComponent(shared.load);
  const catalog = createCatalog({ id: 'preload-view-shared', version: '1', components: { shared: { tag: 'p', properties: {}, text: true, load: shared.load } } });
  const warmed = preloadCatalog(catalog);
  release();
  await Promise.all([first, second, warmed]);
  await loadCatalogComponent(shared.load);
  assert.equal(shared.calls(), 1);

  let attempts = 0;
  const flaky = () => attempts++ === 0 ? Promise.reject(new Error('transient')) : Promise.resolve();
  await assert.rejects(loadCatalogComponent(flaky), /transient/u);
  await loadCatalogComponent(flaky);
  assert.equal(attempts, 2);
});
