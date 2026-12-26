import assert from 'node:assert/strict';
import test from 'node:test';
import { createA2uiCatalog } from './adapters/a2ui.js';
import { A2uiV1Processor, createA2uiV1Catalog } from './adapters/a2ui-v1.js';
import { freeze } from './catalog-core.js';
import { createCatalog, dashboardCatalog, initialCatalog, subsetCatalog } from './catalog.js';
import { expandKpiRow } from './catalogs/blocks.js';
import { chartExtraRoles } from './catalogs/charts-extra.js';
import { technicalAnswerRoles } from './catalogs/answers-technical.js';
import { trackerProperties } from './catalogs/series-colors.js';
import { exportPrintableHtml, exportViewData } from './data-export.js';
import { summarizeFailureCategories } from './diagnostics.js';
import { createDefaultFunctions } from './functions.js';
import { encodeLines, parseLines } from './lines.js';
import { createMockQueryProvider, mockLiveData } from './mock-data.js';
import { createModelContext, MODEL_CONTEXT_REDACTED } from './model-context.js';
import { exportCatalogJsonSchema, exportCatalogSchemaForProfile } from './prompts.js';
import { resolveReferences } from './references.js';
import { createSurfaceState, restoreSnapshot, validateView } from './runtime.js';
import type { JsonObject, JsonValue, LyraGenCatalog, LyraGenNode, LyraGenView } from './types.js';

const ok = <T>(result: { ok: boolean; value?: T; diagnostics?: unknown }): T => { assert.equal(result.ok, true, JSON.stringify(result.diagnostics)); return (result as { value: T }).value; };
const wrap = (catalog: LyraGenCatalog, root: LyraGenNode, revision = 1): LyraGenView => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 's', revision, root });

test('round keeps every digit of a safe integer and sum fails on overflow', () => {
  const functions = createDefaultFunctions();
  assert.deepEqual(functions.call({ name: 'round', arguments: [Number.MAX_SAFE_INTEGER], locale: 'en' }), { ok: true, value: Number.MAX_SAFE_INTEGER, diagnostics: [] });
  assert.deepEqual(functions.call({ name: 'round', arguments: [-0.4], locale: 'en' }), { ok: true, value: 0, diagnostics: [] });
  assert.equal(functions.call({ name: 'sum', arguments: [Number.MAX_VALUE, Number.MAX_VALUE], locale: 'en' }).ok, false);
});

test('content policy failures are reported as security failures', () => {
  for (const code of ['content.url', 'content.navigation', 'content.field', 'content.url-binding', 'content.url-profile']) {
    assert.deepEqual(summarizeFailureCategories([{ code, path: '', message: '', severity: 'error' }]), ['security'], code);
  }
});

test('model context redacts private selection paths and mixed-case sensitive hints', () => {
  const field: LyraGenCatalog = { id: 'mc', version: '1', components: { field: { tag: 'input', properties: { type: { type: 'string' }, value: { type: 'string' } }, bindings: { value: { event: 'input', property: 'value' } } } } };
  const view = wrap(field, { id: 'pw', type: 'field', props: { type: 'PASSWORD' }, bindings: { value: '/pw' } });
  const state = createSurfaceState(view, { pw: 'hunter2' });
  const context = ok(createModelContext(view, state, { selection: { secret: 'token', kept: 1 }, private: ['/secret'] }));
  assert.equal((context.values as JsonObject)['pw'], MODEL_CONTEXT_REDACTED);
  assert.deepEqual(context.selection, { kept: 1 });
  const otp = wrap(field, { id: 'otp', type: 'field', props: { autoComplete: 'One-Time-Code' } as JsonObject, bindings: { value: '/otp' } });
  assert.equal((ok(createModelContext(otp, createSurfaceState(otp, { otp: '123456' }))).values as JsonObject)['otp'], MODEL_CONTEXT_REDACTED);
});

test('printable HTML never shows raw-text element content and prints checkbox state, not its form value', async () => {
  const script = ok(await exportPrintableHtml('<p>A</p><script/>alert(1)</script><style/>p{}</style><textarea/>hidden</textarea><p>B</p>'));
  assert.equal(script.includes('alert(1)') || script.includes('p{}') || script.includes('hidden'), false);
  assert.match(script, /<p>A<\/p><p>B<\/p>/u);
  const comment = ok(await exportPrintableHtml('<style><!-- </style><p>Shown</p>'));
  assert.match(comment, /<p>Shown<\/p>/u);
  const view = { version: '1', catalog: { id: 'x', version: '1' }, surfaceId: 's', revision: 1, root: { id: 'c', type: 'checkbox', props: { label: 'Agree', value: 'on' } } } as LyraGenView;
  const printed = ok(await exportPrintableHtml({ exportDisplayedView: () => view }));
  assert.match(printed, /Agree<\/span>: <span>✗/u);
});

test('radial-bar exports fall back to the shared maximum', () => {
  const view = { version: '1', catalog: { id: 'x', version: '1' }, surfaceId: 's', revision: 1, root: { id: 'r', type: 'radial-bar', props: { label: 'Goals', max: 100, segments: [{ label: 'Revenue', value: 82 }, { label: 'Own', value: 3, max: 10 }] } } } as LyraGenView;
  assert.deepEqual(ok(exportViewData(view))[0]!.rows, [['Revenue', 82, 100], ['Own', 3, 10]]);
});

test('Lines round-trips C1 controls and refuses properties that would read back as directives', () => {
  const catalog = createCatalog({ id: 'lines', version: '1', components: { note: { tag: 'p', properties: { title: { type: 'string' }, '@visible': { type: 'string' } }, text: true } } });
  const view = ok(validateView(wrap(catalog, { id: 'root', type: 'note', props: { title: 'a\u0085b\u009f' }, text: 'x\u0080y' }), catalog));
  const encoded = ok(encodeLines(view, catalog));
  assert.deepEqual(ok(parseLines(encoded, catalog, { surfaceId: 's', revision: 1 })).root, view.root);
  assert.equal(encodeLines(wrap(catalog, { id: 'root', type: 'note', props: { '@visible': 'x' } }), catalog).ok, false);
});

test('freeze terminates on cyclic data, and a required inherited name is not a declared property', () => {
  const cyclic: Record<string, unknown> = { a: 1 };
  cyclic['self'] = cyclic;
  assert.equal(Object.isFrozen(freeze(cyclic)), true);
  assert.throws(() => createCatalog({ id: 'c', version: '1', components: { note: { tag: 'p', properties: {}, required: ['toString'] } } }), /Unknown required property/u);
});

test('subsetCatalog refuses a role whose required children were all dropped', () => {
  const catalog = createCatalog({ id: 'sub', version: '1', components: {
    list: { tag: 'ul', properties: {}, children: ['item'], optionalChildren: ['item'], minChildren: 1 },
    item: { tag: 'li', properties: {}, text: true },
  } });
  assert.equal(subsetCatalog(catalog, ['list']).ok, false);
  assert.equal(subsetCatalog(catalog, ['list', 'item']).ok, true);
});

test('mock live data fills item reads anywhere in a repeat template, and a finished delay releases its abort listener', async () => {
  const catalog = initialCatalog;
  const view = ok(validateView(wrap(catalog, { id: 'root', type: 'stack', repeat: { items: '/rows', key: '/id', from: 'live' }, children: [
    { id: 'row', type: 'stack', children: [{ id: 'cell', type: 'stat', props: { label: 'x', value: '' }, itemReads: { value: '/name' } }] },
  ] }), catalog));
  const rows = (mockLiveData(view, catalog, { seed: 1, itemCount: 2 }) as JsonObject)['rows'] as JsonObject[];
  assert.equal(rows.length, 2);
  assert.notEqual(rows[0]!['name'], undefined);
  const queries = createCatalog({ ...initialCatalog, queries: { q: { params: { type: 'object', properties: {}, additionalProperties: false }, result: { type: 'object', properties: {}, additionalProperties: false } } } });
  const controller = new AbortController();
  let listeners = 0;
  const signal = controller.signal;
  const add = signal.addEventListener.bind(signal), remove = signal.removeEventListener.bind(signal);
  signal.addEventListener = ((...args: Parameters<typeof add>) => { listeners++; add(...args); }) as typeof add;
  signal.removeEventListener = ((...args: Parameters<typeof remove>) => { listeners--; remove(...args); }) as typeof remove;
  await createMockQueryProvider(queries, { latencyMs: 1 })({ name: 'q', params: {}, signal });
  assert.equal(listeners, 0);
});

test('a2ui catalogs keep URL sinks literal and the v1 processor deletes through arrays without writing', () => {
  const catalog = createCatalog({ id: 'media', version: '1', components: { image: { tag: 'img', properties: { src: { type: 'string' }, alt: { type: 'string' } }, urlSinks: { src: { kind: 'media', origins: ['https://cdn.example.test'] } } } } });
  const wire = createA2uiCatalog(catalog);
  assert.equal(wire.components['image']!.properties['src']!.dynamic, false);
  assert.equal(wire.components['image']!.properties['alt']!.dynamic, true);
  const viewCatalog = createCatalog({ id: 'v1', version: '1', components: { text: initialCatalog.components['text']! } });
  const processor = new A2uiV1Processor({ viewCatalog, catalogs: [createA2uiV1Catalog(viewCatalog, { catalogId: 'https://example.test/v1', roles: ['text'] })] });
  const owner = { ownerId: 'agent' };
  assert.equal(processor.process({ version: '1.0', createSurface: { surfaceId: 'd', catalogId: 'https://example.test/v1' } }, owner).ok, true);
  assert.equal(processor.process({ version: '1.0', updateDataModel: { surfaceId: 'd', path: '/arr', value: [] } }, owner).ok, true);
  assert.equal(processor.process({ version: '1.0', updateDataModel: { surfaceId: 'd', path: '/arr/0/foo', value: null } }, owner).ok, true);
  assert.deepEqual(processor.getSurface('d')!.data, { arr: [] });
});

test('catalog overlays: tracker quiet neutral alias paints a defined token, controls are interactive, timestamps reach epoch milliseconds', () => {
  const prepared = trackerProperties({ categories: [{ id: 'n', color: 'var(--lr-color-neutral-quiet)' }] }) as { categories: { color: string }[] };
  assert.equal(prepared.categories[0]!.color, 'var(--lr-color-neutral-fill-quiet)');
  assert.ok(chartExtraRoles['tracker']);
  const catalog = dashboardCatalog();
  for (const role of ['time-range', 'filter-bar', 'period-picker']) assert.equal(catalog.components[role]!.interactive, true, role);
  const span = { id: 'a', name: 'Request', kind: 'tool', startMs: 1_765_000_000_000, endMs: 1_765_000_000_250, status: 'success' };
  const traces = createCatalog({ id: 'trace', version: '1', components: { 'span-waterfall': technicalAnswerRoles['span-waterfall']! } });
  ok(validateView(wrap(traces, { id: 'w', type: 'span-waterfall', props: { label: 'Trace', spans: [span] } }), traces));
});

test('an expanded block keeps its visibility condition', () => {
  const expanded = expandKpiRow({ id: 'k', type: 'kpi-row', visible: { source: 'live', pointer: '/show', op: 'truthy' }, props: { items: [{ label: 'A', value: 1 }] } });
  assert.deepEqual(expanded.visible, { source: 'live', pointer: '/show', op: 'truthy' });
});

test('validation rejects stray reference members and labels unfit for the accessible-name property', () => {
  const catalog = createCatalog({
    id: 'strict', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      text: { tag: 'p', properties: { label: { type: 'string', maxLength: 8 } }, text: true, accessibleName: { required: false, properties: ['label'] } },
    },
  });
  const check = (node: LyraGenNode): boolean => validateView(wrap(catalog, { id: 'root', type: 'stack', children: [node] }), catalog).ok;
  assert.equal(check({ id: 't', type: 'text', text: 'x', computes: { label: { fn: 'formatNumber', arg: { source: 'live', pointer: '/n', op: 'truthy' } } } } as unknown as LyraGenNode), false);
  assert.equal(check({ id: 't', type: 'text', text: 'x', computes: { label: { fn: 'formatNumber', arg: { source: 'live', pointer: '/n' } } } }), true);
  assert.equal(check({ id: 't', type: 'text', text: 'x', a11y: { label: 'A label far too long' } }), false);
  assert.equal(check({ id: 't', type: 'text', text: 'x', a11y: { label: 'Short' } }), true);
});

test('exported schemas: role limits allow zero matches, repeats name items, labels need a name property, closed profile hides host-owned members', () => {
  const catalog = createCatalog({ id: 'schema', version: '1', components: {
    group: { tag: 'div', properties: {}, children: ['item'], childLimits: { item: { max: 2 } } },
    item: { tag: 'p', properties: {}, text: true },
  } });
  const defs = (exportCatalogJsonSchema(catalog, { inline: true }) as { $defs: Record<string, { properties: Record<string, JsonObject>; allOf?: JsonObject[] }> }).$defs;
  const groupRule = defs['group']!.allOf![0]!;
  const children = ((groupRule['then'] as JsonObject)['properties'] as JsonObject)['children'] as { allOf: JsonObject[] };
  assert.equal(children.allOf[0]!['minContains'], 0);
  assert.deepEqual(groupRule['else'], { required: ['children'], properties: { children: { minItems: 1, maxItems: 1 } } });
  assert.equal(((defs['group']!.properties['repeat'] as { properties: Record<string, JsonObject> }).properties['items'])!['minLength'], 1);
  assert.equal(Object.hasOwn((defs['item']!.properties['a11y'] as { properties: JsonObject }).properties, 'label'), false);
  const owned = createCatalog({ id: 'closed', version: '1', components: { note: { tag: 'p', properties: { title: { type: 'string' }, lang: { type: 'string' } }, defaults: { lang: 'en' }, hostOwned: ['lang'], text: true } } });
  assert.equal(JSON.stringify(ok(exportCatalogSchemaForProfile(owned, 'closed-json-v1'))).includes('"lang"'), false);
});

test('snapshots and references compare JSON structurally and admit each referenced entry once', () => {
  const view = ok(validateView({ version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 's', revision: 0, root: { id: 'root', type: 'stack', children: [{ id: 'name', type: 'input', props: { label: 'Name', value: 'A' }, bindings: { value: '/form/name' } }, { id: 'age', type: 'input', props: { label: 'Age', value: 'B' }, bindings: { value: '/form/age' } }] } }, initialCatalog));
  const state = createSurfaceState(view);
  const reordered = { ...state, values: { form: { age: 'B', name: 'A' } } };
  ok(restoreSnapshot({ version: '1', view, state: reordered }, initialCatalog));
  let reads = 0;
  const entry = { revision: 1, get value(): JsonValue { reads++; return { rows: [1, 2, 3] }; } };
  const resolved = resolveReferences({ a: { $ref: '@data:big#/rows' }, b: { $ref: '@data:big#/rows' } }, { data: new Map([['big', entry]]) });
  assert.deepEqual(ok(resolved), { a: [1, 2, 3], b: [1, 2, 3] });
  assert.equal(reads, 1);
});
