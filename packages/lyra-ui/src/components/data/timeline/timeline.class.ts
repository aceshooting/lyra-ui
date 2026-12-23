import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { OwnedResizeObserver, readInlineSize } from '../../../internal/owned-observer.js';
import { layoutAxisExtent, layoutScale } from '../../../internal/layout-scale.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { html, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  collectComposedFocusTargets,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { readDateEpochMs } from '../../../internal/dom-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { tag } from '../../../internal/prefix.js';
import {
  observeScrollOverflow,
  SCROLL_END_ATTRIBUTE,
  SCROLL_OVERFLOW_ATTRIBUTE,
  SCROLL_START_ATTRIBUTE,
} from '../../../internal/scroll-overflow.js';
import { isUsableActiveElement, safeDeepActiveElement } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import type { LyraTimelineItem } from './timeline-item.class.js';
import {
  OBSERVE_TIMELINE_ITEM_TIMESTAMP,
  SET_TIMELINE_CLUSTER_HIDDEN,
  SET_TIMELINE_CLUSTER_PRESENTATION,
  SET_TIMELINE_DEFER_TIMESTAMP,
  SET_TIMELINE_ITEM_ORDINAL,
  TIMELINE_ITEM_ORDINAL_OF,
  isTimelineClusterItemContract,
  isTimelineOrdinalItem,
  timeValueChanged,
} from './timeline-cluster.js';
import { finiteInteger, finiteRatio } from '../../../internal/numbers.js';
import { scrollOverflowFadeStyles } from '../../../internal/scroll-overflow.styles.js';
import { styles } from './timeline.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_timeline, LYRA_DEFAULT_timelineClusterCount } from '../../../internal/default-strings/data.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END



/** Layout axis of a timeline. `auto` runs it as a row while its measured inline size gives every
 *  item about 10em, and as a column otherwise. */
export type LyraTimelineOrientation = LyraOrientation | 'auto';

const TIMELINE_ORIENTATION = literalSetConverter<LyraTimelineOrientation>(
  ['vertical', 'horizontal', 'auto'],
  'vertical'
);

/** Inline room, in the timeline's own `em`, that `orientation="auto"` needs per item for a row. */
const AUTO_ROW_ITEM_EMS = 10;

/** Which side of its content an item's marker sits on; `alternate` swaps sides on every other item. */
export type LyraTimelineMarkerPlacement = 'start' | 'end' | 'alternate';

const TIMELINE_MARKER_PLACEMENT = literalSetConverter<LyraTimelineMarkerPlacement>(['start', 'end', 'alternate'], 'start');

/** Where a marker sits along its item's block extent. */
export type LyraTimelineMarkerAlignment = 'start' | 'center';

const TIMELINE_MARKER_ALIGNMENT = literalSetConverter<LyraTimelineMarkerAlignment>(['start', 'center'], 'start');

/** Whether focus sits in `container`'s flattened tree, including inside the shadow root of a
 * slotted custom element. A genuine candidate can still become detached between the guard and the
 * walk. */
function safelyContainsActive(container: Element, candidate: unknown): boolean {
  if (!isUsableActiveElement(candidate)) return false;
  try {
    return composedContains(container, candidate);
  } catch {
    return false;
  }
}

/**
 * The timeline that last wrote each item-level presentation aspect. A timeline only clears an
 * aspect it still owns, so when an item moves between timelines the slot change of the timeline it
 * left (which can run after the new timeline already claimed it) never wipes the new state.
 */
const ordinalOwners = new WeakMap<Element, Element>();
const timeStyleOwners = new WeakMap<Element, Element>();
const clusterHiddenOwners = new WeakMap<Element, Element>();
const clusterPresentationOwners = new WeakMap<Element, Element>();

/** Releases `owner`'s claim and reports whether it held one (or no timeline claimed the item). */
function releaseOwnership(owners: WeakMap<Element, Element>, item: Element, owner: Element): boolean {
  const current = owners.get(item);
  if (current !== undefined && current !== owner) return false;
  owners.delete(item);
  return true;
}

/** How a timeline distributes its items along the main axis. */
export type LyraTimelineScale = 'flow' | 'time';

const TIMELINE_SCALE = literalSetConverter<LyraTimelineScale>(['flow', 'time'], 'flow');

/** How `scale="time"` handles items that land on (nearly) the same position. */
export type LyraTimelineCollision = 'overlap' | 'stack' | 'cluster';

const TIMELINE_COLLISION = literalSetConverter<LyraTimelineCollision>(['overlap', 'stack', 'cluster'], 'overlap');

export interface LyraTimelineClusterActivateDetail {
  /** The clustered `<lr-timeline-item>` elements, as a frozen snapshot in document order. */
  readonly items: readonly LyraTimelineItem[];
}

export interface LyraTimelineEventMap {
  'lr-cluster-activate': CustomEvent<LyraTimelineClusterActivateDetail>;
}

interface TimelineCluster {
  readonly offset: number;
  readonly items: readonly LyraTimelineItem[];
}

const EMPTY_TIMELINE_CLUSTERS: readonly TimelineCluster[] = Object.freeze([]);
const CLUSTER_HIDDEN_ATTRIBUTE = 'data-lr-timeline-cluster-hidden';

/**
 * Minimum axis fraction within which two time-scaled items collide.
 *
 * Expressed against the axis rather than in pixels because the axis extent is a themeable token
 * (`--lr-timeline-time-extent`). 1.5% of a 20rem axis is ~5px, close enough that two ordinary
 * markers genuinely overlap. Cluster mode widens this minimum to the rendered count button's
 * footprint divided by the currently allocated axis, so adjacent interactive hit areas cannot
 * overlap as the allocation or themed action size changes.
 */
const TIMELINE_COLLISION_THRESHOLD = 0.015;

/** Epoch milliseconds for a timeline timestamp, or `null` when it is absent or invalid. Only a
 *  `Date`, a string or a number is read; other objects place nothing, so no caller conversion hook
 *  (`toString`, `valueOf`, `Symbol.toPrimitive`) ever runs. */
function timelineEpochMs(raw: unknown): number | null {
  let ms: number;
  // Reads epoch milliseconds from a native Date or readonly Date snapshot across realms without
  // invoking caller methods; hostile values fail closed.
  const epoch = readDateEpochMs(raw);
  if (epoch !== undefined) ms = epoch;
  else if (typeof raw === 'number') ms = raw;
  else if (typeof raw === 'string') ms = new Date(raw).getTime();
  else return null;
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Epoch milliseconds for one item's `timestamp`, or `null` when it has none this component can
 * place. Accepts the same `Date | string | number` union `<lr-timeline-item>` itself takes, so a
 * consumer never has to reformat data for the axis. A `timestamp` slot override is deliberately NOT
 * consulted: arbitrary slotted content carries no machine-readable instant.
 */
function itemEpochMs(element: Element): number | null {
  let raw: unknown;
  try {
    raw = (element as { timestamp?: unknown }).timestamp;
  } catch {
    // A throwing `timestamp` getter on a customized item places it like an untimed one.
    return null;
  }
  return timelineEpochMs(raw);
}

/**
 * `<lr-timeline>` — an ordered, connected sequence of past-event rows (an audit trail, an agent
 * action history, a changelog) composed from `<lr-timeline-item>` light-DOM children, joined by a
 * continuous connecting rail. Mirrors `wa-timeline`: `marker-placement`,
 * `marker-alignment`, `label`, the `timeline` part and the gap/marker/connector custom properties
 * are accepted next to this library's own `scale`, `collision`, `ordered` and range model.
 *
 * A read-only declarative display by default — same zero-interaction shape as `<lr-badge>`/
 * `<lr-avatar>`/`<lr-skeleton>`. The opt-in `scale="time" collision="cluster"` presentation is the
 * one exception: overlapping events collapse behind a native count button and activation emits
 * their exact element identities so the consumer can open its own popover, dialog, or detail
 * view. The component does not select, expand, reorder, or mutate the content of those items.
 *
 * No roving-tabindex or per-event selection model is introduced. Timeline items remain passive;
 * each cluster marker is an independent native `<button>` in the normal Tab sequence, so pointer,
 * Enter, and Space activation require no custom keyboard model. The one tab stop the timeline
 * itself owns is `[part~='base']` while a `horizontal` strip genuinely overflows — passive items
 * leave nothing tabbable inside a scroll container, so without it the events scrolled off the edge
 * are pointer-only content. Not a form-associated control — no value to submit, no
 * label/hint/error chrome.
 *
 * The first member in document order represents a cluster: its ordinary shadow row is temporarily
 * replaced by the count action while the remaining members are hidden. This preserves the author's
 * list and Tab order instead of appending visually positioned controls after the slot. The action
 * exposes `cluster` and `cluster-count` parts on that representative `<lr-timeline-item>`.
 *
 * This is a declarative light-DOM list: every assigned item remains mounted; it does not window
 * large collections. Time-mode allocation changes may remeasure the full mounted list.
 *
 * @customElement lr-timeline
 * @slot - `<lr-timeline-item>` children, in display order.
 * @event lr-cluster-activate - A `collision="cluster"` count marker was activated by pointer,
 *   Enter, or Space. `detail: { items }` contains a fresh frozen snapshot of the member
 *   `<lr-timeline-item>` elements in document order. Non-cancelable notification; the timeline has
 *   no built-in expansion or selection action to veto.
 * @cssstate stacked - The items run as a column: `orientation="vertical"`, or `auto` while the
 *   allocation is too narrow for a row.
 * @csspart timeline - Alias of `base`: the list that lays out the items.
 * @csspart base - The root wrapper. `role="list"` lives here directly (a timeline isn't a navigation
 *   landmark, so it doesn't need a two-layer `base`+`list` split). Flex container: `flex-direction:
 *   column` in `vertical` orientation (the default), `flex-direction: row` (with `overflow-x: auto`,
 *   `overflow-y: hidden`, and an edge-fade `mask-image` applied only while the strip actually
 *   overflows) in `horizontal` orientation and while an `auto` timeline runs as a row. Its
 *   `tabindex` rises from `-1` to `0` while (and only while) that horizontal strip genuinely
 *   overflows: timeline items are passive, so nothing
 *   inside is tabbable and the off-screen events would otherwise be pointer-only content. Style
 *   that state with `::part(base):focus-visible`.
 * @cssprop [--lr-timeline-gap=var(--lr-space-l)] - Spacing between consecutive items along the
 *   timeline's main axis; also the length each item's own rail visually bridges to reach the next
 *   item's marker. Declared here but actually consumed inside each `<lr-timeline-item>`'s own
 *   stylesheet, via ordinary CSS custom-property inheritance across the slot boundary.
 * @cssprop [--lr-timeline-marker-size=1em] - Size of a marker with no icon. Set on the timeline
 *   so every item matches.
 * @cssprop [--lr-timeline-icon-marker-size=2em] - Size of a marker whose item has
 *   `icon`/`marker-icon` content. Set on the timeline so every item matches.
 * @cssprop [--lr-timeline-connector-color=var(--lr-timeline-rail-color)] - Color of the connector
 *   line (alias of `--lr-timeline-rail-color`).
 * @cssprop [--lr-timeline-connector-width=var(--lr-timeline-rail-width)] - Thickness of the
 *   connector line (alias of `--lr-timeline-rail-width`).
 * @cssprop [--lr-timeline-connector-gap=0.35em] - Gap between a marker's edge and the connector line.
 * @cssprop [--lr-timeline-opposite-size=30%] - Width of the `opposite` column while the timeline
 *   runs as a column with `marker-placement` of `start` or `end`.
 * @cssprop [--lr-timeline-collision-offset=var(--lr-space-l)] - Cross-axis step between items
 *   stacked by `collision="stack"`. Each collision lane is indented one step further, so a wider
 *   marker can claim more room without the lanes overlapping again. Ignored unless both
 *   `scale="time"` and `collision="stack"` are set.
 * @cssprop [--lr-timeline-cluster-size=var(--lr-size-2rem)] - Minimum inline and block size of the
 *   painted count pill. Its containing button retains the shared 40px minimum action surface.
 * @cssprop [--lr-timeline-cluster-bg=var(--lr-color-brand)] - Cluster count pill background.
 * @cssprop [--lr-timeline-cluster-color=var(--lr-color-on-brand)] - Cluster count pill foreground.
 * @cssprop [--lr-timeline-time-extent=var(--lr-size-20rem)] - Distance the `scale="time"` axis
 *   distributes items along: `block-size` when vertical, `inline-size` when horizontal. Time-scaled
 *   items are absolutely positioned, and a percentage offset against an auto-sized track resolves
 *   to zero, so the axis needs a definite extent. Horizontal overlap and stack modes measure
 *   actual item/lane height independently and update it when content changes. Ignored in the
 *   default `scale="flow"`.
 * @cssprop [--lr-scroll-fade-size=2rem] - Inline size of each edge fade while a
 *   horizontal timeline overflows. Forced-colors mode disables the masks while retaining native
 *   scrolling.
 * @status stable
 * @since 4.0.0
 */
export class LyraTimeline extends LyraElement<LyraTimelineEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    timeline: LYRA_DEFAULT_timeline,
    timelineClusterCount: LYRA_DEFAULT_timelineClusterCount,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-cluster-activate',
  ]);

  protected static override readonly identityEventDetailProperties =
    Object.freeze({
      'lr-cluster-activate': Object.freeze(['items']),
    });

  static override styles = [LyraElement.styles, scrollOverflowFadeStyles, styles];

  private _orientation: LyraTimelineOrientation = 'vertical';
  /** `'vertical'` (the default) lays items out in a column, the primary/most-common use case — an
   *  audit trail or agent history reads top-to-bottom. `'horizontal'` lays them out in a row.
   *  `'auto'` picks between the two from the timeline's own measured inline size: a row while
   *  every item gets about 10em of it, a column otherwise, so a phone-width or narrow-pane timeline
   *  stacks with no breakpoint to author. An `auto` timeline renders as a column until it has
   *  been measured (including server-rendered markup). Read `effectiveOrientation` for the axis
   *  in effect. An unrecognized value keeps the `'vertical'` default.
   *  Deliberately differs from `<lr-stepper>`'s `'horizontal'` default — don't copy that default by
   *  habit. */
  @property({ reflect: true, converter: TIMELINE_ORIENTATION })
  get orientation(): LyraTimelineOrientation {
    return this._orientation;
  }
  set orientation(value: LyraTimelineOrientation) {
    const normalized = TIMELINE_ORIENTATION.normalizeReflected(this, 'orientation', value);
    const previous = this._orientation;
    if (previous === normalized) return;
    this._orientation = normalized;
    this.requestUpdate('orientation', previous);
  }

  /** The axis an `auto` timeline currently runs along; equal to `orientation` otherwise. */
  @state() private _effectiveOrientation: LyraOrientation = 'vertical';
  private readonly timelineInternals = attachInternalsSafely(this);

  /** The layout axis in effect: `orientation` itself, or the measured choice of an
   *  `orientation="auto"` timeline (`'vertical'` until it has been measured). While `auto`, the
   *  host also carries a `data-effective-orientation` attribute with the same value. */
  get effectiveOrientation(): LyraOrientation {
    return this._effectiveOrientation;
  }

  /** The host's last measured content-box inline size, used only by `orientation="auto"`. */
  private measuredInlineSize = Number.NaN;
  private readonly autoOrientationFrame = new OwnedFrame(this);
  /** Watches the host's own box, whose inline size comes from its container rather than its
   *  layout axis (it is `display: block`), so switching axes cannot feed back into the reading. */
  private readonly autoOrientationObserver = new OwnedResizeObserver(this, entries => {
    const width = readInlineSize(entries[entries.length - 1]);
    if (width === undefined) return;
    this.autoOrientationFrame.schedule(() => {
      this.measuredInlineSize = width;
      this.syncEffectiveOrientation();
    });
  });

  private _markerPlacement: LyraTimelineMarkerPlacement = 'start';
  /** Which side of its content each item's marker sits on while the timeline runs as a column.
   *  `'start'` (the default) puts the marker before the content, `'end'` after it, and `'alternate'`
   *  switches sides on every other item so the rail runs down the middle, with an item's
   *  `opposite` content on the far side. Sides follow the inline direction, so they mirror under
   *  RTL. An alternating timeline narrower than 30em lays every item out like `start`. Ignored
   *  while the timeline runs as a row. */
  @property({ attribute: 'marker-placement', reflect: true, converter: TIMELINE_MARKER_PLACEMENT })
  get markerPlacement(): LyraTimelineMarkerPlacement {
    return this._markerPlacement;
  }
  set markerPlacement(value: LyraTimelineMarkerPlacement) {
    const normalized = TIMELINE_MARKER_PLACEMENT.normalizeReflected(this, 'marker-placement', value);
    const previous = this._markerPlacement;
    if (previous === normalized) return;
    this._markerPlacement = normalized;
    this.requestUpdate('markerPlacement', previous);
  }

  private _markerAlignment: LyraTimelineMarkerAlignment = 'start';
  /** Where the marker sits along its item while the timeline runs as a column. `'start'` (the
   *  default) pins it to the item's first line; `'center'` centers it on the item's full height and
   *  runs the rail through it as one line, which suits cards. Ignored while the timeline runs as a
   *  row. */
  @property({ attribute: 'marker-alignment', reflect: true, converter: TIMELINE_MARKER_ALIGNMENT })
  get markerAlignment(): LyraTimelineMarkerAlignment {
    return this._markerAlignment;
  }
  set markerAlignment(value: LyraTimelineMarkerAlignment) {
    const normalized = TIMELINE_MARKER_ALIGNMENT.normalizeReflected(this, 'marker-alignment', value);
    const previous = this._markerAlignment;
    if (previous === normalized) return;
    this._markerAlignment = normalized;
    this.requestUpdate('markerAlignment', previous);
  }

  /** The timeline's accessible name, for assistive technology. Especially useful when more than one
   *  timeline is on the page. A host `aria-label` wins over it; both win over the localized
   *  default `"Timeline"`. Whitespace-only text is ignored. */
  @property() label = '';

  private _scale: LyraTimelineScale = 'flow';
  /**
   * How items are distributed along the main axis.
   *
   * `'flow'` (the default) is an evenly-spaced sequence, where
   * `timestamp` is rendered as text but carries no positional meaning. `'time'` positions each item
   * at its true proportion of the time range, so a gap of weeks and a gap of decades no longer look
   * identical — the shape of the history becomes visible.
   *
   * `'time'` needs a definite extent to distribute along, which comes from
   * `--lr-timeline-time-extent` (default `20rem` block-size when vertical, inline-size when
   * horizontal). Items are absolutely positioned within it. The `collision` property controls
   * whether nearby items overlap, fan into lanes, or collapse behind an activatable count marker.
   *
   * An item with no `timestamp` this component can parse (including one whose timestamp comes only
   * from the `timestamp` slot, which carries no machine-readable instant) keeps document order and
   * is distributed evenly, so a partially-timestamped list degrades rather than collapsing.
   */
  @property({ reflect: true, converter: TIMELINE_SCALE })
  get scale(): LyraTimelineScale {
    return this._scale;
  }
  set scale(value: LyraTimelineScale) {
    const normalized = TIMELINE_SCALE.normalizeReflected(this, 'scale', value);
    const previous = this._scale;
    if (previous === normalized) return;
    this._scale = normalized;
    this.requestUpdate('scale', previous);
  }

  private _collision: LyraTimelineCollision = 'overlap';
  /**
   * What `scale="time"` does with items that land on (nearly) the same position.
   *
   * `'overlap'` (the default) leaves them stacked on top of one
   * another. `'stack'` offsets each colliding item along the **cross** axis instead, so a dense
   * chronology with many same-period events stays readable. `'cluster'` represents each group of
   * overlapping items with one author-ordered member's count marker. Its collision window grows
   * from the ordinary 1.5%
   * floor to the rendered count button's footprint on the currently allocated axis, preventing
   * interactive markers from overlapping after an allocation or themed-size change. Activating it
   * emits `lr-cluster-activate` with the member elements but does not select or expand them. Ignored
   * unless `scale="time"`.
   */
  @property({ reflect: true, converter: TIMELINE_COLLISION })
  get collision(): LyraTimelineCollision {
    return this._collision;
  }
  set collision(value: LyraTimelineCollision) {
    const normalized = TIMELINE_COLLISION.normalizeReflected(this, 'collision', value);
    const previous = this._collision;
    if (previous === normalized) return;
    this._collision = normalized;
    this.requestUpdate('collision', previous);
  }

  /**
   * Presents the items as an ordered sequence of steps. `[part~='base']` becomes a native `<ol>`
   * (with an explicit `role="list"`, which WebKit otherwise drops from an unstyled list), and each
   * item's marker shows its step number as real, readable text instead of the decorative dot,
   * formatted for the item's effective locale. In this mode the number replaces the
   * `marker-icon` slot. Numbering follows document order, counts every default-slot item and
   * starts at `start`. Works with every orientation and scale.
   */
  @property({ type: Boolean, reflect: true }) ordered = false;

  /** The number of the first step while `ordered` is set, like a native `<ol start>`. A
   *  non-finite value numbers from 1; fractions truncate. Ignored unless `ordered`. */
  @property({ converter: blankNumberConverter(1) }) start = 1;

  /** Pins the axis start instead of deriving it from the earliest item. Ignored unless
   *  `scale="time"`; a non-finite or reversed pair falls back to the derived range. */
  @property({ attribute: false, hasChanged: timeValueChanged }) rangeStart?: Date | string | number;
  /** Pins the axis end instead of deriving it from the latest item. Ignored unless
   *  `scale="time"`; a non-finite or reversed pair falls back to the derived range. */
  @property({ attribute: false, hasChanged: timeValueChanged }) rangeEnd?: Date | string | number;

  /** Host-level `aria-label` override for the list's accessible name — wins over the localized
   *  default `"Timeline"`. Needed because the `role="list"` element lives in the shadow root and
   *  never inherits a host attribute automatically — same reasoning as `<lr-breadcrumb>`'s
   *  identical property. Unset falls back to the localized default; an explicitly empty
   *  `aria-label` attribute stays empty, and a whitespace-only one is ignored. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  // Tracks the default slot's assigned-element count purely for the `itemCount` convenience getter
  // below -- copies <lr-source-list>'s sourceCount three-part technique (pre-count in willUpdate to
  // dodge a wasted second update, reconciled in firstUpdated via the authoritative slot-based count,
  // kept live afterward via slotchange) rather than re-deriving it.
  @state() private slottedCount = 0;
  @state() private collisionClusters: readonly TimelineCluster[] =
    EMPTY_TIMELINE_CLUSTERS;
  private readonly managedClusterHiddenItems = new Set<LyraTimelineItem>();
  private readonly managedClusterRepresentatives = new Set<LyraTimelineItem>();
  private readonly clusterActivations = new Map<LyraTimelineItem, () => void>();
  private readonly timestampObservedItems = new Set<LyraTimelineItem>();
  private readonly deferredTimestampItems = new Set<LyraTimelineItem>();
  private readonly numberedItems = new Set<LyraTimelineItem>();
  private readonly clusterMeasurementFrame = new OwnedFrame(this);
  private readonly timeExtentFrame = new OwnedFrame(this);
  private readonly scrollOverflowFrame = new OwnedFrame(this);
  private focusRepairGeneration = 0;
  private cachedTimelineItems?: LyraTimelineItem[];
  private cachedTimelineItemIndex?: Map<LyraTimelineItem, number>;
  private readonly timePositionedItems = new Set<LyraTimelineItem>();
  private readonly writtenOffsets = new WeakMap<LyraTimelineItem, string>();
  private readonly writtenLanes = new WeakMap<LyraTimelineItem, string>();
  private readonly itemOffsets = new WeakMap<LyraTimelineItem, number>();
  private readonly itemLanes = new WeakMap<LyraTimelineItem, number>();
  private cachedClusterThreshold = TIMELINE_COLLISION_THRESHOLD;
  private hasTimeExtentStyles = false;
  private slotChangeSeen = false;
  private overflowItemsPending = true;
  /** Whether the overflow observer currently tracks flow items (horizontal flow mode only). */
  private overflowExtrasActive = false;
  private timeGeometryBase?: HTMLElement;
  private readonly observedTimeSizes = new WeakMap<Element, readonly [number, number]>();
  private readonly timeGeometryObserver = new OwnedResizeObserver(this, entries => {
    let anyChanged = false;
    for (const entry of entries) {
      const target = entry.target;
      const box = entry.borderBoxSize?.[0];
      const inlineSize = box ? box.inlineSize : entry.contentRect.width;
      const blockSize = box ? box.blockSize : entry.contentRect.height;
      const prev = this.observedTimeSizes.get(target);
      this.observedTimeSizes.set(target, [inlineSize, blockSize]);
      if (prev && Math.abs(prev[0] - inlineSize) < 0.5 && Math.abs(prev[1] - blockSize) < 0.5) {
        continue;
      }
      if (!prev && this.hasTimeExtentStyles && !this.timeExtentFrame.pending) {
        // Initial observation of an element whose layout was already measured on this frame.
        continue;
      }
      anyChanged = true;
      this.invalidateTimeGeometry(target === this.timeGeometryBase ? undefined : target);
    }
    if (!anyChanged) return;
    if (this._effectiveOrientation === 'horizontal') this.scrollOverflow.measure();
    this.syncScrollTabStop();
    this.scheduleTimeExtentMeasurement();
    if (this.collision === 'cluster') this.scheduleClusterMeasurement();
  });
  private readonly geometryObservedItems = new Set<Element>();
  private readonly itemGeometry = new Map<Element, { bottom: number; extent: number }>();

  /** Small timelines keep overflow observation active for unit/migration parity; large vertical
   *  timelines skip it completely because vertical strips never scroll inline and measuring them
   *  inside `hostUpdated()` forces a full-tree synchronous layout. */
  private get needsScrollOverflow(): boolean {
    return this._effectiveOrientation === 'horizontal' || this.slottedCount <= 32;
  }

  /** Gates the horizontal [part~='base'] edge fade on the strip genuinely overflowing, with
   *  one-sided/RTL-aware logical-edge state -- see --lr-scroll-fade-size and timeline.styles.ts. */
  private scrollOverflow = observeScrollOverflow(
    this,
    () => (this.needsScrollOverflow ? this.renderRoot.querySelector('[part~="base"]') : null),
    () => {
      this.scheduleTimeExtentMeasurement();
      if (this.scale === 'time' && this.collision === 'cluster') {
        this.scheduleClusterMeasurement();
      }
      // The one path that flips overflow with no host update for `updated()` to ride on.
      this.syncScrollTabStop();
    },
    (measure) => this.scrollOverflowFrame.schedule(measure),
  );

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) this.itemGeometry?.clear();
    super.requestUpdate(...args);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated && this.orientation === 'auto') this.armAutoOrientation();
    if (this.hasUpdated) {
      this.scheduleAfterUpdate(
        () => {
          this.applyTimeScale();
          this.syncItemObservations();
          this.syncOrdinals();
        },
        'timeline-clusters'
      );
    }
  }

  override disconnectedCallback(): void {
    this.cancelClusterMeasurement();
    this.timeExtentFrame.cancel();
    this.scrollOverflowFrame.cancel();
    this.focusRepairGeneration += 1;
    this.restoreClusterPresentation();
    this.restoreClusterVisibility();
    this.clearDeferredTimestamps();
    this.syncTimestampObservers([]);
    this.clearTimeStyles();
    this.cachedClusterThreshold = TIMELINE_COLLISION_THRESHOLD;
    this.hasTimeExtentStyles = false;
    this.slotChangeSeen = false;
    this.invalidateTimelineItems();
    this.syncOrdinals();
    // Release the overflow observer's references to the items; reconnecting enrolls them again.
    if (this.overflowExtrasActive) {
      this.scrollOverflow.replaceExtras([]);
      this.overflowExtrasActive = false;
    }
    this.overflowItemsPending = true;
    this.stopTimeGeometryObserver();
    if (this.collisionClusters.length > 0) {
      this.collisionClusters = EMPTY_TIMELINE_CLUSTERS;
    }
    this.resetAutoOrientation();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    // Observers and frames belong to the previous document's realm; connectedCallback() re-arms them.
    this.resetAutoOrientation();
    this.cancelClusterMeasurement();
    this.timeExtentFrame.cancel();
    this.scrollOverflowFrame.cancel();
    this.stopTimeGeometryObserver();
  }

  /** Observes the host while `orientation="auto"`; idempotent. */
  private armAutoOrientation(): void {
    if (this.autoOrientationObserver.active) return;
    this.autoOrientationObserver.clear();
    this.autoOrientationObserver.observe(this);
  }

  private resetAutoOrientation(): void {
    this.autoOrientationFrame.cancel();
    this.autoOrientationObserver.clear();
    this.measuredInlineSize = Number.NaN;
  }

  /** Resolves `effectiveOrientation` from `orientation` and, while `auto`, the last measurement,
   *  and mirrors it to the host's `data-effective-orientation` attribute that the styles key on. */
  private syncEffectiveOrientation(): void {
    const auto = this.orientation === 'auto';
    const next: LyraOrientation = auto
      ? this.autoRunsAsRow()
        ? 'horizontal'
        : 'vertical'
      : (this.orientation as LyraOrientation);
    if (auto) {
      if (this.getAttribute('data-effective-orientation') !== next) {
        this.setAttribute('data-effective-orientation', next);
      }
    } else if (this.hasAttribute('data-effective-orientation')) {
      this.removeAttribute('data-effective-orientation');
    }
    if (this._effectiveOrientation !== next) this._effectiveOrientation = next;
    setCustomState(this.timelineInternals, 'stacked', next !== 'horizontal');
  }

  /** The host's untransformed content-box inline size, the same quantity the resize observer
   *  reports, so the first-render seed and every later observation agree under an ancestor
   *  `transform: scale()` or with host padding and borders. */
  private layoutContentInlineSize(): number {
    const width = layoutAxisExtent(this, 'width').size;
    const view = this.ownerDocument?.defaultView;
    if (!view) return width;
    const style = view.getComputedStyle(this);
    const edges = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'] as const;
    let inset = 0;
    for (const edge of edges) {
      const value = Number.parseFloat(style[edge]);
      if (Number.isFinite(value)) inset += value;
    }
    return width - inset;
  }

  /** Whether an `auto` timeline has room for a row: about 10em (in its own computed font size)
   *  per item. An unmeasured or collapsed width keeps the column. */
  private autoRunsAsRow(): boolean {
    const width = this.measuredInlineSize;
    if (!Number.isFinite(width) || width <= 0) return false;
    const view = this.ownerDocument?.defaultView;
    if (!view) return false;
    const fontSize = Number.parseFloat(view.getComputedStyle(this).fontSize);
    if (!Number.isFinite(fontSize) || fontSize <= 0) return false;
    return width >= Math.max(1, this.slottedCount) * fontSize * AUTO_ROW_ITEM_EMS;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated) {
      // Must count only children assigned to the *default* slot -- an explicit slot="" attribute
      // still assigns to the default slot per the HTML slot algorithm, so check the attribute's
      // value rather than its mere presence. Seed `cachedTimelineItems` in the same linear pass so
      // `applyTimeScale()` and `onSlotChange()` avoid re-scanning thousands of children.
      const itemTag = tag('timeline-item');
      const initial: LyraTimelineItem[] = [];
      for (let child = this.firstElementChild; child; child = child.nextElementSibling) {
        if (!child.getAttribute('slot') && child.localName === itemTag) {
          initial.push(child as LyraTimelineItem);
        }
      }
      this.cachedTimelineItems = initial;
      this.cachedTimelineItemIndex = undefined;
      this.slottedCount = initial.length;
    }
    if (!this.hasUpdated || changed.has('orientation') || changed.has('slottedCount')) {
      this.syncEffectiveOrientation();
    }
    if (this.isConnected && this.orientation === 'auto') {
      const measure = () => {
        const width = this.layoutContentInlineSize();
        this.measuredInlineSize = width > 0 ? width : Number.NaN;
        this.syncEffectiveOrientation();
      };
      // Seed the first render from the current allocation so a client-rendered auto timeline does
      // not paint one axis and then flip (deferred past hydration, which keeps the column the
      // server rendered); the observer owns every later change. Re-entering auto measures afresh
      // for the same reason, since nothing observed the allocation while it was off.
      if (!this.hasUpdated) this.seedFirstRenderState(measure);
      else if (changed.has('orientation')) measure();
    }
    if (!this.hasUpdated) {
      this.seedFirstRenderState(() => this.applyTimeScale());
    } else if (
      changed.has('scale') ||
      changed.has('collision') ||
      changed.has('rangeStart') ||
      changed.has('rangeEnd') ||
      changed.has('_effectiveOrientation')
    ) {
      this.applyTimeScale();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Flow items share overflow observation; time-positioned items use target-specific geometry
    // invalidation so an item resize does not remeasure every sibling. Structural updates enroll
    // only new targets, while allocation and placement changes refresh the complete geometry.
    // The accessible name never moves an item, so a label-only update keeps the measured geometry.
    if (changed.size === 0 || [...changed.keys()].some(key => key !== 'accessibleLabel' && key !== 'label')) this.invalidateTimeGeometry();
    // Toggling `ordered` swaps the base element, which the geometry observer must follow.
    if (this.overflowItemsPending || changed.has('scale') || changed.has('_effectiveOrientation') || changed.has('ordered')) this.syncItemObservations();
    if (changed.has('ordered') || changed.has('start')) this.syncOrdinals();
    // After the controller's own `hostUpdated()` measurement, which Lit runs before this method,
    // so the overflow attribute read below is this render's.
    this.syncScrollTabStop();
    if (this.scale === 'time' || this.hasTimeExtentStyles) this.scheduleTimeExtentMeasurement();
    if (
      (changed.has('collisionClusters') || changed.has('_effectiveOrientation')) &&
      this.collisionClusters.length > 0
    ) {
      this.scheduleClusterMeasurement();
    }
    if (this.collisionClusters.length > 0) {
      this.syncClusterPresentations(this.collisionClusters);
    }
    if (this.orientation === 'auto') this.armAutoOrientation();
    else this.resetAutoOrientation();
  }

  /** Makes the horizontal strip reachable by keyboard while, and only while, it genuinely
   *  overflows.
   *
   *  Gated on real overflow so a strip that fits (and the `vertical` default, whose rules never
   *  give `[part~='base']` a scrolling axis at all) still costs a keyboard user nothing -- and
   *  returns to the `tabindex="-1"` the template renders rather than dropping the attribute, so a
   *  consumer's own script-focus target survives. Written as an attribute rather than through the
   *  template because overflow is measured, not rendered; the static `tabindex` in `render()` is
   *  cloned once and never re-committed, so an imperative write here is stable. */
  private syncScrollTabStop(): void {
    const base = this.renderRoot.querySelector<HTMLElement>('[part~="base"]');
    if (!base) return;
    if (this._effectiveOrientation !== 'horizontal') {
      if (base.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE)) base.removeAttribute(SCROLL_OVERFLOW_ATTRIBUTE);
      if (base.hasAttribute(SCROLL_START_ATTRIBUTE)) base.removeAttribute(SCROLL_START_ATTRIBUTE);
      if (base.hasAttribute(SCROLL_END_ATTRIBUTE)) base.removeAttribute(SCROLL_END_ATTRIBUTE);
    }
    const reachableOnlyByScrolling =
      this._effectiveOrientation === 'horizontal' &&
      base.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE);
    const nextTabIndex = reachableOnlyByScrolling ? '0' : '-1';
    if (base.getAttribute('tabindex') !== nextTabIndex) base.setAttribute('tabindex', nextTabIndex);
  }

  private countTimelineItems(slot: HTMLSlotElement): number {
    return slot.assignedElements({ flatten: true }).filter((element) => element.localName === tag('timeline-item')).length;
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Fallback reconciliation for slot-forwarding / engines that don't fire `slotchange` for content
    // present at parse time.
    this.scheduleAfterUpdate(
      () => {
        if (this.slotChangeSeen) return;
        this.updateBrowserDerivedState(() => {
          const slot = this.shadowRoot!.querySelector(
            'slot'
          ) as HTMLSlotElement;
          this.invalidateTimelineItems();
          this.overflowItemsPending = true;
          this.slottedCount = this.countTimelineItems(slot);
          this.applyTimeScale();
          this.syncItemObservations();
          this.syncOrdinals();
        });
      },
      'timeline-first-slot-reconciliation'
    );
  }

  /** Read-only, live-updated count of default-slot `<lr-timeline-item>` assignments, including
   *  flattened forwarding slots — handy for building a `"{count} events"` header without
   *  hand-counting DOM children. */
  get itemCount(): number {
    return this.slottedCount;
  }

  private onSlotChange = (): void => {
    this.slotChangeSeen = true;
    const previous = this.cachedTimelineItems;
    const next = this.collectTimelineItems();
    const unchanged =
      this.hasUpdated &&
      previous !== undefined &&
      previous.length === next.length &&
      this.slottedCount === next.length &&
      previous.every((item, index) => item === next[index]);
    this.cachedTimelineItems = next;
    this.cachedTimelineItemIndex = undefined;
    if (unchanged) {
      if (this.overflowItemsPending) this.syncItemObservations();
      return;
    }
    this.overflowItemsPending = true;
    this.invalidateTimeGeometry();
    this.updateBrowserDerivedState(() => {
      this.slottedCount = next.length;
      this.applyTimeScale();
      this.syncItemObservations();
    });
    this.syncOrdinals();
  };

  /** The step number `ordered` gives the first item. */
  private get firstOrdinal(): number {
    return finiteInteger(this.start, 1);
  }

  /** Pushes each item's step number (or clears it when `ordered` is off), and clears the number of
   *  every item that has left this timeline since the last pass. */
  private syncOrdinals(): void {
    if (!this.ordered && this.numberedItems.size === 0) return;
    const items = this.isConnected ? this.timelineItems() : [];
    const current = new Set<LyraTimelineItem>(items);
    for (const item of this.numberedItems) {
      if (current.has(item)) continue;
      if (releaseOwnership(ordinalOwners, item, this) && isTimelineOrdinalItem(item)) item[SET_TIMELINE_ITEM_ORDINAL](undefined);
      this.numberedItems.delete(item);
    }
    const first = this.firstOrdinal;
    items.forEach((item, index) => {
      if (!isTimelineOrdinalItem(item)) return;
      item[SET_TIMELINE_ITEM_ORDINAL](this.ordered ? first + index : undefined);
      if (this.ordered) {
        this.numberedItems.add(item);
        ordinalOwners.set(item, this);
      } else {
        this.numberedItems.delete(item);
        releaseOwnership(ordinalOwners, item, this);
      }
    });
  }

  /** @internal Reconciles a late-upgraded item's time tracking and reads its step number. */
  [TIMELINE_ITEM_ORDINAL_OF](item: Element): number | undefined {
    if (this.scale === 'time' && this.hasUpdated) this.onTimelineItemTimestampChange();
    if (!this.ordered) return undefined;
    let index = this.timelineItemIndex().get(item as LyraTimelineItem);
    if (index === undefined) {
      // An item connecting before this slot's slotchange is not in the cached list yet.
      this.invalidateTimelineItems();
      index = this.timelineItemIndex().get(item as LyraTimelineItem);
    }
    if (index === undefined) return undefined;
    this.numberedItems.add(item as LyraTimelineItem);
    ordinalOwners.set(item, this);
    return this.firstOrdinal + index;
  }

  private onTimelineItemTimestampChange = (): void => {
    if (!this.isConnected) return;
    this.scheduleAfterUpdate(
      () => this.applyTimeScale(),
      'timeline-item-timestamps'
    );
  };

  private syncTimestampObservers(items: readonly LyraTimelineItem[]): void {
    const current = new Set(items);
    for (const item of this.timestampObservedItems) {
      if (current.has(item)) continue;
      if (isTimelineClusterItemContract(item)) {
        item[OBSERVE_TIMELINE_ITEM_TIMESTAMP](
          this.onTimelineItemTimestampChange,
          false
        );
      }
      this.timestampObservedItems.delete(item);
    }
    for (const item of current) {
      if (this.timestampObservedItems.has(item)) continue;
      if (!isTimelineClusterItemContract(item)) continue;
      item[OBSERVE_TIMELINE_ITEM_TIMESTAMP](
        this.onTimelineItemTimestampChange,
        true
      );
      this.timestampObservedItems.add(item);
    }
  }

  private invalidateTimelineItems(): void {
    this.cachedTimelineItems = undefined;
    this.cachedTimelineItemIndex = undefined;
  }

  /** The slotted `<lr-timeline-item>` children, in document order. */
  private timelineItems(): LyraTimelineItem[] {
    return this.cachedTimelineItems ??= this.collectTimelineItems();
  }

  private timelineItemIndex(): Map<LyraTimelineItem, number> {
    if (!this.cachedTimelineItemIndex) {
      const items = this.timelineItems();
      const map = new Map<LyraTimelineItem, number>();
      for (let index = 0; index < items.length; index++) map.set(items[index]!, index);
      this.cachedTimelineItemIndex = map;
    }
    return this.cachedTimelineItemIndex;
  }

  private collectTimelineItems(): LyraTimelineItem[] {
    const slot = this.shadowRoot?.querySelector('slot') as HTMLSlotElement | null;
    const elements = slot
      ? slot.assignedElements({ flatten: true })
      : Array.from(this.children).filter(
          (element) => !element.getAttribute('slot')
        );
    return elements
      .filter(
        (element): element is LyraTimelineItem =>
          element.localName === tag('timeline-item')
      );
  }

  /** The axis bounds: an explicitly pinned pair when both ends are finite and ordered, otherwise
   *  the earliest and latest parseable item timestamps. `null` when fewer than two distinct
   *  instants exist, since a zero-width range cannot be divided. */
  private timeRange(stamps: readonly (number | null)[]): [number, number] | null {
    const pinnedStart = timelineEpochMs(this.rangeStart);
    const pinnedEnd = timelineEpochMs(this.rangeEnd);
    if (pinnedStart !== null && pinnedEnd !== null && pinnedEnd > pinnedStart) {
      return [pinnedStart, pinnedEnd];
    }
    let lo = Infinity, hi = -Infinity;
    for (const stamp of stamps) {
      if (stamp === null) continue;
      if (stamp < lo) lo = stamp;
      if (stamp > hi) hi = stamp;
    }
    return hi > lo ? [lo, hi] : null;
  }

  /**
   * Writes each item's position as a percentage into `--_lr-timeline-item-offset`, consumed by
   * timeline.styles.ts's `scale="time"` rules.
   *
   * Deliberately a style write on the light-DOM child rather than a wrapper element per item: the
   * component never mutates its children's content or structure. The private position properties
   * and cluster visibility marker are presentation-only and are removed when their modes end.
   */
  private setItemOffset(item: LyraTimelineItem, clamped: number): void {
    const value = `${clamped * 100}%`;
    this.itemOffsets.set(item, clamped);
    if (this.writtenOffsets.get(item) !== value) {
      this.writtenOffsets.set(item, value);
      item.style.setProperty('--_lr-timeline-item-offset', value);
      this.itemGeometry.delete(item);
    }
  }

  private clearDeferredTimestamps(): void {
    for (const item of this.deferredTimestampItems) {
      if (isTimelineClusterItemContract(item)) item[SET_TIMELINE_DEFER_TIMESTAMP]?.(false);
    }
    this.deferredTimestampItems.clear();
  }

  private syncDeferredTimestamps(items: readonly LyraTimelineItem[]): void {
    const defer =
      this.scale !== 'time' &&
      this._effectiveOrientation !== 'horizontal' &&
      items.length > 200;
    if (!defer) {
      if (this.deferredTimestampItems.size > 0) this.clearDeferredTimestamps();
      return;
    }
    const eagerWindow = 48;
    const nextDeferred = new Set<LyraTimelineItem>();
    for (let index = eagerWindow; index < items.length; index++) {
      const item = items[index]!;
      nextDeferred.add(item);
      if (!this.deferredTimestampItems.has(item) && isTimelineClusterItemContract(item)) {
        item[SET_TIMELINE_DEFER_TIMESTAMP]?.(true);
      }
    }
    for (const previous of this.deferredTimestampItems) {
      if (!nextDeferred.has(previous) && isTimelineClusterItemContract(previous)) {
        previous[SET_TIMELINE_DEFER_TIMESTAMP]?.(false);
      }
    }
    this.deferredTimestampItems.clear();
    for (const item of nextDeferred) this.deferredTimestampItems.add(item);
  }

  private applyTimeScale(): void {
    if (this.scale !== 'time') {
      this.cachedClusterThreshold = TIMELINE_COLLISION_THRESHOLD;
      if (this.hasTimeExtentStyles) this.scheduleTimeExtentMeasurement();
      this.overflowItemsPending = true;
      if (this.timestampObservedItems.size) this.syncTimestampObservers([]);
      this.clearTimeStyles();
      this.applyCollisionClusters([]);
      this.syncDeferredTimestamps(this.timelineItems());
      return;
    }
    if (this.deferredTimestampItems.size > 0) this.clearDeferredTimestamps();
    this.scheduleTimeExtentMeasurement();
    const items = this.timelineItems();
    const currentItems = new Set(items);
    this.syncTimestampObservers(items);
    const clusterThreshold =
      this.collision === 'cluster'
        ? this.cachedClusterThreshold
        : (this.cachedClusterThreshold = TIMELINE_COLLISION_THRESHOLD);
    for (const previous of this.timePositionedItems) {
      if (currentItems.has(previous) || !releaseOwnership(timeStyleOwners, previous, this)) continue;
      previous.style.removeProperty('--_lr-timeline-item-offset');
      previous.style.removeProperty('--_lr-timeline-item-lane');
      this.writtenOffsets.delete(previous);
      this.writtenLanes.delete(previous);
      this.itemOffsets.delete(previous);
      this.itemLanes.delete(previous);
      this.itemGeometry.delete(previous);
    }
    this.timePositionedItems.clear();
    for (const item of items) {
      this.timePositionedItems.add(item);
      timeStyleOwners.set(item, this);
    }
    const stamps = items.map((item) => itemEpochMs(item));
    const range = this.timeRange(stamps);
    const lastIndex = Math.max(1, items.length - 1);
    const offsets = new Array<number>(items.length).fill(0);
    for (let index = 0; index < items.length; index++) {
      const stamp = stamps[index] ?? null;
      // An unparseable/absent timestamp keeps document order and is spread evenly, so a partially
      // timestamped list degrades instead of stacking every unknown at the origin.
      // finiteRatio() keeps a range spanning the whole number line from overflowing to NaN.
      const ratio =
        range && stamp !== null
          ? finiteRatio(stamp, range[0], range[1])
          : this.collision === 'cluster' && stamp !== null
          ? 0
          : index / lastIndex;
      offsets[index] = Math.min(1, Math.max(0, ratio));
    }
    const clusters =
      this.collision === 'cluster'
        ? this.buildCollisionClusters(items, offsets, clusterThreshold)
        : [];
    this.applyCollisionClusters(clusters);
    for (let index = 0; index < items.length; index++) {
      const item = items[index]!;
      const clamped = offsets[index]!;
      if (this.managedClusterHiddenItems.has(item)) {
        this.itemOffsets.set(item, clamped);
        continue;
      }
      this.setItemOffset(item, clamped);
    }
    for (const cluster of clusters) {
      this.setItemOffset(cluster.items[0]!, cluster.offset);
    }
    this.applyCollisionLanes(items, offsets);
    if (this.collision === 'cluster' && this.managedClusterRepresentatives.size > 0) {
      this.scheduleClusterMeasurement();
    }
  }

  /** Removes the time-scale position styles this timeline still owns. */
  private clearTimeStyles(): void {
    for (const item of this.timePositionedItems) {
      if (!releaseOwnership(timeStyleOwners, item, this)) continue;
      item.style.removeProperty('--_lr-timeline-item-offset');
      item.style.removeProperty('--_lr-timeline-item-lane');
      this.writtenOffsets.delete(item);
      this.writtenLanes.delete(item);
      this.itemOffsets.delete(item);
      this.itemLanes.delete(item);
    }
    this.timePositionedItems.clear();
  }

  /**
   * Assigns each time-scaled item a cross-axis lane so coincident items stop covering each other.
   *
   * Walks items in ascending offset order and gives each the lowest lane not already taken by a
   * still-colliding earlier item, so a run of three same-year events occupies lanes 0/1/2 while an
   * isolated event later on returns to lane 0 rather than inheriting the run's depth.
   */
  private applyCollisionLanes(
    items: readonly LyraTimelineItem[],
    offsets: readonly number[]
  ): void {
    if (this.collision !== 'stack') {
      for (const item of items) {
        if (!this.writtenLanes.has(item)) continue;
        this.writtenLanes.delete(item);
        this.itemLanes.delete(item);
        item.style.removeProperty('--_lr-timeline-item-lane');
        this.itemGeometry.delete(item);
      }
      return;
    }
    // `offsets` holds one entry per item.
    const order = items
      .map((_, index) => index)
      .sort((a, b) => offsets[a]! - offsets[b]!);
    // Lane -> the offset of the last item placed in it. An item may reuse a lane once the previous
    // occupant is far enough away to no longer overlap.
    const laneTails: number[] = [];
    const lanes = new Array<number>(items.length).fill(0);
    for (const index of order) {
      const offset = offsets[index]!;
      let lane = laneTails.findIndex(
        (tail) => offset - tail >= TIMELINE_COLLISION_THRESHOLD,
      );
      if (lane === -1) lane = laneTails.length;
      laneTails[lane] = offset;
      lanes[index] = lane;
    }
    items.forEach((item, index) => {
      const lane = lanes[index]!;
      const value = String(lane);
      this.itemLanes.set(item, lane);
      if (this.writtenLanes.get(item) !== value) {
        this.writtenLanes.set(item, value);
        item.style.setProperty('--_lr-timeline-item-lane', value);
        this.itemGeometry.delete(item);
      }
    });
  }

  /** Groups sorted offsets into bounded collision windows. Each window is anchored at its first
   * item rather than chained transitively through every adjacent neighbour, so a large uniformly
   * dense history becomes a sequence of useful count markers instead of one axis-wide group. */
  private buildCollisionClusters(
    items: readonly LyraTimelineItem[],
    offsets: readonly number[],
    threshold: number
  ): readonly TimelineCluster[] {
    // `offsets` holds one entry per item.
    const order = items
      .map((_, index) => index)
      .sort((a, b) => offsets[a]! - offsets[b]! || a - b);
    const clusters: TimelineCluster[] = [];
    let window: number[] = [];
    let windowStart = 0;

    const flush = (): void => {
      if (window.length < 2) {
        window = [];
        return;
      }
      const memberIndexes = [...window].sort((a, b) => a - b);
      clusters.push({
        offset: windowStart,
        items: memberIndexes.map((index) => items[index]!),
      });
      window = [];
    };

    for (const index of order) {
      const offset = offsets[index]!;
      if (
        window.length > 0 &&
        offset - windowStart >= threshold
      ) {
        flush();
      }
      if (window.length === 0) windowStart = offset;
      window.push(index);
    }
    flush();
    return clusters;
  }

  /** Whether an item carries author-authored inline declarations beyond our own time-scale props. */
  private hasAuthorInlineStyle(item: LyraTimelineItem): boolean {
    const ownProps = (this.writtenOffsets.has(item) ? 1 : 0) + (this.writtenLanes.has(item) ? 1 : 0);
    return item.style.length > ownProps;
  }

  /** The minimum fraction shared with stack mode, widened when the rendered native actions need
   * more of the allocated axis to avoid overlapping hit targets. Re-evaluated in a single rAF read
   * pass after cluster writes and by the existing owner-realm ResizeObserver attached to the base
   * and visible items. */
  private clusterCollisionThreshold(): number {
    if (this.managedClusterRepresentatives.size === 0) return TIMELINE_COLLISION_THRESHOLD;
    const base = this.renderRoot.querySelector<HTMLElement>('[part~="base"]');
    if (!base) return TIMELINE_COLLISION_THRESHOLD;
    const horizontal = this._effectiveOrientation === 'horizontal';
    const axisExtent = horizontal ? base.clientWidth : base.clientHeight;
    if (!Number.isFinite(axisExtent) || axisExtent <= 0) {
      return TIMELINE_COLLISION_THRESHOLD;
    }
    const baseScale = layoutScale(base);
    const axisScale = horizontal ? baseScale.x : baseScale.y;
    const sampleBuckets = this.managedClusterRepresentatives.size > 1 ? new Set<number>() : undefined;
    let markerExtent = 0;
    for (const item of this.managedClusterRepresentatives) {
      const marker = item.shadowRoot?.querySelector<HTMLElement>(
        '[part="cluster"]'
      );
      if (!marker) continue;
      if (sampleBuckets && !this.hasAuthorInlineStyle(item) && !item.hasAttribute('class')) {
        const textLength = marker.textContent?.length ?? 0;
        if (sampleBuckets.has(textLength)) continue;
        sampleBuckets.add(textLength);
      }
      const rect = marker.getBoundingClientRect();
      const extent = (horizontal ? rect.width : rect.height) / axisScale;
      if (extent > markerExtent) markerExtent = extent;
    }
    if (!Number.isFinite(markerExtent) || markerExtent <= 0) {
      return TIMELINE_COLLISION_THRESHOLD;
    }
    return Math.max(
      TIMELINE_COLLISION_THRESHOLD,
      markerExtent / axisExtent
    );
  }

  /** Visible time-scaled items that can govern the axis overhang or cross-axis height.
   *  Hidden cluster members never contribute geometry; very large visible lists measure the
   *  trailing boundary or highest-lane items instead of sorting or querying thousands of rows. */
  private timeGeometryCandidates(): LyraTimelineItem[] {
    const visible: LyraTimelineItem[] = [];
    for (const item of this.timelineItems()) {
      if (!this.managedClusterHiddenItems.has(item)) visible.push(item);
    }
    if (visible.length <= 128) return visible;
    const horizontal = this._effectiveOrientation === 'horizontal';
    if (!horizontal) {
      // Single O(N) pass: retain the top 16 highest-offset boundary items plus the trailing 4 items.
      const topLimit = 16;
      const topItems: LyraTimelineItem[] = [];
      const topOffsets: number[] = [];
      const findMinIndex = (): number => {
        let minIdx = 0;
        for (let j = 1; j < topOffsets.length; j++) {
          if (topOffsets[j]! < topOffsets[minIdx]!) minIdx = j;
        }
        return minIdx;
      };
      let minTopIdx = 0;
      for (let i = 0; i < visible.length; i++) {
        const item = visible[i]!;
        const offset = this.itemOffsets.get(item) ?? 0;
        if (topItems.length < topLimit) {
          topItems.push(item);
          topOffsets.push(offset);
          if (topItems.length === topLimit) minTopIdx = findMinIndex();
        } else if (offset >= topOffsets[minTopIdx]!) {
          topItems[minTopIdx] = item;
          topOffsets[minTopIdx] = offset;
          minTopIdx = findMinIndex();
        }
      }
      const selected = new Set<LyraTimelineItem>(topItems);
      for (let i = Math.max(0, visible.length - 4); i < visible.length; i++) selected.add(visible[i]!);
      return [...selected];
    }
    if (this.collision === 'stack') {
      let maxLane = 0;
      for (const item of visible) {
        const lane = this.itemLanes.get(item) ?? 0;
        if (lane > maxLane) maxLane = lane;
      }
      const floor = Math.max(0, maxLane - 2);
      const highLane: LyraTimelineItem[] = [];
      for (const item of visible) {
        if ((this.itemLanes.get(item) ?? 0) >= floor) highLane.push(item);
      }
      if (highLane.length <= 128) return highLane;
      const step = Math.ceil(highLane.length / 128);
      const sampled: LyraTimelineItem[] = [];
      for (let i = 0; i < highLane.length; i += step) sampled.push(highLane[i]!);
      if (sampled[sampled.length - 1] !== highLane[highLane.length - 1]) sampled.push(highLane[highLane.length - 1]!);
      return sampled;
    }
    const selected = new Set<LyraTimelineItem>();
    for (let i = 0; i < 32; i++) selected.add(visible[i]!);
    for (let i = visible.length - 32; i < visible.length; i++) selected.add(visible[i]!);
    const step = Math.max(1, Math.floor((visible.length - 64) / 64));
    for (let i = 32; i < visible.length - 32 && selected.size < 128; i += step) selected.add(visible[i]!);
    return [...selected];
  }

  /** Absolute time items do not contribute intrinsic height. Batch all geometry reads before any
   *  style write in a single rAF pass; flow timelines clear stale styles once and skip rAF work. */
  private scheduleTimeExtentMeasurement(): void {
    if (this.scale !== 'time') {
      if (!this.hasTimeExtentStyles) return;
      this.timeExtentFrame.cancel();
      const base = this.renderRoot.querySelector<HTMLElement>('[part~="base"]');
      if (base) {
        base.style.removeProperty('--_lr-timeline-trailing-extent');
        base.style.removeProperty('--_lr-timeline-content-height');
      }
      this.hasTimeExtentStyles = false;
      return;
    }
    if (this.timeExtentFrame.pending) return;
    this.timeExtentFrame.schedule(() => {
      const base = this.renderRoot.querySelector<HTMLElement>('[part~="base"]');
      if (!base) return;
      // Read phase: gather all layout metrics before mutating any custom properties on base.
      const horizontal = this._effectiveOrientation === 'horizontal';
      let overhang = 0;
      let contentHeight: string | null = null;
      if (!horizontal) {
        const bottom = base.getBoundingClientRect().bottom;
        const scaleY = layoutScale(base).y;
        for (const item of this.timeGeometryCandidates()) {
          const geometry = this.timeItemGeometry(item, bottom, scaleY);
          if (geometry.bottom > overhang) overhang = geometry.bottom;
        }
      } else if (this.collision !== 'cluster') {
        let extent = 0;
        for (const item of this.timeGeometryCandidates()) {
          const value = this.timeItemGeometry(item, 0).extent;
          if (value > extent) extent = value;
        }
        contentHeight = `${extent + Math.max(0, base.offsetHeight - base.clientHeight)}px`;
      }
      // Write phase: commit custom properties once after all layout reads have completed.
      const trailing = `${Math.ceil(overhang)}px`;
      if (base.style.getPropertyValue('--_lr-timeline-trailing-extent') !== trailing) {
        base.style.setProperty('--_lr-timeline-trailing-extent', trailing);
      }
      if (contentHeight === null) {
        if (base.style.getPropertyValue('--_lr-timeline-content-height') !== '') {
          base.style.removeProperty('--_lr-timeline-content-height');
        }
      } else if (base.style.getPropertyValue('--_lr-timeline-content-height') !== contentHeight) {
        base.style.setProperty('--_lr-timeline-content-height', contentHeight);
      }
      this.hasTimeExtentStyles = true;
    });
  }

  private syncItemObservations(): void {
    this.syncTimeGeometryObserver();
    const observeFlowExtras = this.needsScrollOverflow && this.scale !== 'time';
    if (this.overflowItemsPending || observeFlowExtras !== this.overflowExtrasActive) {
      if (observeFlowExtras) {
        this.scrollOverflow.replaceExtras(this.timelineItems());
        this.overflowExtrasActive = true;
      } else if (this.overflowExtrasActive) {
        this.scrollOverflow.replaceExtras([]);
        this.overflowExtrasActive = false;
      }
      this.overflowItemsPending = false;
    }
  }

  private invalidateTimeGeometry(item?: Element): void {
    if (item) this.itemGeometry.delete(item);
    else this.itemGeometry.clear();
  }

  /** `baseBottom` is visual; the cached overhang is layout pixels (divided by `scaleY`). */
  private timeItemGeometry(item: LyraTimelineItem, baseBottom: number, scaleY = 1): { bottom: number; extent: number } {
    let geometry = this.itemGeometry.get(item);
    if (!geometry) {
      if (this._effectiveOrientation === 'horizontal') {
        const width = item.offsetWidth;
        const height = item.offsetHeight;
        geometry = width === 0 && height === 0
          ? { bottom: 0, extent: 0 }
          : { bottom: 0, extent: item.offsetTop + height + 1 };
      } else {
        const rect = item.getBoundingClientRect();
        geometry = rect.width === 0 && rect.height === 0
          ? { bottom: 0, extent: 0 }
          : { bottom: (rect.bottom - baseBottom) / scaleY, extent: 0 };
      }
      this.itemGeometry.set(item, geometry);
    }
    return geometry;
  }

  private stopTimeGeometryObserver(): void {
    this.timeGeometryObserver.clear();
    this.timeGeometryBase = undefined;
    this.geometryObservedItems.clear();
    this.itemGeometry.clear();
  }

  private syncTimeGeometryObserver(): void {
    const view = this.ownerDocument?.defaultView;
    const base = this.renderRoot.querySelector<HTMLElement>('[part~="base"]');
    if (this.scale !== 'time' || !this.isConnected || !view || !base) {
      this.stopTimeGeometryObserver();
      return;
    }
    if (base !== this.timeGeometryBase || !this.timeGeometryObserver.active) {
      this.stopTimeGeometryObserver();
      this.timeGeometryObserver.observe(base);
      if (!this.timeGeometryObserver.active) {
        this.stopTimeGeometryObserver();
        return;
      }
      this.timeGeometryBase = base;
    }
    const items = new Set(this.timeGeometryCandidates());
    for (const previous of this.geometryObservedItems) {
      if (items.has(previous as LyraTimelineItem)) continue;
      this.timeGeometryObserver.unobserve(previous);
      this.geometryObservedItems.delete(previous);
      this.itemGeometry.delete(previous);
    }
    for (const item of items) {
      if (this.geometryObservedItems.has(item)) continue;
      this.timeGeometryObserver.observe(item);
      this.geometryObservedItems.add(item);
    }
  }

  /** Coalesces ResizeObserver-driven membership writes into the next owner-realm frame. Updating
   * observed cluster actions synchronously inside their observer callback would create a resize
   * notification loop whenever a larger count changes the action's footprint. */
  private scheduleClusterMeasurement(): void {
    if (this.clusterMeasurementFrame.pending) return;
    this.clusterMeasurementFrame.schedule(() => {
      if (this.scale !== 'time' || this.collision !== 'cluster') return;
      const nextThreshold = this.clusterCollisionThreshold();
      if (Math.abs(nextThreshold - this.cachedClusterThreshold) > 1e-9) {
        this.cachedClusterThreshold = nextThreshold;
        this.applyTimeScale();
      }
    });
  }

  private cancelClusterMeasurement(): void {
    this.clusterMeasurementFrame.cancel();
  }

  private sameClusters(
    left: readonly TimelineCluster[],
    right: readonly TimelineCluster[]
  ): boolean {
    return (
      left.length === right.length &&
      left.every(
        (cluster, index) =>
          cluster.offset === right[index]?.offset &&
          cluster.items.length === right[index]?.items.length &&
          cluster.items.every(
            (item, itemIndex) => item === right[index]?.items[itemIndex]
          )
      )
    );
  }

  private captureClusterFocusRepair(
    clusters: readonly TimelineCluster[]
  ):
    | {
        readonly item: LyraTimelineItem;
        readonly mode: 'cluster' | 'item';
        readonly snapshot: ComposedFocusRepairSnapshot;
      }
    | undefined {
    const active = safeDeepActiveElement(this.ownerDocument);
    if (!active) return undefined;
    const focusedItem = this.timelineItems().find(
      (item) =>
        item === active ||
        safelyContainsActive(item, active) ||
        safeDeepActiveElement(item.shadowRoot) === active
    );
    if (!focusedItem) return undefined;
    const wasRepresentative = this.managedClusterRepresentatives.has(focusedItem);
    const nextCluster = clusters.find((cluster) =>
      cluster.items.includes(focusedItem)
    );
    const nextRepresentative = nextCluster?.items[0];
    const mode = nextCluster ? 'cluster' : 'item';
    if (
      (mode === 'cluster' &&
        wasRepresentative &&
        nextRepresentative === focusedItem) ||
      (mode === 'item' && !wasRepresentative)
    ) {
      return undefined;
    }
    const base = this.renderRoot.querySelector<HTMLElement>('[part~="base"]');
    let snapshot: ComposedFocusRepairSnapshot | null;
    try {
      snapshot = captureComposedFocusRepair(focusedItem, base);
    } catch {
      return undefined;
    }
    if (!snapshot) return undefined;
    return {
      item: mode === 'cluster' ? nextRepresentative! : focusedItem,
      mode,
      snapshot,
    };
  }

  private scheduleClusterFocusRepair(
    repair:
      | {
          readonly item: LyraTimelineItem;
          readonly mode: 'cluster' | 'item';
          readonly snapshot: ComposedFocusRepairSnapshot;
        }
      | undefined
  ): void {
    const generation = ++this.focusRepairGeneration;
    if (!repair) return;
    void repair.item.updateComplete.then(() => {
      if (generation !== this.focusRepairGeneration || !this.isConnected) return;
      const base = this.renderRoot.querySelector<HTMLElement>('[part~="base"]');
      const target =
        repair.mode === 'cluster'
          ? repair.item.shadowRoot?.querySelector<HTMLElement>(
              '[part="cluster"]'
            ) ?? null
          : collectComposedFocusTargets(repair.item).elements[0] ?? base;
      try {
        applyComposedFocusRepair(repair.snapshot, target);
      } catch {
        // Focus ownership changed into an unreadable partial DOM after capture.
      }
    });
  }

  private applyCollisionClusters(clusters: readonly TimelineCluster[]): void {
    const frozen = Object.freeze(
      clusters.map((cluster) =>
        Object.freeze({
          offset: cluster.offset,
          items: Object.freeze([...cluster.items]),
        })
      )
    );
    const changed = !this.sameClusters(this.collisionClusters, frozen);
    const focusRepair = changed
      ? this.captureClusterFocusRepair(frozen)
      : undefined;
    const representatives = new Set(
      frozen.map((cluster) => cluster.items[0]!)
    );
    const hiddenItems = new Set(
      frozen.flatMap((cluster) =>
        cluster.items.filter((item) => !representatives.has(item))
      )
    );

    for (const item of this.managedClusterHiddenItems) {
      if (hiddenItems.has(item)) {
        if (!item.hasAttribute(CLUSTER_HIDDEN_ATTRIBUTE)) {
          item.setAttribute(CLUSTER_HIDDEN_ATTRIBUTE, '');
        }
        if (isTimelineClusterItemContract(item)) item[SET_TIMELINE_CLUSTER_HIDDEN]?.(true);
        clusterHiddenOwners.set(item, this);
        continue;
      }
      if (
        releaseOwnership(clusterHiddenOwners, item, this) &&
        item.getAttribute(CLUSTER_HIDDEN_ATTRIBUTE) === ''
      ) {
        item.removeAttribute(CLUSTER_HIDDEN_ATTRIBUTE);
        if (isTimelineClusterItemContract(item)) item[SET_TIMELINE_CLUSTER_HIDDEN]?.(false);
      }
      this.managedClusterHiddenItems.delete(item);
    }
    for (const item of hiddenItems) {
      if (this.managedClusterHiddenItems.has(item)) continue;
      // An attribute another timeline wrote is taken over; only an author's own one is left alone.
      if (!item.hasAttribute(CLUSTER_HIDDEN_ATTRIBUTE) || clusterHiddenOwners.has(item)) {
        item.setAttribute(CLUSTER_HIDDEN_ATTRIBUTE, '');
        if (isTimelineClusterItemContract(item)) item[SET_TIMELINE_CLUSTER_HIDDEN]?.(true);
        this.managedClusterHiddenItems.add(item);
        clusterHiddenOwners.set(item, this);
      }
    }

    if (changed) {
      this.restoreClusterPresentation();
      for (const cluster of frozen) {
        const representative = cluster.items[0]!;
        this.clusterActivations.set(representative, () =>
          this.activateCluster(cluster.items)
        );
        this.managedClusterRepresentatives.add(representative);
        clusterPresentationOwners.set(representative, this);
      }
      this.collisionClusters = frozen;
      this.syncClusterPresentations(frozen);
      this.scheduleClusterFocusRepair(focusRepair);
    } else if (frozen.length > 0) {
      // A representative that upgraded since the clusters were formed still needs its count
      // action; an unchanged presentation is a no-op on the item.
      this.syncClusterPresentations(this.collisionClusters);
    }
    if (changed && this.timeGeometryObserver.active) {
      this.syncTimeGeometryObserver();
    }
  }

  private syncClusterPresentations(
    clusters: readonly TimelineCluster[]
  ): void {
    if (clusters.length === 0) return;
    const format = getNumberFormat(this.effectiveLocale);
    for (const cluster of clusters) {
      const representative = cluster.items[0]!;
      const activate = this.clusterActivations.get(representative);
      if (!activate || !isTimelineClusterItemContract(representative)) continue;
      const countText = format.format(cluster.items.length);
      representative[SET_TIMELINE_CLUSTER_PRESENTATION]({
        accessibleLabel: this.localize(
          'timelineClusterCount',
          undefined,
          { count: countText }
        ),
        countText,
        activate,
      });
    }
  }

  private restoreClusterPresentation(): void {
    for (const item of this.managedClusterRepresentatives) {
      if (releaseOwnership(clusterPresentationOwners, item, this) && isTimelineClusterItemContract(item)) {
        item[SET_TIMELINE_CLUSTER_PRESENTATION](undefined);
      }
    }
    this.managedClusterRepresentatives.clear();
    this.clusterActivations.clear();
  }

  private restoreClusterVisibility(): void {
    for (const item of this.managedClusterHiddenItems) {
      if (
        releaseOwnership(clusterHiddenOwners, item, this) &&
        item.getAttribute(CLUSTER_HIDDEN_ATTRIBUTE) === ''
      ) {
        item.removeAttribute(CLUSTER_HIDDEN_ATTRIBUTE);
        if (isTimelineClusterItemContract(item)) item[SET_TIMELINE_CLUSTER_HIDDEN]?.(false);
      }
    }
    this.managedClusterHiddenItems.clear();
  }

  private activateCluster(items: readonly LyraTimelineItem[]): void {
    const snapshot = this.ownerDocument.defaultView?.Array.from(items) ?? [
      ...items,
    ];
    this.emit(
      'lr-cluster-activate',
      Object.freeze({ items: Object.freeze(snapshot) })
    );
  }

  override render(): TemplateResult {
    // An authored empty host aria-label stays empty; blank text never becomes the list's name.
    const label = hostAriaLabel(this) ?? normalizeLabel(this.label) ?? this.localize('timeline');
    // A native <ol> carries ordered-list semantics; the explicit role keeps WebKit from dropping
    // list semantics from a list whose markers are styled away.
    // Bound flush, so no template whitespace renders under an inherited white-space: pre*.
    const large = this.slottedCount > 200;
    return this.ordered
      ? html`<div class="frame"
          ><ol part="base timeline" role="list" tabindex="-1" ?data-large=${large} aria-label=${label}
            ><slot @slotchange=${this.onSlotChange}></slot></ol
          ></div>`
      : html`<div class="frame"
          ><div part="base timeline" role="list" tabindex="-1" ?data-large=${large} aria-label=${label}
            ><slot @slotchange=${this.onSlotChange}></slot></div
          ></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-timeline': LyraTimeline;
  }
}
