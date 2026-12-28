import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DashboardApplication } from './application.js';
import type { DashboardContext, DashboardResolved, DashboardStore } from './persistence.js';

const viewer: DashboardContext = { actorId: 'viewer', tenantId: 'tenant', workspaceId: 'workspace' };

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(onResolve => { resolve = onResolve; });
  return { promise, resolve };
}

/** A store whose resolution of each id can be held open by the test. */
function heldStore(held: Map<string, Promise<void>> = new Map()): DashboardStore {
  return { async resolve(_context: DashboardContext, id: string) {
    await held.get(id);
    return { metadata: { id } } as unknown as DashboardResolved;
  } } as unknown as DashboardStore;
}

test('a navigation the leave guard cancels does not supersede an earlier navigation still loading', async () => {
  const answers = [true, false];
  const context = deferred<DashboardContext>();
  let contexts = 0;
  const signals: AbortSignal[] = [];
  const app = new DashboardApplication({ store: heldStore(), beforeLeave: () => answers.shift() ?? true,
    context: () => (++contexts === 1 ? context.promise : viewer),
    mount: ({ signal }) => { signals.push(signal); return () => undefined; } });
  const first = app.navigate({ documentId: 'a' });
  await Promise.resolve();
  assert.equal(await app.navigate({ documentId: 'b' }), 'cancelled');
  context.resolve(viewer);
  assert.equal(await first, 'mounted');
  assert.equal(app.current?.metadata.id, 'a');
  assert.equal(signals[0]?.aborted, false);
  app.dispose();
  assert.equal(signals[0]?.aborted, true);
});

test('an unresolved share link leaves an earlier navigation loading and mounting', async () => {
  const context = deferred<DashboardContext>();
  let contexts = 0;
  const app = new DashboardApplication({ store: heldStore(), resolveLink: () => undefined,
    context: () => (++contexts === 1 ? context.promise : viewer), mount: () => () => undefined });
  const first = app.navigate({ documentId: 'a' });
  await assert.rejects(app.openLink('gone'), { code: 'missing' });
  context.resolve(viewer);
  assert.equal(await first, 'mounted');
  assert.equal(app.current?.metadata.id, 'a');
  app.dispose();
});

test('refresh never revokes a navigation that was loading when it started', async () => {
  const held = new Map<string, Promise<void>>();
  const loadB = deferred<void>();
  const leave = deferred<boolean>();
  let refreshing = false;
  const app = new DashboardApplication({ store: heldStore(held), context: () => viewer,
    beforeLeave: () => (refreshing ? leave.promise : true), mount: () => () => undefined });
  assert.equal(await app.navigate({ documentId: 'a' }), 'mounted');
  held.set('b', loadB.promise);
  const toB = app.navigate({ documentId: 'b' });
  await new Promise(resolve => setTimeout(resolve, 0));
  refreshing = true;
  const refreshed = app.refresh();
  loadB.resolve();
  assert.equal(await toB, 'mounted');
  leave.resolve(true);
  assert.equal(await refreshed, 'superseded');
  assert.equal(app.current?.metadata.id, 'b');
  app.dispose();
});

test('refresh reports superseded when the route changed while its leave prompt was open', async () => {
  const leave = deferred<boolean>();
  let refreshing = false;
  const app = new DashboardApplication({ store: heldStore(), context: () => viewer,
    beforeLeave: () => (refreshing ? leave.promise : true), mount: () => () => undefined });
  assert.equal(await app.navigate({ documentId: 'a' }), 'mounted');
  refreshing = true;
  const refreshed = app.refresh();
  refreshing = false;
  assert.equal(await app.navigate({ documentId: 'b' }), 'mounted');
  leave.resolve(true);
  assert.equal(await refreshed, 'superseded');
  assert.equal(app.current?.metadata.id, 'b');
  app.dispose();
});

test('a disposed or unconfigured application refuses, and a refresh without a route does nothing', async () => {
  const app = new DashboardApplication({ store: heldStore(), context: () => viewer, mount: () => () => undefined });
  assert.equal(await app.refresh(), 'cancelled');
  await assert.rejects(app.openLink('x'), /share-link/u);
  app.dispose();
  for (const call of [() => app.navigate({ documentId: 'a' }), () => app.gallery(), () => app.openLink('x')]) await assert.rejects(async () => call(), /disposed/u);
});

test('leaving the application at any point of a navigation supersedes it and cleans up what it mounted', async () => {
  for (const point of ['leave', 'context', 'mount', 'change', 'fail']) {
    let cleaned = 0;
    const stop = (at: string) => { if (at === point) app.dispose(); };
    const app: DashboardApplication = new DashboardApplication({ store: heldStore(),
      beforeLeave: () => { stop('leave'); return true; }, context: () => { stop('context'); return viewer; },
      mount: () => { stop('mount'); if (point === 'fail') { app.dispose(); throw new Error('mount'); } return () => { cleaned += 1; }; }, onChange: shown => { if (shown) stop('change'); } });
    assert.equal(await app.navigate({ documentId: 'a', policy: { mode: 'follow' } as never }), 'superseded', point);
    assert.equal(cleaned, point === 'mount' || point === 'change' ? 1 : 0, point);
  }
});

test('a host that disposes the application while its screen is taken down mounts nothing more', async () => {
  let mounts = 0;
  let disposing = false;
  const held = deferred<void>();
  const app = new DashboardApplication({ store: heldStore(new Map([['slow', held.promise]])), context: () => viewer, mount: () => { mounts++; return () => undefined; },
    onChange: current => { if (!current && disposing) { disposing = false; app.dispose(); } } });
  assert.equal(await app.navigate({ documentId: 'a' }), 'mounted');
  disposing = true;
  assert.equal(await app.refresh(), 'superseded');
  assert.deepEqual([mounts, app.current], [1, undefined]);
  const next = new DashboardApplication({ store: heldStore(new Map([['slow', held.promise]])), context: () => viewer, mount: () => { mounts++; return () => undefined; } });
  const opening = next.navigate({ documentId: 'slow' });
  await new Promise(resolve => { setImmediate(resolve); });
  next.dispose();
  held.resolve();
  assert.equal(await opening, 'superseded');
  assert.equal(mounts, 1);
});

test('a navigation that the teardown of a refresh starts wins over the refresh', async () => {
  for (const hook of ['abort', 'onChange', 'cleanup']) {
    const signals: AbortSignal[] = [];
    let refreshing = false;
    let opened: Promise<string> | undefined;
    const open = (at: string): void => { if (refreshing && at === hook) { refreshing = false; opened = app.navigate({ documentId: 'b' }); } };
    const app: DashboardApplication = new DashboardApplication({ store: heldStore(), context: () => viewer,
      mount: ({ signal }) => {
        signals.push(signal);
        signal.addEventListener('abort', () => { open('abort'); });
        return () => { open('cleanup'); };
      }, onChange: shown => { if (!shown) open('onChange'); } });
    assert.equal(await app.navigate({ documentId: 'a' }), 'mounted');
    refreshing = true;
    assert.equal(await app.refresh(), 'superseded', hook);
    assert.equal(await opened, 'mounted', hook);
    assert.equal(app.current?.metadata.id, 'b', hook);
    assert.equal(await app.refresh(), 'mounted', hook);
    app.dispose();
    assert.deepEqual(signals.map(signal => signal.aborted), [true, true, true], hook);
  }
});
