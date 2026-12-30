import { declaredDefaultConverter } from '../../../internal/converters.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { TextViewerTarget, type LyraSearchChangeDetail, type LyraTextViewerTargetEventMap } from '../../../internal/text-viewer-target.js';
import { LyraUserFacingError } from '../../../internal/resource-loader.js';
import { ViewerSourceHostController } from '../../../internal/viewer-source-host.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import { styles } from './html-viewer.styles.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import { viewerFrameStyles } from '../viewer-frame.js';
import type { AnchorResultDetail, TextSelectDetail } from '../../../internal/document-anchors.js';
import { ViewerLinks, type LyraViewerLinks } from '../../../internal/viewer-links.js';
export type { LyraViewerLinks } from '../../../internal/viewer-links.js';
import { sanitizePassiveMarkupFragment } from '../../../internal/passive-markup.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_loading, LYRA_DEFAULT_scrollerLabel } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_documentViewerMissingSanitizer, LYRA_DEFAULT_htmlViewerLabel, LYRA_DEFAULT_loadingDocument } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


type HtmlFetchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; markup: DocumentFragment }
  | { kind: 'error'; message: () => string };

export interface LyraHtmlViewerEventMap extends LyraTextViewerTargetEventMap {
  'lr-link-activate': CustomEvent<{ href: string }>;
  'lr-load': CustomEvent<null>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
  'lr-text-select': CustomEvent<TextSelectDetail>;
}

class LyraHtmlViewerBase extends LyraElement<LyraHtmlViewerEventMap> {}

/**
 * Fetches and safely renders an inline HTML document. Author styles are removed and the sanitized
 * surface establishes paint containment, so content cannot paint over the surrounding application.
 * A nonempty host `aria-label` makes the host the sole named semantic owner; otherwise the loaded
 * shadow document owns the explicit-empty, `name`, or localized fallback label.
 * Its passive-document profile is network-silent: form controls, custom elements and, with
 * `links="off"`, links are unwrapped to their ordinary text/children where safe; remote navigation and
 * resource attributes are removed. Images load only inline base64 GIF, JPEG, PNG, or WebP data,
 * while same-document SVG fragment references may remain; a kept link has no `href` and follows
 * `links`. Fetched `<slot>` and `<marquee>` elements are unwrapped to their text,
 * image-map `<area>` elements are removed, and `slot` and `inert` attributes are dropped. A
 * response for a `src` that has since changed is never rendered or reported.
 *
 * @customElement lr-html-viewer
 * @event lr-link-activate - Cancelable. An external HTTP(S) hyperlink in the document was
 *   activated while `links` is `'event'` or `'native'`. `detail: { href: string }`. Cancel to
 *   veto opening in `'native'` mode.
 * @event lr-load - Fired after rendering a successfully parsed document. Bubbles and is composed with a `null` detail.
 * @event lr-render-error - Fired when fetching or sanitizing the document fails.
 * @event {CustomEvent<LyraSearchChangeDetail>} lr-search-change -
 *   Fired whenever search state changes. `matchCountExact=false` makes the retained count a lower
 *   bound. Bubbling, composed, and non-cancelable.
 * @event {CustomEvent<AnchorResultDetail>} lr-anchor-result - Fired after an `anchor` assignment or
 *   `scrollToAnchor()` call is applied. `detail: { found: boolean }`. Bubbling, composed, and
 *   non-cancelable.
 * @event {CustomEvent<TextSelectDetail>} lr-text-select - Fired after a selection ends inside the
 *   rendered document. `detail: { text: string; anchor: LyraAnchor | null; rects: DOMRect[] }`.
 *   Bubbling, composed, and non-cancelable.
 * @csspart base - The root container with explicit `aria-busy` loading state.
 * @csspart body - The wrapper around the fetched-state content.
 * @csspart html - The sanitized HTML document, once loaded.
 * @csspart spinner - The visible tokenized loading treatment and ordinary text label.
 * @csspart error - Visible ordinary error text; transitions announce through the shared
 *   document-level assertive region.
 * @cssprop [--lr-html-viewer-max-height=none] - Maximum block size of `[part="body"]` before it
 *   scrolls internally. The `maxHeight` property sets this token inline on `[part="base"]`.
 * @status stable
 * @since 4.0.0
 */
export class LyraHtmlViewer extends TextViewerTarget(LyraHtmlViewerBase) {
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
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    documentViewerMissingSanitizer: LYRA_DEFAULT_documentViewerMissingSanitizer,
    htmlViewerLabel: LYRA_DEFAULT_htmlViewerLabel,
    loading: LYRA_DEFAULT_loading,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    scrollerLabel: LYRA_DEFAULT_scrollerLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerFrameStyles, srOnly, viewerLoadingStyles];

  /** URL to fetch and render as sanitized inline HTML. */
  @property({ converter: declaredDefaultConverter('') }) src = '';
  /** Policy for hyperlinks in sanitized markup: `'event'` (default) neutralizes links and emits
   *  cancelable `lr-link-activate`, `'off'` unwraps links passively, and `'native'` opens
   *  uncanceled links in a new tab with `noopener,noreferrer`. */
  @property({ useDefault: true }) links: LyraViewerLinks = 'event';
  /** Accessible name for the rendered HTML document. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  /** CSS length that caps the scrollable body; invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';
  /**
   * Fills a parent with a definite block size (a dialog body, a sized flex column, a grid cell):
   * the host takes `block-size: 100%`, the other rows keep their own height, and `[part="body"]` takes
   * the rest and becomes the single scroller, replacing the `max-height` cap while set. Without it
   * the viewer sits at its content height. Needs a definite parent height: like any percentage,
   * `block-size: 100%` resolves to `auto` against an auto-height parent. Defaults to `false`.
   */
  @property({ type: Boolean, reflect: true }) fill = false;

  @state() private fetchState: HtmlFetchState = { kind: 'idle' };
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
  private loadedCaptureLinks = false;
  private readonly documentLinks = new ViewerLinks(
    this,
    () => (this.fetchState.kind === 'loaded' && this.sourceHost.isSourceCurrent() ? this.fetchState : undefined),
    (href) => !this.emit('lr-link-activate', { href }, { cancelable: true }).defaultPrevented,
  );
  private scrollRegionsTracked = false;

  protected override anchorSource(): unknown { return this.src; }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.sourceHost.announceLoad(this.fetchState);
    const linksRequireReload = changed.has('links')
      && (this.links === 'event' || this.links === 'native')
      && !this.loadedCaptureLinks
      && Boolean(this.src);
    if (changed.has('src') || linksRequireReload) {
      // Retire the previous source now; its successor starts once the update settles.
      this.sourceHost.cancel();
      this.scheduleAfterUpdate(() => { void this.load(); });
    }
    if (this.isConnected && changed.has('fetchState') && this.fetchState.kind === 'loaded') this.emit('lr-load', null);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Registered on first connection; the controller follows later disconnects and reconnects. The
    // body scrolls vertically; the sanitized document scrolls wide content inline, so it gains its
    // own tab stop while it overflows, its document role and name staying Lit-owned.
    if (!this.scrollRegionsTracked) {
      this.scrollRegionsTracked = true;
      trackScrollRegions(this, () => {
        const body = this.renderRoot.querySelector<HTMLElement>('[part="body"]');
        const content = this.renderRoot.querySelector<HTMLElement>('[part="html"]');
        return [
          body ? { el: body, name: this.localize('scrollerLabel') } : null,
          content ? { el: content, role: false } : null,
        ];
      });
    }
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

  private load(): Promise<void> {
    this.fetchState = this.src ? { kind: 'loading' } : { kind: 'idle' };
    return this.sourceHost.begin(this.src);
  }

  private async readDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    const sanitizer = await loadDompurify();
    if (this.sourceHost.isStale(token)) return;
    if (!sanitizer) {
      throw new LyraUserFacingError(
        this.localize('documentViewerMissingSanitizer'),
        (localize) => localize('documentViewerMissingSanitizer'),
      );
    }
    const raw = await this.sourceHost.readText(response);
    if (this.sourceHost.isStale(token)) return;
    const captureLinks = this.links === 'event' || this.links === 'native';
    const markup = sanitizePassiveMarkupFragment(
      sanitizer,
      raw,
      this.ownerDocument,
      'passive-document',
      captureLinks ? { captureLinks: true } : undefined,
    );
    if (!this.sourceHost.isStale(token)) {
      this.loadedCaptureLinks = captureLinks;
      this.fetchState = { kind: 'loaded', markup };
    }
  }

  private renderBody(): TemplateResult {
    // Resolved in every state so a host-owned document role never outlives the loaded content.
    const role = viewerSemanticRole(this, this.fetchState.kind === 'loaded' ? 'document' : null);
    switch (this.fetchState.kind) {
      case 'loaded': return html`<div part="html" role=${role ?? nothing} aria-label=${viewerSemanticLabel(this, normalizeLabel(this.name) ?? this.localize('htmlViewerLabel')) ?? nothing} ${this.documentLinks.surface('output')}>${this.fetchState.markup}</div>`;
      case 'loading': return renderViewerLoading(this.localize('loadingDocument'));
      case 'error': return html`<div part="error">${this.fetchState.message()}</div>`;
      case 'idle':
      default: return html`<p class="empty-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeDocument') })}</p>`;
    }
  }

  /** Only the loaded content is searchable and quotable, never the empty-note, spinner or error text. */
  protected override textContentRoot(): Element | null {
    return this.fetchState.kind === 'loaded' ? super.textContentRoot() : null;
  }

  override render(): TemplateResult {
    const maxHeight = sanitizeCssLength(this.maxHeight);
    return html`<div part="base" aria-busy=${this.fetchState.kind === 'loading' ? 'true' : 'false'} style=${styleMap(maxHeight ? { '--lr-html-viewer-max-height': maxHeight } : {})}><div part="body">${this.renderBody()}</div>${this.renderAnchorLiveRegion()}</div>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-html-viewer': LyraHtmlViewer; } }
