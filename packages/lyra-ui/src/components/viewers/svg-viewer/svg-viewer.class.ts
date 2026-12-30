import { declaredDefaultConverter } from '../../../internal/converters.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { revealInOwnScroller } from '../../../internal/reveal-row.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { ref } from 'lit/directives/ref.js';
import { RegionHitTargetsController } from '../../../internal/region-hit-targets.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import {
  DocumentAnchorTargetBase as DocumentAnchorTarget,
  prioritizedHighlightCandidates,
  type LyraAnchorTargetEventMap,
} from '../../../internal/anchor-target-base.js';
import { decodeText, LyraUserFacingError } from '../../../internal/resource-loader.js';
import { ViewerSourceHostController } from '../../../internal/viewer-source-host.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { styles } from './svg-viewer.styles.js';
import type { LyraAnchor, LyraAnchorKind, LyraHighlight } from '../../../internal/document-anchors.js';
import { sanitizeCssLength, sanitizePercentRect } from '../../../internal/safe-css.js';
import type { HtmlSanitizer } from '../../../internal/optional-peer-capabilities.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import { viewerFrameStyles } from '../viewer-frame.js';
import {
  regionHighlightLabel,
  renderRegionHighlightActions,
  renderRegionHighlightLayer,
  sameRegionRect,
} from '../region-highlight-layer.js';
import { hasFormatHint, hasZipMagic, metafileKind } from '../../../internal/file-signatures.js';
import { sanitizePassiveMarkupFragment } from '../../../internal/passive-markup.js';
import { VIEWER_PAINTED_HIGHLIGHT_LIMIT } from '../viewer-search-limits.js';
import { renderHighlightLimit } from '../../../internal/highlight-limit-notice.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_documentPreviewTypeImage, LYRA_DEFAULT_highlightOfTotal, LYRA_DEFAULT_highlightWithLabel, LYRA_DEFAULT_imageViewerHighlightsLimited, LYRA_DEFAULT_loading, LYRA_DEFAULT_scrollerLabel, LYRA_DEFAULT_treeLimit } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_documentViewerMissingSanitizer, LYRA_DEFAULT_loadingDocument, LYRA_DEFAULT_svgViewerLabel } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


function sameRegionAnchor(a: LyraAnchor | undefined, b: LyraAnchor): boolean {
  return a?.kind === 'region' && b.kind === 'region' && Boolean(a.rect) && Boolean(b.rect) && sameRegionRect(a, b);
}

/**
 * Applies the viewer family's one passive-SVG profile after DOMPurify's structural allowlist.
 * Local fragment paint servers and embedded raster data remain usable; every network, style,
 * animation and interaction sink is removed by the shared post-sanitization engine.
 */
function sanitizeInlineSvg(
  sanitizer: HtmlSanitizer,
  raw: string,
  ownerDocument: Document,
): readonly Node[] {
  const fragment = sanitizePassiveMarkupFragment(sanitizer, raw, ownerDocument, 'passive-svg');
  if (!fragment.querySelector('svg')) {
    throw new Error('SVG sanitizer did not return an SVG document.');
  }
  return Array.from(fragment.childNodes);
}

type SvgFetchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; markup: readonly Node[] }
  | { kind: 'error'; message: () => string };

type ResolvedRegionHighlight = LyraHighlight & {
  anchor: { kind: 'region'; rect: { x: number; y: number; width: number; height: number } };
};


export interface LyraSvgViewerEventMap extends Omit<LyraAnchorTargetEventMap, 'lr-text-select'> {
  'lr-load': CustomEvent<null>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
}

class LyraSvgViewerBase extends LyraElement<LyraSvgViewerEventMap> {}

/**
 * Fetches and safely renders an inline SVG document. Author styles, SVG animation elements, and
 * external resource/paint-server references are removed before insertion; local fragment paint
 * servers and embedded raster data remain available without secondary network requests.
 *
 * Also draws Windows metafiles (`.emf`, `.wmf`) and Visio drawings (`.vsdx`, `.vsdm`) with built-in
 * readers that load only for those formats and need no sanitizer peer. They show shapes, colours and
 * text, and the bitmaps of metafiles; metafile gradients and clipping, EMF+ records other than the
 * bitmaps of a file without plain records, and Visio pictures, theme colours,
 * arrowheads and effects are left out. Visio pages are stacked in one image. A metafile with nothing but unsupported
 * drawing records fails instead of showing a blank image.
 *
 * Adopts `DocumentAnchorTarget`: a `region` anchor addresses one `highlights` entry by reference
 * or structural equality of its `rect` (and optional `page`) -- `scrollToAnchor()`/a declarative
 * `anchor` assignment scrolls the matching `[part="region-highlight"]` into view and fires
 * `lr-anchor-result`. No other anchor kind resolves here -- a sanitized SVG document has neither
 * pages nor extractable text to quote. At most 100 valid region highlights are painted from a
 * 1,000-entry candidate window; `activeHighlightId` is retained from anywhere in the bounded host
 * snapshot and placed first inside both paint ceilings.
 *
 * @customElement lr-svg-viewer
 * @event lr-load - Fired after rendering a successfully parsed document. Bubbles and is composed with a `null` detail.
 * @event lr-render-error - Fired when fetching or sanitizing the document fails.
 * @event lr-highlight-activate - A region highlight was activated. `detail: { highlightId }`.
 * @event lr-anchor-result - Fired after an `anchor` property assignment or a `scrollToAnchor()`
 *   call is applied. `detail: { found }`.
 * @csspart base - The root container. It owns `role="img"` only for passive loaded SVG content;
 *   idle, loading, error, zoomable, and interactive-highlight states use `role="region"` so their
 *   descendant state text and controls remain exposed to assistive technology.
 * @csspart body - The wrapper around the fetched-state content.
 * @csspart svg - The sanitized SVG document, once loaded.
 * @csspart spinner - Visible ordinary loading content with a motion-safe progress indicator;
 *   transitions announce through the shared document-level polite region.
 * @csspart error - Visible ordinary error text; transitions announce through the shared
 *   document-level assertive region.
 * @csspart frame-viewport - Forwarded from the internal `<lr-pan-zoom>` when `zoomable`.
 * @csspart frame-content - Forwarded from the internal `<lr-pan-zoom>` when `zoomable`.
 * @csspart frame-controls - Forwarded from the internal `<lr-pan-zoom>` when `zoomable`.
 * @csspart frame-zoom-in - Forwarded from the internal `<lr-pan-zoom>` when `zoomable`.
 * @csspart frame-zoom-out - Forwarded from the internal `<lr-pan-zoom>` when `zoomable`.
 * @csspart frame-reset - Forwarded from the internal `<lr-pan-zoom>` when `zoomable`.
 * @csspart highlight-layer - The wrapper around every rendered region highlight.
 * @csspart region-highlight - One region highlight (`data-tone`, `data-active`).
 * @csspart region-highlight-target - Transparent activation geometry around a region highlight,
 *   with a minimum pointer/focus area independent of the visual rectangle; `aria-current` is
 *   `"true"` on the `activeHighlightId` match, as on `region-highlight-action`.
 * @csspart highlight-actions - Non-overlapping actions used instead of on-image targets when the
 *   minimum hit areas of two or more region highlights would overlap.
 * @csspart region-highlight-action - One non-overlapping highlight action.
 * @csspart limit - Localized notice shown while only the first highlights are drawn.
 * @cssprop --lr-svg-viewer-action-bg - Resting background of viewer actions.
 * @cssprop --lr-svg-viewer-action-hover-bg - Hover background of viewer actions.
 * @cssprop --lr-svg-viewer-action-active-bg - Pressed background of viewer actions.
 * @cssprop [--lr-svg-viewer-max-height=none] - Maximum block size of the scrollable body before it scrolls internally. Also settable via the `max-height` property.
 * @cssprop [--lr-svg-viewer-active-border-color=var(--lr-color-warning, var(--lr-color-brand))] - Border
 *   and outer-ring color of the `[part="region-highlight"]` matching `activeHighlightId`. The ring
 *   keeps the active region distinct from a warning-tone highlight.
 * @cssprop [--lr-svg-viewer-highlight-accent-color=var(--lr-color-brand)] - Accent highlight border and hover tint.
 * @cssprop [--lr-svg-viewer-highlight-success-color=var(--lr-color-success)] - Success highlight border and hover tint.
 * @cssprop [--lr-svg-viewer-highlight-warning-color=var(--lr-color-warning)] - Warning highlight border and hover tint.
 * @cssprop [--lr-svg-viewer-highlight-danger-color=var(--lr-color-danger)] - Danger highlight border and hover tint.
 * @cssprop [--lr-svg-viewer-highlight-neutral-color=var(--lr-color-neutral-border-normal)] - Neutral highlight border and hover tint.
 * @status stable
 * @since 4.0.0
 */
export class LyraSvgViewer extends DocumentAnchorTarget(LyraSvgViewerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeImage: LYRA_DEFAULT_documentPreviewTypeImage,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    documentViewerMissingSanitizer: LYRA_DEFAULT_documentViewerMissingSanitizer,
    highlightOfTotal: LYRA_DEFAULT_highlightOfTotal,
    highlightWithLabel: LYRA_DEFAULT_highlightWithLabel,
    imageViewerHighlightsLimited: LYRA_DEFAULT_imageViewerHighlightsLimited,
    loading: LYRA_DEFAULT_loading,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    scrollerLabel: LYRA_DEFAULT_scrollerLabel,
    svgViewerLabel: LYRA_DEFAULT_svgViewerLabel,
    treeLimit: LYRA_DEFAULT_treeLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerFrameStyles, viewerLoadingStyles, srOnly];

  /** URL of the SVG document, Windows metafile or Visio drawing to fetch and render inline. */
  @property({ converter: declaredDefaultConverter('') }) src = '';

  /** Accessible name for the rendered SVG surface. The surface is an image while passive and a
   * region when zoom controls or highlight actions make it interactive. */
  @property({ converter: declaredDefaultConverter('') }) name = '';

  /** CSS length that caps the scrollable body. Fitting content stays centered; overflowing
   * SVG content starts inside the reachable scroll range. Invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';
  /**
   * Fills a parent with a definite block size (a dialog body, a sized flex column, a grid cell):
   * the host takes `block-size: 100%`, the other rows keep their own height, and `[part="body"]` takes
   * the rest and becomes the single scroller, replacing the `max-height` cap while set. Without it
   * the viewer sits at its content height. Needs a definite parent height: like any percentage,
   * `block-size: 100%` resolves to `auto` against an auto-height parent. Defaults to `false`.
   */
  @property({ type: Boolean, reflect: true }) fill = false;

  /** Wraps the rendered content in an internal `<lr-pan-zoom>`. `false` (the default)
   *  renders no `<lr-pan-zoom>` -- an inline thumbnail (e.g. in a chat stream) must not
   *  unexpectedly grow a focusable zoom-chrome viewport; an inspection surface opts in. */
  @property({ type: Boolean, reflect: true }) zoomable = false;

  /** Anchor kinds this viewer resolves via `scrollToAnchor()`. `highlights`/`activeHighlightId`/
   *  `anchor` are inherited from `DocumentAnchorTarget` -- display-only, no creation UI here. */
  override readonly anchorKinds: readonly LyraAnchorKind[] = ['region'];

  @state() private fetchState: SvgFetchState = { kind: 'idle' };
  private readonly sourceHost = new ViewerSourceHostController<string>(this, {
    localize: this.localize.bind(this),
    initialSource: '',
    currentSource: () => this.src,
    load: (response, token) => this.readDocument(response, token),
    onError: ({ failure, message }) => {
      this.fetchState = { kind: 'error', message };
      this.emit('lr-render-error', { error: failure });
    },
    onDetached: () => {
      this.fetchState = { kind: 'idle' };
    },
  });
  private readonly regionTargets = new RegionHitTargetsController(this, () =>
    this.regionHighlights().map(({ anchor }) => anchor.rect));
  private readonly scrollRegions = trackScrollRegions(this, () => {
    const body = this.renderRoot.querySelector<HTMLElement>('[part="body"]');
    return body ? [{ el: body, name: this.localize('scrollerLabel') }] : [];
  });

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.sourceHost.connect() && this.fetchState.kind !== 'loading') return;
    if (this.hasUpdated && this.src) this.scheduleAfterUpdate(() => { void this.load(); });
  }

  override disconnectedCallback(): void {
    this.sourceHost.disconnect();
    super.disconnectedCallback();
    this.sourceHost.scheduleDetach();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sourceHost.adopted();
  }

  protected override anchorSource(): unknown { return this.src; }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.scrollRegions.sync();
    this.sourceHost.announceLoad(this.fetchState);
    if (changed.has('src')) {
      // Retire the previous source now; its successor starts once the update settles.
      this.sourceHost.cancel();
      this.scheduleAfterUpdate(() => { void this.load(); });
    }
    if (changed.has('highlights') || changed.has('activeHighlightId')) this.regionTargets.sync();
    if (this.isConnected && changed.has('fetchState') && this.fetchState.kind === 'loaded') this.emit('lr-load', null);
  }

  private load(): Promise<void> {
    this.fetchState = this.src ? { kind: 'loading' } : { kind: 'idle' };
    return this.sourceHost.begin(this.src);
  }

  private async readDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    // The bytes decide the format, because the other drawings need no sanitizer peer. Only an
    // announced SVG document is refused before its body is downloaded.
    if (hasFormatHint(response, this.src, this.name, ['.svg'], ['image/svg+xml'])) {
      const sanitizer = await loadDompurify();
      if (this.sourceHost.isStale(token)) return;
      if (!sanitizer) this.failMissingSanitizer();
    }
    const buffer = await this.sourceHost.readArrayBuffer(response);
    if (this.sourceHost.isStale(token)) return;
    if (await this.showDrawing(buffer, token)) return;
    const sanitizer = await loadDompurify();
    if (this.sourceHost.isStale(token)) return;
    if (!sanitizer) return this.failMissingSanitizer();
    const markup = sanitizeInlineSvg(sanitizer, decodeText(buffer), this.ownerDocument);
    if (!this.sourceHost.isStale(token)) {
      this.fetchState = { kind: 'loaded', markup };
    }
  }

  private failMissingSanitizer(): never {
    throw new LyraUserFacingError(
      this.localize('documentViewerMissingSanitizer'),
      (localize) => localize('documentViewerMissingSanitizer'),
    );
  }

  /** Shows a metafile or Visio drawing; `false` when the bytes are neither. */
  private async showDrawing(buffer: ArrayBuffer, token: ViewerSourceToken): Promise<boolean> {
    const bytes = new Uint8Array(buffer);
    const { ownerDocument } = this;
    const kind = metafileKind(bytes);
    let drawing: SVGSVGElement;
    if (kind === 'emf') {
      const { parseEmf } = await import('../../../internal/metafile/emf-parser.js');
      if (this.sourceHost.isStale(token)) return true;
      drawing = parseEmf(bytes, ownerDocument);
    } else if (kind === 'wmf') {
      const { parseWmf } = await import('../../../internal/metafile/wmf-parser.js');
      if (this.sourceHost.isStale(token)) return true;
      drawing = parseWmf(bytes, ownerDocument);
    } else if (hasZipMagic(bytes)) {
      const { parseVsdx } = await import('./vsdx-parser.js');
      if (this.sourceHost.isStale(token)) return true;
      drawing = await parseVsdx(buffer, ownerDocument, token.signal);
    } else return false;
    if (!this.sourceHost.isStale(token)) this.fetchState = { kind: 'loaded', markup: [drawing] };
    return true;
  }

  private renderBody(regionHighlights: ResolvedRegionHighlight[]): TemplateResult {
    switch (this.fetchState.kind) {
      case 'loaded':
        return this.renderZoomableWrapper(
          html`<div part="svg">${this.fetchState.markup}</div>`,
          regionHighlights,
        );
      case 'loading':
        return renderViewerLoading(this.localize('loadingDocument'));
      case 'error':
        return html`<div part="error">${this.fetchState.message()}</div>`;
      case 'idle':
      default:
        return html`<p class="empty-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeImage') })}</p>`;
    }
  }

  private stopPanZoomEvent(event: Event): void {
    event.stopPropagation();
  }

  /** Wraps `content` in the internal `<lr-pan-zoom>` when `zoomable`; otherwise renders it
   *  (plus the highlight layer, which needs the same relatively-positioned sibling context either
   *  way) unwrapped. */
  private renderZoomableWrapper(
    content: TemplateResult,
    regionHighlights: ResolvedRegionHighlight[],
  ): TemplateResult {
    const showActions = this.regionTargets.showActions(regionHighlights.length);
    const inner = html`<div class="zoom-content" ${ref(this.regionTargets.bind)}>
      ${content}${this.renderHighlightLayer(regionHighlights, !showActions)}
    </div>`;
    const frame = this.zoomable ? html`<lr-pan-zoom
      exportparts="viewport:frame-viewport, content:frame-content, controls:frame-controls, zoom-in:frame-zoom-in, zoom-out:frame-zoom-out, reset:frame-reset"
      .strings=${this.strings}
      @lr-zoom-change=${this.stopPanZoomEvent}
      @focus=${this.stopPanZoomEvent}
      @blur=${this.stopPanZoomEvent}
    >${inner}</lr-pan-zoom>` : inner;
    return html`${frame}${this.renderHighlightActions(regionHighlights, showActions)}`;
  }

  private regionHighlightMemo?: { highlights: readonly LyraHighlight[]; active: string | null; resolved: ResolvedRegionHighlight[] };
  private regionHighlightTotal = 0;

  /** Resolved once per `highlights`/`activeHighlightId` pair, then shared by render and hit-target sync. */
  private regionHighlights(): ResolvedRegionHighlight[] {
    const memo = this.regionHighlightMemo;
    if (memo && memo.highlights === this.highlights && memo.active === this.activeHighlightId) return memo.resolved;
    const resolved = this.resolveRegionHighlights();
    this.regionHighlightMemo = { highlights: this.highlights, active: this.activeHighlightId, resolved };
    return resolved;
  }

  private resolveRegionHighlights(): ResolvedRegionHighlight[] {
    // The `highlights` snapshot already holds unique ids.
    let total = 0;
    const candidates = prioritizedHighlightCandidates(this.highlights, this.activeHighlightId, kind => {
      if (kind === 'region') total = Infinity;
    });
    const resolved: ResolvedRegionHighlight[] = [];
    for (const highlight of candidates) {
      if (total === Infinity && resolved.length >= VIEWER_PAINTED_HIGHLIGHT_LIMIT) break;
      if (highlight.anchor.kind !== 'region') continue;
      const rect = sanitizePercentRect(highlight.anchor.rect);
      if (!rect) continue;
      total++;
      if (resolved.length >= VIEWER_PAINTED_HIGHLIGHT_LIMIT) continue;
      resolved.push({ ...highlight, anchor: { ...highlight.anchor, rect } });
    }
    this.regionHighlightTotal = total;
    return resolved;
  }

  private highlightActionLabel(
    highlight: LyraHighlight,
    index: number,
    total: number,
  ): string {
    return regionHighlightLabel(highlight, index, total, this.effectiveLocale,
      (key, values) => this.localize(key, undefined, values));
  }

  private renderHighlightLayer(
    regionHighlights: ResolvedRegionHighlight[],
    interactive: boolean,
  ): TemplateResult | typeof nothing {
    return renderRegionHighlightLayer(regionHighlights, this.activeHighlightId, interactive,
      (highlight, index, total) => this.highlightActionLabel(highlight, index, total),
      (highlightId) => this.emit('lr-highlight-activate', { highlightId }));
  }

  private renderHighlightActions(
    regionHighlights: ResolvedRegionHighlight[],
    showActions: boolean,
  ): TemplateResult | typeof nothing {
    return renderRegionHighlightActions(regionHighlights, this.activeHighlightId,
      (highlight, index, total) => this.highlightActionLabel(highlight, index, total),
      this.renderRoot, () => this.effectiveDirection === 'rtl',
      (highlightId) => this.emit('lr-highlight-activate', { highlightId }), showActions);
  }

  /** Per-viewer hook for `DocumentAnchorTarget`: resolves a `region` anchor back to its owning
   *  `highlights` entry (matched by reference first, so `scrollToAnchor(highlight.anchor)`
   *  resolves directly, then by structural equality of `rect`/`page` so an equivalent
   *  freshly-built anchor also resolves) and scrolls its rendered box into view. Declines (no
   *  retry-worthy transient state of its own here) when nothing is loaded yet or no region
   *  matches -- the mixin's own retry loop covers the case where `anchor`/`scrollToAnchor()` is
   *  called before `src` has finished loading. */
  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const loadedState = this.fetchState;
    const ownerDocument = this.ownerDocument;
    if (anchor.kind !== 'region' || loadedState.kind !== 'loaded') return false;
    const highlight = this.highlights.find((h) => h.anchor === anchor)
      ?? this.highlights.find((h) => sameRegionAnchor(h.anchor, anchor));
    if (!highlight) return false;
    await this.updateComplete;
    // A genuine disconnect resets the load state, and an adoption moves the owner, so a stale
    // resolution is detected by identity rather than by connectedness at this instant.
    if (this.fetchState !== loadedState || this.ownerDocument !== ownerDocument) return false;
    // Use a constant selector plus an exact attribute comparison. Besides accepting every valid
    // consumer id (including selector punctuation), this keeps anchor resolution independent of
    // an ambient or missing `CSS.escape` when the element is adopted into another realm.
    const region = [...this.renderRoot.querySelectorAll('[part~="region-highlight"][data-id]')]
      .find((candidate) => candidate.getAttribute('data-id') === highlight.id);
    if (!region) return false;
    revealInOwnScroller(region, 'nearest', motionScrollBehavior(this));
    return true;
  }

  override render(): TemplateResult {
    const maxHeight = sanitizeCssLength(this.maxHeight);
    const regionHighlights = this.regionHighlights();
    const surfaceRole = this.fetchState.kind === 'loaded'
      && !this.zoomable
      && regionHighlights.length === 0
      ? 'img'
      : 'region';
    return html`<div part="base" role=${viewerSemanticRole(this, surfaceRole) ?? nothing} aria-label=${viewerSemanticLabel(this, normalizeLabel(this.name) ?? this.localize('svgViewerLabel')) ?? nothing} aria-busy=${this.fetchState.kind === 'loading' ? 'true' : 'false'} style=${styleMap(maxHeight ? { '--lr-svg-viewer-max-height': maxHeight } : {})}>
      <div part="body">${this.renderBody(regionHighlights)}</div>
      ${this.fetchState.kind === 'loaded' ? renderHighlightLimit(this, regionHighlights.length, this.regionHighlightTotal) : nothing}${this.renderAnchorLiveRegion()}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-svg-viewer': LyraSvgViewer;
  }
}
