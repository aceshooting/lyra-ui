import { declaredDefaultConverter, blankNumberConverter } from '../../../internal/converters.js';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { waitForTransitionSettle } from '../../../internal/css-motion-time.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import type { Placement } from '@floating-ui/dom';
import { LyraElement } from '../../../internal/lyra-element.js';
import type {
  PlaceAutoSize,
  PlaceBoundary,
  PlaceFlipFallbackStrategy,
  PlaceStrategy,
  PlaceSync,
  VirtualAnchor,
} from '../../../internal/positioner.js';
import { deferredPlace as place } from '../../../internal/anchored-overlay-runtime.js';
import { virtualAnchorFromRect } from '../../../internal/positioner-geometry.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { applyOverlayArrow, type LyraArrowPlacement } from '../../../internal/overlay-arrow.js';
import { observeOverlayAnchorRoots } from '../../../internal/overlay-shared.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { styles } from './popup.styles.js';

export type {
  LyraArrowPlacement,
  PlaceAutoSize,
  PlaceBoundary,
  PlaceFlipFallbackStrategy,
  PlaceStrategy,
  PlaceSync,
  VirtualAnchor,
};

/** Shared boundary vocabulary exposed by the mapped popup primitive. */
export type LyraPopupBoundary = 'viewport' | 'scroll';

/** Every public anchor form the mapped primitive accepts. */
export type LyraPopupAnchor = Element | string | VirtualAnchor;

/** The mapped spelling is `initial`; `initial-placement` remains a compatibility alias. */
export type LyraPopupFlipFallbackStrategy = 'best-fit' | 'initial' | 'initial-placement';

/** Every `Placement` Floating UI accepts, for validating the `flip-fallback-placements` list. */
const PLACEMENTS: ReadonlySet<string> = new Set([
  'top',
  'top-start',
  'top-end',
  'bottom',
  'bottom-start',
  'bottom-end',
  'left',
  'left-start',
  'left-end',
  'right',
  'right-start',
  'right-end',
]);

/** An unrecognised `auto-size`/`sync` attribute is inert rather than half-applied: both write
 *  directly to the popup's box, so guessing at a typo would resize it for the wrong reason. */
const AUTO_SIZE_AXES: ReadonlySet<string> = new Set(['horizontal', 'vertical', 'both']);
const SYNC_AXES: ReadonlySet<string> = new Set(['width', 'height', 'both']);

interface ResolvedPopupAnchor {
  /** The reference passed to Floating UI. Plain rects are normalized into a virtual element. */
  target: Element | VirtualAnchor;
  /** Stable identity used to reject a stale async placement after the source has been replaced. */
  identity: object;
}

type PlainAnchorRect = { x: number; y: number; width: number; height: number };

/** The resolved source before a plain rect is turned into a virtual element, so identity checks on
 *  every scroll or resize tick do not allocate one. */
type PopupAnchorSource = ResolvedPopupAnchor | { rect: PlainAnchorRect; identity: object };

export interface LyraPopupEventMap {
  'lr-reposition': CustomEvent<{ placement: Placement }>;
}

/**
 * `<lr-popup>` — the low-level anchored-positioning primitive.
 *
 * It positions its default slot against an anchor and keeps the two aligned through scroll,
 * resize and layout change. That is *all* it does: no dismiss behaviour, no focus management, no
 * ARIA relationship, no trigger semantics. Those are policy, and policy belongs to the components
 * built on the same positioner — `<lr-popover>`, `<lr-dropdown>` and `<lr-tooltip>` each layer their own.
 *
 * Reach for it when you need a floating surface the library does not already ship: an anchored
 * inline editor, a colour-picker panel, a custom autocomplete list. If you find yourself adding
 * light dismiss and focus return on top, use `<lr-popover>` instead.
 *
 * The v8 defaults match the mapped primitive: `placement="top"`, `strategy="absolute"`, zero
 * distance/padding, and opt-in flip/shift. `auto-size` narrows an always-on measurement rather
 * than switching one on: this element publishes the available space as
   * `--lr-positioner-available-inline-size`/`--lr-positioner-available-block-size` and caps the
 * popup with them, so `auto-size` re-measures the named axes against `autoSizeBoundary` and
 * `auto-size-padding` instead of the shared `padding`.
 *
 * @customElement lr-popup
 * @slot anchor - The fallback element to position against when no higher-priority source resolves.
 * @slot - The floating content.
 * @event lr-reposition - Emitted after each recomputation. `detail: { placement }` carries the
 * placement actually used, which `flip` may have changed.
 * @csspart anchor - The anchor slot wrapper.
 * @csspart popup - The positioned floating surface. Carries the resolved side (`top`, `bottom`,
 * `left`, `right`) in its part name, so `::part(popup bottom)` can style one side — state after
 * `::part()` never matches.
 * @csspart arrow - The arrow element, rendered only when `arrow` is set. Its part name also
 * carries the resolved side (`arrow-top`, `arrow-bottom`, `arrow-left`, `arrow-right`), matching
 * `<lr-popover>` and `<lr-tooltip>`.
 * @csspart hover-bridge - The invisible quad spanning the `distance` gap between anchor and popup,
 * rendered only when `hover-bridge` is set.
 * @cssprop [--arrow-size=var(--lr-popup-arrow-size,var(--lr-size-0-375rem))] - Half-width of the
 * arrow square. `--lr-popup-arrow-size` remains a compatibility alias.
 * @cssprop --lr-popup-arrow-size - Retained Lyra fallback for `--arrow-size`.
 * @cssprop [--arrow-color=var(--lr-color-surface-raised)] - Arrow fill.
 * @cssprop [--popup-border-width=var(--lr-border-width-thin)] - Popup/arrow border width.
 * @cssprop [--show-duration=var(--lr-duration-fast)] - Activation transition duration.
 * @cssprop [--hide-duration=var(--lr-duration-fast)] - Deactivation transition duration.
 * @cssprop --auto-size-available-width - Read-only available inline size.
 * @cssprop --auto-size-available-height - Read-only available block size.
 * @status stable
 * @since 8.0.0
 */
export class LyraPopup extends LyraElement<LyraPopupEventMap> {
  static override styles = [LyraElement.styles, styles];

  /** Requests positioning and paint. The surface remains hidden until a live anchor is placed. */
  @property({ type: Boolean, reflect: true }) active = false;

  /**
   * Id of an element elsewhere in the same root to anchor against, instead of the `anchor` slot.
   * Resolved in this element's own root, so it works inside a shadow tree where an idref could not
   * cross the boundary.
   */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) for = '';

  /** Element, same-root id string, or Floating UI-compatible virtual element to position against.
   *  Takes precedence over `for` and the anchor slot; `virtualAnchor` remains the highest-priority
   *  Lyra compatibility path. A disconnected element or dangling id falls through. */
  @property() anchor: LyraPopupAnchor | null = null;

  /** Preferred placement. `flip`/`shift` may override it; the result is reported by `lr-reposition`. */
  @property({ reflect: true, converter: declaredDefaultConverter('top') })
  placement: Placement = 'top';

  /**
   * CSS positioning scheme. `fixed` positions against the viewport; under a transformed, filtered
   * or contained ancestor the popup is promoted into the browser top layer where the native
   * Popover API exists, and otherwise, as before, that ancestor contains and clips it. `absolute`
   * positions against the nearest positioned ancestor, so the popup scrolls away with the content
   * it belongs to. Defaults to `absolute`.
   */
  @property({ reflect: true, converter: declaredDefaultConverter('absolute') }) strategy: PlaceStrategy = 'absolute';

  /** Distance from the anchor along the placement axis, in pixels. */
  @property({ converter: blankNumberConverter(0) }) distance = 0;

  /** Offset along the anchor's edge, in pixels. */
  @property({ converter: blankNumberConverter(0) }) skidding = 0;

  /** Flip to the opposite side when the preferred one does not fit. */
  @property({ type: Boolean }) flip = false;

  /**
   * Space-delimited placements `flip` tries, in order, instead of just the opposite side —
   * `flip-fallback-placements="right bottom"`. Unrecognised entries are ignored.
   */
  @property({ attribute: 'flip-fallback-placements', converter: declaredDefaultConverter('') }) flipFallbackPlacements = '';

  /**
   * What `flip` settles on when none of the candidate placements fit: `best-fit` takes the
   * least-overflowing one, `initial` keeps `placement` as written. `initial-placement` remains a
   * compatibility alias.
   */
  @property({ attribute: 'flip-fallback-strategy', converter: declaredDefaultConverter('best-fit') })
  flipFallbackStrategy: LyraPopupFlipFallbackStrategy = 'best-fit';

  /** Shared clipping boundary. `viewport` ignores clipping ancestors; `scroll` uses them. The
   *  separate flip/shift/auto-size boundaries below override this value one middleware at a time. */
  @property({ converter: declaredDefaultConverter('viewport') }) boundary: LyraPopupBoundary = 'viewport';

  /** Element(s) `flip` measures overflow against, instead of the popup's clipping ancestors. */
  @property({ attribute: false }) flipBoundary: PlaceBoundary | null = null;

  /** Padding kept clear inside the flip boundary, in pixels. */
  @property({ converter: blankNumberConverter(0), attribute: 'flip-padding' }) flipPadding = 0;

  /** Shift along the anchor's edge to stay within the viewport. */
  @property({ type: Boolean }) shift = false;

  /** Element(s) `shift` measures overflow against, instead of the popup's clipping ancestors. */
  @property({ attribute: false }) shiftBoundary: PlaceBoundary | null = null;

  /** Padding kept clear inside the shift boundary, in pixels. */
  @property({ converter: blankNumberConverter(0), attribute: 'shift-padding' }) shiftPadding = 0;

  /** Padding kept clear by the available-size measurement; `shift` uses `shift-padding`. */
  @property({ converter: blankNumberConverter(0) }) padding = 0;

  /**
   * Re-measures the available space on the named axes against `autoSizeBoundary` and
   * `auto-size-padding` rather than the shared `padding`. The popup is capped by that measurement
   * either way — this narrows or widens the cap, it does not introduce one.
   */
  @property({ attribute: 'auto-size' }) autoSize: PlaceAutoSize | null = null;

  /** Element(s) the `auto-size` measurement uses, instead of the popup's clipping ancestors. */
  @property({ attribute: false }) autoSizeBoundary: PlaceBoundary | null = null;

  /** Padding kept clear inside the auto-size boundary, in pixels. */
  @property({ converter: blankNumberConverter(0), attribute: 'auto-size-padding' }) autoSizePadding = 0;

  /** Copies the anchor's inline size, block size, or both onto the popup. */
  @property() sync: PlaceSync | null = null;

  /**
   * Renders an invisible quad across the `distance` gap between anchor and popup, so a pointer
   * travelling between them never leaves both at once. Purely geometric — this element owns no
   * hover policy of its own; the component built on top reads the hover.
   */
  @property({ type: Boolean, attribute: 'hover-bridge' }) hoverBridge = false;

  /** Render an arrow that points at the anchor. */
  @property({ type: Boolean }) arrow = false;

  /** Where the arrow sits along the popup's edge. `anchor` tracks the anchor's centre. */
  @property({ attribute: 'arrow-placement', converter: declaredDefaultConverter('anchor') })
  arrowPlacement: LyraArrowPlacement = 'anchor';

  /** Keeps the arrow this far from the popup's corners, in pixels. */
  @property({ attribute: 'arrow-padding', converter: declaredDefaultConverter(10) }) arrowPadding = 10;

  /**
   * Highest-priority anchor: an arbitrary rectangle rather than an element — a canvas hit, a chart
   * datum, a text-selection range. Takes precedence over `anchor`, `for` and the `anchor` slot.
   * Assign `null` to go back to element anchoring. A plain rect defaults omitted dimensions to
   * zero, clamps negative dimensions to zero, and ignores a rect containing any non-finite field.
   */
  @property({ attribute: false })
  virtualAnchor: VirtualAnchor | { x: number; y: number; width?: number | undefined; height?: number | undefined } | null = null;

  /** The positioned popup element, exposed for mapped popup integrations. Upstream public types
   * permit assignment, so writes are accepted for source compatibility; the shadow-owned node
   * remains authoritative because replacing it would detach positioning, parts, and animation. */
  get popup(): HTMLElement {
    return this.renderRoot?.querySelector<HTMLElement>('[part~="popup"]') as HTMLElement;
  }
  set popup(_next: HTMLElement) {}
  @query('[part~="arrow"]') private arrowElement!: HTMLElement;
  @query('[part~="hover-bridge"]') private hoverBridgeElement!: HTMLElement;
  @query('[part="anchor"]') private anchorSlotWrapper!: HTMLElement;

  private stopPlacing?: () => void;
  private stopAnchorIdentityObservation?: () => void;
  @state() private anchorPositioned = false;
  /** Removes the settled-inactive popup from layout (`[hidden]` -> `display:none`) so its stale
   *  placed coordinates and full slotted-content box stop contributing to whatever ancestor
   *  establishes its CSS containing block. Starts `true`, clears as soon as `active` becomes true
   *  -- before `reposition()`'s deferred placement runs, so the popup is still a real, measurable
   *  box -- and is set back only once the CSS opacity/visibility exit transition has actually
   *  finished playing (`settlePopupHidden()`), preserving the existing fade in the meantime. */
  @state() private popupHidden = true;
  private popupHideToken = 0;
  private inUpdated = false;
  /** The exit-transition wait `settlePopupHidden()` started, released when superseded. */
  private hideSettle?: { cancel(): void };
  private placingAnchorIdentity?: object;
  private positionedAnchorIdentity?: object;
  private resolvedPlacement: Placement = 'top';

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('slotchange', this.onForwardedAnchorSlotChange);
    this.syncAnchorIdentityObservation();
    // Reparenting the same active instance does not schedule a Lit update, but it changes both
    // same-root id resolution and Floating UI's containing-block/scroll-ancestor subscriptions.
    if (this.hasUpdated && this.active) {
      this.popupHidden = !this.resolveAnchorSource();
      this.reposition();
    }
  }

  override disconnectedCallback(): void {
    this.removeEventListener('slotchange', this.onForwardedAnchorSlotChange);
    this.stopAnchorIdentityObservation?.();
    this.stopAnchorIdentityObservation = undefined;
    // Transient positioning state never survives a detach: autoUpdate holds listeners on the
    // anchor's scroll ancestors, and a re-attached element re-resolves its anchor from scratch.
    this.teardown();
    this.positionedAnchorIdentity = undefined;
    this.setPositioned(false);
    this.popupHideToken++;
    this.cancelHideSettle();
    this.popupHidden = true;
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // `reposition()` runs from `updated()` and clears `anchorPositioned` on its way out once the
    // popup is no longer active. Doing that after the update completed schedules a second render
    // that changes nothing -- the same render already hides the popup via `!this.active` -- and
    // trips Lit's change-in-update warning. Deactivating is a pure derivation of `active`, so do
    // it here, before render; `reposition()` then finds the value already settled and schedules
    // nothing. `reposition()` is public, so its imperative path is untouched.
    if (changed.has('active') && !this.active) this.setPositioned(false);
    // Unhide before `reposition()`'s deferred placement runs below, so the very first measurement
    // still sees a real box instead of a zero rect. `deferredPlace()` itself loads the positioner
    // runtime asynchronously and conceals the popup meanwhile, so this state write's own re-render
    // always lands before the actual measurement -- see anchored-overlay-runtime.ts.
    if (changed.has('active') && this.active) {
      this.cancelHideSettle();
      this.popupHidden = !this.resolveAnchorSource();
    } else if (
      this.active &&
      (changed.has('anchor') || changed.has('for') || changed.has('virtualAnchor'))
    ) {
      if (this.resolveAnchorSource()) {
        this.cancelHideSettle();
        this.popupHidden = false;
      } else {
        this.popupHideToken++;
        this.cancelHideSettle();
        this.popupHidden = true;
      }
    }
    // A new anchor is likewise knowable before render: `position()`/`reposition()` runs from
    // `updated()` and clears this the moment it sees the anchor differs from the one it last placed
    // against, which flips the state after the update completed and buys a second render. Deriving
    // it here hides the popup in the *same* render that adopts the new anchor -- also the more
    // correct paint, since the old coordinates are already stale by then.
    //
    // All three anchor inputs count, not just `anchor`: `resolveAnchor()` prefers `virtualAnchor`,
    // then `anchor`, then `for`, so any of them can change which element is placed against while
    // `anchor` itself never changes.
    if (changed.has('anchor') || changed.has('for') || changed.has('virtualAnchor')) {
      this.setPositioned(false);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // This popup's own paint-gating states never move it.
    if (!changed.size || [...changed.keys()].some((key) => key !== 'anchorPositioned' && key !== 'popupHidden')) {
      this.inUpdated = true;
      try {
        this.reposition();
      } finally {
        this.inUpdated = false;
      }
    }
    if (changed.has('active') && !this.active && !this.popupHidden) void this.settlePopupHidden();
  }

  private setPopupHiddenState(hidden: boolean): void {
    // The element may disagree with the state: server markup is hidden when no anchor resolved there.
    if (this.popup) this.popup.hidden = hidden;
    if (this.popupHidden === hidden) return;
    if (!this.inUpdated) {
      this.popupHidden = hidden;
      return;
    }
    const token = ++this.popupHideToken;
    queueMicrotask(() => {
      if (token === this.popupHideToken && this.isConnected) this.popupHidden = hidden;
    });
  }

  /** Removes the popup from layout only once its CSS opacity/visibility exit transition has
   *  actually finished playing -- or immediately when there is none to wait for (reduced motion,
   *  or a `--hide-duration`/`--show-duration` override of `0s`), matching this component's own
   *  transition-duration custom properties rather than a hardcoded guess. A safety timeout covers
   *  a browser that never dispatches the end event. Superseded by a fresh close (a new token) or a
   *  reopen (`this.active` true again) at either await point. */
  private async settlePopupHidden(): Promise<void> {
    const token = ++this.popupHideToken;
    this.cancelHideSettle();
    if (this.popupHidden) return;
    await this.updateComplete;
    if (token !== this.popupHideToken || this.active || this.popupHidden) return;
    const settle = waitForTransitionSettle(this.popup, this, {
      reducedMotion: prefersReducedMotion(this),
    });
    this.hideSettle = settle;
    await settle.finished;
    if (this.hideSettle === settle) this.hideSettle = undefined;
    if (token !== this.popupHideToken || this.active) return;
    this.popupHidden = true;
  }

  /** Releases a superseded exit wait's listeners and safety timeout; its awaiter then sees the
   *  newer token or the reopened state and stops. */
  private cancelHideSettle(): void {
    const settle = this.hideSettle;
    this.hideSettle = undefined;
    settle?.cancel();
  }

  /** Recomputes the position now. Rarely needed — the popup already tracks scroll, resize and
   *  layout change — but a consumer that moved a virtual anchor imperatively can force a pass. */
  reposition(): void {
    this.syncAnchorIdentityObservation();
    const anchor = this.isConnected && this.active ? this.resolveAnchor() : null;
    const previousIdentity = this.placingAnchorIdentity ?? this.positionedAnchorIdentity;
    this.teardown();
    if (!this.isConnected || !this.active || !this.popup || !anchor) {
      this.positionedAnchorIdentity = undefined;
      this.setPositioned(false);
      if (this.active && !anchor && !this.popupHidden) {
        this.cancelHideSettle();
        this.setPopupHiddenState(true);
      }
      return;
    }
    if (this.popupHidden || this.popup.hidden) {
      this.cancelHideSettle();
      this.setPopupHiddenState(false);
    }
    if (anchor.identity !== previousIdentity) {
      // MutationObserver callbacks run before the next paint. Hide the old origin/target
      // synchronously, then reveal only after the replacement has real coordinates.
      this.positionedAnchorIdentity = undefined;
      this.setPositioned(false);
    }
    this.placingAnchorIdentity = anchor.identity;
    const arrowPadding = Math.max(0, finiteNumber(this.arrowPadding, 10));
    this.stopPlacing = place(anchor.target, this.popup, {
      placement: rtlAwarePlacement(this.placement, this),
      // Anything other than an explicit `fixed` keeps the documented `absolute` default.
      strategy: this.strategy === 'fixed' ? 'fixed' : 'absolute',
      offset: finiteNumber(this.distance, 0),
      skidding: finiteNumber(this.skidding, 0),
      boundary: this.boundary === 'scroll' ? undefined : [],
      flip: this.flip,
      // Fallbacks mirror under RTL like the primary placement, so `left` still means the side
      // the author wrote relative to the inline start.
      flipFallbackPlacements: this.parsedFlipFallbackPlacements?.map((candidate) => rtlAwarePlacement(candidate, this)),
      flipFallbackStrategy:
        this.flipFallbackStrategy === 'initial' || this.flipFallbackStrategy === 'initial-placement'
          ? 'initial-placement'
          : 'best-fit',
      flipBoundary: this.flipBoundary ?? undefined,
      flipPadding: Math.max(0, finiteNumber(this.flipPadding, 0)),
      shift: this.shift,
      shiftBoundary: this.shiftBoundary ?? undefined,
      shiftPadding: Math.max(0, finiteNumber(this.shiftPadding, 0)),
      padding: Math.max(0, finiteNumber(this.padding, 0)),
      autoSize: AUTO_SIZE_AXES.has(this.autoSize as string) ? (this.autoSize as PlaceAutoSize) : undefined,
      autoSizeBoundary: this.autoSizeBoundary ?? undefined,
      autoSizePadding: Math.max(0, finiteNumber(this.autoSizePadding, 0)),
      sync: SYNC_AXES.has(this.sync as string) ? (this.sync as PlaceSync) : undefined,
      arrow: this.arrow ? this.arrowElement : undefined,
      arrowPadding,
      hoverBridge: this.hoverBridge ? this.hoverBridgeElement : undefined,
      onPlaced: ({ placement, arrow }) => {
        if (!this.isConnected || !this.active || this.resolveAnchorSource()?.identity !== anchor.identity) {
          this.setPositioned(false);
          return;
        }
        this.placingAnchorIdentity = undefined;
        this.positionedAnchorIdentity = anchor.identity;
        this.setPositioned(true);
        // Upstream exposes these two read-only compatibility properties without a prefix. Write
        // them from the token-backed internal measurement rather than declaring an unprefixed
        // design value in component CSS (which the repository style policy correctly rejects).
        this.popup.style.setProperty(
          '--auto-size-available-width',
          this.popup.style.getPropertyValue('--lr-positioner-available-inline-size'),
        );
        this.popup.style.setProperty(
          '--auto-size-available-height',
          this.popup.style.getPropertyValue('--lr-positioner-available-block-size'),
        );
        // The same arrow geometry <lr-popover> and <lr-tooltip> use, so `arrow-placement` means
        // one thing across every anchored surface in the library.
        const side = applyOverlayArrow(this.arrowElement ?? null, {
          placement,
          coords: arrow,
          enabled: this.arrow,
          arrowPlacement: this.arrowPlacement,
          arrowPadding,
          rtl: this.effectiveDirection === 'rtl',
          sizeProperty: '--arrow-size',
          fallbackSizeProperty: '--lr-popup-arrow-size',
        });
        this.applyArrowSidePart(side);
        if (placement !== this.resolvedPlacement) {
          this.resolvedPlacement = placement;
          this.applySidePart(placement);
        }
        this.emit('lr-reposition', { placement });
      },
    }, () => {
      // The owner controls `active`, so it stays. The popup that cannot be placed leaves layout, and
      // the next pass tries again.
      this.setPopupHiddenState(true);
    });
  }

  /** `flip-fallback-placements` is a space-delimited attribute, mirroring the upstream primitive.
   *  Unrecognised tokens are dropped rather than forwarded — Floating UI would otherwise place
   *  against a placement string it cannot resolve. */
  private get parsedFlipFallbackPlacements(): Placement[] | undefined {
    const raw = (this.flipFallbackPlacements ?? '').trim();
    if (!raw) return undefined;
    const parsed = raw.split(/[\s,]+/).filter((token): token is Placement => PLACEMENTS.has(token));
    return parsed.length ? parsed : undefined;
  }

  private teardown(): void {
    this.stopPlacing?.();
    this.stopPlacing = undefined;
    this.placingAnchorIdentity = undefined;
  }

  private resolveAnchor(): ResolvedPopupAnchor | null {
    const source = this.resolveAnchorSource();
    if (!source || !('rect' in source)) return source;
    return { target: virtualAnchorFromRect(source.rect), identity: source.identity };
  }

  private resolveAnchorSource(): PopupAnchorSource | null {
    if (this.virtualAnchor) {
      const candidate = this.virtualAnchor as VirtualAnchor;
      if (typeof candidate.getBoundingClientRect === 'function') {
        return { target: candidate, identity: candidate };
      }
      const rect = this.virtualAnchor as { x: number; y: number; width?: number; height?: number };
      const width = rect.width ?? 0;
      const height = rect.height ?? 0;
      if (![rect.x, rect.y, width, height].every(Number.isFinite)) return null;
      return {
        rect: { x: rect.x, y: rect.y, width: Math.max(0, width), height: Math.max(0, height) },
        identity: rect,
      };
    }
    if (this.anchor) {
      if (typeof this.anchor === 'string') {
        const root = this.getRootNode() as Document | ShadowRoot;
        const target = root.getElementById?.(this.anchor) ?? null;
        if (target) return { target, identity: target };
      } else if (typeof this.anchor.getBoundingClientRect === 'function') {
        if (!isElementNode(this.anchor) || this.anchor.isConnected) {
          return { target: this.anchor, identity: this.anchor };
        }
      }
    }
    if (this.for) {
      const root = this.getRootNode() as Document | ShadowRoot;
      const target = root.getElementById?.(this.for) ?? null;
      if (target) return { target, identity: target };
    }
    const slot = this.anchorSlotWrapper?.querySelector('slot');
    const lightAnchor = Array.from(this.children).find((el) => attributeOf(el, 'slot') === 'anchor') ?? null;
    const resolvedLightAnchor =
      lightAnchor && lightAnchor.localName === 'slot'
        ? (lightAnchor as HTMLSlotElement).assignedElements({ flatten: true })[0] ?? null
        : lightAnchor;
    const target =
      (slot as HTMLSlotElement | null)?.assignedElements({ flatten: true })[0] ??
      resolvedLightAnchor;
    return target?.isConnected ? { target, identity: target } : null;
  }

  private syncAnchorIdentityObservation(): void {
    this.stopAnchorIdentityObservation?.();
    this.stopAnchorIdentityObservation = undefined;
    if (!this.isConnected || !this.active || this.virtualAnchor) return;

    const directAnchor =
      this.anchor && typeof this.anchor !== 'string' && isElementNode(this.anchor)
        ? this.anchor
        : undefined;
    const observesHostRoot = typeof this.anchor === 'string' || Boolean(this.for) || Boolean(directAnchor);
    if (!observesHostRoot) return;

    const onIdentityChange = (): void => {
      const nextIdentity = this.resolveAnchorSource()?.identity;
      const currentIdentity = this.placingAnchorIdentity ?? this.positionedAnchorIdentity;
      if (nextIdentity !== currentIdentity) this.reposition();
    };
    this.stopAnchorIdentityObservation = observeOverlayAnchorRoots(this, directAnchor, onIdentityChange);
  }

  private setPositioned(positioned: boolean): void {
    this.anchorPositioned = positioned;
  }

  private readonly onAnchorSlotChange = (): void => {
    if (!this.active) return;
    const nextIdentity = this.resolveAnchorSource()?.identity;
    const currentIdentity = this.placingAnchorIdentity ?? this.positionedAnchorIdentity;
    if (nextIdentity !== currentIdentity) this.reposition();
  };

  /** A forwarding slot is a light-DOM child of the popup, so its non-composed `slotchange` event
   *  reaches the host but not the shadow-owned anchor slot listener below. */
  private readonly onForwardedAnchorSlotChange = (event: Event): void => {
    if ((event.target as Element | null)?.localName === 'slot') this.onAnchorSlotChange();
  };

  /** The resolved side lives in the part name, never as an attribute after `::part()` — that
   *  selector shape silently never matches. */
  private applySidePart(placement: Placement): void {
    const side = placement.split('-')[0]!; // split() always yields a first entry
    this.popup?.setAttribute('part', `popup ${side}`);
  }

  /** Same rule as `applySidePart`: the resolved side rides in the part name, never in an
   *  attribute after `::part()`. Matches `<lr-popover>`/`<lr-tooltip>`'s `arrow-<side>` token. */
  private applyArrowSidePart(side: 'top' | 'bottom' | 'left' | 'right'): void {
    this.arrowElement?.setAttribute('part', `arrow arrow-${side}`);
  }

  override render(): TemplateResult {
    const side = this.resolvedPlacement.split('-')[0];
    const paints = this.active && this.anchorPositioned;
    const awaitsPosition = this.active && !this.anchorPositioned;
    // Bound flush: the host is `display: contents`, so indentation here would render in the parent's
    // own flow under an inherited `pre` or `pre-wrap`.
    return html`${this.hoverBridge ? html`<span part="hover-bridge" ?data-active=${paints}></span>` : nothing}<span
        part="anchor"><slot name="anchor" @slotchange=${this.onAnchorSlotChange}></slot></span
      ><div part="popup ${side}" ?hidden=${this.popupHidden} ?inert=${live(this.popupHidden || !paints)} ?data-active=${paints} ?data-awaits-position=${awaitsPosition}
        ><slot></slot>${this.arrow ? html`<span part="arrow arrow-${side}"></span>` : nothing}</div>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-popup': LyraPopup; } }
