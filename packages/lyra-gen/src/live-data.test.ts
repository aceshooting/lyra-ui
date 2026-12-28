import assert from 'node:assert/strict';
import test from 'node:test';
import { DashboardDataQueue, HostQueryRegistry, LiveDataController, resolveDashboardLineage } from './live-data.js';
import type { DashboardQueryResult } from './live-data.js';

const context = { viewerId: 'viewer', tenantId: 'tenant', authorizationRevision: '1' };
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
test('superseded requests cannot overwrite newer data even when the host ignores abort', async () => {
  const registry = new HostQueryRegistry();
  const first = deferred<DashboardQueryResult>();
  let calls = 0;
  let aborted = false;
  registry.register('sales', { maxBytes: 1000, maxRows: 20, authorize: () => true, execute: async (_params, _context, signal) => {
    if (++calls === 1) { signal.addEventListener('abort', () => { aborted = true; }); return first.promise; }
    return { data: [2] };
  } });
  const controller = new LiveDataController(registry, context, () => 123);
  const old = controller.refresh('sales');
  await Promise.resolve();
  await controller.refresh('sales');
  first.resolve({ data: [1] });
  await old;
  assert.equal(aborted, true);
  assert.deepEqual(controller.snapshot.result?.data, [2]);
  assert.equal(controller.snapshot.receivedAt, 123);
  controller.dispose();
});
test('authorization is checked for every viewer request and again before committing', async () => {
  const registry = new HostQueryRegistry();
  let permitted = true;
  let checks = 0;
  const response = deferred<DashboardQueryResult>();
  registry.register('sales', { maxBytes: 1000, maxRows: 20, authorize: current => { checks++; return current.tenantId === 'tenant' && permitted; }, execute: () => response.promise });
  const controller = new LiveDataController(registry, context);
  const pending = controller.refresh('sales');
  await Promise.resolve();
  permitted = false;
  response.resolve({ data: ['private'] });
  await pending;
  assert.equal(checks, 2);
  assert.deepEqual(controller.snapshot, { status: 'denied', stale: true, error: 'access-denied' });
  controller.setContext({ ...context, tenantId: 'different' });
  await controller.refresh('sales');
  assert.equal(checks, 3);
  assert.equal(controller.snapshot.result, undefined);
  controller.dispose();
});
test('registry revocation and context changes erase retained private results and discard late responses', async () => {
  const registry = new HostQueryRegistry();
  const response = deferred<DashboardQueryResult>();
  const revoke = registry.register('sales', { maxBytes: 1000, maxRows: 20, authorize: () => true, execute: () => response.promise });
  const controller = new LiveDataController(registry, context);
  const pending = controller.refresh('sales');
  await Promise.resolve();
  revoke();
  response.resolve({ data: ['private'] });
  await pending;
  assert.equal(controller.snapshot.status, 'denied');
  assert.equal(controller.snapshot.result, undefined);
  controller.setContext({ ...context, viewerId: 'another' });
  assert.equal(controller.snapshot.result, undefined);
  controller.dispose();
});
test('failures keep the last valid data with its age; row budgets reject oversized responses', async () => {
  const registry = new HostQueryRegistry();
  let mode = 0;
  registry.register('sales', { maxBytes: 1000, maxRows: 2, authorize: () => true, execute: async () => {
    if (mode === 1) throw new Error('credential details must not escape');
    return { data: mode === 2 ? [1, 2, 3] : [1] };
  } });
  const controller = new LiveDataController(registry, context, () => 100);
  await controller.refresh('sales');
  mode = 1;
  await controller.refresh('sales');
  assert.deepEqual(controller.snapshot.result?.data, [1]);
  assert.equal(controller.snapshot.receivedAt, 100);
  assert.equal(controller.snapshot.error, 'query-failed');
  assert.equal(controller.snapshot.stale, true);
  mode = 2;
  await controller.refresh('sales');
  assert.equal(controller.snapshot.error, 'invalid-result');
  assert.deepEqual(controller.snapshot.result?.data, [1]);
  controller.dispose();
});
test('partial data discloses unverified lineage and results are immutable on exposure', async () => {
  const registry = new HostQueryRegistry();
  registry.register('sales', { maxBytes: 1000, maxRows: 2, authorize: () => true, execute: async () => ({ data: [1], partial: true, sources: [{ id: 'source', label: 'Source', updatedAt: 1 }], lineage: { '/0': 'missing' } }) });
  const controller = new LiveDataController(registry, context);
  await controller.refresh('sales');
  assert.equal(controller.snapshot.status, 'partial');
  assert.equal(controller.snapshot.stale, true);
  assert.deepEqual(resolveDashboardLineage(controller.snapshot.result!, '/0'), { verified: false });
  assert.throws(() => { (controller.snapshot.result!.data as number[]).push(3); }, TypeError);
  assert.deepEqual(controller.snapshot.result?.data, [1]);
  assert.equal(resolveDashboardLineage({ data: 1, sources: [{ id: 's', label: 'Source', updatedAt: 1 }], lineage: { '': 's' } }, '').verified, true);
  controller.dispose();
});
test('pull queue bounds retained bytes/items, discloses drops and batches a slow consumer', () => {
  const queue = new DashboardDataQueue<number>({ maxItems: 3, maxBytes: 3, batchSize: 2, overflow: 'drop-oldest' });
  for (let index = 0; index < 10; index++) queue.push(index);
  assert.deepEqual(queue.metrics, { items: 3, bytes: 3, dropped: 7 });
  assert.deepEqual(queue.takeBatch(), [7, 8]);
  assert.deepEqual(queue.takeBatch(), [9]);
  queue.dispose();
  assert.equal(queue.push(1), false);
  assert.deepEqual(queue.metrics, { items: 0, bytes: 0, dropped: 7 });
  for (const overflow of ['reject', 'drop-newest'] as const) {
    const bounded = new DashboardDataQueue<string>({ maxItems: 1, maxBytes: 4, batchSize: 1, overflow });
    assert.equal(bounded.push('a'), true);
    assert.equal(bounded.push('b'), false);
    assert.deepEqual(bounded.takeBatch(), ['a']);
    assert.equal(bounded.push('large'), false);
    assert.equal(bounded.metrics.dropped, 2);
  }
});
test('revocation/context transitions never emit retained data and admission rejects accessors', async () => {
  const registry = new HostQueryRegistry();
  let executions = 0;
  registry.register('sales', { maxBytes: 1000, maxRows: 1, authorize: () => true, execute: async () => { executions++; return { data: [1] }; } });
  const controller = new LiveDataController(registry, context);
  await controller.refresh('sales');
  const retained: unknown[] = [];
  controller.subscribe(snapshot => { retained.push(snapshot.result); });
  controller.revoke();
  assert.deepEqual(retained, [undefined]);
  await controller.refresh('sales');
  retained.length = 0;
  controller.setContext({ ...context, viewerId: 'new' });
  assert.deepEqual(retained, [undefined]);
  let getters = 0;
  await controller.refresh('sales', { get dangerous() { getters++; return 'secret'; } });
  assert.equal(getters, 0);
  assert.equal(executions, 2);
  assert.equal(controller.snapshot.error, 'invalid-result');
  controller.dispose();
});
test('row limits cover arrays nested in object payloads and missing value paths are unverified', async () => {
  const registry = new HostQueryRegistry();
  registry.register('sales', { maxBytes: 1000, maxRows: 1, authorize: () => true, execute: async () => ({ data: { rows: [1, 2] } }) });
  const controller = new LiveDataController(registry, context);
  await controller.refresh('sales');
  assert.equal(controller.snapshot.error, 'invalid-result');
  assert.equal(controller.snapshot.result, undefined);
  assert.equal(resolveDashboardLineage({ data: {}, sources: [{ id: 's', label: 'Source', updatedAt: 1 }], lineage: { '/missing': 's' } }, '/missing').verified, false);
  controller.dispose();
});

test('listeners and callers share one frozen snapshot per commit', async () => {
  const registry = new HostQueryRegistry();
  registry.register('sales', { maxBytes: 1000, maxRows: 20, authorize: () => true, execute: async () => ({ data: [1, 2] }) });
  const controller = new LiveDataController(registry, context, () => 5);
  const seen: unknown[] = [];
  controller.subscribe(snapshot => { seen.push(snapshot); });
  controller.subscribe(snapshot => { seen.push(snapshot); });
  const returned = await controller.refresh('sales');
  const last = seen.slice(-2);
  assert.equal(last[0], last[1]);
  assert.equal(last[0], returned);
  assert.equal(Object.isFrozen(returned), true);
  assert.equal(Object.isFrozen(returned.result), true);
  assert.equal(Object.isFrozen(returned.result?.data), true);
  controller.dispose();
});
test('a result up to the declared rows is admitted above the default JSON limits', async () => {
  const registry = new HostQueryRegistry();
  const columns = (row: number): Record<string, number> => Object.fromEntries(Array.from({ length: 20 }, (_, column) => [`c${column}`, row]));
  const results: Record<string, number[] | Record<string, number>[]> = {
    long: Array.from({ length: 5000 }, (_, row) => row), wide: Array.from({ length: 1500 }, (_, row) => columns(row)), over: Array.from({ length: 5001 }, (_, row) => row),
  };
  for (const name of Object.keys(results)) registry.register(name, { maxBytes: 2_000_000, maxRows: 5000, authorize: () => true, execute: async () => ({ data: results[name]!, sources: [{ id: 's', label: 'Source', updatedAt: 1 }], lineage: { '/0': 's' } }) });
  const controller = new LiveDataController(registry, context);
  for (const name of ['long', 'wide']) {
    const snapshot = await controller.refresh(name);
    assert.equal(snapshot.status, 'ready', name);
    assert.equal(resolveDashboardLineage(snapshot.result!, '/0').verified, true, name);
  }
  assert.equal((await controller.refresh('over')).error, 'invalid-result');
  controller.dispose();
  const queue = new DashboardDataQueue<number[]>({ maxItems: 1, maxBytes: 2_000_000, batchSize: 1, overflow: 'reject' });
  assert.equal(queue.push(results['long'] as number[]), true);
});
test('large valid results are admitted and counted without argument spreading', async () => {
  const registry = new HostQueryRegistry();
  const rows = Array.from({ length: 2000 }, (_, index) => index % 2);
  registry.register('big', { maxBytes: 1_000_000, maxRows: 1_000_000, authorize: () => true, execute: async () => ({ data: rows }) });
  const controller = new LiveDataController(registry, context);
  assert.equal((await controller.refresh('big')).status, 'ready');
  controller.dispose();
});

test('LiveDataController guards reentrant disposal during refresh and rejects post-disposal mutations', async () => {
  const registry = new HostQueryRegistry();
  let authorizedCalls = 0;
  registry.register('metrics', {
    maxBytes: 10_000, maxRows: 100,
    authorize: () => { authorizedCalls++; return true; },
    execute: async () => ({ data: [1, 2, 3] }),
  });
  const controller = new LiveDataController(registry, context);
  controller.subscribe(snapshot => {
    if (snapshot.status === 'loading') controller.dispose();
  });
  await controller.refresh('metrics');
  assert.equal(authorizedCalls, 0);
  controller.revoke();
  assert.equal(controller.snapshot.status, 'idle');
  controller.setContext({ ...context, authorizationRevision: 'v2' });
  assert.equal(controller.snapshot.status, 'idle');
});

test('DashboardDataQueue retains drop-oldest, batch pull, byte accounting and snapshot isolation at scale', () => {
  const queue = new DashboardDataQueue<{ id: number; label: string }>({ maxItems: 100, maxBytes: 50_000, batchSize: 16, overflow: 'drop-oldest' });
  const sample = { id: 0, label: 'row-0' };
  for (let i = 0; i < 500; i++) {
    sample.id = i;
    sample.label = `row-${i}`;
    assert.equal(queue.push(sample), true);
  }
  assert.equal(queue.metrics.items, 100);
  assert.equal(queue.metrics.dropped, 400);
  const drained: number[] = [];
  while (queue.metrics.items > 0) {
    for (const item of queue.takeBatch()) drained.push(item.id);
  }
  assert.equal(drained.length, 100);
  assert.equal(drained[0], 400);
  assert.equal(drained[99], 499);
  assert.equal(queue.metrics.bytes, 0);
});

test('query names, limits, freshness and queue options are checked when they are set', () => {
  const definition = { authorize: () => true, execute: async () => ({ data: 1 }), maxBytes: 100, maxRows: 10 };
  const registry = new HostQueryRegistry();
  registry.register('sales', definition);
  for (const [id, extra] of [['sales', {}], ['1x', {}], ['other', { maxBytes: 0 }], ['other', { maxRows: 1.5 }]] as const) assert.throws(() => registry.register(id, { ...definition, ...extra }), /Invalid/u);
  for (const stale of [-1, Number.NaN]) assert.throws(() => new LiveDataController(registry, context, Date.now, stale), /freshness/u);
  const queue = { maxItems: 1, maxBytes: 100, batchSize: 1, overflow: 'reject' as const };
  for (const extra of [{ maxItems: 0 }, { overflow: 'grow' as never }]) assert.throws(() => new DashboardDataQueue({ ...queue, ...extra }), /queue limits/u);
  assert.deepEqual(new DashboardDataQueue(queue).takeBatch(), []);
});

test('releasing a query twice does not end the one registered after it, and an unknown query is denied', async () => {
  const definition = { authorize: () => true, execute: async () => ({ data: [] }), maxBytes: 100, maxRows: 10 };
  const registry = new HostQueryRegistry();
  const release = registry.register('sales', definition);
  release();
  registry.register('sales', definition);
  release();
  const controller = new LiveDataController(registry, context);
  assert.equal((await controller.refresh('sales')).status, 'empty');
  assert.equal((await controller.refresh('gone')).status, 'denied');
  controller.dispose();
  controller.revoke();
  controller.setContext(context);
  assert.throws(() => controller.subscribe(() => undefined), /disposed/u);
  await assert.rejects(controller.refresh('sales'), /disposed/u);
});

test('a listener that starts, stops or ends the work wins over the refresh it hears about', async () => {
  const registry = new HostQueryRegistry();
  let executed = 0;
  registry.register('sales', { authorize: () => true, execute: async () => { executed += 1; return { data: 1 }; }, maxBytes: 100, maxRows: 10 });
  const during = async (status: string, act: (controller: LiveDataController) => void) => {
    const controller = new LiveDataController(registry, context);
    let acted = false;
    let others = 0;
    controller.subscribe(snapshot => { if (snapshot.status === status && !acted) { acted = true; act(controller); } });
    controller.subscribe(() => { others += 1; });
    return { result: await controller.refresh('sales'), others };
  };
  assert.equal((await during('loading', controller => controller.cancel())).result.status, 'cancelled');
  assert.deepEqual(await during('cancelled', controller => controller.dispose()), { result: { status: 'idle', stale: true }, others: 0 });
  assert.equal(executed, 0);
});

test('a result with other members or malformed provenance is no result', () => {
  const source = { id: 's', label: 'Sales', updatedAt: 1 };
  const good = { data: { a: 1 }, sources: [source], lineage: { '/a': 's' } };
  assert.equal(resolveDashboardLineage(good, '/a').verified, true);
  for (const extra of [{ note: 'x' }, { sources: 'none' }, { lineage: [] }, { partial: 'yes' }, { sources: [{ ...source, url: 'x' }] }, { sources: [source, source] }, { data: () => 1 }]) {
    assert.equal(resolveDashboardLineage({ ...good, ...extra } as never, '/a').verified, false, JSON.stringify(extra));
  }
});

test('a query that disposes its controller when it is aborted publishes nothing afterwards', async () => {
  for (const act of ['cancel', 'revoke', 'setContext'] as const) {
    const registry = new HostQueryRegistry();
    const controller = new LiveDataController(registry, context);
    const started = deferred<void>();
    registry.register('sales', { maxBytes: 1000, maxRows: 20, authorize: () => true, execute: (_params, _context, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => { controller.dispose(); reject(new Error('aborted')); });
      started.resolve();
    }) });
    const pending = controller.refresh('sales');
    await started.promise;
    const seen: string[] = [];
    controller.subscribe(snapshot => seen.push(snapshot.status));
    seen.length = 0;
    if (act === 'setContext') controller.setContext(context); else controller[act]();
    await pending;
    assert.deepEqual(seen, [], act);
    await assert.rejects(controller.refresh('sales'), /disposed/u);
  }
});

test('a refresh started while the old request is aborted wins over what aborted it', async () => {
  for (const act of ['refresh', 'cancel', 'revoke', 'setContext'] as const) {
    const registry = new HostQueryRegistry();
    const controller = new LiveDataController(registry, context);
    const started = deferred<void>();
    const viewers: string[] = [];
    let newer: Promise<unknown> | undefined;
    registry.register('slow', { maxBytes: 1000, maxRows: 20, authorize: () => true, execute: (_params, _context, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => { newer = controller.refresh('next'); reject(new Error('aborted')); });
      started.resolve();
    }) });
    registry.register('next', { maxBytes: 1000, maxRows: 20, authorize: () => true, execute: async (_params, current) => { viewers.push(current.viewerId); return { data: ['newer'] }; } });
    registry.register('outer', { maxBytes: 1000, maxRows: 20, authorize: () => true, execute: async () => ({ data: ['outer'] }) });
    const pending = controller.refresh('slow');
    await started.promise;
    const outer = act === 'refresh' ? controller.refresh('outer') : act === 'setContext' ? controller.setContext({ ...context, viewerId: 'other' }) : controller[act]();
    await Promise.all([pending, outer, newer]);
    assert.deepEqual([act, controller.snapshot.status, controller.snapshot.result?.data], [act, 'ready', ['newer']]);
    assert.deepEqual(viewers, [act === 'setContext' ? 'other' : 'viewer']);
    controller.dispose();
  }
});

test('a queue lets go of the items it dropped or handed out', () => {
  const queue = new DashboardDataQueue<string>({ maxItems: 2, maxBytes: 1000, batchSize: 1, overflow: 'drop-oldest' });
  for (const item of ['a', 'b', 'c']) queue.push(item);
  queue.takeBatch();
  const held = (queue as unknown as { items: ({ value: string } | undefined)[] }).items;
  assert.deepEqual(held.filter(Boolean).map(item => item!.value), ['c']);
});
test('a listener that commits again or unsubscribes another never leaves an older state behind', async () => {
  const registry = new HostQueryRegistry();
  registry.register('sales', { maxBytes: 1000, maxRows: 20, authorize: () => true, execute: async () => ({ data: [1] }) });
  const controller = new LiveDataController(registry, context);
  const seen: string[] = [];
  let left = 0;
  controller.subscribe(snapshot => { if (snapshot.status === 'ready') { offLeft(); controller.setContext({ ...context, viewerId: 'other' }); } });
  controller.subscribe(snapshot => { seen.push(snapshot.status); });
  const offLeft = controller.subscribe(snapshot => { if (snapshot.status === 'ready' || snapshot.status === 'idle') left++; });
  await controller.refresh('sales');
  assert.deepEqual([seen.at(-1), seen.includes('ready'), controller.snapshot.status, left], ['idle', false, 'idle', 0]);
  controller.dispose();
});
