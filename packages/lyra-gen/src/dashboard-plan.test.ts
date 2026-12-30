import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dryRunDashboard, planDashboard } from './dashboard-plan.js';
import type { JsonValue, LyraGenCatalog, LyraGenNode, LyraGenView } from './types.js';

const catalog: LyraGenCatalog = {
  id: 'p', version: '1',
  components: {
    stack: { tag: 'div', properties: {}, children: true, text: true },
    card: { tag: 'section', properties: { title: { type: 'string', maxLength: 64 } }, children: true, text: true },
    picker: { tag: 'select', properties: { value: { type: 'string', maxLength: 32 }, label: { type: 'string', maxLength: 64 } }, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'change', property: 'value' } }, interactive: true },
    total: { tag: 'output', properties: { value: { type: 'number', minimum: 0, maximum: 1e9 }, label: { type: 'string', maxLength: 64 } } },
    bars: { tag: 'div', properties: { items: { type: 'array', items: { type: 'object', properties: { label: { type: 'string', maxLength: 32 }, value: { type: 'number', minimum: 0, maximum: 1e9 } } }, maxItems: 20 } } },
    list: { tag: 'ul', properties: {}, children: true },
    row: { tag: 'li', properties: { value: { type: 'number', minimum: 0, maximum: 1e9 } } },
  },
  queries: {
    revenue: { params: { type: 'object', properties: { region: { type: 'string', enum: ['eu', 'us'] } }, required: ['region'], additionalProperties: false }, result: { type: 'object', properties: { total: { type: 'number', minimum: 0, maximum: 1e9 } }, required: ['total'], additionalProperties: false } },
    rows: { params: { type: 'object', properties: {}, additionalProperties: false } },
  },
};
const picker = { id: 'region', type: 'picker', props: { label: 'Region', value: 'eu' }, bindings: { value: '/region' } };
const view = (children: unknown[]): LyraGenView => ({ version: '1', catalog: { id: 'p', version: '1' }, surfaceId: 's', revision: 0, root: { id: 'root', type: 'stack', children } } as unknown as LyraGenView);
const revenue = { id: 'sum', type: 'total', props: { label: 'Revenue' }, dataQuery: { name: 'revenue', paramReads: { region: '/region' } }, liveReads: { value: '/total' } };
const base = view([picker, revenue]);

test('plan lists panels with sources, controls and state paths deterministically', () => {
  const plan = planDashboard(base, catalog);
  assert.deepEqual(plan.panels.map(panel => panel.nodeId), ['region', 'sum']);
  const sum = plan.panels[1]!;
  assert.equal(sum.role, 'total');
  assert.equal(sum.label, 'Revenue');
  assert.deepEqual(sum.sources.query, { name: 'revenue', params: [{ name: 'region', source: 'state', pointer: '/region', owned: true }] });
  assert.deepEqual(sum.sources.live, ['/total']);
  assert.deepEqual(plan.panels[0]!.controls, [{ nodeId: 'region', role: 'picker', label: 'Region', statePaths: ['/region'] }]);
  assert.deepEqual(plan.controls.map(control => control.nodeId), ['region']);
  assert.deepEqual(plan.warnings, []);
  assert.deepEqual(planDashboard(base, catalog), plan);
  assert.ok(Object.isFrozen(plan));
});

test('plan warns about unowned reads, undeclared live data, empty repeats and empty panels', () => {
  const warned = planDashboard(view([
    { id: 'a', type: 'total', dataQuery: { name: 'revenue', paramReads: { region: '/missing' } } },
    { id: 'b', type: 'total', liveReads: { value: '/x' } },
    { id: 'c', type: 'list', repeat: { items: '/rows', key: '/id' } },
    { id: 'd', type: 'card' },
  ]), catalog);
  const codes = warned.warnings.map(item => `${item.nodeId}:${item.code}`);
  assert.deepEqual(codes, ['a:param.unowned', 'b:live.undeclared', 'c:repeat.template', 'd:panel.empty']);
  assert.deepEqual(planDashboard(view([{ id: 'b', type: 'total', liveReads: { value: '/x' } }]), catalog, { liveData: true }).warnings, []);
  const literal = planDashboard(view([{ id: 'q', type: 'total', dataQuery: { name: 'revenue', params: { region: 'us' } } }]), catalog);
  assert.deepEqual(literal.panels[0]!.sources.query!.params, [{ name: 'region', source: 'literal', value: 'us' }]);
});

test('plan finds nested query nodes and repeat sources', () => {
  const plan = planDashboard(view([{ id: 'card', type: 'card', props: { title: 'Orders' }, children: [{ id: 'l', type: 'list', dataQuery: { name: 'rows' }, repeat: { items: '/rows', key: '/id', max: 5 }, children: [{ id: 'r', type: 'row', itemReads: { value: '/n' } }] }] }]), catalog);
  assert.deepEqual(plan.panels.map(panel => panel.nodeId), ['card', 'l']);
  assert.equal(plan.panels[0]!.label, 'Orders');
  assert.deepEqual(plan.panels[1]!.sources.repeat, { items: '/rows', key: '/id', from: 'query', max: 5 });
});

test('dry run reports ok, empty, failed, invalid-result and oversized per panel', async () => {
  const wide = view([picker,
    { id: 'ok', type: 'total', dataQuery: { name: 'revenue', paramReads: { region: '/region' } }, liveReads: { value: '/total' } },
    { id: 'none', type: 'total', dataQuery: { name: 'revenue', params: { region: 'us' } }, liveReads: { value: '/other' } },
    { id: 'bad', type: 'total', dataQuery: { name: 'revenue', params: { region: 'eu' } } },
  ]);
  const seen: JsonValue[] = [];
  const run = await dryRunDashboard(wide, catalog, {
    bindingState: { region: 'us' },
    queryProvider: request => {
      seen.push(request.params);
      if (request.nodeId === 'ok') return { total: 5 };
      if (request.nodeId === 'none') return { total: 0 };
      return { total: -1 };
    }
  });
  assert.deepEqual(seen, [{ region: 'us' }, { region: 'us' }, { region: 'eu' }]);
  const status = Object.fromEntries(run.panels.map(panel => [panel.nodeId, panel.status]));
  assert.deepEqual(status, { region: 'ok', ok: 'ok', none: 'empty', bad: 'invalid-result' });
  assert.equal(run.publishable, false);

  const mixed = view([
    { id: 'e1', type: 'total', dataQuery: { name: 'rows' } },
    { id: 'e2', type: 'total', dataQuery: { name: 'rows' }, liveReads: { value: '/nope' } },
    { id: 'f1', type: 'total', dataQuery: { name: 'rows' } },
    { id: 'big', type: 'total', dataQuery: { name: 'rows' } },
  ]);
  const second = await dryRunDashboard(mixed, catalog, {
    limits: { maxArrayLength: 4 },
    queryProvider: request => {
      if (request.nodeId === 'e1') return [];
      if (request.nodeId === 'e2') return { other: 1 };
      if (request.nodeId === 'f1') throw new Error('secret stack trace');
      return [1, 2, 3, 4, 5];
    }
  });
  assert.deepEqual(Object.fromEntries(second.panels.map(panel => [panel.nodeId, panel.status])), { e1: 'empty', e2: 'empty', f1: 'failed', big: 'oversized' });
  assert.ok(!JSON.stringify(second).includes('secret'));
  assert.equal(second.publishable, false);
});

test('a result above the default limits is judged like the view judges it, unless the host sets a narrower one', async () => {
  const large = view([{ id: 'many', type: 'total', dataQuery: { name: 'rows' }, liveReads: { value: '/count' } }]);
  const queryProvider = (): unknown => ({ count: 5000, rows: Array.from({ length: 5000 }, (_, index) => index) });
  assert.equal((await dryRunDashboard(large, catalog, { queryProvider })).panels[0]!.status, 'ok');
  assert.equal((await dryRunDashboard(large, catalog, { queryProvider, limits: { maxArrayLength: 2000 } })).panels[0]!.status, 'oversized');
});

test('empty results block publishing only when configured', async () => {
  const only = view([{ id: 'e', type: 'total', dataQuery: { name: 'rows' } }]);
  const provider = (): unknown => null;
  assert.equal((await dryRunDashboard(only, catalog, { queryProvider: provider })).publishable, true);
  assert.equal((await dryRunDashboard(only, catalog, { queryProvider: provider, emptyBlocksPublish: true })).publishable, false);
});

test('invalid parameters fail without calling the provider', async () => {
  let calls = 0;
  const run = await dryRunDashboard(view([{ id: 'p', type: 'total', dataQuery: { name: 'revenue' } }]), catalog, { queryProvider: () => { calls++; return {}; } });
  assert.equal(calls, 0);
  assert.equal(run.panels[0]!.status, 'failed');
  assert.equal(run.publishable, false);
});

test('a hung query times out and aborts its signal; the rest still run', async () => {
  let aborted = false;
  const two = view([{ id: 'slow', type: 'total', dataQuery: { name: 'rows' } }, { id: 'fast', type: 'total', dataQuery: { name: 'rows' }, liveReads: { value: '/v' } }]);
  const run = await dryRunDashboard(two, catalog, {
    timeoutMs: 20,
    queryProvider: request => request.nodeId === 'slow'
      ? new Promise(() => { request.signal.addEventListener('abort', () => { aborted = true; }); })
      : { v: 1 }
  });
  assert.equal(aborted, true);
  assert.deepEqual(run.panels.map(panel => panel.status), ['failed', 'ok']);
});

test('an external abort stops the run and fails what is left', async () => {
  const controller = new AbortController();
  const two = view([{ id: 'a', type: 'total', dataQuery: { name: 'rows' } }, { id: 'b', type: 'total', dataQuery: { name: 'rows' } }]);
  const called: string[] = [];
  const run = await dryRunDashboard(two, catalog, {
    signal: controller.signal,
    queryProvider: request => { called.push(request.nodeId); controller.abort(); return new Promise(() => undefined); }
  });
  assert.deepEqual(called, ['a']);
  assert.equal(run.aborted, true);
  assert.equal(run.publishable, false);
  assert.deepEqual(run.panels.map(panel => panel.status), ['failed', 'failed']);
});

test('dry run never mutates the view or state and never touches actions', async () => {
  const withAction = view([picker, { id: 'go', type: 'total', action: { name: 'launch', payload: null }, dataQuery: { name: 'revenue', paramReads: { region: '/region' } } }]);
  const frozen = JSON.stringify(withAction);
  const state = { region: 'eu' };
  const run = await dryRunDashboard(withAction, { ...catalog, components: { ...catalog.components, total: { ...catalog.components['total']!, events: ['click'] } }, actions: { launch: { payload: { type: 'null' } } } }, { bindingState: state, queryProvider: () => ({ total: 1 }) });
  assert.equal(JSON.stringify(withAction), frozen);
  assert.deepEqual(state, { region: 'eu' });
  assert.equal(run.valid, true);
});

test('an invalid view is not run', async () => {
  let calls = 0;
  const run = await dryRunDashboard({ nope: true } as unknown as LyraGenView, catalog, { queryProvider: () => { calls++; return {}; } });
  assert.equal(run.valid, false);
  assert.equal(run.publishable, false);
  assert.equal(calls, 0);
});

test('a panel whose only child carries data in its props is not empty', () => {
  const inline = { id: 'b', type: 'bars', props: { items: [{ label: 'A', value: 1 }] } };
  assert.deepEqual(planDashboard(view([{ id: 'p', type: 'card', children: [inline] }]), catalog).warnings, []);
  assert.deepEqual(planDashboard(view([{ id: 'p', type: 'card', children: [{ ...inline, props: { items: [] } }] }]), catalog).warnings.map(item => item.code), ['panel.empty']);
});

test('a query on the root node is planned and its failure blocks publishing', async () => {
  const rooted = { version: '1', catalog: { id: 'p', version: '1' }, surfaceId: 's', revision: 0,
    root: { id: 'root', type: 'stack', dataQuery: { name: 'revenue', params: { region: 'eu' } }, children: [{ id: 'note', type: 'card', props: { title: 'Notes' }, text: 'Hello' }] } } as unknown as LyraGenView;
  assert.deepEqual(planDashboard(rooted, catalog).panels.map(panel => panel.nodeId), ['root', 'note']);
  const run = await dryRunDashboard(rooted, catalog, { queryProvider: () => { throw new Error('down'); } });
  assert.equal(run.panels.find(panel => panel.nodeId === 'root')?.status, 'failed');
  assert.equal(run.publishable, false);
});

test('a repeat whose item list is missing or not an array is empty, not ok', async () => {
  const repeated = view([{ id: 'l', type: 'list', dataQuery: { name: 'rows' }, repeat: { items: '/rows', key: '/id' }, children: [{ id: 'r', type: 'row', itemReads: { value: '/n' } }] }]);
  for (const result of [{ other: 1 }, { rows: 'none' }]) {
    const run = await dryRunDashboard(repeated, catalog, { queryProvider: () => result });
    assert.equal(run.panels[0]!.status, 'empty');
  }
});

test('host live data goes through bounded JSON admission before panels are judged', async () => {
  const reading = view([{ id: 'b', type: 'total', liveReads: { value: '/v' } }]);
  let reads = 0;
  const hostile = { get v() { reads++; return 1; } };
  const run = await dryRunDashboard(reading, catalog, { liveData: hostile as unknown as JsonValue, queryProvider: () => null });
  assert.equal(reads, 0);
  assert.equal(run.panels[0]!.status, 'invalid-result');
  assert.equal(run.publishable, false);
});

test('a panel is judged only by the live values it reads, not by the size of the other host data', async () => {
  const reading = view([{ id: 'b', type: 'total', liveReads: { value: '/v' } }]);
  const others = Object.fromEntries(Array.from({ length: 3000 }, (_, index) => [`row-${index}`, index]));
  assert.equal((await dryRunDashboard(reading, catalog, { liveData: { ...others, v: 1 }, queryProvider: () => null })).panels[0]!.status, 'ok');
  assert.equal((await dryRunDashboard(reading, catalog, { liveData: others, queryProvider: () => null })).panels[0]!.status, 'empty');
});

test('a timeout beyond the timer maximum is clamped instead of firing immediately', async () => {
  const only = view([{ id: 'q', type: 'total', dataQuery: { name: 'rows' }, liveReads: { value: '/v' } }]);
  const run = await dryRunDashboard(only, catalog, { timeoutMs: 2 ** 31, queryProvider: () => new Promise(resolve => { setTimeout(() => resolve({ v: 1 }), 30); }) });
  assert.equal(run.panels[0]!.status, 'ok');
});

test('dryRunDashboard flags unreadable sibling liveReads, live/state repeats and descendant liveReads', async () => {
  const multi = view([{ id: 'm', type: 'total', liveReads: { label: '/good', value: '/bad' } }]);
  let reads = 0;
  const hostile = { good: 'Revenue', get bad() { reads++; return 1; } };
  const mixed = await dryRunDashboard(multi, catalog, { liveData: hostile as unknown as JsonValue, queryProvider: () => null });
  assert.equal(reads, 0);
  assert.equal(mixed.panels[0]!.status, 'invalid-result');
  assert.equal(mixed.publishable, false);

  const liveRepeat = view([{ id: 'l', type: 'list', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'r', type: 'row', itemReads: { value: '/n' } }] }]);
  const emptyLive = await dryRunDashboard(liveRepeat, catalog, { liveData: { rows: [] }, emptyBlocksPublish: true, queryProvider: () => null });
  assert.equal(emptyLive.panels[0]!.status, 'empty');
  assert.equal(emptyLive.publishable, false);

  const stateRepeat = view([
    { id: 'src', type: 'list', bindings: { rows: '/rows' } } as unknown as LyraGenNode,
    { id: 'l2', type: 'list', repeat: { items: '/rows', key: '/id', from: 'state' }, children: [{ id: 'r2', type: 'row', itemReads: { value: '/n' } }] },
  ]);
  const stateCatalog: LyraGenCatalog = {
    ...catalog,
    components: {
      ...catalog.components,
      list: { ...catalog.components['list']!, properties: { rows: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, n: { type: 'number' } } } } }, bindings: { rows: { event: 'change', property: 'rows' } } },
    },
  };
  const emptyState = await dryRunDashboard(stateRepeat, stateCatalog, { bindingState: { rows: [] }, emptyBlocksPublish: true, queryProvider: () => null });
  assert.equal(emptyState.panels.find(p => p.nodeId === 'l2')!.status, 'empty');
  assert.equal(emptyState.publishable, false);

  const wrapped = view([{ id: 'box', type: 'card', props: { title: 'Box' }, children: [{ id: 'inner', type: 'total', liveReads: { value: '/bad' } }] }]);
  const wrappedRun = await dryRunDashboard(wrapped, catalog, { liveData: hostile as unknown as JsonValue, queryProvider: () => null });
  assert.equal(wrappedRun.panels.find(p => p.nodeId === 'box')!.status, 'invalid-result');
  assert.equal(wrappedRun.publishable, false);
});

test('dryRunDashboard treats an undefined live member as empty rather than invalid-result', async () => {
  const reading = view([{ id: 'b', type: 'total', liveReads: { value: '/v' } }]);
  const withUndefined = await dryRunDashboard(reading, catalog, { liveData: { v: undefined } as unknown as JsonValue, queryProvider: () => null });
  const withAbsent = await dryRunDashboard(reading, catalog, { liveData: {}, queryProvider: () => null });
  assert.equal(withUndefined.panels[0]!.status, 'empty');
  assert.equal(withUndefined.publishable, true);
  assert.deepEqual(withUndefined.panels, withAbsent.panels);

  const blocked = await dryRunDashboard(reading, catalog, { liveData: { v: undefined } as unknown as JsonValue, emptyBlocksPublish: true, queryProvider: () => null });
  assert.equal(blocked.panels[0]!.status, 'empty');
  assert.equal(blocked.publishable, false);

  const liveRepeat = view([{ id: 'l', type: 'list', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'r', type: 'row', itemReads: { value: '/n' } }] }]);
  const repeatUndefined = await dryRunDashboard(liveRepeat, catalog, { liveData: { rows: undefined } as unknown as JsonValue, queryProvider: () => null });
  assert.equal(repeatUndefined.panels[0]!.status, 'empty');
  assert.equal(repeatUndefined.publishable, true);
});

test('a dry run tells an empty, an unreadable and an unasked source apart', async () => {
  const dry = (children: unknown[], options: object) => dryRunDashboard(view(children), catalog, { queryProvider: async () => ({ total: 1 }), ...options } as never);
  const statusOf = async (children: unknown[], options: object = {}) => (await dry(children, options)).panels.at(-1)?.status;
  assert.equal(await statusOf([picker, revenue]), 'ok');
  assert.equal(await statusOf([picker, revenue], { maxQueries: 0 }), 'failed');
  assert.equal(await statusOf([picker, revenue], { maxQueries: Number.NaN, timeoutMs: -1 }), 'ok');
  assert.equal(await statusOf([picker, revenue], { queryProvider: async () => ({ total: () => 1 }) }), 'invalid-result');
  assert.equal((await dry([picker, revenue], { signal: AbortSignal.abort() })).aborted, true);
  const live = { id: 'live', type: 'total', props: { label: 'Now' }, liveReads: { value: '/a/b' } };
  assert.equal(await statusOf([live], { liveData: { a: { b: 5 } } }), 'ok');
  assert.equal(await statusOf([live], { liveData: { a: 5 } }), 'empty');
  assert.equal(await statusOf([live], { liveData: { a: { get b() { return 5; } } } }), 'invalid-result');
  assert.equal(await statusOf([live], { liveData: { a: new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('no'); } }) } }), 'invalid-result');
  const list = { id: 'list', type: 'list', repeat: { items: '/rows', key: '/id' }, children: [{ id: 'row', type: 'row', itemReads: { value: '/v' } }] };
  assert.equal(await statusOf([list], { liveData: { rows: [] } }), 'empty');
  assert.equal(await statusOf([list], { liveData: { get rows() { return []; } } }), 'invalid-result');
});

test('the last-row warning names a comparison and an empty state adds none', () => {
  const boards: LyraGenCatalog = { ...catalog, components: { ...catalog.components, board: { tag: 'div', properties: {}, children: true } } };
  const when = (op: string, value: JsonValue) => ({ source: 'state', pointer: '/region', op, value });
  const warned = (...children: unknown[]) => planDashboard(view([{ id: 'b', type: 'board', children }]), boards).warnings.filter(warning => warning.code === 'layout.last-row').map(warning => warning.message);
  const one = warned({ id: 'x', type: 'total', visible: when('in', ['eu', 'us']) });
  assert.equal(one.length, 1); assert.match(one[0]!, /when \/region in \["eu","us"\]/u);
  assert.match(warned({ id: 'x', type: 'total', visible: when('gt', 3) })[0]!, /when \/region gt 3/u);
});

test('parameters below an owned path are owned, and hostile or missing data is judged, not thrown', async () => {
  const nested = view([{ ...picker, bindings: { value: '/filter' } }, { ...revenue, dataQuery: { name: 'revenue', paramReads: { region: '/filter/region' } } }]);
  assert.deepEqual(planDashboard(nested, catalog).panels[1]!.sources.query!.params, [{ name: 'region', source: 'state', pointer: '/filter/region', owned: true }]);
  const live = view([{ id: 'v', type: 'total', props: { label: 'V' }, liveReads: { value: '/a/b' } }]);
  const status = async (liveData: unknown): Promise<string> => (await dryRunDashboard(live, catalog, { liveData: liveData as JsonValue, queryProvider: () => null })).panels[0]!.status;
  const throwing = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('no'); }, get() { throw new Error('no'); } });
  for (const [data, expected] of [[{ a: { b: 1 } }, 'ok'], [{ a: { b: () => 1 } }, 'invalid-result'], [{ a: throwing }, 'invalid-result'], [{ a: 5 }, 'empty'], [{}, 'empty']] as const) assert.equal(await status(data), expected);
  const repeated = view([{ id: 'l', type: 'list', dataQuery: { name: 'rows' }, repeat: { items: '/rows', key: '/id', max: 5 }, children: [{ id: 'r', type: 'row', itemReads: { value: '/v' } }] }]);
  const rows = async (value: unknown) => (await dryRunDashboard(repeated, catalog, { queryProvider: () => value as JsonValue })).panels[0]!.status;
  for (const [value, expected] of [[{ rows: [] }, 'empty'], [{ rows: 'x' }, 'empty'], [{ rows: [{ id: '1', v: 1 }] }, 'ok']] as const) assert.equal(await rows(value), expected);
  const fromLive = view([{ id: 'l', type: 'list', repeat: { from: 'live', items: '/rows', key: '/id', max: 5 }, children: [{ id: 'r', type: 'row', itemReads: { value: '/v' } }] }]);
  assert.equal((await dryRunDashboard(fromLive, catalog, { liveData: { rows: [{ id: '1', v: 1 }] }, queryProvider: () => null })).panels[0]!.status, 'ok');
  const run = await dryRunDashboard(base, catalog, { bindingState: 'not an object', queryProvider: () => ({ total: 1 }) });
  assert.equal(run.panels.length, 2);
});

test('lastRowWarnings recognizes complementary equals/notEquals and ordered numeric visibility predicates', () => {
  const boards: LyraGenCatalog = {
    ...catalog,
    components: {
      ...catalog.components,
      board: { tag: 'div', properties: {}, children: true },
      panel: { tag: 'section', properties: { label: { type: 'string' }, span: { anyOf: [{ type: 'integer' }, { type: 'string' }] } }, children: true },
    },
  };
  const when = (pointer: string, op: string, value: JsonValue) => ({ source: 'state', pointer, op, value });
  const panel = (id: string, span: number, visible?: object) => ({ id, type: 'panel', props: { label: id, span }, ...(visible ? { visible } : {}) });
  const warningsOf = (...children: unknown[]) => planDashboard(view([{ id: 'b', type: 'board', children }]), boards).warnings.filter(w => w.code === 'layout.last-row');

  // Complementary equals / notEquals on a 3-column board: 2 + 1 = 3 in every real state.
  assert.deepEqual(warningsOf(
    panel('p1', 2, when('/mode', 'equals', 'detail')),
    panel('p2', 2, when('/mode', 'notEquals', 'detail')),
    panel('p3', 1),
  ), []);

  // Complementary lt / gte and gt / lte bounds.
  assert.deepEqual(warningsOf(
    panel('low', 2, when('/score', 'lt', 50)),
    panel('high', 2, when('/score', 'gte', 50)),
    panel('side', 1),
  ), []);
  assert.deepEqual(warningsOf(
    panel('upper', 2, when('/score', 'gt', 50)),
    panel('lower', 2, when('/score', 'lte', 50)),
    panel('side', 1),
  ), []);

  // Disjoint 3-way partition: lt / equals / gt, plus strict lte / gte and equals / lte / gte.
  assert.deepEqual(warningsOf(
    panel('neg', 2, when('/delta', 'lt', 0)),
    panel('zero', 2, when('/delta', 'equals', 0)),
    panel('pos', 2, when('/delta', 'gt', 0)),
    panel('side', 1),
  ), []);
  // Comparisons that leave a gap have a state in which none of them holds.
  for (const [low, high] of [[['lt', 0], ['gt', 0]], [['lte', 5], ['gte', 6]], [['lte', 5], ['equals', 10]], [['equals', 3], ['gte', 5]]] as [string, number][][]) {
    const [warning, ...others] = warningsOf(panel('low', 2, when('/n', ...low!)), panel('high', 2, when('/n', ...high!)), panel('side', 1));
    assert.match(warning?.message ?? '', /fills 1 of 3 desktop columns when no condition on \/n holds/u, `${low} ${high}`);
    assert.deepEqual([warning?.nodeId, others], ['side', []]);
  }

  // Disjoint `in` sets and `in` vs `equals`.
  assert.deepEqual(warningsOf(
    panel('emea', 2, when('/region', 'in', ['eu', 'uk'])),
    panel('amer', 2, when('/region', 'in', ['us', 'ca'])),
    panel('side', 1),
  ), []);
  assert.deepEqual(warningsOf(
    panel('emea', 2, when('/region', 'in', ['eu', 'uk'])),
    panel('apac', 2, when('/region', 'equals', 'jp')),
    panel('side', 1),
  ), []);

  // Non-exclusive overlapping predicates MUST still warn when they can fail to fill a row.
  assert.equal(warningsOf(
    panel('p1', 2, when('/mode', 'equals', 'a')),
    panel('p2', 2, when('/mode', 'notEquals', 'b')),
    panel('p3', 1),
  ).length, 1);
  assert.equal(warningsOf(
    panel('p1', 2, when('/score', 'lt', 60)),
    panel('p2', 2, when('/score', 'gt', 40)),
    panel('p3', 1),
  ).length, 1);
  assert.equal(warningsOf(
    panel('p1', 2, when('/n', 'lte', 5)),
    panel('p2', 2, when('/n', 'gte', 5)),
    panel('p3', 1),
  ).length, 1);
  assert.equal(warningsOf(
    panel('p1', 2, when('/region', 'in', ['eu', 'us'])),
    panel('p2', 2, when('/region', 'equals', 'eu')),
    panel('p3', 1),
  ).length, 1);
  assert.equal(warningsOf(
    panel('p1', 2, when('/region', 'in', ['eu', 'us'])),
    panel('p2', 2, when('/region', 'in', ['us', 'jp'])),
    panel('p3', 1),
  ).length, 1);
});

test('a cancelled dry run starts no queued query and cannot approve a static dashboard', async () => {
  const controller = new AbortController();
  let calls = 0;
  const options = { signal: controller.signal, queryProvider: () => { calls++; return { total: 1 }; } };
  const pending = dryRunDashboard(base, catalog, options);
  controller.abort();
  const run = await pending;
  assert.equal(calls, 0);
  assert.equal(run.aborted, true);
  assert.equal(run.panels[1]?.status, 'failed');
  const staticRun = await dryRunDashboard(view([picker]), catalog, options);
  assert.deepEqual([staticRun.valid, staticRun.aborted, staticRun.publishable], [true, true, false]);
});
