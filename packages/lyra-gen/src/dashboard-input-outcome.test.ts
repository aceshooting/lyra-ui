import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardCatalog, initialCatalog } from './catalog.js';
import { describeDashboardInputOutcome, validateDashboardInput } from './dashboard-input.js';
import type { LyraGenNode } from './types.js';

const catalog = dashboardCatalog(initialCatalog);
const envelope = { surfaceId: 'live', revision: 1 };
const text = (id: string): LyraGenNode => ({ id, type: 'text', text: id });
const panel = (id: string, ...children: LyraGenNode[]): LyraGenNode => ({ id, type: 'panel', props: { label: id }, children: children.length ? children : [text(`${id}-t`)] });
const board = (...children: LyraGenNode[]): LyraGenNode => ({ id: 'board', type: 'board', children });
const check = (root: LyraGenNode) => validateDashboardInput(catalog, { title: 'T', board: root }, envelope);

test('a rejected board is an error carrying the repair message after the docs hint', () => {
  const rejected = check(board());
  assert.equal(rejected.ok, false);
  const repair = !rejected.ok ? rejected.repairMessage : '';
  assert.deepEqual(describeDashboardInputOutcome(rejected), { text: `Not rendered; see read_element_docs. ${repair}`, isError: true, shown: false, provisional: false });
  assert.equal(describeDashboardInputOutcome(rejected, { docsTool: 'docs_lookup' }).text, `Not rendered; see docs_lookup. ${repair}`);
  assert.equal(describeDashboardInputOutcome(rejected, { docsTool: false }).text, `Not rendered. ${repair}`);
});

test('isolated components ask for another render, shown provisionally only on request', () => {
  const isolated = check(board(panel('a', { id: 'broken', type: 'no-such-role' }), panel('b'), panel('c')));
  assert.equal(isolated.ok, true);
  const note = isolated.ok ? isolated.isolated[0]!.repair : '';
  assert.deepEqual(describeDashboardInputOutcome(isolated), {
    text: `Not rendered. These components are broken: broken. Fix them and call render_dashboard again with the whole board.\nbroken: ${note}`,
    isError: false, shown: false, provisional: false,
  });
  assert.deepEqual(describeDashboardInputOutcome(isolated, { show: { isolated: true }, renderTool: 'draw' }), {
    text: `Rendered for now with these components marked as broken: broken. Fix them and call draw again with the whole board.\nbroken: ${note}`,
    isError: false, shown: true, provisional: true,
  });
});

test('a blocking layout warning asks for one more render; showing it makes the board provisional', () => {
  const short = check(board(panel('a'), panel('b')));
  assert.ok(short.ok);
  const advice = short.ok ? short.warnings[0]!.message.replace(/\s+/gu, ' ') : '';
  assert.deepEqual(describeDashboardInputOutcome(short), {
    text: `Not rendered yet: the layout needs a change. ${advice} Call render_dashboard once more with the adjusted board.`,
    isError: false, shown: false, provisional: false,
  });
  assert.deepEqual(describeDashboardInputOutcome(short, { show: { warnings: true } }), {
    text: `Rendered for now, but the layout needs a change. ${advice} Call render_dashboard once more with the adjusted board.`,
    isError: false, shown: true, provisional: true,
  });
});

test('an accepted board, or one with only non-blocking warnings, is shown as final', () => {
  const accepted = { text: 'Dashboard accepted and rendered.', isError: false, shown: true, provisional: false };
  assert.deepEqual(describeDashboardInputOutcome(check(board(panel('a'), panel('b'), panel('c')))), accepted);
  const quiet = check(board(panel('a'), panel('b'), { id: 'c', type: 'panel', props: { label: 'c' } }));
  assert.ok(quiet.ok && quiet.warnings.length === 1 && !quiet.warnings[0]!.blocking);
  assert.deepEqual(describeDashboardInputOutcome(quiet), accepted);
});
