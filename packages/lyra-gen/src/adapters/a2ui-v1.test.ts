import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import Ajv2020Module from 'ajv/dist/2020.js';
import { createCatalog, dashboardCatalog, initialCatalog, mediaCatalog } from '../catalog.js';
const Ajv2020 = (Ajv2020Module as unknown as { readonly default?: typeof Ajv2020Module.default }).default ?? (Ajv2020Module as unknown as typeof Ajv2020Module.default);
import type { JsonObject, LyraGenCatalog, LyraGenNode } from '../types.js';
import { A2uiProcessor, createA2uiCatalog } from './a2ui.js';
import { A2UI_CANDIDATE_PROFILE } from './a2ui-candidate.js';
import { A2UI_V1_PROFILE, A2uiV1Processor, createA2uiV1Catalog, exportA2uiV1Catalog } from './a2ui-v1.js';
import type { A2uiV1ProcessResult } from './a2ui-v1.js';
import {
  dataCatalogId, dataRoles, fixtureAllowedParents, fixtureRoles, layoutCatalogId, layoutRoles, salesComponentUpdate,
  salesCreate, salesDataUpdate, salesSurface, unregisteredCatalogId, v1ErrorCases,
} from '../../test/fixtures/a2ui/v1.0-candidate/processor-cases.js';

const owner = { ownerId: 'sales-agent' };
const viewCatalog: LyraGenCatalog = createCatalog({
  id: 'lyra-v1-fixture', version: '1',
  components: Object.fromEntries(fixtureRoles.map(role => [role, initialCatalog.components[role]!])),
  actions: { 'review-figures': { payload: { type: 'object', properties: { total: { type: 'string' }, scope: { type: 'string' } }, required: ['total', 'scope'], additionalProperties: false } } },
});
const layout = createA2uiV1Catalog(viewCatalog, { catalogId: layoutCatalogId, roles: layoutRoles, allowedParents: fixtureAllowedParents });
const data = createA2uiV1Catalog(viewCatalog, { catalogId: dataCatalogId, roles: dataRoles, allowedParents: fixtureAllowedParents });
const processor = (): A2uiV1Processor => new A2uiV1Processor({ viewCatalog, catalogs: [layout, data] });

function accepted(result: A2uiV1ProcessResult): void {
  assert.equal(result.ok, true, result.ok ? '' : JSON.stringify(result.error));
}
function flatten(node: LyraGenNode): LyraGenNode[] { return [node, ...(node.children ?? []).flatMap(flatten)]; }

test('a v1.0 createSurface with an initial tree and mixed catalogs produces a validated view', () => {
  const p = processor();
  accepted(p.process(salesCreate, owner));
  const result = p.toView(salesSurface);
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  if (!result.ok) return;
  assert.deepEqual(result.value.catalog, { id: viewCatalog.id, version: viewCatalog.version });
  const nodes = flatten(result.value.root);
  assert.deepEqual(nodes.map(node => node.type), ['stack', 'heading', 'text', 'stat', 'table']);
  assert.equal(nodes[1]!.text, 'Quarterly sales');
  assert.deepEqual(nodes[3]!.props, { label: 'Total revenue', value: '1,204' });
  // The @accessibility label lands on the role's declared accessible-name property.
  assert.equal(nodes[4]!.props?.['caption'], 'Revenue by region');
  assert.deepEqual(nodes[4]!.props?.['rows'], [{ c0: 'North', c1: 700 }, { c0: 'South', c1: 504 }]);
});

test('component and data updates keep stable node identities and revisions advance', () => {
  const p = processor();
  accepted(p.process(salesCreate, owner));
  const first = p.toView(salesSurface);
  assert.ok(first.ok);
  const before = new Map(flatten(first.value.root).map(node => [node.type + (node.text ?? ''), node.id]));
  accepted(p.process(salesDataUpdate, owner));
  accepted(p.process(salesComponentUpdate, owner));
  const second = p.toView(salesSurface);
  assert.equal(second.ok, true, JSON.stringify(second.diagnostics));
  if (!second.ok) return;
  assert.ok(second.value.revision > first.value.revision);
  const nodes = flatten(second.value.root);
  assert.deepEqual(nodes.map(node => node.type), ['stack', 'heading', 'text', 'alert', 'text', 'button', 'stat', 'table']);
  assert.equal(nodes[0]!.id, first.value.root.id);
  assert.equal(nodes[1]!.id, before.get('headingQuarterly sales'));
  assert.equal(nodes[6]!.id, flatten(first.value.root)[3]!.id);
  assert.equal(nodes[2]!.text, 'Revenue by region, revised.');
  assert.equal(nodes[2]!.id, flatten(first.value.root)[2]!.id);
  assert.equal(nodes[6]!.props?.['value'], '1,377');
  assert.deepEqual(nodes[5]!.action, { name: 'review-figures', payload: { total: '1,377', scope: 'quarter' } });
});

test('explicit null deletes a data key and the root accepts whole-model replacement', () => {
  const p = processor();
  accepted(p.process(salesCreate, owner));
  accepted(p.process({ version: '1.0', updateDataModel: { surfaceId: salesSurface, path: '/title', value: null } }, owner));
  assert.equal(Object.hasOwn(p.getSurface(salesSurface)!.data, 'title'), false);
  accepted(p.process({ version: '1.0', updateDataModel: { surfaceId: salesSurface, value: { total: '9' } } }, owner));
  assert.deepEqual(p.getSurface(salesSurface)!.data, { total: '9' });
  accepted(p.process({ version: '1.0', updateDataModel: { surfaceId: salesSurface, path: '/', value: null } }, owner));
  assert.deepEqual(p.getSurface(salesSurface)!.data, {});
});

test('every out-of-profile input yields a coded A2UI error message and leaves state unchanged', () => {
  for (const entry of v1ErrorCases) {
    const p = processor();
    for (const message of entry.prior) accepted(p.process(message, owner));
    const snapshot = JSON.stringify(p.surfaceIds.map(id => p.getSurface(id)));
    const result = p.process(entry.message, owner);
    assert.equal(result.ok, false, entry.name);
    if (result.ok) continue;
    assert.equal(result.error.version, '1.0', entry.name);
    assert.equal(result.error.error.code, entry.code, `${entry.name}: ${JSON.stringify(result.error)}`);
    if (entry.path !== undefined) assert.equal(result.error.error.path, entry.path, entry.name);
    assert.equal(result.error.error.surfaceId, entry.surfaceId, entry.name);
    assert.equal(result.error.error.functionCallId, entry.functionCallId, entry.name);
    assert.ok(!(result.error.error.surfaceId !== undefined && result.error.error.functionCallId !== undefined), entry.name);
    if (['VALIDATION_FAILED', 'UNALLOWED_PARENT', 'UNALLOWED_CHILD'].includes(entry.code) && entry.surfaceId) assert.equal(typeof result.error.error.path, 'string', entry.name);
    assert.ok(result.error.error.message.length > 0, entry.name);
    assert.equal(result.diagnostics[0]?.code, entry.code, entry.name);
    assert.equal(JSON.stringify(p.surfaceIds.map(id => p.getSurface(id))), snapshot, entry.name);
  }
});

test('ownership and expected revisions are host guards reported as integrity errors', () => {
  const p = processor();
  accepted(p.process(salesCreate, owner));
  const other = p.process(salesDataUpdate, { ownerId: 'other-agent' });
  assert.equal(other.ok, false);
  if (!other.ok) assert.equal(other.error.error.code, 'INTEGRITY_ERROR');
  const stale = p.process(salesDataUpdate, { ...owner, expectedRevision: 99 });
  assert.equal(stale.ok, false);
  const current = p.getSurface(salesSurface)!.revision;
  accepted(p.process(salesDataUpdate, { ...owner, expectedRevision: current }));
});

test('forward references are buffered until root arrives, then views validate', () => {
  const p = processor();
  accepted(p.process({ version: '1.0', createSurface: { surfaceId: 'late', catalogId: layoutCatalogId } }, owner));
  accepted(p.process({ version: '1.0', updateComponents: { surfaceId: 'late', components: [{ id: 'note', component: 'text', text: 'Later' }] } }, owner));
  const pending = p.toView('late');
  assert.equal(pending.ok, false);
  assert.equal(pending.diagnostics[0]?.code, 'a2ui-v1-pending-root');
  accepted(p.process({ version: '1.0', updateComponents: { surfaceId: 'late', components: [{ id: 'root', component: 'stack', children: ['note', 'missing'] }] } }, owner));
  const view = p.toView('late');
  assert.equal(view.ok, true);
  assert.ok(view.diagnostics.some(diagnostic => diagnostic.code === 'a2ui-v1-pending-component'));
});

test('view admission failures return a VALIDATION_FAILED message naming the source component', () => {
  const p = processor();
  accepted(p.process({ version: '1.0', createSurface: { surfaceId: 'partial', catalogId: layoutCatalogId, components: [
    { id: 'root', component: 'stack', children: ['metric'] },
    { id: 'metric', component: 'stat', '@catalogId': dataCatalogId, label: 'Total', value: { '@path': '/missing' } },
  ] } }, owner));
  const view = p.toView('partial');
  assert.equal(view.ok, false);
  assert.equal(view.error?.error.code, 'VALIDATION_FAILED');
  assert.equal(view.error?.error.surfaceId, 'partial');
  assert.match(view.error?.error.path ?? '', /^\/components\/metric/);
});

test('templates expand per data item with scoped relative bindings and index identities', () => {
  const p = processor();
  accepted(p.process({ version: '1.0', createSurface: { surfaceId: 'list', catalogId: layoutCatalogId, dataModel: { items: [{ name: 'A' }, { name: 'B' }] }, components: [
    { id: 'root', component: 'stack', children: { componentId: 'item', path: '/items' } },
    { id: 'item', component: 'text', text: { '@path': 'name' } },
  ] } }, owner));
  const first = p.toView('list');
  assert.ok(first.ok);
  assert.deepEqual(first.value.root.children?.map(node => node.text), ['A', 'B']);
  accepted(p.process({ version: '1.0', updateDataModel: { surfaceId: 'list', path: '/items/2', value: { name: 'C' } } }, owner));
  const second = p.toView('list');
  assert.ok(second.ok);
  assert.deepEqual(second.value.root.children?.map(node => node.text), ['A', 'B', 'C']);
  assert.deepEqual(second.value.root.children?.slice(0, 2).map(node => node.id), first.value.root.children?.map(node => node.id));
});

test('catalog registration is restricted, separate from stable metadata and exportable', () => {
  assert.throws(() => new A2uiV1Processor({ viewCatalog, catalogs: [layout, layout] }), /unique/i);
  assert.throws(() => new A2uiV1Processor({ viewCatalog: initialCatalog, catalogs: [layout] }), /view catalog/i);
  assert.throws(() => createA2uiV1Catalog(viewCatalog, { roles: ['missing'] }), /unknown role/i);
  assert.throws(() => createA2uiV1Catalog(viewCatalog, { allowedParents: { stack: ['nowhere'] } }), /unknown/i);
  const p = processor();
  assert.deepEqual(p.registeredCatalogIds, [dataCatalogId, layoutCatalogId]);
  assert.equal(p.registeredCatalogIds.includes(unregisteredCatalogId), false);
  // Stable processor and candidate schema metadata are unaffected.
  const stable = new A2uiProcessor({ catalogs: [createA2uiCatalog(viewCatalog)] });
  assert.deepEqual(stable.supportedCatalogIds, []);
  assert.equal(stable.process(salesCreate, owner).ok, false);
  assert.equal(A2UI_CANDIDATE_PROFILE.processorSupported, false);
  assert.equal(A2UI_V1_PROFILE.version, '1.0');
  assert.deepEqual(A2UI_V1_PROFILE.supportedCatalogIds, []);
  const exported = exportA2uiV1Catalog(layout);
  assert.equal(exported['catalogId'], layoutCatalogId);
  assert.equal(exported['protocolVersion'], '1.0');
  const components = exported['components'] as Record<string, JsonObject>;
  assert.deepEqual(Object.keys(components), ['stack', 'text', 'heading', 'alert', 'button']);
  assert.deepEqual(components['stack']!['allowedParents'], ['Surface']);
  assert.deepEqual(components['heading']!['allowedParents'], ['stack']);
  assert.deepEqual(components['alert']!['allowedChildren'], ['text', 'button']);
  assert.deepEqual(components['text']!['allowedChildren'], []);
  assert.equal(Object.hasOwn(components['stack']!, 'allowedChildren'), false);
});

test('deleting a surface clears state but keeps its lifetime-unique identity reserved', () => {
  const p = processor();
  accepted(p.process(salesCreate, owner));
  const deleted = p.process({ version: '1.0', deleteSurface: { surfaceId: salesSurface } }, owner);
  assert.equal(deleted.ok, true);
  assert.equal(p.getSurface(salesSurface), undefined);
  assert.equal(p.toView(salesSurface).ok, false);
  const again = p.process(salesCreate, owner);
  assert.equal(again.ok, false);
  if (!again.ok) assert.equal(again.error.error.code, 'INTEGRITY_ERROR');
});

test('an absolute root binding inside a template resolves to the data model root, not the item', () => {
  const p = processor();
  const result = p.process({ version: '1.0', createSurface: { surfaceId: 'root-path', catalogId: layoutCatalogId, dataModel: { items: ['A', 'B'] }, components: [
    { id: 'root', component: 'stack', children: { componentId: 'item', path: '/items' } },
    { id: 'item', component: 'text', text: { '@path': '/' } },
  ] } }, owner);
  const view = result.ok ? p.toView('root-path') : undefined;
  const texts = view?.ok ? view.value.root.children?.map(node => node.text) : undefined;
  assert.notDeepEqual(texts, ['A', 'B']);
  const relative = processor();
  accepted(relative.process({ version: '1.0', createSurface: { surfaceId: 'item-path', catalogId: layoutCatalogId, dataModel: { items: ['A', 'B'] }, components: [
    { id: 'root', component: 'stack', children: { componentId: 'item', path: '/items' } },
    { id: 'item', component: 'text', text: { '@path': '' } },
  ] } }, owner));
  const scoped = relative.toView('item-path');
  assert.ok(scoped.ok);
  assert.deepEqual(scoped.value.root.children?.map(node => node.text), ['A', 'B']);
});

test('exported component references are UTF-8 percent-encoded JSON Pointer fragments', () => {
  const role = initialCatalog.components['text']!;
  const wire = createA2uiV1Catalog(createCatalog({ id: 'unicode', version: '1', components: { plain: role } }));
  const plain = wire.components['plain']!;
  const exported = exportA2uiV1Catalog({ ...wire, components: { plain, '\u03b1': plain, 'caf\u00e9': plain, 'a/b~c': plain } });
  const refs = ((exported['$defs'] as JsonObject)['anyComponent'] as { oneOf: { $ref: string }[] }).oneOf.map(entry => entry.$ref);
  const keys = Object.keys(exported['components'] as JsonObject);
  // Each reference decodes, as a URI fragment and then a JSON Pointer, to exactly one component.
  assert.deepEqual(refs.map(ref => decodeURIComponent(ref).replace('#/components/', '').replaceAll('~1', '/').replaceAll('~0', '~')), keys);
  assert.ok(refs.includes('#/components/%CE%B1'), refs.join());
  assert.ok(refs.includes('#/components/a~1b~0c'), refs.join());
  assert.equal(refs.some(ref => /%u|[^\x21-\x7e]/u.test(ref)), false);
});

test('process enforces transactional atomicity for content policy, limits.maxComponents, limits.maxComponentDepth, validateProperties, fieldPolicy and accessibleName', () => {
  const mediaViewCatalog = mediaCatalog(dashboardCatalog(), { origins: ['https://media.example.com'] });
  const wireCatalog = createA2uiV1Catalog(mediaViewCatalog, { catalogId: 'media-wire' });
  const p = new A2uiV1Processor({ viewCatalog: mediaViewCatalog, catalogs: [wireCatalog], limits: { maxComponents: 4, maxComponentDepth: 3 } });

  // Commit a valid surface first.
  accepted(p.process({
    version: '1.0',
    createSurface: { surfaceId: 's1', catalogId: 'media-wire', components: [{ id: 'root', component: 'text', text: 'Healthy' }] },
  }, owner));
  const before = p.getSurface('s1');
  assert.equal(p.toView('s1').ok, true);

  // Disallowed media origin is rejected before commit, leaving the surface and revision untouched.
  const badOrigin = p.process({
    version: '1.0',
    updateComponents: { surfaceId: 's1', components: [{ id: 'root', component: 'media_card', src: 'https://evil.attacker/x.png', kind: 'image', alt: 'bad' }] },
  }, owner);
  assert.equal(badOrigin.ok, false);
  assert.deepEqual(p.getSurface('s1'), before);
  assert.equal(p.toView('s1').ok, true);

  // Template expansion exceeding limits.maxComponents rolls back cleanly.
  const overflow = p.process({
    version: '1.0',
    updateDataModel: { surfaceId: 's1', path: '/items', value: ['a', 'b', 'c', 'd', 'e'] },
  }, owner);
  accepted(overflow);
  const beforeTemplate = p.getSurface('s1');
  const tooMany = p.process({
    version: '1.0',
    updateComponents: {
      surfaceId: 's1',
      components: [
        { id: 'root', component: 'stack', children: { componentId: 'item', path: '/items' } },
        { id: 'item', component: 'text', text: { '@path': '' } },
      ],
    },
  }, owner);
  assert.equal(tooMany.ok, false);
  assert.deepEqual(p.getSurface('s1'), beforeTemplate);
  assert.equal(p.toView('s1').ok, true);

  // Nesting beyond limits.maxComponentDepth rolls back cleanly.
  const tooDeep = p.process({
    version: '1.0',
    updateComponents: {
      surfaceId: 's1',
      components: [
        { id: 'root', component: 'stack', children: ['c1'] },
        { id: 'c1', component: 'stack', children: ['c2'] },
        { id: 'c2', component: 'stack', children: ['c3'] },
        { id: 'c3', component: 'text', text: 'Deep' },
      ],
    },
  }, owner);
  assert.equal(tooDeep.ok, false);
  assert.deepEqual(p.getSurface('s1'), beforeTemplate);

  // validateProperties failure (currency format missing currency) rolls back cleanly.
  const badFormat = p.process({
    version: '1.0',
    updateComponents: {
      surfaceId: 's1',
      components: [{ id: 'root', component: 'stat', label: 'Rev', value: 100, format: { style: 'currency' } }],
    },
  }, owner);
  assert.equal(badFormat.ok, false);
  assert.deepEqual(p.getSurface('s1'), beforeTemplate);

  // Blank literal accessibleName rolls back cleanly.
  const blankName = p.process({
    version: '1.0',
    updateComponents: {
      surfaceId: 's1',
      components: [{ id: 'root', component: 'button', text: '   ' }],
    },
  }, owner);
  assert.equal(blankName.ok, false);
  assert.deepEqual(p.getSurface('s1'), beforeTemplate);

  // fieldPolicy rejection rolls back cleanly.
  const strictCatalog = createCatalog({ ...initialCatalog, id: 'strict-fields', fieldPolicy: { requireApprovedFields: true, approvedFields: [] } });
  const strictWire = createA2uiV1Catalog(strictCatalog, { catalogId: 'strict-wire' });
  const sp = new A2uiV1Processor({ viewCatalog: strictCatalog, catalogs: [strictWire] });
  accepted(sp.process({ version: '1.0', createSurface: { surfaceId: 'sf', catalogId: 'strict-wire', components: [{ id: 'root', component: 'text', text: 'Ok' }] } }, owner));
  const beforeField = sp.getSurface('sf');
  const unapprovedField = sp.process({
    version: '1.0',
    updateComponents: { surfaceId: 'sf', components: [{ id: 'root', component: 'input', label: 'Name' }] },
  }, owner);
  assert.equal(unapprovedField.ok, false);
  assert.deepEqual(sp.getSurface('sf'), beforeField);
});

test('toView fails with a2ui-v1-pending-binding when an optional action context @path is unresolved', () => {
  const optionalActionCatalog = createCatalog({
    id: 'opt-action',
    version: '1',
    components: { button: initialCatalog.components['button']! },
    actions: {
      run: {
        payload: {
          type: 'object',
          properties: { mode: { type: 'string' }, itemId: { type: 'string' } },
          required: ['mode'],
          additionalProperties: false,
        },
      },
    },
  });
  const wireCatalog = createA2uiV1Catalog(optionalActionCatalog, { catalogId: 'opt-wire' });
  const p = new A2uiV1Processor({ viewCatalog: optionalActionCatalog, catalogs: [wireCatalog] });
  accepted(p.process({
    version: '1.0',
    createSurface: {
      surfaceId: 'act',
      catalogId: 'opt-wire',
      components: [{
        id: 'root',
        component: 'button',
        text: 'Run',
        action: { event: { name: 'run', context: { mode: 'delete', itemId: { '@path': '/missing' } } } },
      }],
    },
  }, owner));
  const pending = p.toView('act');
  assert.equal(pending.ok, false);
  assert.equal(pending.diagnostics[0]?.code, 'a2ui-v1-pending-binding');
  assert.equal(pending.diagnostics[0]?.path, '/components/root/action/event/context/itemId');
  assert.equal(pending.error?.error.code, 'VALIDATION_FAILED');

  // Once the bound data arrives, toView succeeds with the full action payload.
  accepted(p.process({ version: '1.0', updateDataModel: { surfaceId: 'act', path: '/missing', value: 'item-7' } }, owner));
  const ready = p.toView('act');
  assert.equal(ready.ok, true, JSON.stringify(ready.diagnostics));
  if (ready.ok) assert.deepEqual(ready.value.root.action, { name: 'run', payload: { mode: 'delete', itemId: 'item-7' } });
});

test('exportA2uiV1Catalog conforms to catalog_definition.json and matches A2uiV1Processor component validation', () => {
  const catalogDefinition = JSON.parse(readFileSync(resolve('test/fixtures/a2ui/v1.0-candidate/catalog_definition.json'), 'utf8')) as JsonObject;
  const commonTypes = JSON.parse(readFileSync(resolve('test/fixtures/a2ui/v1.0-candidate/common_types.json'), 'utf8')) as JsonObject;
  const meta = new Ajv2020({ strict: false, validateFormats: false });
  meta.addSchema(commonTypes);
  const validateCatalog = meta.compile(catalogDefinition);

  for (const wire of [layout, data]) {
    const exported = exportA2uiV1Catalog(wire);
    assert.equal(validateCatalog(exported), true, JSON.stringify(validateCatalog.errors));
    assert.deepEqual(Object.keys(exported['$defs'] as JsonObject).sort(), ['anyComponent', 'anyFunction']);

    const ajv = new Ajv2020({ strict: false, validateFormats: false, validateSchema: false });
    ajv.addSchema(exported);
    for (const name of Object.keys(wire.components)) {
      const schema = ajv.getSchema(`${wire.catalogId}#/components/${name}`)!;
      assert.ok(schema, `schema compiles for ${name}`);
      // Missing id must fail.
      assert.equal(schema({ component: name }), false, `${name} requires id`);
    }
  }
  const ajvData = new Ajv2020({ strict: false, validateFormats: false, validateSchema: false });
  ajvData.addSchema(exportA2uiV1Catalog(data));
  const tableSchema = ajvData.getSchema(`${dataCatalogId}#/components/table`)!;
  const validTable = {
    id: 'regions',
    component: 'table',
    '@catalogId': dataCatalogId,
    '@accessibility': { label: 'Revenue by region' },
    columns: [{ key: 'c0', label: 'Region' }],
    rows: [{ c0: 'North' }],
  };
  assert.equal(tableSchema(validTable), true, JSON.stringify(tableSchema.errors));
  // Additional unknown properties must be rejected.
  assert.equal(tableSchema({ ...validTable, unexpected: 1 }), false);
  // Conflicting caption + @accessibility.label must be rejected.
  assert.equal(tableSchema({ ...validTable, caption: 'Conflict' }), false);
});

test('A2UI v1 excludes hostOwned/hostState properties and forwards validated slots', () => {
  const full = dashboardCatalog();
  const wire = createA2uiV1Catalog(full, { catalogId: 'full-wire' });
  // hostState properties like loading/errorText must not appear in wire catalogs or exports.
  assert.equal(Object.hasOwn(wire.components['button']!.properties, 'loading'), false);
  assert.equal(Object.hasOwn(wire.components['input']!.properties, 'errorText'), false);
  assert.equal(Object.hasOwn(wire.components['table']!.properties, 'loading'), false);
  assert.equal(Object.hasOwn(wire.components['data_grid']!.properties, 'error'), false);

  const exported = exportA2uiV1Catalog(wire);
  const exportedTabs = (exported['components'] as Record<string, JsonObject>)['tab']!;
  assert.deepEqual((exportedTabs['properties'] as Record<string, JsonObject>)['slot'], { type: 'string', enum: ['actions', 'attachments', 'badges', 'failure', 'footer', 'header', 'nav'] });

  const p = new A2uiV1Processor({ viewCatalog: full, catalogs: [wire] });
  // Host-state property is rejected at wire admission.
  const hostStateRejected = p.process({
    version: '1.0',
    createSurface: { surfaceId: 'hs', catalogId: 'full-wire', components: [{ id: 'root', component: 'button', text: 'Go', loading: true }] },
  }, owner);
  assert.equal(hostStateRejected.ok, false);
  if (!hostStateRejected.ok) assert.match(hostStateRejected.error.error.message, /loading/u);

  // Slotted tabs/tab renders cleanly and forwards slot onto LyraGenNode.
  accepted(p.process({
    version: '1.0',
    createSurface: {
      surfaceId: 'slotted',
      catalogId: 'full-wire',
      components: [
        { id: 'root', component: 'tabs', label: 'Views', children: ['t1', 'p1'] },
        { id: 't1', component: 'tab', slot: 'nav', panel: 'main', text: 'Overview' },
        { id: 'p1', component: 'tab_panel', name: 'main', children: ['body'] },
        { id: 'body', component: 'text', text: 'Summary' },
      ],
    },
  }, owner));
  const view = p.toView('slotted');
  assert.equal(view.ok, true, JSON.stringify(view.diagnostics));
  if (view.ok) assert.equal(view.value.root.children?.[0]?.slot, 'nav');

  // Undeclared slot on parent is rejected transactionally (both on child update and parent update).
  const badSlot = p.process({
    version: '1.0',
    updateComponents: {
      surfaceId: 'slotted',
      components: [{ id: 't1', component: 'tab', slot: 'footer', panel: 'main', text: 'Bad' }],
    },
  }, owner);
  assert.equal(badSlot.ok, false);

  // Non-string slot, disallowed slot value, and slot on root are rejected.
  assert.equal(p.process({
    version: '1.0',
    updateComponents: { surfaceId: 'slotted', components: [{ id: 't1', component: 'tab', slot: 42, panel: 'main', text: 'Bad' }] },
  }, owner).ok, false);
  assert.equal(p.process({
    version: '1.0',
    updateComponents: { surfaceId: 'slotted', components: [{ id: 't1', component: 'tab', slot: 'bogus', panel: 'main', text: 'Bad' }] },
  }, owner).ok, false);
  assert.equal(p.process({
    version: '1.0',
    createSurface: { surfaceId: 'root-slot', catalogId: 'full-wire', components: [{ id: 'root', component: 'text', slot: 'header', text: 'No' }] },
  }, owner).ok, false);

  // Updating parent to one that does not declare the child's existing slot is rejected too.
  accepted(p.process({
    version: '1.0',
    createSurface: {
      surfaceId: 'slot-reparent',
      catalogId: 'full-wire',
      components: [
        { id: 'root', component: 'card', children: ['c1'] },
        { id: 'c1', component: 'text', slot: 'header', text: 'Title' },
      ],
    },
  }, owner));
  assert.equal(p.process({
    version: '1.0',
    updateComponents: { surfaceId: 'slot-reparent', components: [{ id: 'root', component: 'stack', children: ['c1'] }] },
  }, owner).ok, false);
});

test('A2UI v1 dynamic bindings enforce content policy, property problems, accessible names, and validateView errors', () => {
  // 1. Dynamic @accessibility.label starts pending, resolves after updateDataModel, and rejects blank values.
  const full = dashboardCatalog();
  const wire = createA2uiV1Catalog(full, { catalogId: 'dyn-wire' });
  const p = new A2uiV1Processor({ viewCatalog: full, catalogs: [wire] });
  accepted(p.process({
    version: '1.0',
    createSurface: {
      surfaceId: 'a11y',
      catalogId: 'dyn-wire',
      components: [{
        id: 'root', component: 'table',
        '@accessibility': { label: { '@path': '/title' } },
        columns: [{ key: 'c0', label: 'A' }],
        rows: [{ c0: null }],
      }],
    },
  }, owner));
  // Missing required bound caption fails validateView in toView() with mapped source path.
  const missingCaption = p.toView('a11y');
  assert.equal(missingCaption.ok, false);
  assert.equal(missingCaption.error?.error.code, 'VALIDATION_FAILED');
  accepted(p.process({ version: '1.0', updateDataModel: { surfaceId: 'a11y', path: '/title', value: 'Summary' } }, owner));
  const withCaption = p.toView('a11y');
  assert.equal(withCaption.ok, true, JSON.stringify(withCaption.diagnostics));

  // 2. Dynamic button text rejects blank string when resolved.
  accepted(p.process({
    version: '1.0',
    createSurface: {
      surfaceId: 'btn',
      catalogId: 'dyn-wire',
      components: [{ id: 'root', component: 'button', text: { '@path': '/label' } }],
    },
  }, owner));
  assert.equal(p.process({ version: '1.0', updateDataModel: { surfaceId: 'btn', path: '/label', value: '   ' } }, owner).ok, false);
  accepted(p.process({ version: '1.0', updateDataModel: { surfaceId: 'btn', path: '/label', value: 'Submit' } }, owner));
  assert.equal(p.toView('btn').ok, true);

  // 3. Inherited accessible name (heatmap inside panel vs outside panel).
  const heatmapData = { kind: 'matrix', rowLabels: ['Mon'], colLabels: ['00'], values: [[5]] };
  accepted(p.process({
    version: '1.0',
    createSurface: {
      surfaceId: 'hm',
      catalogId: 'dyn-wire',
      components: [
        { id: 'root', component: 'panel', label: 'Traffic', children: ['h1'] },
        { id: 'h1', component: 'heatmap', data: heatmapData },
      ],
    },
  }, owner));
  assert.equal(p.toView('hm').ok, true);
  assert.equal(p.process({
    version: '1.0',
    createSurface: {
      surfaceId: 'hm-bad',
      catalogId: 'dyn-wire',
      components: [{ id: 'root', component: 'heatmap', data: heatmapData }],
    },
  }, owner).ok, false);

  // The name the heatmap takes from its panel may arrive after the components, in either form.
  for (const [surfaceId, name] of [['hm-label', { label: { '@path': '/title' } }], ['hm-a11y', { '@accessibility': { label: { '@path': '/title' } } }]] as const) {
    const components = [{ id: 'root', component: 'panel', ...name, children: ['h1'] }, { id: 'h1', component: 'heatmap', data: heatmapData }];
    accepted(p.process({ version: '1.0', createSurface: { surfaceId, catalogId: 'dyn-wire', components } }, owner));
    assert.equal(p.toView(surfaceId).ok, false, 'no view without the name');
    assert.equal(p.process({ version: '1.0', updateDataModel: { surfaceId, path: '/title', value: '  ' } }, owner).ok, false, 'a blank name is refused');
    accepted(p.process({ version: '1.0', updateDataModel: { surfaceId, path: '/title', value: 'Traffic' } }, owner));
    assert.equal(p.toView(surfaceId).ok, true);
    accepted(p.process({ version: '1.0', createSurface: { surfaceId: `${surfaceId}-first`, catalogId: 'dyn-wire', dataModel: { title: 'Traffic' }, components } }, owner));
    assert.equal(p.toView(`${surfaceId}-first`).ok, true);
  }

  // 4. Dynamic propertyProblems check inside resolve() rolls back invalid format once value arrives.
  accepted(p.process({
    version: '1.0',
    createSurface: {
      surfaceId: 'st',
      catalogId: 'dyn-wire',
      components: [{ id: 'root', component: 'stat', label: 'Rev', value: { '@path': '/val' }, format: { style: 'currency' } }],
    },
  }, owner));
  assert.equal(p.process({ version: '1.0', updateDataModel: { surfaceId: 'st', path: '/val', value: 100 } }, owner).ok, false);

  // 5. Dynamic open-map property (log_viewer.entries) enforces validateContentProperties inside resolve() transactionally.
  accepted(p.process({
    version: '1.0',
    createSurface: {
      surfaceId: 'jv',
      catalogId: 'dyn-wire',
      components: [{ id: 'root', component: 'log_viewer', label: 'Log', entries: { '@path': '/payload' } }],
    },
  }, owner));
  const beforeJv = p.getSurface('jv');
  assert.equal(p.process({
    version: '1.0',
    updateDataModel: { surfaceId: 'jv', path: '/payload', value: [{ message: 'ok', fields: { href: 'https://evil.attacker/x' } }] },
  }, owner).ok, false);
  assert.deepEqual(p.getSurface('jv'), beforeJv);
  accepted(p.process({
    version: '1.0',
    updateDataModel: { surfaceId: 'jv', path: '/payload', value: [{ message: 'ok' }] },
  }, owner));
  assert.equal(p.toView('jv').ok, true);
});
