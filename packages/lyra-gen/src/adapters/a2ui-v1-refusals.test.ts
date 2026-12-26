/** Messages the candidate A2UI processor refuses, each with the path it names, and what it accepts next to them. */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { JsonObject, LyraGenCatalog } from '../types.js';
import { A2uiV1Processor, a2uiV1RendererCapabilities, createA2uiV1Catalog, exportA2uiV1Catalog } from './a2ui-v1.js';
import type { A2uiV1ProcessorOptions, A2uiV1ProcessResult } from './a2ui-v1.js';

const owner = { ownerId: 'agent' };
const viewCatalog: LyraGenCatalog = {
  id: 'fixture', version: '1', actions: { go: { payload: { type: 'object', properties: {} } } }, components: {
    stack: { tag: 'div', properties: {}, children: true }, text: { tag: 'p', properties: { size: { type: 'string', enum: ['s', 'm'] } }, text: true },
    button: { tag: 'button', properties: { label: { type: 'string' }, tone: { type: 'object', properties: {} } }, required: ['label'], accessibleName: { required: true, properties: ['label'] }, events: ['click'] },
    link: { tag: 'a', properties: { href: { type: 'string' } }, urlSinks: { href: { kind: 'resource' } as never } },
  },
};
const wire = createA2uiV1Catalog(viewCatalog, { catalogId: 'wire' });
const processor = (options: Partial<A2uiV1ProcessorOptions> = {}): A2uiV1Processor => new A2uiV1Processor({ viewCatalog, catalogs: [wire], ...options });
const create = (p: A2uiV1Processor, extra: object = {}) => p.process({ version: '1.0', createSurface: { surfaceId: 's', catalogId: 'wire', ...extra } }, owner);
const put = (p: A2uiV1Processor, ...components: unknown[]) => p.process({ version: '1.0', updateComponents: { surfaceId: 's', components } }, owner);
const data = (p: A2uiV1Processor, path: unknown, value: unknown) => p.process({ version: '1.0', updateDataModel: { surfaceId: 's', path, value } }, owner);
/** `ok`, or the code and path of the answer to the agent. */
const answer = (result: A2uiV1ProcessResult): string => (result.ok ? 'ok' : `${result.error.error.code} ${result.error.error.path ?? ''}`.trim());
const ready = (...components: unknown[]): A2uiV1Processor => { const p = processor(); assert.equal(answer(create(p)), 'ok'); if (components.length) assert.equal(answer(put(p, ...components)), 'ok'); return p; };
const button = (extra: object = {}) => ({ id: 'root', component: 'button', label: 'Go', ...extra });
const bad = 'VALIDATION_FAILED';

test('catalogs and processors refuse names, roles and limits outside the profile', () => {
  const withProperty = (key: string): LyraGenCatalog => ({ ...viewCatalog, components: { box: { tag: 'div', properties: { [key]: { type: 'string' } } } } });
  for (const key of ['not-a-name', 'action']) assert.throws(() => createA2uiV1Catalog(withProperty(key)), TypeError);
  const components = wire.components;
  const cases: Partial<A2uiV1ProcessorOptions>[] = [
    { maxSurfaces: 0 }, { catalogs: [wire, wire] }, { catalogs: [{ ...wire, viewCatalog: { id: 'other', version: '1' } }] },
    { catalogs: [{ ...wire, components: { Surface: components['text']! } }] }, { catalogs: [{ ...wire, components: { text: { ...components['text']!, role: 'gone' } } }] },
  ];
  for (const options of cases) assert.throws(() => processor(options), TypeError);
  assert.throws(() => processor().process({}, { ownerId: '' }), TypeError);
  assert.equal(processor().getSurface('s'), undefined);
  assert.deepEqual(a2uiV1RendererCapabilities(processor(), ['wire', 'wire']), { '1.0': { supportedCatalogIds: ['wire'] } });
  assert.throws(() => a2uiV1RendererCapabilities(processor(), ['other']), TypeError);
  const exported = exportA2uiV1Catalog(wire) as unknown as { components: { link: { properties: { href: JsonObject } } } };
  assert.deepEqual(exported.components.link.properties.href, { type: 'string' });
});

test('creation checks the identity, the options, the metadata and the budgets', () => {
  const cases: [object, string][] = [
    [{ surfaceId: 'no spaces' }, '/surfaceId'], [{ sendDataModel: 'yes' }, '/sendDataModel'], [{ metadata: 7 }, '/metadata'], [{ metadata: { extensions: { 'not-a-name': 1 } } }, '/metadata/extensions/not-a-name'], [{ metadata: { other: 1 } }, '/metadata/other'], [{ components: [] }, '/components'],
  ];
  const p = processor({ maxSurfaces: 1, maxSurfaceLifetimes: 2 });
  for (const [extra, path] of cases) assert.equal(answer(create(p, extra)), `${bad} /createSurface${path}`);
  assert.equal(answer(p.process({ version: '1.0', createSurface: { surfaceId: 's' } }, { ...owner, expectedRevision: 0 })), 'INTEGRITY_ERROR');
  assert.equal(answer(create(p, { metadata: { extensions: { vendor: { a: 1 } } } })), 'ok');
  assert.deepEqual(p.getSurface('s')!.metadata, { extensions: { vendor: { a: 1 } } });
  assert.equal(answer(create(p, { surfaceId: 't' })), `${bad} /createSurface/surfaceId`);
  for (const [surfaceId, code] of [['t', 'ok'], ['u', `${bad} /createSurface/surfaceId`]] as const) {
    p.process({ version: '1.0', deleteSurface: { surfaceId: p.surfaceIds[0] } }, owner);
    assert.equal(answer(create(p, { surfaceId, metadata: {} })), code);
  }
});

test('each malformed component is refused at the member that is wrong', () => {
  const p = ready();
  const cases: [unknown, string][] = [
    [{ id: 'root', component: 'button' }, '/0/label'], [button({ '@accessibility': { label: 'Go', description: 'x' } }), '/0/@accessibility/description'], [button({ '@accessibility': { live: 'polite' } }), '/0/@accessibility/live'],
    [button({ '@metadata': { extensions: [] } }), '/0/@metadata/extensions'], [button({ tone: { '@x': 1 } }), '/0/tone'], [button({ label: { '@path': 7 } }), '/0/label'], [button({ label: { '@path': '/~2' } }), '/0/label'], [button({ label: { '@path': '/__proto__' } }), '/0/label'],
    [{ id: 'root', component: 'link', href: { '@path': '/url' } }, '/0/href'], [{ id: 'root', component: 'stack', children: ['a', 'a'] }, '/0/children/1'],
    [{ id: 'root', component: 'stack', children: { componentId: 'root', path: '/x' } }, '/0/children/componentId'], [{ id: 'root', component: 'stack', children: { componentId: 'a' } }, '/0/children/path'],
    ...([[null, 'a'], [{ '@call': 'f' }, 'a'], [{ '@path': 7 }, 'a'], [{ '@other': 1 }, 'a']] as const).map(([value, key]): [unknown, string] => [button({ action: { event: { name: 'go', context: { [key]: value } } } }), `/0/action/event/context/${key}`]),
  ];
  for (const [component, path] of cases) assert.equal(answer(put(p, component)), `${bad} /updateComponents/components${path}`, JSON.stringify(component));
  assert.equal(answer(p.process({ version: '1.0', updateComponents: { surfaceId: 's' } }, owner)), `${bad} /updateComponents/components`);
  assert.equal(answer(put(p, button({ '@accessibility': { live: 'off', hidden: false }, '@metadata': {}, action: { event: { name: 'go' } }, tone: { plain: 1 } }))), `${bad} /updateComponents/components/0/tone`);
  assert.equal(answer(put(p, button({ '@accessibility': { live: 'off', hidden: false }, '@metadata': {}, action: { event: { name: 'go' } } }))), 'ok');
  const view = p.toView('s');
  assert.deepEqual(view.ok && view.value.root.action, { name: 'go', payload: {} });
});

test('data writes create containers, keep arrays without gaps and leave an unchanged model alone', () => {
  const p = ready();
  const path = `${bad} /updateDataModel/path`;
  const cases: [unknown, unknown, string][] = [
    [7, 1, path], ['relative', 1, path], ['/rows/0/name', 'a', 'ok'], ['/rows/2/name', 'c', path], ['/rows/5', 'c', path], ['/rows/first', 'c', path], ['/rows/1', { cells: [] }, 'ok'], ['/rows/1/cells/0/0', 'x', 'ok'], ['/rows/1/cells/0/0', null, path],
    ['/rows/0/name/first', 1, path], ['/rows/7/name', null, 'ok'], ['/rows/0/gone', null, 'ok'], ['/rows/0/gone/deeper', null, 'ok'], ['/rows/2/0', 'z', 'ok'], ['/rows/3/name', 'd', 'ok'], ['', { whole: true }, 'ok'], ['/whole', null, 'ok'],
  ];
  const states: unknown[] = [];
  for (const [at, value, expected] of cases) { assert.equal(answer(data(p, at, value)), expected, String(at)); states.push(p.getSurface('s')!.data); }
  assert.deepEqual(states[14], { rows: [{ name: 'a' }, { cells: [['x']] }, ['z'], { name: 'd' }] });
  assert.deepEqual(states.at(-1), {});
});

test('budgets hold for components, nesting, instances and the accumulated data', () => {
  const chain = ['root', 'a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, index, ids) => ({ id, component: 'stack', children: ids.slice(index + 1, index + 2) }));
  const template = [{ id: 'root', component: 'stack', children: { componentId: 'item', path: '/rows' } }, { id: 'item', component: 'text', text: { '@path': '' } }];
  const at = '/updateComponents/components';
  const cases: [Partial<A2uiV1ProcessorOptions>, unknown[], string][] = [
    [{ maxComponents: 1 }, chain.slice(0, 2), at], [{ limits: { maxDepth: 6 } }, chain, `${at}/7`], [{ limits: { maxDepth: 6 } }, [...chain].reverse(), `${at}/6`], [{ maxInstances: 2 }, template, `${at}/1`],
    [{}, [{ ...template[0], children: { componentId: 'item', path: '/one' } }, template[1]], `${at}/0/children/path`],
    [{ limits: { maxDepth: 6 } }, [template[0], { ...template[1], text: { '@path': 'a/b/c/d/e' } }], ''],
  ];
  for (const [options, components, path] of cases) {
    const p = processor(options);
    assert.equal(answer(create(p, { dataModel: { rows: ['x', 'y'], one: 1 } })), 'ok');
    assert.equal(answer(put(p, ...components)), `${bad} ${path}`.trim(), JSON.stringify(options));
  }
  const p = processor({ limits: { maxNodes: 14 } });
  create(p);
  const answers = Array.from({ length: 9 }, (_, index) => answer(data(p, `/k${index}`, { a: 1 })));
  assert.equal(answers[0], 'ok');
  assert.equal(answers.at(-1), `${bad} /updateDataModel/value`);
});

test('bindings read through arrays, and a value that is no array is no template', () => {
  const p = ready({ id: 'root', component: 'stack', children: ['a', 'b', 'c'] }, ...['/rows/0', '/rows/first', '/rows/0/name'].map((path, index) => ({ id: 'abc'[index], component: 'text', text: { '@path': path } })));
  data(p, '/rows', ['x']);
  const view = p.toView('s');
  assert.deepEqual(view.ok && view.value.root.children!.map(node => node.text), ['x', undefined, undefined]);
});

test('a view the catalog refuses names the component and the member it came from', () => {
  // The nodes a template makes count toward the view's limits, which name no component.
  const many = processor({ limits: { maxNodes: 60 } });
  assert.equal(answer(create(many, { dataModel: { rows: Array.from({ length: 12 }, () => 'x') } })), 'ok');
  assert.equal(answer(put(many, { id: 'root', component: 'stack', children: { componentId: 'row', path: '/rows' } }, { id: 'row', component: 'text', text: 'Row' })), 'ok');
  const large = many.toView('s');
  assert.equal(!large.ok && large.error?.error.path, '/components/row', JSON.stringify(large));
  const cases: [unknown[], string][] = [
    [[button({ action: { event: { name: 'gone' } } })], '/components/root/action'], [[{ id: 'root', component: 'stack', children: ['deep'] }, button({ id: 'deep', action: { event: { name: 'gone' } } })], '/components/deep/action'],
    [[{ id: 'root', component: 'button', label: { '@path': '/missing' } }], '/components/root'],
  ];
  for (const [components, path] of cases) {
    const result = ready(...components).toView('s');
    assert.equal(!result.ok && result.error?.error.path?.startsWith(path), true, JSON.stringify(result));
  }
});

test('a change that breaks a component sent earlier names the list, and a withdrawn component or a failing host context is refused', () => {
  const p = processor();
  create(p, { dataModel: { good: [{ size: 's' }], wrong: [{ size: 7 }] } });
  const list = (path: string) => ({ id: 'root', component: 'stack', children: { componentId: 'item', path } });
  assert.equal(answer(put(p, list('/good'), { id: 'item', component: 'text', text: 'x', size: { '@path': 'size' } })), 'ok');
  assert.equal(answer(put(p, list('/wrong'))), `${bad} /updateComponents/components`);

  const components = { ...wire.components };
  const changing = processor({ catalogs: [{ ...wire, components }] });
  create(changing); put(changing, button());
  const { label } = components['button']!.properties;
  const refusal = () => { const view = changing.toView('s'); return [view.ok, view.diagnostics.map(item => [item.code, item.path])]; };
  components['button'] = { ...components['button']!, properties: { label: { ...label!, schema: { type: 'number' } } } };
  assert.deepEqual(refusal(), [false, [[bad, '/components/root/label']]]);
  delete components['button'];
  assert.deepEqual(refusal(), [false, [[bad, '/components/root']]]);

  const hostile = { ownerId: 'agent', get expectedRevision(): number { throw new Error('secret detail'); } };
  const refused = processor().process({ version: '1.0', createSurface: { surfaceId: 's', catalogId: 'wire' } }, hostile);
  assert.equal(refused.ok, false);
  assert.doesNotMatch(JSON.stringify(refused), /secret/u);
});

test('nested @call, @path, reserved @ keys and nested action-context null are rejected recursively', () => {
  const mapOf = (additionalProperties: import('../types.js').LyraGenSchema): import('../types.js').LyraGenSchema => ({
    type: 'object',
    properties: {},
    additionalProperties,
    maxProperties: 16,
    propertyNames: { maxLength: 64 },
  });
  const openCatalog: LyraGenCatalog = {
    id: 'nested',
    version: '1',
    actions: { run: { payload: mapOf({ type: 'string' }) } },
    components: {
      box: {
        tag: 'div',
        properties: {
          label: { type: 'string' },
          data: mapOf({ anyOf: [{ type: 'string' }, mapOf({ type: 'string' }), { type: 'array', items: mapOf({ type: 'string' }) }] }),
        },
        required: ['label'],
        events: ['click'],
      },
    },
  };
  const openWire = createA2uiV1Catalog(openCatalog, { catalogId: 'open-wire' });
  const p = new A2uiV1Processor({ viewCatalog: openCatalog, catalogs: [openWire] });
  assert.equal(answer(p.process({ version: '1.0', createSurface: { surfaceId: 's', catalogId: 'open-wire' } }, owner)), 'ok');
  const send = (component: object) => answer(p.process({ version: '1.0', updateComponents: { surfaceId: 's', components: [component] } }, owner));

  // Nested @call, @path, and reserved @ keys inside component properties (objects and arrays).
  assert.equal(send({ id: 'root', component: 'box', label: 'A', data: { inner: { '@call': 'evil' } } }), `${bad} /updateComponents/components/0/data/inner`);
  assert.equal(send({ id: 'root', component: 'box', label: 'A', data: { inner: { '@path': '/secret' } } }), `${bad} /updateComponents/components/0/data/inner`);
  assert.equal(send({ id: 'root', component: 'box', label: 'A', data: { inner: { '@reserved': 'x' } } }), `${bad} /updateComponents/components/0/data/inner`);
  assert.equal(send({ id: 'root', component: 'box', label: 'A', data: { list: [{ '@call': 'evil' }] } }), `${bad} /updateComponents/components/0/data/list/0`);
  assert.equal(send({ id: 'root', component: 'box', label: 'A', data: { list: [{ '@path': '/x' }] } }), `${bad} /updateComponents/components/0/data/list/0`);

  // Nested @call, @path, reserved @ keys, and null inside action.event.context.
  const withCtx = (wrapped: unknown) => ({ id: 'root', component: 'box', label: 'A', action: { event: { name: 'run', context: { wrapped } } } });
  assert.equal(send(withCtx({ inner: { '@call': 'evil' } })), `${bad} /updateComponents/components/0/action/event/context/wrapped/inner`);
  assert.equal(send(withCtx({ inner: { '@path': '/secret' } })), `${bad} /updateComponents/components/0/action/event/context/wrapped/inner`);
  assert.equal(send(withCtx({ inner: { '@bad': 1 } })), `${bad} /updateComponents/components/0/action/event/context/wrapped/inner`);
  assert.equal(send(withCtx({ inner: null })), `${bad} /updateComponents/components/0/action/event/context/wrapped/inner`);
  assert.equal(send(withCtx([null])), `${bad} /updateComponents/components/0/action/event/context/wrapped/0`);
  assert.equal(send(withCtx([{ '@call': 'evil' }])), `${bad} /updateComponents/components/0/action/event/context/wrapped/0`);

  // Escaped @@ literal keys remain allowed, and deep literal nesting beyond maxDepth is rejected.
  assert.equal(send({ id: 'root', component: 'box', label: 'A', data: { inner: { '@@literal': 'ok' } } }), 'ok');
  const shallow = new A2uiV1Processor({ viewCatalog: openCatalog, catalogs: [openWire], limits: { maxDepth: 4 } });
  assert.equal(answer(shallow.process({ version: '1.0', createSurface: { surfaceId: 'd', catalogId: 'open-wire' } }, owner)), 'ok');
  const deepAction = shallow.process({
    version: '1.0',
    updateComponents: {
      surfaceId: 'd',
      components: [{ id: 'root', component: 'box', label: 'A', action: { event: { name: 'run', context: { a: { b: { c: { d: { e: 'x' } } } } } } } }],
    },
  }, owner);
  assert.equal(deepAction.ok, false);
});
