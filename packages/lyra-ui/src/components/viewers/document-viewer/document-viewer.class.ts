import { tag } from '../../../internal/prefix.js';
import { collectionSupport, snapshotPublicCollection } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { documentRendererRegistrySource } from '../../../internal/document-renderer-registry-ownership.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { safeDownloadHref } from '../../../internal/safe-url.js';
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
import type { LyraPdfViewerEventMap } from '../pdf-viewer/pdf-viewer.class.js';
import type { LyraPptxViewerEventMap } from '../pptx-viewer/pptx-viewer.class.js';
import type { LyraNotebookViewerEventMap } from '../notebook-viewer/notebook-viewer.class.js';
import { styles } from './document-viewer.styles.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { makeScrollRegionFocusable } from '../../../internal/scroll-region.js';
import { ViewerAnnouncementController } from '../viewer-announcements.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import { EMPTY_HIGHLIGHTS, snapshotLyraHighlights } from '../../../internal/highlight-collection.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_download, LYRA_DEFAULT_scrollerLabel } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewGenericError, LYRA_DEFAULT_documentViewerLabel, LYRA_DEFAULT_loadingDocument } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type DocumentViewerCloseReason = DialogCloseReason;

/** The accepted dismissal reason. */
export interface LyraDocumentViewerCloseDetail {
  reason: DocumentViewerCloseReason;
}

export interface LyraDocumentViewerEventMap {
  'lr-close': CustomEvent<LyraDocumentViewerCloseDetail>;
  'lr-download': CustomEvent<{ src: string; filename: string }>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  // Composed through from the open renderer.
  'lr-load': CustomEvent<
    | LyraPdfViewerEventMap['lr-load']['detail']
    | LyraPptxViewerEventMap['lr-load']['detail']
    | LyraNotebookViewerEventMap['lr-load']['detail']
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
 * A dialog-hosted document viewer with a pluggable MIME-type renderer registry.
 * A registered renderer receives the current file; files without a matching
 * renderer use `<lr-document-preview>` as a safe built-in fallback. Each instance snapshots the
 * registered built-ins at construction; an explicit readonly `registry` provides deterministic
 * overrides, and MIME dispatch ignores casing and parameters. An opt-in immutable `payload`
 * becomes authoritative for the file when set; scalar file properties remain the compatible
 * default when it is unset.
 * A host `aria-label` names the nested dialog by attribute presence, including an explicitly
 * empty value; `name` remains the visible dialog heading.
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
 * @event lr-anchor-result - Fired once per applied `anchor`. An incapable resolved renderer
 *   produces `{ found: false }`; the `<lr-document-preview>` fallback reports its actual anchor
 *   result. An anchor-capable renderer reports its own jump result through its embedded
 *   `DocumentAnchorTarget` mixin, which composes up through this element unchanged.
 * @event lr-render-error - Fired by the fallback preview or an embedded renderer when fetching,
 *   parsing, sanitizing, or rendering fails. `detail: { error }` composes through this shell
 *   unchanged. The shell also emits it when a renderer fails to load or throws.
 * @event lr-load - From the open renderer: `{ pageCount }` (PDF), `{ slideCount }` (PPTX) or
 *   `{ cellCount, language }` (notebook).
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
 * @csspart error - The generic error text inside `body`.
 * @csspart download-link - The native download action shown when `src` is safe.
 * @cssprop [--lr-document-viewer-max-height=70vh] - Maximum block size of the dialog body before it scrolls internally.
 * @cssprop [--lr-document-viewer-min-height=var(--lr-size-12rem)] - Minimum block size of the
 *   dialog body before it grows to fit content.
 * @cssprop [--lr-document-viewer-width=auto] - Assertive inline size for the nested dialog panel,
 *   forwarded to `<lr-dialog>`'s own `--lr-dialog-width`. Left at `auto` the panel shrink-wraps to
 *   content, capped by the dialog's own `--lr-dialog-max-width` tier -- set this instead of
 *   reaching through to `--lr-dialog-width` directly, which remains an internal implementation
 *   detail of the nested dialog.
 * @cssprop [--lr-document-viewer-download-link-hover-bg=color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Hover background of the download link.
 * @cssprop [--lr-document-viewer-download-link-active-bg=color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of the download link.
 * @status stable
 * @since 4.0.0
 */
export class LyraDocumentViewer extends LyraElement<LyraDocumentViewerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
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

  static override styles = [LyraElement.styles, styles, viewerLoadingStyles];

  /** Whether the viewer is open. */
  @property({ type: Boolean, reflect: true }) open = false;

  /** Display name passed to the renderer and shown as the dialog heading. A host `aria-label`
   *  independently overrides the nested dialog's accessible name by attribute presence. */
  @property() name = '';

  /** MIME type used for renderer dispatch. */
  @property({ attribute: 'mime-type' }) mimeType = '';

  /** Source URL passed to the renderer or fallback preview. */
  @property() src = '';

  private _payload?: LyraDocumentRendererPayload;
  private payloadSource?: LyraDocumentRendererPayload;

  /**
   * Optional renderer-specific file payload. Assignment clones, bounds, and freezes the complete
   * snapshot immediately. While set, `payload.file` is authoritative for dispatch, heading,
   * renderer/fallback input, and download; `name`, `mimeType`, `src`, `anchor`, `highlights`, and
   * `alt` resume their legacy authority when this is reset to `undefined`. Re-assigning the same
   * object is a no-op.
   */
  @property({ attribute: false })
  get payload(): LyraDocumentRendererPayload | undefined {
    return this._payload;
  }
  set payload(value: LyraDocumentRendererPayload | undefined) {
    if (value === this.payloadSource || value === this._payload) return;
    const old = this._payload;
    this._payload = value === undefined
      ? undefined
      : snapshotLyraDocumentRendererPayload(value);
    this.payloadSource = value;
    this.requestUpdate('payload', old);
  }

  private registrySource?: DocumentRendererRegistry;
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
  @property() alt?: string;

  @state()
  private renderState:
    | { kind: 'fallback' }
    | { kind: 'loading' }
    | { kind: 'rendered'; template: unknown }
    | { kind: 'error' } = { kind: 'fallback' };

  private generation = 0;
  /** Capabilities of the renderer showing the current file (loaded, else lazily declared). */
  private rendererCapabilities: AnchorTargetCapabilities | undefined;
  private readonly builtInRegistry = createDocumentRendererRegistry();
  private resolvedLazy?: {
    def: LyraDocumentRendererDefinition;
    resolved: LyraResolvedDocumentRendererDefinition;
  };
  @query(tag('document-preview')) private fallbackPreviewEl?: LyraDocumentPreview;
  private readonly announcements = new ViewerAnnouncementController(this);

  private readonly detached = new DeferredTeardown(() => this.releaseDetached());
  private scrollRegion?: { el: HTMLElement; child: Element | null; name: string; dispose: () => void };

  override connectedCallback(): void {
    super.connectedCallback();
    this.announcements.connect();
    const moved = this.detached.cancel();
    if (this.hasUpdated) this.syncScrollRegion();
    // A moved viewer keeps a finished render; any in-flight work was invalidated on detach.
    if (this.hasUpdated && this.open && !(moved && this.renderState.kind !== 'loading')) void this.resolve();
  }

  override disconnectedCallback(): void {
    this.searchGeneration++;
    this.generation++;
    this.announcements.disconnect();
    this.scrollRegion?.dispose();
    this.scrollRegion = undefined;
    super.disconnectedCallback();
    this.detached.schedule();
  }

  /** Runs a microtask after disconnect unless a same-task DOM move re-inserted the viewer. */
  private releaseDetached(): void {
    this.renderState = { kind: 'fallback' };
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.detached.flush();
    this.announcements.adopted();
  }

  private syncScrollRegion(): void {
    const el = this.renderRoot.querySelector<HTMLElement>('[part="body"]');
    if (!el || !this.isConnected) return;
    // The outer owner carries the viewer name; the scroll body gets its own name.
    const name = this.localize('scrollerLabel');
    const child = el.firstElementChild;
    const current = this.scrollRegion;
    if (current?.el === el && current.child === child && current.name === name) return;
    current?.dispose();
    this.scrollRegion = { el, child, name, dispose: makeScrollRegionFocusable(el, name) };
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.open) {
      if (changed.has('open')) {
        this.generation++;
        this.renderState = { kind: 'fallback' };
      }
      return;
    }
    const legacyFileChanged = this.payload === undefined && (
      changed.has('name') ||
      changed.has('mimeType') ||
      changed.has('src') ||
      changed.has('anchor') ||
      changed.has('highlights') ||
      changed.has('alt')
    );
    if (
      !this.hasUpdated ||
      changed.has('open') ||
      changed.has('payload') ||
      changed.has('registry') ||
      legacyFileChanged
    ) {
      void this.resolve();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncScrollRegion();
    this.announcements.transition(
      'renderer',
      this.renderState.kind,
      this.renderState.kind === 'error'
        ? this.localize('documentPreviewGenericError')
        : this.localize('loadingDocument'),
    );
  }

  private currentFile(): LyraDocumentFile {
    if (this.payload) {
      const file = this.payload.file;
      return {
        name: file.name,
        mimeType: file.mimeType,
        src: file.src,
        ...(file.anchor !== undefined ? { anchor: file.anchor } : {}),
        ...(file.highlights ? { highlights: [...file.highlights] } : {}),
        ...(file.alt !== undefined ? { alt: file.alt } : {}),
      };
    }
    return {
      name: this.name,
      mimeType: this.mimeType,
      src: this.src,
      anchor: this.anchor ?? undefined,
      highlights: this.highlights,
      alt: this.alt,
    };
  }

  private async resolve(): Promise<void> {
    if (!this.isConnected || !this.open) return;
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
      this.renderState = { kind: 'fallback' };
      this.finishAnchorResult(undefined, file, generation, true);
      return;
    }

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
      if (generation === this.generation && this.isConnected && this.open) {
        const fallback = file.anchor != null;
        this.renderState = { kind: fallback ? 'fallback' : 'error' };
        this.emit('lr-render-error', { error });
        this.finishAnchorResult(undefined, file, generation, fallback);
      }
      return;
    }
    if (generation !== this.generation || !this.isConnected || !this.open) return;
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
    if (generation !== this.generation || !this.isConnected || !this.open) return;
    this.renderState = { kind: 'error' };
    this.emit('lr-render-error', { error });
    if (file.anchor == null) return;
    this.scheduleAfterUpdate(() => {
      if (generation !== this.generation || !this.isConnected || !this.open) return;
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
    if (generation !== this.generation || !this.isConnected || !this.open) return;
    if (fallback) {
      this.scheduleAfterUpdate(() => {
        void (async () => {
          const found = (await this.fallbackPreviewEl?.scrollToAnchor(file.anchor!)) ?? false;
          if (generation !== this.generation || !this.isConnected || !this.open) return;
          this.emit('lr-anchor-result', { found });
        })();
      });
      return;
    }
    if (this.isAnchorCapable(capabilities, file.anchor)) return;
    this.scheduleAfterUpdate(() => {
      if (generation !== this.generation || !this.isConnected || !this.open) return;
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
    return anchors.includes(anchor.kind);
  }

  private renderWith(
    definition: LyraResolvedDocumentRendererDefinition,
    file: LyraDocumentFile,
  ): { capabilities: AnchorTargetCapabilities | undefined } | { error: unknown } {
    try {
      const adapted = adaptDocumentRenderer(definition, file, this.payload);
      this.renderState = { kind: 'rendered', template: adapted.render() };
      return { capabilities: adapted.capabilities };
    } catch (error) {
      return { error };
    }
  }

  /** The renderer element showing the current file, if one is rendered. */
  private renderedElement(): Partial<LyraTextViewerTarget> | undefined {
    if (!this.open || this.renderState.kind !== 'rendered') return undefined;
    return (this.renderRoot.querySelector('[part="body"]')?.firstElementChild ?? undefined) as
      | Partial<LyraTextViewerTarget>
      | undefined;
  }

  private currentSearchTarget(): LyraTextViewerTarget | undefined {
    if (this.rendererCapabilities?.search !== true) return undefined;
    const element = this.renderedElement();
    return typeof element?.search === 'function' ? element as LyraTextViewerTarget : undefined;
  }

  /** Jumps to `target` in the open file (also to repeat a jump); resolves whether it was found. */
  async scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    await this.updateComplete;
    if (!this.open) return false;
    if (this.renderState.kind === 'fallback') {
      const generation = this.generation;
      const preview = this.fallbackPreviewEl;
      const found = (await preview?.scrollToAnchor(target)) ?? false;
      if (generation !== this.generation || !this.isConnected || !this.open || this.fallbackPreviewEl !== preview) return false;
      this.emit('lr-anchor-result', { found });
      return found;
    }
    const element = this.renderedElement();
    if (this.isAnchorCapable(this.rendererCapabilities, target) && typeof element?.scrollToAnchor === 'function') {
      return element.scrollToAnchor(target);
    }
    this.emit('lr-anchor-result', { found: false });
    return false;
  }

  private async searchTarget(): Promise<LyraTextViewerTarget | undefined> {
    await this.updateComplete;
    return this.currentSearchTarget();
  }

  private searchGeneration = 0;

  /** Searches the open file through a search-capable renderer; resolves its match count, else `0`. */
  async search(query: string): Promise<number> {
    const generation = ++this.searchGeneration;
    await this.updateComplete;
    if (generation !== this.searchGeneration) return 0;
    const count = await this.currentSearchTarget()?.search(query);
    return generation === this.searchGeneration ? count ?? 0 : 0;
  }

  /** Moves to the renderer's next match; resolves `false` without a searchable renderer or match. */
  async searchNext(): Promise<boolean> {
    return (await (await this.searchTarget())?.searchNext()) ?? false;
  }

  /** Moves to the renderer's previous match; resolves `false` without a searchable renderer or match. */
  async searchPrevious(): Promise<boolean> {
    return (await (await this.searchTarget())?.searchPrevious()) ?? false;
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
  };

  private onDialogClose = (event: CustomEvent<LyraDialogCloseDetail>): void => {
    // Registered renderers may compose their own dialogs. Only translate the close emitted by
    // this viewer's direct shell; descendant dialog events keep their ordinary composed path.
    if (event.target !== event.currentTarget) return;
    event.stopPropagation();
    this.open = false;
    this.emit('lr-close', event.detail);
  };

  private onDownload = (): void => {
    const file = this.currentFile();
    this.emit('lr-download', { src: file.src, filename: file.name });
  };

  private renderBody(): unknown {
    const file = this.currentFile();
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
            src=${file.src}
            mime-type=${file.mimeType}
            filename=${file.name}
            .alt=${file.alt}
            .highlights=${file.highlights ?? EMPTY_HIGHLIGHTS}
            .activeHighlightId=${this.activeHighlightId}
            .suppressDownload=${true}
          ></lr-document-preview>
        `;
    }
  }

  override render(): TemplateResult {
    const file = this.currentFile();
    const downloadHref = safeDownloadHref(file.src);
    return html`
      <lr-dialog
        ?open=${this.open}
        heading=${file.name || nothing}
        label=${this.localize('documentViewerLabel')}
        aria-label=${hostAriaLabel(this) ?? nothing}
        @lr-show=${this.containShellEvent}
        @lr-after-show=${this.containShellEvent}
        @lr-initial-focus=${this.containShellEvent}
        @lr-request-close=${this.containShellEvent}
        @lr-close-request=${this.containShellEvent}
        @lr-hide=${this.containShellEvent}
        @lr-after-hide=${this.containShellEvent}
        @lr-close=${this.onDialogClose}
      >
        <div part="body" aria-busy=${this.renderState.kind === 'loading' ? 'true' : 'false'}
          >${this.open ? this.renderBody() : nothing}</div
        >
        ${downloadHref
          ? html`
              <a
                slot="footer"
                part="download-link"
                href=${downloadHref}
                download=${file.name || nothing}
                @click=${this.onDownload}
              >${this.localize('download')}</a>
            `
          : nothing}
      </lr-dialog>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-document-viewer': LyraDocumentViewer;
  }
}
