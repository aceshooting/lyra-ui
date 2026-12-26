/** Catalog adapters, exports and copies called with data no validated view carries: a host calls them directly, so each answers with a plain default or a refusal. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { ownAccessibleName } from './accessible-name.js';
import { migrateStoredAnswer } from './answer-migrations.js';
import { createCatalog, dashboardCatalog, initialCatalog, mapCatalog, mcpAppCatalog, mediaCatalog, subsetCatalog } from './catalog.js';
import { answerBlockComponents, expandComparison, expandKpiRow, expandSteps } from './catalogs/blocks.js';
import { sankeyProblems } from './catalogs/flow-problems.js';
import { dataGridProperties, tableProblems, tableProperties } from './catalogs/data.js';
import { formatTableValue, tableNumberFormatter, tableValueFormatter } from './catalogs/formatting.js';
import { formattingLocale, numberFormatProblems, numberFormatter, statFormatProperties } from './catalogs/number-format.js';
import { withRoleIndexOf } from './catalogs/role-index.js';
import { cellSelection, pointSelection } from './catalogs/selection.js';
import { seriesAxisConfig, trackerProperties } from './catalogs/series-colors.js';
import { copyDashboardPanel } from './dashboard-copy.js';
import { exportableNodes, exportPrintableHtml } from './data-export.js';
import { evaluateSemantics } from './evaluation.js';
import { createCatalogExportPolicy, exportLyraTemplate } from './export.js';
import { createIslandParser } from './islands.js';
import { mockLiveData, mockQueryResult } from './mock-data.js';
import { buildLinesPrompt } from './prompts-lines.js';
import { validateView } from './runtime.js';
import { expandTemplate } from './templates.js';
import type { JsonObject, JsonValue, LyraGenCatalog, LyraGenComponent, LyraGenNode, LyraGenView } from './types.js';

const text = { type: 'string' } as const;
const viewOf = (catalog: LyraGenCatalog, root: LyraGenNode, surfaceId = 's'): LyraGenView => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId, revision: 0, root });
const nested = (depth: number, leaf: LyraGenNode, type = 'stack'): LyraGenNode => { let node = leaf; for (let index = 0; index < depth; index++) node = { id: `n${index}`, type, children: [node] }; return node; };

test('a block expands without its optional values and keeps the members of its node', () => {
  const visible = { source: 'state', pointer: '/on', op: 'exists' } as never;
  const row = expandKpiRow({ id: 'k', type: 'kpi-row', slot: 'aside', visible, props: { items: [null, { value: null }, { label: 'A', value: 2 }] } });
  assert.deepEqual([row.slot, row.visible], ['aside', visible]);
  assert.deepEqual(row.children!.map(child => child.props), [{ label: '', value: '' }, { label: '', value: '' }, { label: 'A', value: 2 }]);
  assert.deepEqual(expandComparison({ id: 'c', type: 'comparison' }).props, { caption: '', columns: [{ key: 'c0', label: '' }], rows: [] });
  assert.deepEqual(expandComparison({ id: 'c', type: 'comparison', props: { rowLabel: 'Plan', columns: ['A'], rows: [{ values: [1] }] } }).props, { caption: '', columns: [{ key: 'c0', label: 'Plan' }, { key: 'c1', label: 'A' }], rows: [{ c0: null, c1: 1 }] });
  assert.deepEqual((expandSteps({ id: 's', type: 'steps' }).props as JsonObject)['steps'], []);
  assert.deepEqual((expandSteps({ id: 's', type: 'steps', props: { items: [{}] } }).props as JsonObject)['steps'], [{ stepId: 's--0', label: '', state: 'pending' }]);
  assert.throws(() => answerBlockComponents(createCatalog({ id: 'x', version: '1', components: { stat: initialCatalog.components['stat']! } })), /require the/u);
});

test('table, grid and tracker adapters pass over cells and columns they cannot format', () => {
  for (const props of [{}, { columns: 'none' }] as JsonObject[]) assert.deepEqual(tableProblems(props), []);
  assert.deepEqual(tableProblems({ columns: [null, 'a'] }), []);
  assert.throws(() => tableProperties({}), TypeError);
  assert.throws(() => dataGridProperties({}), TypeError);
  type Column = { cell(row: unknown): string; align?: string };
  const columnsOf = (props: JsonObject, context?: { locale: string }): Column[] => tableProperties(props, context)['columns'] as Column[];
  const columns: JsonValue[] = [{ key: 'a', label: 'A' }, { key: 'n', label: 'N', format: { kind: 'number', style: 'percent' } }];
  for (const [shown, context] of [[columns.slice(0, 1), undefined], [columns, { locale: 'en' }]] as const) for (const column of columnsOf({ columns: shown }, context)) assert.deepEqual([null, 'row'].map(row => column.cell(row)), ['', '']);
  assert.deepEqual(trackerProperties({ label: 'x' }), { label: 'x' });
  assert.deepEqual(trackerProperties({ categories: ['a', { variant: 'brand' }] })['categories'], ['a', { color: 'var(--lr-color-brand)' }]);
  const { scales } = (seriesAxisConfig({ valueAxisGutter: 40 }) as { options: { scales: { x: object; y: { afterFit(scale: { width: number }): void } } } }).options;
  const axis = { width: 10 };
  scales.y.afterFit(axis);
  assert.deepEqual([scales.x, axis], [{}, { width: 40 }]);
});

test('values of another kind than their format keep their plain text in every locale', () => {
  const plain = tableValueFormatter(undefined, 'en');
  assert.deepEqual([1234.5, 'text', true, null, Number.NaN].map(value => plain(value as JsonValue)), ['1,234.5', 'text', 'true', '', 'NaN']);
  const date = { kind: 'date', timeZone: 'UTC' } as const;
  assert.deepEqual([7, true, null, '2026-13-01'].map(value => [formatTableValue(value, date, 'en'), tableValueFormatter(date, 'en')(value)]), [['7', '7'], ['true', 'true'], ['', ''], ['2026-13-01', '2026-13-01']]);
  for (let index = 0; index < 70; index++) {
    const locale = `de-x-a${index}`;
    assert.equal(formatTableValue(1234.5, undefined, locale), '1.234,5');
    assert.equal(formatTableValue('2026-02-03', date, locale), '03.02.2026');
    assert.equal(formattingLocale(locale), locale);
  }
  assert.equal(tableNumberFormatter({ kind: 'number', style: 'unit', unit: 'parsec' } as never, 'en')(5), '5');
  assert.equal(numberFormatter({ style: 'duration', unit: 'minute' }, 'en')(Number.POSITIVE_INFINITY), 'Infinity');
  for (const style of ['time', 'duration']) assert.deepEqual(numberFormatProblems({ format: { style, unit: 'year' } } as never).map(problem => problem.path), ['/format']);
  assert.deepEqual(numberFormatProblems({ format: { style: 'decimal', hourCycle: 'h12' } }).map(problem => problem.path), ['/format']);
  assert.deepEqual([statFormatProperties({ label: 'x' }), statFormatProperties({ value: 'text', format: { style: 'percent' } })], [{ label: 'x' }, { value: 'text' }]);
  assert.throws(() => statFormatProperties({ value: 'text', format: { style: 'currency' } }), TypeError);
  assert.equal(statFormatProperties({ value: 90, format: { style: 'duration', unit: 'minute' } }, { locale: 'en' })['exactValue'], undefined);
});

test('a chart event without a usable detail selects nothing', () => {
  const pick = (binding: typeof cellSelection, detail: unknown, currentTarget: unknown = null) => binding.fromEvent!({ detail, currentTarget } as never, undefined);
  for (const detail of [undefined, null, 'x', { row: -1, col: 0 }]) assert.equal(pick(cellSelection, detail), undefined);
  const datasets = [{ points: [{ id: 'a' }, { id: 1.5 }, { id: '' }, null] }, null, { points: 'none' }];
  assert.deepEqual([[0, 0], [0, 1], [0, 2], [0, 3], [1, 0], [2, 0], [9, 0]].map(([datasetIndex, index]) => pick(pointSelection, { datasetIndex, index }, { datasets })), [['a'], undefined, undefined, undefined, undefined, undefined, undefined]);
  assert.equal(sankeyProblems({ nodes: [{ id: 'a' }], links: [{ source: 'a', target: 'a', value: 1 }] }).length, 1);
  assert.deepEqual(sankeyProblems({ nodes: 'none', links: [] } as never), []);
});

test('host options of map, media and app catalogs are admitted once and unknown ids stay refused', () => {
  const feature = (id: unknown) => ({ type: 'Feature' as const, properties: { id }, geometry: null });
  const regions = (features: unknown, extra: object = {}) => ({ mapStyle: 'https://maps.example/style.json', regions: { idProperty: 'id', geojson: { type: 'FeatureCollection', features }, ...extra } }) as never;
  for (const bad of [regions('none'), regions([]), regions([feature('a')], { palette: [] }), regions([feature('a')], { idProperty: '' }), regions([feature('a'), feature('a')]), regions([feature(7)])]) assert.throws(() => mapCatalog(initialCatalog, bad), TypeError);
  const shared = Object.freeze({ kind: 'shared' });
  const map = mapCatalog(initialCatalog, regions(Array.from({ length: 45 }, (_, index) => ({ ...feature(`r${index}`), geometry: shared })))).components['map']!;
  const paint = (values: Record<string, number>, interpolation?: string) => (map.prepareProperties!({ choropleth: { values, ...(interpolation ? { interpolation } : {}) } } as never) as { choropleth: { stops: unknown[]; interpolation?: string } }).choropleth;
  assert.deepEqual([paint({ r0: 5 }).stops.length, paint({ r0: 1, r1: 3 }).stops.length, paint({}).stops.length], [1, 3, 1]);
  assert.deepEqual([paint({ r0: 1, r1: 3 }, 'logarithmic').interpolation, paint({ r0: 0, r1: 3 }, 'logarithmic').interpolation], ['logarithmic', undefined], 'a logarithmic scale starts above zero');
  assert.throws(() => paint({ nowhere: 1 }), TypeError);
  assert.match(map.useWhen!, /r39, \.\.\.\)/u);
  assert.match(map.validateProperties!({ choropleth: { values: { nowhere: 1 } } } as never)[0]!.hint!, /r19, \.\.\.\)/u);

  for (const assets of [[], {}, null, { a: { src: 'http://a.example/x.png', kind: 'image' } }]) assert.throws(() => mediaCatalog(initialCatalog, { assets } as never), TypeError);
  for (const origin of ['https://[bad', 'https://*.example', 'https://a.example/x']) assert.throws(() => mediaCatalog(initialCatalog, { origins: [origin] }), TypeError);
  const media = Object.values(mediaCatalog(initialCatalog, { assets: { logo: { src: '/logo.png', kind: 'image' } } }).components).find(component => component.properties['asset'])!;
  assert.deepEqual(media.prepareProperties!({ asset: 'logo', frame: 'plain' }), { src: '/logo.png', kind: 'image', frame: 'plain' });
  assert.throws(() => media.prepareProperties!({ asset: 'other' }), TypeError);

  const app = { uri: 'ui://a/b', html: '<p></p>' };
  for (const options of [undefined, {}, { resources: 'none' }, { resources: { a: app }, input: 'yes' }, { resources: { a: app }, tools: ['x', 'x'] }]) assert.throws(() => mcpAppCatalog(initialCatalog, options as never), TypeError);
  const mcp = mcpAppCatalog(initialCatalog, { resources: { a: app }, tools: ['refresh'] }).components['mcp-app']!;
  assert.throws(() => mcp.prepareProperties!({ app: 'b', label: 'x' }), TypeError);
  assert.deepEqual(mcp.eventPayload!({ detail: { name: 'refresh' } } as never), { tool: 'refresh' });
  assert.throws(() => mcp.eventPayload!({ detail: {} } as never), TypeError);
});

test('a live dashboard keeps the host-only members of a base stat that explains no use of its own', () => {
  const { useWhen: _use, slots: _slots, ...stat } = initialCatalog.components['stat']!;
  const base = createCatalog({ ...initialCatalog, id: 'own', components: { ...initialCatalog.components, stat: { ...stat, hostProperties: ['exactValue', 'tone'] } as LyraGenComponent } });
  const built = dashboardCatalog(base).components['stat']!;
  assert.deepEqual([built.hostProperties?.includes('tone'), built.useWhen?.startsWith('Highlight one named metric.')], [true, true]);
  const own: LyraGenComponent = { tag: 'p', properties: {} };
  assert.equal(withRoleIndexOf('not-indexed', own), own);
  assert.equal(ownAccessibleName({ ...own, accessibleName: { required: true, text: true } }, { text: 'Hi' }), 'Hi');
  assert.equal(ownAccessibleName({ ...own, accessibleName: { required: true, text: true } }, { text: ' ' }), undefined);
  const broken: LyraGenCatalog = { ...initialCatalog, components: { ...initialCatalog.components, odd: { ...own, expand: (node: LyraGenNode) => { if (node.id === 'bad') throw new Error('bad'); return { id: 'x', type: 'text', children: [null as never] }; }, examples: [{ id: 'bad', type: 'odd' }, { id: 'ok', type: 'odd' }] } as never } };
  assert.equal(subsetCatalog(broken, ['odd', 'text']).ok, true, 'an example that cannot expand is reported by validation, not here');
  assert.deepEqual(subsetCatalog(broken, ['odd']).diagnostics.map(item => item.code), ['catalog.dependency']);
});

test('sample data for a hostile or endless view stays bounded and free of unsafe keys', async () => {
  const items = (key: string): LyraGenNode => ({ id: 'root', type: 'stack', repeat: { items: '/rows', key, max: 2 } as never, children: [{ id: 't', type: 'text' }] });
  assert.deepEqual(mockLiveData(viewOf(initialCatalog, items('/__proto__')), initialCatalog, { itemCount: 2 }), { rows: [{}, {}] });
  assert.deepEqual(mockLiveData(viewOf(initialCatalog, items('')), initialCatalog, { itemCount: 2 }), { rows: [0, 1] });
  assert.deepEqual(mockLiveData(viewOf(initialCatalog, nested(80, { id: 'deep', type: 'text', liveReads: { text: '/deep' } } as never)), initialCatalog), {});
  const ranged: LyraGenCatalog = { id: 'q', version: '1', components: { p: { tag: 'p', properties: {} } }, queries: { wide: { params: { type: 'object', properties: {} }, result: { type: 'number', minimum: 1e307, maximum: 1.5e308 } } } } as never;
  const wide = mockQueryResult(ranged, 'wide') as number;
  assert.ok(Number.isFinite(wide) && wide >= 1e307 && wide <= 1.5e308);
});

test('a copied panel shares no state path above, below or beside one in use, and drops what the target cannot run', () => {
  const catalog: LyraGenCatalog = { id: 'copy', version: '1', components: { box: { tag: 'div', properties: { label: text }, children: true }, field: { tag: 'input', properties: { value: text, label: text }, bindings: { value: { event: 'input', property: 'value' } } }, note: { tag: 'p', properties: { label: text }, text: true } }, queries: { sales: { params: { type: 'object', properties: { year: text } } } } };
  const field = (id: string, value: string, extra: object = {}): LyraGenNode => ({ id, type: 'field', bindings: { value }, ...extra });
  const source = viewOf(catalog, { id: 'root', type: 'box', children: [{ id: 'p', type: 'box', children: [field('above', '/a'), field('below', '/b/c/d'), field('own', '/z'), field('same', '/z/x'), { id: 'q', type: 'note', dataQuery: { name: 'sales', paramReads: { year: '/a' } } as never }, { id: 'r', type: 'note', dataQuery: { name: 'sales', paramReads: { year: '/z' } } as never }, { id: 'c', type: 'note', computes: { gone: { fn: 'formatNumber', arg: 1 } } as never }] }] });
  const target = viewOf(catalog, { id: 'root', type: 'box', children: [field('one', '/a/x'), field('two', '/b/c')] });
  const copied = copyDashboardPanel(source, 'p', target, { catalog, parentId: 'root', newIdPrefix: 'n' });
  assert.ok(copied.ok, JSON.stringify(copied.diagnostics));
  const nodes = new Map(copied.value.root.children![2]!.children!.map(node => [node.id, node]));
  assert.deepEqual(['n-above', 'n-below', 'n-own', 'n-same'].map(id => nodes.get(id)!.bindings), [undefined, undefined, { value: '/z' }, undefined]);
  assert.deepEqual([nodes.get('n-q')!.dataQuery, nodes.get('n-r')!.dataQuery, nodes.get('n-c')!.computes], [{ name: 'sales' }, { name: 'sales', paramReads: { year: '/z' } }, undefined]);
  const full = viewOf(catalog, { id: 'root', type: 'box', children: ['d', ...Array.from({ length: 998 }, (_, index) => `d-${index + 2}`)].map(prefix => ({ id: `${prefix}-own`, type: 'note' })) });
  assert.deepEqual(copyDashboardPanel(source, 'own', full, { catalog, parentId: 'root', newIdPrefix: 'd' }).diagnostics.map(item => item.code), ['copy.prefix']);
  const { components: { box } } = catalog;
  const other = copyDashboardPanel(source, 'p', viewOf({ ...catalog, components: { box: box! } }, { id: 'root', type: 'box' }), { catalog: { ...catalog, components: { box: box! } }, parentId: 'root', newIdPrefix: 'n' });
  assert.equal(other.ok, false, 'a role the target does not have is refused by validation');
});

test('an exported table without words in its title gets a neutral file name, and print stays within its depth', async () => {
  const table = (title: string): LyraGenNode => ({ id: 't', type: 'table', props: { caption: title, columns: [{ key: 'a', label: 'A' }], rows: [{ a: 1 }] } });
  assert.deepEqual(exportableNodes(viewOf(initialCatalog, { id: 'root', type: 'stack', children: [table('***'), { ...table('CON'), id: 'b' }] })).map(node => node.suggestedFilename), ['table.csv', 'con-data.csv']);
  const print = (markup: string) => exportPrintableHtml(markup);
  const comment = await print('<p>a<!-- x --!>b</p><!-- y --><p>c<!-- z --!> --></p>');
  assert.ok(comment.ok && comment.value.includes('<p>ab</p>') && !comment.value.includes(' x ') && !comment.value.includes(' y '), JSON.stringify(comment));
  const deep = { document: viewOf(initialCatalog, nested(70, { id: 'deep', type: 'text', text: 'x' })) };
  assert.equal((await exportPrintableHtml(deep as never)).ok, false);
});

test('a static export refuses names, slots and addresses it cannot write safely', () => {
  const catalog: LyraGenCatalog = { id: 'export', version: '1', components: { card: { tag: 'lr-card', properties: { label: text, href: text }, accessibleName: { required: true, properties: ['label'] }, children: true, text: true } } } as never;
  const policy = createCatalogExportPolicy(catalog);
  const codeOf = (root: LyraGenNode, given = catalog): string => { const result = exportLyraTemplate(viewOf(catalog, root), given, policy); return result.ok ? result.value.code : `${result.diagnostics.at(-1)!.code}:${result.diagnostics.at(-1)!.path}`; };
  assert.match(codeOf({ id: 'root', type: 'card', props: { label: '' }, a11y: { label: 'Named' } }), /Named/u);
  const card: LyraGenNode = { id: 'root', type: 'card', props: { label: 'A' } };
  for (const child of [{ ...card, id: 'c', slot: 'a b' }, { ...card, id: 'c', props: { label: 'A', href: 'javascript:alert(1)' } }, { ...card, id: 'c', type: 'gone' }]) assert.match(codeOf({ ...card, children: [child] }), /^(?:export|catalog|children|view|node|content)\./u);
});

test('a preview keeps the last good part through a fence of tildes, quotes in values and a hostile end', () => {
  const push = (source: string, options: object = {}) => {
    const parser = createIslandParser({ catalog: initialCatalog, allowedTags: ['stack', 'text', 'table'], revision: 0, surfaceId: 's', progressive: { catalog: initialCatalog, minCodeUnits: 1 }, ...options });
    let last = parser.push('');
    const seen: number[] = [];
    for (const character of source) { last = parser.push(character); const island = last.parts.find(part => part.kind === 'island'); if (island && 'partial' in island && island.partial) seen.push(island.partial.sequence); }
    return { parser, last, seen };
  };
  const body = '<stack id="root">\n<table id="t" caption="A" columns={[{"key":"a","label":"say \\"}\\" now"}]} rows={[{"a":1}]} />\n<text id="b">B\n~~\nC</text>\n';
  const shown = push(`~~~lyra\n${body}`);
  assert.ok(shown.seen.length > 0, JSON.stringify(shown.parser.finish()));
  for (const [maxComponents, previewed] of [[3, ['a', 'b']], [4, ['a', 'b', 'c']]] as const) {
    const small = push('~~~lyra\n<stack id="root"><text id="a">A</text><text id="b">B</text><text id="c">C</text>', { limits: { maxComponents } });
    assert.ok(small.seen.length > 0);
    const island = small.last.parts.at(-1);
    assert.deepEqual(island?.kind === 'island' && island.partial?.view.root.children?.map(node => node.id), previewed, `the last good preview under a limit of ${maxComponents}`);
  }
  const over = createIslandParser({ catalog: initialCatalog, revision: 0, surfaceId: 's', limits: { maxLength: 20 } });
  const failed = over.push('x'.repeat(40));
  assert.deepEqual([over.push('more').diagnostics.length, over.finish().diagnostics.length], [failed.diagnostics.length, failed.diagnostics.length]);
});

test('stored answers, templates and evaluations refuse what carries no identity or no object', () => {
  const options = { catalogs: [], migrations: [], approve: () => true } as never;
  assert.equal(migrateStoredAnswer(() => 1, initialCatalog, options).ok, false);
  for (const input of [null, {}, { view: { catalog: 'lyra' } }]) assert.deepEqual(migrateStoredAnswer(input, initialCatalog, options).diagnostics.map(item => item.code), ['answer.unsupported']);
  const template = { id: 't', key: '/key', root: { id: 'n', type: 'text', computes: { text: 'none' } }, values: {} } as never;
  assert.equal(expandTemplate(template, [{ key: 'a' }], initialCatalog).ok, false);
  const plain = { id: 't', key: '/key', root: { id: 'n', type: 'text' }, values: { n: { text: '/key' } } } as never;
  assert.equal(expandTemplate(plain, Array.from({ length: 12 }, (_, index) => ({ key: `k${index}` })), initialCatalog, { limits: { maxNodes: 40 } }).ok, false);
  const view = viewOf(initialCatalog, { id: 'root', type: 'text', text: 'x' });
  assert.deepEqual(evaluateSemantics(view, { nodes: [{ id: 'root', action: 'save', bindings: { value: '/x' } }, { id: 'gone' }] }).failures, ['root: action mismatch', 'root: binding value mismatch', 'gone: missing node']);
  assert.equal(validateView(view, initialCatalog).ok, true);
});

test('a lines prompt quotes a catalog name with spaces and shows examples only of roles that have some', () => {
  const catalog: LyraGenCatalog = { id: 'my catalog', version: '1', components: { note: { tag: 'p', properties: {}, text: true, examples: [{ id: 'n', type: 'note', text: 'Hi' }] }, plain: { tag: 'p', properties: {} } } } as never;
  const prompt = buildLinesPrompt(catalog, { examples: true });
  assert.ok(prompt.includes('"my catalog" 1') && prompt.endsWith('note: note#n | Hi'), prompt.slice(-200));
});
