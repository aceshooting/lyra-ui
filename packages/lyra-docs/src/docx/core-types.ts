/** Leaf DOCX session value, command, edit, batch, formatting, search and receipt types. */

/** Lifecycle of one document session. Destruction is terminal. */
export type DocxStatus = 'idle' | 'opening' | 'ready' | 'error' | 'destroyed';
export type DocxCommand = 'bold' | 'italic' | 'underline' | 'strikethrough' | 'superscript' | 'subscript' | 'undo' | 'redo';
/** Word's text highlight palette (`w:highlight`); `none` removes highlighting. */
export type DocxHighlight =
  | 'yellow' | 'green' | 'cyan' | 'magenta' | 'blue' | 'red' | 'darkBlue' | 'darkCyan' | 'darkGreen'
  | 'darkMagenta' | 'darkRed' | 'darkYellow' | 'darkGray' | 'lightGray' | 'black' | 'none';
export type DocxAlignment = 'left' | 'center' | 'right' | 'justify';
/**
 * Formatting, simple table and selected inline-image actions. Style ids are at most 128 code units and must identify a document paragraph style.
 * Font families accept 1–64 Unicode letters, numbers, combining marks, spaces or - . + _.
 * Font sizes are 1–1638 points in half-point steps. Colors are #RRGGBB or auto; highlights use Word's named palette.
 * Line spacing is a multiple from 1 to 5 in 0.05 steps.
 * Links accept HTTP(S) without credentials, mailto or fragments, at most 2048 code units;
 * optional link text is at most 4096 code units and must be valid XML 1.0 text.
 * Other URL schemes, whitespace and controls are refused.
 */
export type DocxEdit =
  | Readonly<{ type: 'paragraph-style'; styleId: string }>
  | Readonly<{ type: 'alignment'; value: DocxAlignment }>
  | Readonly<{ type: 'toggle-list'; kind: 'bullet' | 'numbered' }>
  | Readonly<{ type: 'font-family'; family: string }>
  | Readonly<{ type: 'font-size'; points: number }>
  | Readonly<{ type: 'text-color'; color: string }>
  | Readonly<{ type: 'highlight'; color: DocxHighlight }>
  | Readonly<{ type: 'indent'; direction: 'increase' | 'decrease' }>
  | Readonly<{ type: 'line-spacing'; multiple: number }>
  | Readonly<{ type: 'clear-formatting' }>
  | Readonly<{ type: 'page-break' }>
  | Readonly<{ type: 'link'; href: string; text?: string }>
  | Readonly<{ type: 'remove-link' }>
  | DocxTableAction
  | DocxImageAction;
/** Border edges of the current cell; inside has no edges for a collapsed caret. */
export type DocxTableBorderTarget = 'all' | 'outside' | 'inside' | 'top' | 'bottom' | 'left' | 'right';
export type DocxTableBorderStyle = 'single' | 'dashed' | 'dotted' | 'double' | 'triple' | 'thick';
/** Simple, unnested table authoring. Inserted/grown tables are at most 20 by 20 cells. */
export type DocxTableAction =
  | Readonly<{ type: 'insert-table'; rows: number; columns: number }>
  | Readonly<{ type: 'insert-table-row'; where: 'above' | 'below' }>
  | Readonly<{ type: 'insert-table-column'; where: 'left' | 'right' }>
  | Readonly<{ type: 'delete-table-row' }>
  | Readonly<{ type: 'delete-table-column' }>
  | Readonly<{ type: 'delete-table' }>
  /** Repeat the first row as a header; false clears repeated-header flags. */
  | Readonly<{ type: 'table-header-row'; enabled: boolean }>
  | Readonly<{ type: 'table-cell-alignment'; value: 'top' | 'center' | 'bottom' }>
  /** A six-digit hex fill, or null to clear direct cell shading. */
  | Readonly<{ type: 'table-cell-shading'; color: string | null }>
  | Readonly<{ type: 'table-cell-borders'; target: DocxTableBorderTarget; style: 'none' }>
  /** Border width: 0.25–12 points in eighth-point steps; color: #RRGGBB or auto. */
  | Readonly<{ type: 'table-cell-borders'; target: DocxTableBorderTarget; style: DocxTableBorderStyle; widthPoints: number; color: string }>
  /** Total width: 15–1440 points in twentieth-point steps, at least 15 per column. Columns become equal widths. */
  | Readonly<{ type: 'table-width'; widthPoints: number }>;
/** Existing plain body inline images; resize uses 1–1440 points on each axis. CR and CRLF in a title or description are stored as LF. */
export type DocxImageAction =
  | Readonly<{ type: 'resize-image'; widthPoints: number; heightPoints: number }>
  | Readonly<{ type: 'image-description'; title: string; description: string }>
  | Readonly<{ type: 'delete-image' }>;
/** Copied actual dimensions. Advisory only; execution verifies canonical eligibility. */
export interface DocxImageContext {
  readonly widthPoints: number;
  readonly heightPoints: number;
}
/** Complete bounded XML text: title <=256 and description <=2048 UTF-16 code units. */
export interface DocxImageDescription {
  readonly title: string;
  readonly description: string;
}
export type DocxImageDirection = 'next' | 'previous';

/** One local raster image, copied synchronously when insertion starts. */
export interface DocxImageSource {
  readonly bytes: Uint8Array;
  readonly widthPoints: number;
  readonly heightPoints: number;
  readonly title?: string;
  readonly description?: string;
}
export interface DocxInsertImageOptions {
  readonly expectedRevision?: DocxRevision;
  readonly selection?: DocxSelectionLease;
  readonly signal?: AbortSignal;
}
/** Edits that apply to a paragraph wherever the caret is inside it; a targeted batch step accepts only these. */
export type DocxParagraphEdit = Extract<DocxEdit, { type: 'paragraph-style' | 'alignment' | 'line-spacing' }>;
/** Move an entire contiguous range of top-level body blocks at the batch's expected revision. */
export interface DocxMoveBlocksEdit {
  readonly type: 'move-blocks';
  /** Inclusive readFragment() block index. */
  readonly start: number;
  /** Exclusive readFragment() block index. */
  readonly end: number;
  /** Insert before this original block index; blockCount appends before final section properties. */
  readonly before: number;
}
/**
 * A body move is the sole step in its batch. Formatting batches can apply: paragraph edits, character formatting toggles and run formatting.
 * Lists and indentation remain single `execute()` actions.
 */
export type DocxBatchEdit =
  | DocxMoveBlocksEdit
  | DocxParagraphEdit
  | Exclude<DocxCommand, 'undo' | 'redo'>
  | Extract<DocxEdit, { type: 'font-family' | 'font-size' | 'text-color' | 'highlight' | 'clear-formatting' }>;
/** One ordered batch step. Without a target it applies to the selection left by earlier steps. */
export type DocxBatchStep =
  | Readonly<{ edit: DocxBatchEdit; target?: undefined }>
  /** A paragraph block id from `readFragment()` at the batch's expected revision; the caret moves to its start. */
  | Readonly<{ edit: DocxParagraphEdit; target: string }>;
export interface DocxBatchOptions {
  /** Required: the batch applies only to this revision, so a retried batch is never applied twice. */
  readonly expectedRevision: DocxRevision;
}
/**
 * A committed batch identifies its one new revision. A refusal names the zero-based failing `step`, or
 * null when the batch as a whole was refused; the document and revision are then unchanged.
 */
export type DocxBatchResult =
  | Readonly<{ ok: true; value: DocxRevision }>
  | Readonly<{ ok: false; code: DocxRefusalCode; step: number | null }>;
/** Rendered selection context, advisory only; execution checks canonical topology. */
export interface DocxTableContext {
  readonly rows: number;
  readonly columns: number;
  readonly rowIndex: number | null;
  readonly columnIndex: number | null;
}
/** Materialized, repainted or evicted pages in one presentation update. */
export type DocxPaintDetail = Readonly<{ revision: DocxRevision; pageIndexes: readonly number[] }>;
export type DocxRevision = Readonly<{ documentId: string; value: number }>;
export type DocxSource = Readonly<{ kind: 'blank' }> | Readonly<{ kind: 'docx'; bytes: Uint8Array }>;
export type DocxRefusalCode =
  | 'invalid-option' | 'invalid-mount' | 'not-ready' | 'already-open'
  | 'busy' | 'composing' | 'read-only' | 'unsupported' | 'no-selection'
  | 'stale-revision' | 'stale-selection' | 'stale-search' | 'stale-save'
  | 'aborted' | 'destroyed' | 'engine-unavailable' | 'invalid-document'
  | 'resource-limit' | 'external-resource' | 'open-failed' | 'save-failed' | 'engine-failed' | 'fetch-failed';
export type DocxResult<T> = Readonly<{ ok: true; value: T }> | Readonly<{ ok: false; code: DocxRefusalCode }>;

export interface DocxSessionOptions {
  readonly mount: HTMLElement;
  /** Fixed for the session; selection, focus and export remain available. */
  readonly readOnly?: boolean;
  /** Initial engine language; document language and authored content are unchanged. */
  readonly locale?: string;
  /** Translate engine messages without exposing engine-specific types. */
  readonly translate?: (key: string, values?: Record<string, string | number>) => string;
}
export interface DocxSelection {
  readonly version: number;
  readonly kind: 'none' | 'caret' | 'text' | 'other';
}
export interface DocxCommandAvailability {
  readonly enabled: boolean;
  /** Present exactly when disabled. */
  readonly reason?: DocxRefusalCode;
  /** Formatting state; omitted for history commands. */
  readonly active?: boolean | 'mixed';
}
/** Selection formatting. Null means the value cannot be derived, including mixed selections. */
export interface DocxFormatting {
  readonly paragraphStyleId: string | null;
  readonly alignment: DocxAlignment | null;
  readonly fontFamily: string | null;
  readonly fontSizePoints: number | null;
  /** Currently null: the document engine does not expose a public selection-color reader. */
  readonly color: string | null;
  readonly bulletList: boolean;
  readonly numberedList: boolean;
}
export interface DocxParagraphStyles {
  readonly items: readonly Readonly<{
    id: string;
    label: string;
    /** The style's effective heading level (1–9), or null for body text or unresolved metadata. */
    outlineLevel: number | null;
  }>[];
  readonly truncated: boolean;
}
export interface DocxFontFamilies {
  readonly items: readonly string[];
  readonly truncated: boolean;
}
export interface DocxSearchOptions {
  readonly matchCase?: boolean;
  readonly wholeWord?: boolean;
  /** Maximum returned matches, an integer from 1 to 100. Defaults to 100. */
  readonly limit?: number;
}
export interface DocxSearchMatch {
  /** Opaque id, valid only for this session's latest search at the same document revision. */
  readonly id: string;
  readonly text: string;
  /** At most 48 code units of context on either side. */
  readonly before: string;
  readonly after: string;
}
export interface DocxSearchResults {
  readonly revision: DocxRevision;
  readonly matches: readonly Readonly<DocxSearchMatch>[];
  readonly truncated: boolean;
}
export interface DocxSnapshot {
  readonly status: DocxStatus;
  readonly activity: 'saving' | 'inserting-image' | 'replacing-image' | null;
  readonly revision: DocxRevision | null;
  readonly dirty: boolean;
  readonly readOnly: boolean;
  readonly composing: boolean;
  readonly selection: DocxSelection;
  readonly formatting: DocxFormatting;
  readonly table: DocxTableContext | null;
  readonly image: DocxImageContext | null;
  readonly commands: Readonly<Record<DocxCommand, DocxCommandAvailability>>;
  readonly error: Readonly<{ code: DocxRefusalCode }> | null;
}
export interface DocxSelectionLease {
  /** Release retained selection; repeated calls are safe. Composition, a selection change or an edit also revokes it. */
  release(): void;
}
export interface DocxSerializationOptions {
  /** An `AbortSignal` from any realm; a signal-like object is refused with `invalid-option`. */
  signal?: AbortSignal;
  expectedRevision?: DocxRevision;
}
export interface DocxSaveReceipt {
  readonly revision: DocxRevision;
  /** Caller-owned copy. Object identity authenticates an acknowledgement. */
  readonly bytes: Uint8Array;
}
