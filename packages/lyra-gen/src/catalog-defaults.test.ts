import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog } from './catalog.js';
import { buildCatalogPrompt, describeCatalogRole, exportCatalogArtifact, exportCatalogJsonSchema } from './prompts.js';
import { validateView } from './runtime.js';
import type { JsonObject, LyraGenComponent, LyraGenNode } from './types.js';

const heat: LyraGenComponent = {
  tag: 'div',
  properties: { label: { type: 'string', minLength: 1, maxLength: 64 }, rowLabelWidth: { type: 'string', enum: ['auto', 'fixed'] }, withDataTable: { type: 'boolean' }, dataTableToggle: { type: 'boolean' } },
  required: ['label'],
  accessibleName: { required: true, properties: ['label'] },
  defaults: { rowLabelWidth: 'auto', withDataTable: false, dataTableToggle: true },
  hostOwned: ['withDataTable', 'dataTableToggle'],
};
const catalog = createCatalog({ id: 'defaults', version: '1', components: { heatmap: heat } });
const view = (props: Record<string, unknown>) => ({ version: '1' as const, catalog: { id: catalog.id, version: catalog.version }, surfaceId: 's', revision: 0, root: { id: 'h', type: 'heatmap', props } as LyraGenNode });

test('host-owned properties leave prompts, role references and JSON Schema, and a visible default is annotated', () => {
  const artifact = (exportCatalogArtifact(catalog)['components'] as JsonObject)['heatmap'] as JsonObject;
  assert.deepEqual(Object.keys(artifact['properties'] as JsonObject), ['label', 'rowLabelWidth']);
  assert.equal(((artifact['properties'] as JsonObject)['rowLabelWidth'] as JsonObject)['default'], 'auto');
  assert.equal('defaults' in artifact || 'hostOwned' in artifact, false);
  const prompt = buildCatalogPrompt(catalog);
  assert.equal(prompt.includes('withDataTable') || prompt.includes('dataTableToggle'), false);
  assert.ok(prompt.includes('rowLabelWidth'));
  assert.deepEqual(Object.keys(describeCatalogRole(catalog, 'heatmap')['properties'] as JsonObject), ['label', 'rowLabelWidth']);
  const props = (((exportCatalogJsonSchema(catalog, { inline: true })['$defs'] as JsonObject)['heatmap'] as JsonObject)['properties'] as JsonObject)['props'] as JsonObject;
  assert.deepEqual(Object.keys(props['properties'] as JsonObject), ['label', 'rowLabelWidth']);
  assert.equal(JSON.stringify(buildCatalogPrompt(catalog, { profile: 'signature' })).includes('rowLabelWidth:'), true);
});

test('stored views that set a host-owned or default property keep validating', () => {
  assert.ok(validateView(view({ label: 'Load' }), catalog).ok);
  assert.ok(validateView(view({ label: 'Load', rowLabelWidth: 'fixed', withDataTable: true }), catalog).ok);
});

test('defaults must be declared, valid and never required or bound when host-owned', () => {
  const make = (extra: Partial<LyraGenComponent>) => () => createCatalog({ id: 'x', version: '1', components: { heatmap: { ...heat, ...extra } } });
  assert.throws(make({ defaults: { nope: 1 } }), /Invalid default/u);
  assert.throws(make({ defaults: { rowLabelWidth: 'wide' } }), /Invalid default/u);
  assert.throws(make({ hostOwned: ['label'] }), /needs a default/u);
  assert.throws(make({ defaults: { label: 'x' }, hostOwned: ['label'] }), /needs a default|required/u);
  assert.throws(make({ hostOwned: ['rowLabelWidth', 'rowLabelWidth'] }), TypeError);
  assert.throws(make({ defaults: { rowLabelWidth: 'auto', src: 'x' } }), TypeError);
  assert.ok(make({})());
});
