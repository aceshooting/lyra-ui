import assert from 'node:assert/strict';
import test from 'node:test';
import { partText } from '../../test/xlsx-compare.js';
import { formula, GENERAL, number, row, workbook, workbookParts, zip } from '../../test/xlsx-fixtures.js';
import { cellAt, commit, edit, editedBytes, openCode, openSession, savedBytes } from '../../test/xlsx-session.js';

const SHEET = 'xl/worksheets/sheet1.xml';
const dated = GENERAL.replace('numFmtId="0"', 'numFmtId="22"');

test('a value written back as it was read leaves the file alone', async () => {
  // A stored moment has more digits than the date text, and rich text has formatting that plain text lacks.
  const before = workbook({ styles: [dated], strings: ['<r><rPr><b/></rPr><t>one_x000D_\ntwo</t></r>'],
    sheets: [row(1, number('A1', '45292.123456789', ' s="1"') + '<c r="B1" t="s"><v>0</v></c>' + formula('C1', 'A1+1', '45293.123456789'))] });
  const session = await openSession(before);
  for (const name of ['A1', 'B1']) commit(session, edit(name, cellAt(session, name)!.value));
  // What a text field gives back: it has no carriage returns.
  commit(session, edit('B1', 'one\ntwo'));
  assert.equal(session.snapshot().dirty, false);
  assert.equal(Buffer.from(await savedBytes(session)).equals(Buffer.from(before)), true);
  commit(session, edit('A1', { date: '2024-01-02' }));
  assert.equal(partText(await savedBytes(session), SHEET).includes('<v>45293</v>'), true, 'another date is an edit');
});

test('writing the original value back after an edit restores it exactly', async () => {
  const before = workbook({ styles: [dated], sheets: [row(1, number('A1', '45292.123456789', ' s="1"'))] }), session = await openSession(before), { value } = cellAt(session, 'A1')!;
  commit(session, edit('A1', { date: '2024-05-05' }));
  commit(session, edit('A1', value));
  assert.equal(Buffer.from(await savedBytes(session)).equals(Buffer.from(before)), true);
});

test('two sheets that share one part are refused, because one would lose its edits', async () => {
  const parts = workbookParts({ sheets: [row(1, number('A1', 1)), row(1, number('A1', 2))] });
  parts['xl/_rels/workbook.xml.rels'] = (parts['xl/_rels/workbook.xml.rels'] as string).replace('worksheets/sheet2.xml', 'worksheets/sheet1.xml');
  assert.equal(await openCode(zip(parts)), 'invalid-document');
});

test('a part declared as ASCII stays readable for a strict parser', async () => {
  const parts = workbookParts({ sheets: [row(1, number('A1', 1))] });
  parts[SHEET] = (parts[SHEET] as string).replace('UTF-8', 'us-ascii');
  const after = await editedBytes(zip(parts), edit('A1', 'é 漢 😀')), text = partText(after, SHEET);
  assert.equal(/^[\n -~]*$/.test(text), true);
  assert.equal(cellAt(await openSession(after), 'A1')!.value, 'é 漢 😀');
});

test('results stay current only while nothing they read has changed', async () => {
  const cells = Array.from({ length: 5 }, (_, index) => row(index + 1, number(`A${index + 1}`, index) + number(`B${index + 1}`, 10 * index) +
    (index ? '' : formula('D1', 'SUMIF(A1:A5,"&gt;1",B1)', 90) + formula('E1', 'SUMIF(A1:A5,"&gt;1",B1:B5)', 90) + formula('F1', 'AVERAGEIF(A1:A5,"&gt;1",B1:B2)', 30) + formula('G1', 'Rate()', 40))));
  const session = await openSession(workbook({ sheets: [cells.join('')], names: '<definedName name="Rate" localSheetId="0">_xlfn.LAMBDA(Sheet1!$B$5)</definedName>' }));
  const stale = () => ['D1', 'E1', 'F1', 'G1'].map(name => cellAt(session, name)!.stale);
  commit(session, edit('H9', 1));
  assert.equal(cellAt(session, 'E1')!.stale, false, 'an unrelated edit keeps a result whose cells are known');
  // The cells to add start at B1 and reach as far as the cells that are tested.
  commit(session, edit('B5', 1));
  assert.deepEqual(stale(), [true, true, true, true]);
});
