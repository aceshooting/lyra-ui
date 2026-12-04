import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dashboardCatalog } from './catalog.js';
import { buildCatalogPrompt } from './prompts.js';
import { planDashboard } from './dashboard-plan.js';
import type { LyraGenNode, LyraGenView } from './types.js';

const catalog = dashboardCatalog();
const panel = (id: string, span?: 1 | 2 | 'full'): LyraGenNode => ({ id, type: 'panel', props: { label: id, ...(span === undefined ? {} : { span }) }, children: [{ id: `${id}-t`, type: 'text', text: id }] });
const metrics: LyraGenNode = { id: 'kpis', type: 'metric-row', children: [{ id: 'k1', type: 'stat', props: { label: 'A', value: '1' } }] };
const view = (...children: LyraGenNode[]): LyraGenView => ({ version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 's', revision: 0, root: { id: 'board', type: 'board', children } });
const layout = (...children: LyraGenNode[]): string[] => planDashboard(view(...children), catalog).warnings.filter(warning => warning.code === 'layout.last-row').map(warning => warning.nodeId);

test('a board whose last desktop row is complete raises no layout warning', () => {
  assert.deepEqual(layout(panel('a'), panel('b'), panel('c')), []);
  assert.deepEqual(layout(panel('a', 2), panel('b')), []);
  assert.deepEqual(layout(metrics, panel('a', 'full'), panel('b'), panel('c', 2)), []);
  assert.deepEqual(layout(panel('a'), panel('b'), panel('c'), panel('d', 'full')), []);
  assert.deepEqual(layout(), []);
});

test('a lone or short last row warns at its last child', () => {
  assert.deepEqual(layout(panel('a'), panel('b'), panel('c'), panel('d')), ['d']);
  assert.deepEqual(layout(panel('a'), panel('b')), ['b']);
  assert.deepEqual(layout(panel('a', 2)), ['a']);
  assert.deepEqual(layout(metrics, panel('a')), ['a']);
  // A span-2 child that does not fit the rest of its row starts the next one, leaving a gap behind it.
  assert.deepEqual(layout(panel('a'), panel('b'), panel('c', 2)), ['c']);
});

test('the warning is attached to the panel and the plan, with a developer message', () => {
  const plan = planDashboard(view(panel('a'), panel('b')), catalog);
  const warning = plan.warnings.find(item => item.code === 'layout.last-row')!;
  assert.equal(warning.nodeId, 'b');
  assert.match(warning.message, /fills 2 of 3 desktop columns/u);
  assert.deepEqual(plan.panels.find(item => item.nodeId === 'b')!.warnings.map(item => item.code), ['layout.last-row']);
  assert.deepEqual(plan.panels.find(item => item.nodeId === 'a')!.warnings, []);
  assert.deepEqual(planDashboard(view(panel('a'), panel('b')), catalog), plan);
});

test('a nested board reports at plan level even when its child is not a plan panel', () => {
  const nested: LyraGenView = { ...view(), root: { id: 'root', type: 'stack', children: [{ id: 'inner', type: 'board', children: [panel('a'), panel('b')] }] } };
  const plan = planDashboard(nested, catalog);
  assert.deepEqual(plan.warnings.filter(item => item.code === 'layout.last-row').map(item => item.nodeId), ['b']);
});

const when = (node: LyraGenNode, pointer: string, value: string): LyraGenNode => ({ ...node, visible: { source: 'state', pointer, op: 'equals', value } });

test('alternative panels switched by the same state share one cell', () => {
  // A control panel plus week/year alternatives sharing a slot fills a complete row of three.
  assert.deepEqual(layout(panel('control'), when(panel('week'), '/range', 'week'), when(panel('year'), '/range', 'year'), panel('other')), []);
  assert.deepEqual(layout(panel('control'), panel('other'), when(panel('week'), '/range', 'week'), when(panel('year'), '/range', 'year')), []);
  // Conditions on different state are not alternatives, and a genuinely unfilled row still warns.
  assert.deepEqual(layout(panel('control'), when(panel('week'), '/range', 'week'), when(panel('year'), '/other', 'year')), []);
  assert.deepEqual(layout(panel('control'), when(panel('week'), '/range', 'week'), when(panel('year'), '/range', 'year')), ['year']);
});

test('the board role documents the grid in its prompt text', () => {
  const description = catalog.components['board']!.useWhen!;
  for (const fact of ['3 columns on desktop', '2 on medium', '1 on narrow', 'span 2', 'span full', 'metric-row', '1+1+1']) assert.ok(description.includes(fact), fact);
  assert.ok(buildCatalogPrompt(catalog, { maxCharacters: 1_000_000, examples: false }).includes('3 columns on desktop'));
});
