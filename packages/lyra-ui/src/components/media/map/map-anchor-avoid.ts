import { flattenedParentElement } from '../../../internal/composed-tree.js';
import { getOwnDataDescriptor, isPlainDataRecord, MISSING_OWN_DATA_DESCRIPTOR, readOwnArrayLength, readOwnDataValue,
  UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import type { LyraMapAnchorAvoidObstacle, LyraMapAnchorAvoidSide, LyraMapAnchorSafeArea } from './map-anchor-options.js';

/** What the avoidance needs from its map: the allocation, the reading direction and a change hook. */
export interface MapAnchorAvoidHost {
  readonly element: HTMLElement;
  direction(): 'ltr' | 'rtl';
  changed(): void;
  /** Extra CSS pixels added to every edge an obstacle reserves; edges it leaves free stay zero. */
  gap?(): number;
}

type Edges = { top: number; right: number; bottom: number; left: number };
type Obstacle =
  | { readonly kind: 'element'; readonly element: Element; readonly side: LyraMapAnchorAvoidSide }
  | { readonly kind: 'rect'; readonly rect: DOMRectReadOnly; readonly side: LyraMapAnchorAvoidSide };

/** A viewport-coordinate rectangle (matching `getBoundingClientRect()`) avoided by the map legend. */
export type LyraMapLegendAvoidRect = {
  readonly top?: number | undefined;
  readonly right?: number | undefined;
  readonly bottom?: number | undefined;
  readonly left?: number | undefined;
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
};

/** An element or viewport rectangle that the map legend avoids overlapping. */
export type LyraMapLegendAvoidTarget = Element | LyraMapLegendAvoidRect;

const SIDES: ReadonlySet<string> = new Set<LyraMapAnchorAvoidSide>(['auto', 'block-start', 'block-end', 'inline-start', 'inline-end']);
const MAX_OBSTACLES = 32;

/** The physical edge of the map an obstacle is reserved on so anchors stay on its `side`. */
function reservedEdge(side: LyraMapAnchorAvoidSide, rtl: boolean): keyof Edges | undefined {
  switch (side) {
    case 'block-end': return 'top';
    case 'block-start': return 'bottom';
    // Staying before the obstacle in the reading direction reserves the map edge after it.
    case 'inline-start': return rtl ? 'left' : 'right';
    case 'inline-end': return rtl ? 'right' : 'left';
    default: return undefined;
  }
}

/**
 * Physical reservation that keeps an obstacle's overlap with the map clear. With `side` `auto`
 * (the default) that is the cheapest edge the overlap can be pushed back to, so a header reserves
 * the top and a side panel its own side; a logical side reserves the map edge that keeps anchors
 * on that side of the obstacle in the given direction.
 */
export function obstacleEdges(map: DOMRectReadOnly, obstacle: DOMRectReadOnly, side: LyraMapAnchorAvoidSide = 'auto', rtl = false): Edges | undefined {
  const top = Math.max(map.top, obstacle.top), bottom = Math.min(map.bottom, obstacle.bottom);
  const left = Math.max(map.left, obstacle.left), right = Math.min(map.right, obstacle.right);
  if (!(bottom > top && right > left)) return undefined;
  const edge = reservedEdge(side, rtl);
  if (edge === 'top') return { top: bottom - map.top, right: 0, bottom: 0, left: 0 };
  if (edge === 'bottom') return { top: 0, right: 0, bottom: map.bottom - top, left: 0 };
  if (edge === 'left') return { top: 0, right: 0, bottom: 0, left: right - map.left };
  if (edge === 'right') return { top: 0, right: map.right - left, bottom: 0, left: 0 };
  const topCost = bottom - map.top;
  const bottomCost = map.bottom - top;
  const leftCost = right - map.left;
  const rightCost = map.right - left;
  let bestKey: keyof Edges = 'top';
  let bestCost = topCost;
  if (bottomCost < bestCost) { bestKey = 'bottom'; bestCost = bottomCost; }
  if (leftCost < bestCost) { bestKey = 'left'; bestCost = leftCost; }
  if (rightCost < bestCost) { bestKey = 'right'; bestCost = rightCost; }
  return { top: 0, right: 0, bottom: 0, left: 0, [bestKey]: bestCost };
}

/** The own data entries of a caller's array, read by index: its iterator and accessors never run,
 * and anything that is not a readable array (a revoked proxy included) has none. */
function* ownEntries(value: unknown): Generator<unknown> {
  if (!isRuntimeArray(value)) return;
  const count = Math.min(readOwnArrayLength(value) ?? 0, MAX_OBSTACLES);
  for (let index = 0; index < count; index++) yield readOwnDataValue(value, index);
}

function readFinite(record: object, key: string): number | undefined {
  try {
    const value = (record as Record<string, unknown>)[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function toRect(entry: unknown): DOMRectReadOnly | undefined {
  if (entry === null || typeof entry !== 'object') return undefined;
  const top = readFinite(entry, 'top'), right = readFinite(entry, 'right');
  const bottom = readFinite(entry, 'bottom'), left = readFinite(entry, 'left');
  if (top !== undefined && right !== undefined && bottom !== undefined && left !== undefined) {
    return right > left && bottom > top ? new DOMRectReadOnly(left, top, right - left, bottom - top) : undefined;
  }
  const x = readFinite(entry, 'x') ?? left, y = readFinite(entry, 'y') ?? top;
  const width = readFinite(entry, 'width'), height = readFinite(entry, 'height');
  if (x !== undefined && y !== undefined && width !== undefined && height !== undefined) {
    return width > 0 && height > 0 ? new DOMRectReadOnly(x, y, width, height) : undefined;
  }
  return undefined;
}

/** Normalizes one `anchorAvoidSides` entry from its own data fields, without running a getter;
 * anything else is dropped. */
function toObstacle(entry: unknown, admit: (value: unknown) => value is Element): { readonly element: Element; readonly side: LyraMapAnchorAvoidSide } | undefined {
  if (entry === null || typeof entry !== 'object') return undefined;
  const element = readOwnDataValue(entry, 'element'), side = readOwnDataValue(entry, 'side');
  if (!admit(element)) return undefined;
  return { element, side: typeof side === 'string' && SIDES.has(side) ? side as LyraMapAnchorAvoidSide : 'auto' };
}

/** Plain elements reserve their cheapest edge; a sided entry adds its element or overrides the
 * side of the same element in the plain list (the last sided entry for an element wins). Only
 * elements of the map's own document are kept, in any realm: another document's geometry is in
 * another viewport. When `allowRects` is set, plain viewport-coordinate rectangles are also admitted. */
function toObstacles(document: Document, elements: unknown, sides: unknown, allowRects = false): Obstacle[] {
  const admit = (value: unknown): value is Element => isElementNode(value) && value.ownerDocument === document;
  const list = new Map<Element, LyraMapAnchorAvoidSide>();
  const rects: Obstacle[] = [];
  for (const entry of ownEntries(elements)) {
    if (admit(entry)) list.set(entry, 'auto');
    else if (allowRects && !isElementNode(entry)) {
      const rect = toRect(entry);
      if (rect) rects.push({ kind: 'rect', rect, side: 'auto' });
    }
  }
  for (const entry of ownEntries(sides)) {
    const obstacle = toObstacle(entry, admit);
    if (obstacle) list.set(obstacle.element, obstacle.side);
  }
  return [...[...list].map(([element, side]): Obstacle => ({ kind: 'element', element, side })), ...rects];
}

/** Whether an obstacle paints at all: connected, laid out and not `visibility: hidden`/`collapse`
 * (inherited). A zero-size or `display: none` box has no overlap and is left to the intersection. */
function rendered(element: Element): boolean {
  if (!element.isConnected) return false;
  const view = element.ownerDocument.defaultView;
  return !view || view.getComputedStyle(element).visibility === 'visible';
}

const SAFE_AREA_EDGES = ['blockStart', 'inlineEnd', 'blockEnd', 'inlineStart'] as const;

/** Merges an authored safe area with an avoidance area edge by edge, taking the larger inset. An
 * authored value that is not a plain record of only the four logical edges, each omitted or a
 * finite nonnegative data value, is returned unchanged, so placement still fails closed on it
 * exactly as it would without an avoidance area. */
export function mergeSafeAreas(authored: LyraMapAnchorSafeArea | undefined, avoid: LyraMapAnchorSafeArea | undefined): LyraMapAnchorSafeArea | undefined {
  if (!avoid || authored === undefined) return authored ?? avoid;
  if (!isPlainDataRecord(authored)) return authored;
  let keys: (string | symbol)[];
  try { keys = Reflect.ownKeys(authored); } catch { return authored; }
  if (keys.some(key => typeof key !== 'string' || !(SAFE_AREA_EDGES as readonly string[]).includes(key))) return authored;
  const merged: Record<string, number> = {};
  for (const key of SAFE_AREA_EDGES) {
    const descriptor = getOwnDataDescriptor(authored, key);
    if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return authored;
    // An omitted edge is zero; an explicitly undefined one is invalid, as placement treats it.
    const value = descriptor === MISSING_OWN_DATA_DESCRIPTOR ? 0 : descriptor.value as unknown;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return authored;
    merged[key] = Math.max(value, avoid[key] ?? 0);
  }
  return Object.freeze(merged);
}

/**
 * Observes application chrome that overlaps a map and publishes the overlap as a logical safe
 * area. Size changes, scrolling and visual-viewport changes are coalesced into one measurement per
 * animation frame.
 */
export class MapAnchorAvoidance {
  private elements: readonly Obstacle[] = [];
  private observer?: ResizeObserver;
  private mutations?: MutationObserver;
  private readonly frame = new OwnedFrame(this.host.element);
  private view?: Window;
  private current?: LyraMapAnchorSafeArea;
  private readonly schedule = (): void => {
    if (!this.view || this.frame.pending) return;
    this.frame.schedule(() => { this.measure(); });
  };

  constructor(private readonly host: MapAnchorAvoidHost) {}

  /** The avoided overlap as logical edges, or `undefined` when nothing overlaps. */
  get area(): LyraMapAnchorSafeArea | undefined { return this.current; }

  /** Observes these obstacles instead of the previous ones: plain elements on their cheapest edge,
   * plus sided entries that add an element or override its side. An empty list stops observing. */
  observe(elements: readonly Element[] | undefined, sides?: readonly LyraMapAnchorAvoidObstacle[]): void {
    this.#observeList(toObstacles(this.host.element.ownerDocument, elements, sides, false));
  }

  /** Observes elements and/or viewport-coordinate rectangles to avoid overlapping. */
  observeTargets(targets: readonly LyraMapLegendAvoidTarget[] | undefined): void {
    this.#observeList(toObstacles(this.host.element.ownerDocument, targets, undefined, true));
  }

  #observeList(list: Obstacle[]): void {
    this.disconnect();
    const document = this.host.element.ownerDocument;
    const view = document.defaultView;
    if (!list.length || !view) { this.publish(undefined); return; }
    this.elements = list; this.view = view;
    const ResizeObserverCtor = typeof view.ResizeObserver === 'function' ? view.ResizeObserver : undefined;
    if (ResizeObserverCtor) {
      let observer: ResizeObserver | undefined;
      try {
        observer = new ResizeObserverCtor(this.schedule);
        observer.observe(this.host.element);
        for (const obstacle of list) if (obstacle.kind === 'element') observer.observe(obstacle.element);
        this.observer = observer;
      } catch {
        try { observer?.disconnect(); } catch { /* ignore */ }
      }
    }
    // A visibility toggle changes no size, so the presentation attributes of each obstacle and of
    // every ancestor it inherits visibility from are watched too.
    const MutationObserverCtor = typeof view.MutationObserver === 'function' ? view.MutationObserver : undefined;
    if (MutationObserverCtor) {
      const watched = new Set<Element>();
      for (const obstacle of list) {
        if (obstacle.kind !== 'element') continue;
        for (let node: Element | null = obstacle.element; node && !watched.has(node); node = flattenedParentElement(node)) {
          watched.add(node);
        }
      }
      if (watched.size > 0) {
        let mutations: MutationObserver | undefined;
        try {
          mutations = new MutationObserverCtor(this.schedule);
          for (const node of watched) mutations.observe(node, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
          this.mutations = mutations;
        } catch {
          try { mutations?.disconnect(); } catch { /* ignore */ }
        }
      }
    }
    view.addEventListener('scroll', this.schedule, { capture: true, passive: true });
    view.addEventListener('resize', this.schedule, { passive: true });
    view.visualViewport?.addEventListener('resize', this.schedule, { passive: true });
    view.visualViewport?.addEventListener('scroll', this.schedule, { passive: true });
    this.measure();
  }

  /** Re-measures on the next frame, for a direction change the observers cannot see. */
  refresh(): void { this.schedule(); }

  /** Stops every observer and listener; the last area is kept until the next `observe()`. */
  disconnect(): void {
    const view = this.view;
    this.observer?.disconnect(); this.observer = undefined;
    this.mutations?.disconnect(); this.mutations = undefined;
    this.frame.cancel();
    if (view) {
      view.removeEventListener('scroll', this.schedule, { capture: true });
      view.removeEventListener('resize', this.schedule);
      view.visualViewport?.removeEventListener('resize', this.schedule);
      view.visualViewport?.removeEventListener('scroll', this.schedule);
    }
    this.view = undefined; this.elements = [];
  }

  private measure(): void {
    // Rectangles are visual (viewport) pixels; the published insets are the map's layout pixels,
    // so an ancestor transform: scale() or CSS zoom is divided out once here.
    const scale = layoutScale(this.host.element);
    const scaled = scale.x !== 1 || scale.y !== 1;
    const layout = (rect: DOMRectReadOnly): DOMRectReadOnly => scaled
      ? new DOMRectReadOnly(rect.x / scale.x, rect.y / scale.y, rect.width / scale.x, rect.height / scale.y)
      : rect;
    const map = layout(this.host.element.getBoundingClientRect());
    const rtl = this.host.direction() === 'rtl';
    let top = 0, right = 0, bottom = 0, left = 0;
    const document = this.host.element.ownerDocument;
    for (const obstacle of this.elements) {
      let box: DOMRectReadOnly;
      if (obstacle.kind === 'element') {
        if (obstacle.element.ownerDocument !== document || !rendered(obstacle.element)) continue;
        box = obstacle.element.getBoundingClientRect();
      } else {
        box = obstacle.rect;
      }
      const overlap = obstacleEdges(map, layout(box), obstacle.side, rtl);
      if (!overlap) continue;
      if (overlap.top > top) top = overlap.top;
      if (overlap.right > right) right = overlap.right;
      if (overlap.bottom > bottom) bottom = overlap.bottom;
      if (overlap.left > left) left = overlap.left;
    }
    const rawGap = this.host.gap?.() ?? 0;
    const gap = Number.isFinite(rawGap) && rawGap > 0 ? rawGap : 0;
    if (gap) {
      if (top > 0) top += gap;
      if (right > 0) right += gap;
      if (bottom > 0) bottom += gap;
      if (left > 0) left += gap;
    }
    const area = top || right || bottom || left
      ? Object.freeze({ blockStart: top, blockEnd: bottom, inlineStart: rtl ? right : left, inlineEnd: rtl ? left : right })
      : undefined;
    this.publish(area);
  }

  private publish(area: LyraMapAnchorSafeArea | undefined): void {
    const previous = this.current;
    if (previous === area || previous && area && (['blockStart', 'blockEnd', 'inlineStart', 'inlineEnd'] as const).every(key => previous[key] === area[key])) return;
    this.current = area;
    this.host.changed();
  }
}

const AVOID_EDGES = [
  ['blockStart', 'block-start'],
  ['blockEnd', 'block-end'],
  ['inlineStart', 'inline-start'],
  ['inlineEnd', 'inline-end'],
] as const;

export function applyControlsAvoid(host: HTMLElement, avoidance: MapAnchorAvoidance | undefined): void {
  const base = host.shadowRoot?.querySelector<HTMLElement>('[part="base"]');
  if (!base) return;
  const area = avoidance?.area;
  for (const [key, edge] of AVOID_EDGES) {
    const name = `--_lr-map-controls-inset-${edge}`, value = area?.[key];
    const next = value ? `calc(var(--lr-map-controls-inset-${edge}, 0px) + ${value}px)` : '';
    if (base.style.getPropertyValue(name) === next) continue;
    if (next) base.style.setProperty(name, next);
    else base.style.removeProperty(name);
  }
}

export function applyLegendAvoid(host: HTMLElement, avoidance: MapAnchorAvoidance | undefined): void {
  const base = host.shadowRoot?.querySelector<HTMLElement>('[part="base"]');
  if (!base) return;
  const area = avoidance?.area;
  for (const [key, edge] of AVOID_EDGES) {
    const name = `--_lr-map-legend-avoid-${edge}`, value = area?.[key];
    const next = value ? `${value}px` : '';
    if (base.style.getPropertyValue(name) === next) continue;
    if (next) base.style.setProperty(name, next);
    else base.style.removeProperty(name);
  }
}
