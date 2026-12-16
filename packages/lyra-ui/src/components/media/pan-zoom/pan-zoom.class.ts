import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { keyed } from 'lit/directives/keyed.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { srOnly } from '../../../internal/a11y.js';
import { safeMediaSrcFor } from '../../../internal/safe-url.js';
import { finiteRange } from '../../../internal/numbers.js';
import { normalizeImageZoom } from '../../../internal/image-zoom.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import type { LyraImageFit } from '../../../internal/image-fit.js';
import { keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { minusIcon, plusIcon } from '../../../internal/icons.js';
import { styles } from './pan-zoom.styles.js';
import { captureViewAnchor, pointerInViewport, restoreViewAnchor, viewportGeometry, type LyraPanZoomPoint, type ViewAnchor } from './pan-zoom-anchor.js';
export type { LyraPanZoomPoint } from './pan-zoom-anchor.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
import type { LyraFrame } from '../../../internal/variants.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_imageViewerFailedToLoad, LYRA_DEFAULT_zoomControls, LYRA_DEFAULT_zoomableFrameLabel } from '../../../internal/default-strings/media.generated.js';
import { LYRA_DEFAULT_pdfViewerCurrentZoom, LYRA_DEFAULT_resetZoom, LYRA_DEFAULT_zoomIn, LYRA_DEFAULT_zoomOut } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraImageFit } from '../../../internal/image-fit.js';
export type { LyraFrame } from '../../../internal/variants.js';

const frameConverter = literalSetConverter<LyraFrame>(['card', 'plain'], 'card');
const fitConverter = literalSetConverter<LyraImageFit>(['actual', 'contain', 'width'], 'actual');

export interface LyraPanZoomEventMap {
  'lr-zoom-change': CustomEvent<{ zoom: number }>;
  'lr-render-error': CustomEvent<{ error: Error }>;
  blur: FocusEvent;
  focus: FocusEvent;
}

/**
 * `<lr-pan-zoom>` — a scrollable frame for inspecting slotted or image content at a bounded zoom
 * level. This is the intentionally renamed home of the original Lyra `lr-zoomable-frame`
 * pan-and-zoom API; `lr-zoomable-frame` now mirrors the iframe-based Web Awesome component.
 *
 * `resetZoom()` returns zoom to 1 while preserving the native scroll offset. `resetView()` also
 * returns the viewport to its origin for consumers that replace the inspected content.
 * `fit` controls the base layout of an image supplied through `src`: `actual` preserves the
 * existing natural-size behavior, while `contain` and `width` size it against the viewport.
 * A definite host block size bounds the viewport, leaving room for the controls. Overflowing
 * `src` images can be panned by mouse drag as well as with native scrolling.
 * The three controls are independently tabbable native buttons in a labelled `group`; they do not
 * claim the arrow-key navigation contract of an ARIA toolbar.
 *
 * @customElement lr-pan-zoom
 * @slot - Content to inspect; when `src` is set, an image is rendered instead.
 * @event lr-zoom-change - A zoom action reached its rendered scale on a connected host. `detail: { zoom }`.
 * @event lr-render-error - The `src` image failed to load. `detail: { error }`.
 * @event {FocusEvent} focus - Relayed once from the scrollable viewport as a bubbling, composed
 *   native event.
 * @event {FocusEvent} blur - Relayed once from the scrollable viewport as a bubbling, composed
 *   native event.
 * @csspart base - The frame wrapper.
 * @csspart viewport - The scrollable viewport.
 * @csspart content - The transformed content wrapper.
 * @csspart error - Localized message shown in place of an image that failed to load.
 * @csspart controls - Labelled group of independently tabbable zoom controls.
 * @csspart zoom-out - Zoom-out button.
 * @csspart zoom-in - Zoom-in button.
 * @csspart reset - Reset-to-100-percent button.
 * @cssprop [--lr-pan-zoom-min-block-size=var(--lr-size-10rem)] - Minimum viewport block size for an intrinsically sized frame.
 * @cssprop [--lr-pan-zoom-zoom=1] - Read-only scale written from `zoom`; set the property instead.
 * @cssprop [--lr-icon-button-bg=var(--lr-color-surface)] - Control background in the resting state.
 * @cssprop [--lr-pan-zoom-control-hover-bg=var(--lr-color-brand-quiet)] - Zoom and reset control
 *   hover background; its active background derives from the same value.
 * @cssprop [--lr-icon-button-active-bg=color-mix(in oklab, var(--lr-icon-button-hover-bg, var(--lr-pan-zoom-control-hover-bg, var(--lr-color-brand-quiet))), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Control background in the pressed state.
 * @cssprop [--lr-icon-button-hover-bg=var(--lr-pan-zoom-control-hover-bg, var(--lr-color-brand-quiet))] - Control background in the hover state.
 * @cssprop [--lr-icon-button-border=var(--lr-border-width-thin) solid var(--lr-color-border)] - Control border in the resting state.
 * @cssprop [--lr-icon-button-active-border=var(--lr-icon-button-hover-border, var(--lr-icon-button-border, var(--lr-border-width-thin) solid var(--lr-color-border)))] - Control border in the pressed state.
 * @cssprop [--lr-icon-button-hover-border=var(--lr-icon-button-border, var(--lr-border-width-thin) solid var(--lr-color-border))] - Control border in the hover state.
 * @cssprop [--lr-icon-button-color=var(--lr-color-text)] - Control foreground color in the resting state.
 * @cssprop [--lr-icon-button-active-color=var(--lr-icon-button-hover-color, var(--lr-icon-button-color, inherit))] - Control foreground color in the pressed state.
 * @cssprop [--lr-icon-button-hover-color=var(--lr-icon-button-color, inherit)] - Control foreground color in the hover state.
 * @cssprop [--lr-icon-button-radius=var(--lr-radius)] - Control corner radius.
 * @status stable
 * @since 8.0.0
 */
export class LyraPanZoom extends LyraElement<LyraPanZoomEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    imageViewerFailedToLoad: LYRA_DEFAULT_imageViewerFailedToLoad,
    pdfViewerCurrentZoom: LYRA_DEFAULT_pdfViewerCurrentZoom,
    resetZoom: LYRA_DEFAULT_resetZoom,
    zoomControls: LYRA_DEFAULT_zoomControls,
    zoomIn: LYRA_DEFAULT_zoomIn,
    zoomOut: LYRA_DEFAULT_zoomOut,
    zoomableFrameLabel: LYRA_DEFAULT_zoomableFrameLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];
  private readonly hostDescription = new HostDescriptionController(
    this, () => this.renderRoot.querySelector<HTMLElement>('[part="viewport"][role="group"]'),
  );

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['assertive'] });
  @state() private failedSrc: string | null = null;
  private mousePan?: {
    id: number;
    image: HTMLImageElement;
    viewport: HTMLElement;
    x: number;
    y: number;
    left: number;
    top: number;
    sx: number;
    sy: number;
  };

  private pendingView?: ViewAnchor | 'center' | 'origin';
  private fittedMode: LyraImageFit = 'contain';
  private dragged = false;

  override disconnectedCallback(): void {
    this.pendingView = undefined;
    this.dragged = false;
    this.endMousePan();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.announcements.adopted();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const view = this.pendingView;
    this.pendingView = undefined;
    const viewport = this.viewportEl;
    if (view && viewport) {
      if (view === 'center') this.scrollCenter(viewport);
      else if (view === 'origin') viewport.scrollTo({ left: 0, top: 0, behavior: 'instant' });
      else restoreViewAnchor(viewport, view);
    }
    const zoom = this.pendingZoomChange;
    this.pendingZoomChange = undefined;
    // A host detached before its update reached no rendered scale.
    if (this.isConnected && zoom !== undefined && zoom === this.zoom) this.emit('lr-zoom-change', { zoom });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const clamped = this.safeZoom;
    if (clamped !== this.zoom) this.zoom = clamped;
    if (changed.has('src')) {
      this.endMousePan();
      this.failedSrc = null;
      this.fittedMode = 'contain';
      if (typeof this.pendingView === 'object') this.pendingView = undefined;
    } else if (changed.has('fit') && this.src && !this.pendingView && this.viewportEl) {
      this.pendingView = captureViewAnchor(this.viewportEl);
    }
  }

  private onImageError(event: Event, src: string): void {
    if (!this.isConnected || event.currentTarget !== this.renderRoot.querySelector('img') ||
        safeMediaSrcFor(this, this.src) !== src || this.failedSrc === src) return;
    this.failedSrc = src;
    this.announcements.announceAssertive(this.localize('imageViewerFailedToLoad'));
    this.emit('lr-render-error', { error: new Error('The image failed to load.') });
  }

  private onImagePointerDown(event: PointerEvent): void {
    this.dragged = false;
    if (event.defaultPrevented || event.pointerType !== 'mouse' || event.button !== 0 || this.mousePan) return;
    const viewport = this.viewportEl;
    const image = event.currentTarget as HTMLImageElement;
    if (!viewport || (viewport.scrollWidth <= viewport.clientWidth && viewport.scrollHeight <= viewport.clientHeight)) return;
    if (!capturePointer(image, event.pointerId)) return;
    // Pointer travel is in client pixels; scrolling is in layout pixels, which a CSS transform on
    // an ancestor scales.
    const { sx, sy } = viewportGeometry(viewport);
    this.mousePan = {
      id: event.pointerId,
      image,
      viewport,
      x: event.clientX,
      y: event.clientY,
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
      sx,
      sy,
    };
    image.setAttribute('data-panning', '');
  }

  private onImagePointerMove(event: PointerEvent): void {
    const pan = this.mousePan;
    if (!pan || pan.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - pan.x, event.clientY - pan.y) >= 3) this.dragged = true;
    pan.viewport.scrollTo({
      left: pan.left + (pan.x - event.clientX) / pan.sx,
      top: pan.top + (pan.y - event.clientY) / pan.sy,
      behavior: 'instant',
    });
  }

  private onImagePointerEnd(event: PointerEvent): void {
    if (this.mousePan?.id === event.pointerId) this.endMousePan();
  }

  private endMousePan(): void {
    const pan = this.mousePan;
    if (!pan) return;
    this.mousePan = undefined;
    pan.image.removeAttribute('data-panning');
    releasePointer(pan.image, pan.id);
  }

  /** Current zoom multiplier (default 1); reflects to the `zoom` attribute. Out-of-range and
   *  non-finite values are clamped into `minZoom`-`maxZoom` on update, so both the property and
   *  reflected attribute always read back the active bounded scale. */
  @property({ converter: blankNumberConverter(1), reflect: true }) zoom = 1;
  private pendingZoomChange?: number;
  /** Smallest allowed zoom multiplier (default 0.5). */
  @property({ converter: blankNumberConverter(0.5), attribute: 'min-zoom' }) minZoom = 0.5;
  /** Largest allowed zoom multiplier (default 4). */
  @property({ converter: blankNumberConverter(4), attribute: 'max-zoom' }) maxZoom = 4;
  /** Zoom change applied by each zoom-in or zoom-out action (default 0.25). */
  @property({ converter: blankNumberConverter(0.25), attribute: 'zoom-step' }) zoomStep = 0.25;
  /** Clicking a source image toggles its fitted view and actual size around the pointer.
   * Enter on the viewport toggles at its center. Mouse drags still pan. */
  @property({ type: Boolean, attribute: 'click-to-zoom', reflect: true }) clickToZoom = false;
  /** Omits the built-in zoom controls while preserving viewport keyboard zoom and scrolling. */
  @property({ type: Boolean, attribute: 'without-controls', reflect: true }) withoutControls = false;
  private _frame: LyraFrame = 'card';
  /** Viewport treatment. Plain removes the background, border, and rounding. An unsupported value
   *  falls back to `card`, and a stale reflected attribute is repaired. */
  @property({ converter: frameConverter, reflect: true })
  get frame(): LyraFrame {
    return this._frame;
  }
  set frame(value: LyraFrame) {
    const old = this._frame;
    this._frame = frameConverter.normalizeReflected(this, 'frame', value);
    this.requestUpdate('frame', old);
  }
  private _fit: LyraImageFit = 'actual';
  /** Base image sizing policy. The default preserves the natural-size behavior of this frame. An
   *  unsupported value falls back to `actual`, and a stale reflected attribute is repaired. */
  @property({ converter: fitConverter, reflect: true })
  get fit(): LyraImageFit {
    return this._fit;
  }
  set fit(value: LyraImageFit) {
    const old = this._fit;
    this._fit = fitConverter.normalizeReflected(this, 'fit', value);
    this.requestUpdate('fit', old);
  }
  /** URL of an image to inspect inside the frame; empty (default) shows only the slotted content. */
  @property() src = '';
  /** Alternative text for the `src` image. Empty (default) marks it decorative. */
  @property() alt = '';
  /** Names the focusable viewport, like a host `aria-label` (an empty or blank value uses the default); defaults to a localized purpose name. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  private get safeMinZoom(): number {
    return finiteRange(this.minZoom, 0.5, 0.01, 1000);
  }

  private get safeMaxZoom(): number {
    return finiteRange(this.maxZoom, 4, this.safeMinZoom, 1000);
  }

  private get safeZoomStep(): number {
    return finiteRange(this.zoomStep, 0.25, 0.01, 1000);
  }

  private get safeZoom(): number {
    return normalizeImageZoom(this.zoom, this.minZoom, this.maxZoom);
  }

  private setZoom(value: number, quantize = true): void {
    const min = this.safeMinZoom;
    const max = this.safeMaxZoom;
    const step = this.safeZoomStep;
    const stepped = quantize ? Math.round(Math.round(value / step) * step * 100) / 100 : value;
    const next = Math.min(max, Math.max(min, stepped));
    if (next === this.zoom) return;
    // An out-of-range stored value already renders clamped: syncing it to the same rendered scale
    // is not a zoom change, so it fires no event. Neither does an action on a detached host, whose
    // first render or reconnection would otherwise report it.
    if (this.isConnected && next !== this.safeZoom) this.pendingZoomChange = next;
    this.zoom = next;
  }

  /** Sets a bounded zoom multiplier around a point in viewport CSS pixels, defaulting to center
   * (also used when the point cannot be read). Set fit in the same update to apply both changes
   * around the same point. */
  zoomTo(zoom: number, point?: LyraPanZoomPoint): void {
    const viewport = this.viewportEl;
    this.pendingView = viewport ? captureViewAnchor(viewport, point) : undefined;
    this.setZoom(normalizeImageZoom(zoom, this.minZoom, this.maxZoom), false);
    if (this.pendingView && !this.isUpdatePending) this.requestUpdate();
  }

  /** Centers the native scroll ranges without changing zoom or fit. */
  centerView(): void {
    const viewport = this.viewportEl;
    if (this.isUpdatePending || !viewport) this.pendingView = 'center';
    else this.scrollCenter(viewport);
  }

  private scrollCenter(viewport: HTMLElement): void {
    const direction = this.effectiveDirection === 'rtl' ? -1 : 1;
    viewport.scrollTo({ left: direction * (viewport.scrollWidth - viewport.clientWidth) / 2,
      top: (viewport.scrollHeight - viewport.clientHeight) / 2, behavior: 'instant' });
  }

  private toggleImageFit(point?: LyraPanZoomPoint): void {
    if (this.fit === 'actual') this.fit = this.fittedMode;
    else {
      this.fittedMode = this.fit;
      this.fit = 'actual';
    }
    this.zoomTo(1, point);
  }

  private onImageClick(event: MouseEvent): void {
    // The click that ends a drag consumes the drag marker, so a later click without its own
    // pointerdown (assistive technology, `click()`) is never suppressed by an old drag.
    const dragged = this.dragged;
    this.dragged = false;
    if (!this.clickToZoom || event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
      event.metaKey || event.altKey || event.shiftKey || (dragged && event.detail !== 0) || !this.viewportEl) return;
    this.toggleImageFit(event.detail === 0 ? undefined : pointerInViewport(this.viewportEl, event));
  }

  /** Raises `zoom` by one `zoomStep`, snapped to the step grid and clamped to `maxZoom`. */
  zoomIn(): void {
    this.setZoom(this.safeZoom + this.safeZoomStep);
  }

  /** Lowers `zoom` by one `zoomStep`, snapped to the step grid and clamped to `minZoom`. */
  zoomOut(): void {
    this.setZoom(this.safeZoom - this.safeZoomStep);
  }

  /** Sets `zoom` back to 1 (within `minZoom`-`maxZoom`) and keeps the current scroll offset. */
  resetZoom(): void {
    // Reset is a semantic 100% destination, not another relative zoom step. It remains bounded by
    // min/max, but a step such as 0.3 must not quantize 1 down to 0.9.
    this.setZoom(1, false);
  }

  /** Sets `zoom` back to 1 and scrolls the viewport to its origin. */
  resetView(): void {
    this.resetZoom();
    const viewport = this.viewportEl;
    if (this.isUpdatePending || !viewport) this.pendingView = 'origin';
    else viewport.scrollTo({ left: 0, top: 0, behavior: 'instant' });
  }

  private get viewportEl(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part="viewport"]') ?? null;
  }

  /** Focus the scrollable viewport — the element that owns this component's keyboard zoom. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.viewportEl?.focus(options);
  }

  /** Blur the scrollable viewport. */
  override blur(): void {
    this.viewportEl?.blur();
  }

  /** Activate the scrollable viewport, so a host-level `.click()` is not a silent no-op. */
  override click(): void {
    this.viewportEl?.click();
  }

  private onViewportFocus = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private onViewportBlur = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private onViewportKeyDown = (event: KeyboardEvent): void => {
    if (
      event.defaultPrevented || shouldIgnoreNavigationKey(event) ||
      keyEventOwnedByInnerControl(event, { container: this })
    ) return;
    if (event.key === 'Enter' && this.clickToZoom && !event.shiftKey &&
        event.composedPath()[0] === this.viewportEl && this.renderRoot.querySelector('img')) {
      event.preventDefault();
      if (!event.repeat) this.toggleImageFit();
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      this.zoomIn();
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      this.zoomOut();
    } else if (event.key === '0') {
      event.preventDefault();
      this.resetZoom();
    }
  };

  constructor() {
    super();
    // Focus moves to the remaining buttons at a zoom limit, or to the viewport when they are removed.
    repairControlFocusOnUpdate(this, () => [this.viewportEl]);
  }

  override render(): TemplateResult {
    const zoom = this.safeZoom;
    const viewportLabel = resolveAccessibleName(this, this.localize('zoomableFrameLabel'))!;
    const safeSrc = safeMediaSrcFor(this, this.src);
    return html`<div part="base">
      <div
        part="viewport"
        data-fit=${this.fit}
        ?data-image=${safeSrc !== null && this.failedSrc !== safeSrc}
        role="group"
        aria-keyshortcuts=${this.clickToZoom && safeSrc && this.failedSrc !== safeSrc ? 'Enter' : nothing}
        aria-label=${viewportLabel}
        tabindex="0"
        @keydown=${this.onViewportKeyDown}
        @focus=${this.onViewportFocus}
        @blur=${this.onViewportBlur}
      >
        ${safeSrc && this.failedSrc === safeSrc
          ? html`<div part="error">${this.localize('imageViewerFailedToLoad')}</div>`
          : nothing}
        <div
          part="content"
          data-zoom=${String(zoom)}
          style=${styleMap({ '--lr-pan-zoom-zoom': String(zoom) })}
        >
          ${safeSrc
            ? this.failedSrc === safeSrc
              ? nothing
              : keyed(safeSrc, html`<img
                  src=${safeSrc}
                  alt=${this.alt}
                  draggable="false"
                  @error=${(event: Event) => this.onImageError(event, safeSrc)}
                  @click=${this.onImageClick}
                  @pointerdown=${this.onImagePointerDown}
                  @pointermove=${this.onImagePointerMove}
                  @pointerup=${this.onImagePointerEnd}
                  @pointercancel=${this.onImagePointerEnd}
                  @lostpointercapture=${this.onImagePointerEnd}
                />`)
            : html`<slot></slot>`}
        </div>
      </div>
      ${this.withoutControls ? nothing : html`<div part="controls" role="group" aria-label=${this.localize('zoomControls')}>
        <button part="zoom-out" type="button" aria-label=${this.localize('zoomOut')} ?disabled=${zoom <= this.safeMinZoom} @click=${() => this.zoomOut()}>${minusIcon()}</button>
        <button part="reset" type="button" @click=${() => this.resetZoom()}>
          <span class="sr-only">${this.localize('resetZoom')} </span><span>${this.localize('pdfViewerCurrentZoom', undefined, {
            percent: getNumberFormat(this.effectiveLocale).format(Math.round(zoom * 100)),
          })}</span>
        </button>
        <button part="zoom-in" type="button" aria-label=${this.localize('zoomIn')} ?disabled=${zoom >= this.safeMaxZoom} @click=${() => this.zoomIn()}>${plusIcon()}</button>
      </div>`}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-pan-zoom': LyraPanZoom;
  }
}
