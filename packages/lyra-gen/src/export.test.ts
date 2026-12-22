import assert from 'node:assert/strict';
import test from 'node:test';
import { exportLyraTemplate } from './export.js';
import type { DashboardExportPolicy } from './export.js';
import type { LyraGenCatalog, LyraGenView } from './types.js';

const catalog: LyraGenCatalog = { id: 'public', version: '1', components: {
  text: { tag: 'p', properties: {}, text: true },
  card: { tag: 'lr-card', properties: { appearance: { type: 'string' }, data: { type: 'array', items: { type: 'number' } } }, children: true },
} };
const policy: DashboardExportPolicy = {
  components: { text: { tag: 'p', properties: [] }, card: { tag: 'lr-card', import: '@aceshooting/lyra-ui/components/lr-card.js', properties: ['appearance', 'data'] } },
  allowProperty: (_node, name) => name !== 'data', allowText: () => true,
};
const view: LyraGenView = { version: '1', catalog: { id: 'public', version: '1' }, surfaceId: 'dashboard', revision: 1, root: { id: 'panel', type: 'card', props: { appearance: 'outlined', data: [42] }, children: [{ id: 'label', type: 'text', text: 'Hello <script>danger</script> ${alert(1)} `world`' }] } };
test('export contains public imports and only individually approved literal values', () => {
  const result = exportLyraTemplate(view, catalog, policy);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.value.imports, ['@aceshooting/lyra-ui/components/lr-card.js']);
  assert.match(result.value.code, /\.appearance=\$\{"outlined"\}/);
  assert.ok(result.value.code.includes('\\u003cscript>danger\\u003c/script>'));
  assert.ok(result.value.code.includes('\\u003cscript>'));
  assert.ok(!result.value.code.includes('<script>'));
  assert.ok(!result.value.code.includes('[42]'));
  assert.ok(result.diagnostics.some(diagnostic => diagnostic.code === 'export.redacted'));
});
test('export rejects arbitrary imports, unsafe tags, undeclared props and incompatible catalog versions', () => {
  assert.equal(exportLyraTemplate(view, catalog, { ...policy, components: { ...policy.components, card: { tag: 'lr-card', import: 'https://example.test/code.js', properties: ['appearance'] } } }).ok, false);
  assert.equal(exportLyraTemplate({ ...view, catalog: { id: 'public', version: '2' } }, catalog, policy).ok, false);
  assert.equal(exportLyraTemplate({ ...view, root: { id: 'x', type: 'card', props: { onclick: 'alert(1)' } } }, catalog, policy).ok, false);
  assert.equal(exportLyraTemplate(view, { ...catalog, components: { ...catalog.components, card: { ...catalog.components['card']!, tag: 'script' } } }, { ...policy, components: { ...policy.components, card: { tag: 'script', properties: [] } } }).ok, false);
});
test('text is omitted unless the host approves it, and accessors are never invoked', () => {
  const result = exportLyraTemplate(view, catalog, { ...policy, allowText: () => false });
  assert.equal(result.ok, true);
  if (result.ok) assert.ok(!result.value.code.includes('Hello'));
  let getterCalls = 0;
  const malicious = { ...view, get revision() { getterCalls++; return 2; } };
  assert.equal(exportLyraTemplate(malicious, catalog, policy).ok, false);
  assert.equal(getterCalls, 0);
});
test('bounded export rejects a deeply nested or duplicate-identity input', () => {
  assert.equal(exportLyraTemplate(view, catalog, { ...policy, maxNodes: 1 }).ok, false);
  assert.equal(exportLyraTemplate(view, catalog, { ...policy, maxBytes: 10 }).ok, false);
  assert.equal(exportLyraTemplate({ ...view, root: { id: 'panel', type: 'card', children: [{ id: 'panel', type: 'text', text: 'Duplicate' }] } }, catalog, policy).ok, false);
});
test('export preserves trusted structural styles and rejects redacted required accessible names', () => {
  const namedCatalog: LyraGenCatalog = { ...catalog, components: { ...catalog.components, text: { ...catalog.components['text']!, accessibleName: { required: true, text: true } } } };
  assert.equal(exportLyraTemplate(view, namedCatalog, { ...policy, allowText: () => false }).ok, false);
  const result = exportLyraTemplate(view, catalog, policy);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.ok(result.value.code.includes('export const dashboardStyles = css`'));
    assert.ok(result.value.code.includes('gap: var(--lr-space-m)'));
    assert.ok(result.value.code.includes('data-gen-type=${"card"}'));
  }
});
test('only the reviewed public table adapter is emitted; arbitrary host adapters reject', () => {
  const adaptedCatalog: LyraGenCatalog = { ...catalog, components: { ...catalog.components, card: { ...catalog.components['card']!, prepareProperties: props => props } } };
  const result = exportLyraTemplate(view, adaptedCatalog, policy);
  assert.equal(result.ok, false);
  assert.ok(result.diagnostics.some(diagnostic => diagnostic.message.includes('no qualified static export')));
});


test('formatted table export refuses silently different locale presentation', async () => {
  const { initialCatalog } = await import('./catalog.js');
  const document: LyraGenView = { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'formatted', revision: 0, root: { id: 'records', type: 'table', props: { caption: 'Records', columns: [{ key: 'c0', label: 'Count', format: { kind: 'number' } }], rows: [{ c0: 1234.5 }] } } };
  const result = exportLyraTemplate(document, initialCatalog, { components: { table: { tag: 'lr-table', import: '@aceshooting/lyra-ui/components/lr-table.js', properties: ['caption', 'columns', 'rows'] } }, allowText: () => true, allowProperty: () => true });
  assert.equal(result.ok, false);
  assert.ok(result.diagnostics.some(diagnostic => diagnostic.message.includes('host locale')));
});

test('data-grid export keeps unformatted columns and refuses formatted ones', async () => {
  const { dashboardCatalog } = await import('./catalog.js');
  const overlay = dashboardCatalog();
  const grid = (column: Record<string, unknown>): LyraGenView => ({ version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: 'grid', revision: 0, root: { id: 'orders', type: 'data-grid', props: { label: 'Orders', columns: [column], data: [{ c0: 1234.5 }] } } } as LyraGenView);
  const gridPolicy: DashboardExportPolicy = { components: { 'data-grid': { tag: 'lr-data-grid', import: '@aceshooting/lyra-ui/components/lr-data-grid.js', properties: ['label', 'columns', 'data'] } }, allowText: () => true, allowProperty: () => true };
  const plain = exportLyraTemplate(grid({ field: 'c0', label: 'Total', width: 120 }), overlay, gridPolicy);
  assert.equal(plain.ok, true, JSON.stringify(plain.diagnostics));
  const formatted = exportLyraTemplate(grid({ field: 'c0', label: 'Total', format: { kind: 'number', style: 'currency', currency: 'EUR' } }), overlay, gridPolicy);
  assert.equal(formatted.ok, false);
  assert.ok(formatted.diagnostics.some(diagnostic => diagnostic.message.includes('host locale')));
});

test('a computed format-date time zone passes the export allowlist and policy', async () => {
  const { answerBlocksCatalog, dashboardCatalog, initialCatalog } = await import('./catalog.js');
  const find = (role: string) => [initialCatalog, answerBlocksCatalog(), dashboardCatalog()].map(source => source.components[role]).find(Boolean)!;
  const catalog: LyraGenCatalog = { id: 'dates', version: '1', components: { 'format-date': find('format-date') } };
  const document: LyraGenView = { version: '1', catalog: { id: 'dates', version: '1' }, surfaceId: 'dates', revision: 0, root: { id: 'due', type: 'format-date', props: { date: '2026-12-01' } } };
  const component = { tag: 'lr-format-date', import: '@aceshooting/lyra-ui/components/lr-format-date.js' };
  const denied = exportLyraTemplate(document, catalog, { components: { 'format-date': { ...component, properties: ['date', 'timeZone'] } }, allowText: () => true, allowProperty: (_node, name) => name !== 'timeZone' });
  assert.equal(denied.ok, true);
  assert.doesNotMatch(denied.ok ? denied.value.code : '', /timeZone/u);
  const unlisted = exportLyraTemplate(document, catalog, { components: { 'format-date': { ...component, properties: ['date'] } }, allowText: () => true, allowProperty: () => true });
  assert.doesNotMatch(unlisted.ok ? unlisted.value.code : '', /timeZone/u);
  const allowed = exportLyraTemplate(document, catalog, { components: { 'format-date': { ...component, properties: ['date', 'timeZone'] } }, allowText: () => true, allowProperty: () => true });
  assert.match(allowed.ok ? allowed.value.code : '', /\.timeZone=/u);
});

test('a tracker category naming both a variant and a colour is not exported as written', async () => {
  const { answerBlocksCatalog, dashboardCatalog, initialCatalog } = await import('./catalog.js');
  const tracker = [initialCatalog, answerBlocksCatalog(), dashboardCatalog()].map(source => source.components['tracker']).find(Boolean)!;
  const catalog: LyraGenCatalog = { id: 'strip', version: '1', components: { tracker } };
  const document: LyraGenView = { version: '1', catalog: { id: 'strip', version: '1' }, surfaceId: 'strip', revision: 0, root: { id: 'uptime', type: 'tracker', props: { label: 'Uptime', categories: [{ id: 'up', variant: 'success', color: 'var(--lr-color-danger)', label: 'Up' }], items: [{ id: 'd1', categoryId: 'up', label: 'Day 1' }] } } };
  const result = exportLyraTemplate(document, catalog, { components: { tracker: { tag: 'lr-sequence-strip', import: '@aceshooting/lyra-ui/components/lr-sequence-strip.js', properties: ['label', 'categories', 'items'] } }, allowText: () => true, allowProperty: () => true });
  assert.equal(result.ok, false);
});

test('a role that always sets extra properties exports them, or says what the host has to approve', async () => {
  const { dashboardCatalog } = await import('./catalog.js');
  const { isLiteralAdapter } = await import('./literal-adapter.js');
  const overlay = dashboardCatalog();
  const adapted = Object.entries(overlay.components).filter(([, component]) => isLiteralAdapter(component.prepareProperties));
  assert.deepEqual(adapted.map(([role]) => role).sort(), ['alert', 'entity-card', 'generation-metrics', 'graph', 'markdown', 'number-input', 'panel', 'period-picker', 'rating', 'stream-status']);
  const mapping = (without?: string): DashboardExportPolicy['components'] => Object.fromEntries(Object.entries(overlay.components).map(([role, component]) => [role, {
    tag: component.tag, ...(component.tag.startsWith('lr-') ? { import: `@aceshooting/lyra-ui/components/${component.tag}.js` } : {}),
    properties: [...Object.keys(component.properties), ...(component.hostProperties ?? [])].filter(name => name !== without),
  }]));
  const permissive: DashboardExportPolicy = { components: mapping(), allowText: () => true, allowProperty: () => true };
  for (const [role, component] of adapted) {
    // Names that hold "token" are never exported, whatever they count.
    const props = Object.fromEntries(Object.entries(component.examples![0]!.props ?? {}).filter(([name]) => !name.startsWith('token')));
    const document: LyraGenView = { version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: 'fixed', revision: 0, root: { ...component.examples![0]!, props } };
    const exported = exportLyraTemplate(document, overlay, permissive);
    assert.equal(exported.ok, true, `${role}: ${JSON.stringify(exported.diagnostics)}`);
    const added = Object.keys(component.prepareProperties!(props)).filter(name => !Object.hasOwn(props, name));
    for (const name of added) {
      assert.ok(exported.ok && exported.value.code.includes(`.${name}=`), `${role} exports ${name}`);
      for (const strict of [{ ...permissive, components: mapping(name) }, { ...permissive, allowProperty: (_node: unknown, property: string) => property !== name }]) {
        const refused = exportLyraTemplate(document, overlay, strict);
        assert.equal(refused.ok, false, `${role} without ${name}`);
        assert.ok(refused.diagnostics.some(diagnostic => diagnostic.path.endsWith(`/props/${name}`) && diagnostic.message.startsWith('The component always sets this property')));
      }
    }
  }
});
