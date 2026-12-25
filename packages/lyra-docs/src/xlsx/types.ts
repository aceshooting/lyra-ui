/**
 * Lifecycle of one workbook session. A session opens one workbook; open another with a new session.
 * Destruction is terminal.
 */
export type XlsxStatus = 'idle' | 'opening' | 'ready' | 'error' | 'destroyed';
/** The package type. Saving never changes it. */
export type XlsxKind = 'xlsx' | 'xlsm' | 'xltx' | 'xltm';
export type XlsxRevision = Readonly<{ documentId: string; value: number }>;

/** Why one cell, or one typed text, is refused. */
export type XlsxCellRefusalCode =
  /** Covered by a merged range; only its first cell can be edited. */
  | 'merged-cell'
  /** Part of an array formula or of a data table. */
  | 'array-formula'
  /** A table's header or totals cell, whose text must match the table definition. */
  | 'table-cell'
  | 'pivot-cell'
  /** Locked on a protected sheet. */
  | 'locked-cell'
  /** Not a complete formula with English function names and comma separators. */
  | 'invalid-formula'
  /** Reaches outside the workbook: another workbook, a server, a program or a data connection. */
  | 'unsafe-formula'
  /** Valid in a spreadsheet program, but not writable here: dynamic arrays, table references, 3-D references. */
  | 'unsupported-formula';
/** Why a whole workbook or sheet opens read-only. */
export type XlsxReadOnlyReason =
  /** The package has a digital signature, which any change would break. */
  | 'signed'
  /** Strict Open XML, which this editor reads but does not write. */
  | 'strict-format'
  /** The cell data has alternate content, cells without references or cells out of order. */
  | 'unsupported-markup';
export type XlsxRefusalCode =
  | 'invalid-option' | 'not-ready' | 'already-open' | 'busy' | 'read-only' | 'unsupported'
  | 'nothing-to-undo' | 'nothing-to-redo'
  | 'stale-revision' | 'stale-save' | 'aborted' | 'destroyed'
  /** Another file type, including `.xls`, `.xlsb`, `.ods` and password-protected workbooks. */
  | 'unsupported-format'
  | 'invalid-document' | 'resource-limit' | 'open-failed' | 'save-failed' | 'fetch-failed'
  | XlsxReadOnlyReason | XlsxCellRefusalCode;
export type XlsxResult<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; code: XlsxRefusalCode }>;
/** A refused edit names the zero-based failing item, or null when the request as a whole was refused. Nothing changed. */
export type XlsxEditResult =
  | Readonly<{ ok: true; value: XlsxEditReceipt }>
  | Readonly<{ ok: false; code: XlsxRefusalCode; index: number | null }>;

/** Zero-based. `sheet` is an index into `sheets()`, which leaves out hidden sheets and chart sheets. */
export interface XlsxCellAddress {
  readonly sheet: number;
  readonly row: number;
  readonly column: number;
}
/** Zero-based and inclusive at both ends. */
export interface XlsxRange {
  readonly sheet: number;
  readonly startRow: number;
  readonly startColumn: number;
  readonly endRow: number;
  readonly endColumn: number;
}
/** English function names and comma separators, without the leading `=`. */
export type XlsxFormula = Readonly<{ formula: string }>;
/** `YYYY-MM-DD`, optionally followed by `THH:MM` or `THH:MM:SS`. No time zone applies. */
export type XlsxDate = Readonly<{ date: string }>;
/**
 * A value to store. A string is always text, so data can never become a formula by accident;
 * `null` clears the cell. Text has at most 32,767 characters, a formula at most 8,192. An error is one of the
 * seven that every spreadsheet program knows, such as `#N/A`.
 */
export type XlsxCellValue = string | number | boolean | null | XlsxFormula | XlsxDate | Readonly<{ error: string }>;
export interface XlsxCellEdit extends XlsxCellAddress {
  readonly value: XlsxCellValue;
}
export type XlsxCellKind = 'blank' | 'text' | 'number' | 'date' | 'boolean' | 'error' | 'formula';

/** One cell as shown and as edited. */
export interface XlsxCell extends XlsxCellAddress {
  readonly kind: XlsxCellKind;
  /** The stored value; the formula for a formula cell, or null when that formula is hidden. */
  readonly value: XlsxCellValue;
  /** What to show, in the session's locale. A formula without a current result shows its formula text. */
  readonly display: string;
  /** Text for an editing field. `interpretInput()` turns it back into `value`. Empty for a hidden formula. */
  readonly editText: string;
  /** True for a formula whose result is unknown until a spreadsheet program has recalculated the file. */
  readonly stale: boolean;
  /** True for a formula that a protected sheet hides. */
  readonly formulaHidden: boolean;
  /** True while a number or a date is shown, also as the result of a formula. */
  readonly numeric: boolean;
  /** Null when the cell can be edited, else the reason to give. */
  readonly refusal: XlsxRefusalCode | null;
}
/** Only cells that exist in the workbook, in row order; every cell left out is blank. */
export interface XlsxCells {
  readonly revision: XlsxRevision;
  readonly range: XlsxRange;
  readonly cells: readonly XlsxCell[];
}
/** Zero-based and inclusive. */
export type XlsxSpan = Readonly<{ start: number; end: number }>;
export interface XlsxColumnLayout extends XlsxSpan {
  /** In characters of the default font, or null for the default width. */
  readonly width: number | null;
  readonly hidden: boolean;
}
export interface XlsxSheet {
  readonly index: number;
  readonly name: string;
  /** Rows and columns up to the last cell in use, including edits. */
  readonly rowCount: number;
  readonly columnCount: number;
  readonly frozenRows: number;
  readonly frozenColumns: number;
  /** True when the sheet refuses edits to its locked cells. */
  readonly protected: boolean;
  /** Set when no cell of this sheet can be edited. */
  readonly readOnlyReason: XlsxReadOnlyReason | null;
  readonly columns: readonly XlsxColumnLayout[];
  readonly hiddenRows: readonly XlsxSpan[];
  readonly merges: readonly XlsxRange[];
}
/** Every cell whose shown content may differ, including formulas that lost or regained a current result. */
export interface XlsxEditReceipt {
  readonly revision: XlsxRevision;
  readonly cells: readonly XlsxCellAddress[];
}
export interface XlsxAvailability {
  readonly enabled: boolean;
  /** Present exactly when disabled. */
  readonly reason?: XlsxRefusalCode;
}
export type XlsxCommand = 'undo' | 'redo' | 'save';
export interface XlsxSnapshot {
  readonly status: XlsxStatus;
  readonly activity: 'saving' | null;
  readonly revision: XlsxRevision | null;
  readonly dirty: boolean;
  /** The caller's own setting; see `readOnlyReason` for a restriction that comes from the workbook. */
  readonly readOnly: boolean;
  readonly readOnlyReason: XlsxReadOnlyReason | null;
  readonly locale: string;
  readonly kind: XlsxKind | null;
  /** The workbook contains macros. They are kept and never run. */
  readonly hasMacros: boolean;
  /** Hidden sheets are kept, and left out of `sheets()`. */
  readonly hiddenSheets: number;
  readonly commands: Readonly<Record<XlsxCommand, XlsxAvailability>>;
  readonly error: Readonly<{ code: XlsxRefusalCode }> | null;
}
/** Each value can only lower the ceiling in `XLSX_LIMITS`; a larger one is refused as `invalid-option`. */
export interface XlsxLimitOptions {
  readonly maxRows?: number;
  readonly maxColumns?: number;
  readonly maxCells?: number;
  readonly maxBytes?: number;
}
export interface XlsxSessionOptions extends XlsxLimitOptions {
  readonly readOnly?: boolean;
  /** A BCP 47 tag for shown and typed numbers and dates. Defaults to `en`. */
  readonly locale?: string;
}
export interface XlsxOpenOptions {
  /** An `AbortSignal` from any realm; a signal-like object is refused with `invalid-option`. */
  readonly signal?: AbortSignal;
}
export interface XlsxSerializationOptions extends XlsxOpenOptions {
  readonly expectedRevision?: XlsxRevision;
}
export interface XlsxSaveReceipt {
  readonly revision: XlsxRevision;
  /** Caller-owned copy. Object identity authenticates an acknowledgement. */
  readonly bytes: Uint8Array;
}
/** What a package contains, learned without reading its cells. */
export interface XlsxPackageInfo {
  readonly kind: XlsxKind;
  readonly hasMacros: boolean;
  readonly readOnlyReason: Extract<XlsxReadOnlyReason, 'signed' | 'strict-format'> | null;
}

/**
 * One workbook, edited without a DOM. Edits change only the cells they name; saving copies every other
 * part of the package unchanged. Formulas are never calculated: a formula that depends on an edit loses
 * its stored result, and a spreadsheet program recalculates it when it opens the saved file.
 */
export interface XlsxSession {
  /** Cached immutable state; unchanged reads have the same identity. */
  snapshot(): Readonly<XlsxSnapshot>;
  /** No initial callback. Read state before and after subscribing. */
  subscribe(listener: () => void): () => void;
  /** The bytes are copied before this returns. */
  open(bytes: Uint8Array, options?: XlsxOpenOptions): Promise<XlsxResult<XlsxRevision>>;
  /** Visible worksheets in workbook order. */
  sheets(): XlsxResult<readonly XlsxSheet[]>;
  readCells(range: XlsxRange): XlsxResult<XlsxCells>;
  /** Read typed text as this cell would take it: a formula, number, percentage, date, boolean or text. Changes nothing. */
  interpretInput(cell: XlsxCellAddress, text: string): XlsxResult<XlsxCellValue>;
  /**
   * Set up to 10,000 cells as one undoable step: all of them, or none. Naming a cell twice is refused.
   * Values that change nothing add no revision and no undo step.
   */
  setCells(edits: readonly XlsxCellEdit[], options?: { readonly expectedRevision?: XlsxRevision }): XlsxEditResult;
  /** Whether a command, or an edit of one cell, is available now. */
  can(action: XlsxCommand | XlsxCellAddress): XlsxAvailability;
  /** One history for the workbook, of up to 100 steps. */
  undo(): XlsxEditResult;
  redo(): XlsxEditResult;
  /** Applies at once. The history is kept and becomes available again with editing. */
  setReadOnly(readOnly: boolean): XlsxResult<void>;
  /** Changes how values are shown and typed text is read. Stored values are unchanged. */
  setLocale(locale: string): XlsxResult<void>;
  save(options?: XlsxSerializationOptions): Promise<XlsxResult<XlsxSaveReceipt>>;
  /** Export caller-owned bytes and preserve the current save receipt. */
  exportBytes(options?: XlsxSerializationOptions): Promise<XlsxResult<Uint8Array>>;
  /** Only the latest genuine receipt at the current revision can clear `dirty`. */
  acknowledgeSaved(receipt: XlsxSaveReceipt): XlsxResult<void>;
  destroy(): void;
}
