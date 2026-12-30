import assert from 'node:assert/strict';
import test from 'node:test';
import { copyTextForCell, hasActiveTextSelection, parseHtmlTable, parseTsv, sameCellValue, serializeHtmlTable, serializeTsv, writeClipboardText } from './editor-clipboard.js';
import { XLSX_LIMITS } from './limits.js';
import type { XlsxCell } from './types.js';

const cell = (overrides: Partial<XlsxCell>): XlsxCell => ({
  sheet: 0, row: 0, column: 0, kind: 'text', value: '', display: '', editText: '',
  stale: false, formulaHidden: false, numeric: false, refusal: null, ...overrides,
});

test('parseTsv preserves leading apostrophes and handles quoted fields cleanly', () => {
  assert.deepEqual(parseTsv('\'=SUM(A1:A10)'), { rows: [['\'=SUM(A1:A10)']], tooMany: false });
  assert.deepEqual(parseTsv('\'\'hello\t1\r\n3\t4\r\n'), { rows: [['\'\'hello', '1'], ['3', '4']], tooMany: false });
  assert.deepEqual(parseTsv('"""hello"""'), { rows: [['"hello"']], tooMany: false });
  assert.deepEqual(parseTsv('"two\nlines"\tb'), { rows: [['two\nlines', 'b']], tooMany: false });
  assert.deepEqual(parseTsv('"hello" world'), { rows: [['"hello" world']], tooMany: false });
  assert.deepEqual(parseTsv('"unclosed'), { rows: [['"unclosed']], tooMany: false });
  assert.deepEqual(parseTsv(''), { rows: [], tooMany: false });
  const capped = parseTsv('a\tb\nc\td', 3);
  assert.equal(capped.tooMany, true);
});

test('serializeTsv and parseTsv round-trip quotes, tabs, newlines and escaped text', () => {
  const matrix = [['\'=SUM(A1:A10)', '"quoted"', 'two\nlines', 'a\tb', '-1234.5', '1234.5']];
  assert.deepEqual(parseTsv(serializeTsv(matrix)), { rows: matrix, tooMany: false });
  assert.match(serializeHtmlTable([['<a>', 'x\ny']]), /^<table><tbody><tr><td>&lt;a&gt;<\/td><td>x<br>y<\/td><\/tr><\/tbody><\/table>$/);
});

test('plain text keeps a final blank cell when copied to another workbook', () => {
  for (const rows of [[['']], [['1'], ['']], [['1'], [''], ['']], [['1', '']]]) {
    assert.deepEqual(parseTsv(serializeTsv(rows)), { rows, tooMany: false });
  }
});

test('copyTextForCell keeps numbers unformatted, escapes text formulas and hides protected formulas', () => {
  assert.equal(copyTextForCell(null), '');
  assert.equal(copyTextForCell(cell({ kind: 'number', value: 1234.5, display: '1,234.50 EUR', editText: '1234.5', numeric: true })), '1234.5');
  assert.equal(copyTextForCell(cell({ kind: 'number', value: -0.5, display: '-1', editText: '-0.5', numeric: true })), '-0.5');
  assert.equal(copyTextForCell(cell({ kind: 'text', value: '=1+1', display: '=1+1', editText: '\'=1+1' })), '\'=1+1');
  // Even a text-formatted (@) cell whose editText lacks a leading quote must be escaped on copy.
  assert.equal(copyTextForCell(cell({ kind: 'text', value: '=SUM(A1:A2)', display: '=SUM(A1:A2)', editText: '=SUM(A1:A2)' })), '\'=SUM(A1:A2)');
  assert.equal(copyTextForCell(cell({ kind: 'text', value: '\'lead', display: '\'lead', editText: '\'lead' })), '\'\'lead');
  // Hidden formulas expose only their visible display (escaped if leading = or '), never the formula text.
  assert.equal(copyTextForCell(cell({ kind: 'formula', value: null, display: '=secret', editText: '', formulaHidden: true })), '\'=secret');
  assert.equal(copyTextForCell(cell({ kind: 'formula', value: null, display: '42', editText: '', formulaHidden: true })), '42');
  // Everything a spreadsheet may read as the start of a formula is text for it too.
  for (const text of ['+cmd|x', '-2+3+cmd|x', '@SUM(1+1)', '\t=1+1', ' =1+1', '\u0000=1', '\uff1d1+1', '\uff0b1', '\uff0d1', '\uff201', '-5']) {
    assert.equal(copyTextForCell(cell({ value: text, display: text, editText: text })), `'${text}`, JSON.stringify(text));
    assert.equal(copyTextForCell(cell({ kind: 'formula', value: null, display: text, formulaHidden: true })), `'${text}`, JSON.stringify(text));
  }
  assert.equal(copyTextForCell(cell({ kind: 'formula', value: null, display: '-1,234.50', formulaHidden: true, numeric: true })), '-1,234.50');
  assert.equal(copyTextForCell(cell({ kind: 'formula', value: null, display: '-1+cmd|x', formulaHidden: true, numeric: true })), "'-1+cmd|x");
  assert.equal(copyTextForCell(cell({ value: '42', display: '42', editText: "'42" })), "'42");
});

test('sameCellValue compares scalars and structured cell values accurately', () => {
  assert.equal(sameCellValue(0, -0), true);
  assert.equal(sameCellValue({ formula: 'A1+1' }, { formula: 'A1+1' }), true);
  assert.equal(sameCellValue({ date: '2026-12-25' }, { date: '2026-12-25' }), true);
  assert.equal(sameCellValue({ error: '#N/A' }, { error: '#REF!' }), false);
  assert.equal(sameCellValue({ date: '2026-12-25' }, '2026-12-25'), false);
  assert.equal(copyTextForCell(cell({ kind: 'text', value: 'plain', display: 'plain', editText: 'plain' })), 'plain');
  assert.deepEqual(parseTsv('a'.repeat(XLSX_LIMITS.bytes + 1)), { rows: [], tooMany: true });
});

test('parseHtmlTable reads top-level table cells, converts <br>, ignores nested tables, and enforces limits', () => {
  interface StubCell {
    localName: string;
    textContent: string | null;
    querySelectorAll(selector: string): StubCell[];
    replaceWith(text: string): void;
  }
  interface StubRow {
    children: StubCell[];
    closest(selector: string): unknown;
  }
  const makeCell = (localName: string, text: string | null, brCount = 0): StubCell => {
    const node: StubCell = {
      localName,
      textContent: text,
      querySelectorAll(selector: string) {
        if (selector !== 'br') return [];
        return Array.from({ length: brCount }, () => ({
          localName: 'br',
          textContent: '',
          querySelectorAll: () => [],
          replaceWith(replacement: string) {
            node.textContent = (node.textContent ?? '').replace('|', replacement);
          },
        }));
      },
      replaceWith() {},
    };
    return node;
  };
  const ownerWith = (table: unknown, throws = false) => ({
    defaultView: {
      DOMParser: class {
        parseFromString() {
          if (throws) throw new Error('parse failed');
          return { querySelector: (sel: string) => (sel === 'table' ? table : null) };
        }
      },
    },
  }) as unknown as Document;

  assert.deepEqual(parseHtmlTable('', ownerWith(null)), { rows: [], tooMany: false });
  assert.deepEqual(parseHtmlTable('x'.repeat(XLSX_LIMITS.bytes + 1), ownerWith(null)), { rows: [], tooMany: true });
  assert.deepEqual(parseHtmlTable('<table></table>', { defaultView: null } as unknown as Document), { rows: [], tooMany: false });
  assert.deepEqual(parseHtmlTable('<table></table>', ownerWith(null, true)), { rows: [], tooMany: false });
  assert.deepEqual(parseHtmlTable('<p>no table</p>', ownerWith(null)), { rows: [], tooMany: false });

  const outerTable: { querySelectorAll(selector: string): StubRow[] } = {
    querySelectorAll: () => [],
  };
  const innerTable = {};
  const rows: StubRow[] = [
    {
      closest: () => outerTable,
      children: [makeCell('th', 'Head'), makeCell('span', 'skip'), makeCell('td', 'a|b', 1), makeCell('td', null)],
    },
    {
      closest: () => innerTable,
      children: [makeCell('td', 'nested')],
    },
  ];
  outerTable.querySelectorAll = (sel: string) => (sel === 'tr' ? rows : []);
  assert.deepEqual(parseHtmlTable('<table>...</table>', ownerWith(outerTable)), {
    rows: [['Head', 'a\nb', '']],
    tooMany: false,
  });
  const capped = parseHtmlTable('<table>...</table>', ownerWith(outerTable), 2);
  assert.equal(capped.tooMany, true);

  const empty: StubRow = { closest: () => outerTable, children: [] };
  const cell: StubRow = { closest: () => outerTable, children: [makeCell('td', 'end')] };
  const html = '<table>...</table>';
  outerTable.querySelectorAll = () => [empty, empty, empty];
  assert.deepEqual(parseHtmlTable(html, ownerWith(outerTable), 2), { rows: [[], []], tooMany: true });
  outerTable.querySelectorAll = () => [empty, rows[1]!, cell];
  assert.deepEqual(parseHtmlTable(html, ownerWith(outerTable), 2), { rows: [[], ['end']], tooMany: false });
  outerTable.querySelectorAll = () => [cell, empty, cell];
  assert.deepEqual(parseHtmlTable(html, ownerWith(outerTable), 2), { rows: [['end'], []], tooMany: true });
});

test('hasActiveTextSelection and writeClipboardText cover clipboard API, execCommand fallback, and focus restoration', async () => {
  const docWithSel = (docText: string) => ({ getSelection: () => ({ toString: () => docText }) }) as unknown as Document;
  const shadowWithSel = (shadowText: string) => ({ getSelection: () => ({ toString: () => shadowText }) }) as unknown as ShadowRoot;
  assert.equal(hasActiveTextSelection(docWithSel('abc'), null), true);
  assert.equal(hasActiveTextSelection(docWithSel(''), shadowWithSel('xyz')), true);
  assert.equal(hasActiveTextSelection(docWithSel(''), shadowWithSel('')), false);
  assert.equal(hasActiveTextSelection({ getSelection: () => null } as unknown as Document, { getSelection: () => null } as unknown as ShadowRoot), false);

  // Async clipboard API: success, rejection, and synchronous throw.
  const asyncDoc = (writeText: (t: string) => Promise<void>) => ({
    defaultView: { navigator: { clipboard: { writeText } } },
  }) as unknown as Document;
  assert.equal(await writeClipboardText(asyncDoc(async () => {}), 'hi'), true);
  assert.equal(await writeClipboardText(asyncDoc(() => Promise.reject(new Error('denied'))), 'hi'), false);
  assert.equal(await writeClipboardText(asyncDoc(() => { throw new Error('sync'); }), 'hi'), false);

  // Fallback without body or execCommand returns false.
  assert.equal(await writeClipboardText({ defaultView: null, body: null } as unknown as Document, 'hi'), false);

  // Fallback with execCommand succeeds and restores focus to deepest active element in shadow root.
  let focused = 0;
  let removed = 0;
  const deepActive = { isConnected: true, focus() { focused++; } };
  const hostActive = { shadowRoot: { activeElement: deepActive } };
  const makeFallbackDoc = (execImpl: () => boolean) => ({
    defaultView: null,
    activeElement: hostActive,
    body: { append() {} },
    createElement: () => ({
      value: '',
      style: { position: '', opacity: '' },
      select() {},
      remove() { removed++; },
    }),
    execCommand: execImpl,
  }) as unknown as Document;
  assert.equal(await writeClipboardText(makeFallbackDoc(() => true), 'copied'), true);
  assert.equal(focused, 1);
  assert.equal(removed, 1);
  assert.equal(await writeClipboardText(makeFallbackDoc(() => { throw new Error('blocked'); }), 'copied'), false);
  assert.equal(focused, 2);
});
