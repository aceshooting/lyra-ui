import { nothing, type PropertyValues, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { acquireAnnouncementSink, type AnnouncementSink } from '@aceshooting/lyra-ui/utilities/announcer.js';
import { downloadBlob } from '@aceshooting/lyra-ui/utilities/download.js';
import { readOpenOptions } from '../shared/open-options.js';
import { isFocusLost } from '../shared/focus.js';
import { isArrayBuffer, isSignalAborted, isUint8Array, uint8ArrayByteLength, listenAbortSignal } from '../shared/realm-brands.js';
import type { DocumentLocation } from '../shared/remote-source.js';
import { errorText, loadSpreadsheetControls, refusalText, renderTool, requestedFileTools, stateText, type Localize, type XlsxFileTool } from './editor-chrome.js';
import type { EditorCells, XlsxCellEditDetail } from './editor-cells.js';
import { buttonTag } from './editor-tags.js';
import { refused, sessionLimits, XLSX_LIMITS, type SessionLimits } from './limits.js';
import { XLSX_EDITOR_STRINGS, XLSX_SHARED_STRINGS } from './strings.js';
import { fetchXlsxBytesIn, XLSX_MEDIA_TYPES } from './workbook-source.js';
import { styles } from './xlsx-editor.styles.js';
import type {
  XlsxAvailability, XlsxCellAddress, XlsxCellEdit, XlsxCells, XlsxCommand, XlsxEditResult, XlsxKind, XlsxRange, XlsxRefusalCode,
  XlsxResult, XlsxRevision, XlsxSaveReceipt, XlsxSerializationOptions, XlsxSession, XlsxSheet, XlsxSnapshot,
} from './types.js';

export type { XlsxCellChange, XlsxCellEditDetail, XlsxCellEditSource } from './editor-cells.js';

export interface XlsxEditorEvents {
  'lr-open-request': CustomEvent<{ source: 'toolbar'; currentRevision: XlsxRevision | null }>;
  'lr-before-open': CustomEvent<{ kind: XlsxKind; currentRevision: XlsxRevision | null; hasMacros: boolean }>;
  'lr-cell-edit-request': CustomEvent<XlsxCellEditDetail>;
  'lr-cell-edit': CustomEvent<XlsxCellEditDetail>;
  'lr-sheet-change': CustomEvent<{ sheet: number; name: string }>;
  'lr-selection-change': CustomEvent<{ sheet: number; range: XlsxRange }>;
  'lr-ready': CustomEvent<{ revision: XlsxRevision }>;
  'lr-change': CustomEvent<{ snapshot: Readonly<XlsxSnapshot> | null }>;
  'lr-error': CustomEvent<{ code: XlsxRefusalCode }>;
  'lr-save': CustomEvent<{ receipt: XlsxSaveReceipt }>;
}

/** Events of the controls inside. The editor sends its own, so none of these may leave it. */
const innerEvents = [
  'input', 'change', 'request', 'lr-input', 'lr-input-settled', 'lr-change', 'lr-change-request', 'lr-invalid', 'lr-resize',
  'lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-activate', 'lr-close', 'lr-close-request', 'lr-request-close',
  'lr-tab-show', 'lr-tab-hide', 'lr-tab-group-select-request', 'lr-load', 'lr-error',
  'lr-cell-click', 'lr-cell-contextmenu', 'lr-cell-edit-request', 'lr-cell-edit', 'lr-cell-edit-invalid', 'lr-cell-range-change', 'lr-editing-error',
  'lr-copy', 'lr-copy-error', 'lr-request', 'lr-column-move', 'lr-column-pin', 'lr-column-resize', 'lr-column-resize-request', 'lr-column-visibility-change',
  'lr-sort-request', 'lr-sort-change', 'lr-row-select', 'lr-row-select-request',
] as const;
const stopInnerEvent = (event: Event): void => event.stopPropagation();
/** An absent or blank limit keeps the ceiling; `open()` refuses one that is not a number. */
const limitConverter = { fromAttribute: (value: string | null): number | undefined => value?.trim() ? Number(value) : undefined };
const accept = '.xlsx,.xlsm,.xltx,.xltm';
const notReady: XlsxAvailability = Object.freeze({ enabled: false, reason: 'not-ready' });
const notReadyEdit: XlsxEditResult = Object.freeze({ ok: false, code: 'not-ready', index: null });
const isComposing = (event: KeyboardEvent): boolean => event.isComposing || event.keyCode === 229;

/**
 * Experimental spreadsheet editor for `.xlsx`, `.xlsm`, `.xltx` and `.xltm` files. It changes only the cells that are edited
 * and keeps every other part of the file. Formulas are kept and written, never calculated: a result that depends on an edit
 * is calculated by a spreadsheet program when it opens the saved file. Macros are kept and never run. Removing the element
 * closes the workbook, with its undo history.
 *
 * @customElement lr-xlsx-editor
 * @event lr-open-request - Cancelable. The toolbar's Open button was used, before a question about unsaved changes and before the file picker.
 * @event lr-before-open - Cancelable. A workbook was recognized and would replace the current one; tells its kind and whether it has macros.
 * @event lr-cell-edit-request - Cancelable. The user is about to change cells. A canceled request changes nothing. Undo, redo and `setCells()` do not send it.
 * @event lr-cell-edit - The user changed cells.
 * @event lr-sheet-change - The user moved to another sheet.
 * @event lr-selection-change - The user selected another cell or range, also by showing another sheet.
 * @event lr-ready - A workbook finished opening.
 * @event lr-change - Session state or revision changed; the detail has no cell contents.
 * @event lr-error - A workbook could not be opened or saved; the detail has only a code.
 * @event lr-save - A save finished; the detail has the receipt with the bytes.
 * @slot open-icon - Decorative icon of the Open button; the editor keeps its accessible name.
 * @slot save-icon - Decorative icon of the Save button; the editor keeps its accessible name.
 * @slot download-icon - Decorative icon of the Download button; the editor keeps its accessible name.
 * @slot undo-icon - Decorative icon of the Undo button; the editor keeps its accessible name.
 * @slot redo-icon - Decorative icon of the Redo button; the editor keeps its accessible name.
 * @cssprop --lr-xlsx-editor-border - Border shorthand of the editor.
 * @cssprop --lr-xlsx-editor-radius - Corner radius of the editor.
 * @cssprop --lr-xlsx-editor-bg - Background of the editor.
 * @cssprop --lr-xlsx-editor-toolbar-padding - Padding of the toolbar.
 * @cssprop --lr-xlsx-editor-status-font-size - Font size of the status line.
 * @cssprop --lr-xlsx-editor-grid-max-block-size - Largest height of the cells before they scroll; defaults to 30rem. Keep a definite length, because only visible rows are rendered.
 * @csspart base - The editor surface.
 * @csspart toolbar - File and history buttons.
 * @csspart tool - Every toolbar button.
 * @csspart open-button - Opens the file picker.
 * @csspart save-button - Saves and hands the bytes to the application.
 * @csspart download-button - Downloads a copy.
 * @csspart undo-button - Undoes the last change.
 * @csspart redo-button - Makes the last undone change again.
 * @csspart file-input - Native file picker.
 * @csspart confirm - Question about unsaved changes.
 * @csspart discard-button - Discards unsaved changes and opens the file picker.
 * @csspart keep-button - Keeps the current workbook.
 * @csspart formula-bar - Address and contents of the active cell.
 * @csspart cell-address - Address of the active cell.
 * @csspart formula-input - Text field with the full contents of the active cell.
 * @csspart sheets - Sheet tabs.
 * @csspart grid - The cells of the active sheet.
 * @csspart empty - Shown while no workbook is open.
 * @csspart error - Why a workbook could not be opened or saved.
 * @csspart edit-error - Why the last change was refused.
 * @csspart status - File name, note about the active cell and state.
 * @csspart filename - Name of the open file.
 * @csspart note - Why the active cell cannot be edited, or what its result means.
 * @csspart state - Whether the workbook is loading, saved or changed.
 */
export class LyraXlsxEditor extends LyraElement<XlsxEditorEvents> {
  static override styles = [LyraElement.styles, styles];

  /** The editor's English defaults, after `strings` overrides and registered locales, resolved in one lookup. */
  protected static readonly defaultStrings = { ...XLSX_EDITOR_STRINGS, ...XLSX_SHARED_STRINGS };

  /** Refuse edits. Applies at once; the undo history is kept. */
  @property({ type: Boolean, reflect: true }) readonly = false;
  /** Accessible name. A host `aria-label` wins; without both the editor has a localized name. */
  @property() label = '';
  /** Space-separated toolbar buttons: `open`, `save` and `download`. An empty list hides them. */
  @property({ attribute: 'file-actions', reflect: true, useDefault: true }) fileActions = 'open save';
  /** Zero-based index of the shown sheet among the visible worksheets. Opening another workbook resets it to 0. */
  @property({ type: Number, attribute: 'active-sheet' }) activeSheet = 0;
  /** Lower the number of rows per sheet that a workbook may have. Used by the next `open()`, as are the other limits. */
  @property({ attribute: 'max-rows', converter: limitConverter }) maxRows?: number;
  /** Lower the number of columns per sheet that a workbook may have. */
  @property({ attribute: 'max-columns', converter: limitConverter }) maxColumns?: number;
  /** Lower the number of cells that a workbook may have. */
  @property({ attribute: 'max-cells', converter: limitConverter }) maxCells?: number;
  /** Lower the size of a file that can be opened. */
  @property({ attribute: 'max-bytes', converter: limitConverter }) maxBytes?: number;
  /** Hide the line with the address and the contents of the active cell. */
  @property({ type: Boolean, attribute: 'without-formula-bar', reflect: true }) withoutFormulaBar = false;

  @state() private currentSnapshot: Readonly<XlsxSnapshot> | null = null;
  @state() private filename = '';
  @state() private localError: XlsxRefusalCode | null = null;
  @state() private opening = false;
  @state() private wasDisconnected = false;
  @state() private confirming = false;

  private session: XlsxSession | null = null;
  /** The session of the workbook that `lr-change` announces as gone, until its replacement is certain. */
  private leaving: XlsxSession | null = null;
  /** The session status that the application was last told with its own event. */
  private told: XlsxSnapshot['status'] | null = null;
  private unsubscribe: (() => void) | null = null;
  private sourceReads = 0;
  private remoteLoad: AbortController | null = null;
  private politeSink: AnnouncementSink | null = null;
  private assertiveSink: AnnouncementSink | null = null;
  private armed = false;
  private resizes: ResizeObserver | null = null;
  private boundView: Window | null = null;
  private width = 0;

  private readonly text: Localize = (key, values) => this.localize(key, undefined, values);
  private readonly refusalText = (code: XlsxRefusalCode): string => refusalText(code, this.effectiveLocale, this.text);
  private cells: EditorCells | null = null;
  private readonly onClipboardEvent = (event: ClipboardEvent): void => { this.cells?.onClipboardEvent(event); };
  private createCells(Cells: typeof import('./editor-cells.js').EditorCells): EditorCells {
    const editor = this;
    return new Cells(this, {
      get session() { return editor.session; },
      get snapshot() { return editor.currentSnapshot; },
      get locale() { return editor.effectiveLocale; },
      get messageLocale() { return editor.renderMessageLocale; },
      get rtl() { return editor.effectiveDirection === 'rtl'; },
      text: this.text,
      refusalText: this.refusalText,
      count: value => this.formatLocaleNumber(value),
      announce: (message, urgent = false) => { if (this.armed) (urgent ? this.assertiveSink : this.politeSink)?.announce(message); },
      edited: detail => { this.emit('lr-cell-edit', detail); },
      sheetChanged: detail => { this.emit('lr-sheet-change', detail); },
      selectionChanged: detail => { this.emit('lr-selection-change', detail); },
      requestEdit: detail => !this.emit('lr-cell-edit-request', detail, { cancelable: true }).defaultPrevented,
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.politeSink = acquireAnnouncementSink('polite', { document: this.ownerDocument, source: this });
    this.assertiveSink = acquireAnnouncementSink('assertive', { document: this.ownerDocument, source: this });
    for (const type of innerEvents) this.renderRoot.addEventListener(type, stopInnerEvent);
    this.addEventListener('keydown', this.onKeyDown);
    const view = this.ownerDocument.defaultView;
    if (this.boundView) {
      for (const type of ['copy', 'cut', 'paste']) this.boundView.removeEventListener(type, this.onClipboardEvent as EventListener, true);
    }
    this.boundView = view ?? null;
    // Before the grid's own listener, which sits on the document.
    for (const type of ['copy', 'cut', 'paste']) this.boundView?.addEventListener(type, this.onClipboardEvent as EventListener, true);
    if (view?.ResizeObserver) {
      this.resizes = new view.ResizeObserver(entries => {
        this.width = entries.at(-1)!.contentRect.width;
        this.cells?.fit(this.width);
      });
      this.resizes.observe(this);
    }
  }

  override disconnectedCallback(): void {
    this.supersedeSource();
    for (const type of innerEvents) this.renderRoot.removeEventListener(type, stopInnerEvent);
    this.removeEventListener('keydown', this.onKeyDown);
    for (const type of ['copy', 'cut', 'paste']) this.boundView?.removeEventListener(type, this.onClipboardEvent as EventListener, true);
    this.boundView = null;
    this.resizes?.disconnect();
    this.resizes = null;
    this.wasDisconnected = this.session !== null || this.leaving !== null || this.wasDisconnected;
    const had = this.disposeSession(false);
    this.opening = this.confirming = false;
    this.localError = null;
    this.filename = '';
    this.politeSink?.release();
    this.assertiveSink?.release();
    this.politeSink = this.assertiveSink = null;
    this.armed = false;
    super.disconnectedCallback();
    // Last, because a listener may put the element back into a document at once.
    if (had) this.emit('lr-change', { snapshot: null });
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    const { session } = this;
    if (session) {
      if (changed.has('readonly')) session.setReadOnly(this.readonly);
      session.setLocale(this.effectiveLocale);
    }
    const { cells } = this;
    // Open text belongs to the sheet that is still shown.
    if (cells?.view && cells.view.sheet.index !== cells.wantedSheet) cells.settle();
    cells?.syncView();
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    this.cells?.follow();
    if (!this.armed && this.wasDisconnected) this.politeSink?.announce(this.text('xlsxEditorDisconnected'));
    this.armed = true;
  }

  // ---- Session ---------------------------------------------------------------------------------

  /** Current immutable session state, or null while no workbook is open. */
  snapshot(): Readonly<XlsxSnapshot> | null { return this.currentSnapshot; }

  /** Drop the session, and tell the application unless `notify` is off. Returns whether there was a snapshot. */
  private disposeSession(notify = true): boolean {
    const had = this.currentSnapshot !== null;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.session?.destroy();
    this.leaving?.destroy();
    this.session = this.leaving = this.currentSnapshot = this.told = null;
    this.cells?.reset();
    if (had && notify) this.emit('lr-change', { snapshot: null });
    return had;
  }

  private syncSession(): void {
    const { session, currentSnapshot: previous } = this;
    if (!session || !this.isConnected) return;
    const next = session.snapshot();
    if (next === previous) return;
    this.currentSnapshot = next;
    const current = () => this.isConnected && this.session === session && this.currentSnapshot === next;
    if (previous && (next.locale !== previous.locale || next.readOnly !== previous.readOnly)) this.cells?.refresh();
    this.emit('lr-change', { snapshot: next });
    // A listener that changed the state again has had the rest told for the newer state.
    if (!current()) return;
    const { told } = this;
    this.told = next.status;
    if (next.status === 'opening' && told !== 'opening') this.say('xlsxEditorOpening');
    if (next.activity === 'saving' && previous?.activity !== 'saving') this.say('xlsxEditorSaving');
    if (next.status === 'ready' && told !== 'ready' && next.revision) {
      this.emit('lr-ready', { revision: next.revision });
      if (!this.isConnected || this.session !== session) return;
      this.say('xlsxEditorReady');
      if (!current()) return;
    }
    if (next.dirty && !previous?.dirty) this.say('xlsxEditorUnsaved');
    if (next.status === 'error' && told !== 'error' && next.error && next.error.code !== 'aborted') this.reportError(next.error.code);
  }

  private say(key: Parameters<Localize>[0], values?: Parameters<Localize>[1]): void {
    if (this.armed) this.politeSink?.announce(this.text(key, values));
  }
  /** The limits for the next workbook, or null when one is not a positive integer within its ceiling. */
  private get nextLimits(): SessionLimits | null {
    return sessionLimits({ maxRows: this.maxRows, maxColumns: this.maxColumns, maxCells: this.maxCells, maxBytes: this.maxBytes });
  }
  private errorText(code: XlsxRefusalCode): string { return errorText(code, this.nextLimits ?? XLSX_LIMITS, this.effectiveLocale, this.text); }
  private reportError(code: XlsxRefusalCode): void {
    this.localError = code;
    this.emit('lr-error', { code });
    if (this.armed) this.assertiveSink?.announce(this.errorText(code));
  }
  private failed<T>(code: XlsxRefusalCode): XlsxResult<T> { this.reportError(code); return refused(code); }

  // ---- Opening and saving ----------------------------------------------------------------------

  /** Invalidate pending source reads, cancelling a URL request, and return the new read generation. */
  private supersedeSource(): number {
    const pending = this.remoteLoad;
    this.remoteLoad = null;
    pending?.abort();
    return ++this.sourceReads;
  }

  /**
   * Open workbook bytes or a local file. `lr-before-open` can refuse it once the file is recognized. The current workbook
   * stays open, with its unsaved changes and undo history, until the new one has been read completely. It also stays when
   * the new one is refused, and when it was changed after `lr-before-open`; the code is then `stale-revision`.
   */
  async open(input: Uint8Array | File, options: { signal?: AbortSignal; name?: string } = {}): Promise<XlsxResult<XlsxRevision>> {
    const checked = readOpenOptions(options, true);
    if (!checked) return this.failed('invalid-option');
    if (isUint8Array(input)) {
      // Copied at once: the caller may change its bytes while the file is inspected.
      const limit = this.nextLimits?.bytes ?? XLSX_LIMITS.bytes;
      let bytes: Uint8Array | null = null;
      if (uint8ArrayByteLength(input) <= limit) {
        try { bytes = new Uint8Array(input); }
        catch { return this.failed('invalid-option'); }
      }
      return this.begin(checked.signal, async (_, limits) => bytes && bytes.byteLength <= limits.bytes
        ? { ok: true, value: { bytes, name: checked.name ?? '' } } : refused('resource-limit'));
    }
    let file: { size: unknown; read: unknown; name: unknown };
    try { file = { size: input?.size, read: input?.arrayBuffer, name: input?.name }; }
    catch { return this.failed('invalid-option'); }
    const { size, read, name } = file;
    if (typeof read !== 'function' || typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0) return this.failed('invalid-option');
    return this.begin(checked.signal, async (_, limits) => {
      if (size > limits.bytes) return refused('resource-limit');
      const buffer: unknown = await (read as () => Promise<unknown>).call(input);
      if (!isArrayBuffer(buffer)) return refused('open-failed');
      if (buffer.byteLength > limits.bytes) return refused('resource-limit');
      // Copied: the source may still hold the buffer, and transfer it in an `lr-before-open` listener.
      return { ok: true, value: { bytes: new Uint8Array(new Uint8Array(buffer)), name: checked.name ?? (typeof name === 'string' ? name : '') } };
    });
  }

  /**
   * Download and open a workbook. The editor never fetches on its own. The URL must be relative, HTTP(S), `blob:` or
   * `data:`. The request uses the page's `fetch()` with same-origin credentials, and a response over the size limit is
   * dropped. A newer `open()`, `openUrl()`, `close()` or a removal of the element cancels it.
   */
  async openUrl(url: string, options: { signal?: AbortSignal; name?: string } = {}): Promise<XlsxResult<XlsxRevision>> {
    const checked = readOpenOptions(options, true);
    if (!checked) return this.failed('invalid-option');
    const view = this.ownerDocument.defaultView;
    if (!view || typeof view.fetch !== 'function') return refused('not-ready');
    return this.begin(checked.signal, async (signal, limits) => {
      let place: DocumentLocation | null = null;
      try { place = view.location ?? null; } catch { place = null; }
      const fetched = await fetchXlsxBytesIn(url, { signal, baseUrl: this.ownerDocument.baseURI, fetch: view.fetch.bind(view) }, place, limits.bytes);
      return fetched.ok ? { ok: true, value: { bytes: fetched.value, name: checked.name ?? '' } } : fetched;
    });
  }

  /** Read a source, then replace the workbook. A newer source supersedes this one at any point before the replacement. */
  private async begin(
    signal: AbortSignal | undefined,
    read: (signal: AbortSignal, limits: SessionLimits) => Promise<XlsxResult<{ bytes: Uint8Array; name: string }>>,
  ): Promise<XlsxResult<XlsxRevision>> {
    if (!this.isConnected) return refused('not-ready');
    if (isSignalAborted(signal)) return refused('aborted');
    if (this.currentSnapshot?.status === 'opening') return refused('busy');
    const limits = this.nextLimits;
    if (!limits) return this.failed('invalid-option');
    const turn = this.supersedeSource(), controller = new AbortController();
    const unlisten = signal && listenAbortSignal(signal, () => { controller.abort(); });
    this.remoteLoad = controller;
    this.opening = true;
    const current = () => turn === this.sourceReads && this.isConnected && !controller.signal.aborted;
    try {
      const source = await read(controller.signal, limits);
      if (!current()) return refused('aborted');
      if (!source.ok) return source.code === 'aborted' ? source : this.failed(source.code);
      if (source.value.bytes.byteLength > limits.bytes) return this.failed('resource-limit');
      // The reader, session, sheet controller and sheet controls load in parallel with the first workbook.
      const [{ createXlsxSession, inspectXlsxPackage }, { EditorCells }, controlsLoaded] = await Promise.all([
        import('./create-session.js'),
        import('./editor-cells.js'),
        loadSpreadsheetControls('data-grid', 'tab-group', 'tab', 'textarea'),
      ]);
      if (!current()) return refused('aborted');
      const info = await inspectXlsxPackage(source.value.bytes, { signal: controller.signal });
      if (!current()) return refused('aborted');
      if (!info.ok) return this.failed(info.code);
      if (!controlsLoaded.every(Boolean)) return this.failed('open-failed');
      const { kind, hasMacros } = info.value;
      // Text in an open cell or formula field belongs to the workbook that the application is asked about.
      this.cells?.settle();
      if (!current()) return refused('aborted');
      const kept = this.currentSnapshot?.status === 'ready' ? this.session : null, approved = kept?.snapshot().revision ?? null;
      const event = this.emit('lr-before-open', { kind, hasMacros, currentRevision: this.currentSnapshot?.revision ?? null }, { cancelable: true });
      if (event.defaultPrevented || !current()) return refused('aborted');
      const latestLimits = this.nextLimits;
      if (!latestLimits) return this.failed('invalid-option');
      if (source.value.bytes.byteLength > latestLimits.bytes) return this.failed('resource-limit');
      return await this.replace(createXlsxSession, EditorCells, source.value, latestLimits, controller.signal, current, kept, approved);
    } catch {
      return current() ? this.failed('open-failed') : refused('aborted');
    } finally {
      unlisten?.();
      if (turn === this.sourceReads) { this.opening = false; this.remoteLoad = null; }
    }
  }

  private async replace(
    createXlsxSession: typeof import('./create-session.js').createXlsxSession,
    Cells: typeof import('./editor-cells.js').EditorCells,
    { bytes, name }: { bytes: Uint8Array; name: string },
    limits: SessionLimits,
    signal: AbortSignal,
    current: () => boolean,
    kept: XlsxSession | null,
    approved: XlsxRevision | null,
  ): Promise<XlsxResult<XlsxRevision>> {
    const again = this.session !== null;
    // The application approved the loss of what it was asked about, not of a later change.
    const changed = () => {
      this.cells?.settle();
      return kept !== null && this.session === kept && kept.snapshot().revision !== approved;
    };
    if (changed()) return this.failed('stale-revision');
    if (!current()) return refused('aborted');
    const created = createXlsxSession({ readOnly: this.readonly, locale: this.effectiveLocale, maxRows: limits.rows, maxColumns: limits.columns, maxCells: limits.cells, maxBytes: limits.bytes });
    if (!created.ok) return this.failed('invalid-option');
    const session = created.value;
    // A workbook that is still open is given up only for one that has opened: it may hold the only copy of its changes.
    let result: XlsxResult<XlsxRevision> | null = null;
    if (kept) {
      this.say('xlsxEditorOpening');
      result = await session.open(bytes, { signal });
      let code = !current() ? 'aborted' : !result.ok ? result.code : changed() ? 'stale-revision' : !current() ? 'aborted' : null;
      if (!code && this.session === kept) {
        // A listener can still cancel or open another file when it is told that the workbook goes away. Until it returns,
        // the editor answers as without a workbook, so nothing can change or publish the one that may have to come back.
        this.leaving = kept;
        this.session = this.currentSnapshot = null;
        this.emit('lr-change', { snapshot: null });
        if (!current()) {
          code = 'aborted';
          // Null when the listener closed the workbook or removed the editor.
          if (this.leaving === kept) {
            this.leaving = null;
            this.session = kept;
            this.currentSnapshot = kept.snapshot();
            this.emit('lr-change', { snapshot: this.currentSnapshot });
          }
        }
      }
      if (code) {
        session.destroy();
        return code === 'aborted' ? refused(code) : this.failed(code);
      }
      session.setReadOnly(this.readonly);
      session.setLocale(this.effectiveLocale);
    }
    this.disposeSession(!kept);
    if (!current()) { session.destroy(); return refused('aborted'); }
    this.session = session;
    const cells = this.cells ??= this.createCells(Cells);
    if (this.width) cells.fit(this.width);
    cells.limits = limits;
    this.localError = null;
    this.wasDisconnected = this.confirming = false;
    this.filename = name;
    if (again) this.activeSheet = 0;
    this.unsubscribe = session.subscribe(() => { this.syncSession(); });
    result ??= await session.open(bytes, { signal });
    if (this.session !== session || !this.isConnected) return refused('aborted');
    this.syncSession();
    if (this.session !== session || !this.isConnected) return refused('aborted');
    if (result.ok) {
      await this.updateComplete;
      if (this.session === session && this.isConnected) void cells.show(false);
    } else {
      // `syncSession()` has reported any other reason.
      this.filename = '';
      if (result.code === 'aborted') this.disposeSession();
    }
    return result;
  }

  /** Close the workbook and forget its history, without a question about unsaved changes. */
  close(): void {
    const hadFocus = this.hasEditorFocus();
    this.supersedeSource();
    this.opening = this.confirming = false;
    this.localError = null;
    this.filename = '';
    this.disposeSession();
    if (hadFocus && this.isConnected) {
      void this.updateComplete.then(() => {
        if (this.isConnected && !this.session && !this.hasEditorFocus()) this.focusFallback();
      });
    }
  }

  /**
   * Save the workbook. The bytes go to the application, in the result and in `lr-save`; the workbook counts as changed
   * until `acknowledgeSaved()` confirms that they were stored. Text in a cell or formula field that
   * has focus is not part of the save and stays open. An edit made while the save runs is not part of it either, and the
   * receipt can then not be acknowledged.
   */
  async save(options: XlsxSerializationOptions = {}): Promise<XlsxResult<XlsxSaveReceipt>> {
    return this.serialize(session => session.save(options), receipt => { this.emit('lr-save', { receipt }); });
  }
  /** The bytes of a saved copy, with the same contents as `save()`. An earlier receipt of `save()` stays valid. */
  exportBytes(options: XlsxSerializationOptions = {}): Promise<XlsxResult<Uint8Array>> {
    return this.serialize(session => session.exportBytes(options));
  }
  private async serialize<T>(write: (session: XlsxSession) => Promise<XlsxResult<T>>, onSaved?: (value: T) => void): Promise<XlsxResult<T>> {
    this.cells?.settleForSave();
    const { session } = this;
    if (!this.isConnected || !session) return refused('not-ready');
    const result = await write(session);
    if (this.session !== session || !this.isConnected) return refused('destroyed');
    this.syncSession();
    if (this.session !== session || !this.isConnected) return refused('destroyed');
    if (result.ok) {
      this.localError = null;
      onSaved?.(result.value);
    } else if (result.code === 'save-failed' || result.code === 'resource-limit') this.reportError(result.code);
    return result;
  }
  /** Confirm that the bytes of the latest `save()` were stored. */
  acknowledgeSaved(receipt: XlsxSaveReceipt): XlsxResult<void> { return this.session?.acknowledgeSaved(receipt) ?? refused('not-ready'); }

  private async download(): Promise<void> {
    const result = await this.exportBytes(), kind = this.currentSnapshot?.kind;
    if (!result.ok || !kind) return;
    try { downloadBlob(result.value as Uint8Array<ArrayBuffer>, this.filename || `${this.text('xlsxEditorUntitled')}.${kind}`, XLSX_MEDIA_TYPES[kind], this.ownerDocument); }
    catch { this.reportError('save-failed'); }
  }

  // ---- Cells and history -----------------------------------------------------------------------

  /** The visible worksheets, in workbook order. */
  sheets(): XlsxResult<readonly XlsxSheet[]> { return this.session?.sheets() ?? refused('not-ready'); }
  /** The cells of a range that exist in the workbook. */
  readCells(range: XlsxRange): XlsxResult<XlsxCells> { return this.session?.readCells(range) ?? refused('not-ready'); }
  /** Whether undo, redo, save or an edit of one cell is possible now, with the reason when it is not. */
  can(action: XlsxCommand | XlsxCellAddress): XlsxAvailability { return this.lockedSession()?.can(action) ?? notReady; }
  /** The session, once it knows a value of `readonly` that was set after the last render. */
  private lockedSession(): XlsxSession | null {
    this.session?.setReadOnly(this.readonly);
    return this.session;
  }

  /**
   * Change up to 10,000 cells as one step that can be undone: all of them, or none. A string is always text; write a formula
   * as `{ formula: 'SUM(A1:A3)' }`. Sends no `lr-cell-edit-request` and no `lr-cell-edit`.
   */
  setCells(edits: readonly XlsxCellEdit[], options: { expectedRevision?: XlsxRevision } = {}): XlsxEditResult {
    return this.cells ? this.cells.applied(this.lockedSession()?.setCells(edits, options)) : notReadyEdit;
  }
  /** Take back the last step. */
  undo(): XlsxEditResult { return this.cells ? this.cells.applied(this.lockedSession()?.undo()) : notReadyEdit; }
  /** Apply the last undone step again. */
  redo(): XlsxEditResult { return this.cells ? this.cells.applied(this.lockedSession()?.redo()) : notReadyEdit; }

  /**
   * Select a cell or range, in another sheet too, and bring its first cell into view. Focus moves only when it is
   * already in the cells. Sends no `lr-selection-change`.
   */
  selectRange(range: XlsxRange): XlsxResult<void> { return this.cells?.selectRange(range) ?? refused('not-ready'); }

  /** Move focus to the active cell, or to the first button while no workbook is open. */
  focusEditor(): XlsxResult<void> {
    if (this.session && this.cells?.view) { void this.cells.show(true); return Object.freeze({ ok: true, value: undefined }); }
    this.focusToolbar();
    return refused('not-ready');
  }
  private hasEditorFocus(): boolean {
    let active: Element | null = this.ownerDocument.activeElement;
    while (active) {
      if (active === this) return true;
      active = active.shadowRoot?.activeElement ?? null;
    }
    return false;
  }
  private focusToolbar(): boolean {
    // An editor that was never connected has no render root yet.
    const button = [...(this.renderRoot?.querySelectorAll<HTMLElement & { disabled: boolean }>('[part~="tool"]') ?? [])].find(candidate => !candidate.disabled);
    if (!button) return false;
    button.focus();
    return true;
  }
  private focusFallback(): void {
    if (this.focusToolbar()) return;
    this.renderRoot.querySelector<HTMLElement>('[part="base"]')?.focus();
  }
  private runHistory(command: 'undo' | 'redo'): void {
    const { session } = this;
    const button = this.renderRoot.querySelector<HTMLElement>(`[part~="${command}-button"]`);
    const hadFocus = button !== null && this.shadowRoot?.activeElement === button;
    this.cells?.travel(command);
    if (!hadFocus || !this.isConnected || this.session !== session) return;
    const snapshot = this.currentSnapshot;
    if (snapshot?.status !== 'ready' || snapshot.commands[command].enabled) return;
    const opposite = command === 'undo' ? 'redo' : 'undo';
    void this.updateComplete.then(() => {
      if (!this.isConnected || this.session !== session) return;
      const current = this.currentSnapshot;
      if (current?.status === 'ready' && current.commands[opposite].enabled) {
        const next = this.renderRoot.querySelector<HTMLElement>(`[part~="${opposite}-button"]`);
        if (next) { next.focus(); return; }
      }
      if (!this.focusToolbar()) void this.cells?.show(true);
    });
  }

  // ---- Toolbar and keys ------------------------------------------------------------------------

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || isComposing(event)) return;
    const { key, altKey, shiftKey } = event, command = (event.ctrlKey || event.metaKey) && !altKey;
    if (key === 'F10' && altKey && !command) { event.preventDefault(); this.focusToolbar(); return; }
    if (key === 'Escape' && this.confirming) { event.preventDefault(); this.keep(); return; }
    if (!command || !this.cells?.view) return;
    if (key === 'PageUp' || key === 'PageDown') {
      event.preventDefault();
      this.cells.showSheet(this.activeSheet + (key === 'PageUp' ? -1 : 1), this.cells.gridHasFocus);
      return;
    }
    const letter = key.toLowerCase(), field = event.composedPath()[0] as Partial<HTMLElement> | undefined;
    // A text field undoes its own typing.
    if ((letter !== 'z' && letter !== 'y') || field?.localName === 'input' || field?.localName === 'textarea') return;
    event.preventDefault();
    this.runHistory(letter === 'y' || shiftKey ? 'redo' : 'undo');
  };

  private requestOpen(): void {
    const { session } = this, turn = this.sourceReads;
    const event = this.emit('lr-open-request', { source: 'toolbar', currentRevision: this.currentSnapshot?.revision ?? null }, { cancelable: true });
    if (event.defaultPrevented || !this.isConnected || this.session !== session || turn !== this.sourceReads) return;
    this.cells?.settle();
    if (!this.isConnected || this.session !== session || turn !== this.sourceReads) return;
    if (this.currentSnapshot?.dirty) {
      this.confirming = true;
      void this.updateComplete.then(() => { if (this.confirming && this.isConnected) this.renderRoot.querySelector<HTMLElement>('[part="keep-button"]')?.focus(); });
    } else this.pickFile();
  }
  private pickFile(): void {
    const wasConfirming = this.confirming;
    this.confirming = false;
    if (wasConfirming) this.focusOpenReturn();
    this.renderRoot.querySelector<HTMLInputElement>('[part="file-input"]')?.click();
  }
  private focusOpenReturn(): void {
    const open = this.renderRoot.querySelector<HTMLElement & { disabled: boolean }>('[part~="open-button"]');
    if (open && !open.disabled) { open.focus(); return; }
    if (!this.focusToolbar()) {
      if (this.cells?.view) void this.cells.show(true);
      else this.renderRoot.querySelector<HTMLElement>('[part="base"]')?.focus();
    }
  }
  private readonly onFileCancel = (): void => {
    if (this.isConnected && !this.hasEditorFocus()) this.focusOpenReturn();
  };
  private keep(): void {
    this.confirming = false;
    void this.cells?.show(true);
  }
  private readonly onFilePicked = (event: Event): void => {
    const input = event.currentTarget as HTMLInputElement, file = input.files?.[0];
    input.value = '';
    if (file) void this.open(file).then(async result => {
      // The Open button is disabled while the file is read.
      await this.settledTool('open');
      if (!this.isConnected || this.opening || !isFocusLost(this.ownerDocument)) return;
      if (result.ok && this.cells?.view) void this.cells.show(true);
      else this.focusOpenReturn();
    });
  };
  private readonly runTool = (tool: XlsxFileTool): void => {
    if (tool === 'open') this.requestOpen();
    else void this.runSerialization(tool);
  };
  /** Waits until a toolbar button shows its current state: it can be focused only after its own render. */
  private async settledTool(tool: XlsxFileTool): Promise<void> {
    await this.updateComplete;
    await this.renderRoot.querySelector<LyraElement>(`[part~="${tool}-button"]`)?.updateComplete;
  }
  /** Both buttons are disabled while the workbook is written, so the one that was pressed gets focus back. */
  private async runSerialization(tool: 'save' | 'download'): Promise<void> {
    const button = this.renderRoot.querySelector<HTMLElement & { disabled: boolean }>(`[part~="${tool}-button"]`);
    const hadFocus = button !== null && this.shadowRoot?.activeElement === button;
    await (tool === 'save' ? this.save() : this.download());
    await this.settledTool(tool);
    if (!hadFocus || !this.isConnected || !isFocusLost(this.ownerDocument)) return;
    if (button.isConnected && !button.disabled) button.focus();
    else this.focusFallback();
  }

  // ---- Rendering -------------------------------------------------------------------------------

  private renderToolbar(): TemplateResult {
    const { text: localize, currentSnapshot: snapshot } = this, ready = snapshot?.status === 'ready' && !snapshot.activity, files = requestedFileTools(this.fileActions);
    return staticHtml`<div part="toolbar" role="group" aria-label=${localize('xlsxEditorTools')}>
      ${files.map(name => renderTool(name, { localize, disabled: name === 'open' ? this.opening || snapshot?.activity === 'saving' : !ready, run: () => { this.runTool(name); } }))}
      ${snapshot?.status === 'ready' ? (['undo', 'redo'] as const).map(name => renderTool(name, { localize, disabled: !snapshot.commands[name].enabled,
        shortcut: name === 'undo' ? 'Control+Z Meta+Z' : 'Control+Y Meta+Shift+Z', run: () => { this.runHistory(name); } })) : nothing}
    </div>
    <input part="file-input" type="file" accept=${accept} tabindex="-1" aria-hidden="true" @change=${this.onFilePicked} @cancel=${this.onFileCancel}>`;
  }

  private renderStatus(): TemplateResult {
    const { currentSnapshot: snapshot, cells } = this, view = cells?.view ?? null, shown = view && cells ? view.read(cells.active.row, cells.active.column) : undefined;
    const note = shown?.refusal ? this.refusalText(shown.refusal) : shown?.cell?.formulaHidden ? this.text('xlsxEditorFormulaHidden')
      : shown?.cell?.stale ? this.text('xlsxEditorStale') : '';
    return staticHtml`<div part="status">
      ${snapshot ? staticHtml`<span part="filename">${this.filename || this.text('xlsxEditorUntitled')}</span>` : nothing}
      ${note ? staticHtml`<span part="note">${note}</span>` : nothing}
      ${snapshot?.hasMacros ? staticHtml`<span>${this.text('xlsxEditorMacros')}</span>` : nothing}
      <span part="state">${stateText(snapshot, { opening: this.opening, failed: this.localError !== null, disconnected: this.wasDisconnected }, this.text)}</span>
    </div>`;
  }

  override render(): TemplateResult {
    const { text, cells } = this, view = cells?.view ?? null, editError = cells?.editError ?? null;
    const label = this.getAttribute('aria-label')?.trim() || this.label.trim() || text('xlsxEditorLabel');
    return staticHtml`<section part="base" tabindex="-1" aria-label=${label}>
      ${this.renderToolbar()}
      ${this.confirming ? staticHtml`<div part="confirm" role="group" aria-label=${text('xlsxEditorDiscardQuestion')}>
        <span>${text('xlsxEditorDiscardQuestion')}</span>
        <${buttonTag} part="discard-button" size="s" variant="danger" appearance="quiet" @click=${() => { this.pickFile(); }}>${text('xlsxEditorDiscard')}</${buttonTag}>
        <${buttonTag} part="keep-button" size="s" appearance="quiet" @click=${() => { this.keep(); }}>${text('xlsxEditorKeep')}</${buttonTag}>
      </div>` : nothing}
      ${this.localError ? staticHtml`<p part="error">${this.errorText(this.localError)}</p>` : nothing}
      ${view && cells ? cells.renderSheet(view) : this.localError || this.opening ? nothing : staticHtml`<p part="empty">${text('xlsxEditorEmpty')}</p>`}
      ${editError ? staticHtml`<p part="edit-error">${editError}</p>` : nothing}
      ${this.renderStatus()}
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-xlsx-editor': LyraXlsxEditor;
  }
}
