import assert from 'node:assert/strict';
import test from 'node:test';
import { partText } from '../../test/xlsx-compare.js';
import { formula, MAIN, number, row, workbook, type SheetInput } from '../../test/xlsx-fixtures.js';
import { cellAt, commit, edit, openCode, openSession, savedBytes, setCells } from '../../test/xlsx-session.js';

const sheetOf = (rows: string, more: SheetInput = {}) => workbook({ sheets: [{ rows, ...more }] });

test('layout, merges, protection and hidden parts are read', async () => {
  const session = await openSession(workbook({ sheets: [{ name: 'A &amp; B', before: '<sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="1" state="frozen"/></sheetView><sheetView workbookViewId="1"><pane ySplit="9" state="frozen"/></sheetView></sheetViews>' +
    '<cols><col min="1" max="2" width="12.5"/><col min="4" max="4" width="0" hidden="1"/><col min="5" max="5"/></cols>', rows: row(1, number('A1', 1)) + row(3, '', ' hidden="1"') + row(4, '', ' hidden="true"') + row(6, number('C6', 1), ' hidden="1"'),
  after: '<sheetProtection sheet="1"/><mergeCells><mergeCell ref="A1:B2"/></mergeCells>' }, { name: 'Off', state: 'hidden' }, { name: 'Gone', state: 'veryHidden' }, 'x'.slice(1)] }));
  const sheets = session.sheets();
  assert(sheets.ok);
  assert.deepEqual(sheets.value[0], { index: 0, name: 'A & B', rowCount: 6, columnCount: 3, frozenRows: 1, frozenColumns: 2, protected: true, readOnlyReason: null,
    columns: [{ start: 0, end: 1, width: 12.5, hidden: false }, { start: 3, end: 3, width: 0, hidden: true }, { start: 4, end: 4, width: null, hidden: false }],
    hiddenRows: [{ start: 2, end: 3 }, { start: 5, end: 5 }], merges: [{ sheet: 0, startRow: 0, startColumn: 0, endRow: 1, endColumn: 1 }] });
  assert.deepEqual(sheets.value.map(sheet => sheet.name), ['A & B', 'Sheet4']);
  assert.equal(session.snapshot().hiddenSheets, 2);
});

test('markup whose cells cannot be placed for certain opens read-only', async () => {
  const choice = '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Fallback><c r="B1"><v>2</v></c></mc:Fallback></mc:AlternateContent>';
  const cases: Record<string, string> = {
    'cells without references': '<row r="1"><c><v>1</v></c><c><v>2</v></c></row>', 'rows without numbers': '<row><c r="A1"><v>1</v></c></row>',
    'cells out of order': row(1, number('B1', 1) + number('A1', 2)), 'rows out of order': row(2, number('A2', 1)) + row(1, number('A1', 2)),
    'a cell twice': row(1, number('A1', 1) + number('A1', 2)), 'a cell in another row': row(1, number('A2', 1)), 'alternate content': row(1, number('A1', 1) + choice),
  };
  for (const [name, rows] of Object.entries(cases)) {
    const session = await openSession(sheetOf(rows));
    assert.deepEqual(setCells(session, edit('A1', 5)), { ok: false, code: 'unsupported-markup', index: session.snapshot().readOnlyReason ? null : 0 }, name);
    assert.equal(cellAt(session, 'A1')?.refusal ?? 'unsupported-markup', 'unsupported-markup', name);
  }
  const inferred = await openSession(sheetOf('<row><c><v>1</v></c><c><v>2</v></c></row><row><c><v>3</v></c></row>'));
  assert.deepEqual([cellAt(inferred, 'B1')!.value, cellAt(inferred, 'A2')!.value], [2, 3]);
});

test('a sheet that cannot be edited still loses results that depend on another sheet', async () => {
  const session = await openSession(workbook({ sheets: [row(1, number('A1', 1)), '<row r="1"><c><f>Sheet1!A1</f><v>1</v></c></row>'] }));
  commit(session, edit('A1', 2));
  assert.match(partText(await savedBytes(session), 'xl/worksheets/sheet2.xml'), /<c><f>Sheet1!A1<\/f><\/c>/);
});

test('blank cells outside the grid stay in the file, and new cells go before them', async () => {
  const far = '<c r="ALM1" s="0"/><c r="XFD1" s="0"/>', rows = row(1, number('A1', 1) + far) + row(2, '<c r="XFD2"/>') + row(100_001, '<c r="A100001"/>', ' hidden="1"') + '<row r="1048576"/>';
  const session = await openSession(sheetOf(rows));
  commit(session, edit('B1', 2), edit('A2', 3), edit('A9', 4));
  assert.equal(partText(await savedBytes(session), 'xl/worksheets/sheet1.xml').includes(row(1, number('A1', 1) + number('B1', 2) + far) + row(2, number('A2', 3) + '<c r="XFD2"/>') + row(9, number('A9', 4)) + row(100_001, '<c r="A100001"/>', ' hidden="1"')), true);
  const sheets = session.sheets();
  assert(sheets.ok);
  const [sheet] = sheets.value;
  assert.deepEqual([sheet!.rowCount, sheet!.columnCount, sheet!.hiddenRows], [9, 2, []]);
  assert.equal(await openCode(sheetOf(row(1, number('ALM1', 1)))), 'resource-limit');
  assert.equal(await openCode(sheetOf(row(100_001, formula('A100001', '1')))), 'resource-limit');
});

test('malformed sheets are refused, not repaired', async () => {
  const bad: Record<string, string> = {
    'an open element': '<row r="1">', 'an unknown cell type': row(1, '<c r="A1" t="q"/>'), 'a bad reference': row(1, '<c r="1A"/>'), 'row zero': row(0, ''),
    'a bad row number': '<row r="-1"/>', 'a bad number': row(1, number('A1', 'abc')), 'a missing string': row(1, '<c r="A1" t="s"><v>4</v></c>'), 'a missing style': row(1, '<c r="A1" s="9"/>'),
    'two values': row(1, '<c r="A1"><v>1</v><v>2</v></c>'), 'two formulas': row(1, '<c r="A1"><f>1</f><f>2</f></c>'), 'inline text after a value': row(1, '<c r="A1"><v>1</v><is><t>x</t></is></c>'), 'an array without cells': row(1, '<c r="A1"><f t="array">1</f></c>'),
    'an unknown formula type': row(1, '<c r="A1"><f t="odd">1</f></c>'), 'a shared formula without an index': row(1, '<c r="A1"><f t="shared">1</f></c>'), 'an entity': row(1, '<c r="A1"><v>&x;</v></c>'),
  };
  for (const [name, rows] of Object.entries(bad)) assert.equal(await openCode(sheetOf(rows)), 'invalid-document', name);
  for (const part of [`<!DOCTYPE worksheet><worksheet xmlns="${MAIN}"><sheetData/></worksheet>`, `<worksheet xmlns="${MAIN}"><sheetData/><sheetData/></worksheet>`, '<worksheet/>',
    `<?xml version="1.0" encoding="latin1"?><worksheet xmlns="${MAIN}"><sheetData/></worksheet>`]) assert.equal(await openCode(workbook({ sheets: [{ part }] })), 'invalid-document');
  assert.equal(await openCode(sheetOf('', { before: '<cols><col min="3" max="2"/></cols>' })), 'invalid-document');
  assert.equal(await openCode(sheetOf('', { after: '<mergeCells><mergeCell ref="A0"/></mergeCells>' })), 'invalid-document');
  const without = await openSession(workbook({ sheets: [{ part: `<worksheet xmlns="${MAIN}"/>` }] }));
  assert.deepEqual(without.can({ sheet: 0, row: 0, column: 0 }), { enabled: false, reason: 'unsupported-markup' });
});
