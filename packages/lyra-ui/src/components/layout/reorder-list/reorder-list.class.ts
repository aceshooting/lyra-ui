import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { tag } from '../../../internal/prefix.js';
import { isHandledOrComposingKey } from '../../../internal/key-guards.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isElementNode, isShadowRoot } from '../../../internal/dom-guards.js';
import { NESTED_INTERACTIVE_SELECTOR } from '../../../internal/nested-interactive.js';
import type { LyraReorderItem } from './reorder-item.class.js';
import {
  releaseReorderOwnerState,
  reorderIdentityChange,
  reorderOwnerUpdate,
  updateReorderOwnerState,
} from './reorder-owner.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { finiteCount } from '../../../internal/numbers.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { announceVia } from '../../../internal/live-region-announcement.js';
import { styles } from './reorder-list.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_reorderItemMovedPosition, LYRA_DEFAULT_reorderMoveCancelled, LYRA_DEFAULT_reorderMovePending } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_reorderItemMoved } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Which side of a `controlled` list's mounted window a cross-window move leaves through. */
export type LyraReorderCrossWindow = 'previous' | 'next';

export interface LyraReorderDetail {
  readonly order: readonly string[];
  readonly fromIndex: number;
  readonly toIndex: number;
  /** Present only on a cross-window move: the moved item's stable `value`. */
  readonly value?: string;
  /** Present only on a cross-window move: the side of the mounted window the item leaves
   *  through, toward a neighbour the list does not render. */
  readonly crossWindow?: LyraReorderCrossWindow;
}

export interface LyraReorderListEventMap {
  /** Cancelable proposed move; `preventDefault()` holds it for `finalizePendingMove()` or
   *  `revertPendingMove()`. */
  'lr-reorder-request': CustomEvent<LyraEventDetailSnapshot<LyraReorderDetail>>;
}

type ReorderFocusTarget = {
  item: LyraReorderItem;
  direction: 'up' | 'down';
  /** Composed-focused element captured when this target was armed, before the async gap
   *  `restoreFocusAfterItemUpdate` waits through (an `updateComplete`, plus -- in `controlled`
   *  mode -- the wait for the host's own matching re-render already elapsed by the time this was
   *  captured). Lets that method tell a deliberate external focus change made during the gap
   *  apart from the ordinary case where focus is still on (or was lost from) this list. */
  preScheduleFocus: Element | null;
};

/** Index of the nearest unlocked item from `fromIndex` in `direction`, or `-1` when only locked
 *  items (or the list's end) lie that way. Locked items keep their index, so a move swaps with
 *  this target, leaving any locked items between the two in place. */
function moveTargetIndex(
  items: readonly LyraReorderItem[],
  fromIndex: number,
  direction: 'up' | 'down',
): number {
  const step = direction === 'up' ? -1 : 1;
  for (let i = fromIndex + step; i >= 0 && i < items.length; i += step) {
    if (!items[i]!.locked) return i;
  }
  return -1;
}

/** True when `node` is chrome the row itself rendered, whether directly in `item`'s own shadow
 *  root or (the composed `<lr-icon-button>` move controls) inside a shadow root nested one level
 *  deeper still. Climbs shadow-root boundaries via `.host` links rather than comparing a single
 *  `getRootNode()` result, since a native `<button>` focused inside `<lr-icon-button>`'s OWN
 *  shadow root has a root node that is neither `item.shadowRoot` nor the document. */
function isRowOwnChrome(node: Element, item: LyraReorderItem): boolean {
  let root: Node = node.getRootNode();
  while (isShadowRoot(root)) {
    if (root === item.shadowRoot) return true;
    root = root.host.getRootNode();
  }
  return false;
}

/** Nested content that owns its own modifier-arrow keys: the shared nested-interactive vocabulary
 *  without its bare `[tabindex]` arm, so a focusable row wrapper still moves its row. */
const NESTED_KEY_OWNER_SELECTOR = NESTED_INTERACTIVE_SELECTOR.split(',')
  .filter((selector) => !selector.startsWith('[tabindex]'))
  .join(',');

/** The mounted window's place in a `controlled` host's longer sequence. All neutral (no
 *  neighbours, offset 0, unknown total) unless `controlled` is set. */
type ReorderWindow = {
  previous: boolean;
  next: boolean;
  start: number;
  total: number | null;
};

type MoveTarget =
  | { kind: 'local'; index: number }
  | { kind: LyraReorderCrossWindow };

/** The in-window target of a move, or the side of the window it crosses when only rows outside
 *  the mounted window lie that way, or `null` when the move has nowhere to go. */
function resolveMoveTarget(
  items: readonly LyraReorderItem[],
  fromIndex: number,
  direction: 'up' | 'down',
  window: ReorderWindow,
): MoveTarget | null {
  const index = moveTargetIndex(items, fromIndex, direction);
  if (index >= 0) return { kind: 'local', index };
  if (direction === 'up' ? window.previous : window.next) {
    return { kind: direction === 'up' ? 'previous' : 'next' };
  }
  return null;
}

/** Everything a proposed move fixes at request time. Indexes named `local*` address the mounted
 *  valid items; `fromIndex`/`toIndex` are the emitted (window-offset) positions. */
type MovePlan = {
  item: LyraReorderItem;
  /** The in-window swap partner, or `null` for a cross-window move. */
  target: LyraReorderItem | null;
  /** Whether `target` was already disabled when the move was proposed. A disabled row only loses
   *  its own move controls and can still be displaced, so only a later disable invalidates it. */
  targetWasDisabled: boolean;
  direction: 'up' | 'down';
  crossWindow: LyraReorderCrossWindow | null;
  localFrom: number;
  localTo: number;
  fromIndex: number;
  toIndex: number;
  members: LyraReorderItem[];
  values: string[];
  /** The order emitted as the event's `order`: the exact order an in-window controlled move
   *  waits for, or the mounted values without the departing item for a cross-window move. */
  expectedValues: readonly string[];
  windowStart: number;
  controlled: boolean;
};

type ReorderReconciliation = {
  /** The moved item's stable identity -- reconciliation is keyed by `value`, never by element
   *  reference, since a controlled host's own re-render may recreate the element entirely. */
  value: string;
  direction: 'up' | 'down';
  /** For an in-window move: the exact value order a matching host re-render must settle into
   *  -- the same array previously emitted as the `lr-reorder-request` event's `order`. */
  expectedValues: readonly string[];
  /** Set for a cross-window move, which completes once the host renders a different window (or
   *  window offset) that still contains the moved `value`. */
  crossWindow: LyraReorderCrossWindow | null;
  /** The mounted values and window offset when the move was requested. */
  values: readonly string[];
  windowStart: number;
};

/**
 * `<lr-reorder-list>` — a generic vertical list of `<lr-reorder-item>` rows, reorderable via
 * per-row move-up/move-down buttons (always available) or Ctrl/Cmd+ArrowUp/ArrowDown from focus
 * anywhere inside a row — the same modifier convention `<lr-tree>`'s `reorderable` and
 * `<lr-dashboard-grid>`'s `cells-draggable` already establish.
 *
 * By default this list physically moves its own slotted `<lr-reorder-item>` light-DOM nodes
 * itself, unlike `<lr-tree>`'s `reorderable` mode (a *controlled* request — `data` is host-owned
 * and nothing moves until the host reassigns it): this list has no `data` array prop, its
 * children are plain author-authored slotted content with nothing to reconcile against, so DOM
 * order genuinely is the source of truth (the same principle `<lr-tree>` relies on for its own
 * children). Setting `controlled` opts into the `<lr-tree>`-style contract instead — see its own
 * doc comment. Every item must provide a unique, nonempty `value`; invalid or duplicate identities
 * stay visible but cannot move. A `locked` item keeps its index: it has no move controls, and other
 * items moving past it swap with the nearest unlocked item, skipping over every locked one. The `lr-reorder-request` event tells the host the resulting
 * stable-id order, so it can persist it without hand-rolling its own splice/resort logic.
 *
 * An `lr-reorder-request` listener can call `preventDefault()` to hold a move open while its own
 * async work (e.g. a network call persisting the new order) is in flight -- the same
 * cancelable-event-plus-host-resolvable-pending-state pattern `<lr-confirm-bar>` and
 * `<lr-tool-approval-dialog>` already establish for their own approve/deny decisions.
 *
 * @customElement lr-reorder-list
 * @slot - `<lr-reorder-item>` elements.
 * @event lr-reorder-request - `detail: { order, fromIndex, toIndex, value?, crossWindow? }` — fired
 * before a move is applied (button click or Ctrl/Cmd+Arrow). `order` is every valid item's stable
 * `value` in the order the move WOULD produce; `fromIndex`/`toIndex` are the moved item's
 * 0-based position before/after, offset by `windowStart` while `controlled`. A cross-window move
 * (see `hasPrevious`/`hasNext`) also carries the moved item's `value` and `crossWindow`
 * (`'previous'` or `'next'`); its `order` is the mounted window without the departing item and
 * `toIndex` is the position just outside the window (`windowStart - 1`, or `windowStart` plus the
 * mounted count). In-window details keep exactly `{ order, fromIndex, toIndex }`. Cancelable: a listener calling `preventDefault()` holds the move
 * instead of applying it -- the affected `<lr-reorder-item>` exposes `:state(pending)`, every move
 * action becomes disabled, and no other move
 * can start anywhere in this list -- until the host calls `finalizePendingMove()` to apply it or
 * `revertPendingMove()` to discard it and restore the prior order. Uncanceled (the default), the
 * move applies synchronously in the same tick when `controlled` is unset;
 * while `controlled` is set it instead waits for a matching
 * host re-render, per that property's own doc comment.
 *
 * A `controlled` list can render one window of a longer host-owned sequence (a page, or a
 * virtualized slice). `has-previous`/`has-next` say rows exist outside the mounted window on that
 * side, which keeps the edge row's move control (and Ctrl/Cmd+Arrow) enabled toward it: activating
 * it emits a cross-window `lr-reorder-request` whose detail adds `value` and `crossWindow`, the
 * host applies the move to its own data and re-renders whichever window should now show, and once
 * a different window holding the moved `value` settles the list restores focus to that row and
 * announces its position. `window-start` offsets the emitted indexes and the announced position
 * to the sequence; `total-count` supplies the announced total.
 * @csspart base - The list's root wrapper (`role="list"`).
 * @cssprop [--lr-reorder-list-gap=var(--lr-space-2xs)] - Gap between rows.
 * @status stable
 * @since 6.0.0
 */
export class LyraReorderList extends LyraElement<LyraReorderListEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    reorderItemMoved: LYRA_DEFAULT_reorderItemMoved,
    reorderItemMovedPosition: LYRA_DEFAULT_reorderItemMovedPosition,
    reorderMoveCancelled: LYRA_DEFAULT_reorderMoveCancelled,
    reorderMovePending: LYRA_DEFAULT_reorderMovePending,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Projects a host-authored `aria-describedby` onto the shadow element that owns the role. */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot?.querySelector<HTMLElement>('[part="base"]') ?? null,
  );

  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-reorder-request',
  ]);

  /** Accessible-name fallback for the internal `role="list"` element when the host has no
   *  `aria-label`, matching `<lr-control-group>`. Native lists don't require an accessible name,
   *  so this has no forced fallback string when both are left unset. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Disables every item's move-up/move-down buttons and the Ctrl/Cmd+Arrow shortcut, without
   *  removing any item from the DOM or mutating any item's own `disabled` attribute. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Hides per-row move-up/move-down buttons when a row has no available move target (for example
   *  a single-item list or one with only a single unlocked row and no neighboring controlled
   *  window). Reflects as `auto-hide-controls`.
   *  @default false */
  @property({ type: Boolean, attribute: 'auto-hide-controls', reflect: true })
  autoHideControls = false;

  /** Opt-in controlled mode. Unset (the default), an uncanceled `lr-reorder-request` (or a
   *  `finalizePendingMove()` call) moves this list's own slotted `<lr-reorder-item>` light-DOM
   *  nodes itself. Set, this list stops moving anything
   *  itself -- the host is expected to reorder its OWN backing data and re-render the slotted
   *  items in the new order, the same controlled request `<lr-tree>`'s `reorderable` already
   *  establishes for its `data`-driven children. This list still has no `data` array prop (its
   *  children stay plain slotted content), so the reconciliation is keyed by each item's stable
   *  `value` rather than by element reference: once a later slot/attribute mutation settles into
   *  exactly the value order this list emitted as the triggering event's `order`, the move is
   *  complete -- boundary state, focus restore, and the `reorderItemMoved` announcement then fire
   *  against whichever element instance now holds that `value` (the host's re-render may have
   *  recreated it). Every move action stays disabled for the whole wait, every item exposes
   *  `:state(busy)` and the list's `[part="base"]` carries `aria-busy="true"`, matching a
   *  `preventDefault()`-held move. A host re-render that
   *  never reaches that exact order leaves the move pending indefinitely; one that drops the
   *  moved `value` entirely (removes or renames that row) cancels it silently, with no
   *  announcement -- the host already knows, since it made that edit itself. */
  @property({ type: Boolean, reflect: true }) controlled = false;

  /** While `controlled`, says the host's sequence has rows before the first mounted item (an
   *  earlier page or slice). The first movable row's move-up control and Ctrl/Cmd+ArrowUp then
   *  stay enabled when no unlocked row precedes it in the window, and emit a cross-window
   *  `lr-reorder-request` (`crossWindow: 'previous'`). The host applies the move and re-renders;
   *  the move completes once a different window, or the same rows at a new `windowStart`, settles
   *  with the moved `value` still mounted (then focus returns to that row and its position is
   *  announced). A settled re-render without the moved `value` (the row left the shown page)
   *  completes silently, without focus restore. Ignored unless `controlled`. Default `false`. */
  @property({ type: Boolean, attribute: 'has-previous' }) hasPrevious = false;

  /** The `hasPrevious` counterpart after the last mounted item: keeps the last movable row's
   *  move-down control enabled and emits `crossWindow: 'next'`. Ignored unless `controlled`.
   *  Default `false`. */
  @property({ type: Boolean, attribute: 'has-next' }) hasNext = false;

  /** While `controlled`, the 0-based sequence position of the first mounted valid item. Offsets
   *  `lr-reorder-request`'s `fromIndex`/`toIndex` and the announced position, so both describe the
   *  host's whole sequence rather than the mounted window. Update it in the same render as the
   *  rows it describes. Negative or non-finite values read as `0`. Ignored unless `controlled`.
   *  Default `0`. */
  @property({ converter: blankNumberConverter(0), attribute: 'window-start' }) windowStart = 0;

  /** While `controlled`, the length of the host's whole sequence, used as the announced total
   *  ("position 41 of 120"). Unset, a list with `hasPrevious`, `hasNext` or a nonzero
   *  `windowStart` announces only the position, since the mounted count is not the total. Zero,
   *  negative and non-finite values read as unset. Ignored unless `controlled`. Default unset. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'total-count' }) totalCount?: number;

  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  private readonly announcements = new AnnouncementSinkController(this);

  /** Latest post-move focus target. A generation guard keeps a superseded async restore inert. */
  private pendingFocusTarget: ReorderFocusTarget | null = null;

  private focusRestoreGeneration = 0;
  private boundarySnapshot: readonly (readonly [LyraReorderItem, string, boolean])[] = [];
  private stateItems = new Set<LyraReorderItem>();
  private moveToken = 0;

  /** Set while an `lr-reorder-request` listener has called `preventDefault()`, holding a move until
   *  the host calls `finalizePendingMove()` or `revertPendingMove()`. `moveItem()` refuses to start
   *  any further move while this is set -- at most one move is ever held at a time. */
  private pendingMove: (MovePlan & {
    token: number;
    phase: 'dispatching' | 'held';
    resolution: 'finalize' | 'revert' | null;
  }) | null = null;

  /** Set while `controlled` is on and a move awaits a matching host re-render. Like `pendingMove`,
   *  at most one is ever outstanding: `moveItem()` refuses to start another while this is set. */
  private pendingReconciliation: ReorderReconciliation | null = null;

  /** The upgraded direct items. A list can upgrade before its items (definitions loading after the
   *  markup, or a server-rendered tree hydrating in document order); those wait for their
   *  definition, see {@link awaitItemUpgrade}. */
  private get directItemElements(): LyraReorderItem[] {
    const itemTag = tag('reorder-item');
    return [...this.children].filter(
      (element): element is LyraReorderItem =>
        element.localName === itemTag &&
        typeof (element as Partial<LyraReorderItem>)[reorderOwnerUpdate] === 'function'
    );
  }

  private itemUpgradePending = false;
  /** Un-upgraded items already waited for once, so one that never upgrades cannot re-arm forever. */
  private awaitedItems = new WeakSet<Element>();
  /** Bumped on adoption: a wait on the previous document's registry may never settle. */
  private upgradeGeneration = 0;

  /** Re-syncs once the item definition is available, when a direct item has not upgraded yet. */
  private awaitItemUpgrade(directItems: readonly LyraReorderItem[]): void {
    if (this.itemUpgradePending || directItems.length === this.children.length) return;
    const itemTag = tag('reorder-item');
    // The server host has no document, and no upgrades to wait for either.
    const registry = (this as Partial<Element>).ownerDocument?.defaultView?.customElements;
    if (!registry) return;
    const upgraded = new Set<Element>(directItems);
    const waiting = [...this.children].filter((element) => element.localName === itemTag &&
      !upgraded.has(element) &&
      !this.awaitedItems.has(element));
    if (waiting.length === 0) return;
    for (const element of waiting) this.awaitedItems.add(element);
    this.itemUpgradePending = true;
    const generation = this.upgradeGeneration;
    const settled = (defined: boolean): void => {
      if (generation !== this.upgradeGeneration) return;
      this.itemUpgradePending = false;
      if (defined && this.isConnected) this.onSlotChange();
    };
    // A defined tag resolves on the next microtask, after the upgrade pass that is still running.
    void registry.whenDefined(itemTag).then(() => settled(true), () => settled(false));
  }

  /** The effective window; neutral unless `controlled`. */
  private get window(): ReorderWindow {
    if (!this.controlled) return { previous: false, next: false, start: 0, total: null };
    const total = this.totalCount;
    const safeTotal = typeof total === 'number' ? finiteCount(total, 0) : 0;
    return {
      previous: this.hasPrevious,
      next: this.hasNext,
      start: finiteCount(this.windowStart, 0),
      // A total that is not a positive whole count after truncation (zero, negative, or a
      // fraction below one) describes no sequence, so it reads as unknown.
      total: safeTotal > 0 ? safeTotal : null,
    };
  }

  private get itemElements(): LyraReorderItem[] {
    return this.validItems(this.directItemElements);
  }

  /** `directItems` with a usable identity: a nonblank `value` not already held by an earlier item. */
  private validItems(directItems: readonly LyraReorderItem[]): LyraReorderItem[] {
    const seen = new Set<string>();
    return directItems.filter((item) => {
      const value = item.value;
      if (typeof value !== 'string' || value.trim() === '' || seen.has(value)) return false;
      seen.add(value);
      return true;
    });
  }

  private inWillUpdate = false;
  private syncedInWillUpdate = false;

  private syncBoundaryState(): void {
    const directItems = this.directItemElements;
    this.awaitItemUpgrade(directItems);
    const items = this.validItems(directItems);
    const indexOf = new Map(items.map((item, index) => [item, index]));
    const firstUnlocked = items.findIndex((item) => !item.locked);
    let lastUnlocked = items.length - 1;
    while (lastUnlocked >= 0 && items[lastUnlocked]!.locked) lastUnlocked -= 1;
    const window = this.window;
    const heldMove = this.pendingMove?.phase === 'held';
    const reconciliation = this.pendingReconciliation;
    const busy = heldMove || reconciliation !== null;
    const nextStateItems = new Set(directItems);
    for (const item of this.stateItems) {
      if (!nextStateItems.has(item)) releaseReorderOwnerState(item, this);
    }
    directItems.forEach((item) => {
      const i = indexOf.get(item) ?? -1;
      const upBlocked = i >= 0 && (firstUnlocked < 0 || firstUnlocked >= i) && !window.previous;
      const downBlocked = i >= 0 && lastUnlocked <= i && !window.next;
      updateReorderOwnerState(item, this, {
        atStart: i === 0,
        atEnd: i >= 0 && i === items.length - 1,
        listDisabled: this.disabled,
        pending:
          (heldMove && this.pendingMove?.item === item) ||
          (reconciliation !== null && item.value === reconciliation.value),
        busy,
        validIdentity: indexOf.has(item),
        upBlocked,
        downBlocked,
        controlsHidden: this.autoHideControls && (i < 0 || (upBlocked && downBlocked)),
      });
    });
    this.stateItems = nextStateItems;
    this.boundarySnapshot = directItems.map(item => [item, item.value, item.locked] as const);
    if (this.inWillUpdate) this.syncedInWillUpdate = true;
    else this.requestUpdate();
  }

  private onSlotChange = (): void => {
    if (this.pendingMove && this.pendingMove.phase === 'held' && !this.pendingMembershipIsCurrent())
      this.revertPendingMove();
    if (this.pendingReconciliation) this.tryCompleteControlledReconciliation();
    const current = this.directItemElements;
    if (current.length !== this.boundarySnapshot.length || current.some((item, index) =>
      item !== this.boundarySnapshot[index]?.[0] || item.value !== this.boundarySnapshot[index]?.[1] ||
      item.locked !== this.boundarySnapshot[index]?.[2])) this.syncBoundaryState();
  };

  /** Checks whether the current light-DOM order now matches a controlled move's expected value
   *  order, completing it (boundary sync + focus restore + announcement, via `finishMove()`)
   *  against whichever element now holds the moved `value`. Drops the reconciliation silently,
   *  with no announcement, once that `value` is no longer present at all -- the host that removed
   *  or renamed the row already knows it did so. Otherwise leaves it pending for a later
   *  mutation. */
  private tryCompleteControlledReconciliation(): void {
    const reconciliation = this.pendingReconciliation;
    if (!reconciliation) return;
    const items = this.itemElements;
    const currentValues = items.map((entry) => entry.value);
    const localIndex = currentValues.indexOf(reconciliation.value);
    if (localIndex < 0) {
      this.pendingReconciliation = null;
      this.syncBoundaryState();
      return;
    }
    const sameValues = (expected: readonly string[]): boolean =>
      currentValues.length === expected.length &&
      currentValues.every((value, index) => value === expected[index]);
    const settled = reconciliation.crossWindow
      ? this.window.start !== reconciliation.windowStart || !sameValues(reconciliation.values)
      : sameValues(reconciliation.expectedValues);
    if (!settled) return;
    this.pendingReconciliation = null;
    this.finishMove(items[localIndex]!, reconciliation.direction, localIndex);
  }

  // A batch of identity edits needs only one boundary reconciliation.
  private identityChangeReconciliationPending = false;

  /** @internal Reconciles only a directly owned item's live identity edit. */
  [reorderIdentityChange](item: LyraReorderItem): void {
    if (item.parentElement !== this) return;
    if (this.identityChangeReconciliationPending) return;
    this.identityChangeReconciliationPending = true;
    queueMicrotask(() => {
      this.identityChangeReconciliationPending = false;
      // A disconnect in the meantime released the items; a reconnect re-syncs them.
      if (this.isConnected) this.onSlotChange();
    });
  }

  private pendingMembershipIsCurrent(): boolean {
    const move = this.pendingMove;
    if (!move) return false;
    const current = this.itemElements;
    const window = this.window;
    const targetIsCurrent = move.target
      ? (move.targetWasDisabled || !move.target.disabled) && !move.target.locked && current[move.localTo] === move.target
      : move.crossWindow === 'previous' ? window.previous : window.next;
    return (
      !this.disabled &&
      // The mode decides who moves the rows, so a proposal does not outlive a change of it.
      this.controlled === move.controlled &&
      !move.item.disabled &&
      !move.item.locked &&
      targetIsCurrent &&
      window.start === move.windowStart &&
      current.length === move.members.length &&
      current.every(
        (item, index) =>
          item === move.members[index] &&
          item.value === move.values[index],
      )
    );
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.detached.cancel();
    this.syncBoundaryState();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.inWillUpdate = true;
    this.syncedInWillUpdate = false;
    try {
      // Flipping `controlled` mid-wait would otherwise strand a reconciliation that the new mode's
      // own commit path can never complete (uncontrolled moves never populate it, controlled moves
      // populate a fresh one of their own): drop it rather than leave the list permanently busy.
      if (changed.has('controlled')) this.pendingReconciliation = null;
      const windowChanged =
        changed.has('hasPrevious') ||
        changed.has('hasNext') ||
        changed.has('windowStart') ||
        changed.has('totalCount') ||
        changed.has('controlled');
      if (windowChanged) {
        if (this.pendingMove?.phase === 'held' && !this.pendingMembershipIsCurrent()) {
          this.revertPendingMove();
        }
        // A cross-window move can settle on the window offset alone (the same rows re-numbered).
        if (this.pendingReconciliation) this.tryCompleteControlledReconciliation();
      }
      // A held move cannot survive the list being disabled; settle it now rather than leaving
      // the list busy until the host happens to resolve it.
      if (changed.has('disabled') && this.disabled && this.pendingMove?.phase === 'held' && !this.pendingMembershipIsCurrent()) {
        this.revertPendingMove();
      }
      // One boundary sync covers every property this update changed.
      if (
        !this.syncedInWillUpdate &&
        (windowChanged || changed.has('disabled') || changed.has('autoHideControls'))
      ) {
        this.syncBoundaryState();
      }
    } finally {
      this.inWillUpdate = false;
      this.syncedInWillUpdate = false;
    }
  }

  /** A same-task DOM move keeps a held move and its item state; a genuine disconnect drops them. */
  private readonly detached = new DeferredTeardown(() => this.releaseConnection());

  override disconnectedCallback(): void {
    // Focus left with the element, so a scheduled restore must not pull it back after any reinsertion.
    this.pendingFocusTarget = null;
    this.focusRestoreGeneration += 1;
    super.disconnectedCallback();
    this.detached.schedule();
  }

  override adoptedCallback(): void {
    this.detached.flush();
    // The new document's registry decides upgrades now; wait on it afresh for any item still
    // un-upgraded, even one already awaited in the previous document.
    this.upgradeGeneration += 1;
    this.itemUpgradePending = false;
    this.awaitedItems = new WeakSet();
    super.adoptedCallback();
    this.hostDescription.adopted();
  }

  private releaseConnection(): void {
    this.boundarySnapshot = [];
    this.pendingMove = null;
    this.pendingReconciliation = null;
    this.moveToken += 1;
    for (const item of this.stateItems) releaseReorderOwnerState(item, this);
    this.stateItems.clear();
  }

  private orderValues(items: LyraReorderItem[]): readonly string[] {
    return Object.freeze(items.map((item) => item.value));
  }

  private scheduleFocusRestore(): void {
    this.scheduleAfterUpdate(() => {
      const focusTarget = this.pendingFocusTarget;
      if (!focusTarget) return;
      void this.restoreFocusAfterItemUpdate(
        focusTarget,
        this.focusRestoreGeneration
      );
    }, 'reorder-focus');
  }

  private async restoreFocusAfterItemUpdate(
    focusTarget: ReorderFocusTarget,
    generation: number
  ): Promise<void> {
    await focusTarget.item.updateComplete;
    if (
      !this.isConnected ||
      generation !== this.focusRestoreGeneration ||
      this.pendingFocusTarget !== focusTarget
    )
      return;
    this.pendingFocusTarget = null;
    // A host may deliberately focus another region during reconciliation, or in the gap this
    // restore just waited through: focus elsewhere at either moment is left alone.
    const isElsewhere = (focused: Element | null): boolean =>
      focused != null &&
      focused !== this.ownerDocument.body &&
      focused.isConnected &&
      !composedContains(this, focused);
    if (!isElsewhere(focusTarget.preScheduleFocus) && !isElsewhere(activeFocusFromHost(this))) {
      focusTarget.item.focusMoveButton(focusTarget.direction);
    }
  }

  /** Physically moves `item` (already known to belong at `toIndex`) and hands off to
   *  `finishMove()` for the boundary-recompute / focus-restore / announce steps every completed
   *  move shares, whether it just moved the DOM itself (this method) or is instead reconciling a
   *  `controlled` host's own re-render (`tryCompleteControlledReconciliation()`). */
  private applyMove(
    item: LyraReorderItem,
    direction: 'up' | 'down',
    fromIndex: number,
    toIndex: number
  ): void {
    const items = this.itemElements;
    // safe: callers validate toIndex ∈ [0, items.length - 1] before applyMove (see move handler)
    const target = items[toIndex]!;
    if (Math.abs(toIndex - fromIndex) > 1) {
      // Locked rows sit between the two: swap them so every locked row keeps its index.
      const itemAnchor = item.nextSibling;
      const targetAnchor = target.nextSibling;
      this.insertBefore(item, targetAnchor);
      this.insertBefore(target, itemAnchor);
    } else if (direction === 'up') this.insertBefore(item, target);
    else this.insertBefore(item, target.nextElementSibling);
    // The first row with a value owns it, so a later duplicate that a moved row passed stays behind it.
    for (const moved of [item, target]) {
      const rows = this.directItemElements;
      const passed = rows.slice(0, rows.indexOf(moved)).filter((row) => row.value === moved.value);
      if (passed.length) moved.after(...passed);
    }
    this.finishMove(item, direction, toIndex);
  }

  /** The announcement for a completed move to the mounted valid item at `localIndex`: offset by the
   *  window, totalled by `totalCount` when known, position-only when the list is a window of an
   *  unknown-length sequence, and otherwise totalled by the mounted count. */
  private movedAnnouncement(localIndex: number, mountedCount: number): string {
    const window = this.window;
    const number = getPlainNumberFormat(this.effectiveLocale);
    const index = number.format(window.start + localIndex + 1);
    if (window.total !== null) {
      return this.localize('reorderItemMoved', undefined, { index, total: number.format(window.total) });
    }
    if (window.previous || window.next || window.start > 0) {
      return this.localize('reorderItemMovedPosition', undefined, { index });
    }
    return this.localize('reorderItemMoved', undefined, { index, total: number.format(mountedCount) });
  }

  /** Shared tail of a completed move, physical or `controlled`-reconciled: recomputes boundary
   *  state, schedules focus restore onto `item` (already at mounted index `toIndex`), and
   *  announces it. */
  private finishMove(item: LyraReorderItem, direction: 'up' | 'down', toIndex: number): void {
    this.syncBoundaryState();

    // Focus the same-direction button if it's still usable after the move; otherwise the move
    // just made this item a new boundary in that direction (it would get force-blurred the
    // instant Lit's next render sets it `disabled`), so fall back to the other button instead.
    const settled = this.itemElements;
    const sameDirDisabled = resolveMoveTarget(settled, settled.indexOf(item), direction, this.window) === null;
    const focusDirection: 'up' | 'down' = sameDirDisabled
      ? direction === 'up'
        ? 'down'
        : 'up'
      : direction;
    this.pendingFocusTarget = {
      item,
      direction: focusDirection,
      preScheduleFocus: activeFocusFromHost(this),
    };
    this.focusRestoreGeneration += 1;
    this.scheduleFocusRestore();

    // A discrete, user-initiated action: never coalesce it behind the announcer's throttle
    // window the way streaming status text is.
    announceVia(this.liveRegion, this.announcements, this.movedAnnouncement(toIndex, settled.length));
  }

  /** Commits an accepted move: physically applies it, or -- while `controlled` -- starts waiting
   *  for the host's own matching re-render instead. Shared by the immediate (uncanceled) path, a
   *  synchronous in-dispatch `finalize` resolution, and a later `finalizePendingMove()` call. */
  private commitMove(plan: MovePlan): void {
    if (this.controlled) {
      this.pendingReconciliation = {
        value: plan.item.value,
        direction: plan.direction,
        expectedValues: plan.expectedValues,
        crossWindow: plan.crossWindow,
        values: plan.values,
        windowStart: plan.windowStart,
      };
      this.syncBoundaryState();
    } else if (plan.target) {
      this.applyMove(plan.item, plan.direction, plan.localFrom, plan.localTo);
    }
  }

  private moveItem(item: LyraReorderItem, direction: 'up' | 'down'): void {
    if (this.disabled || item.disabled || item.locked || this.pendingMove || this.pendingReconciliation) return;
    const items = this.itemElements;
    const localFrom = items.indexOf(item);
    if (localFrom < 0) return;
    const window = this.window;
    const moveTarget = resolveMoveTarget(items, localFrom, direction, window);
    if (!moveTarget) return;

    // Compute the order the move WOULD produce, without touching the DOM yet -- the event fires
    // before the move so a listener can still veto it. Swapping with the target equals the
    // adjacent splice when nothing is locked, and leaves locked rows in between in place. A
    // cross-window move takes the item out of the mounted window.
    let plan: MovePlan;
    if (moveTarget.kind === 'local') {
      const localTo = moveTarget.index;
      const reordered = items.slice();
      reordered[localFrom] = items[localTo]!;
      reordered[localTo] = item;
      plan = {
        item,
        target: items[localTo]!,
        targetWasDisabled: items[localTo]!.disabled,
        direction,
        crossWindow: null,
        localFrom,
        localTo,
        fromIndex: window.start + localFrom,
        toIndex: window.start + localTo,
        members: [...items],
        values: items.map((member) => member.value),
        expectedValues: this.orderValues(reordered),
        windowStart: window.start,
        controlled: this.controlled,
      };
    } else {
      plan = {
        item,
        target: null,
        targetWasDisabled: false,
        direction,
        crossWindow: moveTarget.kind,
        localFrom,
        localTo: -1,
        fromIndex: window.start + localFrom,
        toIndex: moveTarget.kind === 'previous' ? window.start - 1 : window.start + items.length,
        members: [...items],
        values: items.map((member) => member.value),
        expectedValues: this.orderValues(items.filter((member) => member !== item)),
        windowStart: window.start,
        controlled: this.controlled,
      };
    }

    const transaction = {
      ...plan,
      token: ++this.moveToken,
      phase: 'dispatching' as const,
      resolution: null,
    };
    this.pendingMove = transaction;
    const wasConnected = this.isConnected;

    const { expectedValues: order, fromIndex, toIndex } = plan;
    const detail: LyraReorderDetail = plan.crossWindow
      ? { order, fromIndex, toIndex, value: item.value, crossWindow: plan.crossWindow }
      : { order, fromIndex, toIndex };
    const request = this.emit('lr-reorder-request', Object.freeze(detail), { cancelable: true });
    if (this.pendingMove !== transaction || transaction.token !== this.moveToken) return;
    // A listener that removed the list (rather than moving it) leaves nothing to reorder.
    if (wasConnected && !this.isConnected) {
      this.pendingMove = null;
      return;
    }
    if (!this.pendingMembershipIsCurrent()) {
      this.pendingMove = null;
      this.syncBoundaryState();
      return;
    }

    if (request.defaultPrevented) {
      if (transaction.resolution === 'revert') {
        this.pendingMove = null;
        this.syncBoundaryState();
        return;
      }
      if (transaction.resolution === 'finalize') {
        this.pendingMove = null;
        this.syncBoundaryState();
        this.commitMove(plan);
        return;
      }
      this.pendingMove = { ...transaction, phase: 'held' };
      this.syncBoundaryState();
      announceVia(this.liveRegion, this.announcements, this.localize('reorderMovePending'));
      return;
    }

    this.pendingMove = null;
    this.commitMove(plan);
  }

  /** Applies a move an `lr-reorder-request` listener held via `preventDefault()`, once the host's
   *  own async work (e.g. persisting the new order) has succeeded. While `controlled`, this starts
   *  waiting for the host's own matching re-render rather than moving anything itself -- see that
   *  property's own doc comment. No-op if nothing is pending. */
  finalizePendingMove(): void {
    if (!this.pendingMove) return;
    if (this.pendingMove.phase === 'dispatching') {
      this.pendingMove.resolution = 'finalize';
      return;
    }
    if (!this.pendingMembershipIsCurrent()) {
      this.revertPendingMove();
      return;
    }
    const plan = this.pendingMove;
    this.pendingMove = null;
    this.syncBoundaryState();
    this.commitMove(plan);
  }

  /** Discards a move an `lr-reorder-request` listener held via `preventDefault()`, leaving the list
   *  at its prior order -- e.g. once the host's own async work (e.g. persisting the new order)
   *  fails, or a host that is deferring the decision to a flow of its own (a confirmation dialog,
   *  say) and will communicate the outcome itself. Pass `{ silent: true }` to suppress the built-in
   *  `reorderMoveCancelled` announcement for that second case. No-op if nothing is pending. */
  revertPendingMove(options?: { silent?: boolean | undefined }): void {
    if (!this.pendingMove) return;
    if (this.pendingMove.phase === 'dispatching') {
      this.pendingMove.resolution = 'revert';
      return;
    }
    const wasHeld = this.pendingMove.phase === 'held';
    this.pendingMove = null;
    this.syncBoundaryState();
    if (wasHeld && !(options?.silent ?? false)) {
      announceVia(this.liveRegion, this.announcements, this.localize('reorderMoveCancelled'));
    }
  }

  /** Handles a direct item's own move request; anything else (a descendant's event, a malformed
   *  or unknown-direction detail) is left alone. */
  private onMoveRequest = (e: Event): void => {
    const item = e.target;
    if (!isElementNode(item) || item.localName !== tag('reorder-item') || item.parentElement !== this) return;
    const detail: unknown = (e as Partial<CustomEvent>).detail;
    const direction = typeof detail === 'object' && detail !== null
      ? (detail as { direction?: unknown }).direction
      : undefined;
    if (direction !== 'up' && direction !== 'down') return;
    e.stopPropagation();
    this.moveItem(item as LyraReorderItem, direction);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (
      isHandledOrComposingKey(e) ||
      !(e.ctrlKey || e.metaKey) ||
      e.altKey ||
      e.shiftKey ||
      (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')
    )
      return;
    const path = e.composedPath();
    const item = path.find(
      (target): target is LyraReorderItem =>
        isElementNode(target) &&
        target.localName === tag('reorder-item') &&
        target.parentElement === this,
    );
    if (!item) return;
    const itemIndex = path.indexOf(item);
    const originatedInNestedControl = path.slice(0, itemIndex).some((target) => {
      if (!isElementNode(target)) return false;
      // A row's move button can itself own a shadow root.
      if (isRowOwnChrome(target, item)) return false;
      return (
        target.localName === 'a' ||
        target.matches(NESTED_KEY_OWNER_SELECTOR) ||
        (target.localName.includes('-') && target !== item)
      );
    });
    if (originatedInNestedControl) return;
    const items = this.itemElements;
    const fromIndex = items.indexOf(item);
    if (
      this.disabled ||
      this.pendingMove ||
      this.pendingReconciliation ||
      item.disabled ||
      item.locked ||
      fromIndex < 0 ||
      resolveMoveTarget(items, fromIndex, e.key === 'ArrowDown' ? 'down' : 'up', this.window) === null
    ) return;
    e.preventDefault();
    this.moveItem(item, e.key === 'ArrowDown' ? 'down' : 'up');
  };

  override render(): TemplateResult {
    return html`
      <div
        part="base"
        role="list"
        aria-label=${hostAriaLabel(this) === '' ? '' : resolveAccessibleName(this, this.label) ?? nothing}
        aria-busy=${this.pendingMove?.phase === 'held' || this.pendingReconciliation ? 'true' : 'false'}
        @lr-move-request=${this.onMoveRequest}
        @keydown=${this.onKeyDown}
      >
        <slot @slotchange=${this.onSlotChange}></slot>
      </div>
      <lr-live-region></lr-live-region>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-reorder-list': LyraReorderList;
  }
}
