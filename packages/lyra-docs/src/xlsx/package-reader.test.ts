import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateSync, strFromU8, strToU8 } from 'fflate';
import { changedParts, partsOf, partText } from '../../test/xlsx-compare.js';
import { everything, formula, GENERAL, MAIN, number, relations, row, WORKBOOK_TYPES, workbook, workbookParts, worksheet, zip, type Parts, type WorkbookInput } from '../../test/xlsx-fixtures.js';
import { cellAt, commit, edit, editedBytes, openCode, openSession, savedBytes, setCells } from '../../test/xlsx-session.js';
import { XLSX_LIMITS } from './limits.js';
import { createXlsxSession, inspectXlsxPackage } from './index.js';
import { readXlsxPackage } from './package-reader.js';
import { InternalXlsxSession } from './session.js';

const simple: WorkbookInput = { sheets: [row(1, number('A1', 1))] }, BOOK = 'xl/workbook.xml', SHEET = 'xl/worksheets/sheet1.xml', TYPES = '[Content_Types].xml';
const changedPart = (name: string, change: (xml: string) => string, input = simple): Uint8Array => { const parts = workbookParts(input); parts[name] = change(parts[name] as string); return zip(parts); };
const signed = (): Uint8Array => changedPart(TYPES, xml => xml.replace('</Types>', '<Default Extension="sigs" ContentType="application/vnd.openxmlformats-package.digital-signature-origin"/></Types>'), { ...simple, parts: { '_xmlsignatures/origin.sigs': 'x' } });
const strict = (): Uint8Array => { const parts = workbookParts(simple); return zip(Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, (part as string).replaceAll(MAIN, 'http://purl.oclc.org/ooxml/spreadsheetml/main')
  .replaceAll('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'http://purl.oclc.org/ooxml/officeDocument/relationships')]))); };

test('each package kind keeps its type, and macros are reported', async () => {
  for (const kind of Object.keys(WORKBOOK_TYPES) as (keyof typeof WORKBOOK_TYPES)[]) {
    const bytes = workbook({ ...simple, kind }), session = await openSession(bytes);
    assert.equal(session.snapshot().kind, kind);
    assert.equal(partText(await editedBytes(bytes, edit('A1', 2)), TYPES), partText(bytes, TYPES));
  }
  assert.deepEqual(await inspectXlsxPackage(zip(everything(true))), { ok: true, value: { kind: 'xlsm', hasMacros: true, readOnlyReason: null } });
  const sheet = 'http://schemas.microsoft.com/office/2006/relationships/xlMacrosheet';
  const old = workbookParts({ sheets: ['', ''], kind: 'xlsm' });
  old['xl/_rels/workbook.xml.rels'] = (old['xl/_rels/workbook.xml.rels'] as string).replace(/Type=\x22[^\x22]*worksheet\x22(?= Target=\x22worksheets\/sheet2)/, `Type="${sheet}"`);
  assert.equal((await openSession(zip(old))).snapshot().hasMacros, true);
});

test('signed and strict workbooks are shown and never changed', async () => {
  for (const [bytes, reason] of [[signed(), 'signed'], [strict(), 'strict-format']] as const) {
    const session = await openSession(bytes);
    assert.deepEqual(await inspectXlsxPackage(bytes), { ok: true, value: { kind: 'xlsx', hasMacros: false, readOnlyReason: reason } });
    assert.deepEqual([session.snapshot().readOnlyReason, cellAt(session, 'A1')!.value, cellAt(session, 'A1')!.refusal], [reason, 1, reason]);
    assert.deepEqual(setCells(session, edit('A1', 2)), { ok: false, code: reason, index: null });
    assert.equal(Buffer.from(await savedBytes(session)).equals(Buffer.from(bytes)), true);
  }
});

test('other file types are told apart from broken files', async () => {
  const ods = zip({ mimetype: 'application/vnd.oasis.opendocument.spreadsheet', 'content.xml': '<x/>' });
  const wordType = changedPart(TYPES, xml => xml.replace(WORKBOOK_TYPES.xlsx, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'));
  const charts = changedPart('xl/_rels/workbook.xml.rels', xml => xml.replace('/worksheet"', '/chartsheet"'));
  for (const bytes of [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]), ods, wordType, charts]) assert.equal(await openCode(bytes), 'unsupported-format');
  const own = workbook(simple);
  for (const bytes of [new Uint8Array(), strToU8('a,b\n1,2'), own.slice(0, own.length - 30), zip({ 'a.xml': '<x/>' })]) {
    assert.equal(await openCode(bytes), 'invalid-document');
    assert.deepEqual(await inspectXlsxPackage(bytes), { ok: false, code: 'invalid-document' });
  }
});

test('broken packages are refused before anything is shown', async () => {
  const replaced: [string, (xml: string) => string][] = [
    [TYPES, xml => xml.replace('</Types>', '<Other/></Types>')], [TYPES, xml => xml.replaceAll('Types', 'Kinds')], [TYPES, xml => xml.replace('</Types>', '<Default Extension="xml" ContentType="a/b"/></Types>')],
    ['_rels/.rels', () => relations()], ['_rels/.rels', () => relations(['a', 'officeDocument', 'xl/missing.xml'])], ['_rels/.rels', () => relations(['a', 'officeDocument', 'xl/workbook.xml'], ['b', 'officeDocument', 'xl/workbook.xml'])],
    ['_rels/.rels', () => relations(['a', 'officeDocument', '../../xl/workbook.xml'])], ['_rels/.rels', () => relations(['a', 'officeDocument', 'xl/workbook.xml', true])], ['_rels/.rels', () => relations(['a', 'officeDocument', 'xl/workbook.xml'], ['a', 'x', 'y'])],
    ['_rels/.rels', xml => xml.replace('<Relationship ', '<Other ')], [BOOK, xml => xml.replace('r:id="s1"', 'r:id="zz"')], [BOOK, xml => xml.replace('r:id="s1"', '')], [BOOK, xml => xml.replace('name="Sheet1"', '')], [BOOK, xml => xml.replaceAll(MAIN, 'urn:other')], [BOOK, xml => xml.replaceAll('workbook', 'other')],
    [BOOK, xml => xml.replace('</sheets>', '<sheet name="SHEET1" sheetId="2" r:id="s1"/></sheets>')], [BOOK, xml => xml.replace('</workbook>', '<definedNames><definedName>A1</definedName></definedNames></workbook>')], [BOOK, xml => `${xml}<`], [BOOK, () => ''],
    ['xl/styles.xml', xml => xml.replace('numFmtId="0"', 'numFmtId="-1"').replaceAll('numFmtId="0"', 'numFmtId="x"')], ['xl/_rels/workbook.xml.rels', xml => xml.replace('worksheets/sheet1.xml', 'worksheets/none.xml')],
  ];
  for (const [name, change] of replaced) assert.equal(await openCode(changedPart(name, change)), 'invalid-document', `${name} ${change}`);
  const latin = workbookParts(simple);
  latin[SHEET] = Uint8Array.from([...strToU8(worksheet({ rows: '' })), 0xff]);
  assert.equal(await openCode(zip(latin)), 'invalid-document');
});

/** The offset of an entry's record in the directory of a small archive. */
function directoryRecord(bytes: Uint8Array, name: string): number {
  for (let at = bytes.length - 46; at >= 0; at--) if (bytes[at] === 0x50 && bytes[at + 1] === 0x4b && bytes[at + 2] === 1 && bytes[at + 3] === 2 && strFromU8(bytes.subarray(at + 46, at + 46 + name.length)) === name) return at;
  throw new Error('No such entry');
}
function patched(name: string, field: 'crc' | 'size', change: (value: number) => number): Uint8Array {
  const bytes = workbook(simple), view = new DataView(bytes.buffer, bytes.byteOffset), record = directoryRecord(bytes, name), local = view.getUint32(record + 42, true), at = field === 'crc' ? 16 : 24;
  const next = change(view.getUint32(record + at, true)) >>> 0;
  view.setUint32(record + at, next, true); view.setUint32(local + at - 2, next, true);
  return bytes;
}
test('an archive that lies about its content is refused', async () => {
  assert.equal(await openCode(patched(SHEET, 'crc', crc => crc ^ 1)), 'invalid-document');
  assert.equal(await openCode(patched(SHEET, 'size', size => size + 1)), 'invalid-document');
  assert.equal(await openCode(patched(SHEET, 'size', size => size - 1)), 'resource-limit');
  assert.equal(await openCode(patched(SHEET, 'size', () => XLSX_LIMITS.partBytes + 1)), 'resource-limit');
  const bytes = workbook(simple), record = directoryRecord(bytes, SHEET), start = new DataView(bytes.buffer, bytes.byteOffset).getUint32(record + 42, true) + 30 + SHEET.length;
  bytes.fill(0xff, start, start + 20);
  assert.equal(await openCode(bytes), 'invalid-document');
  assert.ok(deflateSync(new Uint8Array(XLSX_LIMITS.partBytes + 1)).length < 100_000, 'a small archive can expand to a large part');
  assert.equal(await openCode(zip({ ...workbookParts(simple), 'xl/media/zeros.bin': new Uint8Array(XLSX_LIMITS.partBytes + 1) })), 'resource-limit');
});

test('nesting, elements and every session ceiling are bounded', async () => {
  const nested = (levels: number) => workbook({ sheets: [{ rows: '', after: `<extLst>${'<ext>'.repeat(levels)}${'</ext>'.repeat(levels)}</extLst>` }] });
  assert.equal(await openCode(nested(XLSX_LIMITS.depth - 2)), 'opened');
  assert.equal(await openCode(nested(XLSX_LIMITS.depth - 1)), 'resource-limit');
  assert.equal(await openCode(workbook({ sheets: [{ rows: '', after: `<extLst>${'<a/>'.repeat(XLSX_LIMITS.nodes)}</extLst>` }] })), 'resource-limit');
  assert.equal(await openCode(workbook({ sheets: Array.from({ length: XLSX_LIMITS.sheets + 1 }, () => '') })), 'resource-limit');
  assert.equal(await openCode(workbook({ sheets: [row(1, formula('A1', 'A'.repeat(XLSX_LIMITS.formula + 1)))] })), 'resource-limit');
  assert.equal(await openCode(workbook({ sheets: [''], strings: ['x'.repeat(XLSX_LIMITS.text + 1)] })), 'resource-limit');
  assert.equal(await openCode(workbook({ sheets: [row(1, `<c r="A1" t="inlineStr"><is><t>${'x'.repeat(XLSX_LIMITS.text + 1)}</t></is></c>`)] })), 'resource-limit');
  assert.equal(await openCode(workbook({ sheets: [{ after: `<mergeCells>${'<mergeCell ref="A1:B1"/>'.repeat(XLSX_LIMITS.regions + 1)}</mergeCells>` }] })), 'resource-limit');
  const wide = Array.from({ length: 1_001 }, (_, index) => `<mergeCell ref="B${index * 2 + 2}:XFC1048575"/>`).join('');
  assert.ok(['opened', 'resource-limit'].includes(await openCode(workbook({ sheets: Array.from({ length: 40 }, () => ({ after: `<mergeCells>${wide}</mergeCells>` })) }))), 'overlapping areas neither fill the memory nor hang');
  const grid = workbook({ sheets: [row(1, number('A1', 1) + number('B1', 1)) + row(3, number('A3', 1))] });
  assert.deepEqual(await Promise.all([{ maxCells: 3 }, { maxCells: 2 }, { maxRows: 2 }, { maxColumns: 1 }, { maxRows: 3, maxColumns: 2 }, { maxBytes: grid.length }, { maxBytes: grid.length - 1 }].map(options => openCode(grid, options))),
    ['opened', 'resource-limit', 'resource-limit', 'resource-limit', 'opened', 'opened', 'resource-limit']);
  assert.deepEqual(await inspectXlsxPackage(new Uint8Array(XLSX_LIMITS.bytes + 1)), { ok: false, code: 'resource-limit' });
});

test('counts of strings and formulas are bounded', async () => {
  assert.equal(await openCode(workbook({ sheets: [''], strings: Array.from({ length: XLSX_LIMITS.sharedStrings + 1 }, () => 'x') })), 'resource-limit');
  const lines = Array.from({ length: 1_001 }, (_, line) => row(line + 1, Array.from({ length: 100 }, (_, cell) => `<c r="${'ABCDEFGHIJ'[Math.floor(cell / 10)]}${'ABCDEFGHIJ'[cell % 10]}${line + 1}"><f>1</f></c>`).join('')));
  assert.equal(await openCode(workbook({ sheets: [lines.slice(0, 1_000).join('')] })), 'opened');
  assert.equal(await openCode(workbook({ sheets: [lines.join('')] })), 'resource-limit');
});

test('definedName text and numFmt formatCode lengths are bounded', async () => {
  const longName = `<definedName name="Big">${'A1+'.repeat(3_000)}1</definedName>`;
  assert.equal(await openCode(workbook({ sheets: [''], names: longName })), 'resource-limit');
  const longFormat = `<numFmt numFmtId="164" formatCode="${'0'.repeat(1_025)}"/>`;
  assert.equal(await openCode(workbook({ sheets: [''], formats: longFormat })), 'resource-limit');
});

test('saving past the archive expanded-size ceiling returns resource-limit', async () => {
  // Keep each part under XLSX_LIMITS.partBytes and total expanded size just below XLSX_LIMITS.expandedBytes on open.
  const filler = new Uint8Array(XLSX_LIMITS.partBytes - 5_000);
  const parts = workbookParts({
    sheets: [row(1, number('A1', 1))],
    parts: {
      'xl/media/a.bin': filler,
      'xl/media/b.bin': filler,
      'xl/media/c.bin': filler,
      'xl/media/d.bin': filler,
    },
  });
  const session = await openSession(zip(parts));
  commit(session, edit('A1', 'x'.repeat(25_000)));
  const saved = await session.save();
  assert.deepEqual(saved, { ok: false, code: 'resource-limit' });
});

test('tables, pivot tables, merges, arrays and protection refuse edits with their own reason', async () => {
  const session = await openSession(zip(everything()));
  assert.deepEqual(['A1', 'C1', 'B9', 'A9', 'A10', 'C7', 'D7', 'A2', 'Z99'].map(name => session.can({ sheet: 0, ...{ row: Number(/\d+/.exec(name)![0]) - 1, column: name.charCodeAt(0) - 65 } }).reason ?? null),
    ['table-cell', 'table-cell', 'merged-cell', null, 'merged-cell', 'array-formula', 'array-formula', null, null]);
  assert.deepEqual([session.can({ sheet: 1, row: 4, column: 0 }).reason, session.can({ sheet: 1, row: 8, column: 0 })], ['pivot-cell', { enabled: true }]);
  const table = (attributes: string) => workbook({ sheets: [{ rows: '', relations: [['t', 'table', '../tables/t.xml']] }], parts: { 'xl/tables/t.xml': `<table xmlns="${MAIN}" id="1" ref="A1:B4"${attributes}/>` } });
  const footer = await openSession(table(' headerRowCount="0" totalsRowCount="1"'));
  assert.deepEqual([0, 1, 2, 3].map(line => footer.can({ sheet: 0, row: line, column: 1 }).reason ?? null), [null, null, null, 'table-cell']);
  assert.equal(await openCode(table('').slice()), 'opened');
  assert.equal(await openCode(workbook({ sheets: [{ relations: [['t', 'table', '../tables/none.xml']] }] })), 'invalid-document');
  const locked = await openSession(zip(everything(false, '<sheetProtection sheet="1" objects="1" password="CC1A"/>')));
  assert.deepEqual([cellAt(locked, 'B2')!.refusal, cellAt(locked, 'B7')!.refusal, locked.can({ sheet: 0, row: 20, column: 0 }).reason], ['locked-cell', 'locked-cell', 'locked-cell']);
});

test('an unlocked cell of a protected sheet can be edited, but a hidden formula is neither shown nor overwritten', async () => {
  const open = '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyProtection="1"><protection locked="0"/></xf>', hidden = open.replace('locked="0"', 'locked="0" hidden="1"');
  const input = (protection: string): WorkbookInput => ({ styles: [open, hidden], sheets: [{ rows: row(1, number('A1', 1, ' s="1"') + formula('B1', 'A1*2', 2, ' s="2"') + number('C1', 1, ' s="2"')), after: protection }] });
  const session = await openSession(workbook(input('<sheetProtection sheet="1"/>')));
  assert.deepEqual({ ...cellAt(session, 'B1') }, { sheet: 0, row: 0, column: 1, kind: 'formula', value: null, display: '2', editText: '', stale: false, formulaHidden: true, numeric: true, refusal: 'locked-cell' });
  commit(session, edit('A1', 5), edit('C1', 6));
  assert.deepEqual([cellAt(session, 'B1')!.display, cellAt(session, 'B1')!.stale], ['', true]);
  const free = await openSession(workbook(input('')));
  assert.deepEqual([cellAt(free, 'B1')!.formulaHidden, cellAt(free, 'B1')!.editText, cellAt(free, 'B1')!.refusal], [false, '=A1*2', null]);
});

test('workbooks without styles or strings, and with only what is needed, open', async () => {
  const parts = workbookParts(simple);
  delete parts['xl/styles.xml'];
  const session = await openSession(zip(parts));
  commit(session, edit('A1', 'text'));
  assert.deepEqual(setCells(session, edit('B1', { date: '2026-01-01' })), { ok: false, code: 'unsupported', index: 0 });
  const after = await savedBytes(session);
  assert.deepEqual(changedParts(zip(parts), after).changed, [SHEET]);
  assert.equal(cellAt(await openSession(after), 'A1')!.value, 'text');
});

test('dates follow the date system of the workbook, and unknown formats show the plain value', async () => {
  const day = GENERAL.replace('numFmtId="0"', 'numFmtId="14"');
  const input: WorkbookInput = { properties: '<workbookPr date1904="1"/>', styles: [day, GENERAL.replace('numFmtId="0"', 'numFmtId="77"')], sheets: [row(1, number('A1', 0, ' s="1"') + number('B1', 5, ' s="2"') + '<c r="C1" t="n"><v></v></c><c r="D1" t="b"><v>1</v></c><c r="E1" t="str"><v></v></c>')] };
  const session = await openSession(workbook(input));
  assert.deepEqual([cellAt(session, 'A1')!.value, cellAt(session, 'A1')!.kind, cellAt(session, 'B1')!.display, cellAt(session, 'C1')!.kind, cellAt(session, 'D1')!.display, cellAt(session, 'E1')!.value], [{ date: '1904-01-01' }, 'date', '5', 'blank', 'TRUE', '']);
  assert.equal(await openCode(workbook(simple).slice()), 'opened');
});

test('part names compare without letter case', async () => {
  const parts: Parts = workbookParts(simple), renamed: Parts = {};
  for (const [name, content] of Object.entries(parts)) renamed[name === SHEET ? 'xl/Worksheets/SHEET1.xml' : name] = content;
  const after = await editedBytes(zip(renamed), edit('A1', 9));
  assert.deepEqual(Object.keys(partsOf(after)), Object.keys(renamed));
});

test('an unexpected failure ends with a code, not a message', async () => {
  const broken = createXlsxSession();
  assert(broken.ok && broken.value instanceof InternalXlsxSession);
  const session = await openSession(workbook(simple));
  commit(session, edit('A1', 2));
  const { setTimeout: original } = globalThis;
  globalThis.setTimeout = (() => { throw new Error('private detail'); }) as unknown as typeof setTimeout;
  try {
    await new Promise<void>(resolve => { const until = performance.now() + 12; while (performance.now() < until); resolve(); });
    assert.deepEqual([await session.exportBytes(), await broken.value.open(workbook(simple))], [{ ok: false, code: 'save-failed' }, { ok: false, code: 'open-failed' }]);
  } finally { globalThis.setTimeout = original; }
  assert.equal(broken.value.snapshot().error?.code, 'open-failed');
  assert.equal((await session.exportBytes()).ok, true);
});

test('readXlsxPackage rejects oversized bytes directly and XlsxPackage.read refuses missing parts', async () => {
  await assert.rejects(readXlsxPackage(new Uint8Array(20), 10), { code: 'resource-limit' });
  const pkg = await readXlsxPackage(workbook(simple), XLSX_LIMITS.bytes);
  await assert.rejects(pkg.read('xl/does-not-exist.xml'), { code: 'invalid-document' });
});
