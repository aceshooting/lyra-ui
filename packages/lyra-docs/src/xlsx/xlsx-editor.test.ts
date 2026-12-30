import assert from 'node:assert/strict';
import test from 'node:test';
import { formula, number, row, workbook } from '../../test/xlsx-fixtures.js';
import { openSession } from '../../test/xlsx-session.js';
import { EditorCells, type CellsElement, type CellsHost, type XlsxCellEditDetail } from './editor-cells.js';
import { errorText, refusalText, requestedFileTools } from './editor-chrome.js';
import { columnOf, SheetView } from './editor-grid.js';
import { XLSX_LIMITS } from './limits.js';
import { LyraXlsxEditor } from './xlsx-editor.class.js';
import type { XlsxReadOnlyReason, XlsxRefusalCode, XlsxSession, XlsxSnapshot } from './types.js';

const inlineText = (ref: string, value: string): string => `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`;

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

function makeCellsHarness(session: XlsxSession, options: {
  readOnly?: boolean;
  sheetReadOnlyReason?: XlsxReadOnlyReason | null;
  status?: XlsxSnapshot['status'];
  requestEdit?: (detail: XlsxCellEditDetail) => boolean;
} = {}) {
  const announced: { message: string; urgent: boolean }[] = [];
  const edited: XlsxCellEditDetail[] = [];
  const refusals: string[] = [];
  let updates = 0;
  let gridEditing = false;
  let clipboardApiResult = true;
  let focusedCellCount = 0;

  const grid = {
    localName: 'lr-data-grid',
    get editingCell() { return gridEditing; },
    ownerDocument: null as unknown as Document,
    shadowRoot: {
      addEventListener() {},
      removeEventListener() {},
      querySelector: () => null,
      getSelection: () => ({ toString: () => '' }),
    },
    cellRange: null as unknown,
    stopEditing: () => true,
    requestUpdate() {},
    updateCells() {},
    scrollToIndex() {},
    updateComplete: Promise.resolve(true),
    getAttribute: (name: string) => (name === 'part' ? 'grid' : null),
  };

  let gridFocused = true;
  let formulaFocused = 0;
  const formulaInput = { focus() { formulaFocused++; } };

  const htmlParserRows = (html: string) => {
    if (html.includes('TOO_MANY')) {
      const cells = Array.from({ length: XLSX_LIMITS.edits + 2 }, () => ({
        localName: 'td',
        textContent: '1',
        querySelectorAll: () => [],
      }));
      const tr = { closest: () => table, children: cells };
      const table = { querySelectorAll: () => [tr] };
      return table;
    }
    if (!html.includes('<table>')) return null;
    const tr1 = {
      closest: () => table,
      children: [
        { localName: 'td', textContent: '10', querySelectorAll: () => [] },
        { localName: 'td', textContent: '20', querySelectorAll: () => [] },
      ],
    };
    const tr2 = {
      closest: () => table,
      children: [
        { localName: 'td', textContent: '30', querySelectorAll: () => [] },
        { localName: 'td', textContent: '40', querySelectorAll: () => [] },
      ],
    };
    const table = { querySelectorAll: () => [tr1, tr2] };
    return table;
  };

  const ownerDocument = {
    hasFocus: () => true,
    getSelection: () => ({ toString: () => '' }),
    documentElement: {},
    defaultView: {
      getComputedStyle: () => ({ fontSize: '16px' }),
      navigator: {
        clipboard: {
          writeText: async () => {
            if (!clipboardApiResult) throw new Error('denied');
          },
        },
      },
      DOMParser: class {
        parseFromString(html: string) {
          return { querySelector: () => htmlParserRows(html) };
        }
      },
      requestAnimationFrame: (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number,
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms) as unknown as number,
      clearTimeout: (id: number) => clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
    },
  } as unknown as Document;
  grid.ownerDocument = ownerDocument;

  const element: CellsElement & { readonly: boolean; withoutFormulaBar: boolean; isConnected: boolean } = {
    isConnected: true,
    activeSheet: 0,
    readonly: options.readOnly ?? false,
    withoutFormulaBar: false,
    ownerDocument,
    renderRoot: {
      querySelector: (selector: string) => {
        if (selector === '[part="grid"]') return grid;
        if (selector === '[part="formula-input"]') return formulaInput;
        return null;
      },
    } as unknown as HTMLElement,
    shadowRoot: {
      get activeElement() { return gridFocused ? grid : null; },
    } as unknown as ShadowRoot,
    updateComplete: Promise.resolve(true),
    strings: {},
    requestUpdate() { updates++; },
  };

  let snapshotOverride = options.status;
  const host: CellsHost = {
    get session() { return session; },
    get snapshot() {
      const snap = session.snapshot();
      return snapshotOverride ? { ...snap, status: snapshotOverride } : snap;
    },
    locale: 'en-US',
    messageLocale: 'en-US',
    rtl: false,
    text: (key, values) => values ? `${key}:${JSON.stringify(values)}` : String(key),
    refusalText: code => { refusals.push(code); return `refused:${code}`; },
    count: value => String(value),
    announce: (message, urgent = false) => { announced.push({ message, urgent }); },
    edited: detail => { edited.push(detail); },
    sheetChanged() {},
    selectionChanged() {},
    requestEdit: options.requestEdit ?? (() => true),
  };

  const cells = new EditorCells(element, host);
  cells.syncView();
  if (options.sheetReadOnlyReason && cells.view) {
    Object.defineProperty(cells.view, 'sheet', {
      value: { ...cells.view.sheet, readOnlyReason: options.sheetReadOnlyReason },
      configurable: true,
    });
  }
  return {
    cells, element, host, grid, announced, edited, refusals,
    setGridEditing: (v: boolean) => { gridEditing = v; },
    setGridFocused: (v: boolean) => { gridFocused = v; },
    setStatus: (s: XlsxSnapshot['status'] | undefined) => { snapshotOverride = s; },
    setClipboardOk: (v: boolean) => { clipboardApiResult = v; },
    updates: () => updates,
    formulaFocused: () => formulaFocused,
    focusedCellCount: () => focusedCellCount,
  };
}

/** The reason one step gives, without one an earlier step left. */
function reasonOf(cells: EditorCells, run: () => void): string | null {
  cells.editError = null;
  run();
  return cells.editError;
}

function clipboardEvent(type: 'copy' | 'cut' | 'paste', initial: Record<string, string> = {}, path: unknown[] = []) {
  const store = new Map<string, string>(Object.entries(initial));
  let prevented = false;
  return {
    type,
    get defaultPrevented() { return prevented; },
    preventDefault() { prevented = true; },
    composedPath: () => path,
    clipboardData: {
      getData: (mime: string) => store.get(mime) ?? '',
      setData: (mime: string, value: string) => { store.set(mime, value); },
    },
    store,
  } as unknown as ClipboardEvent & { store: Map<string, string> };
}

test('EditorCells covers clipboard copy/cut/paste, internal formula paste, HTML table paste, limits, and refusal reasons', async () => {
  const bytes = workbook({
    sheets: [
      row(1, number('A1', 1) + number('B1', 2) + formula('C1', 'A1+B1', 3) + inlineText('D1', 'line1\nline2')) +
      row(2, number('A2', 4) + number('B2', 5)) +
      row(500, number('A500', 1)),
    ],
  });
  const session = await openSession(bytes);
  const h = makeCellsHarness(session);
  const priv = h.cells as unknown as {
    range: unknown;
    onClipboardEvent(event: ClipboardEvent): void;
    onGridActivate(event: KeyboardEvent | MouseEvent): void;
    onGridEditInvalid(event: CustomEvent<{ rejected: readonly { message: string }[] }>): void;
    pasteEntries(view: unknown, textRows: readonly (readonly string[])[], valueRows?: readonly (readonly unknown[])[]): unknown;
    applyBatch(source: 'paste' | 'cut' | 'clear', session: XlsxSession, view: unknown, revision: unknown, entries: readonly unknown[]): void;
    sheetRefusalReason(): XlsxRefusalCode;
    ownsClipboard(event: ClipboardEvent): boolean;
  };

  // sheetRefusalReason across status, readOnly, protected sheet, and default read-only.
  h.setStatus('opening');
  assert.equal(priv.sheetRefusalReason(), 'not-ready');
  h.setStatus(undefined);
  h.element.readonly = true;
  assert.equal(priv.sheetRefusalReason(), 'read-only');
  h.element.readonly = false;
  assert.equal(priv.sheetRefusalReason(), 'read-only');

  // ownsClipboard: gridFocused path outside grid (true), another grid in path (false), input in path (false), defaultPrevented (false).
  assert.equal(priv.ownsClipboard(clipboardEvent('copy', {}, [{}])), true);
  assert.equal(priv.ownsClipboard(clipboardEvent('copy', {}, [{ localName: 'lr-data-grid' }])), false);
  assert.equal(priv.ownsClipboard(clipboardEvent('copy', {}, [{ localName: 'input' }, h.grid])), false);
  h.setGridFocused(false);
  assert.equal(priv.ownsClipboard(clipboardEvent('copy', {}, [{}])), false);
  h.setGridFocused(true);

  // Copy formula cell C1, then paste onto D2 via matching internal TSV -> the formula follows its cell.
  h.cells.selectRange({ sheet: 0, startRow: 0, startColumn: 2, endRow: 0, endColumn: 2 });
  const copyEv = clipboardEvent('copy', {}, [h.grid]);
  priv.onClipboardEvent(copyEv);
  assert.equal(copyEv.defaultPrevented, true);
  assert.equal(copyEv.store.get('text/plain'), '=A1+B1');
  assert.match(copyEv.store.get('text/html') ?? '', /<table>/u);

  h.cells.selectRange({ sheet: 0, startRow: 1, startColumn: 2, endRow: 1, endColumn: 2 });
  const pasteInternal = clipboardEvent('paste', { 'text/plain': '=A1+B1' }, [h.grid]);
  priv.onClipboardEvent(pasteInternal);
  assert.equal(pasteInternal.defaultPrevented, true);
  const c2 = session.readCells({ sheet: 0, startRow: 1, startColumn: 2, endRow: 1, endColumn: 2 });
  assert.ok(c2.ok);
  assert.deepEqual(c2.value.cells[0]?.value, { formula: 'A2+B2' });

  // Invalid formula object in applyBatch is refused.
  priv.applyBatch('paste', session, h.cells.view!, session.snapshot().revision!, [
    { row: 1, column: 3, value: { formula: 'SUM(A1' } },
  ]);
  assert.ok(h.cells.editError !== null);

  // Newer error values are pasted as they were read; an unknown one refuses only its own cell.
  priv.applyBatch('paste', session, h.cells.view!, session.snapshot().revision!, [
    { row: 3, column: 0, value: { error: '#SPILL!' } },
    { row: 3, column: 1, value: { error: '#FUTURE!' } },
    { row: 3, column: 2, value: 6 },
  ]);
  const errorRow = session.readCells({ sheet: 0, startRow: 3, startColumn: 0, endRow: 3, endColumn: 2 });
  assert.ok(errorRow.ok);
  assert.deepEqual(errorRow.value.cells.map(cell => [cell.column, cell.value]), [[0, { error: '#SPILL!' }], [2, 6]]);
  assert.equal(h.refusals.at(-1), 'invalid-option');

  // HTML table paste (empty text/plain, non-empty text/html).
  h.cells.selectRange({ sheet: 0, startRow: 2, startColumn: 0, endRow: 2, endColumn: 0 });
  const htmlPaste = clipboardEvent('paste', { 'text/plain': '', 'text/html': '<table><tr><td>10</td><td>20</td></tr></table>' }, [h.grid]);
  priv.onClipboardEvent(htmlPaste);
  const a3 = session.readCells({ sheet: 0, startRow: 2, startColumn: 0, endRow: 2, endColumn: 1 });
  assert.ok(a3.ok);
  assert.deepEqual(a3.value.cells.map(c => c.value), [10, 20]);

  // HTML table paste exceeding XLSX_LIMITS.edits refuses with resource-limit.
  const hugeHtmlPaste = clipboardEvent('paste', { 'text/plain': '', 'text/html': 'TOO_MANY' }, [h.grid]);
  assert.equal(reasonOf(h.cells, () => priv.onClipboardEvent(hugeHtmlPaste)), 'refused:resource-limit');

  // Plain TSV paste exceeding XLSX_LIMITS.edits refuses with resource-limit.
  const hugeTsv = Array.from({ length: XLSX_LIMITS.edits + 2 }, () => '1').join('\n');
  assert.equal(reasonOf(h.cells, () => priv.onClipboardEvent(clipboardEvent('paste', { 'text/plain': hugeTsv }, [h.grid]))), 'refused:resource-limit');

  // Cut event copies and clears selected cell.
  h.cells.selectRange({ sheet: 0, startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 });
  const cutEv = clipboardEvent('cut', {}, [h.grid]);
  priv.onClipboardEvent(cutEv);
  assert.equal(cutEv.defaultPrevented, true);
  const afterCut = session.readCells({ sheet: 0, startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 });
  assert.ok(afterCut.ok);
  assert.equal(afterCut.value.cells[0]?.value ?? null, null);

  // Cut and paste on read-only editor refuse with read-only.
  h.element.readonly = true;
  const roCut = clipboardEvent('cut', {}, [h.grid]);
  assert.equal(reasonOf(h.cells, () => priv.onClipboardEvent(roCut)), 'refused:read-only');
  assert.equal(roCut.defaultPrevented, true);
  const roPaste = clipboardEvent('paste', { 'text/plain': '9' }, [h.grid]);
  assert.equal(reasonOf(h.cells, () => priv.onClipboardEvent(roPaste)), 'refused:read-only');
  assert.equal(roPaste.defaultPrevented, true);
  h.element.readonly = false;

  // Oversized selection on copy and pasteEntries returns resource-limit (> XLSX_LIMITS.edits = 10,000 cells).
  priv.range = { sheet: 0, startRow: 0, startColumn: 0, endRow: 499, endColumn: 25 };
  const hugeCopy = clipboardEvent('copy', {}, [h.grid]);
  assert.equal(reasonOf(h.cells, () => priv.onClipboardEvent(hugeCopy)), 'refused:resource-limit');
  assert.deepEqual([hugeCopy.defaultPrevented, hugeCopy.store.size], [true, 0]);
  assert.equal(priv.pasteEntries(h.cells.view!, [['x']]), 'resource-limit');
  priv.range = null;

  // pasteEntries with empty matrix, and a start that is not shown.
  assert.deepEqual(priv.pasteEntries(h.cells.view!, []), []);
  h.cells.active = { row: -1, column: 0 };
  assert.deepEqual(priv.pasteEntries(h.cells.view!, [['a', 'b'], ['c', 'd']]), []);
  h.cells.active = { row: 0, column: 0 };

  // onGridEditInvalid handles single and multiple rejections.
  priv.onGridEditInvalid(new CustomEvent('lr-cell-edit-invalid', { detail: { rejected: [{ message: 'one' }] } }));
  assert.equal(h.cells.editError, 'one');
  priv.onGridEditInvalid(new CustomEvent('lr-cell-edit-invalid', { detail: { rejected: [{ message: 'one' }, { message: 'two' }] } }));
  assert.match(h.cells.editError ?? '', /xlsxEditorCellsRefused/u);

  // onGridActivate: Ctrl+C and Ctrl+X use writeClipboardText; Enter on multiline cell focuses formula bar (or refuses without it).
  const cellTarget = (r: number, c: number) => ({
    getAttribute: (name: string) => (name === 'role' ? 'gridcell' : name === 'aria-colindex' ? String(c + 2) : null),
    closest: (sel: string) => (sel === '[role="row"]' ? { getAttribute: (n: string) => (n === 'aria-rowindex' ? String(r + 2) : null) } : null),
  });
  const keyEv = (key: string, mods: Partial<KeyboardEvent> = {}, pos = cellTarget(0, 1)) => ({
    type: 'keydown',
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    isComposing: false,
    keyCode: 0,
    defaultPrevented: false,
    preventDefault() {},
    stopPropagation() {},
    composedPath: () => [pos, h.grid],
    ...mods,
  }) as unknown as KeyboardEvent;

  h.cells.selectRange({ sheet: 0, startRow: 0, startColumn: 1, endRow: 0, endColumn: 1 });
  priv.onGridActivate(keyEv('c', { ctrlKey: true }));
  priv.onGridActivate(keyEv('x', { ctrlKey: true }));
  priv.onGridActivate(keyEv('a', { keyCode: 229 }));
  await flush();
  const b1 = session.readCells({ sheet: 0, startRow: 0, startColumn: 1, endRow: 0, endColumn: 1 });
  assert.ok(b1.ok && (b1.value.cells[0]?.value ?? null) === null, 'Ctrl+X cleared B1 after clipboard write succeeded');

  // Exercise formula bar, grid focus, range change, row-heading click, and grid edit request handlers.
  const handlers = h.cells as unknown as {
    onFormulaInput(event: Event): void;
    onFormulaBlur(): void;
    onFormulaKeyDown(event: KeyboardEvent): void;
    onGridFocus(event: FocusEvent): void;
    onRangeChange(event: CustomEvent<{ range: unknown }>): void;
    onCellClick(event: CustomEvent<{ columnId: string; rowKey: number }>): void;
    onGridEditRequest(event: CustomEvent<{ source: string; changes: readonly { row: { row: number }; columnId: string; value: unknown }[] }>): void;
  };
  let fieldValue = '99';
  const fieldTarget = {
    get value() { return fieldValue; },
    readonly: false,
    selectionStart: 2,
    selectionEnd: 2,
    setRangeText(insert: string) { fieldValue += insert; },
  };
  const typed = () => (h.cells as unknown as { draft: { text: string } | null }).draft?.text ?? null;
  const cellB1 = () => { const read = session.readCells({ sheet: 0, startRow: 0, startColumn: 1, endRow: 0, endColumn: 1 }); assert.ok(read.ok); return read.value.cells[0]?.value ?? null; };
  handlers.onFormulaInput({ currentTarget: fieldTarget } as unknown as Event);
  assert.equal(typed(), '99');
  handlers.onFormulaKeyDown({ key: 'Enter', altKey: true, shiftKey: false, ctrlKey: false, metaKey: false, defaultPrevented: false, isComposing: false, keyCode: 0, currentTarget: fieldTarget, preventDefault() {} } as unknown as KeyboardEvent);
  assert.equal(typed(), '99\n', 'Alt+Enter adds a line');
  handlers.onFormulaKeyDown({ key: 'Escape', altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, defaultPrevented: false, isComposing: false, keyCode: 0, currentTarget: fieldTarget, preventDefault() {} } as unknown as KeyboardEvent);
  assert.deepEqual([typed(), cellB1()], [null, null], 'Escape drops the text');
  await flush();
  fieldValue = '98';
  handlers.onFormulaInput({ currentTarget: fieldTarget } as unknown as Event);
  handlers.onFormulaBlur();
  assert.deepEqual([typed(), cellB1(), h.edited.at(-1)?.source], [null, 98, 'formula-bar'], 'leaving the field applies the text');
  handlers.onGridFocus({ isTrusted: true, composedPath: () => [{ getAttribute: (n: string) => (n === 'role' ? 'gridcell' : n === 'aria-colindex' ? '2' : null), closest: () => ({ getAttribute: () => '2' }) }] } as unknown as FocusEvent);
  assert.deepEqual(h.cells.active, { row: 0, column: 0 });
  const rowRange = () => { const { startRow, endRow, startColumn, endColumn } = (priv.range ?? {}) as Record<string, number>; return [startRow, endRow, startColumn, endColumn! > 2]; };
  handlers.onRangeChange(new CustomEvent('lr-cell-range-change', { detail: { range: { anchor: { rowKey: 0, columnId: 'row' }, focus: { rowKey: 0, columnId: 'row' } } } }));
  assert.deepEqual(rowRange(), [0, 0, 0, true], 'a range that starts at a row number takes the whole row');
  priv.range = null;
  handlers.onCellClick(new CustomEvent('lr-cell-click', { detail: { columnId: 'row', rowKey: 1 } }));
  await flush();
  await flush();
  assert.deepEqual(rowRange(), [1, 1, 0, true], 'a row number selects its row');
  const request = new CustomEvent('lr-cell-edit-request', { cancelable: true, detail: { source: 'editor', changes: [{ row: { row: 0 }, columnId: 'c1', value: '55' }] } });
  handlers.onGridEditRequest(request);
  assert.deepEqual([request.defaultPrevented, cellB1(), h.edited.at(-1)?.source], [true, 55, 'editor']);
  assert.equal(columnOf('row'), -1);
  assert.equal(columnOf('c2'), 2);
  assert.deepEqual(requestedFileTools('open download'), ['open', 'download']);
  assert.ok(refusalText('read-only', 'en-US', key => String(key)).length > 0);
  assert.ok(errorText('invalid-document', XLSX_LIMITS, 'en-US', key => String(key)).length > 0);

  // Multiline D1 opens formula bar on Enter, or refuses when withoutFormulaBar is true.
  h.cells.selectRange({ sheet: 0, startRow: 0, startColumn: 3, endRow: 0, endColumn: 3 });
  priv.onGridActivate(keyEv('Enter', {}, cellTarget(0, 3)));
  assert.equal(h.formulaFocused(), 1);
  h.element.withoutFormulaBar = true;
  priv.onGridActivate(keyEv('Enter', {}, cellTarget(0, 3)));
  assert.ok(h.refusals.includes('unsupported'));
  h.element.withoutFormulaBar = false;

  // Sheet-level read-only refusal reason via sheetReadOnlyReason.
  const hProt = makeCellsHarness(session, { sheetReadOnlyReason: 'unsupported-markup' });
  assert.equal((hProt.cells as unknown as { sheetRefusalReason(): XlsxRefusalCode }).sheetRefusalReason(), 'unsupported-markup');

  session.destroy();
});

test('focusEditor() of an editor that was never connected answers not-ready', () => {
  assert.deepEqual(new LyraXlsxEditor().focusEditor(), { ok: false, code: 'not-ready' });
});

test('LyraXlsxEditor covers limitConverter, detached Uint8Array open, close focusFallback, focusOpenReturn, and onFileCancel', async () => {
  const editor = new LyraXlsxEditor();
  const priv = editor as unknown as {
    isConnected: boolean;
    ownerDocument: Document;
    renderRoot: { querySelector(sel: string): unknown; querySelectorAll(sel: string): unknown[] };
    cells: { view: unknown; show(focus: boolean): Promise<void> } | null;
    session: unknown;
    confirming: boolean;
    focusFallback(): void;
    focusOpenReturn(): void;
    onFileCancel(): void;
    pickFile(): void;
    hasEditorFocus(): boolean;
    open(input: Uint8Array | File): Promise<{ ok: boolean; code?: string }>;
    close(): void;
  };

  // limitConverter via attributeChangedCallback parses numbers and ignores blank strings.
  void LyraXlsxEditor.observedAttributes;
  editor.attributeChangedCallback('max-rows', null, '250');
  assert.equal(editor.maxRows, 250);
  editor.attributeChangedCallback('max-rows', '250', '   ');
  assert.equal(editor.maxRows, undefined);

  // Detached Uint8Array throws during copy in open() -> invalid-option.
  Object.defineProperty(editor, 'isConnected', { value: true, writable: true, configurable: true });
  Object.defineProperty(editor, 'updateComplete', { get: () => Promise.resolve(true), configurable: true });
  const detached = new ArrayBuffer(8);
  const bytes = new Uint8Array(detached);
  structuredClone(detached, { transfer: [detached] });
  const badOpen = await editor.open(bytes);
  assert.deepEqual(badOpen, { ok: false, code: 'invalid-option' });

  // focusFallback, focusOpenReturn, onFileCancel, pickFile(wasConfirming), and close() focus fallback.
  const focused: string[] = [];
  let openDisabled = false;
  let toolbarDisabled = false;
  let editorFocused = false;
  let showCalls = 0;
  const openBtn = { get disabled() { return openDisabled; }, focus() { focused.push('open'); } };
  const saveBtn = { get disabled() { return toolbarDisabled; }, focus() { focused.push('tool'); } };
  const baseEl = { focus() { focused.push('base'); } };
  const fileInput = { click() { focused.push('picker'); } };

  Object.defineProperty(editor, 'ownerDocument', {
    value: { get activeElement() { return editorFocused ? editor : null; } },
    configurable: true,
  });
  Object.defineProperty(editor, 'renderRoot', {
    value: {
      querySelector: (sel: string) => {
        if (sel === '[part~="open-button"]') return openBtn;
        if (sel === '[part="base"]') return baseEl;
        if (sel === '[part="file-input"]') return fileInput;
        return null;
      },
      querySelectorAll: (sel: string) => (sel === '[part~="tool"]' ? [openBtn, saveBtn] : []),
    },
    configurable: true,
  });

  // focusOpenReturn prefers enabled open-button, then toolbar button, then cells.show(true), then base.
  priv.focusOpenReturn();
  assert.deepEqual(focused, ['open']);
  openDisabled = true;
  priv.focusOpenReturn();
  assert.deepEqual(focused, ['open', 'tool']);
  toolbarDisabled = true;
  priv.cells = { view: {}, show: async () => { showCalls++; } };
  priv.focusOpenReturn();
  assert.equal(showCalls, 1);
  priv.cells = null;
  priv.focusOpenReturn();
  assert.deepEqual(focused, ['open', 'tool', 'base']);

  // onFileCancel calls focusOpenReturn when connected and focus left the editor.
  openDisabled = false;
  editorFocused = false;
  priv.onFileCancel();
  assert.equal(focused.at(-1), 'open');

  // pickFile when confirming restores open return focus before clicking file input.
  priv.confirming = true;
  priv.pickFile();
  assert.deepEqual(focused.slice(-2), ['open', 'picker']);

  // focusFallback focuses enabled toolbar button, or base when all toolbar buttons are disabled.
  priv.focusFallback();
  assert.equal(focused.at(-1), 'open');
  openDisabled = true;
  toolbarDisabled = true;
  priv.focusFallback();
  assert.equal(focused.at(-1), 'base');

  // close() when editor had focus schedules focusFallback after updateComplete.
  editorFocused = true;
  priv.close();
  editorFocused = false;
  await flush();
  assert.equal(focused.at(-1), 'base');

  // Exercise LyraXlsxEditor keyboard, clipboard, file-picked, tool, and localization helper bindings.
  const extras = editor as unknown as {
    text(key: string): string;
    refusalText(code: XlsxRefusalCode): string;
    onClipboardEvent(event: ClipboardEvent): void;
    onKeyDown(event: KeyboardEvent): void;
    onFilePicked(event: Event): void;
    runTool(tool: 'open' | 'save' | 'download'): void;
    connectedCallback(): void;
    disconnectedCallback(): void;
  };
  assert.ok(extras.text('xlsxEditorEmpty').length > 0);
  assert.ok(extras.refusalText('read-only').length > 0);
  const forwarded: unknown[] = [], copyEvent = clipboardEvent('copy');
  priv.cells = { view: null, show: async () => {}, onClipboardEvent: (event: unknown) => { forwarded.push(event); } } as never;
  extras.onClipboardEvent(copyEvent);
  assert.equal(forwarded.length === 1 && forwarded[0] === copyEvent, true);
  priv.cells = null;
  const press = (key: string, more: Partial<KeyboardEvent> = {}): boolean => {
    let prevented = false;
    extras.onKeyDown({ defaultPrevented: false, isComposing: false, keyCode: 0, key, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault() { prevented = true; }, composedPath: () => [], ...more } as unknown as KeyboardEvent);
    return prevented;
  };
  openDisabled = false;
  priv.confirming = true;
  assert.deepEqual([press('Escape', { isComposing: true, keyCode: 229 }), priv.confirming], [false, true], 'Escape ends a composition, not the question');
  focused.length = 0;
  assert.deepEqual([press('F10', { altKey: true }), focused], [true, ['open']]);
  assert.deepEqual([press('Escape'), priv.confirming], [true, false]);
  await flush();
  const picked = { files: [], value: 'x.xlsx' };
  extras.onFilePicked({ currentTarget: picked } as unknown as Event);
  assert.equal(picked.value, '', 'the same file can be picked again');
  focused.length = 0;
  extras.runTool('open');
  assert.deepEqual(focused, ['picker']);
  // Inner control event propagation stops at renderRoot listener when armed.
  const rootListeners = new Map<string, (e: Event) => void>();
  const bound: string[] = [];
  const mockRoot = {
    querySelector: (sel: string) => (sel === '[part="base"]' ? baseEl : null),
    querySelectorAll: () => [],
    addEventListener: (type: string, fn: (e: Event) => void) => { rootListeners.set(type, fn); },
    removeEventListener: (type: string) => { rootListeners.delete(type); },
  };
  Object.defineProperty(editor, 'renderRoot', { value: mockRoot, configurable: true });
  Object.defineProperty(editor, 'ownerDocument', {
    value: { activeElement: null, defaultView: {
      // Every element also listens for the page being left.
      addEventListener: (type: string) => { if (type !== 'pagehide') bound.push(type); },
      removeEventListener: (type: string) => { if (type === 'pagehide') return; const at = bound.indexOf(type); assert.ok(at >= 0); bound.splice(at, 1); },
    } },
    configurable: true,
  });
  Object.defineProperty(editor, 'addEventListener', { value: () => {}, configurable: true });
  Object.defineProperty(editor, 'removeEventListener', { value: () => {}, configurable: true });
  Object.defineProperty(editor, 'performUpdate', { value: () => {}, configurable: true });
  extras.connectedCallback();
  let stopped = false;
  rootListeners.get('lr-input')?.({ stopPropagation() { stopped = true; } } as unknown as Event);
  assert.equal(stopped, true);
  assert.deepEqual(bound, ['copy', 'cut', 'paste']);
  // A second connection replaces the clipboard listeners; one without a window only removes them.
  extras.connectedCallback();
  assert.deepEqual(bound, ['copy', 'cut', 'paste']);
  Object.defineProperty(editor, 'ownerDocument', { value: { activeElement: null, defaultView: undefined }, configurable: true });
  extras.connectedCallback();
  assert.deepEqual(bound, []);
  extras.disconnectedCallback();
  await flush();

  // open(file) rejects a File whose arrayBuffer grows past limits.bytes,
  // and handles non-string file.name without throwing.
  const editorFile = new LyraXlsxEditor();
  Object.defineProperty(editorFile, 'isConnected', { value: true, writable: true, configurable: true });
  Object.defineProperty(editorFile, 'ownerDocument', { value: { activeElement: null }, configurable: true });
  Object.defineProperty(editorFile, 'updateComplete', { get: () => Promise.resolve(true), configurable: true });
  editorFile.maxBytes = 1024;
  const overgrown = await editorFile.open({
    size: 16,
    name: 'lie.xlsx',
    arrayBuffer: async () => new ArrayBuffer(2048),
  } as unknown as File);
  assert.deepEqual(overgrown, { ok: false, code: 'resource-limit' });

  const validBytes = workbook({ sheets: [row(1, number('A1', 1))] });
  editorFile.maxBytes = undefined;
  const namelessFile = await editorFile.open({
    size: validBytes.byteLength,
    name: 123,
    arrayBuffer: async () => validBytes.buffer.slice(validBytes.byteOffset, validBytes.byteOffset + validBytes.byteLength),
  } as unknown as File);
  assert.equal(namelessFile.ok, true);
  editorFile.close();
});

test('EditorCells covers edge guards across applied, commitChanges, propose, selectRange, timers, clipboard, and keyboard activation', async () => {
  const openStyle = '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyProtection="1"><protection locked="0"/></xf>';
  const hiddenFormulaStyle = '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyProtection="1"><protection locked="0" hidden="1"/></xf>';
  const bytes = workbook({
    styles: [openStyle, hiddenFormulaStyle],
    sheets: [
      {
        rows:
          row(1, number('A1', 1) + number('B1', 2)) +
          row(500, number('A500', 1)),
      },
      {
        rows: row(1, number('A1', 1, ' s="1"') + formula('B1', 'A1*2', 2, ' s="2"')),
        after: '<sheetProtection sheet="1"/>',
      },
    ],
  });
  const session = await openSession(bytes);
  const h = makeCellsHarness(session);
  const priv = h.cells as unknown as {
    range: unknown;
    view: unknown;
    clipboard: unknown;
    rem: number;
    propose(source: 'editor' | 'formula-bar', texts: readonly { row: number; column: number; text: string }[]): boolean;
    applyBatch(source: 'paste' | 'cut' | 'clear', s: XlsxSession, view: unknown, revision: unknown, entries: readonly unknown[]): void;
    clearPositions(source: 'cut' | 'clear', s: XlsxSession, view: unknown, revision: unknown, rows: readonly number[], columns: readonly number[]): void;
    buildCopyData(view: unknown, rows: readonly number[], columns: readonly number[]): { tsv: string; values: readonly (readonly unknown[])[]; texts: readonly (readonly string[])[] };
    pasteEntries(view: unknown, textRows: readonly (readonly string[])[], valueRows?: readonly (readonly unknown[])[]): unknown;
    ownsClipboard(event: ClipboardEvent): boolean;
    onClipboardEvent(event: ClipboardEvent): void;
    onGridActivate(event: KeyboardEvent | MouseEvent): void;
    onFormulaKeyDown(event: KeyboardEvent): void;
    onGridFocus(event: FocusEvent): void;
    onCellClick(event: CustomEvent<{ columnId: string; rowKey: number }>): void;
    onGridEditInvalid(event: CustomEvent<{ rejected: readonly { message: string }[] }>): void;
  };

  const reason = (run: () => void) => reasonOf(h.cells, run);

  // applied(undefined) returns not-ready.
  assert.deepEqual(h.cells.applied(undefined), { ok: false, code: 'not-ready', index: null });

  // propose with > XLSX_LIMITS.edits refuses resource-limit.
  const tooManyTexts = Array.from({ length: XLSX_LIMITS.edits + 1 }, () => ({ row: 0, column: 0, text: '1' }));
  assert.equal(reason(() => assert.equal(priv.propose('editor', tooManyTexts), false)), 'refused:resource-limit');

  // onFormulaKeyDown Alt+Enter with null selectionStart/selectionEnd defaults to value.length.
  let val = 'ab';
  priv.onFormulaKeyDown({
    key: 'Enter', altKey: true, shiftKey: false, ctrlKey: false, metaKey: false,
    defaultPrevented: false, isComposing: false, keyCode: 0,
    preventDefault() {},
    currentTarget: {
      get value() { return val; },
      readonly: false,
      selectionStart: null,
      selectionEnd: null,
      setRangeText(insert: string, start: number, end: number) { val = val.slice(0, start) + insert + val.slice(end); },
    },
  } as unknown as KeyboardEvent);
  assert.equal(val, 'ab\n');

  // rem getter with defaultView === null falls back to 16.
  const origDefaultView = h.element.ownerDocument.defaultView;
  Object.defineProperty(h.element.ownerDocument, 'defaultView', { value: null, configurable: true });
  assert.equal(priv.rem, 16);
  Object.defineProperty(h.element.ownerDocument, 'defaultView', { value: origDefaultView, configurable: true });

  // Of two rapid row-number clicks only the second selects its row.
  const ownerView = h.element.ownerDocument.defaultView!, clearTimer = ownerView.clearTimeout;
  let cleared = 0;
  ownerView.clearTimeout = id => { cleared++; clearTimer(id); };
  priv.onCellClick(new CustomEvent('lr-cell-click', { detail: { columnId: 'row', rowKey: 0 } }));
  priv.onCellClick(new CustomEvent('lr-cell-click', { detail: { columnId: 'row', rowKey: 1 } }));
  await flush();
  await flush();
  ownerView.clearTimeout = clearTimer;
  assert.deepEqual([cleared, (priv.range as { startRow: number }).startRow], [1, 1]);
  priv.range = null;

  // onGridEditInvalid with empty rejected array defaults reason to ''.
  priv.onGridEditInvalid(new CustomEvent('lr-cell-edit-invalid', { detail: { rejected: [] } }));
  assert.equal(h.cells.editError, '');

  // applyBatch guards: a read-only sheet, too many entries, an entry that is no formula.
  const rev = session.snapshot().revision!;
  h.element.readonly = true;
  assert.equal(reason(() => priv.applyBatch('paste', session, h.cells.view!, rev, [{ row: 0, column: 0, text: '1' }])), 'refused:read-only');
  h.element.readonly = false;
  assert.equal(reason(() => priv.applyBatch('paste', session, h.cells.view!, rev, tooManyTexts)), 'refused:resource-limit');
  const badFormula = session.interpretInput({ sheet: 0, row: 0, column: 0 }, '=SUM(');
  assert.ok(!badFormula.ok);
  assert.equal(reason(() => priv.applyBatch('paste', session, h.cells.view!, rev, [{ row: 0, column: 0, text: '=SUM(' }])), `refused:${badFormula.code}`);

  // clearPositions with > XLSX_LIMITS.edits refuses resource-limit.
  assert.equal(reason(() => priv.clearPositions('clear', session, h.cells.view!, rev, Array.from({ length: 200 }, (_, i) => i), Array.from({ length: 51 }, (_, i) => i))), 'refused:resource-limit');
  assert.deepEqual([h.edited, session.snapshot().revision], [[], rev], 'no refused step changes a cell');

  // buildCopyData on hidden formula cell pushes undefined into valueRow.
  h.cells.showSheet(1, false);
  const hiddenCopy = priv.buildCopyData(h.cells.view!, [0], [1]);
  assert.deepEqual(hiddenCopy.values, [[undefined]]);
  h.cells.showSheet(0, false);

  // pasteEntries: the area can end past the end of the view, which stays as it is, a paste past the last possible row is refused as a whole, and so is one over XLSX_LIMITS.edits.
  const rowCount = h.cells.view!.rows.length;
  h.cells.active = { row: rowCount - 1, column: 0 };
  assert.deepEqual(priv.pasteEntries(h.cells.view!, [['a'], ['b'], ['c']]), ['a', 'b', 'c'].map((text, index) => ({ row: rowCount - 1 + index, column: 0, text })));
  assert.equal(h.cells.view!.rows.length, rowCount);
  h.cells.view!.growTo({ row: XLSX_LIMITS.rows - 1, column: 0 });
  h.cells.active = { row: XLSX_LIMITS.rows - 1, column: 0 };
  assert.equal(priv.pasteEntries(h.cells.view!, [['a'], ['b']]), 'invalid-option');
  h.cells.active = { row: 0, column: 0 };
  const hugeMatrix = Array.from({ length: 400 }, () => Array.from({ length: 26 }, () => '1'));
  assert.equal(priv.pasteEntries(h.cells.view!, hugeMatrix), 'resource-limit');

  // ownsClipboard: defaultPrevented / editingCell, active text selection on copy.
  const preventedCopy = clipboardEvent('copy', {}, [h.grid]);
  preventedCopy.preventDefault();
  assert.equal(priv.ownsClipboard(preventedCopy), false);
  h.setGridEditing(true);
  assert.equal(priv.ownsClipboard(clipboardEvent('copy', {}, [h.grid])), false);
  h.setGridEditing(false);
  const origGetSel = h.element.ownerDocument.getSelection;
  h.element.ownerDocument.getSelection = (() => ({ toString: () => 'selected' })) as unknown as typeof origGetSel;
  assert.equal(priv.ownsClipboard(clipboardEvent('copy', {}, [h.grid])), false);
  h.element.ownerDocument.getSelection = origGetSel;

  // onClipboardEvent without clipboard data leaves the event to the browser.
  let takenOver = 0;
  priv.onClipboardEvent({ type: 'copy', defaultPrevented: false, preventDefault() { takenOver++; }, composedPath: () => [h.grid], clipboardData: null } as unknown as ClipboardEvent);
  assert.deepEqual([takenOver, priv.clipboard], [0, null]);

  // onClipboardEvent: single-cell internal paste, plain text paste, and HTML paste
  // onto an oversized range (> XLSX_LIMITS.edits) refuse resource-limit.
  priv.clipboard = { tsv: '1', values: [[1]], texts: [['1']], rows: [0], columns: [0], cut: false };
  priv.range = { sheet: 0, startRow: 0, startColumn: 0, endRow: 499, endColumn: 25 };
  for (const text of ['1', '9']) assert.equal(reason(() => priv.onClipboardEvent(clipboardEvent('paste', { 'text/plain': text }, [h.grid]))), 'refused:resource-limit');
  const oneCellHtml = clipboardEvent('paste', { 'text/plain': '', 'text/html': 'ONE_CELL' }, [h.grid]);
  const origParser = h.element.ownerDocument.defaultView!.DOMParser;
  (h.element.ownerDocument.defaultView as unknown as { DOMParser: unknown }).DOMParser = class {
    parseFromString() {
      const td = { localName: 'td', textContent: '1', querySelectorAll: () => [] };
      const tr = { closest: () => table, children: [td] };
      const table = { querySelectorAll: () => [tr] };
      return { querySelector: () => table };
    }
  };
  assert.equal(reason(() => priv.onClipboardEvent(oneCellHtml)), 'refused:resource-limit');
  (h.element.ownerDocument.defaultView as unknown as { DOMParser: unknown }).DOMParser = origParser;

  // onGridActivate: Ctrl+C on oversized range refuses resource-limit;
  // Ctrl+X and Delete on readOnly refuse read-only;
  // Ctrl+C, Delete, and plain key on row header (column < 0) without range are left alone;
  // typing on readOnly editor while session itself is editable refuses read-only.
  const targetAt = (r: number, colIndex: number) => ({
    getAttribute: (name: string) => (name === 'role' ? 'gridcell' : name === 'aria-colindex' ? String(colIndex) : null),
    closest: (sel: string) => (sel === '[role="row"]' ? { getAttribute: (n: string) => (n === 'aria-rowindex' ? String(r + 2) : null) } : null),
  });
  let keysTaken = 0;
  const mkKey = (key: string, mods: Partial<KeyboardEvent> = {}, target = targetAt(0, 2)) => ({
    type: 'keydown', key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
    isComposing: false, keyCode: 0, defaultPrevented: false,
    preventDefault() { keysTaken++; }, stopPropagation() {}, composedPath: () => [target, h.grid], ...mods,
  }) as unknown as KeyboardEvent;

  assert.equal(reason(() => priv.onGridActivate(mkKey('c', { ctrlKey: true }))), 'refused:resource-limit');
  priv.range = null;
  // Row header has aria-colindex="1" -> column === -1.
  keysTaken = 0;
  assert.equal(reason(() => {
    priv.onGridActivate(mkKey('c', { ctrlKey: true }, targetAt(0, 1)));
    priv.onGridActivate(mkKey('Delete', {}, targetAt(0, 1)));
    priv.onGridActivate(mkKey('a', {}, targetAt(0, 1)));
  }), null);
  assert.equal(keysTaken, 0);
  h.element.readonly = true;
  assert.equal(reason(() => priv.onGridActivate(mkKey('x', { ctrlKey: true }))), 'refused:read-only');
  assert.equal(reason(() => priv.onGridActivate(mkKey('Delete'))), 'refused:read-only');
  // A cell that is not editable for no stated reason is read-only.
  const origEditable = h.cells.view!.editable.bind(h.cells.view!);
  h.cells.view!.editable = () => false;
  assert.equal(reason(() => priv.onGridActivate(mkKey('a'))), 'refused:read-only');
  h.cells.view!.editable = origEditable;
  h.element.readonly = false;

  // A selection without visible cells copies nothing.
  await flush();
  h.announced.length = 0;
  const held = priv.clipboard, emptyCopy = clipboardEvent('copy', {}, [h.grid]);
  const origSelected = h.cells.view!.selectedPositions.bind(h.cells.view!);
  h.cells.view!.selectedPositions = () => ({ rows: [], columns: [] });
  priv.onClipboardEvent(emptyCopy);
  priv.onGridActivate(mkKey('c', { ctrlKey: true }));
  h.cells.view!.selectedPositions = origSelected;
  await flush();
  assert.deepEqual([emptyCopy.defaultPrevented, emptyCopy.store.size, priv.clipboard === held, h.announced], [false, 0, true, []]);

  // selectRange: settle() disconnects element or view has negative endRow position.
  h.grid.stopEditing = () => { h.element.isConnected = false; return true; };
  h.setGridEditing(true);
  assert.deepEqual(h.cells.selectRange({ sheet: 0, startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 }), { ok: false, code: 'not-ready' });
  h.element.isConnected = true;
  h.setGridEditing(false);
  h.grid.stopEditing = () => true;

  const origRowPos = h.cells.view!.rowPosition.bind(h.cells.view!);
  h.cells.view!.rowPosition = r => (r === 1 ? -1 : origRowPos(r));
  assert.deepEqual(h.cells.selectRange({ sheet: 0, startRow: 0, startColumn: 0, endRow: 1, endColumn: 0 }), { ok: false, code: 'invalid-option' });
  h.cells.view!.rowPosition = origRowPos;

  // commitChanges returns false when element disconnects during session.setCells.
  const origSetCells = session.setCells.bind(session);
  session.setCells = (...args) => { h.element.isConnected = false; return origSetCells(...args); };
  assert.equal(priv.propose('editor', [{ row: 0, column: 0, text: '77' }]), false);
  h.element.isConnected = true;
  session.setCells = origSetCells;

  // The address of the active cell is told only while the element is connected.
  const origSetTimeout = h.element.ownerDocument.defaultView!.setTimeout;
  const queuedAnnounces: (() => void)[] = [];
  (h.element.ownerDocument.defaultView as unknown as { setTimeout: (fn: () => void) => number }).setTimeout = fn => { queuedAnnounces.push(fn); return 1; };
  priv.onGridFocus({ isTrusted: true, composedPath: () => [targetAt(1, 2)] } as unknown as FocusEvent);
  assert.equal(queuedAnnounces.length, 1);
  h.announced.length = 0;
  h.element.isConnected = false;
  queuedAnnounces[0]!();
  assert.deepEqual(h.announced, []);
  h.element.isConnected = true;
  queuedAnnounces[0]!();
  assert.match(h.announced.map(({ message }) => message).join('|'), /A2/u);
  (h.element.ownerDocument.defaultView as unknown as { setTimeout: typeof origSetTimeout }).setTimeout = origSetTimeout;

  // Null/destroyed session guards: propose, selectRange, onClipboardEvent, onGridActivate Ctrl+C & Delete.
  const destroyed = await openSession(bytes);
  const hDead = makeCellsHarness(destroyed);
  const privDead = hDead.cells as unknown as typeof priv;
  // Destroy session inside settle() during selectRange .
  hDead.setGridEditing(true);
  hDead.grid.stopEditing = () => { destroyed.destroy(); return true; };
  assert.deepEqual(hDead.cells.selectRange({ sheet: 0, startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 }), { ok: false, code: 'invalid-option' });
  hDead.setGridEditing(false);
  assert.deepEqual(hDead.cells.selectRange({ sheet: 0, startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 }), { ok: false, code: 'not-ready' });
  assert.equal(privDead.propose('editor', [{ row: 0, column: 0, text: '1' }]), false);
  const onDead = (event: KeyboardEvent) => { privDead.onGridActivate(Object.assign(event, { composedPath: () => [targetAt(0, 2), hDead.grid] })); };
  assert.equal(reasonOf(hDead.cells, () => { onDead(mkKey('Delete')); }), 'refused:not-ready');
  const deadCopy = clipboardEvent('copy', {}, [hDead.grid]);
  Object.defineProperty(hDead.host, 'session', { value: null });
  keysTaken = 0;
  assert.equal(reasonOf(hDead.cells, () => {
    privDead.onClipboardEvent(deadCopy);
    for (const event of [mkKey('c', { ctrlKey: true }), mkKey('Delete')]) onDead(event);
  }), null);
  assert.deepEqual([deadCopy.defaultPrevented, deadCopy.store.size, keysTaken], [false, 0, 0]);

  session.destroy();
});

test('pasting a copied blank cell over a value clears it even with only plain text', async () => {
  const session = await openSession(workbook({ sheets: [row(1, number('B1', 42))] })), h = makeCellsHarness(session);
  const target = { sheet: 0, startRow: 0, startColumn: 1, endRow: 0, endColumn: 1 };
  h.cells.selectRange({ ...target, startColumn: 0, endColumn: 0 });
  const copied = clipboardEvent('copy', {}, [h.grid]);
  h.cells.onClipboardEvent(copied);
  h.cells.selectRange(target);
  h.cells.onClipboardEvent(clipboardEvent('paste', { 'text/plain': copied.store.get('text/plain')! }, [h.grid]));
  const read = session.readCells(target);
  assert.ok(read.ok);
  assert.equal(read.value.cells[0]?.value ?? null, null);
  session.destroy();
});

test('the references of a copied formula follow it, and those of a cut formula stay', async () => {
  const session = await openSession(workbook({ sheets: [row(2, formula('C2', 'A1+$B$1', 3) + formula('D2', 'C2*2', 6))] })), h = makeCellsHarness(session);
  const { onClipboardEvent } = h.cells as unknown as { onClipboardEvent(event: ClipboardEvent): void };
  const at = (startRow: number, startColumn: number, endRow = startRow, endColumn = startColumn) => ({ sheet: 0, startRow, startColumn, endRow, endColumn });
  const move = (type: 'copy' | 'cut', from: ReturnType<typeof at>, to: ReturnType<typeof at>) => {
    h.cells.selectRange(from);
    const taken = clipboardEvent(type, {}, [h.grid]);
    onClipboardEvent(taken);
    h.cells.selectRange(to);
    onClipboardEvent(clipboardEvent('paste', { 'text/plain': taken.store.get('text/plain')! }, [h.grid]));
    const read = session.readCells(to);
    assert.ok(read.ok);
    return read.value.cells.map(({ value }) => value && typeof value === 'object' && 'formula' in value ? value.formula : value);
  };
  assert.deepEqual(move('copy', at(1, 2), at(2, 2, 4, 2)), ['A2+$B$1', 'A3+$B$1', 'A4+$B$1']);
  assert.deepEqual(move('copy', at(1, 2, 1, 3), at(6, 4, 6, 5)), ['C6+$B$1', 'E7*2']);
  assert.deepEqual(move('copy', at(6, 5), at(7, 5)), ['E8*2']);
  h.cells.editError = null;
  // No cell is above A1, so only the second formula can be pasted.
  assert.deepEqual(move('copy', at(1, 2, 1, 3), at(0, 2, 0, 3)), ['C1*2']);
  assert.equal(h.cells.editError, 'refused:invalid-option');
  assert.deepEqual(move('cut', at(1, 2), at(9, 2)), ['A1+$B$1']);
});

test('a copied formula follows its cell after changed line ends and after a copy that failed', async () => {
  const session = await openSession(workbook({ sheets: [row(1, formula('C1', 'A1', 1)) + row(2, formula('C2', 'A2', 2))] })), h = makeCellsHarness(session);
  const { onClipboardEvent, onGridActivate } = h.cells as unknown as { onClipboardEvent(event: ClipboardEvent): void; onGridActivate(event: KeyboardEvent): void };
  const select = (startRow: number, endRow = startRow) => { h.cells.selectRange({ sheet: 0, startRow, startColumn: 2, endRow, endColumn: 2 }); };
  const paste = (at: number, text: string, endRow = at) => {
    select(at);
    onClipboardEvent(clipboardEvent('paste', { 'text/plain': text }, [h.grid]));
    const read = session.readCells({ sheet: 0, startRow: at, startColumn: 2, endRow, endColumn: 2 });
    assert.ok(read.ok);
    return read.value.cells.map(({ value }) => value);
  };
  select(0, 1);
  const taken = clipboardEvent('copy', {}, [h.grid]);
  onClipboardEvent(taken);
  assert.deepEqual(paste(2, taken.store.get('text/plain')!.replaceAll('\r\n', '\n'), 3), [{ formula: 'A3' }, { formula: 'A4' }]);

  assert.ok(session.setCells([{ sheet: 0, row: 1, column: 2, value: { formula: 'A1' } }]).ok);
  const cell = {
    getAttribute: (name: string) => (name === 'role' ? 'gridcell' : name === 'aria-colindex' ? '4' : null),
    closest: () => ({ getAttribute: () => '2' }),
  };
  const copy = async (from: number, ok: boolean) => {
    select(from);
    h.setClipboardOk(ok);
    onGridActivate({ type: 'keydown', key: 'c', ctrlKey: true, preventDefault() {}, stopPropagation() {}, composedPath: () => [cell, h.grid] } as unknown as KeyboardEvent);
    await new Promise(resolve => { setTimeout(resolve, 0); });
  };
  await copy(0, true);
  await copy(1, false);
  assert.deepEqual(paste(3, '=A1'), [{ formula: 'A4' }]);
});

test('the view grows past hidden rows and columns, and only within the limits', async () => {
  const session = await openSession(workbook({ sheets: [{
    before: '<cols><col min="27" max="28" width="9" hidden="1"/></cols>', rows: row(1, number('A1', 1)) + '<row r="101" hidden="1"/>',
  }] }), { maxRows: 104, maxColumns: 30 });
  const sheets = session.sheets();
  assert.ok(sheets.ok);
  const sheet = sheets.value[0]!, view = new SheetView(session, sheet, { ...XLSX_LIMITS, rows: 104, columns: 30 }, { rowLabel: () => 'Row', refusal: String, rem: () => 16 }, true);
  assert.deepEqual([view.rows.length, view.columns.length], [100, 27], 'the smallest grid, with the column of row numbers');
  assert.deepEqual(view.visibleFrom(99, 25, 2, 2), { rows: [99, 101], columns: [25, 28] }, 'hidden rows and columns are left out');
  assert.deepEqual([view.visibleFrom(99, 0, 5, 1), view.visibleFrom(0, 25, 1, 4)], [null, null], 'past the limits of the session');
  const [first] = view.rows, [, column] = view.columns;
  view.growTo({ row: 101, column: 28 });
  assert.deepEqual([view.rows[0] === first, view.columns[1] === column], [true, true]);
  assert.deepEqual([view.rows.length, view.columns.length], [101, 28]);
});

test('a sheet offers the same cells for a selection as after a rebuild', async () => {
  const session = await openSession(workbook({ sheets: [row(1, number('A1', 1))] })), h = makeCellsHarness(session);
  const at = (rowIndex: number, column: number) => h.cells.selectRange({ sheet: 0, startRow: rowIndex, startColumn: column, endRow: rowIndex, endColumn: column }).ok;
  assert.equal(at(0, 26), false);
  assert.ok(session.setCells([{ sheet: 0, row: 0, column: 22, value: 1 }]).ok);
  assert.deepEqual([at(0, 26), h.cells.active], [true, { row: 0, column: 26 }]);
  // The cell stays selectable while the grid shows it.
  assert.ok(session.undo().ok);
  assert.deepEqual([at(0, 0), at(0, 26), at(0, 27)], [true, true, false]);
});

test('a value of readonly set while the application answers a request applies to that request', async () => {
  const session = await openSession(workbook({ sheets: [row(1, number('A1', 1))] }));
  const h = makeCellsHarness(session, { requestEdit: () => { h.element.readonly = true; return true; } });
  const { propose } = h.cells as unknown as { propose(source: string, texts: readonly { row: number; column: number; text: string }[]): boolean };
  assert.equal(propose.call(h.cells, 'editor', [{ row: 0, column: 0, text: '8' }]), false);
  assert.equal(h.cells.editError, 'refused:read-only');
  assert.deepEqual([session.snapshot().dirty, h.edited], [false, []]);
});

test('a copy refused late reaches the clipboard only while its workbook, sheet and document are shown and no newer copy was made', async () => {
  const changes: Record<string, (h: ReturnType<typeof makeCellsHarness>, press: () => void) => void> = {
    nothing: () => undefined,
    'a resize': h => {
      const { view } = h.cells;
      h.cells.fit(50);
      h.cells.syncView();
      assert.notEqual(h.cells.view, view, 'the frozen columns no longer fit, so the view is built anew');
    },
    'another sheet': h => { h.element.activeSheet = 1; h.cells.syncView(); },
    close: h => h.cells.reset(),
    removal: h => { h.element.isConnected = false; },
    'another document': h => { Object.assign(h.element, { ownerDocument: {} }); },
    'a newer copy': (_h, press) => press(),
  };
  for (const key of ['c', 'x']) for (const [name, change] of Object.entries(changes)) {
    const session = await openSession(workbook({ sheets: [
      { name: 'One', before: '<sheetViews><sheetView workbookViewId="0"><pane xSplit="2" state="frozen"/></sheetView></sheetViews>', rows: row(1, number('A1', 1)) },
      { name: 'Two', rows: row(1, number('A1', 1)) },
    ] })), h = makeCellsHarness(session);
    const refusals: (() => void)[] = [];
    let fallbacks = 0;
    Object.assign(h.element.ownerDocument.defaultView!.navigator.clipboard, {
      writeText: () => new Promise<void>((_resolve, reject) => { refusals.push(() => reject(new Error('denied'))); }),
    });
    Object.assign(h.element.ownerDocument, {
      activeElement: null, body: { append() {} },
      createElement: () => ({ style: {}, select() {}, remove() {} }),
      execCommand: () => { fallbacks++; return true; },
    });
    const cell = { getAttribute: (attribute: string) => ({ role: 'gridcell', 'aria-colindex': '2' })[attribute] ?? null, closest: () => ({ getAttribute: () => '2' }) };
    const { onGridActivate } = h.cells as unknown as { onGridActivate(event: KeyboardEvent): void };
    const press = () => { onGridActivate({ type: 'keydown', key, ctrlKey: true, preventDefault() {}, stopPropagation() {}, composedPath: () => [cell, h.grid] } as unknown as KeyboardEvent); };
    assert.ok(h.cells.selectRange({ sheet: 0, startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 }).ok);
    press();
    change(h, press);
    h.announced.length = 0;
    refusals[0]!();
    await new Promise(resolve => { setTimeout(resolve, 0); });
    const current = name === 'nothing' || name === 'a resize';
    assert.equal(fallbacks, current ? 1 : 0, `${key}, ${name}`);
    if (key === 'c' || !current) assert.deepEqual(h.announced, current ? [{ message: 'copied', urgent: false }] : [], `${key}, ${name}`);
    assert.equal(session.snapshot().dirty, current && key === 'x', `${key}, ${name}`);
  }
});

test('a cut or a paste that the application refuses changes neither how the cells paste nor the size of the grid', async () => {
  for (const cutKey of [false, true]) {
    const session = await openSession(workbook({ sheets: [row(1, formula('A1', 'B1+1', 1))] }));
    const h = makeCellsHarness(session, { requestEdit: ({ source }) => source !== 'cut' });
    const { onClipboardEvent, onGridActivate } = h.cells as unknown as { onClipboardEvent(event: ClipboardEvent): void; onGridActivate(event: KeyboardEvent): void };
    const at = (rowIndex: number) => ({ sheet: 0, startRow: rowIndex, startColumn: 0, endRow: rowIndex, endColumn: 0 });
    const cell = { getAttribute: (name: string) => ({ role: 'gridcell', 'aria-colindex': '2' })[name] ?? null, closest: () => ({ getAttribute: () => '2' }) };
    h.cells.selectRange(at(0));
    if (cutKey) onGridActivate({ type: 'keydown', key: 'x', ctrlKey: true, preventDefault() {}, stopPropagation() {}, composedPath: () => [cell, h.grid] } as unknown as KeyboardEvent);
    else onClipboardEvent(clipboardEvent('cut', {}, [h.grid]));
    await flush();
    h.cells.selectRange(at(1));
    onClipboardEvent(clipboardEvent('paste', { 'text/plain': '=B1+1' }, [h.grid]));
    const read = session.readCells({ ...at(0), endRow: 1 });
    assert.ok(read.ok);
    assert.deepEqual(read.value.cells.map(({ value }) => value), [{ formula: 'B1+1' }, { formula: 'B2+1' }], `cut by ${cutKey ? 'key' : 'event'}`);
  }

  let accept = false;
  const session = await openSession(workbook({ sheets: [row(1, number('A1', 1))] })), h = makeCellsHarness(session, { requestEdit: () => accept });
  const { onClipboardEvent } = h.cells as unknown as { onClipboardEvent(event: ClipboardEvent): void };
  const size = () => { const { rows, columns } = h.cells.view!; return [rows.length, columns.length]; };
  const before = size(), last = h.cells.view!.end;
  for (accept of [false, true]) {
    h.cells.selectRange({ sheet: 0, startRow: last.row, startColumn: last.column, endRow: last.row, endColumn: last.column });
    onClipboardEvent(clipboardEvent('paste', { 'text/plain': '1\t2\n3\t4' }, [h.grid]));
    h.cells.syncView();
    assert.equal(h.cells.view!.shows(last.row + 1, last.column + 1), accept);
    if (!accept) assert.deepEqual(size(), before);
  }
});

test('showing another sheet reports its selection once', async () => {
  const session = await openSession(workbook({ sheets: [row(1, number('A1', 1)), row(1, number('A1', 2))] })), h = makeCellsHarness(session);
  const reported: string[] = [];
  Object.assign(h.host, {
    sheetChanged: ({ sheet }: { sheet: number }) => { reported.push(`sheet ${sheet}`); },
    selectionChanged: ({ sheet, range }: { sheet: number; range: { endRow: number } }) => { reported.push(`selection ${sheet}:${range.endRow}`); },
  });
  h.cells.selectRange({ sheet: 0, startRow: 0, startColumn: 0, endRow: 2, endColumn: 2 });
  h.cells.showSheet(1, false);
  h.cells.showSheet(1, false);
  h.cells.showSheet(0, true);
  await flush();
  assert.deepEqual(reported, ['sheet 1', 'selection 1:0', 'sheet 0', 'selection 0:0']);
});
