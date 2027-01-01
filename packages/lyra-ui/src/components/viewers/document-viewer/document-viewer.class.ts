import { tag } from '../../../internal/prefix.js';
import { isDefinedForRoot, ownRegistry } from '../../../internal/definition-registry.js';
import { collectionSupport, snapshotPublicCollection } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { LazyPreloadGate, preloadLazyChildren } from '../../../internal/preload-lazy-children.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { documentRendererRegistrySource } from '../../../internal/document-renderer-registry-ownership.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { captureFocusReturnOpener } from '../../../internal/deferred-focus-return.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { getLocalSourceBlob, localFileName } from '../../../internal/viewer-source-controller.js';
import { DocumentObjectUrl } from '../../../internal/document-object-url.js';
import { safeDownloadHref, trimUrl } from '../../../internal/safe-url.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { markupLinkHref } from '../../../internal/markup-links.js';
import { externalDocumentHref, type LyraViewerLinks } from '../../../internal/viewer-links.js';
import type { DialogCloseReason, LyraDialogCloseDetail } from '../../overlays/dialog/dialog.class.js';
import {
  adaptDocumentRenderer,
  createDocumentRendererRegistry,
  findDocumentRenderer,
  loadDocumentRenderer,
  snapshotLyraDocumentRendererPayload,
  type LyraDocumentFile,
  type LyraDocumentRendererDefinition,
  type DocumentRendererRegistry,
  type LyraDocumentRendererPayload,
  type LyraDocumentRendererPayloadInput,
  type LyraResolvedDocumentRendererDefinition,
} from './registry.js';
import type {
  AnchorResultDetail,
  AnchorTargetCapabilities,
  LyraAnchor,
  LyraHighlight,
} from '../../../internal/document-anchors.js';
import type { LyraDocumentPreview } from '../document-preview/document-preview.class.js';
import type { LyraSearchChangeDetail, LyraTextViewerTarget } from '../../../internal/text-viewer-target.js';
import type { LyraAnchorTargetEventMap } from '../../../internal/anchor-target.js';
import type { LyraEbookViewerEventMap } from '../ebook-viewer/ebook-viewer.class.js';
import type { LyraModelViewerEventMap } from '../model-viewer/model-viewer.class.js';
import type { LyraAvPlayerEventMap } from '../../media/av-player/av-player.class.js';
import type {
  LyraPdfViewerEventMap,
  LyraPdfViewerFit,
  LyraPdfViewerToolbar,
} from '../pdf-viewer/pdf-viewer.class.js';
import type { LyraPptxViewerEventMap } from '../pptx-viewer/pptx-viewer.class.js';
import type { LyraNotebookViewerEventMap } from '../notebook-viewer/notebook-viewer.class.js';
import { styles } from './document-viewer.styles.js';
import { optionalLiteralSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { ViewerAnnouncementController } from '../viewer-announcements.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import { viewerErrorStyles } from '../viewer-frame.js';
import { EMPTY_HIGHLIGHTS, snapshotLyraHighlights } from '../../../internal/highlight-collection.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_download, LYRA_DEFAULT_scrollerLabel } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewGenericError, LYRA_DEFAULT_documentViewerLabel, LYRA_DEFAULT_loadingDocument } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraDocumentRendererPayload, LyraDocumentRendererPayloadInput } from './registry.js';
export type { LyraViewerLinks } from '../../../internal/viewer-links.js';

const PDF_FIT_CONVERTER = optionalLiteralSetConverter<LyraPdfViewerFit>(['none', 'width', 'page']);
const PDF_TOOLBAR_CONVERTER = optionalLiteralSetConverter<LyraPdfViewerToolbar>(['standard', 'compact']);

export type DocumentViewerCloseReason = DialogCloseReason;

/** The accepted dismissal reason. */
export interface LyraDocumentViewerCloseDetail {
  reason: DocumentViewerCloseReason;
}

export interface LyraDocumentViewerEventMap {
  'lr-close': CustomEvent<LyraDocumentViewerCloseDetail>;
  'lr-download': CustomEvent<{ src: string; filename: string }>;
  'lr-link-activate': CustomEvent<{ href: string }>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  // Composed through from the open renderer.
  'lr-load': CustomEvent<
    | LyraPdfViewerEventMap['lr-load']['detail']
    | LyraPptxViewerEventMap['lr-load']['detail']
    | LyraNotebookViewerEventMap['lr-load']['detail']
    | LyraModelViewerEventMap['lr-load']['detail']
    | LyraAvPlayerEventMap['lr-load']['detail']
    | null
  >;
  'lr-text-select': LyraAnchorTargetEventMap['lr-text-select'];
  'lr-highlight-activate': LyraAnchorTargetEventMap['lr-highlight-activate'];
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-page-change': LyraPdfViewerEventMap['lr-page-change'];
  'lr-zoom-change': LyraPdfViewerEventMap['lr-zoom-change'];
  'lr-page-viewer-state-change': LyraPdfViewerEventMap['lr-page-viewer-state-change'];
  'lr-slide-change': LyraPptxViewerEventMap['lr-slide-change'];
  'lr-location-change': LyraEbookViewerEventMap['lr-location-change'];
  'lr-viewer-diagnostic': LyraPptxViewerEventMap['lr-viewer-diagnostic'];
}

/**
 * An embedded viewer for documents with inline or modal presentation and pluggable MIME-type renderers.
 * A registered renderer receives the current file; files without a matching
 * renderer use `<lr-document-preview>` as a safe built-in fallback. Each instance snapshots the
 * registered built-ins at construction; an explicit readonly `registry` provides deterministic
 * overrides, and MIME dispatch ignores casing and parameters. An opt-in immutable `payload`
 * becomes authoritative for the file when set; scalar file properties remain the compatible
 * default when it is unset.
 * A host `aria-label` names the dialog or inline region by attribute presence, including an
 * explicitly empty value. Otherwise the file name or localized viewer label names the surface.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * The `search*()` methods drive the open renderer's search when it declares `capabilities.search`.
 *
 * @customElement lr-document-viewer
 * @event lr-close - Fired when the viewer's shell dialog dismisses the viewer. The detail is `{ reason: DocumentViewerCloseReason }`. A registered renderer's own descendant dialog keeps its independent
 *   `lr-close` path (guarded by `event.target !== event.currentTarget`) and does not close this
 *   viewer. The name itself is not dialog-scoped in this library: if this viewer is also nested
 *   inside a consumer's own `<lr-dialog>`, that dialog observes this event too. See
 *   `<lr-dialog>`'s own `lr-close` docs for the full list of emitters and the guard pattern.
 * @event lr-download - Fired when the viewer's safe download action is
 *   activated. The browser download itself is handled by the native link.
 * @event lr-link-activate - Cancelable. Fired when an external HTTP(S) link is activated inside
 *   the active renderer (composed through from link-aware built-in viewers or intercepted on raw
 *   anchors rendered in `[part="body"]`). `detail: { href: string }`. Cancel to veto opening in
 *   `native` mode.
 * @event lr-anchor-result - Fired once per applied `anchor`. An incapable resolved renderer
 *   produces `{ found: false }`; the `<lr-document-preview>` fallback reports its actual anchor
 *   result. An anchor-capable renderer reports its own jump result through its embedded
 *   `DocumentAnchorTarget` mixin, which composes up through this element unchanged.
 * @event lr-render-error - Fired by the fallback preview or an embedded renderer when fetching,
 *   parsing, sanitizing, or rendering fails. `detail: { error }` composes through this shell
 *   unchanged. The shell also emits it when a renderer fails to load or throws.
 * @event lr-load - From the open renderer: `{ pageCount }` (PDF), `{ slideCount }` (PPTX),
 *   `{ cellCount, language }` (notebook), `{ format }` (model), `{ duration, kind }` (audio/video),
 *   or `null` from renderers whose load carries no payload
 *   (email, calendar, archive).
 * @event lr-text-select - From the open renderer.
 * @event lr-highlight-activate - From the open renderer.
 * @event lr-search-change - From the open renderer.
 * @event lr-page-change - From a PDF renderer.
 * @event lr-zoom-change - From a PDF renderer.
 * @event lr-page-viewer-state-change - From a PDF or PPTX renderer.
 * @event lr-slide-change - From a PPTX renderer.
 * @event lr-location-change - From an EPUB renderer.
 * @event lr-viewer-diagnostic - From the open renderer.
 * @csspart body - Wrapper around the active renderer or fallback preview. It exposes explicit
 *   `aria-busy`; visible loading/error text is ordinary content and transitions announce through
 *   the shared document-level polite/assertive sinks.
 * @csspart spinner - The shared loading treatment inside `body`.
 * @csspart error - The generic error text inside `body`, and the notice that a part of the viewer could not be loaded.
 * @csspart download-link - The native download action shown when `src` is safe, unless `without-download` is set.
 * @cssprop [--lr-document-viewer-max-height=70vh] - Maximum block size of the dialog body before it scrolls internally.
 * @cssprop [--lr-document-viewer-min-height=var(--lr-size-12rem)] - Minimum block size of the
 *   dialog body before it grows to fit content.
 * @cssprop [--lr-document-viewer-width=auto] - Assertive inline size for the nested dialog panel,
 *   forwarded to `<lr-dialog>`'s own `--lr-dialog-width`. Left at `auto` the panel shrink-wraps to
 *   content, capped by the dialog's own `--lr-dialog-max-width` tier -- set this instead of
 *   reaching through to `--lr-dialog-width` directly, which remains an internal implementation
 *   detail of the nested dialog.
 * @cssprop [--lr-document-viewer-download-link-hover-bg=color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Hover background of the download link.
 * @cssprop [--lr-document-viewer-download-link-active-bg=color-mix(in oklab, var(--lr-document-viewer-download-link-hover-bg, var(--lr-color-brand)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of the download link.
 * @status stable
 * @since 4.0.0
 */
export class LyraDocumentViewer extends LyraElement<LyraDocumentViewerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    documentPreviewGenericError: LYRA_DEFAULT_documentPreviewGenericError,
    documentViewerLabel: LYRA_DEFAULT_documentViewerLabel,
    download: LYRA_DEFAULT_download,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    scrollerLabel: LYRA_DEFAULT_scrollerLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'highlights',
    'registry',
  ]);

  static override styles = [LyraElement.styles, styles, viewerLoadingStyles, viewerErrorStyles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    suppressDownload: 'withoutDownload',
  };

  /** Whether the modal dialog is open. Inline content remains visible independently. */
  @property({ type: Boolean, reflect: true }) open = false;

  /** Renders the document in a named region in the page, without opening a dialog. */
  @property({ type: Boolean, reflect: true }) inline = false;

  private get showingDocument(): boolean {
    return this.inline || this.open;
  }

  /** Display name passed to the renderer and shown as the dialog's visible heading (the localized
   *  viewer label when blank). A host `aria-label` independently overrides the nested dialog's
   *  accessible name by attribute presence. */
  @property({ converter: declaredDefaultConverter('') }) name = '';

  /** MIME type used for renderer dispatch. */
  @property({ attribute: 'mime-type', converter: declaredDefaultConverter('') }) mimeType = '';

  /** Source URL passed to the renderer or fallback preview. */
  @property({ converter: declaredDefaultConverter('') }) src = '';

  /** Application-provided PDF.js worker URL. Also applies when a renderer payload is supplied. */
  @property({ attribute: 'worker-src', converter: declaredDefaultConverter('') }) workerSrc = '';

  /** Page fitting mode forwarded to fit-capable renderers such as `<lr-pdf-viewer>` (`'none'`,
   *  `'width'`, or `'page'`). When set, takes precedence over `payload.file.fit`; when unset,
   *  `payload.file.fit` or the renderer's own default applies. Unsupported values normalize to
   *  unset. */
  @property({ reflect: true, converter: PDF_FIT_CONVERTER })
  fit?: LyraPdfViewerFit;

  /** Toolbar layout forwarded to `<lr-pdf-viewer>` (`'standard'` or `'compact'`). When set, takes
   *  precedence over `payload.file.toolbar`; when unset, `payload.file.toolbar` or the renderer's
   *  own default applies. Unsupported values normalize to unset. */
  @property({ reflect: true, converter: PDF_TOOLBAR_CONVERTER })
  toolbar?: LyraPdfViewerToolbar;

  /** Fills a definite-height container when inline and forwards fill layout to fill-capable
   *  renderers such as `<lr-pdf-viewer>`. When `true`, takes precedence over `payload.file.fill`;
   *  when `false` (the default), `payload.file.fill` applies if set. */
  @property({ type: Boolean, reflect: true }) fill = false;

  private localData: Blob | null = null;
  /** The caller's last assigned value, so re-binding the same Blob or buffer skips the re-copy. */
  private dataSource: Blob | ArrayBuffer | null = null;
  private dataFilename = '';
  private readonly objectUrl = new DocumentObjectUrl();

  /** Local Blob, File or ArrayBuffer, limited to 25 MiB. Assignment snapshots the bytes.
   * Local data takes precedence over src. Clear it to resume URL loading. */
  @property({ attribute: false })
  get data(): Blob | ArrayBuffer | null { return this.localData; }
  set data(value: Blob | ArrayBuffer | null) {
    if (value === this.localData || (value != null && value === this.dataSource)) return;
    const previous = this.localData;
    this.localData = value == null ? null : getLocalSourceBlob(value);
    this.dataSource = value;
    this.dataFilename = localFileName(value);
    this.requestUpdate('data', previous);
  }

  private _payload?: LyraDocumentRendererPayload;
  private payloadSource?: LyraDocumentRendererPayloadInput;

  /**
   * Optional renderer-specific file payload. Assignment clones, bounds, and freezes the complete
   * snapshot immediately. While set, `payload.file` is authoritative for dispatch, heading,
   * renderer/fallback input, and download; `name`, `mimeType`, `src`, `data`, `anchor`, `highlights`, and
   * `alt` resume their legacy authority when this is reset to `undefined`. Re-assigning the same
   * object is a no-op.
   */
  @property({ attribute: false })
  get payload(): LyraDocumentRendererPayload | undefined {
    return this._payload;
  }
  set payload(value: LyraDocumentRendererPayload | LyraDocumentRendererPayloadInput | undefined) {
    if (value === this.payloadSource || value === this._payload) return;
    const old = this._payload;
    this._payload = value === undefined
      ? undefined
      : snapshotLyraDocumentRendererPayload(value);
    this.payloadSource = value;
    this.requestUpdate('payload', old);
  }

  // oxlint-disable-next-line no-unused-private-class-members -- read by the registry accessor installed in the static block.
  private registrySource?: DocumentRendererRegistry;
  // oxlint-disable-next-line no-unused-private-class-members -- read by the registry accessor installed in the static block.
  private _registry?: DocumentRendererRegistry;

  /** Optional per-instance immutable/read-only registry override. Native maps and definition
   * records are synchronously cloned and frozen while callback identities are retained; later
   * source-map mutation is not observed. Factory-created immutable registries use the same bounded
   * snapshot boundary. When unset, this instance owns a snapshot of the built-ins
   * that existed when it was constructed; later registrations cannot mutate it. A consumer matcher
   * or renderer that throws is contained as the localized error state, and a pending anchor
   * completes once with `{ found: false }`. */
  @property({ attribute: false, noAccessor: true }) registry?: DocumentRendererRegistry;

  static {
    Object.defineProperty(this.prototype, 'registry', {
      configurable: true,
      enumerable: true,
      get(this: LyraDocumentViewer): DocumentRendererRegistry | undefined { return this._registry; },
      set(this: LyraDocumentViewer, value: DocumentRendererRegistry | undefined) {
        if (value === this.registrySource || value === this._registry) return;
        const old = this._registry;
        this._registry = snapshotPublicCollection(
          documentRendererRegistrySource(value),
          this.ownerDocument?.defaultView,
        ) as DocumentRendererRegistry | undefined;
        this.registrySource = value;
        this.requestUpdate('registry', old);
      },
    });
  }

  /** Declarative scroll-to-anchor target, forwarded to the resolved renderer. A string is a
   *  highlight id in `highlights`. An identical re-assignment does not re-scroll; `scrollToAnchor()`
   *  repeats a jump. */
  @property({ attribute: false }) anchor: LyraAnchor | string | null = null;

  private _highlights: readonly LyraHighlight[] = snapshotLyraHighlights([]);
  private highlightsSource?: readonly LyraHighlight[];
  /** Highlights forwarded to the resolved renderer. IDs are trimmed, nonempty, and first-wins.
   *  Re-assigning the same array is a no-op. */
  @property({ attribute: false })
  get highlights(): readonly LyraHighlight[] { return this._highlights; }
  set highlights(value: readonly LyraHighlight[]) {
    if (value === this.highlightsSource || value === this._highlights) return;
    const previous = this._highlights;
    this._highlights = snapshotLyraHighlights(value);
    this.highlightsSource = value;
    this.requestUpdate('highlights', previous);
  }

  /** Highlight id marked active in the built-in fallback preview. */
  @property({ attribute: 'active-highlight-id' }) activeHighlightId: string | null = null;

  /** Media alt text forwarded to the resolved renderer, for image-like renderers. Unset lets the
   *  renderer derive a fallback name; an explicit empty string marks decorative media. */
  @property({ converter: optionalStringConverter }) alt?: string;

  /** Leaves out the viewer's download action. This hides a control and protects nothing: a reader
   *  who sees a document has already received it. */
  @property({ type: Boolean, attribute: 'without-download', reflect: true }) withoutDownload = false;

  /**
   * Leaves out the viewer's download action.
   * @deprecated Use `without-download` (`withoutDownload`) instead.
   */
  @property({ type: Boolean, attribute: 'suppress-download' }) suppressDownload = false;

  /** External link policy forwarded to link-capable renderers and applied to raw anchors rendered
   *  inside `[part="body"]` (`'event'`, `'off'`, or `'native'`). When unset, each built-in viewer
   *  uses its own default policy and raw anchors default to `'event'`. */
  @property({ converter: { fromAttribute: (value) => (value ?? undefined) as LyraViewerLinks | undefined } })
  links?: LyraViewerLinks;

  @state()
  private renderState:
    | { kind: 'fallback' }
    | { kind: 'loading' }
    | { kind: 'rendered'; template: unknown }
    | { kind: 'error' } = { kind: 'fallback' };
  @state() private previewPreloading = false;
  private readonly previewPreload = new LazyPreloadGate(this);

  private generation = 0;
  private activatingLink = false;
  private syncedStringsTarget?: Element;
  private syncedLinksTarget?: Element;
  private readonly syncedLinksOriginal = new WeakMap<Element, LyraViewerLinks | undefined>();
  private syncedPdfLayoutTarget?: Element;
  private syncedPdfFit?: LyraPdfViewerFit;
  private syncedPdfToolbar?: LyraPdfViewerToolbar;
  private syncedPdfFill?: boolean;
  private readonly awaitedUpgradeElements = new WeakSet<Element>();
  /** Capabilities of the renderer showing the current file (loaded, else lazily declared). */
  private rendererCapabilities: AnchorTargetCapabilities | undefined;
  private readonly builtInRegistry = createDocumentRendererRegistry();
  private resolvedLazy?: {
    def: LyraDocumentRendererDefinition;
    resolved: LyraResolvedDocumentRendererDefinition;
  };
  @query(tag('document-preview')) private fallbackPreviewEl?: LyraDocumentPreview;
  private readonly announcements = new ViewerAnnouncementController(this);
  private readonly lazyParts = new LazyPartFailures(this, () => this.announcements, () => this.localize('agentQuestionFormLoadFailed'));

  /** The latest `resolve()`, so an imperative jump can wait out a lazy renderer load. */
  private resolution: Promise<void> = Promise.resolve();

  private readonly detached = new DeferredTeardown(() => this.releaseDetached());
  private readonly scrollRegions = trackScrollRegions(this, () => {
    const el = this.renderRoot.querySelector<HTMLElement>('[part="body"]');
    return [el && this.showingDocument ? { el, name: this.localize('scrollerLabel') } : null];
  });

  override connectedCallback(): void {
    super.connectedCallback();
    this.announcements.connect();
    const moved = this.detached.cancel();
    // A moved viewer keeps a finished render; any in-flight work was invalidated on detach.
    if (this.hasUpdated && this.showingDocument && !(moved && this.renderState.kind !== 'loading')) this.startResolve();
  }

  private cancelPreviewPreload(): void {
    this.previewPreload.cancel();
    this.previewPreloading = false;
  }

  override disconnectedCallback(): void {
    this.searchGeneration++;
    this.anchorGeneration++;
    this.generation++;
    this.cancelPreviewPreload();
    this.announcements.disconnect();
    super.disconnectedCallback();
    this.detached.schedule();
  }

  /** Runs a microtask after disconnect unless a same-task DOM move re-inserted the viewer. */
  private releaseDetached(): void {
    this.objectUrl.clear();
    this.renderState = { kind: 'fallback' };
  }

  /** Opener captured on the viewer's own open tick so the inner dialog never loses focus return
   *  if the opener blurs or disconnects before the shell dialog runs its own update. */
  private dialogOpener: HTMLElement | null = null;

  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: Parameters<LyraElement['requestUpdate']>[2]): void {
    if (name === 'open' && this.open && !oldValue && !this.inline && this.isConnected) {
      // Reopened by a listener of its own close, the viewer holds the focus and keeps its opener.
      this.dialogOpener = captureFocusReturnOpener(this) ?? this.dialogOpener;
    }
    super.requestUpdate(name, oldValue, options);
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.dialogOpener = null;
    this.cancelPreviewPreload();
    this.detached.flush();
    this.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.inline && this.open && (changed.has('open') || changed.has('inline')) && !this.dialogOpener && this.isConnected) {
      this.dialogOpener = captureFocusReturnOpener(this);
    }
    // Closed again before the dialog could show: no dialog event will clear the opener.
    const neverShown = changed.has('open') && !changed.get('open') && !this.open;
    if (neverShown || (this.inline && changed.has('inline'))) {
      this.dialogOpener = null;
    }
    if (!this.showingDocument || !(this.payload ? this.payload.file.data : this.localData)) this.objectUrl.clear();
    if (!this.showingDocument) {
      this.cancelPreviewPreload();
      if (changed.has('open') || changed.has('inline')) {
        this.generation++;
        this.renderState = { kind: 'fallback' };
      }
      return;
    }
    if (this.inline) this.cancelPreviewPreload();
    const legacyFileChanged = this.payload === undefined && (
      changed.has('name') ||
      changed.has('mimeType') ||
      changed.has('data') ||
      (this.localData === null && changed.has('src')) ||
      changed.has('anchor') ||
      changed.has('highlights') ||
      changed.has('alt')
    );
    if (
      !this.hasUpdated ||
      changed.has('inline') ||
      (!this.inline && changed.has('open')) ||
      changed.has('payload') ||
      changed.has('registry') ||
      changed.has('workerSrc') ||
      changed.has('fit') ||
      changed.has('toolbar') ||
      changed.has('fill') ||
      legacyFileChanged
    ) {
      this.startResolve();
    }
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // A closed viewer loads its shell ahead; only one that is in use reports a failure.
    if (this.open || this.inline) void this.lazyParts.children('document-viewer');
    else ensureLazyChildren(this, 'document-viewer');
    this.syncRenderedElementProps();
    this.announcements.transition(
      'renderer',
      this.renderState.kind,
      this.renderState.kind === 'error'
        ? this.localize('documentPreviewGenericError')
        : this.localize('loadingDocument'),
    );
  }

  /** Synchronizes `.strings`, `.links`, and PDF layout options onto the active registered renderer
   *  element, including dynamic updates after initial render and deferred upgrades of lazy custom
   *  elements. */
  private syncRenderedElementProps(): void {
    const element = this.renderedElement() as
      | (Element & {
          strings?: LyraLocaleStrings;
          links?: LyraViewerLinks;
          fit?: LyraPdfViewerFit;
          toolbar?: LyraPdfViewerToolbar;
          fill?: boolean;
        })
      | undefined;
    if (!element) {
      this.syncedStringsTarget = undefined;
      this.syncedLinksTarget = undefined;
      this.syncedPdfLayoutTarget = undefined;
      this.syncedPdfFit = undefined;
      this.syncedPdfToolbar = undefined;
      this.syncedPdfFill = undefined;
      return;
    }
    const supportsStrings = element instanceof LyraElement || 'strings' in element;
    if (supportsStrings && (this.strings !== undefined || this.syncedStringsTarget === element)) {
      element.strings = this.strings;
      this.syncedStringsTarget = element;
    }
    const supportsLinks = 'links' in element;
    if (supportsLinks && (this.links !== undefined || this.syncedLinksTarget === element)) {
      if (this.links !== undefined) {
        if (!this.syncedLinksOriginal.has(element)) this.syncedLinksOriginal.set(element, element.links);
        element.links = this.links;
        this.syncedLinksTarget = element;
      } else {
        // Also a renderer that started without a mode gets that back.
        (element as { links: LyraViewerLinks | undefined }).links = this.syncedLinksOriginal.get(element);
        this.syncedLinksOriginal.delete(element);
        this.syncedLinksTarget = undefined;
      }
    }
    const supportsPdfLayout = element.localName === tag('pdf-viewer') && 'fit' in element;
    if (supportsPdfLayout) {
      const file = this.currentFile();
      if (this.syncedPdfLayoutTarget !== element) {
        if (file.fit !== undefined) element.fit = file.fit;
        if (file.toolbar !== undefined) element.toolbar = file.toolbar;
        if (file.fill !== undefined) element.fill = file.fill;
        this.syncedPdfLayoutTarget = element;
        this.syncedPdfFit = file.fit;
        this.syncedPdfToolbar = file.toolbar;
        this.syncedPdfFill = file.fill;
      } else {
        if (file.fit !== this.syncedPdfFit) {
          element.fit = file.fit ?? 'none';
          this.syncedPdfFit = file.fit;
        }
        if (file.toolbar !== this.syncedPdfToolbar) {
          element.toolbar = file.toolbar ?? 'standard';
          this.syncedPdfToolbar = file.toolbar;
        }
        if (file.fill !== this.syncedPdfFill) {
          element.fill = Boolean(file.fill);
          this.syncedPdfFill = file.fill;
        }
      }
    } else {
      this.syncedPdfLayoutTarget = undefined;
      this.syncedPdfFit = undefined;
      this.syncedPdfToolbar = undefined;
      this.syncedPdfFill = undefined;
    }
    if (!supportsStrings && !supportsLinks && !supportsPdfLayout && element.localName.includes('-')) {
      const registry = ownRegistry(element);
      if (
        registry
        && typeof registry.get === 'function'
        && typeof registry.whenDefined === 'function'
        && !registry.get(element.localName)
        && !this.awaitedUpgradeElements.has(element)
      ) {
        this.awaitedUpgradeElements.add(element);
        void registry.whenDefined(element.localName).then(() => {
          if (this.isConnected && this.renderedElement() === element) {
            this.syncRenderedElementProps();
          }
        }, () => undefined);
      }
    }
  }

  private currentFile(): LyraDocumentFile {
    const file = this.payload?.file ?? {
      name: this.name || this.dataFilename,
      mimeType: this.mimeType,
      src: this.src,
      ...(this.localData ? { data: this.localData } : {}),
      anchor: this.anchor ?? undefined,
      highlights: this.highlights,
      alt: this.alt,
    };
    const workerSrc = this.workerSrc || this.payload?.file.workerSrc;
    const fit = this.fit ?? this.payload?.file.fit;
    const toolbar = this.toolbar ?? this.payload?.file.toolbar;
    const fill = this.fill ? true : this.payload?.file.fill;
    return {
      ...file,
      ...(workerSrc ? { workerSrc } : {}),
      ...(fit !== undefined ? { fit } : {}),
      ...(toolbar !== undefined ? { toolbar } : {}),
      ...(fill !== undefined ? { fill } : {}),
      ...(file.data ? {
        mimeType: file.mimeType || file.data.type,
        src: this.showingDocument && this.isConnected
          ? this.objectUrl.get(this.ownerDocument.defaultView, file.data)
          : '',
      } : {}),
    };
  }

  private startResolve(): void {
    this.resolution = this.resolve();
  }

  private async resolve(): Promise<void> {
    if (!this.isConnected || !this.showingDocument) return;
    const generation = ++this.generation;
    this.rendererCapabilities = undefined;
    const file = this.currentFile();
    const registry = this.registry ?? this.builtInRegistry;
    let def: LyraDocumentRendererDefinition | undefined;
    try {
      def = findDocumentRenderer(file, registry);
    } catch (error) {
      this.failResolution(file, generation, error);
      return;
    }

    if (!def) {
      this.resolvedLazy = undefined;
      if (!this.inline && this.previewPreload.run(
        preloadLazyChildren(this, 'document-viewer', ['document-preview']),
        async () => {
          if (generation !== this.generation || !this.isConnected || !this.showingDocument) return;
          this.previewPreloading = false;
          this.renderState = { kind: 'fallback' };
          this.finishAnchorResult(undefined, file, generation, true);
          await super.getUpdateComplete();
        },
      )) {
        this.previewPreloading = true;
        await this.previewPreload.pending;
        return;
      }
      this.cancelPreviewPreload();
      this.renderState = { kind: 'fallback' };
      this.finishAnchorResult(undefined, file, generation, true);
      return;
    }
    this.cancelPreviewPreload();

    if (this.resolvedLazy?.def === def) {
      this.finishRender(def, this.renderWith(this.resolvedLazy.resolved, file), file, generation);
      return;
    }

    if (!def.load) {
      this.resolvedLazy = { def, resolved: def };
      this.finishRender(def, this.renderWith(def, file), file, generation);
      return;
    }

    this.renderState = { kind: 'loading' };
    let resolved: LyraResolvedDocumentRendererDefinition;
    try {
      resolved = await loadDocumentRenderer(def);
    } catch (error) {
      if (generation === this.generation && this.isConnected && this.showingDocument) {
        const fallback = file.anchor != null;
        this.renderState = { kind: fallback ? 'fallback' : 'error' };
        this.emit('lr-render-error', { error });
        this.finishAnchorResult(undefined, file, generation, fallback);
      }
      return;
    }
    if (generation !== this.generation || !this.isConnected || !this.showingDocument) return;
    this.resolvedLazy = { def, resolved };
    this.finishRender(def, this.renderWith(resolved, file), file, generation);
  }

  private finishRender(
    def: LyraDocumentRendererDefinition,
    rendered: { capabilities: AnchorTargetCapabilities | undefined } | { error: unknown },
    file: LyraDocumentFile,
    generation: number,
  ): void {
    if ('error' in rendered) {
      this.failResolution(file, generation, rendered.error);
      return;
    }
    // A lazy registration's declared capabilities stand unless the loaded definition has its own.
    const capabilities = rendered.capabilities ?? def.capabilities;
    this.rendererCapabilities = capabilities;
    this.finishAnchorResult(capabilities, file, generation);
  }

  /** Consumer registries are extension points, so a throwing matcher/renderer must fail like a
   * rejected lazy loader instead of escaping `resolve()` as an unhandled rejection. */
  private failResolution(file: LyraDocumentFile, generation: number, error: unknown): void {
    if (generation !== this.generation || !this.isConnected || !this.showingDocument) return;
    this.renderState = { kind: 'error' };
    this.emit('lr-render-error', { error });
    if (file.anchor == null) return;
    this.scheduleAfterUpdate(() => {
      if (generation !== this.generation || !this.isConnected || !this.showingDocument) return;
      this.emit('lr-anchor-result', { found: false });
    });
  }

  /** Delegates to the fallback preview and emits its actual anchor result when there is no resolved
   *  renderer. Otherwise the shell emits `lr-anchor-result { found: false }` when the renderer
   *  cannot honor `file.anchor`'s kind (or, for a highlight-id anchor, declares no anchor
   *  capability at all). A capable embedded viewer's own `DocumentAnchorTarget` mixin emits after
   *  its scroll attempt and that composed event surfaces through this element unchanged, so the
   *  shell must not also emit in that case. */
  private finishAnchorResult(
    capabilities: AnchorTargetCapabilities | undefined,
    file: LyraDocumentFile,
    generation: number,
    fallback = false,
  ): void {
    if (file.anchor == null) return;
    if (generation !== this.generation || !this.isConnected || !this.showingDocument) return;
    if (fallback) {
      this.scheduleAfterUpdate(() => {
        void (async () => {
          // The fallback preview may still be registering lazily: its update completes only once
          // the deferred child has upgraded (or failed to).
          await this.updateComplete;
          if (generation !== this.generation || !this.isConnected || !this.showingDocument) return;
          const found = await this.previewScrollToAnchor(file.anchor!);
          if (generation !== this.generation || !this.isConnected || !this.showingDocument) return;
          this.emit('lr-anchor-result', { found });
        })();
      });
      return;
    }
    if (this.isAnchorCapable(capabilities, file.anchor)) return;
    this.scheduleAfterUpdate(() => {
      if (generation !== this.generation || !this.isConnected || !this.showingDocument) return;
      this.emit('lr-anchor-result', { found: false });
    });
  }

  private isAnchorCapable(
    capabilities: AnchorTargetCapabilities | undefined,
    anchor: LyraAnchor | string,
  ): boolean {
    const anchors = capabilities?.anchors;
    if (!anchors || anchors.length === 0) return false;
    if (typeof anchor === 'string') return true; // highlight id -- any declared anchor kind implies highlight support
    // Anchors are caller-owned identities: read the discriminator as own data, never via a getter.
    const kind = readOwnDataValue(anchor, 'kind');
    return typeof kind === 'string' && (anchors as readonly string[]).includes(kind);
  }

  /** Jumps the fallback preview, which reports `false` until its lazy registration has upgraded it. */
  private async previewScrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    const preview = this.fallbackPreviewEl;
    if (!preview || typeof preview.scrollToAnchor !== 'function') return false;
    return preview.scrollToAnchor(target);
  }

  private renderWith(
    definition: LyraResolvedDocumentRendererDefinition,
    file: LyraDocumentFile,
  ): { capabilities: AnchorTargetCapabilities | undefined } | { error: unknown } {
    try {
      // The renderer file carries local-data object URLs and the host worker-src override; the
      // supplied payload must describe that same file.
      const payload = this.payload ? { ...this.payload, file } : undefined;
      const adapted = adaptDocumentRenderer(definition, file, payload);
      this.renderState = { kind: 'rendered', template: adapted.render() };
      return { capabilities: adapted.capabilities };
    } catch (error) {
      return { error };
    }
  }

  /** The renderer element showing the current file, if one is rendered. */
  private renderedElement(): Partial<LyraTextViewerTarget> | undefined {
    if (!this.showingDocument || this.renderState.kind !== 'rendered') return undefined;
    return (this.renderRoot.querySelector('[part="body"]')?.firstElementChild ?? undefined) as
      | Partial<LyraTextViewerTarget>
      | undefined;
  }

  private currentSearchTarget(): LyraTextViewerTarget | undefined {
    if (this.rendererCapabilities?.search !== true) return undefined;
    const element = this.renderedElement();
    return typeof element?.search === 'function' ? element as LyraTextViewerTarget : undefined;
  }

  private anchorGeneration = 0;

  /** Jumps to `target` in the open file (also to repeat a jump); resolves whether it was found. */
  async scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    const request = ++this.anchorGeneration;
    await this.updateComplete;
    // Do not wait for a document that only a newer call, or nobody, wants.
    if (request !== this.anchorGeneration || !this.isConnected) return false;
    if (this.renderState.kind === 'loading') {
      const generation = this.generation;
      await this.resolution;
      await this.updateComplete;
      if (generation !== this.generation) return false;
    }
    if (request !== this.anchorGeneration || !this.isConnected || !this.showingDocument) return false;
    const { generation } = this;
    const isCurrent = (): boolean => request === this.anchorGeneration && this.isCurrentDocument(generation);
    if (this.renderState.kind === 'fallback') {
      const preview = this.fallbackPreviewEl;
      const found = await this.previewScrollToAnchor(target);
      if (!isCurrent() || this.fallbackPreviewEl !== preview) return false;
      this.emit('lr-anchor-result', { found });
      return found;
    }
    const element = this.renderedElement();
    if (this.isAnchorCapable(this.rendererCapabilities, target) && typeof element?.scrollToAnchor === 'function') {
      return (await element.scrollToAnchor(target)) && isCurrent();
    }
    this.emit('lr-anchor-result', { found: false });
    return false;
  }

  /** Waits for the current update and, while a lazy renderer is loading, for that load to render.
   *  Resolves that document's generation, or undefined once another document replaced it. */
  private async settledRenderer(): Promise<number | undefined> {
    await this.updateComplete;
    const { generation } = this;
    if (this.renderState.kind === 'loading') {
      await this.resolution;
      await this.updateComplete;
    }
    return this.isCurrentDocument(generation) ? generation : undefined;
  }

  private searchGeneration = 0;

  /** Searches the open file through a search-capable renderer; resolves its match count, else `0`. */
  async search(query: string): Promise<number> {
    const generation = ++this.searchGeneration;
    const documentGeneration = await this.settledRenderer();
    if (documentGeneration === undefined || generation !== this.searchGeneration) return 0;
    const count = await this.currentSearchTarget()?.search(query);
    return generation === this.searchGeneration && this.isCurrentDocument(documentGeneration) ? count ?? 0 : 0;
  }

  /** Moves to the renderer's next match; resolves `false` without a searchable renderer or match. */
  async searchNext(): Promise<boolean> {
    return this.stepSearch('searchNext');
  }

  /** Moves to the renderer's previous match; resolves `false` without a searchable renderer or match. */
  async searchPrevious(): Promise<boolean> {
    return this.stepSearch('searchPrevious');
  }

  /** A step resolved by a renderer that was since replaced, closed, cleared, or detached reports no move. */
  private async stepSearch(step: 'searchNext' | 'searchPrevious'): Promise<boolean> {
    const searchGeneration = this.searchGeneration;
    const documentGeneration = await this.settledRenderer();
    if (documentGeneration === undefined || searchGeneration !== this.searchGeneration) return false;
    const target = this.currentSearchTarget();
    if (!target) return false;
    const moved = await target[step]();
    return searchGeneration === this.searchGeneration && this.isCurrentDocument(documentGeneration) && moved;
  }

  private isCurrentDocument(generation: number): boolean {
    return generation === this.generation && this.isConnected && this.showingDocument;
  }

  /** Clears the renderer's search state; a no-op when there is no searchable renderer. */
  clearSearch(): void {
    this.searchGeneration++;
    this.currentSearchTarget()?.clearSearch();
  }

  /** The shell dialog's lifecycle and dismissal proposals are internal to this viewer: `lr-close`
   *  is its one documented dismissal report. Containment only stops propagation, so a proposal's
   *  own default action and `defaultPrevented` state are unchanged. Like `onDialogClose`, it
   *  leaves a registered renderer's own descendant dialog events on their composed path. */
  private containShellEvent = (event: Event): void => {
    if (event.target !== event.currentTarget) return;
    event.stopPropagation();
    // The parent can finish updating while the body is still hidden inside the opening dialog.
    if (event.type === 'lr-after-show') this.scrollRegions.sync();
    if (event.type === 'lr-after-hide' && !this.open) this.dialogOpener = null;
  };

  private onDialogClose = (event: CustomEvent<LyraDialogCloseDetail>): void => {
    // Registered renderers may compose their own dialogs. Only translate the close emitted by
    // this viewer's direct shell; descendant dialog events keep their ordinary composed path.
    if (event.target !== event.currentTarget) return;
    event.stopPropagation();
    // Switching to inline removes the shell, whose deferred unmount close belongs to the old view.
    if (event.currentTarget !== this.renderRoot.querySelector(tag('dialog'))) return;
    this.open = false;
    this.emit('lr-close', event.detail);
  };

  private onDownload = (): void => {
    const file = this.currentFile();
    this.emit('lr-download', { src: file.src, filename: file.name });
  };

  private readonly bodyLinkCaptureListener: EventListenerObject & AddEventListenerOptions = {
    handleEvent: (event: Event): void => { this.onBodyLinkEvent(event); },
    capture: true,
  };

  private resolveExternalBodyHref(raw: string): string | undefined {
    const trimmed = trimUrl(raw);
    if (!trimmed || trimmed.startsWith('#')) return undefined;
    return externalDocumentHref(trimmed, this.ownerDocument.baseURI, this.ownerDocument.defaultView?.URL);
  }

  /** Mail links and downloads of the page's own blobs, which open no document. Without `download`, or
   *  with a click that asks for a new tab, a blob is a navigation to possibly active content. */
  private isBrowserHandledLink(anchor: Element, href: string, event: Event): boolean {
    if (/^mailto:/i.test(href)) return true;
    const view = this.ownerDocument.defaultView;
    if (!view || !/^blob:/i.test(href) || anchor.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !anchor.hasAttribute('download')) return false;
    if (event.type !== 'keydown') {
      const { ctrlKey, metaKey, shiftKey } = event as MouseEvent;
      if (event.type !== 'click' || ctrlKey || metaKey || shiftKey) return false;
    }
    try {
      const { origin } = new view.URL(href);
      return origin !== 'null' && origin === view.location.origin;
    } catch {
      return false;
    }
  }

  /** What is shown, read at once: a source assigned by an event listener is newer than the rendered one. */
  private documentSource(): unknown {
    const file = this.payload?.file;
    return file ? file.data ?? file.src : this.localData ?? this.src;
  }

  private onBodyLinkEvent = (event: Event): void => {
    if (event.defaultPrevented || !this.isConnected || !this.showingDocument) return;
    const isKey = event.type === 'keydown';
    if (isKey && (event as KeyboardEvent).key !== 'Enter') return;
    if (!isKey && (event as MouseEvent).button !== (event.type === 'auxclick' ? 1 : 0)) return;
    const body = event.currentTarget;
    const path = event.composedPath();
    const limit = path.indexOf(body as EventTarget);
    const scope = limit >= 0 ? path.slice(0, limit) : path;
    const anchor = scope.find((node): node is Element => isElementNode(node) && markupLinkHref(node) !== null);
    if (!anchor) return;
    const trimmed = trimUrl(markupLinkHref(anchor)!);
    if (trimmed.startsWith('#') && !anchor.hasAttribute('download')) return;
    if (this.links !== 'off' && this.isBrowserHandledLink(anchor, trimmed, event)) return;
    event.preventDefault();
    const href = this.resolveExternalBodyHref(trimmed);
    if (!href) return;
    const mode = this.links ?? 'event';
    if (this.activatingLink || (mode !== 'event' && mode !== 'native')) return;
    const generation = this.generation;
    const source = this.documentSource();
    const ownerDoc = this.ownerDocument;
    this.activatingLink = true;
    try {
      const uncanceled = !this.emit('lr-link-activate', { href }, { cancelable: true }).defaultPrevented;
      if (
        uncanceled
        && mode === 'native'
        && this.links === mode
        && this.isConnected
        && this.showingDocument
        && this.generation === generation
        && this.documentSource() === source
        && this.ownerDocument === ownerDoc
      ) {
        ownerDoc.defaultView?.open(href, '_blank', 'noopener,noreferrer');
      }
    } finally {
      this.activatingLink = false;
    }
  };

  private renderBody(file: LyraDocumentFile): unknown {
    switch (this.renderState.kind) {
      case 'rendered':
        return this.renderState.template;
      case 'loading':
        return renderViewerLoading(this.localize('loadingDocument'));
      case 'error':
        return html`<div part="error">${this.localize('documentPreviewGenericError')}</div>`;
      case 'fallback':
      default:
        return html`
          <lr-document-preview
            src=${file.data ? '' : file.src}
            .data=${file.data ?? null}
            mime-type=${file.mimeType}
            filename=${file.name}
            .alt=${file.alt}
            .highlights=${file.highlights ?? EMPTY_HIGHLIGHTS}
            .activeHighlightId=${this.activeHighlightId}
            .suppressDownload=${true}
            .strings=${this.strings}
          ></lr-document-preview>
        `;
    }
  }

  override render(): TemplateResult {
    const file = this.currentFile();
    const downloadHref = this.withoutDownload ? null : safeDownloadHref(file.src, this.ownerDocument?.defaultView?.URL ?? URL);
    const failure = this.open || this.inline ? this.lazyParts.render() : nothing;
    // Without the dialog its content is not shown, so the notice stands beside it.
    const failureBeside = !this.inline && !isDefinedForRoot(this.renderRoot, tag('dialog'));
    const content = html`
      ${failureBeside ? nothing : failure}<div
        part="body"
        aria-busy=${this.renderState.kind === 'loading' ? 'true' : 'false'}
        @click=${this.bodyLinkCaptureListener}
        @auxclick=${this.bodyLinkCaptureListener}
        @keydown=${this.bodyLinkCaptureListener}
        >${this.showingDocument && !this.previewPreloading ? this.renderBody(file) : nothing}</div
      >
      ${downloadHref
        ? html`
            <a
              slot=${this.inline ? nothing : 'footer'}
              part="download-link"
              href=${downloadHref}
              download=${normalizeLabel(file.name) ?? nothing}
              @click=${this.onDownload}
            >${this.localize('download')}</a>
          `
        : nothing}
    `;
    if (this.inline) {
      return html`<section role="region" aria-label=${hostAriaLabel(this) ?? normalizeLabel(file.name) ?? this.localize('documentViewerLabel')}>
        ${content}
      </section>`;
    }
    return html`
      <lr-dialog
        ?open=${live(this.open && !this.previewPreloading)}
        .returnFocusTo=${this.dialogOpener}
        label=${normalizeLabel(file.name) ?? this.localize('documentViewerLabel')}
        .strings=${this.strings}
        aria-label=${hostAriaLabel(this) ?? nothing}
        @lr-show=${this.containShellEvent}
        @lr-after-show=${this.containShellEvent}
        @lr-initial-focus=${this.containShellEvent}
        @lr-close-request=${this.containShellEvent}
        @lr-hide=${this.containShellEvent}
        @lr-after-hide=${this.containShellEvent}
        @lr-close=${this.onDialogClose}
      >
        ${content}
      </lr-dialog>${failureBeside ? failure : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-document-viewer': LyraDocumentViewer;
  }
}
