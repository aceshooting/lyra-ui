import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { devWarnOnce } from '../../../internal/dev-warning.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { VirtualListCompositionController } from '../../../internal/virtual-list-composition.js';
import { MeasuredOffsetIndex } from '../../../internal/measured-offset-index.js';
import {
  html,
  nothing,
  render,
  type RootPart,
  type TemplateResult,
  type PropertyValues,
} from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { ref } from 'lit/directives/ref.js';
import { styleMap } from '../../../internal/style-map.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { tag } from '../../../internal/prefix.js';
import { VIRTUAL_LIST_ROW_ATTRIBUTE } from './virtual-list-attributes.js';
export { VIRTUAL_LIST_ROW_ATTRIBUTE, VIRTUAL_LIST_STICKY_ATTRIBUTE } from './virtual-list-attributes.js';
import { MAX_OVERSCAN_ROWS } from './virtual-list-limits.js';
export { MAX_OVERSCAN_ROWS } from './virtual-list-limits.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { nativePopoverSupported } from '../../../internal/native-popover.js';
import {
  finiteAdd,
  finiteCount,
  finiteInteger,
  finiteNumber,
} from '../../../internal/numbers.js';
import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import { composedParentElement, deepActiveElementIn } from '../../../internal/active-element.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { styles } from './virtual-list.styles.js';

/** Fallback per-row height (px) used for any row that hasn't been measured
 *  yet in `row-height="auto"` mode -- close enough to a typical single-line
 *  chat-list row that the initial scrollbar/spacer size doesn't jump wildly
 *  once real measurements arrive. Irrelevant in fixed-`row-height` mode. */
const DEFAULT_ROW_ESTIMATE_PX = 48;
const MAX_SCROLL_EXTENT_PX = 8_000_000;
/** Initial block-size estimate for a visible group marker, replaced by its live measurement. */
const DEFAULT_GROUP_ESTIMATE_PX = 32;
const DEFAULT_OVERSCAN_ROWS = 6;
/** Largest number of `groups` entries read from one assignment. This keeps an accidental huge
 *  collection from defeating virtualization. */
const MAX_VIRTUAL_LIST_GROUPS = 10_000;
const EMPTY_VIRTUAL_LIST_GROUPS: readonly LyraVirtualListGroup[] = Object.freeze([]);

function normalizeOverscan(value: string | number | null): number {
  // A blank attribute (a framework serializing an unset value as "") keeps the default, never 0.
  if (value === null || (typeof value === 'string' && value.trim() === '')) return DEFAULT_OVERSCAN_ROWS;
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_OVERSCAN_ROWS;
  return Math.min(MAX_OVERSCAN_ROWS, Math.max(0, Math.floor(numeric)));
}

const overscanConverter = {
  fromAttribute(value: string | null): number {
    return normalizeOverscan(value);
  },
};

/** `lr-visible-range-change` detail -- the current visible (non-overscanned) item index range. */
export interface LyraVirtualListRange {
  start: number;
  end: number;
}

/** A visible group label anchored to the first row in its group. */
export interface LyraVirtualListGroup {
  key: string | number;
  label?: string | undefined;
  startIndex: number;
}

/** Structural (not referential) equality for `groups` -- the shared collection-ownership
 *  boundary always clones every assignment into a fresh frozen array/objects (see
 *  `snapshotPublicCollection`), so a plain `!==` `hasChanged` treats a composing parent's
 *  fresh-but-content-identical re-render (a common, otherwise-harmless Lit rebinding pattern) as
 *  a real groups change, discarding every measured sticky/group-marker height for no reason.
 *  `LyraVirtualListGroup`'s shape is small and entirely primitive fields, so a shallow
 *  per-entry compare is cheap relative to the O(n) recompute + measurement-cache loss it avoids. */
function virtualListGroupsChanged(
  value: unknown,
  oldValue: unknown
): boolean {
  if (value === oldValue) return false;
  if (value == null || oldValue == null) return true;
  // A non-array, a hole or a non-object entry has no fields to compare; treat it as a change and
  // let the normalizer ignore it, rather than throwing out of a property setter.
  if (!isRuntimeArray(value) || !isRuntimeArray(oldValue)) return true;
  try {
    if (value.length !== oldValue.length) return true;
    for (let index = 0; index < value.length; index += 1) {
      const a: unknown = value[index];
      const b: unknown = oldValue[index];
      if (a === b && (Object.hasOwn(value, index) === Object.hasOwn(oldValue, index))) continue;
      if (!isGroupRecord(a) || !isGroupRecord(b)) return true;
      if (a.key !== b.key || a.label !== b.label || a.startIndex !== b.startIndex) return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isGroupRecord(value: unknown): value is LyraVirtualListGroup {
  return typeof value === 'object' && value !== null;
}

/** The ARIA role pairing each rendered row participates in -- see `itemRole`'s own doc for what
 *  each value maps to. */
export type LyraVirtualListItemRole = 'listitem' | 'row';

const ITEM_ROLE = literalSetConverter<LyraVirtualListItemRole>(['listitem', 'row'], 'listitem');

/**
 * Where `renderItem`'s output is instantiated.
 *
 * - `'shadow'` (the default) stamps it inside this component's shadow root, where only inherited
 *   custom properties and an explicitly exported part reach it.
 * - `'light'` stamps it into the HOST'S OWN light DOM, assigned back into the windowed row wrapper
 *   through an internal named slot, so an ordinary document stylesheet styles a virtualized row.
 *   Windowing, measurement, spacer sizing, `scrollToIndex()`, the external-scroller mode and the
 *   ARIA contract all stay with this component either way.
 */
export type LyraVirtualListRowProjection = 'shadow' | 'light';

const ROW_PROJECTION = literalSetConverter<LyraVirtualListRowProjection>(
  ['shadow', 'light'],
  'shadow'
);

/** lit-html binds attribute VALUES, never attribute NAMES, and the reserved row attribute is
 *  derived from `tag()` rather than typed out — so the light template splices it in as a static
 *  value. It is a module-level constant on purpose: `lit/static-html.js` caches a call site's
 *  expanded template by static-value identity, and a fresh `unsafeStatic()` per render would miss
 *  that cache on every frame. */
const ROW_ATTRIBUTE_STATIC = unsafeStatic(VIRTUAL_LIST_ROW_ATTRIBUTE);

/** Text of the trailing comment node that bounds the light-DOM render part. */
const PROJECTION_ANCHOR_MARKER = `${tag('virtual-list')}-projection`;

/** A fixed positive pixel height, or live per-row measurement. */
export type LyraVirtualListRowHeight = number | 'auto';

function normalizeRowHeight(value: unknown): LyraVirtualListRowHeight {
  if (value === 'auto') return 'auto';
  const numeric = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 'auto';
}

const rowHeightConverter = {
  fromAttribute(value: string | null): LyraVirtualListRowHeight {
    return value === null ? 'auto' : normalizeRowHeight(value);
  },
};

const MAX_COLUMNS = 64;
const columnsConverter = {
  fromAttribute(value: string | null): number | 'auto' {
    return value === 'auto' ? value : finiteInteger(Number(value), 1, 1, MAX_COLUMNS);
  },
};

type VirtualListKey = string | number;

/** A random-access collection that does not have to materialize one JavaScript value per row. */
export interface LyraVirtualListIndexedSource<T = unknown> {
  /** Number of addressable rows. Fractional, negative, and non-finite values normalize safely. */
  readonly count: number;
  /** Returns the value at `index`. The component calls this only for rows it needs to render. */
  itemAt(index: number): T;
  /** Returns a stable identity without first allocating or reading the row value. */
  keyAt?(index: number): string | number;
  /**
   * Resolves a stable key back to its row index without a count-sized scan. Use this alongside
   * `keyAt` whenever `active-item-id` should target an indexed collection. Indexed sources deliberately
   * do not fall back to a count-sized scan when this is absent. Invalid and out-of-range results
   * are treated as a missing key.
   */
  indexOfKey?(key: string | number): number;
}

/** Either an ordinary readonly array or a count/index-backed random-access collection. */
export type LyraVirtualListSource<T = unknown> =
  | readonly T[]
  | LyraVirtualListIndexedSource<T>;

function isIndexedSource<T>(
  source: LyraVirtualListSource<T>,
): source is LyraVirtualListIndexedSource<T> {
  // Only ever handed a `resolveVirtualListSource()` result (a real array or a guarded view), on
  // which `Array.isArray` cannot throw, so the hot paths skip the defensive wrapper.
  return !Array.isArray(source);
}

const EMPTY_ITEMS: readonly never[] = Object.freeze([]);

/** Reads `name` off a caller-supplied indexed source and calls it when it is callable. A missing,
 *  non-callable or throwing member (or a revoked proxy) yields `undefined`, never an exception. */
function callSourceMember(source: object, name: 'itemAt' | 'keyAt' | 'indexOfKey', argument: unknown): unknown {
  try {
    const member: unknown = Reflect.get(source, name);
    return typeof member === 'function' ? Reflect.apply(member, source, [argument]) : undefined;
  } catch {
    return undefined;
  }
}

function hasCallableSourceMember(source: object, name: 'itemAt' | 'keyAt' | 'indexOfKey'): boolean {
  try {
    return typeof Reflect.get(source, name) === 'function';
  } catch {
    return false;
  }
}

/**
 * The fail-safe view of one caller indexed source. Every read happens at call time (a source may
 * swap its count or closures and call `requestUpdate()`), but a throwing or non-numeric `count`
 * reads as `0`, a source without a callable `itemAt` reads as empty, and a non-callable or
 * throwing `keyAt`/`indexOfKey` behaves as absent. One view per source keeps its identity stable.
 */
const guardedIndexedSources = new WeakMap<object, LyraVirtualListIndexedSource<unknown>>();
function guardedIndexedSource(source: object): LyraVirtualListIndexedSource<unknown> {
  let guarded = guardedIndexedSources.get(source);
  if (guarded) return guarded;
  const keyAt = (index: number): string | number => {
    const key = callSourceMember(source, 'keyAt', index);
    return typeof key === 'string' || typeof key === 'number' ? key : index;
  };
  const indexOfKey = (key: string | number): number => {
    const index = callSourceMember(source, 'indexOfKey', key);
    return typeof index === 'number' ? index : -1;
  };
  guarded = Object.freeze({
    get count(): number {
      if (!hasCallableSourceMember(source, 'itemAt')) return 0;
      try {
        return finiteCount((source as { count?: unknown }).count as number);
      } catch {
        return 0;
      }
    },
    itemAt: (index: number): unknown => callSourceMember(source, 'itemAt', index),
    get keyAt() {
      return hasCallableSourceMember(source, 'keyAt') ? keyAt : undefined;
    },
    get indexOfKey() {
      return hasCallableSourceMember(source, 'indexOfKey') ? indexOfKey : undefined;
    },
  });
  guardedIndexedSources.set(source, guarded);
  return guarded;
}

/** Resolves the raw `source ?? items` value to a renderable collection: arrays pass through, any
 *  other object becomes its guarded indexed view, and `null`/primitives become an empty list. */
function resolveVirtualListSource(value: unknown): LyraVirtualListSource<unknown> {
  if (isRuntimeArray(value)) return value;
  if ((typeof value === 'object' && value !== null) || typeof value === 'function') {
    return guardedIndexedSource(value);
  }
  return EMPTY_ITEMS;
}

/** Element-wise identity over `length` positions, holes included: `every()` skips holes, which
 *  would call a hole filled by a later assignment unchanged. */
function samePrefix(a: readonly unknown[], b: readonly unknown[], length: number): boolean {
  for (let index = 0; index < length; index += 1) {
    if (Object.hasOwn(a, index) !== Object.hasOwn(b, index) || !Object.is(a[index], b[index])) return false;
  }
  return true;
}

function sameSequence(a: unknown, b: unknown): boolean {
  return isRuntimeArray(a) && isRuntimeArray(b) && a.length === b.length && samePrefix(a, b, a.length);
}

/** `Node.ELEMENT_NODE`, spelled out so the check below needs no live `Node` binding (the value is
 *  identical in every realm, including the one a server render runs in). */
const ELEMENT_NODE_TYPE = 1;

function flushObservations<Key>(
  observer: ResizeObserver | undefined,
  observed: ReadonlyMap<Key, HTMLElement>,
  deferred: Map<Key, HTMLElement>,
): void {
  for (const [key, element] of deferred) {
    if (observed.get(key) === element) observer?.observe(element);
  }
  deferred.clear();
}

function observeWindow<Key>(
  observer: ResizeObserver,
  current: ReadonlyMap<Key, HTMLElement>,
  observed: Map<Key, HTMLElement>,
  deferred: Map<Key, HTMLElement>,
  defer: boolean,
): void {
  for (const [key, element] of observed) {
    if (current.get(key) === element) continue;
    observer.unobserve(element);
    observed.delete(key);
    deferred.delete(key);
  }
  for (const [key, element] of current) {
    if (observed.has(key)) continue;
    observed.set(key, element);
    if (defer) deferred.set(key, element);
    else observer.observe(element);
  }
}

/** Only a `Window` is its own `window`, in any realm -- so this stays correct for a scroller handed
 *  in from an iframe, which an `instanceof Window` check against this realm would misclassify. */
function isWindowScroller(target: Element | Window): target is Window {
  return (target as Window).window === target;
}

/** A typed key is used in maps and active-row matching; this token is only for
 * DOM attributes, where every value is necessarily a string. */
function domKeyToken(key: VirtualListKey): string {
  if (typeof key === 'number') {
    if (Number.isNaN(key)) return 'number:NaN';
    if (Object.is(key, -0)) return 'number:-0';
  }
  return `${typeof key}:${String(key)}`;
}

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

/** `lr-virtual-scroll` detail -- the scroll position and height after a coalesced tick. */
export interface LyraVirtualListScroll {
  scrollTop: number;
  viewportHeight: number;
}

export interface LyraVirtualListEventMap {
  'lr-visible-range-change': CustomEvent<LyraVirtualListRange>;
  'lr-load-more': CustomEvent<null>;
  'lr-virtual-scroll': CustomEvent<LyraVirtualListScroll>;
}
/**
 * `<lr-virtual-list>` — a generic windowed/virtualized list host. The optional TypeScript item type
 * `T` defaults to `unknown` and types `items`, `source`, `renderItem`, and `keyFunction`. Renders
 * only the items within the current viewport (plus `overscan` padding rows
 * on each side) as real DOM, regardless of how large its effective source is, so a
 * multi-thousand-row chat history sidebar or long message thread stays cheap
 * to scroll.
 *
 * Content is entirely caller-supplied: `renderItem(item, index)` returns
 * whatever `lit-html` value should represent that row (typically a
 * `TemplateResult`). That value is instantiated inside this component's shadow root, not in the
 * caller's light DOM; style callback output in its own template/custom element, through inherited
 * custom properties, or through an explicitly exported part. `keyFunction(item, index)` gives the
 * row a stable `repeat()` reconciliation key, so scroll position and any per-row state (e.g. an
 * `<audio>` element's playback position) survive an array/source mutation instead of every row
 * remounting from scratch.
 *
 * **Narrow allocations.** Row wrappers allow their content to shrink and use
 * `overflow-wrap: anywhere` by default, so a normal long value wraps inside
 * the list rather than widening a narrow panel; its resulting height is what
 * `row-height="auto"` measures. A consumer that deliberately needs an
 * unbroken value can set `white-space: nowrap` on its own rendered content:
 * the scroll container remains horizontally scrollable for that opt-out.
 *
 * **Windowing math.** Every row is positioned by a `transform: translateY(offset)`, rather than by
 * page flow. Array sources use a cumulative offsets cache. Count/index sources stay sparse: fixed
 * row offsets are direct arithmetic and auto-height offsets add only mounted-row measurements to
 * the default estimate. This is what lets only a small DOM window exist while the scrollbar still
 * reflects the full content height without synthesizing count-sized item/key/offset arrays:
 * - **`row-height="auto"` (default).** Each currently-rendered row is
 *   watched by a `ResizeObserver`; its real height lands in a per-key
 *   `Map`, and any row not yet measured contributes `DEFAULT_ROW_ESTIMATE_PX`
 *   until it has been. This is *not* the same
 *   thing as a page-count-based `padding-top`/`padding-bottom` spacer pair —
 *   that approach reflows every unmeasured row's position on every new
 *   measurement, which is exactly what per-row transform offsets avoid: only
 *   the rows *after* a newly-measured one shift, and even that shift is a
 *   cheap style recompute, not a layout-affecting padding change.
 * - **Fixed numeric `row-height`.** No measurement needed — the offset is `i * rowHeightPx` for an
 *   indexed source, while arrays retain the same cached cumulative path as auto-height arrays.
 *
 * **Overlays inside rows.** That per-row transform makes every row the containing block of any
 * `position: fixed` descendant, inside this element's own clipping scroller, so an `absolute`
 * overlay in a row can never extend past the list. Rows therefore default anchored Lyra overlays
 * (dropdowns, tooltips, popovers, selects, context menus) to the `fixed` strategy, and a trapped
 * `fixed` overlay opens at full size in the browser top layer where the native Popover API exists.
 * Every authored value still wins: an instance's `positioning-strategy`/`hoist`, an ancestor's
 * `--lr-positioning-strategy` (even on `:root`), or `::part(row) { --lr-positioning-strategy:
 * absolute }` to opt a list's rows out. Where the Popover API is absent, a row holding an open
 * `lr-dropdown` (in `renderItem` mode) stops transforming while it is open, so its menu is no
 * longer clipped.
 *
 * An array source's offsets cache is rebuilt only when `items`/`source`, `row-height`, or
 * `keyFunction` change, or a row's measured height changes -- not on every
 * update, so a pure scroll-position tick (potentially every rAF while
 * scrolling) only re-runs the cheap range/visibility math in
 * `computeRange()`, never the `O(n)` offsets rebuild (which, in
 * `row-height="auto"` mode, also means a `keyFunction` call per item). For
 * indexed sources skip that count-sized rebuild entirely.
 *
 * Before a viewport can be measured, including during server rendering, one bounded deterministic
 * first window (the first row plus `overscan`) is emitted instead of a false empty list. Hydration
 * preserves that server window on its first pass, then reconciles it with the measured viewport;
 * an ordinary browser-only mount retains its empty-until-measured range-event behavior.
 *
 * **Accessibility.** The scroll container is `role="list"` and each rendered
 * row is `role="listitem"`, deliberately *not* `listbox`/`option` — this
 * component only provides windowing, not the roving-tabindex/
 * `aria-activedescendant` keyboard-interaction contract ARIA requires
 * alongside a real `listbox`. A consumer that wants full single-select
 * listbox semantics on top of this should compose that behavior itself (see
 * `<lr-select>`'s pattern), the same way this component's `active-item-id`
 * only *scrolls* the matching row into view and marks it `aria-current` —
 * it never claims to be a selection widget. `aria-setsize`/`aria-posinset`
 * are computed from the row's real index in the full effective source (not its
 * position among the currently-rendered DOM window), so a screen reader
 * still announces e.g. "item 12 of 340" correctly. `[part="base"]` itself
 * carries `tabindex="0"` — `renderItem`'s content is caller-supplied and not
 * guaranteed to contain a focusable element, and a scrollable region with no
 * focusable content of its own is otherwise unreachable by keyboard (native
 * arrow/Page Up/Page Down scrolling included).
 *
 * **Grouping.** When supplied, `groups` renders a labeled, measured virtual entry immediately
 * before the corresponding `startIndex` row. Its live block size contributes to following offsets,
 * so an opaque variable-height marker cannot cover that first row. Markers are windowed with the
 * rows, while normalized metadata stays cached for sticky lookup; one-group-per-row catalogs remain
 * bounded.
 *
 * **Sticky group headers.** `renderStickyGroup` adds a `[part="sticky-group"]` overlay pinned to the
 * top of the scroll viewport, showing the `groups` entry the viewport is currently inside; as the
 * next group's header arrives it is pushed out by the overlap rather than swapped abruptly. Unset
 * (the default) renders no overlay element at all, and the list renders exactly as it does without
 * this feature. Four properties of the overlay matter to a consumer:
 * - It is a **strictly presentational visual copy** of content that already exists in the list, so
 *   the copy itself is both `aria-hidden` and `inert`. The real row keeps sole ownership of heading
 *   semantics, focus and activation without this component traversing or mutating caller-rendered
 *   descendants (including arbitrary open shadow roots).
 * - It is **pointer-transparent**. Put interactive group actions in the real row; the sticky copy
 *   deliberately cannot be opted into a pointer-only interaction state.
 * - It is **never measured as a row or real marker.** It contributes nothing to offsets, so the
 *   presentational copy is not counted twice.
 * - Its measured height becomes a `scroll-padding-block-start` on the scroll container, so both
 *   `active-item-id`/`scrollToIndex` and native keyboard scrolling stop *below* the band instead of
 *   parking the target row behind it. Scrolled above the first group the band shows nothing but
 *   stays mounted, so that height is known before the first jump rather than after it. Under an
 *   external `scrollElement` that inset is written on an element that no longer scrolls: the
 *   programmatic paths still clear the band (they subtract it arithmetically), but the consumer
 *   owns mirroring `scroll-padding-block-start` onto their own scroller for the native one.
 * - Under an external `scrollElement`, `--lr-virtual-list-sticky-header-offset` pins the band that
 *   far below the scroller's top edge, so it clears an application's own sticky top bar instead of
 *   sliding under it. The offset is resolved live from computed style (`px`, `rem`, `em` and
 *   `calc()`/`min()`/`max()`/`clamp()` lengths; percentages are not supported) and the group
 *   shown, the push-out and every programmatic scroll target are computed from that offset line,
 *   so `scrollToIndex()`/`active-item-id` land a row just below the bar and the band. It is
 *   re-read on scroller resize, ancestor `style`/`class` changes and when `scrollElement` or
 *   `renderStickyGroup` changes. A list scrolling its own viewport ignores it (the band always
 *   sticks to that viewport's top edge).
 * A host that renders its own group headers as ordinary rows supplies `groups` purely as position
 * anchors, with `label: ''` so no duplicate `[part="group"]` marker renders.
 *
 * **Position queries.** `offsetForIndex(index)` and `indexAtOffset(px)` expose the windowing math
 * itself: they translate between an item index and its logical pixel offset. Above 8,000,000 pixels,
 * scrollbar travel is scaled below browser layout limits, while visible row heights stay unchanged.
 * Position queries and scroll events retain logical pixels; native scrollTop uses scaled pixels.
 * Scaling emits a one-time development warning. A host doing its own scroll-linked layout
 * (a pinned group header, a scrollbar minimap, a "jump to here" affordance) needs those numbers and
 * would otherwise have to duplicate the offsets array.
 *
 * **External scroll container.** `scrollElement` points the whole windowing loop at an ancestor
 * element (or the `Window`) that already owns a scrollbar, for a list embedded in a longer scrolling
 * page rather than sized as its own panel. `[part="base"]` then stops scrolling and grows to the
 * list's full virtual extent, so the page scrollbar spans the whole list, the visible band is the
 * external scroller's height, and `[part="sticky-group"]` sticks to that scrollport. Every
 * list-coordinate API (`offsetForIndex()`, `indexAtOffset()`, `scrollToIndex()`, `active-item-id`,
 * `lr-virtual-scroll`) keeps answering in the list's own offsets; this component converts. There is
 * no ancestor auto-detection, deliberately: a detected scroller would silently change this
 * component's behavior the day an unrelated `overflow` rule landed on a wrapper in between.
 *
 * **Programmatic scrolling.** `scrollToIndex()` is the public counterpart to `active-item-id`'s automatic
 * scroll-into-view -- used by `<lr-chat-viewport>`'s virtual mode and any other host that needs to
 * scroll to a specific row without also changing which row is "active."
 *
 * **`item-role="row"` mode.** Additive to the default `'listitem'` mapping above: `[part="base"]`
 * becomes `role="rowgroup"`, `[part="spacer"]` becomes `role="presentation"`, and each row becomes
 * `role="row"` with `aria-rowindex` (the row's 1-based index plus `row-index-offset`) instead of
 * `aria-setsize`/`aria-posinset`. For a consumer composing its own `role="table"` wrapper and header
 * row around this component (see `<lr-dataset-viewer>`), where `row-index-offset="1"` accounts for
 * that external header row occupying `aria-rowindex="1"`.
 *
 * Public collection properties take bounded (10,000 entries, 50,000 nested values), clone-owned
 * readonly snapshots; use an indexed `source` beyond that. Create a new collection and reassign it
 * after changes; mutating the assigned array does not update the view. The row holding focus stays
 * mounted outside the window until focus leaves it; with an array source it is followed by
 * identity, so an insert, delete or reorder that shifts its index keeps it mounted and focused.
 *
 * @customElement lr-virtual-list
 * @event lr-load-more - Fired once per approach to the bottom of the list
 *   while `has-more` is true and `loading` is false. Deliberately does not
 *   refire on every scroll tick. Leaving the end or appending more items re-arms it — a consumer wanting an automatic retry after a failed
 *   fetch should surface its own retry affordance rather than relying on
 *   this firing again unprompted.
 * @event lr-visible-range-change - `detail: { start, end }` (see
 *   `LyraVirtualListRange`) — the current visible (non-overscanned) item index
 *   range, fired only when it actually changes.
 * @event lr-virtual-scroll - `detail: { scrollTop, viewportHeight }` (see
 *   `LyraVirtualListScroll`) — the scroll container moved. `scrollTop` is always in the list's own
 *   offset space (`offsetForIndex()`'s space), including under an external `scrollElement`, where it
 *   is how far the list has scrolled past the top of that scroller rather than the scroller's own
 *   position. Emitted from the same
 *   `requestAnimationFrame` tick that already coalesces native `scroll`
 *   events, so a fling that fires dozens of native events produces at most one
 *   of these per frame, and none at all when the position did not actually
 *   change. Unlike `lr-visible-range-change` this reports *sub-row*
 *   movement, which is what a scroll-linked layout (a pinned header, a
 *   minimap) needs.
 *
 * A host `aria-label` attribute on this element is forwarded onto the internal `role="list"`
 * container, since `aria-label` set on a custom-element host does not by itself name a role living
 * on an internal shadow element. Used by `<lr-activity-feed>`'s virtualized mode.
 * @csspart base - The scrollable container (`role="list"`), including the horizontal scrollport
 *   used when consumer-rendered row content explicitly opts out of wrapping. Under an external
 *   `scrollElement` it stops scrolling, drops its `tabindex` and hover outline, and sizes itself to
 *   the list's full virtual extent instead of `--lr-virtual-list-height`.
 * @csspart spacer - The full-content-height inner element that gives the
 *   container its true scrollable extent.
 * @csspart group - A positioned group label. Not rendered for a `groups` entry whose `label` is the
 *   empty string (a position-anchor-only entry).
 * @csspart sticky-group - The pinned copy of the current group, rendered only while
 *   `renderStickyGroup` is set (and showing nothing while the viewport is above the first group,
 *   where there is no group to pin). Always `aria-hidden`, `inert`, and pointer-transparent; put
 *   interactive actions in the real group row.
 * @csspart row - One rendered row's absolutely-positioned wrapper
 *   (`role="listitem"`); `renderItem`'s return value renders inside it. Normal content wraps
 *   within the row; consumer content can opt out with `white-space: nowrap`.
 * @cssprop [--lr-virtual-list-row-mark-bg=revert] - Background for `<mark>` inside callback
 *   content marked with `data-lr-virtual-list-mark`.
 * @cssprop [--lr-virtual-list-row-mark-color=revert] - Foreground for opted-in row marks.
 * @cssprop [--lr-virtual-list-row-mark-radius=0] - Corner radius for opted-in row marks.
 * @cssprop [--lr-virtual-list-row-mark-padding=0] - Padding for opted-in row marks.
 * @cssprop [--lr-virtual-list-row-link-color=revert] - Anchor color inside callback content
 *   marked with `data-lr-virtual-list-link`.
 * @cssprop [--lr-virtual-list-sticky-group-bg=var(--lr-color-surface)] - Background of the pinned
 *   `sticky-group` overlay, so rows scrolling beneath it do not show through.
 * @cssprop [--lr-virtual-list-sticky-header-offset=0] - Distance the `sticky-group` band pins below
 *   the top of an external `scrollElement` (or the `Window`), typically an application's own sticky
 *   top bar height. The group shown, its push-out and `scrollToIndex()`/`active-item-id` targets all
 *   account for it. A length (`px`, `rem`, `em`, or CSS math of those); negative values clamp to 0.
 *   Ignored while the list scrolls its own viewport.
 * @cssprop [--lr-virtual-list-height=var(--lr-size-24rem)] - The scroll viewport's height. A
 *   virtualized list needs a bounded scroll extent, so this ships a default rather than
 *   collapsing to zero when a caller does not size the host. Ignored while `scrollElement` names an
 *   external scroller, whose own height is the visible band.
 * @cssprop [--lr-virtual-list-active-row-bg=color-mix(in srgb, currentColor 8%, transparent)] -
 *   Background of the row matching `active-item-id` (the `aria-current="true"` row). Set to
 *   `transparent` to opt out.
 * @cssprop [--lr-virtual-list-hover-outline-width=var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))] - Outline width of
 *   the mouse-hover preview on `[part="base"]`.
 * @cssprop [--lr-virtual-list-hover-outline-style=solid] - Outline style of the mouse-hover preview
 *   on `[part="base"]`.
 * @cssprop [--lr-virtual-list-hover-outline-color=var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border-strong))] - Outline color of
 *   the mouse-hover preview on `[part="base"]` (a subtler, always-focusable-target preview of its
 *   own `:focus-visible` ring). Set to `transparent` to opt out of the hover treatment entirely.
 * @cssprop [--lr-virtual-list-hover-outline-offset=calc(-1 * var(--lr-border-width-thin))] -
 *   Inward offset of the mouse-hover preview on `[part="base"]`, keeping the outline inside its
 *   own scrollport so it is not clipped at the edge.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width honored by the
 *   `base` scroll viewport; unset, renders identically to before. Set on `:root` or any ancestor
 *   to retune every internal scroll container in the library at once.
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level scrollbar gutter honored by the
 *   `base` scroll viewport; see `--lr-theme-scrollbar-width`.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then
 *   track) honored by `base` scroll viewport; see `--lr-theme-scrollbar-width`.
 * @status stable
 * @since 4.0.0
 */
export class LyraVirtualList<T = unknown> extends LyraElement<LyraVirtualListEventMap> {
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze([
    'items',
    'source',
    'groups',
  ]);
  /** Generic rows are keyed/rendered by caller identity; only their containing sequence is owned. */
  protected static override readonly identityCollectionProperties = Object.freeze([
    'items',
    'source',
  ]);
  /** Count/index providers are opaque imperative sources; array-valued sources still snapshot. */
  protected static override readonly identityCollectionObjectProperties =
    Object.freeze(['source']);

  static override styles = [LyraElement.styles, styles];

  /**
   * The full (non-windowed) item collection. Preserved as the array-compatible source when
   * `source` is unset.
   * Assign a new array to update: mutating an array and assigning it again does not. `null`,
   * `undefined` or any other non-array value renders an empty list.
   */
  @property({ attribute: false }) items: readonly T[] = [];

  /**
   * A readonly array or count/index-backed collection. An array assignment is copied, bounded,
   * and frozen while retaining each generic row's identity; assign a new array after sequence
   * changes (assigning the same mutated array does not update). Indexed-source objects pass through by identity. When set, this takes precedence over
   * `items`; an indexed source lets synthetic or remote models expose a large row count without
   * allocating an `Array(0…count)` merely to feed the virtualizer. After mutating an indexed
   * source's count or callback closures, call `requestUpdate()` to refresh identities, active-key
   * lookup and measured geometry; this remains effective when a property update is pending.
   * A malformed source renders empty instead of throwing: an object without a callable `itemAt`,
   * a throwing or non-numeric `count`, or a revoked proxy. A non-callable or throwing
   * `keyAt`/`indexOfKey` is treated as absent.
   */
  @property({ attribute: false }) source?: LyraVirtualListSource<T>;

  /** Renders one row's content — typically a `lit-html` `TemplateResult` — inside this component's
   *  shadow root. The returned value is not light-DOM content: style it in its own template/custom
   *  element, with inherited custom properties, or through a part this component exports. */
  @property({ attribute: false }) renderItem: (
    item: T,
    index: number
  ) => unknown = () => nothing;

  /** Derives a row's stable `repeat()` key. Falls back to the item's index
   *  in the effective source when omitted, which is only a safe identity while the collection
   *  never reorders/inserts/removes — provide this whenever it can, or
   *  scroll position and any per-row DOM state can attach to the wrong row
   *  across a mutation (same caveat as `<lr-table>`'s `rowKey`). Duplicate keys remain distinct
   *  by occurrence for rendering and measurement; `activeItemId` targets the first occurrence. */
  @property({ attribute: false }) keyFunction?: ((
    item: T,
    index: number
  ) => string | number) | undefined;

  /** Measured group markers inserted immediately before their first row's `startIndex`. Non-object
   * entries (including `null` and holes), invalid indexes, and duplicate indexes are ignored during
   * rendering, and never make the assignment throw. An entry whose `label` is
   * the empty string renders no `[part="group"]` marker at all — it is a pure
   * position anchor, for a host that renders its own group header as an
   * ordinary row (and would otherwise get two stacked headers) but still needs
   * this component to know where each group starts, e.g. to drive
   * `renderStickyGroup`. Omitting `label` entirely still falls back to `key`. */
  @property({ attribute: false, hasChanged: virtualListGroupsChanged })
  groups?: readonly LyraVirtualListGroup[];

  /** Renders the pinned copy of whichever `groups` entry the viewport is
   *  currently inside, into a `[part="sticky-group"]` overlay layer that stays
   *  at the top of the scroll viewport. Unset (the default) renders no overlay
   *  element whatsoever. See the class doc's "Sticky group headers" section for
   *  the accessibility and interactivity contract.
   *
   *  Called on every scroll-driven update, so keep it cheap and side-effect
   *  free — including while the viewport is above the first group, where it is
   *  called with the *first* group and the result rendered hidden, purely to
   *  keep the band's height measurable for the scroll inset. */
  @property({ attribute: false }) renderStickyGroup?: (
    group: LyraVirtualListGroup
  ) => unknown;

  /** `'auto'` (default) measures each row's real height via `ResizeObserver`;
   *  a positive number fixes every row to that many pixels. Numeric markup attributes and numeric
   *  strings written to the property are parsed into numbers; any other value (negative, zero,
   *  non-finite, unparseable) canonicalizes to `'auto'` on readback.
   *  @default 'auto' */
  @property({ attribute: 'row-height', converter: rowHeightConverter })
  get rowHeight(): LyraVirtualListRowHeight {
    return this._rowHeight;
  }
  set rowHeight(next: LyraVirtualListRowHeight) {
    const normalized = normalizeRowHeight(next);
    const previous = this._rowHeight;
    if (previous === normalized) return;
    this._rowHeight = normalized;
    this.requestUpdate('rowHeight', previous);
  }
  private _rowHeight: LyraVirtualListRowHeight = 'auto';

  /** Number of equal-width cells per visual row (1–64), or auto to fit min-cell-width.
   * Group markers and table-row semantics use a single column. */
  @property({ converter: columnsConverter }) columns: number | 'auto' = 1;

  /** Minimum preferred cell width in CSS pixels for automatic columns. */
  @property({ attribute: 'min-cell-width', converter: blankNumberConverter(160) }) minCellWidth = 160;

  /** Cell width divided by height in gallery mode. A numeric row-height takes precedence. */
  @property({ attribute: 'cell-aspect-ratio', converter: blankNumberConverter(1) }) cellAspectRatio = 1;

  /** Space in CSS pixels between adjacent gallery cells on both axes. */
  @property({ attribute: 'cell-gap', converter: blankNumberConverter(0) }) cellGap = 0;

  private gridColumns = 0;
  private gridGap = 0;
  private gridInlineGap = 0;
  @state() private viewportWidth = 0;
  private pendingViewportWidth?: number;

  /** `'listitem'` (default) maps to `role="list"`/`role="listitem"` with
   *  `aria-setsize`/`aria-posinset`. `'row'` maps to `role="rowgroup"`/`role="row"` with
   *  `aria-rowindex` instead -- for a consumer composing a virtualized `role="table"` (see
   *  `<lr-dataset-viewer>`). Removing the attribute, or an unsupported attribute value or property
   *  write, reads back `'listitem'`. Not reflected.
   *  @default 'listitem' */
  @property({ attribute: 'item-role', converter: ITEM_ROLE })
  get itemRole(): LyraVirtualListItemRole {
    return this._itemRole;
  }
  set itemRole(next: LyraVirtualListItemRole) {
    const normalized = ITEM_ROLE.normalize(next);
    const previous = this._itemRole;
    if (previous === normalized) return;
    this._itemRole = normalized;
    this.requestUpdate('itemRole', previous);
  }
  private _itemRole: LyraVirtualListItemRole = 'listitem';

  private _rowProjection: LyraVirtualListRowProjection = 'shadow';

  /** Where `renderItem`'s output is instantiated: `'shadow'` (the default) inside this component's
   *  shadow root, or `'light'` as a child of the host itself so ordinary document CSS reaches it.
   *  See the class doc's "Light-DOM row projection" section for the full contract. Unsupported
   *  attribute values and untyped property writes normalize back to `'shadow'`; the property is
   *  deliberately not reflected, matching `itemRole`. */
  @property({ attribute: 'row-projection', converter: ROW_PROJECTION })
  get rowProjection(): LyraVirtualListRowProjection {
    return this._rowProjection;
  }
  set rowProjection(next: LyraVirtualListRowProjection) {
    const normalized = ROW_PROJECTION.normalize(next);
    const previous = this._rowProjection;
    if (previous === normalized) return;
    this._rowProjection = normalized;
    this.requestUpdate('rowProjection', previous);
  }

  /** Added to a row's 1-based index to compute `aria-rowindex` in `item-role="row"` mode (e.g. `1`
   *  when a consumer renders its own header row occupying `aria-rowindex="1"` outside this
   *  component). No effect in `'listitem'` mode. */
  @property({ converter: blankNumberConverter(0), attribute: 'row-index-offset' }) rowIndexOffset = 0;

  /** Extra rows rendered beyond the visible viewport on each side, to reduce
   *  blank-frame risk during fast scrolling. Normalized to a whole number in
   *  the inclusive range 0–`MAX_OVERSCAN_ROWS`; non-finite values use the
   *  default. */
  // numeric-guard-exempt: every read goes through normalizeOverscan(), which maps a non-finite value to the default and bounds the rest.
  @property({ converter: overscanConverter }) overscan = DEFAULT_OVERSCAN_ROWS;

  /** When set and it matches a row's typed `keyFunction` result, that row is
   * smoothly scrolled into view whenever this changes. Attribute values are
   * strings; assign the property for a numeric key. */
  @property({ attribute: 'active-item-id' }) activeItemId: VirtualListKey | '' = ''; // oxlint-disable-line typescript/no-redundant-type-constituents -- `''` is the documented "no active item" value

  /** Marks the list as busy: sets `aria-busy` and suppresses `lr-load-more`. */
  @property({ type: Boolean, reflect: true }) loading = false;

  /** When true, scrolling near the bottom fires `lr-load-more`. */
  @property({ type: Boolean, attribute: 'has-more', reflect: true }) hasMore =
    false;

  /**
   * An ancestor element — or the `Window` — that already owns the scrollbar, for a list that is
   * part of a longer scrolling page rather than a self-contained panel. While set, this component's
   * own `[part="base"]` viewport stops scrolling (it grows to the list's full virtual extent) and
   * the windowing math tracks the named scroller's position instead, so one page scrollbar moves
   * the whole page *and* re-windows the list.
   *
   * There is deliberately **no ancestor auto-detection**: the scroller is whichever element you
   * name and nothing else. A detected ancestor would silently change this component's behavior the
   * day an unrelated `overflow` rule lands on some wrapper between the two.
   *
   * Everything expressed in list coordinates keeps working unchanged — `offsetForIndex()`,
   * `indexAtOffset()`, `scrollToIndex()`, `active-item-id`, and `lr-virtual-scroll`'s `scrollTop`
   * are all still relative to the top of the list itself, not to the external scroller; the
   * component converts between the two. What changes hands is the scrollbar, the visible band's
   * height (the scroller's, not `--lr-virtual-list-height`'s), and `[part="sticky-group"]`'s
   * sticky container, which becomes the external scrollport.
   *
   * Four consequences worth knowing before reaching for this:
   * - `[part="base"]` drops its `tabindex` and its hover outline, because it is no longer a
   *   scrollable region. Keyboard scrolling belongs to the external scroller, and a focus stop that
   *   scrolls nothing is worse than none.
   * - Horizontal scrolling of row content that opted out of wrapping (`white-space: nowrap`)
   *   becomes the external scroller's responsibility: CSS cannot leave one axis visible while the
   *   other scrolls.
   * - The list's position inside the scroller is re-read on scroll, on the scroller's own resize,
   *   when the list's own rendered extent resizes, and whenever this property *changes*. A layout
   *   change *above* the list that shifts it without any of those happening is not observable. To
   *   force a re-read, clear the property and set it again
   *   (`el.scrollElement = undefined; el.scrollElement = scroller`) -- assigning the same value
   *   twice does nothing, because an unchanged value is not a change as far as Lit is concerned.
   * - While `renderStickyGroup` is set, mirror `scroll-padding-block-start` onto the external
   *   scroller yourself. This component writes that inset on `[part="base"]`, where it stops having
   *   any effect once that element no longer scrolls, and it will not write style on an element it
   *   does not own. Programmatic scrolling is unaffected -- `scrollToIndex()` and `active-item-id`
   *   subtract the band's height (plus `--lr-virtual-list-sticky-header-offset`) arithmetically --
   *   but native keyboard scrolling can otherwise park the row it lands on underneath
   *   `[part="sticky-group"]`. Mirror the band height plus that offset.
   *
   * A value that is neither an `Element` nor a `Window` is ignored (the component keeps scrolling
   * its own viewport) rather than throwing — a consumer wiring this from a ref commonly passes
   * `null`/`undefined` on its first render.
   */
  @property({ attribute: false }) scrollElement?: Element | Window;

  /**
   * The real scroll container — the `[part="base"]` element, the box whose `scrollTop`/
   * `clientHeight` this component's windowing math is expressed against. `undefined` until the
   * first render (and for a never-connected element), since the element does not exist before then.
   *
   * While `scrollElement` is set this element still exists and still hosts every row, but it no
   * longer scrolls: the named external scroller does. Read and write the scroll position there, or
   * keep using `scrollToIndex()`, which targets whichever of the two is currently in charge.
   *
   * Exposed so a host that needs the live scroll position, or needs to scroll the list itself, can
   * do it without reaching into this component's shadow root. Pair it with `lr-virtual-scroll` (change
   * notifications), `offsetForIndex()`/`indexAtOffset()` (coordinate conversion), and
   * `scrollToIndex()` (which expresses "show row N" without any manual arithmetic at all, and is
   * the better choice whenever that is the actual intent).
   */
  get scrollContainer(): HTMLElement | undefined {
    return this.cachedPart('base');
  }

  private readonly partCache = new Map<string, HTMLElement>();

  /** A shadow part looked up once and reused while it stays attached; a replaced node is re-queried. */
  private cachedPart(name: 'base' | 'spacer'): HTMLElement | undefined {
    let element = this.partCache.get(name);
    if (!element?.isConnected) {
      const root = this.renderRoot as ParentNode | undefined;
      element = (root?.querySelector(`[part="${name}"]`) as HTMLElement | null) ?? undefined;
      if (element) this.partCache.set(name, element);
      else this.partCache.delete(name);
    }
    return element;
  }

  /**
   * The row wrappers (`[part="row"]`) that currently exist as real DOM, in item order — the current
   * window, not the whole `items` collection, and empty before the first render. Each one carries
   * its own `data-row-index`, and `renderItem`'s output for that item is inside it.
   *
   * For a host that has to *reach* a rendered row rather than style it: focus management across a
   * windowed list is the motivating case, since the row that a keyboard command needs to focus may
   * not have existed a frame earlier. `exportparts` cannot serve that — it forwards styling, not
   * element references. Treat the returned elements as read-only: their positioning, keys, and
   * lifetime belong to the windowing math, and any of them can be recycled or removed on the next
   * update.
   */
  get renderedRows(): HTMLElement[] {
    const root = this.renderRoot as ParentNode | undefined;
    return root ? [...root.querySelectorAll<HTMLElement>('[part="row"]')] : [];
  }

  /**
   * The projected light-DOM row wrappers (`[data-lr-virtual-list-row]`) that currently exist as
   * direct children of this host, in item order — the `row-projection="light"` counterpart of
   * {@linkcode renderedRows}, and always empty in the default `'shadow'` mode.
   *
   * Each one pairs 1:1 with the `[part="row"]` wrapper it is slotted into and mirrors that
   * wrapper's `data-row-index`/`data-row-key`. Only direct children are considered, so a nested
   * `<lr-virtual-list>` inside a projected row never contributes its own rows here. Treat the
   * returned elements as read-only: their lifetime belongs to the windowing math, and any of them
   * can be recycled or removed on the next update.
   */
  get projectedRows(): HTMLElement[] {
    const rows: HTMLElement[] = [];
    for (const child of this.children) {
      if (child.hasAttribute(VIRTUAL_LIST_ROW_ATTRIBUTE)) rows.push(child as HTMLElement);
    }
    return rows;
  }

  /** The configured external scroller once it is usable, or `undefined` whenever this component
   *  scrolls its own `[part="base"]` viewport. See `scrollElement` for why a non-`Element`,
   *  non-`Window` assignment resolves to "no external scroller" instead of throwing. */
  private get externalScroller(): Element | Window | undefined {
    const target = this.scrollElement;
    if (target == null) return undefined;
    if (isWindowScroller(target)) return target;
    return (target as Node).nodeType === ELEMENT_NODE_TYPE ? target : undefined;
  }

  /** The full-extent inner element every row offset is measured from — the origin of this
   *  component's own scroll-coordinate space, and therefore the thing an external scroller's
   *  position has to be expressed relative to. */
  private get spacerElement(): HTMLElement | undefined {
    return this.cachedPart('spacer');
  }

  /**
   * The current scroll position in this list's *own* offset space (the space `offsetForIndex()`
   * answers in) plus the height of the band visible over it, whichever element is scrolling.
   * `null` before the container exists.
   *
   * For an external scroller the position is a rect delta rather than a `scrollTop` read, because
   * the list generally does not start at the top of that scroller's content. That delta is genuinely
   * negative while the scroller still sits above the list, so it is reported twice: `scrollTop` is
   * clamped at zero, which is what windowing wants (the window stays pinned to the first row while
   * the list is still below the scroller's top edge), and `rawScrollTop` keeps the signed value,
   * which is what any *conversion* wants. Converting through the clamped number would silently drop
   * exactly the lead-in distance from every absolute scroll target and from every anchoring
   * comparison, landing each one short by however far the scroller is above the list.
   * The band is reported as the scroller's whole height even when the list occupies only part of
   * it, which over-renders slightly at the edges and never under-renders.
   */
  private externalGeometry?: { spacer: Element; external: Element | Window; height: number; extent: number; spacerScale: number; scrollerScale: number; borderTop: number };
  private externalStyleObserver?: MutationObserver;

  private invalidateExternalGeometry = (): void => {
    this.externalGeometry = undefined;
    if (this.isConnected) this.syncExternalScrollMetrics();
  };

  private scrollRoundingAnchor?: { physical: number; logical: number };

  private scrollScale(viewport = this.viewportHeight, total = this.offsetAt(this.itemCount)): number {
    if (total <= MAX_SCROLL_EXTENT_PX) return 1;
    return Math.max(1, (total - viewport) / Math.max(1, MAX_SCROLL_EXTENT_PX - viewport));
  }

  private logicalScroll(physical: number, viewport = this.viewportHeight): number {
    if (this.scrollRoundingAnchor) {
      if (Math.abs(physical - this.scrollRoundingAnchor.physical) < 0.01) return this.scrollRoundingAnchor.logical;
      this.scrollRoundingAnchor = undefined;
    }
    return physical < 0 ? physical : physical * this.scrollScale(viewport);
  }

  private physicalScroll(logical: number, viewport = this.viewportHeight): number {
    return logical < 0 ? logical : logical / this.scrollScale(viewport);
  }

  /** The physical scroll position rows are laid out against, or `null` while travel is unscaled.
   *  Read once per render and handed to {@link physicalRowOffset} for every row and marker. */
  private physicalRowAnchor(scale: number): number | null {
    if (scale === 1) return null;
    if (this.scrollRoundingAnchor?.logical === this.containerScrollTop) {
      return this.scrollRoundingAnchor.physical;
    }
    return this.containerScrollTop < 0 ? this.containerScrollTop : this.containerScrollTop / scale;
  }

  /** Keep row sizes in layout pixels; only the distance travelled by the scrollbar is scaled. */
  private physicalRowOffset(logical: number, anchor: number | null): number {
    return anchor === null ? logical : anchor + logical - this.containerScrollTop;
  }

  /** Retain the subpixel remainder lost by native scrollTop rounding at a programmatic target. */
  private captureScrollRounding(logical: number): void {
    this.scrollRoundingAnchor = undefined;
    const metrics = this.readPhysicalScrollMetrics();
    if (!metrics || this.scrollScale(metrics.viewportHeight) === 1) return;
    const physical = this.physicalScroll(logical, metrics.viewportHeight);
    if (Math.abs(physical - metrics.rawScrollTop) <= 1.1) {
      this.scrollRoundingAnchor = { physical: metrics.rawScrollTop, logical };
    }
  }

  /** Sum of an element's two padding widths on one axis of its (horizontal) writing mode. */
  private paddingSum(element: HTMLElement, axis: 'block' | 'inline'): number {
    const style = element.ownerDocument.defaultView?.getComputedStyle(element);
    if (!style) return 0;
    const [first, second] = axis === 'block'
      ? [style.paddingTop, style.paddingBottom]
      : [style.paddingLeft, style.paddingRight];
    return finiteNumber(parseFloat(first), 0) + finiteNumber(parseFloat(second), 0);
  }

  /** The scrollport's content-box inline size (client width less inline padding), the same box a
   *  ResizeObserver delivery's contentRect reports. */
  private contentInlineSize(element: HTMLElement): number {
    return Math.max(0, element.clientWidth - this.paddingSum(element, 'inline'));
  }

  private readScrollMetrics(): ReturnType<LyraVirtualList['readPhysicalScrollMetrics']> {
    const metrics = this.readPhysicalScrollMetrics();
    if (!metrics) return metrics;
    const rawScrollTop = this.logicalScroll(metrics.rawScrollTop, metrics.viewportHeight);
    return { ...metrics, rawScrollTop, scrollTop: Math.max(0, rawScrollTop) };
  }

  private readPhysicalScrollMetrics(): {
    scrollTop: number;
    rawScrollTop: number;
    viewportHeight: number;
    scrollDeltaScale: number;
  } | null {
    const base = this.scrollContainer;
    if (!base) return null;
    const external = this.externalScroller;
    if (!external) {
      // An element's own scrollTop is never negative, so the two positions coincide here.
      return {
        scrollTop: base.scrollTop,
        rawScrollTop: base.scrollTop,
        viewportHeight: base.clientHeight,
        scrollDeltaScale: 1,
      };
    }
    const spacer = this.spacerElement ?? base;
    const spacerRect = spacer.getBoundingClientRect();
    const extent = this.offsetAt(this.itemCount);
    const cached = this.externalGeometry;
    const valid = cached?.spacer === spacer && cached.external === external &&
      cached.height === spacerRect.height && cached.extent === extent;
    const spacerScale = valid ? cached.spacerScale : this.visualBlockScale(spacer, spacerRect);
    const spacerTop = spacerRect.top;
    if (isWindowScroller(external)) {
      this.externalGeometry = { spacer, external, height: spacerRect.height, extent, spacerScale, scrollerScale: 1, borderTop: 0 };
      // The scrolling root is body in quirks mode and documentElement in standards mode. Its
      // clientHeight excludes a classic scrollbar's thickness; innerHeight does not.
      const documentHeight = finiteNumber(
        external.document?.scrollingElement?.clientHeight ?? 0,
        0
      );
      const rawScrollTop = finiteNumber(-spacerTop / spacerScale, 0);
      return {
        scrollTop: Math.max(0, rawScrollTop),
        rawScrollTop,
        viewportHeight:
          (documentHeight > 0 ? documentHeight : finiteNumber(external.innerHeight, 0)) /
          spacerScale,
        scrollDeltaScale: spacerScale,
      };
    }
    // Rects are visual pixels, while row offsets and scrollTop use layout pixels. The two
    // elements can have different scales (for example, a transformed list inside a scroller).
    const scrollerRect = external.getBoundingClientRect();
    const relativeScale = valid ? null : this.relativeBlockScale(spacer, external);
    // The spacer's long, explicit height gives a precise visual/layout ratio. A scroller's short
    // border box does not: zoom can round its borders before painting, even when its content still
    // scales fractionally. Divide out only transforms and zoom between spacer and scroller.
    const inferredScrollerScale = relativeScale === null ? 0 : spacerScale / relativeScale;
    const scrollerScale = valid ? cached.scrollerScale : Number.isFinite(inferredScrollerScale) && inferredScrollerScale > 0
      ? inferredScrollerScale : this.visualBlockScale(external, scrollerRect);
    const scrollerStyle = valid ? undefined : external.ownerDocument.defaultView?.getComputedStyle(external);
    const borderTop = valid ? cached.borderTop : Number.parseFloat(scrollerStyle?.borderTopWidth ?? '');
    this.externalGeometry = { spacer, external, height: spacerRect.height, extent, spacerScale, scrollerScale, borderTop };
    const scrollerTop = scrollerRect.top +
      (Number.isFinite(borderTop) ? borderTop : external.clientTop) * scrollerScale;
    const rawScrollTop = finiteNumber((scrollerTop - spacerTop) / spacerScale, 0);
    return {
      scrollTop: Math.max(0, rawScrollTop),
      rawScrollTop,
      viewportHeight: finiteNumber(external.clientHeight * scrollerScale / spacerScale, 0),
      scrollDeltaScale: spacerScale / scrollerScale,
    };
  }

  /** Visual CSS pixels per layout block pixel, retaining fractional CSS sizes that offsetHeight
   *  rounds away. Computed block size is resolved before transforms and zoom are painted. */
  private visualBlockScale(element: Element, rect: DOMRect): number {
    const style = element.ownerDocument.defaultView?.getComputedStyle(element);
    if (!style) return 1;
    const borderBoxHeight = Number.parseFloat(style.height) +
      (style.boxSizing === 'border-box' ? 0 :
        Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom) +
        Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth));
    const layoutHeight = borderBoxHeight > 0 && Number.isFinite(borderBoxHeight)
      ? borderBoxHeight : 'offsetHeight' in element && typeof element.offsetHeight === 'number'
        ? element.offsetHeight : 0;
    const scale = rect.height / layoutHeight;
    return scale > 0 && Number.isFinite(scale) ? scale : 1;
  }

  /** Positive block-axis scale contributed inside, but not by, an external scroll element. */
  private relativeBlockScale(descendant: Element, ancestor: Element): number | null {
    let scale = 1;
    let current: Element | null = descendant;
    while (current && current !== ancestor) {
      const style = current.ownerDocument.defaultView?.getComputedStyle(current);
      if (!style) return null;
      const zoom = !style.zoom ? 1 : style.zoom.endsWith('%')
        ? Number.parseFloat(style.zoom) / 100 : Number.parseFloat(style.zoom);
      if (!Number.isFinite(zoom) || zoom <= 0) return null;
      scale *= zoom;
      // display:contents and ordinary inline elements have no transformable box. A slotted list
      // passes through the slot in the composed tree, but a scale declared on that slot is inert.
      const transformable = style.display !== 'contents' && style.display !== 'inline';
      if (transformable && style.scale && style.scale !== 'none') {
        const values = style.scale.split(/\s+/).map(Number);
        const blockScale = values[1] ?? values[0] ?? Number.NaN;
        if (!Number.isFinite(blockScale) || blockScale <= 0) return null;
        scale *= blockScale;
      }
      if (transformable && style.rotate && style.rotate !== 'none' && style.rotate !== '0deg')
        return null;
      if (transformable && style.transform !== 'none') {
        const Matrix = current.ownerDocument.defaultView?.DOMMatrixReadOnly;
        if (!Matrix) return null;
        const matrix = new Matrix(style.transform);
        if (matrix.m12 !== 0 || matrix.m13 !== 0 || matrix.m14 !== 0 ||
          matrix.m21 !== 0 || matrix.m23 !== 0 || matrix.m24 !== 0 ||
          matrix.m31 !== 0 || matrix.m32 !== 0 || matrix.m34 !== 0 || matrix.m44 !== 1 ||
          matrix.m22 <= 0) return null;
        scale *= matrix.m22;
      }
      current = composedParentElement(current);
    }
    return current === ancestor && Number.isFinite(scale) && scale > 0 ? scale : null;
  }

  /** Moves whichever element is scrolling so this list's own offset space lands at `top`. Omit
   *  `behavior` for the direct `scrollTop` write the measurement-anchoring paths need. */
  private applyScrollPosition(top: number, behavior?: ScrollBehavior): void {
    const external = this.externalScroller;
    if (!external) {
      const base = this.scrollContainer;
      if (!base) return;
      const next = Math.max(0, this.physicalScroll(finiteNumber(top, 0), base.clientHeight));
      if (behavior === undefined) base.scrollTop = next;
      else base.scrollTo({ top: next, behavior });
      if (behavior !== 'smooth') {
        this.captureScrollRounding(top);
        // A changed logical target may share the same capped physical scroll position, in which
        // case the browser emits no scroll event to advance the rendered window.
        this.scheduleScrollMetricsRefresh();
      }
      return;
    }
    const metrics = this.readPhysicalScrollMetrics();
    if (!metrics) return;
    // List coordinates are an offset *into* the external scroller's content, not a position within
    // it, so move it by the difference rather than assigning an absolute value. The difference is
    // taken against the UNCLAMPED position: while the scroller is still above the list the true
    // list-space position is negative, and measuring from the clamped zero would move the scroller
    // short by exactly the distance it has yet to travel to reach the list.
    const delta = (this.physicalScroll(finiteNumber(top, metrics.rawScrollTop), metrics.viewportHeight) - metrics.rawScrollTop) *
      metrics.scrollDeltaScale;
    if (isWindowScroller(external)) {
      // A Window has no writable scrollTop, so even the instant path goes through scrollTo().
      const options: ScrollToOptions = {
        top: Math.max(0, finiteNumber(external.scrollY + delta, 0)),
      };
      if (behavior !== undefined) options.behavior = behavior;
      external.scrollTo(options);
      if (behavior !== 'smooth') {
        this.captureScrollRounding(top);
        // A changed logical target may share the same capped physical scroll position, in which
        // case the browser emits no scroll event to advance the rendered window.
        this.scheduleScrollMetricsRefresh();
      }
      return;
    }
    const next = Math.max(0, finiteNumber(external.scrollTop + delta, 0));
    if (behavior === undefined) external.scrollTop = next;
    else external.scrollTo({ top: next, behavior });
    if (behavior !== 'smooth') {
      this.captureScrollRounding(top);
      this.scheduleScrollMetricsRefresh();
    }
  }

  private scrollMetricsRefreshPending = false;

  private scheduleScrollMetricsRefresh(): void {
    if (this.scrollMetricsRefreshPending) return;
    this.scrollMetricsRefreshPending = true;
    const owner = this.ownerDocument.defaultView;
    queueMicrotask(() => {
      this.scrollMetricsRefreshPending = false;
      if (this.isConnected && this.ownerDocument.defaultView === owner) this.syncExternalScrollMetrics();
    });
  }

  /** Re-reads the current scroller's geometry into the reactive windowing state. Writes only on a
   *  real change, so the render this can trigger converges instead of looping. */
  private syncExternalScrollMetrics(): void {
    const metrics = this.readScrollMetrics();
    if (!metrics) return;
    if (this.viewportHeight !== metrics.viewportHeight)
      this.viewportHeight = metrics.viewportHeight;
    if (this.containerScrollTop !== metrics.scrollTop)
      this.containerScrollTop = metrics.scrollTop;
    this.resolveStickyOffset();
    this.noteRawScrollTop(metrics.rawScrollTop);
  }

  /** `--lr-virtual-list-sticky-header-offset` in px, read live. Only an external scroller's band is
   *  offset (the stylesheet applies the property only there), so anything else reads 0. */
  private readStickyOffset(): number {
    if (!this.renderStickyGroup || this.externalScroller === undefined || !this.isConnected) return 0;
    const view = this.ownerDocument.defaultView;
    const value = view?.getComputedStyle(this).getPropertyValue('--lr-virtual-list-sticky-header-offset').trim();
    if (!value) return 0;
    return Math.max(0, finiteNumber(resolveCssTokenLength(value, { host: this }) ?? 0, 0));
  }

  private resolveStickyOffset(): void {
    const offset = this.readStickyOffset();
    if (this.stickyOffset === offset) return;
    this.stickyOffset = offset;
    const raw = this.readScrollMetrics()?.rawScrollTop;
    if (raw !== undefined) this.noteRawScrollTop(raw);
  }

  /** Records the band's top line for a signed list scroll position. */
  private noteRawScrollTop(rawScrollTop: number): void {
    const line = Math.max(0, rawScrollTop + this.stickyOffset);
    if (this.stickyLine !== line) this.stickyLine = line;
  }

  /** A finite, nonnegative whole-row count before it reaches ARIA arithmetic. */
  private get safeRowIndexOffset(): number {
    return finiteCount(this.rowIndexOffset);
  }

  private computedAriaRowIndex(index: number): number {
    return finiteInteger(
      finiteAdd(index + 1, this.safeRowIndexOffset),
      1,
      1,
      Number.MAX_SAFE_INTEGER
    );
  }

  // Named distinctly from the inherited DOM `scrollTop` (a `HTMLElement`
  // property this class would otherwise shadow) -- this tracks the *scroll
  // container's* scrollTop, not the host element's own (the host never
  // scrolls itself; [part="base"] does).
  @state() private containerScrollTop = 0;
  @state() private viewportHeight = 0;
  /** SSR has no viewport to measure, so its first render exposes a bounded deterministic window.
   * A normal browser mount preserves the established empty-until-measured event contract; a
   * hydrating mount keeps the server window for exactly its first render, then returns to that
   * browser contract through LyraElement's hydration-aware seed helper. */
  private renderUnmeasuredWindow = true;

  /** Prefix sums of each array row's height, group marker included. Indexed sources compute
   * offsets from their count plus sparse measurements and keep this empty. */
  private readonly offsetIndex = new MeasuredOffsetIndex(DEFAULT_ROW_ESTIMATE_PX, 0, {
    minimumHeight: 0,
    maximumTotal: Number.MAX_VALUE,
  });
  /** Rows whose measured height or group marker changed since the last rebuild. */
  private readonly dirtyHeightIndices = new Set<number>();
  private offsetDirtyStart = 0;
  private appendIdentityStart = -1;
  private identityIndices = new Map<string, number>();
  /** The internal identity each mounted `[part="row"]` wrapper was rendered for. */
  private readonly rowIdentityByElement = new WeakMap<Element, string>();
  private keyIndices = new Map<string, number>();
  private keyOccurrences = new Map<string, number>();
  private groupPrefixDirty = true;
  private rowKeys: VirtualListKey[] = [];
  /** Occurrence-safe internal identities. Public duplicate keys remain visible as distinct rows,
   * while the first occurrence alone owns `activeItemId`. */
  private rowIdentities: string[] = [];
  /** Parsed `rowHeight`: a positive pixel number, or `null` for `'auto'` (measured) mode. */
  private fixedRowHeight: number | null = null;
  /** `row-height="auto"` per-row measured heights, keyed by internal row identity. Array sources
   * are pruned to their current live identities whenever `items` changes; indexed sources retain
   * only a bounded window around the rendered range. */
  private readonly measuredHeights = new Map<string, number>();
  /** Index ownership for each retained measurement. Pruned in lockstep with `measuredHeights`. */
  private readonly measuredIndices = new Map<string, number>();
  /** Sorted retained indexes and their cumulative height deltas. Indexed offset queries binary
   * search this cache instead of rescanning every retained measurement. */
  private indexedMeasurementIndices: number[] = [];
  private indexedMeasurementDeltaPrefix: number[] = [0];
  private indexedMeasurementIndexDirty = true;
  /** True whenever `offsets` needs rebuilding before the next render --
   *  set initially and whenever `items`/`rowHeight`/`keyFunction` change or
   *  a row's measured height changes, but *not* on a pure scroll-position
   *  update, so the `O(n)` rebuild (including a `keyFunction` call per item
   *  in `row-height="auto"` mode) only runs when something that actually
   *  affects row heights or ordering changed. */
  private offsetsDirty = true;
  /** Row identities depend only on the rows and `keyFunction`, not on measured heights. */
  private identitiesDirty = true;
  /** Set alongside `offsetsDirty` specifically when `items` changed (not
   *  just `rowHeight`/`keyFunction`/a measurement) -- consumed by the next
   *  `recomputeOffsets()` call to prune `measuredHeights` entries for keys
   *  no longer present in `items`. */
  private itemsChangedPendingPrune = false;

  private compositionVersion = 0;
  private compositionScrollTarget?: number;
  private readonly composition = new VirtualListCompositionController(this, () => {
    const previous = this.compositionVersion;
    this.compositionVersion++;
    if (!this.composition.profile) this.compositionScrollTarget = undefined;
    this.requestUpdate('compositionVersion', previous);
  });

  private renderStart = 0;
  private renderEnd = -1;
  /** Index of the focused row kept mounted outside the window by the last render, else -1. */
  private pinnedRow = -1;
  /** The window the most recent shadow `render()` emitted, with each row's identity already
   *  resolved. `row-projection="light"` renders the SAME array, keyed by the SAME identity, so the
   *  two sides can never disagree about which rows exist or what they are called. */
  private renderedWindow: readonly {
    item: T;
    index: number;
    identity: string;
    key: VirtualListKey;
  }[] = [];
  private rowElements = new Map<string, HTMLElement>();
  private groupElements = new Map<number, HTMLElement>();
  private stickyElement?: HTMLElement;
  /** Trailing comment bounding the light-DOM render part; also where lit-html caches that part. */
  private projectionAnchor?: Comment;
  private projectionPart?: RootPart;
  /**
   * True until the first render is safely past. A server render can never produce projected rows --
   * `@lit-labs/ssr` calls `connectedCallback()`, `willUpdate()` and `render()`, never
   * `update()`/`updated()`, and there is no DOM to render into -- so activating projection
   * unconditionally would serialize this component's bounded deterministic first window EMPTY and
   * make the browser's first render disagree with the markup it is hydrating.
   *
   * Released through `seedFirstRenderState()`, the same helper `renderUnmeasuredWindow` uses: a
   * browser-only mount clears it synchronously inside `connectedCallback()` (so the very first
   * render is already projected, with no flash and no extra update), while a hydrating mount keeps
   * the server's shadow-rendered window for exactly its first render and swaps into the light DOM
   * one task later.
   */
  private projectionDeferred = true;

  /** Stable reference so `seedFirstRenderState()`'s pending set dedupes the re-arm below. */
  private readonly releaseRowProjection = (): void => {
    this.projectionDeferred = false;
    super.requestUpdate();
  };
  private visibleStart = 0;
  private visibleEnd = -1;
  private lastEmittedStart = -1;
  private lastEmittedEnd = -1;
  /** Re-armed after leaving the end or receiving another page. */
  private loadMoreArmed = true;
  private loadMoreItemCount = 0;
  /** Identity- and source-bound correction transaction for estimate-based programmatic scrolling. */
  private pendingScrollCorrection?: {
    identity: string;
    index: number;
    align: 'start' | 'end' | 'auto';
    source: LyraVirtualListSource<T>;
    keyFunction?: (item: T, index: number) => string | number;
    activeItemId?: VirtualListKey;
    lastMeasurementGeneration: number;
  };
  private measurementGeneration = 0;
  /** Quiet interval after native smooth motion, before a pending correction applies fresh geometry. */
  private readonly smoothScrollWait = new OwnedTimeout(this);
  private isFirstUpdate = true;

  /** The sticky overlay's measured block size, used both for the push-off overlap math and for the
   *  scroll inset that keeps a scrolled-to row from landing underneath the band. Measured by its own
   *  `ResizeObserver` -- deliberately never by `rowResizeObserver`, which would fold this *copy* of a
   *  row into `offsets` and double-count the group header's height. */
  @state() private stickyHeight = 0;
  /** `--lr-virtual-list-sticky-header-offset` in px, resolved while an external scroller and a
   *  sticky layer are both configured; `0` otherwise, which keeps every path offset-free. */
  @state() private stickyOffset = 0;
  /** The band's top line in list offsets (`rawScrollTop + stickyOffset`, floored at 0). Tracked
   *  separately from `containerScrollTop` because, with an offset, the band starts sticking while
   *  the scroller is still up to `stickyOffset` above the list, where that clamped value is 0. */
  @state() private stickyLine = 0;
  /**
   * Engines without the native Popover API cannot lift a row's open dropdown into the top layer,
   * so `[part="base"]` carries `data-lr-no-top-layer` and the stylesheet stops that row from being
   * a containing block while the dropdown is open. A state, never a read inside `render()`: this
   * element is render-and-hydrate, and hydration primes attribute parts without committing them,
   * so the client value must land in a post-hydration update (see `firstUpdated()`).
   */
  @state() private noTopLayer = false;

  private rowResizeObserver?: ResizeObserver;
  private groupResizeObserver?: ResizeObserver;
  private containerResizeObserver?: ResizeObserver;
  private stickyResizeObserver?: ResizeObserver;
  private observedSticky?: HTMLElement;
  private readonly observedRows = new Map<string, HTMLElement>();
  private readonly observedRowKeys = new WeakMap<HTMLElement, string>();
  private readonly observedRowIndices = new WeakMap<HTMLElement, number>();
  private readonly observedGroups = new Map<number, HTMLElement>();
  private readonly observedGroupIndices = new WeakMap<HTMLElement, number>();
  private readonly scrollFrame = new OwnedFrame(this);
  /** Whatever this component last bound its scroll/intent listeners to -- its own `[part="base"]`,
   *  an external `scrollElement`, or a `Window`. Detaching reads this stored target rather than
   *  re-deriving one, so re-pointing `scrollElement` can never strand a listener on the old target. */
  private scrollListenerTarget?: EventTarget;
  /** Set only for a `Window` scroller, which has no box a `ResizeObserver` could watch. */
  private viewportResizeTarget?: Window;
  /** An external scroll happened and its rect-delta position is still to be read, in the coalescing
   *  frame below rather than once per native `scroll` event. */
  private externalMetricsPending = false;
  private ownerRealmGeneration = 0;
  /** True for the remainder of the frame in which any of this component's `ResizeObserver`s
   *  delivered -- so `syncRowObservers()` can tell that a re-render it is running inside is still
   *  part of the browser's current resize-observation loop, and the measurement callbacks can tell
   *  that folding a new height into the offsets would resize an observed box from inside one. See
   *  `beginResizeDelivery()`. */
  private inResizeDelivery = false;
  /** Row heights observed during a delivery whose offsets rebuild waits for the frame flush, keyed
   *  by row identity exactly like `measuredHeights`. A raw observation, not yet a measurement: the
   *  0.5px compare, the cache write, and the scroll anchoring all still happen in one place, in
   *  `applyPendingRowMeasurements()`. See `beginResizeDelivery()`. */
  private readonly pendingRowMeasurements = new Map<
    string,
    { index: number; height: number }
  >();
  /** The same, for real group markers, keyed by `startIndex` like `measuredGroupHeights`. */
  private readonly pendingGroupMeasurements = new Map<number, number>();
  /** Rows that entered the window during such a re-render: already owned by `observedRows`, but not
   *  yet handed to `rowResizeObserver`. Always a subset of `observedRows` -- `syncRowObservers()`
   *  drops an entry here whenever it drops the same identity there. */
  private readonly deferredRowObservations = new Map<string, HTMLElement>();
  private readonly deferredGroupObservations = new Map<number, HTMLElement>();
  private readonly rowObserveFrame = new OwnedFrame(this);

  /** Array identities build a first-key index with the offset cache. Indexed sources use the
   * caller's indexOfKey capability without scanning their declared count. */
  private activeIndexFor?: LyraVirtualListSource<T>;
  private activeIndexForLength = -1;
  private activeIndexForId: VirtualListKey = '';
  private activeIndexForKeyFn?: (item: T, index: number) => string | number;
  private activeIndexCache = -1;

  /** `activeItemId`'s index in the effective source, or -1. Memoized -- see `activeIndexFor`. */
  private get activeIndex(): number {
    if (this.activeItemId === '') return -1;
    const source = this.effectiveSource;
    const count = this.itemCount;
    if (
      this.activeIndexFor === source &&
      this.activeIndexForLength === count &&
      Object.is(this.activeIndexForId, this.activeItemId) &&
      this.activeIndexForKeyFn === this.keyFunction
    )
      return this.activeIndexCache;
    this.activeIndexFor = source;
    this.activeIndexForLength = count;
    this.activeIndexForId = this.activeItemId;
    this.activeIndexForKeyFn = this.keyFunction;
    this.activeIndexCache = -1;
    if (isIndexedSource(source)) {
      if (!this.keyFunction && source.indexOfKey) {
        const candidate = source.indexOfKey(this.activeItemId);
        if (Number.isInteger(candidate) && candidate >= 0 && candidate < count) {
          this.activeIndexCache = candidate;
        }
      }
      return this.activeIndexCache;
    }
    this.activeIndexCache = this.keyIndices.get(domKeyToken(this.activeItemId)) ?? -1;
    return this.activeIndexCache;
  }
  private pendingScrollTop: number | null = null;
  /** Normalized once per `groups`/source assignment, then shared by marker and sticky paths. */
  private normalizedGroups: readonly LyraVirtualListGroup[] = EMPTY_VIRTUAL_LIST_GROUPS;
  private readonly normalizedGroupByIndex = new Map<number, LyraVirtualListGroup>();
  /** Live block sizes for real group markers. Position-only anchors (`label: ''`) never enter it. */
  private readonly measuredGroupHeights = new Map<number, number>();
  /** Cumulative marker heights in normalized-group order, used by sparse indexed sources. */
  private groupHeightPrefix: number[] = [0];

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.ownerDocument.defaultView) {
      this.seedFirstRenderState(() => {
        this.renderUnmeasuredWindow = false;
        super.requestUpdate();
      });
      this.seedFirstRenderState(this.releaseRowProjection);
      // seedFirstRenderState() is a no-op once this element has updated, so an element that first
      // connected into an ownerless document (which seeds nothing at all) would otherwise carry a
      // stranded deferral into the realm that can actually render it.
      if (this.hasUpdated) this.projectionDeferred = false;
    }
    this.resetOwnerRealmWork();
    const ownerDocument = this.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    const generation = this.ownerRealmGeneration;
    const ResizeObserverCtor = ownerWindow?.ResizeObserver;
    if (ResizeObserverCtor) {
      const rowObserver = new ResizeObserverCtor((entries) => {
        if (
          this.rowResizeObserver !== rowObserver ||
          !this.isCurrentOwnerWork(ownerDocument, generation)
        ) return;
        this.onRowsResized(entries);
      });
      const groupObserver = new ResizeObserverCtor((entries) => {
        if (
          this.groupResizeObserver !== groupObserver ||
          !this.isCurrentOwnerWork(ownerDocument, generation)
        ) return;
        this.onGroupsResized(entries);
      });
      const stickyObserver = new ResizeObserverCtor((entries) => {
        if (
          this.stickyResizeObserver !== stickyObserver ||
          !this.isCurrentOwnerWork(ownerDocument, generation)
        ) return;
        this.onStickyResized(entries);
      });
      this.rowResizeObserver = rowObserver;
      this.groupResizeObserver = groupObserver;
      this.stickyResizeObserver = stickyObserver;
    }
    // firstUpdated() only ever fires once per element instance -- a
    // disconnect/reconnect (e.g. a reparenting drag) needs its own
    // re-attach here, since the container observer/scroll listener were
    // torn down in disconnectedCallback below. syncRowObservers() is called
    // directly here (rather than left for the next Lit render) because a
    // reconnect that doesn't also change some other reactive property never
    // triggers one, which would otherwise leave every already-rendered row
    // permanently unwatched by the freshly created ResizeObserver above.
    if (this.hasUpdated) {
      // First, for the same reason it runs before syncRowObservers() in updated(): a reconnect
      // that changes no reactive property never triggers a Lit render, so without this the rows
      // would be observed and measured while their projected content is still torn down.
      this.syncRowProjection();
      this.attachContainerListeners();
      this.#syncRowObservers();
      this.#syncGroupObservers();
      this.syncStickyOverlay();
    }
  }

  override disconnectedCallback(): void {
    // Deliberately NOT inside resetOwnerRealmWork(): that also runs on connect, where tearing the
    // projection down would destroy and rebuild every row on each reconnect.
    this.teardownRowProjection();
    this.resetOwnerRealmWork();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.teardownRowProjection();
    this.resetOwnerRealmWork();
  }

  private isCurrentOwnerWork(ownerDocument: Document, generation: number): boolean {
    return (
      this.ownerRealmGeneration === generation &&
      this.isConnected &&
      this.ownerDocument === ownerDocument
    );
  }

  private resetOwnerRealmWork(): void {
    this.ownerRealmGeneration += 1;
    this.rowResizeObserver?.disconnect();
    this.rowResizeObserver = undefined;
    this.groupResizeObserver?.disconnect();
    this.groupResizeObserver = undefined;
    this.observedRows.clear();
    this.observedGroups.clear();
    this.deferredRowObservations.clear();
    this.deferredGroupObservations.clear();
    this.inResizeDelivery = false;
    // The frame that would have applied these is about to be cancelled. Dropping them loses
    // nothing: every row and marker is re-observed on reconnect, and a brand-new observation always
    // reports its current size once.
    this.pendingRowMeasurements.clear();
    this.pendingGroupMeasurements.clear();
    this.rowObserveFrame.cancel();
    this.pendingViewportWidth = undefined;
    this.containerResizeObserver?.disconnect();
    this.containerResizeObserver = undefined;
    this.stickyResizeObserver?.disconnect();
    this.stickyResizeObserver = undefined;
    this.observedSticky = undefined;
    this.scrollFrame.cancel();
    this.pendingScrollTop = null;
    this.externalMetricsPending = false;
    this.pendingScrollCorrection = undefined;
    this.detachContainerListeners();
    this.scrollListenerTarget = undefined;
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.attachContainerListeners();
    // A microtask, not a synchronous write: a state change inside firstUpdated() schedules an
    // update after the first one completed. Either way the value lands after hydration.
    queueMicrotask(() => {
      if (this.isConnected) this.noTopLayer = !nativePopoverSupported();
    });
  }

  private contentRefreshPending = false;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) this.contentRefreshPending = true;
    super.requestUpdate(...args);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Re-arm rather than assume. LyraElement drops its deferred seeds when a first update throws
    // -- that update is not a hydration this element can still correct -- and it clears the
    // hydration flag at the same time, so seeding again here runs SYNCHRONOUSLY and this update
    // projects. Guarded on `!hasUpdated` because `seedFirstRenderState()` is a no-op past the
    // first update anyway; on every healthy path the seed above already released the flag, so this
    // is inert.
    // `ownerDocument` is optional-chained because this runs under SSR too: @lit-labs/ssr's element
    // renderer calls `willUpdate()` directly and never calls the element's own
    // `connectedCallback()`, so the identical guard there never runs and this is the first read.
    // A server-rendered element has no owner document at all, and a bare `.defaultView` throws.
    if (
      this.projectionDeferred &&
      !this.hasUpdated &&
      this.ownerDocument?.defaultView
    )
      this.seedFirstRenderState(this.releaseRowProjection);
    this.isFirstUpdate = !this.hasUpdated;
    if (this.hasUpdated) this.noTopLayer = !nativePopoverSupported();
    const contentRefresh = this.contentRefreshPending;
    this.contentRefreshPending = false;
    if (contentRefresh) this.activeIndexFor = undefined;
    // A re-commit of element-wise identical rows still re-renders them, but moves no row.
    const sequence = contentRefresh ||
      (changed.has('items') && !sameSequence(changed.get('items'), this.items)) ||
      (changed.has('source') && !sameSequence(changed.get('source'), this.source));
    if (
      sequence ||
      changed.has('keyFunction') ||
      changed.has('rowHeight') ||
      changed.has('groups') ||
      changed.has('activeItemId') ||
      changed.has('scrollElement')
    ) {
      this.pendingScrollCorrection = undefined;
      this.smoothScrollWait.cancel();
    } else if (this.pendingScrollCorrection) this.pendingScrollCorrection.source = this.effectiveSource;
    this.appendIdentityStart = -1;
    const previous = changed.has('source') ? changed.get('source') : changed.get('items');
    const current = this.effectiveSource;
    if (sequence && isRuntimeArray(previous) && isRuntimeArray(current) &&
        previous.length < current.length && previous.length === this.rowIdentities.length &&
        !changed.has('keyFunction') && !changed.has('groups') && !changed.has('rowHeight') &&
        samePrefix(previous, current, previous.length)) {
      this.appendIdentityStart = previous.length;
    }
    if (sequence || changed.has('keyFunction')) this.identitiesDirty = true;
    if (
      sequence ||
      changed.has('rowHeight') ||
      changed.has('keyFunction') ||
      changed.has('groups')
    ) {
      this.offsetsDirty = true;
      this.offsetDirtyStart = Math.min(this.offsetDirtyStart, this.appendIdentityStart >= 0 ? this.appendIdentityStart : 0);
    }
    if (sequence) {
      this.compositionScrollTarget = undefined;
      this.itemsChangedPendingPrune = true;
    }
    if (
      changed.has('keyFunction') ||
      (isIndexedSource(this.effectiveSource) && sequence)
    ) {
      // Measurements belong to the current row identities. A new key function can reuse an old
      // key for a different row, so retaining the cache would apply the old row's height to it.
      // An observation still waiting for its frame flush carries the same stale identity, so it
      // goes with them rather than landing after the cache it belongs to was dropped.
      this.measuredHeights.clear();
      this.measuredIndices.clear();
      this.pendingRowMeasurements.clear();
      this.indexedMeasurementIndexDirty = true;
      // A new callback/source may keep both a row's identity and its DOM box unchanged. Restart
      // observations with the cache: ResizeObserver will not redeliver an unchanged box otherwise.
      // syncRowObservers() re-observes only the rendered window, deferring inside a resize delivery.
      for (const row of this.observedRows.values())
        this.rowResizeObserver?.unobserve(row);
      this.observedRows.clear();
      this.deferredRowObservations.clear();
    }
    if (changed.has('groups')) {
      this.measuredGroupHeights.clear();
      this.pendingGroupMeasurements.clear();
      // A changed label or key need not resize a surviving marker. Re-arm its observation so the
      // cleared height cache converges even when the marker retains both its index and DOM box.
      for (const marker of this.observedGroups.values())
        this.groupResizeObserver?.unobserve(marker);
      this.observedGroups.clear();
      this.deferredGroupObservations.clear();
    }
    if (sequence || changed.has('groups')) {
      this.recomputeGroups();
    }
    const previousColumns = this.gridColumns;
    this.gridGap = Math.max(0, finiteNumber(this.cellGap, 0));
    const requestedColumns = this.columns === 'auto'
      ? finiteAdd(this.viewportWidth, this.gridGap) / finiteAdd(Math.max(1, finiteNumber(this.minCellWidth, 160)), this.gridGap)
      : this.columns;
    const columns = finiteInteger(requestedColumns, 1, 1, MAX_COLUMNS);
    this.gridColumns = (columns > 1 || this.columns === 'auto') &&
      this.itemRole !== 'row' && !this.normalizedGroups.length ? columns : 0;
    this.gridInlineGap = this.gridColumns > 1
      ? Math.min(this.gridGap, this.viewportWidth / (this.gridColumns - 1)) : 0;
    if (Boolean(previousColumns) !== Boolean(this.gridColumns)) {
      this.offsetsDirty = true;
      this.offsetDirtyStart = 0;
    }
    if (changed.has('rowHeight') || previousColumns !== this.gridColumns ||
        (this.gridColumns && (changed.has('viewportWidth') || changed.has('cellAspectRatio') || changed.has('cellGap')))) {
      this.pendingScrollCorrection = undefined;
      const ratio = finiteNumber(this.cellAspectRatio, 1);
      this.fixedRowHeight = this.parseRowHeight(this.rowHeight);
      if (this.fixedRowHeight === null && this.gridColumns > 0) {
        const cellWidth = this.viewportWidth > 0
          ? Math.max(0, this.viewportWidth - (this.gridColumns - 1) * this.gridInlineGap) / this.gridColumns
          : DEFAULT_ROW_ESTIMATE_PX;
        const height = ratio > 0 ? cellWidth / ratio : cellWidth;
        this.fixedRowHeight = Math.max(1, finiteNumber(height, DEFAULT_ROW_ESTIMATE_PX));
      }
      if (this.fixedRowHeight != null) {
        this.measuredHeights.clear();
        this.measuredIndices.clear();
        this.pendingRowMeasurements.clear();
        this.indexedMeasurementIndexDirty = true;
      }
    }
    if (this.offsetsDirty) {
      this.recomputeOffsets();
      this.offsetsDirty = false;
      this.offsetDirtyStart = Infinity;
    }
    if (changed.has('activeItemId') && !this.isFirstUpdate && this.composition.profile) {
      const index = this.activeIndex;
      if (index >= 0) this.compositionScrollTarget = index;
    }
    if (changed.has('renderStickyGroup') || changed.has('scrollElement')) this.resolveStickyOffset();
    // Always cheap: just arithmetic over the already-current offsets +
    // scroll/viewport state, so this runs on a pure scroll-driven update too.
    this.computeRange();
    this.limitCompositionWindow();
  }

  protected override update(changed: PropertyValues): void {
    // The shadow render commits here; bracketing with try/finally ensures a throwing renderItem()
    // never leaves `committingRows` stuck on. A first update has no rows yet (and under SSR no focus).
    const bracket = this.hasUpdated;
    if (bracket) this.beginRowCommit();
    try {
      super.update(changed);
    } finally {
      if (bracket) this.endRowCommit();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Ordering is load-bearing twice over. The row wrappers must be populated before the first
    // ResizeObserver.observe() below, or the first measurement is a spurious zero; and before
    // maybeCorrectPendingScroll() -> performScrollTo() -> readScrollMetrics() forces layout, which
    // would otherwise read a list of zero-height rows.
    this.syncRowProjection();
    this.#syncRowObservers();
    this.#syncGroupObservers();
    this.syncStickyOverlay();
    // Re-point every listener at the element that is now scrolling. attachContainerListeners()
    // detaches from the stored previous target first, so the element this component is leaving
    // never keeps a listener -- the leak an externally-supplied scroller otherwise invites.
    if (changed.has('scrollElement') && !this.isFirstUpdate)
      this.attachContainerListeners();
    if (changed.has('activeItemId') && !this.isFirstUpdate)
      this.scrollActiveIntoView();
    const ownerDocument = this.ownerDocument;
    const ownerGeneration = this.ownerRealmGeneration;
    this.emitRangeChangeIfNeeded();
    if (!this.isCurrentOwnerWork(ownerDocument, ownerGeneration)) return;
    this.maybeFireLoadMore();
    if (!this.isCurrentOwnerWork(ownerDocument, ownerGeneration)) return;
    this.maybeCorrectPendingScroll();
  }

  private parseRowHeight(value: LyraVirtualListRowHeight): number | null {
    const normalized = normalizeRowHeight(value);
    return normalized === 'auto' ? null : normalized;
  }

  private resolvedSourceInput: unknown = EMPTY_ITEMS;
  private resolvedSource: LyraVirtualListSource<T> = EMPTY_ITEMS;

  /** `source ?? items`, resolved once per input identity into a collection every path can read
   *  without throwing -- see `resolveVirtualListSource()`. */
  private get effectiveSource(): LyraVirtualListSource<T> {
    const input: unknown = this.source ?? this.items;
    if (input !== this.resolvedSourceInput) {
      this.resolvedSourceInput = input;
      this.resolvedSource = resolveVirtualListSource(input) as LyraVirtualListSource<T>;
    }
    return this.resolvedSource;
  }

  private get itemCount(): number {
    const source = this.effectiveSource;
    return isIndexedSource(source)
      ? finiteCount(source.count)
      : source.length;
  }

  private itemAt(index: number): T {
    const source = this.effectiveSource;
    return isIndexedSource(source) ? source.itemAt(index) : source[index]!;
  }

  private keyOf(item: T, index: number): VirtualListKey {
    const source = this.effectiveSource;
    const key = this.keyFunction
      ? this.keyFunction(item, index)
      : isIndexedSource(source)
        ? source.keyAt?.(index) ?? index
        : index;
    return typeof key === 'string' || typeof key === 'number' ? key : index;
  }

  private rowIdentity(key: VirtualListKey, occurrence: number): string {
    const token = domKeyToken(key);
    return `${token.length}:${token}:${occurrence}`;
  }

  private identityAt(index: number, item?: T): string {
    // Indexed geometry needs only the key. Fetch a record only when a caller key function
    // actually consumes it; otherwise keyOf ignores the omitted item and avoids demanding remote pages.
    if (arguments.length < 2 && this.keyFunction) item = this.itemAt(index);
    if (!isIndexedSource(this.effectiveSource)) {
      return this.rowIdentities[index] ?? this.rowIdentity(this.keyOf(item as T, index), index);
    }
    // A source-provided key is expected to be stable and unique. Keeping the index in the internal
    // token still makes accidental duplicate keys distinct without scanning or allocating the
    // preceding collection merely to derive an occurrence count.
    return this.rowIdentity(this.keyOf(item as T, index), index);
  }

  private groupHeightAt(index: number): number {
    const group = this.normalizedGroupByIndex.get(index);
    if (!group || group.label === '') return 0;
    return this.measuredGroupHeights.get(index) ?? DEFAULT_GROUP_ESTIMATE_PX;
  }

  private rowHeightAt(index: number): number {
    if (this.fixedRowHeight != null) return this.fixedRowHeight;
    return this.measuredHeights.get(this.identityAt(index)) ?? DEFAULT_ROW_ESTIMATE_PX;
  }

  /** Marker height before and at `index`, from the sparse normalized group metadata. */
  private groupContributionThrough(index: number): number {
    return this.groupHeightPrefix[this.groupCountThrough(index)] ?? 0;
  }

  /** How many normalized groups start at or before `index` (the groups are sorted by `startIndex`). */
  private groupCountThrough(index: number): number {
    let low = 0;
    let high = this.normalizedGroups.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.normalizedGroups[middle]!.startIndex <= index) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  private recomputeGroupHeightPrefix(): void {
    const prefix = new Array<number>(this.normalizedGroups.length + 1);
    prefix[0] = 0;
    for (let index = 0; index < this.normalizedGroups.length; index++) {
      const group = this.normalizedGroups[index]!;
      const height = group.label === ''
        ? 0
        : this.measuredGroupHeights.get(group.startIndex) ?? DEFAULT_GROUP_ESTIMATE_PX;
      prefix[index + 1] = finiteAdd(prefix[index]!, height);
    }
    this.groupHeightPrefix = prefix;
  }

  private indexedOffsetForIndex(index: number): number {
    const baseHeight = this.fixedRowHeight ?? DEFAULT_ROW_ESTIMATE_PX;
    let offset =
      index > Number.MAX_VALUE / baseHeight
        ? Number.MAX_VALUE
        : index * baseHeight;
    if (this.fixedRowHeight == null) {
      this.rebuildIndexedMeasurementIndex();
      let low = 0;
      let high = this.indexedMeasurementIndices.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (this.indexedMeasurementIndices[middle]! < index) low = middle + 1;
        else high = middle;
      }
      offset = finiteAdd(offset, this.indexedMeasurementDeltaPrefix[low] ?? 0);
    }
    return Math.max(0, finiteAdd(offset, this.groupContributionThrough(index)));
  }

  private rebuildIndexedMeasurementIndex(): void {
    if (!this.indexedMeasurementIndexDirty) return;
    const retained: Array<{ index: number; delta: number }> = [];
    for (const [identity, index] of this.measuredIndices) {
      const height = this.measuredHeights.get(identity);
      if (height !== undefined) {
        retained.push({ index, delta: height - DEFAULT_ROW_ESTIMATE_PX });
      }
    }
    retained.sort((a, b) => a.index - b.index);
    const indices = new Array<number>(retained.length);
    const prefix = new Array<number>(retained.length + 1);
    prefix[0] = 0;
    for (let position = 0; position < retained.length; position++) {
      const measurement = retained[position]!;
      indices[position] = measurement.index;
      prefix[position + 1] = finiteAdd(prefix[position]!, measurement.delta);
    }
    this.indexedMeasurementIndices = indices;
    this.indexedMeasurementDeltaPrefix = prefix;
    this.indexedMeasurementIndexDirty = false;
  }

  private pruneIndexedMeasurements(): boolean {
    if (
      !isIndexedSource(this.effectiveSource) ||
      this.fixedRowHeight != null ||
      this.renderEnd < this.renderStart
    ) return false;
    const renderedCount = this.renderEnd - this.renderStart + 1;
    const retentionRows = Math.max(
      renderedCount,
      normalizeOverscan(this.overscan) * 4
    );
    const firstRetained = Math.max(0, this.renderStart - retentionRows);
    const lastRetained = Math.min(
      this.itemCount - 1,
      this.renderEnd + retentionRows
    );
    let removedDeltaBeforeWindow = 0;
    let pruned = false;
    for (const [identity, measuredIndex] of this.measuredIndices) {
      if (measuredIndex < firstRetained || measuredIndex > lastRetained) {
        const height = this.measuredHeights.get(identity);
        if (height !== undefined && measuredIndex < firstRetained) {
          removedDeltaBeforeWindow = finiteAdd(
            removedDeltaBeforeWindow,
            height - DEFAULT_ROW_ESTIMATE_PX
          );
        }
        this.measuredIndices.delete(identity);
        this.measuredHeights.delete(identity);
        pruned = true;
      }
    }
    if (pruned) {
      this.indexedMeasurementIndexDirty = true;
      // Removing measurements above the retained window changes every following row's estimated
      // offset. Shift the scroll coordinate by the same delta so the first visible row remains
      // anchored; without this, a far scrollToIndex() jump can immediately reinterpret its target
      // as a different window when the old measurements are discarded.
      if (removedDeltaBeforeWindow !== 0 && !this.smoothScrollWait.pending) {
        // Anchoring is a *shift*, so it reads and writes the unclamped position: starting from the
        // clamped zero while an external scroller still sits above the list would turn the shift
        // into a jump down to the list's top. Only the windowing state keeps the clamped value.
        const oldScrollTop =
          this.readScrollMetrics()?.rawScrollTop ?? this.containerScrollTop;
        const nextScrollTop = oldScrollTop - removedDeltaBeforeWindow;
        this.applyScrollPosition(nextScrollTop);
        this.containerScrollTop = Math.max(0, nextScrollTop);
        this.noteRawScrollTop(nextScrollTop);
        this.pendingScrollTop = null;
      }
    }
    return pruned;
  }

  private offsetAt(index: number): number {
    if (this.gridColumns) {
      if (index === this.itemCount) {
        return index > 0 ? this.rowBottomAt(index - 1) : 0;
      }
      return Math.min(Number.MAX_VALUE, Math.floor(index / this.gridColumns) * this.gridRowStride);
    }
    return isIndexedSource(this.effectiveSource)
      ? this.indexedOffsetForIndex(index)
      : this.arrayOffsetAt(index);
  }

  private arrayOffsetAt(index: number): number {
    if (index >= this.offsetIndex.length) return this.offsetIndex.total;
    return this.offsetIndex.offsetOf(index) + this.groupHeightAt(index);
  }

  private rowSlotHeightAt(index: number): number {
    return finiteAdd(this.groupHeightAt(index), this.rowHeightAt(index));
  }

  private recomputeOffsets(): void {
    const n = this.itemCount;
    if (this.groupPrefixDirty) {
      this.recomputeGroupHeightPrefix();
      this.groupPrefixDirty = false;
    }
    if (isIndexedSource(this.effectiveSource)) {
      // Count-backed sources intentionally stay sparse. Offset queries use count arithmetic plus
      // only the rows actually measured by ResizeObserver; no count-sized items/keys/offsets array
      // is synthesized here.
      this.offsetIndex.reset([]);
      this.dirtyHeightIndices.clear();
      this.rowIdentities = [];
      this.rowKeys = [];
      this.identityIndices.clear();
      this.keyIndices.clear();
      this.keyOccurrences.clear();
      this.itemsChangedPendingPrune = false;
      return;
    }
    const append = this.appendIdentityStart >= 0;
    const start = this.identitiesDirty && !append ? 0 : Math.min(n, this.offsetDirtyStart);
    const heights = new Array<number>(Math.max(0, n - start));
    // Only build the live-keys set (and only when in row-height="auto" mode,
    // where measuredHeights is actually populated) when items itself changed
    // -- a measurement-only or rowHeight/keyFunction-only recompute has no
    // stale entries to prune, so skipping this keeps those cases as cheap as
    // before.
    const pruneStale =
      this.itemsChangedPendingPrune && !append && this.fixedRowHeight == null;
    const liveKeys = pruneStale ? new Set<string>() : null;
    const occurrences = append ? this.keyOccurrences : new Map<string, number>();
    if (this.identitiesDirty && !append) {
      this.identityIndices.clear();
      this.keyIndices.clear();
      this.rowKeys = [];
    }
    const reuse = !this.identitiesDirty && this.rowIdentities.length === n;
    const identities = reuse || append ? this.rowIdentities : new Array<string>(n);
    // Without groups a row's slot is its own height, so the common case skips the marker lookup.
    const grouped = this.normalizedGroupByIndex.size > 0;
    for (let i = start; i < n; i++) {
      if (!reuse) {
        const key = this.keyOf(this.itemAt(i), i);
        const token = domKeyToken(key);
        const occurrence = occurrences.get(token) ?? 0;
        occurrences.set(token, occurrence + 1);
        identities[i] = this.rowIdentity(key, occurrence);
        this.rowKeys[i] = key;
        this.identityIndices.set(identities[i]!, i);
        if (!this.keyIndices.has(token)) this.keyIndices.set(token, i);
      }
      const identity = identities[i]!;
      let h: number;
      if (this.fixedRowHeight != null) {
        h = this.fixedRowHeight;
      } else {
        liveKeys?.add(identity);
        h = this.measuredHeights.get(identity) ?? DEFAULT_ROW_ESTIMATE_PX;
      }
      heights[i - start] = grouped ? finiteAdd(this.groupHeightAt(i), h) : h;
    }
    if (start === 0) this.offsetIndex.reset(heights, undefined, true);
    else this.offsetIndex.append(heights);
    this.rowIdentities = identities;
    for (const index of this.dirtyHeightIndices) {
      if (index < n) this.offsetIndex.set(index, this.rowSlotHeightAt(index));
    }
    this.dirtyHeightIndices.clear();
    if (!reuse) this.keyOccurrences = occurrences;
    this.identitiesDirty = false;
    this.itemsChangedPendingPrune = false;
    if (liveKeys) {
      for (const key of this.measuredHeights.keys()) {
        if (!liveKeys.has(key)) {
          this.measuredHeights.delete(key);
          this.measuredIndices.delete(key);
          this.indexedMeasurementIndexDirty = true;
        }
      }
      // `measuredIndices` only ever holds keys that `measuredHeights` also holds (every write and
      // delete pairs them), so the sweep above retires both stores.
    }
  }

  private groupTopAt(index: number): number {
    return isIndexedSource(this.effectiveSource)
      ? Math.max(0, this.indexedOffsetForIndex(index) - this.groupHeightAt(index))
      : this.offsetIndex.offsetOf(index);
  }

  private rowBottomAt(index: number): number {
    if (this.gridColumns) return finiteAdd(this.offsetAt(index), this.fixedRowHeight!);
    return isIndexedSource(this.effectiveSource)
      ? finiteAdd(this.indexedOffsetForIndex(index), this.rowHeightAt(index))
      : this.offsetIndex.offsetOf(index + 1);
  }

  private get gridRowStride(): number {
    return finiteAdd(this.fixedRowHeight!, this.gridGap);
  }

  private gridRowAt(offset: number): number {
    const height = this.gridRowStride;
    const row = Math.floor(offset / height);
    // Division can round across a boundary returned by offsetForIndex() when height is
    // fractional. Compare against the same products used to position the rows.
    if ((row + 1) * height <= offset) return row + 1;
    if (row * height > offset) return row - 1;
    return row;
  }

  private entryTopAt(index: number): number {
    return this.groupTopAt(index);
  }

  /** First item index whose bottom edge is at/after `offset`. */
  private findIndexAtOrAfter(offset: number): number {
    if (this.gridColumns) {
      const lastRow = Math.floor((this.itemCount - 1) / this.gridColumns);
      const row = this.gridRowAt(offset);
      const inGap = this.gridGap > 0 && offset >= row * this.gridRowStride + this.fixedRowHeight!;
      return Math.max(0, Math.min(lastRow, inGap ? row + 1 : row)) * this.gridColumns;
    }
    if (!isIndexedSource(this.effectiveSource)) {
      return offset < 0 ? 0 : this.offsetIndex.indexAt(offset);
    }
    let lo = 0;
    let hi = this.itemCount - 1;
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo) / 2);
      if (this.rowBottomAt(mid) <= offset) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Last item index whose entry top is strictly before `offset`. */
  private findIndexAtOrBefore(offset: number): number {
    if (this.gridColumns) {
      const row = this.gridRowAt(offset);
      const rowLimit = offset > row * this.gridRowStride ? row + 1 : row;
      return Math.max(0, Math.min(this.itemCount, rowLimit * this.gridColumns) - 1);
    }
    if (!isIndexedSource(this.effectiveSource)) return this.offsetIndex.indexBefore(offset);
    let lo = 0;
    let hi = this.itemCount - 1;
    while (lo < hi) {
      const mid = lo + Math.ceil((hi - lo) / 2);
      if (this.entryTopAt(mid) < offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /**
   * Row `index`'s logical pixel top in this list's own scroll-coordinate space.
   * Above 8,000,000 pixels, native scrollbar travel and row transforms use a scaled extent;
   * this method and scroll events keep logical pixels. `index` is clamped to `0…count`, so
   * `offsetForIndex(count)` is the logical total content height and an
   * empty list always answers `0`.
   *
   * In `row-height="auto"` mode an unmeasured row contributes a fixed estimate. A real group marker
   * likewise contributes a bounded estimate until its own `ResizeObserver` measurement arrives.
   * Values converge as those measurements land; fixed numeric `row-height` makes row sizes exact
   * immediately, while any group-marker sizes still converge independently. This reflects the most
   * recent render, so `await el.updateComplete` after assigning `items` or `source` before querying.
   */
  offsetForIndex(index: number): number {
    const clamped = Math.min(
      this.itemCount,
      Math.max(0, Math.trunc(index) || 0)
    );
    return this.offsetAt(clamped);
  }

  /**
   * The index of the row whose box contains `px`, expressed in the same scroll-coordinate space
   * `offsetForIndex()` returns. In single-column mode `indexAtOffset(offsetForIndex(i))` returns `i`, and
   * `indexAtOffset(scrollContainer.scrollTop)` is the row at the top of the viewport. Clamped: a
   * negative offset resolves to `0` and an offset past the end of the content to the last row.
   * Gallery offsets resolve to the first item in the visual row. A gutter resolves to the following row.
   * Returns `-1` when the effective source is empty. Same `row-height="auto"` estimate caveat as
   * `offsetForIndex()`.
   */
  indexAtOffset(px: number): number {
    const n = this.itemCount;
    if (n === 0) return -1;
    if (!Number.isFinite(px)) {
      const columns = this.gridColumns || 1;
      return px > 0 ? n - 1 - (n - 1) % columns : 0;
    }
    return Math.min(n - 1, Math.max(0, this.findIndexAtOrAfter(px)));
  }

  private computeRange(): void {
    const n = this.itemCount;
    if (n === 0) {
      this.visibleStart = 0;
      this.visibleEnd = -1;
      this.renderStart = 0;
      this.renderEnd = -1;
      return;
    }
    if (this.viewportHeight <= 0) {
      if (!this.renderUnmeasuredWindow) {
        this.visibleStart = 0;
        this.visibleEnd = -1;
        this.renderStart = 0;
        this.renderEnd = -1;
        return;
      }
      // Before the browser can measure the viewport (including SSR), serialize one deterministic
      // overscanned window instead of a false empty list. This keeps content reachable with no JS
      // while preserving the library's bounded-DOM guarantee for arbitrarily large collections.
      this.visibleStart = 0;
      const columns = this.gridColumns || 1;
      this.visibleEnd = Math.min(n - 1, columns - 1);
      this.renderStart = 0;
      this.renderEnd = Math.min(n - 1, (1 + normalizeOverscan(this.overscan)) * columns - 1);
      return;
    }
    const viewTop = this.containerScrollTop;
    const viewBottom = viewTop + this.viewportHeight;
    this.visibleStart = this.findIndexAtOrAfter(viewTop);
    this.visibleEnd = this.findIndexAtOrBefore(viewBottom);
    // Property assignments bypass Lit's attribute converter, so normalize at
    // the arithmetic boundary too. This preserves virtualization even when
    // JavaScript writes Infinity, NaN, a negative, or an excessive number.
    const overscan = normalizeOverscan(this.overscan) * (this.gridColumns || 1);
    this.renderStart = Math.max(0, this.visibleStart - overscan);
    this.renderEnd = Math.min(n - 1, this.visibleEnd + overscan);
    if (this.pruneIndexedMeasurements()) this.computeRange();
  }

  /** Keep the existing logical geometry, bounding only its mounted window and focus reserve. */
  private limitCompositionWindow(): void {
    const profile = this.composition.profile;
    if (!profile || this.renderEnd < this.renderStart) return;
    const start = this.renderStart;
    const end = this.renderEnd;
    const focused = this.focusedRowOutsideWindow(true);
    const requested = this.compositionScrollTarget;
    const anchor = requested !== undefined && requested >= start && requested <= end
      ? requested : Math.max(start, this.visibleStart);
    const range = (budget: number): void => {
      this.renderStart = Math.max(start, Math.min(anchor - Math.min(normalizeOverscan(this.overscan), budget - 1), end - budget + 1));
      this.renderEnd = Math.min(end, this.renderStart + budget - 1);
    };
    range(profile.maxRows);
    if (focused >= 0 && (focused < this.renderStart || focused > this.renderEnd))
      range(profile.maxRows - 1);
  }

  private setCompositionScrollTarget(index: number): void {
    if (!this.composition.profile || this.compositionScrollTarget === index) return;
    const previous = this.compositionScrollTarget;
    this.compositionScrollTarget = index;
    this.requestUpdate('compositionScrollTarget', previous);
  }

  private attachContainerListeners(): void {
    const base = this.scrollContainer;
    const ownerDocument = this.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    if (!base || !this.isConnected || !ownerWindow) return;
    this.containerResizeObserver?.disconnect();
    this.containerResizeObserver = undefined;
    this.detachContainerListeners();
    const external = this.externalScroller;
    if (external && ownerWindow.MutationObserver) {
      const observer = new ownerWindow.MutationObserver(this.invalidateExternalGeometry);
      for (let ancestor: Element | null = this; ancestor; ancestor = composedParentElement(ancestor)) {
        observer.observe(ancestor, { attributes: true, attributeFilter: ['style', 'class'] });
      }
      this.externalStyleObserver = observer;
    }
    // One binding site for both modes: whichever element is actually scrolling gets every
    // listener, and the stored reference is what the detach path later removes them from.
    const scrollTarget: EventTarget = external ?? base;
    const generation = this.ownerRealmGeneration;
    const ResizeObserverCtor = ownerWindow.ResizeObserver;
    if (ResizeObserverCtor) {
      const observer = new ResizeObserverCtor((entries) => {
        if (
          this.containerResizeObserver !== observer ||
          this.scrollListenerTarget !== scrollTarget ||
          !this.isCurrentOwnerWork(ownerDocument, generation)
        ) return;
        this.beginResizeDelivery();
        const baseEntry = entries.find(entry => entry.target === base);
        if (baseEntry) this.pendingViewportWidth = baseEntry.contentRect.width;
        if (external) {
          this.externalGeometry = undefined;
          // Either box resizing changes the same answer -- the scroller's is the visible band, and
          // this element's is the list's own extent within it -- so both route to one rect read.
          this.syncExternalScrollMetrics();
          return;
        }
        // The same metric every other path reads (`readPhysicalScrollMetrics()`): the scrollport's
        // client height -- the delivered content box plus padding, excluding borders and a
        // horizontal scrollbar. Its border box would alternate with that value and over-report
        // the visible band.
        if (!baseEntry) return;
        const height = finiteAdd(baseEntry.contentRect.height, this.paddingSum(base, 'block'));
        if (this.viewportHeight !== height) this.viewportHeight = height;
      });
      this.containerResizeObserver = observer;
      observer.observe(base);
      if (external && !isWindowScroller(external)) observer.observe(external);
    }
    scrollTarget.addEventListener('scroll', this.onScroll, { passive: true });
    scrollTarget.addEventListener('wheel', this.onUserScrollIntent, { passive: true });
    scrollTarget.addEventListener('pointerdown', this.onUserScrollIntent, { passive: true });
    scrollTarget.addEventListener('touchstart', this.onUserScrollIntent, { passive: true });
    scrollTarget.addEventListener('keydown', this.onUserScrollIntent);
    this.scrollListenerTarget = scrollTarget;
    if (external && isWindowScroller(external)) {
      // A Window has no box for a ResizeObserver to watch; `resize` is its equivalent notification.
      external.addEventListener('resize', this.onExternalViewportResize, {
        passive: true,
      });
      this.viewportResizeTarget = external;
    }
    // Queue a one-time read as a fast path for browsers that delay the first
    // ResizeObserver callback. It runs after firstUpdated() returns, so these
    // reactive writes do not schedule an update from inside Lit's lifecycle
    // callback; the observer remains responsible for later measurements.
    ownerWindow.queueMicrotask(() => {
      if (
        this.scrollListenerTarget !== scrollTarget ||
        this.scrollContainer !== base ||
        !this.isCurrentOwnerWork(ownerDocument, generation)
      ) return;
      // The content box, matching the ResizeObserver's contentRect width: gallery cells lay out
      // inside the scrollport's padding, which clientWidth would include.
      this.viewportWidth = this.contentInlineSize(base);
      const metrics = this.readScrollMetrics();
      if (!metrics) return;
      if (this.viewportHeight !== metrics.viewportHeight)
        this.viewportHeight = metrics.viewportHeight;
      if (this.containerScrollTop !== metrics.scrollTop)
        this.containerScrollTop = metrics.scrollTop;
      this.resolveStickyOffset();
      this.noteRawScrollTop(metrics.rawScrollTop);
    });
  }

  private detachContainerListeners(): void {
    this.smoothScrollWait.cancel();
    this.scrollRoundingAnchor = undefined;
    this.externalStyleObserver?.disconnect();
    this.externalStyleObserver = undefined;
    this.externalGeometry = undefined;
    const viewportTarget = this.viewportResizeTarget;
    if (viewportTarget) {
      viewportTarget.removeEventListener(
        'resize',
        this.onExternalViewportResize
      );
      this.viewportResizeTarget = undefined;
    }
    const target = this.scrollListenerTarget;
    if (!target) return;
    target.removeEventListener('scroll', this.onScroll);
    target.removeEventListener('wheel', this.onUserScrollIntent);
    target.removeEventListener('pointerdown', this.onUserScrollIntent);
    target.removeEventListener('touchstart', this.onUserScrollIntent);
    target.removeEventListener('keydown', this.onUserScrollIntent);
  }

  private onExternalViewportResize = (): void => {
    this.externalGeometry = undefined;
    this.syncExternalScrollMetrics();
  };

  private onUserScrollIntent = (event: Event): void => {
    if (event.type === 'keydown' && !SCROLL_KEYS.has((event as KeyboardEvent).key)) return;
    this.waitForSmoothScroll();
    this.pendingScrollCorrection = undefined;
    this.compositionScrollTarget = undefined;
    this.scrollRoundingAnchor = undefined;
  };

  private onScroll = (e: Event): void => {
    if (this.smoothScrollWait.pending) this.waitForSmoothScroll();
    if (this.externalScroller) {
      // Deferred to the coalescing frame below: an external position is a rect delta, and taking
      // one per native `scroll` event would force a layout per event instead of per frame.
      this.pendingScrollTop = null;
      this.externalMetricsPending = true;
    } else {
      this.pendingScrollTop = this.logicalScroll((e.currentTarget as HTMLElement).scrollTop);
    }
    if (this.scrollFrame.pending) return;
    // Coalesce to one recompute per animation frame -- native `scroll`
    // events can fire far faster than that under a fast trackpad/touch
    // fling, and each recompute is a full Lit update. `lr-virtual-scroll` is emitted
    // from this same tick rather than a second rAF of its own, so a consumer
    // driving scroll-linked layout gets exactly one notification per frame,
    // already in sync with the range recompute.
    this.scrollFrame.schedule(() => {
      // One geometry read per frame: the external branch's read is also the current position.
      let current: ReturnType<LyraVirtualList['readScrollMetrics']> | undefined;
      if (this.externalMetricsPending) {
        this.externalMetricsPending = false;
        current = this.readScrollMetrics();
        if (current) {
          this.pendingScrollTop = current.scrollTop;
          if (this.viewportHeight !== current.viewportHeight)
            this.viewportHeight = current.viewportHeight;
        }
      }
      if (this.pendingScrollTop !== null) {
        // A programmatic jump can supersede the scroll event before its coalescing frame runs.
        if (current === undefined) current = this.readScrollMetrics();
        const scrollTop = current?.scrollTop ?? this.pendingScrollTop;
        this.noteRawScrollTop(current?.rawScrollTop ?? scrollTop);
        this.pendingScrollTop = null;
        const moved = this.containerScrollTop !== scrollTop;
        this.containerScrollTop = scrollTop;
        if (moved) {
          this.emit('lr-virtual-scroll', {
            scrollTop,
            viewportHeight: this.viewportHeight,
          });
        }
      }
    });
  };

  private onRowsResized = (entries: ResizeObserverEntry[]): void => {
    this.beginResizeDelivery();
    if (this.fixedRowHeight != null) return;
    for (const entry of entries) {
      const row = entry.target as HTMLElement;
      const key = this.observedRowKeys.get(row);
      const index = this.observedRowIndices.get(row);
      if (key === undefined || index === undefined) continue;
      const height =
        entry.borderBoxSize?.[0]?.blockSize ??
        entry.target.getBoundingClientRect().height;
      this.pendingRowMeasurements.set(key, { index, height });
    }
    // Reading is always safe inside the delivery; folding the result into the offsets is what
    // resizes an observed box, so that waits for the frame flush whenever it would. See
    // `beginResizeDelivery()`.
    if (!this.inResizeDelivery) this.applyPendingRowMeasurements();
  };

  /** Folds every stashed row observation into `measuredHeights`, anchoring and re-rendering once
   *  for the batch. Byte-for-byte the work `onRowsResized()` used to do inline. */
  private applyPendingRowMeasurements(): void {
    if (this.pendingRowMeasurements.size === 0) return;
    const observations = [...this.pendingRowMeasurements];
    this.pendingRowMeasurements.clear();
    if (this.fixedRowHeight != null) return;
    const base = this.scrollContainer;
    // Unclamped: both the "is this row above the viewport top?" test below and the shift it feeds
    // are expressed against the real position, which is negative while an external scroller has
    // not reached the list yet -- and then nothing is above the viewport top at all.
    const oldScrollTop =
      this.readScrollMetrics()?.rawScrollTop ?? this.containerScrollTop;
    let scrollAdjustment = 0;
    let changed = false;
    const indexed = isIndexedSource(this.effectiveSource);
    const measuredByIndex = indexed ? new Map<number, string>() : undefined;
    if (measuredByIndex) {
      // Retained measurements are window-bounded; build ownership once for the whole batch.
      for (const [identity, index] of this.measuredIndices) measuredByIndex.set(index, identity);
    }
    for (const [key, observation] of observations) {
      // Array rows can move or disappear between delivery and the frame flush. Resolve their
      // current position by identity before reading geometry or invalidating the offset suffix.
      const index = indexed ? observation.index : this.identityIndices.get(key);
      if (index === undefined) continue;
      const { height } = observation;
      // A ranged source can replace a loading identity with its resolved row key. An observer
      // delivery from the discarded wrapper must not reclaim that logical position.
      if (indexed && (index < 0 || index >= this.itemCount || this.identityAt(index) !== key)) continue;
      const previousKey = measuredByIndex?.get(index) ?? key;
      const prev = this.measuredHeights.get(previousKey);
      const replaced = previousKey !== key;
      // Even an equal-height replacement must retire the old identity: each index contributes
      // exactly one height delta to the sparse prefix.
      if (replaced || prev === undefined || Math.abs(prev - height) > 0.5) {
        const oldHeight = prev ?? DEFAULT_ROW_ESTIMATE_PX;
        const oldBottom = indexed ? finiteAdd(this.offsetAt(index), oldHeight) : this.rowBottomAt(index);
        this.dirtyHeightIndices.add(index);
        if (replaced) {
          this.measuredHeights.delete(previousKey);
          this.measuredIndices.delete(previousKey);
        }
        this.measuredHeights.set(key, height);
        this.measuredIndices.set(key, index);
        measuredByIndex?.set(index, key);
        // Preserve the visible anchor using the displaced measurement, not a fresh estimate.
        if (oldBottom <= oldScrollTop)
          scrollAdjustment += height - oldHeight;
        changed = true;
      }
    }
    if (changed) {
      this.indexedMeasurementIndexDirty = true;
      this.#commitHeightMeasurements(base, oldScrollTop, scrollAdjustment);
    }
  }

  private onGroupsResized = (entries: ResizeObserverEntry[]): void => {
    this.beginResizeDelivery();
    for (const entry of entries) {
      const marker = entry.target as HTMLElement;
      const index = this.observedGroupIndices.get(marker);
      if (index === undefined || !this.normalizedGroupByIndex.has(index)) continue;
      const height =
        entry.borderBoxSize?.[0]?.blockSize ??
        entry.target.getBoundingClientRect().height;
      if (!Number.isFinite(height) || height < 0) continue;
      this.pendingGroupMeasurements.set(index, height);
    }
    if (!this.inResizeDelivery) this.#applyPendingGroupMeasurements();
  };

  /** The group-marker half of `applyPendingRowMeasurements()`, on the same terms. */
  #applyPendingGroupMeasurements(): void {
    if (this.pendingGroupMeasurements.size === 0) return;
    const observations = [...this.pendingGroupMeasurements];
    this.pendingGroupMeasurements.clear();
    const base = this.scrollContainer;
    // Unclamped, for the same reason as `applyPendingRowMeasurements()`: a group at offset 0
    // compares equal to a clamped zero and would anchor against a viewport top the scroller has
    // not reached yet.
    const oldScrollTop =
      this.readScrollMetrics()?.rawScrollTop ?? this.containerScrollTop;
    let scrollAdjustment = 0;
    let changed = false;
    for (const [index, height] of observations) {
      if (!this.normalizedGroupByIndex.has(index)) continue;
      const previous = this.measuredGroupHeights.get(index) ?? DEFAULT_GROUP_ESTIMATE_PX;
      if (Math.abs(previous - height) <= 0.5) continue;
      const oldRowTop = this.offsetAt(index);
      this.dirtyHeightIndices.add(index);
      this.groupPrefixDirty = true;
      this.measuredGroupHeights.set(index, height);
      if (oldRowTop <= oldScrollTop) scrollAdjustment += height - previous;
      changed = true;
    }
    if (changed) this.#commitHeightMeasurements(base, oldScrollTop, scrollAdjustment);
  }

  #commitHeightMeasurements(base: HTMLElement | undefined, oldScrollTop: number, scrollAdjustment: number): void {
    if (base && scrollAdjustment !== 0 && !this.smoothScrollWait.pending) {
      const nextScrollTop = oldScrollTop + scrollAdjustment;
      this.applyScrollPosition(nextScrollTop);
      this.containerScrollTop = Math.max(0, nextScrollTop);
      this.noteRawScrollTop(nextScrollTop);
      this.pendingScrollTop = null;
    }
    this.offsetsDirty = true;
    this.measurementGeneration += 1;
    super.requestUpdate();
  }

  /**
   * Marks the rest of this frame as "inside a resize-observation delivery", and schedules the
   * flush that ends it. Called from every one of this component's `ResizeObserver` callbacks,
   * because each of them writes reactive state (`measuredHeights` + `requestUpdate()`,
   * `viewportHeight`, `stickyHeight`) and so can re-render the list -- and a re-render can move the
   * window.
   *
   * Two things must not happen inside a delivery, and both end the same way. Calling `observe()`
   * registers a brand-new observation, which is always active at a DOM depth the browser has
   * already broadcast this frame. Changing the list's *extent* does the same from the other
   * direction: `render()` writes it as `[part="spacer"]`'s block size, and under an external
   * `scrollElement` `[part="base"][data-external-scroll]` takes its own block size from that spacer
   * while `containerResizeObserver` watches it -- a box shallower in the tree than the rows just
   * broadcast. Either way the observation is recorded as a *skipped* one, the loop ends, and an
   * uncaught `ErrorEvent` reading "ResizeObserver loop completed with undelivered notifications" is
   * dispatched. Nothing is actually wrong -- but the error is uncaught, so it lands on whatever is
   * running at the time, which is why it showed up as unattributable flake in this component's
   * *consumers* rather than here.
   *
   * So this frame carries the deferred `observe()` calls and the stashed measurements, and the
   * measurement callbacks only *read* while the delivery is in flight. Renders are never held: an
   * update that lands mid-delivery re-reads offsets nothing has changed, so it writes the extent
   * already in the DOM, resizes no observed box, and cannot produce a skipped observation. That
   * matters beyond this component -- holding a render would move this element's `updateComplete`
   * out from under every parent composing it, which used to resolve in the same microtask run.
   *
   * Local auto heights and percentages under indefinite ancestors also follow the spacer.
   * Defer measurements in both modes to avoid resizing their observed viewport during delivery.
   * Retain previous geometry until the frame applies measurements and scroll-anchor corrections
   * together, so a paint never sees only one half of the adjustment.
   */
  private beginResizeDelivery(): void {
    this.inResizeDelivery = true;
    if (this.rowObserveFrame.pending) return;
    if (!this.ownerDocument.defaultView || !this.isConnected) {
      this.inResizeDelivery = false;
      return;
    }
    this.rowObserveFrame.schedule(() => {
      this.inResizeDelivery = false;
      if (this.pendingViewportWidth !== undefined) {
        this.viewportWidth = this.pendingViewportWidth;
        this.pendingViewportWidth = undefined;
      }
      flushObservations(this.rowResizeObserver, this.observedRows, this.deferredRowObservations);
      flushObservations(this.groupResizeObserver, this.observedGroups, this.deferredGroupObservations);
      // Now that the loop this frame belongs to is over, the offsets may move again.
      this.applyPendingRowMeasurements();
      this.#applyPendingGroupMeasurements();
    });
  }

  /** Keeps the row `ResizeObserver` watching exactly the currently-rendered
   *  rows in `row-height="auto"` mode -- rows that scroll out of the
   *  rendered window are unobserved so the observer doesn't accumulate
   *  references to detached elements it can never usefully report on again. */
  #syncRowObservers(): void {
    const ro = this.rowResizeObserver;
    if (!ro) return;
    if (this.fixedRowHeight != null) {
      for (const el of this.observedRows.values()) ro.unobserve(el);
      this.observedRows.clear();
      this.deferredRowObservations.clear();
      return;
    }
    const current = new Map<string, HTMLElement>();
    for (const { identity, index } of this.renderedWindow) {
      const el = this.rowElements.get(identity);
      if (!el) continue;
      current.set(identity, el);
      this.observedRowKeys.set(el, identity);
      this.observedRowIndices.set(el, index);
    }
    observeWindow(ro, current, this.observedRows, this.deferredRowObservations, this.inResizeDelivery);
  }

  /** Watches only the real, windowed group markers; position-only anchors have no box to measure. */
  #syncGroupObservers(): void {
    const observer = this.groupResizeObserver;
    if (!observer) return;
    for (const [index, marker] of this.groupElements) this.observedGroupIndices.set(marker, index);
    observeWindow(observer, this.groupElements, this.observedGroups, this.deferredGroupObservations, this.inResizeDelivery);
  }

  /** How much of the viewport's top edge the sticky overlay covers. `0` whenever there is no sticky
   *  layer at all, which is what keeps every scroll path byte-identical to its pre-sticky behavior.
   *  Deliberately *not* conditioned on a group being pinned right now: a scroll target must not
   *  depend on whether the band happens to be showing at the moment the scroll is requested. */
  private get stickyInset(): number {
    return this.hasStickyLayer ? this.stickyHeight + this.stickyOffset : 0;
  }

  private get hasStickyLayer(): boolean {
    return Boolean(this.renderStickyGroup) && this.normalizedGroups.length > 0;
  }

  private scrollActiveIntoView(): void {
    const index = this.activeIndex;
    if (index < 0) return;
    const behavior = motionScrollBehavior(this);
    if (!this.performScrollTo(index, 'auto', behavior)) return;
    this.beginPendingScrollCorrection(index, 'auto', this.activeItemId);
  }

  /**
   * Scrolls row `index` into view. `align` (default `'auto'`) chooses `'start'` (row's top edge
   * flush with the viewport top), `'end'` (row's bottom edge flush with the viewport bottom), or
   * `'auto'` (the same minimal-distance scroll `scrollActiveIntoView()` already uses for
   * `active-item-id` -- no scroll at all when the row is already fully visible). `behavior` (default
   * `'smooth'`) is forced to `'instant'` under `prefers-reduced-motion: reduce` regardless of what's
   * passed, so a consumer `scroll-behavior: smooth` cannot animate it either. `index` is clamped to `0…count-1`; a call against an empty source is a no-op.
   *
   * Estimate-based geometry is corrected as measurements arrive, including changes to rows before
   * the target and to real group markers. The transaction is bound to the target identity, source,
   * and key function, and is canceled by replacement data, a new target, manual scroll intent, or
   * disconnect, so a late observation can never drag a newer view back to a stale row.
   */
  scrollToIndex(
    index: number,
    options?: { align?: 'start' | 'end' | 'auto' | undefined; behavior?: ScrollBehavior | undefined }
  ): void {
    const n = this.itemCount;
    if (n === 0) return;
    // Math.trunc(NaN) is NaN and both Math.min/Math.max propagate it, so a range-only clamp
    // would send NaN into performScrollTo() -- scrolling the list to the top and parking an
    // unresolvable pending correction. finiteInteger() is the same normalization the sibling
    // position APIs (offsetForIndex/indexAtOffset) already apply.
    const clamped = finiteInteger(index, 0, 0, n - 1);
    this.setCompositionScrollTarget(clamped);
    const align = options?.align ?? 'auto';
    const behavior = motionScrollBehavior(this, options?.behavior ?? 'smooth');
    if (this.performScrollTo(clamped, align, behavior))
      this.beginPendingScrollCorrection(clamped, align);
    else this.pendingScrollCorrection = undefined;
  }

  private hasUnmeasuredGroupThrough(index: number): boolean {
    return this.normalizedGroups.some(
      (group) =>
        group.startIndex <= index &&
        group.label !== '' &&
        !this.measuredGroupHeights.has(group.startIndex)
    );
  }

  private beginPendingScrollCorrection(
    index: number,
    align: 'start' | 'end' | 'auto',
    activeItemId?: VirtualListKey
  ): void {
    if (this.fixedRowHeight != null && !this.hasUnmeasuredGroupThrough(index)) {
      this.pendingScrollCorrection = undefined;
      return;
    }
    this.pendingScrollCorrection = {
      identity: this.identityAt(index),
      index,
      align,
      source: this.effectiveSource,
      keyFunction: this.keyFunction,
      activeItemId: activeItemId === '' ? undefined : activeItemId,
      lastMeasurementGeneration: this.measurementGeneration,
    };
  }

  private performScrollTo(
    index: number,
    align: 'start' | 'end' | 'auto',
    behavior: ScrollBehavior
  ): boolean {
    // Expressed against whichever element is scrolling, in this list's own offset space either
    // way -- so an external `scrollElement` needs no separate alignment arithmetic here.
    const metrics = this.readScrollMetrics();
    if (!metrics) return false;
    // The offset is read live rather than from `stickyOffset`, so a target computed before the next
    // geometry sync still clears an application bar whose height just changed.
    const inset = this.hasStickyLayer ? this.stickyHeight + this.readStickyOffset() : 0;
    const top = this.offsetAt(index);
    const bottom = this.rowBottomAt(index);
    // The band's position, not the window's: under an external scroller that has not reached the
    // list, the visible part of the list starts at offset 0 but ENDS a lead-in early, and the
    // clamped number would report rows as visible that are still below the scroller's bottom edge.
    const viewTop = metrics.rawScrollTop;
    const viewBottom = viewTop + metrics.viewportHeight;
    let target: number | null = null;
    // Only the top-edge alignments need the sticky inset -- `'end'` puts the row's *bottom* edge at
    // the viewport bottom, which the band never covers.
    if (align === 'start') target = top - inset;
    else if (align === 'end') target = bottom - metrics.viewportHeight;
    else if (top - inset < viewTop) target = top - inset;
    else if (bottom > viewBottom) target = bottom - metrics.viewportHeight;
    if (target === null) return false;
    // Deliberately unclamped: a negative list offset is meaningless for this component's own
    // viewport but perfectly legal under an external scroller, where it simply means "park above
    // the list" -- which is exactly where `align: 'end'` on one of the first rows belongs. Both
    // branches of applyScrollPosition() already clamp to the scrolling element's own legal domain.
    if (behavior === 'smooth') this.waitForSmoothScroll();
    else this.smoothScrollWait.cancel();
    this.applyScrollPosition(target, behavior);
    return true;
  }

  /** Let native motion finish before applying fresh geometry: restarting on each observed row
   * keeps a distant target perpetually at the start of its easing curve. A quiet scroll interval
   * also works in owners without scrollend and when the requested position is already reached. */
  private waitForSmoothScroll(): void {
    this.smoothScrollWait.schedule(150, () => this.maybeCorrectPendingScroll());
  }

  private maybeCorrectPendingScroll(): void {
    const pending = this.pendingScrollCorrection;
    if (!pending || this.smoothScrollWait.pending || pending.lastMeasurementGeneration >= this.measurementGeneration) return;
    if (
      pending.source !== this.effectiveSource ||
      pending.keyFunction !== this.keyFunction ||
      (pending.activeItemId !== undefined &&
        !Object.is(pending.activeItemId, this.activeItemId))
    ) {
      this.pendingScrollCorrection = undefined;
      return;
    }
    const index = pending.activeItemId !== undefined
      ? this.activeIndex
      : isIndexedSource(this.effectiveSource)
        ? pending.index
        : this.identityIndices.get(pending.identity) ?? -1;
    if (
      index < 0 ||
      index >= this.itemCount ||
      this.identityAt(index) !== pending.identity
    ) {
      this.pendingScrollCorrection = undefined;
      return;
    }
    // Native motion has settled. Apply the newly measured destination without starting another
    // animation through still-unmeasured rows; those would require more and more animations.
    // 'instant', never 'auto': 'auto' defers to a consumer's scroll-behavior: smooth.
    this.performScrollTo(index, pending.align, 'instant');
    pending.index = index;
    pending.lastMeasurementGeneration = this.measurementGeneration;
    if (
      (this.fixedRowHeight != null || this.measuredHeights.has(pending.identity)) &&
      !this.hasUnmeasuredGroupThrough(index)
    ) this.pendingScrollCorrection = undefined;
  }

  private emitRangeChangeIfNeeded(): void {
    if (this.visibleEnd < this.visibleStart) {
      // Empty ranges are not published, but the next populated range must not
      // compare equal to the range from before this empty transition.
      this.lastEmittedStart = -1;
      this.lastEmittedEnd = -1;
      return;
    }
    if (
      this.visibleStart === this.lastEmittedStart &&
      this.visibleEnd === this.lastEmittedEnd
    )
      return;
    this.lastEmittedStart = this.visibleStart;
    this.lastEmittedEnd = this.visibleEnd;
    this.emit('lr-visible-range-change', {
      start: this.visibleStart,
      end: this.visibleEnd,
    });
  }

  private maybeFireLoadMore(): void {
    const n = this.itemCount;
    if (n > this.loadMoreItemCount) this.loadMoreArmed = true;
    this.loadMoreItemCount = n;
    const nearBottom = n > 0 && this.visibleEnd >= n - 1;
    if (!nearBottom) {
      this.loadMoreArmed = true;
      return;
    }
    if (!this.hasMore || this.loading || !this.loadMoreArmed) return;
    this.loadMoreArmed = false;
    this.emit('lr-load-more');
  }

  /** True whenever `renderItem`'s output belongs in the host's light DOM for THIS render. */
  private get projectionActive(): boolean {
    return !this.projectionDeferred && this.rowProjection === 'light';
  }

  /** The internal slot name pairing one shadow row wrapper with its projected light-DOM row.
   *  Keyed by the component's own row identity -- already the `repeat()` key on both sides -- so a
   *  scroll or a reorder moves rows without rewriting a single `slot`/`name` attribute. Slot
   *  matching is exact whole-value string comparison, so an identity containing a space or a colon
   *  still pairs correctly, and the name is never empty so it can never collide with a default
   *  slot (of which this component renders none). */
  private rowSlotName(identity: string): string {
    return `${tag('virtual-list')}-row-${identity}`;
  }

  /**
   * Mounts, updates or tears down the light-DOM render root that holds `renderItem`'s output in
   * `row-projection="light"` mode.
   *
   * The container is the HOST ITSELF — a slottable must be a direct child of the host — bounded by
   * a trailing comment anchor, so the part only ever owns `[startMarker … anchor)`. Anything a
   * consumer appends to this element later lands after the anchor and is never cleared by a
   * re-render, which is also what keeps a server-rendered light child alive across hydration.
   * `host: this` matches `ReactiveElement`'s own render options, so a `renderItem` template whose
   * event binding is a method reference gets the same `this` it gets in shadow mode.
   */
  private syncRowProjection(): void {
    if (!this.projectionActive || !this.isConnected) {
      if (this.projectionAnchor !== undefined) this.teardownRowProjection();
      return;
    }
    const anchor = this.ensureProjectionAnchor();
    this.commitRows(() => {
      this.projectionPart = render(this.renderProjectedRows(), this, {
        renderBefore: anchor,
        host: this,
      });
    });
  }

  private ensureProjectionAnchor(): Comment {
    const existing = this.projectionAnchor;
    if (
      existing !== undefined &&
      existing.parentNode === this &&
      existing.ownerDocument === this.ownerDocument
    )
      return existing;
    if (existing !== undefined) this.teardownRowProjection();
    const anchor = this.ownerDocument.createComment(PROJECTION_ANCHOR_MARKER);
    // append(), never insertBefore(): the anchor bounds the part from the END, so a consumer's own
    // light children -- whether they were already here or arrive later -- always sit outside it.
    this.append(anchor);
    this.projectionAnchor = anchor;
    this.projectionPart = undefined;
    return anchor;
  }

  /**
   * Removes the projection completely, using public API only: `render(nothing, …)` so lit-html
   * detaches its own child parts and their directives, then the part's start marker, then the
   * anchor. Discarding the anchor discards lit's cached root part with it (the cache lives on the
   * `renderBefore` node), so no private-field poking is ever required and a later re-projection
   * starts from a genuinely fresh part.
   *
   * After this the host's light DOM holds exactly what the consumer put there: no rows, no lit
   * markers, no anchor. The accepted cost is that per-row DOM state inside a projected row does not
   * survive a disconnect/reconnect; scroll position, measurements and the window are unaffected,
   * because they live in component state rather than in the rows.
   */
  private teardownRowProjection(): void {
    const anchor = this.projectionAnchor;
    const part = this.projectionPart;
    this.projectionAnchor = undefined;
    this.projectionPart = undefined;
    if (anchor === undefined) return;
    if (part !== undefined) {
      const container = anchor.parentNode;
      if (container !== null)
        render(nothing, container as HTMLElement, {
          renderBefore: anchor,
          host: this,
        });
      const start = part.startNode;
      start?.parentNode?.removeChild(start);
    }
    anchor.parentNode?.removeChild(anchor);
  }

  /**
   * One light-DOM wrapper per windowed row, over the same array and keyed by the same identity the
   * shadow window used. The wrapper carries no `part` (a `part` attribute outside a shadow tree is
   * inert), no `role` and no inline positioning — the `[part="row"]` wrapper it is slotted into
   * keeps sole ownership of absolute positioning, the per-frame transform and every ARIA
   * attribute, so consumer CSS cannot break windowing. `data-row-index`/`data-row-key` are mirrored
   * so document CSS and delegated listeners can still address a specific row.
   */
  private renderProjectedRows(): unknown {
    return repeat(
      this.renderedWindow,
      (w) => w.identity,
      (w) => staticHtml`<div
          ${ROW_ATTRIBUTE_STATIC}
          slot=${this.rowSlotName(w.identity)}
          data-row-index=${w.index}
          data-row-key=${domKeyToken(w.key)}
        >${this.renderItem(w.item, w.index)}</div>`
    );
  }

  /** This list's own `[part="row"]` wrapper holding `node` in the composed tree, or `null`. A
   *  projected light-DOM row reaches its wrapper through the slot it is assigned to. */
  private rowContaining(node: EventTarget | null): Element | null {
    if (!node || typeof (node as Element).getAttribute !== 'function') return null;
    for (let current: Element | null = node as Element; current && current !== this; current = composedParentElement(current)) {
      if (current.getAttribute('part') === 'row' && current.getRootNode() === this.renderRoot) return current;
    }
    return null;
  }

  /** The focused row's CURRENT index when it sits outside the window: it stays mounted until focus
   *  leaves. An array row is followed by its occurrence-safe identity through the identity index
   *  (O(1)), so a prepend, insert, delete or reorder that moves it keeps it mounted under its new
   *  index; a row whose identity left the collection is released. An indexed-source row's identity
   *  includes its index, so only its rendered index can still name it. */
  private focusedRowOutsideWindow(includeInside = false): number {
    const node = this.rowContaining(deepActiveElementIn(this.ownerDocument));
    if (!node) return -1;
    const n = this.itemCount;
    let index: number;
    if (isIndexedSource(this.effectiveSource)) {
      index = Number(node.getAttribute('data-row-index'));
      if (
        !Number.isInteger(index) || index < 0 || index >= n ||
        node.getAttribute('data-row-key') !== domKeyToken(this.keyOf(this.itemAt(index), index))
      ) return -1;
    } else {
      const identity = this.rowIdentityByElement.get(node);
      index = identity === undefined ? -1 : this.identityIndices.get(identity) ?? -1;
      if (index < 0 || index >= n) return -1;
    }
    return includeInside || index < this.renderStart || index > this.renderEnd ? index : -1;
  }

  /** True while a window commit runs: the blur of a row it moves is not focus leaving that row. */
  private committingRows = false;
  /** The control focused inside a row when the running window commit began. */
  private rowCommitFocus: Element | null = null;

  /**
   * Brackets one commit of the row window (the shadow render during `update()`,
   * or the light-DOM projection). Reordering keyed rows can move the focused row's node, and moving
   * a focused node drops its focus synchronously. A focused row stays mounted until focus leaves
   * it, so focus the commit itself dropped returns to the same control, without scrolling the
   * retained row into view.
   */
  private beginRowCommit(): void {
    const active = deepActiveElementIn(this.ownerDocument);
    this.rowCommitFocus = active && this.rowContaining(active) ? active : null;
    this.committingRows = true;
  }

  private endRowCommit(): void {
    const focused = this.rowCommitFocus;
    this.rowCommitFocus = null;
    this.committingRows = false;
    if (!focused?.isConnected) return;
    const ownerDocument = this.ownerDocument;
    const now = deepActiveElementIn(ownerDocument);
    const dropped = now === null || now === ownerDocument.body || now === ownerDocument.documentElement;
    if (!dropped || !this.rowContaining(focused)) return;
    (focused as HTMLElement).focus({ preventScroll: true });
  }

  private commitRows(commit: () => void): void {
    this.beginRowCommit();
    try {
      commit();
    } finally {
      this.endRowCommit();
    }
  }

  private onFocusOut = (event: FocusEvent): void => {
    if (this.pinnedRow < 0 || this.committingRows) return;
    // Focus moving within the retained row keeps it; moving anywhere else -- another row, the
    // scroller itself, or out of the list -- releases it on the next render.
    const row = this.rowContaining(event.relatedTarget);
    if (row?.getAttribute('data-row-index') === String(this.pinnedRow)) return;
    // Deferred: a consumer may move focus from inside this list's own update (an
    // lr-visible-range-change listener runs in updated()), and a request made synchronously there
    // would schedule a second update from within the first.
    queueMicrotask(() => {
      if (this.isConnected) super.requestUpdate();
    });
  };

  private renderRow(
    item: T,
    index: number,
    total: number,
    activeIndex: number,
    identity: string,
    key: VirtualListKey,
    anchor: number | null
  ): TemplateResult {
    let top = this.physicalRowOffset(this.offsetAt(index), anchor);
    if (anchor !== null && (index < this.renderStart || index > this.renderEnd)) {
      // A retained focused row must not extend the browser's capped scrollable overflow.
      const height = this.rowHeightAt(index);
      top = Math.max(-height, Math.min(MAX_SCROLL_EXTENT_PX - height, top));
    }
    const column = this.gridColumns ? index % this.gridColumns : 0;
    const isActive = index === activeIndex;
    const isRowMode = this.itemRole === 'row';
    const transparent = this.composition.profile !== undefined;
    const group = transparent ? undefined : this.normalizedGroups[this.groupCountThrough(index) - 1];
    const description = group && this.groupLabel(group);
    return html`<div
        part="row"
        ${ref(element => {
          if (!element) {
            this.rowElements.delete(identity);
            return;
          }
          this.rowElements.set(identity, element as HTMLElement);
          this.rowIdentityByElement.set(element, identity);
        })}
        role=${transparent ? 'presentation' : isRowMode ? 'row' : 'listitem'}
        aria-description=${description || nothing}
        data-row-key=${domKeyToken(key)}
        data-row-index=${index}
        aria-setsize=${transparent || isRowMode ? nothing : total}
        aria-posinset=${transparent || isRowMode ? nothing : index + 1}
        aria-rowindex=${!transparent && isRowMode ? this.computedAriaRowIndex(index) : nothing}
        aria-current=${transparent ? nothing : isActive ? 'true' : 'false'}
        style=${styleMap({
          transform: `translateY(${top}px)`,
          inlineSize: this.gridColumns ? `calc(${100 / this.gridColumns}% - ${this.gridInlineGap * ((this.gridColumns - 1) / this.gridColumns)}px)` : undefined,
          insetInlineStart: this.gridColumns ? `calc(${column * 100 / this.gridColumns}% + ${this.gridInlineGap * (column / this.gridColumns)}px)` : undefined,
          blockSize: this.gridColumns ? `${this.fixedRowHeight}px` : undefined,
          '--_lr-virtual-list-row-offset': `${top}px`,
        })}
      >${this.projectionActive
          ? html`<slot ?data-gallery-cell=${this.gridColumns > 0} name=${this.rowSlotName(identity)}></slot>`
          : this.renderItem(item, index)}</div>`;
  }

  /** Normalizes group definitions only when their inputs change. */
  private recomputeGroups(): void {
    this.groupPrefixDirty = true;
    const normalized: LyraVirtualListGroup[] = [];
    const seen = new Set<number>();
    try {
      const groups = this.groups;
      if (!Array.isArray(groups)) throw new TypeError('groups must be an array');
      const length = getOwnDataDescriptor(groups, 'length');
      if (
        length === MISSING_OWN_DATA_DESCRIPTOR ||
        length === UNSAFE_OWN_DATA_DESCRIPTOR ||
        typeof length.value !== 'number' ||
        !Number.isSafeInteger(length.value) ||
        length.value < 0
      )
        throw new TypeError('groups must have a bounded length');
      for (let position = 0; position < Math.min(length.value, MAX_VIRTUAL_LIST_GROUPS); position += 1) {
        const entry = getOwnDataDescriptor(groups, String(position));
        if (
          entry === MISSING_OWN_DATA_DESCRIPTOR ||
          entry === UNSAFE_OWN_DATA_DESCRIPTOR ||
          entry.value === null ||
          typeof entry.value !== 'object' ||
          Array.isArray(entry.value)
        )
          continue;
        const key = getOwnDataDescriptor(entry.value, 'key');
        const label = getOwnDataDescriptor(entry.value, 'label');
        const startIndex = getOwnDataDescriptor(entry.value, 'startIndex');
        if (
          key === MISSING_OWN_DATA_DESCRIPTOR ||
          key === UNSAFE_OWN_DATA_DESCRIPTOR ||
          startIndex === MISSING_OWN_DATA_DESCRIPTOR ||
          startIndex === UNSAFE_OWN_DATA_DESCRIPTOR ||
          label === UNSAFE_OWN_DATA_DESCRIPTOR ||
          (typeof key.value !== 'string' && typeof key.value !== 'number') ||
          typeof startIndex.value !== 'number' ||
          !Number.isInteger(startIndex.value) ||
          startIndex.value < 0 ||
          startIndex.value >= this.itemCount ||
          seen.has(startIndex.value)
        )
          continue;
        const labelValue = label === MISSING_OWN_DATA_DESCRIPTOR || typeof label.value !== 'string'
          ? undefined
          : label.value;
        seen.add(startIndex.value);
        normalized.push(Object.freeze({
          key: key.value,
          startIndex: startIndex.value,
          ...(labelValue === undefined ? {} : { label: labelValue }),
        }));
      }
    } catch {
      // A malformed group collection cannot block the remaining list projection.
    }
    this.normalizedGroups = Object.freeze(
      normalized.sort((a, b) => a.startIndex - b.startIndex)
    );
    this.normalizedGroupByIndex.clear();
    for (const group of this.normalizedGroups)
      this.normalizedGroupByIndex.set(group.startIndex, group);
  }

  private groupLabel(group: LyraVirtualListGroup): string {
    return group.label ?? (typeof group.key === 'number' ? this.formatLocaleNumber(group.key) : group.key);
  }

  private renderGroups(anchor: number | null): TemplateResult[] {
    return (
      this.normalizedGroups
        // A positioned marker outside the overscanned row window cannot be seen. Windowing it keeps
        // one-group-per-row catalogs bounded by the same DOM ceiling as the rows themselves.
        .slice(this.groupCountThrough(this.renderStart - 1), this.groupCountThrough(this.renderEnd))
        // An explicitly empty label means "anchor only" -- the host renders its own header for this
        // group (typically as a real row), so a marker here would duplicate it.
        .filter((group) => group.label !== '')
        .map(
          (group) => html`<div
              part="group"
              role="presentation"
              aria-hidden=${this.composition.profile ? nothing : 'true'}
              ${ref(element => { if (element) this.groupElements.set(group.startIndex, element as HTMLElement); else this.groupElements.delete(group.startIndex); })}
              data-group-index=${group.startIndex}
              style=${styleMap({
                transform: `translateY(${this.physicalRowOffset(this.groupTopAt(group.startIndex), anchor)}px)`,
              })}
            >${this.groupLabel(group)}</div>`
        )
    );
  }

  /** The group the viewport is currently inside -- the last one whose first row's offset is at or
   *  above the current scroll position -- plus how far the incoming group's header has already
   *  pushed it out of the band. `null` when there are no groups to pin at all.
   *
   * Scrolled *above* the first group there is nothing to pin, but the band is still rendered
   * (`active: false`, visually hidden) rather than dropped: its measured height is what the scroll
   * inset is sized from, and a band that only exists once it has first been shown would let the
   * very first `active-item-id`/`scrollToIndex` jump park its target underneath it. */
  private currentStickyGroup(): {
    group: LyraVirtualListGroup;
    shift: number;
    active: boolean;
  } | null {
    const groups = this.normalizedGroups;
    if (groups.length === 0) return null;
    // The band's top line: the scroller's top edge, or the offset line below it under an external
    // scroller with `--lr-virtual-list-sticky-header-offset`.
    const scrollTop = this.stickyOffset > 0 ? this.stickyLine : this.containerScrollTop;
    let low = 0;
    let high = groups.length - 1;
    let current = -1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (this.groupTopAt(groups[middle]!.startIndex) <= scrollTop) {
        current = middle;
        low = middle + 1;
      } else {
        high = middle - 1;
      }
    }
    if (current < 0) return { group: groups[0]!, shift: 0, active: false }; // safe: groups.length === 0 returned above
    const next = groups[current + 1];
    let shift = 0;
    if (next && this.stickyHeight > 0) {
      // Distance from the top of the band to the next group's header row. Once that is less than
      // the band's own height, the incoming header pushes the pinned one out by the overlap
      // instead of the two swapping abruptly at the boundary.
      const distance = this.groupTopAt(next.startIndex) - scrollTop;
      if (distance < this.stickyHeight)
        shift = Math.min(0, distance - this.stickyHeight);
    }
    return { group: groups[current]!, shift, active: true }; // safe: 0 <= current < groups.length (set in the loop above)
  }

  private renderStickyLayer(): TemplateResult | typeof nothing {
    const render = this.renderStickyGroup;
    if (!render) return nothing;
    const state = this.currentStickyGroup();
    if (!state) return nothing;
    return html`<div
        part="sticky-group"
        ${ref(element => { this.stickyElement = element as HTMLElement | undefined; })}
        aria-hidden="true"
        inert
        ?data-inactive=${!state.active}
        style=${styleMap(state.shift !== 0 ? { transform: `translateY(${state.shift}px)` } : {})}
      >${render(state.group)}</div>`;
  }

  /** Keeps the overlay's measured height current. Focus/activation ownership is declarative through
   * the overlay's `inert` attribute, so no caller-rendered subtree traversal is needed here. */
  private syncStickyOverlay(): void {
    const overlay = this.stickyElement;
    if (overlay !== this.observedSticky) {
      if (this.observedSticky)
        this.stickyResizeObserver?.unobserve(this.observedSticky);
      this.observedSticky = overlay ?? undefined;
      if (overlay) this.stickyResizeObserver?.observe(overlay);
    }
  }

  private onStickyResized = (entries: ResizeObserverEntry[]): void => {
    const entry = entries.find(entry => entry.target === this.observedSticky);
    if (!entry) return;
    this.beginResizeDelivery();
    const height =
      entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
    if (Math.abs(this.stickyHeight - height) > 0.5) this.stickyHeight = height;
  };

  override render(): TemplateResult {
    const n = this.itemCount;
    const logicalHeight = this.offsetAt(n);
    const totalHeight = Math.min(MAX_SCROLL_EXTENT_PX, logicalHeight);
    const scale = this.scrollScale(this.viewportHeight, logicalHeight);
    const anchor = this.physicalRowAnchor(scale);
    if (logicalHeight > MAX_SCROLL_EXTENT_PX) devWarnOnce('virtual-list-scroll-scaling',
      'Virtual list scroll travel is scaled to fit browser layout limits; row sizes and public offsets remain in logical pixels.');
    // The identity is computed once here and reused by both the `repeat()` key and the row
    // template (and, in projection mode, by the light-DOM template through `renderedWindow`), so
    // enabling projection adds no extra `identityAt()` call per row per frame.
    const windowed: { item: T; index: number; identity: string; key: VirtualListKey }[] = [];
    const add = (i: number): void => {
      const item = this.itemAt(i);
      const key = isIndexedSource(this.effectiveSource) ? this.keyOf(item, i) : this.rowKeys[i] ?? this.keyOf(item, i);
      const identity = isIndexedSource(this.effectiveSource) ? this.rowIdentity(key, i) : this.identityAt(i, item);
      windowed.push({ item, index: i, identity, key });
    };
    const pinned = (this.pinnedRow = this.focusedRowOutsideWindow());
    this.composition.profile?.beforeRender?.(Object.freeze({
      start: this.renderStart,
      endExclusive: Math.max(this.renderStart, this.renderEnd + 1),
      pinnedIndex: pinned >= 0 ? pinned : null,
    }));
    if (pinned >= 0 && pinned < this.renderStart) add(pinned);
    for (let i = this.renderStart; i <= this.renderEnd; i++) add(i);
    if (pinned > this.renderEnd) add(pinned);
    this.renderedWindow = windowed;
    const isRowMode = this.itemRole === 'row';
    const transparent = this.composition.profile !== undefined;
    // Native keyboard/anchor scrolling gets the same treatment as the programmatic paths, from one
    // declaration -- and the attribute is absent entirely while there is no sticky layer.
    const stickyInset = this.stickyInset;
    const activeIndex = this.activeIndex;
    // An external scroller owns the scrollport, so this element is no longer a scrollable region:
    // it must not keep a tab stop (or the hover outline advertising one) for scrolling it cannot do.
    const isExternallyScrolled = this.externalScroller !== undefined;

    // Flush bindings throughout: an inherited preserving white-space would render template
    // indentation as blank lines inside these block boxes.
    return html`<div
        part="base"
        role=${transparent ? 'presentation' : isRowMode ? 'rowgroup' : 'list'}
        ?data-external-scroll=${isExternallyScrolled}
        ?data-lr-no-top-layer=${this.noTopLayer}
        tabindex=${transparent || isExternallyScrolled ? nothing : '0'}
        style=${styleMap(stickyInset > 0 ? { 'scroll-padding-block-start': `${stickyInset}px` } : {})}
        aria-label=${transparent ? nothing : this.getAttribute('aria-label') === '' ? '' : resolveAccessibleName(this) ?? nothing}
        aria-busy=${transparent ? nothing : this.loading ? 'true' : 'false'}
        @focusout=${this.onFocusOut}
      ><div
          part="spacer"
          data-item-count=${n}
          role=${transparent || isRowMode ? 'presentation' : nothing}
          style=${styleMap({ height: `${totalHeight}px` })}
        >${this.renderGroups(anchor)}${repeat(
            windowed,
            (w) => w.identity,
            (w) => this.renderRow(w.item, w.index, n, activeIndex, w.identity, w.key, anchor)
          )}${this.renderStickyLayer()}</div
      ></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-virtual-list': LyraVirtualList;
  }
}
