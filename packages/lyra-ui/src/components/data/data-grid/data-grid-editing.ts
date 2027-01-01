import type { TemplateResult } from 'lit';
import type { LyraCsvDecimal } from '../../../internal/csv.js';
import type { DisplayItem, DataDisplayRow, RowKeySource } from './data-grid-support.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
// Only this chunk uses these two; importing them here keeps them out of the read-only grid.
import { formatUngroupedNumber, parseLocaleNumber } from '../../../internal/number-input-locale.js';
import { statePart } from '../../../internal/state-part.js';
import { nextId } from '../../../internal/a11y.js';
import { armClickSuppression, consumeSuppressedClick, releasePointer, trySetPointerCapture } from '../../../internal/pointer-capture.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import {
  isDateValue,
  readPastedCells,
  serializeHtmlTable,
  serializeTsv,
  setPathValue,
  shallowCopy,
} from './data-grid-clipboard.js';
import { editingStyles } from './data-grid-editing.styles.js';
import type { DataGridEditingKit } from './data-grid-editing-kit.js';
import type {
  DataGridCellAddress,
  DataGridCellChange,
  DataGridCellEditDetail,
  DataGridCellEditInvalidDetail,
  DataGridCellEditRequestDetail,
  DataGridCellRange,
  DataGridColumn,
  DataGridCommittedCellChange,
  DataGridEditorOption,
  DataGridEditorType,
  DataGridEditSource,
  DataGridKey,
  DataGridRejectedCellValue,
} from './data-grid-types.js';

/** Marks editor or pasted text that its column's editor type cannot convert. */
const INVALID_CELL_VALUE: unique symbol = Symbol('invalid cell value');

const CANONICAL_EXPONENT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)[eE][+-]?\d+$/;
const COMMA_EXPONENT = /^[+-]?(?:\d+(?:,\d*)?|,\d+)[eE][+-]?\d+$/;

function parseExponentNumber(text: string, decimal: LyraCsvDecimal | undefined): number | undefined {
  let normalized: string | undefined;
  if (CANONICAL_EXPONENT.test(text)) normalized = text;
  else if (decimal === ',' && COMMA_EXPONENT.test(text)) normalized = text.replace(',', '.');
  if (normalized === undefined) return undefined;
  const value = Number(normalized);
  return Number.isFinite(value) ? (value === 0 ? 0 : value) : undefined;
}

/** Distance from the body edge, in CSS pixels, inside which a cell drag scrolls the body. */
const DRAG_SCROLL_EDGE = 24;
/** Largest scroll step, in CSS pixels per frame, of a cell drag held past the body edge. */
const DRAG_SCROLL_STEP = 24;
/** A select editor keeps at most this many options. */
const EDITOR_OPTION_LIMIT = 10_000;

interface CellTarget<Row> {
  readonly item: DataDisplayRow<Row>;
  readonly id: string;
  readonly column: DataGridColumn<Row>;
}

interface Rectangle {
  readonly top: number;
  readonly bottom: number;
  readonly start: number;
  readonly end: number;
}


interface Proposal<Row> {
  readonly rowKey: DataGridKey;
  readonly columnId: string;
  readonly value: unknown;
  /** Replay only: the stored value required to apply this step, and the argument for the opposite step. */
  readonly history?: { readonly expected: unknown; readonly reverse: unknown; readonly keySource: RowKeySource<Row> };
}

type HistoryBatch<Row> = readonly Proposal<Row>[];

/** The typed value of the option chosen in a select editor; its text can stand for several options. */
interface EditorChoice {
  readonly value: DataGridEditorOption['value'];
}

function sameChoice(left: EditorChoice | undefined, right: EditorChoice | undefined): boolean {
  return left === right || (left !== undefined && right !== undefined && Object.is(left.value, right.value));
}

/** What a data cell renders while editing or cell selection is on. */
export interface DataGridEditingCellState {
  readonly part: string;
  readonly selected: 'true' | 'false' | undefined;
  readonly readonly: boolean;
  /** The inline editor, rendered in place of the cell value, when this cell is being edited. */
  readonly editor: TemplateResult | undefined;
}

/** The public grid members the controller reads directly. */
export interface DataGridEditingHost<Row> extends HTMLElement {
  readonly data: readonly Row[];
  readonly columns: readonly DataGridColumn<Row>[];
  readonly rowKey: RowKeySource<Row>;
  readonly editable: boolean;
  readonly cellSelection: boolean;
  readonly loading: boolean;
  readonly error: boolean;
  readonly undoLimit: number;
  readonly cellRange: DataGridCellRange | null;
  readonly selectionMode: 'none' | 'single' | 'multiple';
  readonly selectedRows: readonly Row[];
  readonly spellcheck: boolean;
  readonly autocapitalize: string;
  readonly autoCorrect: string;
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly updateComplete: Promise<boolean>;
}

/**
 * The grid's private members the controller drives. The literal `emit()` calls stay in the grid so
 * its event map types and the event-contract gate see every event this controller causes.
 */
export interface DataGridEditingAccess<Row> {
  readonly requestRender: () => void;
  /** The caller's whole `data` source, including rows beyond the `maxRows` admission. */
  readonly sourceRows: () => readonly Row[];
  readonly setData: (rows: readonly Row[]) => void;
  readonly rowIdentity: (row: Row) => DataGridKey | undefined;
  readonly rowForKey: (key: DataGridKey, rowKey: RowKeySource<Row>) => Row | undefined;
  /** Returns the root row (or `null` if absent) in flat grids, or `undefined` when tree rows need root filtering. */
  readonly flatRootRow?: (key: DataGridKey) => Row | null | undefined;
  readonly transferRowIdentity: (previous: Row, next: Row) => void;
  readonly displayItemAt: (position: number) => DisplayItem<Row> | undefined;
  /** Where the row a rendered body cell shows is displayed now, or -1 once it is gone. */
  readonly displayPositionOf: (cell: HTMLElement) => number;
  readonly displayCount: () => number;
  /** Changes identity whenever the displayed rows or their order change. */
  readonly displayVersion: () => object;
  readonly displayRowPosition: (key: DataGridKey) => number;
  readonly visibleColumns: () => ReadonlyArray<{ readonly column: DataGridColumn<Row>; readonly id: string }>;
  readonly column: (id: string) => DataGridColumn<Row> | undefined;
  readonly columnLabel: (column: DataGridColumn<Row>, id: string) => string;
  readonly focusedRow: () => number;
  readonly focusedColumn: () => number;
  readonly setFocusedCell: (row: number, column: number) => void;
  readonly focusCell: (row: number, column: number) => void;
  readonly bodyElement: () => HTMLElement | undefined;
  readonly hasTextSelection: () => boolean;
  /** Writes text to the clipboard and reports it; resolves whether the write succeeded. */
  readonly copyText: (text: string) => Promise<boolean>;
  readonly announce: (text: string) => void;
  /** Shows and announces that a paste was refused because it exceeds `limit`; `undefined` removes the notice. */
  readonly setPasteLimit: (limit: number | undefined) => void;
  readonly isMounting: () => boolean;
  readonly invalidMessage: () => string;
  readonly emptyChoiceLabel: () => string;
  readonly locale: () => string;
  readonly direction: () => 'ltr' | 'rtl';
  readonly setUserCellRange: (range: DataGridCellRange | null) => void;
  readonly emitEditRequest: (detail: Readonly<DataGridCellEditRequestDetail<Row>>, init: { cancelable: true }) => CustomEvent;
  readonly emitEdit: (detail: Readonly<DataGridCellEditDetail<Row>>) => void;
  readonly emitEditInvalid: (detail: Readonly<DataGridCellEditInvalidDetail>) => void;
  readonly emitCopy: (text: string) => void;
}

interface DragSession {
  readonly pointerId: number;
  readonly anchor: DataGridCellAddress;
  /** The document the drag started in, so listeners leave it even after a mid-drag adoption. */
  readonly ownerDocument: Document;
  /** Whether the pointer has left the pressed cell, which is when the drag captures and selects. */
  moved: boolean;
  clientX: number;
  clientY: number;
  /** The pending scroll frame and the window that scheduled it. */
  frame?: { readonly view: Window; readonly id: number };
}

/** Clipboard commands, also heard on the document for a focused non-editable cell. */
const CLIPBOARD_EVENTS = ['copy', 'cut', 'paste'] as const;

/** Body events the controller listens to itself. */
const BODY_EVENTS = [
  'click', 'dblclick', 'mousedown', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel',
  'lostpointercapture', 'copy', 'cut', 'paste',
] as const;

/**
 * Inline editing, cell ranges, the spreadsheet clipboard codec and undo history of `<lr-data-grid>`.
 * The grid imports this module only once `editable` or `cell-selection` is set, so a read-only grid
 * never loads it. Helpers the grid already loaded arrive through `kit` rather than imports, so this
 * chunk shares no module with the grid's own graph.
 */
export class DataGridEditingController<Row> {
  private readonly host: DataGridEditingHost<Row>;
  private readonly access: DataGridEditingAccess<Row>;
  private readonly kit: DataGridEditingKit;
  private body?: HTMLElement;

  constructor(host: DataGridEditingHost<Row>, access: DataGridEditingAccess<Row>, kit: DataGridEditingKit) {
    this.host = host;
    this.access = access;
    this.kit = kit;
  }

  private get active(): boolean {
    return this.host.editable || this.host.cellSelection;
  }

  /** Adopts the editing stylesheet into the grid's shadow root (again after a document move). */
  adoptEditingStyles(): void {
    const root = this.host.renderRoot;
    if ('adoptedStyleSheets' in root) adoptStyles(root as ShadowRoot, editingStyles(this.kit).cssText);
  }

  private onBody = (event: Event): void => {
    if (this.active) this.onBodyEvent(event);
  };

  private clipboardDocument?: Document;

  /** Engines target a clipboard command on a focused, non-editable element at the document body or
   *  the shadow host, so the grid also listens on its document and claims commands while its data
   *  cell has focus. */
  private onDocumentClipboard = (event: Event): void => {
    // The body listener handles commands dispatched inside it; WebKit targets the host itself.
    if (this.active && !(this.body && event.composedPath().includes(this.body))) this.onBodyEvent(event);
  };

  /** Called after each grid update: attaches to the current body and repairs editor focus. */
  hostUpdated(): void {
    const body = this.access.bodyElement();
    if (body !== this.body) {
      for (const type of BODY_EVENTS) this.body?.removeEventListener(type, this.onBody);
      this.body = body;
      for (const type of BODY_EVENTS) body?.addEventListener(type, this.onBody);
      this.adoptEditingStyles();
    }
    const ownerDocument = this.host.isConnected ? this.host.ownerDocument : undefined;
    if (ownerDocument !== this.clipboardDocument) this.listenToDocument(ownerDocument);
    this.repairEditorFocus();
  }

  private listenToDocument(ownerDocument: Document | undefined): void {
    for (const type of CLIPBOARD_EVENTS) {
      this.clipboardDocument?.removeEventListener(type, this.onDocumentClipboard, true);
      ownerDocument?.addEventListener(type, this.onDocumentClipboard, true);
    }
    this.clipboardDocument = ownerDocument;
  }

  // ---- Eligibility and conversion -------------------------------------------------------------

  private rowsCache?: { readonly data: readonly Row[]; readonly rowKey: unknown; readonly rows: ReadonlyMap<DataGridKey, Row> };

  /** Root rows by typed identity; only these rows are editable (nested tree rows stay read-only). */
  private get editableRows(): ReadonlyMap<DataGridKey, Row> {
    const { data, rowKey } = this.host;
    if (this.rowsCache?.data === data && this.rowsCache.rowKey === rowKey) return this.rowsCache.rows;
    const rows = new Map<DataGridKey, Row>();
    for (const row of data) {
      const key = this.access.rowIdentity(row);
      if (key !== undefined && !rows.has(key)) rows.set(key, row);
    }
    this.rowsCache = { data, rowKey, rows };
    return rows;
  }

  private editorType(column: DataGridColumn<Row>): DataGridEditorType {
    const editor = column.editor;
    return editor === 'number' || editor === 'date' || editor === 'select' || editor === 'checkbox' ? editor : 'text';
  }

  private optionsCache = new WeakMap<object, {
    options: readonly DataGridEditorOption[];
    /** The option whose value is empty text; without one the editor offers "No value" (`null`). */
    empty: DataGridEditorOption | undefined;
    byText: ReadonlyMap<string, DataGridEditorOption>;
  }>();

  /** The well-formed `{ value, label }` options of a select column, validated once per column. */
  private editorChoices(column: DataGridColumn<Row>) {
    const cached = this.optionsCache.get(column);
    if (cached) return cached;
    const options: DataGridEditorOption[] = [];
    try {
      const source = column.editorOptions;
      if (Array.isArray(source)) {
        for (const option of source.slice(0, EDITOR_OPTION_LIMIT) as unknown[]) {
          if (option === null || typeof option !== 'object') continue;
          const { value, label } = option as { value?: unknown; label?: unknown };
          const primitive = value === null || typeof value === 'string' || typeof value === 'boolean' ||
            (typeof value === 'number' && Number.isFinite(value));
          if (primitive && typeof label === 'string')
            options.push(Object.freeze({ value: value as DataGridEditorOption['value'], label }));
        }
      }
    } catch {
      // A hostile option list contributes the options read before the failure.
    }
    // Exact values win over labels, and repeated values or labels resolve to their first option.
    const byText = new Map<string, DataGridEditorOption>();
    for (const option of options) {
      const text = this.kit.safeText(option.value);
      if (!byText.has(text)) byText.set(text, option);
    }
    for (const option of options) if (!byText.has(option.label)) byText.set(option.label, option);
    const empty = options.find((option) => this.kit.safeText(option.value) === '');
    const choices = { options: Object.freeze(options), empty, byText };
    this.optionsCache.set(column, choices);
    return choices;
  }

  private rootRowForKey(key: DataGridKey): Row | undefined {
    const flat = this.access.flatRootRow?.(key);
    if (flat !== undefined) return flat ?? undefined;
    return this.editableRows.get(key);
  }

  /** Resolve the original key first-wins. A later duplicate can have the same raw key. */
  private keyNamesRow(row: Row, key: DataGridKey, keySource: RowKeySource<Row>): boolean {
    return keySource === this.host.rowKey || this.access.rowForKey(key, keySource) === row;
  }

  cellEditable(row: Row, key: DataGridKey, column: DataGridColumn<Row>): boolean {
    if (!this.host.editable || this.rootRowForKey(key) !== row) return false;
    if (!column.field && typeof column.valueSetter !== 'function') return false;
    const rule = column.editable;
    if (rule === false) return false;
    if (typeof rule !== 'function') return true;
    try {
      return rule(row) === true;
    } catch {
      return false;
    }
  }

  /** The value as editor text: locale-ungrouped numbers, local `YYYY-MM-DD` dates. */
  private valueToText(column: DataGridColumn<Row>, value: unknown): string {
    const type = this.editorType(column);
    if (type === 'number' && typeof value === 'number' && Number.isFinite(value))
      return formatUngroupedNumber(String(value), this.access.locale());
    if (type === 'date' && isDateValue(value)) {
      if (!Number.isFinite(value.getTime())) return '';
      const pad = (part: number): string => String(part).padStart(2, '0');
      return `${String(value.getFullYear()).padStart(4, '0')}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
    }
    return this.kit.safeText(value);
  }

  /** Converts editor or pasted text to a cell value, or `INVALID_CELL_VALUE`. */
  private textToValue(column: DataGridColumn<Row>, text: string, row: Row, previous: unknown, locale: string, localeDecimal?: LyraCsvDecimal): unknown {
    if (typeof column.parseValue === 'function') {
      try {
        return column.parseValue(text, row);
      } catch {
        return INVALID_CELL_VALUE;
      }
    }
    const trimmed = text.trim();
    switch (this.editorType(column)) {
      case 'number': {
        const parsed = parseLocaleNumber(trimmed, locale);
        if (parsed === '') return null;
        if (parsed === null) {
          const exponent = parseExponentNumber(trimmed, localeDecimal);
          if (exponent !== undefined) return exponent;
          if (localeDecimal) {
            // A copied or typed number may use an ASCII decimal outside the locale's numbering system.
            const value = Number(trimmed.replace(localeDecimal, '.'));
            if (Number.isFinite(value) && this.kit.formatCsvNumber(value, localeDecimal) === trimmed) {
              return value === 0 ? 0 : value;
            }
          }
          return INVALID_CELL_VALUE;
        }
        const number = Number(parsed);
        return Number.isFinite(number) ? (number === 0 ? 0 : number) : INVALID_CELL_VALUE;
      }
      case 'date': {
        if (trimmed === '') return null;
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
        if (!match) return INVALID_CELL_VALUE;
        const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        date.setFullYear(Number(match[1]));
        if (date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[3])) return INVALID_CELL_VALUE;
        return isDateValue(previous) ? date : trimmed;
      }
      case 'checkbox': {
        const folded = trimmed.toLowerCase();
        if (['true', '1', 'yes'].includes(folded)) return true;
        if (['false', '0', 'no', ''].includes(folded)) return false;
        return INVALID_CELL_VALUE;
      }
      case 'select': {
        const { empty, byText } = this.editorChoices(column);
        // An option that merely has no label is not the empty choice.
        if (trimmed === '') return empty ? empty.value : null;
        const match = byText.get(trimmed);
        if (match) return match.value;
        if (localeDecimal === ',') {
          const numeric = byText.get(trimmed.replace(',', '.'))?.value;
          if (typeof numeric === 'number' && this.kit.formatCsvNumber(numeric, localeDecimal) === trimmed) return numeric;
        }
        // The cell's own unlisted value, left as it was, stays unchanged rather than invalid.
        if (previous !== null && previous !== undefined && trimmed === this.kit.safeText(previous).trim()) return previous;
        return INVALID_CELL_VALUE;
      }
      default:
        return text;
    }
  }

  /** The validation message for a value, or `undefined` when it is valid. */
  private validationMessage(column: DataGridColumn<Row>, value: unknown, row: Row): string | undefined {
    if (value === INVALID_CELL_VALUE) return this.access.invalidMessage();
    if (typeof column.validate !== 'function') return undefined;
    let verdict: unknown;
    try {
      verdict = column.validate(value, row);
    } catch {
      return this.access.invalidMessage();
    }
    if (verdict === false) return this.access.invalidMessage();
    return typeof verdict === 'string' && verdict.trim() ? verdict : undefined;
  }

  // ---- Commit pipeline and history -----------------------------------------------------------

  private undoStack: HistoryBatch<Row>[] = [];
  private redoStack: HistoryBatch<Row>[] = [];

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  /**
   * Undo/redo re-proposes a stored batch. A step applies only to cells that still hold the value it
   * left, so a cell an external `data` refresh (or a later edit outside history) changed is skipped
   * rather than overwritten; a step none of whose cells still match is dropped.
   */
  replayHistory(source: 'undo' | 'redo'): boolean {
    const stack = source === 'undo' ? this.undoStack : this.redoStack;
    const batch = stack[stack.length - 1];
    if (!batch || !this.host.editable) return false;
    const { outcome } = this.commitCellValues(batch, source);
    if (outcome === 'empty' && stack[stack.length - 1] === batch) stack.pop();
    return outcome === 'committed';
  }

  /**
   * Proposes raw cell values through `lr-cell-edit-request` and, unless vetoed or superseded,
   * applies each column's setter to a copy of its row, splices the replacements into a copy of the
   * caller's whole `data` source (rows past `maxRows` included), records history and emits
   * `lr-cell-edit`.
   */
  private commitCellValues(
    proposals: readonly Proposal<Row>[],
    source: DataGridEditSource,
    isCurrent = this.captureModel(),
  ): { readonly outcome: 'committed' | 'vetoed' | 'empty'; readonly count: number } {
    const changes: Array<DataGridCellChange<Row> & { column: DataGridColumn<Row>; reverse: unknown }> = [];
    for (const proposal of proposals) {
      const original = this.rootRowForKey(proposal.rowKey);
      const column = this.access.column(proposal.columnId);
      if (original === undefined || !column || !this.cellEditable(original, proposal.rowKey, column)) continue;
      const previousValue = this.kit.columnValue(column, original);
      if (proposal.history && (!Object.is(previousValue, proposal.history.expected) ||
        !this.keyNamesRow(original, proposal.rowKey, proposal.history.keySource))) continue;
      if (Object.is(previousValue, proposal.value)) continue;
      changes.push({ rowKey: proposal.rowKey, columnId: proposal.columnId, columnKey: proposal.columnId, row: original, previousValue, value: proposal.value, column,
        reverse: proposal.history ? proposal.history.reverse : previousValue });
    }
    if (changes.length === 0 || !isCurrent()) return { outcome: 'empty', count: 0 };
    const requested = this.kit.freezeSnapshot(changes.map(({ rowKey: key, columnId, columnKey, row, previousValue, value }) =>
      Object.freeze({ rowKey: key, columnId, columnKey, row, previousValue, value })));
    let committed: readonly DataGridCommittedCellChange<Row>[] = [];
    requestThenCommit({
      requestDetail: Object.freeze({ source, changes: requested }),
      emitRequest: (detail, init: { cancelable: true }) => this.access.emitEditRequest(detail, init),
      commit: () => {
        // A listener that replaced or refreshed the rows, disconnected the grid or turned editing off retired
        // this proposal: it was computed from the earlier state.
        if (!isCurrent()) return;
        // Setters run only after the request is accepted, each on a copy, so a mutating setter
        // cannot change the caller's row before (or despite) a veto.
        const replaced = new Map<Row, Row>();
        const applied: typeof changes = [];
        for (const change of changes) {
          const current = replaced.get(change.row) ?? change.row;
          let next: Row | undefined;
          try {
            if (typeof change.column.valueSetter === 'function') {
              const copy = shallowCopy(current as object) as Row;
              const result = change.column.valueSetter(copy, change.value);
              next = result === undefined ? copy : result;
            } else next = setPathValue(current, change.column.field!, change.value);
          } catch {
            next = undefined;
          }
          if (!isCurrent()) return;
          if (next === null || (typeof next !== 'object' && typeof next !== 'function')) continue;
          replaced.set(change.row, next);
          applied.push(change);
        }
        if (applied.length === 0) return;
        let nextData: Row[];
        try {
          nextData = Array.from(this.access.sourceRows(), (row) => replaced.get(row) ?? row);
        } catch {
          return;
        }
        if (!isCurrent()) return;
        const inverse: Proposal<Row>[] = [];
        const nextChanges = applied.map(({ rowKey, columnId, columnKey, row, previousValue, value, column, reverse }) => {
          const nextRow = replaced.get(row)!;
          if (this.host.undoLimit !== 0) {
            // A setter may normalize its input or update a sibling field. Read from the final row.
            try {
              const expected = this.kit.columnValue(column, nextRow);
              inverse.push({ rowKey, columnId, value: reverse, history: { expected, reverse: value, keySource: this.host.rowKey } });
            } catch {
              // An unreadable value cannot be replayed safely; other cells retain their history.
            }
          }
          return Object.freeze({ rowKey, columnId, columnKey, row, previousValue, value, nextRow });
        });
        if (!isCurrent()) return;
        committed = nextChanges;
        for (const [original, next] of replaced) this.access.transferRowIdentity(original, next);
        this.access.setData(nextData);
        this.recordHistory(inverse, source);
        // `data` is the whole replacement source, rows past `maxRows` included, for the host to persist.
        this.access.emitEdit(Object.freeze({ source, changes: this.kit.freezeSnapshot(committed), data: Object.freeze(nextData) }));
      },
    });
    return { outcome: committed.length > 0 ? 'committed' : 'vetoed', count: committed.length };
  }

  private recordHistory(inverse: HistoryBatch<Row>, source: DataGridEditSource): void {
    const limit = this.kit.finiteInteger(this.host.undoLimit, 100, 0, 1000);
    if (source === 'undo') this.undoStack.pop();
    else if (source === 'redo') this.redoStack.pop();
    else this.redoStack = [];
    if (inverse.length) (source === 'undo' ? this.redoStack : this.undoStack).push(inverse);
    while (this.undoStack.length > limit) this.undoStack.shift();
    while (this.redoStack.length > limit) this.redoStack.shift();
  }

  /** Converts and validates text proposals, reports rejections, and commits the valid rest. */
  private commitCellTexts(
    targets: ReadonlyArray<CellTarget<Row> & { readonly text?: string; readonly value?: unknown }>,
    source: DataGridEditSource,
    isCurrent = this.captureModel(),
  ): { readonly count: number; readonly rejected: readonly DataGridRejectedCellValue[] } {
    const proposals: Proposal<Row>[] = [];
    const rejected: DataGridRejectedCellValue[] = [];
    const locale = this.access.locale();
    const decimal = source === 'paste' || source === 'editor' ? this.kit.localeDecimalMark(locale) : undefined;
    // Parsers, validators and `lr-cell-edit-invalid` listeners can replace the rows or refresh them
    // in place. The values were checked against the rows of now, so they never reach later ones.
    for (const { item, id, column, text, value: given } of targets) {
      if (!isCurrent()) return { count: 0, rejected: [] };
      if (!this.cellEditable(item.row, item.key, column)) continue;
      const previous = this.kit.columnValue(column, item.row);
      const value = text === undefined ? given : this.textToValue(column, text, item.row, previous, locale, decimal);
      const message = this.validationMessage(column, value, item.row);
      if (message !== undefined) {
        rejected.push(Object.freeze({ rowKey: item.key, columnId: id, value: value === INVALID_CELL_VALUE ? text : value, message }));
      } else proposals.push({ rowKey: item.key, columnId: id, value });
    }
    if (!isCurrent()) return { count: 0, rejected: [] };
    if (rejected.length > 0) {
      this.access.emitEditInvalid(Object.freeze({ source, rejected: this.kit.freezeSnapshot(rejected) }));
      if (!this.access.isMounting()) this.access.announce(rejected[0]!.message);
    }
    const count = proposals.length > 0 && isCurrent()
      ? this.commitCellValues(proposals, source, isCurrent).count : 0;
    return { count, rejected };
  }

  // ---- Inline editor ---------------------------------------------------------------------------

  private editing: {
    readonly rowKey: DataGridKey;
    readonly columnId: string;
    readonly draft: string;
    /** The cell's text when the editor opened; a draft that still equals it was never edited. */
    readonly opened: string;
    readonly error: string;
    /** The chosen option of a select editor, and the one shown when it opened. */
    readonly choice?: EditorChoice;
    readonly openedChoice?: EditorChoice;
    /** The `rowKey` the row's key was read with. */
    readonly keySource: RowKeySource<Row>;
  } | null = null;
  /** Whether the editor held focus at the last update, so its removal can hand focus back. */
  private editorHadFocus = false;
  /** The started edit whose editor is still waiting for its first focus. */
  private editorFocusPending?: object;

  private setEditing(next: DataGridEditingController<Row>['editing']): void {
    // Ending an edit while the editor holds focus hands focus back to the cell after the update.
    if (next === null && this.editing && this.editorFocused()) this.editorHadFocus = true;
    this.editing = next;
    this.access.requestRender();
  }

  get editingCell(): DataGridCellAddress | null {
    const editing = this.editing;
    return editing ? Object.freeze({ rowKey: editing.rowKey, columnId: editing.columnId }) : null;
  }

  private columnPosition(id: string): number {
    return this.access.visibleColumns().findIndex((entry) => entry.id === id);
  }

  /** The option a select editor shows for `value`: the same value, else the first with the same text. */
  private choiceFor(column: DataGridColumn<Row>, value: unknown, text: string): EditorChoice | undefined {
    if (this.editorType(column) !== 'select') return undefined;
    const { options } = this.editorChoices(column);
    return options.find((option) => Object.is(option.value, value)) ??
      options.find((option) => this.kit.safeText(option.value) === text);
  }

  /** The displayed row under edit, while its key still names the row the editor opened on. */
  private editedItem(editing: { readonly rowKey: DataGridKey; readonly keySource: RowKeySource<Row> }): DataDisplayRow<Row> | undefined {
    const item = this.access.displayItemAt(this.access.displayRowPosition(editing.rowKey));
    return item?.kind === 'row' && this.keyNamesRow(item.row, editing.rowKey, editing.keySource) ? item : undefined;
  }

  startEditing(rowKey: DataGridKey, columnId: string, seed?: string): boolean {
    if (!this.host.isConnected || !this.host.editable || !this.kit.isKey(rowKey)) return false;
    if (this.editing) this.stopEditing();
    if (!this.host.isConnected || !this.host.editable || this.editing !== null) return false;
    const position = this.access.displayRowPosition(rowKey);
    const item = this.access.displayItemAt(position);
    const columnPosition = this.columnPosition(columnId);
    const column = this.access.visibleColumns()[columnPosition]?.column;
    if (!item || item.kind !== 'row' || !column || !this.cellEditable(item.row, item.key, column)) return false;
    if (this.editorType(column) === 'checkbox') return false;
    this.endDrag(false);
    const value = this.kit.columnValue(column, item.row);
    const opened = this.valueToText(column, value);
    const choice = this.choiceFor(column, value, opened);
    const session = { rowKey: item.key, columnId, draft: seed ?? opened, opened, error: '', choice, openedChoice: choice, keySource: this.host.rowKey };
    this.setEditing(session);
    this.access.setFocusedCell(position, columnPosition);
    const seeded = seed !== undefined;
    // Until the new editor takes focus, a blur (a previous editor moved or removed by this render)
    // is not the user leaving it.
    this.editorFocusPending = session;
    void this.host.updateComplete.then(() => {
      if (this.editorFocusPending === session) this.editorFocusPending = undefined;
      if (!this.host.isConnected || this.editing !== session) return;
      const editor = this.editorElement();
      if (!editor) return;
      editor.focus();
      if (editor.localName === 'input' && (editor as HTMLInputElement).type === 'text') {
        const input = editor as HTMLInputElement;
        if (seeded) input.setSelectionRange(input.value.length, input.value.length);
        else input.select();
      }
      this.editorHadFocus = this.editorFocused();
    });
    return true;
  }

  private editorFocused(): boolean {
    const editor = this.editorElement();
    return editor !== null && this.kit.shadowFocusTarget(this.host) === editor;
  }

  private editorElement(): HTMLInputElement | HTMLSelectElement | null {
    return this.host.renderRoot.querySelector<HTMLInputElement | HTMLSelectElement>('[part~="cell-editor"]');
  }

  stopEditing(cancel = false, invalid: 'keep' | 'discard' = 'keep'): boolean {
    const editing = this.editing;
    if (!editing) return true;
    this.setEditing(null);
    // Text cannot carry every value (a number under the text editor, a date's time of day), so
    // untouched text never replaces the cell, nor a value refreshed while the editor was open.
    if (cancel || (editing.draft === editing.opened && sameChoice(editing.choice, editing.openedChoice))) return true;
    const item = this.editedItem(editing);
    const column = this.access.column(editing.columnId);
    if (!item || !column) return true;
    // A column's own parser gets the text. Otherwise a chosen option that is still offered is the value itself.
    const chosen = typeof column.parseValue !== 'function' && this.editorType(column) === 'select'
      ? editing.choice : undefined;
    if (chosen && !this.editorChoices(column).options.some((option) => sameChoice(option, chosen))) return true;
    const { rejected } = this.commitCellTexts(
      [{ item, id: editing.columnId, column, ...(chosen ? { value: chosen.value } : { text: editing.draft }) }], 'editor');
    if (rejected.length > 0) {
      if (invalid === 'keep' && this.host.isConnected && this.host.editable && this.editing === null) {
        this.setEditing({ ...editing, error: rejected[0]!.message });
      }
      return false;
    }
    return true;
  }

  private onEditorInput = (event: Event, options?: readonly DataGridEditorOption[]): void => {
    event.stopPropagation();
    const control = event.currentTarget as HTMLInputElement | HTMLSelectElement;
    if (!this.editing) return;
    const picked = control.localName === 'select' ? (control as HTMLSelectElement).selectedOptions[0] : undefined;
    const choice = picked ? options?.[Number(picked.dataset['optionIndex'])] : undefined;
    this.setEditing({ ...this.editing, draft: control.value, choice, error: '' });
  };

  private onEditorKeyDown = (event: KeyboardEvent): void => {
    if (this.kit.isHandledOrComposingKey(event) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!this.editing) return;
    const column = this.access.focusedColumn();
    if (event.key === 'Escape') {
      event.preventDefault();
      this.stopEditing(true);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (this.kit.isRepeatedActivationKey(event)) return;
      const retainsFocus = this.kit.captureFocusContinuity(this.host);
      if (this.stopEditing()) this.moveAfterCommit(event.shiftKey ? -1 : 1, 0, retainsFocus);
    } else if (event.key === 'Tab') {
      // Tab always commits and stays in the grid: it moves to the next or previous cell, and at the
      // row edge returns to the edited cell, from where the next Tab leaves the grid.
      event.preventDefault();
      const retainsFocus = this.kit.captureFocusContinuity(this.host);
      const delta = event.shiftKey ? -1 : 1;
      const target = column + delta;
      if (this.stopEditing()) this.moveAfterCommit(0, target >= 0 && target < this.access.visibleColumns().length ? delta : 0, retainsFocus);
    }
  };

  private onEditorBlur = (event: FocusEvent): void => {
    const editing = this.editing;
    const control = event.currentTarget as HTMLElement;
    if (this.editorFocusPending || !editing || control.dataset['editorFor'] !== `${typeof editing.rowKey}:${String(editing.rowKey)}:${editing.columnId}`) return;
    // Virtualization unmounting the editor (some engines report that as a blur) keeps the draft, as
    // does switching windows; focus moving elsewhere in the page commits it, and an invalid draft
    // cannot stay open without focus.
    if (!this.host.ownerDocument.hasFocus()) return;
    // Some engines report removing the focused editor as a blur; only a blur that leaves the editor
    // connected moved focus on purpose.
    queueMicrotask(() => {
      if (!control.isConnected || this.editing !== editing) return;
      // Discard only the blurred draft. A validation listener may already have opened another editor.
      this.stopEditing(false, 'discard');
      this.editorHadFocus = false;
    });
  };

  /** Moves the roving cell once the committed row has settled in its (possibly new) position. */
  private moveAfterCommit(
    rowDelta: number,
    columnDelta: number,
    retainsFocus: () => boolean,
  ): void {
    // This move places focus itself.
    this.editorHadFocus = false;
    void this.host.updateComplete.then(() => {
      if (!this.host.isConnected || this.editing || !retainsFocus()) return;
      this.access.focusCell(this.access.focusedRow() + rowDelta, this.access.focusedColumn() + columnDelta);
    });
  }

  private renderEditor(item: DataDisplayRow<Row>, column: DataGridColumn<Row>, id: string): TemplateResult {
    const { html, nothing, live, liveBooleanProperty, safeText } = this.kit;
    const editing = this.editing!;
    const label = this.access.columnLabel(column, id);
    const errorId = `cell-editor-error-${this.access.displayRowPosition(item.key)}`;
    const editorFor = `${typeof item.key}:${String(item.key)}:${id}`;
    const invalid = editing.error ? 'true' : 'false';
    const describedBy = editing.error ? errorId : nothing;
    const type = this.editorType(column);
    let editor: TemplateResult;
    if (type === 'select') {
      const { options, empty } = this.editorChoices(column);
      // Capture listeners can replace the column before the select receives its event.
      const onPick = (event: Event): void => this.onEditorInput(event, options);
      const selectedIndex = editing.choice
        ? options.findIndex((option) => sameChoice(option, editing.choice))
        : options.findIndex((option) => safeText(option.value) === editing.draft);
      const hasUnlisted = editing.draft !== '' && selectedIndex < 0;
      editor = html`<select
          part="cell-editor"
          aria-label=${label}
          aria-invalid=${invalid}
          aria-describedby=${describedBy}
          data-editor-for=${editorFor}
          @input=${onPick}
          @change=${onPick}
          @keydown=${this.onEditorKeyDown}
          @blur=${this.onEditorBlur}
        >
          ${hasUnlisted
            ? html`<option value=${editing.draft} disabled .selected=${liveBooleanProperty(true)}>${editing.draft}</option>`
            : nothing}
          ${empty
            ? nothing
            : html`<option value="" .selected=${liveBooleanProperty(editing.draft === '')}>${this.access.emptyChoiceLabel()}</option>`}
          ${options.map((option, index) => html`<option
            value=${safeText(option.value)}
            data-option-index=${index}
            .selected=${liveBooleanProperty(index === selectedIndex)}
          >${option.label}</option>`)}
        </select>`;
    } else {
      editor = html`<input
          part="cell-editor"
          type=${type === 'date' ? 'date' : 'text'}
          inputmode=${type === 'number' ? 'decimal' : nothing}
          aria-label=${label}
          aria-invalid=${invalid}
          aria-describedby=${describedBy}
          data-editor-for=${editorFor}
          spellcheck=${this.host.spellcheck}
          autocapitalize=${this.host.autocapitalize || nothing}
          autocorrect=${this.host.autoCorrect || nothing}
          .value=${live(editing.draft)}
          @input=${this.onEditorInput}
          @keydown=${this.onEditorKeyDown}
          @blur=${this.onEditorBlur}
        />`;
    }
    return html`${editor}${editing.error
      ? html`<span part="cell-editor-error" id=${errorId}>${editing.error}</span>`
      : nothing}`;
  }

  /** What one data cell renders: its part list, range/read-only ARIA and, while editing, the editor. */
  cellState(
    item: DataDisplayRow<Row>,
    column: DataGridColumn<Row>,
    id: string,
    rowPosition: number,
    columnPosition: number,
  ): DataGridEditingCellState {
    const open = this.editing !== null && this.kit.keysEqual(this.editing.rowKey, item.key) && this.editing.columnId === id;
    const inRange = this.cellInRange(rowPosition, columnPosition);
    return {
      part: statePart('cell', { selected: inRange, editing: open, invalid: open && Boolean(this.editing!.error) }),
      selected: this.host.cellSelection ? (inRange ? 'true' : 'false') : undefined,
      readonly: this.host.editable && !this.cellEditable(item.row, item.key, column),
      editor: open ? this.renderEditor(item, column, id) : undefined,
    };
  }

  /** An open editor whose cell no longer renders editable (row gone, column hidden, editing off)
   *  is cancelled rather than left to commit into a different cell. A range drag ends in place once
   *  its cells are covered or gone, or its first cell is. */
  reconcile(): void {
    const { drag, host } = this;
    if (
      drag &&
      (this.editing || !host.cellSelection || host.loading || host.error ||
        this.access.displayRowPosition(drag.anchor.rowKey) < 0 || this.columnPosition(drag.anchor.columnId) < 0)
    ) {
      this.endDrag(false);
    }
    const editing = this.editing;
    if (!editing) return;
    const item = this.editedItem(editing);
    const column = this.access.visibleColumns().find((entry) => entry.id === editing.columnId)?.column;
    if (!item || !column || !this.cellEditable(item.row, item.key, column)) {
      if (this.editorFocused()) this.editorHadFocus = true;
      this.editing = null;
    }
  }

  /**
   * Focus repair after an update. An editor that held focus and is gone because editing ended
   * (committed from code, cancelled, reconciled away) hands focus back to its cell; one unmounted by
   * virtualization while editing continues hands it to the scroll viewport. Focus the user moved
   * elsewhere is left alone.
   */
  private repairEditorFocus(): void {
    const editor = this.editing ? this.editorElement() : null;
    if (editor) {
      this.editorHadFocus = this.kit.shadowFocusTarget(this.host) === editor;
      return;
    }
    if (!this.editorHadFocus) return;
    this.editorHadFocus = false;
    const editing = this.editing;
    // Focus that a listener or the caller already moved elsewhere, in or out of the grid, stays there.
    const focusDropped = (): boolean =>
      !this.kit.shadowFocusTarget(this.host) && this.kit.mayRestoreHostFocus(this.host);
    if (!focusDropped()) return;
    // Deferred past this update so the repair schedules no update from inside one.
    queueMicrotask(() => {
      if (!this.host.isConnected || this.editing !== editing || !focusDropped()) return;
      if (editing) this.access.bodyElement()?.focus({ preventScroll: true });
      else this.access.focusCell(this.access.focusedRow(), this.access.focusedColumn());
    });
  }

  /** Editing and cell selection turned off: stop listening to the document and drop any drag. */
  release(): void {
    this.listenToDocument(undefined);
    this.endDrag(false);
    this.clearClickSuppression();
  }

  private modelVersion = 0;

  /** A caller may refresh the contents of its borrowed rows in place. */
  invalidateModel(): void {
    this.modelVersion += 1;
  }

  /** Disconnection drops the open editor, any drag, and pending edits. */
  disconnect(): void {
    this.rowsCache = undefined;
    this.invalidateModel();
    this.listenToDocument(undefined);
    this.editing = null;
    this.editorFocusPending = undefined;
    this.editorHadFocus = false;
    this.endDrag(false);
    this.clearClickSuppression();
  }

  // ---- Cell ranges -----------------------------------------------------------------------------

  private rangeRectangleCache?: { readonly inputs: readonly unknown[]; readonly value: Rectangle | undefined };

  /** The explicit cell range resolved into display positions, or `undefined` when absent or unresolvable. */
  private get resolvedRangeRectangle(): Rectangle | undefined {
    const range = this.host.cellSelection ? this.host.cellRange : null;
    if (!range) return undefined;
    const columns = this.access.visibleColumns();
    const inputs = [range, this.access.displayVersion(), columns];
    if (
      this.rangeRectangleCache &&
      this.rangeRectangleCache.inputs.every((input, index) => input === inputs[index])
    ) {
      return this.rangeRectangleCache.value;
    }
    const anchorRow = this.access.displayRowPosition(range.anchor.rowKey);
    const focusRow = this.access.displayRowPosition(range.focus.rowKey);
    const anchorCol = this.columnPosition(range.anchor.columnId);
    const focusCol = this.columnPosition(range.focus.columnId);
    const value =
      anchorRow >= 0 && focusRow >= 0 && anchorCol >= 0 && focusCol >= 0
        ? {
            top: Math.min(anchorRow, focusRow),
            bottom: Math.max(anchorRow, focusRow),
            start: Math.min(anchorCol, focusCol),
            end: Math.max(anchorCol, focusCol),
          }
        : undefined;
    this.rangeRectangleCache = { inputs, value };
    return value;
  }

  hasRange(): boolean {
    return this.resolvedRangeRectangle !== undefined;
  }

  private activeCellAddress(): DataGridCellAddress | undefined {
    const item = this.access.displayItemAt(this.access.focusedRow());
    const id = this.access.visibleColumns()[this.access.focusedColumn()]?.id;
    return item?.kind === 'row' && id !== undefined ? Object.freeze({ rowKey: item.key, columnId: id }) : undefined;
  }

  /** The selected rectangle in display positions: the resolved range when present, else the active cell. */
  private get cellRectangle(): Rectangle | undefined {
    const resolved = this.resolvedRangeRectangle;
    if (resolved) return resolved;
    const row = this.access.focusedRow();
    const column = this.access.focusedColumn();
    if (row >= 0 && this.access.displayItemAt(row)?.kind === 'row' && column >= 0 && column < this.access.visibleColumns().length) {
      return { top: row, bottom: row, start: column, end: column };
    }
    return undefined;
  }

  private cellInRange(rowPosition: number, columnPosition: number): boolean {
    const rectangle = this.resolvedRangeRectangle;
    return Boolean(
      rectangle &&
      rowPosition >= rectangle.top && rowPosition <= rectangle.bottom &&
      columnPosition >= rectangle.start && columnPosition <= rectangle.end
    );
  }

  /** Data cells of the selected rectangle, row by row; group and detail rows are skipped. */
  private rectangleCells(): Array<Array<CellTarget<Row>>> {
    const rectangle = this.cellRectangle;
    if (!rectangle) return [];
    const columns = this.access.visibleColumns().slice(rectangle.start, rectangle.end + 1);
    const result: Array<Array<CellTarget<Row>>> = [];
    for (let position = rectangle.top; position <= rectangle.bottom; position += 1) {
      const item = this.access.displayItemAt(position);
      if (item?.kind !== 'row') continue;
      result.push(columns.map(({ id, column }) => ({ item, id, column })));
    }
    return result;
  }

  private editableRectangleCells(rectangle = this.rectangleCells()): Array<CellTarget<Row>> {
    return rectangle.flat().filter(({ item, column }) => this.cellEditable(item.row, item.key, column));
  }

  /** Whether the rows, columns and rules an edit was computed from are still those of the grid. A cut
   *  captures them before formatting or copy listeners move the range. */
  private captureModel(): () => boolean {
    const { data, columns, rowKey, ownerDocument } = this.host;
    const version = this.modelVersion;
    return () => this.modelVersion === version && this.host.isConnected && this.host.editable && this.host.data === data &&
      this.host.columns === columns && this.host.rowKey === rowKey && this.host.ownerDocument === ownerDocument;
  }

  /** The data-cell address at display positions, clamped to the grid. */
  private addressAt(rowPosition: number, columnPosition: number): { row: number; column: number; address: DataGridCellAddress } | undefined {
    const columns = this.access.visibleColumns();
    const row = Math.max(0, Math.min(this.access.displayCount() - 1, rowPosition));
    const column = Math.max(0, Math.min(columns.length - 1, columnPosition));
    const item = this.access.displayItemAt(row);
    const id = columns[column]?.id;
    if (item?.kind !== 'row' || id === undefined) return undefined;
    return { row, column, address: Object.freeze({ rowKey: item.key, columnId: id }) };
  }

  /** Next display position holding a data row in `step` direction, skipping group rows. */
  private nextDataRowPosition(from: number, step: -1 | 1): number {
    const count = this.access.displayCount();
    for (let position = from + step; position >= 0 && position < count; position += step) {
      if (this.access.displayItemAt(position)?.kind === 'row') return position;
    }
    return from;
  }

  private extendCellRange(rowPosition: number, columnPosition: number): void {
    // A range with either end hidden or filtered out selects nothing, so it has no anchor to keep.
    const anchor = this.hasRange() ? this.host.cellRange!.anchor : this.activeCellAddress();
    const target = this.addressAt(rowPosition, columnPosition);
    if (!anchor || !target) return;
    this.access.focusCell(target.row, target.column);
    this.access.setUserCellRange({ anchor, focus: target.address });
  }

  private selectAllCells(): void {
    const first = this.access.displayItemAt(this.nextDataRowPosition(-1, 1));
    const last = this.access.displayItemAt(this.nextDataRowPosition(this.access.displayCount(), -1));
    const columns = this.access.visibleColumns();
    if (!first || !last || columns.length === 0) return;
    this.access.setUserCellRange({
      anchor: { rowKey: first.key, columnId: columns[0]!.id },
      focus: { rowKey: last.key, columnId: columns[columns.length - 1]!.id },
    });
  }

  /** Editing, range and clipboard keys on a data cell. Returns whether the key was consumed. */
  handleKey(
    event: KeyboardEvent,
    rowPosition: number,
    columnPosition: number,
    item: DataDisplayRow<Row>,
    column: DataGridColumn<Row>,
  ): boolean {
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const { editable, cellSelection } = this.host;
    if (editable && command && !event.altKey && (key === 'z' || key === 'y')) {
      const redo = key === 'y' || event.shiftKey;
      // Nothing to undo or redo leaves the shortcut to the page.
      if (!(redo ? this.canRedo : this.canUndo)) return false;
      this.replayHistory(redo ? 'redo' : 'undo');
      event.preventDefault();
      return true;
    }
    if (cellSelection && command && !event.altKey && !event.shiftKey && key === 'a') {
      this.selectAllCells();
      event.preventDefault();
      return true;
    }
    // With rows selected and no cell range, Ctrl/Cmd+C keeps copying the selected rows.
    if (command && !event.altKey && !event.shiftKey && (key === 'c' || key === 'x') && !this.access.hasTextSelection() &&
      (this.hasRange() || this.host.selectedRows.length === 0)) {
      // The copy reaches the async clipboard directly, so it works whether or not the engine
      // dispatches a native copy event for a non-editable focused cell.
      const currentCut = key === 'x' && editable ? this.captureModel() : undefined;
      const rectangle = this.rectangleCells();
      const matrix = this.copyMatrix(rectangle);
      if (!matrix.some((row) => row.length > 0)) return false;
      const targets = currentCut?.() ? this.editableRectangleCells(rectangle) : [];
      const copied = this.access.copyText(serializeTsv(matrix));
      // A cut clears its cells only once the clipboard actually holds them.
      if (currentCut && targets.length > 0) {
        void copied.then((ok) => {
          if (ok) this.commitCellTexts(targets.map((cell) => ({ ...cell, text: '' })), 'cut', currentCut);
        });
      }
      event.preventDefault();
      return true;
    }
    if (event.altKey || command) return false;
    if (cellSelection && event.shiftKey) {
      const isRtl = this.access.direction() === 'rtl';
      const step = isRtl ? -1 : 1;
      let move: [number, number] | undefined;
      if (event.key === 'ArrowUp') move = [this.nextDataRowPosition(rowPosition, -1), columnPosition];
      else if (event.key === 'ArrowDown') move = [this.nextDataRowPosition(rowPosition, 1), columnPosition];
      else if (event.key === 'ArrowLeft') move = [rowPosition, columnPosition - step];
      else if (event.key === 'ArrowRight') move = [rowPosition, columnPosition + step];
      else if (event.key === 'Home') move = [rowPosition, 0];
      else if (event.key === 'End') move = [rowPosition, this.access.visibleColumns().length - 1];
      if (move) {
        this.extendCellRange(move[0], move[1]);
        event.preventDefault();
        return true;
      }
    }
    if (this.hasRange() && !event.shiftKey &&
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Escape'].includes(event.key)) {
      this.access.setUserCellRange(null);
      if (event.key === 'Escape') {
        event.preventDefault();
        return true;
      }
    }
    if (!editable) return false;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      const targets = this.editableRectangleCells();
      if (targets.length === 0) return false;
      this.commitCellTexts(targets.map((cell) => ({ ...cell, text: '' })), 'clear');
      event.preventDefault();
      return true;
    }
    if (!this.cellEditable(item.row, item.key, column) || (event.shiftKey && event.key === 'Enter')) return false;
    const id = this.access.visibleColumns()[columnPosition]?.id;
    if (id === undefined) return false;
    const type = this.editorType(column);
    if (event.key === 'Enter' || event.key === 'F2') {
      if (!this.kit.isRepeatedActivationKey(event)) this.activate(item, column, id);
      event.preventDefault();
      return true;
    }
    if (/^.$/su.test(event.key) && event.key !== ' ' && (type === 'text' || type === 'number') && !this.kit.isRepeatedActivationKey(event)) {
      this.startEditing(item.key, id, event.key);
      event.preventDefault();
      return true;
    }
    return false;
  }

  /** Enter, F2 or double-click on an editable cell: a checkbox toggles, every other editor opens. */
  private activate(item: DataDisplayRow<Row>, column: DataGridColumn<Row>, id: string): void {
    if (this.editorType(column) === 'checkbox') {
      this.commitCellTexts([{ item, id, column, value: this.kit.columnValue(column, item.row) !== true }], 'editor');
    } else this.startEditing(item.key, id);
  }

  // ---- Pointer ---------------------------------------------------------------------------------

  private drag?: DragSession;
  private readonly dragClickKey = nextId('data-grid-drag');
  private disarmDragClick?: () => void;

  private clearClickSuppression(): void {
    this.disarmDragClick?.();
    this.disarmDragClick = undefined;
  }

  /** Whether `event` is the click that ended a selecting drag; the grid asks before emitting
   *  `lr-cell-click`. Such a click is stopped, so no later listener sees it either. */
  consumeDragClick(event: Event): boolean {
    return consumeSuppressedClick(event, this.dragClickKey);
  }

  private cellFromPath(event: Event): { cell: HTMLElement; nested: boolean } | undefined {
    const path = event.composedPath();
    // Only this grid's own cells: if another grid or its cell appears earlier on the path, bail out.
    const root = this.host.renderRoot;
    let cell: HTMLElement | undefined;
    for (const node of path) {
      if (!this.kit.isElementValue(node)) continue;
      if (node.localName === this.host.localName && node !== this.host) return undefined;
      if (node.hasAttribute('data-row-position') && node.hasAttribute('data-column-id')) {
        if (node.getRootNode() !== root) return undefined;
        cell = node as HTMLElement;
        break;
      }
    }
    if (!cell) return undefined;
    for (const target of path) {
      if (target === cell) break;
      if (this.kit.isElementValue(target) && target.matches(this.kit.nestedInteractiveSelector)) return { cell, nested: true };
    }
    return { cell, nested: false };
  }

  private positionOf(cell: HTMLElement): { row: number; column: number; item: DisplayItem<Row> | undefined } {
    const row = this.access.displayPositionOf(cell);
    return { row, column: Number(cell.dataset['columnPosition']), item: this.access.displayItemAt(row) };
  }

  private onBodyEvent(event: Event): void {
    switch (event.type) {
      case 'copy':
      case 'cut':
      case 'paste':
        this.onClipboardEvent(event as ClipboardEvent);
        return;
      case 'pointermove':
        this.onDragMove(event as PointerEvent);
        return;
      case 'pointerup':
        if (this.drag?.pointerId === (event as PointerEvent).pointerId) this.endDrag(true);
        return;
      case 'pointercancel':
      case 'lostpointercapture':
        if (this.drag?.pointerId === (event as PointerEvent).pointerId) this.endDrag(false);
        return;
      default:
        break;
    }
    // A drag-ending click outside a data cell never reached the grid's own cell-click handling.
    if (event.type === 'click' && this.consumeDragClick(event)) return;
    const found = this.cellFromPath(event);
    if (!found || found.nested) return;
    const { row, column, item } = this.positionOf(found.cell);
    if (item?.kind !== 'row') return;
    const pointer = event as MouseEvent;
    if (event.type === 'click') {
      if (this.hasRange() && !pointer.shiftKey) this.access.setUserCellRange(null);
    } else if (event.type === 'mousedown') {
      // Shift+press extends the range and keeps the anchor; preventing it also keeps the browser
      // from starting a text selection across the cells.
      if (this.host.cellSelection && !this.editing && pointer.shiftKey && pointer.button === 0) {
        event.preventDefault();
        this.extendCellRange(row, column);
      }
    } else if (event.type === 'pointerdown') {
      this.onDragStart(event as PointerEvent, row, column);
    } else if (event.type === 'dblclick') {
      const entry = this.access.visibleColumns()[column];
      if (this.host.editable && entry && this.cellEditable(item.row, item.key, entry.column))
        this.activate(item, entry.column, entry.id);
    }
  }

  /**
   * A primary mouse or pen press on a data cell may become a range drag. Nothing is captured until
   * the pointer leaves the pressed cell, so a plain click or double-click still targets its cell.
   * Touch is left alone so a finger keeps scrolling the body.
   */
  private onDragStart(event: PointerEvent, row: number, column: number): void {
    this.clearClickSuppression();
    if (!this.host.cellSelection || this.editing || event.button !== 0 || !event.isPrimary ||
      event.pointerType === 'touch' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const start = this.addressAt(row, column);
    if (!start) return;
    this.endDrag(false);
    const ownerDocument = this.host.ownerDocument;
    this.drag = { pointerId: event.pointerId, anchor: start.address, ownerDocument, moved: false, clientX: event.clientX, clientY: event.clientY };
    // The release ends the drag wherever it lands, captured or not.
    ownerDocument.addEventListener('pointerup', this.onDocumentPointerUp, true);
    ownerDocument.addEventListener('pointercancel', this.onDocumentPointerCancel, true);
  }

  private onDragMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (this.editing || !this.host.cellSelection) {
      this.endDrag(false);
      return;
    }
    // A release the body never saw (outside the window) ends the drag here.
    if ((event.buttons & 1) === 0) {
      this.endDrag(true);
      return;
    }
    drag.clientX = event.clientX;
    drag.clientY = event.clientY;
    this.followPointer();
    this.scheduleAutoScroll();
  }

  /** Extends the range to the cell under the drag pointer, clamped inside the scrollbar-free client box. */
  private followPointer(): void {
    const drag = this.drag;
    const body = this.access.bodyElement();
    const root = this.host.renderRoot as ShadowRoot;
    if (!drag || !body || typeof root.elementFromPoint !== 'function') return;
    const rect = body.getBoundingClientRect();
    const scaleX = body.offsetWidth > 0 && rect.width > 0 ? rect.width / body.offsetWidth : 1;
    const scaleY = body.offsetHeight > 0 && rect.height > 0 ? rect.height / body.offsetHeight : 1;
    const clientLeft = rect.left + body.clientLeft * scaleX;
    const clientTop = rect.top + body.clientTop * scaleY;
    const clientRight = body.clientWidth > 0 ? Math.min(rect.right, clientLeft + body.clientWidth * scaleX) : rect.right;
    const clientBottom = body.clientHeight > 0 ? Math.min(rect.bottom, clientTop + body.clientHeight * scaleY) : rect.bottom;
    const insetX = Math.min(1, Math.max(0, (clientRight - clientLeft) / 2));
    const insetY = Math.min(1, Math.max(0, (clientBottom - clientTop) / 2));
    const x = Math.min(Math.max(drag.clientX, clientLeft + insetX), clientRight - insetX);
    const y = Math.min(Math.max(drag.clientY, clientTop + insetY), clientBottom - insetY);
    const cell = root.elementFromPoint(x, y)?.closest<HTMLElement>('[data-row-position][data-column-id]');
    if (!cell || !body.contains(cell)) return;
    const { row, column, item } = this.positionOf(cell);
    if (item?.kind !== 'row') return;
    const target = this.addressAt(row, column);
    if (!target) return;
    if (!drag.moved) {
      if (this.kit.keysEqual(target.address.rowKey, drag.anchor.rowKey) && target.address.columnId === drag.anchor.columnId) return;
      drag.moved = true;
      // Capture from here on so the drag keeps receiving moves past the body edge.
      // A pointer the platform no longer tracks cannot be captured; moves over the body still count.
      trySetPointerCapture(body, drag.pointerId);
      body.toggleAttribute('data-cell-dragging', true);
      drag.ownerDocument.getSelection()?.removeAllRanges();
    }
    this.access.setUserCellRange({ anchor: drag.anchor, focus: target.address });
  }

  /** While the drag pointer is held near or past a body edge, scroll that way and keep extending. */
  private scheduleAutoScroll(): void {
    const drag = this.drag;
    const view = drag?.ownerDocument.defaultView;
    if (!drag?.moved || drag.frame !== undefined || !view) return;
    drag.frame = { view, id: view.requestAnimationFrame(() => {
      drag.frame = undefined;
      if (this.drag !== drag) return;
      const body = this.access.bodyElement();
      if (!body) return;
      const rect = body.getBoundingClientRect();
      const step = (low: number, high: number, at: number): number => {
        if (at < low + DRAG_SCROLL_EDGE) return -Math.min(DRAG_SCROLL_STEP, low + DRAG_SCROLL_EDGE - at);
        if (at > high - DRAG_SCROLL_EDGE) return Math.min(DRAG_SCROLL_STEP, at - (high - DRAG_SCROLL_EDGE));
        return 0;
      };
      // Physical pointer distance drives a physical scroll, which is correct in either direction.
      const top = step(rect.top, rect.bottom, drag.clientY);
      const left = step(rect.left, rect.right, drag.clientX);
      if (top === 0 && left === 0) return;
      const before = [body.scrollTop, body.scrollLeft];
      body.scrollBy({ top, left });
      if (body.scrollTop === before[0] && body.scrollLeft === before[1]) return;
      // The virtual window follows the scroll on the next render; extend once it has.
      void this.host.updateComplete.then(() => {
        if (this.drag !== drag) return;
        this.followPointer();
        this.scheduleAutoScroll();
      });
    }) };
  }

  private onDocumentPointerUp = (event: PointerEvent): void => {
    if (this.drag?.pointerId === event.pointerId) this.endDrag(true);
  };

  private onDocumentPointerCancel = (event: PointerEvent): void => {
    if (this.drag?.pointerId === event.pointerId) this.endDrag(false);
  };

  /** Ends a drag; a completed drag that selected cells moves focus to the range's focus cell. */
  private endDrag(completed: boolean): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = undefined;
    drag.ownerDocument.removeEventListener('pointerup', this.onDocumentPointerUp, true);
    drag.ownerDocument.removeEventListener('pointercancel', this.onDocumentPointerCancel, true);
    drag.frame?.view.cancelAnimationFrame(drag.frame.id);
    const body = this.access.bodyElement();
    body?.toggleAttribute('data-cell-dragging', false);
    if (body) releasePointer(body, drag.pointerId);
    this.clearClickSuppression();
    // It disarms itself after one task, so a release that produces no click cannot swallow the next real one.
    const view = drag.ownerDocument.defaultView;
    if (completed && drag.moved && view) this.disarmDragClick = armClickSuppression(view, this.dragClickKey);
    const range = this.host.cellRange;
    if (completed && drag.moved && range) {
      const row = this.access.displayRowPosition(range.focus.rowKey);
      const column = this.columnPosition(range.focus.columnId);
      if (row >= 0 && column >= 0) this.access.focusCell(row, column);
    }
  }

  // ---- Clipboard -------------------------------------------------------------------------------

  /**
   * The text a copied cell carries: a string formatter result, else the value as the column's editor
   * writes it (`YYYY-MM-DD` dates), with finite numbers in spreadsheet notation. Formula-leading text
   * is escaped with one apostrophe, which paste strips again.
   */
  private cellCopyText(column: DataGridColumn<Row>, row: Row, decimal: LyraCsvDecimal): string {
    const raw = this.kit.columnValue(column, row);
    const formatted = this.kit.callerFormatted(column.formatter, [raw, row], () => undefined);
    if (typeof formatted !== 'string' && typeof raw === 'number' && Number.isFinite(raw)) {
      const text = this.kit.formatCsvNumber(raw, decimal);
      if (decimal === ',' && column.editor === 'select') {
        const match = this.editorChoices(column).byText.get(text);
        if (match && match.value !== raw) return String(raw);
      }
      return text;
    }
    const text = typeof formatted === 'string' ? formatted : this.valueToText(column, raw);
    return this.kit.unsafeLeading.test(text) ? `'${text}` : text;
  }

  private copyMatrix(rectangle = this.rectangleCells()): string[][] {
    const decimal = this.kit.localeDecimalMark(this.access.locale());
    return rectangle.map((cells) => cells.map(({ item, column }) => this.cellCopyText(column, item.row, decimal)));
  }

  copySelectedCells(): number {
    const matrix = this.copyMatrix();
    const count = matrix.reduce((total, row) => total + row.length, 0);
    if (count > 0) void this.access.copyText(serializeTsv(matrix));
    return count;
  }

  pasteText(text: string): number {
    return this.pasteClipboard(typeof text === 'string' ? text : '', '');
  }

  private pasteClipboard(text: string, markup: string): number {
    if (!this.host.editable || !this.cellRectangle) return 0;
    const pasted = readPastedCells(text, markup, this.host.ownerDocument);
    const refused = typeof pasted === 'number';
    this.access.setPasteLimit(refused ? pasted : undefined);
    return refused ? 0 : this.pasteMatrix(pasted, 'paste');
  }

  /** Strips the apostrophe a formula-escaping copy put before a formula-leading character. */
  private unescapePasted(text: string): string {
    return text.startsWith("'") && this.kit.unsafeLeading.test(text.slice(1)) ? text.slice(1) : text;
  }

  private pasteMatrix(matrix: readonly (readonly string[])[], source: DataGridEditSource): number {
    const rectangle = this.cellRectangle;
    if (!this.host.editable || !rectangle || matrix.length === 0) return 0;
    const targets: Array<CellTarget<Row> & { text: string }> = [];
    if (matrix.length === 1 && matrix[0]!.length === 1) {
      // One copied value fills the whole selected rectangle, as spreadsheets do.
      const text = this.unescapePasted(matrix[0]![0]!);
      for (const cells of this.rectangleCells()) for (const cell of cells) targets.push({ ...cell, text });
    } else {
      const count = this.access.displayCount();
      const columns = this.access.visibleColumns();
      let position = rectangle.top;
      for (const values of matrix) {
        while (position < count && this.access.displayItemAt(position)?.kind !== 'row') position += 1;
        const item = this.access.displayItemAt(position);
        if (item?.kind !== 'row') break;
        values.forEach((text, offset) => {
          const entry = columns[rectangle.start + offset];
          if (entry) targets.push({ item, id: entry.id, column: entry.column, text: this.unescapePasted(text) });
        });
        position += 1;
      }
    }
    return this.commitCellTexts(targets, source).count;
  }

  /** Whether a clipboard event on this path is the grid's to handle. */
  private ownsClipboardEvent(event: Event, paste: boolean): boolean {
    if (paste ? !this.host.editable : this.access.hasTextSelection()) return false;
    const found = this.cellFromPath(event);
    if (found) return !found.nested;
    // A command dispatched at another grid's cell (or inside any other shadow tree) is not ours.
    if (event.composedPath().some((node) => this.kit.isElementValue(node) && node.localName === this.host.localName && node !== this.host)) return false;
    const focused = this.kit.shadowFocusTarget(this.host);
    return Boolean(focused?.hasAttribute('data-row-position') && focused.hasAttribute('data-column-id'));
  }

  private onClipboardEvent(event: ClipboardEvent): void {
    if (event.defaultPrevented || !event.clipboardData) return;
    if (!this.ownsClipboardEvent(event, event.type === 'paste')) return;
    if (event.type === 'paste') {
      const text = event.clipboardData.getData('text/plain');
      const markup = text ? '' : event.clipboardData.getData('text/html');
      event.preventDefault();
      this.pasteClipboard(text, markup);
      return;
    }
    const currentCut = event.type === 'cut' && this.host.editable ? this.captureModel() : undefined;
    const rectangle = this.rectangleCells();
    const matrix = this.copyMatrix(rectangle);
    if (matrix.length === 0) return;
    const text = serializeTsv(matrix);
    event.clipboardData.setData('text/plain', text);
    event.clipboardData.setData('text/html', serializeHtmlTable(matrix));
    event.preventDefault();
    const targets = currentCut?.() ? this.editableRectangleCells(rectangle) : [];
    this.access.emitCopy(text);
    if (currentCut && targets.length > 0)
      this.commitCellTexts(targets.map((entry) => ({ ...entry, text: '' })), 'cut', currentCut);
  }
}
