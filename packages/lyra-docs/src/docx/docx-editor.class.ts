import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { tag } from '@aceshooting/lyra-ui/utilities/prefix.js';
import { acquireAnnouncementSink, type AnnouncementSink } from '@aceshooting/lyra-ui/utilities/announcer.js';
import { formatNumber } from '@aceshooting/lyra-ui/utilities/format.js';
import { nextId } from '@aceshooting/lyra-ui/utilities/a11y.js';
import { createDocxSession } from './create-session.js';
import { loadDocumentControls } from './editor-controls.js';
import { internalDocxParagraphIndexes, setInternalDocxZoom } from './session.js';
import { DOCX_LIMITS } from './commands.js';
import { DOCX_COMMAND_CATALOG, buildDocxCommandAction, type DocxCommandDescriptor } from './command-catalog.js';
import type { LyraCommand } from '@aceshooting/lyra-ui/components/layout/command-palette/command-palette.class.js';
import type { DocxOutline, DocxDocumentInspection, DocxFragment, DocxFragmentRequest, DocxSelectionBlock } from './document-inspection-types.js';
import type { DocxReviewReport } from './review-types.js';
import { fetchDocxBytesIn, type DocxDocumentLocation } from './remote-source.js';
import { isAbortSignal, isUint8Array } from './realm-brands.js';
import { ownDataRecord } from './own-data-record.js';
import type {
  DocxAction, DocxCommand, DocxEdit, DocxRefusalCode, DocxResult, DocxRevision, DocxSaveReceipt, DocxSerializationOptions,
  DocxSelectionLease, DocxSession, DocxSnapshot, DocxSource, DocxImageDescription, DocxImageDirection, DocxImageSource,
  DocxInsertImageOptions, DocxCommandAvailability, DocxPaintDetail, DocxBatchStep, DocxBatchOptions, DocxBatchResult,
} from './types.js';
import { observeParagraphPaint } from './paragraph-paint.js';
import { DOCX_EDITOR_STRINGS } from './strings.js';
import { styles } from './docx-editor.styles.js';
import { docxPaperTokens } from './docx-paper-tokens.styles.js';
import { EditorTools, type ToolDocument, type CommandIntent, settleCommand, isToolActivationKey, refused } from './editor-tools.js';
import { EditorSearch } from './editor-search.js';
import { EditorTables } from './editor-tables.js';
import { EditorImages } from './editor-images.js';
import { EditorImageInsertion } from './editor-image-insertion.js';
import { EditorOverlays } from './editor-overlays.js';
import { EditorFormatting } from './editor-formatting.js';
import { EditorDocumentPanels } from './editor-document-panels.js';
import { fileToolNames, defaultFileActions, toolIcons, renderToolIcon } from './editor-icons.js';
import { buttonTag, selectTag, optionTag, commandPaletteTag } from './editor-tags.js';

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
/** Controls the open document's panels and dialogs render, loaded on demand. */
const documentControls = ['checkbox', 'color-picker', 'swatch-picker', 'textarea'] as const;
type EditorCommandPalette = HTMLElement & { open: boolean; openPalette(): void; close(): void };
const maxInputBytes = DOCX_LIMITS.inputBytes;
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
  @state() private commandsOpen = false;
  private commandIntent: CommandIntent | null = null;
  private commandRows: readonly LyraCommand[] = [];
  private commandSources = new Map<LyraCommand, DocxCommandDescriptor>();
  private selectedCommand: DocxCommandDescriptor | null = null;
  private selectedFileSequence = 0;
  private commandGeneration = 0;
  @state() private editError: DocxRefusalCode | null = null;

  private mount: HTMLDivElement | null = null;
  private hint: HTMLSpanElement | null = null;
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

  private createToolDocument(): ToolDocument {
    const editor = this;
    return {
      get session() { return editor.session; },
      get snapshot() { return editor.currentSnapshot; },
      get sourceReadSequence() { return editor.sourceReadSequence; },
      get mount() { return editor.mount; },
      get effectiveLocale() { return editor.effectiveLocale; },
      get politeSink() { return editor.announcementsArmed ? editor.politeSink : null; },
      get assertiveSink() { return editor.announcementsArmed ? editor.assertiveSink : null; },
      localize: this.localize.bind(this),
      commandOwnerCurrent: (owner, sequence) => this.commandOwnerCurrent(owner, sequence),
      syncSession: () => this.syncSession(),
      releaseToolbarSelection: () => this.releaseToolbarSelection(),
      reportEditRefusal: code => this.reportEditRefusal(code),
      clearEditError: () => { this.editError = null; },
    };
  }

  private readonly tools = new EditorTools(this, this.createToolDocument());
  private readonly search = new EditorSearch(this.tools, this.formatLocaleNumber.bind(this));
  private readonly formatting = new EditorFormatting(this.tools, this.search, {
    retainToolbarSelection: () => this.retainToolbarSelection(),
    runEdit: (edit, returnFocus) => this.runEdit(edit, returnFocus),
    runToolbarCommand: command => this.runToolbarCommand(command),
  });
  private readonly tables = new EditorTables(this.tools);
  private readonly insertion = new EditorImageInsertion(this.tools, event => this.images.onImageFieldFocus(event, true));
  private readonly images = new EditorImages(this.tools, this.insertion);
  private readonly overlays = new EditorOverlays(this.tools, this.images);
  private readonly panels = new EditorDocumentPanels(this.tools);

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
    this.mount.addEventListener('pointerdown', this.images.onDocumentPress, true);
    this.addEventListener('keydown', this.onHostKeyDown, { capture: true });
    this.addEventListener('scroll', this.overlays.scheduleImageFrame, { capture: true, passive: true });
  }

  override disconnectedCallback(): void {
    this.supersedeSource();
    for (const type of innerEvents) this.renderRoot.removeEventListener(type, this.stopInnerEvent);
    this.images.stopFieldScroll();
    this.tools.cancelFocusReturns();
    this.mount?.removeEventListener('pointerdown', this.images.onDocumentPress, true);
    this.removeEventListener('keydown', this.onHostKeyDown, { capture: true });
    this.removeEventListener('scroll', this.overlays.scheduleImageFrame, { capture: true });
    this.overlays.disconnect();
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
    const focused = changed.has('documentToolsPlacement') ? this.tools.ownFocus() : null;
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
    this.tables.refreshLabels();
    const keys = changed as Map<PropertyKey, unknown>;
    const overlayOnly = [...keys.keys()].every(key => key === 'imageClip' || key === 'chartLayer');
    if (!overlayOnly || (keys.has('chartLayer') && this.overlays.chartLayer?.charts.some(chart => !chart.measured))) this.overlays.scheduleImageFrame();
    const current = this.renderRoot.querySelector<HTMLElement>(`[data-tool-key="${this.tools.toolbarKey}"]`);
    if (!current || !this.enabledToolbarButtons([current]).length) {
      const first = this.enabledToolbarButtons()[0];
      if (first) this.tools.toolbarKey = first.getAttribute('data-tool-key') ?? 'bold';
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
    this.overlays.cancelImageDrag();
    this.toolbarSelection?.release();
    this.toolbarSelection = null;
    this.paragraphPaint?.disconnect();
    this.paragraphPaint = null;
    this.unsubscribeSession?.();
    this.unsubscribeSession = null;
    this.session?.destroy();
    this.session = null;
    this.appliedZoom = null;
    this.tools.lastUsable.clear();
    this.mount?.replaceChildren();
    this.clearEditingDrafts();
  }

  private clearEditingDrafts(): void {
    this.images.resetImageReplacement();
    this.resetCommands();
    this.panels.reset();
    this.insertion.resetImageInsertion();
    this.images.clearDialog();
    this.tables.reset();
    this.formatting.reset();
    this.search.reset();
    this.editError = null;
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
    this.tables.releaseStaleIntents(owner);
    this.images.releaseStaleIntent(owner);
    this.insertion.releaseStaleIntent(owner);
    this.images.syncReplacement(owner, next);
    if (!this.isConnected || this.session !== owner || this.currentSnapshot !== previous || owner.snapshot() !== next) return;
    this.panels.releaseStaleIntent(next);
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
    if (next.image) this.images.imageNavigationEmpty = false;
    if (previous?.revision?.documentId !== next.revision?.documentId ||
        previous?.revision?.value !== next.revision?.value) {
      this.search.invalidateResults();
      this.panels.invalidateReports();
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

  private commandOwnerCurrent(owner: DocxSession | null, sequence: number): boolean {
    return this.isConnected && this.session === owner && this.sourceReadSequence === sequence;
  }

  /** Prepare and execute a supported formatting, editing or history command. Await the result before inspecting state. */
  async execute(command: DocxAction, options: { expectedRevision?: DocxRevision; selection?: DocxSelectionLease } = {}): Promise<DocxResult<DocxRevision>> {
    const owner = this.session;
    if (!owner) return refused('not-ready');
    const sequence = this.sourceReadSequence;
    const result = await settleCommand(() => owner.execute(command, options));
    if (this.commandOwnerCurrent(owner, sequence)) {
      this.syncSession();
      if (result.ok && this.commandOwnerCurrent(owner, sequence) && this.panels.documentPanel === 'review')
        this.panels.refresh();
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
    return staticHtml`<${selectTag} .strings=${this.strings} part="zoom" size="s" aria-label=${this.localize('docxEditorZoom')} ?disabled=${!ready}
      .value=${String(zoom)}
      @lr-change=${(event: CustomEvent<{ value: string | string[] }>) => {
        if (typeof event.detail.value === 'string') this.zoom = zoomConverter.fromAttribute(event.detail.value);
      }}>
      <${optionTag} value="fit">${this.localize('docxEditorZoomFit')}</${optionTag}>
      ${levels.map(level => staticHtml`<${optionTag} value=${String(level)}>${formatNumber(level, this.effectiveLocale, { style: 'percent' })}</${optionTag}>`)}
    </${selectTag}>`;
  }

  private handoffImageInsertion(event: Event): void {
    const cancelInsert = this.insertion.dialogActive;
    const resetReplace = this.images.replacementPending;
    if (!cancelInsert && !resetReplace) return;
    const tool = event.composedPath().find((node): node is HTMLElement =>
      node instanceof HTMLElement && this.renderRoot.contains(node) && node.hasAttribute('data-tool-key'));
    if (!tool) return;
    if (cancelInsert && tool.getAttribute('data-tool-key') !== 'image-insert') this.insertion.cancelImageInsertion(false);
    if (resetReplace) this.images.resetImageReplacement();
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
      try { result = await settleCommand(() => owner.execute(action, { expectedRevision: intent.revision ?? undefined,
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
      this.panels.showDocumentPanel(item.intent, intent); return;
    }
    intent.lease?.release();
    if (item.intent === 'new' || item.intent === 'open') {
      if (this.selectedFileSequence === this.sourceReadSequence) this.performFileAction(item.intent);
    } else if (item.intent === 'save') void this.save();
    else if (item.intent === 'find') this.search.showFind();
  };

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
      if (documentTarget && !this.commandsOpen && key === 'f' && this.tools.canNavigate()) {
        event.preventDefault(); event.stopPropagation(); this.search.showFind(); return;
      }
      if (documentTarget && !this.commandsOpen && key === 's' && this.tools.canNavigate()) {
        event.preventDefault(); event.stopPropagation(); void this.save(); return;
      }
    }
    // A held modifier shapes the drag itself, so Escape ends the drag whatever else is pressed.
    if (event.key === 'Escape' && this.overlays.imageDrag) {
      event.preventDefault(); event.stopPropagation(); this.overlays.cancelImageDrag(); return;
    }
    // One press answers one layer: a held key must not run on into the prompt or the toolbar behind it.
    const escape = event.key === 'Escape' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    if (escape && this.insertion.dialogActive &&
        event.composedPath().some(node => node instanceof HTMLElement && node.getAttribute('part') === 'image-insert-dialog')) {
      event.preventDefault(); event.stopPropagation(); this.insertion.cancelImageInsertion(true); return;
    }
    if (escape && this.insertion.waitingForActivation) this.insertion.cancelImageInsertion(false);
    if (escape && this.images.replacementPending) this.images.resetImageReplacement();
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
      if (first) this.tools.toolbarKey = first.getAttribute('data-tool-key') ?? 'bold';
      return;
    }
    if ((event.isComposing || event.keyCode === 229) && event.composedPath().some(node => node instanceof HTMLElement &&
      ['table-insert-popover', 'table-format-popover', 'image-resize-popover', 'image-description-popover', 'image-insert-dialog'].includes(node.getAttribute('part') ?? ''))) return;
    if (escape && this.images.imageDialog && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === `image-${this.images.imageDialog}-popover`)) {
      event.preventDefault(); event.stopPropagation(); this.images.closeImageDialog(false); return;
    }
    if (escape && this.tables.dialogOpen && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === 'table-insert-popover')) {
      event.preventDefault();
      event.stopPropagation();
      this.tables.closeDialog(false);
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
      this.formatting.closeLinkEditor();
      return;
    }
    if (escape && this.search.findOpen && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === 'find')) {
      event.preventDefault();
      this.search.findOpen = false;
      this.focusEditor();
      return;
    }
    const openPanel = this.panels.documentPanel;
    if (escape && openPanel && event.composedPath().some(node => node instanceof HTMLElement &&
      node.getAttribute('part') === 'document-panel')) {
      event.preventDefault();
      this.panels.closeDocumentPanel();
      this.renderRoot.querySelector<HTMLElement>(`#tool-${openPanel}`)?.focus();
      return;
    }
    // A picker or panel closes itself on any Escape, so these two only record where focus goes afterwards.
    if (event.key === 'Escape' && event.composedPath().some(node => node instanceof HTMLElement &&
      ['paragraph-style', 'font-family'].includes(node.getAttribute('part') ?? '') &&
      Boolean((node as HTMLElement & { open?: boolean }).open))) {
      this.formatting.pickerFocusReturn = true;
      return;
    }
    // An open tool panel closes itself and returns focus to its trigger, even while its trigger keeps focus.
    if (event.key === 'Escape' && ['text-color-popover', 'highlight-popover', 'line-spacing-popover', 'table-format-popover'].some(part =>
      Boolean(this.renderRoot.querySelector<HTMLElement & { open?: boolean }>(`[part="${part}"]`)?.open))) {
      this.formatting.pickerFocusReturn = false;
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
        this.tools.toolbarKey = target.getAttribute('data-tool-key') ?? 'bold';
        target.focus();
      }
      return;
    }
    // An open tooltip or popup takes Escape first (it closes without moving focus); the next Escape leaves the toolbar.
    if (escape && !this.overlayOpen() && this.tools.ownFocus()?.closest('[part="toolbar"]')) {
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
    this.tools.openPanelTrigger = panel.querySelector(':scope > [slot="trigger"]')?.id ?? null;
    for (const tooltip of this.renderRoot.querySelectorAll<HTMLElement & { open: boolean; hide(): Promise<void> }>(tag('tooltip')))
      if (tooltip.open) void tooltip.hide();
  };

  private onToolbarPanelHidden = (event: Event): void => {
    const panel = event.target as Element | null;
    if (panel?.localName === tag('popover') && panel.querySelector(':scope > [slot="trigger"]')?.id === this.tools.openPanelTrigger)
      this.tools.openPanelTrigger = null;
  };

  private onToolbarFocusIn = (event: FocusEvent): void => {
    const target = event.composedPath().find(node => node instanceof HTMLElement &&
      node.hasAttribute('data-tool-key') && this.renderRoot.contains(node)) as HTMLElement | undefined;
    if (target) this.tools.toolbarKey = target.getAttribute('data-tool-key') ?? 'bold';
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
    this.tools.recoverLostFocus(['[part="open-button"]:not([disabled])', '[part="file-actions"] > :not([disabled])',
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

  private renderNavigationTools(): TemplateResult {
    return staticHtml`<div part="navigation-tools" role="group" aria-label=${this.localize('docxEditorCommandNavigate')}>
            <${buttonTag} part="commands-button" id="tool-commands" size="s" appearance="quiet" aria-keyshortcuts="Control+K Meta+K"
              aria-label=${this.localize('docxEditorCommands')}
              ?disabled=${this.openInProgress || Boolean(this.currentSnapshot?.activity) || Boolean(this.currentSnapshot?.composing)}
              @pointerdown=${(event: PointerEvent) => { if (event.button === 0 && event.isPrimary) this.openCommands(); }} @click=${() => this.openCommands()}>${renderToolIcon('commands')}</${buttonTag}>
            ${(['outline', 'checks', 'review'] as const).map(panel => staticHtml`<${buttonTag} part=${`document-panel-toggle ${panel}-toggle`} size="s" appearance="quiet"
              id=${`tool-${panel}`} aria-label=${this.localize(toolIcons[panel].label)}
              .pressed=${this.panels.documentPanel === panel} ?disabled=${!this.tools.canNavigate()}
              @pointerdown=${(event: PointerEvent) => { if (event.button === 0 && event.isPrimary && panel === 'review') {
                // A press released elsewhere sends no click, so each press states its own outcome.
                this.panels.reviewOpenedByPointer = this.panels.documentPanel !== panel;
                if (this.panels.reviewOpenedByPointer) this.panels.showDocumentPanel(panel); } }}
              @click=${() => this.panels.toggleDocumentPanel(panel)}>${renderToolIcon(panel)}</${buttonTag}>`)}
      <${buttonTag} part="image-replace-trigger" id="tool-image-replace" size="s" appearance="quiet"
        ?disabled=${!this.canReplaceImage().enabled || this.images.replacing}
        @pointerdown=${() => this.images.prepareImageReplacement()} @focusin=${() => this.images.prepareImageReplacement()}
        @keydown=${(event: KeyboardEvent) => { if (isToolActivationKey(event)) this.images.prepareImageReplacement(); }}
        aria-label=${this.localize('docxEditorReplaceImage')}
        @click=${() => this.images.chooseReplacementFile()}>${renderToolIcon('image-replace')}</${buttonTag}>
      <input part="image-replace-file" type="file" accept=".png,.jpg,.jpeg,.gif,image/png,image/jpeg,image/gif" tabindex="-1" aria-hidden="true"
        @change=${this.images.readReplacementFile} @cancel=${() => this.images.resetImageReplacement()}>
      ${this.images.replacementPhase !== 'idle' ? html`<p part="image-replace-status">${this.images.replacementError ? this.images.replacementFeedback(this.images.replacementError) :
        this.localize(this.images.replacementPhase === 'reading' ? 'docxEditorReadingImage' : this.images.replacementPhase === 'replacing' ? 'docxEditorReplacingImage' : 'docxEditorImageReplaced')}</p>` : nothing}
    </div>`;
  }

  override render(): TemplateResult {
    const status = this.statusText();
    const requested = this.fileActions === defaultFileActions ? null : this.fileActions.split(/\s+/u);
    const fileTools = requested ? fileToolNames.filter(name => requested.includes(name)) : fileToolNames;
    const layout = this.toolbarPlacement === 'layout';
    const firstRowTools = this.documentToolsPlacement === 'first-row';
    const hasError = this.currentSnapshot?.status === 'error' || this.currentSnapshot?.status === 'destroyed' || this.localError !== null;
    return staticHtml`
      <section part="base" aria-label=${layout ? nothing : this.editorLabel()}>
        <div part="toolbar-area">
        ${firstRowTools ? nothing : this.renderNavigationTools()}
        <div part="toolbar" role="toolbar" aria-label=${this.localize('docxEditorToolbar')}
          @focusin=${this.onToolbarFocusIn} @pointerdown=${(event: PointerEvent) => this.handoffImageInsertion(event)}
          @lr-show=${this.onToolbarPanelShow} @lr-after-hide=${this.onToolbarPanelHidden}>
          <div class="toolbar-row" part="toolbar-first-row">
          ${fileTools.length ? html`<div part="file-actions">
            ${fileTools.includes('new') ? staticHtml`<${buttonTag} part="new-button" id="tool-new" aria-label=${this.localize(toolIcons.new.label)} size="s" appearance="quiet" ?disabled=${this.openInProgress || Boolean(this.currentSnapshot?.activity)}
              @click=${() => this.requestToolbarAction('new')}>${renderToolIcon('new')}</${buttonTag}>` : nothing}
            ${fileTools.includes('open') ? staticHtml`<${buttonTag} part="open-button" id="tool-open" aria-label=${this.localize(toolIcons.open.label)} size="s" appearance="quiet" ?disabled=${this.openInProgress || Boolean(this.currentSnapshot?.activity)}
              @click=${() => this.requestToolbarAction('open')}>${renderToolIcon('open')}</${buttonTag}>` : nothing}
            ${fileTools.includes('save') ? staticHtml`<${buttonTag} part="save-button" id="tool-save" aria-label=${this.localize(toolIcons.save.label)} size="s" appearance="quiet"
              ?disabled=${this.currentSnapshot?.status !== 'ready' || this.currentSnapshot.activity !== null}
              @click=${() => { this.releaseToolbarSelection(); void this.save(); }}>${renderToolIcon('save')}</${buttonTag}>` : nothing}
          </div>` : nothing}
          <div part="format-actions" class="history-tools">${this.formatting.renderCommand('undo')}${this.formatting.renderCommand('redo')}</div>
          ${this.formatting.renderDocumentTools()}
          <div class="insert-tools">
            ${this.formatting.renderEditButton({ type: 'page-break' }, 'page-break')}
            ${this.insertion.render()}
            ${this.tables.render()}
            ${this.images.render()}
          </div>
          ${firstRowTools ? this.renderNavigationTools() : nothing}
          </div>
          ${this.formatting.renderEditingTools()}
          ${this.tools.renderTooltips(fileTools)}
        </div>
        <input part="file-input" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          tabindex="-1" aria-hidden="true" @change=${this.onFileSelected} @cancel=${this.onFilePickerDismissed}>
        </div>
        <section part="workspace" aria-label=${layout ? this.editorLabel() : nothing}>
        ${this.pendingAction ? staticHtml`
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
        ${this.search.render()}
        ${this.panels.render()}
        <div part="document"><slot name="document"></slot>${this.overlays.renderCharts()}${this.overlays.renderImageHandles()}</div>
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
