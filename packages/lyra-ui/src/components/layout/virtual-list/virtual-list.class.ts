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
/** Largest accepted overscan on either side of the visible range. */
export const MAX_OVERSCAN_ROWS = 100;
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
import {
  contentInlineSize,
  isWindowScroller,
  MAX_SCROLL_EXTENT_PX,
  paddingSum,
  type ScrollMetrics,
  VirtualListScroll,
} from './virtual-list-scroll.js';
import {
  virtualListGroupsChanged,
  EMPTY_ITEMS,
  resolveVirtualListSource,
} from './virtual-list-source.js';
import type {
  LyraVirtualListRange,
  LyraVirtualListGroup,
  LyraVirtualListItemRole,
  LyraVirtualListRowProjection,
  LyraVirtualListRowHeight,
  LyraVirtualListIndexedSource,
  LyraVirtualListSource,
  LyraVirtualListScroll,
} from './virtual-list-types.js';
export type {
  LyraVirtualListRange,
  LyraVirtualListGroup,
  LyraVirtualListItemRole,
  LyraVirtualListRowProjection,
  LyraVirtualListRowHeight,
  LyraVirtualListIndexedSource,
  LyraVirtualListSource,
  LyraVirtualListScroll,
} from './virtual-list-types.js';

/** Fallback per-row height (px) used for any row that hasn't been measured
 *  yet in `row-height="auto"` mode -- close enough to a typical single-line
 *  chat-list row that the initial scrollbar/spacer size doesn't jump wildly
 *  once real measurements arrive. Irrelevant in fixed-`row-height` mode. */
const DEFAULT_ROW_ESTIMATE_PX = 48;
/** Initial block-size estimate for a visible group marker, replaced by its live measurement. */
const DEFAULT_GROUP_ESTIMATE_PX = 32;
const DEFAULT_OVERSCAN_ROWS = 6;
/** Largest number of `groups` entries read from one assignment. This keeps an accidental huge
 *  collection from defeating virtualization. */
const MAX_VIRTUAL_LIST_GROUPS = 10_000;
const EMPTY_VIRTUAL_LIST_GROUPS: readonly LyraVirtualListGroup[] = Object.freeze([]);

function normalizeOverscan(value: string | number | null): number {
  // A blank attribute restores the default.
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

const ITEM_ROLE = literalSetConverter<LyraVirtualListItemRole>(['listitem', 'row'], 'listitem');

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

function isIndexedSource<T>(
  source: LyraVirtualListSource<T>,
): source is LyraVirtualListIndexedSource<T> {
  // `resolveVirtualListSource()` makes `Array.isArray` safe even for guarded inputs.
  return !Array.isArray(source);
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

/** Preserve key type and signed zero in DOM attributes and row identities. */
function domKeyToken(key: VirtualListKey): string {
  if (typeof key === 'number') {
    if (Number.isNaN(key)) return 'number:NaN';
    if (Object.is(key, -0)) return 'number:-0';
  }
  return `${typeof key}:${String(key)}`;
}

function rowIdentity(token: string, occurrence: number): string {
  return `${token.length}:${token}:${occurrence}`;
}

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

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
 * `TemplateResult`). By default that value is instantiated inside this component's shadow root, not in the
 * caller's light DOM; style callback output in its own template/custom element, through inherited
 * custom properties, or through an explicitly exported part. `row-projection="light"` stamps it
 * into the host's light DOM instead (see `LyraVirtualListRowProjection`). `keyFunction(item, index)` gives the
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
   *  shadow root, or into the host's light DOM under `row-projection="light"`. In the default
   *  shadow mode the returned value is not light-DOM content: style it in its own template/custom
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
    return this.#rowHeight;
  }
  set rowHeight(next: LyraVirtualListRowHeight) {
    const normalized = normalizeRowHeight(next);
    const previous = this.#rowHeight;
    if (previous === normalized) return;
    this.#rowHeight = normalized;
    this.requestUpdate('rowHeight', previous);
  }
  #rowHeight: LyraVirtualListRowHeight = 'auto';

  /** Number of equal-width cells per visual row (1–64), or auto to fit min-cell-width.
   * Group markers and table-row semantics use a single column. */
  @property({ converter: columnsConverter }) columns: number | 'auto' = 1;

  /** Minimum preferred cell width in CSS pixels for automatic columns. */
  @property({ attribute: 'min-cell-width', converter: blankNumberConverter(160) }) minCellWidth = 160;

  /** Cell width divided by height in gallery mode. A numeric row-height takes precedence. */
  @property({ attribute: 'cell-aspect-ratio', converter: blankNumberConverter(1) }) cellAspectRatio = 1;

  /** Space in CSS pixels between adjacent gallery cells on both axes. */
  @property({ attribute: 'cell-gap', converter: blankNumberConverter(0) }) cellGap = 0;

  #gridColumns = 0;
  #gridGap = 0;
  #gridInlineGap = 0;
  @state() private viewportWidth = 0;
  #pendingViewportWidth?: number;

  /** `'listitem'` (default) maps to `role="list"`/`role="listitem"` with
   *  `aria-setsize`/`aria-posinset`. `'row'` maps to `role="rowgroup"`/`role="row"` with
   *  `aria-rowindex` instead -- for a consumer composing a virtualized `role="table"` (see
   *  `<lr-dataset-viewer>`). Removing the attribute, or an unsupported attribute value or property
   *  write, reads back `'listitem'`. Not reflected.
   *  @default 'listitem' */
  @property({ attribute: 'item-role', converter: ITEM_ROLE })
  get itemRole(): LyraVirtualListItemRole {
    return this.#itemRole;
  }
  set itemRole(next: LyraVirtualListItemRole) {
    const normalized = ITEM_ROLE.normalize(next);
    const previous = this.#itemRole;
    if (previous === normalized) return;
    this.#itemRole = normalized;
    this.requestUpdate('itemRole', previous);
  }
  #itemRole: LyraVirtualListItemRole = 'listitem';

  #rowProjection: LyraVirtualListRowProjection = 'shadow';

  /** Where `renderItem`'s output is instantiated: `'shadow'` (the default) inside this component's
   *  shadow root, or `'light'` as a child of the host itself so ordinary document CSS reaches it.
   *  See `LyraVirtualListRowProjection` for the full contract. Unsupported
   *  attribute values and untyped property writes normalize back to `'shadow'`; the property is
   *  deliberately not reflected, matching `itemRole`. */
  @property({ attribute: 'row-projection', converter: ROW_PROJECTION })
  get rowProjection(): LyraVirtualListRowProjection {
    return this.#rowProjection;
  }
  set rowProjection(next: LyraVirtualListRowProjection) {
    const normalized = ROW_PROJECTION.normalize(next);
    const previous = this.#rowProjection;
    if (previous === normalized) return;
    this.#rowProjection = normalized;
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
   *   when the list's own rendered extent resizes, on a `style`/`class` change of the list or an
   *   ancestor, and whenever this property *changes*. A layout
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
    return this.#cachedPart('base');
  }

  readonly #partCache = new Map<string, HTMLElement>();

  /** Reuse attached parts and re-query replacements. */
  #cachedPart(name: 'base' | 'spacer'): HTMLElement | undefined {
    let element = this.#partCache.get(name);
    if (!element?.isConnected) {
      const root = this.renderRoot as ParentNode | undefined;
      element = (root?.querySelector(`[part="${name}"]`) as HTMLElement | null) ?? undefined;
      if (element) this.#partCache.set(name, element);
      else this.#partCache.delete(name);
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

  private readonly scrollGeometry = new VirtualListScroll(
    this,
    () => this.#cachedPart('spacer'),
    () => this.#offsetAt(this.#itemCount),
  );
  #externalStyleObserver?: MutationObserver;

  #invalidateExternalGeometry = (): void => {
    this.scrollGeometry.invalidateGeometry();
    if (this.isConnected) this.syncExternalScrollMetrics();
  };

  /** Keep row sizes in layout pixels; only the distance travelled by the scrollbar is scaled. */
  #physicalRowOffset(logical: number, anchor: number | null): number {
    return anchor === null ? logical : anchor + logical - this.containerScrollTop;
  }

  private applyScrollPosition(top: number, behavior?: ScrollBehavior): void {
    if (this.scrollGeometry.applyScrollPosition(top, behavior)) this.#scheduleScrollMetricsRefresh();
  }

  #scrollMetricsRefreshPending = false;

  #scheduleScrollMetricsRefresh(): void {
    if (this.#scrollMetricsRefreshPending) return;
    this.#scrollMetricsRefreshPending = true;
    const owner = this.ownerDocument.defaultView;
    queueMicrotask(() => {
      this.#scrollMetricsRefreshPending = false;
      if (this.isConnected && this.ownerDocument.defaultView === owner) this.syncExternalScrollMetrics();
    });
  }

  /** Update only changed metrics to avoid a render loop. */
  private syncExternalScrollMetrics(): void {
    const metrics = this.scrollGeometry.readScrollMetrics();
    if (!metrics) return;
    if (this.viewportHeight !== metrics.viewportHeight)
      this.viewportHeight = metrics.viewportHeight;
    if (this.containerScrollTop !== metrics.scrollTop)
      this.containerScrollTop = metrics.scrollTop;
    this.#resolveStickyOffset();
    this.#noteRawScrollTop(metrics.rawScrollTop);
  }

  /** Only external scrollers apply `--lr-virtual-list-sticky-header-offset`. */
  #readStickyOffset(): number {
    if (!this.renderStickyGroup || this.scrollGeometry.externalScroller === undefined || !this.isConnected) return 0;
    const view = this.ownerDocument.defaultView;
    const value = view?.getComputedStyle(this).getPropertyValue('--lr-virtual-list-sticky-header-offset').trim();
    if (!value) return 0;
    return Math.max(0, finiteNumber(resolveCssTokenLength(value, { host: this }) ?? 0, 0));
  }

  #resolveStickyOffset(): void {
    const offset = this.#readStickyOffset();
    if (this.stickyOffset === offset) return;
    this.stickyOffset = offset;
    const raw = this.scrollGeometry.readScrollMetrics()?.rawScrollTop;
    if (raw !== undefined) this.#noteRawScrollTop(raw);
  }

  /** Records the band's top line for a signed list scroll position. */
  #noteRawScrollTop(rawScrollTop: number): void {
    const line = Math.max(0, rawScrollTop + this.stickyOffset);
    if (this.stickyLine !== line) this.stickyLine = line;
  }

  #computedAriaRowIndex(index: number): number {
    return finiteInteger(
      finiteAdd(index + 1, finiteCount(this.rowIndexOffset)),
      1,
      1,
      Number.MAX_SAFE_INTEGER
    );
  }

  // The scroll container owns this position. The host retains its native scrollTop.
  @state() private containerScrollTop = 0;
  @state() private viewportHeight = 0;
  /**
   * SSR emits a bounded first window. Hydration reuses it once. Fresh mounts wait for a measurement
   * before publishing a range.
   */
  private renderUnmeasuredWindow = true;

  /** Array prefix sums include group markers. Indexed sources use sparse measurements instead. */
  private readonly offsetIndex = new MeasuredOffsetIndex(DEFAULT_ROW_ESTIMATE_PX, 0, {
    minimumHeight: 0,
    maximumTotal: Number.MAX_VALUE,
  });
  /** Rows whose measured height or group marker changed since the last rebuild. */
  readonly #dirtyHeightIndices = new Set<number>();
  #offsetDirtyStart = 0;
  #appendIdentityStart = -1;
  #identityIndices = new Map<string, number>();
  /** The internal identity each mounted `[part="row"]` wrapper was rendered for. */
  readonly #rowIdentityByElement = new WeakMap<Element, string>();
  #keyOccurrences = new Map<string, number>();
  #groupPrefixDirty = true;
  #rowKeys: VirtualListKey[] = [];
  /** Duplicate keys get distinct rows. Only the first matches `activeItemId`. */
  private rowIdentities: string[] = [];
  /** Parsed `rowHeight`: a positive pixel number, or `null` for `'auto'` (measured) mode. */
  #fixedRowHeight: number | null = null;
  /**
   * Auto heights follow live array identities. Indexed sources retain a bounded
   * window around the rendered rows.
   */
  private readonly measuredHeights = new Map<string, number>();
  /** Pruned together with `measuredHeights`. */
  private readonly measuredIndices = new Map<string, number>();
  /** Binary search these sorted indexes and cumulative deltas for sparse offsets. */
  #indexedMeasurementIndices: number[] = [];
  #indexedMeasurementDeltaPrefix: number[] = [0];
  #indexedMeasurementIndexDirty = true;
  /** A pure scroll must skip the O(n) offset rebuild and its per-item `keyFunction` calls. */
  #offsetsDirty = true;
  /** Row identities depend only on the rows and `keyFunction`, not on measured heights. */
  #identitiesDirty = true;
  /** Only item changes require `recomputeOffsets()` to prune stale measured keys. */
  #itemsChangedPendingPrune = false;

  private compositionVersion = 0;
  private compositionScrollTarget?: number;
  readonly #composition = new VirtualListCompositionController(this, () => {
    const previous = this.compositionVersion;
    this.compositionVersion++;
    if (!this.#composition.profile) this.compositionScrollTarget = undefined;
    this.requestUpdate('compositionVersion', previous);
  });

  private renderStart = 0;
  private renderEnd = -1;
  /** Index of the focused row kept mounted outside the window by the last render, else -1. */
  #pinnedRow = -1;
  /** Both projections reuse the shadow render's window and resolved row identities. */
  #renderedWindow: readonly {
    item: T;
    index: number;
    identity: string;
    key: VirtualListKey;
  }[] = [];
  #rowElements = new Map<string, HTMLElement>();
  #groupElements = new Map<number, HTMLElement>();
  #stickyElement?: HTMLElement;
  /** lit-html caches the light-DOM root part on this trailing marker. */
  #projectionAnchor?: Comment;
  #projectionPart?: RootPart;
  /**
   * `@lit-labs/ssr` renders the shadow window without a DOM commit. Projecting on the server would
   * leave that window empty. `seedFirstRenderState()` enables projection on connect for fresh
   * mounts and one task after the first render for hydration.
   */
  #projectionDeferred = true;

  /** Stable reference so `seedFirstRenderState()`'s pending set dedupes the re-arm below. */
  readonly #releaseRowProjection = (): void => {
    this.#projectionDeferred = false;
    super.requestUpdate();
  };
  private visibleStart = 0;
  private visibleEnd = -1;
  #lastEmittedStart = -1;
  #lastEmittedEnd = -1;
  /** Re-armed after leaving the end or receiving another page. */
  #loadMoreArmed = true;
  #loadMoreItemCount = 0;
  /** Bind scroll corrections to the original row identity and source. */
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
  readonly #smoothScrollWait = new OwnedTimeout(this);
  #isFirstUpdate = true;

  /**
   * Measure the sticky copy separately for push-off and scroll inset. Including it in
   * `rowResizeObserver` would count the header twice.
   */
  @state() private stickyHeight = 0;
  /** Sticky offset in pixels. Zero unless an external scroller and sticky layer are active. */
  @state() private stickyOffset = 0;
  /**
   * Use the signed scroll position because the band can start sticking up to `stickyOffset` before
   * the list reaches the top.
   */
  @state() private stickyLine = 0;
  /**
   * Without native Popover support, `data-lr-no-top-layer` lets CSS release the row's containing
   * block for an open dropdown. Set it in `firstUpdated()` because hydration primes attribute parts
   * without committing them.
   */
  @state() private noTopLayer = false;

  private rowResizeObserver?: ResizeObserver;
  private groupResizeObserver?: ResizeObserver;
  #containerResizeObserver?: ResizeObserver;
  #stickyResizeObserver?: ResizeObserver;
  #observedSticky?: HTMLElement;
  private readonly observedRows = new Map<string, HTMLElement>();
  readonly #observedRowKeys = new WeakMap<HTMLElement, string>();
  readonly #observedRowIndices = new WeakMap<HTMLElement, number>();
  private readonly observedGroups = new Map<number, HTMLElement>();
  readonly #observedGroupIndices = new WeakMap<HTMLElement, number>();
  readonly #scrollFrame = new OwnedFrame(this);
  /** Detach from the original target even if `scrollElement` has since changed. */
  #scrollListenerTarget?: EventTarget;
  /** Set only for a `Window` scroller, which has no box a `ResizeObserver` could watch. */
  #viewportResizeTarget?: Window;
  /** Defer external rect reads to one per frame. */
  #externalMetricsPending = false;
  #ownerRealmGeneration = 0;
  /** Defer observation and extent changes until the resize delivery ends. */
  #inResizeDelivery = false;
  /**
   * `applyPendingRowMeasurements()` checks the 0.5px tolerance, updates the cache
   * and anchors scrolling together.
   */
  private readonly pendingRowMeasurements = new Map<
    string,
    { index: number; height: number }
  >();
  /** Raw group heights keyed by `startIndex`. */
  readonly #pendingGroupMeasurements = new Map<number, number>();
  /**
   * Rows awaiting `observe()` remain a subset of `observedRows`. Evicting a row
   * cancels its pending observation.
   */
  readonly #deferredRowObservations = new Map<string, HTMLElement>();
  readonly #deferredGroupObservations = new Map<number, HTMLElement>();
  readonly #rowObserveFrame = new OwnedFrame(this);

  /**
   * Arrays index the first occurrence of each key. Indexed sources delegate to
   * `indexOfKey` to avoid a full scan.
   */
  #activeIndexFor?: LyraVirtualListSource<T>;
  #activeIndexForLength = -1;
  #activeIndexForId: VirtualListKey = '';
  #activeIndexForKeyFn?: (item: T, index: number) => string | number;
  #activeIndexCache = -1;

  get #activeIndex(): number {
    if (this.activeItemId === '') return -1;
    const source = this.#effectiveSource;
    const count = this.#itemCount;
    if (
      this.#activeIndexFor === source &&
      this.#activeIndexForLength === count &&
      Object.is(this.#activeIndexForId, this.activeItemId) &&
      this.#activeIndexForKeyFn === this.keyFunction
    )
      return this.#activeIndexCache;
    this.#activeIndexFor = source;
    this.#activeIndexForLength = count;
    this.#activeIndexForId = this.activeItemId;
    this.#activeIndexForKeyFn = this.keyFunction;
    this.#activeIndexCache = -1;
    if (isIndexedSource(source)) {
      if (!this.keyFunction && source.indexOfKey) {
        const candidate = source.indexOfKey(this.activeItemId);
        if (Number.isInteger(candidate) && candidate >= 0 && candidate < count) {
          this.#activeIndexCache = candidate;
        }
      }
      return this.#activeIndexCache;
    }
    this.#activeIndexCache = this.#identityIndices.get(rowIdentity(domKeyToken(this.activeItemId), 0)) ?? -1;
    return this.#activeIndexCache;
  }
  #pendingScrollTop: number | null = null;
  /** Normalized once per `groups`/source assignment, then shared by marker and sticky paths. */
  private normalizedGroups: readonly LyraVirtualListGroup[] = EMPTY_VIRTUAL_LIST_GROUPS;
  readonly #normalizedGroupByIndex = new Map<number, LyraVirtualListGroup>();
  /** Live block sizes for real group markers. Position-only anchors (`label: ''`) never enter it. */
  readonly #measuredGroupHeights = new Map<number, number>();
  /** Cumulative marker heights in normalized-group order, used by sparse indexed sources. */
  #groupHeightPrefix: number[] = [0];

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.ownerDocument.defaultView) {
      this.seedFirstRenderState(() => {
        this.renderUnmeasuredWindow = false;
        super.requestUpdate();
      });
      this.seedFirstRenderState(this.#releaseRowProjection);
      // A first connection without an owner window can strand the deferral. After the first update,
      // `seedFirstRenderState()` no longer runs.
      if (this.hasUpdated) this.#projectionDeferred = false;
    }
    this.#resetOwnerRealmWork();
    const ownerDocument = this.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    const generation = this.#ownerRealmGeneration;
    const ResizeObserverCtor = ownerWindow?.ResizeObserver;
    if (ResizeObserverCtor) {
      const rowObserver = new ResizeObserverCtor((entries) => {
        if (
          this.rowResizeObserver !== rowObserver ||
          !this.#isCurrentOwnerWork(ownerDocument, generation)
        ) return;
        this.onRowsResized(entries);
      });
      const groupObserver = new ResizeObserverCtor((entries) => {
        if (
          this.groupResizeObserver !== groupObserver ||
          !this.#isCurrentOwnerWork(ownerDocument, generation)
        ) return;
        this.#onGroupsResized(entries);
      });
      const stickyObserver = new ResizeObserverCtor((entries) => {
        if (
          this.#stickyResizeObserver !== stickyObserver ||
          !this.#isCurrentOwnerWork(ownerDocument, generation)
        ) return;
        this.#onStickyResized(entries);
      });
      this.rowResizeObserver = rowObserver;
      this.groupResizeObserver = groupObserver;
      this.#stickyResizeObserver = stickyObserver;
    }
    // Reconnects can skip rendering and never repeat `firstUpdated()`. Restore
    // listeners and observations here.
    if (this.hasUpdated) {
      // Restore projected content before measuring rows.
      this.#syncRowProjection();
      this.#attachContainerListeners();
      this.#syncRowObservers();
      this.#syncGroupObservers();
      this.#syncStickyOverlay();
    }
  }

  override disconnectedCallback(): void {
    // `resetOwnerRealmWork()` also runs on connect, when the projection must survive.
    this.#teardownRowProjection();
    this.#resetOwnerRealmWork();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.#teardownRowProjection();
    this.#resetOwnerRealmWork();
  }

  #isCurrentOwnerWork(ownerDocument: Document, generation: number): boolean {
    return (
      this.#ownerRealmGeneration === generation &&
      this.isConnected &&
      this.ownerDocument === ownerDocument
    );
  }

  #resetOwnerRealmWork(): void {
    this.#ownerRealmGeneration += 1;
    this.rowResizeObserver?.disconnect();
    this.rowResizeObserver = undefined;
    this.groupResizeObserver?.disconnect();
    this.groupResizeObserver = undefined;
    this.observedRows.clear();
    this.observedGroups.clear();
    this.#deferredRowObservations.clear();
    this.#deferredGroupObservations.clear();
    this.#inResizeDelivery = false;
    // Reconnect observes every row and marker afresh, so pending measurements
    // can expire with their frame.
    this.pendingRowMeasurements.clear();
    this.#pendingGroupMeasurements.clear();
    this.#rowObserveFrame.cancel();
    this.#pendingViewportWidth = undefined;
    this.#containerResizeObserver?.disconnect();
    this.#containerResizeObserver = undefined;
    this.#stickyResizeObserver?.disconnect();
    this.#stickyResizeObserver = undefined;
    this.#observedSticky = undefined;
    this.#scrollFrame.cancel();
    this.#pendingScrollTop = null;
    this.#externalMetricsPending = false;
    this.pendingScrollCorrection = undefined;
    this.#detachContainerListeners();
    this.#scrollListenerTarget = undefined;
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.#attachContainerListeners();
    // Defer the reactive write past hydration and the first update.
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
    // A failed first update discards deferred seeds and clears hydration. Re-arming then projects
    // synchronously. Guard `ownerDocument` because `@lit-labs/ssr` can call `willUpdate()` without
    // connecting the element or providing a document.
    if (
      this.#projectionDeferred &&
      !this.hasUpdated &&
      this.ownerDocument?.defaultView
    )
      this.seedFirstRenderState(this.#releaseRowProjection);
    this.#isFirstUpdate = !this.hasUpdated;
    if (this.hasUpdated) this.noTopLayer = !nativePopoverSupported();
    const contentRefresh = this.contentRefreshPending;
    this.contentRefreshPending = false;
    if (contentRefresh) this.#activeIndexFor = undefined;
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
      this.#smoothScrollWait.cancel();
    } else if (this.pendingScrollCorrection) this.pendingScrollCorrection.source = this.#effectiveSource;
    this.#appendIdentityStart = -1;
    const previous = changed.has('source') ? changed.get('source') : changed.get('items');
    const current = this.#effectiveSource;
    if (sequence && isRuntimeArray(previous) && isRuntimeArray(current) &&
        previous.length < current.length && previous.length === this.rowIdentities.length &&
        !changed.has('keyFunction') && !changed.has('groups') && !changed.has('rowHeight') &&
        samePrefix(previous, current, previous.length)) {
      this.#appendIdentityStart = previous.length;
    }
    if (sequence || changed.has('keyFunction')) this.#identitiesDirty = true;
    if (
      sequence ||
      changed.has('rowHeight') ||
      changed.has('keyFunction') ||
      changed.has('groups')
    ) {
      this.#offsetsDirty = true;
      this.#offsetDirtyStart = Math.min(this.#offsetDirtyStart, this.#appendIdentityStart >= 0 ? this.#appendIdentityStart : 0);
    }
    if (sequence) {
      this.compositionScrollTarget = undefined;
      this.#itemsChangedPendingPrune = true;
    }
    if (
      changed.has('keyFunction') ||
      (isIndexedSource(this.#effectiveSource) && sequence)
    ) {
      // A new key function may reuse a key for another row, invalidating pending observations too.
      this.#clearRowMeasurements();
      // Restart observations with the cache. ResizeObserver otherwise skips unchanged
      // boxes, even under a new source.
      for (const row of this.observedRows.values())
        this.rowResizeObserver?.unobserve(row);
      this.observedRows.clear();
      this.#deferredRowObservations.clear();
    }
    if (changed.has('groups')) {
      this.#measuredGroupHeights.clear();
      this.#pendingGroupMeasurements.clear();
      // Re-observe surviving markers because a new label or key may leave the box unchanged.
      for (const marker of this.observedGroups.values())
        this.groupResizeObserver?.unobserve(marker);
      this.observedGroups.clear();
      this.#deferredGroupObservations.clear();
    }
    if (sequence || changed.has('groups')) {
      this.recomputeGroups();
    }
    const previousColumns = this.#gridColumns;
    this.#gridGap = Math.max(0, finiteNumber(this.cellGap, 0));
    const requestedColumns = this.columns === 'auto'
      ? finiteAdd(this.viewportWidth, this.#gridGap) / finiteAdd(Math.max(1, finiteNumber(this.minCellWidth, 160)), this.#gridGap)
      : this.columns;
    const columns = finiteInteger(requestedColumns, 1, 1, MAX_COLUMNS);
    this.#gridColumns = (columns > 1 || this.columns === 'auto') &&
      this.itemRole !== 'row' && !this.normalizedGroups.length ? columns : 0;
    this.#gridInlineGap = this.#gridColumns > 1
      ? Math.min(this.#gridGap, this.viewportWidth / (this.#gridColumns - 1)) : 0;
    if (Boolean(previousColumns) !== Boolean(this.#gridColumns)) {
      this.#offsetsDirty = true;
      this.#offsetDirtyStart = 0;
    }
    if (changed.has('rowHeight') || previousColumns !== this.#gridColumns ||
        (this.#gridColumns && (changed.has('viewportWidth') || changed.has('cellAspectRatio') || changed.has('cellGap')))) {
      this.pendingScrollCorrection = undefined;
      const ratio = finiteNumber(this.cellAspectRatio, 1);
      const rowHeight = normalizeRowHeight(this.rowHeight);
      this.#fixedRowHeight = rowHeight === 'auto' ? null : rowHeight;
      if (this.#fixedRowHeight === null && this.#gridColumns > 0) {
        const cellWidth = this.viewportWidth > 0
          ? Math.max(0, this.viewportWidth - (this.#gridColumns - 1) * this.#gridInlineGap) / this.#gridColumns
          : DEFAULT_ROW_ESTIMATE_PX;
        const height = ratio > 0 ? cellWidth / ratio : cellWidth;
        this.#fixedRowHeight = Math.max(1, finiteNumber(height, DEFAULT_ROW_ESTIMATE_PX));
      }
      if (this.#fixedRowHeight != null) this.#clearRowMeasurements();
    }
    if (this.#offsetsDirty) {
      this.recomputeOffsets();
      this.#offsetsDirty = false;
      this.#offsetDirtyStart = Infinity;
    }
    if (changed.has('activeItemId') && !this.#isFirstUpdate && this.#composition.profile) {
      const index = this.#activeIndex;
      if (index >= 0) this.compositionScrollTarget = index;
    }
    if (changed.has('renderStickyGroup') || changed.has('scrollElement')) this.#resolveStickyOffset();
    this.computeRange();
    this.#limitCompositionWindow();
  }

  protected override update(changed: PropertyValues): void {
    // A throwing `renderItem()` must still release the commit guard.
    const bracket = this.hasUpdated;
    if (bracket) this.#beginRowCommit();
    try {
      super.update(changed);
    } finally {
      if (bracket) this.#endRowCommit();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Populate the rows before observation or scroll correction forces layout. Empty
    // wrappers would measure zero.
    this.#syncRowProjection();
    this.#syncRowObservers();
    this.#syncGroupObservers();
    this.#syncStickyOverlay();
    if (changed.has('scrollElement') && !this.#isFirstUpdate)
      this.#attachContainerListeners();
    if (changed.has('activeItemId') && !this.#isFirstUpdate)
      this.#scrollActiveIntoView();
    const ownerDocument = this.ownerDocument;
    const ownerGeneration = this.#ownerRealmGeneration;
    this.#emitRangeChangeIfNeeded();
    if (!this.#isCurrentOwnerWork(ownerDocument, ownerGeneration)) return;
    this.#maybeFireLoadMore();
    if (!this.#isCurrentOwnerWork(ownerDocument, ownerGeneration)) return;
    this.maybeCorrectPendingScroll();
  }

  #clearRowMeasurements(): void {
    this.measuredHeights.clear();
    this.measuredIndices.clear();
    this.pendingRowMeasurements.clear();
    this.#indexedMeasurementIndexDirty = true;
  }

  #resolvedSourceInput: unknown = EMPTY_ITEMS;
  #resolvedSource: LyraVirtualListSource<T> = EMPTY_ITEMS;

  /** Cache a safe view of `source ?? items` by input identity. */
  get #effectiveSource(): LyraVirtualListSource<T> {
    const input: unknown = this.source ?? this.items;
    if (input !== this.#resolvedSourceInput) {
      this.#resolvedSourceInput = input;
      this.#resolvedSource = resolveVirtualListSource(input) as LyraVirtualListSource<T>;
    }
    return this.#resolvedSource;
  }

  get #itemCount(): number {
    const source = this.#effectiveSource;
    return isIndexedSource(source)
      ? finiteCount(source.count)
      : source.length;
  }

  #itemAt(index: number): T {
    const source = this.#effectiveSource;
    return isIndexedSource(source) ? source.itemAt(index) : source[index]!;
  }

  #keyOf(item: T, index: number): VirtualListKey {
    const source = this.#effectiveSource;
    const key = this.keyFunction
      ? this.keyFunction(item, index)
      : isIndexedSource(source)
        ? source.keyAt?.(index) ?? index
        : index;
    return typeof key === 'string' || typeof key === 'number' ? key : index;
  }

  private identityAt(index: number, item?: T): string {
    // Only a caller's key function needs the record. Avoid fetching
    // remote pages for geometry alone.
    if (arguments.length < 2 && this.keyFunction) item = this.#itemAt(index);
    if (!isIndexedSource(this.#effectiveSource)) {
      const identity = this.rowIdentities[index];
      if (identity != null) return identity;
    }
    // An index disambiguates duplicate source keys without scanning preceding rows.
    return rowIdentity(domKeyToken(this.#keyOf(item as T, index)), index);
  }

  private groupHeightAt(index: number): number {
    const group = this.#normalizedGroupByIndex.get(index);
    if (!group || group.label === '') return 0;
    return this.#measuredGroupHeights.get(index) ?? DEFAULT_GROUP_ESTIMATE_PX;
  }

  private rowHeightAt(index: number): number {
    if (this.#fixedRowHeight != null) return this.#fixedRowHeight;
    return this.measuredHeights.get(this.identityAt(index)) ?? DEFAULT_ROW_ESTIMATE_PX;
  }

  /** Marker height before and at `index`, from the sparse normalized group metadata. */
  private groupContributionThrough(index: number): number {
    return this.#groupHeightPrefix[this.#groupCountThrough(index)] ?? 0;
  }

  /** How many normalized groups start at or before `index` (the groups are sorted by `startIndex`). */
  #groupCountThrough(index: number): number {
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
        : this.#measuredGroupHeights.get(group.startIndex) ?? DEFAULT_GROUP_ESTIMATE_PX;
      prefix[index + 1] = finiteAdd(prefix[index]!, height);
    }
    this.#groupHeightPrefix = prefix;
  }

  private indexedOffsetForIndex(index: number): number {
    const baseHeight = this.#fixedRowHeight ?? DEFAULT_ROW_ESTIMATE_PX;
    let offset =
      index > Number.MAX_VALUE / baseHeight
        ? Number.MAX_VALUE
        : index * baseHeight;
    if (this.#fixedRowHeight == null) {
      this.#rebuildIndexedMeasurementIndex();
      let low = 0;
      let high = this.#indexedMeasurementIndices.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (this.#indexedMeasurementIndices[middle]! < index) low = middle + 1;
        else high = middle;
      }
      offset = finiteAdd(offset, this.#indexedMeasurementDeltaPrefix[low] ?? 0);
    }
    return Math.max(0, finiteAdd(offset, this.groupContributionThrough(index)));
  }

  #rebuildIndexedMeasurementIndex(): void {
    if (!this.#indexedMeasurementIndexDirty) return;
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
    this.#indexedMeasurementIndices = indices;
    this.#indexedMeasurementDeltaPrefix = prefix;
    this.#indexedMeasurementIndexDirty = false;
  }

  #pruneIndexedMeasurements(): boolean {
    if (
      !isIndexedSource(this.#effectiveSource) ||
      this.#fixedRowHeight != null ||
      this.renderEnd < this.renderStart
    ) return false;
    const renderedCount = this.renderEnd - this.renderStart + 1;
    const retentionRows = Math.max(
      renderedCount,
      normalizeOverscan(this.overscan) * 4
    );
    const firstRetained = Math.max(0, this.renderStart - retentionRows);
    const lastRetained = Math.min(
      this.#itemCount - 1,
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
      this.#indexedMeasurementIndexDirty = true;
      // Discarding measurements above the window shifts every later offset. Compensate to keep the
      // first visible row anchored, even after a distant `scrollToIndex()` jump.
      if (removedDeltaBeforeWindow !== 0 && !this.#smoothScrollWait.pending) {
        // Use the signed position. Clamping to zero before the list reaches the
        // viewport would jump to its top.
        const oldScrollTop =
          this.scrollGeometry.readScrollMetrics()?.rawScrollTop ?? this.containerScrollTop;
        const nextScrollTop = oldScrollTop - removedDeltaBeforeWindow;
        this.applyScrollPosition(nextScrollTop);
        this.containerScrollTop = Math.max(0, nextScrollTop);
        this.#noteRawScrollTop(nextScrollTop);
        this.#pendingScrollTop = null;
      }
    }
    return pruned;
  }

  #offsetAt(index: number): number {
    if (this.#gridColumns) {
      if (index === this.#itemCount) {
        return index > 0 ? this.#rowBottomAt(index - 1) : 0;
      }
      return Math.min(Number.MAX_VALUE, Math.floor(index / this.#gridColumns) * this.#gridRowStride);
    }
    if (isIndexedSource(this.#effectiveSource)) return this.indexedOffsetForIndex(index);
    if (index >= this.offsetIndex.length) return this.offsetIndex.total;
    return this.offsetIndex.offsetOf(index) + this.groupHeightAt(index);
  }

  private recomputeOffsets(): void {
    const n = this.#itemCount;
    if (this.#groupPrefixDirty) {
      this.recomputeGroupHeightPrefix();
      this.#groupPrefixDirty = false;
    }
    if (isIndexedSource(this.#effectiveSource)) {
      // Indexed offsets combine the count with sparse measurements. Never
      // allocate per declared row.
      this.offsetIndex.reset([]);
      this.#dirtyHeightIndices.clear();
      this.rowIdentities = [];
      this.#rowKeys = [];
      this.#identityIndices.clear();
      this.#keyOccurrences.clear();
      this.#itemsChangedPendingPrune = false;
      return;
    }
    const append = this.#appendIdentityStart >= 0;
    const start = this.#identitiesDirty && !append ? 0 : Math.min(n, this.#offsetDirtyStart);
    const heights = new Array<number>(Math.max(0, n - start));
    const pruneStale =
      this.#itemsChangedPendingPrune && !append && this.#fixedRowHeight == null;
    const liveKeys = pruneStale ? new Set<string>() : null;
    const occurrences = append ? this.#keyOccurrences : new Map<string, number>();
    if (this.#identitiesDirty && !append) {
      this.#identityIndices.clear();
      this.#rowKeys = [];
    }
    const reuse = !this.#identitiesDirty && this.rowIdentities.length === n;
    const identities = reuse || append ? this.rowIdentities : new Array<string>(n);
    const grouped = this.#normalizedGroupByIndex.size > 0;
    for (let i = start; i < n; i++) {
      if (!reuse) {
        const key = this.#keyOf(this.#itemAt(i), i);
        const token = domKeyToken(key);
        const occurrence = occurrences.get(token) ?? 0;
        occurrences.set(token, occurrence + 1);
        identities[i] = rowIdentity(token, occurrence);
        this.#rowKeys[i] = key;
        this.#identityIndices.set(identities[i]!, i);
      }
      const identity = identities[i]!;
      let h: number;
      if (this.#fixedRowHeight != null) {
        h = this.#fixedRowHeight;
      } else {
        liveKeys?.add(identity);
        h = this.measuredHeights.get(identity) ?? DEFAULT_ROW_ESTIMATE_PX;
      }
      heights[i - start] = grouped ? finiteAdd(this.groupHeightAt(i), h) : h;
    }
    if (start === 0) this.offsetIndex.reset(heights, undefined, true);
    else this.offsetIndex.append(heights);
    this.rowIdentities = identities;
    for (const index of this.#dirtyHeightIndices) {
      if (index < n) this.offsetIndex.set(index, finiteAdd(this.groupHeightAt(index), this.rowHeightAt(index)));
    }
    this.#dirtyHeightIndices.clear();
    if (!reuse) this.#keyOccurrences = occurrences;
    this.#identitiesDirty = false;
    this.#itemsChangedPendingPrune = false;
    if (liveKeys) {
      for (const key of this.measuredHeights.keys()) {
        if (!liveKeys.has(key)) {
          this.measuredHeights.delete(key);
          this.measuredIndices.delete(key);
          this.#indexedMeasurementIndexDirty = true;
        }
      }
    }
  }

  #groupTopAt(index: number): number {
    return isIndexedSource(this.#effectiveSource)
      ? Math.max(0, this.indexedOffsetForIndex(index) - this.groupHeightAt(index))
      : this.offsetIndex.offsetOf(index);
  }

  #rowBottomAt(index: number): number {
    if (this.#gridColumns) return finiteAdd(this.#offsetAt(index), this.#fixedRowHeight!);
    return isIndexedSource(this.#effectiveSource)
      ? finiteAdd(this.indexedOffsetForIndex(index), this.rowHeightAt(index))
      : this.offsetIndex.offsetOf(index + 1);
  }

  get #gridRowStride(): number {
    return finiteAdd(this.#fixedRowHeight!, this.#gridGap);
  }

  #gridRowAt(offset: number): number {
    const height = this.#gridRowStride;
    const row = Math.floor(offset / height);
    // Division can round across a boundary returned by offsetForIndex() when height is
    // fractional. Compare against the same products used to position the rows.
    if ((row + 1) * height <= offset) return row + 1;
    if (row * height > offset) return row - 1;
    return row;
  }

  /** First item index whose bottom edge is at/after `offset`. */
  #findIndexAtOrAfter(offset: number): number {
    if (this.#gridColumns) {
      const lastRow = Math.floor((this.#itemCount - 1) / this.#gridColumns);
      const row = this.#gridRowAt(offset);
      const inGap = this.#gridGap > 0 && offset >= row * this.#gridRowStride + this.#fixedRowHeight!;
      return Math.max(0, Math.min(lastRow, inGap ? row + 1 : row)) * this.#gridColumns;
    }
    if (!isIndexedSource(this.#effectiveSource)) {
      return offset < 0 ? 0 : this.offsetIndex.indexAt(offset);
    }
    let lo = 0;
    let hi = this.#itemCount - 1;
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo) / 2);
      if (this.#rowBottomAt(mid) <= offset) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Last item index whose entry top is strictly before `offset`. */
  #findIndexAtOrBefore(offset: number): number {
    if (this.#gridColumns) {
      const row = this.#gridRowAt(offset);
      const rowLimit = offset > row * this.#gridRowStride ? row + 1 : row;
      return Math.max(0, Math.min(this.#itemCount, rowLimit * this.#gridColumns) - 1);
    }
    if (!isIndexedSource(this.#effectiveSource)) return this.offsetIndex.indexBefore(offset);
    let lo = 0;
    let hi = this.#itemCount - 1;
    while (lo < hi) {
      const mid = lo + Math.ceil((hi - lo) / 2);
      if (this.#groupTopAt(mid) < offset) lo = mid;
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
      this.#itemCount,
      Math.max(0, Math.trunc(index) || 0)
    );
    return this.#offsetAt(clamped);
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
    const n = this.#itemCount;
    if (n === 0) return -1;
    if (!Number.isFinite(px)) {
      const columns = this.#gridColumns || 1;
      return px > 0 ? n - 1 - (n - 1) % columns : 0;
    }
    return Math.min(n - 1, Math.max(0, this.#findIndexAtOrAfter(px)));
  }

  private computeRange(): void {
    const n = this.#itemCount;
    if (n === 0 || (this.viewportHeight <= 0 && !this.renderUnmeasuredWindow)) {
      this.visibleStart = 0;
      this.visibleEnd = -1;
      this.renderStart = 0;
      this.renderEnd = -1;
      return;
    }
    if (this.viewportHeight <= 0) {
      // SSR exposes one overscanned window even without JavaScript.
      this.visibleStart = 0;
      const columns = this.#gridColumns || 1;
      this.visibleEnd = Math.min(n - 1, columns - 1);
      this.renderStart = 0;
      this.renderEnd = Math.min(n - 1, (1 + normalizeOverscan(this.overscan)) * columns - 1);
      return;
    }
    const viewTop = this.containerScrollTop;
    const viewBottom = viewTop + this.viewportHeight;
    this.visibleStart = this.#findIndexAtOrAfter(viewTop);
    this.visibleEnd = this.#findIndexAtOrBefore(viewBottom);
    // Bound overscan here too. Property writes bypass the attribute converter.
    const overscan = normalizeOverscan(this.overscan) * (this.#gridColumns || 1);
    this.renderStart = Math.max(0, this.visibleStart - overscan);
    this.renderEnd = Math.min(n - 1, this.visibleEnd + overscan);
    if (this.#pruneIndexedMeasurements()) this.computeRange();
  }

  /** Keep the existing logical geometry, bounding only its mounted window and focus reserve. */
  #limitCompositionWindow(): void {
    const profile = this.#composition.profile;
    if (!profile || this.renderEnd < this.renderStart) return;
    const start = this.renderStart;
    const end = this.renderEnd;
    const focused = this.#focusedRowOutsideWindow(true);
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

  #setCompositionScrollTarget(index: number): void {
    if (!this.#composition.profile || this.compositionScrollTarget === index) return;
    const previous = this.compositionScrollTarget;
    this.compositionScrollTarget = index;
    this.requestUpdate('compositionScrollTarget', previous);
  }

  #attachContainerListeners(): void {
    const base = this.scrollContainer;
    const ownerDocument = this.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    if (!base || !this.isConnected || !ownerWindow) return;
    this.#containerResizeObserver?.disconnect();
    this.#containerResizeObserver = undefined;
    this.#detachContainerListeners();
    const external = this.scrollGeometry.externalScroller;
    if (external && ownerWindow.MutationObserver) {
      const observer = new ownerWindow.MutationObserver(this.#invalidateExternalGeometry);
      for (let ancestor: Element | null = this; ancestor; ancestor = composedParentElement(ancestor)) {
        observer.observe(ancestor, { attributes: true, attributeFilter: ['style', 'class'] });
      }
      this.#externalStyleObserver = observer;
    }
    const scrollTarget: EventTarget = external ?? base;
    const generation = this.#ownerRealmGeneration;
    const ResizeObserverCtor = ownerWindow.ResizeObserver;
    if (ResizeObserverCtor) {
      const observer = new ResizeObserverCtor((entries) => {
        if (
          this.#containerResizeObserver !== observer ||
          this.#scrollListenerTarget !== scrollTarget ||
          !this.#isCurrentOwnerWork(ownerDocument, generation)
        ) return;
        this.#beginResizeDelivery();
        const baseEntry = entries.find(entry => entry.target === base);
        if (baseEntry) this.#pendingViewportWidth = baseEntry.contentRect.width;
        if (external) {
          this.scrollGeometry.invalidateGeometry();
          // Either box resizing changes the visible band. Read both rects together.
          this.syncExternalScrollMetrics();
          return;
        }
        // Match `readPhysicalScrollMetrics()` by adding padding to the content height. Border-box
        // height includes borders and a horizontal scrollbar, causing alternating measurements.
        if (!baseEntry) return;
        const height = finiteAdd(baseEntry.contentRect.height, paddingSum(base, 'block'));
        if (this.viewportHeight !== height) this.viewportHeight = height;
      });
      this.#containerResizeObserver = observer;
      observer.observe(base);
      if (external && !isWindowScroller(external)) observer.observe(external);
    }
    scrollTarget.addEventListener('scroll', this.#onScroll, { passive: true });
    scrollTarget.addEventListener('wheel', this.#onUserScrollIntent, { passive: true });
    scrollTarget.addEventListener('pointerdown', this.#onUserScrollIntent, { passive: true });
    scrollTarget.addEventListener('touchstart', this.#onUserScrollIntent, { passive: true });
    scrollTarget.addEventListener('keydown', this.#onUserScrollIntent);
    this.#scrollListenerTarget = scrollTarget;
    if (external && isWindowScroller(external)) {
      external.addEventListener('resize', this.#onExternalViewportResize, {
        passive: true,
      });
      this.#viewportResizeTarget = external;
    }
    // Some browsers delay the first ResizeObserver delivery. Seed the measurements after
    // `firstUpdated()` to avoid scheduling a nested update.
    ownerWindow.queueMicrotask(() => {
      if (
        this.#scrollListenerTarget !== scrollTarget ||
        this.scrollContainer !== base ||
        !this.#isCurrentOwnerWork(ownerDocument, generation)
      ) return;
      // Match ResizeObserver's content width. `clientWidth` includes padding.
      this.viewportWidth = contentInlineSize(base);
      this.syncExternalScrollMetrics();
    });
  }

  #detachContainerListeners(): void {
    this.#smoothScrollWait.cancel();
    this.scrollGeometry.clearRounding();
    this.#externalStyleObserver?.disconnect();
    this.#externalStyleObserver = undefined;
    this.scrollGeometry.invalidateGeometry();
    const viewportTarget = this.#viewportResizeTarget;
    if (viewportTarget) {
      viewportTarget.removeEventListener(
        'resize',
        this.#onExternalViewportResize
      );
      this.#viewportResizeTarget = undefined;
    }
    const target = this.#scrollListenerTarget;
    if (!target) return;
    target.removeEventListener('scroll', this.#onScroll);
    target.removeEventListener('wheel', this.#onUserScrollIntent);
    target.removeEventListener('pointerdown', this.#onUserScrollIntent);
    target.removeEventListener('touchstart', this.#onUserScrollIntent);
    target.removeEventListener('keydown', this.#onUserScrollIntent);
  }

  #onExternalViewportResize = (): void => {
    this.scrollGeometry.invalidateGeometry();
    this.syncExternalScrollMetrics();
  };

  #onUserScrollIntent = (event: Event): void => {
    if (event.type === 'keydown' && !SCROLL_KEYS.has((event as KeyboardEvent).key)) return;
    this.#waitForSmoothScroll();
    this.pendingScrollCorrection = undefined;
    this.compositionScrollTarget = undefined;
    this.scrollGeometry.clearRounding();
  };

  #onScroll = (e: Event): void => {
    if (this.#smoothScrollWait.pending) this.#waitForSmoothScroll();
    if (this.scrollGeometry.externalScroller) {
      // Reading a rect delta on each native scroll event would force layout repeatedly.
      this.#pendingScrollTop = null;
      this.#externalMetricsPending = true;
    } else {
      this.#pendingScrollTop = this.scrollGeometry.logicalScroll((e.currentTarget as HTMLElement).scrollTop, this.viewportHeight);
    }
    if (this.#scrollFrame.pending) return;
    // Coalesce trackpad and touch flings into one Lit update per frame. Emit `lr-virtual-scroll` in
    // the same frame so listeners see the matching range.
    this.#scrollFrame.schedule(() => {
      let current: ScrollMetrics | null | undefined;
      if (this.#externalMetricsPending) {
        this.#externalMetricsPending = false;
        current = this.scrollGeometry.readScrollMetrics();
        if (current) {
          this.#pendingScrollTop = current.scrollTop;
          if (this.viewportHeight !== current.viewportHeight)
            this.viewportHeight = current.viewportHeight;
        }
      }
      if (this.#pendingScrollTop !== null) {
        // A programmatic jump can supersede the scroll event before its coalescing frame runs.
        if (current === undefined) current = this.scrollGeometry.readScrollMetrics();
        const scrollTop = current?.scrollTop ?? this.#pendingScrollTop;
        this.#noteRawScrollTop(current?.rawScrollTop ?? scrollTop);
        this.#pendingScrollTop = null;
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
    this.#beginResizeDelivery();
    if (this.#fixedRowHeight != null) return;
    for (const entry of entries) {
      const row = entry.target as HTMLElement;
      const key = this.#observedRowKeys.get(row);
      const index = this.#observedRowIndices.get(row);
      if (key === undefined || index === undefined) continue;
      const height =
        entry.borderBoxSize?.[0]?.blockSize ??
        entry.target.getBoundingClientRect().height;
      this.pendingRowMeasurements.set(key, { index, height });
    }
    // Reading during resize delivery is safe. Updating offsets could resize an observed box, so
    // defer it to the frame flush.
    if (!this.#inResizeDelivery) this.applyPendingRowMeasurements();
  };

  private applyPendingRowMeasurements(): void {
    if (this.pendingRowMeasurements.size === 0) return;
    const observations = [...this.pendingRowMeasurements];
    this.pendingRowMeasurements.clear();
    if (this.#fixedRowHeight != null) return;
    const base = this.scrollContainer;
    // A negative external position means the viewport starts above every row. Use that signed value
    // for both the comparison and the adjustment.
    const oldScrollTop =
      this.scrollGeometry.readScrollMetrics()?.rawScrollTop ?? this.containerScrollTop;
    let scrollAdjustment = 0;
    let changed = false;
    const indexed = isIndexedSource(this.#effectiveSource);
    const measuredByIndex = indexed ? new Map<number, string>() : undefined;
    if (measuredByIndex) {
      // Retained measurements are window-bounded; build ownership once for the whole batch.
      for (const [identity, index] of this.measuredIndices) measuredByIndex.set(index, identity);
    }
    for (const [key, observation] of observations) {
      // Resolve array rows by identity after moves or removals before the frame flush.
      const index = indexed ? observation.index : this.#identityIndices.get(key);
      if (index === undefined) continue;
      const { height } = observation;
      // Ignore stale loading wrappers once a ranged source supplies the resolved row key.
      if (indexed && (index < 0 || index >= this.#itemCount || this.identityAt(index) !== key)) continue;
      const previousKey = measuredByIndex?.get(index) ?? key;
      const prev = this.measuredHeights.get(previousKey);
      const replaced = previousKey !== key;
      // Retire even equal-height replacements. Each index contributes exactly one delta.
      if (replaced || prev === undefined || Math.abs(prev - height) > 0.5) {
        const oldHeight = prev ?? DEFAULT_ROW_ESTIMATE_PX;
        const oldBottom = indexed ? finiteAdd(this.#offsetAt(index), oldHeight) : this.#rowBottomAt(index);
        this.#dirtyHeightIndices.add(index);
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
      this.#indexedMeasurementIndexDirty = true;
      this.#commitHeightMeasurements(base, oldScrollTop, scrollAdjustment);
    }
  }

  #onGroupsResized = (entries: ResizeObserverEntry[]): void => {
    this.#beginResizeDelivery();
    for (const entry of entries) {
      const marker = entry.target as HTMLElement;
      const index = this.#observedGroupIndices.get(marker);
      if (index === undefined || !this.#normalizedGroupByIndex.has(index)) continue;
      const height =
        entry.borderBoxSize?.[0]?.blockSize ??
        entry.target.getBoundingClientRect().height;
      if (!Number.isFinite(height) || height < 0) continue;
      this.#pendingGroupMeasurements.set(index, height);
    }
    if (!this.#inResizeDelivery) this.#applyPendingGroupMeasurements();
  };

  #applyPendingGroupMeasurements(): void {
    if (this.#pendingGroupMeasurements.size === 0) return;
    const observations = [...this.#pendingGroupMeasurements];
    this.#pendingGroupMeasurements.clear();
    const base = this.scrollContainer;
    // A clamped zero would anchor a group at offset zero before the external scroller reaches it.
    const oldScrollTop =
      this.scrollGeometry.readScrollMetrics()?.rawScrollTop ?? this.containerScrollTop;
    let scrollAdjustment = 0;
    let changed = false;
    for (const [index, height] of observations) {
      if (!this.#normalizedGroupByIndex.has(index)) continue;
      const previous = this.#measuredGroupHeights.get(index) ?? DEFAULT_GROUP_ESTIMATE_PX;
      if (Math.abs(previous - height) <= 0.5) continue;
      const oldRowTop = this.#offsetAt(index);
      this.#dirtyHeightIndices.add(index);
      this.#groupPrefixDirty = true;
      this.#measuredGroupHeights.set(index, height);
      if (oldRowTop <= oldScrollTop) scrollAdjustment += height - previous;
      changed = true;
    }
    if (changed) this.#commitHeightMeasurements(base, oldScrollTop, scrollAdjustment);
  }

  #commitHeightMeasurements(base: HTMLElement | undefined, oldScrollTop: number, scrollAdjustment: number): void {
    if (base && scrollAdjustment !== 0 && !this.#smoothScrollWait.pending) {
      const nextScrollTop = oldScrollTop + scrollAdjustment;
      this.applyScrollPosition(nextScrollTop);
      this.containerScrollTop = Math.max(0, nextScrollTop);
      this.#noteRawScrollTop(nextScrollTop);
      this.#pendingScrollTop = null;
    }
    this.#offsetsDirty = true;
    this.measurementGeneration += 1;
    super.requestUpdate();
  }

  /**
   * During ResizeObserver delivery, a render can introduce rows at a depth already reported.
   * Observing them immediately, or resizing a shallower observed viewport, can trigger
   * "ResizeObserver loop completed with undelivered notifications". The viewport can follow the
   * spacer under external scrolling, local auto height or percentages in indefinite ancestors.
   *
   * Keep rendering with the previous offsets so parents can await `updateComplete`. Defer new
   * observations and apply measurements together with scroll corrections next frame, before either
   * change can paint alone.
   */
  #beginResizeDelivery(): void {
    this.#inResizeDelivery = true;
    if (this.#rowObserveFrame.pending) return;
    if (!this.ownerDocument.defaultView || !this.isConnected) {
      this.#inResizeDelivery = false;
      return;
    }
    this.#rowObserveFrame.schedule(() => {
      this.#inResizeDelivery = false;
      if (this.#pendingViewportWidth !== undefined) {
        this.viewportWidth = this.#pendingViewportWidth;
        this.#pendingViewportWidth = undefined;
      }
      flushObservations(this.rowResizeObserver, this.observedRows, this.#deferredRowObservations);
      flushObservations(this.groupResizeObserver, this.observedGroups, this.#deferredGroupObservations);
      this.applyPendingRowMeasurements();
      this.#applyPendingGroupMeasurements();
    });
  }

  /** Unobserve rows as they leave the window so detached elements can be collected. */
  #syncRowObservers(): void {
    const ro = this.rowResizeObserver;
    if (!ro) return;
    if (this.#fixedRowHeight != null) {
      for (const el of this.observedRows.values()) ro.unobserve(el);
      this.observedRows.clear();
      this.#deferredRowObservations.clear();
      return;
    }
    const current = new Map<string, HTMLElement>();
    for (const { identity, index } of this.#renderedWindow) {
      const el = this.#rowElements.get(identity);
      if (!el) continue;
      current.set(identity, el);
      this.#observedRowKeys.set(el, identity);
      this.#observedRowIndices.set(el, index);
    }
    observeWindow(ro, current, this.observedRows, this.#deferredRowObservations, this.#inResizeDelivery);
  }

  /** Watches only the real, windowed group markers; position-only anchors have no box to measure. */
  #syncGroupObservers(): void {
    const observer = this.groupResizeObserver;
    if (!observer) return;
    for (const [index, marker] of this.#groupElements) this.#observedGroupIndices.set(marker, index);
    observeWindow(observer, this.#groupElements, this.observedGroups, this.#deferredGroupObservations, this.#inResizeDelivery);
  }

  get #hasStickyLayer(): boolean {
    return Boolean(this.renderStickyGroup) && this.normalizedGroups.length > 0;
  }

  #scrollActiveIntoView(): void {
    const index = this.#activeIndex;
    if (index < 0) return;
    const behavior = motionScrollBehavior(this);
    if (!this.#performScrollTo(index, 'auto', behavior)) return;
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
    const n = this.#itemCount;
    if (n === 0) return;
    // Clamping NaN leaves an unresolvable correction and scrolls to the top.
    const clamped = finiteInteger(index, 0, 0, n - 1);
    this.#setCompositionScrollTarget(clamped);
    const align = options?.align ?? 'auto';
    const behavior = motionScrollBehavior(this, options?.behavior ?? 'smooth');
    if (this.#performScrollTo(clamped, align, behavior))
      this.beginPendingScrollCorrection(clamped, align);
    else this.pendingScrollCorrection = undefined;
  }

  #hasUnmeasuredGroupThrough(index: number): boolean {
    return this.normalizedGroups.some(
      (group) =>
        group.startIndex <= index &&
        group.label !== '' &&
        !this.#measuredGroupHeights.has(group.startIndex)
    );
  }

  private beginPendingScrollCorrection(
    index: number,
    align: 'start' | 'end' | 'auto',
    activeItemId?: VirtualListKey
  ): void {
    if (this.#fixedRowHeight != null && !this.#hasUnmeasuredGroupThrough(index)) {
      this.pendingScrollCorrection = undefined;
      return;
    }
    this.pendingScrollCorrection = {
      identity: this.identityAt(index),
      index,
      align,
      source: this.#effectiveSource,
      keyFunction: this.keyFunction,
      activeItemId: activeItemId === '' ? undefined : activeItemId,
      lastMeasurementGeneration: this.measurementGeneration,
    };
  }

  #performScrollTo(
    index: number,
    align: 'start' | 'end' | 'auto',
    behavior: ScrollBehavior
  ): boolean {
    const metrics = this.scrollGeometry.readScrollMetrics();
    if (!metrics) return false;
    // Read the live offset in case an application bar resized since the last geometry sync.
    const inset = this.#hasStickyLayer ? this.stickyHeight + this.#readStickyOffset() : 0;
    const top = this.#offsetAt(index);
    const bottom = this.#rowBottomAt(index);
    // A negative external position shortens the visible band. Clamping it would
    // count rows below the viewport.
    const viewTop = metrics.rawScrollTop;
    const viewBottom = viewTop + metrics.viewportHeight;
    let target: number | null = null;
    // The sticky inset affects top alignment only.
    if (align === 'start') target = top - inset;
    else if (align === 'end') target = bottom - metrics.viewportHeight;
    else if (top - inset < viewTop) target = top - inset;
    else if (bottom > viewBottom) target = bottom - metrics.viewportHeight;
    if (target === null) return false;
    // Early rows aligned to the end can require a negative list offset. `applyScrollPosition()`
    // clamps in the scroller's coordinates.
    if (behavior === 'smooth') this.#waitForSmoothScroll();
    else this.#smoothScrollWait.cancel();
    this.applyScrollPosition(target, behavior);
    return true;
  }

  /**
   * Restarting on each measurement can keep a long smooth scroll at the start of its easing curve.
   * A quiet interval also covers missing `scrollend` and an already-reached target.
   */
  #waitForSmoothScroll(): void {
    this.#smoothScrollWait.schedule(150, () => this.maybeCorrectPendingScroll());
  }

  private maybeCorrectPendingScroll(): void {
    const pending = this.pendingScrollCorrection;
    if (!pending || this.#smoothScrollWait.pending || pending.lastMeasurementGeneration >= this.measurementGeneration) return;
    if (
      pending.source !== this.#effectiveSource ||
      pending.keyFunction !== this.keyFunction ||
      (pending.activeItemId !== undefined &&
        !Object.is(pending.activeItemId, this.activeItemId))
    ) {
      this.pendingScrollCorrection = undefined;
      return;
    }
    const index = pending.activeItemId !== undefined
      ? this.#activeIndex
      : isIndexedSource(this.#effectiveSource)
        ? pending.index
        : this.#identityIndices.get(pending.identity) ?? -1;
    if (
      index < 0 ||
      index >= this.#itemCount ||
      this.identityAt(index) !== pending.identity
    ) {
      this.pendingScrollCorrection = undefined;
      return;
    }
    // Correct once with `instant`. CSS `scroll-behavior: smooth` could turn `auto` into another
    // animation through unmeasured rows.
    this.#performScrollTo(index, pending.align, 'instant');
    pending.index = index;
    pending.lastMeasurementGeneration = this.measurementGeneration;
    if (
      (this.#fixedRowHeight != null || this.measuredHeights.has(pending.identity)) &&
      !this.#hasUnmeasuredGroupThrough(index)
    ) this.pendingScrollCorrection = undefined;
  }

  #emitRangeChangeIfNeeded(): void {
    if (this.visibleEnd < this.visibleStart) {
      // Suppress empty ranges but let the next populated range repeat the previous one.
      this.#lastEmittedStart = -1;
      this.#lastEmittedEnd = -1;
      return;
    }
    if (
      this.visibleStart === this.#lastEmittedStart &&
      this.visibleEnd === this.#lastEmittedEnd
    )
      return;
    this.#lastEmittedStart = this.visibleStart;
    this.#lastEmittedEnd = this.visibleEnd;
    this.emit('lr-visible-range-change', {
      start: this.visibleStart,
      end: this.visibleEnd,
    });
  }

  #maybeFireLoadMore(): void {
    const n = this.#itemCount;
    if (n > this.#loadMoreItemCount) this.#loadMoreArmed = true;
    this.#loadMoreItemCount = n;
    const nearBottom = n > 0 && this.visibleEnd >= n - 1;
    if (!nearBottom) {
      this.#loadMoreArmed = true;
      return;
    }
    if (!this.hasMore || this.loading || !this.#loadMoreArmed) return;
    this.#loadMoreArmed = false;
    this.emit('lr-load-more');
  }

  get #projectionActive(): boolean {
    return !this.#projectionDeferred && this.rowProjection === 'light';
  }

  /**
   * Both sides key slots by row identity, so reordering preserves assignments. Slot names match
   * literally, including spaces and colons. The prefix avoids the default slot.
   */
  #rowSlotName(identity: string): string {
    return `${tag('virtual-list')}-row-${identity}`;
  }

  /**
   * Slotted rows must be direct host children. A trailing anchor bounds Lit's part so it preserves
   * existing server children and later appends. `host: this` gives method listeners the same
   * receiver as in shadow mode.
   */
  #syncRowProjection(): void {
    if (!this.#projectionActive || !this.isConnected) {
      if (this.#projectionAnchor !== undefined) this.#teardownRowProjection();
      return;
    }
    const anchor = this.#ensureProjectionAnchor();
    this.#commitRows(() => {
      this.#projectionPart = render(this.#renderProjectedRows(), this, {
        renderBefore: anchor,
        host: this,
      });
    });
  }

  #ensureProjectionAnchor(): Comment {
    const existing = this.#projectionAnchor;
    if (
      existing !== undefined &&
      existing.parentNode === this &&
      existing.ownerDocument === this.ownerDocument
    )
      return existing;
    if (existing !== undefined) this.#teardownRowProjection();
    const anchor = this.ownerDocument.createComment(PROJECTION_ANCHOR_MARKER);
    this.append(anchor);
    this.#projectionAnchor = anchor;
    this.#projectionPart = undefined;
    return anchor;
  }

  /**
   * Render `nothing` to detach directives before removing the start marker and anchor. Lit
   * caches its root part on `renderBefore`, so discarding the anchor starts the next
   * projection fresh. Consumer children, measurements and scroll state survive reconnects.
   * Projected row DOM state does not.
   */
  #teardownRowProjection(): void {
    const anchor = this.#projectionAnchor;
    const part = this.#projectionPart;
    this.#projectionAnchor = undefined;
    this.#projectionPart = undefined;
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
   * Only shadow wrappers own positioning, transforms and ARIA. Mirror `data-row-index` and
   * `data-row-key` on projected rows for document styles and delegated listeners.
   */
  #renderProjectedRows(): unknown {
    return repeat(
      this.#renderedWindow,
      (w) => w.identity,
      (w) => staticHtml`<div
          ${ROW_ATTRIBUTE_STATIC}
          slot=${this.#rowSlotName(w.identity)}
          data-row-index=${w.index}
          data-row-key=${domKeyToken(w.key)}
        >${this.renderItem(w.item, w.index)}</div>`
    );
  }

  /** Follow slots back to this list's shadow row, including from projected content. */
  #rowContaining(node: EventTarget | null): Element | null {
    if (!node || typeof (node as Element).getAttribute !== 'function') return null;
    for (let current: Element | null = node as Element; current && current !== this; current = composedParentElement(current)) {
      if (current.getAttribute('part') === 'row' && current.getRootNode() === this.renderRoot) return current;
    }
    return null;
  }

  /**
   * Retain focus outside the window. Array identities follow moves in O(1) until removed. Indexed
   * identities include the rendered index and cannot follow a move.
   */
  #focusedRowOutsideWindow(includeInside = false): number {
    const node = this.#rowContaining(deepActiveElementIn(this.ownerDocument));
    if (!node) return -1;
    const n = this.#itemCount;
    let index: number;
    if (isIndexedSource(this.#effectiveSource)) {
      index = Number(node.getAttribute('data-row-index'));
      if (
        !Number.isInteger(index) || index < 0 || index >= n ||
        node.getAttribute('data-row-key') !== domKeyToken(this.#keyOf(this.#itemAt(index), index))
      ) return -1;
    } else {
      const identity = this.#rowIdentityByElement.get(node);
      index = identity === undefined ? -1 : this.#identityIndices.get(identity) ?? -1;
      if (index < 0 || index >= n) return -1;
    }
    return includeInside || index < this.renderStart || index > this.renderEnd ? index : -1;
  }

  /** A blur during a keyed move can be transient. */
  #committingRows = false;
  #rowCommitFocus: Element | null = null;

  /**
   * Moving a focused node in either projection drops focus synchronously. Restore the control after
   * commit without scrolling the retained row into view.
   */
  #beginRowCommit(): void {
    const active = deepActiveElementIn(this.ownerDocument);
    this.#rowCommitFocus = active && this.#rowContaining(active) ? active : null;
    this.#committingRows = true;
  }

  #endRowCommit(): void {
    const focused = this.#rowCommitFocus;
    this.#rowCommitFocus = null;
    this.#committingRows = false;
    if (!focused?.isConnected) return;
    const ownerDocument = this.ownerDocument;
    const now = deepActiveElementIn(ownerDocument);
    const dropped = now === null || now === ownerDocument.body || now === ownerDocument.documentElement;
    if (!dropped || !this.#rowContaining(focused)) return;
    (focused as HTMLElement).focus({ preventScroll: true });
  }

  #commitRows(commit: () => void): void {
    this.#beginRowCommit();
    try {
      commit();
    } finally {
      this.#endRowCommit();
    }
  }

  #onFocusOut = (event: FocusEvent): void => {
    if (this.#pinnedRow < 0 || this.#committingRows) return;
    // Keep the row while focus moves between its controls.
    const row = this.#rowContaining(event.relatedTarget);
    if (row?.getAttribute('data-row-index') === String(this.#pinnedRow)) return;
    // A visible-range listener may move focus during `updated()`. Defer the resulting update.
    queueMicrotask(() => {
      if (this.isConnected) super.requestUpdate();
    });
  };

  #renderRow(
    item: T,
    index: number,
    total: number,
    activeIndex: number,
    identity: string,
    key: VirtualListKey,
    anchor: number | null
  ): TemplateResult {
    let top = this.#physicalRowOffset(this.#offsetAt(index), anchor);
    if (anchor !== null && (index < this.renderStart || index > this.renderEnd)) {
      // A retained focused row must not extend the browser's capped scrollable overflow.
      const height = this.rowHeightAt(index);
      top = Math.max(-height, Math.min(MAX_SCROLL_EXTENT_PX - height, top));
    }
    const column = this.#gridColumns ? index % this.#gridColumns : 0;
    const isActive = index === activeIndex;
    const isRowMode = this.itemRole === 'row';
    const transparent = this.#composition.profile !== undefined;
    const group = transparent ? undefined : this.normalizedGroups[this.#groupCountThrough(index) - 1];
    const description = group && this.#groupLabel(group);
    return html`<div
        part="row"
        ${ref(element => {
          if (!element) {
            this.#rowElements.delete(identity);
            return;
          }
          this.#rowElements.set(identity, element as HTMLElement);
          this.#rowIdentityByElement.set(element, identity);
        })}
        role=${transparent ? 'presentation' : isRowMode ? 'row' : 'listitem'}
        aria-description=${description || nothing}
        data-row-key=${domKeyToken(key)}
        data-row-index=${index}
        aria-setsize=${transparent || isRowMode ? nothing : total}
        aria-posinset=${transparent || isRowMode ? nothing : index + 1}
        aria-rowindex=${!transparent && isRowMode ? this.#computedAriaRowIndex(index) : nothing}
        aria-current=${transparent ? nothing : isActive ? 'true' : 'false'}
        style=${styleMap({
          transform: `translateY(${top}px)`,
          inlineSize: this.#gridColumns ? `calc(${100 / this.#gridColumns}% - ${this.#gridInlineGap * ((this.#gridColumns - 1) / this.#gridColumns)}px)` : undefined,
          insetInlineStart: this.#gridColumns ? `calc(${column * 100 / this.#gridColumns}% + ${this.#gridInlineGap * (column / this.#gridColumns)}px)` : undefined,
          blockSize: this.#gridColumns ? `${this.#fixedRowHeight}px` : undefined,
          '--_lr-virtual-list-row-offset': `${top}px`,
        })}
      >${this.#projectionActive
          ? html`<slot ?data-gallery-cell=${this.#gridColumns > 0} name=${this.#rowSlotName(identity)}></slot>`
          : this.renderItem(item, index)}</div>`;
  }

  /** Normalizes group definitions only when their inputs change. */
  private recomputeGroups(): void {
    this.#groupPrefixDirty = true;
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
          startIndex.value >= this.#itemCount ||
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
    this.#normalizedGroupByIndex.clear();
    for (const group of this.normalizedGroups)
      this.#normalizedGroupByIndex.set(group.startIndex, group);
  }

  #groupLabel(group: LyraVirtualListGroup): string {
    return group.label ?? (typeof group.key === 'number' ? this.formatLocaleNumber(group.key) : group.key);
  }

  #renderGroups(anchor: number | null): TemplateResult[] {
    return (
      this.normalizedGroups
        // Window markers too, keeping DOM size bounded even with one group per row.
        .slice(this.#groupCountThrough(this.renderStart - 1), this.#groupCountThrough(this.renderEnd))
        // An empty label marks an anchor whose host supplies the header.
        .filter((group) => group.label !== '')
        .map(
          (group) => html`<div
              part="group"
              role="presentation"
              aria-hidden=${this.#composition.profile ? nothing : 'true'}
              ${ref(element => { if (element) this.#groupElements.set(group.startIndex, element as HTMLElement); else this.#groupElements.delete(group.startIndex); })}
              data-group-index=${group.startIndex}
              style=${styleMap({
                transform: `translateY(${this.#physicalRowOffset(this.#groupTopAt(group.startIndex), anchor)}px)`,
              })}
            >${this.#groupLabel(group)}</div>`
        )
    );
  }

  /**
   * Pin the last group at or above the band and shift it by the next header's overlap. Before the
   * first group, keep the band hidden but measurable so the first `active-item-id` or
   * `scrollToIndex` jump clears it.
   */
  #currentStickyGroup(): {
    group: LyraVirtualListGroup;
    shift: number;
    active: boolean;
  } | null {
    const groups = this.normalizedGroups;
    if (groups.length === 0) return null;
    const scrollTop = this.stickyOffset > 0 ? this.stickyLine : this.containerScrollTop;
    let low = 0;
    let high = groups.length - 1;
    let current = -1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (this.#groupTopAt(groups[middle]!.startIndex) <= scrollTop) {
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
      const distance = this.#groupTopAt(next.startIndex) - scrollTop;
      if (distance < this.stickyHeight)
        shift = Math.min(0, distance - this.stickyHeight);
    }
    return { group: groups[current]!, shift, active: true }; // safe: 0 <= current < groups.length (set in the loop above)
  }

  #renderStickyLayer(): TemplateResult | typeof nothing {
    const render = this.renderStickyGroup;
    if (!render) return nothing;
    const state = this.#currentStickyGroup();
    if (!state) return nothing;
    return html`<div
        part="sticky-group"
        ${ref(element => { this.#stickyElement = element as HTMLElement | undefined; })}
        aria-hidden="true"
        inert
        ?data-inactive=${!state.active}
        style=${styleMap(state.shift !== 0 ? { transform: `translateY(${state.shift}px)` } : {})}
      >${render(state.group)}</div>`;
  }

  /** `inert` handles focus and activation without traversing caller content. */
  #syncStickyOverlay(): void {
    const overlay = this.#stickyElement;
    if (overlay !== this.#observedSticky) {
      if (this.#observedSticky)
        this.#stickyResizeObserver?.unobserve(this.#observedSticky);
      this.#observedSticky = overlay ?? undefined;
      if (overlay) this.#stickyResizeObserver?.observe(overlay);
    }
  }

  #onStickyResized = (entries: ResizeObserverEntry[]): void => {
    const entry = entries.find(entry => entry.target === this.#observedSticky);
    if (!entry) return;
    this.#beginResizeDelivery();
    const height =
      entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
    if (Math.abs(this.stickyHeight - height) > 0.5) this.stickyHeight = height;
  };

  override render(): TemplateResult {
    const n = this.#itemCount;
    const logicalHeight = this.#offsetAt(n);
    const totalHeight = Math.min(MAX_SCROLL_EXTENT_PX, logicalHeight);
    const scale = this.scrollGeometry.scrollScale(this.viewportHeight, logicalHeight);
    const anchor = this.scrollGeometry.physicalRowAnchor(scale, this.containerScrollTop);
    if (logicalHeight > MAX_SCROLL_EXTENT_PX) devWarnOnce('virtual-list-scroll-scaling',
      'Virtual list scroll travel is scaled to fit browser layout limits; row sizes and public offsets remain in logical pixels.');
    // Share each `repeat()` key with both row templates to avoid extra identity lookups.
    const windowed: { item: T; index: number; identity: string; key: VirtualListKey }[] = [];
    const add = (i: number): void => {
      const item = this.#itemAt(i);
      const key = isIndexedSource(this.#effectiveSource) ? this.#keyOf(item, i) : this.#rowKeys[i] ?? this.#keyOf(item, i);
      const identity = isIndexedSource(this.#effectiveSource) ? rowIdentity(domKeyToken(key), i) : this.identityAt(i, item);
      windowed.push({ item, index: i, identity, key });
    };
    const pinned = (this.#pinnedRow = this.#focusedRowOutsideWindow());
    this.#composition.profile?.beforeRender?.(Object.freeze({
      start: this.renderStart,
      endExclusive: Math.max(this.renderStart, this.renderEnd + 1),
      pinnedIndex: pinned >= 0 ? pinned : null,
    }));
    if (pinned >= 0 && pinned < this.renderStart) add(pinned);
    for (let i = this.renderStart; i <= this.renderEnd; i++) add(i);
    if (pinned > this.renderEnd) add(pinned);
    this.#renderedWindow = windowed;
    const isRowMode = this.itemRole === 'row';
    const transparent = this.#composition.profile !== undefined;
    // Native scroll targets reserve the sticky band even while no group is pinned.
    const stickyInset = this.#hasStickyLayer ? this.stickyHeight + this.stickyOffset : 0;
    const activeIndex = this.#activeIndex;
    // An external scrollport owns keyboard scrolling and its focus affordance.
    const isExternallyScrolled = this.scrollGeometry.externalScroller !== undefined;

    // Keep bindings flush. Preserved whitespace would turn indentation into blank lines.
    return html`<div
        part="base"
        role=${transparent ? 'presentation' : isRowMode ? 'rowgroup' : 'list'}
        ?data-external-scroll=${isExternallyScrolled}
        ?data-lr-no-top-layer=${this.noTopLayer}
        tabindex=${transparent || isExternallyScrolled ? nothing : '0'}
        style=${styleMap(stickyInset > 0 ? { 'scroll-padding-block-start': `${stickyInset}px` } : {})}
        aria-label=${transparent ? nothing : this.getAttribute('aria-label') === '' ? '' : resolveAccessibleName(this) ?? nothing}
        aria-busy=${transparent ? nothing : this.loading ? 'true' : 'false'}
        @focusout=${this.#onFocusOut}
      ><div
          part="spacer"
          data-item-count=${n}
          role=${transparent || isRowMode ? 'presentation' : nothing}
          style=${styleMap({ height: `${totalHeight}px` })}
        >${this.#renderGroups(anchor)}${repeat(
            windowed,
            (w) => w.identity,
            (w) => this.#renderRow(w.item, w.index, n, activeIndex, w.identity, w.key, anchor)
          )}${this.#renderStickyLayer()}</div
      ></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-virtual-list': LyraVirtualList;
  }
}
