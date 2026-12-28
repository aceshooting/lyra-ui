import assert from 'node:assert/strict';
import test from 'node:test';
import { answerBlocksCatalog, catalogPresets, dashboardCatalog, initialCatalog, mapCatalog } from './catalog.js';
import { canExportNode, exportPrintableHtml, exportableNodes, exportableRoles, exportViewData, neutralizeCsvFormula, toCsv } from './data-export.js';
import { createSurfaceState, validateView } from './runtime.js';
import type { LyraGenComponent, LyraGenNode, LyraGenView } from './types.js';

const catalog = dashboardCatalog();
const view = (...children: LyraGenNode[]): LyraGenView => {
  const checked = validateView({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'export', revision: 1, root: { id: 'root', type: 'stack', children } }, catalog);
  assert.ok(checked.ok, JSON.stringify(checked.diagnostics));
  return (checked as { value: LyraGenView }).value;
};
const ok = <T>(result: { ok: boolean; value?: T }): T => { assert.equal(result.ok, true); return (result as { value: T }).value; };

test('tables, charts and grids export their typed rows in document order', () => {
  const tables = ok(exportViewData(view(
    { id: 't', type: 'table', props: { caption: 'People', columns: [{ key: 'c0', label: 'Name' }, { key: 'c1', label: 'Age' }], rows: [{ c0: 'Ada', c1: 36 }, { c0: 'Bob', c1: null }] } },
    { id: 'c', type: 'series-chart', props: { label: 'Sales', labels: ['Q1', 'Q2'], datasets: [{ label: 'EU', data: [1, null] }, { label: 'US', data: [3, 4] }] } },
    { id: 'g', type: 'data-grid', props: { label: 'Grid', columns: [{ field: 'c1', label: 'B' }, { field: 'c0', label: 'A' }], data: [{ c0: 'x', c1: true }] } },
  )));
  assert.deepEqual(tables.map(table => table.nodeId), ['t', 'c', 'g']);
  assert.deepEqual(tables[0], { nodeId: 't', role: 'table', title: 'People', columns: ['Name', 'Age'], rows: [['Ada', 36], ['Bob', null]] });
  assert.deepEqual(tables[1]!.columns, ['Label', 'EU', 'US']);
  assert.deepEqual(tables[1]!.rows, [['Q1', 1, 3], ['Q2', null, 4]]);
  assert.deepEqual(tables[2]!.rows, [[true, 'x']]);
});

test('heatmap, funnel, stat, gauge, sparkline, treemap, sankey and word-cloud export', () => {
  const tables = ok(exportViewData(view(
    { id: 'h', type: 'heatmap', props: { label: 'Heat', data: { kind: 'matrix', rowLabels: ['r1'], colLabels: ['a', 'b'], values: [[1, 2]] } } },
    { id: 'f', type: 'funnel', props: { label: 'Funnel', stages: [{ label: 'Visit', value: 10 }], comparison: [{ label: 'Visit', value: 8 }], comparisonLabel: 'Last' } },
    { id: 's', type: 'stat', props: { label: 'Open', value: '12', deltaPercent: 3 } },
    { id: 'ga', type: 'gauge', props: { label: 'Load', value: 5, min: 0, max: 10 } },
    { id: 'sp', type: 'sparkline', props: { label: 'Trend', values: [1, 2] } },
    { id: 'tm', type: 'treemap', props: { label: 'Tree', nodes: [{ id: 'a', label: 'A', children: [{ id: 'b', label: 'B', value: 2 }] }] } },
    { id: 'sk', type: 'sankey', props: { label: 'Flow', nodes: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }], links: [{ source: 'a', target: 'b', value: 4 }] } },
    { id: 'wc', type: 'word-cloud', props: { words: [{ text: 'hi', weight: 2 }] } },
  )));
  const byId = Object.fromEntries(tables.map(table => [table.nodeId, table]));
  assert.deepEqual(byId['h']!.rows, [['r1', 1, 2]]);
  assert.deepEqual(byId['h']!.columns, ['', 'a', 'b']);
  assert.deepEqual(byId['f']!.columns, ['Stage', 'Value', 'Last']);
  assert.deepEqual(byId['f']!.rows, [['Visit', 10, 8]]);
  assert.deepEqual(byId['s']!.rows, [['Open', '12', null, null, 3]]);
  assert.deepEqual(byId['ga']!.rows, [['Load', 5, 0, 10]]);
  assert.deepEqual(byId['sp']!.rows, [[0, 1], [1, 2]]);
  assert.deepEqual(byId['tm']!.rows, [['a', 'A', null, null], ['b', 'B', 2, 'a']]);
  assert.deepEqual(byId['sk']!.rows, [['Alpha', 'Beta', 4]]);
  assert.deepEqual(byId['wc']!.rows, [['hi', 2, null]]);
});

test('bindings resolve from surface state and headings can be translated', () => {
  const v = view({ id: 'in', type: 'input', props: { label: 'Load' }, bindings: { value: '/load' } }, { id: 'g', type: 'gauge', props: { label: 'Load', value: 1 }, reads: { value: '/load' } });
  const state = { ...createSurfaceState(v), values: { load: 9 } };
  const tables = ok(exportViewData(v, state, { headings: { value: 'Valeur' } }));
  assert.deepEqual(tables[0]!.rows[0]![1], 9);
  assert.equal(tables[0]!.columns[1], 'Valeur');
  assert.equal(ok(exportViewData(v))[0]!.rows[0]![1], 1);
});

test('export is bounded', () => {
  const v = view({ id: 'a', type: 'sparkline', props: { label: 'A', values: [1, 2, 3] } }, { id: 'b', type: 'sparkline', props: { label: 'B', values: [1] } });
  assert.equal(exportViewData(v, undefined, { maxTables: 1 }).ok, false);
  const cells = exportViewData(v, undefined, { maxCells: 5 });
  assert.equal(cells.ok, false);
  assert.equal(cells.diagnostics[0]!.code, 'export.limit');
});

test('CSV follows RFC 4180 and neutralizes formulas', () => {
  const csv = ok(toCsv({ columns: ['a', 'b,c'], rows: [['say "hi"', 1.5], ['=SUM(A1)', null], ['+1', '-2'], ['@x', '\tcmd'], ['\rcr', 'line\nbreak'], [true, -3]] }));
  assert.equal(csv, 'a,"b,c"\r\n"say ""hi""",1.5\r\n\'=SUM(A1),\r\n\'+1,\'-2\r\n\'@x,\'\tcmd\r\n"\'\rcr","line\nbreak"\r\ntrue,-3\r\n');
  assert.equal(ok(toCsv({ columns: ['=h'], rows: [] })), '\'=h\r\n');
});

test('CSV supports a byte order mark, a locale, a delimiter and a size bound', () => {
  assert.ok(ok(toCsv({ columns: ['n'], rows: [] }, { bom: true })).startsWith('﻿n'));
  assert.equal(ok(toCsv({ columns: ['n'], rows: [[1234.5]] }, { locale: 'de' })), 'n\r\n"1234,5"\r\n');
  assert.equal(ok(toCsv({ columns: ['n'], rows: [[1234.5]] }, { locale: 'de', delimiter: ';' })), 'n\r\n1234,5\r\n');
  assert.equal(ok(toCsv({ columns: ['n', 'm'], rows: [['a;b', 'c']] }, { delimiter: ';' })), 'n;m\r\n"a;b";c\r\n');
  assert.equal(toCsv({ columns: ['n'], rows: [] }, { delimiter: '"' }).ok, false);
  assert.equal(toCsv({ columns: ['n'], rows: [] }, { locale: 'not a locale!' }).ok, false);
  const limited = toCsv({ columns: ['n'], rows: [['x'.repeat(100)]] }, { maxLength: 50 });
  assert.equal(limited.ok, false);
  assert.equal(limited.diagnostics[0]!.code, 'csv.limit');
});

test('printable HTML is inert: no scripts, handlers, links or external URLs', async () => {
  const markup = '<section data-lyra-gen-snapshot="x" data-surface-id="s" lang="en" onclick="alert(1)"><script>alert(1)</script><style>@import url(https://evil.test/a.css)</style>' +
    '<a href="https://evil.test/">link</a><img src="https://evil.test/p.png"><iframe src="https://evil.test"></iframe><svg><script>x</script></svg>' +
    '<div data-gen-id="a" onmouseover="x()" style="background:url(https://evil.test)"><h2>T &amp; U &lt;b&gt;</h2><button type="button" disabled formaction="https://evil.test">Go</button></div>' +
    '<!--?lit$1$--><table data-gen-id="t"><caption>C</caption><tbody><tr><td>1 < 2</td></tr></tbody></table><template data-lyra-gen-state="{&quot;u&quot;:&quot;https://x.test&quot;}"></template></section>';
  const html = ok(await exportPrintableHtml(markup, { title: 'Board <1>', locale: 'ar', direction: 'rtl' }));
  assert.doesNotMatch(html, /<script|<iframe|<img|<a[ >]|<svg|<template|\son[a-z]+=|href=|src=|formaction|https?:\/\/|url\(|@import|javascript:|<!--/iu);
  assert.match(html, /<html lang="ar" dir="rtl">/u);
  assert.match(html, /<title>Board &lt;1&gt;<\/title>/u);
  assert.match(html, /<h2>T &amp; U &lt;b&gt;<\/h2>/u);
  assert.match(html, /<td>1 &lt; 2<\/td>/u);
  assert.match(html, /@page/u);
  assert.match(html, /<button type="button" disabled>Go<\/button>/u);
});

test('printable HTML renders a snapshot through the host renderer and rejects bad context', async () => {
  const snapshot = { profile: 'lyra-gen-static-v1', template: {}, serialized: '' } as never;
  assert.equal((await exportPrintableHtml(snapshot)).ok, false);
  const rendered = ok(await exportPrintableHtml(snapshot, { render: () => '<p>Hi</p>' }));
  assert.match(rendered, /<body><p>Hi<\/p><\/body>/u);
  assert.equal((await exportPrintableHtml('<p>x</p>', { locale: 'not a locale!' })).ok, false);
  assert.equal((await exportPrintableHtml('<p>x</p>', { maxBytes: 10 })).ok, false);
});

test('printable HTML escapes entity-like raw text, keeps content after self-closing dropped tags, and localizes view numbers', async () => {
  const selfClosing = ok(await exportPrintableHtml('<p>Before</p><svg/><embed src="https://evil.test"><p>After</p>', { title: 'R&D &copy; <1>' }));
  assert.match(selfClosing, /<title>R&amp;D &amp;copy; &lt;1&gt;<\/title>/u);
  assert.match(selfClosing, /<body><p>Before<\/p><p>After<\/p><\/body>/u);
  const live = wrap(
    { id: 'h', type: 'heading', text: 'AT&T &lt;script&gt;' } as LyraGenNode,
    sample('bar-list', { label: 'Metrics &copy;', items: [{ label: 'Revenue', value: 1234.5 }] }),
  );
  const printed = ok(await exportPrintableHtml(fakeElement(live), { locale: 'de-DE', title: 'Report' }));
  assert.match(printed, /AT&amp;T &amp;lt;script&amp;gt;/u);
  assert.match(printed, /Metrics &amp;copy;/u);
  assert.match(printed, /<td>1\.234,5<\/td>/u);
});

test('a view state source exports its accepted view with its current state, and an empty source fails', () => {
  const grid = view({ id: 'q', type: 'input', props: { label: 'Query', value: 'a' }, bindings: { value: '/q' } }, { id: 'g', type: 'data-grid', props: { label: 'Grid', columns: [{ field: 'c0', label: 'A' }], data: [{ c0: 'x' }] }, reads: { searchTerm: '/q' } });
  const state = createSurfaceState(grid, { q: 'edited' });
  assert.deepEqual(exportViewData({ acceptedView: grid, surfaceState: state }), exportViewData(grid, state));
  assert.deepEqual(exportViewData({ acceptedView: grid, surfaceState: state }, { maxTables: 0 }), exportViewData(grid, state, { maxTables: 0 }));
  const empty = exportViewData({ acceptedView: undefined, surfaceState: undefined });
  assert.equal(empty.ok, false);
  assert.equal(empty.diagnostics[0]!.code, 'export.state');
});

test('formatted data-grid columns export their raw numbers', () => {
  const tables = ok(exportViewData(view({ id: 'g', type: 'data-grid', props: { label: 'Prices', columns: [{ field: 'c0', label: 'Country', width: 200 }, { field: 'c1', label: 'Price', format: { kind: 'number', style: 'currency', currency: 'EUR' } }], data: [{ c0: 'France', c1: 1234.5 }] } })));
  assert.deepEqual(tables[0]!.rows, [['France', 1234.5]]);
});

const sample = (type: string, props: Record<string, unknown>, children?: LyraGenNode[]): LyraGenNode => ({ id: `n-${type}`, type, props, ...(children ? { children } : {}) } as LyraGenNode);
const exportOne = (node: LyraGenNode, headings = {}): { columns: readonly string[]; rows: readonly (readonly unknown[])[] } => {
  const result = exportViewData({ version: '1', catalog: { id: 'x', version: '1' }, surfaceId: 's', revision: 1, root: node } as LyraGenView, undefined, { headings });
  const tables = ok(result);
  assert.equal(tables.length, 1, node.type);
  return { columns: tables[0]!.columns, rows: tables[0]!.rows };
};

test('ranking, distribution and relationship roles export raw numbers with the shared headings', () => {
  assert.deepEqual(exportOne(sample('bar-list', { items: [{ label: 'A', value: 12.5 }, { label: 'B', value: 3 }] })), { columns: ['Label', 'Value'], rows: [['A', 12.5], ['B', 3]] });
  assert.deepEqual(exportOne(sample('scatter-chart', { datasets: [{ label: 'S', points: [{ x: 1, y: 2 }] }] })).rows, [['S', 1, 2]]);
  assert.deepEqual(exportOne(sample('bubble-chart', { datasets: [{ label: 'S', points: [{ x: 1, y: 2, r: 3, label: 'P' }] }] })).columns, ['Group', 'Label', 'X', 'Y', 'Radius']);
  assert.deepEqual(exportOne(sample('radar-chart', { labels: ['a'], datasets: [{ label: 'D', data: [4] }] })), { columns: ['Label', 'D'], rows: [['a', 4]] });
  assert.deepEqual(exportOne(sample('box-plot', { labels: ['a'], datasets: [{ label: 'D', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }] })).rows, [['a', 'D', 1, 2, 3, 4, 5]]);
  assert.deepEqual(exportOne(sample('histogram', { values: [5, 6] })).rows, [[0, 5], [1, 6]]);
  assert.deepEqual(exportOne(sample('category-bar', { values: [1, 2], variants: ['brand', 'danger'] })).rows, [[0, 1, 'brand'], [1, 2, 'danger']]);
  assert.deepEqual(exportOne(sample('radial-bar', { segments: [{ label: 'L', value: 3, max: 10 }] })).rows, [['L', 3, 10]]);
  assert.deepEqual(exportOne(sample('chord', { entities: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], matrix: [[0, 1], [2, 0]] })), { columns: ['', 'A', 'B'], rows: [['A', 0, 1], ['B', 2, 0]] });
  assert.deepEqual(exportOne(sample('tracker', { categories: [{ id: 'ok', color: 'var(--lr-color-success)', label: 'Up' }], items: [{ id: 'i1', categoryId: 'ok', label: 'Mon' }] })).rows, [['i1', 'Mon', 'Up']]);
  assert.deepEqual(exportOne(sample('comparison', { columns: ['X', 'Y'], rows: [{ label: 'r', values: [1, 'two'] }] })), { columns: ['Label', 'X', 'Y'], rows: [['r', 1, 'two']] });
  assert.deepEqual(exportOne(sample('kpi-row', { items: [{ label: 'K', value: 5, deltaPercent: 2 }] })).rows, [['K', 5, null, 2]]);
  assert.deepEqual(exportOne(sample('tile-map', { valueLabel: 'Cases', regions: [{ code: 'FR', value: 9, label: 'France' }] })), { columns: ['Id', 'Label', 'Cases'], rows: [['FR', 'France', 9]] });
  assert.deepEqual(exportOne(sample('graph', { nodes: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }], edges: [{ source: 'a', target: 'b', label: 'knows' }] })).rows, [['Alpha', 'Beta', 'knows']]);
  assert.deepEqual(exportOne(sample('mind-map', { topics: [{ id: 'r', label: 'Root', children: [{ id: 'c', label: 'Child' }] }] })).rows, [['r', 'Root', null], ['c', 'Child', 'r']]);
  assert.deepEqual(exportOne(sample('test-results', { suites: [{ id: 's', name: 'Suite', tests: [{ id: 't', name: 'works', status: 'passed', durationMs: 4 }] }] })).rows, [['Suite', 'works', 'passed', 4, null]]);
  assert.deepEqual(exportOne(sample('span-waterfall', { spans: [{ id: 'a', name: 'GET', startMs: 0, endMs: 5 }] })).rows, [['a', 'GET', null, null, 0, 5, null, null]]);
  assert.deepEqual(exportOne(sample('timeline', { label: 'T' }, [{ id: 'e', type: 'timeline-item', props: { timestamp: '2026-01-01T00:00:00Z', variant: 'danger' }, text: 'Down' } as LyraGenNode])).rows, [['2026-01-01T00:00:00Z', 'Down', 'danger']]);
  assert.deepEqual(exportOne(sample('map', { label: 'M', markers: [{ id: 'm', label: 'Pin', lngLat: [2, 48] }], choropleth: { values: { FR: 7 } } })).rows, [['marker', 'm', 'Pin', 2, 48, null], ['region', 'FR', null, null, null, 7]]);
  assert.equal(exportOne(sample('calendar', { events: [{ id: 'e', title: 'Meet', start: '2026-01-01', end: '2026-01-02' }] })).rows[0]![1], 'Meet');
  assert.deepEqual(exportOne(sample('pivot-table', { fields: [{ id: 'region', label: 'Region' }, { id: 'amount', label: 'Amount' }], data: [{ region: 'EU', amount: 42 }] })), { columns: ['Region', 'Amount'], rows: [['EU', 42]] });
  assert.deepEqual(exportOne(sample('data-view', { columns: [{ id: 'k', label: 'Key' }, { id: 'v', label: 'Val' }], rows: [{ k: 'A', v: 9 }] })), { columns: ['Key', 'Val'], rows: [['A', 9]] });
  assert.deepEqual(exportOne(sample('kanban', { columns: [{ id: 'todo', label: 'To do' }], lanes: [{ id: 'core', label: 'Core' }], cards: [{ id: 'c1', column: 'todo', lane: 'core', label: 'Ship', description: 'Now' }] })).rows, [['c1', 'Ship', 'To do', 'Core', 'Now']]);
  assert.deepEqual(exportOne(sample('gantt', { resources: [{ id: 'r1', name: 'Ops' }], tasks: [{ id: 't1', title: 'Build', start: '2026-05-01', end: '2026-05-05', progress: 0.5, resourceId: 'r1' }] })).rows, [['t1', 'Build', null, '2026-05-01', '2026-05-05', 0.5, 'Ops']]);
  assert.deepEqual(exportOne(sample('scheduler', { events: [{ id: 'e1', date: '2026-05-04T09:00:00Z', end: '2026-05-04T10:00:00Z', title: 'Sync' }] })).rows, [['e1', 'Sync', '2026-05-04T09:00:00Z', '2026-05-04T10:00:00Z']]);
  assert.deepEqual(exportOne(sample('time-strip', { kinds: [{ kind: 'run', label: 'Running' }], segments: [{ start: 0, end: 10, kind: 'run', shortLabel: 'Run' }] })).rows, [[0, 10, 'Running', 'Run']]);
  assert.deepEqual(exportOne(sample('waterfall-chart', { steps: [{ id: 's1', label: 'Open', value: 100, kind: 'total', note: 'Start' }] })).rows, [['s1', 'Open', 100, 'total', 'Start']]);
  assert.deepEqual(exportOne(sample('flame-graph', { data: { id: 'r', name: 'root', value: 100, category: 'cpu', children: [{ id: 'c', name: 'child', value: 40 }] } })).rows, [['r', 'root', 100, null, 'cpu'], ['c', 'child', 40, 'r', null]]);
  assert.deepEqual(exportOne(sample('log-viewer', { entries: [{ timestamp: '2026-11-24T09:00:00Z', level: 'warn', source: 'api', message: 'Slow query' }] })).rows, [['2026-11-24T09:00:00Z', 'warn', 'api', 'Slow query']]);
  assert.deepEqual(exportOne(sample('comment-thread', { comments: [{ id: 'c1', parentId: null, author: 'Ada', timestamp: '2026-11-24T10:00:00Z', body: 'Looks good' }] })).rows, [['c1', null, 'Ada', '2026-11-24T10:00:00Z', 'Looks good']]);
  assert.equal(exportOne(sample('bar-list', { items: [{ label: 'A', value: 1 }] }), { label: 'Nom', value: 'Valeur' }).columns[0], 'Nom');
});

test('canExportNode reports whether a node yields at least one row', () => {
  assert.equal(canExportNode(sample('bar-list', { items: [{ label: 'A', value: 1 }] })), true);
  assert.equal(canExportNode(sample('bar-list', { items: [] })), false);
  assert.equal(canExportNode(sample('text', { text: 'x' })), false);
  assert.equal(exportableRoles.has('bar-list'), true);
  assert.equal(exportableRoles.has('text'), false);
});

// A catalog role whose props hold collections must either export or be listed here with its reason,
// so a new tabular role cannot be forgotten.
const notTabular: Readonly<Record<string, string>> = {
  stepper: 'workflow navigation state', steps: 'procedural prose', 'filter-bar': 'filter controls', segmented: 'control options', 'toggle-group': 'control value',
  'checkbox-group': 'control value', geojson: 'geometry, not rows', 'entity-card': 'single entity description', 'source-list': 'children carry citations',
  'avatar-group': 'presentation grouping', slider: 'scale marks, not data', 'json-viewer': 'arbitrary document, not rows',
  'time-range': 'range control; format is display options', 'period-picker': 'control options', 'description-list': 'term and description prose',
  'openapi-viewer': 'OpenAPI specification document, not tabular rows',
  'tree-select': 'control options and values', 'search-query-input': 'search query facets and control value',
  'key-value-input': 'editable key-value control entries', 'transfer-list': 'shuttle control options and value',
};
const hasCollection = (schema: unknown): boolean => {
  if (!schema || typeof schema !== 'object') return false;
  const s = schema as { type?: string; anyOf?: unknown[] };
  return s.type === 'array' || s.type === 'object' || (s.anyOf ?? []).some(hasCollection);
};

test('every catalog role with collection props exports or is explicitly not tabular', () => {
  const catalogs = [initialCatalog, answerBlocksCatalog(), dashboardCatalog(answerBlocksCatalog()), mapCatalog(dashboardCatalog(answerBlocksCatalog()), { mapStyle: 'https://example.test/style.json' }), ...Object.values(catalogPresets)];
  const roles = new Map<string, LyraGenComponent>();
  for (const base of catalogs) for (const [name, component] of Object.entries(base.components)) roles.set(name, component);
  const missing = [...roles].filter(([name, component]) => Object.values(component.properties ?? {}).some(hasCollection) && !exportableRoles.has(name) && !(name in notTabular)).map(([name]) => name);
  assert.deepEqual(missing, []);
  for (const name of Object.keys(notTabular)) assert.equal(exportableRoles.has(name), false, name);
  for (const name of exportableRoles) assert.ok(roles.has(name), `${name} is not a catalog role`);
});

test('every exportable role has a builder', () => {
  for (const role of exportableRoles) {
    const result = exportViewData({ version: '1', catalog: { id: 'x', version: '1' }, surfaceId: 's', revision: 1, root: { id: 'n', type: role, props: role === 'heatmap' ? { data: {} } : {} } } as LyraGenView);
    assert.equal(ok(result).length, 1, role);
  }
});

const fakeElement = (view: LyraGenView) => ({ exportDisplayedView: () => view });
const wrap = (...children: LyraGenNode[]): LyraGenView => ({ version: '1', catalog: { id: 'x', version: '1' }, surfaceId: 's', revision: 1, root: { id: 'root', type: 'stack', children } } as LyraGenView);

test('exportableNodes lists exporting nodes with labels and unique file names, for a view or an element', () => {
  const v = wrap(
    sample('bar-list', { label: 'Top pages', items: [{ label: 'A', value: 1 }] }),
    { ...sample('bar-list', { label: 'Top pages', items: [{ label: 'B', value: 2 }] }), id: 'second' },
    { ...sample('bar-list', { label: 'Empty', items: [] }), id: 'empty' },
    { id: 'txt', type: 'text', text: 'hi' } as LyraGenNode,
  );
  const expected = [
    { nodeId: 'n-bar-list', role: 'bar-list', label: 'Top pages', suggestedFilename: 'top-pages.csv' },
    { nodeId: 'second', role: 'bar-list', label: 'Top pages', suggestedFilename: 'top-pages-2.csv' },
  ];
  assert.deepEqual(exportableNodes(v), expected);
  assert.deepEqual(exportableNodes(fakeElement(v)), expected);
  assert.deepEqual(exportableNodes(fakeElement({ ...v, root: { id: 'r', type: 'stack' } } as LyraGenView)), []);
});

test('an element source reports the displayed snapshot and layers headings under options.headings', () => {
  const v = wrap(sample('bar-list', { items: [{ label: 'A', value: 1 }] }));
  const element = { exportDisplayedView: () => v, exportHeadings: () => ({ label: 'Libellé', value: 'Valeur' }) as never };
  assert.deepEqual(ok(exportViewData(element))[0]!.columns, ['Libellé', 'Valeur']);
  assert.deepEqual(ok(exportViewData(element, undefined, { headings: { value: 'Total' } }))[0]!.columns, ['Libellé', 'Total']);
  assert.deepEqual(ok(exportViewData({ exportDisplayedView: () => undefined })), []);
});

test('formatted columns put the currency or unit in the header and keep raw numbers', () => {
  const columns = [{ key: 'c0', label: 'Name' }, { key: 'c1', label: 'Price', format: { kind: 'number', style: 'currency', currency: 'EUR' } }, { key: 'c2', label: 'Mass', format: { kind: 'number', style: 'unit', unit: 'kilogram' } }, { key: 'c3', label: 'Share', format: { kind: 'number', style: 'percent' } }];
  const table = exportOne(sample('table', { columns, rows: [{ c0: 'x', c1: 1234.5, c2: 2, c3: 0.25 }] }));
  assert.deepEqual(table.columns, ['Name', 'Price (EUR)', 'Mass (kilogram)', 'Share']);
  assert.deepEqual(table.rows, [['x', 1234.5, 2, 0.25]]);
});

test('per-row currency columns export each row\'s effective code beside the raw amount', () => {
  const net = (format: Record<string, unknown>, extra: Record<string, unknown>[] = []) => [{ key: 'c0', label: 'Net', format: { kind: 'number', style: 'currency', ...format } }, ...extra];
  const rows = [{ c0: 8, c1: 'USD' }, { c0: 9, c1: 'GBP' }, { c0: 10 }, { c0: 11, c1: 'usd' }];
  // A valid row code wins over the fallback; a missing or invalid one takes the fallback, as on screen.
  const fallback = exportOne(sample('table', { columns: net({ currency: 'eur', currencyKey: 'c1' }), rows }));
  assert.deepEqual(fallback.columns, ['Net', 'Net (Unit)']);
  assert.deepEqual(fallback.rows, [[8, 'USD'], [9, 'GBP'], [10, 'EUR'], [11, 'EUR']]);
  assert.equal(ok(toCsv(fallback as Parameters<typeof toCsv>[0])), 'Net,Net (Unit)\r\n8,USD\r\n9,GBP\r\n10,EUR\r\n11,EUR\r\n');
  // Without a fallback a row with no valid code has no currency.
  const bare = exportOne(sample('table', { columns: net({ currencyKey: 'c1' }), rows }));
  assert.deepEqual(bare.columns, ['Net', 'Net (Unit)']);
  assert.deepEqual(bare.rows, [[8, 'USD'], [9, 'GBP'], [10, null], [11, null]]);
  // The companion heading is the localized unit heading.
  assert.deepEqual(exportOne(sample('table', { columns: net({ currencyKey: 'c1' }), rows }), { unit: 'Unité' }).columns, ['Net', 'Net (Unité)']);
  // A fixed currency keeps its single-currency header.
  const fixed = exportOne(sample('table', { columns: net({ currency: 'EUR' }), rows }));
  assert.deepEqual(fixed.columns, ['Net (EUR)']);
  assert.deepEqual(fixed.rows, [[8], [9], [10], [11]]);
  // A currency key that is already an exported column is not duplicated.
  const shown = exportOne(sample('table', { columns: net({ currency: 'EUR', currencyKey: 'c1' }, [{ key: 'c1', label: 'Currency' }]), rows: rows.slice(0, 2) }));
  assert.deepEqual(shown.columns, ['Net', 'Currency']);
  assert.deepEqual(shown.rows, [[8, 'USD'], [9, 'GBP']]);
  // It is not enough when a code is missing or invalid: the amounts would lose their currency.
  const gaps = exportOne(sample('table', { columns: net({ currency: 'EUR', currencyKey: 'c1' }, [{ key: 'c1', label: 'Currency' }]), rows }));
  assert.deepEqual(gaps.columns, ['Net', 'Net (Unit)', 'Currency']);
  assert.deepEqual(gaps.rows, [[8, 'USD', 'USD'], [9, 'GBP', 'GBP'], [10, 'EUR', null], [11, 'EUR', 'usd']]);
  // Data grids follow the same rule, keyed by field.
  const grid = exportOne(sample('data-grid', { label: 'Orders', columns: [{ field: 'c2', label: 'Customer' }, { field: 'c0', label: 'Total', format: { kind: 'number', style: 'currency', currency: 'EUR', currencyKey: 'c1' } }], data: [{ c0: 1250, c1: 'USD', c2: 'Acme' }, { c0: 7, c2: 'Beta' }] }));
  assert.deepEqual(grid.columns, ['Customer', 'Total', 'Total (Unit)']);
  assert.deepEqual(grid.rows, [['Acme', 1250, 'USD'], ['Beta', 7, 'EUR']]);
});

test('per-row currency export is the same through a validated view and its JSON', () => {
  const tables = ok(exportViewData(view({ id: 't', type: 'table', props: { caption: 'Net', columns: [{ key: 'c0', label: 'Net', format: { kind: 'number', style: 'currency', currency: 'EUR', currencyKey: 'c1' } }], rows: [{ c0: 8, c1: 'USD' }, { c0: 9, c1: 'GBP' }] } })));
  assert.deepEqual(JSON.parse(JSON.stringify(tables)), [{ nodeId: 't', role: 'table', title: 'Net', columns: ['Net', 'Net (Unit)'], rows: [[8, 'USD'], [9, 'GBP']] }]);
  assert.equal(ok(toCsv(tables[0]!)), 'Net,Net (Unit)\r\n8,USD\r\n9,GBP\r\n');
});

test('CSV numbers are ASCII whatever the locale, with the locale decimal comma only', () => {
  const csv = (locale: string): string => ok(toCsv({ columns: ['n'], rows: [[-1234.5]] }, { locale })).split('\r\n')[1]!;
  assert.equal(csv('ar'), '-1234.5');
  assert.equal(csv('fa'), '-1234.5');
  assert.equal(csv('bn'), '-1234.5');
  assert.equal(csv('en'), '-1234.5');
  assert.equal(csv('de'), '"-1234,5"');
  assert.doesNotMatch(csv('ar-EG'), /[^\x20-\x7e]/u);
});

const evil = '=cmd|x';
const evilSamples: Readonly<Record<string, LyraGenNode>> = {
  'bar-list': sample('bar-list', { items: [{ label: evil, value: 1 }] }),
  'bubble-chart': sample('bubble-chart', { datasets: [{ label: evil, points: [{ x: 1, y: 2, r: 3, label: evil }] }] }),
  'box-plot': sample('box-plot', { labels: [evil], datasets: [{ label: evil, data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }] }),
  'budget-meter': sample('budget-meter', { label: evil, used: 1, limit: 2 }),
  calendar: sample('calendar', { events: [{ id: evil, title: evil, start: evil, end: evil }] }),
  'category-bar': sample('category-bar', { values: [1], variants: [evil] }),
  chart: sample('chart', { labels: [evil], datasets: [{ label: evil, data: [1] }] }),
  chord: sample('chord', { entities: [{ id: 'a', label: evil }], matrix: [[1]] }),
  'comment-thread': sample('comment-thread', { comments: [{ id: evil, author: evil, body: evil }] }),
  comparison: sample('comparison', { columns: [evil], rows: [{ label: evil, values: [evil] }] }),
  'context-meter': sample('context-meter', { segments: [{ label: evil, value: 1 }] }),
  'data-grid': sample('data-grid', { columns: [{ field: 'c0', label: evil }], data: [{ c0: evil }] }),
  'data-view': sample('data-view', { columns: [{ id: 'c0', label: evil }], rows: [{ c0: evil }] }),
  'donut-chart': sample('donut-chart', { labels: [evil], datasets: [{ label: evil, data: [1] }] }),
  'flame-graph': sample('flame-graph', { data: { id: evil, name: evil, value: 10, category: evil } }),
  funnel: sample('funnel', { stages: [{ label: evil, value: 1 }] }),
  gantt: sample('gantt', { resources: [{ id: 'r1', name: evil }], tasks: [{ id: evil, title: evil, start: evil, end: evil, resourceId: 'r1' }] }),
  gauge: sample('gauge', { label: evil, value: 1 }),
  graph: sample('graph', { nodes: [{ id: 'a', label: evil }, { id: 'b', label: evil }], edges: [{ source: 'a', target: 'b', label: evil }] }),
  heatmap: sample('heatmap', { data: { rowLabels: [evil], colLabels: [evil], values: [[1]] } }),
  histogram: sample('histogram', { label: evil, values: [1] }),
  'histogram-core': sample('histogram-core', { label: evil, values: [1] }),
  'horizontal-bar': sample('horizontal-bar', { labels: [evil], datasets: [{ label: evil, data: [1] }] }),
  kanban: sample('kanban', { columns: [{ id: 'c1', label: evil }], lanes: [{ id: 'l1', label: evil }], cards: [{ id: evil, column: 'c1', lane: 'l1', label: evil, description: evil }] }),
  'kpi-row': sample('kpi-row', { items: [{ label: evil, value: evil }] }),
  'log-viewer': sample('log-viewer', { entries: [{ timestamp: evil, level: 'info', source: evil, message: evil }] }),
  map: sample('map', { markers: [{ id: evil, label: evil, lngLat: [1, 2] }], choropleth: { values: { [evil]: 1 } } }),
  'mind-map': sample('mind-map', { topics: [{ id: evil, label: evil }] }),
  'number-ticker': sample('number-ticker', { value: 1, label: evil }),
  'pivot-table': sample('pivot-table', { fields: [{ id: 'f0', label: evil }], data: [{ f0: evil }] }),
  'radar-chart': sample('radar-chart', { labels: [evil], datasets: [{ label: evil, data: [1] }] }),
  'radial-bar': sample('radial-bar', { segments: [{ label: evil, value: 1 }] }),
  'radial-chart': sample('radial-chart', { labels: [evil], datasets: [{ label: evil, data: [1] }] }),
  sankey: sample('sankey', { nodes: [{ id: 'a', label: evil }], links: [{ source: 'a', target: 'a', value: 1 }] }),
  'scatter-chart': sample('scatter-chart', { datasets: [{ label: evil, points: [{ x: 1, y: 2 }] }] }),
  scheduler: sample('scheduler', { events: [{ id: evil, date: evil, end: evil, title: evil }] }),
  'series-chart': sample('series-chart', { labels: [evil], datasets: [{ label: evil, data: [1] }] }),
  'span-waterfall': sample('span-waterfall', { spans: [{ id: evil, name: evil, startMs: 0, endMs: 1, detail: evil }] }),
  sparkline: sample('sparkline', { label: evil, values: [1] }),
  stat: sample('stat', { label: evil, value: evil }),
  table: sample('table', { columns: [{ key: 'c0', label: evil }], rows: [{ c0: evil }] }),
  'test-results': sample('test-results', { suites: [{ id: 's', name: evil, tests: [{ id: 't', name: evil, status: 'passed', message: evil }] }] }),
  'tile-map': sample('tile-map', { regions: [{ code: evil, value: 1, label: evil }] }),
  'time-strip': sample('time-strip', { kinds: [{ kind: 'k', label: evil }], segments: [{ start: 0, end: 1, kind: 'k', label: evil }] }),
  timeline: sample('timeline', {}, [{ id: 'e', type: 'timeline-item', props: { timestamp: evil }, text: evil } as LyraGenNode]),
  'trace-tree': sample('trace-tree', { spans: [{ id: evil, name: evil, startMs: 0, endMs: 1 }] }),
  tracker: sample('tracker', { categories: [{ id: 'c', color: 'x', label: evil }], items: [{ id: evil, categoryId: 'c', label: evil }] }),
  tree: sample('tree', { data: [{ id: evil, label: evil }] }),
  treemap: sample('treemap', { nodes: [{ id: evil, label: evil, value: 1 }] }),
  'waterfall-chart': sample('waterfall-chart', { steps: [{ id: evil, label: evil, value: 1, note: evil }] }),
  'word-cloud': sample('word-cloud', { words: [{ text: evil, weight: 1 }] }),
};

test('every exportable role round-trips through toCsv with formula neutralization', () => {
  assert.deepEqual(Object.keys(evilSamples).sort(), [...exportableRoles].sort());
  for (const [role, node] of Object.entries(evilSamples)) {
    const table = ok(exportViewData({ version: '1', catalog: { id: 'x', version: '1' }, surfaceId: 's', revision: 1, root: node } as LyraGenView))[0]!;
    assert.ok(table.rows.length > 0, role);
    if (!['histogram', 'histogram-core', 'sparkline', 'number-ticker'].includes(role)) assert.ok([...table.columns, ...table.rows.flat()].some(value => typeof value === 'string' && value.startsWith('=')), `${role} carries an evil cell`);
    const csv = ok(toCsv(table, { locale: 'ar' }));
    assert.doesNotMatch(csv, /(^|,|\r\n)"?=/u, role);
  }
});

test('an unlabelled table is titled by the nearest labelled ancestor, else its id; untitled: empty leaves it blank', () => {
  const rows = [{ c0: 'a' }];
  const columns = [{ key: 'c0', label: 'A' }];
  // A model-authored board can omit the caption; export reads props and does not validate.
  const board = { ...view(), root: { id: 'root', type: 'stack', children: [
    { id: 'p', type: 'panel', props: { label: 'Rain' }, children: [{ id: 'rain-heat', type: 'table', props: { columns, rows } }, { id: 'own', type: 'table', props: { caption: 'Own', columns, rows } }] },
    { id: 'bare', type: 'table', props: { columns, rows } },
  ] } } as LyraGenView;
  assert.deepEqual(ok(exportViewData(board)).map(table => table.title), ['Rain', 'Own', 'bare']);
  assert.deepEqual(ok(exportViewData(board, undefined, { untitled: 'empty' })).map(table => table.title), ['Rain', 'Own', '']);
  assert.deepEqual(exportableNodes(board, undefined, { untitled: 'empty' }).map(node => node.suggestedFilename), ['rain.csv', 'own.csv', 'table.csv']);
});

test('roles and excludeRoles filter the exported tables without hiding nested ones', () => {
  const board = view(
    { id: 's', type: 'stat', props: { label: 'Open', value: '12' } },
    { id: 'g', type: 'gauge', props: { label: 'Load', value: 3 } },
    { id: 'p', type: 'panel', props: { label: 'P' }, children: [{ id: 't', type: 'table', props: { caption: 'T', columns: [{ key: 'c0', label: 'A' }], rows: [{ c0: 'a' }] } }] },
  );
  const ids = (options: object) => ok(exportViewData(board, undefined, options)).map(table => table.nodeId);
  assert.deepEqual(ids({}), ['s', 'g', 't']);
  assert.deepEqual(ids({ excludeRoles: ['stat', 'gauge'] }), ['t']);
  assert.deepEqual(ids({ roles: ['gauge', 'table'] }), ['g', 't']);
  assert.deepEqual(ids({ roles: ['gauge'], excludeRoles: ['gauge'] }), []);
  assert.deepEqual(exportableNodes(board, undefined, { excludeRoles: ['stat', 'gauge'] }).map(node => node.nodeId), ['t']);
});

test('formula neutralization covers line feeds, leading blanks or NUL and full-width triggers', () => {
  for (const value of ['\n=1+1', ' =1+1', '\t@SUM(A1)', '\0=cmd', '  +1', '\uff1dHYPERLINK("x")']) assert.equal(neutralizeCsvFormula(value), `'${value}`, JSON.stringify(value));
  for (const value of ['plain', 'a=b', '12', ' 12']) assert.equal(neutralizeCsvFormula(value), value);
});

test('localized CSV keeps non-finite spellings and prints negative zero as zero', () => {
  const csv = ok(toCsv({ columns: ['v'], rows: [[-0], [-Infinity], [1.5]] }, { locale: 'de-DE', delimiter: ';' }));
  assert.equal(csv, 'v\r\n0\r\n-Infinity\r\n1,5\r\n');
});

test('a NaN cap falls back to its default bound instead of disabling it', async () => {
  const wide = { columns: ['v'], rows: Array.from({ length: 10 }, () => ['x'.repeat(1_000_000)]) };
  assert.equal(toCsv(wide, { maxLength: Number.NaN }).ok, false);
  const many = wrap(...Array.from({ length: 300 }, (_, index) => ({ id: `s${index}`, type: 'stat', props: { label: `S${index}`, value: index } } as LyraGenNode)));
  assert.equal(exportViewData(many, undefined, { maxTables: Number.NaN }).ok, false);
  assert.equal((await exportPrintableHtml(`<p>${'x'.repeat(10_000_001)}</p>`, { maxBytes: Number.NaN })).ok, false);
});

test('printable markup ends raw-text elements at their first end tag and honours abrupt comments', async () => {
  const raw = ok(await exportPrintableHtml('<textarea><textarea></textarea><p>After textarea</p><script>"<script>"</script><p>After script</p>'));
  assert.match(raw, /After textarea/u);
  assert.match(raw, /After script/u);
  const comments = ok(await exportPrintableHtml('<p>One</p><!--><p>Two</p><!---><p>Three</p><!-- x --!><p>Four</p>'));
  for (const word of ['One', 'Two', 'Three', 'Four']) assert.match(comments, new RegExp(word, 'u'));
  const nested = ok(await exportPrintableHtml('<template><template></template>hidden</template><p>Shown</p>'));
  assert.doesNotMatch(nested, /hidden/u);
  assert.match(nested, /Shown/u);
});

test('timeline rows resolve their items against bound state, and printing takes one snapshot', async () => {
  const timeline: LyraGenNode = { id: 'tl', type: 'timeline', props: { label: 'T' }, children: [{ id: 'e', type: 'timeline-item', props: { timestamp: '2026-01-01T00:00:00Z' }, reads: { timestamp: '/when' }, text: 'Down' } as LyraGenNode] } as LyraGenNode;
  const v = wrap(timeline);
  const tables = ok(exportViewData(v, { ...createSurfaceState(v), values: { when: '2026-02-02T00:00:00Z' } }));
  assert.deepEqual(tables[0]!.rows, [['2026-02-02T00:00:00Z', 'Down', null]]);
  let snapshots = 0;
  const element = { exportDisplayedView: () => { snapshots++; return wrap({ id: 'b', type: 'bar-list', props: { label: 'B', items: [{ label: 'A', value: 1 }] } } as LyraGenNode); } };
  ok(await exportPrintableHtml(element));
  assert.equal(snapshots, 1);
});

test('printable HTML shows formatted numbers and dates as on screen while CSV keeps the raw data', async () => {
  const euro = { kind: 'number', style: 'currency', currency: 'EUR' };
  const live = wrap(
    sample('table', { caption: 'Orders', columns: [{ key: 'c0', label: 'Total', format: { ...euro, currencyKey: 'c2' } }, { key: 'c1', label: 'Placed', format: { kind: 'date', timeZone: 'UTC' } }, { key: 'c2', label: 'Currency' }], rows: [{ c0: 1234.5, c1: '2026-12-01', c2: 'USD' }, { c0: 10, c1: 'soon', c2: '' }] }),
    { ...sample('stat', { label: 'Error rate', value: 0.012, format: { style: 'percent', maximumFractionDigits: 1 }, deltaPercent: 4.5 }), id: 'rate' },
    { ...sample('kpi-row', { items: [{ label: 'Revenue', value: 1200000, format: { style: 'decimal', notation: 'compact' } }, { label: 'Orders', value: 42 }] }), id: 'kpis' },
    { ...sample('slider', { label: 'Limit', value: 200, format: { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 } }), id: 'limit' },
  );
  const printed = ok(await exportPrintableHtml(fakeElement(live), { locale: 'en-US' })).replace(/<[^>]+>/gu, '|');
  for (const shown of ['$1,234.50', '€10.00', '12/01/2026', 'soon', '1.2%', '1.2M', '€200']) assert.ok(printed.includes(`|${shown}|`) || printed.includes(shown), `prints ${shown}`);
  for (const raw of ['1234.5|', '0.012', '1200000']) assert.ok(!printed.includes(raw), `does not print ${raw}`);
  const [orders, rate] = ok(exportViewData(live));
  assert.deepEqual(orders!.rows[0]!.slice(0, 3), [1234.5, 'USD', '2026-12-01']);
  assert.ok(rate!.rows[0]!.includes(0.012));
});

test('localized CSV preserves exact scientific notation for very small and very large numbers', () => {
  const csv = ok(toCsv({ columns: ['V'], rows: [[1e-25], [1.5e-25], [-0], [1e25], [Number.MAX_VALUE]] }, { locale: 'fr-FR' }));
  assert.equal(csv, 'V\r\n1e-25\r\n"1,5e-25"\r\n0\r\n1e+25\r\n"1,7976931348623157e+308"\r\n');
  const semi = ok(toCsv({ columns: ['V'], rows: [[1.5e-25], [1e25]] }, { locale: 'fr-FR', delimiter: ';' }));
  assert.equal(semi, 'V\r\n1,5e-25\r\n1e+25\r\n');
});

test('printable HTML preserves checkbox/switch/toggle text labels, number-input valueAsNumber, markdown, code-block and dashboard controls', async () => {
  const live = wrap(
    { id: 'cb', type: 'checkbox', props: { checked: true }, text: 'Send weekly digest' },
    { id: 'sw', type: 'switch', props: { checked: false }, text: 'Maintenance mode' },
    { id: 'tg', type: 'toggle', props: { value: 'errors' }, text: 'Errors' },
    { id: 'ni', type: 'number-input', props: { label: 'Threshold', valueAsNumber: 250 } },
    { id: 'nif', type: 'number-input', props: { label: 'Rate', valueAsNumber: 0.25, format: { style: 'percent' } } },
    { id: 'nis', type: 'number-input', props: { label: 'Manual', value: '99' } },
    { id: 'md', type: 'markdown', props: { content: 'First paragraph <script>x</script>\n\nSecond paragraph' } },
    { id: 'md-empty', type: 'markdown', props: { content: '   ' } },
    { id: 'md-none', type: 'markdown', props: {} },
    { id: 'code', type: 'code-block', props: { label: 'Helper', code: 'const x = 1 < 2;' } },
    { id: 'code-file', type: 'code-block', props: { filename: 'app.ts' } },
    { id: 'code-raw', type: 'code-block', props: { code: 'return 1;' } },
    { id: 'code-empty', type: 'code-block', props: {} },
    { id: 'diag', type: 'diagram-viewer', props: { label: 'Flow', code: 'flowchart TD\n  A --> B' } },
    { id: 'fb', type: 'filter-bar', props: { label: 'Filters', filters: [{ filterId: 'region', label: 'Region', type: 'select', options: [{ value: 'eu', label: 'Europe' }] }, { filterId: 'env' }], value: { region: 'eu', env: 'prod', extra: 'yes' } } },
    { id: 'fb-empty', type: 'filter-bar', props: { label: 'Empty filters' } },
    { id: 'pp', type: 'period-picker', props: { ariaLabel: 'Reporting period', value: 'month:2026-11' } },
    { id: 'pp2', type: 'period-picker', props: { ariaLabel: 'Range', period: { granularity: 'custom', start: '2026-01-01', end: '2026-01-31' } } },
    { id: 'pp3', type: 'period-picker', props: { ariaLabel: 'Granularity', period: { granularity: 'quarter' } } },
    { id: 'pp4', type: 'period-picker', props: { ariaLabel: 'StartOnly', period: { start: '2026-01-01' } } },
    { id: 'pp-empty', type: 'period-picker', props: { ariaLabel: 'Unset period' } },
    { id: 'tr', type: 'time-range', props: { startLabel: 'From', endLabel: 'To', start: 8, end: 18 } },
    { id: 'tr-one', type: 'time-range', props: { startLabel: 'OnlyStart', start: 10 } },
    { id: 'tr-end', type: 'time-range', props: { endLabel: 'OnlyEnd', end: 20, format: { style: 'currency', currency: 'USD' } } },
    { id: 'tr-none', type: 'time-range', props: {} },
    { id: 'trd', type: 'time-range', props: { startLabel: 'Start', endLabel: 'End', start: 1767225600000, end: 1767312000000, format: { kind: 'date', timeZone: 'UTC' } } },
    { id: 'trdt', type: 'time-range', props: { startLabel: 'Window', start: 1767225600000, end: 1767312000000, format: { kind: 'datetime', timeZone: 'UTC' } } },
    { id: 'sr', type: 'search', props: { label: 'Find', value: 'latency' } },
    { id: 'cc', type: 'chat-composer', props: { accessibleLabel: 'Prompt', value: 'Summarize Q4' } },
    { id: 'ts', type: 'tree-select', props: { label: 'Team', values: ['fe', 'be'] } },
    { id: 'ts-one', type: 'tree-select', props: { label: 'Lead', value: 'fe' } },
    { id: 'sq', type: 'search-query-input', props: { label: 'Query', value: 'status:open' } },
    { id: 'kv', type: 'key-value-input', props: { label: 'Params', entries: [{ key: 'env', value: 'prod' }, { key: 'auth', value: 'x', secret: true }, { key: 'skip', value: 'no', enabled: false }] } },
    { id: 'kv-str', type: 'key-value-input', props: { label: 'RawParams', value: 'env=prod' } },
    { id: 'tl', type: 'transfer-list', props: { label: 'Columns', value: ['region', 'revenue'] } },
  );
  const printed = ok(await exportPrintableHtml(fakeElement(live), { locale: 'en-US' }));
  assert.ok(printed.includes('<span>Send weekly digest</span>: <span>✓</span>'));
  assert.ok(printed.includes('<span>Maintenance mode</span>: <span>✗</span>'));
  assert.ok(printed.includes('<span>Errors</span>: <span>errors</span>'));
  assert.ok(printed.includes('<span>Threshold</span>: <span>250</span>'));
  assert.ok(printed.includes('<span>Rate</span>: <span>25%</span>'));
  assert.ok(printed.includes('<span>Manual</span>: <span>99</span>'));
  assert.ok(printed.includes('<p>First paragraph &lt;script&gt;x&lt;/script&gt;</p><p>Second paragraph</p>'));
  assert.ok(!printed.includes('data-gen-id="md-empty"'));
  assert.ok(!printed.includes('data-gen-id="md-none"'));
  assert.ok(printed.includes('<h3>Helper</h3><pre><code>const x = 1 &lt; 2;</code></pre>'));
  assert.ok(printed.includes('<h3>app.ts</h3>'));
  assert.ok(printed.includes('<pre><code>return 1;</code></pre>'));
  assert.ok(!printed.includes('data-gen-id="code-empty"'));
  assert.ok(printed.includes('<h3>Flow</h3><pre><code>flowchart TD\n  A --&gt; B</code></pre>'));
  assert.ok(printed.includes('<span>Filters</span>: <span>Region: eu, env: prod, extra: yes</span>'));
  assert.ok(printed.includes('<span>Reporting period</span>: <span>month:2026-11</span>'));
  assert.ok(printed.includes('<span>Range</span>: <span>2026-01-01 – 2026-01-31</span>'));
  assert.ok(printed.includes('<span>Granularity</span>: <span>quarter</span>'));
  assert.ok(printed.includes('<span>StartOnly</span>: <span>2026-01-01</span>'));
  assert.ok(printed.includes('<span>From – To</span>: <span>8 – 18</span>'));
  assert.ok(printed.includes('<span>OnlyStart</span>: <span>10</span>'));
  assert.ok(printed.includes('<span>OnlyEnd</span>: <span>$20.00</span>'));
  assert.ok(!printed.includes('data-gen-id="tr-none"'));
  assert.ok(printed.includes('<span>Start – End</span>: <span>Jan 1, 2026 – Jan 2, 2026</span>'));
  assert.ok(printed.includes('<span>Window</span>: <span>Jan 1, 2026, 12:00 AM – Jan 2, 2026, 12:00 AM</span>'));
  assert.ok(printed.includes('<span>Find</span>: <span>latency</span>'));
  assert.ok(printed.includes('<span>Prompt</span>: <span>Summarize Q4</span>'));
  assert.ok(printed.includes('<span>Team</span>: <span>fe, be</span>'));
  assert.ok(printed.includes('<span>Lead</span>: <span>fe</span>'));
  assert.ok(printed.includes('<span>Query</span>: <span>status:open</span>'));
  assert.ok(printed.includes('<span>Params</span>: <span>env=prod, auth=•••</span>'));
  assert.ok(printed.includes('<span>RawParams</span>: <span>env=prod</span>'));
  assert.ok(printed.includes('<span>Columns</span>: <span>region, revenue</span>'));

  // Flame-graph nodes without explicit id fall back to name for parent tracking.
  const flame = ok(exportViewData(wrap({
    id: 'fg', type: 'flame-graph', props: { label: 'Profile', data: { name: 'main', value: 100, children: [{ name: 'parse', value: 40 }] } },
  })));
  assert.equal(flame[0]?.rows[1]?.[3], 'main');
});
