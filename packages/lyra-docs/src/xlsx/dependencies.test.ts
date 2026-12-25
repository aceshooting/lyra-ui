import assert from 'node:assert/strict';
import test from 'node:test';
import { formula, number, row, workbook } from '../../test/xlsx-fixtures.js';
import { cellAt, commit, edit, openSession } from '../../test/xlsx-session.js';
import { xlsxCellName } from './address.js';
import { DependencyGraph, type FormulaSource } from './dependencies.js';
import type { CellRecord } from './sheet-scanner.js';

/** The names of the formulas on the first sheet that lose their result when A1 changes. */
async function staleAfter(formulas: Readonly<Record<string, string>>, more: { names?: string; other?: string; change?: string; sheet?: number } = {}): Promise<string[]> {
  const rows = new Map<number, string>();
  for (const [name, text] of Object.entries(formulas)) { const line = Number(/\d+/.exec(name)![0]); rows.set(line, (rows.get(line) ?? '') + formula(name, text, 1)); }
  const session = await openSession(workbook({ names: more.names ?? '', sheets: [[...rows].map(([line, cells]) => row(line, cells)).join(''), { name: 'Other one', rows: more.other ?? '' }] }));
  commit(session, edit(more.change ?? 'A1', 5, more.sheet ?? 0));
  return Object.keys(formulas).filter(name => cellAt(session, name)!.stale);
}

test('references of every shape are followed, and others are left alone', async () => {
  assert.deepEqual(await staleAfter({ B1: 'A1', B2: '$A$1+1', B3: 'SUM(A1:A9)', B4: 'SUM(A:A)', B5: 'SUM(1:1)', B6: 'SUM(A2:A9)', B7: 'C1', B8: '"A1"', B9: 'LOG10(2)', C10: 'Sheet1!A1', C11: '\'Other one\'!A1',
    C12: 'B12', C13: 'SUM(C$1:C1,\'other ONE\'!A1)', D14: 'TODAY()', D15: 'NA()+TRUE' }), ['B1', 'B2', 'B3', 'B4', 'B5', 'C10']);
});

test('a change is followed through other formulas and sheets', async () => {
  const session = await openSession(workbook({ sheets: [row(1, number('A1', 1) + formula('B1', 'Two!A1')), { name: 'Two', rows: row(1, formula('A1', 'Sheet1!A1*2') + formula('B1', '1+1')) }] }));
  commit(session, edit('A1', 2));
  assert.deepEqual([cellAt(session, 'B1')!.stale, cellAt(session, 'A1', 1)!.stale, cellAt(session, 'B1', 1)!.stale], [true, true, false]);
});

test('defined names are resolved with their scope', async () => {
  const names = '<definedName name="Rate">Sheet1!$A$1</definedName><definedName name="Far">Sheet1!$Z$9</definedName><definedName name="Moving">Sheet1!A1</definedName><definedName name="Loop">Loop+1</definedName>' +
    '<definedName name="Local" localSheetId="0">Sheet1!$A$1</definedName><definedName name="Local" localSheetId="1">Sheet1!$Z$9</definedName><definedName name="Sum">SUM(Sheet1!$A$1:$A$3)</definedName>';
  assert.deepEqual(await staleAfter({ B1: 'rate*2', B2: 'Far', B3: 'Moving', B4: 'Loop', B5: 'Local', B6: '\'Other one\'!Local', B7: 'Sum', B8: 'Nowhere' }, { names }), ['B1', 'B3', 'B4', 'B5', 'B7', 'B8']);
});

test('whatever is not understood counts as dependent', async () => {
  const unclear = { B1: 'INDIRECT("Z9")', B2: 'OFFSET(Z1,1,1)', B3: 'SUM(Table1[Amount])', B4: '[1]Book!Z9', B5: 'Z1:INDEX(Z:Z,3)', B6: 'SUM(One:Two!Z1)', B7: 'Missing!Z1', B8: 'Z1#', B9: '"open' };
  assert.deepEqual(await staleAfter(unclear), Object.keys(unclear));
  assert.deepEqual(await staleAfter({ C1: 'Z1' }), []);
});

test('taking an edit back makes results current again, but not those another edit still reaches', async () => {
  const session = await openSession(workbook({ sheets: [row(1, number('A1', 1) + number('B1', 1) + formula('C1', 'A1', 7) + formula('D1', 'B1', 8) + formula('E1', 'C1+D1', 9))] }));
  commit(session, edit('A1', 2)); commit(session, edit('B1', 2));
  const undone = session.undo();
  assert(undone.ok);
  assert.deepEqual(undone.value.cells.map(xlsxCellName).sort(), ['B1', 'D1']);
  assert.deepEqual(['C1', 'D1', 'E1'].map(name => cellAt(session, name)!.display), ['=A1', '8', '=C1+D1']);
});

test('a long chain, wide ranges and running totals stay linear', async () => {
  const size = 20_000, lines: string[] = [];
  // Each row extends a chain, reads the whole of a column and adds to a running total over it.
  for (let line = 1; line <= size; line++) lines.push(row(line, (line === 1 ? number('A1', 1) : formula(`A${line}`, `A${line - 1}+1`)) + formula(`B${line}`, `VLOOKUP(A${line},A:C,1)`) + formula(`C${line}`, `SUM(A$1:A${line})`)));
  const session = await openSession(workbook({ sheets: [lines.join('')] })), start = performance.now();
  const result = session.setCells([edit('A1', 2)]);
  assert(result.ok);
  assert.equal(result.value.cells.length, size * 3);
  assert.ok(performance.now() - start < 5_000, 'a quadratic walk takes minutes here');
});

test('cross-sheet formulas cannot bypass the workbook-wide dependency index entry cap', () => {
  // Every formula lives on sheet 1 while indexing ranges on sheet 0, so sheet 1 index entries stay 0.
  const formulas: FormulaSource[] = Array.from({ length: 40 }, (_, index) => {
    const record: CellRecord = {
      row: index, column: 0, style: 0, type: 'n', value: '1', start: 0, open: 0, end: 0, valueStart: -1, valueEnd: -1,
      formula: { text: `Sheet1!A${index * 2 + 1}:C${index * 2 + 2}`, start: 0, end: 0, shared: null, area: null, dataTable: false, always: false, id: index },
    };
    return { sheet: 1, cell: record };
  });
  const graph = new DependencyGraph(['Sheet1', 'Sheet2'], [], formulas, 20);
  for (let id = 0; id < formulas.length; id++) graph.addFormula(id);
  graph.reset();
  // An edit to an unrelated cell on Sheet2 must mark overflowed formulas stale via unknown[].
  const stale = graph.change([{ sheet: 1, row: 99, column: 99 }]);
  assert.ok(stale.includes(39), 'overflowed cross-sheet formula must be tracked in unknown[]');
  assert.ok(!stale.includes(0), 'earlier formulas within the budget remain precisely tracked');
});
