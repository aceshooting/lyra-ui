/** Messages, writes and actions the stable A2UI processor refuses, each with its code and without a change of the surface. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { A2uiProcessor, createA2uiCatalog, exportA2uiCatalog } from './a2ui.js';
import type { A2uiCatalog, A2uiFunctionDefinition, A2uiProcessorOptions, A2uiPropertyDefinition, A2uiResolvedNode } from './a2ui.js';
import type { JsonObject, LyraGenCatalog, LyraGenNode, LyraGenResult } from '../types.js';

const owner = { ownerId: 'agent' };
const dynamic = (schema: A2uiPropertyDefinition['schema']): A2uiPropertyDefinition => ({ schema, dynamic: true });
const toNode = (node: A2uiResolvedNode, children: readonly LyraGenNode[]): LyraGenNode => ({ id: node.id, type: node.component, props: node.props, children });
const anything: A2uiPropertyDefinition['schema'] = { anyOf: [{ type: 'string' }, { type: 'number' }] };
const pure = (returnType: A2uiFunctionDefinition['returnType'], evaluate: NonNullable<A2uiFunctionDefinition['evaluate']>, args: A2uiFunctionDefinition['args'] = {}): A2uiFunctionDefinition => ({ args, returnType, evaluate });
const catalog: A2uiCatalog = {
  id: 'fixture', version: 'v0.9.1', viewCatalog: { id: 'fixture-view', version: '1' }, theme: { type: 'object', properties: { accent: { type: 'string' } } },
  components: {
    Text: { properties: { text: dynamic({ type: 'string' }), size: dynamic({ type: 'integer' }), any: dynamic(anything), box: dynamic({ type: 'object', properties: { x: { type: 'number' } } }),
      tags: { schema: { type: 'array', items: { type: 'string' }, maxItems: 3 }, dynamic: true, itemsDynamic: true }, fixed: { schema: { type: 'string' }, itemsDynamic: true }, loose: { schema: anything, itemsDynamic: true } }, required: ['text'], writable: ['text'], toNode },
    Column: { properties: {}, children: 'children', toNode },
    Button: { properties: {}, child: 'child', action: 'action', checks: true, toNode },
  },
  functions: {
    count: pure('number', () => 3), whatever: pure('any', () => 'x'), wrong: pure('number', () => 'three'), list: pure('array', () => 'x'), bag: pure('object', () => []), truth: pure('any', () => 'yes'),
    broken: pure('string', () => { throw new Error('secret detail'); }), nothing: pure('any', () => null), endless: pure('any', () => Number.POSITIVE_INFINITY),
    echo: { ...pure('any', args => String(args['value']), { value: dynamic({ type: 'string' }) }), required: ['value'] },
    save: { args: { value: dynamic({ type: 'string' }) }, returnType: 'void', effect: 'host' },
  },
};
const version = 'v0.9.1';
const processor = (options: Partial<A2uiProcessorOptions> = {}): A2uiProcessor => new A2uiProcessor({ catalogs: [catalog], ...options });
const codeOf = (result: LyraGenResult<unknown>): string => (result.ok ? 'ok' : result.diagnostics[0]!.code);
const create = (p: A2uiProcessor, extra: object = {}) => p.process({ version, createSurface: { surfaceId: 'main', catalogId: 'fixture', ...extra } }, owner);
const put = (p: A2uiProcessor, ...components: unknown[]) => p.process({ version, updateComponents: { surfaceId: 'main', components } }, owner);
const data = (p: A2uiProcessor, value: unknown, path: unknown = '/') => p.process({ version, updateDataModel: { surfaceId: 'main', path, value } }, owner);
const ready = (...components: unknown[]): A2uiProcessor => { const p = processor(); assert.equal(codeOf(create(p)), 'ok'); if (components.length) assert.equal(codeOf(put(p, ...components)), 'ok'); return p; };
const root = (p: A2uiProcessor): A2uiResolvedNode => { const result = p.resolveSurface('main'); assert.ok(result.ok && result.value.root); return result.value.root; };
const text = (extra: object = {}) => ({ id: 'root', component: 'Text', text: 'x', ...extra });
const button = (extra: object = {}) => ({ id: 'root', component: 'Button', ...extra });
const event = (context: object) => button({ action: { event: { name: 'go', context } } });

test('a processor refuses catalogs and limits it cannot keep', () => {
  const cases: Partial<A2uiProcessorOptions>[] = [
    { catalogs: [catalog, catalog] }, { catalogs: [{ ...catalog, id: '' }] }, { catalogs: [{ ...catalog, version: 'v1' as never }] }, { maxSurfaces: 0 }, { maxComponents: 1.5 }, { qualifiedCatalogIds: ['other'] },
    { catalogs: [{ ...catalog, functions: { f: { args: {}, returnType: 'number' } } }] }, { catalogs: [{ ...catalog, functions: { f: { args: {}, returnType: 'number', effect: 'host' } } }] },
  ];
  for (const options of cases) assert.throws(() => processor(options), TypeError);
});

test('creation checks the surface, its catalog, theme and options', () => {
  const cases: [object, string][] = [
    [{ surfaceId: '' }, 'a2ui-shape'], [{ catalogId: 'other' }, 'a2ui-catalog'], [{ theme: { accent: 7 } }, 'a2ui-schema'], [{ sendDataModel: 'yes' }, 'a2ui-shape'], [{ theme: { accent: 'red' } }, 'ok'], [{ surfaceId: 'second' }, 'a2ui-limit'],
  ];
  const p = processor({ maxSurfaces: 1 });
  assert.equal(codeOf(p.process({ version, createSurface: { surfaceId: 'main', catalogId: 'fixture' } }, { ...owner, expectedRevision: 0 })), 'a2ui-revision');
  for (const [extra, code] of cases) assert.equal(codeOf(create(p, extra)), code, JSON.stringify(extra));
  assert.deepEqual(p.getSurface('main')!.theme, { accent: 'red' });
  assert.equal(p.getSurface('other'), undefined);
  const plain = new A2uiProcessor({ catalogs: [{ id: 'fixture', version, viewCatalog: catalog.viewCatalog, components: {} }] });
  assert.equal(codeOf(create(plain, { theme: {} })), 'a2ui-unsupported-theme');
});

test('every malformed component is refused by its code and the surface stays as it was', () => {
  const p = ready(text());
  const before = p.getSurface('main');
  const cases: [unknown, string][] = [
    [text({ component: 'Video' }), 'a2ui-unsupported-component'], [{ id: 'root', component: 'Text' }, 'a2ui-required'], [text({ text: { path: 7 } }), 'a2ui-pointer'], [text({ text: { path: '/~2' } }), 'a2ui-pointer'],
    [text({ text: { call: 'count' } }), 'a2ui-function-type'], [text({ text: { call: 'nope' } }), 'a2ui-unsupported-function'], [text({ text: { call: 'echo' } }), 'a2ui-function-argument'],
    [text({ size: { call: 'count', returnType: 'string' } }), 'a2ui-function-type'], [text({ size: 'big' }), 'a2ui-schema'], [text({ tags: ['a', 'b', 'c', 'd'] }), 'a2ui-schema'], [text({ size: { call: 'wrong' } }), 'a2ui-function-type'],
    [text({ any: { call: 'list' } }), 'a2ui-function-type'], [text({ any: { call: 'bag' } }), 'a2ui-function-type'], [text({ any: { call: 'endless' } }), 'a2ui-json'], [text({ text: { call: 'broken' } }), 'a2ui-processing'],
    [{ id: 'root', component: 'Column', children: ['a', 'a'] }, 'a2ui-duplicate-child'], [{ id: 'root', component: 'Column', children: { componentId: 'a' } }, 'a2ui-pointer'],
    [button({ checks: 'none' }), 'a2ui-checks'], [button({ checks: [{ condition: true }] }), 'a2ui-checks'], [button({ checks: [{ message: 'no' }] }), 'a2ui-checks'], [button({ checks: [{ condition: { call: 'truth' }, message: 'no' }] }), 'a2ui-checks'],
    [event({ a: null }), 'a2ui-action-context'], [event({ a: { b: 1 } }), 'a2ui-action-context'], [event({ a: { path: 7 } }), 'a2ui-pointer'], [event({ a: { call: 'save' } }), 'a2ui-function-effect'],
  ];
  for (const [component, code] of cases) assert.equal(codeOf(put(p, component)), code, JSON.stringify(component));
  assert.equal(codeOf(put(p)), 'a2ui-shape');
  assert.doesNotMatch(JSON.stringify(put(p, text({ text: { call: 'broken' } }))), /secret/u);
  assert.deepEqual(p.getSurface('main'), before);
});

test('literals, lists and function results of every type reach the resolved props', () => {
  const p = ready(text({ any: { call: 'whatever' }, size: { call: 'count' }, box: { x: 1 }, tags: ['a', { path: '/b' }], text: { path: '/shape' } }));
  assert.deepEqual(root(p).props, { any: 'x', size: 3, box: { x: 1 }, text: '' });
  assert.equal(codeOf(data(p, { b: 'B', shape: { deep: true } })), 'ok');
  assert.deepEqual(root(p).props, { any: 'x', size: 3, box: { x: 1 }, tags: ['a', 'B'], text: '{"deep":true}' });
});

test('data paths create what they need, a scalar has no members and a template needs an array', () => {
  const p = ready();
  const cases: [unknown, unknown, string][] = [
    ['x', 7, 'a2ui-pointer'], ['x', 'relative', 'a2ui-pointer'], ['x', '/rows/0/cells/1', 'ok'], ['y', '/rows/0/cells/1/z', 'a2ui-pointer'], ['x', '/grid/0/0', 'ok'], ['x', '/rows/first', 'a2ui-pointer'],
  ];
  for (const [value, path, code] of cases) assert.equal(codeOf(data(p, value, path)), code, String(path));
  const { data: state } = p.getSurface('main')! as unknown as { data: { rows: { cells: unknown[] }[]; grid: unknown[][] } };
  assert.equal(state.rows[0]!.cells[1], 'x');
  assert.deepEqual(state.grid, [['x']]);
  assert.equal(codeOf(put(p, { id: 'root', component: 'Column', children: { componentId: 'item', path: '/grid' } }, { ...text(), id: 'item', text: { path: '' } })), 'ok');
  assert.deepEqual(root(p).children.map(child => child.props['text']), ['["x"]']);
  assert.equal(codeOf(data(p, 'scalar', '/grid')), 'a2ui-template');
  assert.equal(codeOf(data(p, null)), 'ok');
  assert.equal(codeOf(data(p, 1, '/fresh')), 'ok');
  assert.equal(codeOf(p.process({ version, updateDataModel: { surfaceId: 'main' } }, owner)), 'ok');
  assert.deepEqual(p.getSurface('main')!.data, {});
});

test('nesting, counts and data beyond the limits of the host are refused', () => {
  const column = (id: string, ...children: string[]) => ({ id, component: 'Column', children });
  const chain = (ids: readonly string[]) => ids.map((id, index) => column(id, ...ids.slice(index + 1, index + 2)));
  const cases: [Partial<A2uiProcessorOptions>, unknown[], string][] = [
    [{ maxComponents: 1 }, chain(['root', 'a']), 'a2ui-limit'], [{ limits: { maxComponents: 1 } }, chain(['root', 'a']), 'limit.components'], [{ limits: { maxComponentDepth: 1 } }, chain(['root', 'a']), 'limit.component-depth'],
    [{ limits: { maxDepth: 6 } }, chain(['root', 'a', 'b', 'c', 'd', 'e', 'f', 'g']), 'a2ui-limit'], [{ limits: { maxDepth: 6 } }, chain(['root', 'a', 'b', 'c', 'd', 'e', 'f', 'g']).reverse(), 'a2ui-limit'],
  ];
  for (const [options, components, code] of cases) { const p = processor(options); create(p); assert.equal(codeOf(put(p, ...components)), code, JSON.stringify(options)); }
});

test('writes and actions need a current revision, a rendered instance and something to act on', async () => {
  const context = (revision: number) => ({ ...owner, expectedRevision: revision });
  const host = { authorize: () => true, execute: () => undefined };
  const p = ready();
  assert.equal(codeOf(p.writeBinding('main', 'none', 'text', 'x', context(0))), 'a2ui-instance');
  assert.equal(codeOf(p.toView('main')), 'a2ui-pending-root');
  assert.equal(codeOf(p.resolveSurface('gone')), 'a2ui-unknown-surface');
  assert.equal(codeOf(put(p, text({ text: { path: '/' }, size: 1 }))), 'ok');
  const id = root(p).id;
  for (const revision of [-1, 0.5]) {
    assert.equal(codeOf(p.writeBinding('main', id, 'text', 'x', context(revision))), 'a2ui-revision');
    assert.equal(codeOf(p.createAction('main', id, context(revision))), 'a2ui-revision');
    assert.equal(codeOf(await p.executeLocalAction('main', id, context(revision), host)), 'a2ui-revision');
  }
  assert.equal(codeOf(p.writeBinding('main', id, 'size', 2, context(1))), 'a2ui-binding');
  assert.equal(codeOf(p.createAction('main', id, context(1), 'yesterday')), 'a2ui-timestamp');
  assert.equal(codeOf(p.writeBinding('main', id, 'text', 'whole', context(1))), 'ok');
  assert.equal(p.getSurface('main')!.data, 'whole');
  const sending = processor();
  create(sending, { sendDataModel: true });
  put(sending, text({ text: { path: '/' } }));
  assert.equal(codeOf(sending.writeBinding('main', root(sending).id, 'text', 'whole', context(1))), 'a2ui-data-model');
});

test('a local action waits for its arguments and answers without a value when it returns none', async () => {
  const p = ready(button({ action: { functionCall: { call: 'echo', args: { value: { path: '/name' } } } } }));
  const host = { authorize: () => true, execute: () => undefined };
  const run = (revision: number) => p.executeLocalAction('main', root(p).id, { ...owner, expectedRevision: revision }, host);
  assert.equal(codeOf(await run(1)), 'a2ui-pending-binding');
  data(p, 'Ada', '/name');
  assert.equal(((await run(2)) as { value: { value: unknown } }).value.value, 'Ada');
  assert.equal(codeOf(put(p, button({ action: { event: { name: 'plain' } } }))), 'ok');
  assert.deepEqual(root(p).action, { name: 'plain', payload: {} });
});

test('the exported catalog describes children, checks, functions and lists of dynamic values', () => {
  const exported = exportA2uiCatalog(catalog) as unknown as { components: Record<string, { properties: Record<string, JsonObject> }>; functions: Record<string, { properties: { args: JsonObject } }> };
  assert.match(JSON.stringify(exported.components['Button']!.properties['child']), /ComponentId/u);
  assert.match(JSON.stringify(exported.components['Button']!.properties['checks']), /CheckRule/u);
  const { tags, fixed, loose } = exported.components['Text']!.properties;
  assert.match(JSON.stringify((tags!['oneOf'] as JsonObject[])[0]!['items']), /DataBinding/u);
  assert.deepEqual([fixed, loose], [{ type: 'string' }, anything]);
  assert.deepEqual(exported.functions['echo']!.properties.args['required'], ['value']);
});

test('a view catalog keeps its names apart from the protocol, and local actions need a host converter', () => {
  const view = (properties: object): LyraGenCatalog => ({ id: 'own', version: '1', components: { box: { tag: 'div', properties: properties as never, text: true } } });
  assert.throws(() => createA2uiCatalog(view({ action: { type: 'string' } })), TypeError);
  const { components } = createA2uiCatalog(view({ tone: { type: 'string' } }));
  const node: A2uiResolvedNode = { id: 'i', sourceComponentId: 'root', scope: '', component: 'box', props: { tone: 'info' }, children: [], bindings: {}, checkErrors: [] };
  assert.deepEqual(components['box']!.toNode(node, []), { id: 'i', type: 'box', props: { tone: 'info' } });
  assert.deepEqual(components['box']!.toNode({ ...node, bindings: { tone: '/tone' } }, []).bindings, { tone: '/tone' });
  assert.throws(() => components['box']!.toNode({ ...node, localAction: { name: 'save' } }, []), /authorized dispatcher/u);
});

test('nested function calls stop at the depth limit, and protocol state keeps its limits', () => {
  let value: unknown = 'x'; for (let depth = 0; depth < 12; depth++) value = { call: 'echo', args: { value } };
  const p = processor({ limits: { maxDepth: 10 } }); assert.equal(codeOf(create(p)), 'ok');
  const created = p.getSurface('main');
  assert.equal(codeOf(put(p, text({ any: value }))).startsWith('a2ui-'), true);
  assert.deepEqual(p.getSurface('main'), created, 'a refused update changes nothing, the revision included');
  const small = processor({ limits: { maxStringLength: 40 } }); create(small);
  assert.equal(codeOf(data(small, 'y'.repeat(41))).startsWith('a2ui-'), true);
  assert.notEqual(codeOf(data(ready(), { deep: () => 1 })), 'ok');
});

test('a function the host withdraws or replaces no longer runs for a surface that already uses it', () => {
  const functions: Record<string, A2uiFunctionDefinition> = { ...catalog.functions };
  const p = new A2uiProcessor({ catalogs: [{ ...catalog, functions }] });
  assert.deepEqual([codeOf(create(p)), codeOf(put(p, text({ any: { call: 'whatever' } })))], ['ok', 'ok']);
  delete functions['whatever'];
  assert.equal(codeOf(p.resolveSurface('main')), 'a2ui-unsupported-function');
  functions['whatever'] = { args: {}, returnType: 'any', effect: 'host' };
  assert.equal(codeOf(p.resolveSurface('main')), 'a2ui-function-effect');
});
