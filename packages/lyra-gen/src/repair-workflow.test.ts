import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { repairView } from './repair-workflow.js';
import type { LyraGenRepairBoundary, LyraGenRepairResponse, LyraGenRepairTransport } from './repair-workflow.js';
import { createSurfaceState, setSurfaceState } from './runtime.js';
import type { LyraGenPatch } from './runtime.js';
import type { LyraGenCatalog, LyraGenView } from './types.js';

const catalog: LyraGenCatalog = { id: 'repair', version: '1', components: {
  row: { tag: 'div', properties: {}, children: true },
  input: { tag: 'input', properties: { label: { type: 'string' }, value: { type: 'string' } }, bindings: { value: { event: 'input', property: 'value' } } },
} };
const view: LyraGenView = { version: '1', catalog: { id: 'repair', version: '1' }, surfaceId: 'surface', revision: 0,
  root: { id: 'row', type: 'row', children: [
    { id: 'field', type: 'input', props: { label: 42, value: 'Initial' }, bindings: { value: '/value' } },
    { id: 'private', type: 'input', props: { label: 'Unrelated secret' } },
  ] } };
const patch = (label: string | number = 'Fixed'): LyraGenPatch => ({ surfaceId: 'surface', expectedRevision: 0, operations: [{ op: 'replace', nodeId: 'field', node: { ...view.root.children![0]!, props: { label, value: 'New default' } } }] });
const response = (): LyraGenRepairResponse => ({ patch: patch(), tokensUsed: 3 });
const boundary = (): LyraGenRepairBoundary => ({ view, generation: 0 });
const run = (transport: LyraGenRepairTransport, getCurrent = boundary, limits = {}) => repairView({ catalog, getCurrent, nodeIds: ['field'], transport, limits });
const deferred = <T>() => { let resolve!: (value: T) => void; let reject!: (reason: Error) => void; const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; }); return { promise, resolve, reject }; };

test('only failing nodes and scoped diagnostics reach the host transport; usage is actual', async () => {
  const edited = setSurfaceState(createSurfaceState(view), '/value', 'User edit');
  assert.equal(edited.ok, true); if (!edited.ok) return;
  const current = { ...boundary(), state: edited.value };
  const result = await run(async (request, context) => {
    assert.deepEqual(request.nodes.map(node => node.id), ['field']);
    assert.equal(JSON.stringify(request).includes('Unrelated secret'), false);
    assert.deepEqual(request.diagnostics.map(diagnostic => diagnostic.path), ['/root/children/0/props/label']);
    assert.equal(context.attempt, 1);
    assert.equal(context.maxTokens, 4096);
    assert.equal(context.signal.aborted, false);
    return response();
  }, () => current);
  assert.equal(result.ok, true); if (!result.ok) return;
  assert.equal(result.value.view.revision, 1);
  assert.deepEqual(result.value.state?.values, { value: 'User edit' });
  assert.deepEqual(result.value.state?.dirty, ['/value']);
  assert.equal(result.value.tokensUsed, 3);
  assert.equal(result.value.attempts, 1);
  assert.equal(current.view.revision, 0);
});

test('content retries consume actual usage and enforce attempt and token ceilings', async () => {
  let calls = 0;
  const result = await run(async (_request, context) => {
    calls++;
    assert.equal(context.maxTokens, calls === 1 ? 5 : 3);
    return { patch: patch(calls === 1 ? 42 : 'Fixed'), tokensUsed: 2 };
  }, boundary, { maxTokens: 5 });
  assert.equal(result.ok, true); if (result.ok) assert.equal(result.value.tokensUsed, 4);
  assert.equal(calls, 2);
  calls = 0;
  const attempts = await run(async () => { calls++; return { patch: patch(42), tokensUsed: 0 }; }, boundary, { maxAttempts: 3 });
  assert.equal(attempts.ok, false);
  assert.equal(calls, 3);
  for (const tokensUsed of [undefined, -1, 1.5, Infinity, 11]) {
    const invalid = await run(async () => ({ patch: patch(), tokensUsed } as LyraGenRepairResponse), boundary, { maxTokens: 10 });
    assert.equal(invalid.ok, false);
    if (!invalid.ok) assert.equal(invalid.diagnostics[0]?.code, 'repair.limit');
  }
});

test('each attempt continues from the previous answer: its nodes, its diagnostics and what it already fixed', async () => {
  const both: LyraGenView = { ...view, root: { ...view.root, children: ['first', 'second'].map(id => ({ id, type: 'input', props: { label: 42 } })) } };
  const replace = (id: string, label: string | number) => ({ op: 'replace' as const, nodeId: id, node: { id, type: 'input', props: { label } } });
  const sent: unknown[] = [];
  const result = await repairView({ catalog, getCurrent: () => ({ view: both, generation: 0 }), nodeIds: ['first', 'second'], transport: async (request, { attempt }) => {
    sent.push([request.nodes.map(node => node.props!['label']), request.diagnostics.map(diagnostic => diagnostic.path)]);
    return { patch: { surfaceId: 'surface', expectedRevision: 0, operations: attempt === 1 ? [replace('first', 'Fixed'), replace('second', 7)] : [replace('second', 'Also fixed')] }, tokensUsed: 1 };
  } });
  assert.deepEqual(sent, [
    [[42, 42], ['/root/children/0/props/label', '/root/children/1/props/label']],
    [['Fixed', 7], ['/root/children/1/props/label']],
  ]);
  assert.equal(result.ok, true); if (!result.ok) return;
  assert.deepEqual(result.value.view.root.children!.map(node => node.props!['label']), ['Fixed', 'Also fixed']);
  assert.equal(result.value.view.revision, 1);
});

test('cancellation and deadlines abort ignored transports; late rejection stays handled', async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  const early = await repairView({ catalog, getCurrent: boundary, nodeIds: ['field'], signal: controller.signal, transport: async () => { calls++; return response(); } });
  assert.equal(early.ok, false);
  assert.equal(calls, 0);
  const pending = deferred<LyraGenRepairResponse>();
  const entered = deferred<AbortSignal>();
  const later = new AbortController();
  const active = repairView({ catalog, getCurrent: boundary, nodeIds: ['field'], signal: later.signal, transport: async (_request, context) => { entered.resolve(context.signal); return pending.promise; } });
  const signal = await entered.promise;
  later.abort();
  const canceled = await active;
  assert.equal(canceled.ok, false);
  if (!canceled.ok) assert.equal(canceled.diagnostics[0]?.code, 'repair.aborted');
  assert.equal(signal.aborted, true);
  pending.reject(new Error('Late transport failure.'));
  await new Promise(resolve => setTimeout(resolve, 0));
  const timed = await run(async () => new Promise<LyraGenRepairResponse>(() => {}), boundary, { maxElapsedMs: 10 });
  assert.equal(timed.ok, false); if (!timed.ok) assert.equal(timed.diagnostics[0]?.code, 'repair.limit');
});

test('elapsed-time ceilings are rechecked after synchronous host boundary reads, on the monotonic clock', async () => {
  const wall = Date.now;
  try {
    for (const delayedRead of [2, 4]) {
      let time = 1000;
      let reads = 0;
      let calls = 0;
      Object.defineProperty(performance, 'now', { configurable: true, writable: true, value: () => time });
      // A wall-clock jump backwards must not extend the budget.
      Date.now = () => 0;
      const result = await repairView({ catalog, nodeIds: ['field'], limits: { maxElapsedMs: 100 }, getCurrent: () => { if (++reads === delayedRead) time += 101; return boundary(); }, transport: async () => { calls++; return response(); } });
      assert.equal(result.ok, false); if (!result.ok) assert.equal(result.diagnostics[0]?.code, 'repair.limit');
      assert.equal(calls, delayedRead === 2 ? 0 : 1);
    }
  } finally { Date.now = wall; delete (performance as { now?: unknown }).now; }
});

test('transport failures stay generic and cancellation wins over transport abort errors', async () => {
  const failed = await run(async () => { throw new Error('Private credential detail.'); });
  assert.equal(failed.ok, false); if (!failed.ok) {
    assert.equal(failed.diagnostics[0]?.code, 'repair.transport');
    assert.equal(JSON.stringify(failed).includes('credential'), false);
  }
  const controller = new AbortController();
  const canceled = await repairView({ catalog, getCurrent: boundary, nodeIds: ['field'], signal: controller.signal, transport: async () => { controller.abort(); throw new Error('Provider abort detail.'); } });
  assert.equal(canceled.ok, false); if (!canceled.ok) assert.equal(canceled.diagnostics[0]?.code, 'repair.aborted');
});

test('generation, revision, same-revision view changes and user state edits reject stale results', async () => {
  for (const mutate of [
    (current: LyraGenRepairBoundary) => ({ ...current, generation: 1 }),
    (current: LyraGenRepairBoundary) => ({ ...current, view: { ...current.view, revision: 1 } }),
    (current: LyraGenRepairBoundary) => ({ ...current, view: { ...current.view, root: { ...current.view.root, children: [...current.view.root.children!].reverse() } } }),
    (current: LyraGenRepairBoundary) => { const state = setSurfaceState(current.state!, '/value', 'Latest edit'); if (!state.ok) throw new Error('Invalid fixture.'); return { ...current, state: state.value }; },
  ]) {
    let current: LyraGenRepairBoundary = { ...boundary(), state: createSurfaceState(view) };
    const pending = deferred<LyraGenRepairResponse>();
    const entered = deferred<void>();
    const active = run(async () => { entered.resolve(); return pending.promise; }, () => current);
    await entered.promise;
    current = mutate(current);
    pending.resolve(response());
    const result = await active;
    assert.equal(result.ok, false); if (!result.ok) assert.equal(result.diagnostics[0]?.code, 'revision.conflict');
  }
});

test('security, identity, resource and expanded scope failures never reach repair transport', async () => {
  let calls = 0;
  const transport = async () => { calls++; return response(); };
  for (const invalid of [
    { ...view, catalog: { id: 'other', version: '1' } },
    { ...view, root: { ...view.root, children: [view.root.children![0]!, view.root.children![0]!] } },
    { ...view, root: { ...view.root, action: { name: 'deleteEverything' } } },
  ]) assert.equal((await run(transport, () => ({ view: invalid, generation: 0 }))).ok, false);
  assert.equal((await run(transport, boundary, { maxNodes: 1 })).ok, false);
  assert.equal((await repairView({ catalog, getCurrent: boundary, nodeIds: ['private'], transport })).ok, false);
  assert.equal((await repairView({ catalog, getCurrent: boundary, nodeIds: ['row', 'field'], transport })).ok, false);
  assert.equal(calls, 0);
  const escaped = await run(async () => ({ patch: { ...patch(), operations: [{ op: 'replace', nodeId: 'private', node: { id: 'private', type: 'input' } }] }, tokensUsed: 1 }));
  assert.equal(escaped.ok, false);
});

test('truncated diagnostics discovered outside scope never reach the next transport attempt', async () => {
  const invalid = { ...view, root: { ...view.root, children: [view.root.children![0]!, { ...view.root.children![1]!, props: { label: 42 } }] } };
  let calls = 0;
  const result = await repairView({ catalog, getCurrent: () => ({ view: invalid, generation: 0 }), nodeIds: ['field'], limits: { maxDiagnostics: 1 }, transport: async () => { calls++; return response(); } });
  assert.equal(result.ok, false); if (!result.ok) assert.equal(result.diagnostics[0]?.code, 'repair.scope');
  assert.equal(calls, 1);
});

test('repair cannot drop dirty ownership or return invalid post-reconciliation state', async () => {
  const edited = setSurfaceState(createSurfaceState(view), '/value', 'Edited');
  assert.equal(edited.ok, true); if (!edited.ok) return;
  const result = await run(async () => ({ patch: { ...patch(), operations: [{ op: 'replace', nodeId: 'field', node: { id: 'field', type: 'input', props: { label: 'Fixed' } } }] }, tokensUsed: 1 }), () => ({ ...boundary(), state: edited.value }));
  assert.equal(result.ok, false); if (!result.ok) assert.equal(result.diagnostics[0]?.code, 'state.unauthorized');
});

test('seeded repair schedules always reject newer generations before returning candidates', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 1000 }), fc.string({ maxLength: 64 }), async (generation, label) => {
    let current = boundary();
    const result = await run(async () => { current = { ...current, generation }; return { patch: patch(label), tokensUsed: 1 }; }, () => current);
    assert.equal(result.ok, false); if (!result.ok) assert.equal(result.diagnostics[0]?.code, 'revision.conflict');
  }), { seed: 1729, numRuns: 200 });
});

test('repair captures node scope before a transport mutates caller-owned options', async () => {
  const nodeIds = ['field'];
  let calls = 0;
  const result = await repairView({ catalog, getCurrent: boundary, nodeIds, transport: async request => {
    calls++;
    assert.deepEqual(request.nodes.map(node => node.id), ['field']);
    nodeIds[0] = 'private';
    return { patch: patch(calls === 1 ? 42 : 'Fixed'), tokensUsed: 1 };
  } });
  assert.equal(result.ok, true);
  assert.equal(calls, 2);
});

test('cancellation during the final current-boundary read rejects the candidate', async () => {
  const controller = new AbortController();
  let reads = 0;
  const result = await repairView({ catalog, nodeIds: ['field'], signal: controller.signal, getCurrent: () => { if (++reads === 4) controller.abort(); return boundary(); }, transport: async () => response() });
  assert.equal(result.ok, false); if (!result.ok) assert.equal(result.diagnostics[0]?.code, 'repair.aborted');
});

test('transport usage accessors are rejected without executing changing usage getters', async () => {
  let reads = 0;
  const result = await run(async () => ({ patch: patch(), get tokensUsed() { return ++reads === 1 ? 1 : 0; } }));
  assert.equal(result.ok, false); if (!result.ok) assert.equal(result.diagnostics[0]?.code, 'json.accessor');
  assert.equal(reads, 0);
});

test('a scope, view or answer the workflow cannot use is refused by its code', async () => {
  const never: LyraGenRepairTransport = async () => { throw new Error('not reached'); };
  const codeOf = (result: { diagnostics: readonly { code: string }[] }) => result.diagnostics[0]?.code;
  assert.equal(codeOf(await repairView({ catalog, getCurrent: boundary, nodeIds: 'field' as never, transport: never })), 'repair.scope');
  for (const generation of [null, 1.5, {}]) assert.equal(codeOf(await run(never, () => ({ view, generation }) as never)), 'repair.boundary');
  assert.equal((await run(never, () => ({ view, generation: () => 1 }) as never)).ok, false);
  const fixed = { ...view, root: { ...view.root, children: [{ ...view.root.children![0]!, props: { label: 'Fine' } }] } };
  assert.equal(codeOf(await run(never, () => ({ view: fixed, generation: 0 }))), 'repair.unnecessary');
  assert.equal(codeOf(await repairView({ catalog, getCurrent: boundary, nodeIds: ['field'], transport: never, signal: AbortSignal.abort() })), 'repair.aborted');
  for (const [answer, code] of [[null, 'repair.transport'], ['text', 'repair.transport'], [{ patch: patch() }, 'repair.limit'], [{ patch: patch(), tokensUsed: 5000 }, 'repair.limit'], [{ patch: patch(), tokensUsed: 1.5 }, 'repair.limit']] as const) {
    assert.equal(codeOf(await run(async () => answer as never)), code, JSON.stringify(answer));
  }
});

test('the token budget ends the repair before another attempt', async () => {
  let calls = 0;
  const result = await run(async () => { calls += 1; return { patch: patch(7), tokensUsed: 10 }; }, boundary, { maxTokens: 10, maxAttempts: 3 });
  assert.deepEqual([calls, result.diagnostics[0]?.code], [1, 'repair.limit']);
});

/** Hold the thread past a short time budget, as a slow host callback would. */
const block = (ms: number): void => { const end = performance.now() + ms; while (performance.now() < end) { /* busy */ } };
test('a newer view, an abort or a spent time budget at any step ends the repair without a result', async () => {
  const code = async (onRead: (read: number, abort: () => void) => LyraGenRepairBoundary, limits = {}) => {
    const controller = new AbortController(); let reads = 0; const abort = () => controller.abort();
    const result = await repairView({ catalog, getCurrent: () => onRead(++reads, abort), nodeIds: ['field'], transport: async () => response(), limits, signal: controller.signal });
    return result.ok ? 'ok' : result.diagnostics[0]!.code;
  };
  const newer = { ...boundary(), generation: 1 };
  assert.equal(await code(read => read === 2 ? newer : boundary()), 'revision.conflict', 'before the first request');
  assert.equal(await code(read => read === 3 ? newer : boundary()), 'revision.conflict', 'after the answer');
  assert.equal(await code((read, abort) => { if (read === 1) abort(); return boundary(); }), 'repair.aborted');
  assert.equal(await code((read, abort) => { if (read === 3) abort(); return boundary(); }), 'repair.aborted');
  assert.equal(await code((read, abort) => { if (read === 2) { abort(); throw new Error('gone'); } return boundary(); }), 'repair.aborted');
  assert.equal(await code((read, abort) => { if (read === 2) abort(); return boundary(); }), 'repair.aborted');
  for (const slow of [1, 2, 3]) assert.equal(await code(read => { if (read === slow) block(60); return boundary(); }, { maxElapsedMs: 50 }), 'repair.limit', `slow read ${slow}`);
});

test('state of another revision and a region larger than a request are refused', async () => {
  const state = createSurfaceState(view);
  const stale = await run(async () => response(), () => ({ ...boundary(), state: { ...state, revision: 4 } }));
  assert.equal(stale.ok, false); assert.equal(stale.diagnostics[0]?.code, 'state.unauthorized');
  const long = 'x'.repeat(100_000);
  const wide = { ...view, root: { ...view.root, children: [{ ...view.root.children![0]!, props: { label: 42, value: long } }] } } as LyraGenView;
  let asked = 0;
  const large = await run(async () => { asked++; return response(); }, () => ({ view: wide, generation: 0 }), { maxStringLength: 200_000 });
  assert.equal(large.ok, false); assert.match(large.diagnostics[0]!.code, /^limit\./u); assert.equal(asked, 0);
});

test('token usage that changes between reads is judged by the copy that is kept', async () => {
  let reads = 0;
  const shifting = new Proxy({ ...response(), tokensUsed: -5 }, { getOwnPropertyDescriptor: (target, key) => key === 'tokensUsed' && reads++ === 0
    ? { get: () => 1, configurable: true, enumerable: true } : Reflect.getOwnPropertyDescriptor(target, key) });
  const result = await run(async () => shifting);
  assert.deepEqual(result.diagnostics.map(item => item.code), ['repair.limit']);
});

test('isolation options are no part of a repair, which always validates strictly', () => {
  type Options = Parameters<typeof repairView>[0];
  const absent: Extract<keyof Options, 'recovery' | 'maxIsolated' | 'requireIntactSection'> extends never ? true : false = true;
  assert.equal(absent, true);
});
