import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { devWarnOnce } from '../../../internal/dev-warning.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { VirtualListCompositionController } from '../../../internal/virtual-list-composition.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { ref } from 'lit/directives/ref.js';
import { keyedContent } from '../../../internal/keyed-content.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { literalSetConverter, blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { RowSlotPool } from './row-slot-pool.js';
import { VIRTUAL_LIST_ROW_ATTRIBUTE } from './virtual-list-attributes.js';
export { VIRTUAL_LIST_ROW_ATTRIBUTE, VIRTUAL_LIST_STICKY_ATTRIBUTE } from './virtual-list-attributes.js';
/** Largest accepted overscan on either side of the visible range. */
export const MAX_OVERSCAN_ROWS = 100;
import { motionScrollBehavior } from '../../../internal/motion.js';
import { clampIndex, finiteAdd, finiteCount, finiteInteger, finiteNumber } from '../../../internal/numbers.js';
import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import {
  holdsActiveItem,
  provideActiveItemHold,
  wantsActiveItemHold,
} from '../../../internal/active-item-hold.js';
import { styles } from './virtual-list.styles.js';
import {
  contentInlineSize,
  MAX_SCROLL_EXTENT_PX,
  VirtualListScroll,
} from './virtual-list-scroll.js';
import {
  virtualListGroupsChanged,
  EMPTY_ITEMS,
  resolveVirtualListSource,
} from './virtual-list-source.js';
import { VirtualListGroupsController } from './virtual-list-groups.js';
import {
  VirtualListProjectionController,
  type RenderedWindowEntry,
} from './virtual-list-projection.js';
import {
  DEFAULT_ROW_ESTIMATE_PX,
  domKeyToken,
  isIndexedSource,
  type PackedOffsetBuffer,
  rowIdentity,
  samePrefix,
  sameSequence,
  VirtualListMeasurementsController,
  type VirtualListKey,
} from './virtual-list-measurements.js';
import { OwnScrollWatch } from './virtual-list-own-scroll.js';
import { VirtualListViewportWatch } from './virtual-list-viewport.js';
import type {
  LyraVirtualListRange,
  LyraVirtualListGroup,
  LyraVirtualListItemRole,
  LyraVirtualListRowProjection,
  LyraVirtualListRowHeight,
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

const DEFAULT_OVERSCAN_ROWS = 6;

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
  'shadow',
);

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

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
const EMPTY_STYLE_MAP: Readonly<Record<string, never>> = Object.freeze({});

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
 * page flow. Keyed or grouped array sources use a cumulative offsets cache; uniform unkeyed
 * fixed-height arrays and count/index sources compute offsets arithmetically in O(1) without
 * synthesizing count-sized key or offset arrays:
 * - **`row-height="auto"` (default).** Each currently-rendered row is
 *   watched by a `ResizeObserver`; its real height lands in a per-key
 *   `Map`, and any row not yet measured contributes `DEFAULT_ROW_ESTIMATE_PX`
 *   until it has been.
 * - **Fixed numeric `row-height`.** No measurement needed — the offset is `i * rowHeightPx` for an
 *   indexed source or an unkeyed, ungrouped array, while keyed or grouped arrays retain the cached
 *   cumulative path.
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
 * Pure scroll frames that stay inside the already-rendered overscan window, sticky band state,
 * pinned focus row, and scroll-scale anchor skip Lit re-renders completely while still emitting
 * `lr-virtual-scroll`, `lr-visible-range-change`, and `lr-load-more` as ranges cross boundaries.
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
 * alongside a real `listbox`. `aria-setsize`/`aria-posinset`
 * are computed from the row's real index in the full effective source (not its
 * position among the currently-rendered DOM window). `[part="base"]` itself
 * carries `tabindex="0"` when self-scrolled so keyboard users can reach and scroll it.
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
 * (the default) renders no overlay element at all. The overlay is strictly presentational
 * (`aria-hidden`, `inert`, pointer-transparent), never measured as a row or marker, and reserves
 * `scroll-padding-block-start` on `[part="base"]`. Under an external `scrollElement`,
 * `--lr-virtual-list-sticky-header-offset` pins the band below an application's own sticky bar.
 *
 * **Position queries.** `offsetForIndex(index)` and `indexAtOffset(px)` expose the windowing math
 * itself: they translate between an item index and its logical pixel offset. Above 8,000,000 pixels,
 * scrollbar travel is scaled below browser layout limits, while visible row heights stay unchanged.
 *
 * **External scroll container.** `scrollElement` points the whole windowing loop at an ancestor
 * element (or the `Window`) that already owns a scrollbar. Every list-coordinate API keeps answering
 * in the list's own offsets.
 *
 * **Programmatic scrolling.** `scrollToIndex()` is the public counterpart to `active-item-id`'s
 * automatic scroll-into-view.
 *
 * **`item-role="row"` mode.** Additive to the default `'listitem'` mapping above: `[part="base"]`
 * becomes `role="rowgroup"`, `[part="spacer"]` becomes `role="presentation"`, and each row becomes
 * `role="row"` with `aria-rowindex` (the row's 1-based index plus `row-index-offset`) instead of
 * `aria-setsize`/`aria-posinset`.
 *
 * Public collection properties take bounded (10,000 entries, 50,000 nested values), clone-owned
 * readonly snapshots; use an indexed `source` beyond that. The row holding focus stays mounted
 * outside the window until focus leaves it.
 *
 * @customElement lr-virtual-list
 * @event lr-load-more - Fired once per approach to the bottom of the list while `has-more` is true and `loading` is false.
 * @event lr-visible-range-change - `detail: { start, end }` (see `LyraVirtualListRange`) — the current visible (non-overscanned) item index range, fired only when it actually changes.
 * @event lr-virtual-scroll - `detail: { scrollTop, viewportHeight }` (see `LyraVirtualListScroll`) — the scroll container moved in the list's own offset space.
 * @csspart base - The scrollable container (`role="list"`), or full-extent container under an external `scrollElement`.
 * @csspart spacer - The full-content-height inner element that gives the container its true scrollable extent.
 * @csspart group - A positioned group label. Not rendered for a `groups` entry whose `label` is the empty string.
 * @csspart sticky-group - The pinned copy of the current group, rendered only while `renderStickyGroup` is set. Always `aria-hidden`, `inert`, and pointer-transparent.
 * @csspart row - One rendered row's absolutely-positioned wrapper (`role="listitem"`).
 * @cssprop [--lr-virtual-list-row-mark-bg=revert] - Background for `<mark>` inside callback content marked with `data-lr-virtual-list-mark`.
 * @cssprop [--lr-virtual-list-row-mark-color=revert] - Foreground for opted-in row marks.
 * @cssprop [--lr-virtual-list-row-mark-radius=0] - Corner radius for opted-in row marks.
 * @cssprop [--lr-virtual-list-row-mark-padding=0] - Padding for opted-in row marks.
 * @cssprop [--lr-virtual-list-row-link-color=revert] - Anchor color inside callback content marked with `data-lr-virtual-list-link`.
 * @cssprop [--lr-virtual-list-sticky-group-bg=var(--lr-color-surface)] - Background of the pinned `sticky-group` overlay.
 * @cssprop [--lr-virtual-list-sticky-header-offset=0] - Distance the `sticky-group` band pins below the top of an external `scrollElement` (or the `Window`). Ignored while self-scrolled.
 * @cssprop [--lr-virtual-list-height=var(--lr-size-24rem)] - The scroll viewport's height. Ignored while `scrollElement` names an external scroller.
 * @cssprop [--lr-virtual-list-active-row-bg=color-mix(in srgb, currentColor 8%, transparent)] - Background of the row matching `active-item-id` (`aria-current="true"`).
 * @cssprop [--lr-virtual-list-hover-outline-width=var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))] - Outline width of the mouse-hover preview on `[part="base"]`.
 * @cssprop [--lr-virtual-list-hover-outline-style=solid] - Outline style of the mouse-hover preview on `[part="base"]`.
 * @cssprop [--lr-virtual-list-hover-outline-color=var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border-strong))] - Outline color of the mouse-hover preview on `[part="base"]`.
 * @cssprop [--lr-virtual-list-hover-outline-offset=calc(-1 * var(--lr-border-width-thin))] - Inward offset of the mouse-hover preview on `[part="base"]`.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width honored by the `base` scroll viewport.
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level scrollbar gutter honored by the `base` scroll viewport.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then track) honored by `base` scroll viewport.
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
  protected static override readonly identityCollectionObjectProperties = Object.freeze(['source']);

  static override styles = [LyraElement.styles, styles];

  /** The full (non-windowed) item collection. Preserved as the array-compatible source when `source` is unset. */
  @property({ attribute: false }) items: readonly T[] = [];

  /** A readonly array or count/index-backed collection. Takes precedence over `items` when set. */
  @property({ attribute: false }) source?: LyraVirtualListSource<T>;

  /** Renders one row's content inside this component's shadow root, or into light DOM under `row-projection="light"`. */
  @property({ attribute: false }) renderItem: (item: T, index: number) => unknown = () => nothing;

  /** Derives a row's stable `repeat()` key. Falls back to the item's index when omitted. Rows with
   *  different keys never share content elements, so the state of one row cannot appear in another. */
  @property({ attribute: false }) keyFunction?:
    | ((item: T, index: number) => string | number)
    | undefined;

  /** Measured group markers inserted immediately before their first row's `startIndex`. */
  @property({ attribute: false, hasChanged: virtualListGroupsChanged })
  groups?: readonly LyraVirtualListGroup[];

  /** Renders the pinned copy of whichever `groups` entry the viewport is currently inside. */
  @property({ attribute: false }) renderStickyGroup?: (group: LyraVirtualListGroup) => unknown;

  /** `'auto'` (default) measures each row's real height via `ResizeObserver`; a positive number fixes every row to that many pixels.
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

  /** Number of equal-width cells per visual row (1–64), or auto to fit min-cell-width. */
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

  /** `'listitem'` (default) or `'row'` for table semantics. Not reflected.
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

  /** Where `renderItem`'s output is instantiated: `'shadow'` (default) or `'light'`. Not reflected. */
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

  /** Added to a row's 1-based index to compute `aria-rowindex` in `item-role="row"` mode. */
  @property({ converter: blankNumberConverter(0), attribute: 'row-index-offset' }) rowIndexOffset = 0;

  /** Extra rows rendered beyond the visible viewport on each side (0–`MAX_OVERSCAN_ROWS`). */
  // numeric-guard-exempt: every read goes through normalizeOverscan(), which maps a non-finite value to the default and bounds the rest.
  @property({ converter: overscanConverter }) overscan = DEFAULT_OVERSCAN_ROWS;

  /** When set and matching a row's typed key, that row is scrolled into view on change. */
  @property({ attribute: 'active-item-id', converter: declaredDefaultConverter('') }) activeItemId: VirtualListKey | '' = ''; // oxlint-disable-line typescript/no-redundant-type-constituents -- `''` is the documented "no active item" value

  /** Marks the list as busy: sets `aria-busy` and suppresses `lr-load-more`. */
  @property({ type: Boolean, reflect: true }) loading = false;

  /** When true, scrolling near the bottom fires `lr-load-more`. */
  @property({ type: Boolean, attribute: 'has-more', reflect: true }) hasMore = false;

  /** Optional ancestor element or `Window` that owns the scrollbar for page-level scrolling. */
  @property({ attribute: false }) scrollElement?: Element | Window;

  /** The real scroll container (`[part="base"]`), or `undefined` until the first render. */
  get scrollContainer(): HTMLElement | undefined {
    return this.#cachedPart('base');
  }

  readonly #partCache = new Map<string, HTMLElement>();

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

  /** The currently mounted shadow `[part="row"]` wrappers, in item order. */
  get renderedRows(): HTMLElement[] {
    const root = this.renderRoot as ParentNode | undefined;
    return root ? [...root.querySelectorAll<HTMLElement>('[part="row"]')] : [];
  }

  /** The projected light-DOM row wrappers (`[data-lr-virtual-list-row]`) in `row-projection="light"` mode. */
  get projectedRows(): HTMLElement[] {
    const rows: HTMLElement[] = [];
    for (const child of this.children) {
      if (child.hasAttribute(VIRTUAL_LIST_ROW_ATTRIBUTE)) rows.push(child as HTMLElement);
    }
    return rows;
  }

  /** @internal */
  protected readonly scrollGeometry = new VirtualListScroll(
    this,
    () => this.#cachedPart('spacer'),
    () => this.#measurements.offsetAt(this.#itemCount),
  );

  // @renderController VirtualListGroupsController
  readonly #groups = new VirtualListGroupsController(this, {
    hasExternalScroller: () => this.scrollGeometry.externalScroller !== undefined,
    isTransparentComposition: () => this.#composition.profile !== undefined,
    formatLocaleNumber: (value) => this.formatLocaleNumber(value),
    groupTopAt: (index) => this.#measurements.groupTopAt(index),
    physicalRowOffset: (logical, anchor) => this.#physicalRowOffset(logical, anchor),
    onStickyHeightChanged: (height) => { this.stickyHeight = height; this.#resolveStickyOffset(); },
    onBeginResizeDelivery: () => this.#measurements.beginResizeDelivery(),
  });

  readonly #measurements = new VirtualListMeasurementsController<T>(this, {
    effectiveSource: () => this.#effectiveSource,
    itemCount: () => this.#itemCount,
    itemAt: (index) => this.#itemAt(index),
    keyOf: (item, index) => this.#keyOf(item, index),
    gridColumns: () => this.#gridColumns,
    gridGap: () => this.#gridGap,
    hasGroups: () => this.#groups.normalizedGroupByIndex.size > 0,
    hasGroupAt: (index) => this.#groups.normalizedGroupByIndex.has(index),
    groupHeightAt: (index) => this.groupHeightAt(index),
    groupContributionThrough: (index) => this.groupContributionThrough(index),
    groupPrefixDirty: () => this.#groups.groupPrefixDirty,
    clearGroupPrefixDirty: () => { this.#groups.groupPrefixDirty = false; },
    markGroupPrefixDirty: () => { this.#groups.groupPrefixDirty = true; },
    recomputeGroupHeightPrefix: () => this.recomputeGroupHeightPrefix(),
    measuredGroupHeights: () => this.#groups.measuredGroupHeights,
    scrollContainer: () => this.scrollContainer,
    rawScrollTop: () =>
      this.scrollGeometry.readScrollMetrics()?.rawScrollTop ?? this.#containerScrollTop,
    isSmoothScrollPending: () => this.#scrollAdjustmentDeferred,
    isJumpDeferPending: () => this.#jumpDefer.pending,
    anchorScroll: (nextScrollTop) => this.#anchorScroll(nextScrollTop),
    commitHeightMeasurements: (base, oldScrollTop, scrollAdjustment) =>
      this.#commitHeightMeasurements(base, oldScrollTop, scrollAdjustment),
    flushPendingViewportWidth: () => {
      const width = this.#viewport.takePendingWidth();
      if (width !== undefined) this.viewportWidth = width;
    },
    onHostIdentityAt: (index) => this.identityAt(index),
  });

  readonly #projection = new VirtualListProjectionController<T>(this, {
    itemCount: () => this.#itemCount,
    isIndexed: () => isIndexedSource(this.#effectiveSource),
    isUniformUnkeyed: () => this.#measurements.uniformUnkeyed,
    itemAt: (index) => this.#itemAt(index),
    keyOf: (item, index) => this.#keyOf(item, index),
    indexByIdentity: (identity) => this.#measurements.identityIndices.get(identity),
    renderRange: () => [this.renderStart, this.renderEnd] as const,
  });

  // Non-reactive scroll position and sticky line avoid full Lit re-renders on pure scroll frames
  // when the rendered window, pinned row, scroll anchor, and sticky header state are unchanged.
  #containerScrollTop = 0;
  #stickyLine = 0;
  #lastRenderedStart = 0;
  #lastRenderedEnd = -1;
  #lastRenderedPinned = -1;
  #lastRenderedAnchor: number | null = null;
  #lastRenderedStickyKey = '';

  /** Not reactive: a new height renders only when it changes the rendered window. */
  protected viewportHeight = 0;
  protected renderUnmeasuredWindow = true;

  private compositionVersion = 0;
  private compositionScrollTarget?: number;
  readonly #composition = new VirtualListCompositionController(this, () => {
    const previous = this.compositionVersion;
    this.compositionVersion++;
    if (!this.#composition.profile) this.compositionScrollTarget = undefined;
    this.requestUpdate('compositionVersion', previous);
  });

  protected renderStart = 0;
  protected renderEnd = -1;
  #pinnedRow = -1;
  #renderedWindow: readonly RenderedWindowEntry<T>[] = [];
  #rowElements = new Map<string, HTMLElement>();
  readonly #slots = new RowSlotPool();
  /** Rows have keys of their own: a recycled wrapper then gets new content for another key. */
  #keyedContent = false;

  readonly #releaseRowProjection = (): void => {
    this.#projection.projectionDeferred = false;
    super.requestUpdate();
  };
  protected visibleStart = 0;
  protected visibleEnd = -1;
  #lastEmittedStart = -1;
  #lastEmittedEnd = -1;
  /** End of the rows asked for. */
  #loadMoreEnd = '';
  #loadMoreItemCount = 0;
  protected pendingScrollCorrection?: {
    identity: string;
    /** The row is a placeholder, so neither its key nor its height is final. */
    loading: boolean;
    index: number;
    align: 'start' | 'end' | 'auto';
    source: LyraVirtualListSource<T>;
    keyFunction?: (item: T, index: number) => string | number;
    activeItemId?: VirtualListKey;
    lastMeasurementGeneration: number;
    /** The list has no layout box yet. */
    waitsForBox?: boolean;
    /** The place of the row is final, so the jump is only kept in case the browser drops its scroll. */
    recovery?: boolean;
  };
  protected measurementGeneration = 0;
  readonly #smoothScrollWait = new OwnedTimeout(this);
  /** Firefox renders no frame while nothing on the page changes, so a wait for still frames asks for them. */
  readonly #stillFrame = new OwnedFrame(this);
  readonly #jumpDefer = new OwnedFrame(this);
  readonly #hiddenJumpFrame = new OwnedFrame(this);
  #isFirstUpdate = true;

  get #waitsForSmoothScroll(): boolean {
    return this.#smoothScrollWait.pending || this.#stillFrame.pending;
  }

  get #scrollAdjustmentDeferred(): boolean {
    return this.#waitsForSmoothScroll || this.#jumpDefer.pending;
  }

  @state() private stickyHeight = 0;
  @state() private stickyOffset = 0;

  #stickyResizeObserver?: ResizeObserver;
  readonly #scrollFrame = new OwnedFrame(this);
  #externalMetricsPending = false;
  #ownerRealmGeneration = 0;
  #scrollMetricsRefreshPending = false;

  #activeIndexFor?: LyraVirtualListSource<T>;
  #activeIndexForLength = -1;
  #activeIndexForId: VirtualListKey = '';
  #activeIndexForKeyFn?: (item: T, index: number) => string | number;
  #activeIndexCache = -1;

  // Measurement test accessors.
  /** @internal */
  protected get offsetIndex(): PackedOffsetBuffer {
    return this.#measurements.offsetIndex;
  }
  /** @internal */
  protected get rowIdentities(): string[] {
    return this.#measurements.rowIdentities;
  }
  /** @internal */
  protected get measuredHeights(): Map<string, number> {
    return this.#measurements.measuredHeights;
  }
  /** @internal */
  protected get measuredIndices(): Map<string, number> {
    return this.#measurements.measuredIndices;
  }
  /** @internal */
  protected get pendingRowMeasurements(): Map<string, { index: number; height: number }> {
    return this.#measurements.pendingRowMeasurements;
  }
  /** @internal */
  protected get observedRows(): Map<string, HTMLElement> {
    return this.#measurements.observedRows;
  }
  /** @internal */
  protected get observedGroups(): Map<number, HTMLElement> {
    return this.#measurements.observedGroups;
  }
  /** @internal */
  protected get rowResizeObserver(): ResizeObserver | undefined {
    return this.#measurements.rowResizeObserver;
  }
  protected set rowResizeObserver(value: ResizeObserver | undefined) {
    this.#measurements.rowResizeObserver = value;
  }
  /** @internal */
  protected get groupResizeObserver(): ResizeObserver | undefined {
    return this.#measurements.groupResizeObserver;
  }
  protected set groupResizeObserver(value: ResizeObserver | undefined) {
    this.#measurements.groupResizeObserver = value;
  }
  /** @internal */
  protected get normalizedGroups(): readonly LyraVirtualListGroup[] {
    return this.#groups.normalizedGroups;
  }
  /** @internal */
  protected recomputeOffsets(): void {
    this.#measurements.recomputeOffsets();
  }
  /** @internal */
  protected recomputeGroups(): void {
    this.#groups.recomputeGroups(this.groups, this.#itemCount);
  }
  /** @internal */
  protected recomputeGroupHeightPrefix(): void {
    this.#groups.recomputeGroupHeightPrefix();
  }
  /** @internal */
  protected groupHeightAt(index: number): number {
    return this.#groups.groupHeightAt(index);
  }
  /** @internal */
  protected groupContributionThrough(index: number): number {
    return this.#groups.groupContributionThrough(index);
  }
  /** @internal */
  protected indexedOffsetForIndex(index: number): number {
    return this.#measurements.indexedOffsetForIndex(index);
  }
  /** @internal */
  protected identityAt(index: number, item?: T): string {
    return this.#measurements.identityAt(index, item, arguments.length >= 2);
  }
  /** @internal */
  protected rowHeightAt(index: number): number {
    return this.#measurements.rowHeightAt(index);
  }
  /** @internal */
  protected onRowsResized = (entries: ResizeObserverEntry[]): void => {
    this.#measurements.onRowsResized(entries);
  };
  /** @internal */
  protected applyPendingRowMeasurements(): void {
    this.#measurements.applyPendingRowMeasurements();
  }

  readonly #viewport = new VirtualListViewportWatch(this, this.scrollGeometry, {
    currentWork: () => {
      const ownerDocument = this.ownerDocument;
      const generation = this.#ownerRealmGeneration;
      return () => this.#isCurrentOwnerWork(ownerDocument, generation);
    },
    tracksWidth: () => this.#needsViewportWidth(),
    width: () => this.viewportWidth,
    onWidth: (width) => { this.viewportWidth = width; },
    height: () => this.viewportHeight,
    onHeight: (height) => {
      const previousHeight = this.viewportHeight;
      this.viewportHeight = height;
      this.#replayHiddenJump(previousHeight);
      this.#handleScrollPositionChange(false);
    },
    beginResizeDelivery: () => this.#measurements.beginResizeDelivery(),
    syncMetrics: () => this.syncExternalScrollMetrics(),
    onDetach: () => {
      this.#cancelSmoothWait();
      this.#jumpDefer.cancel();
      this.#ownScroll.detach();
    },
    onScroll: (event) => this.#onScroll(event),
    onUserScrollIntent: (event) => this.#onUserScrollIntent(event),
    onFocusIn: (event) => this.#onFocusIn(event),
  });

  #physicalRowOffset(logical: number, anchor: number | null): number {
    return anchor === null ? logical : anchor + logical - this.#containerScrollTop;
  }

  /** @internal */
  protected applyScrollPosition(top: number, behavior?: ScrollBehavior): void {
    if (this.scrollGeometry.applyScrollPosition(top, behavior)) {
      this.#scheduleScrollMetricsRefresh();
    }
  }

  /** A position for rows that grew above the view, still to be reached once the list is taller, and
   *  the scroller's position until then. */
  #cappedAnchor?: { target: number; from: number | undefined } | undefined;

  #cancelJumpDefer(): void {
    if (!this.#jumpDefer.pending) return;
    this.#jumpDefer.cancel();
    if (
      this.#measurements.pendingRowMeasurements.size > 0 ||
      this.#measurements.pendingGroupMeasurements.size > 0
    ) {
      this.#measurements.beginResizeDelivery();
    }
  }

  /** A jump keeps correcting its position while rows are measured. It ends when it is settled, when
   *  the reader or the application scrolls, when its row or data goes away, on a disconnect, and
   *  when a newer jump replaces it. */
  #endJump(): void {
    this.pendingScrollCorrection = undefined;
    this.#cancelJumpDefer();
    this.#ownScroll.clear();
    this.#releaseSpacer();
    // The same events end a position that waits for the list to get taller.
    this.#cappedAnchor = undefined;
  }

  #awaitingGalleryWidth(): boolean {
    return this.#gridColumns > 0 && (!this.viewportWidth || this.#hiddenJumpFrame.pending ||
      this.#viewport.widthChanging || (this.#isFirstUpdate && this.isUpdatePending));
  }

  #waitForBox(): void {
    // When the list returns at the same size its observer stays silent. In a gallery let the
    // observer report a fractional width first: rounding up can add a column.
    const replay = () => {
      if (this.#awaitingGalleryWidth()) return;
      if (this.#firstJump) this.#runFirstJump();
      else this.#replayHiddenJump(this.viewportHeight);
    };
    this.#hiddenJumpFrame.schedule(this.#gridColumns ? () => this.#hiddenJumpFrame.schedule(replay) : replay);
  }

  /** A list without a box cannot scroll: a jump made meanwhile is carried out once it is shown. */
  #replayHiddenJump(previousHeight: number): void {
    const pending = this.pendingScrollCorrection;
    if (!pending || this.viewportHeight <= 0) return;
    if (pending.waitsForBox ? this.scrollGeometry.hidden : previousHeight > 0) return;
    if (this.#awaitingGalleryWidth()) return;
    if (pending.waitsForBox && this.#ownScroll.movedWhileWaiting()) {
      this.#endReplacedJump();
      return;
    }
    pending.waitsForBox = false;
    this.#ownScroll.clear();
    this.measurementGeneration += 1;
    super.requestUpdate();
  }

  readonly #ownScroll = new OwnScrollWatch(
    this.scrollGeometry,
    (index) => this.#rowElements.get(this.identityAt(index)) ?? this.#rowElements.values().next().value,
  );

  #releaseSpacer(): boolean {
    const held = this.#ownScroll.releaseHeight();
    if (held) super.requestUpdate();
    return held;
  }

  readonly #lateStepFrame = new OwnedFrame(this);

  #deferJump(frames: number): void {
    this.#jumpDefer.schedule(() => {
      if (frames > 1) this.#deferJump(frames - 1);
      else {
        this.#measurements.applyPendingRowMeasurements();
        this.#measurements.applyPendingGroupMeasurements();
        if (!this.#measurements.offsetsDirty) this.maybeCorrectPendingScroll();
      }
    });
  }

  #recordOwnScroll(index: number, smooth: boolean, correction = false): void {
    this.#ownScroll.sent(index, smooth, correction);
    if (!this.#ownScroll.smooth) this.#releaseSpacer();
    this.#cancelJumpDefer();
    if (this.#ownScroll.smooth) this.#waitForSmoothScroll();
    else if (!correction && this.scrollGeometry.smoothByDefault) {
      // A scrollTop assignment under CSS smooth scrolling only moves on a later frame.
      this.#deferJump(2);
    }
    if (this.#ownScroll.hasSlack) {
      this.#lateStepFrame.schedule(() => this.#ownScroll.finishLateStep(index));
    }
  }

  /** Focus makes the browser scroll by itself, in WebKit a little later. The event of a move from one
   *  row to another does not leave the shadow root. */
  readonly #onFocusIn = (event: Event): void => {
    const pending = this.pendingScrollCorrection;
    const row = pending && this.#rowElements.get(pending.identity);
    if (!row) return;
    const path = event.composedPath();
    if (path.includes(row)) this.#ownScroll.focused = path[0] as HTMLElement;
  };

  /** The row a jump aims at, or -1 once it is gone. */
  #jumpIndex(pending: NonNullable<typeof this.pendingScrollCorrection>): number {
    const index =
      pending.activeItemId !== undefined
        ? this.#activeIndex
        : isIndexedSource(this.#effectiveSource) || this.#measurements.uniformUnkeyed
          ? pending.index
          : (this.#measurements.identityIndices.get(pending.identity) ?? -1);
    if (index < 0 || index >= this.#itemCount) return -1;
    const identity = this.identityAt(index);
    if (identity !== pending.identity) {
      // A row that was still loading gets its own key with its data.
      if (!pending.loading) return -1;
      pending.identity = identity;
    }
    pending.loading = this.#rowLoading(index);
    return index;
  }

  /** An indexed source that has not loaded a row yet answers with the row's index as its key, and
   *  does not find that key. Without `indexOfKey` the index can be the row's real key. */
  #rowLoading(index: number): boolean {
    const source = this.#effectiveSource;
    if (this.keyFunction || !isIndexedSource(source) || !source.keyAt || !source.indexOfKey) return false;
    return source.keyAt(index) === index && source.indexOfKey(index) !== index;
  }

  /** Ends a jump after which somebody else has scrolled, before the render that would hide that. */
  #endForeignJump(): boolean {
    const pending = this.pendingScrollCorrection;
    if (!pending || !this.#ownScroll.moved(pending.index)) return false;
    this.#waitForSmoothScroll();
    this.#endJumpBeforeRender();
    return true;
  }

  #endJumpBeforeRender(): void {
    // `updated()` repeats the range that a held row kept back.
    if (holdsActiveItem(this)) this.#lastEmittedStart = this.#lastEmittedEnd = -1;
    this.#endJump();
  }

  #anchorScroll(nextScrollTop: number): boolean {
    if (this.#endForeignJump()) return false;
    const pending = this.pendingScrollCorrection;
    // A measurement must not launch its own CSS animation.
    this.applyScrollPosition(nextScrollTop, this.scrollGeometry.smoothByDefault ? 'instant' : undefined);
    if (pending) this.#recordOwnScroll(pending.index, false, true);
    this.#containerScrollTop = Math.max(0, nextScrollTop);
    this.#noteRawScrollTop(nextScrollTop);
    return true;
  }

  #scheduleScrollMetricsRefresh(): void {
    if (this.#scrollMetricsRefreshPending) return;
    this.#scrollMetricsRefreshPending = true;
    const owner = this.ownerDocument.defaultView;
    queueMicrotask(() => {
      this.#scrollMetricsRefreshPending = false;
      if (this.isConnected && this.ownerDocument.defaultView === owner) {
        this.syncExternalScrollMetrics();
      }
    });
  }

  /** @internal Update only changed metrics to avoid a render loop. */
  protected syncExternalScrollMetrics(): void {
    const metrics = this.scrollGeometry.readScrollMetrics();
    if (!metrics) return;
    const previousScrollTop = this.#containerScrollTop;
    const previousStickyLine = this.#stickyLine;
    const previousHeight = this.viewportHeight;
    const resized = previousHeight !== metrics.viewportHeight;
    this.viewportHeight = metrics.viewportHeight;
    this.#replayHiddenJump(previousHeight);
    this.#containerScrollTop = metrics.scrollTop;
    this.#resolveStickyOffset();
    this.#noteRawScrollTop(metrics.rawScrollTop);
    if (resized || previousScrollTop !== this.#containerScrollTop || previousStickyLine !== this.#stickyLine) {
      this.#handleScrollPositionChange(false);
    }
  }

  #resolveStickyOffset(): void {
    const offset = this.#groups.readStickyOffset();
    if (this.stickyOffset === offset) return;
    this.stickyOffset = offset;
    const raw = this.scrollGeometry.readScrollMetrics()?.rawScrollTop;
    if (raw !== undefined) this.#noteRawScrollTop(raw);
  }

  #noteRawScrollTop(rawScrollTop: number): void {
    const line = Math.max(0, rawScrollTop + this.stickyOffset);
    if (this.#stickyLine !== line) this.#stickyLine = line;
  }

  #handleScrollPositionChange(emitScrollEvent: boolean): void {
    if (emitScrollEvent) {
      this.emit('lr-virtual-scroll', {
        scrollTop: this.#containerScrollTop,
        viewportHeight: this.viewportHeight,
      });
    }
    if (!this.isConnected || !this.hasUpdated || this.isUpdatePending) return;
    if (this.#measurements.offsetsDirty) {
      super.requestUpdate();
      return;
    }
    this.computeRange();
    this.#limitCompositionWindow();
    const logicalHeight = this.#measurements.offsetAt(this.#itemCount);
    const scale = this.scrollGeometry.scrollScale(this.viewportHeight, logicalHeight);
    const anchor = this.scrollGeometry.physicalRowAnchor(scale, this.#containerScrollTop);
    const pinned = this.#projection.focusedRowOutsideWindow();
    const stickyScrollTop = this.stickyOffset > 0 ? this.#stickyLine : this.#containerScrollTop;
    const stickyKey = this.#groups.stickySnapshotKey(stickyScrollTop, this.stickyHeight);
    if (
      this.renderStart !== this.#lastRenderedStart ||
      this.renderEnd !== this.#lastRenderedEnd ||
      anchor !== this.#lastRenderedAnchor ||
      pinned !== this.#lastRenderedPinned ||
      stickyKey !== this.#lastRenderedStickyKey
    ) {
      // Let updated() emit visible-range/load-more once the newly windowed rows exist in DOM.
      super.requestUpdate();
      return;
    }
    // Every visible row is already mounted in DOM; notify range/load-more without re-rendering.
    const ownerDocument = this.ownerDocument;
    const ownerGeneration = this.#ownerRealmGeneration;
    this.#emitRangeChangeIfNeeded();
    if (!this.#isCurrentOwnerWork(ownerDocument, ownerGeneration)) return;
    this.#maybeFireLoadMore();
  }

  #computedAriaRowIndex(index: number): number {
    return finiteInteger(
      finiteAdd(index + 1, finiteCount(this.rowIndexOffset)),
      1,
      1,
      Number.MAX_SAFE_INTEGER,
    );
  }

  get #activeIndex(): number {
    if (this.activeItemId === '') return -1;
    const source = this.#effectiveSource;
    const count = this.#itemCount;
    if (
      this.#activeIndexFor === source &&
      this.#activeIndexForLength === count &&
      Object.is(this.#activeIndexForId, this.activeItemId) &&
      this.#activeIndexForKeyFn === this.keyFunction
    ) {
      return this.#activeIndexCache;
    }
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
    this.#activeIndexCache = this.#measurements.resolveArrayActiveIndex(this.activeItemId, count);
    return this.#activeIndexCache;
  }

  #needsViewportWidth(): boolean {
    return this.columns === 'auto' || this.columns > 1;
  }

  #clearRowPool(): void {
    this.#slots.clear();
  }

  #syncRowElementMap(): void {
    if (this.#projection.active) return;
    this.#rowElements.clear();
    for (let i = 0; i < this.#renderedWindow.length; i += 1) {
      const entry = this.#renderedWindow[i]!;
      const el = this.#slots.element(entry.slotId);
      if (el) {
        this.#rowElements.set(entry.identity, el);
        this.#projection.recordRowIdentity(el, entry.identity);
      }
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    provideActiveItemHold(this, () => {
      const pending = this.pendingScrollCorrection;
      return pending?.activeItemId !== undefined && !pending.recovery;
    });
    if (this.ownerDocument.defaultView) {
      this.seedFirstRenderState(() => {
        this.renderUnmeasuredWindow = false;
        super.requestUpdate();
      });
      this.seedFirstRenderState(this.#releaseRowProjection);
      if (this.hasUpdated) this.#projection.projectionDeferred = false;
    }
    this.#resetOwnerRealmWork();
    const ownerDocument = this.ownerDocument;
    const ResizeObserverCtor = ownerDocument.defaultView?.ResizeObserver;
    if (ResizeObserverCtor) {
      const generation = this.#ownerRealmGeneration;
      const makeObserver = (
        getCurrent: () => ResizeObserver | undefined,
        deliver: (entries: ResizeObserverEntry[]) => void,
      ): ResizeObserver => {
        const observer = new ResizeObserverCtor((entries) => {
          if (getCurrent() === observer && this.#isCurrentOwnerWork(ownerDocument, generation)) {
            deliver(entries);
          }
        });
        return observer;
      };
      this.#measurements.rowResizeObserver = makeObserver(
        () => this.#measurements.rowResizeObserver,
        (entries) => this.onRowsResized(entries),
      );
      this.#measurements.groupResizeObserver = makeObserver(
        () => this.#measurements.groupResizeObserver,
        (entries) => this.#measurements.onGroupsResized(entries),
      );
      this.#stickyResizeObserver = makeObserver(
        () => this.#stickyResizeObserver,
        (entries) => this.#groups.onStickyResized(entries, this.stickyHeight),
      );
    }
    if (this.hasUpdated) {
      this.#projection.syncRowProjection(this.#renderedWindow);
      this.#syncRowElementMap();
      this.#viewport.attach();
      this.#ownScroll.reconnect();
      this.#runFirstJump();
      this.#measurements.syncRowObservers(this.#renderedWindow, this.#rowElements);
      this.#measurements.syncGroupObservers(this.#groups.groupElements);
      this.#groups.syncStickyOverlay(this.#stickyResizeObserver);
    }
  }

  override disconnectedCallback(): void {
    this.#projection.teardownRowProjection();
    this.#resetOwnerRealmWork();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.#projection.teardownRowProjection();
    this.#clearRowPool();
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
    this.#measurements.resetOwnerRealm();
    this.#stickyResizeObserver?.disconnect();
    this.#stickyResizeObserver = undefined;
    this.#groups.clearStickyObservation();
    this.#scrollFrame.cancel();
    this.#externalMetricsPending = false;
    this.#endJump();
    this.#viewport.reset();
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.#viewport.attach();
    if (this.isConnected) this.#runFirstJump();
  }

  private contentRefreshPending = false;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) this.contentRefreshPending = true;
    super.requestUpdate(...args);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.#projection.projectionDeferred && !this.hasUpdated && this.ownerDocument?.defaultView) {
      this.seedFirstRenderState(this.#releaseRowProjection);
    }
    this.#isFirstUpdate = !this.hasUpdated;
    const contentRefresh = this.contentRefreshPending;
    this.contentRefreshPending = false;
    if (contentRefresh || this.activeItemId === '') {
      this.#activeIndexFor = undefined;
      this.#activeIndexForKeyFn = undefined;
      this.#activeIndexForId = '';
    }
    if (changed.has('rowProjection')) this.#clearRowPool();
    if (changed.has('columns') && this.#needsViewportWidth() && this.viewportWidth === 0) {
      const base = this.scrollContainer;
      if (base) this.viewportWidth = contentInlineSize(base);
    }
    const replaced =
      (changed.has('items') && !sameSequence(changed.get('items'), this.items)) ||
      (changed.has('source') && !sameSequence(changed.get('source'), this.source));
    const sequence = contentRefresh || replaced;
    // A refresh of the same data measures its rows again, so a scroll that has not settled still
    // needs its correction. That checks the row it aims at.
    if (
      replaced ||
      changed.has('keyFunction') ||
      changed.has('rowHeight') ||
      changed.has('groups') ||
      changed.has('activeItemId') ||
      changed.has('scrollElement')
    ) {
      if (!this.#isFirstUpdate) this.#firstJump = undefined;
      this.#endJump();
      // The wait notes when the browser has stopped.
      if (this.#ownScroll.running) this.#waitForSmoothScroll();
      else this.#cancelSmoothWait();
    } else if (this.pendingScrollCorrection) {
      this.pendingScrollCorrection.source = this.#effectiveSource;
    }
    this.#measurements.appendIdentityStart = -1;
    const previous = changed.has('source') ? changed.get('source') : changed.get('items');
    const current = this.#effectiveSource;
    if (
      sequence &&
      isRuntimeArray(previous) &&
      isRuntimeArray(current) &&
      previous.length < current.length &&
      previous.length === this.#measurements.rowIdentities.length &&
      !changed.has('keyFunction') &&
      !changed.has('groups') &&
      !changed.has('rowHeight') &&
      samePrefix(previous, current, previous.length)
    ) {
      this.#measurements.appendIdentityStart = previous.length;
    }
    if (sequence || changed.has('keyFunction')) this.#measurements.identitiesDirty = true;
    if (sequence || changed.has('rowHeight') || changed.has('keyFunction') || changed.has('groups')) {
      this.#measurements.offsetsDirty = true;
      this.#measurements.offsetDirtyStart = Math.min(
        this.#measurements.offsetDirtyStart,
        this.#measurements.appendIdentityStart >= 0 ? this.#measurements.appendIdentityStart : 0,
      );
    }
    if (sequence) {
      this.compositionScrollTarget = undefined;
      this.#measurements.itemsChangedPendingPrune = true;
    }
    if (changed.has('keyFunction')) {
      this.#measurements.clearRowMeasurements();
      this.#measurements.unobserveAllRows();
    } else if (isIndexedSource(this.#effectiveSource) && sequence) {
      this.#measurements.reconcileIndexedMeasurements();
    }
    if (changed.has('groups')) {
      this.#groups.measuredGroupHeights.clear();
      this.#measurements.pendingGroupMeasurements.clear();
      this.#measurements.unobserveAllGroups();
    }
    if (sequence || changed.has('groups')) {
      this.recomputeGroups();
    }
    const previousColumns = this.#gridColumns;
    this.#gridGap = Math.max(0, finiteNumber(this.cellGap, 0));
    const requestedColumns =
      this.columns === 'auto'
        ? finiteAdd(this.viewportWidth, this.#gridGap) /
          finiteAdd(Math.max(1, finiteNumber(this.minCellWidth, 160)), this.#gridGap)
        : this.columns;
    const columns = finiteInteger(requestedColumns, 1, 1, MAX_COLUMNS);
    this.#gridColumns =
      (columns > 1 || this.columns === 'auto') &&
      this.itemRole !== 'row' &&
      !this.#groups.normalizedGroups.length
        ? columns
        : 0;
    this.#gridInlineGap =
      this.#gridColumns > 1 ? Math.min(this.#gridGap, this.viewportWidth / (this.#gridColumns - 1)) : 0;
    if (Boolean(previousColumns) !== Boolean(this.#gridColumns)) {
      this.#measurements.offsetsDirty = true;
      this.#measurements.offsetDirtyStart = 0;
    }
    if (
      changed.has('rowHeight') ||
      previousColumns !== this.#gridColumns ||
      (this.#gridColumns &&
        (changed.has('viewportWidth') || changed.has('cellAspectRatio') || changed.has('cellGap')))
    ) {
      if (!this.#firstJump && !this.pendingScrollCorrection?.waitsForBox) this.#endJump();
      const ratio = finiteNumber(this.cellAspectRatio, 1);
      const rowHeight = normalizeRowHeight(this.rowHeight);
      this.#measurements.fixedRowHeight = rowHeight === 'auto' ? null : rowHeight;
      if (this.#measurements.fixedRowHeight === null && this.#gridColumns > 0) {
        const cellWidth =
          this.viewportWidth > 0
            ? Math.max(0, this.viewportWidth - (this.#gridColumns - 1) * this.#gridInlineGap) /
              this.#gridColumns
            : DEFAULT_ROW_ESTIMATE_PX;
        const height = ratio > 0 ? cellWidth / ratio : cellWidth;
        this.#measurements.fixedRowHeight = Math.max(1, finiteNumber(height, DEFAULT_ROW_ESTIMATE_PX));
      }
      if (this.#measurements.fixedRowHeight != null) this.#measurements.clearRowMeasurements();
    }
    if (changed.has('viewportWidth')) this.#replayHiddenJump(this.viewportHeight);
    if (this.#measurements.offsetsDirty) {
      this.recomputeOffsets();
      this.#measurements.offsetsDirty = false;
      this.#measurements.offsetDirtyStart = Infinity;
    }
    const jump = this.pendingScrollCorrection;
    if (jump && contentRefresh && this.#jumpIndex(jump) < 0) this.#endJumpBeforeRender();
    this.#endForeignJump();
    if (
      this.#firstJump &&
      this.#composition.profile &&
      this.#itemCount > 0 &&
      !(this.#firstJump.awaitingWidth && this.#ownScroll.movedWhileWaiting())
    ) {
      this.compositionScrollTarget = clampIndex(this.#firstJump.index, this.#itemCount);
    }
    if (changed.has('activeItemId') && !this.#isFirstUpdate && this.#composition.profile) {
      const index = this.#activeIndex;
      if (index >= 0) this.compositionScrollTarget = index;
    }
    if (changed.has('renderStickyGroup') || changed.has('scrollElement')) {
      this.#resolveStickyOffset();
    }
    this.computeRange();
    this.#limitCompositionWindow();
  }

  protected override update(changed: PropertyValues): void {
    const bracket = this.hasUpdated;
    if (bracket) this.#projection.beginRowCommit();
    try {
      super.update(changed);
    } finally {
      if (bracket) this.#projection.endRowCommit();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.#projection.syncRowProjection(this.#renderedWindow);
    this.#syncRowElementMap();
    this.#measurements.syncRowObservers(this.#renderedWindow, this.#rowElements);
    this.#measurements.syncGroupObservers(this.#groups.groupElements);
    this.#groups.syncStickyOverlay(this.#stickyResizeObserver);
    // Before any event: a listener may scroll.
    if (this.pendingScrollCorrection) this.#ownScroll.rendered(this.pendingScrollCorrection.index);
    if (changed.has('scrollElement') && !this.#isFirstUpdate) this.#viewport.attach();
    // A gallery gets its columns and cell heights from the first measured width.
    if (this.#firstJump && this.isConnected && !this.#awaitingGalleryWidth()) this.#runFirstJump();
    if (changed.has('activeItemId') && !this.#isFirstUpdate) this.#scrollActiveIntoView();
    const ownerDocument = this.ownerDocument;
    const ownerGeneration = this.#ownerRealmGeneration;
    this.#emitRangeChangeIfNeeded();
    if (!this.#isCurrentOwnerWork(ownerDocument, ownerGeneration)) return;
    this.#maybeFireLoadMore();
    if (!this.#isCurrentOwnerWork(ownerDocument, ownerGeneration)) return;
    const cappedAnchor = this.#cappedAnchor;
    this.#cappedAnchor = undefined;
    // A pending correction places its own row.
    if (cappedAnchor && !this.pendingScrollCorrection &&
      cappedAnchor.from === this.scrollGeometry.readNativePosition()?.top) this.#anchorScroll(cappedAnchor.target);
    this.maybeCorrectPendingScroll();
  }

  #resolvedSourceInput: unknown = EMPTY_ITEMS;
  #resolvedSource: LyraVirtualListSource<T> = EMPTY_ITEMS;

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
    return isIndexedSource(source) ? finiteCount(source.count) : source.length;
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
        ? (source.keyAt?.(index) ?? index)
        : index;
    return typeof key === 'string' || typeof key === 'number' ? key : index;
  }

  /** Row `index`'s logical pixel top in this list's own scroll-coordinate space (`0…count`). */
  offsetForIndex(index: number): number {
    const clamped = Math.min(this.#itemCount, Math.max(0, Math.trunc(index) || 0));
    return this.#measurements.offsetAt(clamped);
  }

  /** Index of the row containing `px` in logical scroll-coordinate space, or `-1` when empty. */
  indexAtOffset(px: number): number {
    const n = this.#itemCount;
    if (n === 0) return -1;
    if (!Number.isFinite(px)) {
      const columns = this.#gridColumns || 1;
      return px > 0 ? n - 1 - ((n - 1) % columns) : 0;
    }
    return Math.min(n - 1, Math.max(0, this.#measurements.findIndexAtOrAfter(px)));
  }

  /** @internal */
  protected computeRange(): void {
    const n = this.#itemCount;
    if (n === 0 || (this.viewportHeight <= 0 && !this.renderUnmeasuredWindow)) {
      this.visibleStart = 0;
      this.visibleEnd = -1;
      this.renderStart = 0;
      this.renderEnd = -1;
      return;
    }
    if (this.viewportHeight <= 0) {
      this.visibleStart = 0;
      const columns = this.#gridColumns || 1;
      this.visibleEnd = Math.min(n - 1, columns - 1);
      this.renderStart = 0;
      this.renderEnd = Math.min(n - 1, (1 + normalizeOverscan(this.overscan)) * columns - 1);
      return;
    }
    const viewTop = this.#containerScrollTop;
    const viewBottom = viewTop + this.viewportHeight;
    this.visibleStart = this.#measurements.findIndexAtOrAfter(viewTop);
    this.visibleEnd = this.#measurements.findIndexAtOrBefore(viewBottom);
    const overscan = normalizeOverscan(this.overscan) * (this.#gridColumns || 1);
    this.renderStart = Math.max(0, this.visibleStart - overscan);
    this.renderEnd = Math.min(n - 1, this.visibleEnd + overscan);
    const hydrated = this.#measurements.hydrateIndexedWindowMeasurements(
      this.renderStart,
      this.renderEnd,
    );
    if (
      hydrated ||
      this.#measurements.pruneIndexedMeasurements(
        this.renderStart,
        this.renderEnd,
        normalizeOverscan(this.overscan),
      )
    ) {
      this.computeRange();
    }
  }

  #limitCompositionWindow(): void {
    const profile = this.#composition.profile;
    if (!profile || this.renderEnd < this.renderStart) return;
    const start = this.renderStart;
    const end = this.renderEnd;
    const focused = this.#projection.focusedRowOutsideWindow(true);
    const requested = this.compositionScrollTarget;
    const anchor =
      requested !== undefined && requested >= start && requested <= end
        ? requested
        : Math.max(start, this.visibleStart);
    const range = (budget: number): void => {
      this.renderStart = Math.max(
        start,
        Math.min(anchor - Math.min(normalizeOverscan(this.overscan), budget - 1), end - budget + 1),
      );
      this.renderEnd = Math.min(end, this.renderStart + budget - 1);
    };
    range(profile.maxRows);
    if (focused >= 0 && (focused < this.renderStart || focused > this.renderEnd)) {
      range(profile.maxRows - 1);
    }
  }

  #setCompositionScrollTarget(index: number): void {
    if (!this.#composition.profile || this.compositionScrollTarget === index) return;
    const previous = this.compositionScrollTarget;
    this.compositionScrollTarget = index;
    this.requestUpdate('compositionScrollTarget', previous);
  }

  #onUserScrollIntent = (event: Event): void => {
    // A key that a row handled itself, for example to move the focus, scrolls nothing.
    if (event.type === 'keydown' && (event.defaultPrevented || !SCROLL_KEYS.has((event as KeyboardEvent).key))) return;
    // A press alone does not stop the browser's smooth scroll.
    if (event.type !== 'pointerdown') this.#ownScroll.yield();
    this.#waitForSmoothScroll();
    const held = holdsActiveItem(this);
    this.#firstJump = undefined;
    this.#endJump();
    this.compositionScrollTarget = undefined;
    this.scrollGeometry.clearRounding();
    if (held) this.#reportRangeAfterHold();
  };

  /** The holder ignored the ranges reported during the hold, so the current one is repeated. */
  #reportRangeAfterHold(): void {
    this.#lastEmittedStart = -1;
    this.#lastEmittedEnd = -1;
    this.#emitRangeChangeIfNeeded();
  }

  #endReplacedJump(): void {
    const held = holdsActiveItem(this);
    this.#endJump();
    if (held) this.#reportRangeAfterHold();
  }

  #onScroll = (_e: Event): void => {
    this.#ownScroll.scrolled();
    if (this.#waitsForSmoothScroll) this.#waitForSmoothScroll();
    if (this.scrollGeometry.externalScroller) this.#externalMetricsPending = true;
    if (this.#scrollFrame.pending) return;
    this.#scrollFrame.schedule(() => {
      const previousScrollTop = this.#containerScrollTop;
      const previousStickyLine = this.#stickyLine;
      const previousViewportHeight = this.viewportHeight;
      let scrollTop: number;
      if (this.#externalMetricsPending) {
        this.#externalMetricsPending = false;
        const current = this.scrollGeometry.readScrollMetrics();
        if (!current) return;
        this.viewportHeight = current.viewportHeight;
        scrollTop = current.scrollTop;
        this.#noteRawScrollTop(current.rawScrollTop);
      } else {
        const base = this.scrollContainer;
        if (!base) return;
        const rawScrollTop = this.scrollGeometry.logicalScroll(
          base.scrollTop,
          this.viewportHeight > 0 ? this.viewportHeight : base.clientHeight,
        );
        scrollTop = rawScrollTop > 0 ? rawScrollTop : 0;
        this.#noteRawScrollTop(rawScrollTop);
      }
      this.#containerScrollTop = scrollTop;
      const moved = previousScrollTop !== scrollTop;
      const pending = this.pendingScrollCorrection;
      // A scrollbar drag or a caller's own `scrollTop` comes without an input event.
      if (pending && this.#ownScroll.moved(pending.index)) {
        this.#waitForSmoothScroll();
        this.#endReplacedJump();
      }
      if (
        moved ||
        previousStickyLine !== this.#stickyLine ||
        previousViewportHeight !== this.viewportHeight
      ) {
        this.#handleScrollPositionChange(moved);
      }
    });
  };

  #commitHeightMeasurements(
    base: HTMLElement | undefined,
    oldScrollTop: number,
    scrollAdjustment: number,
  ): void {
    if (base && scrollAdjustment !== 0 && !this.#scrollAdjustmentDeferred) {
      const target = oldScrollTop + scrollAdjustment;
      if (this.#anchorScroll(target)) {
        // The browser caps the move at the height before this render, which matters near the end.
        const reached = this.scrollGeometry.readScrollMetrics()?.rawScrollTop ?? target;
        this.#cappedAnchor = reached < target - 1
          ? { target, from: this.scrollGeometry.readNativePosition()?.top }
          : undefined;
      }
    }
    this.#measurements.offsetsDirty = true;
    this.measurementGeneration += 1;
    super.requestUpdate();
  }

  #scrollActiveIntoView(): void {
    const index = this.#activeIndex;
    if (index < 0) return;
    const behavior = motionScrollBehavior(this);
    this.#ownScroll.focused = undefined;
    const target = this.#performScrollTo(index, 'auto', behavior);
    if (target === null && !wantsActiveItemHold(this)) return;
    this.beginPendingScrollCorrection(index, 'auto', this.activeItemId);
  }

  /** A jump asked for before the first render or the first gallery width. */
  #firstJump:
    | {
        index: number;
        align?: 'start' | 'end' | 'auto' | undefined;
        behavior?: ScrollBehavior | undefined;
        awaitingWidth: boolean;
      }
    | undefined;

  #runFirstJump(): void {
    const jump = this.#firstJump;
    if (!jump) return;
    this.#firstJump = undefined;
    if (jump.awaitingWidth && this.#ownScroll.movedWhileWaiting()) this.#endReplacedJump();
    else this.scrollToIndex(jump.index, { align: jump.align, behavior: jump.behavior });
  }

  /** Scrolls row `index` into view with optional `align` (`'start' | 'end' | 'auto'`) and `behavior`.
   *  Before the first render, the last call wins. A hidden list waits until it has a layout box.
   *  Any input of the reader ends the jump. So does a scroll by the page once the scroller moves,
   *  except for a move towards an earlier smooth target in the task in which an instant jump replaces it,
   *  and for one of a few pixels towards the target of a smooth jump that has just replaced another.
   *  A smooth scroll by the page in the direction of a running smooth jump stops when the list is removed. */
  scrollToIndex(
    index: number,
    options?: {
      align?: 'start' | 'end' | 'auto' | undefined;
      behavior?: ScrollBehavior | undefined;
    },
  ): void {
    const awaitingWidth = this.#awaitingGalleryWidth();
    if (!this.hasUpdated || awaitingWidth) {
      const { align, behavior } = options ?? {};
      if (awaitingWidth) {
        this.#endJump();
        this.#ownScroll.wait(this.#containerScrollTop);
        this.#waitForBox();
      }
      this.#firstJump = { index, align, behavior, awaitingWidth };
      return;
    }
    this.#firstJump = undefined;
    const n = this.#itemCount;
    if (n === 0) return;
    const clamped = clampIndex(index, n);
    this.#setCompositionScrollTarget(clamped);
    const align = options?.align ?? 'auto';
    const behavior = motionScrollBehavior(this, options?.behavior ?? 'smooth');
    this.#ownScroll.focused = undefined;
    if (this.#performScrollTo(clamped, align, behavior) !== null) {
      this.beginPendingScrollCorrection(clamped, align);
    } else {
      this.#endJump();
    }
  }

  /** @internal */
  protected beginPendingScrollCorrection(
    index: number,
    align: 'start' | 'end' | 'auto',
    activeItemId?: VirtualListKey,
  ): void {
    const waitsForBox = this.scrollGeometry.hidden;
    const recovery =
      !waitsForBox &&
      this.#measurements.fixedRowHeight != null &&
      !this.#groups.hasUnmeasuredGroupThrough(index) &&
      (this.scrollGeometry.readScrollMetrics()?.viewportHeight ?? 0) > 0;
    if (recovery && !this.#ownScroll.droppable) {
      this.#endJump();
      return;
    }
    this.pendingScrollCorrection = {
      identity: this.identityAt(index),
      loading: this.#rowLoading(index),
      index,
      align,
      source: this.#effectiveSource,
      keyFunction: this.keyFunction,
      activeItemId: activeItemId === '' ? undefined : activeItemId,
      lastMeasurementGeneration: this.measurementGeneration,
      waitsForBox,
      recovery,
    };
    if (waitsForBox) this.#waitForBox();
  }

  /** Returns the offset it scrolled to, or `null` when the row needs no scroll. A list hidden inside
   *  its scroller leaves the scroller alone and returns the offset for later. */
  #performScrollTo(
    index: number,
    align: 'start' | 'end' | 'auto',
    behavior: ScrollBehavior,
    correction = false,
  ): number | null {
    const metrics = this.scrollGeometry.readScrollMetrics();
    if (!metrics) return null;
    const inset = this.scrollGeometry.inset(
      this.#groups.hasStickyLayer ? this.stickyHeight + this.#groups.readStickyOffset() : 0);
    const top = this.#measurements.offsetAt(index);
    if (this.scrollGeometry.hidden) {
      this.#cappedAnchor = undefined;
      this.#cancelSmoothWait();
      this.#ownScroll.wait(this.#containerScrollTop);
      return top - inset;
    }
    const bottom = this.#measurements.rowBottomAt(index);
    const viewTop = metrics.rawScrollTop;
    const viewBottom = viewTop + metrics.viewportHeight;
    let target: number | null = null;
    if (align === 'start') target = top - inset;
    else if (align === 'end') target = bottom - metrics.viewportHeight;
    else if (top - inset < viewTop) target = top - inset;
    else if (bottom > viewBottom) {
      target = wantsActiveItemHold(this) ? top - inset : bottom - metrics.viewportHeight;
    }
    this.#cappedAnchor = undefined;
    if (target === null) {
      if (this.#ownScroll.running) {
        // The row is in view only until the scroll of an earlier jump moves on.
        this.#cancelSmoothWait();
        this.scrollGeometry.stopSmoothScroll();
        this.applyScrollPosition(viewTop, 'instant');
        this.#recordOwnScroll(index, false);
      } else this.#ownScroll.held(index);
      return null;
    }
    const smooth = behavior === 'smooth' || (behavior !== 'instant' && this.scrollGeometry.smoothByDefault);
    if (smooth && this.#ownScroll.running) this.scrollGeometry.stopSmoothScroll();
    if (behavior === 'smooth') this.#waitForSmoothScroll();
    else this.#cancelSmoothWait();
    this.applyScrollPosition(target, behavior);
    this.#recordOwnScroll(index, behavior === 'smooth', correction);
    return target;
  }

  #cancelSmoothWait(): void {
    this.#smoothScrollWait.cancel();
    this.#stillFrame.cancel();
  }

  #waitForSmoothScroll(): void {
    this.#stillFrame.cancel();
    this.#smoothScrollWait.schedule(150, this.#judgeSmoothScroll);
  }

  readonly #judgeSmoothScroll = (): void => {
    const pending = this.pendingScrollCorrection;
    const state = this.#ownScroll.settle(pending?.index);
    if (state === 'waiting') this.#stillFrame.schedule(this.#judgeSmoothScroll);
    else if (state === 'foreign' && pending) this.#endReplacedJump();
    else if (state === 'cancelled' || (state === 'own' && pending?.recovery)) this.#endJump();
    else {
      if (state === 'dropped' && pending) pending.lastMeasurementGeneration = -1;
      if (!this.#releaseSpacer()) this.maybeCorrectPendingScroll();
    }
  };

  /** @internal */
  protected maybeCorrectPendingScroll(): void {
    const pending = this.pendingScrollCorrection;
    if (
      !pending ||
      (this.#gridColumns && pending.waitsForBox) ||
      this.#scrollAdjustmentDeferred ||
      pending.lastMeasurementGeneration >= this.measurementGeneration
    ) {
      return;
    }
    const index = this.#jumpIndex(pending);
    if (
      pending.source !== this.#effectiveSource ||
      pending.keyFunction !== this.keyFunction ||
      (pending.activeItemId !== undefined && !Object.is(pending.activeItemId, this.activeItemId)) ||
      index < 0
    ) {
      this.#endJump();
      return;
    }
    if ((this.scrollGeometry.readScrollMetrics()?.viewportHeight ?? 0) <= 0) return;
    if (this.scrollGeometry.hidden) {
      // The browser moves the scroller itself when the list leaves it or comes back.
      if (!pending.waitsForBox) this.#ownScroll.wait(this.#containerScrollTop);
      pending.waitsForBox = true;
      return;
    }
    // The scroll event of a newer move may still be on its way.
    if (this.#ownScroll.moved(pending.index)) {
      this.#waitForSmoothScroll();
      this.#endReplacedJump();
      return;
    }
    this.#performScrollTo(index, pending.align, 'instant', true);
    pending.index = index;
    pending.lastMeasurementGeneration = this.measurementGeneration;
    if (
      pending.recovery ||
      !holdsActiveItem(this) &&
      (this.#measurements.fixedRowHeight != null ||
        (!pending.loading && this.#measurements.measuredHeights.has(pending.identity))) &&
      !this.#groups.hasUnmeasuredGroupThrough(index)
    ) {
      this.#endJump();
    }
  }

  #emitRangeChangeIfNeeded(): void {
    if (this.visibleEnd < this.visibleStart) {
      this.#lastEmittedStart = -1;
      this.#lastEmittedEnd = -1;
      return;
    }
    if (this.visibleStart === this.#lastEmittedStart && this.visibleEnd === this.#lastEmittedEnd) {
      return;
    }
    this.#lastEmittedStart = this.visibleStart;
    this.#lastEmittedEnd = this.visibleEnd;
    this.emit('lr-visible-range-change', {
      start: this.visibleStart,
      end: this.visibleEnd,
    });
  }

  #maybeFireLoadMore(): void {
    const n = this.#itemCount;
    const end = n > 0 && this.visibleEnd >= n - 1 ? this.#measurements.sequenceEnd(n) : '';
    if (!end || n > this.#loadMoreItemCount) this.#loadMoreEnd = '';
    this.#loadMoreItemCount = n;
    if (!end || !this.hasMore || this.loading || end === this.#loadMoreEnd) return;
    this.#loadMoreEnd = end;
    this.emit('lr-load-more');
  }

  #onFocusOut = (event: FocusEvent): void => {
    if (this.#pinnedRow < 0 || this.#projection.committingRows) return;
    const row = this.#projection.rowContaining(event.relatedTarget);
    if (row?.getAttribute('data-row-index') === String(this.#pinnedRow)) return;
    queueMicrotask(() => {
      if (this.isConnected) super.requestUpdate();
    });
  };

  #renderRow(
    entry: RenderedWindowEntry<T>,
    total: number,
    activeIndex: number,
    anchor: number | null,
    isRowMode: boolean,
    transparent: boolean,
    projectionActive: boolean,
    hasGroups: boolean,
  ): TemplateResult {
    const { item, index, identity, keyToken, slotId } = entry;
    let top = this.#physicalRowOffset(this.#measurements.offsetAt(index), anchor);
    if (anchor !== null && (index < this.renderStart || index > this.renderEnd)) {
      const height = this.rowHeightAt(index);
      top = Math.max(-height, Math.min(MAX_SCROLL_EXTENT_PX - height, top));
    }
    const gridColumns = this.#gridColumns;
    const group =
      transparent || !hasGroups
        ? undefined
        : this.#groups.normalizedGroups[this.#groups.groupCountThrough(index) - 1];
    const description = group && this.#groups.groupLabel(group);
    const rowStyle: Record<string, string> = {
      transform: `translateY(${top}px)`,
    };
    if (gridColumns) {
      const column = index % gridColumns;
      rowStyle['inlineSize'] = `calc(${100 / gridColumns}% - ${this.#gridInlineGap * ((gridColumns - 1) / gridColumns)}px)`;
      rowStyle['insetInlineStart'] = `calc(${(column * 100) / gridColumns}% + ${this.#gridInlineGap * (column / gridColumns)}px)`;
      rowStyle['blockSize'] = `${this.#measurements.fixedRowHeight}px`;
    }
    const rowRef = projectionActive
      ? ref((element) => {
          if (!element) {
            this.#rowElements.delete(identity);
            return;
          }
          this.#rowElements.set(identity, element as HTMLElement);
          this.#projection.recordRowIdentity(element, identity);
        })
      : ref(this.#slots.ref(slotId));
    return html`<div
        part="row"
        ${rowRef}
        role=${transparent ? 'presentation' : isRowMode ? 'row' : 'listitem'}
        aria-description=${description || nothing}
        data-row-key=${keyToken}
        data-row-index=${index}
        aria-setsize=${transparent || isRowMode ? nothing : total}
        aria-posinset=${transparent || isRowMode ? nothing : index + 1}
        aria-rowindex=${!transparent && isRowMode ? this.#computedAriaRowIndex(index) : nothing}
        aria-current=${transparent ? nothing : index === activeIndex ? 'true' : 'false'}
        style=${styleMap(rowStyle)}
      >${projectionActive
          ? html`<slot ?data-gallery-cell=${gridColumns > 0} name=${this.#projection.rowSlotName(identity)}></slot>`
          : this.#keyedContent ? keyedContent(identity, this.renderItem?.(item, index)) : this.renderItem?.(item, index)}</div>`;
  }

  override render(): TemplateResult {
    const n = this.#itemCount;
    const logicalHeight = this.#measurements.offsetAt(n);
    const totalHeight = this.#ownScroll.holdHeight(Math.min(MAX_SCROLL_EXTENT_PX, logicalHeight));
    const scale = this.scrollGeometry.scrollScale(this.viewportHeight, logicalHeight);
    const anchor = this.scrollGeometry.physicalRowAnchor(scale, this.#containerScrollTop);
    if (logicalHeight > MAX_SCROLL_EXTENT_PX) {
      devWarnOnce(
        'virtual-list-scroll-scaling',
        'Virtual list scroll travel is scaled to fit browser layout limits; row sizes and public offsets remain in logical pixels.',
      );
    }
    const projectionActive = this.#projection.active;
    const source = this.#effectiveSource;
    const indexed = isIndexedSource(source);
    this.#keyedContent = Boolean(this.keyFunction || (isIndexedSource(source) && source.keyAt));
    const uniformUnkeyed = this.#measurements.uniformUnkeyed;
    const pinned = (this.#pinnedRow = this.#projection.focusedRowOutsideWindow());
    this.#composition.profile?.beforeRender?.(
      Object.freeze({
        start: this.renderStart,
        endExclusive: Math.max(this.renderStart, this.renderEnd + 1),
        pinnedIndex: pinned >= 0 ? pinned : null,
      }),
    );

    const windowed: Array<{
      item: T;
      index: number;
      identity: string;
      key: VirtualListKey;
      keyToken: string;
      slotId: number;
    }> = [];
    const add = (i: number): void => {
      const item = this.#itemAt(i);
      const key =
        indexed || uniformUnkeyed
          ? this.#keyOf(item, i)
          : (this.#measurements.rowKeys[i] ?? this.#keyOf(item, i));
      const keyToken = domKeyToken(key);
      const identity = indexed
        ? rowIdentity(keyToken, i)
        : uniformUnkeyed
          ? rowIdentity(keyToken, 0)
          : (this.#measurements.rowIdentities[i] ?? rowIdentity(keyToken, i));
      windowed.push({ item, index: i, identity, key, keyToken, slotId: -1 });
    };
    if (pinned >= 0 && pinned < this.renderStart) add(pinned);
    for (let i = this.renderStart; i <= this.renderEnd; i++) add(i);
    if (pinned > this.renderEnd) add(pinned);

    if (!projectionActive) {
      this.#slots.assign(windowed, this.#projection.rowContaining(activeFocusFromHost(this)));
    }
    this.#renderedWindow = windowed;

    const stickyScrollTop = this.stickyOffset > 0 ? this.#stickyLine : this.#containerScrollTop;
    this.#lastRenderedStart = this.renderStart;
    this.#lastRenderedEnd = this.renderEnd;
    this.#lastRenderedPinned = pinned;
    this.#lastRenderedAnchor = anchor;
    this.#lastRenderedStickyKey = this.#groups.stickySnapshotKey(stickyScrollTop, this.stickyHeight);

    const isRowMode = this.itemRole === 'row';
    const transparent = this.#composition.profile !== undefined;
    const hasGroups = this.#groups.normalizedGroups.length > 0;
    const stickyInset = this.#groups.hasStickyLayer ? this.stickyHeight + this.stickyOffset : 0;
    const activeIndex = this.#activeIndex;
    const isExternallyScrolled = this.scrollGeometry.externalScroller !== undefined;

    // Keep bindings flush. Preserved whitespace would turn indentation into blank lines.
    return html`<div
        part="base"
        role=${transparent ? 'presentation' : isRowMode ? 'rowgroup' : 'list'}
        ?data-external-scroll=${isExternallyScrolled}
        tabindex=${transparent || isExternallyScrolled ? nothing : '0'}
        style=${styleMap(stickyInset > 0 ? { 'scroll-padding-block-start': `${stickyInset}px` } : EMPTY_STYLE_MAP)}
        aria-label=${transparent ? nothing : this.getAttribute('aria-label') === '' ? '' : (resolveAccessibleName(this) ?? nothing)}
        aria-busy=${transparent ? nothing : this.loading ? 'true' : 'false'}
        @focusout=${this.#onFocusOut}
      ><div
          part="spacer"
          data-item-count=${n}
          role=${transparent || isRowMode ? 'presentation' : nothing}
          style=${styleMap({ height: `${totalHeight}px` })}
        >${this.#groups.renderGroups(this.renderStart, this.renderEnd, anchor)}${repeat(
            windowed,
            projectionActive ? (w) => w.identity : (w) => w.slotId,
            (w) =>
              this.#renderRow(
                w,
                n,
                activeIndex,
                anchor,
                isRowMode,
                transparent,
                projectionActive,
                hasGroups,
              ),
          )}${this.#groups.renderStickyLayer(stickyScrollTop, this.stickyHeight)}</div
      ></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-virtual-list': LyraVirtualList;
  }
}
