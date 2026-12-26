import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialCatalog, liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { validateDashboardDefinition } from '@aceshooting/lyra-gen/persistence.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';
import type { LyraGenNode, LyraGenView } from '@aceshooting/lyra-gen/types.js';
import { dashboardFileName, savedDashboard } from './live-chat-save.js';

const boardOf = (children: readonly LyraGenNode[]): LyraGenView => ({
  version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'saved', revision: 1,
  root: { id: 'root', type: 'stack', children },
});
const intact: readonly LyraGenNode[] = [
  { id: 'title', type: 'text', text: 'Sales' },
  { id: 'name', type: 'input', props: { label: 'Name', value: '' }, bindings: { value: '/name' } },
];

test('a saved dashboard keeps the bindings and passes the strict check', () => {
  const saved = savedDashboard(boardOf(intact), 'Sales', initialCatalog);
  assert.deepEqual(saved.view.root.children?.[1]?.bindings, { value: '/name' });
  assert.deepEqual(validateDashboardDefinition(JSON.parse(JSON.stringify(saved)), initialCatalog), saved);
});

test('a dashboard with an isolated component is saved whole and opens again with isolation', () => {
  const broken: LyraGenNode = { id: 'broken', type: 'no-such-role', props: { rows: [1, 2] } };
  const saved = JSON.parse(JSON.stringify(savedDashboard(boardOf([...intact, broken]), 'Sales', initialCatalog))) as { view: LyraGenView };
  assert.deepEqual(saved.view.root.children?.[2], broken);
  assert.throws(() => validateDashboardDefinition(saved, initialCatalog));
  const reopened = validateView(saved.view, initialCatalog, { recovery: 'isolate' });
  assert.ok(reopened.ok);
  assert.deepEqual(reopened.isolated?.map(item => item.nodeId), ['broken']);
});

test('a dashboard isolation cannot contain is refused', () => {
  assert.throws(() => savedDashboard({ ...boardOf(intact), catalog: { id: 'other', version: '1' } }, 'Sales', initialCatalog), TypeError);
});

test('a legacy view the canvas repairs is saved repaired and passes the strict check', () => {
  const panel = (id: string, children: readonly LyraGenNode[]): LyraGenNode => ({ id, type: 'panel', label: 'Sales', children }) as unknown as LyraGenNode;
  const text: LyraGenNode = { id: 't1', type: 'text', text: 'Hello' };
  const view = (root: LyraGenNode): LyraGenView => ({ ...boardOf([]), catalog: { id: liveDashboardCatalog.id, version: liveDashboardCatalog.version }, root });
  for (const root of [panel('root', [text]), panel('root', [panel('p1', [text])])]) {
    assert.throws(() => validateDashboardDefinition(savedDashboard(view(root), 'Sales', liveDashboardCatalog), liveDashboardCatalog));
    const saved = savedDashboard(view(root), 'Sales', liveDashboardCatalog, true);
    assert.equal(saved.view.root.props?.['label'], 'Sales');
    assert.deepEqual(validateDashboardDefinition(JSON.parse(JSON.stringify(saved)), liveDashboardCatalog), saved);
  }
});

test('dashboardFileName guards Windows reserved stems, trailing hyphens, and NFKC fullwidth characters', () => {
  for (const reserved of ['CON', 'prn', 'Aux', 'NUL', 'COM0', 'COM9', 'LPT1', 'lpt9']) {
    const file = dashboardFileName(reserved);
    assert.notEqual(file, `${reserved.toLowerCase()}.lyra-dashboard.json`);
    assert.match(file, new RegExp(`^${reserved.toLowerCase()}-dashboard\\.lyra-dashboard\\.json$`, 'u'));
  }
  const trailing = `${'a'.repeat(63)} bbb`;
  const truncated = dashboardFileName(trailing);
  assert.equal(truncated, `${'a'.repeat(63)}.lyra-dashboard.json`);
  assert.equal(truncated.includes('-.lyra-dashboard.json'), false);
  assert.equal(dashboardFileName('Ｓａｌｅｓ ２０２６'), 'sales-2026.lyra-dashboard.json');
  assert.equal(dashboardFileName('!!!'), 'dashboard.lyra-dashboard.json');
});
