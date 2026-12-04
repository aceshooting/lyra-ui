import assert from 'node:assert/strict';
import test from 'node:test';
import { answerBlocksCatalog, catalogPresets, dashboardCatalog, initialCatalog, mapCatalog } from './catalog.js';
import { canExportNode, exportPrintableHtml, exportableRoles, exportViewData, toCsv } from './data-export.js';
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
  assert.deepEqual(exportOne(sample('map', { label: 'M', markers: [{ id: 'm', label: 'Pin', lngLat: [2, 48] }], choropleth: { values: { FR: 7 } } })).rows, [['m', 'Pin', 2, 48, null], ['FR', null, null, null, 7]]);
  assert.equal(exportOne(sample('calendar', { events: [{ id: 'e', title: 'Meet', start: '2026-01-01', end: '2026-01-02' }] })).rows[0]![1], 'Meet');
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
