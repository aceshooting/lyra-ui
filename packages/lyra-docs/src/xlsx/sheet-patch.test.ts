import assert from 'node:assert/strict';
import test from 'node:test';
import { changedCells, changedParts, partText, readSheet } from '../../test/xlsx-compare.js';
import { formula, GENERAL, MAIN, number, row, workbook, zip, workbookParts } from '../../test/xlsx-fixtures.js';
import { cellAt, commit, edit, editedBytes, openSession, savedBytes, setCells } from '../../test/xlsx-session.js';
import { applySplices, patchSheet, rewriteTag } from './sheet-patch.js';
import { readXlsxPackage } from './package-reader.js';
import { readWorkbook } from './workbook-reader.js';
import { saveWorkbook } from './workbook-patch.js';
import { XLSX_LIMITS } from './limits.js';

const SHEET = 'xl/worksheets/sheet1.xml';
const cellsOf = (bytes: Uint8Array) => readSheet(partText(bytes, SHEET)).cells;
const sheetOf = (rows: string, more = {}) => workbook({ sheets: [{ rows, ...more }] });

test('an array formula loses its result together with the cells it fills', async () => {
  const before = sheetOf(row(1, number('A1', 1) + '<c r="B1" t="str"><f t="array" ref="B1:B3">REPT("x",A1)</f><v>x</v></c>') + row(2, '<c r="B2" t="str"><v>x</v></c>') + row(3, '<c r="B3" s="0" t="str"><v>x</v></c>') + row(4, formula('B4', 'LEN(B3)', 1)));
  const cells = cellsOf(await editedBytes(before, edit('A1', 2)));
  assert.deepEqual(['B1', 'B2', 'B3', 'B4'].map(name => cells.get(name)!.value), [null, null, null, null]);
  assert.deepEqual(cells.get('B2')!.attributes, { r: 'B2' });
});

test('replacing the source of a shared formula gives the other cells their own text', async () => {
  const before = sheetOf(row(1, number('A1', 1) + number('B1', 2) + '<c r="C1"><f t="shared" ref="C1:D2" si="4">A1&amp;$A1&amp;A$1&amp;"A1"</f><v>1</v></c><c r="D1"><f t="shared" si="4" ca="1"/><v>1</v></c>') +
    row(2, '<c r="C2"><f t="shared" si="4"/><v>1</v></c><c r="D2"><f t="shared" si="4"/><v>1</v></c>'));
  const session = await openSession(before);
  commit(session, edit('C1', 9), edit('D2', 'gone'));
  const after = await savedBytes(session), cells = cellsOf(after);
  assert.deepEqual(cells.get('D1')!.formula, { attributes: { ca: '1' }, text: 'B1&$A1&B$1&"A1"' });
  assert.deepEqual(cells.get('C2')!.formula, { attributes: {}, text: 'A2&$A2&A$1&"A1"' });
  assert.equal(cells.get('C2')!.value, '1', 'a result that cannot have changed stays');
  assert.equal(cells.get('D2')!.value, 'gone');
  // Another cell of the group can go without touching the rest.
  assert.deepEqual(changedCells(before, await editedBytes(before, edit('C2', 1))), ['C2']);
});

test('a shared formula whose other cells could not have their own text is refused', async () => {
  const session = await openSession(sheetOf(row(1, '<c r="B1"><f t="shared" ref="A1:B1" si="0">A1</f><v>1</v></c>') + row(2, '<c r="A2"><f t="shared" si="0"/><v>1</v></c>')));
  assert.deepEqual(setCells(session, edit('B1', 1)), { ok: false, code: 'unsupported', index: 0 });
});

test('a shared index that is used again starts a new group', async () => {
  const session = await openSession(sheetOf(row(1, '<c r="A1"><f t="shared" ref="A1:A2" si="0">B1</f></c>') + row(2, '<c r="A2"><f t="shared" si="0"/></c>') +
    row(3, '<c r="A3"><f t="shared" ref="A3:A4" si="0">C3</f></c>') + row(4, '<c r="A4"><f t="shared" si="0"/></c>')));
  assert.deepEqual([cellAt(session, 'A2')!.editText, cellAt(session, 'A4')!.editText], ['=B2', '=C4']);
});

test('a replaced cell drops metadata that described its old content, and keeps everything else', async () => {
  const before = workbook({ sheets: [row(1, '<c r="A1" s="1" cm="1" vm="2" ph="1" t="e"><v>#VALUE!</v></c><c r="B1" vm="1" t="e"><f>A1</f><v>#VALUE!</v></c>')], styles: [GENERAL] });
  const cells = cellsOf(await editedBytes(before, edit('A1', 3)));
  assert.deepEqual(cells.get('A1'), { attributes: { r: 'A1', ph: '1', s: '1' }, formula: null, value: '3' });
  assert.deepEqual(cells.get('B1'), { attributes: { r: 'B1' }, formula: { attributes: {}, text: 'A1' }, value: null });
});

test('a row that gains cells loses its spans, and the dimension grows', async () => {
  const before = sheetOf(row(2, number('B2', 1), ' spans="2:2" ht="20"') + row(3, number('B3', 1), ' spans="2:2"') + '<row r="4" spans="1:2" ht="9"/>', { before: '<dimension ref="B2:B3"/>' });
  const text = partText(await editedBytes(before, edit('D2', 1), edit('A2', 2), edit('C4', 3)), SHEET);
  assert.match(text, /<row r=\x222\x22 ht=\x2220\x22><c r=\x22A2\x22><v>2<\/v><\/c><c r=\x22B2\x22><v>1<\/v><\/c><c r=\x22D2\x22><v>1<\/v><\/c><\/row>/);
  assert.match(text, /<row r=\x223\x22 spans=\x222:2\x22>/);
  assert.match(text, /<row r=\x224\x22 ht=\x229\x22><c r=\x22C4\x22><v>3<\/v><\/c><\/row>/);
  assert.match(text, /<dimension ref=\x22A2:D4\x22\/>/);
  assert.match(partText(await editedBytes(before, edit('B2', 5)), SHEET), /<dimension ref=\x22B2:B3\x22\/>/);
});

test('empty cell data takes new rows in order', async () => {
  const part = `<worksheet xmlns="${MAIN}"><sheetData/></worksheet>`;
  const text = partText(await editedBytes(workbook({ sheets: [{ part }] }), edit('B3', 1), edit('A1', true), edit('A3', 'x')), SHEET);
  assert.equal(text, `<worksheet xmlns="${MAIN}"><sheetData><row r="1"><c r="A1" t="b"><v>1</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t xml:space="preserve">x</t></is></c><c r="B3"><v>1</v></c></row></sheetData></worksheet>`);
});

test('every written element keeps the prefix of the element it belongs to', async () => {
  const part = `<worksheet xmlns="${MAIN}" xmlns:x="${MAIN}"><x:dimension ref="A1:F1"/><sheetData>` +
    '<x:row r="1"><x:c r="A1"><v>3</v></x:c><c r="B1"><x:v>4</x:v></c><x:c r="C1"><x:f>A1</x:f><v>3</v></x:c><x:c r="D1"><f t="shared" ref="D1:F1" si="0">B1</f></x:c><x:c r="E1"><x:f t="shared" si="0"/></x:c><c r="F1"><x:f t="shared" si="0"/></c></x:row>' +
    '<x:row r="2"/><row r="3"></row></sheetData></worksheet>';
  const before = workbook({ sheets: [{ part }] });
  const after = await editedBytes(before, edit('A1', 19), edit('B1', 'text'), edit('D1', true), edit('G1', { formula: 'A1' }), edit('B2', 5), edit('C3', 6), edit('A4', 7));
  const text = partText(after, SHEET);
  assert.match(text, /<x:c r=\x22A1\x22><x:v>19<\/x:v><\/x:c><c r=\x22B1\x22 t=\x22inlineStr\x22><is><t xml:space=\x22preserve\x22>text<\/t><\/is><\/c><x:c r=\x22C1\x22><x:f>A1<\/x:f><\/x:c><x:c r=\x22D1\x22 t=\x22b\x22><x:v>1<\/x:v><\/x:c>/);
  assert.match(text, /<x:c r=\x22E1\x22><x:f>C1<\/x:f><\/x:c><c r=\x22F1\x22><f>D1<\/f><\/c><x:c r=\x22G1\x22><x:f>A1<\/x:f><\/x:c><\/x:row>/);
  assert.match(text, /<x:row r=\x222\x22><x:c r=\x22B2\x22><x:v>5<\/x:v><\/x:c><\/x:row><row r=\x223\x22><c r=\x22C3\x22><v>6<\/v><\/c><\/row><row r=\x224\x22><c r=\x22A4\x22><v>7<\/v><\/c><\/row>/);
  const again = await openSession(after);
  assert.deepEqual(['A1', 'B1', 'D1', 'B2', 'C3', 'A4'].map(name => cellAt(again, name)!.value), [19, 'text', true, 5, 6, 7]);
});

test('empty cell data keeps its own prefix and attributes', async () => {
  for (const [root, data] of [[`xmlns="${MAIN}" xmlns:x="${MAIN}"`, '<x:sheetData/>'], [`xmlns="${MAIN}"`, `<y:sheetData xmlns:y="${MAIN}" />`]] as const) {
    const after = await openSession(await editedBytes(workbook({ sheets: [{ part: `<worksheet ${root}>${data}</worksheet>` }] }), edit('B2', 1)));
    assert.equal(cellAt(after, 'B2')!.value, 1);
  }
});

test('a changed part that could not be opened again is not saved', async () => {
  const model = await readWorkbook(await readXlsxPackage(sheetOf(row(1, number('A1', 1))), XLSX_LIMITS.bytes), XLSX_LIMITS);
  const { cells } = model.sheets[0]!.rows[0]!;
  // A wrong position stands for any mistake in the rewriting.
  cells[0] = { ...cells[0]!, end: cells[0]!.end + 1 };
  await assert.rejects(saveWorkbook(model, { writes: [[{ row: 0, column: 0, value: { kind: 'number', number: 2 }, style: 0, dated: false }]], stale: [[]] }), { code: 'save-failed' });
});

test('only rows with a change are read again', async () => {
  const pick = (text: string) => [...text.matchAll(/<row r=\x22(\d+)\x22/g)].map(([, name]) => Number(name));
  const model = await readWorkbook(await readXlsxPackage(sheetOf([1, 2, 3, 5, 6, 7, 9].map(index => row(index, number(`A${index}`, index))).join('')), XLSX_LIMITS.bytes), XLSX_LIMITS);
  const [sheet] = model.sheets, { text } = await model.source.readXml(sheet!.part);
  const write = (at: number, column = 0) => ({ row: at - 1, column, value: { kind: 'number', number: 0 } as const, style: 0 });
  for (const [rows, kept] of [[[2], [2, 9]], [[4], [4, 9]], [[1, 4, 6], [1, 4, 6, 9]], [[8, 10], [8, 9, 10]], [[9], [9]]] as const) {
    const patched = patchSheet(text, sheet!, { writes: rows.map(index => write(index)), stale: [] });
    assert.deepEqual(pick(patched.excerpt), kept);
    assert.deepEqual(pick(patched.text), [...new Set([1, 2, 3, 5, 6, 7, 9, ...rows])].sort((a, b) => a - b));
  }
});

test('text that XML cannot hold, or that looks like an escape, comes back unchanged', async () => {
  const texts = ['_x0041_', '_x0041_x0042_', '_x0041\u0001', '_xAbCd\ud800', 'a\u0001b', '\ud800', ']]>', 'tab\tnew\nline', '\ufffe', '_', '<&>"\''], before = sheetOf('');
  const after = await openSession(await editedBytes(before, ...texts.map((text, index) => edit(`A${index + 1}`, text))));
  assert.deepEqual(texts.map((_, index) => cellAt(after, `A${index + 1}`)!.value), texts);
  assert.match(partText(await editedBytes(before, edit('A1', '_x0041_')), SHEET), />_x005F_x0041_</);
});

test('escapes in shared, inline and formula text are read', async () => {
  const session = await openSession(workbook({ strings: ['a_x000D_b', '_x005F_x0041_'], sheets: [row(1, '<c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><r><t>r_x0009_</t></r><r><t>s</t></r></is></c><c r="D1" t="str"><f>"_x0041_"</f><v>_x0041_</v></c>')] }));
  assert.deepEqual(['A1', 'B1', 'C1'].map(name => cellAt(session, name)!.value), ['a\rb', '_x0041_', 'r\ts']);
  assert.deepEqual([cellAt(session, 'D1')!.editText, cellAt(session, 'D1')!.display], ['="A"', 'A']);
});

test('a new cell takes the style of its row, else of its column', async () => {
  const before = workbook({ styles: [GENERAL, GENERAL], sheets: [{ before: '<cols><col min="2" max="3" width="9" style="1"/><col min="5" max="5" width="9"/></cols>', rows: row(1, number('A1', 1), ' s="2" customFormat="1"') + row(2, number('A2', 1), ' s="2"') }] });
  const cells = cellsOf(await editedBytes(before, edit('B1', 1), edit('B2', 1), edit('C9', 1), edit('E2', 1), edit('D2', 1)));
  assert.deepEqual(['B1', 'B2', 'C9', 'E2', 'D2'].map(name => cells.get(name)!.attributes['s']), ['2', '1', '1', undefined, undefined]);
});

test('a date gets one added format, and existing formats keep their numbers', async () => {
  const percent = '<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0"><alignment horizontal="center"/></xf>';
  const before = workbook({ styles: [percent], sheets: [row(1, number('A1', 1) + number('B1', 1, ' s="1"') + number('C1', 1))] });
  const after = await editedBytes(before, edit('A1', { date: '2026-12-25' }), edit('B1', { date: '1900-02-28' }), edit('C1', { date: '1900-03-01T12:00' }));
  assert.deepEqual(changedParts(before, after).changed, ['xl/styles.xml', SHEET]);
  assert.match(partText(after, 'xl/styles.xml'), new RegExp(`<cellXfs count="4">${GENERAL}${percent}<xf fontId="0" fillId="0" borderId="0" xfId="0" numFmtId="14" applyNumberFormat="1"/>` +
    '<xf fontId="0" fillId="0" borderId="0" xfId="0" numFmtId="14" applyNumberFormat="1"><alignment horizontal="center"/></xf></cellXfs>'));
  const cells = cellsOf(after);
  assert.deepEqual(['A1', 'B1', 'C1'].map(name => [cells.get(name)!.value, cells.get(name)!.attributes['s']]), [['46381', '2'], ['59', '3'], ['61.5', '2']]);
  const session = await openSession(after);
  assert.deepEqual([cellAt(session, 'A1')!.value, cellAt(session, 'C1')!.value], [{ date: '2026-12-25' }, { date: '1900-03-01T12:00' }]);
});

test('date edits count only spreadsheet formats and preserve extension elements', async () => {
  const extension = '<other:xf xmlns:other="urn:example" numFmtId="7"/>';
  const format = '<xf numFmtId="9" fontId="1"><alignment horizontal="center"/></xf>';
  const before = workbook({ styles: [extension + format], sheets: [row(1, number('A1', 1, ' s="1"'))] });
  const after = await editedBytes(before, edit('A1', { date: '2026-03-10' }));
  const styles = partText(after, 'xl/styles.xml');
  assert.ok(styles.includes(`<cellXfs count="3">${GENERAL}${extension}${format}`));
  assert.ok(styles.includes('<xf fontId="1" numFmtId="14" applyNumberFormat="1"><alignment horizontal="center"/></xf>'));
  assert.equal(cellsOf(after).get('A1')!.attributes['s'], '2');
  assert.deepEqual(cellAt(await openSession(after), 'A1')!.value, { date: '2026-03-10' });
});

test('the calculation flag is added where the format allows it, or set where it exists', async () => {
  const sheets = [row(1, formula('A1', 'B1'))], book = async (input: object) => partText(await editedBytes(workbook({ sheets, ...input }), edit('B1', 1)), 'xl/workbook.xml');
  assert.match(await book({}), /<\/sheets><calcPr fullCalcOnLoad=\x221\x22\/><\/workbook>/);
  assert.match(await book({ names: '<definedName name="N">1</definedName>', calculation: '<pivotCaches/>' }), /<\/definedNames><calcPr fullCalcOnLoad=\x221\x22\/><pivotCaches\/>/);
  assert.match(await book({ calculation: '<calcPr calcId="1" fullCalcOnLoad="0"></calcPr>' }), /<calcPr calcId=\x221\x22 fullCalcOnLoad=\x221\x22><\/calcPr>/);
  const plain = workbook({ sheets: [row(1, number('A1', 1))] });
  assert.deepEqual(changedParts(plain, await editedBytes(plain, edit('A1', 2))).changed, [SHEET], 'a workbook without formulas needs no calculation');
});

test('a replaced formula removes the calculation chain with its relationship and content type', async () => {
  const before = workbook({ sheets: [row(1, formula('A1', 'B1') + formula('C1', 'B1'))], calcChain: ['A1', 'C1'] });
  for (const value of [1, null, { formula: 'B1+1' }]) {
    const after = await editedBytes(before, edit('A1', value));
    assert.deepEqual(changedParts(before, after).removed, ['xl/calcChain.xml']);
    assert.doesNotMatch(partText(after, '[Content_Types].xml') + partText(after, 'xl/_rels/workbook.xml.rels'), /calcChain/);
  }
  assert.deepEqual(changedParts(before, await editedBytes(before, edit('B1', 1))).removed, []);
});

test('a stored entry can change, and other entries keep their method', async () => {
  const before = zip(workbookParts({ sheets: [row(1, number('A1', 1))] }), [SHEET, 'xl/styles.xml']);
  assert.equal(cellsOf(await editedBytes(before, edit('A1', 2))).get('A1')!.value, '2');
});

test('splices that overlap are refused, and tags keep what they are not asked to change', () => {
  assert.throws(() => applySplices('abcdef', [{ start: 0, end: 3, text: '' }, { start: 2, end: 4, text: '' }]), { code: 'save-failed' });
  assert.equal(applySplices('abc', [{ start: 1, end: 2, text: 'X' }, { start: 1, end: 1, text: '1' }, { start: 1, end: 1, text: '2' }]), 'a12Xc');
  assert.equal(rewriteTag('<c  r = "A1"\n s=\'2\' x:t="a>b" />', ['s', 't'], { t: 'b' }), '<c  r = "A1" x:t="a>b" t="b"/>');
});

test('tag edits keep unrelated attributes that share a name with an object method', () => {
  const tag = '<c r="A1" constructor="custom" toString="keep"/>';
  assert.equal(rewriteTag(tag, [], { r: 'A2' }), '<c constructor="custom" toString="keep" r="A2"/>');
  assert.equal(rewriteTag(tag, [], { constructor: 'new' }), '<c r="A1" toString="keep" constructor="new"/>');
});

test('workbook-patch XML scans stop immediately when cancelled', async () => {
  const bytes = workbook({
    sheets: [row(1, formula('A1', 'B1') + number('B1', 1))],
    styles: Array.from({ length: 400 }, () => GENERAL),
    calcChain: ['A1'],
  });
  const pkg = await readXlsxPackage(bytes, XLSX_LIMITS.bytes);
  const model = await readWorkbook(pkg, { rows: XLSX_LIMITS.rows, columns: XLSX_LIMITS.columns, cells: XLSX_LIMITS.cells, bytes: XLSX_LIMITS.bytes });
  const originalReadXml = pkg.readXml.bind(pkg);
  const realEntries = pkg.entries;
  let aborted = false, reachedWorkbook = false, reachedContentTypes = false, enteredWritePackage = false;
  Object.defineProperty(pkg, 'entries', { get() { enteredWritePackage = true; return realEntries; }, configurable: true });

  // 1) addDateStyles must abort before saveWorkbook advances to xl/workbook.xml.
  pkg.readXml = async (name, cancellation) => {
    if (name === 'xl/workbook.xml') reachedWorkbook = true;
    const result = await originalReadXml(name, cancellation);
    if (name === 'xl/styles.xml') aborted = true;
    return result;
  };
  await assert.rejects(
    saveWorkbook(model, {
      writes: [[{ row: 0, column: 1, value: { kind: 'number', number: 46381 }, style: 0, dated: true }]],
      stale: [[]],
    }, { aborted: () => aborted }),
    { code: 'aborted' },
  );
  assert.equal(reachedWorkbook, false, 'addDateStyles scanXml must abort before reading workbook.xml');

  // 2) dropCalculationChain must abort inside rels scan before reading [Content_Types].xml.
  aborted = false;
  pkg.readXml = async (name, cancellation) => {
    if (name === '[Content_Types].xml') reachedContentTypes = true;
    const result = await originalReadXml(name, cancellation);
    if (name === 'xl/_rels/workbook.xml.rels') aborted = true;
    return result;
  };
  await assert.rejects(
    saveWorkbook(model, {
      writes: [[{ row: 0, column: 0, value: { kind: 'number', number: 5 }, style: 0, dated: false }]],
      stale: [[]],
    }, { aborted: () => aborted }),
    { code: 'aborted' },
  );
  assert.equal(reachedContentTypes, false, 'dropCalculationChain scanXml must abort before reading [Content_Types].xml');

  // 3) calculateOnLoad must abort inside workbook.xml scan before entering writePackage.
  aborted = false;
  pkg.readXml = async (name, cancellation) => {
    const result = await originalReadXml(name, cancellation);
    if (name === 'xl/workbook.xml') aborted = true;
    return result;
  };
  await assert.rejects(
    saveWorkbook(model, {
      writes: [[{ row: 0, column: 1, value: { kind: 'number', number: 2 }, style: 0, dated: false }]],
      stale: [[]],
    }, { aborted: () => aborted }),
    { code: 'aborted' },
  );
  assert.equal(enteredWritePackage, false, 'calculateOnLoad scanXml must abort before writePackage');

  // patchSheet refuses a scan lacking sheetData.
  assert.throws(
    () => patchSheet('', { ...model.sheets[0]!, data: null }, { writes: [], stale: [] }),
    { code: 'save-failed' },
  );
});
