import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardCatalog, initialCatalog } from './catalog.js';
import { lookupCatalogDocs, validateDashboardInput } from './dashboard-input.js';
import { LYRA_GEN_ISOLATED_TYPE } from './isolation.js';
import { listCatalogRoles } from './prompts.js';
import type { LyraGenNode } from './types.js';

const catalog = dashboardCatalog(initialCatalog);
const envelope = { surfaceId: 'live', revision: 2 };
const text = (id: string): LyraGenNode => ({ id, type: 'text', text: id });
const panel = (id: string, ...children: LyraGenNode[]): LyraGenNode => ({ id, type: 'panel', props: { label: id }, children: children.length ? children : [text(`${id}-t`)] });
const bad = (id: string): LyraGenNode => ({ id, type: 'no-such-role' });
const board = (...children: LyraGenNode[]): LyraGenNode => ({ id: 'board', type: 'board', children });
const codes = (result: { readonly diagnostics: readonly { readonly code: string }[] }): string[] => result.diagnostics.map(d => d.code);

test('a complete board is accepted with a trimmed title, its envelope and no warnings', () => {
  const result = validateDashboardInput(catalog, { title: '  Sales  ', board: board(panel('a'), panel('b'), panel('c')) }, envelope);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.title, 'Sales');
  assert.deepEqual([result.view.surfaceId, result.view.revision, result.view.catalog.id], ['live', 2, catalog.id]);
  assert.deepEqual([result.storable.surfaceId, result.storable.root.id], ['live', 'board']);
  assert.deepEqual(result.isolated, []);
  assert.deepEqual(result.warnings, []);
});

test('a board sent as a JSON string, with a stray closing bracket, is accepted', () => {
  const result = validateDashboardInput(catalog, { title: 'T', board: `${JSON.stringify(board(panel('a'), panel('b'), panel('c')))}}` }, envelope);
  assert.equal(result.ok, true);
  const broken = validateDashboardInput(catalog, { title: 'T', board: '{"id":' }, envelope);
  assert.equal(broken.ok, false);
  assert.equal(!broken.ok && broken.diagnostics[0]!.code, 'tool-input.invalid');
  assert.match(!broken.ok ? broken.repairMessage : '', /^board is not valid JSON: .+ Send the complete board as an object with id, type and children\.$/u);
});

test('the title is a non-empty string of at most 120 characters', () => {
  const ok = board(panel('a'), panel('b'), panel('c'));
  assert.equal(validateDashboardInput(catalog, { title: 'x'.repeat(120), board: ok }, envelope).ok, true);
  for (const title of ['x'.repeat(121), '   ', '', 7, undefined]) {
    const result = validateDashboardInput(catalog, { title, board: ok }, envelope);
    assert.equal(result.ok, false, String(title));
    assert.deepEqual(!result.ok && codes(result), ['dashboard-input.title'], String(title));
  }
});

test('input, board, board type and children are checked before validation, in that order', () => {
  const cases: readonly [unknown, string][] = [
    [null, 'dashboard-input.object'],
    [[1], 'dashboard-input.object'],
    [{ title: 'T', board: [1] }, 'dashboard-input.board'],
    [{ title: 'T', board: 5 }, 'dashboard-input.board'],
    [{ title: 'T', board: { id: 'r', type: 'stack', children: [text('a')] } }, 'dashboard-input.board-type'],
    [{ title: 'T', board: { id: 'r', type: 'board', children: [] } }, 'dashboard-input.children'],
    [{ title: 'T', board: { id: 'r', type: 'board' } }, 'dashboard-input.children'],
  ];
  for (const [input, code] of cases) {
    const result = validateDashboardInput(catalog, input, envelope);
    assert.equal(result.ok, false, code);
    assert.deepEqual(!result.ok && codes(result), [code], code);
    assert.ok(!result.ok && result.repairMessage.length > 0, code);
  }
  const array = validateDashboardInput(catalog, { title: 'T', board: [1] }, envelope);
  assert.match(!array.ok ? array.repairMessage : '', /received an array/u);
});

test('the size bound applies to the string and to the object board', () => {
  const big = board(panel('a', { id: 'long', type: 'text', text: 'x'.repeat(2000) }), panel('b'), panel('c'));
  const asObject = validateDashboardInput(catalog, { title: 'T', board: big }, { ...envelope, maxLength: 1000 });
  assert.deepEqual(!asObject.ok && codes(asObject), ['dashboard-input.too-large']);
  const asString = validateDashboardInput(catalog, { title: 'T', board: JSON.stringify(big) }, { ...envelope, maxLength: 1000 });
  assert.deepEqual(!asString.ok && codes(asString), ['tool-input.too-large']);
  assert.equal(validateDashboardInput(catalog, { title: 'T', board: big }, envelope).ok, true);
});

test('a component-local defect is isolated with its own repair text while the board renders', () => {
  const result = validateDashboardInput(catalog, { title: 'T', board: board(panel('a'), panel('b', bad('broken')), panel('c')) }, envelope);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.isolated.map(entry => entry.nodeId), ['broken']);
  assert.match(result.isolated[0]!.repair, /catalog\.component/u);
  const stored = JSON.stringify(result.storable);
  assert.match(stored, /no-such-role/u);
  assert.match(JSON.stringify(result.view), new RegExp(LYRA_GEN_ISOLATED_TYPE, 'u'));
});

test('a board with no intact section, or more isolations than allowed, goes back for repair', () => {
  const lone = validateDashboardInput(catalog, { title: 'T', board: board(panel('a', bad('x'))) }, envelope);
  assert.equal(lone.ok, false);
  assert.ok(!lone.ok && codes(lone).includes('isolation.no-intact-section'));
  assert.match(!lone.ok ? lone.repairMessage : '', /^The dashboard did not validate\..*\n.*catalog\.component/su);
  const many = board(panel('a', bad('x1')), panel('b', bad('x2')), panel('c', bad('x3')), panel('d', bad('x4')), panel('e'));
  const limited = validateDashboardInput(catalog, { title: 'T', board: many }, envelope);
  assert.ok(!limited.ok && codes(limited).includes('isolation.limit'));
  assert.equal(validateDashboardInput(catalog, { title: 'T', board: many }, { ...envelope, maxIsolated: 4 }).ok, true);
});

test('a short last desktop row is a layout.last-row warning, not a failure', () => {
  const result = validateDashboardInput(catalog, { title: 'T', board: board(panel('a'), panel('b')) }, envelope);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.warnings.map(w => [w.code, w.severity, w.path]), [['layout.last-row', 'warning', '/root/children/1']]);
  assert.match(result.warnings[0]!.message, /fills 2 of 3 desktop columns/u);
});

test('an invalid envelope throws like createViewFromRoot', () => {
  assert.throws(() => validateDashboardInput(catalog, { title: 'T', board: board(panel('a')) }, { surfaceId: '', revision: 0 }), RangeError);
});

test('the overview lists every role with its aliases, and a query ranks at most 40 with summaries', () => {
  const all = lookupCatalogDocs(catalog, { element: 'overview' });
  assert.equal(all.ok, true);
  const roles = listCatalogRoles(catalog);
  assert.equal(all.content.split('\n').length, roles.length);
  const chart = roles.find(entry => entry.aliases.length > 0)!;
  assert.ok(all.content.split('\n').includes(`${chart.role} (${chart.aliases.join(', ')})`));
  const ranked = lookupCatalogDocs(catalog, { element: 'overview', query: ' chart ' });
  assert.equal(ranked.ok, true);
  const lines = ranked.content.split('\n');
  assert.ok(lines.length >= 1 && lines.length <= 40);
  assert.ok(lines.every(line => line.includes(' — ')));
  assert.equal(lookupCatalogDocs(catalog, { element: 'overview', query: 'zzzzqqqq-nothing' }).content, 'No matches. Read overview without a query for all roles.');
  assert.deepEqual(lookupCatalogDocs(catalog, { element: 'overview', query: 'x'.repeat(81) }), { ok: false, content: 'Use a search phrase of up to 80 characters.' });
  assert.equal(lookupCatalogDocs(catalog, { element: 'overview', query: 3 }).ok, false);
});

test('a role answers with its bounded reference as JSON; unknown and malformed requests fail', () => {
  const role = lookupCatalogDocs(catalog, { element: 'panel' });
  assert.equal(role.ok, true);
  assert.ok(role.content.length <= 8192);
  assert.equal((JSON.parse(role.content) as { role?: string }).role, 'panel');
  assert.deepEqual(lookupCatalogDocs(catalog, { element: 'no-such-role' }), { ok: false, content: 'Unknown role. Read overview to discover supported roles.' });
  for (const input of [null, 'panel', {}, { element: 7 }, { element: 'x'.repeat(65) }]) {
    assert.deepEqual(lookupCatalogDocs(catalog, input), { ok: false, content: 'Supply a role name or overview.' });
  }
});
