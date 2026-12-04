import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, dashboardCatalog, initialCatalog } from './catalog.js';
import { buildCatalogPrompt, exportCatalogJsonSchema } from './prompts.js';
import { validateView } from './runtime.js';
import type { JsonObject, LyraGenCatalog, LyraGenComponent, LyraGenNode, LyraGenView } from './types.js';

const pool = dashboardCatalog(initialCatalog);
const props = (node: JsonObject): JsonObject => (node['props'] ?? {}) as JsonObject;
/** The host's stored-view vocabulary, attached to the published roles instead of re-declaring them. */
const legacy: Readonly<Record<string, NonNullable<LyraGenComponent['legacy']>>> = {
  'bar-list': node => {
    const { currency, ...rest } = props(node);
    const items = rest['items'];
    // An empty ranking was stored before items needed an entry; it becomes an empty state.
    if (Array.isArray(items) && items.length === 0) return { id: node['id'] as string, type: 'empty', props: { heading: (rest['label'] ?? 'No data') } };
    if (typeof currency !== 'string') return undefined;
    return { ...node, props: { ...rest, format: rest['format'] ?? { style: 'currency', currency, maximumFractionDigits: 0 } } } as JsonObject;
  },
  panel: node => {
    const { wide, ...rest } = props(node);
    return wide === undefined ? undefined : { ...node, props: { ...rest, ...(wide === true && rest['span'] === undefined ? { span: 2 } : {}) } };
  },
  heatmap: (node, { parent }) => props(node)['label'] !== undefined || parent?.['type'] !== 'panel' ? undefined : { ...node, props: { ...props(node), label: props(parent)['label']! } },
};
const catalog: LyraGenCatalog = createCatalog({ ...pool, id: 'host', version: '1', components: Object.fromEntries(Object.entries(pool.components).map(([role, component]) => [role, legacy[role] ? { ...component, legacy: legacy[role] } : component])) });
const view = (children: LyraGenNode[]): LyraGenView => ({ version: '1', catalog: { id: 'host', version: '1' }, surfaceId: 'stored', revision: 3, root: { id: 'root', type: 'board', children } });
const stored = view([
  { id: 'p1', type: 'panel', props: { label: 'Load by shift', wide: true }, children: [{ id: 'h', type: 'heatmap', props: { data: { kind: 'matrix', rowLabels: ['Mon'], colLabels: ['Day'], values: [[1]] } } }] } as never,
  { id: 'p2', type: 'panel', props: { label: 'Top pages' }, children: [
    { id: 'b', type: 'bar-list', props: { label: 'Top pages', currency: 'eur', items: [{ label: '/home', value: 3 }] } } as never,
    { id: 'e', type: 'bar-list', props: { label: 'Refunds', items: [] } } as never,
  ] },
]);

test('stored views in earlier role shapes are rewritten by trusted legacy normalizers before validation', () => {
  assert.equal(validateView(stored, catalog).ok, false);
  const result = validateView(stored, catalog, { legacy: true });
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  if (!result.ok) return;
  const [p1, p2] = result.value.root.children!;
  assert.deepEqual(p1!.props, { label: 'Load by shift', span: 2 });
  assert.equal(p1!.children![0]!.props!['label'], 'Load by shift');
  assert.deepEqual(p2!.children![0]!.props!['format'], { style: 'currency', currency: 'eur', maximumFractionDigits: 0 });
  assert.deepEqual(p2!.children![1], { id: 'e', type: 'empty', props: { heading: 'Refunds' } });
  assert.deepEqual(result.diagnostics.map(d => [d.code, d.path, d.severity]), [
    ['node.legacy', '/root/children/0', 'warning'],
    ['node.legacy', '/root/children/0/children/0', 'warning'],
    ['node.legacy', '/root/children/1/children/0', 'warning'],
    ['node.legacy', '/root/children/1/children/1', 'warning'],
  ]);
});

test('legacy normalizers never reach the model and never change identity', () => {
  const small = (withLegacy: boolean): LyraGenCatalog => createCatalog({ ...pool, id: 'host', version: '1', components: Object.fromEntries(['stack', 'text', 'bar-list'].map(role => [role, withLegacy && legacy[role] ? { ...pool.components[role]!, legacy: legacy[role] } : pool.components[role]!])) });
  const prompt = buildCatalogPrompt(small(true));
  assert.equal(JSON.stringify(exportCatalogJsonSchema(small(true))).includes('legacy'), false);
  assert.equal(prompt, buildCatalogPrompt(small(false)));
  const renaming = createCatalog({ ...catalog, components: { ...catalog.components, panel: { ...catalog.components['panel']!, legacy: node => ({ ...node, id: 'other' }) } } });
  const kept = validateView(view([{ id: 'p', type: 'panel', props: { label: 'A', wide: true } } as never]), renaming, { legacy: true });
  assert.equal(kept.ok, false);
  assert.equal(kept.diagnostics.some(d => d.code === 'node.legacy'), false);
  const throwing = createCatalog({ ...catalog, components: { ...catalog.components, panel: { ...catalog.components['panel']!, legacy: () => { throw new Error('host bug'); } } } });
  assert.equal(validateView(view([{ id: 'p', type: 'panel', props: { label: 'A' } }]), throwing, { legacy: true }).ok, true);
});
