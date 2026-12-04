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

const when = (node: LyraGenNode, pointer: string, op: 'equals' | 'notEquals' | 'truthy' | 'falsy', value?: string): LyraGenNode => ({ ...node, visible: { source: 'state', pointer, op, ...(value === undefined ? {} : { value }) } });
const eq = (id: string, value: string, span?: 1 | 2 | 'full'): LyraGenNode => when(panel(id, span), '/range', 'equals', value);
const messages = (...children: LyraGenNode[]): string[] => planDashboard(view(...children), catalog).warnings.filter(warning => warning.code === 'layout.last-row').map(warning => warning.message);

test('mutually exclusive alternatives share one slot, so the what-if pattern is not flagged', () => {
  assert.deepEqual(layout(panel('control'), eq('week', 'week'), eq('year', 'year'), panel('other')), []);
  assert.deepEqual(layout(panel('control'), panel('other'), eq('week', 'week'), eq('year', 'year')), []);
  assert.deepEqual(layout(panel('control'), panel('other'), when(panel('on'), '/x', 'truthy'), when(panel('off'), '/x', 'falsy')), []);
  // A genuinely unfilled row still warns, and names the state that leaves it.
  assert.deepEqual(layout(panel('control'), eq('week', 'week'), eq('year', 'year')), ['week']);
  assert.match(messages(panel('control'), eq('week', 'week'), eq('year', 'year'))[0]!, /in 2 of 2 states, e\.g\. when \/range = week/u);
});

test('alternatives with different spans are each planned', () => {
  // week (span 2) completes the row with the control; year (span 1) leaves a gap.
  const found = messages(panel('control'), eq('week', 'week', 2), eq('year', 'year'));
  assert.equal(found.length, 1);
  assert.match(found[0]!, /fills 2 of 3 desktop columns when \/range = year/u);
  assert.deepEqual(layout(panel('control'), eq('week', 'week', 2), eq('year', 'year', 2)), []);
});

test('conditions that can both hold are not alternatives', () => {
  // Two truthy conditions, or equals + notEquals, may both show: each is planned shown and hidden.
  assert.deepEqual(layout(panel('a'), panel('b'), when(panel('c'), '/x', 'truthy'), when(panel('d'), '/x', 'truthy')), ['d']);
  assert.deepEqual(layout(panel('a'), panel('b'), eq('week', 'week'), when(panel('year'), '/range', 'notEquals', 'year')), ['year']);
});

test('children sharing one predicate share one truth value, and labels never contradict themselves', () => {
  const on = (id: string): LyraGenNode => when(panel(id), '/on', 'truthy');
  // Set: control + A + B fill the row; unset: only the control stays.
  const found = messages(panel('control'), on('a'), on('b'));
  assert.equal(found.length, 1);
  assert.match(found[0]!, /fills 1 of 3 desktop columns when not \(\/on is set\)/u);
  assert.ok(!/ and /u.test(found[0]!));
  // Two panels on /period = week and one on /period = year, inside one exclusive group.
  assert.deepEqual(layout(panel('control'), eq('w1', 'week'), eq('w2', 'week'), eq('y', 'year')), ['y']);
  assert.match(messages(panel('control'), eq('w1', 'week'), eq('w2', 'week'), eq('y', 'year'))[0]!, /fills 2 of 3 desktop columns when \/range = year/u);
  assert.deepEqual(layout(panel('control'), eq('w1', 'week'), eq('w2', 'week'), eq('y1', 'year'), eq('y2', 'year')), []);
});

test('a lone conditional panel takes no slot while hidden', () => {
  assert.deepEqual(layout(panel('a'), panel('b'), when(panel('c'), '/x', 'truthy')), ['b']);
  assert.match(messages(panel('a'), panel('b'), when(panel('c'), '/x', 'truthy'))[0]!, /when not \(\/x is set\)/u);
  assert.deepEqual(layout(panel('a'), panel('b', 'full'), when(panel('c'), '/x', 'truthy')), ['c']);
});

test('non-adjacent alternatives land where the shown one sits', () => {
  assert.deepEqual(layout(eq('week', 'week', 2), panel('a'), panel('b', 2), panel('c'), eq('year', 'year')), ['year']);
  assert.deepEqual(layout(eq('week', 'week', 2), panel('a'), panel('b', 2), panel('c'), eq('year', 'year', 2)), []);
});

test('a board with too many conditional panels is planned once with everything shown', () => {
  const many = Array.from({ length: 6 }, (_, index) => when(panel(`p${index}`), `/s${index}`, 'truthy'));
  assert.deepEqual(layout(...many), []);
  assert.deepEqual(layout(...many, panel('last')), ['last']);
});

test('the board role documents the grid in its prompt text', () => {
  const description = catalog.components['board']!.useWhen!;
  for (const fact of ['3 columns on desktop', '2 on medium', '1 on narrow', 'span 2', 'span full', 'metric-row', '1+1+1']) assert.ok(description.includes(fact), fact);
  assert.ok(buildCatalogPrompt(catalog, { maxCharacters: 1_000_000, examples: false }).includes('3 columns on desktop'));
});
