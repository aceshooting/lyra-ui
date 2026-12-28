import assert from 'node:assert/strict';
import test from 'node:test';
import { dataCatalog } from './catalog.js';
import { buildCatalogPrompt, exportCatalogJsonSchema, exportCatalogRootSchema } from './prompts.js';
import { createAiSdkTool, createAnthropicTool, createOpenAiTool, createViewFromRoot } from './provider-tools.js';
import { validateView } from './runtime.js';
import type { JsonObject, LyraGenNode } from './types.js';

test('output root asks for the root node only, in every JSON profile, and leaves the default prompt alone', () => {
  const view = buildCatalogPrompt(dataCatalog);
  assert.ok(view.startsWith('Return one JSON LyraGenView: {version:"1",catalog:{id,version},surfaceId,revision,root}.'));
  assert.equal(buildCatalogPrompt(dataCatalog, { output: 'view' }), view);
  for (const profile of ['compact', 'signature'] as const) {
    const root = buildCatalogPrompt(dataCatalog, { output: 'root', profile });
    assert.ok(root.startsWith('Return the root JSON node of the view, one {id,type,props?,...} object and nothing around it; the host supplies the catalog, surface and revision.'), profile);
    assert.equal(root.includes('LyraGenView'), false, profile);
    assert.equal(root.includes('surfaceId,revision'), false, profile);
  }
  assert.equal(buildCatalogPrompt(dataCatalog, { output: 'root', format: 'markup' }), buildCatalogPrompt(dataCatalog, { format: 'markup' }));
  assert.throws(() => buildCatalogPrompt(dataCatalog, { output: 'node' as never }), RangeError);
});

test('exportCatalogRootSchema wraps the shared node definitions and adds host fields', () => {
  const full = exportCatalogJsonSchema(dataCatalog);
  const schema = exportCatalogRootSchema(dataCatalog, { extraProperties: { title: { type: 'string', minLength: 1, maxLength: 80 } }, extraRequired: ['title'] });
  assert.deepEqual(schema['required'], ['root', 'title']);
  assert.deepEqual(Object.keys(schema['properties'] as JsonObject), ['root', 'title']);
  assert.deepEqual((schema['properties'] as JsonObject)['root'], (full['properties'] as JsonObject)['root']);
  assert.deepEqual(schema['$defs'], full['$defs']);
  assert.equal(schema['additionalProperties'], false);
  assert.equal(JSON.stringify(schema).includes('surfaceId'), false);
  assert.deepEqual(exportCatalogRootSchema(dataCatalog)['required'], ['root']);
  assert.deepEqual(exportCatalogRootSchema(dataCatalog, { inline: true })['$defs'], exportCatalogJsonSchema(dataCatalog, { inline: true })['$defs']);
  for (const bad of [{ root: { type: 'string' } }, { 'bad-name': { type: 'string' } }, Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`f${i}`, { type: 'string' }]))]) {
    assert.throws(() => exportCatalogRootSchema(dataCatalog, { extraProperties: bad as never }), RangeError);
  }
  assert.throws(() => exportCatalogRootSchema(dataCatalog, { extraRequired: ['ghost'] }), RangeError);
});

test('provider tools in root mode accept { root, ...extra } and describe the root only', () => {
  const options = { output: 'root' as const, extraProperties: { title: { type: 'string', maxLength: 80 } } as const, extraRequired: ['title'] };
  const anthropic = createAnthropicTool(dataCatalog, { name: 'render_board', ...options });
  assert.deepEqual(anthropic.input_schema['required'], ['root', 'title']);
  // The description asks for the object the schema accepts, not for the bare node.
  const head = (tool: { readonly description: string }): string => tool.description.split('\n')[0]!;
  assert.match(head(anthropic), /^Return the root JSON node .*\{root:\{id,type,props\?,\.\.\.\},title\}/u);
  assert.doesNotMatch(head(anthropic), /nothing around it/u);
  assert.match(head(createAiSdkTool(dataCatalog, { ...options, extraRequired: [] })), /,title\?\}/u);
  assert.match(head(createOpenAiTool(dataCatalog, { output: 'root' }).function), /\{root:\{id,type,props\?,\.\.\.\}\}/u);
  assert.equal(createAnthropicTool(dataCatalog, { ...options, description: 'Custom.' }).description, 'Custom.');
  assert.ok(createAnthropicTool(dataCatalog, { ...options, prompt: { profile: 'signature' } }).description.length < anthropic.description.length);
  assert.deepEqual(createOpenAiTool(dataCatalog, options).function.parameters['required'], ['root', 'title']);
  assert.deepEqual(createAiSdkTool(dataCatalog, options).inputSchema['required'], ['root', 'title']);
  // The default stays the whole view.
  assert.deepEqual(createAnthropicTool(dataCatalog).input_schema, exportCatalogJsonSchema(dataCatalog));
  assert.deepEqual(createAnthropicTool(dataCatalog, { output: 'view' }).input_schema, exportCatalogJsonSchema(dataCatalog));
  assert.throws(() => createAnthropicTool(dataCatalog, { extraProperties: { title: { type: 'string' } } }), RangeError);
  assert.throws(() => createAnthropicTool(dataCatalog, { output: 'node' as never }), RangeError);
});

test('createViewFromRoot builds a view that validates against the catalog', () => {
  const root: LyraGenNode = { id: 'note', type: 'text', text: 'Hello' };
  const view = createViewFromRoot(dataCatalog, root, { surfaceId: 'board-1' });
  assert.deepEqual(view, { version: '1', catalog: { id: dataCatalog.id, version: dataCatalog.version }, surfaceId: 'board-1', revision: 0, root });
  assert.equal(createViewFromRoot(dataCatalog, root, { surfaceId: 'board-1', revision: 4 }).revision, 4);
  assert.ok(validateView(view, dataCatalog).ok);
  assert.throws(() => createViewFromRoot(dataCatalog, root, { surfaceId: '' }), RangeError);
  assert.throws(() => createViewFromRoot(dataCatalog, root, { surfaceId: 's', revision: -1 }), RangeError);
  assert.throws(() => createViewFromRoot(dataCatalog, root, { surfaceId: 's', revision: 1.5 }), RangeError);
  assert.throws(() => createViewFromRoot(dataCatalog, null as never, { surfaceId: 's' }), TypeError);
});
