import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { isRtl } from '../../../internal/rtl.js';
import { layoutAxisExtent, layoutScale } from '../../../internal/layout-scale.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { observeReducedMotion } from '../../../internal/motion-observer.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { chevronIcon } from '../../../internal/icons.js';
import { property, query, state } from 'lit/decorators.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import {
  isAccessibilitySubtreeExcluded,
  isAccessibilityVisible,
  isAccessibilityVisibilityHidden,
} from '../../../internal/accessibility-exposure.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';
import { collectInitialSlotAssignment, futureSlotElements } from '../../../internal/initial-slot-collection.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteDuration, finiteInteger } from '../../../internal/numbers.js';
import { DebounceController } from '../../../internal/debounce-controller.js';
import { keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import { containsNestedInteractive } from '../../../internal/nested-interactive.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { OwnedMutationObserver, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { armClickSuppression, capturePointer, consumeSuppressedClick, releasePointer } from '../../../internal/pointer-capture.js';
import { SlottedOverlayController } from '../../../internal/slotted-overlay-controller.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import {
  horizontalOrientationConverter,
  type LyraOrientation,
} from '../../../internal/shared-unions.js';
import { tag } from '../../../internal/prefix.js';
import { styles } from './carousel.styles.js';
import { appendLoopClones, loopCloneFor } from './carousel-loop.js';
import type { LyraCarouselItem } from './carousel-item.class.js';
import { blankNumberConverter, repairReflectedNumber } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_carousel, LYRA_DEFAULT_carouselGoTo, LYRA_DEFAULT_carouselIndicators, LYRA_DEFAULT_carouselLabel, LYRA_DEFAULT_carouselPauseRotation, LYRA_DEFAULT_carouselResumeRotation, LYRA_DEFAULT_carouselSlide, LYRA_DEFAULT_carouselSlideAnnouncement, LYRA_DEFAULT_carouselSlideAnnouncementSeparator, LYRA_DEFAULT_carouselSlidePosition, LYRA_DEFAULT_carouselViewport } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_next, LYRA_DEFAULT_previous } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

interface SlideSnapshot {
  inert: boolean;
  role: string | null;
  label: string | null;
  roleDescription: string | null;
  ariaHidden: string | null;
}

interface RestingSlide {
  element: HTMLElement;
  index: number;
  cloneSide?: 'before' | 'after';
}

type CarouselChangeOrigin = 'manual' | 'autoplay';

/** Viewport measurements shared by every slide offset taken in one pass. */
interface AxisGeometry {
  viewportRect: DOMRect;
  padding: number;
  scale: { x: number; y: number };
  vertical: boolean;
  rtl: boolean;
}

export type LyraCarouselOrientation = LyraOrientation;

/** How long scrolling must stay idle before publishing the new slide. */
const SCROLL_SETTLE_MS = 120;

const CAROUSEL_MANAGED_SLIDE_ATTRIBUTES = new Set([
  'aria-hidden',
  'aria-label',
  'aria-roledescription',
  'hidden',
  'inert',
  'role',
]);
/** Marks the slides the stylesheet moves behind the last one while a looping page runs past the end. */
const WRAPPED_SLIDE = 'data-carousel-wrapped';
/** Set only while a slide changes place, so that a transition of its own does not animate the move. */
const PLACING_SLIDE = 'data-carousel-placing';
/** Set on a copy that stands in the own place of a wrapped slide, or that is hidden meanwhile. */
const COPY_STATE = 'data-copy-state';
const SLIDE_SNAPSHOT_KEYS = [
  'inert',
  'role',
  'label',
  'roleDescription',
  'ariaHidden',
] as const satisfies readonly (keyof SlideSnapshot)[];

export interface LyraCarouselEventMap {
  'lr-slide-change': CustomEvent<{ index: number; slide: HTMLElement }>;
}

/**
 * `<lr-carousel>` — a scroll-snap carousel for arbitrary slotted content. Its Web Awesome and
 * Shoelace-compatible surface supports optional navigation and pagination, multiple slides per
 * page, horizontal or vertical movement, autoplay, looping, and opt-in mouse dragging.
 * Manual active-page changes are announced through a pre-mounted light-DOM live region even while
 * autoplay is enabled. Only timer-driven advances stay silent, and neither initial connection nor
 * reconnection replays the current page. Changes made while the carousel or a composed ancestor is
 * accessibility-hidden stay silent. Subtree-pruned slide content is omitted; a visibility-hidden
 * wrapper may still expose a descendant that explicitly restores visibility. Forwarding slots
 * contribute their flattened assigned content; their fallback contributes only when the slot has
 * no direct assignment, even when an assignment is itself accessibility-hidden. The localized
 * `carouselSlideAnnouncement` and `carouselSlideAnnouncementSeparator` messages control the order,
 * punctuation, and separation of spoken position/content summaries.
 * Assigned slide semantics remain author-owned after connection: later `role`, `aria-label`,
 * `aria-roledescription`, `hidden`, `inert`, and `aria-hidden` changes persist through carousel
 * updates. Off-page slides are temporarily inert and aria-hidden, then regain their retained
 * author state when visible, unassigned, or disconnected.
 * Loop endcaps snapshot only side-effect-free plain HTML and stay synchronized with light-DOM
 * mutations. Slides containing custom elements or customized built-ins, media/resources, form
 * state, scripts, styles, dialogs, popovers, shadow hosts, or non-HTML descendants use their original element for wrap alignment instead, so loop mode never
 * duplicates component lifecycles, network/playback owners, or stateful controls.
 *
 * @customElement lr-carousel
 * @slot - Slide elements in navigation order. Assigned elements with the native hidden attribute are skipped.
 * @slot next-icon - Optional decorative next-navigation icon. Its flattened subtree remains
 *   visible but is inert and hidden from assistive technology; the native button is the action.
 * @slot previous-icon - Optional decorative previous-navigation icon, with the same inert visual
 *   content contract as `next-icon`.
 * @event lr-slide-change - Active slide changed. `detail: { index, slide }`. Also fires when a
 *   page-size change, an insertion, a removal, or a native visibility change moves the active slide
 *   or changes its index; the slide that was active keeps the selection while a page can still
 *   start there. It fires once every slide's state is applied.
 *   Not fired when a consumer sets `currentSlide` directly to an out-of-range value; the
 *   assignment is clamped silently.
 * @attr {number} currentSlide - Web Awesome compatibility alias for `current-slide`; HTML
 *   normalizes it to `currentslide` at runtime. When both are present initially,
 *   `current-slide` wins.
 * @csspart base - Compatibility name for the carousel landmark; use `carousel`.
 * @csspart carousel - The carousel landmark. It is the same node as `base`.
 * @csspart scroll-container - The keyboard-focusable scroll-snap viewport. Arrow/Home/End
 *   navigation leaves descendant editors and interactive controls in charge of their own keys.
 * @csspart track - Lyra extension wrapping the slotted slides and eligible inert loop snapshots.
 * @csspart controls - Lyra extension wrapping enabled navigation and pagination.
 * @csspart autoplay-button - Pauses or resumes automatic rotation.
 * @csspart navigation - The previous/next navigation wrapper.
 * @csspart navigation-button - Shared navigation button part.
 * @csspart navigation-button-previous - Previous navigation button.
 * @csspart navigation-button-next - Next navigation button.
 * @csspart navigation-button--previous - Shoelace name for the previous navigation button.
 * @csspart navigation-button--next - Shoelace name for the next navigation button.
 * @csspart previous-glyph - Wrapper around the previous-icon slot (default: a chevron icon); mirrored under RTL.
 * @csspart next-glyph - Wrapper around the next-icon slot (default: a chevron icon); mirrored under RTL.
 * @csspart pagination - The pagination wrapper.
 * @csspart pagination-item - A pagination button.
 * @csspart pagination-item-active - The active pagination button.
 * @csspart pagination-item--active - Shoelace name for the active pagination button.
 * @csspart indicator-dot - Compact visible dot inside a pagination button.
 * @cssprop [--lr-carousel-gap=var(--lr-space-s)] - Space between viewport and controls.
 * @cssprop [--lr-carousel-controls-gap=var(--lr-space-s)] - Control spacing, defaulting to the control row and allocation.
 * @cssprop [--lr-carousel-indicator-current-border-width=var(--lr-border-width-thick)] - Border width of the current indicator.
 * @cssprop [--aspect-ratio=16/9] - Aspect ratio inherited by each slide.
 * @cssprop --scroll-hint - Logical padding that reveals the nearest adjacent slides.
 * @cssprop [--slide-gap=var(--lr-space-m)] - Gap between slides.
 * @cssprop [--lr-carousel-indicator-current-bg=var(--lr-color-brand-quiet)] - Active dot fill.
 * @cssprop [--lr-carousel-indicator-current-border-color=var(--lr-color-brand)] - Active dot border.
 * @cssprop [--lr-carousel-navigation-hover-bg=var(--lr-color-brand-quiet)] - Navigation hover background.
 * @cssprop [--lr-carousel-navigation-hover-border-color=var(--lr-color-brand)] - Navigation hover border.
 * @cssprop --lr-carousel-navigation-active-bg - Navigation pressed background; defaults to the
 *   brand-quiet active mix.
 * @cssprop [--lr-carousel-navigation-active-border-color=var(--lr-color-brand)] - Navigation pressed border.
 * @cssprop [--lr-carousel-pagination-hover-bg=var(--lr-color-brand-quiet)] - Pagination-dot hover background.
 * @cssprop [--lr-carousel-pagination-hover-border-color=var(--lr-color-brand)] - Pagination-dot hover border.
 * @cssprop --lr-carousel-pagination-active-bg - Pagination-dot pressed background; defaults to the
 *   brand-quiet active mix.
 * @cssprop [--lr-carousel-pagination-active-border-color=var(--lr-color-brand)] - Pagination-dot pressed border.
 *   The four pagination pointer hooks paint resting dots; the current dot keeps its
 *   `--lr-carousel-indicator-current-*` paint under hover and deepens from that fill while pressed.
 * @cssprop --lr-carousel-slide-basis - Compatibility override for the computed per-page basis.
 * @cssprop [--lr-carousel-scroll-container-hover-outline-width=var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))] -
 *   Outline width of the mouse-hover preview on `[part="scroll-container"]`.
 * @cssprop [--lr-carousel-scroll-container-hover-outline-style=solid] - Outline style of the
 *   mouse-hover preview on `[part="scroll-container"]`.
 * @cssprop [--lr-carousel-scroll-container-hover-outline-color=var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))] -
 *   Outline color of the mouse-hover preview on `[part="scroll-container"]`. Set to `transparent`
 *   to opt out of the hover treatment entirely.
 * @cssprop [--lr-carousel-scroll-container-hover-outline-offset=var(--lr-focus-ring-offset)] -
 *   Offset of the mouse-hover preview on `[part="scroll-container"]`.
 * @status stable
 * @since 4.0.0
 */
export class LyraCarousel extends LyraElement<LyraCarouselEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    carousel: LYRA_DEFAULT_carousel,
    carouselGoTo: LYRA_DEFAULT_carouselGoTo,
    carouselIndicators: LYRA_DEFAULT_carouselIndicators,
    carouselLabel: LYRA_DEFAULT_carouselLabel,
    carouselPauseRotation: LYRA_DEFAULT_carouselPauseRotation,
    carouselResumeRotation: LYRA_DEFAULT_carouselResumeRotation,
    carouselSlide: LYRA_DEFAULT_carouselSlide,
    carouselSlideAnnouncement: LYRA_DEFAULT_carouselSlideAnnouncement,
    carouselSlideAnnouncementSeparator: LYRA_DEFAULT_carouselSlideAnnouncementSeparator,
    carouselSlidePosition: LYRA_DEFAULT_carouselSlidePosition,
    carouselViewport: LYRA_DEFAULT_carouselViewport,
    next: LYRA_DEFAULT_next,
    previous: LYRA_DEFAULT_previous,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Projects a host-authored `aria-describedby` onto the shadow element that owns the role. */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot?.querySelector<HTMLElement>('[part~="carousel"]') ?? null,
  );

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.stopAutoplay();
    this.visibilityDocument?.removeEventListener(
      'visibilitychange',
      this.onVisibilityChange
    );
    if (this.isConnected) {
      this.visibilityDocument = this.ownerDocument;
      this.visibilityDocument.addEventListener(
        'visibilitychange',
        this.onVisibilityChange
      );
      this.restartAutoplay();
    } else {
      this.visibilityDocument = undefined;
    }
  }

  static override get observedAttributes(): string[] {
    // Web Awesome publishes the mixed-case `currentSlide` spelling. HTML normalizes that token to
    // lowercase before custom-element observation, while Lyra keeps `current-slide` canonical.
    return [...new Set([...super.observedAttributes, 'currentslide'])];
  }

  private _currentSlide = 0;
  private _pagination = false;
  private _slides = 0;
  private participatingSlides: HTMLElement[] = [];
  private initialChange?: { index: number; slide: HTMLElement };

  /** Zero-based start of the active page among slides without the native hidden attribute.
   * @default 0 */
  @property({ converter: blankNumberConverter(0), attribute: 'current-slide', reflect: true })
  get currentSlide(): number {
    return this._currentSlide;
  }
  set currentSlide(value: number) {
    this.setCurrentSlideState(value);
  }

  /** Wraps around at either end instead of stopping at the first and last page.
   * @default false */
  @property({ type: Boolean, reflect: true }) loop = false;
  /** Advances automatically; pauses on hover, focus, dragging, hidden documents and reduced motion.
   * Without `loop` it stops at the final page and resumes once the carousel leaves that page.
   * @default false */
  @property({ type: Boolean, reflect: true }) autoplay = false;
  /** Milliseconds between automatic advances, at least 1000; an empty attribute restores the default.
   * @default 3000 */
  @property({ attribute: 'autoplay-interval', useDefault: true, converter: blankNumberConverter(3000) })
  autoplayInterval = 3000;
  /** Whether previous and next buttons are rendered.
   * @default false */
  @property({ type: Boolean, reflect: true }) navigation = false;

  /** Whether page indicators are rendered.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get pagination(): boolean {
    return this._pagination;
  }
  set pagination(value: boolean) {
    this.setPaginationState(Boolean(value));
  }

  /** Scroll axis of the slides.
   * @default 'horizontal' */
  @property({ reflect: true, useDefault: true, converter: horizontalOrientationConverter })
  orientation: LyraCarouselOrientation = 'horizontal';
  /** Lets a mouse drag scroll the slides.
   * @default false */
  @property({ type: Boolean, attribute: 'mouse-dragging', reflect: true })
  mouseDragging = false;
  /** Slides visible at once.
   * @default 1 */
  @property({ converter: blankNumberConverter(1), attribute: 'slides-per-page', useDefault: true }) slidesPerPage = 1;
  /** Slides advanced by one previous or next step.
   * @default 1 */
  @property({ converter: blankNumberConverter(1), attribute: 'slides-per-move', useDefault: true }) slidesPerMove = 1;
  /** Live count of assigned slides without the native hidden attribute.
   * @default 0 */
  get slides(): number {
    return this._slides;
  }
  /** Accessible name for the carousel region; falls back to the localized default when unset. */
  @property({ attribute: 'aria-label' }) private hostAccessibleLabel:
    | string
    | null = null;

  @query('slot:not([name])') private slideSlot?: HTMLSlotElement;
  @query('[part~="scroll-container"]') private viewport?: HTMLElement;
  @query('.scroll-hint-probe') private scrollHintProbe?: HTMLElement;
  @query('[data-clone-set="before"]') private beforeClones?: HTMLElement;
  @query('[data-clone-set="after"]') private afterClones?: HTMLElement;

  private timer?: number;
  private timerWindow?: Window;
  private reduceMotion = false;
  private stopMotionWatch?: () => void;
  private visibilityDocument?: Document;
  private readonly snapshots = new Map<HTMLElement, SlideSnapshot>();
  private readonly appliedSnapshots = new WeakMap<
    HTMLElement,
    SlideSnapshot
  >();
  /** The scroll-settle debounce: every `scroll` event restarts it, and the slide the viewport came
   *  to rest on is published once the stream goes quiet. Scheduled on -- and cancelled through --
   *  the realm this carousel lives in at the time, so one adopted into another document neither
   *  leaves a task behind on the old realm nor loses the ability to cancel the new one. */
  private readonly scrollSettle = new DebounceController<void>(
    SCROLL_SETTLE_MS,
    () => this.settleScrolledSlide(false),
    () => this.ownerDocument.defaultView,
  );
  /** The index a settled user scroll is being adopted as; its own update must not realign. */
  private adoptingScrolledIndex?: number;
  private hasAlignedOnce = false;
  private alignIndex?: number;
  private alignTarget?: HTMLElement;
  /** Scroll position of the last `scrollend` that stopped short of `alignTarget`. */
  private alignMissedAt?: number;
  private requestedBehavior?: ScrollBehavior;
  private loopSide?: 'before' | 'after';
  private loopClonesDirty = true;
  private pointerInteracting = false;
  @state() private rotationPaused = false;
  private focusInteracting = false;
  /** Whether a menu or popover opened from slide content is open -- it keeps autoplay paused. */
  private readonly slideOverlay = new SlottedOverlayController(this, () =>
    this.renderRoot?.querySelector<HTMLSlotElement>('slot:not([name])')
  );
  private slideOverlayWasOpen = false;
  private dragPointerId?: number;
  private dragStillValid?: (moving: boolean) => boolean;
  private dragResize?: OwnedResizeObserver;
  private dragStartCoordinate = 0;
  private dragStartScroll = 0;
  private dragScale = 1;
  private dragMoved = false;
  private readonly gestureKey = nextId('carousel-gesture');
  private releaseClickSuppression?: () => void;
  private readonly announcementSink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private announcementsArmed = false;
  private changeOrigin: CarouselChangeOrigin = 'manual';
  private manualPending = false;
  private lastFocusedSlide?: HTMLElement;
  private readonly passiveTakeOver = { handleEvent: () => this.takeOverViewport(), passive: true };
  private snapFrame?: OwnedFrame;

  constructor() {
    super();
    repairControlFocusOnUpdate(this, () => [
      ...this.renderRoot.querySelectorAll<HTMLElement>('[part~="navigation-button"]'),
      ...this.renderRoot.querySelectorAll<HTMLElement>('button'),
      this.renderRoot.querySelector<HTMLElement>('[part="scroll-container"]'),
    ]);
    // Accessor-backed defaults do not pass through a class-field setter. Seed their first
    // reflection explicitly so the accessor-backed reactive defaults honor the same
    // contract as ordinary Lit fields without duplicating their state.
    this.requestUpdate('currentSlide', undefined);
    this.requestUpdate('pagination', undefined);
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null
  ): void {
    if (name === 'currentslide') {
      if (oldValue !== newValue) {
        this.currentSlide = finiteInteger(Number(newValue ?? 0), 0);
      }
      return;
    }
    super.attributeChangedCallback(name, oldValue, newValue);
    if (
      name === 'current-slide' &&
      newValue === null &&
      oldValue !== newValue &&
      this.hasAttribute('currentslide')
    ) {
      this.currentSlide = finiteInteger(Number(this.getAttribute('currentslide')), 0);
    }
  }

  override connectedCallback(): void {
    // Attribute reaction order follows author order. Make the canonical Lyra spelling win on the
    // initial dual-spelling case regardless of how the two attributes were ordered in markup.
    if (!this.hasUpdated && this.hasAttribute('current-slide')) {
      this.currentSlide = finiteInteger(Number(this.getAttribute('current-slide')), 0);
    }
    super.connectedCallback();
    this.announcementsArmed = false;
    this.manualPending = false;
    this.reduceMotion = prefersReducedMotion(this);
    this.stopMotionWatch = observeReducedMotion(this, this.onMotionPreferenceChange);
    this.visibilityDocument = this.ownerDocument;
    this.visibilityDocument.addEventListener(
      'visibilitychange',
      this.onVisibilityChange
    );
    this.armSlideContentObserver();
    this.restartAutoplay();
    if (this.hasUpdated) {
      this.queueOwnerMicrotask(() => {
        if (!this.isConnected) return;
        this.handleSlidesChanged();
      });
    }
  }

  override disconnectedCallback(): void {
    this.initialChange = undefined;
    this.announcementsArmed = false;
    this.manualPending = false;
    this.cancelDrag(false);
    this.stopAutoplay();
    this.cancelScrollSettle();
    this.restoreSnapping();
    this.releaseClickSuppression?.();
    this.releaseClickSuppression = undefined;
    this.pointerInteracting = false;
    this.focusInteracting = false;
    this.hasAlignedOnce = false;
    this.adoptingScrolledIndex = undefined;
    this.clearAlignment();
    this.stopMotionWatch?.();
    this.stopMotionWatch = undefined;
    this.visibilityDocument?.removeEventListener(
      'visibilitychange',
      this.onVisibilityChange
    );
    this.visibilityDocument = undefined;
    this.contentObserver.clear();
    this.participatingSlides = [];
    this.restoreSlides();
    this.lastFocusedSlide = undefined;
    super.disconnectedCallback();
  }

  private readonly contentObserver = new OwnedMutationObserver(this, (records) =>
    this.onContentMutation(records)
  );

  private onContentMutation(records: MutationRecord[]): void {
    if (records.some(record => record.attributeName === 'hidden' && this.snapshots.has(record.target as HTMLElement))) {
      this.handleSlidesChanged(true);
      return;
    }
    const snapshotChanged = records.some((record) => {
      if (record.target === this) return record.type !== 'attributes';
      if (record.attributeName === WRAPPED_SLIDE || record.attributeName === PLACING_SLIDE) return false;
      if (
        record.type !== 'attributes' ||
        // An attributes record always names its attribute.
        !CAROUSEL_MANAGED_SLIDE_ATTRIBUTES.has(record.attributeName!)
      ) {
        return this.loop;
      }
      const slide = record.target as HTMLElement;
      const snapshot = this.snapshots.get(slide);
      if (snapshot) return this.adoptChanges(slide, snapshot);
      // A managed attribute on slide CONTENT (not a slide) still changes what a loop clone copies.
      return this.loop && slide.parentNode !== this;
    });
    if (!snapshotChanged) return;
    if (this.loop) this.loopClonesDirty = true;
    // Mutation observers run before slotchange, so a host child-list change is reconciled by the
    // slotchange that follows (against the slide that was active), never clamped here first.
    this.syncSlides(false);
    this.requestUpdate();
  }

  /** Looping clones copy slide content, so only `loop` needs the unfiltered subtree. */
  private armSlideContentObserver(): void {
    this.contentObserver.clear();
    if (!this.isConnected) return;
    if (this.loop) {
      this.contentObserver.observe(this, {
        attributes: true,
        characterData: true,
        childList: true,
        subtree: true,
      });
      return;
    }
    this.contentObserver.observe(this, { childList: true });
    for (const slide of this.snapshots.keys()) this.observeSlideAttributes(slide);
  }

  private observeSlideAttributes(slide: HTMLElement): void {
    this.contentObserver.observe(slide, {
      attributes: true,
      attributeFilter: [...CAROUSEL_MANAGED_SLIDE_ATTRIBUTES],
    });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.slideSlot) {
      // Rendering can already shrink the track by removing the wrapped translation.
      if (changed.has('loop') && this.hasAlignedOnce && this.viewport) this.deferSnapping(this.viewport, true);
      const normalized = this.normalizedIndex();
      if (this.currentSlide !== normalized) {
        // A bare `currentSlide` write is clamped silently (no event on a direct set, matching
        // this component's existing contract). A `slidesPerPage` change that pushes the active
        // slide out of range is a sibling-property correction, not a direct set, so it emits --
        // mirroring changeTo()'s and the scroll-settle handler's own emit-after-write pattern.
        // The event waits for the render, so a listener reads the corrected DOM and may assign
        // properties without re-entering this update.
        const forcedBySibling = !changed.has('currentSlide');
        this.currentSlide = normalized;
        if (forcedBySibling) {
          this.scheduleAfterUpdate(() => {
            if (this.currentSlide !== normalized) return;
            const slide = this.slideElements()[normalized];
            if (slide) this.emit('lr-slide-change', { index: normalized, slide });
          }, 'slide-sibling-correction');
        }
      }
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Initial assignments can exist without a slotchange. Defer reconciliation until Lit finishes.
    const slot = this.slideSlot;
    this.queueOwnerMicrotask(() => {
      if (!this._slides) collectInitialSlotAssignment(slot, () => this.handleSlidesChanged());
    });
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const shouldAnnounceActivePage =
      this.announcementsArmed &&
      (this.manualPending || changed.has('slidesPerPage'));
    if (this.slideOverlay.open !== this.slideOverlayWasOpen) {
      this.slideOverlayWasOpen = this.slideOverlay.open;
      this.restartAutoplay();
    }
    if (changed.has('loop') && this.hasUpdated) this.armSlideContentObserver();
    // willUpdate() already clamped the active index for this cycle: no state write from updated().
    this.syncSlides(false);
    if (
      this.loopClonesDirty ||
      changed.has('loop') ||
      changed.has('slidesPerPage') ||
      changed.has('slidesPerMove')
    ) {
      this.syncLoopClones();
      this.loopClonesDirty = false;
    }
    if (
      changed.has('rotationPaused') ||
      changed.has('autoplay') ||
      changed.has('autoplayInterval') ||
      changed.has('loop') ||
      changed.has('slidesPerPage') ||
      // Non-loop autoplay stops on reaching the final page; leaving it by any route resumes rotation.
      (changed.has('currentSlide') && (this.timer === undefined || this.atAutoplayEnd()))
    ) {
      this.restartAutoplay();
    }
    const wasDragging = this.dragPointerId !== undefined;
    if (wasDragging) this.cancelInvalidDrag();
    // Adopting a settled scroll keeps the viewport where the user left it, unless a listener has
    // since moved to another slide or changed the geometry.
    const adoptingScroll =
      this.adoptingScrolledIndex !== undefined &&
      this.currentSlide === this.adoptingScrolledIndex &&
      !changed.has('loop') &&
      !changed.has('slidesPerPage') &&
      !changed.has('orientation');
    if (this.loop) this.placeWrappedSlides(false);
    if (
      !wasDragging &&
      !adoptingScroll &&
      (changed.has('currentSlide') ||
        changed.has('loop') ||
        changed.has('slidesPerPage') ||
        changed.has('orientation') ||
        !this.hasAlignedOnce)
    ) {
      // Adding or removing copies moves the origin even if the index stayed the same.
      this.alignToActiveSlide(changed.has('loop') ? 'instant' : 'smooth');
    }
    if (this.loop && !this.alignTarget) this.placeWrappedSlides(true);
    // Until the slot reports its slides the page is one slide wide, including the loop copies.
    this.hasAlignedOnce = !this.loop || this._slides > 0;
    if (shouldAnnounceActivePage) this.announceActivePage();
    this.manualPending = false;
    this.announcementsArmed = true;
  }

  private setCurrentSlideState(value: number): void {
    const old = this._currentSlide;
    const next = finiteInteger(value, 0);
    if (old === next) {
      repairReflectedNumber(this, 'current-slide', next);
      return;
    }
    this.initialChange = undefined;
    this._currentSlide = next;
    if (this.changeOrigin === 'manual') {
      this.manualPending = true;
    }
    this.requestUpdate('currentSlide', old);
  }

  private setPaginationState(value: boolean): void {
    const old = this._pagination;
    if (old === value) return;
    this._pagination = value;
    this.requestUpdate('pagination', old);
  }

  private onMotionPreferenceChange = (reduced: boolean): void => {
    this.reduceMotion = reduced;
    this.restartAutoplay();
    this.requestUpdate();
  };

  private onVisibilityChange = (): void => {
    this.restartAutoplay();
  };

  private queueOwnerMicrotask(callback: () => void): void {
    const view = this.ownerDocument.defaultView;
    if (view) view.queueMicrotask(callback);
    else queueMicrotask(callback);
  }

  private effectiveOrientation(): LyraCarouselOrientation {
    return this.orientation === 'vertical' ? 'vertical' : 'horizontal';
  }

  private assignedSlideElements(assigned = this.slideSlot?.assignedElements({ flatten: true }) ?? []): HTMLElement[] {
    return assigned.filter(
      (element): element is HTMLElement =>
        element.nodeType === 1 &&
        element.namespaceURI === 'http://www.w3.org/1999/xhtml'
    );
  }

  private slideElements(assigned?: Element[]): HTMLElement[] {
    return this.assignedSlideElements(assigned).filter(slide => !slide.hasAttribute('hidden'));
  }

  /** The slides a call acts on, which have no slot before the first render. */
  private liveSlides(): HTMLElement[] {
    return this.slideElements(this.slideSlot ? undefined : futureSlotElements(this));
  }

  private pageSize(count = this.slideElements().length): number {
    return finiteInteger(this.slidesPerPage, 1, 1, Math.max(1, count));
  }

  private moveSize(count = this.slideElements().length): number {
    return finiteInteger(
      this.slidesPerMove,
      1,
      1,
      this.pageSize(count)
    );
  }

  private maxStartIndex(count = this.slideElements().length): number {
    return Math.max(0, count - this.pageSize(count));
  }

  private normalizedIndex(count = this.slideElements().length): number {
    if (count === 0) return 0;
    const max = this.loop ? count - 1 : this.maxStartIndex(count);
    return finiteInteger(this.currentSlide, 0, 0, max);
  }

  private pageTargets(count = this.slideElements().length): number[] {
    if (count === 0) return [];
    if (this.loop) return Array.from({ length: count }, (_unused, index) => index);
    const max = this.maxStartIndex(count);
    const move = this.moveSize(count);
    const targets: number[] = [0];
    for (let target = move; target < max; target += move) targets.push(target);
    if (max > 0 && targets.at(-1) !== max) targets.push(max);
    return targets;
  }

  private visibleIndices(count: number, current: number): Set<number> {
    const visible = new Set<number>();
    const perPage = this.pageSize(count);
    for (let offset = 0; offset < perPage; offset += 1) {
      const index = this.loop
        ? (current + offset) % count
        : current + offset;
      if (index >= 0 && index < count) visible.add(index);
    }
    return visible;
  }

  private announceActivePage(): void {
    if (!isAccessibilityVisible(this)) return;
    const slides = this.slideElements();
    if (slides.length === 0) return;
    const current = this.normalizedIndex(slides.length);
    const visible = this.visibleIndices(slides.length, current);
    const format = getPlainNumberFormat(this.effectiveLocale);
    const messages = slides.flatMap((slide, index) => {
      if (!visible.has(index)) return [];
      if (isAccessibilitySubtreeExcluded(slide)) return [];
      const slideTextVisible = !isAccessibilityVisibilityHidden(slide);
      const authoredLabel = slideTextVisible
        ? this.snapshots.get(slide)?.label?.trim()
        : '';
      if (authoredLabel) return [authoredLabel];
      const position = this.localize('carouselSlidePosition', undefined, {
        index: format.format(index + 1),
        total: format.format(slides.length),
      });
      const content = composedAccessibilityText(slide.childNodes, slideTextVisible)
        .replace(/\s+/g, ' ')
        .trim();
      if (!slideTextVisible && !content) return [];
      return [
        content && content !== position
          ? this.localize('carouselSlideAnnouncement', undefined, { position, content })
          : position,
      ];
    });
    this.announcementSink.announcePolite(
      messages.join(this.localize('carouselSlideAnnouncementSeparator'))
    );
  }

  /** Writes only a real change: an identical write still queues a mutation record, and this
   *  carousel observes these attributes, so every render would otherwise re-enter it. */
  private restoreAttribute(
    slide: HTMLElement,
    name: string,
    value: string | null
  ): void {
    if (value === null) {
      if (slide.hasAttribute(name)) slide.removeAttribute(name);
    } else if (slide.getAttribute(name) !== value) {
      slide.setAttribute(name, value);
    }
  }

  private setSlideInert(slide: HTMLElement, inert: boolean): void {
    if (slide.inert !== inert) slide.inert = inert;
  }

  private snapshotSlide(slide: HTMLElement): SlideSnapshot {
    return {
      inert: slide.inert,
      role: slide.getAttribute('role'),
      label: slide.getAttribute('aria-label'),
      roleDescription: slide.getAttribute('aria-roledescription'),
      ariaHidden: slide.getAttribute('aria-hidden'),
    };
  }

  private adoptChanges(
    slide: HTMLElement,
    snapshot: SlideSnapshot
  ): boolean {
    const applied = this.appliedSnapshots.get(slide);
    if (!applied) return false;
    const current = this.snapshotSlide(slide);
    let changed = false;
    for (const key of SLIDE_SNAPSHOT_KEYS) {
      if (current[key] !== applied[key]) {
        (snapshot as Record<keyof SlideSnapshot, unknown>)[key] = current[key];
        changed = true;
      }
    }
    return changed;
  }

  private restoreSlide(slide: HTMLElement, snapshot: SlideSnapshot): void {
    slide.removeAttribute(WRAPPED_SLIDE);
    this.setSlideInert(slide, snapshot.inert);
    this.restoreAttribute(slide, 'role', snapshot.role);
    this.restoreAttribute(slide, 'aria-label', snapshot.label);
    this.restoreAttribute(
      slide,
      'aria-roledescription',
      snapshot.roleDescription
    );
    this.restoreAttribute(slide, 'aria-hidden', snapshot.ariaHidden);
  }

  private restoreSlides(): void {
    for (const [slide, snapshot] of this.snapshots) {
      this.adoptChanges(slide, snapshot);
      this.restoreSlide(slide, snapshot);
    }
    this.snapshots.clear();
  }

  private syncSlides(clampActive = true): void {
    const assigned = new Set(this.assignedSlideElements());
    const slides = [...assigned].filter(slide => !slide.hasAttribute('hidden'));
    let removedSlide = false;
    for (const [slide, snapshot] of this.snapshots) {
      if (this.adoptChanges(slide, snapshot)) {
        this.loopClonesDirty = true;
      }
      if (!assigned.has(slide)) {
        this.restoreSlide(slide, snapshot);
        this.snapshots.delete(slide);
        removedSlide = true;
      }
    }
    if (removedSlide && !this.loop) this.armSlideContentObserver();
    for (const slide of assigned) {
      let snapshot = this.snapshots.get(slide);
      if (!snapshot) {
        snapshot = this.snapshotSlide(slide);
        this.snapshots.set(slide, snapshot);
        if (!this.loop) this.observeSlideAttributes(slide);
      }
      if (slide.hasAttribute('hidden')) {
        this.restoreSlide(slide, snapshot);
        this.appliedSnapshots.set(slide, this.snapshotSlide(slide));
      }
    }
    const current = this.normalizedIndex(slides.length);
    // Reached when a light-DOM change shrinks the slide set out from under an active index that
    // had no remembered slide -- never from a direct `currentSlide` write, which `willUpdate()`
    // already normalizes earlier in the same update cycle. The event waits until every slide's
    // state is applied, so a listener can focus or read the new active slide.
    const clamped = clampActive && this.currentSlide !== current ? slides[current] : undefined;
    if (clampActive) this.currentSlide = current;
    const visible = this.visibleIndices(slides.length, current);
    this.repairFocusBeforeSlideExclusion(slides, visible);
    const format = getPlainNumberFormat(this.effectiveLocale);

    slides.forEach((slide, slideIndex) => {
      // Moving focus above can run a listener that removes the carousel, which restores its slides.
      const snapshot = this.snapshots.get(slide);
      if (!snapshot) return;
      if (slide.localName === tag('carousel-item')) {
        this.restoreAttribute(slide, 'role', snapshot.role ?? 'group');
        this.restoreAttribute(
          slide,
          'aria-roledescription',
          snapshot.roleDescription ?? this.localize('carouselSlide')
        );
        this.restoreAttribute(
          slide,
          'aria-label',
          snapshot.label ??
            this.localize('carouselSlidePosition', undefined, {
              index: format.format(slideIndex + 1),
              total: format.format(slides.length),
            })
        );
      } else {
        this.restoreAttribute(slide, 'role', snapshot.role);
        this.restoreAttribute(
          slide,
          'aria-roledescription',
          snapshot.roleDescription
        );
        this.restoreAttribute(slide, 'aria-label', snapshot.label);
      }

      if (visible.has(slideIndex)) {
        this.setSlideInert(slide, snapshot.inert);
        this.restoreAttribute(slide, 'aria-hidden', snapshot.ariaHidden);
      } else {
        this.setSlideInert(slide, true);
        this.restoreAttribute(slide, 'aria-hidden', 'true');
      }
      this.appliedSnapshots.set(slide, this.snapshotSlide(slide));
    });
    if (clamped && this.currentSlide === current) this.emit('lr-slide-change', { index: current, slide: clamped });
  }

  /** Moves focus while the outgoing slide is still operable. Setting `inert` first lets the
   * platform strand focus on the document body, outside this carousel's keyboard handler. The
   * remembered-slide branch covers direct light-DOM removal, where slotchange necessarily runs
   * only after the focused node has already disconnected. */
  private repairFocusBeforeSlideExclusion(
    slides: HTMLElement[],
    visible: ReadonlySet<number>,
  ): void {
    const active = activeFocusFromHost(this);
    const focusedIndex = slides.findIndex((slide) => composedContains(slide, active));
    const focusedSlideWillBeExcluded = focusedIndex >= 0 && !visible.has(focusedIndex);
    const focusedSlideWasRemoved =
      focusedIndex < 0 &&
      this.lastFocusedSlide !== undefined &&
      (!this.lastFocusedSlide.isConnected || this.lastFocusedSlide.hasAttribute('hidden')) &&
      (active === null || active === this.ownerDocument.body || composedContains(this.lastFocusedSlide, active));
    if (!focusedSlideWillBeExcluded && !focusedSlideWasRemoved) return;
    this.viewport?.focus();
    this.lastFocusedSlide = undefined;
  }

  private handleSlidesChanged(visibilityChange = false): void {
    const slides = this.slideElements();
    const count = slides.length;
    const previousSlide = this.participatingSlides[this.currentSlide];
    this.participatingSlides = slides;
    if (visibilityChange) {
      this.cancelScrollSettle();
      this.clearAlignment();
      this.hasAlignedOnce = false;
    }
    // Whether slides were added, removed, hidden or shown, the slide the reader was on stays
    // active at its new index while a page can still start there; a removed one hands over to the
    // slide now at the clamped index. Either way a different index or element is announced, once
    // the slide states below are applied.
    let changedTo = this.initialChange;
    this.initialChange = undefined;
    if (previousSlide) {
      const retained = slides.indexOf(previousSlide);
      const index = retained < 0 ? this.normalizedIndex(count) : Math.min(retained, this.loop ? count - 1 : this.maxStartIndex(count));
      if (index !== this.currentSlide || slides[index] !== previousSlide) {
        this.currentSlide = index;
        const slide = slides[index];
        if (slide) changedTo = { index, slide };
      }
    }
    const active = shadowFocusTarget(this);
    if (active?.matches('[part~="pagination-item"]')) {
      const children = active.parentElement!.children;
      const pages = this.pageTargets(count).length;
      if (
        pages < 2 ||
        [...children].indexOf(active) >= pages
      )
        (pages > 1
          ? (children[pages - 1] as HTMLElement)
          : this.viewport
        )?.focus();
    } else if (
      active?.matches('[part~="navigation-button"]') &&
      (!this.navigation || count <= this.pageSize(count))
    ) {
      this.viewport?.focus();
    }
    if (this._slides !== count) {
      const previous = this._slides;
      this._slides = count;
      this.requestUpdate('slides', previous);
    }
    this.loopClonesDirty = true;
    this.syncSlides();
    this.syncLoopClones();
    this.loopClonesDirty = false;
    this.restartAutoplay();
    this.requestUpdate();
    if (changedTo && this.currentSlide === changedTo.index && this.slideElements()[changedTo.index] === changedTo.slide) {
      this.emit('lr-slide-change', changedTo);
    }
  }

  private onSlotChange = (): void => {
    this.handleSlidesChanged();
  };

  private syncLoopClones(): void {
    const before = this.beforeClones;
    const after = this.afterClones;
    if (!before || !after) return;
    const alignedSide = this.alignTarget?.dataset['carouselClone'];
    const viewport = this.viewport;
    const reachedEndcap = alignedSide && this.alignTarget && viewport &&
      Math.abs(this.axisOffsetOf(this.alignTarget, viewport)) <= 2;
    before.replaceChildren();
    after.replaceChildren();
    const slides = this.slideElements();
    if (this.loop && slides.length >= 2) {
      const cloneCount = Math.min(
        slides.length,
        Math.max(
          this.pageSize(slides.length),
          this.moveSize(slides.length)
        )
      );
      appendLoopClones(before, after, slides, cloneCount);
    }
    // A scroll still travelling to a replaced endcap follows its rebuilt twin (or the original
    // slide), so settling neither waits on a detached element nor stops adopting user scrolls.
    if ((alignedSide === 'before' || alignedSide === 'after') && this.alignIndex !== undefined) {
      const slide = slides[this.alignIndex];
      const target = reachedEndcap ? slide :
        loopCloneFor(alignedSide === 'before' ? before : after, this.alignIndex) ?? slide;
      if (target) {
        this.alignTarget = target;
        // A browser can snap back to the previous real slide when its current endcap is removed.
        // Re-home a completed wrap immediately, while an in-flight wrap keeps its rebuilt target.
        if (reachedEndcap && viewport) this.scrollByAxis(viewport, this.axisOffsetOf(target, viewport), 'instant');
      } else this.clearAlignment();
    }
    this.placeWrappedSlides(false);
  }

  /** How many slides from the start the active looping page shows after the last one. */
  private wrappedCount(count = this.slideElements().length): number {
    return this.loop ? Math.max(0, this.normalizedIndex(count) + this.pageSize(count) - count) : 0;
  }

  private hasCopies(count: number): boolean {
    return Array.from({ length: count }, (_unused, index) => loopCloneFor(this.afterClones, index)).every(Boolean);
  }

  /** Puts the first slides behind the last one when the active looping page needs them there, so
   *  that a page at rest shows operable slides and no copies. `settled` is false while a scroll is
   *  under way: slides that are no longer needed there return, but none leaves its place yet.
   *  The copy of a wrapped slide stands in its own place meanwhile, so that no scroll meets a gap.
   *  When one of them has no copy, each returns itself as soon as the user has scrolled it out of view. */
  private placeWrappedSlides(settled: boolean): void {
    const slides = this.slideElements();
    const wrapped = slides.length > 0 ? this.wrappedCount(slides.length) : 0;
    const copied = this.hasCopies(wrapped);
    const viewport = this.viewport;
    const geometry = wrapped > 0 && viewport && !this.alignTarget ? this.axisGeometry(viewport) : undefined;
    const scrolledAway = geometry !== undefined &&
      Math.abs(this.axisOffsetIn(slides[this.normalizedIndex(slides.length)]!, geometry)) > 2;
    const moving = slides.filter((slide, index) => {
      const placed = slide.hasAttribute(WRAPPED_SLIDE);
      const wanted = index < wrapped && (scrolledAway && !copied
        ? placed && this.startsBeforeViewEnd(slide, geometry)
        : settled || placed);
      return wanted !== placed;
    });
    this.withoutSnapping(moving.length > 0, () => {
      for (const slide of moving) {
        slide.setAttribute(PLACING_SLIDE, '');
        slide.toggleAttribute(WRAPPED_SLIDE);
      }
      for (const clone of [...(this.afterClones?.children ?? [])] as HTMLElement[]) {
        const exchanged = slides[Number(clone.dataset['carouselIndex'])]?.hasAttribute(WRAPPED_SLIDE);
        // An incomplete set of copies does not line up with the slides that stand there.
        const state = !copied ? 'hidden' : exchanged ? 'exchanged' : null;
        if (clone.getAttribute(COPY_STATE) === state) continue;
        this.restoreAttribute(clone, COPY_STATE, state);
        // The view can rest on the copy. A browser follows that very element, not a new one.
        if (state === null) clone.replaceWith(clone.cloneNode(true));
      }
    });
    // The new place is computed by now, so a transition of the slide itself has nothing to animate.
    for (const slide of moving) slide.removeAttribute(PLACING_SLIDE);
  }

  /** Runs `change` with scroll snapping off. The browser keeps following the element it snapped to,
   *  so it would scroll after a slide or copy that changes place; this makes it choose anew. */
  private withoutSnapping(needed: boolean, change: () => void): void {
    const viewport = this.viewport;
    const outermost = needed && viewport !== undefined && !viewport.hasAttribute('data-placing');
    if (outermost) viewport.setAttribute('data-placing', '');
    change();
    if (needed) viewport?.getBoundingClientRect();
    if (outermost) viewport.removeAttribute('data-placing');
  }

  /** Do not let the browser follow the old snap target after an instant correction. */
  private deferSnapping(viewport: HTMLElement, trackChanged = false): void {
    const frame = this.snapFrame ??= new OwnedFrame(this);
    if (frame.pending && !trackChanged) return;
    const restore = () => viewport.removeAttribute('data-placing');
    if (trackChanged) {
      // Changing loop mode can clamp the old position as well as move the slides.
      // The first callback can precede paint. Keep the new range and position
      // free of the old snap target for two paints, even across a scrollend.
      frame.schedule(() => frame.schedule(() => frame.schedule(restore)));
    } else {
      frame.schedule(restore);
    }
    if (frame.pending) viewport.setAttribute('data-placing', '');
  }

  private restoreSnapping(): void {
    if (!this.snapFrame?.pending) return;
    this.snapFrame.cancel();
    this.viewport?.removeAttribute('data-placing');
  }

  /** Emits once every slide has its new state, so that a listener can focus or read the new slide.
   *  Applying the states can move focus, and a listener of that can already have moved on. */
  private announceSlideChange(index: number, slide: HTMLElement): void {
    // Before the slot exists, let its first reconciliation apply slide states before the event.
    if (!this.slideSlot) {
      this.initialChange = { index, slide };
      return;
    }
    this.syncSlides(false);
    if (this.currentSlide === index && this.slideElements()[index] === slide) {
      this.emit('lr-slide-change', { index, slide });
    }
  }

  private changeTo(
    index: number,
    behavior: ScrollBehavior = 'smooth',
    origin: CarouselChangeOrigin = 'manual'
  ): void {
    const slides = this.liveSlides();
    const count = slides.length;
    if (count === 0 || !Number.isFinite(index)) return;
    const requested = Math.trunc(index);
    let next: number;
    let loopSide: 'before' | 'after' | undefined;
    if (this.loop) {
      next = ((requested % count) + count) % count;
      if (requested < 0) loopSide = 'before';
      else if (requested >= count) loopSide = 'after';
    } else {
      next = Math.min(this.maxStartIndex(count), Math.max(0, requested));
    }
    if (next === this.currentSlide) return;
    this.requestedBehavior = behavior;
    this.loopSide = loopSide;
    const previousOrigin = this.changeOrigin;
    this.changeOrigin = origin;
    try {
      this.currentSlide = next;
    } finally {
      this.changeOrigin = previousOrigin;
    }
    this.announceSlideChange(next, slides[next]!);
  }

  /** Moves forward by `slidesPerMove`. */
  next(behavior: ScrollBehavior = 'smooth'): void {
    this.changeTo(this.currentSlide + this.moveSize(this.liveSlides().length), behavior);
  }

  /** Moves backward by `slidesPerMove`. */
  previous(behavior: ScrollBehavior = 'smooth'): void {
    this.changeTo(this.currentSlide - this.moveSize(this.liveSlides().length), behavior);
  }

  /** Moves to the requested slide. */
  goToSlide(index: number, behavior: ScrollBehavior = 'smooth'): void {
    this.changeTo(index, behavior);
  }

  private queueSlidesChanged(): void {
    this.queueOwnerMicrotask(() => {
      // The first render collects its own slides.
      if (this.isConnected && this.slideSlot) this.handleSlidesChanged();
    });
  }

  /** Appends a carousel item. */
  addSlide(slide: LyraCarouselItem): void {
    if (
      slide?.nodeType !== 1 ||
      slide?.namespaceURI !== 'http://www.w3.org/1999/xhtml'
    ) {
      return;
    }
    this.append(slide);
    this.queueSlidesChanged();
  }

  /** Removes the carousel item at `index`. */
  removeSlide(index: number): void {
    if (!Number.isFinite(index)) return;
    const target = this.liveSlides()[Math.trunc(index)];
    if (!target) return;
    target.remove();
    this.queueSlidesChanged();
  }

  private stopAutoplay(): void {
    if (this.timer !== undefined) this.timerWindow?.clearInterval(this.timer);
    this.timer = undefined;
    this.timerWindow = undefined;
  }

  /** Without looping there is nothing left to rotate to once the final page is showing. */
  private atAutoplayEnd(count = this.slideElements().length): boolean {
    return !this.loop && this.normalizedIndex(count) >= this.maxStartIndex(count);
  }

  private restartAutoplay(): void {
    this.stopAutoplay();
    if (!this.autoplay) return;
    const count = this.slideElements().length;
    const doc = this.visibilityDocument ?? this.ownerDocument;
    const view = doc.defaultView;
    if (
      !this.isConnected ||
      !view ||
      this.rotationPaused ||
      this.reduceMotion ||
      this.pointerInteracting ||
      this.focusInteracting ||
      this.slideOverlay.open ||
      this.dragPointerId !== undefined ||
      doc.visibilityState !== 'visible' ||
      count <= this.pageSize(count) ||
      this.atAutoplayEnd(count)
    ) {
      return;
    }
    const interval = finiteDuration(this.autoplayInterval, 3000, 1000);
    this.timerWindow = view;
    this.timer = view.setInterval(() => {
      if (!this.atAutoplayEnd())
        this.changeTo(
          this.currentSlide + this.moveSize(),
          'smooth',
          'autoplay'
        );
      else this.stopAutoplay();
    }, interval);
  }

  private scrollPaddingStart(): number {
    const rect = this.scrollHintProbe?.getBoundingClientRect();
    if (!rect) return 0;
    const pixels =
      this.effectiveOrientation() === 'vertical' ? rect.height : rect.width;
    return Number.isFinite(pixels) ? pixels : 0;
  }

  private axisGeometry(viewport: HTMLElement): AxisGeometry {
    const viewportRect = viewport.getBoundingClientRect();
    return {
      viewportRect,
      padding: this.scrollPaddingStart(),
      scale: layoutScale(viewport, viewportRect),
      vertical: this.effectiveOrientation() === 'vertical',
      rtl: isRtl(viewport),
    };
  }

  private axisOffsetIn(slide: HTMLElement, geometry: AxisGeometry): number {
    const { viewportRect, padding, scale } = geometry;
    const slideRect = slide.getBoundingClientRect();
    if (geometry.vertical) return (slideRect.top - viewportRect.top - padding) / scale.y;
    return geometry.rtl
      ? (slideRect.right - viewportRect.right + padding) / scale.x
      : (slideRect.left - viewportRect.left - padding) / scale.x;
  }

  private startsBeforeViewEnd(slide: HTMLElement, geometry: AxisGeometry): boolean {
    const { viewportRect, padding, scale, vertical, rtl } = geometry;
    const offset = this.axisOffsetIn(slide, geometry) * (rtl && !vertical ? -1 : 1);
    const extent = vertical ? viewportRect.height / scale.y : viewportRect.width / scale.x;
    return offset + padding / (vertical ? scale.y : scale.x) < extent - 1;
  }

  private axisOffsetOf(slide: HTMLElement, viewport: HTMLElement): number {
    return this.axisOffsetIn(slide, this.axisGeometry(viewport));
  }

  private scrollByAxis(
    viewport: HTMLElement,
    distance: number,
    behavior: ScrollBehavior
  ): void {
    if (this.effectiveOrientation() === 'vertical') {
      viewport.scrollBy({ top: distance, behavior });
    } else {
      viewport.scrollBy({ left: distance, behavior });
    }
  }

  private restingSlide(): RestingSlide | undefined {
    const viewport = this.viewport;
    const slides = this.slideElements();
    if (!viewport || slides.length === 0) return undefined;
    const candidates: RestingSlide[] = slides.map((element, index) => ({
      element,
      index,
      // A wrapped slide stands where its copy does, a round away from its own place.
      cloneSide: element.hasAttribute(WRAPPED_SLIDE) ? 'after' : undefined,
    }));
    for (const clone of this.shadowRoot?.querySelectorAll<HTMLElement>(
      '.loop-clones > [data-carousel-clone]'
    ) ?? []) {
      const index = Number(clone.dataset['carouselIndex']);
      const cloneSide = clone.dataset['carouselClone'];
      if (
        Number.isInteger(index) &&
        index >= 0 &&
        index < slides.length &&
        (cloneSide === 'before' || cloneSide === 'after')
      ) {
        candidates.push({ element: clone, index, cloneSide });
      }
    }
    let nearest: RestingSlide | undefined;
    let nearestDistance = Number.POSITIVE_INFINITY;
    const geometry = this.axisGeometry(viewport);
    for (const candidate of candidates) {
      const distance = Math.abs(this.axisOffsetIn(candidate.element, geometry));
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = candidate;
      }
    }
    return nearest;
  }

  private alignToActiveSlide(fallback: ScrollBehavior = 'smooth'): void {
    const viewport = this.viewport;
    const targetIndex = this.normalizedIndex();
    const realSlide = this.slideElements()[targetIndex];
    if (!viewport || !realSlide) return;
    const loopSide = this.loopSide;
    const requestedBehavior = this.requestedBehavior;
    this.loopSide = undefined;
    this.requestedBehavior = undefined;
    const target = loopSide
      ? loopCloneFor(loopSide === 'before' ? this.beforeClones : this.afterClones, targetIndex) ?? realSlide
      : realSlide;
    const offset = this.axisOffsetOf(target, viewport);
    if (Math.round(offset) === 0) {
      this.clearAlignment();
      return;
    }
    this.alignIndex = targetIndex;
    this.alignTarget = target;
    this.alignMissedAt = undefined;
    const behavior = this.motionAwareScrollBehavior(
      requestedBehavior ?? fallback,
      true
    );
    if (target === realSlide) this.scrollToRealSlide(viewport, realSlide, behavior);
    else this.scrollByAxis(viewport, offset, behavior);
  }

  /** Scrolls to the active slide itself. The first slides move behind the last one afterwards: the
   *  browser keeps following the slide it snapped to, which can be one of them. Without copies there
   *  is no room yet to scroll that far, so they move first. */
  private scrollToRealSlide(viewport: HTMLElement, slide: HTMLElement, behavior: ScrollBehavior): void {
    const wrapped = this.wrappedCount();
    const copied = this.hasCopies(wrapped);
    const instant = behavior === 'instant';
    if (instant && this.loop) this.deferSnapping(viewport);
    if (!copied) this.placeWrappedSlides(true);
    this.scrollByAxis(viewport, this.axisOffsetOf(slide, viewport), behavior);
    if (copied && instant) this.placeWrappedSlides(true);
  }

  private motionAwareScrollBehavior(
    requested: ScrollBehavior,
    instantBeforeFirstAlignment = false
  ): ScrollBehavior {
    return this.reduceMotion || (instantBeforeFirstAlignment && !this.hasAlignedOnce)
      ? 'instant'
      : requested;
  }

  private cancelScrollSettle(): void {
    this.scrollSettle.cancel();
  }

  private onViewportScroll = (): void => {
    this.cancelScrollSettle();
    if (!this.alignTarget) this.placeWrappedSlides(false);
    // A realm-less carousel arms nothing at all, deliberately: the controller would otherwise
    // fall back to the ambient timer queue and schedule work for a document this element does
    // not live in. `onViewportScrollEnd` still settles such a carousel synchronously.
    if (!this.ownerDocument.defaultView) return;
    this.scrollSettle.push(undefined);
  };

  private onViewportScrollEnd = (): void => {
    this.cancelScrollSettle();
    this.settleScrolledSlide(true);
  };

  private scrollPosition(viewport: HTMLElement): number {
    return this.effectiveOrientation() === 'vertical' ? viewport.scrollTop : viewport.scrollLeft;
  }

  private clearAlignment(): void {
    this.alignTarget = undefined;
    this.alignMissedAt = undefined;
    this.alignIndex = undefined;
    this.loopSide = undefined;
    this.requestedBehavior = undefined;
  }

  private takeOverViewport(): void {
    this.restoreSnapping();
    this.clearAlignment();
    this.placeWrappedSlides(false);
  }

  /** Publishes where scrolling came to rest. `final` marks the platform's own `scrollend`. */
  private settleScrolledSlide = (final: boolean): void => {
    // A pause between mouse moves is still a preview. Pointerup starts the final settle.
    if (!this.isConnected || this.dragPointerId !== undefined) return;
    const viewport = this.viewport;
    if (!viewport) return;

    if (this.alignTarget && !this.alignTarget.isConnected) this.clearAlignment();
    if (this.alignTarget && Math.abs(this.axisOffsetOf(this.alignTarget, viewport)) > 2) {
      // A scroll ended short of its target. A smooth alignment still in flight moves on from
      // there, but one that ends again, or stays quiet for a settle interval, at that same spot
      // was clamped or interrupted: release the target and adopt where the viewport rests rather
      // than refusing every later scroll adoption.
      const position = this.scrollPosition(viewport);
      const stopped = this.alignMissedAt !== undefined && Math.abs(position - this.alignMissedAt) < 1;
      if (!stopped) {
        if (final) {
          this.alignMissedAt = position;
          if (this.ownerDocument.defaultView) this.scrollSettle.push(undefined);
        }
        return;
      }
      this.takeOverViewport();
    }
    if (this.alignTarget) {
      const cloneSide = this.alignTarget.dataset['carouselClone'];
      if (cloneSide === 'before' || cloneSide === 'after') {
        const realSlide = this.slideElements()[this.alignIndex ?? -1];
        if (realSlide) {
          this.alignTarget = realSlide;
          this.scrollToRealSlide(viewport, realSlide, 'instant');
          return;
        }
      }
      this.clearAlignment();
      this.placeWrappedSlides(true);
      return;
    }

    const resting = this.restingSlide();
    if (!resting) return;
    const slides = this.slideElements();
    // Outside loop mode a page can only start at a reachable start, even when layout rounding
    // leaves a later slide nearest the viewport edge.
    const index = this.loop ? resting.index : Math.min(resting.index, this.maxStartIndex(slides.length));
    const changed = index !== this.currentSlide;
    if (!changed && !resting.cloneSide) {
      this.placeWrappedSlides(true);
      return;
    }
    this.adoptingScrolledIndex = index;
    if (changed) {
      this.currentSlide = index;
      this.announceSlideChange(index, slides[index]!);
    }
    const release = (): void => {
      if (this.adoptingScrolledIndex === index) this.adoptingScrolledIndex = undefined;
    };
    void this.updateComplete.then(() => {
      const adopted = this.adoptingScrolledIndex === index && this.currentSlide === index;
      release();
      if (!adopted || !resting.cloneSide || !this.isConnected || !this.viewport) return;
      this.requestedBehavior = 'instant';
      this.alignToActiveSlide();
    }, release);
  };

  private onViewportPointerEnter = (): void => {
    this.pointerInteracting = true;
    this.restartAutoplay();
  };

  private onViewportPointerLeave = (): void => {
    if (this.dragPointerId !== undefined) return;
    this.pointerInteracting = false;
    this.restartAutoplay();
  };

  private onViewportFocusIn = (event: FocusEvent): void => {
    this.focusInteracting = true;
    const slides = new Set(this.slideElements());
    const focusedSlide = event.composedPath().find(
      (candidate): candidate is HTMLElement =>
        (candidate as Partial<Node>).nodeType === 1 && slides.has(candidate as HTMLElement),
    );
    if (focusedSlide) this.lastFocusedSlide = focusedSlide;
    this.restartAutoplay();
  };

  private onViewportFocusOut = (): void => {
    this.queueOwnerMicrotask(() => {
      if (!this.isConnected) return;
      const active = activeFocusFromHost(this);
      if (
        this.lastFocusedSlide &&
        !composedContains(this.lastFocusedSlide, active) &&
        ((this.lastFocusedSlide.isConnected && !this.lastFocusedSlide.hasAttribute('hidden')) ||
          (active !== null && active !== this.ownerDocument.body))
      ) {
        this.lastFocusedSlide = undefined;
      }
      this.focusInteracting = this.matches(':focus-within');
      this.restartAutoplay();
    });
  };

  private onViewportPointerDown = (event: PointerEvent): void => {
    if (
      !this.mouseDragging ||
      event.pointerType !== 'mouse' ||
      !event.isPrimary ||
      event.button !== 0 ||
      this.dragPointerId !== undefined ||
      this.targetsInteractiveContent(event) ||
      // Disclosure summaries, media controls and image-map links own their presses too.
      containsNestedInteractive(event, this.slideRootOf(event) ?? event.currentTarget)
    ) {
      return;
    }
    this.takeOverViewport();
    const viewport = this.viewport;
    if (!viewport) return;
    const vertical = this.effectiveOrientation() === 'vertical';
    const axis = vertical ? 'height' : 'width';
    const { size, scale } = layoutAxisExtent(viewport, axis);
    const rtl = !vertical && isRtl(viewport);
    const { loop, currentSlide } = this;
    const slides = this.slideElements();
    const pageSize = this.pageSize(slides.length);
    const slide = this.slideRootOf(event) ?? slides[currentSlide];
    const index = slide ? slides.indexOf(slide) : -1;
    this.dragStillValid = (moving) => {
      if (!this.mouseDragging || loop !== this.loop || currentSlide !== this.currentSlide ||
          vertical !== (this.effectiveOrientation() === 'vertical') || (!vertical && rtl !== isRtl(viewport))) return false;
      // Slot changes refresh the list between pointer events. Avoid walking every slide on each move.
      const current = moving && this.participatingSlides.length ? this.participatingSlides : this.slideElements();
      if (current[index] !== slide || slide?.hidden || pageSize !== this.pageSize(current.length)) return false;
      const extent = layoutAxisExtent(viewport, axis);
      return size === extent.size && scale === extent.scale;
    };
    this.dragPointerId = event.pointerId;
    this.dragStartCoordinate = vertical ? event.clientY : event.clientX;
    this.dragStartScroll = this.scrollPosition(viewport);
    this.dragMoved = false;
    this.dragScale = scale;
    this.dragResize ??= new OwnedResizeObserver(this, () => this.cancelInvalidDrag());
    this.dragResize.observe(viewport);
    viewport.setAttribute('data-dragging', '');
    capturePointer(viewport, event.pointerId);
    this.restartAutoplay();
  };

  private slideRootOf(event: Event): HTMLElement | undefined {
    const slides = new Set(this.slideElements());
    return event.composedPath().find(
      (target): target is HTMLElement =>
        typeof target === 'object' && target !== null &&
        (target as Node).nodeType === 1 && slides.has(target as HTMLElement),
    );
  }

  private targetsInteractiveContent(event: Event, includeSlideEditors = false): boolean {
    const slides = new Set(this.slideElements());
    const slideRoot = this.slideRootOf(event);
    return keyEventOwnedByInnerControl(event, {
      container: !includeSlideEditors && slideRoot ? slideRoot : this,
      ownsButtons: true,
      ownsCustomElements: true,
      ignoreCustomElements: slides,
    });
  }

  private cancelInvalidDrag(moving = false): boolean {
    if (!this.dragStillValid || this.dragStillValid(moving)) return false;
    this.cancelScrollSettle();
    this.clearAlignment();
    this.requestedBehavior = 'instant';
    this.cancelDrag(true);
    return true;
  }

  private onViewportPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.dragPointerId || this.cancelInvalidDrag(true)) return;
    const viewport = this.viewport;
    if (!viewport) return;
    const coordinate =
      this.effectiveOrientation() === 'vertical'
        ? event.clientY
        : event.clientX;
    // The movement threshold is in screen pixels; the scroll distance is in layout pixels.
    const visualDelta = coordinate - this.dragStartCoordinate;
    if (Math.abs(visualDelta) > 2) this.dragMoved = true;
    if (!this.dragMoved) return;
    const delta = visualDelta / this.dragScale;
    event.preventDefault();
    if (this.effectiveOrientation() === 'vertical') {
      viewport.scrollTo({ top: this.dragStartScroll - delta, behavior: 'instant' });
    } else {
      viewport.scrollTo({ left: this.dragStartScroll - delta, behavior: 'instant' });
    }
  };

  private finishDrag(pointerId: number, canceled: boolean): void {
    if (pointerId !== this.dragPointerId) return;
    const viewport = this.viewport;
    const moved = this.dragMoved;
    this.dragPointerId = undefined;
    this.dragStillValid = undefined;
    this.dragResize?.clear();
    this.dragMoved = false;
    viewport?.removeAttribute('data-dragging');
    if (viewport) releasePointer(viewport, pointerId);
    if (moved) {
      this.releaseClickSuppression?.();
      const view = this.ownerDocument.defaultView;
      this.releaseClickSuppression = view ? armClickSuppression(view, this.gestureKey) : undefined;
    }
    if (canceled) {
      this.alignToActiveSlide();
    } else if (moved) {
      this.onViewportScroll();
    }
    if (!this.matches(':hover')) this.pointerInteracting = false;
    this.restartAutoplay();
  }

  private cancelDrag(realign: boolean): void {
    if (this.dragPointerId === undefined) return;
    this.finishDrag(this.dragPointerId, realign);
  }

  private onViewportPointerUp = (event: PointerEvent): void => {
    if (event.pointerId === this.dragPointerId && !this.cancelInvalidDrag()) this.finishDrag(event.pointerId, false);
  };

  private onViewportPointerCancel = (event: PointerEvent): void => {
    this.finishDrag(event.pointerId, true);
  };

  private onViewportLostPointerCapture = (event: PointerEvent): void => {
    this.finishDrag(event.pointerId, true);
  };

  private onViewportClick = (event: MouseEvent): void => {
    consumeSuppressedClick(event, this.gestureKey);
  };

  private onViewportKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event) || event.shiftKey) return;
    if (this.targetsInteractiveContent(event, true)) return;
    const vertical = this.effectiveOrientation() === 'vertical';
    const rtl = isRtl(this.viewport ?? this);
    const forwardKey = vertical ? 'ArrowDown' : rtl ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = vertical ? 'ArrowUp' : rtl ? 'ArrowRight' : 'ArrowLeft';
    if (event.key === forwardKey) {
      event.preventDefault();
      this.next();
    } else if (event.key === backwardKey) {
      event.preventDefault();
      this.previous();
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.goToSlide(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.goToSlide(this.loop ? this.slideElements().length - 1 : this.maxStartIndex());
    }
  };

  private computedSlideBasis(perPage: number): string {
    if (perPage === 1) {
      return '100%';
    }
    return `calc((100% - (${perPage - 1} * var(--slide-gap, var(--lr-space-m)))) / ${perPage})`;
  }

  override render(): TemplateResult {
    const count = this.slideElements().length;
    const current = this.normalizedIndex(count);
    const pageTargets = this.pageTargets(count);
    const exactCurrentPage = pageTargets.indexOf(current);
    const currentPage = exactCurrentPage >= 0
      ? exactCurrentPage
      : pageTargets.reduce(
          (nearest, target, pageIndex) =>
            Math.abs(target - current) < Math.abs(pageTargets[nearest]! - current)
              ? pageIndex
              : nearest,
          0,
        );
    const hasNavigation =
      this.navigation && count > this.pageSize(count);
    const hasRotationControl = this.autoplay && count > this.pageSize(count);
    const hasPagination = this.pagination && pageTargets.length > 1;
    // A whitespace-only host label counts as absent; an explicitly empty one stays empty.
    const authoredLabel = this.hostAccessibleLabel === null ? null : hostAriaLabel(this);
    const label = authoredLabel ?? this.localize('carouselLabel');
    const numberFormat = getPlainNumberFormat(this.effectiveLocale);
    const orientation = this.effectiveOrientation();
    const perPage = this.pageSize(count);
    // Only wrapped slides and their copies use this translation. Track inherited direction
    // while looping, but measure the scroll container itself for its sign.
    const horizontalLoop = this.loop && orientation === 'horizontal';
    if (horizontalLoop) void this.effectiveDirection;
    const round = horizontalLoop && isRtl(this.viewport ?? this) ? -count : count;

    return html`<section
      part="base carousel"
      role="region"
      aria-roledescription=${this.localize('carousel')}
      aria-label=${label}
      data-orientation=${orientation}
      ?data-mouse-dragging=${this.mouseDragging}
      @pointerenter=${this.onViewportPointerEnter}
      @pointerleave=${this.onViewportPointerLeave}
      @focusin=${this.onViewportFocusIn}
      @focusout=${this.onViewportFocusOut}
    ><div
        part="scroll-container"
        role="group"
        aria-label=${this.localize('carouselViewport')}
        tabindex="0"
        @keydown=${this.onViewportKeyDown}
        @scroll=${this.onViewportScroll}
        @scrollend=${this.onViewportScrollEnd}
        @wheel=${this.passiveTakeOver}
        @touchstart=${this.passiveTakeOver}
        @pointerdown=${this.onViewportPointerDown}
        @pointermove=${this.onViewportPointerMove}
        @pointerup=${this.onViewportPointerUp}
        @pointercancel=${this.onViewportPointerCancel}
        @lostpointercapture=${this.onViewportLostPointerCapture}
        @click=${this.onViewportClick}
      ><span class="scroll-hint-probe" aria-hidden="true"></span
        ><div
          part="track"
          style=${styleMap({
            '--_lr-carousel-computed-slide-basis': this.computedSlideBasis(perPage),
            '--_lr-carousel-round': this.loop ? round : undefined,
          })}
        ><span class="loop-clones" data-clone-set="before"></span
          ><slot @slotchange=${this.onSlotChange}></slot
          ><span class="loop-clones" data-clone-set="after"></span
          ><span class="track-end" aria-hidden="true"></span
        ></div
      ></div
      >${hasRotationControl || hasNavigation || hasPagination
        ? html`<div part="controls"
            >${hasRotationControl
              ? html`<button
                  part="autoplay-button"
                  type="button"
                  @click=${() => { this.rotationPaused = !this.rotationPaused; }}
                >${this.rotationPaused ? this.localize('carouselResumeRotation') : this.localize('carouselPauseRotation')}</button>`
              : nothing}${hasNavigation
              ? html`<div part="navigation"
                  ><button
                    part="navigation-button navigation-button-previous navigation-button--previous"
                    type="button"
                    aria-label=${this.localize('previous')}
                    ?disabled=${!this.loop && current === 0}
                    @click=${() => this.previous()}
                  >${renderInertPresentation(
                      html`<slot name="previous-icon"><span class="start-chevron">${chevronIcon()}</span></slot>`,
                      { part: 'previous-glyph' },
                    )}</button
                  ><button
                    part="navigation-button navigation-button-next navigation-button--next"
                    type="button"
                    aria-label=${this.localize('next')}
                    ?disabled=${!this.loop &&
                    current === this.maxStartIndex(count)}
                    @click=${() => this.next()}
                  >${renderInertPresentation(
                      html`<slot name="next-icon">${chevronIcon()}</slot>`,
                      { part: 'next-glyph' },
                    )}</button
                ></div>`
              : nothing}${hasPagination
              ? html`<div
                  part="pagination"
                  role="group"
                  aria-label=${this.localize('carouselIndicators')}
                >${pageTargets.map(
                    (target, pageIndex) => html`<button
                      part=${pageIndex === currentPage
                        ? 'pagination-item pagination-item-active pagination-item--active'
                        : 'pagination-item'}
                      type="button"
                      aria-label=${this.localize('carouselGoTo', undefined, {
                        index: numberFormat.format(target + 1),
                      })}
                      aria-current=${pageIndex === currentPage
                        ? 'true'
                        : 'false'}
                      @click=${() => this.goToSlide(target)}
                    ><span part="indicator-dot" aria-hidden="true"></span></button>`
                  )}</div>`
              : nothing}</div>`
        : nothing}</section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-carousel': LyraCarousel;
  }
}
