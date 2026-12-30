import { activeFocusFromHost } from '../../../internal/active-element.js';
import { css } from 'lit';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { glassSurfaceRules } from '../../../internal/glass-surface.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, disabledControl, focusRing, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import {
  mapAnchorClosePlacement,
  mapAnchorSurface,
  mapOverlayCloseButton,
  mapOverlayCloseButtonActive,
  mapOverlayCloseButtonHover,
  mapOverlayPanel,
  mapOverlayPanelLayer,
} from './map-overlay-panel.styles.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { deferredPlaceSession as place, type DeferredPlacementSession } from '../../../internal/anchored-overlay-runtime.js';
import { getInheritedPropertyDescriptor } from '../../../internal/data-descriptors.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  focusFirstAvailable,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { collectFocusableElements } from '../../../internal/focus-traversal.js';
import { activateNonmodalOverlay, type OverlayHandle } from '../../../internal/nonmodal-overlay-manager.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { reserveOverlayOrder } from '../../../internal/overlay-order.js';
import { nodeTypeOf } from '../../../internal/safe-dom-read.js';
import {
  collectAutofocusElements,
  observeOverlayStack,
  type OverlayStackEntrySnapshot,
} from '../../../internal/overlay-stack.js';
import { virtualAnchorFromRect } from '../../../internal/positioner-geometry.js';
import { admitMapAnchorOptions, type LyraMapAnchorBoundary, type LyraMapAnchorCloseDetail, type LyraMapAnchorCloseReason,
  type LyraMapAnchorSafeArea } from './map-anchor-options.js';
import { MAP_ANCHOR_SEAM, type MapAnchorChild, type MapAnchorOwnerOperation } from './map-anchor-seam.js';
import type { MapLibreMapCapability } from './map-loader.js';
import { mapOwnValue, renderedSizeKey } from './map-readers.js';
import type { MapHost, MapServices } from './map-session-context.js';

export const mapAnchorSurfaceStyles = css`
  [part='anchor'] {
    ${mapOverlayPanelLayer}
    ${mapOverlayPanel}
    ${mapAnchorSurface}
    display: flex;
    flex-direction: column;
    overflow: var(--lr-map-anchor-overflow, hidden);
    padding: var(--lr-map-anchor-padding, var(--lr-space-m));
  }
  [part='anchor-body'] {
    flex: 1 1 auto;
    min-block-size: 0;
    min-inline-size: 0;
    overflow: var(--lr-map-anchor-body-overflow, auto);
    overscroll-behavior: contain;
    padding-inline-end: var(--lr-map-anchor-close-reservation, 0);
  }
  :host([anchor-fill]) [part='anchor-body'] {
    display: flex;
    flex-direction: column;
    overflow: var(--lr-map-anchor-body-overflow, clip);
    padding-inline-end: 0;
  }
  :host([anchor-fill]) [part='anchor-body'] ::slotted(*) {
    flex: 1 1 auto;
    min-block-size: 0;
  }
  /* no-transition-needed: text anchor close keeps the instant action-bar response; icon close transitions below. */
  [part='anchor-close'] {
    ${iconHitTarget}
    display: block;
    flex: none;
    position: relative;
    ${mapAnchorClosePlacement}
    pointer-events: auto;
    max-inline-size: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
    margin-inline: var(--lr-map-anchor-close-margin, auto 0);
    margin-block: var(--lr-map-anchor-close-margin, var(--lr-space-xs) 0);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-button);
    background: var(--lr-color-surface);
    --_lr-glass-surface-fill: var(--_lr-map-action-fill, var(--lr-color-surface));
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
  }
  [part='anchor-close']:focus-visible { ${focusRing} }
  [part='anchor-close']:where(:disabled) { ${disabledControl} }
  ${glassSurfaceRules('[part="anchor-close"]:not([data-appearance="icon"])')}
  [part='anchor-close']:where(:not(:disabled):hover) {
    --_lr-map-action-fill: var(--lr-map-popup-close-button-hover-bg, var(--lr-map-action-hover-bg, var(--lr-color-brand-quiet)));
    color: var(--lr-map-popup-close-button-hover-color, var(--lr-color-brand));
  }
  [part='anchor-close']:where(:not(:disabled):active) {
    --_lr-map-action-fill: var(--lr-map-popup-close-button-active-bg, var(--lr-map-action-active-bg, ${activeFill('var(--lr-map-popup-close-button-hover-bg, var(--lr-map-action-hover-bg, var(--lr-color-brand-quiet)))')}));
    color: var(--lr-map-popup-close-button-active-color, var(--lr-color-brand));
  }
  /* anchorCloseAppearance='icon': the same borderless icon button lr-map-anchor renders, outside the
     glass action material, painting hover and press from the popup close-button properties. */
  [part='anchor-close'][data-appearance='icon'] {
    display: inline-flex;
    min-inline-size: max(var(--lr-size-24px), var(--lr-map-anchor-close-inline-size, var(--lr-icon-button-size)));
    min-block-size: max(var(--lr-size-24px), var(--lr-map-anchor-close-block-size, var(--lr-icon-button-size)));
    ${mapOverlayCloseButton}
    border-radius: var(--lr-map-anchor-close-radius, var(--lr-radius));
    color: var(--lr-map-anchor-close-color, var(--lr-color-text-quiet));
    transition: var(--lr-transition-interactive);
    ${iconCentring}
  }
  [part='anchor-close'][data-appearance='icon']:where(:hover) {
    ${mapOverlayCloseButtonHover}
  }
  [part='anchor-close'][data-appearance='icon']:where(:active) {
    ${mapOverlayCloseButtonActive}
  }
  [part='anchor-close-icon'] {
    display: inline-flex;
    font-size: var(--lr-font-size-lg);
  }
  @media (forced-colors: active) {
    /* Forced colors flatten the icon close button's hover and pressed fills, so give it a system edge. */
    [part='anchor-close'][data-appearance='icon']:where(:hover:not(:focus-visible)) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    /* The whole edge is set, so a keyboard or touch press without hover still draws it inside. */
    [part='anchor-close'][data-appearance='icon']:where(:active:not(:focus-visible)) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='anchor-close']:not([data-appearance='icon']):where(:not(:disabled):not(:focus-visible)):is(:hover, :active) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;

/** Controllers holding an Escape entry, across maps; Escape keeps the one containing focus on top. */
const escapeOwners = new Set<MapAnchorController>();
/** Each map's placed anchors, painted in raise order with the anchor containing focus in front. */
const rankings = new WeakMap<HTMLElement, Set<MapAnchorController>>();
const RANK = '--_lr-map-anchor-rank';
/** At most this many open child anchors of one map are placed, in document order. */
const LIMIT = 16;
/** Panel distance from its coordinate without an arrow, and the gap an arrow tip keeps from it. */
const ANCHOR_OFFSET = 12, ANCHOR_ARROW_GAP = 6;
type FenceInset = 'insetInlineStart' | 'insetInlineEnd' | 'insetBlockStart' | 'insetBlockEnd' | 'direction';
/** Writes a fence declaration only when it differs, so a camera frame that keeps the same insets
 * leaves style untouched between the geometry reads of every anchor it places. */
function writeFence(style: CSSStyleDeclaration, property: FenceInset, value: string): void {
  if (style[property] !== value) style[property] = value;
}
let raises = 0;
/** Entries registered while focus is in another anchor go just below its entry, newest highest. */
let insertions = 0;

/** The private map capabilities every anchor of one element shares. Generations identify the current engine. */
export interface MapAnchorMapHost {
  readonly element: HTMLElement & {
    readonly anchorBoundary?: LyraMapAnchorBoundary;
    readonly anchorSafeArea?: LyraMapAnchorSafeArea;
    readonly isUpdatePending: boolean;
    requestUpdate(): void;
    project(lngLat: readonly [number, number]): readonly [number, number] | undefined;
  };
  container(): HTMLElement | undefined;
  map(): MapLibreMapCapability | undefined;
  generations(): readonly [style: number, connection: number];
  updateActive(): boolean;
  afterUpdate(callback: () => void, key: string): void;
  interactionBlocked(): boolean;
  direction(): 'ltr' | 'rtl';
  /** The map's own safe area, with any observed `anchorAvoid` overlap folded in. */
  mapSafeArea(): LyraMapAnchorSafeArea | undefined;
}

/** One anchor's request, surface and notifications: the `anchor` slot, or one child anchor element. */
export interface MapAnchorHost extends MapAnchorMapHost {
  /** Unique per anchor, because deferred placement work is deduplicated by key. */
  readonly key: string;
  /** Owns Escape, focus return and the overlay stacking lease. */
  readonly overlayHost: HTMLElement;
  /** Set for a child anchor: it ranks, honours `[autofocus]` and repairs focus a removal dropped. */
  readonly child?: boolean;
  wrapper(): HTMLElement | undefined;
  /** The inset clipping fence inside the map allocation. */
  fence(): HTMLElement | undefined;
  /** The slot whose assigned content is placed. */
  content(): HTMLSlotElement | null | undefined;
  /** Whether the engine can place the anchor now. */
  styleLoaded(): boolean;
  /** The open request, compared by identity; `null` once withdrawn. */
  request(): readonly [number, number] | null | undefined;
  boundary(): LyraMapAnchorBoundary | undefined;
  safeArea(): LyraMapAnchorSafeArea | undefined;
  closable(): boolean;
  /** Minimum CSS-pixel distance of the arrow from the panel's corners; 8 when absent. */
  arrowPadding?(): number;
  /** Whether the request owner has an uncommitted update. */
  pending(): boolean;
  /** Withdraws the request when `close()` accepts it. */
  retire?(): void;
  requestClose?(detail: LyraMapAnchorCloseDetail): boolean;
  emitClose?(detail: LyraMapAnchorCloseDetail): void;
  /** Handles Escape instead of `close('escape')`. */
  escape?(): void;
  /** Focus-repair target after the return target. */
  fallback?(): HTMLElement | null;
  /** The focused element a removal may already have dropped to the body. */
  lost?(): Element | undefined;
  /** Placed once positioned; unplaced when hidden. */
  placed?(placed: boolean): void;
  /** Consumes a child's first-placement autofocus request, retained across engine reconnects. */
  autofocus?(): boolean;
}

/** Shared per-pass geometry cache so syncing multiple child anchors reads each container and
 *  boundary rect once per camera frame instead of interleaving reads with writes. */
interface AnchorSyncBatch {
  readonly containerMetrics: Map<HTMLElement, { readonly width: number; readonly height: number; readonly rect: DOMRect }>;
  readonly boundaryRects: Map<Element, DOMRect>;
}

/** Active multi-anchor sync pass collecting Phase 1 reads before running shared write/measure/commit phases. */
let activeAnchorSyncPass: { readonly batch: AnchorSyncBatch; readonly prepared: PreparedAnchorSync[] } | undefined;

function createAnchorSyncBatch(): AnchorSyncBatch {
  return {
    containerMetrics: new Map(),
    boundaryRects: new Map(),
  };
}

interface PreparedAnchorSync {
  readonly controller: MapAnchorController;
  readonly document: Document;
  readonly map: MapLibreMapCapability | undefined;
  readonly wrapper: HTMLElement;
  readonly arrow: HTMLElement | null;
  readonly arrowPadding: number;
  readonly offset: number;
  readonly container: HTMLElement;
  readonly fence: HTMLElement;
  readonly direction: 'ltr' | 'rtl';
  readonly style: number;
  readonly connection: number;
  readonly boundaries: readonly Element[];
  readonly safeArea: Readonly<Required<LyraMapAnchorSafeArea>>;
  readonly start: number;
  readonly end: number;
  readonly top: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
  readonly containerRect: DOMRect;
  readonly boundaryRects: readonly DOMRect[];
  readonly point: readonly [number, number];
  readonly coordinates: readonly [number, number] | null | undefined;
  readonly current: () => boolean;
  clip?: DOMRect;
}

interface MapAnchorPlacement {
  readonly document: Document;
  readonly map: MapLibreMapCapability | undefined;
  readonly wrapper: HTMLElement;
  readonly arrow: HTMLElement | null;
  readonly arrowPadding: number;
  readonly offset: number;
  readonly container: HTMLElement;
  readonly fence: HTMLElement;
  readonly direction: 'ltr' | 'rtl';
  readonly style: number;
  readonly connection: number;
  readonly boundaries: readonly Element[];
  readonly safeArea: Readonly<Required<LyraMapAnchorSafeArea>>;
  rect: DOMRect;
  current(): boolean;
  publish(): void;
  handle?: DeferredPlacementSession;
}

/**
 * Placement, focus return and closable Escape ownership for one anchor: an element's `anchor`
 * slot, or one `lr-map-anchor` child. Loaded on demand once a coordinate is requested or a child
 * opens; the elements keep their slots, localized close actions and public entry points.
 */
export class MapAnchorController {
  #epoch = 0;
  #placed = false;
  #placedCoordinates?: readonly [number, number] | null;
  #closingState = false;
  private overlay?: OverlayHandle;
  #returnTarget?: HTMLElement;
  #boundaryObserver?: ResizeObserver;
  #observedBoundaries: readonly Element[] = [];
  #placement?: MapAnchorPlacement;
  readonly #frame = new OwnedFrame(this.host.element);
  /** When this anchor was last raised; the most recently raised one is painted in front. */
  #raisedAt = 0;
  /** The shared stack order of the current Escape entry. */
  #order = 0;
  /** The next placement starts a session: it raises the anchor and honours a child's `[autofocus]`. */
  #fresh = true;
  private listening = false;
  #listenedWrapper?: HTMLElement;
  #arrowObserver?: ResizeObserver;
  #observedArrow?: HTMLElement;
  #measuredArrow?: { readonly element: HTMLElement; readonly document: Document; readonly height: number };
  readonly #onWrapperPointerDown = (): void => { this.raise(); };
  readonly #onWrapperFocusOut = (): void => { queueMicrotask(() => { this.focusOut(); }); };

  constructor(private readonly host: MapAnchorHost) {
    if (!host.child && host.element.shadowRoot) {
      adoptStyles(host.element.shadowRoot, mapAnchorSurfaceStyles.cssText);
    }
  }

  #unlistenWrapper(): void {
    if (this.#listenedWrapper) {
      this.#listenedWrapper.removeEventListener('pointerdown', this.#onWrapperPointerDown);
      this.#listenedWrapper.removeEventListener('focusout', this.#onWrapperFocusOut);
      this.#listenedWrapper = undefined;
    }
    this.listening = false;
  }

  /** True while `close()` clears `anchorLngLat`, which then must not hide the anchor a second time. */
  get closing(): boolean { return this.#closingState; }

  #view(): (Window & typeof globalThis) | null {
    return (this.host.element.ownerDocument as Document | undefined)?.defaultView ?? null;
  }

  /** Rejects stale geometry immediately while retaining the placement subscriptions. */
  invalidate(): void {
    this.#epoch += 1;
    this.#placed = false; this.#placedCoordinates = undefined;
    this.#placement?.handle?.invalidate();
    this.overlay?.suspend();
  }

  stop(): void {
    this.invalidate();
    this.#measuredArrow = undefined;
    const placement = this.#placement; this.#placement = undefined;
    placement?.handle?.();
  }

  /** Runs `sync()` on the next animation frame, once however many callers ask. */
  schedule(): void {
    this.invalidate();
    if (this.#frame.pending) return;
    const view = this.#view();
    if (!view || typeof view.requestAnimationFrame !== 'function') {
      this.sync();
      return;
    }
    this.#frame.schedule(() => {
      this.sync();
    });
  }

  #cancelFrame(): void {
    if (!this.#frame.pending) return;
    this.#frame.cancel();
  }

  focus(): boolean {
    const wrapper = this.host.wrapper();
    if (!wrapper || !this.#isOpen()) return false;
    const epoch = this.#epoch;
    const targets = collectFocusableElements(wrapper);
    if (epoch !== this.#epoch || !this.#isOpen() || targets.length === 0) return false;
    this.#captureReturnTarget(wrapper);
    if (epoch !== this.#epoch || !this.#isOpen()) return false;
    // The scroll body's own tab stop, kept only while it overflows, yields to the controls inside
    // it and to the close button.
    const body = wrapper.querySelector(':scope > [part~="body"]');
    const focused = focusFirstAvailable(body ? [...targets.filter(target => target !== body), ...targets.filter(target => target === body)] : targets);
    return focused && epoch === this.#epoch && this.#isOpen();
  }

  #isOpen(): boolean {
    const host = this.host, wrapper = host.wrapper();
    return host.element.isConnected && !!host.map() && host.styleLoaded() && this.#placed &&
      !host.pending() && this.#placedCoordinates === host.request() &&
      !!wrapper && !wrapper.hidden && !host.interactionBlocked() && this.#hasContent();
  }

  #captureReturnTarget(wrapper: HTMLElement): void {
    const active = activeFocusFromHost(this.host.element);
    if (active && !composedContains(wrapper, active)) this.#keepReturnTarget(active);
  }

  #keepReturnTarget(element: Element): void {
    try {
      const descriptor = getInheritedPropertyDescriptor(element, 'focus');
      if (descriptor && Object.hasOwn(descriptor, 'value') && typeof descriptor.value === 'function') {
        this.#returnTarget = element as HTMLElement;
        this.overlay?.updateRestoreFocusTo(this.#returnTarget);
      }
    } catch { /* A missing focus capability does not create a return target. */ }
  }

  #requestingClose = false;
  close(reason: LyraMapAnchorCloseReason): boolean {
    const host = this.host, wrapper = host.wrapper();
    if (this.#requestingClose || !wrapper || !this.#isOpen()) return false;
    const requestEpoch = this.#epoch, map = host.map(), coordinates = host.request();
    const detail = Object.freeze({ reason } satisfies LyraMapAnchorCloseDetail);
    const repair = captureComposedFocusRepair(wrapper, this.#returnTarget);
    if (requestEpoch !== this.#epoch || !this.#isOpen()) return false;
    this.#requestingClose = true;
    try { if (host.requestClose?.(detail) === false) return false; }
    finally { this.#requestingClose = false; }
    if (requestEpoch !== this.#epoch || map !== host.map() || coordinates !== host.request() || !this.#isOpen()) return false;
    this.#closingState = true;
    try { host.retire?.(); } finally { this.#closingState = false; }
    this.hide(false, true);
    const epoch = this.#epoch;
    host.emitClose?.(detail);
    if (repair && epoch === this.#epoch && host.request() === null) applyComposedFocusRepair(repair);
    return true;
  }

  hide(restore = true, retire = false): void {
    const host = this.host, wrapper = host.wrapper();
    const requestEpoch = this.#epoch, map = host.map(), coordinates = host.request();
    const repair = restore && wrapper ? this.#repairFrom(wrapper) : null;
    if (requestEpoch !== this.#epoch || map !== host.map() || coordinates !== host.request()) return;
    this.stop();
    if (wrapper) wrapper.hidden = true;
    if (rankings.get(host.element)?.delete(this)) { wrapper?.style.removeProperty(RANK); MapAnchorController.#rank(host.element); }
    host.placed?.(false);
    const epoch = this.#epoch;
    if (retire) {
      const overlay = this.overlay; this.overlay = undefined; this.#returnTarget = undefined; this.#fresh = true;
      escapeOwners.delete(this);
      overlay?.deactivate({ restoreFocus: false });
    } else this.overlay?.suspend();
    if (repair && epoch === this.#epoch && !this.#placed) this.repair(repair);
  }

  /** Focus inside the anchor, captured before an accepted close hides it. */
  capture(): ComposedFocusRepairSnapshot | null {
    const wrapper = this.host.wrapper();
    return wrapper ? this.#repairFrom(wrapper) : null;
  }

  /** Returns captured focus to the return target, else the fallback, unless focus has since moved on. */
  repair(snapshot: unknown): void {
    if (!snapshot) return;
    const repair = snapshot as ComposedFocusRepairSnapshot;
    applyComposedFocusRepair(repair, [repair.candidate, this.host.fallback?.()]);
  }

  /** Focus inside `wrapper` now, or focus a removed child anchor already dropped to the body. */
  #repairFrom(wrapper: HTMLElement): ComposedFocusRepairSnapshot | null {
    const host = this.host, document = wrapper.ownerDocument, lost = host.lost?.(), active = activeFocusFromHost(wrapper);
    const candidate = (): HTMLElement | null => this.#returnTarget ?? host.fallback?.() ?? null;
    const target = lost && (!active || active === document.body || active === document.documentElement) ? candidate() : null;
    return captureComposedFocusRepair(wrapper, candidate) ??
      (lost && target ? { activeElement: lost, candidate: target, document, owner: wrapper } : null);
  }

  /** Brings a placed anchor to the front of its map's paint order and, for focus or a press, of the anchors' Escape order. */
  raise(escape = true): void {
    if (!rankings.get(this.host.element)?.has(this) || !this.#ranked()) return;
    this.#raisedAt = ++raises;
    MapAnchorController.#rank(this.host.element);
    if (escape) this.#reRegister();
  }

  /** Child anchors rank; the slot anchor joins only while its map places at least one child. */
  #ranked(): boolean {
    return !!this.host.child || [...rankings.get(this.host.element) ?? []].some(member => member.host.child);
  }

  /** Joins the map's ranking once placed; the first placement of a session raises and autofocuses. */
  #enter(wrapper: HTMLElement): void {
    const host = this.host, members = rankings.get(host.element) ?? new Set<MapAnchorController>();
    rankings.set(host.element, members);
    const joined = !members.has(this);
    members.add(this);
    host.placed?.(true);
    if (!host.child && (!this.listening || this.#listenedWrapper !== wrapper)) {
      this.#unlistenWrapper();
      this.listening = true;
      this.#listenedWrapper = wrapper;
      wrapper.addEventListener('pointerdown', this.#onWrapperPointerDown);
      wrapper.addEventListener('focusout', this.#onWrapperFocusOut);
    }
    if (!this.#fresh) { if (joined) MapAnchorController.#rank(host.element); return; }
    this.#fresh = false;
    // The new Escape entry is already ordered; opening only brings the panel to the front.
    this.raise(false);
    if (!host.autofocus?.() || composedContains(wrapper, activeFocusFromHost(wrapper))) return;
    for (const target of collectAutofocusElements(wrapper)) {
      if (focusFirstAvailable(target) || focusFirstAvailable(collectFocusableElements(target))) break;
    }
  }

  /** Writes each placed anchor's paint rank: raise order, the anchor containing focus in front. */
  static #rank(map: HTMLElement): readonly MapAnchorController[] {
    const members = [...rankings.get(map) ?? []], ranked = members.some(member => member.host.child);
    const active = activeFocusFromHost(map), keys = new Map<MapAnchorController, number>();
    for (const member of members) {
      const wrapper = member.host.wrapper();
      keys.set(member, wrapper && composedContains(wrapper, active) ? raises + 1 : member.#raisedAt);
    }
    members.sort((a, b) => keys.get(a)! - keys.get(b)!);
    members.forEach((member, index) => {
      const style = member.host.wrapper()?.style;
      if (ranked) style?.setProperty(RANK, String(index));
      else style?.removeProperty(RANK);
    });
    return members;
  }

  /** Focus has settled outside the old control; restore recency if no anchor still holds it. */
  focusOut(): void {
    if (!this.#ranked()) return;
    const members = MapAnchorController.#rank(this.host.element);
    for (let index = members.length - 1; index >= 0; index--) {
      const member = members[index]!;
      if (member.host.closable() && member.#isOpen()) { member.#reRegister(); break; }
    }
  }

  /** Moves this Escape entry on top, but only past other anchors' entries and the overlays nested in them. */
  #reRegister(): void {
    const host = this.host, overlay = this.overlay, wrapper = host.wrapper();
    if (!overlay || overlay.isTopmost() || !wrapper) return;
    let entries: readonly OverlayStackEntrySnapshot[] = [];
    observeOverlayStack(host.element.ownerDocument, snapshot => { entries = snapshot.entries; })();
    const index = entries.findIndex(entry => entry.host === host.overlayHost);
    const anchored = (other: HTMLElement): boolean => [...escapeOwners].some(owner => {
      const panel = owner.host.wrapper();
      return owner !== this && (owner.host.overlayHost === other || !!panel && composedContains(panel, other));
    });
    if (index < 0 || entries.slice(index + 1).some(entry => composedContains(wrapper, entry.host) || !anchored(entry.host))) return;
    this.overlay = this.#activate();
  }

  /**
   * Registers this nonmodal Escape entry: on top, or, while focus is inside another ranked anchor,
   * just below that anchor's entry, so Escape keeps closing the anchor the user is in (and the
   * overlays nested in it) before one opened meanwhile.
   */
  #activate(below = false): OverlayHandle {
    const host = this.host, document = host.element.ownerDocument;
    const focused = below ? [...escapeOwners].find(owner => {
      const wrapper = owner.host.wrapper();
      return owner !== this && owner.#ranked() && !!wrapper && composedContains(wrapper, activeFocusFromHost(wrapper));
    }) : undefined;
    const order = this.#order = focused ? focused.#order - 1 / (++insertions + 1) : reserveOverlayOrder(document)(document)!;
    return activateNonmodalOverlay({ host: host.overlayHost, panel: () => host.wrapper() ?? null,
      onEscape: () => { if (host.escape) host.escape(); else this.close('escape'); }, beforeInitialFocus: () => false,
      restoreFocusTo: () => this.#returnTarget ?? null, orderReservation: destination => destination === document ? order : undefined });
  }

  /** Retires placement, Escape ownership and boundary observation before the engine is removed. */
  dispose(): void {
    this.#cancelFrame();
    this.hide(true, true);
    this.#unlistenWrapper();
    this.#stopObservingBoundaries();
  }

  /** Overflow retains its open request and autofocus history, but owns no placement observers. */
  suspendAdmission(): void {
    this.#cancelFrame();
    this.hide();
    if (this.#placement || this.#placed) return;
    this.#stopObservingBoundaries();
  }

  #syncOverlay(wrapper: HTMLElement): void {
    const host = this.host, element = host.element;
    if (!host.closable()) {
      const overlay = this.overlay; this.overlay = undefined; escapeOwners.delete(this);
      overlay?.deactivate({ restoreFocus: false }); return;
    }
    if (!this.overlay) {
      const epoch = this.#epoch;
      this.#captureReturnTarget(wrapper);
      if (epoch !== this.#epoch || !this.#placed || !element.isConnected) return;
      const overlay = this.#activate(this.#ranked());
      if (epoch === this.#epoch && this.#placed && element.isConnected && host.closable() && !this.overlay) {
        this.overlay = overlay; escapeOwners.add(this);
      } else overlay.deactivate({ restoreFocus: false });
    } else this.overlay.resume();
  }

  #hasContent(): boolean {
    return this.host.content()?.assignedNodes({ flatten: true }).some(node => nodeTypeOf(node) === 1 || nodeTypeOf(node) === 3 && !!node.textContent?.trim()) ?? false;
  }

  /** Reads the arrow's height again, and places the panel, when a style changes its size. */
  #observeArrow(arrow: HTMLElement): void {
    this.#arrowObserver?.disconnect();
    this.#observedArrow = arrow;
    const ResizeObserverClass = this.#view()?.ResizeObserver;
    if (!ResizeObserverClass) return;
    let height = this.#measuredArrow?.height ?? 0;
    this.#arrowObserver = new ResizeObserverClass((entries) => {
      const next = entries[entries.length - 1]!.contentRect.height;
      // A hidden panel measures zero and is placed again when it shows.
      if (Math.abs(next - height) < 0.1 || arrow.getClientRects().length === 0) return;
      height = next;
      this.#measuredArrow = undefined;
      if (this.host.element.isConnected) this.schedule();
    });
    this.#arrowObserver.observe(arrow);
  }

  #stopObservingArrow(): void {
    this.#arrowObserver?.disconnect();
    this.#arrowObserver = undefined;
    this.#observedArrow = undefined;
    this.#measuredArrow = undefined;
  }

  #stopObservingBoundaries(): void {
    this.#stopObservingArrow();
    this.#boundaryObserver?.disconnect();
    this.#boundaryObserver = undefined;
    this.#observedBoundaries = [];
  }

  #observeBoundaries(boundaries: readonly Element[]): void {
    if (boundaries.length === this.#observedBoundaries.length && boundaries.every((value, index) => value === this.#observedBoundaries[index])) return;
    this.#boundaryObserver?.disconnect(); this.#boundaryObserver = undefined;
    this.#observedBoundaries = [...boundaries];
    const ResizeObserverClass = this.#view()?.ResizeObserver;
    if (!ResizeObserverClass || boundaries.length === 0) return;
    let sizes = boundaries.map(renderedSizeKey);
    this.#boundaryObserver = new ResizeObserverClass(() => {
      const next = boundaries.map(renderedSizeKey);
      if (next.every((value, index) => value === sizes[index])) return;
      sizes = next;
      if (this.host.element.isConnected) this.schedule();
    });
    for (const boundary of boundaries) this.#boundaryObserver.observe(boundary);
  }

  /** Raises the anchor when focus enters it from outside and retains where focus came from as the return target. */
  focusIn(event: FocusEvent): void {
    const wrapper = this.host.wrapper(), previous = event.relatedTarget, view = this.#view();
    if (wrapper && view && !(isElementNode(previous) && composedContains(wrapper, previous))) this.raise();
    if (!wrapper || !view || !isElementNode(previous) || previous.ownerDocument !== this.host.element.ownerDocument || composedContains(wrapper, previous)) return;
    this.#keepReturnTarget(previous);
  }

  /** The anchor's container-relative pixel position while its safe own coordinates are on screen. */
  #point(): readonly [number, number] | undefined {
    const host = this.host, position = host.request();
    if (!isRuntimeArray(position)) return undefined;
    const lng = mapOwnValue(position, '0'), lat = mapOwnValue(position, '1');
    if (typeof lng !== 'number' || !Number.isFinite(lng) || typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat) > 90) return undefined;
    return host.element.project([lng, lat]);
  }

  /** Owns placement only after the current deferred positioner callback has measured the anchor. */
  sync(): void {
    if (activeAnchorSyncPass) {
      const prepared = this.prepareSync(activeAnchorSyncPass.batch);
      if (prepared) activeAnchorSyncPass.prepared.push(prepared);
      return;
    }
    const prepared = this.prepareSync(createAnchorSyncBatch());
    if (!prepared) return;
    this.applyFenceStyles(prepared);
    if (!this.measureFenceClip(prepared)) return;
    this.commitSync(prepared);
  }

  /** Phase 1 (pure reads): validates state, observes boundaries, and collects container/boundary geometry. */
  prepareSync(batch: AnchorSyncBatch): PreparedAnchorSync | null {
    const host = this.host, element = host.element;
    this.invalidate();
    if (host.updateActive()) {
      const [generation, connection] = host.generations(), map = host.map();
      host.afterUpdate(() => {
        const [style, current] = host.generations();
        if (element.isConnected && current === connection && style === generation && host.map() === map) this.sync();
      }, `${host.key}-${connection}-${generation}`);
      return null;
    }
    const wrapper = host.wrapper(), container = host.container(), fence = host.fence();
    if (!wrapper || !container || !fence || !element.isConnected || !host.map() || !host.styleLoaded() ||
      host.interactionBlocked() || !this.#hasContent()) { this.hide(); return null; }
    const arrow = host.child && wrapper.hasAttribute('data-arrow')
      ? wrapper.querySelector<HTMLElement>('[part~="arrow"]') : null;
    const arrowPadding = Math.max(0, finiteNumber(host.arrowPadding?.() ?? 8, 8));
    const document = element.ownerDocument, [style, connection] = host.generations();
    // The arrow hangs its own resolved height past the panel, so the panel stands off by that
    // height plus a fixed gap; the default arrow keeps the original 12 px distance. A document
    // without a window resolves no style, so it keeps that default too.
    let offset = ANCHOR_OFFSET;
    if (arrow) {
      let arrowHeight: number;
      if (this.#measuredArrow?.element === arrow && this.#measuredArrow.document === document) {
        arrowHeight = this.#measuredArrow.height;
      } else {
        const view = this.#view();
        arrowHeight = Math.max(0, finiteNumber(view ? Number.parseFloat(view.getComputedStyle(arrow).height) : Number.NaN, 6));
        this.#measuredArrow = { element: arrow, document, height: arrowHeight };
        if (this.#observedArrow !== arrow) this.#observeArrow(arrow);
      }
      offset = ANCHOR_ARROW_GAP + arrowHeight;
    } else {
      this.#stopObservingArrow();
    }
    const epoch = this.#epoch, map = host.map(), coordinates = host.request();
    const boundary = host.boundary(), safeArea = host.safeArea(), direction = host.direction();
    const current = (): boolean => element.isConnected && element.ownerDocument === document &&
      host.map() === map && host.styleLoaded() && host.generations()[0] === style && host.generations()[1] === connection &&
      host.wrapper() === wrapper && host.container() === container && host.fence() === fence &&
      epoch === this.#epoch && host.request() === coordinates && host.boundary() === boundary &&
      host.safeArea() === safeArea && host.direction() === direction && !host.interactionBlocked();
    try {
      const admitted = admitMapAnchorOptions({ boundary, safeArea }, element.ownerDocument, { current });
      if (!admitted.ok || !current()) { if (epoch === this.#epoch) this.hide(); return null; }
      this.#observeBoundaries(admitted.boundaries);
      const point = this.#point();
      if (!current()) return null;
      let metrics = batch.containerMetrics.get(container);
      if (!metrics) {
        const width = finiteRange(container.clientWidth, 0, 0);
        const height = finiteRange(container.clientHeight, 0, 0);
        const rect = container.getBoundingClientRect();
        metrics = { width, height, rect };
        batch.containerMetrics.set(container, metrics);
      }
      if (!current()) return null;
      const { width, height, rect: containerRect } = metrics;
      const edges = admitted.safeArea;
      const start = Math.min(width, edges.inlineStart), end = Math.min(width, edges.inlineEnd);
      const top = Math.min(height, edges.blockStart), bottom = Math.min(height, edges.blockEnd);
      if (!point || !(point[0] >= 0 && point[1] >= 0 && point[0] <= width && point[1] <= height) ||
        start + end >= width || top + bottom >= height) { this.hide(); return null; }
      const boundaryRects: DOMRect[] = [];
      for (const clipping of admitted.boundaries) {
        let bounds = batch.boundaryRects.get(clipping);
        if (!bounds) {
          bounds = clipping.getBoundingClientRect();
          batch.boundaryRects.set(clipping, bounds);
        }
        if (!current()) return null;
        boundaryRects.push(bounds);
      }
      return {
        controller: this,
        document,
        map,
        wrapper,
        arrow,
        arrowPadding,
        offset,
        container,
        fence,
        direction,
        style,
        connection,
        boundaries: admitted.boundaries,
        safeArea: edges,
        start,
        end,
        top,
        bottom,
        width,
        height,
        containerRect,
        boundaryRects,
        point,
        coordinates,
        current,
      };
    } catch {
      if (current()) this.hide();
      return null;
    }
  }

  /** Phase 2 (pure fence style writes): writes fence insets only when changed. */
  applyFenceStyles(prepared: PreparedAnchorSync): void {
    if (!prepared.current()) return;
    try {
      const { fence, start, end, top, bottom, direction } = prepared;
      writeFence(fence.style, 'insetInlineStart', `${start}px`);
      writeFence(fence.style, 'insetInlineEnd', `${end}px`);
      writeFence(fence.style, 'insetBlockStart', `${top}px`);
      writeFence(fence.style, 'insetBlockEnd', `${bottom}px`);
      // A child's own `dir` styles its panel; its logical safe area still follows the map.
      if (this.host.child) writeFence(fence.style, 'direction', direction);
    } catch {
      if (prepared.current()) this.hide();
    }
  }

  /** Phase 3 (pure fence geometry read): reads fence bounding box after all fence writes finish. */
  measureFenceClip(prepared: PreparedAnchorSync): boolean {
    if (!prepared.current()) return false;
    try {
      prepared.clip = prepared.fence.getBoundingClientRect();
      return prepared.current();
    } catch {
      if (prepared.current()) this.hide();
      return false;
    }
  }

  /** Phase 4 (pure writes + placement): validates clipped bounds, reveals wrapper, and updates placement. */
  commitSync(prepared: PreparedAnchorSync): void {
    const {
      document, map, wrapper, arrow, arrowPadding, offset, container, fence, direction,
      style, connection, boundaries, safeArea: edges, width, height, containerRect: rect,
      boundaryRects, point, coordinates, current, clip,
    } = prepared;
    if (!clip || !current()) return;
    try {
      let left = clip.left, right = clip.right, upper = clip.top, lower = clip.bottom;
      for (const bounds of boundaryRects) {
        left = Math.max(left, bounds.left); right = Math.min(right, bounds.right);
        upper = Math.max(upper, bounds.top); lower = Math.min(lower, bounds.bottom);
      }
      if (!(right - left > 16 && lower - upper > 16)) { this.hide(); return; }
      wrapper.hidden = false;
      const pointRect = virtualAnchorFromRect({ x: rect.left + point[0] * rect.width / width,
        y: rect.top + point[1] * rect.height / height }).getBoundingClientRect();
      const publish = (): void => {
        if (!current() || !this.#hasContent()) return;
        const first = !this.#placed;
        if (first) this.#captureReturnTarget(wrapper);
        if (!current()) return;
        this.#placed = true; this.#placedCoordinates = coordinates;
        this.#syncOverlay(wrapper);
        if (first && current()) this.#enter(wrapper);
      };
      const previous = this.#placement;
      if (previous?.handle?.isActive() && previous.document === document && previous.map === map && previous.wrapper === wrapper &&
        previous.arrow === arrow && previous.arrowPadding === arrowPadding && previous.offset === offset && previous.container === container && previous.fence === fence && previous.direction === direction &&
        previous.style === style && previous.connection === connection &&
        previous.boundaries.length === boundaries.length &&
        previous.boundaries.every((value, index) => value === boundaries[index]) &&
        previous.safeArea.blockStart === edges.blockStart && previous.safeArea.blockEnd === edges.blockEnd &&
        previous.safeArea.inlineStart === edges.inlineStart && previous.safeArea.inlineEnd === edges.inlineEnd) {
        previous.rect = pointRect; previous.current = current; previous.publish = publish;
        previous.handle?.update();
        return;
      }
      this.#placement = undefined;
      previous?.handle?.();
      if (!current()) return;
      const placement: MapAnchorPlacement = { document, map, wrapper, arrow, arrowPadding, offset, container, fence, direction, style, connection,
        boundaries, safeArea: edges, rect: pointRect, current, publish };
      this.#placement = placement;
      const handle = place({ contextElement: container, getBoundingClientRect: () => placement.rect }, wrapper, {
        placement: 'top', strategy: 'absolute', offset, boundary: [fence, ...boundaries], padding: 8, shiftCrossAxis: true,
        arrow: arrow ?? undefined,
        arrowPadding,
        onPlaced: ({ placement: resolved, arrow: coords }) => {
          if (this.#placement !== placement || !placement.current()) return;
          if (arrow && coords?.x !== undefined) {
            // The positioner reports a physical offset, and the map flips between top and bottom.
            arrow.style.left = `${coords.x}px`;
            arrow.dataset['side'] = resolved === 'top' ? 'bottom' : 'top';
          }
          placement.publish();
        },
      });
      if (!current() || this.#placement !== placement) {
        if (this.#placement === placement) this.#placement = undefined;
        handle(); return;
      }
      placement.handle = handle;
      void handle.ready.then(ready => { if (!ready && this.#placement === placement && placement.current()) this.hide(); });
    } catch { if (current()) this.hide(); }
  }
}

/** The map capabilities its child anchors add. */
export interface MapAnchorChildrenHost extends MapAnchorMapHost {
  /** True once the engine has loaded a style, and through later same-engine style replacements. */
  engineReady(): boolean;
  /** The focusable map region, a focus-repair fallback. */
  canvas(): HTMLElement | null;
}

interface MapAnchorChildEntry {
  readonly controller: MapAnchorController;
  readonly listener: (event: Event) => void;
  /** Among the first open anchors in document order, so it may be placed. */
  admitted: boolean;
  /** Its open state when last synchronized: a close retires the anchor, a reopen starts a session. */
  open: boolean;
  /** Where focus last was inside it, kept until focus provably leaves (a removal drops it to the body). */
  focused?: Element;
}

const CHILD_EVENTS = ['focusin', 'focusout', 'pointerdown'] as const;

/** Placement of one map's `lr-map-anchor` children, created once one of them opens. */
export class MapAnchorChildren {
  private readonly entries = new Map<MapAnchorChild, MapAnchorChildEntry>();
  readonly #admittedControllers = new Set<MapAnchorController>();
  #serial = 0;
  #syncQueued = false;

  readonly #dirty = new Set<MapAnchorChild>();
  /** How many open children are placed, while more are open. */
  limit: number | undefined;

  #queueSync(anchor?: MapAnchorChild): void {
    if (anchor) this.#dirty.add(anchor);
    if (this.#syncQueued) return;
    this.#syncQueued = true;
    queueMicrotask(() => {
      if (!this.#syncQueued) return;
      this.#syncQueued = false;
      const pending = new Set(this.#dirty);
      this.#dirty.clear();
      if (this.host.element.isConnected) this.#syncBatch(pending);
    });
  }

  constructor(private readonly host: MapAnchorChildrenHost, anchors: Iterable<MapAnchorChild>) {
    for (const anchor of anchors) this.#attach(anchor);
  }

  /** Applies one child's request; `capture` returns a focus snapshot and `focus` whether it moved focus. */
  run(anchor: MapAnchorChild, operation: MapAnchorOwnerOperation, value?: unknown): unknown {
    const entry = this.entries.get(anchor);
    switch (operation) {
      case 'attach': this.#attach(anchor); this.#queueSync(anchor); return undefined;
      case 'detach':
        if (entry) {
          for (const type of CHILD_EVENTS) anchor.removeEventListener(type, entry.listener);
          this.entries.delete(anchor); entry.controller.dispose(); this.#queueSync();
        }
        return undefined;
      case 'capture': return entry?.controller.capture();
      case 'retire':
        if (entry) {
          // The accepted close owns its captured repair, including removal from a close listener.
          entry.open = false; entry.focused = undefined; entry.controller.hide(false, true);
        }
        return undefined;
      case 'repair':
        if (value) {
          const repair = value as ComposedFocusRepairSnapshot;
          applyComposedFocusRepair(repair, [repair.candidate, this.host.canvas()]);
        }
        return undefined;
      case 'focus': return entry?.controller.focus() ?? false;
      default: if (entry) this.#queueSync(anchor); return undefined;
    }
  }

  /** Re-places every admitted child after a map or document-order change. */
  sync(): void { this.#syncQueued = false; this.#dirty.clear(); this.#syncBatch(); }

  schedule(): void { this.#each(controller => { controller.schedule(); }); }

  /** Batches geometry reads before fence writes and wrapper reveals across all admitted children. */
  #syncBatch(dirty?: ReadonlySet<MapAnchorChild>): void {
    const controllers: MapAnchorController[] = [];
    this.#each(controller => { controllers.push(controller); }, dirty);
    if (controllers.length === 0) return;
    const pass = { batch: createAnchorSyncBatch(), prepared: [] as PreparedAnchorSync[] };
    const previous = activeAnchorSyncPass;
    activeAnchorSyncPass = pass;
    try {
      for (const controller of controllers) controller.sync();
    } finally {
      activeAnchorSyncPass = previous;
    }
    if (pass.prepared.length === 0) return;
    for (const item of pass.prepared) item.controller.applyFenceStyles(item);
    const measured: PreparedAnchorSync[] = [];
    for (const item of pass.prepared) {
      if (item.controller.measureFenceClip(item)) measured.push(item);
    }
    for (const item of measured) item.controller.commitSync(item);
  }

  invalidate(): void { for (const controller of this.#admittedControllers) controller.invalidate(); }

  stop(): void { for (const { controller } of this.entries.values()) controller.stop(); }

  /** Hides every open child while the map is interaction-blocked. */
  hide(): void { for (const { controller, open } of this.entries.values()) if (open) controller.hide(); }

  /** Retires every child's placement before the engine is removed; their `open` requests remain. */
  dispose(): void { this.#syncQueued = false; this.#dirty.clear(); for (const { controller } of this.entries.values()) controller.dispose(); }

  #each(place: (controller: MapAnchorController) => void, dirty?: ReadonlySet<MapAnchorChild>): void {
    const changed = this.#admit();
    for (const [anchor, entry] of this.entries) {
      if (anchor.open) {
        entry.open = true;
        if (entry.admitted) {
          if (!dirty || dirty.has(anchor) || changed.has(entry)) place(entry.controller);
        }
        else if (changed.has(entry)) entry.controller.suspendAdmission();
      }
      else if (entry.open) { entry.open = false; entry.controller.hide(true, true); }
    }
  }

  /** Admits the first open children in document order; returns those whose admission changed. */
  #admit(): Set<MapAnchorChildEntry> {
    // Only the first LIMIT candidates matter. Keeping that bounded list ordered avoids sorting
    // every overflow child and still sees document reordering without a persistent order cache.
    const first: MapAnchorChild[] = [];
    let open = 0, overflow: MapAnchorChild | undefined;
    for (const anchor of this.entries.keys()) {
      if (!anchor.open) continue;
      if (++open > LIMIT) overflow ??= anchor;
      if (first.length === LIMIT && anchor.compareDocumentPosition(first[LIMIT - 1]!) & 2) continue;
      let low = 0, high = first.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (anchor.compareDocumentPosition(first[middle]!) & 2) low = middle + 1;
        else high = middle;
      }
      first.splice(low, 0, anchor);
      if (first.length > LIMIT) first.pop();
    }
    if (DEV_DIAGNOSTICS && overflow) devWarnOnce('lyra-map-anchor-limit', `<${this.host.element.localName}>: only the first ${LIMIT} open <${overflow.localName}> children are placed; later ones stay hidden until one closes.`);
    const limit = overflow && LIMIT;
    if (this.limit !== limit) {
      this.limit = limit;
      this.host.element.requestUpdate();
    }
    const selected = new Set(first);
    const changed = new Set<MapAnchorChildEntry>();
    this.#admittedControllers.clear();
    for (const [anchor, entry] of this.entries) {
      const admitted = selected.has(anchor);
      if (admitted !== entry.admitted) { entry.admitted = admitted; changed.add(entry); }
      if (admitted) this.#admittedControllers.add(entry.controller);
    }
    return changed;
  }

  #attach(anchor: MapAnchorChild): MapAnchorChildEntry {
    const existing = this.entries.get(anchor);
    if (existing) return existing;
    const host = this.host, shadow = (selector: string): HTMLElement | undefined => anchor.shadowRoot?.querySelector<HTMLElement>(selector) ?? undefined;
    const controller = new MapAnchorController({
      ...host,
      key: `map-anchor-child-${++this.#serial}`,
      overlayHost: anchor,
      child: true,
      wrapper: () => shadow('[part~="base"]'),
      fence: () => shadow('.fence'),
      content: () => anchor.shadowRoot?.querySelector<HTMLSlotElement>('slot:not([name])'),
      styleLoaded: () => host.engineReady(),
      request: () => anchor.open && entry.admitted && !anchor.hidden ? anchor.lngLat : null,
      boundary: () => anchor.boundary === undefined ? host.element.anchorBoundary : anchor.boundary,
      safeArea: () => anchor.safeArea === undefined ? host.mapSafeArea() : anchor.safeArea,
      closable: () => anchor.closable,
      arrowPadding: () => anchor.arrowPadding ?? 8,
      pending: () => anchor.isUpdatePending,
      escape: () => { anchor[MAP_ANCHOR_SEAM]('escape'); },
      fallback: () => host.canvas(),
      lost: () => entry.focused,
      placed: placed => { anchor[MAP_ANCHOR_SEAM](placed ? 'placed' : 'unplaced'); },
      autofocus: () => anchor[MAP_ANCHOR_SEAM]('autofocus'),
    });
    const entry: MapAnchorChildEntry = {
      controller, admitted: false, open: false,
      listener: event => {
        if (event.type === 'pointerdown') { controller.raise(); return; }
        const focus = event as FocusEvent, next = focus.relatedTarget as Element | null;
        if (event.type === 'focusout') queueMicrotask(() => { controller.focusOut(); });
        if (event.type === 'focusin') { entry.focused = focus.composedPath()[0] as Element; controller.focusIn(focus); }
        else if (next) { if (!composedContains(anchor, next)) entry.focused = undefined; }
        // Without a related target, focus either left for the body or went with a removed node.
        // Keep a disconnected target until hiding can repair focus after content removal.
        else queueMicrotask(() => {
          if (anchor.isConnected && entry.focused?.isConnected && !composedContains(anchor, activeFocusFromHost(anchor))) entry.focused = undefined;
        });
      },
    };
    for (const type of CHILD_EVENTS) anchor.addEventListener(type, entry.listener);
    this.entries.set(anchor, entry);
    return entry;
  }
}

type AnchorSession = Pick<MapServices, 'connection' | 'map' | 'styleGeneration' | 'styleLoaded'
  | 'engine' | 'updating' | 'pointer' | 'view'>;

interface AnchorPlacementOwner {
  effectiveSafeArea(): LyraMapAnchorSafeArea | undefined;
  readonly childSet: Set<MapAnchorChild>;
}

function createAnchorMapHost(
  placement: AnchorPlacementOwner,
  session: AnchorSession,
  host: MapHost,
): MapAnchorMapHost {
  const { view } = session;
  return {
    element: host,
    container: () => view.containerEl,
    map: () => session.map,
    generations: () => [session.styleGeneration, session.connection],
    updateActive: () => session.updating,
    afterUpdate: (callback, key) => { view.scheduleAfterUpdate(callback, key); },
    interactionBlocked: () => session.pointer.blocked(),
    direction: () => view.effectiveDirection,
    mapSafeArea: () => placement.effectiveSafeArea(),
  };
}

export function createSlotAnchorController(
  placement: AnchorPlacementOwner,
  session: AnchorSession,
  host: MapHost,
): MapAnchorController {
  const { view } = session;
  return new MapAnchorController({
    ...createAnchorMapHost(placement, session, host),
    key: 'map-anchor',
    overlayHost: host,
    wrapper: () => view.anchorEl,
    fence: () => view.anchorBoundaryEl,
    content: () => host.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="anchor"]'),
    styleLoaded: () => session.styleLoaded,
    request: () => host.anchorLngLat,
    boundary: () => host.anchorBoundary,
    safeArea: () => placement.effectiveSafeArea(),
    closable: () => host.anchorClosable,
    pending: () => host.isUpdatePending,
    requestClose: detail => !view.emit('lr-map-anchor-close-request', detail, { cancelable: true }).defaultPrevented,
    retire: () => { host.anchorLngLat = null; },
    emitClose: detail => { view.emit('lr-map-anchor-close', detail); },
  });
}

export function createChildAnchors(
  placement: AnchorPlacementOwner,
  session: AnchorSession,
  host: MapHost,
): MapAnchorChildren {
  return new MapAnchorChildren({
    ...createAnchorMapHost(placement, session, host),
    engineReady: () => session.styleLoaded || session.engine.mapLoadEmitted,
    canvas: () => { try { return (session.map?.getCanvas?.() as HTMLCanvasElement | undefined) ?? null; } catch { return null; } },
  }, placement.childSet);
}
