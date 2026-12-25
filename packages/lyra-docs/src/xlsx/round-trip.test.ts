import assert from 'node:assert/strict';
import test from 'node:test';
import { changedCells, changedParts, partsOf, partText, readSheet } from '../../test/xlsx-compare.js';
import { everything, zip, type Parts } from '../../test/xlsx-fixtures.js';
import { cellAt, edit, editedBytes, openSession } from '../../test/xlsx-session.js';
import type { XlsxCellEdit } from './types.js';

const SHEET = 'xl/worksheets/sheet1.xml', SECOND = 'xl/worksheets/sheet2.xml', BOOK = 'xl/workbook.xml';
const chain = { removed: ['xl/calcChain.xml'], parts: ['[Content_Types].xml', 'xl/_rels/workbook.xml.rels'] };

/** Everything about a sheet except its cells, and the workbook part except the calculation flag, must stay. */
function assertKept(before: Uint8Array, after: Uint8Array): void {
  for (const part of [SHEET, SECOND]) {
    assert.deepEqual(readSheet(partText(after, part)).rest.filter(entry => !/^(?:dimension|row) /.test(entry)), readSheet(partText(before, part)).rest.filter(entry => !/^(?:dimension|row) /.test(entry)));
  }
  assert.equal(partText(after, BOOK).replace(' fullCalcOnLoad="1"', ''), partText(before, BOOK));
}

for (const macros of [false, true]) {
  test(`one changed number leaves every other part of a ${macros ? 'macro ' : ''}workbook byte for byte the same`, async () => {
    const before = zip(everything(macros)), after = await editedBytes(before, edit('B3', 77.5));
    assert.deepEqual(changedParts(before, after), { changed: [BOOK, SHEET, SECOND], removed: [], added: [] });
    assertKept(before, after);
    // The edit, the formula beside it, the sum, the array over it and the cell that array fills; nothing else.
    assert.deepEqual(changedCells(before, after), ['B3', 'B7', 'C3', 'C7', 'D7']);
    assert.deepEqual(changedCells(before, after, SECOND), ['A1', 'B1']);
    const cells = readSheet(partText(after, SHEET)).cells;
    assert.deepEqual(cells.get('B3'), { attributes: { r: 'B3', s: '5' }, formula: null, value: '77.5' });
    assert.deepEqual(cells.get('C3'), { attributes: { r: 'C3', s: '5' }, formula: { attributes: { t: 'shared', si: '0' }, text: '' }, value: null });
    assert.deepEqual(cells.get('C7')!.formula, { attributes: { t: 'array', ref: 'C7:D7' }, text: 'TRANSPOSE(B2:B3)' });
    const session = await openSession(after);
    assert.equal(cellAt(session, 'B3')!.value, 77.5);
    assert.deepEqual([session.snapshot().kind, session.snapshot().hasMacros], [macros ? 'xlsm' : 'xlsx', macros]);
  });
}

const cases: readonly [name: string, edits: readonly XlsxCellEdit[], cells: readonly string[], dropsChain: boolean][] = [
  ['text with markup characters', [edit('A8', ' <b> & "q" 漢 ')], ['A8'], false],
  ['text over a formula precedent', [edit('A9', 'title')], ['A9'], false],
  ['a new cell in a row', [edit('F2', 5)], ['F2'], false],
  ['a new row between rows', [edit('B8', 5)], ['B8'], false],
  ['rows after the end', [edit('C20', true), edit('A20', 'x'), edit('B15', 1)], ['A20', 'B15', 'C20'], false],
  ['a new formula', [edit('B8', { formula: 'SUM(B2:B7)*2' })], ['B8'], true],
  ['a number over a formula', [edit('B7', 1)], ['B7'], true],
  ['a number over the source of a shared formula', [edit('C2', 9)], ['C2', 'C3', 'C4', 'C5', 'C6'], true],
  ['a cleared number', [edit('B4', null)], ['B4', 'B7', 'C4'], false],
  ['a boolean, an error and a date', [edit('E2', false), edit('E3', { error: '#REF!' }), edit('D2', { date: '2026-12-25' })], ['D2', 'E2', 'E3'], false],
];
for (const [name, edits, cells, dropsChain] of cases) {
  test(`${name}: only the cells that have to change do`, async () => {
    const before = zip(everything()), after = await editedBytes(before, ...edits), { changed, removed, added } = changedParts(before, after);
    assertKept(before, after);
    assert.deepEqual(changedCells(before, after), cells);
    assert.deepEqual([removed, added], [dropsChain ? chain.removed : [], []]);
    assert.deepEqual(changed.filter(part => ![SHEET, SECOND, BOOK].includes(part)), dropsChain ? chain.parts : []);
    await openSession(after);
  });
}

test('undoing every edit gives back the original bytes', async () => {
  const before = zip(everything()), session = await openSession(before);
  assert(session.setCells([edit('B3', 1), edit('B8', 'new')]).ok);
  assert(session.setCells([edit('C2', 2)]).ok);
  assert(session.undo().ok);
  assert(session.undo().ok);
  const saved = await session.save();
  assert(saved.ok);
  assert.deepEqual(Buffer.from(saved.value.bytes).equals(Buffer.from(before)), true);
});

test('a byte order mark, CRLF line ends and another prefix survive an edit', async () => {
  const parts: Parts = everything();
  const prefixed = (parts[SHEET] as string).replace(/<(\/?)([a-z][A-Za-z]*)(?=[\s/>])/g, '<$1x:$2').replace('xmlns=', 'xmlns:x=').replaceAll('\n', '\r\n');
  parts[SHEET] = `\ufeff${prefixed}`;
  const before = zip(parts), after = await editedBytes(before, edit('B3', 1), edit('F3', 'text'), edit('A30', 2), edit('C2', 3));
  const text = partText(after, SHEET);
  assert.deepEqual([...partsOf(after)[SHEET]!.subarray(0, 4)], [0xef, 0xbb, 0xbf, 0x3c]);
  assert.equal(text.includes('\r\n'), true);
  assert.equal(/<(?:c|v|f|is|t|row)[\s>/]/.test(text), false, 'every new element has the prefix of the part');
  assert.deepEqual(changedCells(before, after), ['A30', 'B3', 'B7', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'D7', 'F3']);
});
