import { loadDocumentControls } from './editor-controls.js';
import { internalDocxCharts } from './session-bridge.js';
import type { EditorTools, CommandIntent } from './editor-tools.js';
import type { EditorSearch } from './editor-search.js';
import type { EditorTables } from './editor-tables.js';
import type { EditorImages } from './editor-images.js';
import type { EditorImageInsertion } from './editor-image-insertion.js';
import type { EditorOverlays } from './editor-overlays.js';
import type { EditorFormatting } from './editor-formatting.js';
import type { EditorDocumentPanels } from './editor-document-panels.js';
import type { EditorCommands } from './editor-commands.js';
import type { DocxDocumentPanelKind } from './editor-chrome.js';
import type { DocxCommand, DocxEdit, DocxSession, DocxSnapshot } from './types.js';

export interface EditorControllerConstructors {
  readonly EditorSearch: typeof import('./editor-search.js').EditorSearch;
  readonly EditorTables: typeof import('./editor-tables.js').EditorTables;
  readonly EditorImages: typeof import('./editor-images.js').EditorImages;
  readonly EditorImageInsertion: typeof import('./editor-image-insertion.js').EditorImageInsertion;
  readonly EditorOverlays: typeof import('./editor-overlays.js').EditorOverlays;
  readonly EditorFormatting: typeof import('./editor-formatting.js').EditorFormatting;
  readonly EditorDocumentPanels: typeof import('./editor-document-panels.js').EditorDocumentPanels;
  readonly EditorCommands: typeof import('./editor-commands.js').EditorCommands;
}

export interface EditorControllersHost {
  readonly isConnected: () => boolean;
  readonly isOpenInProgress: () => boolean;
  readonly hasUnsavedContent: () => boolean;
  readonly formatLocaleNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  readonly retainToolbarSelection: () => void;
  readonly runEdit: (edit: DocxEdit, returnFocus?: boolean) => Promise<boolean>;
  readonly runToolbarCommand: (command: DocxCommand) => Promise<void>;
  readonly acceptFileRequest: (action: 'new' | 'open', source: 'toolbar' | 'command-palette') => boolean;
  readonly openFilePicker: () => void;
  readonly performFileAction: (action: 'new' | 'open') => void;
}

type ToolbarModules = readonly [
  typeof import('./editor-formatting.js'),
  typeof import('./editor-tables.js'),
  typeof import('./editor-images.js'),
  typeof import('./editor-image-insertion.js'),
];

let cachedPanelsCtor: typeof import('./editor-document-panels.js').EditorDocumentPanels | null = null;
let cachedSearchCtor: typeof import('./editor-search.js').EditorSearch | null = null;
let cachedCommandsCtor: typeof import('./editor-commands.js').EditorCommands | null = null;

/** Lazy controller loader and activation coordinator for `LyraDocxEditor`. */
export class EditorControllers {
  search: EditorSearch | null = null;
  formatting: EditorFormatting | null = null;
  tables: EditorTables | null = null;
  insertion: EditorImageInsertion | null = null;
  images: EditorImages | null = null;
  overlays: EditorOverlays | null = null;
  panels: EditorDocumentPanels | null = null;
  commands: EditorCommands | null = null;

  private toolbarModules: ToolbarModules | null = null;
  private toolbarLoading: Promise<ToolbarModules> | null = null;
  private overlaysLoading: Promise<EditorOverlays> | null = null;
  private panelsLoading: Promise<EditorDocumentPanels> | null = null;
  private searchLoading: Promise<EditorSearch> | null = null;
  private commandsLoading: Promise<EditorCommands> | null = null;
  private pendingPanelGen = 0;
  private pendingReviewPointer = false;
  private pendingCommandsGen = 0;
  private pendingSearchGen = 0;
  private pendingCommandsIntent: CommandIntent | null = null;
  private pendingPanelIntent: CommandIntent | null = null;

  constructor(
    private readonly tools: EditorTools,
    private readonly host: EditorControllersHost,
  ) {
    // Expose live controller slots on the host instance for internal test & hardening hooks without widening `.d.ts`.
    for (const key of ['search', 'formatting', 'tables', 'insertion', 'images', 'overlays', 'panels', 'commands'] as const) {
      Object.defineProperty(this.tools.host, key, {
        get: () => this[key],
        set: (value: unknown) => { (this as unknown as Record<string, unknown>)[key] = value; },
        configurable: true,
      });
    }
  }

  /** A tool the user asked for did not load. The next request loads it again. */
  private reportMissing(): void {
    if (!this.host.isConnected()) return;
    this.tools.doc.assertiveSink?.announce(this.tools.doc.localize('agentQuestionFormLoadFailed'));
  }

  private makeSearch(Ctor: typeof import('./editor-search.js').EditorSearch): EditorSearch {
    return new Ctor(this.tools, this.host.formatLocaleNumber);
  }

  private makeFormatting(Ctor: typeof import('./editor-formatting.js').EditorFormatting): EditorFormatting {
    const controllers = this;
    return new Ctor(this.tools, {
      get findOpen() { return controllers.search?.findOpen ?? false; },
      closeFind: () => { if (this.search) this.search.findOpen = false; },
      showFind: () => this.showFind(),
    }, {
      retainToolbarSelection: this.host.retainToolbarSelection,
      runEdit: this.host.runEdit,
      runToolbarCommand: this.host.runToolbarCommand,
    });
  }

  private makeImages(
    ImagesCtor: typeof import('./editor-images.js').EditorImages,
    InsertionCtor: typeof import('./editor-image-insertion.js').EditorImageInsertion,
  ): void {
    this.insertion ??= new InsertionCtor(this.tools, event => this.images?.onImageFieldFocus(event, true));
    this.images ??= new ImagesCtor(this.tools, this.insertion);
  }

  private makeOverlays(Ctor: typeof import('./editor-overlays.js').EditorOverlays): EditorOverlays {
    const controllers = this;
    return new Ctor(this.tools, { get imageDialog() { return controllers.images?.imageDialog ?? null; } });
  }

  private makeCommands(Ctor: typeof import('./editor-commands.js').EditorCommands): EditorCommands {
    return new Ctor(this.tools, {
      isOpenInProgress: this.host.isOpenInProgress,
      hasUnsavedContent: this.host.hasUnsavedContent,
      acceptFileRequest: this.host.acceptFileRequest,
      openFilePicker: this.host.openFilePicker,
      performFileAction: this.host.performFileAction,
      showDocumentPanel: (panel, intent) => this.showDocumentPanel(panel, intent),
      showFind: () => this.showFind(),
    });
  }

  /** Synchronously wire pre-imported controller classes (used by Node unit harnesses). */
  attach(ctors: EditorControllerConstructors): void {
    this.search ??= this.makeSearch(ctors.EditorSearch);
    this.formatting ??= this.makeFormatting(ctors.EditorFormatting);
    this.tables ??= new ctors.EditorTables(this.tools);
    this.makeImages(ctors.EditorImages, ctors.EditorImageInsertion);
    this.overlays ??= this.makeOverlays(ctors.EditorOverlays);
    this.panels ??= new ctors.EditorDocumentPanels(this.tools);
    this.commands ??= this.makeCommands(ctors.EditorCommands);
  }

  preloadToolbar(): Promise<ToolbarModules> {
    if (this.toolbarModules) return Promise.resolve(this.toolbarModules);
    this.toolbarLoading ??= Promise.all([
      import('./editor-formatting.js'),
      import('./editor-tables.js'),
      import('./editor-images.js'),
      import('./editor-image-insertion.js'),
    ]).then((mods) => {
      this.toolbarModules = mods;
      return mods;
    }).finally(() => { this.toolbarLoading = null; });
    return this.toolbarLoading;
  }

  attachToolbar(mods: ToolbarModules | null = this.toolbarModules): void {
    if (!mods || (this.formatting && this.tables && this.images && this.insertion)) return;
    const [f, t, i, ins] = mods;
    this.formatting ??= this.makeFormatting(f.EditorFormatting);
    this.tables ??= new t.EditorTables(this.tools);
    this.makeImages(i.EditorImages, ins.EditorImageInsertion);
  }

  ensureToolbar(attach = true): Promise<void> {
    if (this.formatting && this.tables && this.images && this.insertion) return Promise.resolve();
    return this.preloadToolbar().then(mods => { if (attach) this.attachToolbar(mods); });
  }

  ensureOverlays(): Promise<EditorOverlays> {
    if (this.overlays) return Promise.resolve(this.overlays);
    this.overlaysLoading ??= import('./editor-overlays.js').then(({ EditorOverlays }) =>
      this.overlays ??= this.makeOverlays(EditorOverlays)).finally(() => { this.overlaysLoading = null; });
    return this.overlaysLoading;
  }

  ensurePanels(): Promise<EditorDocumentPanels> {
    if (this.panels) return Promise.resolve(this.panels);
    if (cachedPanelsCtor) return Promise.resolve(this.panels = new cachedPanelsCtor(this.tools));
    this.panelsLoading ??= import('./editor-document-panels.js').then(({ EditorDocumentPanels }) => {
      cachedPanelsCtor = EditorDocumentPanels;
      return this.panels ??= new EditorDocumentPanels(this.tools);
    }).finally(() => { this.panelsLoading = null; });
    return this.panelsLoading;
  }

  ensureSearch(): Promise<EditorSearch> {
    if (this.search) return Promise.resolve(this.search);
    if (cachedSearchCtor) return Promise.resolve(this.search = this.makeSearch(cachedSearchCtor));
    this.searchLoading ??= import('./editor-search.js').then(({ EditorSearch }) => {
      cachedSearchCtor = EditorSearch;
      return this.search ??= this.makeSearch(EditorSearch);
    }).finally(() => { this.searchLoading = null; });
    return this.searchLoading;
  }

  ensureCommands(): Promise<EditorCommands> {
    if (this.commands) return Promise.resolve(this.commands);
    if (cachedCommandsCtor) return Promise.resolve(this.commands = this.makeCommands(cachedCommandsCtor));
    this.commandsLoading ??= import('./editor-commands.js').then(({ EditorCommands }) => {
      cachedCommandsCtor = EditorCommands;
      return this.commands ??= this.makeCommands(EditorCommands);
    }).finally(() => { this.commandsLoading = null; });
    return this.commandsLoading;
  }

  private hasActiveOverlayContent(): boolean {
    const doc = this.tools.doc;
    return doc.snapshot?.status === 'ready' &&
      (Boolean(doc.snapshot.image) || internalDocxCharts(doc.session).length > 0);
  }

  /** Only decorates the document, so a chunk that fails to load is asked for again by the next change or scroll. */
  private loadOverlays(): void {
    void this.ensureOverlays().then(overlays => { overlays.scheduleImageFrame(); }, () => {});
  }

  scheduleOverlays(): void {
    if (this.overlays) { this.overlays.scheduleImageFrame(); return; }
    if (this.hasActiveOverlayContent()) {
      this.loadOverlays();
    }
  }

  onScroll(): void {
    if (this.overlays) { this.overlays.onScroll(); return; }
    if (this.hasActiveOverlayContent()) {
      this.loadOverlays();
    }
  }

  clearDrafts(): void {
    this.pendingPanelGen++;
    this.pendingReviewPointer = false;
    this.pendingCommandsGen++;
    this.pendingSearchGen++;
    this.pendingCommandsIntent?.lease?.release();
    this.pendingCommandsIntent = null;
    this.pendingPanelIntent?.lease?.release();
    this.pendingPanelIntent = null;
    this.images?.resetImageReplacement();
    this.commands?.reset();
    this.panels?.reset();
    this.insertion?.resetImageInsertion();
    this.images?.clearDialog();
    this.tables?.reset();
    this.formatting?.reset();
    this.search?.reset();
  }

  releaseIdleIntents(): void {
    this.tables?.releaseIdleIntents();
    this.images?.releaseIdleIntents();
    this.insertion?.releaseIdleIntent();
  }

  syncStaleIntents(owner: DocxSession, next: Readonly<DocxSnapshot>): void {
    this.tables?.releaseStaleIntents(owner);
    this.images?.releaseStaleIntent(owner);
    this.insertion?.releaseStaleIntent(owner);
    this.images?.syncReplacement(owner, next);
  }

  openCommands(): void {
    // Pointerdown asks for the palette before click does; the first request holds the selection that it was made with.
    if (this.pendingCommandsIntent) return;
    if (this.commands) { this.commands.openCommands(); return; }
    const doc = this.tools.doc;
    const snapshot = doc.snapshot;
    if (!this.host.isConnected() || snapshot?.composing || snapshot?.activity || this.host.isOpenInProgress()) return;
    doc.releaseToolbarSelection();
    const owner = doc.session, sequence = doc.sourceReadSequence, retained = owner?.retainSelection();
    if (!doc.commandOwnerCurrent(owner, sequence)) { if (retained?.ok) retained.value.release(); return; }
    const state = owner?.snapshot();
    const intent: CommandIntent = { session: owner, revision: state?.revision ?? null,
      selectionVersion: state?.selection.version ?? 0, lease: retained?.ok ? retained.value : null };
    this.pendingCommandsIntent = intent;
    const generation = ++this.pendingCommandsGen;
    void Promise.all([this.ensureCommands(), loadDocumentControls('command-palette')]).then(([commands, loaded]) => {
      if (this.pendingCommandsIntent === intent) this.pendingCommandsIntent = null;
      if (!loaded.every(Boolean) && generation === this.pendingCommandsGen) this.reportMissing();
      if (!loaded.every(Boolean) || generation !== this.pendingCommandsGen || !doc.commandOwnerCurrent(owner, sequence)) {
        intent.lease?.release(); return;
      }
      commands.openCommands(intent);
    }, () => {
      if (this.pendingCommandsIntent === intent) this.pendingCommandsIntent = null;
      if (generation === this.pendingCommandsGen) this.reportMissing();
      intent.lease?.release();
    });
  }

  /** Escape while the palette or its code still loads: it must not open afterwards. */
  cancelCommandsOpening(): boolean {
    if (!this.pendingCommandsIntent) return this.commands?.cancelOpening() ?? false;
    this.pendingCommandsGen++;
    this.pendingCommandsIntent.lease?.release();
    this.pendingCommandsIntent = null;
    return true;
  }

  showFind(): void {
    if (this.search) { this.search.showFind(); return; }
    if (!this.tools.canNavigate()) return;
    const doc = this.tools.doc;
    const owner = doc.session, sequence = doc.sourceReadSequence, generation = ++this.pendingSearchGen;
    void Promise.all([this.ensureSearch(), loadDocumentControls('input', 'checkbox')]).then(([search, loaded]) => {
      if (generation !== this.pendingSearchGen || !doc.commandOwnerCurrent(owner, sequence)) return;
      if (loaded.every(Boolean)) search.showFind();
      else this.reportMissing();
    }, () => { if (generation === this.pendingSearchGen) this.reportMissing(); });
  }

  showDocumentPanel(panel: DocxDocumentPanelKind, original?: CommandIntent): void {
    if (!this.panels && cachedPanelsCtor && panel !== 'review' &&
        this.ensurePanels === EditorControllers.prototype.ensurePanels) {
      this.panels = new cachedPanelsCtor(this.tools);
    }
    if (this.panels) { this.panels.showDocumentPanel(panel, original); return; }
    if (!this.tools.canNavigate()) { original?.lease?.release(); return; }
    const doc = this.tools.doc;
    const owner = doc.session, sequence = doc.sourceReadSequence;
    let intent = original;
    if (panel === 'review' && !intent) {
      doc.releaseToolbarSelection();
      const retained = owner?.retainSelection();
      if (!doc.commandOwnerCurrent(owner, sequence)) { if (retained?.ok) retained.value.release(); return; }
      const snapshot = owner?.snapshot();
      intent = { session: owner, revision: snapshot?.revision ?? null,
        selectionVersion: snapshot?.selection.version ?? 0, lease: retained?.ok ? retained.value : null };
    } else if (panel !== 'review') { this.pendingReviewPointer = false; intent?.lease?.release(); intent = undefined; }
    this.pendingPanelIntent?.lease?.release();
    this.pendingPanelIntent = intent ?? null;
    const generation = ++this.pendingPanelGen;
    const focus = this.tools.beginFocusReturn('cancelDocumentPanelFocus');
    const controls = panel === 'review' ? loadDocumentControls('input', 'textarea') : Promise.resolve([]);
    void Promise.all([this.ensurePanels(), controls]).then(([panels, loaded]) => {
      if (this.pendingPanelIntent === intent) this.pendingPanelIntent = null;
      if (!loaded.every(Boolean) || generation !== this.pendingPanelGen || !doc.commandOwnerCurrent(owner, sequence)) {
        focus.cancel();
        // The press that asked for a panel that did not open must not count for a later one.
        if (!loaded.every(Boolean) && generation === this.pendingPanelGen) {
          this.pendingReviewPointer = false;
          this.reportMissing();
        }
        intent?.lease?.release(); return;
      }
      if (this.pendingReviewPointer && panel === 'review') {
        panels.reviewOpenedByPointer = true;
        this.pendingReviewPointer = false;
      }
      panels.showDocumentPanel(panel, intent, focus);
    }, () => {
      focus.cancel();
      if (this.pendingPanelIntent === intent) this.pendingPanelIntent = null;
      if (generation === this.pendingPanelGen) {
        this.pendingReviewPointer = false;
        this.reportMissing();
      }
      intent?.lease?.release();
    });
  }

  onPanelPointerDown(panel: DocxDocumentPanelKind): void {
    if (this.panels) {
      // A press released elsewhere sends no click, so each press states its own outcome.
      this.panels.reviewOpenedByPointer = this.panels.documentPanel !== panel;
      if (this.panels.reviewOpenedByPointer) this.panels.showDocumentPanel(panel);
      return;
    }
    this.pendingReviewPointer = true;
    this.showDocumentPanel(panel);
  }

  onTogglePanel(panel: DocxDocumentPanelKind): void {
    if (this.panels) { this.panels.toggleDocumentPanel(panel); return; }
    if (panel === 'review' && this.pendingReviewPointer) { this.pendingReviewPointer = false; return; }
    this.showDocumentPanel(panel);
  }
}
