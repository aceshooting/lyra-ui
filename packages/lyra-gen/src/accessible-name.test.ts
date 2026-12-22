import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, dashboardCatalog, liveDashboardCatalog } from './catalog.js';
import { buildCatalogPrompt, exportCatalogJsonSchema } from './prompts.js';
import { validateView } from './runtime.js';
import { inheritedAccessibleName } from './accessible-name.js';
import type { LyraGenCatalog, LyraGenNode } from './types.js';

const label = { type: 'string', minLength: 1, maxLength: 64 } as const;
const catalog: LyraGenCatalog = createCatalog({ id: 'ancestor', version: '1', components: {
  stack: { tag: 'div', properties: {}, children: true },
  panel: { tag: 'section', properties: { label }, accessibleName: { required: true, properties: ['label'] }, children: true },
  tabs: { tag: 'section', properties: { label }, accessibleName: { required: true, properties: ['label'] }, children: true },
  heatmap: { tag: 'div', properties: { label }, accessibleName: { required: true, properties: ['label'], fromAncestor: ['panel'] } },
  headline: { tag: 'h2', properties: {}, text: true, accessibleName: { required: true, text: true } },
} });
const view = (root: LyraGenNode) => ({ version: '1' as const, catalog: { id: catalog.id, version: catalog.version }, surfaceId: 's', revision: 0, root });
const codes = (root: LyraGenNode): string[] => { const result = validateView(view(root), catalog); return result.diagnostics.filter(item => item.severity === 'error').map(item => `${item.code}@${item.path}`); };
const map = (props?: Record<string, string>): LyraGenNode => ({ id: 'h', type: 'heatmap', ...(props ? { props } : {}) });
const panel = (name: string | undefined, ...children: LyraGenNode[]): LyraGenNode => ({ id: 'p', type: 'panel', ...(name === undefined ? {} : { props: { label: name } }), children });

test('a node may take its accessible name from the nearest labelled ancestor of a listed role', () => {
  assert.deepEqual(codes(panel('Load', map())), []);
  assert.deepEqual(codes({ id: 'root', type: 'stack', children: [panel('Load', { id: 's', type: 'stack', children: [map()] })] }), []);
  assert.deepEqual(codes(panel('Load', map({ label: 'Own' }))), []);
});

test('the requirement still holds without a named ancestor of a listed role', () => {
  assert.deepEqual(codes(map()), ['a11y.name@/root']);
  assert.deepEqual(codes({ id: 'root', type: 'stack', children: [map()] }), ['a11y.name@/root/children/0']);
  assert.deepEqual(codes(panel(undefined, map())).filter(code => code.startsWith('a11y.name@/root/children')), ['a11y.name@/root/children/0']);
  // A closer unnamed listed ancestor is the nearest one, even when a farther panel is named.
  assert.deepEqual(codes(panel('Outer', { id: 'inner', type: 'panel', props: { label: ' ' }, children: [map()] })).filter(code => code.includes('children/0/children/0')), ['a11y.name@/root/children/0/children/0']);
  // A role outside the list does not lend its name.
  assert.deepEqual(codes({ id: 't', type: 'tabs', props: { label: 'Tabs' }, children: [map()] }), ['a11y.name@/root/children/0']);
  assert.match(validateView(view(map()), catalog).diagnostics[0]!.hint ?? '', /named panel/u);
});

test('an incremental validation cache never reuses a result across a different ancestor name', () => {
  const shared = map();
  assert.deepEqual(codes(panel('Load', shared)), []);
  assert.deepEqual(codes(panel(undefined, shared)).filter(code => code.startsWith('a11y.name@/root/children')), ['a11y.name@/root/children/0']);
});

test('the declaration is validated and appears in prompts and the schema without a structural name rule', () => {
  const component = (fromAncestor: unknown) => () => createCatalog({ id: 'x', version: '1', components: { heatmap: { tag: 'div', properties: { label }, accessibleName: { required: true, properties: ['label'], fromAncestor: fromAncestor as string[] } } } });
  for (const bad of [[], ['Panel'], [1], 'panel', Array.from({ length: 17 }, (_, i) => `r${i}`)]) assert.throws(component(bad), TypeError, JSON.stringify(bad));
  assert.throws(() => createCatalog({ id: 'x', version: '1', components: { heatmap: { tag: 'div', properties: { label }, accessibleName: { required: false, properties: ['label'], fromAncestor: ['panel'] } } } }), TypeError);
  assert.ok(buildCatalogPrompt(catalog).includes('"fromAncestor":["panel"]'));
  assert.ok(buildCatalogPrompt(catalog, { profile: 'signature' }).includes('name-from:panel'));
  assert.equal(buildCatalogPrompt(createCatalog({ id: 'plain', version: '1', components: { headline: catalog.components['headline']! } }), { profile: 'signature' }).includes('name-from'), false);
  const definitions = exportCatalogJsonSchema(catalog, { inline: true })['$defs'] as Record<string, Record<string, unknown>>;
  assert.equal('anyOf' in definitions['heatmap']!, false);
  assert.equal('anyOf' in definitions['panel']!, true);
});

test('inheritedAccessibleName finds the nearest listed ancestor name by label, a11y label or text', () => {
  const outer = { next: { node: panel('Outer'), definition: catalog.components['panel'] } };
  const middle = { parent: outer, next: { node: { id: 'x', type: 'stack' }, definition: catalog.components['stack'] } };
  assert.equal(inheritedAccessibleName(middle, ['panel']), 'Outer');
  assert.equal(inheritedAccessibleName(middle, ['tabs']), undefined);
  assert.equal(inheritedAccessibleName(undefined, ['panel']), undefined);
  const fromA11y = { next: { node: { id: 'p', type: 'panel', a11y: { label: 'From a11y' } }, definition: catalog.components['panel'] } };
  assert.equal(inheritedAccessibleName(fromA11y, ['panel']), 'From a11y');
});

const required = createCatalog({ id: 'ancestor-required', version: '1', components: {
  stack: { tag: 'div', properties: {}, children: true },
  panel: { tag: 'section', properties: { label }, accessibleName: { required: true, properties: ['label'] }, children: true },
  heatmap: { tag: 'div', properties: { label }, required: ['label'], accessibleName: { required: true, properties: ['label'], fromAncestor: ['panel'] } },
} });
const errors = (root: LyraGenNode): string[] => validateView({ version: '1', catalog: { id: required.id, version: required.version }, surfaceId: 's', revision: 0, root }, required).diagnostics.filter(item => item.severity === 'error').map(item => `${item.code}@${item.path}`);

test('a required name property is required only outside a named ancestor of a listed role', () => {
  assert.deepEqual(errors(panel('Load', map())), []);
  assert.deepEqual(errors(panel('Load', map({ label: 'Own' }))), []);
  assert.ok(errors(map()).includes('props.required@/root/props/label'));
  assert.ok(errors({ id: 'root', type: 'stack', children: [map()] }).includes('props.required@/root/children/0/props/label'));
  assert.ok(errors(panel(undefined, map())).includes('props.required@/root/children/0/props/label'));
});

test('the prompt and schema mark that name conditionally required, only when a role needs it', () => {
  const prompt = buildCatalogPrompt(required, { maxCharacters: 1_000_000, profile: 'signature' });
  assert.match(prompt, /heatmap\(label@\^:/u);
  assert.equal(prompt.split('@^ = required unless an enclosing name-from role is named.').length, 2);
  assert.ok(!buildCatalogPrompt(catalog, { maxCharacters: 1_000_000, profile: 'signature' }).includes('@^'));
  const defs = (exportCatalogJsonSchema(required) as { $defs: Record<string, { allOf?: unknown }> }).$defs;
  assert.equal(defs['heatmap']!.allOf, undefined);
});

test('dashboardCatalog and liveDashboardCatalog let heatmap inherit its accessible name from a panel ancestor', () => {
  const matrix = { kind: 'matrix' as const, rowLabels: ['Mon'], colLabels: ['Day'], values: [[12]] };
  for (const cat of [dashboardCatalog(), liveDashboardCatalog]) {
    assert.deepEqual(cat.components['heatmap']!.accessibleName?.fromAncestor, ['panel']);
    const insidePanel = {
      version: '1' as const,
      catalog: { id: cat.id, version: cat.version },
      surfaceId: 'hm-panel',
      revision: 0,
      root: { id: 'p', type: 'panel', props: { label: 'Load matrix' }, children: [{ id: 'h', type: 'heatmap', props: { data: matrix } }] },
    };
    assert.equal(validateView(insidePanel, cat).ok, true, cat.id);
    const bare = { ...insidePanel, root: { id: 'h', type: 'heatmap', props: { data: matrix } } };
    assert.equal(validateView(bare, cat).ok, false, cat.id);
    const defs = (exportCatalogJsonSchema(cat) as { $defs: Record<string, { anyOf?: unknown; allOf?: unknown[] }> }).$defs;
    assert.equal('anyOf' in defs['heatmap']!, false, cat.id);
    assert.equal(JSON.stringify(defs['heatmap']!.allOf ?? []).includes('"label"'), false, cat.id);
  }
});
