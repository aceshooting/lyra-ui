import { nothing, type PropertyValues, type TemplateResult } from 'lit';
import { html, unsafeStatic } from 'lit/static-html.js';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { styleMap } from '@aceshooting/lyra-ui/utilities/style-map.js';
import { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { tag } from '@aceshooting/lyra-ui/utilities/prefix.js';
import { acquireAnnouncementSink, type AnnouncementSink } from '@aceshooting/lyra-ui/utilities/announcer.js';
import { formatNumber } from '@aceshooting/lyra-ui/utilities/format.js';
import { nextId } from '@aceshooting/lyra-ui/utilities/a11y.js';
import { createDocxSession } from './create-session.js';
import { isSubmitKey, loadDocumentControls, replacementSearchIndex } from './editor-controls.js';
import { internalDocxCharts, internalDocxParagraphIndexes, internalDocxSelectedImageElement, refreshInternalDocxTableLabels, setInternalDocxZoom } from './session.js';
import type { DocxChartPlacement } from './eigenpal-charts.js';
import type { DocxChartModel } from './chart-model.js';
import { DOCX_LIMITS } from './commands.js';
import { DOCX_COMMAND_CATALOG, buildDocxCommandAction, type DocxCommandDescriptor } from './command-catalog.js';
import type { LyraCommand } from '@aceshooting/lyra-ui/components/layout/command-palette/command-palette.class.js';
import type { DocxOutline, DocxDocumentInspection, DocxDocumentDiagnostic, DocxDocumentCapability, DocxFragment, DocxFragmentRequest, DocxSelectionBlock } from './document-inspection-types.js';
import { DOCX_REVIEW_LIMITS, type DocxReviewReport, type DocxReviewDecision } from './review-types.js';
import { captureTableToolIntent, tableInsertDraft } from './table-tools.js';
import {
  captureImageToolIntent, imageDescriptionDraft, imageDimensionDraft,
  imageRatioPartner, imageResizeDraft, imageResizeUnchanged,
} from './image-tools.js';
import { captureImageInsertionIntent, imageInsertionDefaults, imageInsertionDraft } from './image-insertion-tools.js';
import { AvailabilityMemo } from './availability-memo.js';
import { returnFocusAfterHide, trackDeferredFocusReturn } from './deferred-focus-return.js';
import { inspectDocxImageForInsertion } from './image-bytes.js';
import { fetchDocxBytesIn, type DocxDocumentLocation } from './remote-source.js';
import { isAbortSignal, isArrayBuffer, isUint8Array } from './realm-brands.js';
import { ownDataRecord } from './own-data-record.js';
import type {
  DocxAction, DocxCommand, DocxEdit, DocxRefusalCode, DocxResult, DocxRevision, DocxSaveReceipt, DocxSerializationOptions,
  DocxSelectionLease, DocxSession, DocxSnapshot, DocxSource, DocxSearchResults, DocxTableAction,
  DocxImageAction, DocxImageDescription, DocxImageDirection, DocxImageSource, DocxInsertImageOptions, DocxCommandAvailability,
  DocxPaintDetail, DocxHighlight, DocxBatchStep, DocxBatchOptions, DocxBatchResult,
} from './types.js';
import { observeParagraphPaint } from './paragraph-paint.js';
import { DOCX_EDITOR_STRINGS } from './strings.js';
import { styles } from './docx-editor.styles.js';
import { docxPaperTokens } from './docx-paper-tokens.styles.js';

/** Current document and the user interface that requested its replacement. */
export interface DocxFileRequestDetail {
  source: 'toolbar' | 'command-palette';
  currentRevision: DocxRevision | null;
}

interface DocxEditorEvents {
  'lr-new-request': CustomEvent<DocxFileRequestDetail>;
  'lr-open-request': CustomEvent<DocxFileRequestDetail>;
  'lr-paint': CustomEvent<DocxPaintDetail>;
  'lr-before-open': CustomEvent<{ kind: DocxSource['kind']; currentRevision: DocxRevision | null }>;
  'lr-ready': CustomEvent<{ revision: DocxRevision }>;
  'lr-change': CustomEvent<{ snapshot: Readonly<DocxSnapshot> | null }>;
  'lr-selection-change': CustomEvent<{ selection: DocxSnapshot['selection'] }>;
  'lr-error': CustomEvent<{ code: DocxRefusalCode }>;
  'lr-save': CustomEvent<{ receipt: DocxSaveReceipt }>;
}

const commandLabels = {
  bold: 'docxEditorBold',
  italic: 'docxEditorItalic',
  underline: 'docxEditorUnderline',
  strikethrough: 'docxEditorStrikethrough',
  superscript: 'docxEditorSuperscript',
  subscript: 'docxEditorSubscript',
  undo: 'docxEditorUndo',
  redo: 'docxEditorRedo',
} as const satisfies Record<DocxCommand, string>;
const toolIcons = {
  new: { path: 'M14 2H5v20h14V7z M14 2v6h5 M8 14h8 M12 10v8', label: 'docxEditorNew' },
  open: { path: 'M3 7V4h6l3 3h9v3 M3 7v13h16l3-10H7L3 20', label: 'docxEditorOpen' },
  save: { path: 'M3 3h15l3 3v15H3z M7 3v6h10V3 M7 21v-8h10v8', label: 'docxEditorSave' },
  commands: { path: 'M4 5h16v14H4z M7 9l3 3-3 3 M13 15h4', label: 'docxEditorCommands' },
  outline: { path: 'M4 5h3 M11 5h9 M4 12h3 M11 12h9 M4 19h3 M11 19h9', label: 'docxEditorOutline' },
  checks: { path: 'M4 4h16v16H4z M7 12l3 3 7-7', label: 'docxEditorChecks' },
  review: { path: 'M3 4h18v13H9l-6 4z M7 8h10 M7 12h7', label: 'docxEditorReview' },
  'table-format': { path: 'M3 3h18v18H3z M3 9h18 M3 15h18 M9 3v18 M15 3v18', label: 'docxEditorTableFormat' },
  'image-replace': { path: 'M3 3h18v18H3z M3 16l5-5 5 5 M15 7h5 M18 4l3 3-3 3', label: 'docxEditorReplaceImage' },
  'bold': { path: 'M6 4h7a4 4 0 0 1 0 8H6z M6 12h8a4 4 0 0 1 0 8H6z', label: 'docxEditorBold' },
  'italic': { path: 'M11 4h8 M5 20h8 M15 4 9 20', label: 'docxEditorItalic' },
  'underline': { path: 'M6 3v7a6 6 0 0 0 12 0V3 M4 21h16', label: 'docxEditorUnderline' },
  'undo': { path: 'M9 5 4 10l5 5 M4 10h10a6 6 0 0 1 6 6v3', label: 'docxEditorUndo' },
  'redo': { path: 'm15 5 5 5-5 5 M20 10H10a6 6 0 0 0-6 6v3', label: 'docxEditorRedo' },
  'strikethrough': { path: 'M4 12h16 M16 6.5C15 5 13.5 4 11.5 4 9 4 7 5.5 7 7.5c0 1.6 1 2.7 3 3.5 M8 17c1 2 2.6 3 4.8 3 2.5 0 4.2-1.4 4.2-3.4 0-1-.4-1.9-1.2-2.6', label: 'docxEditorStrikethrough' },
  'superscript': { path: 'M4 7l9 11 M13 7l-9 11 M16 4.5a2 2 0 1 1 3.6 1.2L16 10h4', label: 'docxEditorSuperscript' },
  'subscript': { path: 'M4 5l9 11 M13 5l-9 11 M16 14.5a2 2 0 1 1 3.6 1.2L16 20h4', label: 'docxEditorSubscript' },
  'clear-formatting': { path: 'M6 4h12 M12 4l-3 16 M15 13l6 6 M21 13l-6 6', label: 'docxEditorClearFormatting' },
  'text-color': { path: 'M6 16 12 3l6 13 M8.5 11h7', label: 'docxEditorTextColor' },
  'highlight': { path: 'M14 4l6 6-8 8H8v-4z M8 14l-4 4h5', label: 'docxEditorHighlight' },
  'indent-increase': { path: 'M3 5h18 M11 10h10 M11 14h10 M3 19h18 M3 9l4 3-4 3', label: 'docxEditorIndentIncrease' },
  'indent-decrease': { path: 'M3 5h18 M11 10h10 M11 14h10 M3 19h18 M7 9l-4 3 4 3', label: 'docxEditorIndentDecrease' },
  'line-spacing': { path: 'M11 6h10 M11 12h10 M11 18h10 M5 4v16 M2.5 6.5 5 4l2.5 2.5 M2.5 17.5 5 20l2.5-2.5', label: 'docxEditorLineSpacing' },
  'page-break': { path: 'M6 2v6h12V2 M6 22v-6h12v6 M2 12h3 M8 12h3 M13 12h3 M19 12h3', label: 'docxEditorPageBreak' },
  'alignment-left': { path: 'M4 5h16 M4 10h10 M4 15h16 M4 20h10', label: 'docxEditorAlignLeft' },
  'alignment-center': { path: 'M4 5h16 M7 10h10 M4 15h16 M7 20h10', label: 'docxEditorAlignCenter' },
  'alignment-right': { path: 'M4 5h16 M10 10h10 M4 15h16 M10 20h10', label: 'docxEditorAlignRight' },
  'alignment-justify': { path: 'M4 5h16 M4 10h16 M4 15h16 M4 20h16', label: 'docxEditorAlignJustify' },
  'list-bullet': { path: 'M9 6h12 M9 12h12 M9 18h12 M3 6h.01 M3 12h.01 M3 18h.01', label: 'docxEditorBullets' },
  'list-numbered': { path: 'M10 6h11 M10 12h11 M10 18h11 M3 3h1v6 M2 9h4 M2 14a2 2 0 1 1 4 0c0 1-4 3-4 5h4', label: 'docxEditorNumbering' },
  'link': { path: 'm10 13 4-4 M8 16l-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0 M14 8l2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0', label: 'docxEditorLink' },
  'find': { path: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6', label: 'docxEditorFind' },
  'image-insert': { path: 'M3 3h18v18H3z M3 16l5-5 5 5 3-3 5 5 M16 7h.01', label: 'docxEditorInsertImage' },
  'table-insert': { path: 'M3 3h18v18H3z M3 9h18 M3 15h18 M9 3v18 M15 3v18', label: 'docxEditorInsertTable' },
  'image-previous': { path: 'M5 5h14v14H5z M5 15l4-4 5 5 M16 9h.01 M3 12H0 M2 10l-2 2 2 2', label: 'docxEditorPreviousImage' },
  'image-next': { path: 'M5 5h14v14H5z M5 15l4-4 5 5 M16 9h.01 M21 12h3 M22 10l2 2-2 2', label: 'docxEditorNextImage' },
  'image-resize': { path: 'M14 3h7v7 M10 21H3v-7 M21 3l-7 7 M3 21l7-7', label: 'docxEditorResizeImage' },
  'image-description': { path: 'M3 4h18v16H3z M7 9h10 M7 13h10 M7 17h6', label: 'docxEditorDescribeImage' },
  'image-delete': { path: 'M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 11v6 M14 11v6', label: 'docxEditorDeleteImage' },
  'table-row-above': { path: 'M3 13h18v8H3z M12 3v7 M8.5 6.5h7', label: 'docxEditorTableRowAbove' },
  'table-row-below': { path: 'M3 3h18v8H3z M12 14v7 M8.5 17.5h7', label: 'docxEditorTableRowBelow' },
  'table-column-left': { path: 'M13 3h8v18h-8z M3 12h7 M6.5 8.5v7', label: 'docxEditorTableColumnLeft' },
  'table-column-right': { path: 'M3 3h8v18H3z M14 12h7 M17.5 8.5v7', label: 'docxEditorTableColumnRight' },
  'table-delete-row': { path: 'M3 8h18v8H3z M10 10l4 4 M14 10l-4 4', label: 'docxEditorTableDeleteRow' },
  'table-delete-column': { path: 'M8 3h8v18H8z M10 10l4 4 M14 10l-4 4', label: 'docxEditorTableDeleteColumn' },
  'table-delete-table': { path: 'M3 3h18v18H3z M3 9h18 M9 3v18 M13 13l6 6 M19 13l-6 6', label: 'docxEditorTableDelete' },
} as const;
/** Tools rendered only in a matching context own their tooltip next to the trigger. */
const contextualToolIcons = new Set<string>(['table-format', 'image-resize', 'image-description', 'image-delete', 'table-row-above',
  'table-row-below', 'table-column-left', 'table-column-right', 'table-delete-row', 'table-delete-column', 'table-delete-table']);
const isToolActivationKey = (event: KeyboardEvent): boolean =>
  (event.key === 'Enter' || event.key === ' ') && !event.isComposing && event.keyCode !== 229;
type EditorPopover = HTMLElement & { open: boolean; show(): Promise<void>; hide(options?: { focusTrigger?: boolean }): Promise<void> };
const imageHandles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
type ImageHandle = typeof imageHandles[number];
interface ImageFrame { left: number; top: number; width: number; height: number }
interface ImageClip extends ImageFrame { frame: ImageFrame }
interface ChartLayer {
  clip: ImageFrame;
  charts: readonly { placement: DocxChartPlacement; frame: ImageFrame; chrome?: number; measured?: boolean }[];
}
const liteChartTag = unsafeStatic(tag('lite-chart'));
/** Office's default series colors, so document charts look as their author saw them in Word. */
const officeSeriesColors = ['#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47'] as const;
interface ImageDrag {
  pointerId: number;
  handle: ImageHandle;
  x: number;
  y: number;
  start: ImageFrame;
  intent: NonNullable<ReturnType<typeof captureImageToolIntent>>;
}
type ToolIcon = keyof typeof toolIcons;
const fileToolNames = ['new', 'open', 'save'] as const;
type FileTool = typeof fileToolNames[number];
const defaultFileActions = fileToolNames.join(' ');
const permanentTooltipNames = (Object.keys(toolIcons) as ToolIcon[])
  .filter(name => !contextualToolIcons.has(name) && !fileToolNames.some(fileTool => fileTool === name));
const commands: readonly DocxCommand[] = ['bold', 'italic', 'underline', 'strikethrough', 'superscript', 'subscript'];
/** Word's standard text colors; the hex values are the document's own `w:color` vocabulary. */
const textColors = [
  ['#C00000', 'DarkRed'], ['#FF0000', 'Red'], ['#FFC000', 'Orange'], ['#FFFF00', 'Yellow'], ['#92D050', 'LightGreen'],
  ['#00B050', 'Green'], ['#00B0F0', 'LightBlue'], ['#0070C0', 'Blue'], ['#002060', 'DarkBlue'], ['#7030A0', 'Purple'],
  ['#000000', 'Black'], ['#7F7F7F', 'Gray'],
] as const;
/** Word's highlight palette, keyed by its `w:highlight` names. */
const highlightColors = [
  ['yellow', '#FFFF00', 'Yellow'], ['green', '#00FF00', 'BrightGreen'], ['cyan', '#00FFFF', 'Turquoise'],
  ['magenta', '#FF00FF', 'Pink'], ['blue', '#0000FF', 'Blue'], ['red', '#FF0000', 'Red'], ['darkBlue', '#000080', 'DarkBlue'],
  ['darkCyan', '#008080', 'Teal'], ['darkGreen', '#008000', 'Green'], ['darkMagenta', '#800080', 'Violet'],
  ['darkRed', '#800000', 'DarkRed'], ['darkYellow', '#808000', 'DarkYellow'], ['darkGray', '#808080', 'DarkGray'],
  ['lightGray', '#C0C0C0', 'LightGray'], ['black', '#000000', 'Black'],
] as const satisfies readonly (readonly [Exclude<DocxHighlight, 'none'>, string, string])[];
const lineSpacings = [1, 1.15, 1.5, 2, 2.5, 3] as const;
const zoomLevels = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export type DocxEditorZoom = number | 'fit';
export type DocxToolbarPlacement = 'inline' | 'layout';
export type DocxToolbarLayout = 'auto' | 'single-row' | 'two-rows';
export type DocxToolbarDensity = 'default' | 'compact';
export type DocxDocumentToolsPlacement = 'separate' | 'first-row';
/** `fit` or a factor from 0.25 to 4; anything else falls back to 100%. */
const zoomConverter = {
  fromAttribute(value: string | null): DocxEditorZoom {
    if (value === 'fit') return 'fit';
    const factor = Number(value);
    return value !== null && Number.isFinite(factor) && factor >= 0.25 && factor <= 4 ? factor : 1;
  },
  toAttribute(value: DocxEditorZoom): string { return String(value); },
};
const swatchPickerTag = unsafeStatic(tag('swatch-picker'));
const iconTag = unsafeStatic(tag('icon'));
const tooltipTag = unsafeStatic(tag('tooltip'));
const buttonTag = unsafeStatic(tag('button'));
const selectTag = unsafeStatic(tag('select'));
const optionTag = unsafeStatic(tag('option'));
const comboboxTag = unsafeStatic(tag('combobox'));
const numberInputTag = unsafeStatic(tag('number-input'));
const colorPickerTag = unsafeStatic(tag('color-picker'));
const popoverTag = unsafeStatic(tag('popover'));
const inputTag = unsafeStatic(tag('input'));
const checkboxTag = unsafeStatic(tag('checkbox'));
/** Controls the open document's panels and dialogs render, loaded on demand. */
const documentControls = ['checkbox', 'color-picker', 'swatch-picker', 'textarea'] as const;
const textareaTag = unsafeStatic(tag('textarea'));
const commandPaletteTag = unsafeStatic(tag('command-palette'));
type EditorCommandPalette = HTMLElement & { open: boolean; openPalette(): void; close(): void };
type DocumentPanel = 'outline' | 'checks' | 'review';
interface CommandIntent {
  session: DocxSession | null;
  revision: DocxRevision | null;
  selectionVersion: number;
  lease: DocxSelectionLease | null;
}
const alignments = ['left', 'center', 'right', 'justify'] as const;
const listKinds = ['bullet', 'numbered'] as const;
const tableActions = [
  ['row-above', { type: 'insert-table-row', where: 'above' }, 'docxEditorTableRowAbove'],
  ['row-below', { type: 'insert-table-row', where: 'below' }, 'docxEditorTableRowBelow'],
  ['column-left', { type: 'insert-table-column', where: 'left' }, 'docxEditorTableColumnLeft'],
  ['column-right', { type: 'insert-table-column', where: 'right' }, 'docxEditorTableColumnRight'],
  ['delete-row', { type: 'delete-table-row' }, 'docxEditorTableDeleteRow'],
  ['delete-column', { type: 'delete-table-column' }, 'docxEditorTableDeleteColumn'],
  ['delete-table', { type: 'delete-table' }, 'docxEditorTableDelete'],
] as const;
const maxInputBytes = DOCX_LIMITS.inputBytes;
const maxImageBytes = 4 * 1024 * 1024;
const maxRememberedAvailability = 256;
const errorMessages: Partial<Record<DocxRefusalCode, string>> = {
  'resource-limit': 'docxEditorErrorTooLarge', 'external-resource': 'docxEditorErrorExternal', 'fetch-failed': 'docxEditorErrorFetch',
  'invalid-document': 'docxEditorErrorInvalid', 'invalid-mount': 'docxEditorErrorMount',
  'engine-unavailable': 'docxEditorErrorEngine', destroyed: 'docxEditorDisconnected',
};
/**
 * Inner control events stay inside the editor, which documents only its own events: every composed
 * `lr-*` event the editor's own controls (buttons, fields, pickers, panels, tooltips, the command
 * palette, chart painters and icons) can raise. Events from consumer-slotted icons pass through.
 */
const innerEvents = ['lr-input', 'lr-input-settled', 'lr-change', 'lr-change-request', 'lr-show', 'lr-after-show', 'lr-hide',
  'lr-after-hide', 'lr-activate', 'lr-select', 'lr-filter', 'lr-create', 'lr-clear', 'lr-invalid', 'lr-checkbox-toggle-request',
  'lr-option-change', 'lr-options-request', 'lr-options-error', 'lr-source-error', 'lr-retry-request', 'lr-query-change',
  'lr-close', 'lr-close-request', 'lr-error', 'lr-load', 'lr-zoom', 'lr-category-activate', 'lr-datum-activate', 'lr-point-activate',
  'lr-legend-visibility-change', 'lr-legend-visibility-change-request', 'lr-source-category-select', 'lr-source-point-select'];
const stopEvent = (event: Event) => event.stopPropagation();
const chartDatasets = new WeakMap<DocxChartModel, readonly object[]>();
function datasets(model: DocxChartModel): readonly object[] {
  const known = chartDatasets.get(model);
  if (known) return known;
  const created = model.series.map((series, index) => ({ ...series, color: officeSeriesColors[index % officeSeriesColors.length] }));
  chartDatasets.set(model, created);
  return created;
}
type ImageInsertionPhase = 'idle' | 'reading' | 'draft' | 'dispatched';
const refused = <T>(code: DocxRefusalCode): DocxResult<T> => ({ ok: false, code });

/**
 * Experimental DOCX editing surface. The engine owns only the stable, empty light-DOM child
 * slotted into the document area. Import the companion's `docx/editor.css` separately for engine
 * content styling. A disconnect destroys the session, including undo history and selection;
 * callers reopen their own saved bytes after reconnect. Save returns bytes without persisting or
 * clearing dirty state; call `acknowledgeSaved()` after durable host persistence.
 *
 * @event lr-new-request - Cancelable New from the toolbar or command palette. Fires before confirmation or blank document creation.
 * @event lr-open-request - Cancelable Open from the toolbar or command palette. Fires before confirmation or the native file picker.
 * @event lr-before-open - Cancelable when a document with unsaved content would be replaced; an untouched or emptied single blank page is replaced without asking.
 * @event lr-paint - Materialized, repainted or evicted page indexes after painted body paragraphs receive their current data-lr-block-index.
 * @event lr-ready - A document finished opening.
 * @event lr-change - Session state or revision changed; no document bytes are included.
 * @event lr-selection-change - Selection kind or version changed.
 * @event lr-error - A normalized refusal code; no document contents are exposed. `destroyed` reports a session lost while connected.
 * @event lr-save - Explicit save completed; detail contains the save receipt and bytes.
 * @customElement lr-docx-editor
 * @slot document - Reserved for the component-owned, stable light-DOM engine mount.
 * @slot new-icon - Decorative icon for the new action; the editor retains its accessible name.
 * @slot open-icon - Decorative icon for the open action; the editor retains its accessible name.
 * @slot save-icon - Decorative icon for the save action; the editor retains its accessible name.
 * @slot commands-icon - Decorative icon for command discovery; the editor retains its accessible name.
 * @slot outline-icon - Decorative icon for the document outline; the editor retains its accessible name.
 * @slot checks-icon - Decorative icon for document checks; the editor retains its accessible name.
 * @slot review-icon - Decorative icon for document review; the editor retains its accessible name.
 * @slot image-replace-icon - Decorative icon for image replacement; the editor retains its accessible name.
 * @slot table-format-icon - Decorative icon for table formatting; the editor retains its accessible name.
 * @slot bold-icon - Decorative icon for the bold action; the editor retains its accessible name.
 * @slot italic-icon - Decorative icon for the italic action; the editor retains its accessible name.
 * @slot underline-icon - Decorative icon for the underline action; the editor retains its accessible name.
 * @slot undo-icon - Decorative icon for the undo action; the editor retains its accessible name.
 * @slot redo-icon - Decorative icon for the redo action; the editor retains its accessible name.
 * @slot alignment-left-icon - Decorative icon for the alignment left action; the editor retains its accessible name.
 * @slot alignment-center-icon - Decorative icon for the alignment center action; the editor retains its accessible name.
 * @slot alignment-right-icon - Decorative icon for the alignment right action; the editor retains its accessible name.
 * @slot alignment-justify-icon - Decorative icon for the alignment justify action; the editor retains its accessible name.
 * @slot list-bullet-icon - Decorative icon for the list bullet action; the editor retains its accessible name.
 * @slot list-numbered-icon - Decorative icon for the list numbered action; the editor retains its accessible name.
 * @slot link-icon - Decorative icon for the link action; the editor retains its accessible name.
 * @slot find-icon - Decorative icon for the find action; the editor retains its accessible name.
 * @slot image-insert-icon - Decorative icon for the image insert action; the editor retains its accessible name.
 * @slot table-insert-icon - Decorative icon for the table insert action; the editor retains its accessible name.
 * @slot image-previous-icon - Decorative icon for the image previous action; the editor retains its accessible name.
 * @slot image-next-icon - Decorative icon for the image next action; the editor retains its accessible name.
 * @slot strikethrough-icon - Decorative icon for the strikethrough action; the editor retains its accessible name.
 * @slot superscript-icon - Decorative icon for the superscript action; the editor retains its accessible name.
 * @slot subscript-icon - Decorative icon for the subscript action; the editor retains its accessible name.
 * @slot clear-formatting-icon - Decorative icon for the clear formatting action; the editor retains its accessible name.
 * @slot text-color-icon - Decorative icon for the text color action; the editor retains its accessible name.
 * @slot highlight-icon - Decorative icon for the highlight action; the editor retains its accessible name.
 * @slot indent-increase-icon - Decorative icon for the indent increase action; the editor retains its accessible name.
 * @slot indent-decrease-icon - Decorative icon for the indent decrease action; the editor retains its accessible name.
 * @slot line-spacing-icon - Decorative icon for the line spacing action; the editor retains its accessible name.
 * @slot page-break-icon - Decorative icon for the page break action; the editor retains its accessible name.
 * @slot image-resize-icon - Decorative icon for the image resize action; the editor retains its accessible name.
 * @slot image-description-icon - Decorative icon for the image description action; the editor retains its accessible name.
 * @slot image-delete-icon - Decorative icon for the image delete action; the editor retains its accessible name.
 * @slot table-row-above-icon - Decorative icon for the table row above action; the editor retains its accessible name.
 * @slot table-row-below-icon - Decorative icon for the table row below action; the editor retains its accessible name.
 * @slot table-column-left-icon - Decorative icon for the table column left action; the editor retains its accessible name.
 * @slot table-column-right-icon - Decorative icon for the table column right action; the editor retains its accessible name.
 * @slot table-delete-row-icon - Decorative icon for the table delete row action; the editor retains its accessible name.
 * @slot table-delete-column-icon - Decorative icon for the table delete column action; the editor retains its accessible name.
 * @slot table-delete-table-icon - Decorative icon for the table delete table action; the editor retains its accessible name.
 * @cssprop --lr-docx-editor-viewport-bg - Background around document pages. Defaults to the neutral quiet fill.
 * @cssprop --lr-docx-editor-document-max-block-size - Document scroll viewport maximum block size; defaults to 30rem. Set a valid length or none to let the document grow. At a fixed zoom, pages keep their scale and scroll horizontally in narrower allocations; zoom="fit" follows the width.
 * @cssprop --lr-docx-editor-tool-border - Border color for quiet and filled toolbar icon controls. Defaults to the inherited button theme. Mixed-state outlines and dialog or panel text actions keep their own borders.
 * @cssprop --lr-docx-editor-tool-size - Size of toolbar icon controls and target height of the three formatting fields.
 * @cssprop --lr-docx-editor-tool-icon-size - Size of toolbar glyphs and their decorative slots.
 * @cssprop --lr-docx-editor-tool-gap - Spacing between neighboring toolbar controls.
 * @cssprop --lr-docx-editor-group-gap - Spacing between toolbar groups.
 * @cssprop --lr-docx-editor-paragraph-style-inline-size - Width of the toolbar paragraph style picker.
 * @cssprop --lr-docx-editor-font-family-inline-size - Width of the toolbar font family picker.
 * @cssprop --lr-docx-editor-font-size-inline-size - Width of the toolbar font size field.
 * @csspart base - The root editor surface.
 * @csspart toolbar-area - Toolbar and navigation controls. A separately placeable grid or flex item in layout mode.
 * @csspart workspace - Document panels, editing surface and status. A separately placeable grid or flex item in layout mode.
 * @csspart toolbar-first-row - File, history and insertion tools, followed by navigation controls with first-row placement.
 * @csspart toolbar - File and formatting controls.
 * @csspart file-actions - New, Open and Save controls.
 * @csspart new-button - Creates a blank document.
 * @csspart open-button - Opens the local file picker.
 * @csspart save-button - Requests explicit serialization.
 * @csspart file-input - Native local DOCX file picker.
 * @csspart format-actions - Formatting and history controls.
 * @csspart format-button - One formatting or history control, identified by data-command.
 * @csspart editing-tools - Paragraph, alignment, list, font, color and link tools.
 * @csspart paragraph-style - Actual styles offered by the current document.
 * @csspart alignment-actions - Four paragraph alignment actions.
 * @csspart list-actions - Bullet and numbered list actions.
 * @csspart edit-button - One alignment, list, indent, clear-formatting or page-break action, identified by data-edit.
 * @csspart font-family - Font family picker with on-demand suggestions.
 * @csspart font-size - Font size field in points.
 * @csspart text-color - Opens the text color panel; its bar shows the last applied color, never an inferred current one.
 * @csspart text-color-popover - Text color panel.
 * @csspart text-color-swatches - Word's standard text colors; a click or Enter applies and closes.
 * @csspart text-color-custom - Inline custom color picker; each committed change applies.
 * @csspart color-auto - Applies automatic authored text color.
 * @csspart highlight - Opens the highlight panel; its bar shows the last applied highlight.
 * @csspart highlight-popover - Highlight panel.
 * @csspart highlight-swatches - Word's highlight palette; a click or Enter applies and closes.
 * @csspart highlight-none - Removes highlighting.
 * @csspart line-spacing - Opens the line spacing panel.
 * @csspart line-spacing-popover - Line spacing panel.
 * @csspart line-spacing-options - Line spacing choices.
 * @csspart line-spacing-option - One line spacing multiple, identified by data-value.
 * @csspart link-popover - URL and optional text editor.
 * @csspart link-trigger - Opens the link editor.
 * @csspart link-fields - Link form contents.
 * @csspart link-href - URL field.
 * @csspart link-text - Optional replacement text field.
 * @csspart link-actions - Apply, remove and cancel controls.
 * @csspart link-apply - Applies a validated link.
 * @csspart link-remove - Removes the current link.
 * @csspart link-cancel - Closes the link editor.
 * @csspart table-tools - Table insertion and contextual editing controls.
 * @csspart table-insert-popover - Table dimensions dialog.
 * @csspart table-insert-trigger - Opens the table insertion dialog.
 * @csspart table-fields - Table dimension fields and controls.
 * @csspart table-rows - Requested row count, from 1 to 20.
 * @csspart table-columns - Requested column count, from 1 to 20.
 * @csspart table-hint - Dimension limits or stale-selection guidance.
 * @csspart table-dialog-actions - Insert and cancel controls.
 * @csspart table-insert-apply - Inserts the requested rectangular table.
 * @csspart table-insert-cancel - Cancels table insertion.
 * @csspart table-context - Current table dimensions and available cell coordinates.
 * @csspart table-actions - Contextual row, column and whole-table actions.
 * @csspart table-button - A table action, identified by data-table-action.
 * @csspart image-tools - Image navigation and contextual existing inline-image controls.
 * @csspart image-previous - Selects the previous eligible body image, wrapping at the start.
 * @csspart image-next - Selects the next eligible body image, wrapping at the end.
 * @csspart image-navigation-status - Feedback when no eligible image is available.
 * @csspart chart - A bar, column, line or area chart painted from its document's cached values over the engine placeholder, identified by data-chart-type. Other chart kinds keep the placeholder.
 * @csspart image-frame - Selection frame painted over the selected editable image.
 * @csspart image-handle - One pointer resize handle, identified by data-handle (nw, n, ne, e, se, s, sw, w). Corners keep the aspect ratio; Shift inverts that.
 * @csspart image-size - Live dimensions shown while a resize handle is dragged.
 * @csspart image-resize-popover - Image dimensions dialog.
 * @csspart image-resize-trigger - Opens the image resize dialog; its name and tooltip include the selected dimensions.
 * @csspart image-resize-fields - Dimension fields, ratio option and controls.
 * @csspart image-width - Requested width in points.
 * @csspart image-height - Requested height in points.
 * @csspart image-ratio - Preserve the captured original aspect ratio.
 * @csspart image-resize-hint - Dimension limits or stale-selection guidance.
 * @csspart image-resize-actions - Resize Apply and Cancel controls.
 * @csspart image-resize-apply - Applies both image dimensions as one edit.
 * @csspart image-resize-cancel - Cancels resizing.
 * @csspart image-description-popover - Image title and description dialog.
 * @csspart image-description-trigger - Opens the image description dialog.
 * @csspart image-description-fields - Metadata fields and controls.
 * @csspart image-title - Bounded image title field.
 * @csspart image-description - Bounded multiline description field.
 * @csspart image-description-hint - Metadata guidance or stale-selection guidance.
 * @csspart image-description-actions - Metadata Apply and Cancel controls.
 * @csspart image-description-apply - Applies both metadata fields as one edit.
 * @csspart image-description-cancel - Cancels description editing.
 * @csspart image-delete - Deletes the originally selected image as one edit.
 * @csspart image-insert-trigger - Opens the local image picker at the original caret.
 * @csspart image-insert-dialog - Local image dimensions and description dialog.
 * @csspart image-insert-file - Native local image picker.
 * @csspart image-insert-fields - Local image draft and controls.
 * @csspart image-insert-width - Requested insertion width in points.
 * @csspart image-insert-height - Requested insertion height in points.
 * @csspart image-insert-ratio - Preserve the original encoded image ratio.
 * @csspart image-insert-title - Optional bounded title.
 * @csspart image-insert-description - Optional bounded multiline description.
 * @csspart image-insert-hint - Supported formats, size guidance or stale-intent feedback.
 * @csspart image-insert-actions - Insert and Cancel controls.
 * @csspart image-insert-apply - Inserts the original local image at the retained caret.
 * @csspart image-insert-cancel - Cancels picking, reading or editing a local image draft.
 * @csspart image-insert-status - Local image preparation or refusal feedback.
 * @csspart navigation-tools - Stable command, navigation, review and image replacement bar.
 * @csspart document-panel-toggle - Opens a document metadata or review panel.
 * @csspart outline-toggle - Opens or closes the document outline.
 * @csspart checks-toggle - Opens or closes the document checks.
 * @csspart review-toggle - Opens the review panel.
 * @csspart document-panel - Outline, checks or review panel.
 * @csspart document-panel-heading - Programmatically focused panel heading.
 * @csspart document-panel-header - Panel title, refresh and close controls.
 * @csspart document-panel-refresh - Refreshes the current bounded report.
 * @csspart document-panel-close - Closes the current panel.
 * @csspart document-panel-content - Scrollable bounded panel content.
 * @csspart document-panel-limit - Report truncation notice.
 * @csspart document-target - Navigates to an authentic outline heading.
 * @csspart outline-items - Document heading list.
 * @csspart inspection-scope - Body metadata check scope.
 * @csspart inspection-items - Body metadata diagnostics.
 * @csspart inspection-capabilities - Explicit preservation, rendering and editing facts.
 * @csspart diagnostic-target - Navigates to an authentic diagnostic location.
 * @csspart review-draft - Explicit review author and comment inputs.
 * @csspart review-author - Author name stored with new review content.
 * @csspart review-text - Bounded comment or reply text.
 * @csspart review-submit - Adds a comment or reply.
 * @csspart review-reply-cancel - Cancels reply mode.
 * @csspart review-track - Starts or stops tracked changes.
 * @csspart review-unsupported - Unsupported review content notice.
 * @csspart review-items - Copied comments and tracked changes.
 * @csspart review-item-text - Plain review text.
 * @csspart review-actions - Review item actions.
 * @csspart review-target - Navigates to an authentic review item.
 * @csspart review-reply - Chooses the comment to reply to.
 * @csspart review-decision - Accepts, rejects, resolves, reopens or deletes the authentic item.
 * @csspart table-format-popover - Original-table formatting dialog.
 * @csspart table-format-trigger - Opens table formatting.
 * @csspart table-format-fields - Requested table formatting values.
 * @csspart table-format-actions - Formatting actions.
 * @csspart table-header-on - Marks the first row as header.
 * @csspart table-header-off - Removes repeated header markers.
 * @csspart table-vertical - Requested vertical cell alignment.
 * @csspart table-alignment-apply - Applies cell alignment.
 * @csspart table-shading - Requested direct cell shading.
 * @csspart table-shading-apply - Applies cell shading.
 * @csspart table-shading-clear - Clears direct shading.
 * @csspart table-width - Requested equally distributed total table width.
 * @csspart table-width-apply - Applies total width.
 * @csspart table-border-target - Borders to change.
 * @csspart table-border-style - Requested border style.
 * @csspart table-border-width - Requested border width.
 * @csspart table-border-color - Requested border color.
 * @csspart table-border-apply - Applies borders.
 * @csspart image-replace-trigger - Opens the byte replacement file picker.
 * @csspart image-replace-file - Native replacement image file picker.
 * @csspart image-replace-status - Localized replacement progress or refusal.
 * @csspart commands-button - Opens editor-scoped searchable commands.
 * @csspart command-palette - Searchable command surface.
 * @csspart find-results - Numbered bounded context excerpts.
 * @csspart find-match - Selects a current revision-scoped search result.
 * @csspart find-current - Current selected match position.
 * @csspart find - On-demand search and single-match replacement surface.
 * @csspart find-toggle - Opens and closes the find surface.
 * @csspart find-query - Search query field.
 * @csspart find-match-case - Case-sensitive option.
 * @csspart find-whole-word - Whole-word option.
 * @csspart find-submit - Runs a bounded search.
 * @csspart find-count - Match count and truncation notice.
 * @csspart find-previous - Selects the previous match.
 * @csspart find-next - Selects the next match.
 * @csspart find-replace - Replacement text field.
 * @csspart find-replace-button - Replaces one selected match.
 * @csspart confirm - Dirty document replacement confirmation.
 * @csspart discard-button - Confirms replacement of unsaved content.
 * @csspart keep-button - Cancels replacement of unsaved content.
 * @csspart document - Scrollable engine surface.
 * @csspart error - Localized load or save failure, naming size, external-content or unsupported-content refusals.
 * @csspart edit-error - Localized editing refusal.
 * @csspart status - Filename and current document state.
 * @csspart filename - The local file name or untitled fallback.
 * @csspart state - Current load, dirty or save state.
 * @csspart zoom - Page zoom select: Fit width or a percentage.
 * @csspart text-color-fields - Field group inside the text colour dialog.
 * @csspart highlight-fields - Field group inside the highlight colour dialog.
 */
export class LyraDocxEditor extends LyraElement<DocxEditorEvents> {
  static override styles = [LyraElement.styles, docxPaperTokens, styles];

  /** The editor's English defaults, after `strings` overrides and registered locales, resolved in one lookup. */
  protected static readonly defaultStrings = DOCX_EDITOR_STRINGS;

  /** Applied when the next document is opened. The session fixes this value at creation. */
  @property({ type: Boolean, attribute: 'read-only', reflect: true }) readOnly = false;

  /** Expose the toolbar area and workspace as items in the parent layout, or keep them together inline. */
  @property({ attribute: 'toolbar-placement', reflect: true, useDefault: true }) toolbarPlacement: DocxToolbarPlacement = 'inline';

  /** Fit both tool rows together when space permits, or explicitly choose one or two rows. */
  @property({ attribute: 'toolbar-layout', reflect: true, useDefault: true }) toolbarLayout: DocxToolbarLayout = 'auto';

  /** Spacing and sizing of toolbar and navigation controls. */
  @property({ reflect: true, useDefault: true }) density: DocxToolbarDensity = 'default';

  /** Space-separated toolbar buttons in the order New, Open, Save. An empty list hides the group. */
  @property({ attribute: 'file-actions', reflect: true, useDefault: true }) fileActions = 'new open save';

  /** Place document navigation tools above the toolbar or after insertion tools in its first row. */
  @property({ attribute: 'document-tools-placement', reflect: true, useDefault: true }) documentToolsPlacement: DocxDocumentToolsPlacement = 'separate';

  /** Page zoom: `fit` follows the available width, or a factor from 0.25 to 4. Presentation only. */
  @property({ reflect: true, converter: zoomConverter }) zoom: DocxEditorZoom = 1;
  private appliedZoom: { session: DocxSession; zoom: DocxEditorZoom } | null = null;

  @state() private currentSnapshot: Readonly<DocxSnapshot> | null = null;
  @state() private filename = '';
  @state() private localError: DocxRefusalCode | null = null;
  @state() private openingFile = false;
  @state() private wasDisconnected = false;
  @state() private pendingAction: 'new' | 'open' | null = null;
  private dispatchingFileRequest = false;
  @state() private toolbarKey = 'bold';
  @state() private paragraphStyleItems: readonly { id: string; label: string }[] = [];
  @state() private fontFamilyItems: readonly string[] = [];
  @state() private findOpen = false;
  @state() private commandsOpen = false;
  private commandIntent: CommandIntent | null = null;
  private commandRows: readonly LyraCommand[] = [];
  private commandSources = new Map<LyraCommand, DocxCommandDescriptor>();
  private selectedCommand: DocxCommandDescriptor | null = null;
  private selectedFileSequence = 0;
  private commandGeneration = 0;
  @state() private documentPanel: DocumentPanel | null = null;
  @state() private outlineReport: DocxOutline | null = null;
  @state() private inspectionReport: DocxDocumentInspection | null = null;
  @state() private reviewReport: DocxReviewReport | null = null;
  @state() private reviewAuthor = '';
  @state() private reviewText = '';
  @state() private reviewReplyId: string | null = null;
  @state() private reviewHadTextSelection = false;
  private reviewIntent: CommandIntent | null = null;
  private documentPanelGeneration = 0;
  private reviewOpenedByPointer = false;
  private cancelDocumentPanelFocus: (() => void) | null = null;
  @state() private searchResults: DocxSearchResults | null = null;
  @state() private searchIndex = -1;
  @state() private query = '';
  @state() private matchCase = false;
  @state() private wholeWord = false;
  @state() private replacement = '';
  @state() private linkHref = '';
  @state() private linkText = '';
  @state() private editError: DocxRefusalCode | null = null;
  /** Word-style split color tools remember the last applied value; the engine cannot report the current one. */
  @state() private lastTextColor = '#FF0000';
  @state() private lastHighlight: Exclude<DocxHighlight, 'none'> = 'yellow';
  /** The trigger whose panel is open; its tooltip stays quiet until the panel closes. */
  @state() private openPanelTrigger: string | null = null;
  @state() private tableRows = '2';
  @state() private tableColumns = '2';
  @state() private tableDialogOpen = false;
  private tableIntent: ReturnType<typeof captureTableToolIntent> = null;
  private tableDialogGeneration = 0;
  private cancelTableFocusReturn: (() => void) | null = null;
  private tableLabelState: { session: DocxSession; row: string; column: string } | null = null;
  @state() private tableFormattingOpen = false;
  @state() private tableVertical: 'top' | 'center' | 'bottom' = 'top';
  @state() private tableShading = '';
  @state() private tableWidth = '';
  @state() private tableBorderTarget: 'all' | 'outside' | 'inside' | 'top' | 'bottom' | 'left' | 'right' = 'all';
  @state() private tableBorderStyle: 'none' | 'single' | 'dashed' | 'dotted' | 'double' | 'triple' | 'thick' = 'single';
  @state() private tableBorderWidth = '1';
  @state() private tableBorderColor = 'auto';
  private tableFormattingIntent: ReturnType<typeof captureTableToolIntent> = null;
  @state() private imageDialog: 'resize' | 'description' | null = null;
  @state() private imageWidth = '';
  @state() private imageHeight = '';
  @state() private imageKeepRatio = true;
  @state() private imageTitle = '';
  @state() private imageDescriptionText = '';
  @state() private imageNavigationEmpty = false;
  private imageIntent: ReturnType<typeof captureImageToolIntent> = null;
  private imageDialogGeneration = 0;
  private cancelImageFocusReturn: (() => void) | null = null;
  @state() private insertionPhase: ImageInsertionPhase = 'idle';
  @state() private insertionWidth = '';
  @state() private insertionHeight = '';
  @state() private insertionKeepRatio = true;
  @state() private insertionTitle = '';
  @state() private insertionDescription = '';
  @state() private insertionError: DocxRefusalCode | null = null;
  private insertionIntent: ReturnType<typeof captureImageInsertionIntent> = null;
  private insertionDefaults: ReturnType<typeof imageInsertionDefaults> = null;
  private insertionBytes: Uint8Array | null = null;
  private insertionGeneration = 0;
  private insertionAwaitingPicker = false;
  private cancelInsertionFocusReturn: (() => void) | null = null;
  @state() private imageReplacementPhase: 'idle' | 'reading' | 'replacing' | 'done' | 'error' = 'idle';
  @state() private imageReplacementError: DocxRefusalCode | null = null;
  private imageReplacementIntent: CommandIntent | null = null;
  private imageReplacementGeneration = 0;
  private imageReplacementAbort: AbortController | null = null;

  private mount: HTMLDivElement | null = null;
  private hint: HTMLSpanElement | null = null;
  private lastUsable = new Map<string, boolean>();
  private readonly availabilityMemo = new AvailabilityMemo<DocxCommandAvailability>();
  private colorItems: { key: string; text: readonly object[]; highlight: readonly object[] } | null = null;
  private session: DocxSession | null = null;
  private paragraphPaint: ReturnType<typeof observeParagraphPaint> | null = null;
  private unsubscribeSession: (() => void) | null = null;
  private toolbarSelection: DocxSelectionLease | null = null;
  @state() private openInProgress = false;
  private sourceReadSequence = 0;
  /** Cancels the in-flight `openUrl()` request when a newer source supersedes it. */
  private remoteLoad: AbortController | null = null;
  private politeSink: AnnouncementSink | null = null;
  private assertiveSink: AnnouncementSink | null = null;
  private announcementsArmed = false;
  private pickerFocusReturn = false;
  @state() private imageClip: ImageClip | null = null;
  @state() private imagePreview: (ImageFrame & { widthPoints: number; heightPoints: number }) | null = null;
  private imageDrag: ImageDrag | null = null;
  private imageFrameRequest = 0;
  /** The session that last requested the chart painter, so a frame never requests it twice. */
  private chartControlSession: DocxSession | null = null;
  private imageFrameObserver: ResizeObserver | null = null;
  private observedImage: HTMLElement | null = null;
  @state() private chartLayer: ChartLayer | null = null;
  private surfaceObserver: ResizeObserver | null = null;
  private observedSurface: Element | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    this.politeSink = acquireAnnouncementSink('polite', { document: this.ownerDocument, source: this });
    this.assertiveSink = acquireAnnouncementSink('assertive', { document: this.ownerDocument, source: this });
    if (!this.mount) {
      const mount = this.ownerDocument.createElement('div'), hint = this.ownerDocument.createElement('span');
      mount.slot = 'document';
      mount.setAttribute('role', 'document');
      mount.setAttribute('aria-label', this.editorLabel());
      mount.setAttribute('aria-keyshortcuts', 'Alt+F10');
      hint.id = nextId('lr-docx-editor-hint');
      hint.hidden = true;
      hint.textContent = this.localize('docxEditorShortcut');
      mount.setAttribute('aria-describedby', hint.id);
      this.mount = mount;
      this.hint = hint;
      this.append(mount, hint);
    }
    for (const type of innerEvents) this.renderRoot.addEventListener(type, this.stopInnerEvent);
    this.mount.addEventListener('pointerdown', this.onDocumentPress, true);
    this.addEventListener('keydown', this.onHostKeyDown, { capture: true });
    this.addEventListener('scroll', this.scheduleImageFrame, { capture: true, passive: true });
  }

  override disconnectedCallback(): void {
    this.supersedeSource();
    for (const type of innerEvents) this.renderRoot.removeEventListener(type, this.stopInnerEvent);
    this.stopImageFieldScroll?.();
    this.stopImageFieldScroll = undefined;
    for (const cancel of [...this.activeFocusReturns]) cancel();
    this.activeFocusReturns.clear();
    this.mount?.removeEventListener('pointerdown', this.onDocumentPress, true);
    this.removeEventListener('keydown', this.onHostKeyDown, { capture: true });
    this.removeEventListener('scroll', this.scheduleImageFrame, { capture: true });
    this.cancelImageDrag();
    this.ownerDocument.defaultView?.cancelAnimationFrame(this.imageFrameRequest);
    this.imageFrameRequest = 0;
    this.imageFrameObserver?.disconnect();
    this.imageFrameObserver = null;
    this.observedImage = null;
    this.imageClip = null;
    this.surfaceObserver?.disconnect();
    this.surfaceObserver = null;
    this.observedSurface = null;
    this.chartLayer = null;
    this.disposeSession();
    this.mount?.remove();
    this.mount = null;
    this.hint?.remove();
    this.hint = null;
    this.currentSnapshot = null;
    this.openInProgress = false;
    this.openingFile = false;
    this.localError = null;
    this.wasDisconnected = true;
    this.pendingAction = null;
    this.clearEditingDrafts();
    this.emit('lr-change', { snapshot: null });
    this.politeSink?.release();
    this.politeSink = null;
    this.assertiveSink?.release();
    this.assertiveSink = null;
    this.announcementsArmed = false;
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    // Open palette rows follow a new catalog in this same update rather than a second one.
    if (this.commandsOpen && (changed.has('strings') || changed.has('locale'))) this.refreshCommands();
    // Reflow can synchronously publish a selection snapshot. Render it in this update.
    this.applyZoom();
  }

  protected override update(changed: PropertyValues<this>): void {
    const focused = changed.has('documentToolsPlacement') ? this.ownFocus() : null;
    const navigationTool = focused?.closest('[part="navigation-tools"]') ? focused : null;
    super.update(changed);
    // Switching rows recreates this control. Return focus only when nothing else claimed it.
    if (navigationTool?.id && !navigationTool.isConnected) {
      const replacement = this.shadowRoot?.getElementById(navigationTool.id) as LyraElement | null;
      const owner = this.session, sequence = this.sourceReadSequence, document = this.ownerDocument;
      if (replacement) void replacement.updateComplete.then(() => {
        let active: Element | null = document.activeElement;
        while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
        const focusLost = !active || active === document.body || active === document.documentElement;
        if (this.commandOwnerCurrent(owner, sequence) && this.ownerDocument === document &&
            this.shadowRoot?.contains(replacement) && focusLost) replacement.focus();
      });
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    this.refreshTableLabels();
    const keys = changed as Map<PropertyKey, unknown>;
    const overlayOnly = [...keys.keys()].every(key => key === 'imageClip' || key === 'chartLayer');
    if (!overlayOnly || (keys.has('chartLayer') && this.chartLayer?.charts.some(chart => !chart.measured))) this.scheduleImageFrame();
    const current = this.renderRoot.querySelector<HTMLElement>(`[data-tool-key="${this.toolbarKey}"]`);
    if (!current || !this.enabledToolbarButtons([current]).length) {
      const first = this.enabledToolbarButtons()[0];
      if (first) this.toolbarKey = first.getAttribute('data-tool-key') ?? 'bold';
    }
    this.mount?.setAttribute('aria-label', this.editorLabel());
    if (this.hint) this.hint.textContent = this.localize('docxEditorShortcut');
    if (!this.announcementsArmed && this.wasDisconnected)
      this.politeSink?.announce(this.localize('docxEditorDisconnected'));
    this.announcementsArmed = true;
  }

  /** Current immutable session state, or null before opening and after disconnect. */
  snapshot(): Readonly<DocxSnapshot> | null { return this.currentSnapshot; }

  private editorLabel(): string {
    return this.getAttribute('aria-label') ?? this.localize('docxEditorLabel');
  }

  private disposeSession(): void {
    this.cancelImageDrag();
    this.toolbarSelection?.release();
    this.toolbarSelection = null;
    this.paragraphPaint?.disconnect();
    this.paragraphPaint = null;
    this.unsubscribeSession?.();
    this.unsubscribeSession = null;
    this.session?.destroy();
    this.session = null;
    this.appliedZoom = null;
    this.lastUsable.clear();
    this.mount?.replaceChildren();
    this.clearEditingDrafts();
  }

  private clearEditingDrafts(): void {
    this.resetImageReplacement();
    this.resetCommands();
    this.closeDocumentPanel();
    this.outlineReport = null;
    this.inspectionReport = null;
    this.reviewReport = null;
    this.reviewText = '';
    this.resetImageInsertion();
    this.imageDialogGeneration++;
    this.cancelImageFocusReturn?.();
    this.releaseImageIntent();
    this.imageDialog = null;
    this.imageWidth = '';
    this.imageHeight = '';
    this.imageKeepRatio = true;
    this.imageTitle = '';
    this.imageDescriptionText = '';
    this.imageNavigationEmpty = false;
    for (const kind of ['resize', 'description'] as const) void this.imagePopover(kind)?.hide({ focusTrigger: false });
    this.tableDialogGeneration++;
    this.tableFormattingIntent?.release();
    this.tableFormattingIntent = null;
    this.tableFormattingOpen = false;
    void this.findEditorPopover('table-format-popover')?.hide({ focusTrigger: false });
    this.cancelTableFocusReturn?.();
    this.releaseTableIntent();
    this.tableDialogOpen = false;
    this.tableRows = '2';
    this.tableColumns = '2';
    this.tableLabelState = null;
    void this.tablePopover()?.hide({ focusTrigger: false });
    // Tool panels belong to the document they were opened for; none survives a new document or a disconnect.
    for (const part of ['text-color-popover', 'highlight-popover', 'line-spacing-popover', 'link-popover'])
      void this.findEditorPopover(part)?.hide({ focusTrigger: false });
    this.openPanelTrigger = null;
    this.pickerFocusReturn = false;
    this.paragraphStyleItems = [];
    this.fontFamilyItems = [];
    this.searchResults = null;
    this.searchIndex = -1;
    this.editError = null;
    this.findOpen = false;
    this.query = '';
    this.replacement = '';
    this.linkHref = '';
    this.linkText = '';
  }

  private syncSession(): void {
    const owner = this.session;
    if (!owner) return;
    const previous = this.currentSnapshot;
    const next = owner.snapshot();
    if (next === previous) return;
    if (next.selection.version !== previous?.selection.version ||
        next.revision?.documentId !== previous?.revision?.documentId || next.revision?.value !== previous?.revision?.value)
      this.releaseToolbarSelection();
    if (this.tableIntent && !this.tableIntent.valid(owner)) this.tableIntent.release();
    if (this.tableFormattingIntent && !this.tableFormattingIntent.valid(owner)) this.tableFormattingIntent.release();
    if (this.imageIntent && !this.imageIntent.valid(owner)) this.imageIntent.release();
    if (this.insertionIntent && !this.insertionIntent.valid(owner)) {
      if (this.insertionPhase === 'reading' || this.insertionPhase === 'idle') this.cancelImageInsertion(false);
      else this.insertionIntent.release();
    }
    // A replacement that has not started (an open or abandoned picker) releases its stale lease and re-enables its trigger.
    if (this.imageReplacementIntent && (this.imageReplacementPhase === 'idle' || this.imageReplacementPhase === 'reading') &&
        !this.replacementIntentCurrent(owner, next)) this.resetImageReplacement();
    if (!this.isConnected || this.session !== owner || this.currentSnapshot !== previous || owner.snapshot() !== next) return;
    if (this.reviewIntent && (next.selection.version !== this.reviewIntent.selectionVersion ||
        next.revision?.documentId !== this.reviewIntent.revision?.documentId || next.revision?.value !== this.reviewIntent.revision?.value)) {
      this.reviewIntent.lease?.release();
      this.reviewIntent.lease = null;
    }
    this.currentSnapshot = next;
    if (next.status !== 'ready') {
      this.paragraphPaint?.disconnect();
      this.paragraphPaint = null;
    } else if (next.revision && this.mount) {
      if (!this.paragraphPaint) this.paragraphPaint = observeParagraphPaint(this.mount, next.revision,
        () => internalDocxParagraphIndexes(owner), detail => this.emit('lr-paint', detail));
      else if (next.revision.value !== previous?.revision?.value) this.paragraphPaint.refresh(next.revision);
    }
    this.refreshCommands();
    const current = () => this.isConnected && this.session === owner && this.currentSnapshot === next && owner.snapshot() === next;
    if (next.image) this.imageNavigationEmpty = false;
    if (previous?.revision?.documentId !== next.revision?.documentId ||
        previous?.revision?.value !== next.revision?.value) {
      this.searchResults = null;
      this.searchIndex = -1;
      this.outlineReport = null;
      this.inspectionReport = null;
      this.reviewReport = null;
      this.reviewReplyId = null;
    }
    this.emit('lr-change', { snapshot: next });
    if (!current()) return;
    if (this.announcementsArmed && next.status === 'opening' && previous?.status !== 'opening')
      this.politeSink?.announce(this.localize('docxEditorOpening'));
    if (this.announcementsArmed && next.activity === 'saving' && previous?.activity !== 'saving')
      this.politeSink?.announce(this.localize('docxEditorSaving'));
    if (this.announcementsArmed && next.activity === 'inserting-image' && previous?.activity !== 'inserting-image')
      this.politeSink?.announce(this.localize('docxEditorInsertingImage'));
    if (this.announcementsArmed && next.activity === 'replacing-image' && previous?.activity !== 'replacing-image')
      this.politeSink?.announce(this.localize('docxEditorReplacingImage'));
    if (next.status === 'ready' && previous?.status !== 'ready' && next.revision) {
      this.emit('lr-ready', { revision: next.revision });
      if (!current()) return;
    }
    if (this.announcementsArmed && next.status === 'ready' && previous?.status !== 'ready')
      this.politeSink?.announce(this.localize('docxEditorReady'));
    if (this.announcementsArmed && next.dirty && !previous?.dirty && next.status === 'ready')
      this.politeSink?.announce(this.localize('docxEditorUnsaved'));
    if (next.selection.version !== previous?.selection.version || next.selection.kind !== previous?.selection.kind) {
      this.emit('lr-selection-change', { selection: next.selection });
      if (!current()) return;
    }
    // Only an external loss reaches this listener; the element unsubscribes before destroying its own session.
    // A cancelled open settles as `aborted` without an error report, as the open() result itself says.
    const failure = next.status === 'destroyed' ? 'destroyed' :
      next.status === 'error' && next.error?.code !== 'aborted' ? next.error?.code : undefined;
    if (failure && (previous?.status !== next.status || previous.error?.code !== next.error?.code)) {
      this.emit('lr-error', { code: failure });
      if (!current()) return;
    }
    if (this.announcementsArmed && failure && previous?.status !== next.status)
      this.assertiveSink?.announce(failure === 'destroyed' ? this.localize('docxEditorDisconnected') : this.errorMessage(failure));
  }

  /** Explain the refusals a real file commonly hits; other failures keep the general message. */
  private errorMessage(code = this.localError ?? (this.currentSnapshot?.status === 'destroyed' ? 'destroyed' : this.currentSnapshot?.error?.code)): string {
    return this.localize((code && errorMessages[code]) || 'docxEditorError', undefined, {
      size: formatNumber(maxInputBytes / 1048576, this.effectiveLocale, { style: 'unit', unit: 'megabyte' }),
      elements: formatNumber(DOCX_LIMITS.xmlNodes, this.effectiveLocale),
    });
  }

  /** The session's own snapshot already reported its failure (`lr-error` from `syncSession()`). */
  private sessionReportedFailure(): boolean {
    const status = this.snapshot()?.status;
    return status === 'error' || status === 'destroyed';
  }

  private reportError(code: DocxRefusalCode): void {
    this.localError = code;
    this.emit('lr-error', { code });
    // Announce the same specific explanation the error region shows.
    if (this.announcementsArmed) this.assertiveSink?.announce(this.errorMessage(code));
  }

  private async load(source: DocxSource, filename: string, signal?: AbortSignal): Promise<DocxResult<DocxRevision>> {
    if (this.openInProgress) return refused('busy');
    if (!this.isConnected || !this.mount) return refused('invalid-mount');
    if (signal?.aborted) return refused('aborted');
    if (source.kind === 'docx' && source.bytes.byteLength > maxInputBytes) {
      this.reportError('resource-limit');
      return refused('resource-limit');
    }
    if (this.hasUnsavedContent()) {
      const priorSession = this.session;
      const priorSnapshot = this.currentSnapshot;
      const priorMount = this.mount;
      const event = this.emit('lr-before-open', {
        kind: source.kind,
        currentRevision: this.currentSnapshot?.revision ?? null,
      }, { cancelable: true });
      if (event.defaultPrevented) return refused('aborted');
      if (!this.isConnected || this.mount !== priorMount) return refused('destroyed');
      if (this.session !== priorSession || this.currentSnapshot !== priorSnapshot || this.openInProgress)
        return refused('busy');
    }
    this.openInProgress = true;
    void loadDocumentControls(...documentControls);
    this.localError = null;
    this.wasDisconnected = false;
    this.pendingAction = null;
    this.disposeSession();
    this.currentSnapshot = null;
    this.filename = '';
    const created = createDocxSession({
      mount: this.mount,
      readOnly: this.readOnly,
      locale: this.effectiveLocale,
    });
    if (!created.ok) {
      this.openInProgress = false;
      this.reportError(created.code);
      return created;
    }
    const session = created.value;
    this.session = session;
    this.unsubscribeSession = session.subscribe(() => this.syncSession());
    this.syncSession();
    let result: DocxResult<DocxRevision>;
    try { result = await session.open(source, { signal }); }
    catch { result = refused('open-failed'); }
    if (this.session !== session) return refused('destroyed');
    this.openInProgress = false;
    this.syncSession();
    if (result.ok) this.filename = filename;
    else if (result.code === 'aborted') {
      this.disposeSession();
      this.currentSnapshot = null;
      this.emit('lr-change', { snapshot: null });
    } else if (!this.sessionReportedFailure()) this.reportError(result.code);
    return result;
  }

  /** Invalidate pending source reads, cancelling a URL request, and return the new read generation. */
  private supersedeSource(): number {
    const pending = this.remoteLoad;
    this.remoteLoad = null;
    pending?.abort();
    return ++this.sourceReadSequence;
  }

  /** Open caller-owned DOCX bytes or a local file. Replacing dirty content can be vetoed. */
  async open(input: Uint8Array | File, options: { signal?: AbortSignal; name?: string } = {}): Promise<DocxResult<DocxRevision>> {
    const sourceRead = this.supersedeSource();
    if (isUint8Array(input)) {
      this.openingFile = false;
      return this.load({ kind: 'docx', bytes: input }, options.name ?? '', options.signal);
    }
    if (!input || typeof input.arrayBuffer !== 'function') return refused('invalid-option');
    if (input.size > maxInputBytes) {
      this.reportError('resource-limit');
      return refused('resource-limit');
    }
    if (options.signal?.aborted) return refused('aborted');
    this.openingFile = true;
    try {
      const bytes = new Uint8Array(await input.arrayBuffer());
      if (options.signal?.aborted || sourceRead !== this.sourceReadSequence) return refused('aborted');
      return await this.load({ kind: 'docx', bytes }, options.name ?? input.name, options.signal);
    } catch {
      if (options.signal?.aborted || sourceRead !== this.sourceReadSequence) return refused('aborted');
      this.reportError('open-failed');
      return refused('open-failed');
    } finally {
      if (sourceRead === this.sourceReadSequence) this.openingFile = false;
    }
  }

  /**
   * Download and open a DOCX document. Opt-in: the element never fetches on its own. The URL must be
   * relative, HTTP(S), `blob:` or `data:`; it resolves against the document base URL and is requested
   * with the owner window's `fetch()` and same-origin credentials. The response is read with the 16 MiB
   * input ceiling, then admitted like any other bytes. A newer open, new document or disconnect cancels
   * the request. Failures show the localized error state; `fetch-failed` covers network errors and
   * non-OK responses, `invalid-option` an unsafe URL or options that are not plain own `signal`
   * (an `AbortSignal`) and `name` (a string) data, refused before any current source is cancelled.
   * A custom-scheme document (`app://host/`) may fetch its own origin, judged by the owner window's location.
   */
  async openUrl(url: string, options: { signal?: AbortSignal; name?: string } = {}): Promise<DocxResult<DocxRevision>> {
    // Options are read once, as own data, before anything is cancelled: a getter or a look-alike
    // signal cannot run caller code mid-request or supersede the current source.
    const checked = ownDataRecord(options);
    const rawSignal = checked?.['signal'], rawName = checked?.['name'];
    if (!checked || Object.keys(checked).some(key => key !== 'signal' && key !== 'name') ||
        (rawSignal !== undefined && !isAbortSignal(rawSignal)) || (rawName !== undefined && typeof rawName !== 'string')) {
      this.reportError('invalid-option');
      return refused('invalid-option');
    }
    const signal = rawSignal as AbortSignal | undefined, name = rawName as string | undefined;
    const sourceRead = this.supersedeSource();
    const view = this.ownerDocument?.defaultView;
    if (!this.isConnected || !this.mount || !view || typeof view.fetch !== 'function') return refused('invalid-mount');
    if (signal?.aborted) return refused('aborted');
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    this.remoteLoad = controller;
    this.openingFile = true;
    try {
      // The owner window's location decides the custom-scheme origin rule, as its fetch performs the request.
      let place: DocxDocumentLocation | null = null;
      try { place = view.location ?? null; }
      catch { place = null; }
      const fetched = await fetchDocxBytesIn(url, { signal: controller.signal, baseUrl: this.ownerDocument.baseURI,
        fetch: view.fetch.bind(view) }, place);
      if (signal?.aborted || sourceRead !== this.sourceReadSequence || !this.isConnected) return refused('aborted');
      if (!fetched.ok) {
        if (fetched.code !== 'aborted') this.reportError(fetched.code);
        return fetched;
      }
      return await this.load({ kind: 'docx', bytes: fetched.value }, name ?? '', signal);
    } finally {
      signal?.removeEventListener('abort', abort);
      if (this.remoteLoad === controller) this.remoteLoad = null;
      if (sourceRead === this.sourceReadSequence) this.openingFile = false;
    }
  }

  /** Create a blank document. Replacing dirty content can be vetoed. */
  newDocument(options: { signal?: AbortSignal } = {}): Promise<DocxResult<DocxRevision>> {
    this.supersedeSource();
    this.openingFile = false;
    return this.load({ kind: 'blank' }, '', options.signal);
  }

  /** Whether `command` can run against the current selection, with a reason when it cannot;
   *  reports `not-ready` until a document has loaded. */
  can(command: DocxAction) {
    return this.session?.can(command) ?? { enabled: false, reason: 'not-ready' as const };
  }

  /** Native input's transient `busy` keeps a control's last state instead of disabling it per keystroke. */
  /** Focused element in this editor's own shadow root; null once detached, which cannot hold focus. */
  private ownFocus(): Element | null {
    return this.isConnected ? this.shadowRoot?.activeElement ?? null : null;
  }

  private usable(key: string, availability: DocxCommandAvailability | undefined): boolean {
    if (availability?.reason === 'busy' && this.currentSnapshot?.activity === null) return this.lastUsable.get(key) ?? false;
    const enabled = Boolean(availability?.enabled);
    // Keys can carry typed text (a link draft, for example); keep only a bounded recent set.
    if (!this.lastUsable.has(key) && this.lastUsable.size >= maxRememberedAvailability) this.lastUsable.clear();
    this.lastUsable.set(key, enabled);
    return enabled;
  }

  private available(action: DocxCommand | DocxEdit): boolean {
    const key = JSON.stringify(action);
    const snapshot = this.currentSnapshot;
    return this.usable(key, snapshot ? this.availabilityMemo.get(snapshot, key, () => this.can(action)) : this.can(action));
  }

  private commandOwnerCurrent(owner: DocxSession | null, sequence: number): boolean {
    return this.isConnected && this.session === owner && this.sourceReadSequence === sequence;
  }

  private async settleCommand(operation: () => Promise<DocxResult<DocxRevision>>): Promise<DocxResult<DocxRevision>> {
    try { return await operation(); }
    catch { return refused('engine-failed'); }
  }

  /** Prepare and execute a supported formatting, editing or history command. Await the result before inspecting state. */
  async execute(command: DocxAction, options: { expectedRevision?: DocxRevision; selection?: DocxSelectionLease } = {}): Promise<DocxResult<DocxRevision>> {
    const owner = this.session;
    if (!owner) return refused('not-ready');
    const sequence = this.sourceReadSequence;
    const result = await this.settleCommand(() => owner.execute(command, options));
    if (this.commandOwnerCurrent(owner, sequence)) {
      this.syncSession();
      if (result.ok && this.commandOwnerCurrent(owner, sequence) && this.documentPanel === 'review')
        this.refreshDocumentPanel();
    }
    return result;
  }

  /** Inspect paragraph styles in the open document on demand. */
  paragraphStyles() { return this.session?.paragraphStyles() ?? refused('not-ready'); }

  /** Inspect candidate font families on demand; this does not load font assets. */
  fontFamilies() { return this.session?.fontFamilies() ?? refused('not-ready'); }

  /** Read complete bounded title and description from the settled image cache, without changing selection. */
  imageDescription(): DocxResult<Readonly<DocxImageDescription>> {
    return this.session?.imageDescription() ?? refused('not-ready');
  }

  /** Select an eligible body image in document order, wrapping without changing document content. */
  selectImage(direction: DocxImageDirection): DocxResult<void> {
    const result = this.session?.selectImage(direction) ?? refused<void>('not-ready');
    this.syncSession();
    return result;
  }

  /** Cached advisory caret availability; insertion verifies the package and exact original intent. */
  canInsertImage(): DocxCommandAvailability {
    return this.session?.canInsertImage() ?? { enabled: false, reason: 'not-ready' };
  }

  /** Insert owned raster bytes at the original plain body caret. A committed original result survives replacement. */
  async insertImage(source: DocxImageSource, options?: DocxInsertImageOptions): Promise<DocxResult<DocxRevision>> {
    const owner = this.session;
    if (!owner) return refused('not-ready');
    const result = await owner.insertImage(source, options);
    if (this.session === owner) this.syncSession();
    return result;
  }

  /** Search the current revision without changing document content. */
  find(query: string, options: { matchCase?: boolean; wholeWord?: boolean; limit?: number } = {}) {
    return this.session?.find(query, options) ?? refused('not-ready');
  }

  /** Navigate to a revision-stamped result of the latest search. */
  selectMatch(id: string, options: { expectedRevision?: DocxRevision } = {}) {
    if (!this.session) return refused<void>('not-ready');
    const result = this.session.selectMatch(id, options);
    this.syncSession();
    return result;
  }

  /** Replace one match, including deletion with an empty string. */
  replaceMatch(id: string, text: string, options: { expectedRevision?: DocxRevision } = {}) {
    if (!this.session) return refused<DocxRevision>('not-ready');
    const result = this.session.replaceMatch(id, text, options);
    this.syncSession();
    return result;
  }

  /** Serialize explicitly; persistence is owned by the caller. */
  async save(options: DocxSerializationOptions = {}): Promise<DocxResult<DocxSaveReceipt>> {
    const session = this.session;
    if (!session) return refused('not-ready');
    const result = this.finishSerialization(session, await session.save(options));
    if (result.ok) this.emit('lr-save', { receipt: result.value });
    return result;
  }

  /** Serialize caller-owned DOCX bytes while preserving any pending save receipt. */
  async exportBytes(options: DocxSerializationOptions = {}): Promise<DocxResult<Uint8Array>> {
    const session = this.session;
    if (!session) return refused('not-ready');
    return this.finishSerialization(session, await session.exportBytes(options));
  }

  private finishSerialization<T>(session: DocxSession, result: DocxResult<T>): DocxResult<T> {
    if (this.session !== session) return refused('destroyed');
    this.syncSession();
    if (this.session !== session) return refused('destroyed');
    if (result.ok) this.localError = null;
    else if (!this.sessionReportedFailure() &&
      ['save-failed', 'engine-failed', 'resource-limit'].includes(result.code)) this.reportError(result.code);
    return result;
  }

  /** Mark a genuine save receipt persisted by the host. */
  acknowledgeSaved(receipt: DocxSaveReceipt): DocxResult<void> {
    if (!this.session) return refused('not-ready');
    const result = this.session.acknowledgeSaved(receipt);
    this.syncSession();
    return result;
  }

  /** Return keyboard focus to the editing surface. */
  focusEditor(): DocxResult<void> { return this.session?.focus() ?? refused('not-ready'); }

  /** Dirty content worth confirming: an edited single page with no text, picture or table has nothing to lose. */
  private hasUnsavedContent(): boolean {
    if (!this.currentSnapshot?.dirty || this.currentSnapshot.status === 'destroyed') return false;
    const pages = this.mount?.querySelectorAll('.docx-page');
    if (pages?.length !== 1) return true;
    const page = pages[0]!;
    return Boolean(page.textContent?.trim()) || page.querySelector('img, svg, table, .docx-drawing, .docx-table') !== null;
  }

  private releaseToolbarSelection(): void {
    this.toolbarSelection?.release();
    this.toolbarSelection = null;
  }

  private retainToolbarSelection(): void {
    if (this.toolbarSelection) return;
    const result = this.session?.retainSelection();
    if (result?.ok) this.toolbarSelection = result.value;
  }

  private reportEditRefusal(code: DocxRefusalCode): void {
    this.editError = code;
    // A lost session reported `destroyed` once already; an edit it refuses afterwards is not a second loss.
    if (code === 'destroyed' && this.snapshot()?.status === 'destroyed') return;
    this.emit('lr-error', { code });
    if (this.announcementsArmed) this.assertiveSink?.announce(this.localize('docxEditorEditUnavailable'));
  }

  /** Settles true only when the edit applied and the same editor, session and source still own it. */
  private async runEdit(edit: DocxEdit, returnFocus = true): Promise<boolean> {
    const owner = this.session, sequence = this.sourceReadSequence;
    const lease = this.toolbarSelection;
    this.toolbarSelection = null;
    let result: DocxResult<DocxRevision>;
    try { result = await this.execute(edit, lease ? { selection: lease } : {}); }
    finally { lease?.release(); }
    if (!this.commandOwnerCurrent(owner, sequence)) return false;
    if (result.ok) this.editError = null;
    else if (result.code !== 'busy') this.reportEditRefusal(result.code);
    if (returnFocus && this.commandOwnerCurrent(owner, sequence)) this.focusEditor();
    return result.ok && this.commandOwnerCurrent(owner, sequence);
  }

  private loadParagraphStyles(): void {
    this.pickerFocusReturn = false;
    this.retainToolbarSelection();
    const result = this.paragraphStyles();
    if (result.ok) this.paragraphStyleItems = result.value.items;
    else this.reportEditRefusal(result.code);
  }

  private loadFontFamilies(): void {
    this.pickerFocusReturn = false;
    this.retainToolbarSelection();
    const result = this.fontFamilies();
    if (result.ok) this.fontFamilyItems = result.value.items;
    else this.reportEditRefusal(result.code);
  }

  private onParagraphStyleChange(event: CustomEvent<{ value: string | string[] }>): void {
    if (typeof event.detail.value === 'string' && event.detail.value) {
      this.pickerFocusReturn = true;
      void this.runEdit({ type: 'paragraph-style', styleId: event.detail.value }, false);
    }
  }

  private onFontFamilyChange(event: CustomEvent<{ value: string | string[] }>): void {
    if (typeof event.detail.value === 'string' && event.detail.value) {
      this.pickerFocusReturn = true;
      void this.runEdit({ type: 'font-family', family: event.detail.value }, false);
    }
  }

  private onFontSizeChange(event: CustomEvent<{ value: string }>): void {
    const points = Number(event.detail.value);
    void this.runEdit({ type: 'font-size', points });
  }

  private findEditorPopover(part: string): EditorPopover | null {
    return this.renderRoot.querySelector<EditorPopover>(`[part="${part}"]`);
  }

  private toolPanel(part: string): EditorPopover | null {
    return this.findEditorPopover(part);
  }

  /** Apply a color tool's edit; palette picks close their popover and return to the document. */
  private applyPopoverEdit(edit: DocxEdit, close: string | null): void { void this.settlePopoverEdit(edit, close); }

  /** Swatch state and the closing panel follow only an edit that applied. */
  private async settlePopoverEdit(edit: DocxEdit, close: string | null): Promise<void> {
    if (!await this.runEdit(edit, false)) return;
    if (edit.type === 'text-color' && edit.color !== 'auto') this.lastTextColor = edit.color;
    if (edit.type === 'highlight' && edit.color !== 'none') this.lastHighlight = edit.color;
    // Only a pick that applied returns focus to the document as its panel closes; a refused one
    // leaves the panel open, and closing it later leaves focus wherever the user put it.
    if (close) {
      this.pickerFocusReturn = true;
      void this.toolPanel(close)?.hide({ focusTrigger: false });
    }
  }

  /**
   * A click on an enabled swatch, or a plain Enter/Space on one, applies; arrow keys only move between
   * swatches, and a click on the picker's padding or gaps applies nothing.
   */
  private onSwatchActivation(event: Event, apply: (value: string) => void): void {
    const picker = event.currentTarget as (HTMLElement & { value: string | null; disabled?: boolean }) | null;
    if (event.type === 'keydown') {
      const key = event as KeyboardEvent;
      if ((key.key !== 'Enter' && key.key !== ' ') || key.defaultPrevented || key.isComposing || key.keyCode === 229 ||
          key.repeat || key.ctrlKey || key.metaKey || key.altKey || key.shiftKey) return;
    } else if (event.type !== 'click') return;
    const swatch = event.composedPath().find(node => {
      const element = node as Partial<Element>;
      return typeof element.getAttribute === 'function' && (element.getAttribute('part') ?? '').split(/\s+/u).includes('swatch');
    }) as Element | undefined;
    if (!picker || picker.disabled || !swatch || swatch.hasAttribute('disabled')) return;
    if (event.type === 'keydown') event.preventDefault();
    const value = picker.value;
    if (value) apply(value);
  }

  /** A palette closed without applying shows the last applied color again when it reopens. */
  private resetPaletteDrafts(): void {
    for (const [part, value] of [['text-color-swatches', this.lastTextColor], ['highlight-swatches', this.lastHighlight],
      ['text-color-custom', this.lastTextColor]] as const) {
      const picker = this.renderRoot.querySelector?.<HTMLElement & { value: string | null }>(`[part~="${part}"]`);
      if (picker && picker.value !== value) picker.value = value;
    }
  }

  private onCustomColorChange(event: Event): void {
    const color = (event.currentTarget as HTMLElement & { value: string }).value;
    if (/^#[0-9a-f]{6}$/i.test(color)) this.applyPopoverEdit({ type: 'text-color', color }, null);
  }

  private onPickerClosed(): void {
    this.releaseToolbarSelection();
    this.resetPaletteDrafts();
    if (this.pickerFocusReturn) {
      this.pickerFocusReturn = false;
      queueMicrotask(() => { if (this.isConnected) this.focusEditor(); });
    }
  }

  private openLinkEditor(): void {
    this.retainToolbarSelection();
    this.linkHref = '';
    this.linkText = '';
  }

  private closeLinkEditor(returnFocus = true): void {
    const popover = this.findEditorPopover('link-popover');
    if (!popover) return;
    const owner = this.session, sequence = this.sourceReadSequence;
    // Focus returns only while the same document is open and the user has not moved focus meanwhile.
    const focus = returnFocus ? this.trackFocusReturn() : null;
    void popover.hide({ focusTrigger: false }).then(() => {
      this.releaseToolbarSelection();
      const current = focus !== null && !focus.cancelled && this.commandOwnerCurrent(owner, sequence) && !popover.open;
      focus?.cancel();
      if (current) this.focusEditor();
    }, () => { focus?.cancel(); });
  }

  private applyLink(): void { void this.settleLink(this.linkEdit()); }

  private removeLink(): void { void this.settleLink({ type: 'remove-link' }); }

  /** The link editor closes only once its edit applied; a refusal keeps the draft for correction. */
  private async settleLink(edit: DocxEdit): Promise<void> {
    if (await this.runEdit(edit, false)) this.closeLinkEditor();
  }

  private linkEdit(): DocxEdit {
    const href = this.linkHref.trim();
    const text = this.linkText;
    return text ? { type: 'link', href, text } : { type: 'link', href };
  }

  private applyZoom(): void {
    const session = this.session;
    if (!session || this.currentSnapshot?.status !== 'ready') return;
    const zoom = zoomConverter.fromAttribute(String(this.zoom));
    if (this.appliedZoom?.session === session && this.appliedZoom.zoom === zoom) return;
    if (!setInternalDocxZoom(session, zoom) || this.session !== session) return;
    this.appliedZoom = { session, zoom };
    // An lr-change listener may request another scale during the synchronous reflow.
    if (zoomConverter.fromAttribute(String(this.zoom)) !== zoom) queueMicrotask(() => {
      if (this.session === session) this.applyZoom();
    });
  }

  private renderZoom(): TemplateResult {
    const ready = this.currentSnapshot?.status === 'ready';
    const zoom = zoomConverter.fromAttribute(String(this.zoom));
    const levels = zoom === 'fit' || zoomLevels.includes(zoom as typeof zoomLevels[number]) ? zoomLevels : [...zoomLevels, zoom].sort((a, b) => a - b);
    return html`<${selectTag} .strings=${this.strings} part="zoom" size="s" aria-label=${this.localize('docxEditorZoom')} ?disabled=${!ready}
      .value=${String(zoom)}
      @lr-change=${(event: CustomEvent<{ value: string | string[] }>) => {
        if (typeof event.detail.value === 'string') this.zoom = zoomConverter.fromAttribute(event.detail.value);
      }}>
      <${optionTag} value="fit">${this.localize('docxEditorZoomFit')}</${optionTag}>
      ${levels.map(level => html`<${optionTag} value=${String(level)}>${formatNumber(level, this.effectiveLocale, { style: 'percent' })}</${optionTag}>`)}
    </${selectTag}>`;
  }

  private refreshTableLabels(): void {
    const session = this.session;
    if (!session) return;
    const row = this.localize('docxEditorTableRowBelow');
    const column = this.localize('docxEditorTableColumnRight');
    const previous = this.tableLabelState;
    if (previous?.session === session && previous.row === row && previous.column === column) return;
    if (refreshInternalDocxTableLabels(session, { insertRowBelow: row, insertColumnRight: column }))
      this.tableLabelState = { session, row, column };
  }

  private tablePopover() {
    return this.findEditorPopover('table-insert-popover');
  }

  private releaseTableIntent(): void {
    this.tableIntent?.release();
    this.tableIntent = null;
  }

  private prepareTableIntent(): void {
    if (this.tableDialogOpen) return;
    this.releaseToolbarSelection();
    this.releaseTableIntent();
    this.tableIntent = captureTableToolIntent(this.session);
  }

  private onTableActivationKey(event: KeyboardEvent): void {
    if (isToolActivationKey(event)) this.prepareTableIntent();
  }

  private openTableDialog(event: Event): void {
    if (!this.tableIntent?.valid(this.session)) { event.preventDefault(); this.releaseTableIntent(); return; }
    this.tableDialogGeneration++;
    this.cancelTableFocusReturn?.();
    this.tableRows = '2';
    this.tableColumns = '2';
    this.tableDialogOpen = true;
    this.editError = null;
  }

  private onTableDialogHidden(): void {
    if (this.tablePopover()?.open) return;
    this.tableDialogOpen = false;
    this.releaseTableIntent();
  }

  private readonly activeFocusReturns = new Set<() => void>();
  private stopImageFieldScroll?: () => void;

  private trackFocusReturn(onCancel?: () => void) {
    const focus = trackDeferredFocusReturn(this.ownerDocument, () => {
      this.activeFocusReturns.delete(focus.cancel);
      onCancel?.();
    });
    this.activeFocusReturns.add(focus.cancel);
    return focus;
  }

  private beginFocusReturn(slot: 'cancelTableFocusReturn' | 'cancelImageFocusReturn' | 'cancelInsertionFocusReturn' | 'cancelDocumentPanelFocus') {
    this[slot]?.();
    const focus = this.trackFocusReturn(() => { if (this[slot] === focus.cancel) this[slot] = null; });
    this[slot] = focus.cancel;
    return focus;
  }

  /** Hide a popover, then return focus unless the user, the session, the dialog generation or the selection moved on. */
  private hideThenReturnFocus(
    popover: EditorPopover, focus: ReturnType<typeof trackDeferredFocusReturn>, session: DocxSession | null,
    selectionVersion: number | undefined, sameGeneration: () => boolean, returnToEditor: boolean, triggerSelector: string,
  ): void {
    returnFocusAfterHide(
      popover.hide({ focusTrigger: false }), focus,
      () => this.isConnected && this.session === session && sameGeneration() && !popover.open &&
        session?.snapshot().selection.version === selectionVersion,
      () => {
        if (returnToEditor) this.focusEditor();
        else this.renderRoot.querySelector<HTMLElement>(triggerSelector)?.focus();
      },
    );
  }

  private closeTableDialog(returnToEditor: boolean): void {
    this.cancelTableFocusReturn?.();
    const session = this.session;
    const generation = this.tableDialogGeneration;
    const selectionVersion = session?.snapshot().selection.version;
    const popover = this.tablePopover();
    if (!popover) return;
    const focus = this.beginFocusReturn('cancelTableFocusReturn');
    this.hideThenReturnFocus(popover, focus, session, selectionVersion, () => generation === this.tableDialogGeneration,
      returnToEditor, '[part="table-insert-trigger"]');
  }

  private async runTableEdit(action: DocxTableAction, fromDialog = false): Promise<void> {
    const session = this.session, sequence = this.sourceReadSequence, generation = this.tableDialogGeneration;
    const intent = this.tableIntent;
    const result = intent ? await this.settleCommand(() => intent.execute(session, action)) : refused<DocxRevision>('stale-selection');
    if (!this.commandOwnerCurrent(session, sequence) || this.tableIntent !== intent || generation !== this.tableDialogGeneration) return;
    this.syncSession();
    if (!this.commandOwnerCurrent(session, sequence) || this.tableIntent !== intent || generation !== this.tableDialogGeneration) return;
    if (result.ok) {
      this.editError = null;
      if (fromDialog) this.closeTableDialog(true);
      else if (this.isConnected && this.session === session) this.focusEditor();
    } else this.reportEditRefusal(result.code);
    if (!fromDialog && this.tableIntent === intent) this.releaseTableIntent();
  }

  private insertTable(): void {
    const action = tableInsertDraft(this.tableRows, this.tableColumns);
    if (!action) return;
    void this.runTableEdit(action, true);
  }

  private insertionPopover() {
    return this.findEditorPopover('image-insert-dialog');
  }

  private resetImageInsertion(hide = true): void {
    this.insertionGeneration++;
    this.cancelInsertionFocusReturn?.();
    this.insertionIntent?.release();
    this.insertionIntent = null;
    this.insertionBytes = null;
    this.insertionDefaults = null;
    this.insertionAwaitingPicker = false;
    this.insertionPhase = 'idle';
    this.insertionWidth = '';
    this.insertionHeight = '';
    this.insertionKeepRatio = true;
    this.insertionTitle = '';
    this.insertionDescription = '';
    this.insertionError = null;
    const input = this.renderRoot.querySelector<HTMLInputElement>('[part="image-insert-file"]');
    if (input) input.value = '';
    if (hide) void this.insertionPopover()?.hide({ focusTrigger: false });
  }

  private prepareImageInsertion(): void {
    if (this.insertionPhase !== 'idle') return;
    if (this.insertionIntent?.valid(this.session)) return;
    this.resetImageInsertion(false);
    this.releaseToolbarSelection();
    this.insertionIntent = captureImageInsertionIntent(this.session);
  }

  private onImageInsertionKey(event: KeyboardEvent): void {
    if (isToolActivationKey(event))
      this.prepareImageInsertion();
  }

  private openImageInsertionPicker(): void {
    if (this.insertionPhase !== 'idle') return;
    this.prepareImageInsertion();
    if (!this.insertionIntent?.valid(this.session) || !this.canInsertImage().enabled) {
      this.cancelImageInsertion(false); return;
    }
    const input = this.renderRoot.querySelector<HTMLInputElement>('[part="image-insert-file"]');
    if (!input) { this.cancelImageInsertion(false); return; }
    input.value = '';
    this.insertionAwaitingPicker = true;
    this.insertionPhase = 'reading';
    input.click();
  }

  private cancelImageInsertion(returnFocus: boolean): void {
    if (this.insertionPhase === 'dispatched' || (!this.insertionIntent && this.insertionPhase === 'idle')) return;
    const owner = this.session, selectionVersion = owner?.snapshot().selection.version, popover = this.insertionPopover();
    this.resetImageInsertion(false);
    const generation = this.insertionGeneration;
    if (!returnFocus || !popover) { void popover?.hide({ focusTrigger: false }); return; }
    const focus = this.beginFocusReturn('cancelInsertionFocusReturn');
    void popover.hide({ focusTrigger: false }).then(async () => {
      await this.updateComplete;
      if (focus.cancelled || !this.isConnected || this.session !== owner || generation !== this.insertionGeneration || popover.open) {
        focus.cancel(); return;
      }
      const trigger = this.renderRoot.querySelector<LyraElement>('[part="image-insert-trigger"]');
      await trigger?.updateComplete;
      const restore = !focus.cancelled && this.isConnected && this.session === owner && generation === this.insertionGeneration &&
        !popover.open && trigger?.isConnected && this.renderRoot.contains(trigger) &&
        owner?.snapshot().activity === null && owner.snapshot().selection.version === selectionVersion;
      focus.cancel();
      if (restore) trigger.focus();
    }).catch(focus.cancel);
  }

  private onImageInsertionHide(event: Event): void {
    if (this.insertionPhase !== 'reading' && this.insertionPhase !== 'draft') return;
    event.preventDefault();
    const owner = this.session, popover = this.insertionPopover();
    this.resetImageInsertion(false);
    const generation = this.insertionGeneration;
    // End the current lifecycle request before closing with explicit focus ownership.
    queueMicrotask(() => {
      if (this.isConnected && this.session === owner && generation === this.insertionGeneration &&
          popover === this.insertionPopover() && popover?.open) void popover.hide({ focusTrigger: false });
    });
  }

  private handoffImageInsertion(event: Event): void {
    const cancelInsert = this.insertionPhase === 'reading' || this.insertionPhase === 'draft';
    const resetReplace = Boolean(this.imageReplacementIntent) &&
      (this.imageReplacementPhase === 'idle' || this.imageReplacementPhase === 'reading');
    if (!cancelInsert && !resetReplace) return;
    const tool = event.composedPath().find((node): node is HTMLElement =>
      node instanceof HTMLElement && this.renderRoot.contains(node) && node.hasAttribute('data-tool-key'));
    if (!tool) return;
    if (cancelInsert && tool.getAttribute('data-tool-key') !== 'image-insert') this.cancelImageInsertion(false);
    if (resetReplace) this.resetImageReplacement();
  }

  private insertionFeedback(code: DocxRefusalCode): string {
    return this.localize(code === 'resource-limit' ? 'docxEditorImageInsertLimit' :
      code === 'invalid-document' ? 'docxEditorImageInsertInvalid' : code === 'unsupported' ? 'docxEditorImageInsertUnsupported' :
        code === 'stale-selection' || code === 'stale-revision' ? 'docxEditorImageInsertStale' : 'docxEditorImageInsertRefused');
  }

  private refuseImageInsertion(code: DocxRefusalCode, owner: DocxSession | null, generation: number): void {
    if (!this.isConnected || this.session !== owner || this.insertionGeneration !== generation) return;
    this.cancelImageInsertion(false);
    if (!this.isConnected || this.session !== owner || this.insertionGeneration !== generation + 1) return;
    this.insertionError = code;
    if (this.announcementsArmed) this.assertiveSink?.announce(this.insertionFeedback(code));
  }

  private readImageInsertionFile = async (event: Event): Promise<void> => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.item(0);
    input.value = '';
    if (!this.insertionAwaitingPicker || this.insertionPhase !== 'reading') return;
    this.insertionAwaitingPicker = false;
    if (!file) { this.cancelImageInsertion(true); return; }
    const owner = this.session, intent = this.insertionIntent, generation = this.insertionGeneration;
    const valid = () => this.isConnected && this.session === owner && this.insertionIntent === intent &&
      this.insertionGeneration === generation && this.insertionPhase === 'reading' && Boolean(intent?.valid(owner));
    try {
      if (!valid()) { this.refuseImageInsertion('stale-selection', owner, generation); return; }
      if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > maxImageBytes) {
        this.refuseImageInsertion('resource-limit', owner, generation); return;
      }
      await this.updateComplete;
      if (!valid()) { this.refuseImageInsertion('stale-selection', owner, generation); return; }
      const popover = this.insertionPopover();
      if (!popover) { this.refuseImageInsertion('not-ready', owner, generation); return; }
      await popover.show();
      if (!valid()) { this.refuseImageInsertion('stale-selection', owner, generation); return; }
      if (!popover.open) { this.cancelImageInsertion(false); return; }
      const buffer = await file.arrayBuffer();
      if (!valid()) { this.refuseImageInsertion('stale-selection', owner, generation); return; }
      if (!isArrayBuffer(buffer) || buffer.byteLength < 1 || buffer.byteLength > maxImageBytes) {
        this.refuseImageInsertion('resource-limit', owner, generation); return;
      }
      const inspected = inspectDocxImageForInsertion(new Uint8Array(buffer));
      if (!inspected.ok) { this.refuseImageInsertion(inspected.code, owner, generation); return; }
      const { bytes, metadata } = inspected.value;
      const defaults = imageInsertionDefaults(metadata.pixelWidth, metadata.pixelHeight);
      if (!defaults) { this.refuseImageInsertion('invalid-document', owner, generation); return; }
      if (!valid()) { this.refuseImageInsertion('stale-selection', owner, generation); return; }
      this.insertionBytes = bytes;
      this.insertionDefaults = defaults;
      this.insertionWidth = defaults.width;
      this.insertionHeight = defaults.height;
      this.insertionKeepRatio = defaults.ratioAvailable;
      this.insertionTitle = '';
      this.insertionDescription = '';
      this.insertionPhase = 'draft';
      await this.updateComplete;
      const active = this.ownFocus();
      if (this.isConnected && this.session === owner && generation === this.insertionGeneration && intent?.valid(owner) &&
          this.insertionPhase === 'draft' && popover.open && active?.closest('[part="image-insert-dialog"]') === popover)
        this.renderRoot.querySelector<HTMLElement>('[part="image-insert-width"]')?.focus();
    } catch {
      this.refuseImageInsertion('invalid-document', owner, generation);
    }
  };

  private changeInsertionDimension(event: CustomEvent<{ value: string }>, axis: 'width' | 'height'): void {
    const value = event.detail.value;
    if (axis === 'width') this.insertionWidth = value;
    else this.insertionHeight = value;
    if (!this.insertionKeepRatio || !this.insertionDefaults?.ratioAvailable) return;
    const partner = imageRatioPartner(value, axis, this.insertionDefaults.original);
    if (axis === 'width') this.insertionHeight = partner ?? '';
    else this.insertionWidth = partner ?? '';
  }

  private dispatchImageInsertion(): void {
    const owner = this.session, intent = this.insertionIntent, generation = this.insertionGeneration;
    const source = this.insertionBytes && imageInsertionDraft(this.insertionBytes, this.insertionWidth,
      this.insertionHeight, this.insertionTitle, this.insertionDescription);
    if (this.insertionPhase !== 'draft' || !owner || !intent?.valid(owner) || !source || !this.canInsertImage().enabled) return;
    const popover = this.insertionPopover();
    this.insertionPhase = 'dispatched';
    this.insertionIntent = null;
    this.insertionBytes = null;
    this.insertionDefaults = null;
    this.insertionWidth = ''; this.insertionHeight = ''; this.insertionTitle = ''; this.insertionDescription = '';
    const focus = this.beginFocusReturn('cancelInsertionFocusReturn');
    const pending = intent.dispatch(source);
    void popover?.hide({ focusTrigger: false });
    const complete = (result: DocxResult<DocxRevision>) => {
      const restoreFocus = !focus.cancelled;
      focus.cancel();
      if (!this.isConnected || this.session !== owner || this.insertionGeneration !== generation) return;
      this.insertionPhase = 'idle';
      this.insertionError = result.ok ? null : result.code;
      if (this.announcementsArmed) {
        if (result.ok) this.politeSink?.announce(this.localize('docxEditorImageInserted'));
        else this.assertiveSink?.announce(this.insertionFeedback(result.code));
      }
      if (result.ok && restoreFocus && this.isConnected && this.session === owner && this.insertionGeneration === generation) this.focusEditor();
    };
    void pending.then(complete, () => complete(refused('engine-failed')));
  }

  private imagePopover(kind: 'resize' | 'description') {
    return this.findEditorPopover(`image-${kind}-popover`);
  }

  private navigateImage(direction: DocxImageDirection): void {
    const result = this.selectImage(direction);
    this.imageNavigationEmpty = !result.ok && result.code === 'no-selection';
    if (result.ok) this.editError = null;
    else if (result.code === 'no-selection') {
      if (this.announcementsArmed) this.politeSink?.announce(this.localize('docxEditorNoImage'));
    } else this.reportEditRefusal(result.code);
  }

  private releaseImageIntent(): void {
    this.imageIntent?.release();
    this.imageIntent = null;
  }

  private prepareImageIntent(): void {
    if (this.imageDialog) return;
    this.releaseToolbarSelection();
    this.releaseImageIntent();
    this.imageIntent = captureImageToolIntent(this.session);
  }

  private onImageActivationKey(event: KeyboardEvent): void {
    if (isToolActivationKey(event)) this.prepareImageIntent();
  }

  private openImageDialog(event: Event, kind: 'resize' | 'description'): void {
    const intent = this.imageIntent;
    if (!intent?.valid(this.session)) { event.preventDefault(); this.releaseImageIntent(); return; }
    if (kind === 'description') {
      const description = intent.description(this.session);
      if (!description.ok) {
        event.preventDefault(); this.releaseImageIntent(); this.reportEditRefusal(description.code); return;
      }
      this.imageTitle = description.value.title;
      this.imageDescriptionText = description.value.description;
    } else {
      this.imageWidth = imageDimensionDraft(intent.image.widthPoints);
      this.imageHeight = imageDimensionDraft(intent.image.heightPoints);
      this.imageKeepRatio = true;
    }
    this.imageDialogGeneration++;
    this.cancelImageFocusReturn?.();
    this.imageDialog = kind;
    this.editError = null;
  }

  private onImageFieldFocus(event: FocusEvent, insertion = false): void {
    const fields = event.currentTarget;
    const kind = insertion ? 'insert' : this.imageDialog;
    if (!event.isTrusted || !(fields instanceof HTMLElement) || !kind) return;
    const popover = kind === 'insert' ? this.insertionPopover() : this.imagePopover(kind);
    const generation = insertion ? this.insertionGeneration : this.imageDialogGeneration;
    const parts = ['image-width', 'image-height', 'image-ratio', 'image-title', 'image-description',
      'image-resize-apply', 'image-resize-cancel', 'image-description-apply', 'image-description-cancel',
      'image-insert-width', 'image-insert-height', 'image-insert-ratio', 'image-insert-title',
      'image-insert-description', 'image-insert-apply', 'image-insert-cancel'];
    const path = event.composedPath();
    const host = path.find(node => node instanceof HTMLElement && fields.contains(node) &&
      parts.includes(node.getAttribute('part') ?? '')) as HTMLElement | undefined;
    const native = path.find(node => node instanceof HTMLElement) as HTMLElement | undefined;
    const owned = () => {
      let active = this.ownFocus();
      if (active !== host) return false;
      while (active instanceof HTMLElement && active.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      const current = insertion ? (this.insertionPhase === 'reading' || this.insertionPhase === 'draft') &&
        generation === this.insertionGeneration : this.imageDialog === kind && generation === this.imageDialogGeneration;
      return active === native && this.isConnected && current &&
        popover?.open && fields === popover.querySelector(`[part="image-${kind}-fields"]`);
    };
    if (!host || !native || !owned()) return;
    const align = (): void => {
      const content = popover?.shadowRoot?.querySelector<HTMLElement>('[part~="content"]');
      if (!content?.offsetHeight || !content.clientHeight) return;
      const clip = content.getBoundingClientRect();
      const scale = clip.height / content.offsetHeight;
      if (!Number.isFinite(scale) || scale <= 0) return;
      const top = Math.max(0, clip.top + content.clientTop * scale);
      const bottom = Math.min(this.ownerDocument.defaultView?.innerHeight ?? 0,
        clip.top + (content.clientTop + content.clientHeight) * scale);
      const box = host.getBoundingClientRect(), nativeBox = native.getBoundingClientRect();
      const target = box.height <= bottom - top ? box : nativeBox.height <= bottom - top ? nativeBox : null;
      // Oversized controls keep the browser's own caret scrolling.
      if (!target || bottom <= top) return;
      const delta = target.top < top ? target.top - top : target.bottom > bottom ? target.bottom - bottom : 0;
      const next = Math.min(Math.max(0, content.scrollTop + delta / scale), Math.max(0, content.scrollHeight - content.clientHeight));
      if (Number.isFinite(next) && next !== content.scrollTop && owned()) content.scrollTop = next;
    };
    align();
    // Firefox can scroll the content again after focusin settles, toward the oversized field host, and
    // push an already visible control out of the clip. Re-align once per frame on scrolls that land
    // shortly after this focus. The window ends early on the first wheel, touch, pointer press or
    // key press, so a user scroll inside the dialog is never pulled back.
    const content = popover?.shadowRoot?.querySelector<HTMLElement>('[part~="content"]');
    const view = this.ownerDocument.defaultView;
    if (!content || !view) return;
    this.stopImageFieldScroll?.();
    let frame = 0;
    const intents = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    const onScroll = (): void => {
      if (frame) return;
      frame = view.requestAnimationFrame(() => { frame = 0; if (owned()) align(); });
    };
    const stop = (): void => {
      if (this.stopImageFieldScroll === stop) this.stopImageFieldScroll = undefined;
      view.clearTimeout(timer);
      content.removeEventListener('scroll', onScroll);
      for (const type of intents) content.removeEventListener(type, stop, { capture: true });
      if (frame) view.cancelAnimationFrame(frame);
      frame = 0;
    };
    this.stopImageFieldScroll = stop;
    content.addEventListener('scroll', onScroll, { passive: true });
    for (const type of intents) content.addEventListener(type, stop, { capture: true, passive: true });
    const timer = view.setTimeout(stop, 500);
  }

  // A picture drag claims its press inside the document, before it can bubble to the popover.
  private onDocumentPress = (): void => {
    if (this.imageDialog) void this.imagePopover(this.imageDialog)?.hide({ focusTrigger: false });
  };

  private onImageDialogHidden(kind: 'resize' | 'description'): void {
    if (this.imagePopover(kind)?.open || this.imageDialog !== kind) return;
    this.stopImageFieldScroll?.();
    this.stopImageFieldScroll = undefined;
    this.imageDialog = null;
    this.releaseImageIntent();
  }

  private closeImageDialog(returnToEditor: boolean): void {
    const kind = this.imageDialog;
    if (!kind) return;
    this.cancelImageFocusReturn?.();
    const session = this.session;
    const generation = this.imageDialogGeneration;
    const selectionVersion = session?.snapshot().selection.version;
    const popover = this.imagePopover(kind);
    if (!popover) return;
    const focus = this.beginFocusReturn('cancelImageFocusReturn');
    this.hideThenReturnFocus(popover, focus, session, selectionVersion, () => generation === this.imageDialogGeneration,
      returnToEditor, `[part="image-${kind}-trigger"]`);
  }

  private changeImageDimension(event: CustomEvent<{ value: string }>, axis: 'width' | 'height'): void {
    const value = event.detail.value;
    if (axis === 'width') this.imageWidth = value;
    else this.imageHeight = value;
    if (!this.imageKeepRatio || !this.imageIntent) return;
    const partner = imageRatioPartner(value, axis, this.imageIntent.image);
    if (axis === 'width') this.imageHeight = partner ?? '';
    else this.imageWidth = partner ?? '';
  }

  /** Turning the ratio back on fits the height to the current width, as the insertion dialog does. */
  private changeImageKeepRatio(checked: boolean): void {
    this.imageKeepRatio = checked;
    if (checked && this.imageIntent) this.imageHeight = imageRatioPartner(this.imageWidth, 'width', this.imageIntent.image) ?? '';
  }

  private async runImageEdit(action: DocxImageAction, fromDialog = false): Promise<void> {
    const session = this.session, sequence = this.sourceReadSequence, generation = this.imageDialogGeneration;
    const intent = this.imageIntent;
    const result = intent ? await this.settleCommand(() => intent.execute(session, action)) : refused<DocxRevision>('stale-selection');
    if (!this.commandOwnerCurrent(session, sequence) || this.imageIntent !== intent || generation !== this.imageDialogGeneration) return;
    this.syncSession();
    if (!this.commandOwnerCurrent(session, sequence) || this.imageIntent !== intent || generation !== this.imageDialogGeneration) return;
    if (result.ok) {
      this.editError = null;
      if (fromDialog) this.closeImageDialog(true);
      else if (this.isConnected && this.session === session) this.focusEditor();
    } else this.reportEditRefusal(result.code);
    if (!fromDialog && this.imageIntent === intent) this.releaseImageIntent();
  }

  private applyImageResize(): void {
    let action = imageResizeDraft(this.imageWidth, this.imageHeight);
    if (!action || !this.imageIntent) return;
    if (imageResizeUnchanged(action, this.imageIntent.image)) action = { type: 'resize-image', ...this.imageIntent.image };
    void this.runImageEdit(action, true);
  }

  private applyImageDescription(): void {
    const action = imageDescriptionDraft(this.imageTitle, this.imageDescriptionText);
    if (action) void this.runImageEdit(action, true);
  }

  private imageHandlesAvailable(): boolean {
    const snapshot = this.currentSnapshot;
    return Boolean(snapshot?.image) && snapshot?.status === 'ready' && !snapshot.readOnly && !snapshot.composing &&
      snapshot.activity === null && this.imageDialog === null && this.available({ type: 'delete-image' });
  }

  private scheduleImageFrame = (): void => {
    const view = this.ownerDocument.defaultView;
    if (!view || this.imageFrameRequest) return;
    this.imageFrameRequest = view.requestAnimationFrame(() => {
      this.imageFrameRequest = 0;
      this.syncImageFrame();
      this.syncCharts();
    });
  };

  /** Track the painted selected image in document-part coordinates, clipped to the visible viewport. */
  private syncImageFrame(): void {
    if (!this.isConnected) return;
    const image = this.imageHandlesAvailable() || this.imageDrag ? internalDocxSelectedImageElement(this.session) : null;
    if (image !== this.observedImage) {
      this.imageFrameObserver?.disconnect();
      this.observedImage = image;
      const Observer = this.ownerDocument.defaultView?.ResizeObserver;
      if (image && Observer) {
        this.imageFrameObserver ??= new Observer(() => this.scheduleImageFrame());
        this.imageFrameObserver.observe(image);
        const documentPart = this.renderRoot.querySelector('[part="document"]');
        if (documentPart) this.imageFrameObserver.observe(documentPart);
      }
    }
    // Without a selected image there is nothing to measure, so the clip is read only for one.
    const next = (() => {
      const clip = image ? this.overlayClip() : null;
      if (!image || !clip) return null;
      const box = image.getBoundingClientRect();
      if (!box.width || !box.height) return null;
      const round = (value: number) => Math.round(value * 100) / 100;
      return {
        left: clip.left, top: clip.top, width: clip.width, height: clip.height,
        frame: { left: round(box.left - clip.x), top: round(box.top - clip.y), width: round(box.width), height: round(box.height) },
      };
    })();
    const previous = this.imageClip;
    if (next === previous || (next && previous && next.left === previous.left && next.top === previous.top &&
        next.width === previous.width && next.height === previous.height && next.frame.left === previous.frame.left &&
        next.frame.top === previous.frame.top && next.frame.width === previous.frame.width && next.frame.height === previous.frame.height)) return;
    this.imageClip = next;
    if (!next && this.imageDrag) this.cancelImageDrag();
  }

  /** The visible document viewport in document-part coordinates, plus its viewport-space origin. */
  private overlayClip(): (ImageFrame & { x: number; y: number }) | null {
    const documentPart = this.renderRoot.querySelector<HTMLElement>('[part="document"]');
    const viewport = this.mount?.querySelector<HTMLElement>('[data-lr-docx-viewport]');
    if (!documentPart || !viewport) return null;
    const outer = documentPart.getBoundingClientRect(), view = viewport.getBoundingClientRect();
    const x = view.left + viewport.clientLeft, y = view.top + viewport.clientTop;
    const round = (value: number) => Math.round(value * 100) / 100;
    return { x, y, left: round(x - outer.left - documentPart.clientLeft + documentPart.scrollLeft),
      top: round(y - outer.top - documentPart.clientTop + documentPart.scrollTop), width: round(viewport.clientWidth), height: round(viewport.clientHeight) };
  }

  /** Paint supported charts over the engine's chart placeholders, following scroll, zoom and reflow. */
  private syncCharts(): void {
    if (!this.isConnected) return;
    const placements = this.currentSnapshot?.status === 'ready' ? internalDocxCharts(this.session) : [];
    // The chart painter is requested once per session while it is undefined; only a load that just
    // defined it schedules a re-measure. A defined or failed painter never re-arms the frame loop.
    const session = this.session;
    if (placements.length && session && this.chartControlSession !== session && !customElements.get(tag('lite-chart'))) {
      this.chartControlSession = session;
      void loadDocumentControls('lite-chart').then(([loaded]) => {
        if (loaded && this.isConnected && this.session === session && this.chartLayer && customElements.get(tag('lite-chart'))) this.scheduleImageFrame();
      });
    }
    const surface = placements.length ? this.mount?.querySelector('[data-lr-docx-surface]') ?? null : null;
    if (surface !== this.observedSurface) {
      this.surfaceObserver?.disconnect();
      this.observedSurface = surface;
      const Observer = this.ownerDocument.defaultView?.ResizeObserver;
      if (surface && Observer) {
        this.surfaceObserver ??= new Observer(() => this.scheduleImageFrame());
        this.surfaceObserver.observe(surface);
      }
    }
    const clip = placements.length ? this.overlayClip() : null;
    let next: ChartLayer | null = null;
    if (clip && this.mount) {
      const painted = new Map<string, Element>();
      for (const node of this.mount.querySelectorAll('[data-drawing-node-id]')) painted.set(node.getAttribute('data-drawing-node-id')!, node);
      const rendered = new Map<string, HTMLElement>();
      for (const node of this.renderRoot.querySelectorAll<HTMLElement>('[part="chart"][data-drawing-id]')) {
        rendered.set(node.getAttribute('data-drawing-id')!, node);
      }
      const round = (value: number) => Math.round(value * 100) / 100;
      const measureChrome = (drawingId: string, model: DocxChartModel): { chrome: number; measured: boolean } => {
        const host = rendered.get(drawingId);
        const titleHeight = model.title ? Math.ceil(host?.querySelector<HTMLElement>('.chart-title')?.getBoundingClientRect().height ?? 0) : 0;
        const legend = model.series.length > 1
          ? host?.querySelector(tag('lite-chart'))?.shadowRoot?.querySelector<HTMLElement>('[part="legend"]') ?? null : null;
        const legendBox = legend?.getBoundingClientRect().height ?? 0;
        const margin = (value: string) => { const parsed = parseFloat(value); return Number.isFinite(parsed) ? parsed : 0; };
        const legendStyle = legend && legendBox > 0 ? getComputedStyle(legend) : null;
        const legendHeight = legendBox > 0 ? Math.ceil(legendBox + margin(legendStyle!.marginTop) + margin(legendStyle!.marginBottom)) : 0;
        const measured = (!model.title || titleHeight > 0) && (model.series.length <= 1 || legendHeight > 0);
        return { chrome: (model.title ? titleHeight || 20 : 0) + (model.series.length > 1 ? legendHeight || 24 : 0), measured };
      };
      const charts = placements.flatMap(placement => {
        const box = painted.get(placement.drawingId)?.getBoundingClientRect();
        return box?.width && box.height ? [{ placement, frame: { left: round(box.left - clip.x), top: round(box.top - clip.y),
          width: round(box.width), height: round(box.height) }, ...measureChrome(placement.drawingId, placement.model) }] : [];
      });
      if (charts.length) next = { clip: { left: clip.left, top: clip.top, width: clip.width, height: clip.height }, charts };
    }
    const previous = this.chartLayer;
    const same = (a: ImageFrame, b: ImageFrame) => a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
    if (next === previous || (next && previous && same(next.clip, previous.clip) && next.charts.length === previous.charts.length &&
        next.charts.every((chart, index) => chart.placement === previous.charts[index]!.placement &&
          chart.chrome === previous.charts[index]!.chrome && chart.measured === previous.charts[index]!.measured &&
          same(chart.frame, previous.charts[index]!.frame)))) return;
    this.chartLayer = next;
  }

  private renderCharts(): TemplateResult | typeof nothing {
    const layer = this.chartLayer;
    if (!layer) return nothing;
    const px = (value: number) => `${value}px`;
    return html`<div class="overlay-layer" inert aria-hidden="true"
      style=${styleMap({ left: px(layer.clip.left), top: px(layer.clip.top), width: px(layer.clip.width), height: px(layer.clip.height) })}>
      ${layer.charts.map(({ placement: { drawingId, model }, frame, chrome }) => {
        const reserved = chrome ?? (model.title ? 20 : 0) + (model.series.length > 1 ? 24 : 0);
        return html`<div part="chart" data-chart-type=${model.type} data-drawing-id=${drawingId}
        style=${styleMap({ left: px(frame.left), top: px(frame.top), width: px(frame.width), height: px(frame.height) })}>
        ${model.title ? html`<div class="chart-title">${model.title}</div>` : nothing}
        <${liteChartTag} .strings=${this.strings} type=${model.type} ?stacked=${model.stacked} ?with-legend=${model.series.length > 1}
          height=${px(Math.max(32, frame.height - reserved))}
          label=${model.title || this.localize('docxEditorChart')} .labels=${model.labels}
          .datasets=${datasets(model)}></${liteChartTag}>
      </div>`;
      })}
    </div>`;
  }

  private startImageDrag(event: PointerEvent, handle: ImageHandle): void {
    if (event.button !== 0 || this.imageDrag || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    const frame = this.imageClip?.frame;
    if (!frame || !this.imageHandlesAvailable()) return;
    this.releaseToolbarSelection();
    const intent = captureImageToolIntent(this.session);
    if (!intent) return;
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture?.(event.pointerId);
    this.imageDrag = { pointerId: event.pointerId, handle, x: event.clientX, y: event.clientY, start: { ...frame }, intent };
    this.imagePreview = { ...frame, ...intent.image };
  }

  private moveImageDrag(event: PointerEvent): void {
    const drag = this.imageDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    if (!drag.intent.valid(this.session)) { this.cancelImageDrag(); return; }
    const { start, handle, intent } = drag;
    const scaleX = intent.image.widthPoints / start.width, scaleY = intent.image.heightPoints / start.height;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    const east = handle.includes('e'), west = handle.includes('w'), south = handle.includes('s'), north = handle.includes('n');
    let width = start.width + (east ? dx : west ? -dx : 0);
    let height = start.height + (south ? dy : north ? -dy : 0);
    // Corners keep the picture's proportions like word processors do; Shift inverts that choice.
    if ((handle.length === 2) !== event.shiftKey) {
      const ratio = start.height / start.width;
      if (handle === 'n' || handle === 's') width = height / ratio;
      else if (handle === 'e' || handle === 'w') height = width * ratio;
      else if (Math.abs(width / start.width - 1) >= Math.abs(height / start.height - 1)) height = width * ratio;
      else width = height / ratio;
      const lower = Math.max(1 / scaleX / width, 1 / scaleY / height), upper = Math.min(1440 / scaleX / width, 1440 / scaleY / height);
      const factor = Math.min(Math.max(1, lower), upper);
      width *= factor; height *= factor;
    } else {
      width = Math.min(Math.max(width, 1 / scaleX), 1440 / scaleX);
      height = Math.min(Math.max(height, 1 / scaleY), 1440 / scaleY);
    }
    const points = (value: number) => Math.min(1440, Math.max(1, Math.round(value * 100) / 100));
    this.imagePreview = {
      left: west ? start.left + start.width - width : start.left, top: north ? start.top + start.height - height : start.top,
      width, height, widthPoints: points(width * scaleX), heightPoints: points(height * scaleY),
    };
  }

  private async endImageDrag(event: PointerEvent): Promise<void> {
    const drag = this.imageDrag, preview = this.imagePreview;
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    this.imageDrag = null;
    this.imagePreview = null;
    if (!preview) { drag.intent.release(); return; }
    const action = { type: 'resize-image', widthPoints: preview.widthPoints, heightPoints: preview.heightPoints } as const;
    if (imageResizeUnchanged(action, drag.intent.image)) { drag.intent.release(); return; }
    const session = this.session, sequence = this.sourceReadSequence;
    const result = await this.settleCommand(() => drag.intent.execute(session, action));
    if (!this.commandOwnerCurrent(session, sequence)) return;
    this.syncSession();
    if (!this.commandOwnerCurrent(session, sequence)) return;
    if (result.ok) {
      this.editError = null;
      if (this.isConnected && this.session === session) this.focusEditor();
    } else this.reportEditRefusal(result.code);
  }

  private cancelImageDrag(): void {
    const drag = this.imageDrag;
    this.imageDrag = null;
    this.imagePreview = null;
    drag?.intent.release();
  }

  private renderImageHandles(): TemplateResult | typeof nothing {
    const clip = this.imageClip;
    if (!clip) return nothing;
    const box = this.imagePreview ?? clip.frame;
    const px = (value: number) => `${value}px`;
    const preview = this.imagePreview;
    const dimension = (value: number) => formatNumber(value, this.effectiveLocale, { maximumFractionDigits: 1 });
    return html`<div class="image-layer" style=${styleMap({ left: px(clip.left), top: px(clip.top), width: px(clip.width), height: px(clip.height) })}>
      <div part="image-frame" data-dragging=${preview ? 'true' : 'false'}
        style=${styleMap({ left: px(box.left), top: px(box.top), width: px(box.width), height: px(box.height) })}>
        ${imageHandles.map(handle => html`<span part="image-handle" data-handle=${handle} aria-hidden="true"
          @pointerdown=${(event: PointerEvent) => this.startImageDrag(event, handle)}
          @pointermove=${(event: PointerEvent) => this.moveImageDrag(event)}
          @pointerup=${(event: PointerEvent) => this.endImageDrag(event)}
          @pointercancel=${() => this.cancelImageDrag()}
          @lostpointercapture=${() => { if (this.imageDrag) this.cancelImageDrag(); }}></span>`)}
        ${preview ? html`<span part="image-size" aria-hidden="true">${this.localize('docxEditorImageDimensions', undefined,
          { width: dimension(preview.widthPoints), height: dimension(preview.heightPoints) })}</span>` : nothing}
      </div>
    </div>`;
  }

  /** The command palette once its element is defined; it loads on the first `openCommands()`. */
  private palette(): EditorCommandPalette | null {
    const palette = this.renderRoot.querySelector<EditorCommandPalette>('[part="command-palette"]');
    return palette && typeof palette.openPalette === 'function' ? palette : null;
  }

  private resetCommands(): void {
    this.commandGeneration++;
    this.commandsOpen = false;
    this.selectedCommand = null;
    this.commandIntent?.lease?.release();
    this.commandIntent = null;
    this.commandRows = [];
    this.commandSources.clear();
    this.palette()?.close();
  }

  private commandIntentValid(selectionBound = true): boolean {
    const intent = this.commandIntent;
    if (!intent || !this.isConnected || intent.session !== this.session) return false;
    if (!selectionBound) return true;
    const state = this.session?.snapshot();
    return (state?.revision?.documentId ?? null) === (intent.revision?.documentId ?? null) &&
      (state?.revision?.value ?? null) === (intent.revision?.value ?? null) &&
      (state?.selection.version ?? 0) === intent.selectionVersion;
  }

  private commandAvailability(item: DocxCommandDescriptor): DocxCommandAvailability {
    const state = this.currentSnapshot;
    // New and Open replace the whole document, so a selection that settles after the palette
    // opened (a late caret from the click that preceded the shortcut) must not disable them.
    const documentWide = item.intent === 'new' || item.intent === 'open';
    if (!this.commandIntentValid(!documentWide)) return { enabled: false, reason: 'stale-selection' };
    if (this.openInProgress || state?.activity) return { enabled: false, reason: 'busy' };
    if (state?.composing) return { enabled: false, reason: 'composing' };
    if (item.intent === 'new' || item.intent === 'open') return { enabled: true };
    if (state?.status !== 'ready') return { enabled: false, reason: 'not-ready' };
    if (item.action) {
      if (state.readOnly) return { enabled: false, reason: 'read-only' };
      if (!this.commandIntent?.lease && item.action !== 'undo' && item.action !== 'redo')
        return { enabled: false, reason: 'no-selection' };
      return this.can(item.action);
    }
    return { enabled: true };
  }

  private reasonText(reason: DocxRefusalCode): string {
    const key = reason === 'read-only' ? 'docxEditorReasonReadOnly' : reason === 'busy' ? 'docxEditorReasonBusy' :
      reason === 'composing' ? 'docxEditorReasonComposing' : reason === 'not-ready' || reason === 'destroyed' ? 'docxEditorReasonNotReady' :
      reason.startsWith('stale-') ? 'docxEditorReasonStale' : reason === 'no-selection' ? 'docxEditorReasonSelection' : 'docxEditorReasonUnsupported';
    return this.localize(key);
  }

  private refreshCommands(): void {
    if (!this.commandsOpen) return;
    const sources = new Map<LyraCommand, DocxCommandDescriptor>();
    this.commandRows = Object.freeze(DOCX_COMMAND_CATALOG.map(item => {
      const availability = this.commandAvailability(item);
      const description = this.localize(item.descriptionKey);
      const row: LyraCommand = Object.freeze({ commandId: item.id, label: this.localize(item.labelKey),
        group: this.localize(`docxEditorCommand${item.group[0]!.toUpperCase()}${item.group.slice(1)}`),
        description: availability.enabled ? description : this.localize('docxEditorCommandUnavailable', undefined,
          { description, reason: this.reasonText(availability.reason ?? 'unsupported') }),
        disabled: !availability.enabled, ...(item.shortcut ? { shortcut: item.shortcut } : {}) });
      sources.set(row, item);
      return row;
    }));
    this.commandSources = sources;
  }

  /** Open searchable commands for this editor, retaining the original document selection. */
  openCommands(): void {
    if (!this.isConnected || this.commandsOpen || this.currentSnapshot?.composing || this.currentSnapshot?.activity || this.openInProgress) return;
    this.releaseToolbarSelection();
    const owner = this.session, retained = owner?.retainSelection();
    if (!this.isConnected || this.session !== owner) { if (retained?.ok) retained.value.release(); return; }
    const state = owner?.snapshot();
    this.commandIntent = { session: owner, revision: state?.revision ?? null,
      selectionVersion: state?.selection.version ?? 0, lease: retained?.ok ? retained.value : null };
    this.commandsOpen = true;
    this.selectedCommand = null;
    this.refreshCommands();
    const generation = ++this.commandGeneration;
    const active = () => generation === this.commandGeneration && this.isConnected && this.commandsOpen;
    void Promise.all([this.updateComplete, loadDocumentControls('command-palette')]).then(async ([, [loaded]]) => {
      if (!active()) return;
      // The palette loads on first use; a failed load leaves the commands closed and retries next time.
      if (!loaded || !this.palette()) { this.resetCommands(); return; }
      await (this.palette() as EditorCommandPalette & { updateComplete?: Promise<unknown> }).updateComplete;
      if (!active()) return;
      const palette = this.palette();
      // Return the modal to its command trigger; refocusing the document can collapse its retained selection.
      this.renderRoot.querySelector<HTMLElement>('[part="commands-button"]')?.focus({ preventScroll: true });
      if (generation !== this.commandGeneration || !this.isConnected || !this.commandsOpen) return;
      palette?.openPalette();
      if (!palette?.open) this.resetCommands();
    });
  }

  private onCommandSelected = (event: CustomEvent<{ command: LyraCommand }>): void => {
    event.stopPropagation();
    const item = this.commandSources.get(event.detail.command);
    if (!item || !this.commandAvailability(item).enabled) return;
    if (item.intent === 'new' || item.intent === 'open') {
      this.selectedCommand = null;
      if (!this.acceptFileRequest(item.intent, 'command-palette') || !this.commandAvailability(item).enabled) return;
      // A browser file picker needs the user's activation while the command selection is being dispatched.
      if (item.intent === 'open' && !this.hasUnsavedContent()) { this.openFilePicker(); return; }
      this.selectedFileSequence = this.sourceReadSequence;
    }
    this.selectedCommand = item;
  };

  private onCommandsHidden = async (event: Event): Promise<void> => {
    event.stopPropagation();
    if (!this.commandsOpen) return;
    const item = this.selectedCommand, intent = this.commandIntent;
    const available = item && this.commandAvailability(item).enabled;
    this.commandsOpen = false;
    this.selectedCommand = null;
    this.commandIntent = null;
    this.commandSources.clear();
    this.commandRows = [];
    this.commandGeneration++;
    if (!item || !intent || !available) { intent?.lease?.release(); return; }
    const action = buildDocxCommandAction(item.id);
    if (action && intent.session) {
      const owner = intent.session, sequence = this.sourceReadSequence, generation = this.commandGeneration;
      let result: DocxResult<DocxRevision>;
      try { result = await this.settleCommand(() => owner.execute(action, { expectedRevision: intent.revision ?? undefined,
        selection: intent.lease ?? undefined })); }
      finally { intent.lease?.release(); }
      if (!this.commandOwnerCurrent(owner, sequence) || generation !== this.commandGeneration) return;
      this.syncSession();
      if (!this.commandOwnerCurrent(owner, sequence) || generation !== this.commandGeneration) return;
      if (!result.ok) this.reportEditRefusal(result.code);
      else { this.editError = null; this.focusEditor(); }
      return;
    }
    if (item.intent === 'outline' || item.intent === 'checks' || item.intent === 'review') {
      this.showDocumentPanel(item.intent, intent); return;
    }
    intent.lease?.release();
    if (item.intent === 'new' || item.intent === 'open') {
      if (this.selectedFileSequence === this.sourceReadSequence) this.performFileAction(item.intent);
    } else if (item.intent === 'save') void this.save();
    else if (item.intent === 'find') this.showFind();
  };

  private showFind(): void {
    if (!this.findActionAvailable()) return;
    this.findOpen = true;
    const owner = this.session;
    void this.updateComplete.then(() => {
      if (this.isConnected && this.session === owner && this.findOpen)
        this.renderRoot.querySelector<HTMLElement>('[part="find-query"]')?.focus();
    });
  }

  private runFind(): void {
    if (!this.findActionAvailable() || !this.query) return;
    const owner = this.session;
    const query = this.query, matchCase = this.matchCase, wholeWord = this.wholeWord;
    const result = this.find(query, { matchCase, wholeWord, limit: DOCX_LIMITS.matches });
    if (!this.isConnected || this.session !== owner || query !== this.query || matchCase !== this.matchCase || wholeWord !== this.wholeWord) return;
    if (!result.ok) { this.reportEditRefusal(result.code); return; }
    const revision = owner?.snapshot().revision;
    if (!revision || revision.documentId !== result.value.revision.documentId || revision.value !== result.value.revision.value) return;
    this.editError = null;
    this.searchResults = result.value;
    this.searchIndex = -1;
    if (this.announcementsArmed) this.politeSink?.announce(this.localize('docxEditorFindCount', undefined,
      { count: result.value.matches.length }));
  }

  private chooseMatch(index: number): void {
    if (!this.findActionAvailable()) return;
    const owner = this.session, results = this.searchResults;
    const match = results?.matches[index];
    if (!match || !results) return;
    const result = this.selectMatch(match.id, { expectedRevision: results.revision });
    if (!this.isConnected || this.session !== owner || this.searchResults !== results) return;
    if (result.ok) { this.searchIndex = index; this.editError = null; }
    else { this.searchResults = null; this.searchIndex = -1; this.reportEditRefusal(result.code); }
  }

  private navigateMatch(direction: -1 | 1): void {
    const results = this.searchResults;
    if (!results?.matches.length) return;
    const index = this.searchIndex < 0 && direction === -1 ? results.matches.length - 1 :
      (this.searchIndex + direction + results.matches.length) % results.matches.length;
    this.chooseMatch(index);
  }

  private replaceCurrentMatch(): void {
    if (!this.findActionAvailable(true)) return;
    const owner = this.session, results = this.searchResults, index = this.searchIndex;
    const match = results?.matches[index];
    if (!owner || !match || !results) return;
    const query = this.query, matchCase = this.matchCase, wholeWord = this.wholeWord, replacement = this.replacement;
    const fromFindBar = Boolean(this.ownFocus()?.closest('[part="find"]'));
    const result = this.replaceMatch(match.id, replacement, { expectedRevision: results.revision });
    if (!this.isConnected || this.session !== owner) return;
    if (!result.ok) { this.reportEditRefusal(result.code); return; }
    const revision = owner.snapshot().revision;
    if (!revision || revision.documentId !== result.value.documentId || revision.value !== result.value.value ||
        query !== this.query || matchCase !== this.matchCase || wholeWord !== this.wholeWord) return;
    this.searchResults = null;
    this.searchIndex = -1;
    this.editError = null;
    // Replacing invalidates every old match id. Advance only within a newly qualified result set.
    this.runFind();
    const fresh = this.searchResults as DocxSearchResults | null;
    if (fresh?.matches.length) {
      const next = replacementSearchIndex({ query, replacement, before: match.before, after: match.after, matchCase, wholeWord,
        previousCount: results.matches.length, nextCount: fresh.matches.length, index, truncated: results.truncated || fresh.truncated });
      if (next >= 0) this.chooseMatch(next);
    }
    if (this.announcementsArmed) this.politeSink?.announce(this.localize('docxEditorReplaced'));
    // The engine focuses the document to edit it, where the next Enter would type into the text. Keep
    // focus on the button, or in the query once replacing the last match has disabled the button.
    if (fromFindBar) this.recoverLostFocus(['[part="find-replace-button"]:not([disabled])', '[part="find-query"]'], () => this.findOpen, true);
  }

  /**
   * After the next render, focus the first of `selectors` that is present when focus was dropped
   * (to the page or a now-disabled control, or with `fromDocument` to the editing surface) and `still()` holds.
   */
  private recoverLostFocus(selectors: readonly string[], still: () => boolean, fromDocument = false): void {
    const owner = this.session, sequence = this.sourceReadSequence, doc = this.ownerDocument;
    void this.updateComplete.then(() => {
      if (!this.commandOwnerCurrent(owner, sequence) || this.ownerDocument !== doc || !still()) return;
      const active = doc.activeElement;
      let lost = !active || active === doc.body || active === doc.documentElement || (fromDocument && Boolean(this.mount?.contains(active)));
      // A composed control disables its inner element only in its own later render, so every level is checked.
      for (let level = active; level && !lost; level = level.shadowRoot?.activeElement ?? null)
        lost = Boolean(level.matches?.(':disabled')) || Boolean(level.closest?.('[disabled]'));
      if (!lost) return;
      for (const selector of selectors) {
        const target = this.renderRoot.querySelector<HTMLElement>(selector);
        if (target) { target.focus(); return; }
      }
    });
  }

  private findActionAvailable(replacing = false): boolean {
    const snapshot = this.currentSnapshot;
    return snapshot?.status === 'ready' && !snapshot.composing && snapshot.activity === null &&
      (!replacing || !snapshot.readOnly);
  }

  private onHostKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    const documentTarget = event.composedPath().some(node => node === this.mount ||
      node instanceof Node && Boolean(this.mount?.contains(node)));
    // The editor owns chords only while its document or its command trigger has focus.
    const mod = event.ctrlKey !== event.metaKey;
    if (!event.defaultPrevented && !event.repeat && !event.isComposing && event.keyCode !== 229 &&
        mod && !event.altKey && !event.shiftKey) {
      const key = event.key.toLowerCase();
      const commandTrigger = event.composedPath().some(node => node instanceof HTMLElement &&
        node.getAttribute('part') === 'commands-button');
      if (key === 'k' && (documentTarget || commandTrigger) && !this.currentSnapshot?.composing && !this.currentSnapshot?.activity) {
        event.preventDefault(); event.stopPropagation(); this.openCommands(); return;
      }
      if (documentTarget && !this.commandsOpen && key === 'f' && this.findActionAvailable()) {
        event.preventDefault(); event.stopPropagation(); this.showFind(); return;
      }
      if (documentTarget && !this.commandsOpen && key === 's' && this.findActionAvailable()) {
        event.preventDefault(); event.stopPropagation(); void this.save(); return;
      }
    }
    // A held modifier shapes the drag itself, so Escape ends the drag whatever else is pressed.
    if (event.key === 'Escape' && this.imageDrag) {
      event.preventDefault(); event.stopPropagation(); this.cancelImageDrag(); return;
    }
    // One press answers one layer: a held key must not run on into the prompt or the toolbar behind it.
    const escape = event.key === 'Escape' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    if (escape && (this.insertionPhase === 'reading' || this.insertionPhase === 'draft') &&
        event.composedPath().some(node => node instanceof HTMLElement && node.getAttribute('part') === 'image-insert-dialog')) {
      event.preventDefault(); event.stopPropagation(); this.cancelImageInsertion(true); return;
    }
    if (escape && this.insertionPhase === 'idle' && this.insertionIntent) this.cancelImageInsertion(false);
    if (escape && (this.imageReplacementPhase === 'idle' || this.imageReplacementPhase === 'reading') &&
      this.imageReplacementIntent) this.resetImageReplacement();
    if (isToolActivationKey(event)) this.handoffImageInsertion(event);
    if (event.altKey && event.key === 'F10' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      this.retainToolbarSelection();
      const targets = this.enabledToolbarButtons();
      const first = targets.find(target => target.getAttribute('data-tool-key') === 'bold') ?? targets[0];
      // Without an enabled editing tool, the first file or navigation button is the way into the toolbar.
      (first ?? this.enabledToolbarButtons(['file-actions', 'navigation-tools'].flatMap(part =>
        [...this.renderRoot.querySelectorAll<HTMLElement>(`[part="${part}"] > ${tag('button')}`)]))[0])?.focus();
      if (first) this.toolbarKey = first.getAttribute('data-tool-key') ?? 'bold';
      return;
    }
    if ((event.isComposing || event.keyCode === 229) && event.composedPath().some(node => node instanceof HTMLElement &&
      ['table-insert-popover', 'table-format-popover', 'image-resize-popover', 'image-description-popover', 'image-insert-dialog'].includes(node.getAttribute('part') ?? ''))) return;
    if (escape && this.imageDialog && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === `image-${this.imageDialog}-popover`)) {
      event.preventDefault(); event.stopPropagation(); this.closeImageDialog(false); return;
    }
    if (escape && this.tableDialogOpen && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === 'table-insert-popover')) {
      event.preventDefault();
      event.stopPropagation();
      this.closeTableDialog(false);
      return;
    }
    if (escape && this.pendingAction && !this.overlayOpen()) {
      event.preventDefault();
      this.pendingAction = null;
      this.focusEditor();
      return;
    }
    if (escape && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === 'link-popover' && (node as HTMLElement & { open?: boolean }).open === true)) {
      event.preventDefault();
      this.closeLinkEditor();
      return;
    }
    if (escape && this.findOpen && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === 'find')) {
      event.preventDefault();
      this.findOpen = false;
      this.focusEditor();
      return;
    }
    const openPanel = this.documentPanel;
    if (escape && openPanel && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === 'document-panel')) {
      event.preventDefault();
      this.closeDocumentPanel();
      this.renderRoot.querySelector<HTMLElement>(`#tool-${openPanel}`)?.focus();
      return;
    }
    // A picker or panel closes itself on any Escape, so these two only record where focus goes afterwards.
    if (event.key === 'Escape' && event.composedPath().some(node => node instanceof HTMLElement &&
      ['paragraph-style', 'font-family'].includes(node.getAttribute('part') ?? '') &&
      Boolean((node as HTMLElement & { open?: boolean }).open))) {
      this.pickerFocusReturn = true;
      return;
    }
    // An open tool panel closes itself and returns focus to its trigger, even while its trigger keeps focus.
    if (event.key === 'Escape' && ['text-color-popover', 'highlight-popover', 'line-spacing-popover', 'table-format-popover'].some(part =>
      Boolean(this.renderRoot.querySelector<HTMLElement & { open?: boolean }>(`[part="${part}"]`)?.open))) {
      this.pickerFocusReturn = false;
      return;
    }
    const toolbarTarget = event.composedPath().find(node => node instanceof HTMLElement &&
      node.hasAttribute('data-tool-key') && this.renderRoot.contains(node));
    if (toolbarTarget && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
      ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      const targets = this.enabledToolbarButtons();
      if (targets.length === 0) return;
      event.preventDefault();
      const current = Math.max(0, targets.indexOf(toolbarTarget as HTMLElement));
      const forward = this.effectiveDirection === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? targets.length - 1 :
        event.key === forward ? (current + 1) % targets.length : (current - 1 + targets.length) % targets.length;
      const target = targets[next];
      if (target) {
        this.toolbarKey = target.getAttribute('data-tool-key') ?? 'bold';
        target.focus();
      }
      return;
    }
    // An open tooltip or popup takes Escape first (it closes without moving focus); the next Escape leaves the toolbar.
    if (escape && !this.overlayOpen() && this.ownFocus()?.closest('[part="toolbar"]')) {
      event.preventDefault();
      this.releaseToolbarSelection();
      this.focusEditor();
    }
  };

  /** Contains an event raised by one of the editor's own shadow-tree controls; slotted light-DOM content keeps its events. */
  private stopInnerEvent = (event: Event): void => {
    let node = event.composedPath()[0] as Node | undefined;
    for (let depth = 0; node && depth < 64; depth++) {
      const root = node.getRootNode();
      if (root === this.renderRoot) { event.stopPropagation(); return; }
      node = (root as Partial<ShadowRoot>).host;
    }
  };

  /** Whether one of the editor's own popups (a tooltip, panel, picker list or the command palette) is open and owns Escape. */
  private overlayOpen(): boolean {
    if (this.commandsOpen) return true;
    const selector = ['tooltip', 'popover', 'select', 'combobox', 'color-picker'].map(name => tag(name)).join(', ');
    for (const node of this.renderRoot.querySelectorAll?.(selector) ?? [])
      if ((node as Element & { open?: unknown }).open === true) return true;
    return false;
  }

  /** A trigger's tooltip would otherwise cover its open panel and take Escape from it. */
  private onToolbarPanelShow = (event: Event): void => {
    const panel = event.target as Element | null;
    if (panel?.localName !== tag('popover') || event.defaultPrevented) return;
    // Retries a document control whose earlier load failed; a no-op once they are defined.
    void loadDocumentControls(...documentControls);
    this.openPanelTrigger = panel.querySelector(':scope > [slot="trigger"]')?.id ?? null;
    for (const tooltip of this.renderRoot.querySelectorAll<HTMLElement & { open: boolean; hide(): Promise<void> }>(tag('tooltip')))
      if (tooltip.open) void tooltip.hide();
  };

  private onToolbarPanelHidden = (event: Event): void => {
    const panel = event.target as Element | null;
    if (panel?.localName === tag('popover') && panel.querySelector(':scope > [slot="trigger"]')?.id === this.openPanelTrigger)
      this.openPanelTrigger = null;
  };

  private onToolbarFocusIn = (event: FocusEvent): void => {
    const target = event.composedPath().find(node => node instanceof HTMLElement &&
      node.hasAttribute('data-tool-key') && this.renderRoot.contains(node)) as HTMLElement | undefined;
    if (target) this.toolbarKey = target.getAttribute('data-tool-key') ?? 'bold';
  };

  private enabledToolbarButtons(buttons: Iterable<HTMLElement> = this.renderRoot.querySelectorAll<HTMLElement>('[data-tool-key]')): HTMLElement[] {
    return [...buttons]
      .filter(button => !button.hasAttribute('disabled') && !button.hidden && !button.inert &&
        !button.closest('[inert]') && button.getAttribute('aria-hidden') !== 'true');
  }

  private async runToolbarCommand(command: DocxCommand): Promise<void> {
    const owner = this.session, sequence = this.sourceReadSequence;
    const lease = this.toolbarSelection;
    this.toolbarSelection = null;
    let result: DocxResult<DocxRevision>;
    try { result = await this.execute(command, lease ? { selection: lease } : {}); }
    finally { lease?.release(); }
    if (!this.commandOwnerCurrent(owner, sequence)) return;
    if (!result.ok && result.code === 'engine-failed') this.reportError(result.code);
    if (this.commandOwnerCurrent(owner, sequence)) this.focusEditor();
  }

  private openFilePicker(): void {
    this.renderRoot.querySelector<HTMLInputElement>('[part="file-input"]')?.click();
  }

  private acceptFileRequest(action: 'new' | 'open', source: DocxFileRequestDetail['source']): boolean {
    if (this.dispatchingFileRequest || this.openInProgress || this.currentSnapshot?.activity || !this.isConnected) return false;
    const owner = this.session, sequence = this.sourceReadSequence;
    this.dispatchingFileRequest = true;
    try {
      const event = this.emit(action === 'new' ? 'lr-new-request' : 'lr-open-request',
        { source, currentRevision: this.currentSnapshot?.revision ?? null }, { cancelable: true });
      return !event.defaultPrevented && this.commandOwnerCurrent(owner, sequence) &&
        !this.openInProgress && !this.currentSnapshot?.activity;
    } finally { this.dispatchingFileRequest = false; }
  }

  private requestToolbarAction(action: 'new' | 'open'): void {
    if (this.acceptFileRequest(action, 'toolbar')) this.performFileAction(action);
  }

  private performFileAction(action: 'new' | 'open'): void {
    this.releaseToolbarSelection();
    if (this.hasUnsavedContent()) {
      this.pendingAction = action;
      void this.updateComplete.then(() => {
        if (this.pendingAction === action) this.renderRoot.querySelector<HTMLElement>('[part="keep-button"]')?.focus();
      });
      return;
    }
    if (action === 'new') this.newFromToolbar();
    else this.openFilePicker();
  }

  private newFromToolbar(): void {
    const sourceRead = this.sourceReadSequence + 1;
    void this.newDocument().then(async result => {
      await this.updateComplete;
      if (!this.isConnected || sourceRead !== this.sourceReadSequence) return;
      if (result.ok) this.focusEditor();
      else this.renderRoot.querySelector<HTMLElement>('[part="new-button"]')?.focus();
    });
  }

  private confirmToolbarAction(): void {
    const action = this.pendingAction;
    this.pendingAction = null;
    if (action === 'new') this.newFromToolbar();
    else if (action === 'open') this.openFilePicker();
  }

  /** The control that opened the picker can be gone, such as the discard prompt, which drops focus to the page. */
  private onFilePickerDismissed = (): void => {
    this.recoverLostFocus(['[part="open-button"]:not([disabled])', '[part="file-actions"] > :not([disabled])',
      '[part="commands-button"]:not([disabled])'], () => this.pendingAction === null);
  };

  private onFileSelected = (event: Event): void => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.item(0);
    input.value = '';
    if (!file) this.onFilePickerDismissed();
    else {
      const sourceRead = this.sourceReadSequence + 1;
      const pending = this.open(file);
      void pending.then(async result => {
        await this.updateComplete;
        if (!this.isConnected || sourceRead !== this.sourceReadSequence) return;
        if (result.ok) this.focusEditor();
        else this.renderRoot.querySelector<HTMLElement>('[part="open-button"]')?.focus();
      });
    }
  };

  private statusText(): string {
    const snapshot = this.currentSnapshot;
    if (this.openingFile || snapshot?.status === 'opening') return this.localize('docxEditorOpening');
    if (snapshot?.activity === 'inserting-image') return this.localize('docxEditorInsertingImage');
    if (snapshot?.activity === 'replacing-image') return this.localize('docxEditorReplacingImage');
    if (snapshot?.activity === 'saving') return this.localize('docxEditorSaving');
    if (snapshot?.status === 'error' || this.localError) return this.localize('docxEditorError');
    if (snapshot?.status === 'destroyed') return this.localize('docxEditorDisconnected');
    if (snapshot?.dirty) return this.localize('docxEditorUnsaved');
    if (snapshot?.status === 'ready') return this.localize('docxEditorReady');
    if (this.wasDisconnected) return this.localize('docxEditorDisconnected');
    return this.localize('docxEditorIdle');
  }

  private renderToolIcon(name: ToolIcon): TemplateResult {
    return html`<span class="tool-icon" aria-hidden="true"><slot name=${`${name}-icon`}><${iconTag} .path=${toolIcons[name].path}></${iconTag}></slot></span>`;
  }

  private renderTooltip(name: ToolIcon, content = this.localize(toolIcons[name].label)): TemplateResult {
    // Image replacement explains its accepted formats in the same bubble, never in a second native title tooltip.
    if (name === 'image-replace') return html`<${tooltipTag} for="tool-image-replace" top-layer
      ?disabled=${this.openPanelTrigger === 'tool-image-replace'}>${content}<br>${this.localize('docxEditorReplaceImageHint')}</${tooltipTag}>`;
    return html`<${tooltipTag} for=${`tool-${name}`} content=${content} top-layer
      ?disabled=${this.openPanelTrigger === `tool-${name}`}></${tooltipTag}>`;
  }

  private renderTooltips(fileTools: readonly FileTool[]): TemplateResult {
    return html`<div class="tooltips">${fileTools.map(name => this.renderTooltip(name))}
      ${permanentTooltipNames.map(name => this.renderTooltip(name))}</div>`;
  }

  private renderCommand(command: DocxCommand): TemplateResult {
    const availability = this.currentSnapshot?.commands[command];
    const formatting = command !== 'undo' && command !== 'redo';
    const active = availability?.active, enabled = this.usable(command, availability);
    return html`<${buttonTag}
      part="format-button"
      id=${`tool-${command}`} aria-label=${this.localize(commandLabels[command])}
      data-command=${command}
      data-tool-key=${command}
      data-active=${active === true ? 'true' : 'false'}
      size="s"
      appearance=${active === true ? 'filled' : active === 'mixed' ? 'filled-outlined' : 'quiet'}
      ?disabled=${!enabled}
      tabindex=${enabled && this.toolbarKey === command ? '0' : '-1'}
      .pressed=${formatting ? active === 'mixed' ? 'mixed' : active === true : null}
      @pointerdown=${() => { if (formatting) this.retainToolbarSelection(); }}
      @click=${() => this.runToolbarCommand(command)}
    >${this.renderToolIcon(command)}</${buttonTag}>`;
  }

  private renderAlignment(value: typeof alignments[number]): TemplateResult {
    const edit: DocxEdit = { type: 'alignment', value };
    const active = this.currentSnapshot?.formatting.alignment === value;
    const key = `docxEditorAlign${value[0]!.toUpperCase()}${value.slice(1)}`;
    return html`<${buttonTag} part="edit-button" data-edit="alignment" data-value=${value}
      id=${`tool-alignment-${value}`} aria-label=${this.localize(key)}
      data-tool-key=${`alignment-${value}`}
      size="s" appearance=${active ? 'filled' : 'quiet'} .pressed=${active}
      ?disabled=${!this.available(edit)}
      tabindex=${this.toolbarKey === `alignment-${value}` ? '0' : '-1'}
      @pointerdown=${() => this.retainToolbarSelection()}
      @click=${() => this.runEdit(edit)}>${this.renderToolIcon(`alignment-${value}`)}</${buttonTag}>`;
  }

  private renderList(kind: typeof listKinds[number]): TemplateResult {
    const edit: DocxEdit = { type: 'toggle-list', kind };
    const active = kind === 'bullet' ? this.currentSnapshot?.formatting.bulletList :
      this.currentSnapshot?.formatting.numberedList;
    return html`<${buttonTag} part="edit-button" data-edit="toggle-list" data-kind=${kind}
      id=${`tool-list-${kind}`} aria-label=${this.localize(toolIcons[`list-${kind}`].label)}
      data-tool-key=${`toggle-list-${kind}`}
      size="s" appearance=${active ? 'filled' : 'quiet'} .pressed=${Boolean(active)}
      ?disabled=${!this.available(edit)}
      tabindex=${this.toolbarKey === `toggle-list-${kind}` ? '0' : '-1'}
      @pointerdown=${() => this.retainToolbarSelection()}
      @click=${() => this.runEdit(edit)}>${this.renderToolIcon(`list-${kind}`)}</${buttonTag}>`;
  }

  private renderEditingTools(): TemplateResult {
    const ready = this.currentSnapshot?.status === 'ready';
    const editable = ready && !this.currentSnapshot?.readOnly && !this.currentSnapshot?.composing &&
      this.currentSnapshot?.activity === null;
    const formatting = this.currentSnapshot?.formatting;
    const swatches = this.swatchItems();
    return html`<div part="editing-tools" role="group" aria-label=${this.localize('docxEditorFormatting')}>
      <div class="font-tools">
      <${selectTag} .strings=${this.strings} part="paragraph-style" data-edit="paragraph-style" size="s" top-layer
        aria-label=${this.localize('docxEditorParagraphStyle')}
        placeholder=${this.localize('docxEditorParagraphStyle')}
        .value=${formatting?.paragraphStyleId ?? ''} ?disabled=${!editable}
        @pointerdown=${() => this.retainToolbarSelection()}
        @lr-show=${() => this.loadParagraphStyles()}
        @lr-after-hide=${() => this.onPickerClosed()}
        @lr-change=${(event: CustomEvent<{ value: string | string[] }>) => this.onParagraphStyleChange(event)}>
        ${formatting?.paragraphStyleId && !this.paragraphStyleItems.some(item => item.id === formatting.paragraphStyleId) ?
          html`<${optionTag} value=${formatting.paragraphStyleId}>${formatting.paragraphStyleId}</${optionTag}>` : nothing}
        ${this.paragraphStyleItems.map(item => html`<${optionTag} value=${item.id}>${item.label}</${optionTag}>`)}
      </${selectTag}>
      <${comboboxTag} .strings=${this.strings} part="font-family" data-edit="font-family" size="s" top-layer allow-custom-value
        aria-label=${this.localize('docxEditorFontFamily')}
        placeholder=${this.localize('docxEditorFontFamily')}
        .value=${formatting?.fontFamily ?? []} ?disabled=${!editable}
        @pointerdown=${() => this.retainToolbarSelection()}
        @lr-show=${() => this.loadFontFamilies()}
        @lr-after-hide=${() => this.onPickerClosed()}
        @lr-change=${(event: CustomEvent<{ value: string | string[] }>) => this.onFontFamilyChange(event)}>
        ${formatting?.fontFamily && !this.fontFamilyItems.includes(formatting.fontFamily) ?
          html`<${optionTag} value=${formatting.fontFamily}>${formatting.fontFamily}</${optionTag}>` : nothing}
        ${this.fontFamilyItems.map(family => html`<${optionTag} value=${family}>${family}</${optionTag}>`)}
      </${comboboxTag}>
      <${numberInputTag} .strings=${this.strings} part="font-size" data-edit="font-size" size="s"
        aria-label=${this.localize('docxEditorFontSize')}
        placeholder=${this.localize('docxEditorFontSize')}
        min="1" max="1638" step="0.5" inputmode="decimal"
        .value=${formatting?.fontSizePoints == null ? '' : String(formatting.fontSizePoints)}
        ?disabled=${!editable}
        @pointerdown=${() => this.retainToolbarSelection()}
        @lr-change=${(event: CustomEvent<{ value: string }>) => this.onFontSizeChange(event)}></${numberInputTag}>
      </div>
      <div part="format-actions">${commands.map(command => this.renderCommand(command))}
        ${this.renderEditButton({ type: 'clear-formatting' }, 'clear-formatting')}</div>
      <div part="alignment-actions" role="group" aria-label=${this.localize('docxEditorAlignment')}>
        ${alignments.map(value => this.renderAlignment(value))}
      </div>
      <div part="list-actions" role="group" aria-label=${this.localize('docxEditorLists')}>
        ${listKinds.map(kind => this.renderList(kind))}
        ${this.renderEditButton({ type: 'indent', direction: 'decrease' }, 'indent-decrease')}
        ${this.renderEditButton({ type: 'indent', direction: 'increase' }, 'indent-increase')}
        ${this.renderToolPopover('line-spacing', Boolean(editable) && this.available({ type: 'line-spacing', multiple: 1 }), html`
          <div part="line-spacing-options" role="group" aria-label=${this.localize('docxEditorLineSpacing')}>
            ${lineSpacings.map(multiple => html`<${buttonTag} part="line-spacing-option" data-value=${multiple} size="s" appearance="quiet"
              ?disabled=${!editable}
              @click=${() => this.applyPopoverEdit({ type: 'line-spacing', multiple }, 'line-spacing-popover')}>${formatNumber(multiple, this.effectiveLocale, { minimumFractionDigits: 1 })}</${buttonTag}>`)}
          </div>`)}
      </div>
      <div class="color-tools">
        ${this.renderToolPopover('text-color', Boolean(editable), html`
          <div part="text-color-fields" class="color-fields">
            <${swatchPickerTag} part="text-color-swatches" size="s" aria-label=${this.localize('docxEditorTextColor')}
              .items=${swatches.text} .value=${live(this.lastTextColor)} ?disabled=${!editable} .strings=${this.strings}
              @click=${(event: Event) => this.onSwatchActivation(event, color => this.applyPopoverEdit({ type: 'text-color', color }, 'text-color-popover'))}
              @keydown=${(event: Event) => this.onSwatchActivation(event, color => this.applyPopoverEdit({ type: 'text-color', color }, 'text-color-popover'))}></${swatchPickerTag}>
            <${buttonTag} part="color-auto" data-edit="text-color-auto" size="s" appearance="quiet"
              ?disabled=${!this.available({ type: 'text-color', color: 'auto' })}
              @click=${() => this.applyPopoverEdit({ type: 'text-color', color: 'auto' }, 'text-color-popover')}>${this.localize('docxEditorAutomaticColor')}</${buttonTag}>
            <${colorPickerTag} part="text-color-custom" inline size="s" format="hex" without-format-toggle
              label=${this.localize('docxEditorCustomColor')} .value=${live(this.lastTextColor)} ?disabled=${!editable}
              .strings=${this.strings}
              @lr-change=${(event: Event) => this.onCustomColorChange(event)}></${colorPickerTag}>
          </div>`, this.lastTextColor)}
        ${this.renderToolPopover('highlight', Boolean(editable), html`
          <div part="highlight-fields" class="color-fields">
            <${swatchPickerTag} part="highlight-swatches" size="s" aria-label=${this.localize('docxEditorHighlight')}
              .items=${swatches.highlight} .value=${live(this.lastHighlight)} ?disabled=${!editable} .strings=${this.strings}
              @click=${(event: Event) => this.onSwatchActivation(event, color => this.applyPopoverEdit({ type: 'highlight', color: color as DocxHighlight }, 'highlight-popover'))}
              @keydown=${(event: Event) => this.onSwatchActivation(event, color => this.applyPopoverEdit({ type: 'highlight', color: color as DocxHighlight }, 'highlight-popover'))}></${swatchPickerTag}>
            <${buttonTag} part="highlight-none" size="s" appearance="quiet"
              ?disabled=${!this.available({ type: 'highlight', color: 'none' })}
              @click=${() => this.applyPopoverEdit({ type: 'highlight', color: 'none' }, 'highlight-popover')}>${this.localize('docxEditorNoHighlight')}</${buttonTag}>
          </div>`, highlightColors.find(([value]) => value === this.lastHighlight)![1])}
      </div>
    </div>`;
  }

  /** Swatch items keep their identity until a label changes, so closed pickers skip re-rendering. */
  private swatchItems() {
    const text = textColors.map(([color, name]) => ({ value: color, color, label: this.localize(`docxEditorColor${name}`) }));
    const highlight = highlightColors.map(([value, color, name]) => ({ value, color, label: this.localize(`docxEditorColor${name}`) }));
    const key = [...text, ...highlight].map(item => item.label).join('\u0000');
    if (this.colorItems?.key !== key) this.colorItems = { key, text, highlight };
    return this.colorItems;
  }

  /** One icon action that edits the current selection and returns to the document. */
  private renderEditButton(edit: DocxEdit, icon: ToolIcon): TemplateResult {
    return html`<${buttonTag} part="edit-button" id=${`tool-${icon}`} data-edit=${edit.type} data-tool-key=${icon}
      size="s" appearance="quiet" aria-label=${this.localize(toolIcons[icon].label)}
      ?disabled=${!this.available(edit)} tabindex=${this.toolbarKey === icon ? '0' : '-1'}
      @pointerdown=${() => this.retainToolbarSelection()}
      @click=${() => this.runEdit(edit)}>${this.renderToolIcon(icon)}</${buttonTag}>`;
  }

  /** An icon trigger opening a small panel; the selection is leased before focus leaves the document. */
  private renderToolPopover(name: 'text-color' | 'highlight' | 'line-spacing', enabled: boolean, content: TemplateResult, swatch?: string): TemplateResult {
    return html`<${popoverTag} part=${`${name}-popover`} popup-role="dialog" placement="bottom-start" top-layer
      aria-label=${this.localize(toolIcons[name].label)} @lr-after-hide=${() => this.onPickerClosed()}>
      <${buttonTag} slot="trigger" part=${name} id=${`tool-${name}`} data-tool-key=${name} size="s" appearance="quiet"
        aria-label=${this.localize(toolIcons[name].label)} ?disabled=${!enabled}
        tabindex=${this.toolbarKey === name ? '0' : '-1'}
        @pointerdown=${() => this.retainToolbarSelection()}
        @keydown=${(event: KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') this.retainToolbarSelection(); }}>
        <span class="tool-glyph" style=${styleMap(swatch ? { '--_tool-swatch': swatch } : {})}>${this.renderToolIcon(name)}</span>
      </${buttonTag}>
      ${content}
    </${popoverTag}>`;
  }

  private renderDocumentTools(): TemplateResult {
    const ready = this.currentSnapshot?.status === 'ready';
    const editable = ready && !this.currentSnapshot?.readOnly && !this.currentSnapshot?.composing &&
      this.currentSnapshot?.activity === null;
    return html`      <div class="insert-tools">
      ${this.renderLinkEditor(Boolean(editable))}
      <${buttonTag} part="find-toggle" id="tool-find" aria-label=${this.localize(toolIcons['find'].label)} data-tool-key="find" size="s" appearance=${this.findOpen ? 'filled' : 'quiet'}
        tabindex=${this.toolbarKey === 'find' ? '0' : '-1'}
        .pressed=${this.findOpen} ?disabled=${!ready}
        @click=${() => { if (this.findOpen) this.findOpen = false; else this.showFind(); }}>
        ${this.renderToolIcon('find')}
      </${buttonTag}>
      </div>
`;
  }

  private renderLinkEditor(editable: boolean): TemplateResult {
    return html`<${popoverTag} part="link-popover" data-edit="link" popup-role="dialog" top-layer
      aria-label=${this.localize('docxEditorLink')}
      @lr-show=${() => this.openLinkEditor()}
      @lr-after-hide=${() => this.releaseToolbarSelection()}>
      <${buttonTag} slot="trigger" part="link-trigger" id="tool-link" aria-label=${this.localize(toolIcons['link'].label)} data-tool-key="link" size="s" appearance="quiet"
        tabindex=${this.toolbarKey === 'link' ? '0' : '-1'}
        ?disabled=${!editable} @pointerdown=${() => this.retainToolbarSelection()}>
        ${this.renderToolIcon('link')}
      </${buttonTag}>
      <div part="link-fields">
        <${inputTag} .strings=${this.strings} part="link-href" type="text" inputmode="url" size="s" label=${this.localize('docxEditorLinkUrl')}
          hint=${this.localize('docxEditorLinkHint')}
          .value=${this.linkHref} @lr-input=${(event: CustomEvent<{ value: string }>) => { this.linkHref = event.detail.value; }}></${inputTag}>
        <${inputTag} .strings=${this.strings} part="link-text" size="s" label=${this.localize('docxEditorLinkText')}
          .value=${this.linkText} @lr-input=${(event: CustomEvent<{ value: string }>) => { this.linkText = event.detail.value; }}></${inputTag}>
        <div part="link-actions">
          <${buttonTag} part="link-apply" size="s" ?disabled=${!this.available(this.linkEdit())}
            @click=${() => this.applyLink()}>${this.localize('docxEditorApplyLink')}</${buttonTag}>
          <${buttonTag} part="link-remove" data-edit="remove-link" size="s" appearance="quiet"
            ?disabled=${!this.available({ type: 'remove-link' })}
            @click=${() => this.removeLink()}>
            ${this.localize('docxEditorRemoveLink')}
          </${buttonTag}>
          <${buttonTag} part="link-cancel" size="s" appearance="quiet"
            @click=${() => this.closeLinkEditor()}>${this.localize('docxEditorCancel')}</${buttonTag}>
        </div>
      </div>
    </${popoverTag}>`;
  }

  private renderImageInsertionTools(): TemplateResult {
    const intentValid = this.insertionIntent?.valid(this.session) ?? false;
    const available = this.canInsertImage().enabled;
    const reading = this.insertionPhase === 'reading';
    const draft = this.insertionPhase === 'draft';
    const fieldsDisabled = !draft || !intentValid || !available;
    const source = this.insertionBytes && imageInsertionDraft(this.insertionBytes, this.insertionWidth,
      this.insertionHeight, this.insertionTitle, this.insertionDescription);
    return html`<${popoverTag} part="image-insert-dialog" popup-role="dialog" trigger="manual"
      placement="bottom-start" top-layer aria-label=${this.localize('docxEditorInsertImage')}
      @lr-show=${(event: Event) => {
        if ((!reading && !draft) || !intentValid) event.preventDefault();
      }}
      @lr-hide=${(event: Event) => this.onImageInsertionHide(event)}>
      <${buttonTag} slot="trigger" part="image-insert-trigger" id="tool-image-insert" aria-label=${this.localize(toolIcons['image-insert'].label)} data-tool-key="image-insert" size="s" appearance="quiet" wrap
        tabindex=${this.toolbarKey === 'image-insert' ? '0' : '-1'}
        ?disabled=${!available || this.insertionPhase !== 'idle'}
        @pointerdown=${() => this.prepareImageInsertion()}
        @keydown=${(event: KeyboardEvent) => this.onImageInsertionKey(event)}
        @blur=${() => { if (this.insertionPhase === 'idle') this.cancelImageInsertion(false); }}
        @click=${() => this.openImageInsertionPicker()}>${this.renderToolIcon('image-insert')}</${buttonTag}>
      <div part="image-insert-fields" @focusin=${(event: FocusEvent) => this.onImageFieldFocus(event, true)}
        @keydown=${(event: KeyboardEvent) => {
          if (isSubmitKey(event) && event.composedPath().some(node =>
            node instanceof HTMLElement && ['image-insert-width', 'image-insert-height', 'image-insert-title'].includes(node.getAttribute('part') ?? ''))) {
            event.preventDefault(); event.stopPropagation(); this.dispatchImageInsertion();
          }
        }}>
        ${reading ? html`<p part="image-insert-hint">${this.localize('docxEditorReadingImage')}</p>` : nothing}
        ${draft ? html`
          <${numberInputTag} .strings=${this.strings} part="image-insert-width" size="s" without-steppers label=${this.localize('docxEditorImageWidth')}
            min="1" max="1440" step="any" inputmode="decimal" .value=${this.insertionWidth} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => this.changeInsertionDimension(event, 'width')}></${numberInputTag}>
          <${numberInputTag} .strings=${this.strings} part="image-insert-height" size="s" without-steppers label=${this.localize('docxEditorImageHeight')}
            min="1" max="1440" step="any" inputmode="decimal" .value=${this.insertionHeight} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => this.changeInsertionDimension(event, 'height')}></${numberInputTag}>
          <${checkboxTag} .strings=${this.strings} part="image-insert-ratio" size="s" .checked=${this.insertionKeepRatio}
            ?disabled=${fieldsDisabled || !this.insertionDefaults?.ratioAvailable}
            @lr-change=${(event: Event) => {
              this.insertionKeepRatio = (event.currentTarget as HTMLElement & { checked: boolean }).checked;
              if (this.insertionKeepRatio && this.insertionDefaults?.ratioAvailable)
                this.insertionHeight = imageRatioPartner(this.insertionWidth, 'width', this.insertionDefaults.original) ?? '';
            }}>${this.localize('docxEditorImageRatio')}</${checkboxTag}>
          <p part="image-insert-hint">${this.localize(!intentValid ? 'docxEditorImageInsertStale' :
            this.insertionDefaults?.ratioAvailable ? 'docxEditorImageInsertSizeHint' : 'docxEditorImageInsertRatioUnavailable')}</p>
          <${inputTag} .strings=${this.strings} part="image-insert-title" size="s" label=${this.localize('docxEditorImageTitle')}
            maxlength="256" .value=${this.insertionTitle} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.insertionTitle = event.detail.value; }}></${inputTag}>
          <${textareaTag} .strings=${this.strings} part="image-insert-description" size="s" with-count label=${this.localize('docxEditorImageDescription')}
            rows="4" resize="vertical" maxlength="2048" .value=${this.insertionDescription} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.insertionDescription = event.detail.value; }}></${textareaTag}>
          <p part="image-insert-hint">${this.localize('docxEditorImageInsertMetadataHint')}</p>
          <p part="image-insert-hint">${this.localize('docxEditorImageInsertScopeHint')}</p>` : nothing}
        <div part="image-insert-actions">
          ${draft ? html`<${buttonTag} part="image-insert-apply" size="s" wrap ?disabled=${fieldsDisabled || !source}
            @click=${() => this.dispatchImageInsertion()}>${this.localize('docxEditorInsertImage')}</${buttonTag}>` : nothing}
          ${reading || draft ? html`<${buttonTag} part="image-insert-cancel" size="s" appearance="quiet" ?autofocus=${reading}
            @click=${() => this.cancelImageInsertion(true)}>${this.localize('docxEditorCancel')}</${buttonTag}>` : nothing}
        </div>
      </div>
    </${popoverTag}>
    <input part="image-insert-file" type="file" accept=".png,.jpg,.jpeg,.gif,image/png,image/jpeg,image/gif"
      tabindex="-1" aria-hidden="true" @change=${this.readImageInsertionFile}
      @cancel=${() => { if (this.insertionAwaitingPicker) this.cancelImageInsertion(true); }}>
    ${this.insertionError ? html`<p part="image-insert-status">${this.insertionFeedback(this.insertionError)}</p>` : nothing}`;
  }

  private prepareTableFormatting(): void {
    if (this.tableFormattingIntent?.valid(this.session)) return;
    this.tableFormattingIntent?.release();
    this.tableFormattingIntent = captureTableToolIntent(this.session);
  }

  private async runTableFormatting(action: DocxTableAction): Promise<void> {
    const owner = this.session, intent = this.tableFormattingIntent, sequence = this.sourceReadSequence;
    if (!intent?.valid(owner)) return;
    const result = await this.settleCommand(() => intent.execute(owner, action));
    if (!this.commandOwnerCurrent(owner, sequence) || this.tableFormattingIntent !== intent) return;
    this.syncSession();
    if (!this.commandOwnerCurrent(owner, sequence) || this.tableFormattingIntent !== intent) return;
    if (!result.ok) { this.reportEditRefusal(result.code); return; }
    this.editError = null;
    intent.release();
    this.tableFormattingIntent = null;
    this.tableFormattingOpen = false;
    const popover = this.findEditorPopover('table-format-popover');
    if (!popover) return;
    const version = owner?.snapshot().selection.version;
    const focus = this.trackFocusReturn();
    returnFocusAfterHide(popover.hide({ focusTrigger: false }), focus, () => this.isConnected && this.session === owner &&
      !popover.open && owner?.snapshot().selection.version === version, () => this.focusEditor());
  }

  private renderTableFormatting(): TemplateResult {
    if (!this.currentSnapshot?.table) return html``;
    const valid = this.tableFormattingIntent?.valid(this.session) ?? false;
    const enabled = (action: DocxTableAction) => valid && this.available(action);
    const number = (value: string) => /^\d+(?:\.\d{1,3})?$/.test(value) ? Number(value) : NaN;
    const shading: DocxTableAction = { type: 'table-cell-shading', color: this.tableShading };
    const alignment: DocxTableAction = { type: 'table-cell-alignment', value: this.tableVertical };
    const width: DocxTableAction = { type: 'table-width', widthPoints: number(this.tableWidth) };
    const border: DocxTableAction = this.tableBorderStyle === 'none' ? { type: 'table-cell-borders', target: this.tableBorderTarget, style: 'none' } :
      { type: 'table-cell-borders', target: this.tableBorderTarget, style: this.tableBorderStyle,
        widthPoints: number(this.tableBorderWidth), color: this.tableBorderColor };
    const apply = (action: DocxTableAction, key: string, part: string) => html`<${buttonTag} part=${part} size="s" appearance="quiet"
      ?disabled=${!enabled(action)} @click=${() => this.runTableFormatting(action)}>${this.localize(key)}</${buttonTag}>`;
    return html`<${popoverTag} part="table-format-popover" popup-role="dialog" placement="bottom-start" top-layer
      aria-label=${this.localize('docxEditorTableFormat')}
      @lr-show=${(event: Event) => {
        if (event.target !== event.currentTarget) return;
        this.prepareTableFormatting();
        if (!this.tableFormattingIntent?.valid(this.session)) event.preventDefault();
        else this.tableFormattingOpen = true;
      }}
      @lr-after-hide=${(event: Event) => {
        if (event.target !== event.currentTarget) return;
        this.tableFormattingOpen = false;
        this.tableFormattingIntent?.release();
        this.tableFormattingIntent = null;
      }}>
      <${buttonTag} slot="trigger" part="table-format-trigger" size="s" appearance="quiet" id="tool-table-format" data-tool-key="table-format" aria-label=${this.localize('docxEditorTableFormat')}
        tabindex=${this.toolbarKey === 'table-format' ? '0' : '-1'} ?disabled=${!this.available({ type: 'table-cell-alignment', value: 'top' })}
        @pointerdown=${() => this.prepareTableFormatting()} @focusin=${() => this.prepareTableFormatting()}
        @keydown=${(event: KeyboardEvent) => { if (isToolActivationKey(event)) this.prepareTableFormatting(); }}>${this.renderToolIcon('table-format')}</${buttonTag}>
      <div part="table-format-fields">
        <p>${this.localize(this.tableFormattingOpen && !valid ? 'docxEditorTableStale' : 'docxEditorTableFormatHint')}</p>
        <div part="table-format-actions">
          ${apply({ type: 'table-header-row', enabled: true }, 'docxEditorTableHeaderOn', 'table-header-on')}
          ${apply({ type: 'table-header-row', enabled: false }, 'docxEditorTableHeaderOff', 'table-header-off')}
        </div>
        <${selectTag} .strings=${this.strings} part="table-vertical" size="s" label=${this.localize('docxEditorTableVertical')} .value=${this.tableVertical}
          ?disabled=${!valid} @lr-change=${(event: CustomEvent<{ value: string }>) => {
            if (['top', 'center', 'bottom'].includes(event.detail.value)) this.tableVertical = event.detail.value as typeof this.tableVertical;
          }}>${(['top', 'center', 'bottom'] as const).map(value => html`<${optionTag} value=${value}>
            ${this.localize(value === 'top' ? 'docxEditorTableTop' : value === 'center' ? 'docxEditorTableMiddle' : 'docxEditorTableBottom')}</${optionTag}>`)}</${selectTag}>
        ${apply(alignment, 'docxEditorTableApplyAlignment', 'table-alignment-apply')}
        <${inputTag} .strings=${this.strings} part="table-shading" size="s" label=${this.localize('docxEditorTableShading')} .value=${this.tableShading}
          maxlength="7" ?disabled=${!valid} @lr-input=${(event: CustomEvent<{ value: string }>) => { this.tableShading = event.detail.value; }}></${inputTag}>
        <div part="table-format-actions">${apply(shading, 'docxEditorTableApplyShading', 'table-shading-apply')}
          ${apply({ type: 'table-cell-shading', color: null }, 'docxEditorTableClearShading', 'table-shading-clear')}</div>
        <${numberInputTag} .strings=${this.strings} part="table-width" size="s" label=${this.localize('docxEditorTableWidth')} hint=${this.localize('docxEditorTableWidthHint')}
          min="15" max="1440" step="0.05" .value=${this.tableWidth} ?disabled=${!valid}
          @lr-input=${(event: CustomEvent<{ value: string }>) => { this.tableWidth = event.detail.value; }}></${numberInputTag}>
        ${apply(width, 'docxEditorTableApplyWidth', 'table-width-apply')}
        <${selectTag} .strings=${this.strings} part="table-border-target" size="s" label=${this.localize('docxEditorTableBorderTarget')} .value=${this.tableBorderTarget}
          ?disabled=${!valid} @lr-change=${(event: CustomEvent<{ value: string }>) => {
            if (['all', 'outside', 'inside', 'top', 'bottom', 'left', 'right'].includes(event.detail.value)) this.tableBorderTarget = event.detail.value as typeof this.tableBorderTarget;
          }}>${(['all', 'outside', 'inside', 'top', 'bottom', 'left', 'right'] as const).map(value => html`<${optionTag} value=${value}>
            ${this.localize(`docxEditorTableBorder${value[0]!.toUpperCase()}${value.slice(1)}`)}</${optionTag}>`)}</${selectTag}>
        <${selectTag} .strings=${this.strings} part="table-border-style" size="s" label=${this.localize('docxEditorTableBorderStyle')} .value=${this.tableBorderStyle}
          ?disabled=${!valid} @lr-change=${(event: CustomEvent<{ value: string }>) => {
            if (['none', 'single', 'dashed', 'dotted', 'double', 'triple', 'thick'].includes(event.detail.value)) this.tableBorderStyle = event.detail.value as typeof this.tableBorderStyle;
          }}>${(['none', 'single', 'dashed', 'dotted', 'double', 'triple', 'thick'] as const).map(value => html`<${optionTag} value=${value}>
            ${this.localize(`docxEditorTableBorder${value[0]!.toUpperCase()}${value.slice(1)}`)}</${optionTag}>`)}</${selectTag}>
        <${numberInputTag} .strings=${this.strings} part="table-border-width" size="s" label=${this.localize('docxEditorTableBorderWidth')}
          min="0.25" max="12" step="0.125" .value=${this.tableBorderWidth} ?disabled=${!valid || this.tableBorderStyle === 'none'}
          @lr-input=${(event: CustomEvent<{ value: string }>) => { this.tableBorderWidth = event.detail.value; }}></${numberInputTag}>
        <${inputTag} .strings=${this.strings} part="table-border-color" size="s" label=${this.localize('docxEditorTableBorderColor')} maxlength="7"
          .value=${this.tableBorderColor} ?disabled=${!valid || this.tableBorderStyle === 'none'}
          @lr-input=${(event: CustomEvent<{ value: string }>) => { this.tableBorderColor = event.detail.value; }}></${inputTag}>
        ${apply(border, 'docxEditorTableApplyBorders', 'table-border-apply')}
      </div>
    </${popoverTag}><span class="tooltips">${this.renderTooltip('table-format')}</span>`;
  }

  private renderTableTools(): TemplateResult {
    const draft = tableInsertDraft(this.tableRows, this.tableColumns);
    const intentValid = this.tableIntent?.valid(this.session) ?? false;
    const table = this.currentSnapshot?.table;
    const number = (value: number) => formatNumber(value, this.effectiveLocale);
    const context = table ? this.localize('docxEditorTableDimensions', undefined,
      { rows: number(table.rows), columns: number(table.columns) }) : '';
    const cell = table?.rowIndex != null && table.columnIndex != null ? this.localize('docxEditorTableCell', undefined,
      { row: number(table.rowIndex + 1), column: number(table.columnIndex + 1) }) : '';
    return html`<div part="table-tools" role="group" aria-label=${this.localize('docxEditorTable')}>
      <${popoverTag} part="table-insert-popover" popup-role="dialog" placement="bottom-start" top-layer
        aria-label=${this.localize('docxEditorInsertTable')}
        @lr-show=${(event: Event) => this.openTableDialog(event)} @lr-after-hide=${() => this.onTableDialogHidden()}>
        <${buttonTag} slot="trigger" part="table-insert-trigger" id="tool-table-insert" aria-label=${this.localize(toolIcons['table-insert'].label)} data-tool-key="table-insert" size="s" appearance="quiet"
          tabindex=${this.toolbarKey === 'table-insert' ? '0' : '-1'}
          ?disabled=${!this.available({ type: 'insert-table', rows: 2, columns: 2 })}
          @pointerdown=${() => this.prepareTableIntent()} @focusin=${() => this.prepareTableIntent()}
          @keydown=${(event: KeyboardEvent) => this.onTableActivationKey(event)}>${this.renderToolIcon('table-insert')}</${buttonTag}>
        <div part="table-fields" @keydown=${(event: KeyboardEvent) => {
          if (isSubmitKey(event) && event.composedPath().some(node => node instanceof HTMLElement &&
              ['table-rows', 'table-columns'].includes(node.getAttribute('part') ?? ''))) {
            event.preventDefault(); event.stopPropagation(); this.insertTable();
          }
        }}>
          <${numberInputTag} .strings=${this.strings} part="table-rows" size="s" autofocus label=${this.localize('docxEditorTableRows')}
            min="1" max="20" step="1" .value=${this.tableRows}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.tableRows = event.detail.value; }}></${numberInputTag}>
          <${numberInputTag} .strings=${this.strings} part="table-columns" size="s" label=${this.localize('docxEditorTableColumns')}
            min="1" max="20" step="1" .value=${this.tableColumns}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.tableColumns = event.detail.value; }}></${numberInputTag}>
          <p part="table-hint">${this.localize(this.tableDialogOpen && !intentValid ? 'docxEditorTableStale' : 'docxEditorTableSizeHint')}</p>
          <div part="table-dialog-actions">
            <${buttonTag} part="table-insert-apply" size="s"
              ?disabled=${!intentValid || !draft || !this.available(draft)}
              @click=${() => this.insertTable()}>${this.localize('docxEditorInsertTable')}</${buttonTag}>
            <${buttonTag} part="table-insert-cancel" size="s" appearance="quiet"
              @click=${() => this.closeTableDialog(false)}>${this.localize('docxEditorCancel')}</${buttonTag}>
          </div>
        </div>
      </${popoverTag}>
      ${table ? html`<span part="table-context"><bdi>${context}</bdi> <bdi>${cell}</bdi></span>
        <div part="table-actions">${tableActions.map(([key, action, label]) => html`
          <${buttonTag} part="table-button" id=${`tool-table-${key}`} data-table-action=${key} data-tool-key=${`table-${key}`} size="s" appearance="quiet"
            aria-label=${this.localize(label)}
            tabindex=${this.toolbarKey === `table-${key}` ? '0' : '-1'} ?disabled=${!this.available(action)}
            @pointerdown=${() => this.prepareTableIntent()} @focusin=${() => this.prepareTableIntent()}
            @keydown=${(event: KeyboardEvent) => this.onTableActivationKey(event)}
            @click=${() => this.runTableEdit(action)}>${this.renderToolIcon(`table-${key}`)}</${buttonTag}>`)}
          <span class="tooltips">${tableActions.map(([key]) => this.renderTooltip(`table-${key}`))}</span>${this.renderTableFormatting()}</div>` : nothing}
    </div>`;
  }

  /** Advisory eligibility for byte replacement of the selected plain inline image. */
  canReplaceImage(): DocxCommandAvailability {
    return this.session?.canReplaceImage() ?? { enabled: false, reason: 'not-ready' };
  }

  /** Replace image bytes while preserving its original dimensions and descriptions. */
  async replaceImage(bytes: Uint8Array, options: DocxInsertImageOptions = {}): Promise<DocxResult<DocxRevision>> {
    const owner = this.session;
    if (!owner) return refused('not-ready');
    const result = await owner.replaceImage(bytes, options);
    if (this.isConnected && this.session === owner) this.syncSession();
    return result;
  }

  private resetImageReplacement(): void {
    this.imageReplacementGeneration++;
    this.imageReplacementAbort?.abort();
    this.imageReplacementAbort = null;
    this.imageReplacementIntent?.lease?.release();
    this.imageReplacementIntent = null;
    this.imageReplacementPhase = 'idle';
    this.imageReplacementError = null;
    const input = this.renderRoot.querySelector<HTMLInputElement>('[part="image-replace-file"]');
    if (input) input.value = '';
  }

  private prepareImageReplacement(): void {
    if (this.imageReplacementPhase === 'reading' || this.imageReplacementPhase === 'replacing') return;
    if (this.intentValid(this.imageReplacementIntent)) return;
    this.resetImageReplacement();
    this.releaseToolbarSelection();
    const owner = this.session, retained = owner?.retainSelection(), snapshot = owner?.snapshot();
    if (!this.isConnected || this.session !== owner || !snapshot?.image || !this.canReplaceImage().enabled || !retained?.ok) {
      if (retained?.ok) retained.value.release(); return;
    }
    this.imageReplacementIntent = { session: owner, revision: snapshot.revision,
      selectionVersion: snapshot.selection.version, lease: retained.value };
  }

  private chooseReplacementFile(): void {
    this.prepareImageReplacement();
    if (!this.intentValid(this.imageReplacementIntent) || !this.canReplaceImage().enabled) return;
    const input = this.renderRoot.querySelector<HTMLInputElement>('[part="image-replace-file"]');
    if (!input) return;
    input.value = '';
    this.imageReplacementPhase = 'reading';
    input.click();
  }

  private replacementFeedback(code: DocxRefusalCode): string {
    return code === 'stale-selection' || code === 'stale-revision' ? this.localize('docxEditorReplaceImageStale') :
      code === 'resource-limit' || code === 'invalid-document' || code === 'unsupported' ? this.insertionFeedback(code) :
        this.localize('docxEditorReplaceImageRefused');
  }

  private readReplacementFile = async (event: Event): Promise<void> => {
    const input = event.currentTarget as HTMLInputElement, file = input.files?.item(0);
    input.value = '';
    if (this.imageReplacementPhase !== 'reading') return;
    if (!file) { this.resetImageReplacement(); return; }
    const owner = this.session, intent = this.imageReplacementIntent, generation = this.imageReplacementGeneration;
    const current = () => this.isConnected && this.session === owner && generation === this.imageReplacementGeneration && this.imageReplacementIntent === intent;
    const fail = (code: DocxRefusalCode) => {
      if (!current()) return;
      intent?.lease?.release(); this.imageReplacementIntent = null;
      this.imageReplacementPhase = 'error'; this.imageReplacementError = code;
      this.reportEditRefusal(code);
    };
    try {
      if (!this.intentValid(intent)) { fail('stale-selection'); return; }
      if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > maxImageBytes) { fail('resource-limit'); return; }
      const buffer = await file.arrayBuffer();
      if (!current()) return;
      if (!this.intentValid(intent)) { fail('stale-selection'); return; }
      if (!isArrayBuffer(buffer) || buffer.byteLength < 1 || buffer.byteLength > maxImageBytes) { fail('resource-limit'); return; }
      const inspected = inspectDocxImageForInsertion(new Uint8Array(buffer));
      if (!inspected.ok) { fail(inspected.code); return; }
      if (!current() || !this.intentValid(intent) || !owner || !intent?.lease || !intent.revision) { fail('stale-selection'); return; }
      this.imageReplacementPhase = 'replacing';
      const abort = new AbortController(); this.imageReplacementAbort = abort;
      const result = await this.replaceImage(inspected.value.bytes, { expectedRevision: intent.revision, selection: intent.lease, signal: abort.signal });
      intent.lease.release();
      if (!current()) return;
      this.imageReplacementAbort = null;
      this.imageReplacementIntent = null;
      if (!result.ok) { this.imageReplacementPhase = 'error'; this.imageReplacementError = result.code; this.reportEditRefusal(result.code); return; }
      this.imageReplacementPhase = 'done'; this.imageReplacementError = null; this.editError = null;
      if (this.announcementsArmed) this.politeSink?.announce(this.localize('docxEditorImageReplaced'));
    } catch { fail('invalid-document'); }
  };

  private renderImageTools(): TemplateResult {
    const image = this.currentSnapshot?.image;
    if (this.currentSnapshot?.status !== 'ready' && !this.imageDialog) return html``;
    const navigationDisabled = this.currentSnapshot?.status !== 'ready' || this.currentSnapshot.activity !== null || this.currentSnapshot.composing;
    const intentValid = this.imageIntent?.valid(this.session) ?? false;
    const available = this.available({ type: 'delete-image' });
    const fieldsDisabled = !intentValid || !available;
    const resize = imageResizeDraft(this.imageWidth, this.imageHeight);
    const description = imageDescriptionDraft(this.imageTitle, this.imageDescriptionText);
    const dimension = (value: number) => formatNumber(value, this.effectiveLocale, { maximumFractionDigits: 1 });
    const resizeLabel = image ? this.localize('docxEditorResizeImageWithSize', undefined, { action: this.localize('docxEditorResizeImage'),
      dimensions: this.localize('docxEditorImageDimensions', undefined, { width: dimension(image.widthPoints), height: dimension(image.heightPoints) }) })
      : this.localize('docxEditorResizeImage');
    return html`<div part="image-tools" role="group" aria-label=${this.localize('docxEditorImage')}>
      <${buttonTag} part="image-previous" id="tool-image-previous" aria-label=${this.localize(toolIcons['image-previous'].label)} data-tool-key="image-previous" size="s" appearance="quiet" wrap
        tabindex=${this.toolbarKey === 'image-previous' ? '0' : '-1'} ?disabled=${navigationDisabled}
        @click=${() => this.navigateImage('previous')}>${this.renderToolIcon('image-previous')}</${buttonTag}>
      <${buttonTag} part="image-next" id="tool-image-next" aria-label=${this.localize(toolIcons['image-next'].label)} data-tool-key="image-next" size="s" appearance="quiet" wrap
        tabindex=${this.toolbarKey === 'image-next' ? '0' : '-1'} ?disabled=${navigationDisabled}
        @click=${() => this.navigateImage('next')}>${this.renderToolIcon('image-next')}</${buttonTag}>
      ${this.imageNavigationEmpty ? html`<span part="image-navigation-status">${this.localize('docxEditorNoImage')}</span>` : nothing}
      ${!image && !this.imageDialog ? nothing : html`
      <${popoverTag} part="image-resize-popover" popup-role="dialog" placement="bottom-start" top-layer
        aria-label=${this.localize('docxEditorResizeImage')}
        @lr-show=${(event: Event) => this.openImageDialog(event, 'resize')}
        @lr-after-hide=${() => this.onImageDialogHidden('resize')}>
        <${buttonTag} slot="trigger" part="image-resize-trigger" id="tool-image-resize" data-tool-key="image-resize" size="s" appearance="quiet"
          aria-label=${resizeLabel} tabindex=${this.toolbarKey === 'image-resize' ? '0' : '-1'}
          ?disabled=${!available || this.imageDialog === 'description'}
          @pointerdown=${() => this.prepareImageIntent()} @focusin=${() => this.prepareImageIntent()}
          @keydown=${(event: KeyboardEvent) => this.onImageActivationKey(event)}>${this.renderToolIcon('image-resize')}</${buttonTag}>
        <div part="image-resize-fields" @focusin=${this.onImageFieldFocus} @keydown=${(event: KeyboardEvent) => {
          if (isSubmitKey(event) && event.composedPath().some(node =>
            node instanceof HTMLElement && ['image-width', 'image-height'].includes(node.getAttribute('part') ?? ''))) {
            event.preventDefault(); event.stopPropagation(); this.applyImageResize();
          }
        }}>
          <${numberInputTag} .strings=${this.strings} part="image-width" size="s" autofocus label=${this.localize('docxEditorImageWidth')}
            min="1" max="1440" step="any" inputmode="decimal" without-steppers .value=${this.imageWidth} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => this.changeImageDimension(event, 'width')}></${numberInputTag}>
          <${numberInputTag} .strings=${this.strings} part="image-height" size="s" label=${this.localize('docxEditorImageHeight')}
            min="1" max="1440" step="any" inputmode="decimal" without-steppers .value=${this.imageHeight} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => this.changeImageDimension(event, 'height')}></${numberInputTag}>
          <${checkboxTag} .strings=${this.strings} part="image-ratio" size="s" .checked=${this.imageKeepRatio} ?disabled=${fieldsDisabled}
            @lr-change=${(event: CustomEvent<{ checked: boolean }>) => this.changeImageKeepRatio(event.detail.checked)}>${this.localize('docxEditorImageRatio')}</${checkboxTag}>
          <p part="image-resize-hint">${this.localize(this.imageDialog === 'resize' && !intentValid ? 'docxEditorImageStale' : 'docxEditorImageSizeHint')}</p>
          <div part="image-resize-actions">
            <${buttonTag} part="image-resize-apply" size="s"
              ?disabled=${!intentValid || !resize || !this.available(resize)}
              @click=${() => this.applyImageResize()}>${this.localize('docxEditorImageApply')}</${buttonTag}>
            <${buttonTag} part="image-resize-cancel" size="s" appearance="quiet"
              @click=${() => this.closeImageDialog(false)}>${this.localize('docxEditorCancel')}</${buttonTag}>
          </div>
        </div>
      </${popoverTag}>
      <${popoverTag} part="image-description-popover" popup-role="dialog" placement="bottom-start" top-layer
        aria-label=${this.localize('docxEditorDescribeImage')}
        @lr-show=${(event: Event) => this.openImageDialog(event, 'description')}
        @lr-after-hide=${() => this.onImageDialogHidden('description')}>
        <${buttonTag} slot="trigger" part="image-description-trigger" id="tool-image-description" data-tool-key="image-description" size="s" appearance="quiet"
          aria-label=${this.localize('docxEditorDescribeImage')} tabindex=${this.toolbarKey === 'image-description' ? '0' : '-1'}
          ?disabled=${!available || this.imageDialog === 'resize'}
          @pointerdown=${() => this.prepareImageIntent()} @focusin=${() => this.prepareImageIntent()}
          @keydown=${(event: KeyboardEvent) => this.onImageActivationKey(event)}>${this.renderToolIcon('image-description')}</${buttonTag}>
        <div part="image-description-fields" @focusin=${this.onImageFieldFocus} @keydown=${(event: KeyboardEvent) => {
          if (isSubmitKey(event) && event.composedPath().some(node =>
            node instanceof HTMLElement && node.getAttribute('part') === 'image-title')) {
            event.preventDefault(); event.stopPropagation(); this.applyImageDescription();
          }
        }}>
          <${inputTag} .strings=${this.strings} part="image-title" size="s" autofocus label=${this.localize('docxEditorImageTitle')}
            maxlength="256" .value=${this.imageTitle} ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.imageTitle = event.detail.value; }}></${inputTag}>
          <${textareaTag} .strings=${this.strings} part="image-description" size="s" rows="4" resize="vertical" with-count
            label=${this.localize('docxEditorImageDescription')} maxlength="2048" .value=${this.imageDescriptionText}
            ?disabled=${fieldsDisabled}
            @lr-input=${(event: CustomEvent<{ value: string }>) => { this.imageDescriptionText = event.detail.value; }}></${textareaTag}>
          <p part="image-description-hint">${this.localize(this.imageDialog === 'description' && !intentValid ? 'docxEditorImageStale' : 'docxEditorImageDescriptionHint')}</p>
          <div part="image-description-actions">
            <${buttonTag} part="image-description-apply" size="s"
              ?disabled=${!intentValid || !description || !this.available(description)}
              @click=${() => this.applyImageDescription()}>${this.localize('docxEditorImageApply')}</${buttonTag}>
            <${buttonTag} part="image-description-cancel" size="s" appearance="quiet"
              @click=${() => this.closeImageDialog(false)}>${this.localize('docxEditorCancel')}</${buttonTag}>
          </div>
        </div>
      </${popoverTag}>
      <${buttonTag} part="image-delete" id="tool-image-delete" data-tool-key="image-delete" size="s" appearance="quiet"
        aria-label=${this.localize('docxEditorDeleteImage')} tabindex=${this.toolbarKey === 'image-delete' ? '0' : '-1'} ?disabled=${!available || this.imageDialog !== null}
        @pointerdown=${() => this.prepareImageIntent()} @focusin=${() => this.prepareImageIntent()}
        @keydown=${(event: KeyboardEvent) => this.onImageActivationKey(event)}
        @click=${() => this.runImageEdit({ type: 'delete-image' })}>${this.renderToolIcon('image-delete')}</${buttonTag}>
      <span class="tooltips">${this.renderTooltip('image-resize', resizeLabel)}${this.renderTooltip('image-description')}${this.renderTooltip('image-delete')}</span>`}
    </div>`;
  }

  /** Read a bounded body heading outline without editing or exporting. */
  outline() { return this.session?.outline() ?? refused<DocxOutline>('not-ready'); }

  /** Navigate to a current authentic outline id without editing. */
  selectOutlineItem(id: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<void> {
    const result = this.session?.selectOutlineItem(id, options) ?? refused<void>('not-ready');
    this.syncSession(); return result;
  }

  /** Read a bounded slice of top-level body blocks with revision-scoped paragraph ids. */
  readFragment(request: DocxFragmentRequest = {}) { return this.session?.readFragment(request) ?? refused<DocxFragment>('not-ready'); }

  /** Read the current selection head's top-level body block at the expected revision. */
  selectionBlock(options: { expectedRevision?: DocxRevision } = {}): DocxResult<DocxSelectionBlock> {
    return this.session?.selectionBlock(options) ?? refused('not-ready');
  }

  /** Move the caret to the start of a current fragment paragraph without editing. */
  selectFragmentBlock(id: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<void> {
    const result = this.session?.selectFragmentBlock(id, options) ?? refused<void>('not-ready');
    this.syncSession(); return result;
  }

  /**
   * Apply an ordered batch of formatting steps at an expected revision, all or nothing, as one revision.
   * A refusal names the failing step; the document is then unchanged. Await the result before inspecting state.
   */
  async applyEdits(steps: readonly DocxBatchStep[], options: DocxBatchOptions): Promise<DocxBatchResult> {
    const owner = this.session;
    if (!owner) return { ok: false, code: 'not-ready', step: null };
    const sequence = this.sourceReadSequence;
    let result: DocxBatchResult;
    try { result = await owner.applyEdits(steps, options); }
    catch { result = { ok: false, code: 'engine-failed', step: null }; }
    if (this.commandOwnerCurrent(owner, sequence)) this.syncSession();
    return result;
  }

  /** Inspect bounded body metadata; this is not an accessibility certification. */
  inspectDocument() { return this.session?.inspectDocument() ?? refused<DocxDocumentInspection>('not-ready'); }

  /** Navigate to an authentic current diagnostic location without editing. */
  selectDiagnostic(id: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<void> {
    const result = this.session?.selectDiagnostic(id, options) ?? refused<void>('not-ready');
    this.syncSession(); return result;
  }

  /** Read bounded comments and tracked changes without changing the document. */
  review() { return this.session?.review() ?? refused<DocxReviewReport>('not-ready'); }

  /** Navigate to a current authentic review item without editing. */
  selectReviewItem(id: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<void> {
    const result = this.session?.selectReviewItem(id, options) ?? refused<void>('not-ready');
    this.syncSession(); return result;
  }

  private replacementIntentCurrent(owner: DocxSession, snapshot: DocxSnapshot): boolean {
    const intent = this.imageReplacementIntent;
    return Boolean(intent && intent.session === owner && snapshot.revision?.documentId === intent.revision?.documentId &&
      snapshot.revision?.value === intent.revision?.value && snapshot.selection.version === intent.selectionVersion);
  }

  private intentValid(intent: CommandIntent | null): boolean {
    const snapshot = this.session?.snapshot();
    return Boolean(intent && this.isConnected && intent.session === this.session &&
      snapshot?.revision?.documentId === intent.revision?.documentId && snapshot?.revision?.value === intent.revision?.value &&
      snapshot?.selection.version === intent.selectionVersion);
  }

  /** Review opens on pointerdown so the selection is captured first; the click that follows is not a second toggle,
   *  but moves focus to the panel again: the press itself focused the toggle after the panel had taken focus. */
  private toggleDocumentPanel(panel: DocumentPanel): void {
    const openedByPointer = this.reviewOpenedByPointer;
    this.reviewOpenedByPointer = false;
    if (this.documentPanel !== panel) this.showDocumentPanel(panel);
    else if (panel === 'review' && openedByPointer) this.renderRoot.querySelector<HTMLElement>('[part="document-panel-heading"]')?.focus();
    else this.closeDocumentPanel();
  }

  private closeDocumentPanel(): void {
    this.documentPanelGeneration++;
    this.cancelDocumentPanelFocus?.();
    this.documentPanel = null;
    this.reviewIntent?.lease?.release();
    this.reviewIntent = null;
    this.reviewReplyId = null;
    this.reviewHadTextSelection = false;
  }

  private showDocumentPanel(panel: DocumentPanel, original?: CommandIntent): void {
    if (!this.findActionAvailable()) { original?.lease?.release(); return; }
    this.closeDocumentPanel();
    const owner = this.session;
    if (panel === 'review') {
      const retained = original ? null : owner?.retainSelection();
      const snapshot = owner?.snapshot();
      this.reviewHadTextSelection = snapshot?.selection.kind === 'text';
      this.reviewIntent = original ?? { session: owner, revision: snapshot?.revision ?? null,
        selectionVersion: snapshot?.selection.version ?? 0, lease: retained?.ok ? retained.value : null };
    } else original?.lease?.release();
    if (!this.isConnected || this.session !== owner) { this.closeDocumentPanel(); return; }
    const generation = this.documentPanelGeneration;
    const focus = this.beginFocusReturn('cancelDocumentPanelFocus');
    this.documentPanel = panel;
    this.refreshDocumentPanel();
    void this.updateComplete.then(() => {
      const current = !focus.cancelled && this.isConnected && this.session === owner && this.documentPanel === panel &&
        generation === this.documentPanelGeneration;
      focus.cancel();
      if (current) this.renderRoot.querySelector<HTMLElement>('[part="document-panel-heading"]')?.focus();
    }, focus.cancel);
  }

  private refreshDocumentPanel(): void {
    if (!this.findActionAvailable() || !this.documentPanel) return;
    const owner = this.session, panel = this.documentPanel;
    const result = panel === 'outline' ? this.outline() : panel === 'checks' ? this.inspectDocument() : this.review();
    if (!this.isConnected || this.session !== owner || this.documentPanel !== panel) return;
    if (!result.ok) { this.reportEditRefusal(result.code); return; }
    const revision = owner?.snapshot().revision;
    if (!revision || revision.documentId !== result.value.revision.documentId || revision.value !== result.value.revision.value) return;
    if (panel === 'outline') this.outlineReport = result.value as DocxOutline;
    if (panel === 'checks') this.inspectionReport = result.value as DocxDocumentInspection;
    if (panel === 'review') { this.reviewReport = result.value as DocxReviewReport; this.reviewReplyId = null; }
    this.editError = null;
  }

  private navigateDocumentTarget(kind: DocumentPanel, id: string, revision: DocxRevision): void {
    if (!this.findActionAvailable()) return;
    const owner = this.session;
    const result = kind === 'outline' ? owner?.selectOutlineItem(id, { expectedRevision: revision }) :
      kind === 'checks' ? owner?.selectDiagnostic(id, { expectedRevision: revision }) : owner?.selectReviewItem(id, { expectedRevision: revision });
    if (!this.isConnected || this.session !== owner || !result) return;
    if (!result.ok) this.reportEditRefusal(result.code);
    else { this.editError = null; this.focusEditor(); }
  }

  private diagnosticText(item: DocxDocumentDiagnostic): string {
    if (item.rule === 'heading-level-skipped') return this.localize('docxEditorCheckHeading', undefined, { ...item.data });
    if (item.rule === 'image-description-missing') return this.localize('docxEditorCheckImage');
    if (item.rule === 'table-header-missing') return this.localize('docxEditorCheckTable');
    const code = item.data['family'];
    const family = this.localize(code === 'body-headings' ? 'docxEditorCapabilityHeadings' :
      code === 'inline-image-descriptions' ? 'docxEditorCapabilityImages' : 'docxEditorCapabilityTables');
    return this.localize('docxEditorCheckUnsupported', undefined, { family });
  }

  private capabilityText(item: DocxDocumentCapability): string {
    const name = this.localize(item.code === 'body-headings' ? 'docxEditorCapabilityHeadings' :
      item.code === 'inline-image-descriptions' ? 'docxEditorCapabilityImages' : 'docxEditorCapabilityTables');
    const fact = (value: DocxDocumentCapability['preserved']) => this.localize(value === 'supported' ?
      'docxEditorCapabilitySupported' : value === 'unsupported' ? 'docxEditorCapabilityUnsupported' : 'docxEditorCapabilityUnverified');
    return this.localize('docxEditorCapabilityFact', undefined, { name, count: item.count,
      preserved: fact(item.preserved), renderable: fact(item.renderable), editable: fact(item.editable) });
  }

  private chooseReviewReply(id: string, report: DocxReviewReport): void {
    const owner = this.session, focus = this.trackFocusReturn();
    this.reviewReplyId = id;
    void this.updateComplete.then(() => {
      const valid = !focus.cancelled && this.isConnected && this.session === owner && this.documentPanel === 'review' &&
        this.reviewReplyId === id && this.reviewReport === report;
      focus.cancel();
      if (valid) this.renderRoot.querySelector<HTMLElement>('[part="review-text"]')?.focus();
    }, focus.cancel);
  }

  private reviewAction(): DocxAction | null {
    if (!this.reviewAuthor.trim() || !this.reviewText.trim() || !this.reviewReport) return null;
    return this.reviewReplyId ? { type: 'reply-comment', id: this.reviewReplyId, author: this.reviewAuthor, text: this.reviewText } :
      { type: 'add-comment', author: this.reviewAuthor, text: this.reviewText };
  }

  private reviewActionAvailable(action: DocxAction): boolean {
    if (!this.findActionAvailable(true) || !this.reviewReport) return false;
    if (typeof action !== 'string' && action.type === 'add-comment' && (!this.intentValid(this.reviewIntent) || !this.reviewIntent?.lease)) return false;
    return this.can(action).enabled;
  }

  private async runReviewAction(action: DocxAction): Promise<void> {
    const owner = this.session, report = this.reviewReport, sequence = this.sourceReadSequence;
    const generation = this.documentPanelGeneration;
    if (!owner || !report || !this.reviewActionAvailable(action)) return;
    const adding = typeof action !== 'string' && action.type === 'add-comment';
    const result = await this.execute(action, { expectedRevision: report.revision,
      ...(adding && this.reviewIntent?.lease ? { selection: this.reviewIntent.lease } : {}) });
    if (!this.commandOwnerCurrent(owner, sequence) || generation !== this.documentPanelGeneration) return;
    if (!result.ok) { this.reportEditRefusal(result.code); return; }
    this.editError = null;
    this.reviewText = '';
    // Public execution already refreshed the report, including changes with an unchanged snapshot.
  }

  private renderDocumentPanel(): TemplateResult {
    const panel = this.documentPanel;
    if (!panel) return html``;
    const ready = this.findActionAvailable(), report = panel === 'outline' ? this.outlineReport : panel === 'checks' ? this.inspectionReport : this.reviewReport;
    const label = this.localize(panel === 'outline' ? 'docxEditorOutline' : panel === 'checks' ? 'docxEditorChecks' : 'docxEditorReview');
    return html`<section part="document-panel" aria-label=${label}>
      <div part="document-panel-header"><h3 part="document-panel-heading" tabindex="-1">${label}</h3>
        <${buttonTag} part="document-panel-refresh" size="s" appearance="quiet" ?disabled=${!ready}
          @click=${() => this.refreshDocumentPanel()}>${this.localize('docxEditorRefresh')}</${buttonTag}>
        <${buttonTag} part="document-panel-close" size="s" appearance="quiet"
          @click=${() => { this.closeDocumentPanel(); this.focusEditor(); }}>${this.localize('docxEditorClosePanel')}</${buttonTag}></div>
      <div part="document-panel-content">
        ${!report ? html`<p>${this.localize('docxEditorPanelRefreshHint')}</p>` : nothing}
        ${panel === 'outline' && this.outlineReport ? html`
          ${this.outlineReport.items.length ? html`<ol part="outline-items">${this.outlineReport.items.map(item => html`<li>
            <button part="document-target" type="button" ?disabled=${!ready}
              @click=${() => { if (this.outlineReport) this.navigateDocumentTarget('outline', item.id, this.outlineReport.revision); }}>
              <span>${this.localize('docxEditorOutlineHeading', undefined, { level: item.level, text: `\u2068${item.text}\u2069` })}${item.textTruncated ? '…' : nothing}</span></button></li>`)}</ol>` : html`<p>${this.localize('docxEditorOutlineEmpty')}</p>`}` : nothing}
        ${panel === 'checks' ? html`<p part="inspection-scope">${this.localize('docxEditorChecksScope')}</p>
          ${this.inspectionReport ? html`
            ${this.inspectionReport.diagnostics.length ? html`<ul part="inspection-items">${this.inspectionReport.diagnostics.map(item => html`<li>
              <p>${this.diagnosticText(item)}</p>${item.locationId ? html`<${buttonTag} part="diagnostic-target" size="s" appearance="quiet"
                ?disabled=${!ready} @click=${() => { if (this.inspectionReport && item.locationId) this.navigateDocumentTarget('checks', item.locationId, this.inspectionReport.revision); }}>
                ${this.localize('docxEditorCheckGo')}</${buttonTag}>` : nothing}</li>`)}</ul>` : html`<p>${this.localize('docxEditorChecksEmpty')}</p>`}
            <ul part="inspection-capabilities">${this.inspectionReport.capabilities.map(item => html`<li>${this.capabilityText(item)}
              ${item.refused ? html`<p>${this.localize('docxEditorCapabilityRefused')}</p>` : nothing}</li>`)}</ul>` : nothing}` : nothing}
        ${panel === 'review' ? this.renderReviewPanel() : nothing}
        ${report?.truncated ? html`<p part="document-panel-limit">${this.localize('docxEditorQueryTruncated')}</p>` : nothing}
      </div>
    </section>`;
  }

  private renderReviewPanel(): TemplateResult {
    const report = this.reviewReport;
    if (!report) return html``;
    const available = this.findActionAvailable(true), draft = this.reviewAction();
    const track: DocxAction = { type: 'track-changes', enabled: !report.enabled, author: this.reviewAuthor };
    const reply = report.items.find(item => item.id === this.reviewReplyId);
    const decisions = (id: string, kind: string, resolved: boolean | undefined) => {
      const options: readonly (readonly [DocxReviewDecision, string])[] = kind === 'comment' ? [
        [resolved ? 'reopen' : 'resolve', resolved ? 'docxEditorReviewReopen' : 'docxEditorReviewResolve'], ['delete', 'docxEditorReviewRemove']
      ] : [['accept', 'docxEditorReviewAccept'], ['reject', 'docxEditorReviewReject']];
      return options.map(([decision, key]) => {
        const action: DocxAction = { type: 'review-decision', id, decision };
        return html`<${buttonTag} part="review-decision" size="s" appearance="quiet" ?disabled=${!this.reviewActionAvailable(action)}
          @click=${() => this.runReviewAction(action)}>${this.localize(key)}</${buttonTag}>`;
      });
    };
    return html`
      ${report.hasUnsupported ? html`<p part="review-unsupported">${this.localize('docxEditorReviewUnsupported')}</p>` : nothing}
      <div part="review-draft">
        <${inputTag} .strings=${this.strings} part="review-author" size="s" label=${this.localize('docxEditorReviewAuthor')} hint=${this.localize('docxEditorReviewAuthorHint')}
          maxlength=${DOCX_REVIEW_LIMITS.author} .value=${this.reviewAuthor} ?disabled=${!available}
          @lr-input=${(event: CustomEvent<{ value: string }>) => { this.reviewAuthor = event.detail.value; }}></${inputTag}>
        ${report.trackingSupported || report.enabled ? html`<${buttonTag} part="review-track" size="s" appearance="quiet" .pressed=${report.enabled}
          ?disabled=${!this.reviewActionAvailable(track)} @click=${() => this.runReviewAction(track)}>
          ${this.localize(report.enabled ? 'docxEditorReviewTrackOff' : 'docxEditorReviewTrackOn')}</${buttonTag}>` : html`<p>${this.localize('docxEditorReviewTrackingUnavailable')}</p>`}
        ${report.enabled ? html`<p>${this.localize('docxEditorReviewTracking', undefined, { author: report.author ?? '' })}</p>` : nothing}
        ${reply ? html`<p>${this.localize('docxEditorReviewReplying', undefined, { author: reply.author })}</p>` : nothing}
        <${textareaTag} .strings=${this.strings} part="review-text" size="s" label=${this.localize('docxEditorReviewText')} maxlength=${DOCX_REVIEW_LIMITS.text}
          .value=${this.reviewText} ?disabled=${!available}
          @lr-input=${(event: CustomEvent<{ value: string }>) => { this.reviewText = event.detail.value; }}></${textareaTag}>
        ${!this.reviewReplyId && !this.intentValid(this.reviewIntent) ? html`<p>${this.localize('docxEditorReviewStale')}</p>` : nothing}
        ${!this.reviewReplyId && this.intentValid(this.reviewIntent) && !this.reviewHadTextSelection ?
          html`<p>${this.localize('docxEditorReviewSelectText')}</p>` : nothing}
        <${buttonTag} part="review-submit" size="s" appearance="quiet" ?disabled=${!draft || !this.reviewActionAvailable(draft)}
          @click=${() => { if (draft) void this.runReviewAction(draft); }}>${this.localize(this.reviewReplyId ? 'docxEditorReviewSend' : 'docxEditorReviewAdd')}</${buttonTag}>
        ${this.reviewReplyId ? html`<${buttonTag} part="review-reply-cancel" size="s" appearance="quiet"
          @click=${() => { this.reviewReplyId = null; this.recoverLostFocus(['[part="review-text"]'], () => this.documentPanel === 'review'); }}>${this.localize('docxEditorCancel')}</${buttonTag}>` : nothing}
      </div>
      ${report.items.length ? html`<ol part="review-items">${report.items.map(item => html`<li>
        <p><strong>${this.localize(item.kind === 'comment' ? 'docxEditorReviewComment' : item.kind === 'insert' ? 'docxEditorReviewInsert' :
          item.kind === 'delete' ? 'docxEditorReviewDelete' : 'docxEditorReviewUnknown')}</strong> <bdi>${item.author}</bdi></p>
        <p part="review-item-text">${item.text}</p>${item.orphaned ? html`<p>${this.localize('docxEditorReviewOrphan')}</p>` : nothing}
        <div part="review-actions">
          ${item.navigable ? html`<${buttonTag} part="review-target" size="s" appearance="quiet" ?disabled=${!this.findActionAvailable()}
            @click=${() => this.navigateDocumentTarget('review', item.id, report.revision)}>${this.localize('docxEditorReviewGo')}</${buttonTag}>` : nothing}
          ${item.kind === 'comment' && !item.readOnly ? html`<${buttonTag} part="review-reply" size="s" appearance="quiet" ?disabled=${!available}
            @click=${() => this.chooseReviewReply(item.id, report)}>
            ${this.localize('docxEditorReviewReply')}</${buttonTag}>` : nothing}
          ${!item.readOnly && item.kind !== 'unsupported' ? decisions(item.id, item.kind, item.resolved) : nothing}
        </div></li>`)}</ol>` : html`<p>${this.localize('docxEditorReviewEmpty')}</p>`}`;
  }

  private renderFind(): TemplateResult {
    if (!this.findOpen) return html``;
    const results = this.searchResults;
    const count = results?.matches.length ?? 0;
    const available = this.findActionAvailable();
    const replaceAvailable = this.findActionAvailable(true);
    return html`<div part="find" role="search" aria-label=${this.localize('docxEditorFind')}>
      <${inputTag} .strings=${this.strings} part="find-query" type="search" size="s" label=${this.localize('docxEditorFindQuery')}
        .value=${this.query} @lr-input=${(event: CustomEvent<{ value: string }>) => {
          this.query = event.detail.value; this.searchResults = null; this.searchIndex = -1;
        }}
        @keydown=${(event: KeyboardEvent) => {
          if (isSubmitKey(event)) { event.preventDefault(); this.runFind(); }
        }}></${inputTag}>
      <${checkboxTag} .strings=${this.strings} part="find-match-case" size="s" .checked=${this.matchCase}
        @lr-change=${(event: CustomEvent<{ checked: boolean }>) => {
          this.matchCase = event.detail.checked; this.searchResults = null; this.searchIndex = -1;
        }}>${this.localize('docxEditorMatchCase')}</${checkboxTag}>
      <${checkboxTag} .strings=${this.strings} part="find-whole-word" size="s" .checked=${this.wholeWord}
        @lr-change=${(event: CustomEvent<{ checked: boolean }>) => {
          this.wholeWord = event.detail.checked; this.searchResults = null; this.searchIndex = -1;
        }}>${this.localize('docxEditorWholeWord')}</${checkboxTag}>
      <${buttonTag} part="find-submit" size="s" appearance="quiet"
        ?disabled=${!this.query || !available}
        @click=${() => this.runFind()}>${this.localize('docxEditorFindSubmit')}</${buttonTag}>
      <span part="find-current">${count && this.searchIndex >= 0 ? this.localize('docxEditorFindCurrent', undefined,
        { current: this.searchIndex + 1, count }) : nothing}</span>
      <span part="find-count">${results ? this.localize('docxEditorFindCount', undefined, { count }) : nothing}
        ${results?.truncated ? this.localize('docxEditorFindTruncated') : nothing}</span>
      <${buttonTag} part="find-previous" size="s" appearance="quiet" ?disabled=${!count || !available}
        @click=${() => this.navigateMatch(-1)}>${this.localize('docxEditorPrevious')}</${buttonTag}>
      <${buttonTag} part="find-next" size="s" appearance="quiet" ?disabled=${!count || !available}
        @click=${() => this.navigateMatch(1)}>${this.localize('docxEditorNext')}</${buttonTag}>
      <${inputTag} .strings=${this.strings} part="find-replace" size="s" label=${this.localize('docxEditorReplacement')}
        hint=${count && this.searchIndex < 0 ? this.localize('docxEditorFindSelectMatch') : ''}
        .value=${this.replacement} ?disabled=${this.currentSnapshot?.readOnly || !count}
        @lr-input=${(event: CustomEvent<{ value: string }>) => { this.replacement = event.detail.value; }}></${inputTag}>
      <${buttonTag} part="find-replace-button" size="s" appearance="quiet"
        ?disabled=${!replaceAvailable || this.searchIndex < 0 || !count}
        @click=${() => this.replaceCurrentMatch()}>${this.localize('docxEditorReplaceAdvance')}</${buttonTag}>
      ${results ? html`<ol part="find-results" aria-label=${this.localize('docxEditorFindResults')}>${results.matches.map((match, index) => html`
        <li><button part="find-match" type="button" ?disabled=${!available}
          aria-current=${this.searchIndex === index ? 'true' : 'false'}
          aria-description=${this.localize('docxEditorFindCurrent', undefined, { current: index + 1, count })}
          @click=${() => this.chooseMatch(index)}><span>${this.formatLocaleNumber(index + 1)}.</span>
          <bdi>${match.before}<mark>${match.text}</mark>${match.after}</bdi></button></li>`)}</ol>` : nothing}
    </div>`;
  }

  private renderNavigationTools(): TemplateResult {
    return html`<div part="navigation-tools" role="group" aria-label=${this.localize('docxEditorCommandNavigate')}>
            <${buttonTag} part="commands-button" id="tool-commands" size="s" appearance="quiet" aria-keyshortcuts="Control+K Meta+K"
              aria-label=${this.localize('docxEditorCommands')}
              ?disabled=${this.openInProgress || Boolean(this.currentSnapshot?.activity) || Boolean(this.currentSnapshot?.composing)}
              @pointerdown=${(event: PointerEvent) => { if (event.button === 0 && event.isPrimary) this.openCommands(); }} @click=${() => this.openCommands()}>${this.renderToolIcon('commands')}</${buttonTag}>
            ${(['outline', 'checks', 'review'] as const).map(panel => html`<${buttonTag} part=${`document-panel-toggle ${panel}-toggle`} size="s" appearance="quiet"
              id=${`tool-${panel}`} aria-label=${this.localize(toolIcons[panel].label)}
              .pressed=${this.documentPanel === panel} ?disabled=${!this.findActionAvailable()}
              @pointerdown=${(event: PointerEvent) => { if (event.button === 0 && event.isPrimary && panel === 'review') {
                // A press released elsewhere sends no click, so each press states its own outcome.
                this.reviewOpenedByPointer = this.documentPanel !== panel;
                if (this.reviewOpenedByPointer) this.showDocumentPanel(panel); } }}
              @click=${() => this.toggleDocumentPanel(panel)}>${this.renderToolIcon(panel)}</${buttonTag}>`)}
      <${buttonTag} part="image-replace-trigger" id="tool-image-replace" size="s" appearance="quiet"
        ?disabled=${!this.canReplaceImage().enabled || this.imageReplacementPhase === 'reading' || this.imageReplacementPhase === 'replacing'}
        @pointerdown=${() => this.prepareImageReplacement()} @focusin=${() => this.prepareImageReplacement()}
        @keydown=${(event: KeyboardEvent) => { if (isToolActivationKey(event)) this.prepareImageReplacement(); }}
        aria-label=${this.localize('docxEditorReplaceImage')}
        @click=${() => this.chooseReplacementFile()}>${this.renderToolIcon('image-replace')}</${buttonTag}>
      <input part="image-replace-file" type="file" accept=".png,.jpg,.jpeg,.gif,image/png,image/jpeg,image/gif" tabindex="-1" aria-hidden="true"
        @change=${this.readReplacementFile} @cancel=${() => this.resetImageReplacement()}>
      ${this.imageReplacementPhase !== 'idle' ? html`<p part="image-replace-status">${this.imageReplacementError ? this.replacementFeedback(this.imageReplacementError) :
        this.localize(this.imageReplacementPhase === 'reading' ? 'docxEditorReadingImage' : this.imageReplacementPhase === 'replacing' ? 'docxEditorReplacingImage' : 'docxEditorImageReplaced')}</p>` : nothing}
    </div>`;
  }

  override render(): TemplateResult {
    const status = this.statusText();
    const requested = this.fileActions === defaultFileActions ? null : this.fileActions.split(/\s+/u);
    const fileTools = requested ? fileToolNames.filter(name => requested.includes(name)) : fileToolNames;
    const layout = this.toolbarPlacement === 'layout';
    const firstRowTools = this.documentToolsPlacement === 'first-row';
    const hasError = this.currentSnapshot?.status === 'error' || this.currentSnapshot?.status === 'destroyed' || this.localError !== null;
    return html`
      <section part="base" aria-label=${layout ? nothing : this.editorLabel()}>
        <div part="toolbar-area">
        ${firstRowTools ? nothing : this.renderNavigationTools()}
        <div part="toolbar" role="toolbar" aria-label=${this.localize('docxEditorToolbar')}
          @focusin=${this.onToolbarFocusIn} @pointerdown=${(event: PointerEvent) => this.handoffImageInsertion(event)}
          @lr-show=${this.onToolbarPanelShow} @lr-after-hide=${this.onToolbarPanelHidden}>
          <div class="toolbar-row" part="toolbar-first-row">
          ${fileTools.length ? html`<div part="file-actions">
            ${fileTools.includes('new') ? html`<${buttonTag} part="new-button" id="tool-new" aria-label=${this.localize(toolIcons.new.label)} size="s" appearance="quiet" ?disabled=${this.openInProgress || Boolean(this.currentSnapshot?.activity)}
              @click=${() => this.requestToolbarAction('new')}>${this.renderToolIcon('new')}</${buttonTag}>` : nothing}
            ${fileTools.includes('open') ? html`<${buttonTag} part="open-button" id="tool-open" aria-label=${this.localize(toolIcons.open.label)} size="s" appearance="quiet" ?disabled=${this.openInProgress || Boolean(this.currentSnapshot?.activity)}
              @click=${() => this.requestToolbarAction('open')}>${this.renderToolIcon('open')}</${buttonTag}>` : nothing}
            ${fileTools.includes('save') ? html`<${buttonTag} part="save-button" id="tool-save" aria-label=${this.localize(toolIcons.save.label)} size="s" appearance="quiet"
              ?disabled=${this.currentSnapshot?.status !== 'ready' || this.currentSnapshot.activity !== null}
              @click=${() => { this.releaseToolbarSelection(); void this.save(); }}>${this.renderToolIcon('save')}</${buttonTag}>` : nothing}
          </div>` : nothing}
          <div part="format-actions" class="history-tools">${this.renderCommand('undo')}${this.renderCommand('redo')}</div>
          ${this.renderDocumentTools()}
          <div class="insert-tools">
            ${this.renderEditButton({ type: 'page-break' }, 'page-break')}
            ${this.renderImageInsertionTools()}
            ${this.renderTableTools()}
            ${this.renderImageTools()}
          </div>
          ${firstRowTools ? this.renderNavigationTools() : nothing}
          </div>
          ${this.renderEditingTools()}
          ${this.renderTooltips(fileTools)}
        </div>
        <input part="file-input" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          tabindex="-1" aria-hidden="true" @change=${this.onFileSelected} @cancel=${this.onFilePickerDismissed}>
        </div>
        <section part="workspace" aria-label=${layout ? this.editorLabel() : nothing}>
        ${this.pendingAction ? html`
          <div part="confirm" role="group" aria-label=${this.localize('docxEditorDiscardQuestion')}>
            <span>${this.localize('docxEditorDiscardQuestion')}</span>
            <${buttonTag} part="discard-button" size="s" variant="danger" appearance="quiet"
              @click=${this.confirmToolbarAction}>${this.localize('docxEditorDiscard')}</${buttonTag}>
            <${buttonTag} part="keep-button" size="s" appearance="quiet"
              @click=${() => { this.pendingAction = null; this.focusEditor(); }}>${this.localize('docxEditorKeep')}</${buttonTag}>
          </div>
        ` : nothing}
        <${commandPaletteTag} part="command-palette" hotkey="" aria-label=${this.localize('docxEditorCommands')}
          .locale=${this.renderMessageLocale} .strings=${this.strings}
          .commands=${this.commandRows} @lr-select=${this.onCommandSelected} @lr-after-hide=${this.onCommandsHidden}
          @lr-close=${stopEvent} @lr-close-request=${stopEvent}></${commandPaletteTag}>
        ${this.renderFind()}
        ${this.renderDocumentPanel()}
        <div part="document"><slot name="document"></slot>${this.renderCharts()}${this.renderImageHandles()}</div>
        ${hasError ? html`<p part="error">${this.errorMessage()}</p>` : nothing}
        ${this.editError ? html`<p part="edit-error">${this.localize('docxEditorEditUnavailable')}</p>` : nothing}
        <div part="status">
          <span part="filename">${this.filename || this.localize('docxEditorUntitled')}</span>
          <span part="state">${status}</span>
          ${this.renderZoom()}
        </div>
        </section>
      </section>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-docx-editor': LyraDocxEditor;
  }
}
