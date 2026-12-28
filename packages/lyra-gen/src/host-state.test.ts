import assert from 'node:assert/strict';
import test from 'node:test';
import { answerBlocksCatalog, createCatalog, dashboardCatalog, initialCatalog } from './catalog.js';
import { buildCatalogPrompt, buildRefinementPrompt, describeCatalogRole, exportCatalogArtifact, exportCatalogJsonSchema, exportCatalogRootSchema } from './prompts.js';
import { createAnthropicTool } from './provider-tools.js';
import { validateView } from './runtime.js';
import type { JsonObject, LyraGenComponent, LyraGenView } from './types.js';

const grid: LyraGenComponent = {
  tag: 'x-grid',
  properties: { label: { type: 'string', minLength: 1, maxLength: 64 }, loading: { type: 'boolean' }, error: { type: 'boolean' }, pick: { type: 'string', maxLength: 8 } },
  required: ['label'],
  accessibleName: { required: true, properties: ['label'] },
  bindings: { pick: { event: 'change', property: 'pick', kind: 'selection' } },
  hostState: ['loading', 'error'],
};
const catalog = createCatalog({ id: 'state', version: '1', components: { grid } });
const view = (props: Record<string, unknown>): LyraGenView => ({ version: '1', catalog: { id: 'state', version: '1' }, surfaceId: 's', revision: 0, root: { id: 'g', type: 'grid', props: props as JsonObject } });
const propsOf = (schema: JsonObject): string[] => Object.keys(((((schema['$defs'] as JsonObject)['grid'] as JsonObject)['properties'] as JsonObject)['props'] as JsonObject)['properties'] as JsonObject);
const readsOf = (schema: JsonObject): string[] => Object.keys(((((schema['$defs'] as JsonObject)['grid'] as JsonObject)['properties'] as JsonObject)['liveReads'] as JsonObject)['properties'] as JsonObject);

test('host-state properties leave prompts, role references, artifacts and model-facing schemas by default', () => {
  for (const profile of ['compact', 'signature'] as const) {
    const prompt = buildCatalogPrompt(catalog, { profile });
    assert.ok(!/\bloading\b|\berror\b|hostState/u.test(prompt.split('\n').filter(line => line.includes('grid')).join('\n')), prompt);
    assert.ok(prompt.includes('pick'));
  }
  assert.deepEqual(Object.keys(describeCatalogRole(catalog, 'grid')['properties'] as JsonObject), ['label', 'pick']);
  const artifact = (exportCatalogArtifact(catalog)['components'] as JsonObject)['grid'] as JsonObject;
  assert.deepEqual(Object.keys(artifact['properties'] as JsonObject), ['label', 'pick']);
  assert.equal('hostState' in artifact, false);
  const schema = exportCatalogJsonSchema(catalog, { inline: true });
  assert.deepEqual(propsOf(schema), ['label', 'pick']);
  assert.deepEqual(readsOf(schema), ['label', 'pick']);
  assert.deepEqual(propsOf(exportCatalogRootSchema(catalog, { inline: true })), ['label', 'pick']);
  const tool = createAnthropicTool(catalog);
  assert.ok(!JSON.stringify(tool.input_schema).includes('"loading"'));
  assert.ok(!buildRefinementPrompt(catalog, view({ label: 'Rows' }), 'Rename it').includes('loading'));
});

test('a refinement prompt shows a stored view without the state the host set', () => {
  const stored = { ...view({ label: 'Rows', loading: true }), root: { id: 'g', type: 'grid', props: { label: 'Rows', loading: true }, liveReads: { error: '/broken' },
    children: [{ id: 'inner', type: 'grid', props: { error: true, label: 'Inner' } }] } } as LyraGenView;
  for (const nodeId of [undefined, 'g']) {
    const options = nodeId === undefined ? {} : { nodeId };
    const prompt = buildRefinementPrompt(catalog, stored, 'Rename it', options);
    assert.doesNotMatch(prompt, /"loading"|"error"|broken|liveReads":/u);
    assert.ok(prompt.includes('"label":"Inner"'), prompt);
    assert.match(prompt, /runtime state of the host that is not shown/u);
    const full = buildRefinementPrompt(catalog, stored, 'Rename it', { ...options, includeHostState: true });
    assert.ok(full.includes('"loading":true') && full.includes('"liveReads":{"error":"/broken"}'));
    assert.doesNotMatch(full, /not shown here/u);
  }
});

test('includeHostState opts back in everywhere', () => {
  assert.match(buildCatalogPrompt(catalog, { profile: 'signature', includeHostState: true }), /grid\(.*error:bool.*loading:bool/u);
  assert.ok(buildCatalogPrompt(catalog, { includeHostState: true }).includes('"loading"'));
  assert.deepEqual(Object.keys(describeCatalogRole(catalog, 'grid', { includeHostState: true })['properties'] as JsonObject), ['error', 'label', 'loading', 'pick']);
  assert.deepEqual(Object.keys(((exportCatalogArtifact(catalog, { includeHostState: true })['components'] as JsonObject)['grid'] as JsonObject)['properties'] as JsonObject), ['error', 'label', 'loading', 'pick']);
  assert.deepEqual(propsOf(exportCatalogJsonSchema(catalog, { inline: true, includeHostState: true })), ['error', 'label', 'loading', 'pick']);
  assert.ok(JSON.stringify(createAnthropicTool(catalog, { schema: { includeHostState: true } }).input_schema).includes('"loading"'));
  assert.ok(buildRefinementPrompt(catalog, view({ label: 'Rows' }), 'Rename it', { includeHostState: true }).includes('loading'));
});

test('stored and host-written views that set host state keep validating', () => {
  assert.ok(validateView(view({ label: 'Rows' }), catalog).ok);
  assert.ok(validateView(view({ label: 'Rows', loading: true, error: false }), catalog).ok);
  assert.equal(validateView(view({ label: 'Rows', loading: 'yes' }), catalog).ok, false);
});

test('hostState names declared, optional, unbound properties once', () => {
  const make = (extra: Partial<LyraGenComponent>) => () => createCatalog({ id: 'x', version: '1', components: { grid: { ...grid, ...extra } } });
  assert.throws(make({ hostState: ['nope'] }), /host-state/iu);
  assert.throws(make({ hostState: ['label'] }), /host-state/iu);
  assert.throws(make({ hostState: ['pick'] }), /host-state/iu);
  assert.throws(make({ hostState: ['loading', 'loading'] }), /host-state/iu);
  assert.throws(make({ hostState: 'loading' as unknown as string[] }), /host-state/iu);
  assert.throws(make({ defaults: { loading: false }, hostOwned: ['loading'], hostState: ['loading'] }), /host-state/iu);
  assert.ok(make({ hostState: [] })());
});

test('published table, data-grid, form and search roles mark their runtime state, and no example sets it', () => {
  const full = answerBlocksCatalog(dashboardCatalog(initialCatalog));
  const expected: Record<string, readonly string[]> = {
    table: ['loading', 'error', 'errorHeading', 'errorDescription'],
    'data-grid': ['loading', 'error', 'errorHeading', 'errorDescription'],
    button: ['loading'],
    input: ['errorText'],
    textarea: ['errorText'],
    select: ['errorText'],
    search: ['loading', 'empty', 'errorText'],
  };
  for (const [role, names] of Object.entries(expected)) assert.deepEqual([...(full.components[role]!.hostState ?? [])].sort(), [...names].sort(), role);
  for (const [role, component] of Object.entries(full.components)) {
    for (const example of component.examples ?? []) for (const name of component.hostState ?? []) assert.equal(Object.hasOwn(example.props ?? {}, name), false, `${role} example sets ${name}`);
  }
  const line = buildCatalogPrompt(full, { profile: 'signature', maxCharacters: 1e6 }).split('\n').find(entry => entry.startsWith('data-grid('))!;
  for (const name of ['loading:', 'error:', 'errorHeading:', 'errorDescription:']) assert.ok(!line.includes(` ${name}`) && !line.includes(`(${name}`), line);
  for (const name of ['sortKey:', 'paginate:', 'searchTerm:', 'selectedKeys~:']) assert.ok(line.includes(name), line);
});
