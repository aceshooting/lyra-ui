import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { chevronIcon } from '../../../internal/icons.js';
import { property, query } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { finiteRange } from '../../../internal/numbers.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import { styles } from './scroller.styles.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { scrollEdgePosition } from '../../../internal/scroll-overflow.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_scrollNext, LYRA_DEFAULT_scrollPrevious } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_scrollerLabel } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const ORIENTATION = literalSetConverter<LyraOrientation>(['horizontal', 'vertical'], 'horizontal');

const CONTAINED_KEYS = new Set([
  'Enter',
  ' ',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

export interface LyraScrollerEventMap {
  'lr-scroll': CustomEvent<{
    scrollStart: boolean;
    scrollEnd: boolean;
    scrollLeft: number;
    scrollTop: number;
  }>;
}

/**
 * `<lr-scroller>` — a responsive overflow surface with optional previous
 * and next controls. Content remains in the default slot, so cards, tabs, and
 * any consumer-owned interactive elements retain their own semantics.
 *
 * @customElement lr-scroller
 * @slot - Scrollable content.
 * @event lr-scroll - `detail: { scrollStart: boolean; scrollEnd: boolean; scrollLeft: number;
 *   scrollTop: number }` reports the scroll position and available edges. Scroll-driven emissions
 *   are coalesced through one `requestAnimationFrame` tick, so a fling that fires dozens of native
 *   `scroll` events produces at most one of these per frame.
 * @cssstate focus-visible - The viewport has keyboard focus (it matches `:focus-visible`).
 * @csspart base - The overall scroller layout.
 * @csspart viewport - The native scroll container.
 * @csspart content - The slotted content wrapper.
 * @csspart start-shadow - Logical-start overflow cue.
 * @csspart end-shadow - Logical-end overflow cue.
 * @csspart previous - The previous/start control.
 * @csspart next - The next/end control.
 * @csspart control - Shared part on both `previous` and `next`.
 * @csspart previous-glyph - The chevron icon inside `previous`; points to the inline start (up when vertical).
 * @csspart next-glyph - The chevron icon inside `next`; points to the inline end (down when vertical).
 * @cssprop [--lr-scroller-gap=var(--lr-space-s)] - Space between scrolled items.
 * @cssprop [--lr-scroller-controls-gap=var(--lr-space-xs)] - Space between the viewport and controls.
 * @cssprop [--lr-scroller-control-hover-bg=var(--lr-color-brand-quiet)] - Previous/next hover fill.
 * @cssprop [--lr-scroller-control-active-bg=color-mix(in oklab, var(--lr-scroller-control-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Previous/next pressed fill.
 * @cssprop [--lr-scroller-control-size=var(--lr-size-2rem)] - Control size.
 * @cssprop [--lr-scroller-min-block-size=var(--lr-size-10rem)] - Minimum vertical scroller size.
 * @cssprop [--shadow-color=var(--lr-color-surface)] - Base color of each edge shadow.
 * @cssprop [--shadow-size=var(--lr-size-2rem)] - Inline/block extent of each edge shadow.
 * @cssprop [--lr-scroller-shadow-color=var(--shadow-color)] - Lyra-prefixed shadow-color alias.
 * @cssprop [--lr-scroller-shadow-size=var(--shadow-size)] - Lyra-prefixed shadow-size alias.
 * @cssprop [--lr-scroller-hover-outline-width=var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))] - Outline width of the
 *   mouse-hover preview on `[part="viewport"]`.
 * @cssprop [--lr-scroller-hover-outline-style=solid] - Outline style of the mouse-hover preview on
 *   `[part="viewport"]`.
 * @cssprop [--lr-scroller-hover-outline-color=var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))] - Outline color of the
 *   mouse-hover preview on `[part="viewport"]`. Set to `transparent` to opt out of the hover
 *   treatment entirely.
 * @cssprop [--lr-scroller-hover-outline-offset=var(--lr-focus-ring-offset)] - Offset of the
 *   mouse-hover preview on `[part="viewport"]`.
 * @status stable
 * @since 4.0.0
 */
export class LyraScroller extends LyraElement<LyraScrollerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    scrollNext: LYRA_DEFAULT_scrollNext,
    scrollPrevious: LYRA_DEFAULT_scrollPrevious,
    scrollerLabel: LYRA_DEFAULT_scrollerLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Projects a host-authored `aria-describedby` onto the shadow element that owns the role. */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot?.querySelector<HTMLElement>('[part="viewport"]') ?? null,
  );

  private _orientation: LyraOrientation = 'horizontal';
  /** Scroll axis: `horizontal` scrolls inline, `vertical` scrolls block. An unsupported attribute
   *  value or property write falls back to `horizontal`, and the reflected attribute is repaired to
   *  match, so the rendered axis and the scrolling axis never disagree. */
  @property({ reflect: true, converter: ORIENTATION })
  get orientation(): LyraOrientation {
    return this._orientation;
  }
  set orientation(next: LyraOrientation) {
    const normalized = ORIENTATION.normalizeReflected(this, 'orientation', next);
    const old = this._orientation;
    if (old === normalized) return;
    this._orientation = normalized;
    this.requestUpdate('orientation', old);
  }
  /** Renders previous/next buttons that scroll the viewport along its `orientation`. A horizontal
   *  scroller with controls hides its native scrollbar (touch, wheel, trackpad and keyboard
   *  scrolling remain); a vertical one keeps it. Defaults to `false`. */
  @property({ type: Boolean, reflect: true }) controls = false;
  /** Hides the native scrollbar while preserving scrolling. */
  @property({ type: Boolean, attribute: 'without-scrollbar', reflect: true })
  withoutScrollbar = false;
  /** Removes both visual edge cues while leaving native scrolling untouched. */
  @property({ type: Boolean, attribute: 'without-shadow', reflect: true })
  withoutShadow = false;
  /** Distance in CSS pixels the control buttons scroll per activation; zero, negative or non-finite scrolls 80% of the viewport size. */
  @property({ converter: blankNumberConverter(0), attribute: 'scroll-step' }) scrollStep = 0;
  /** Accessible name of the scroll viewport; the host `aria-label` takes precedence. */
  @property() label = '';
  /** Accessible name of the scroll viewport. A present host aria-label takes precedence. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  // Not reactive: a measurement renders only when it blocks or frees an edge.
  private atStart = false;
  private atEnd = false;
  private measured = false;
  /** Before the first measurement both edges count as reached. */
  private get startBlocked(): boolean { return !this.measured || this.atStart; }
  private get endBlocked(): boolean { return !this.measured || this.atEnd; }
  @query('[part="viewport"]') private viewport?: HTMLElement;
  private readonly scrollerInternals = attachInternalsSafely(this);
  private readonly onViewportFocusChange = (event: FocusEvent): void => {
    const viewport = event.currentTarget as HTMLElement;
    setCustomState(this.scrollerInternals, 'focus-visible', event.type === 'focus' && viewport.matches(':focus-visible'));
  };
  @query('[part="content"]') private content?: HTMLElement;
  private readonly resizeObserver = new OwnedResizeObserver(this, () => this.updateEdges());
  private readonly scrollFrame = new OwnedFrame(this);
  private ownerRealmGeneration = 0;
  private edgeUpdatePending = false;

  constructor() {
    super();
    // An accessor has no field initializer, so the documented default is reflected from here.
    this.requestUpdate('orientation', undefined);
    // A focused previous/next control that an update disables (an edge reached, the measurement
    // reset) or removes (`controls` turned off) hands focus to the viewport instead of dropping it.
    repairControlFocusOnUpdate(this, () => [this.viewport], { siblings: false });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // A reconnect re-arms every remembered target (the first connect has none; firstUpdated arms
    // them) and re-measures, since a disconnect cleared the measurement and an observer may not
    // report an unchanged size, or exist at all.
    this.resizeObserver.resume();
    if (this.hasUpdated) this.scheduleEdgeUpdate();
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.armResizeObserver();
    this.scheduleEdgeUpdate();
  }

  override disconnectedCallback(): void {
    // A removed focused viewport fires no blur.
    setCustomState(this.scrollerInternals, 'focus-visible', false);
    this.resetOwnerRealmWork();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.resetOwnerRealmWork();
  }

  private armResizeObserver(): void {
    if (!this.isConnected) return;
    this.resizeObserver.observe(this);
    if (this.viewport) this.resizeObserver.observe(this.viewport);
    if (this.content) this.resizeObserver.observe(this.content);
  }

  private resetOwnerRealmWork(): void {
    this.ownerRealmGeneration += 1;
    this.edgeUpdatePending = false;
    this.scrollFrame.cancel();
    this.resizeObserver.disconnect();
    this.setMeasurement(false, this.atStart, this.atEnd);
  }

  private scheduleEdgeUpdate(): void {
    const ownerDocument = this.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    if (!ownerWindow || !this.isConnected || this.edgeUpdatePending) return;
    this.edgeUpdatePending = true;
    const generation = this.ownerRealmGeneration;
    ownerWindow.queueMicrotask(() => {
      if (
        this.ownerRealmGeneration !== generation ||
        !this.isConnected ||
        this.ownerDocument !== ownerDocument
      ) {
        return;
      }
      this.edgeUpdatePending = false;
      this.updateEdges();
    });
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('orientation') || changed.has('controls'))
      this.scheduleEdgeUpdate();
  }

  private edgeDetail() {
    // Measured only after a render, which always includes the viewport.
    const viewport = this.viewport!;
    const horizontal = this.orientation !== 'vertical';
    const scrollLeft = viewport.scrollLeft;
    const rtl =
      horizontal &&
      scrollLeft !== 0 &&
      viewport.scrollWidth - viewport.clientWidth > 1 &&
      this.effectiveDirection === 'rtl';
    const { atStart, atEnd } = scrollEdgePosition(viewport, horizontal, rtl);
    return {
      scrollStart: atStart,
      scrollEnd: atEnd,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
    };
  }

  private setMeasurement(measured: boolean, atStart: boolean, atEnd: boolean): void {
    const { startBlocked, endBlocked } = this;
    this.measured = measured;
    this.atStart = atStart;
    this.atEnd = atEnd;
    if (startBlocked !== this.startBlocked || endBlocked !== this.endBlocked) this.requestUpdate();
  }

  private updateEdges = (): void => this.syncEdges(false);

  private syncEdges(emitForPositionChange: boolean): void {
    const detail = this.edgeDetail();
    const changed =
      !this.measured ||
      detail.scrollStart !== this.atStart ||
      detail.scrollEnd !== this.atEnd;
    this.setMeasurement(true, detail.scrollStart, detail.scrollEnd);
    if (changed || emitForPositionChange) this.emit('lr-scroll', detail);
  }

  // One edge read and one `lr-scroll` dispatch per animation frame, however fast `scroll` fires.
  private onScroll = (): void => {
    if (this.scrollFrame.pending) return;
    this.scrollFrame.schedule(() => this.syncEdges(true));
  };

  /** Keys that move or activate the scroller's own viewport and buttons stay inside it, so an
   *  ancestor's roving or activation handler never mistakes them for its own. */
  private onBaseKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event) || event.shiftKey || !CONTAINED_KEYS.has(event.key)) return;
    const origin = event.composedPath()[0];
    if (isElementNode(origin) && origin.getRootNode() === this.renderRoot &&
      (origin === this.viewport || origin.matches('button[part~="control"]'))) {
      event.stopPropagation();
    }
  };

  private onSlotChange = (): void => {
    if (this.content) this.resizeObserver.observe(this.content);
    this.scheduleEdgeUpdate();
  };

  /** `scrollStep` normalized to a finite, non-negative override amount before
   *  `scrollByDirection()`'s `> 0` gate below -- only a positive value overrides the
   *  viewport-percentage-based default there; zero, negative, or non-finite already falls through
   *  to that default via the comparison, so this just makes the normalization explicit instead of
   *  relying on incidental NaN/negative comparison semantics. */
  private get safeScrollStep(): number {
    return finiteRange(this.scrollStep, 0, 0);
  }

  private scrollByDirection(direction: -1 | 1): void {
    const viewport = this.viewport!;
    const horizontal = this.orientation !== 'vertical';
    const step = this.safeScrollStep;
    const amount =
      step > 0
        ? step
        : horizontal
        ? Math.max(1, viewport.clientWidth * 0.8)
        : Math.max(1, viewport.clientHeight * 0.8);
    const physicalDirection =
      horizontal && this.effectiveDirection === 'rtl' ? -direction : direction;
    // `auto` defers to the viewport's computed `scroll-behavior` (smooth by default, an author
    // `::part(viewport)` override otherwise); reduced motion, including an inherited
    // `data-lr-motion="reduce"`, scrolls instantly.
    const behavior = motionScrollBehavior(this, 'auto');
    viewport.scrollBy(
      horizontal
        ? { left: amount * physicalDirection, behavior }
        : { top: amount * direction, behavior }
    );
  }

  private scrollToEdge(edge: 'start' | 'end'): void {
    const viewport = this.viewport!;
    const horizontal = this.orientation !== 'vertical';
    const behavior = motionScrollBehavior(this, 'auto');
    if (horizontal) {
      const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      const rtl = this.effectiveDirection === 'rtl';
      viewport.scrollTo({ left: edge === 'start' ? 0 : rtl ? -max : max, behavior });
    } else {
      viewport.scrollTo({ top: edge === 'start' ? 0 : viewport.scrollHeight, behavior });
    }
  }

  override render(): TemplateResult {
    // A present host `aria-label` attribute wins; an explicit empty one, or an empty
    // `accessibleLabel` with no attribute at all, deliberately blanks the viewport name.
    const authored = this.getAttribute('aria-label');
    const label =
      (hostAriaLabel(this) === '' || (authored === null && this.accessibleLabel === ''))
        ? ''
        : resolveAccessibleName(this, this.label, this.localize('scrollerLabel'));
    // Children are bound flush: the template must not add text that a `white-space: pre*` host
    // context would render as blank lines inside these block containers.
    return html`<div part="base" @keydown=${this.onBaseKeyDown}>${this.controls
        ? html`<button
            part="control previous"
            type="button"
            aria-label=${this.localize('scrollPrevious')}
            ?disabled=${this.startBlocked}
            @click=${() => this.scrollByDirection(-1)}
            @dblclick=${() => this.scrollToEdge('start')}
          ><span part="previous-glyph" aria-hidden="true">${chevronIcon()}</span></button>`
        : nothing}<div class="viewport-wrap"><span
          part="start-shadow"
          aria-hidden="true"
          ?hidden=${this.withoutShadow || this.startBlocked}
        ></span><div
          part="viewport"
          role="region"
          aria-label=${label}
          tabindex="0"
          @focus=${this.onViewportFocusChange}
          @blur=${this.onViewportFocusChange}
          @scroll=${this.onScroll}
        ><div part="content"><slot @slotchange=${this.onSlotChange}></slot></div></div><span
          part="end-shadow"
          aria-hidden="true"
          ?hidden=${this.withoutShadow || this.endBlocked}
        ></span></div>${this.controls
        ? html`<button
            part="control next"
            type="button"
            aria-label=${this.localize('scrollNext')}
            ?disabled=${this.endBlocked}
            @click=${() => this.scrollByDirection(1)}
            @dblclick=${() => this.scrollToEdge('end')}
          ><span part="next-glyph" aria-hidden="true">${chevronIcon()}</span></button>`
        : nothing}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-scroller': LyraScroller;
  }
}
