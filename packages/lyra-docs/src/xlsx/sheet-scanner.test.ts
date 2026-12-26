import assert from 'node:assert/strict';
import test from 'node:test';
import { partText } from '../../test/xlsx-compare.js';
import { formula, GENERAL, MAIN, number, row, workbook, type SheetInput } from '../../test/xlsx-fixtures.js';
import { cellAt, commit, edit, editedBytes, openCode, openSession, savedBytes, setCells } from '../../test/xlsx-session.js';
import { XLSX_LIMITS } from './limits.js';
import { SheetView } from './editor-grid.js';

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

test('frozen pane splits are clamped to session ceilings and tooWide exits early', async () => {
  const huge = '<sheetViews><sheetView workbookViewId="0"><pane xSplit="9007199254740991" ySplit="9007199254740991" state="frozen"/></sheetView></sheetViews>';
  const full = await openSession(sheetOf(row(1, number('A1', 1)), { before: huge }));
  const fullSheets = full.sheets();
  assert(fullSheets.ok);
  assert.equal(fullSheets.value[0]!.frozenColumns, XLSX_LIMITS.columns);
  assert.equal(fullSheets.value[0]!.frozenRows, XLSX_LIMITS.rows);
  const narrow = await openSession(sheetOf(row(1, number('A1', 1)), { before: huge }), { maxColumns: 12, maxRows: 50 });
  const narrowSheets = narrow.sheets();
  assert(narrowSheets.ok);
  assert.equal(narrowSheets.value[0]!.frozenColumns, 12);
  assert.equal(narrowSheets.value[0]!.frozenRows, 50);
  const start = performance.now();
  assert.equal(SheetView.tooWide({ ...fullSheets.value[0]!, frozenColumns: Number.MAX_SAFE_INTEGER }, 1280, 16), true);
  assert.ok(performance.now() - start < 200, 'SheetView.tooWide must exit early without looping over unbounded frozenColumns');
});

test('ISO 8601 date cells (t="d") read, display, edit and round-trip as dates', async () => {
  const isoStyle = GENERAL.replace('numFmtId="0"', 'numFmtId="164"');
  const before = workbook({
    formats: '<numFmt numFmtId="164" formatCode="yyyy-mm-dd"/>',
    styles: [isoStyle],
    sheets: [row(1,
      '<c r="A1" t="d"><v>2026-12-25</v></c>' +
      '<c r="B1" t="d" s="1"><v>2026-12-25T15:04:05</v></c>' +
      '<c r="C1" t="d"><v>2026-12-25T15:04:05</v></c>' +
      '<c r="D1" t="d"><f>A1+1</f><v>2026-12-26</v></c>'
    )],
  });
  const session = await openSession(before);
  const a1 = cellAt(session, 'A1')!, b1 = cellAt(session, 'B1')!, c1 = cellAt(session, 'C1')!, d1 = cellAt(session, 'D1')!;
  assert.deepEqual([a1.kind, a1.value, a1.display, a1.editText, a1.numeric], ['date', { date: '2026-12-25' }, '12/25/2026', '2026-12-25', true]);
  assert.deepEqual([b1.kind, b1.value, b1.display, b1.editText, b1.numeric], ['date', { date: '2026-12-25T15:04:05' }, '2026-12-25', '2026-12-25 15:04:05', true]);
  assert.deepEqual([c1.kind, c1.value, c1.editText, c1.numeric], ['date', { date: '2026-12-25T15:04:05' }, '2026-12-25 15:04:05', true]);
  assert.match(c1.display, /^12\/25\/2026,? 3:04[\u00a0\u202f ]PM$/u);
  assert.deepEqual([d1.kind, d1.display, d1.numeric], ['formula', '12/26/2026', true]);
  // Writing back the unchanged date leaves the original t="d" XML untouched.
  commit(session, edit('A1', { date: '2026-12-25' }));
  assert.equal(session.snapshot().dirty, false);
  assert.equal(Buffer.from(await savedBytes(session)).equals(Buffer.from(before)), true);
  // Editing to a new date round-trips cleanly.
  const after = await editedBytes(before, edit('A1', { date: '2027-01-02' }));
  const reopened = await openSession(after);
  assert.deepEqual([cellAt(reopened, 'A1')!.kind, cellAt(reopened, 'A1')!.value, cellAt(reopened, 'A1')!.display], ['date', { date: '2027-01-02' }, '1/2/2027']);
});

test('scanner, workbook reader, and workbook state handle phonetic inline strings, edge markup, data tables, orphan shared formulas, and malformed parts', async () => {
  // Inline string with phonetic run (<rPh>) strips phonetic text (sheet-scanner.ts:188, 245);
  // customFormat row without s attribute defaults style to -1 (line 122);
  // <dimension/> without ref is accepted (line 195);
  // dataTable formula cell and orphan shared formula without text read cleanly (workbook-state.ts:157, dependencies.ts:123, sheet-cells.ts:35);
  // unparseable ISO date cell falls back to text (workbook-state.ts:165);
  // foreign depth-2 element in workbook.xml, <xf/> without numFmtId, and <numFmt> without formatCode open cleanly (workbook-reader.ts:97, 145, 151).
  const rich = workbook({
    properties: '<ext:extra xmlns:ext="urn:example:ext"><ext:child/></ext:extra>',
    formats: '<numFmt numFmtId="165"/>',
    styles: ['<xf fontId="0" fillId="0" borderId="0"/>'],
    sheets: [{
      before: '<dimension/>',
      rows:
        '<row r="1" customFormat="1">' +
        '<c r="A1" t="inlineStr"><is><t>Kanji</t><rPh sb="0" eb="1"><t>furigana</t></rPh></is></c>' +
        '<c r="B1" t="d"><v>not-a-date</v></c>' +
        '<c r="C1"><f t="dataTable" ref="C1:D2"/><v>42</v></c>' +
        '<c r="E1"><f t="shared" si="9"/><v>7</v></c>' +
        '</row>',
    }],
  });
  const session = await openSession(rich);
  assert.equal(cellAt(session, 'A1')?.value, 'Kanji');
  assert.deepEqual([cellAt(session, 'B1')?.kind, cellAt(session, 'B1')?.value], ['text', 'not-a-date']);
  assert.deepEqual([cellAt(session, 'C1')?.kind, cellAt(session, 'C1')?.value], ['formula', { formula: '' }]);
  assert.deepEqual([cellAt(session, 'E1')?.kind, cellAt(session, 'E1')?.value], ['formula', { formula: '' }]);

  // Unknown object value key in setCells refuses invalid-option (workbook-state.ts:278).
  assert.deepEqual(setCells(session, edit('A2', { unknown: 'x' } as never)), { ok: false, code: 'invalid-option', index: 0 });
  // Editing a cell to a date, then writing back the identical date is a no-op (workbook-state.ts:250).
  commit(session, edit('A2', { date: '2026-05-01' }));
  const revAfterDate = session.snapshot().revision!.value;
  const noopDate = setCells(session, edit('A2', { date: '2026-05-01' }));
  assert.equal(noopDate.ok, true);
  assert.equal(session.snapshot().revision!.value, revAfterDate);

  // Overlapping column definitions mark sheet read-only unsupported-markup (sheet-scanner.ts:202).
  const overlapCols = await openSession(sheetOf(row(1, number('A1', 1)), { before: '<cols><col min="1" max="2"/><col min="2" max="3"/></cols>' }));
  assert.equal(overlapCols.can({ sheet: 0, row: 0, column: 0 }).reason, 'unsupported-markup');

  // Spans that repeat the same columns are bounded, because the grid walks each of them.
  assert.equal(await openCode(sheetOf('', { before: `<cols>${'<col min="1" max="1000"/>'.repeat(65)}</cols>` })), 'resource-limit');

  // Missing col min/max, missing mergeCell ref, missing tablePart r:id (sheet-scanner.ts:199, 207, 208).
  assert.equal(await openCode(sheetOf('', { before: '<cols><col max="2"/></cols>' })), 'invalid-document');
  assert.equal(await openCode(sheetOf('', { before: '<cols><col min="1"/></cols>' })), 'invalid-document');
  assert.equal(await openCode(sheetOf('', { after: '<mergeCells><mergeCell/></mergeCells>' })), 'invalid-document');
  assert.equal(await openCode(sheetOf('', { after: '<tableParts><tablePart/></tableParts>' })), 'invalid-document');

  // Oversized captured cell text > XLSX_LIMITS.text * 7 refuses resource-limit (sheet-scanner.ts:223).
  assert.equal(await openCode(sheetOf(row(1, `<c r="A1" t="str"><v>${'a'.repeat(XLSX_LIMITS.text * 7 + 1)}</v></c>`))), 'resource-limit');

  // Workbook reader limits & missing attributes (workbook-reader.ts:119, 145, 146, 209, 212).
  assert.equal(await openCode(workbook({ sheets: [''], names: `<definedName name="Huge">${'A'.repeat(XLSX_LIMITS.formula * 7 + 1)}</definedName>` })), 'resource-limit');
  assert.equal(await openCode(workbook({ sheets: [''], formats: '<numFmt formatCode="0"/>' })), 'invalid-document');
  assert.equal(await openCode(workbook({ sheets: [''], formats: `<numFmt numFmtId="164" formatCode="${'0'.repeat(1_024 * 7 + 1)}"/>` })), 'resource-limit');
  assert.equal(await openCode(workbook({
    sheets: [{ rows: '', relations: [['t1', 'table', '../tables/t1.xml']] }],
    parts: { 'xl/tables/t1.xml': `<table xmlns="${MAIN}" id="1"/>` },
  })), 'invalid-document');
  assert.equal(await openCode(workbook({
    sheets: [{ rows: '', relations: [['p1', 'pivotTable', '../pivotTables/p1.xml']] }],
    parts: { 'xl/pivotTables/p1.xml': `<pivotTableDefinition xmlns="${MAIN}"><location/></pivotTableDefinition>` },
  })), 'invalid-document');
});
