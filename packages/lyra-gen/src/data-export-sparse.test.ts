/** Exports of data with holes in it: ids without a label, references to nothing, values that are no values. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { canExportNode, exportableNodes, exportPrintableHtml, exportViewData, type DataExportCell, type ExportableViewElement } from './data-export.js';
import type { LyraGenNode, LyraGenView } from './types.js';

const viewOf = (root: unknown): LyraGenView => ({ version: '1', catalog: { id: 'c', version: '1' }, surfaceId: 's', revision: 1, root }) as LyraGenView;
const rowsOf = (type: string, props: unknown): readonly (readonly DataExportCell[])[] | undefined => {
  const result = exportViewData(viewOf({ id: 'n', type, props }));
  assert.ok(result.ok);
  return result.value[0]?.rows;
};
const element = (root: unknown): ExportableViewElement => ({ exportDisplayedView: () => (root === undefined ? undefined : viewOf(root)) });

test('names fall back to ids, and an id nothing declares is exported as it is', () => {
  const cases: [string, unknown, unknown][] = [
    ['sankey', { nodes: [{ id: 'a', label: 'A' }], links: [{ source: 'a', target: 'gone', value: 1 }] }, [['A', 'gone', 1]]],
    ['graph', { nodes: [{ id: 1, label: 'One' }], edges: [{ source: 1, target: Number.NaN }] }, [['One', '', null]]],
    ['tracker', { categories: [{ id: 'up' }], items: [{ id: 'd1', label: 'Mon', categoryId: 'up' }, { id: 'd2', label: 'Tue', categoryId: 'gone' }] }, [['d1', 'Mon', 'up'], ['d2', 'Tue', 'gone']]],
    ['kanban', { columns: [{ id: 'todo' }], lanes: [{ id: 'fast' }], cards: [{ id: 1, label: 'A', column: 'todo', lane: 'fast' }, { id: 2, label: 'B', column: 'x', lane: 'y' }, { id: 3, label: 'C', column: 'todo' }] },
      [[1, 'A', 'todo', 'fast', null], [2, 'B', 'x', 'y', null], [3, 'C', 'todo', null, null]]],
    ['gantt', { resources: [{ id: 'r' }], tasks: [{ id: 't', title: 'T', resourceId: 'r' }, { id: 'u', title: 'U', resourceId: 'x' }, { id: 'v', title: 'V' }] },
      [['t', 'T', null, null, null, null, 'r'], ['u', 'U', null, null, null, null, 'x'], ['v', 'V', null, null, null, null, null]]],
    ['time-strip', { kinds: [{ kind: 'busy' }], segments: [{ start: 0, end: 1, kind: 'busy' }, { start: 1, end: 2, kind: 'free', shortLabel: 'F' }] }, [[0, 1, 'busy', null], [1, 2, 'free', 'F']]],
    ['funnel', { stages: [{ label: 'In', value: 3 }, { label: 'Out', value: 1 }], comparison: [{ value: 2 }] }, [['In', 3, 2], ['Out', 1, null]]],
    ['heatmap', { data: 'none' }, undefined],
  ];
  for (const [type, props, rows] of cases) assert.deepEqual(rowsOf(type, props), rows, type);
  for (const [type, key] of [['pivot-table', 'fields'], ['data-view', 'columns']] as const) {
    const result = exportViewData(viewOf({ id: 'n', type, props: { [key]: [{ id: 'a' }, { id: 'b', label: 'B' }], data: [{ a: 1, b: 2 }], rows: [{ a: 1, b: 2 }] } }));
    assert.deepEqual(result.ok && result.value[0]?.columns, ['a', 'B'], type);
  }
});

test('nesting beyond the bounds is cut in a tree and refused in a view', () => {
  const nested = (depth: number): object => ({ id: `d${depth}`, label: `D${depth}`, ...(depth < 9 ? { children: [nested(depth + 1)] } : {}) });
  assert.equal(rowsOf('tree', { data: [nested(0)] })?.length, 5);
  const deep = (depth: number): LyraGenNode => ({ id: `n${depth}`, type: 'stack', children: depth ? [deep(depth - 1)] : [{ id: 'leaf', type: 'stat', props: { label: 'L', value: 1 } }] });
  const refused = exportViewData(viewOf(deep(200)));
  assert.equal(refused.diagnostics[0]?.code, 'export.limit');
  assert.deepEqual(exportableNodes(viewOf(deep(200))), []);
});

test('a table without a usable title is saved under its role', () => {
  assert.deepEqual(exportableNodes(viewOf({ id: 'n', type: 'stat', props: { label: '***', value: 1 } })).map(node => node.suggestedFilename), ['stat.csv']);
});

test('print shows controls, titles and lists as text, and leaves out what is empty', async () => {
  const printed = await exportPrintableHtml(element({ id: 'root', type: 'stack', children: [
    { id: 'h', type: 'heading' }, { id: 'empty', type: 'stack' }, { id: 'none', type: 'checkbox-group' },
    { id: 'c', type: 'checkbox', props: { accessibleLabel: 'Agree', checked: true } },
    { id: 's', type: 'select', props: { value: ['a', 'b'] } }, { id: 'i', type: 'input', props: { label: 'Name' } }, { id: 'v', type: 'input', props: {} },
    { id: 'p', type: 'text', text: 'Alone' }, { id: 'q', type: 'panel', props: { heading: 'Titled <1>' } }, { id: 'n', type: 'number-input', props: { label: 'Size', value: 1234.5 } },
    { id: 'k', type: 'number-input', props: { label: 'Cost', value: 5, format: { kind: 'currency', currency: 'not one' } } },
  ] }), { locale: 'de', direction: 'ltr' });
  assert.ok(printed.ok);
  const text = printed.value.replace(/<style>.*?<\/style>/su, '');
  for (const shown of ['Agree', '✓', 'a, b', 'Name', 'Alone', 'Titled &lt;1&gt;', '1.234,5', 'Cost', ' dir="ltr"']) assert.ok(text.includes(shown), shown);
  assert.doesNotMatch(text, /<h2|data-gen-id="(?:h|empty|v)"/u);
});

test('print refuses a view that is missing or too deep, and a renderer that fails', async () => {
  const deep = (depth: number): LyraGenNode => ({ id: `n${depth}`, type: 'stack', children: depth ? [deep(depth - 1)] : [] });
  const snapshot = { template: {} } as never;
  const cases: [Parameters<typeof exportPrintableHtml>, string][] = [
    [[element(undefined)], 'print.empty'], [[element(deep(200))], 'export.limit'],
    [[snapshot, { render: () => { throw new Error('ssr'); } }], 'print.render'], [[snapshot, { render: () => 7 as never }], 'print.render'],
  ];
  for (const [args, code] of cases) assert.equal((await exportPrintableHtml(...args)).diagnostics[0]?.code, code);
});

test('exportViewData enforces maxCells on zero-column tables, stops early on huge trees, and handles hostile inputs without throwing', async () => {
  // Zero-column table still charges at least 1 cell per row.
  const emptyCols = exportViewData(
    viewOf({ id: 't', type: 'table', props: { columns: [], rows: Array.from({ length: 100 }, () => ({})) } }),
    undefined,
    { maxCells: 10 },
  );
  assert.equal(emptyCols.ok, false);
  assert.equal(emptyCols.diagnostics[0]?.code, 'export.limit');

  // Huge multi-level tree halts before materializing all rows.
  let visitedChildren = 0;
  const leaves = Array.from({ length: 50 }, (_, index) => ({ id: `l${index}`, label: `L${index}` }));
  const branches = Array.from({ length: 50 }, (_, index) => new Proxy({ id: `b${index}`, label: `B${index}`, children: leaves }, {
    getOwnPropertyDescriptor(target, key) { if (key === 'children') visitedChildren++; return Reflect.getOwnPropertyDescriptor(target, key); },
  }));
  const roots = Array.from({ length: 50 }, (_, index) => ({ id: `r${index}`, label: `R${index}`, children: branches }));
  const hugeTree = exportViewData(viewOf({ id: 'tr', type: 'tree', props: { data: roots } }), undefined, { maxCells: 30 });
  assert.equal(hugeTree.ok, false);
  assert.equal(hugeTree.diagnostics[0]?.code, 'export.limit');
  assert.ok(visitedChildren < 50, `read ${visitedChildren} of 2500 branches`);

  // Revoked Proxy, null, and throwing element snapshot return structured failure rather than throwing TypeError.
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(canExportNode(revoked.proxy as never), false);
  for (const hostile of [
    null,
    undefined,
    42,
    revoked.proxy,
    { root: null },
    viewOf({ id: 'r', type: 'stack', children: [null as never] }),
    viewOf({ id: 't', type: 'table', props: { columns: [{ key: 'c0', label: 'A' }], rows: [revoked.proxy as never] } }),
    { exportDisplayedView() { throw new Error('boom'); } },
  ]) {
    const result = exportViewData(hostile as never);
    assert.equal(result.ok, false);
    assert.equal(result.diagnostics[0]?.code, 'export.invalid');
  }
  const printRevoked = await exportPrintableHtml(revoked.proxy as never);
  assert.equal(printRevoked.ok, false);
  assert.equal(printRevoked.diagnostics[0]?.code, 'print.render');
  const printThrow = await exportPrintableHtml({ exportDisplayedView() { throw new Error('boom'); } });
  assert.equal(printThrow.ok, false);
  assert.equal(printThrow.diagnostics[0]?.code, 'print.render');

  // Non-string bindings entries are skipped safely.
  const nonStringBinding = exportViewData(
    viewOf({ id: 's', type: 'stat', props: { label: 'N', value: '1' }, bindings: { value: 42 as never } }),
    { values: { v: '2' }, owners: {}, defaults: {} } as never,
  );
  assert.equal(nonStringBinding.ok, true);
  if (nonStringBinding.ok) assert.equal(nonStringBinding.value[0]?.rows[0]?.[1], '1');

  // Getters on props and map choropleth.values are never invoked, and __proto__ keys are ignored safely.
  let getterCalls = 0;
  const hostileProps = Object.defineProperty({ label: 'Map', choropleth: { values: Object.defineProperty({ FR: 5 }, 'BAD', { enumerable: true, get() { getterCalls++; return 9; } }) } }, 'secret', { enumerable: true, get() { getterCalls++; return 'x'; } });
  const mapResult = exportViewData(viewOf({ id: 'm', type: 'map', props: hostileProps }));
  assert.equal(mapResult.ok, true);
  assert.equal(getterCalls, 0);
  if (mapResult.ok) assert.deepEqual(mapResult.value[0]?.rows, [['region', 'FR', null, null, null, 5]]);

  const protoBindings = JSON.parse('{"__proto__":"/x","value":"/v"}');
  const protoResult = exportViewData(
    viewOf({ id: 's', type: 'stat', props: { label: 'N', value: '1' }, reads: protoBindings }),
    { values: { v: '2', x: 'polluted' }, owners: {}, defaults: {} } as never,
  );
  assert.equal(protoResult.ok, true);
  if (protoResult.ok) assert.equal(protoResult.value[0]?.rows[0]?.[1], '2');
});
