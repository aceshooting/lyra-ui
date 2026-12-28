import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { activeElementIn, mayRestoreHostFocus } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { blankNumberConverter, optionalStringConverter } from '../../../internal/converters.js';
import { keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { finiteCount } from '../../../internal/numbers.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { armClickSuppression, capturePointer, consumeSuppressedClick, releasePointer, togglePointerGesture } from '../../../internal/pointer-capture.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { revealInOwnScroller } from '../../../internal/reveal-row.js';
import { repeatWindow } from '../../../internal/keyed-window.js';
import { styleMap } from '../../../internal/style-map.js';
import {
  applyKanbanMove,
  buildKanbanModel,
  cardLabel,
  cellKey,
  columnCount,
  previewCells,
  type KanbanModel,
  type LyraKanbanCard,
  type LyraKanbanColumn,
  type LyraKanbanLane,
  type LyraKanbanPlacement,
} from './kanban-model.js';
import { styles } from './kanban.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_kanbanCardGrabbed, LYRA_DEFAULT_kanbanCardLocked, LYRA_DEFAULT_kanbanCardMoved, LYRA_DEFAULT_kanbanColumnCountLimit, LYRA_DEFAULT_kanbanEmptyCell, LYRA_DEFAULT_kanbanKeyboardHelp, LYRA_DEFAULT_kanbanLanePosition, LYRA_DEFAULT_kanbanLimitReached, LYRA_DEFAULT_kanbanMoveCancelled, LYRA_DEFAULT_kanbanMoveNotApplied, LYRA_DEFAULT_kanbanOverLimit, LYRA_DEFAULT_kanbanPosition, LYRA_DEFAULT_kanbanPositionOverLimit } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_treeLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraKanbanCard, LyraKanbanColumn, LyraKanbanLane, LyraKanbanPlacement } from './kanban-model.js';

/** What a `renderCard` callback receives beside the card. */
export interface LyraKanbanCardContext {
  readonly column: string;
  readonly lane: string | null;
  /** 0-based position in the rendered cell. */
  readonly index: number;
  /** Number of cards in the rendered cell. */
  readonly total: number;
  /** Whether the card is currently picked up (keyboard) or dragged (pointer). */
  readonly grabbed: boolean;
}

/** Renders a card's content. Return anything Lit can render. */
export type LyraKanbanCardRenderer = (card: LyraKanbanCard, context: LyraKanbanCardContext) => unknown;

/** Detail of `lr-card-move-request` and `lr-card-move`. */
export interface LyraKanbanMoveDetail {
  /** The moved card's id. */
  readonly card: string;
  readonly from: LyraKanbanPlacement;
  /** The placement after the move; `index` counts the target cell without the moved card. */
  readonly to: LyraKanbanPlacement;
  /** Whether the target column's card count would exceed its limit after the move. */
  readonly overLimit: boolean;
}

export interface LyraKanbanEventMap {
  /** Cancelable proposed move; `preventDefault()` keeps `cards` unchanged. */
  'lr-card-move-request': CustomEvent<LyraKanbanMoveDetail>;
  /** A move the board applied to a new `cards` array. */
  'lr-card-move': CustomEvent<LyraKanbanMoveDetail>;
}

type GrabMode = 'keyboard' | 'pointer';

interface Grab {
  readonly id: string;
  readonly from: LyraKanbanPlacement;
  readonly to: LyraKanbanPlacement;
  readonly mode: GrabMode;
}

interface Press {
  readonly pointerId: number;
  readonly id: string;
  readonly x: number;
  readonly y: number;
  started: boolean;
  captured: boolean;
}

/** Pointer travel, in CSS pixels, before a press becomes a drag. */
const DRAG_THRESHOLD = 4;
/** Cards rendered beyond each edge of a windowed cell's viewport. */
const OVERSCAN = 8;
/** Card stride, in CSS pixels, assumed until a windowed cell has measured one. */
const DEFAULT_STRIDE = 72;

const samePlacement = (a: LyraKanbanPlacement, b: LyraKanbanPlacement): boolean =>
  a.column === b.column && a.lane === b.lane && a.index === b.index;

/**
 * An accessible multi-column board of cards with optional swimlanes, work-in-progress limits,
 * keyboard and pointer card movement, and windowed rendering of long columns.
 *
 * `columns`, `lanes` and `cards` are caller-owned arrays with stable string ids. A card sits in the
 * cell named by its `column` and, while `lanes` is non-empty, its `lane`; order within a cell is the
 * order of `cards`. The first record per id wins, a card naming an unknown column or lane is not
 * shown, and a blank label falls back to the id.
 *
 * Every move is proposed before it happens. The board dispatches a cancelable
 * `lr-card-move-request`; unless a listener calls `preventDefault()` it assigns a NEW `cards` array
 * (the moved card becomes a shallow copy with its new `column`/`lane`; every other entry keeps its
 * identity and the caller's array is never mutated) and then dispatches `lr-card-move`. A host that
 * prevents the request may apply the move itself, now or later, by assigning `cards`.
 *
 * Keyboard: the board is one tab stop. Arrow keys move between cards (left and right swap under
 * right-to-left layout), Home and End reach the first and last card of a cell. Space or Enter
 * picks the focused card up; arrow keys then move it (up and down within a column and across
 * lanes, left and right across columns), Space or Enter drops it, Escape on any card, focusing
 * another card, or leaving the board returns it. A disabled card announces that it cannot move. Every step is announced through the shared polite live region. Pointer: drag a card
 * with the primary button; releasing drops it, and an interrupted gesture returns it. A moving card
 * also returns when the host disables it or the board, or a board collection is truncated. Its
 * preview index follows a target cell that shrinks, and a move into a column or lane the host
 * removed is never committed. Touch input scrolls by default. Set `touch-action: none` on
 * `::part(card)` to drag by touch instead.
 *
 * A column whose `limit` is a whole number at or above zero shows its count against that limit;
 * once its cards (across every lane) exceed it, the column exposes `column-over-limit` and
 * `data-over-limit` and shows a localized over-limit status. `enforce-limits` refuses moves that
 * would exceed a limit instead.
 *
 * A cell holding more than `virtualize-threshold` cards renders a window: it scrolls on its own
 * (capped by `--lr-kanban-cell-max-block-size`), only the cards near its viewport are in the DOM,
 * and every card carries `aria-setsize`/`aria-posinset`. The moving card, or else the tab stop, is
 * also rendered at its own offset when it lies outside that window, so the board keeps one tab stop.
 * Dragging does not auto-scroll. If the collection limit cuts off columns, lanes or cards, the
 * board shows a notice and no card moves.
 * A board has at most 10,000 cells (columns times lanes): it shows the leading lanes that fit, with a
 * notice, and no card moves.
 *
 * @customElement lr-kanban
 * @csspart base - The board wrapper; a named group when the board has a name.
 * @csspart board - The grid of columns.
 * @csspart column - One column, labelled by its header.
 * @csspart column-over-limit - Added to `column` while its cards exceed its limit.
 * @csspart column-header - The column heading row.
 * @csspart column-label - The column's caller-supplied label.
 * @csspart column-count - The column's card count, against its limit when it has one.
 * @csspart limit-status - The localized over-limit status.
 * @csspart cell - One column x lane cell.
 * @csspart lane-label - The lane label shown in each cell while the board has lanes.
 * @csspart cards - The list of cards in a cell; the scroller of a windowed cell.
 * @csspart card - One card; focusable.
 * @csspart card-grabbed - Added to `card` while it is picked up or dragged.
 * @csspart card-disabled - Added to `card` while it cannot be picked up.
 * @csspart content - The card's content wrapper (the `renderCard` result renders here).
 * @csspart card-label - The default card label.
 * @csspart card-description - The default card description.
 * @csspart empty - The empty-cell text.
 * @csspart limit - The notice shown when a collection limit or the cell limit was reached.
 * @event lr-card-move-request - Cancelable. `detail: { card, from, to, overLimit }`; `from`/`to` are
 *   `{ column, lane, index }` (`lane` is `null` without lanes). Fired before a move is applied.
 * @event lr-card-move - `detail` as above. Fired after the board assigned the moved `cards` array.
 * @cssprop [--lr-kanban-gap=var(--lr-space-s)] - Gap between columns, cells and cards.
 * @cssprop [--lr-kanban-column-min-inline-size=var(--lr-size-16rem)] - Minimum column width before the board scrolls.
 * @cssprop [--lr-kanban-column-bg=var(--lr-color-neutral-fill-quiet)] - Column fill.
 * @cssprop [--lr-kanban-column-radius=var(--lr-radius-container)] - Column corner radius.
 * @cssprop [--lr-kanban-column-padding=var(--lr-space-s)] - Column padding.
 * @cssprop [--lr-kanban-card-bg=var(--lr-color-surface)] - Card fill.
 * @cssprop [--lr-kanban-card-hover-bg=var(--lr-color-surface-raised)] - Hovered card fill.
 * @cssprop [--lr-kanban-card-border-color=var(--lr-color-border)] - Card border colour.
 * @cssprop [--lr-kanban-card-radius=var(--lr-radius)] - Card corner radius.
 * @cssprop [--lr-kanban-card-padding=var(--lr-space-s)] - Card padding.
 * @cssprop [--lr-kanban-card-grabbed-bg=var(--lr-color-brand-fill-quiet)] - Fill of a picked-up or dragged card.
 * @cssprop [--lr-kanban-card-grabbed-border-color=var(--lr-color-brand)] - Border of a picked-up or dragged card.
 * @cssprop [--lr-kanban-over-limit-color=var(--lr-color-danger-on-quiet)] - Text of the over-limit status and count.
 * @cssprop [--lr-kanban-over-limit-bg=var(--lr-color-danger-fill-quiet)] - Fill of the over-limit status.
 * @cssprop [--lr-kanban-over-limit-border-color=var(--lr-color-danger)] - Column outline while over its limit.
 * @cssprop [--lr-kanban-cell-max-block-size=var(--lr-size-32rem)] - Block-size cap of a windowed cell's scroller.
 * @status experimental
 * @since 36.2.0
 */
export class LyraKanban extends LyraElement<LyraKanbanEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    kanbanCardGrabbed: LYRA_DEFAULT_kanbanCardGrabbed,
    kanbanCardLocked: LYRA_DEFAULT_kanbanCardLocked,
    kanbanCardMoved: LYRA_DEFAULT_kanbanCardMoved,
    kanbanColumnCountLimit: LYRA_DEFAULT_kanbanColumnCountLimit,
    kanbanEmptyCell: LYRA_DEFAULT_kanbanEmptyCell,
    kanbanKeyboardHelp: LYRA_DEFAULT_kanbanKeyboardHelp,
    kanbanLanePosition: LYRA_DEFAULT_kanbanLanePosition,
    kanbanLimitReached: LYRA_DEFAULT_kanbanLimitReached,
    kanbanMoveCancelled: LYRA_DEFAULT_kanbanMoveCancelled,
    kanbanMoveNotApplied: LYRA_DEFAULT_kanbanMoveNotApplied,
    kanbanOverLimit: LYRA_DEFAULT_kanbanOverLimit,
    kanbanPosition: LYRA_DEFAULT_kanbanPosition,
    kanbanPositionOverLimit: LYRA_DEFAULT_kanbanPositionOverLimit,
    treeLimit: LYRA_DEFAULT_treeLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['columns', 'lanes', 'cards']);
  protected static override readonly identityCollectionProperties = Object.freeze(['cards']);
  static override styles = [LyraElement.styles, styles, srOnly];

  /** The board's columns, in display order. */
  @property({ attribute: false }) columns: readonly LyraKanbanColumn[] = [];

  /** Optional swimlanes, in display order. Empty (the default) shows one band without lane labels. */
  @property({ attribute: false }) lanes: readonly LyraKanbanLane[] = [];

  /** The cards. Item objects keep their identity; a move assigns a new array. */
  @property({ attribute: false }) cards: readonly LyraKanbanCard[] = [];

  /** Optional content renderer per card, replacing the default `label` and `description` (which
   *  own no controls, so nothing interactive is lost). The result renders inside the card's
   *  `content` part, in this element's shadow root: page styles do not reach it, so style it through
   *  `::part(content)`, inherited properties, or elements that carry their own styles. Focusable
   *  content keeps its own keys and presses; the card itself stays the move handle. */
  @property({ attribute: false }) renderCard?: LyraKanbanCardRenderer;

  /** Names the board. A host `aria-label` wins. Unset and without one, the board is unnamed. */
  @property({ converter: optionalStringConverter }) label?: string | null;

  /** Blocks picking cards up. Cards stay focusable and navigable. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Refuses (and announces) a move that would take a column past its `limit`. */
  @property({ type: Boolean, attribute: 'enforce-limits' }) enforceLimits = false;

  /** A cell with more cards than this renders a window of them. `0` turns windowing off.
   *  Default `100`. */
  @property({ converter: blankNumberConverter(100), attribute: 'virtualize-threshold' }) virtualizeThreshold = 100;

  @state() private activeId: string | null = null;
  @state() private grab: Grab | null = null;

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private modelMemo?: { columns: unknown; lanes: unknown; cards: unknown; model: KanbanModel };
  private pendingFocusId: string | null = null;
  /** Whether the pending focus target is also scrolled into view (keyboard moves do; repairs after
   *  a scroll or re-render do not, so a user's own scrolling is never undone). */
  private pendingReveal = true;
  private shownMemo?: { model: KanbanModel; grab: Grab; cells: ReadonlyMap<string, readonly LyraKanbanCard[]> };
  private renderedWindows = new Map<string, { start: number; end: number }>();
  private lastActive: LyraKanbanPlacement | null = null;
  private press: Press | null = null;
  private moveGeneration = 0;
  private disarmClick?: () => void;
  private cellScroll = new Map<string, { top: number; height: number }>();
  private cellHeights = new Map<string, number>();
  private observedCells = new Set<HTMLElement>();
  /** Lists that started to scroll in this update; they can stand elsewhere than their stored position. */
  private startedCells = new Set<HTMLElement>();
  private observedStrideCard?: HTMLElement;
  private cellResizeObserver?: ResizeObserver;
  private readonly cellResizeFrame = new OwnedFrame(this);
  private stride = 0;

  /** The admitted board, rebuilt only when a collection reference changes. */
  private get model(): KanbanModel {
    const memo = this.modelMemo;
    if (memo && memo.columns === this.columns && memo.lanes === this.lanes && memo.cards === this.cards) return memo.model;
    const model = buildKanbanModel(this.columns, this.lanes, this.cards);
    this.modelMemo = { columns: this.columns, lanes: this.lanes, cards: this.cards, model };
    return model;
  }

  /** The cells as currently shown: committed, or with the moving card at its preview spot. */
  private get shownCells(): ReadonlyMap<string, readonly LyraKanbanCard[]> {
    const grab = this.grab;
    const model = this.model;
    if (!grab) return model.cells;
    const memo = this.shownMemo;
    if (memo && memo.model === model && memo.grab === grab) return memo.cells;
    const cells = previewCells(model, grab.id, grab.to);
    this.shownMemo = { model, grab, cells };
    return cells;
  }

  /** Focuses `id` after the next update; `reveal` also scrolls it into view. */
  private focusCardAfterUpdate(id: string, reveal = true): void {
    this.pendingFocusId = id;
    this.pendingReveal = reveal;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this.onClickCapture, true);
  }

  override disconnectedCallback(): void {
    this.removeEventListener('click', this.onClickCapture, true);
    this.disarmClick?.();
    this.disarmClick = undefined;
    this.endPress();
    // A gesture never survives a disconnect; reconnecting starts from the committed board.
    this.grab = null;
    this.pendingFocusId = null;
    this.cellResizeFrame.cancel();
    this.cellResizeObserver?.disconnect();
    this.cellResizeObserver = undefined;
    this.observedCells.clear();
    this.observedStrideCard = undefined;
    this.cellHeights.clear();
    this.cellScroll.clear();
    this.renderedWindows.clear();
    this.moveGeneration += 1;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // A new renderer can change the card height: measure the stride again via ResizeObserver.
    if (changed.has('renderCard')) {
      this.stride = 0;
      if (this.observedStrideCard) {
        this.cellResizeObserver?.unobserve(this.observedStrideCard);
        this.observedStrideCard = undefined;
      }
    }
    const model = this.model;
    const dataChanged = changed.has('cards') || changed.has('columns') || changed.has('lanes');
    if (changed.has('columns') || changed.has('lanes')) {
      // Scroll events arrive late, and a list that moves in the document loses its position.
      for (const list of this.observedCells) this.storeScroll(list);
    }
    this.reconcileGrab();
    const focused = this.focusedCardId();
    if (this.activeId !== null && !model.placements.has(this.activeId)) {
      // The focused card left the board: hand the tab stop to the card now nearest its old spot.
      const hadFocus = focused === this.activeId;
      this.activeId = this.nearestCard(model, this.lastActive);
      if (hadFocus && this.activeId !== null) this.focusCardAfterUpdate(this.activeId);
    } else if (focused !== null && this.pendingFocusId === null && model.placements.has(focused)) {
      // A re-render may recreate the focused card (another cell, a moved window): keep its focus.
      this.focusCardAfterUpdate(focused, dataChanged);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const placed = changed.has('columns') || changed.has('lanes');
    for (const list of this.observedCells) {
      if (list.isConnected && list.classList.contains('windowed')) {
        if (placed || this.startedCells.has(list)) this.restoreScroll(list);
        continue;
      }
      this.cellResizeObserver?.unobserve(list);
      this.observedCells.delete(list);
    }
    this.startedCells.clear();
    if (this.stride === 0 && !this.observedStrideCard && this.renderedWindows.size > 0) {
      this.observeFirstStrideCard();
    }
    const id = this.pendingFocusId;
    if (id === null) return;
    this.pendingFocusId = null;
    const card = this.cardElement(id);
    if (!card) return;
    // Focus the user already moved outside the board, in any tree, is left alone.
    if (!mayRestoreHostFocus(this)) return;
    const active = activeElementIn(this.shadowRoot);
    // Focus inside the card's own content stays where it is.
    if (active && active !== card && card.contains(active)) return;
    if (active !== card) card.focus({ preventScroll: true });
    if (this.pendingReveal) {
      revealInOwnScroller(card, 'nearest', 'auto', card.closest<HTMLElement>('[part~="cards"].windowed'));
    }
  }

  private nearestCard(model: KanbanModel, near: LyraKanbanPlacement | null): string | null {
    if (near) {
      const cell = model.cells.get(cellKey(near.column, near.lane));
      if (cell && cell.length > 0) return cell[Math.min(near.index, cell.length - 1)]!.id;
      const columnCards = this.columnCards(model.cells, near.column);
      if (columnCards.length > 0) return columnCards[0]!.id;
    }
    const first = model.placements.keys().next();
    return first.done ? null : first.value;
  }

  /** The card holding focus, itself or through a control inside its rendered content. */
  private focusedCardId(): string | null {
    const active = activeElementIn(this.shadowRoot);
    return active?.closest('[data-card-id]')?.getAttribute('data-card-id') ?? null;
  }

  private cardElement(id: string): HTMLElement | null {
    for (const card of this.renderRoot.querySelectorAll<HTMLElement>('[data-card-id]')) {
      if (card.dataset['cardId'] === id) return card;
    }
    return null;
  }

  /** Every card of `column` in lane order. */
  private columnCards(cells: ReadonlyMap<string, readonly LyraKanbanCard[]>, column: string): LyraKanbanCard[] {
    return this.model.lanes.flatMap((lane) => [...(cells.get(cellKey(column, lane.id)) ?? [])]);
  }

  /** Where `id` is shown right now. */
  private shownPlacement(id: string): LyraKanbanPlacement | null {
    if (this.grab?.id === id) return this.grab.to;
    const placement = this.model.placements.get(id);
    return placement ? { column: placement.column, lane: placement.lane, index: placement.index } : null;
  }

  private positionText(to: LyraKanbanPlacement, total: number): string {
    const column = this.model.columns.find((entry) => entry.id === to.column)?.label ?? to.column;
    const values = {
      column,
      index: this.formatLocaleNumber(to.index + 1),
      total: this.formatLocaleNumber(total),
    };
    if (!this.model.hasLanes) return this.localize('kanbanPosition', undefined, values);
    const lane = this.model.lanes.find((entry) => entry.id === to.lane)?.label ?? to.lane ?? '';
    return this.localize('kanbanLanePosition', undefined, { ...values, lane });
  }

  /** Whether moving `id` into `column` takes that column past its limit. A move within the card's
   *  own column never changes the count, so it never exceeds, even in an over-limit column. */
  private exceedsLimit(column: string, id: string): boolean {
    if (this.model.placements.get(id)?.column === column) return false;
    const limit = this.model.columns.find((entry) => entry.id === column)?.limit ?? null;
    return limit !== null && columnCount(this.model, column) + 1 > limit;
  }

  /** The spoken position of the moving card, with the limit it would exceed. */
  private grabPositionText(grab: Grab): string {
    const total = this.shownCells.get(cellKey(grab.to.column, grab.to.lane))?.length ?? 1;
    const position = this.positionText(grab.to, total);
    if (!this.exceedsLimit(grab.to.column, grab.id)) return position;
    const limit = this.model.columns.find((entry) => entry.id === grab.to.column)!.limit!;
    return this.localize('kanbanPositionOverLimit', undefined, { position, limit: this.formatLocaleNumber(limit) });
  }

  private announce(text: string): void {
    this.announcements.announcePolite(text);
  }

  private cardName(id: string): string {
    const placed = this.model.placements.get(id);
    return placed ? cardLabel(placed.card) : id;
  }

  /** A cell limit can shorten the retained lanes further. Report only the tighter limit. */
  private get limitCounts(): (number | undefined)[] {
    return [
      publicCollectionTruncation(this, 'columns')?.retained,
      this.model.lanesTruncated ? this.model.lanes.length : publicCollectionTruncation(this, 'lanes')?.retained,
      publicCollectionTruncation(this, 'cards')?.retained,
    ];
  }

  /** Moving on an incomplete board could use partial column counts or discard omitted cards. */
  private canGrab(id: string): boolean {
    const placed = this.model.placements.get(id);
    return !this.disabled && placed !== undefined && placed.card.disabled !== true &&
      !this.limitCounts.some((count) => count !== undefined);
  }

  /**
   * Brings a held card in line with the current properties, which a host may change at any time,
   * even between a key press and the next render. A card that left the board, or whose preview cell
   * is gone, is dropped from the hand silently; a card that can no longer be picked up (it or the
   * board became disabled, or a collection is now truncated) returns to its origin with an announcement.
   * Otherwise the origin follows the card's committed spot and the preview index is clamped to the
   * target cell. Returns the grab still in progress, or `null`.
   */
  private reconcileGrab(): Grab | null {
    const grab = this.grab;
    if (!grab) return null;
    const model = this.model;
    const placed = model.placements.get(grab.id);
    const target = model.cells.get(cellKey(grab.to.column, grab.to.lane));
    if (!placed || !target) {
      this.endPress();
      this.grab = null;
      return null;
    }
    if (!this.canGrab(grab.id)) {
      this.endPress();
      this.cancelGrab(true, grab.mode === 'keyboard');
      return null;
    }
    const inTarget = placed.column === grab.to.column && placed.lane === grab.to.lane;
    const index = Math.min(grab.to.index, target.length - (inTarget ? 1 : 0));
    const from: LyraKanbanPlacement = { column: placed.column, lane: placed.lane, index: placed.index };
    if (index === grab.to.index && samePlacement(from, grab.from)) return grab;
    const next: Grab = { ...grab, from, to: index === grab.to.index ? grab.to : { ...grab.to, index } };
    this.grab = next;
    return next;
  }

  private startGrab(id: string, mode: GrabMode): void {
    const placed = this.model.placements.get(id)!;
    const from: LyraKanbanPlacement = { column: placed.column, lane: placed.lane, index: placed.index };
    this.grab = { id, from, to: from, mode };
    this.activeId = id;
    if (mode === 'keyboard') {
      this.announce(this.localize('kanbanCardGrabbed', undefined, {
        card: this.cardName(id),
        position: this.grabPositionText(this.grab),
      }));
    }
  }

  private previewTo(to: LyraKanbanPlacement, announce: boolean): void {
    const grab = this.grab;
    if (!grab || samePlacement(grab.to, to)) return;
    this.grab = { ...grab, to };
    if (grab.mode === 'keyboard') this.focusCardAfterUpdate(grab.id);
    if (announce) this.announce(this.grabPositionText(this.grab));
  }

  /** Returns the moving card to where it started, without an event. `restoreFocus` is false when
   *  focus already went elsewhere. */
  private cancelGrab(announce = true, restoreFocus = true): void {
    const grab = this.grab;
    if (!grab) return;
    this.grab = null;
    if (restoreFocus && (grab.mode === 'keyboard' || this.focusedCardId() !== null)) this.focusCardAfterUpdate(grab.id);
    if (announce) {
      const total = this.model.cells.get(cellKey(grab.from.column, grab.from.lane))?.length ?? 1;
      this.announce(this.localize('kanbanMoveCancelled', undefined, {
        card: this.cardName(grab.id),
        position: this.positionText(grab.from, total),
      }));
    }
  }

  /** Proposes the moving card's preview spot as a move: request, then (unless vetoed) commit. */
  private drop(): void {
    const grab = this.reconcileGrab();
    if (!grab) return;
    const { id, from, to } = grab;
    if (samePlacement(from, to)) {
      this.cancelGrab();
      return;
    }
    if (this.enforceLimits && this.exceedsLimit(to.column, id)) {
      const column = this.model.columns.find((entry) => entry.id === to.column)!;
      this.announce(this.localize('kanbanLimitReached', undefined, {
        column: column.label,
        limit: this.formatLocaleNumber(column.limit!),
      }));
      // A keyboard user stays holding the card to choose another spot; a pointer drop returns it.
      if (grab.mode === 'pointer') this.cancelGrab(false);
      return;
    }
    const model = this.model;
    const source = this.cards;
    const columnsBefore = this.columns;
    const lanesBefore = this.lanes;
    const detail: LyraKanbanMoveDetail = Object.freeze({
      card: id,
      from: Object.freeze({ ...from }),
      to: Object.freeze({ ...to }),
      overLimit: this.exceedsLimit(to.column, id),
    });
    this.grab = null;
    this.focusCardAfterUpdate(id);
    const generation = ++this.moveGeneration;
    let committed = false;
    requestThenCommit({
      requestDetail: detail,
      emitRequest: (requestDetail, init: { cancelable: true }) => this.emit('lr-card-move-request', requestDetail, init),
      commit: () => {
        // A listener that disconnected or disabled the board, replaced its cards, columns or lanes,
        // or started another move has retired this proposal.
        if (!this.isConnected || this.disabled || this.cards !== source || this.columns !== columnsBefore ||
          this.lanes !== lanesBefore || generation !== this.moveGeneration) return;
        this.cards = applyKanbanMove(source, model, id, to) as LyraKanbanCard[];
        committed = true;
        this.emit('lr-card-move', detail);
      },
    });
    if (!this.isConnected) return;
    const placed = this.model.placements.get(id);
    if (committed || (placed && placed.column === to.column && placed.lane === to.lane && placed.index === to.index)) {
      const total = this.model.cells.get(cellKey(to.column, to.lane))?.length ?? 1;
      this.announce(this.localize('kanbanCardMoved', undefined, { card: this.cardName(id), position: this.positionText(to, total) }));
    } else {
      this.announce(this.localize('kanbanMoveNotApplied', undefined, { card: this.cardName(id) }));
    }
  }

  /** The keyboard preview target for `key`, or `null` when the card cannot go that way. */
  private grabTarget(grab: Grab, key: string): LyraKanbanPlacement | null {
    const model = this.model;
    const { column, lane, index } = grab.to;
    // Cells measured without the moving card, so `index` ranges over 0..length.
    const sizeOf = (c: string, l: string | null): number =>
      (model.cells.get(cellKey(c, l)) ?? []).filter((card) => card.id !== grab.id).length;
    const laneIndex = model.lanes.findIndex((entry) => entry.id === lane);
    const columnIndex = model.columns.findIndex((entry) => entry.id === column);
    switch (key) {
      case 'ArrowUp':
        if (index > 0) return { column, lane, index: index - 1 };
        if (laneIndex > 0) {
          const previous = model.lanes[laneIndex - 1]!.id;
          return { column, lane: previous, index: sizeOf(column, previous) };
        }
        return null;
      case 'ArrowDown':
        if (index < sizeOf(column, lane)) return { column, lane, index: index + 1 };
        if (laneIndex < model.lanes.length - 1) return { column, lane: model.lanes[laneIndex + 1]!.id, index: 0 };
        return null;
      case 'Home':
        return index > 0 ? { column, lane, index: 0 } : null;
      case 'End': {
        const end = sizeOf(column, lane);
        return index < end ? { column, lane, index: end } : null;
      }
      default: {
        const step = this.horizontalStep(key);
        if (step === 0) return null;
        const next = model.columns[columnIndex + step];
        if (!next) return null;
        return { column: next.id, lane, index: Math.min(index, sizeOf(next.id, lane)) };
      }
    }
  }

  /** +1 toward the next column, -1 toward the previous one, following the rendered direction. */
  private horizontalStep(key: string): number {
    const rtl = this.effectiveDirection === 'rtl';
    if (key === 'ArrowRight') return rtl ? -1 : 1;
    if (key === 'ArrowLeft') return rtl ? 1 : -1;
    return 0;
  }

  /** The card focus moves to for `key` while nothing is picked up. */
  private navigationTarget(id: string, key: string): string | null {
    const cells = this.shownCells;
    const at = this.shownPlacement(id);
    if (!at) return null;
    // The model holds a list for every column and lane, and a placed card is in its own list.
    const cell = cells.get(cellKey(at.column, at.lane))!;
    if (key === 'Home') return cell[0]!.id;
    if (key === 'End') return cell[cell.length - 1]!.id;
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const ordered = this.columnCards(cells, at.column);
      const position = ordered.findIndex((card) => card.id === id);
      return ordered[position + (key === 'ArrowUp' ? -1 : 1)]?.id ?? null;
    }
    const step = this.horizontalStep(key);
    if (step === 0) return null;
    const columns = this.model.columns;
    for (let c = columns.findIndex((entry) => entry.id === at.column) + step; c >= 0 && c < columns.length; c += step) {
      const target = columns[c]!.id;
      const sameLane = cells.get(cellKey(target, at.lane))!;
      if (sameLane.length > 0) return sameLane[Math.min(at.index, sameLane.length - 1)]!.id;
      const any = this.columnCards(cells, target);
      if (any.length > 0) return any[0]!.id;
    }
    return null;
  }

  private cardIdFromEvent(event: Event): { id: string; element: HTMLElement } | null {
    for (const target of event.composedPath()) {
      if (target === this) return null;
      if (isHtmlElement(target) && target.dataset['cardId'] !== undefined && target.getRootNode() === this.shadowRoot) {
        return { id: target.dataset['cardId'], element: target };
      }
    }
    return null;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const hit = this.cardIdFromEvent(event);
    if (!hit) return;
    // Keys pressed inside a card's own controls belong to them.
    if (keyEventOwnedByInnerControl(event, { container: hit.element, ownsButtons: true, ownsCustomElements: true })) return;
    const held = this.grab !== null;
    // The host may have changed the data since the last render: reconcile before acting on it.
    const grab = this.reconcileGrab();
    const key = event.key;
    if (held && !grab) {
      // That change ended the move; the key that would have acted on it does nothing more.
      if (key === ' ' || key === 'Enter' || key === 'Escape') event.preventDefault();
      return;
    }
    if (grab && key === 'Escape') {
      // Escape on any card returns the moving card.
      event.preventDefault();
      this.cancelPointerAware(grab);
      return;
    }
    // While one card moves, other keys on any other card do nothing.
    if (grab && grab.id !== hit.id) return;
    if (grab) {
      if (grab.mode !== 'keyboard') return;
      if (key === ' ' || key === 'Enter') {
        event.preventDefault();
        if (!isRepeatedActivationKey(event)) this.drop();
        return;
      }
      const to = this.grabTarget(grab, key);
      if (to === null) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) event.preventDefault();
        return;
      }
      event.preventDefault();
      this.previewTo(to, true);
      return;
    }
    if (key === ' ' || key === 'Enter') {
      if (isRepeatedActivationKey(event)) return;
      event.preventDefault();
      if (this.canGrab(hit.id)) this.startGrab(hit.id, 'keyboard');
      else this.announce(this.localize('kanbanCardLocked', undefined, { card: this.cardName(hit.id) }));
      return;
    }
    const target = this.navigationTarget(hit.id, key);
    if (target === null) return;
    event.preventDefault();
    this.activeId = target;
    this.focusCardAfterUpdate(target);
  };

  /** Escape: cancels the move, ends a pointer press, and swallows the click a cancelled drag
   *  would still synthesize on release. */
  private cancelPointerAware(grab: Grab): void {
    if (grab.mode === 'pointer') this.armClickSuppression();
    this.endPress();
    this.cancelGrab();
  }

  private armClickSuppression(): void {
    const view = this.ownerDocument.defaultView;
    if (view) this.disarmClick = armClickSuppression(view, 'lr-kanban');
  }

  private onFocusIn = (event: FocusEvent): void => {
    const hit = this.cardIdFromEvent(event);
    if (!hit) return;
    // Focusing another card (a click, say) ends a keyboard move: the card returns.
    if (this.grab?.mode === 'keyboard' && this.grab.id !== hit.id) this.cancelGrab(true, false);
    this.activeId = hit.id;
    this.lastActive = this.shownPlacement(hit.id);
  };

  private onFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget;
    // Focus leaving the board ends a keyboard move: the card returns.
    if (this.grab?.mode === 'keyboard' && !(isElementNode(next) && composedContains(this, next))) {
      if (next !== null) {
        this.cancelGrab(true, false);
        return;
      }
      // A card re-rendered into another cell blurs on its way and is focused again by the update;
      // focus that has not come back by then went to the page.
      void this.updateComplete.then(() => {
        if (this.grab?.mode === 'keyboard' && this.focusedCardId() === null) this.cancelGrab(true, false);
      });
    }
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || !event.isPrimary || this.press || this.grab) return;
    const hit = this.cardIdFromEvent(event);
    if (!hit || !this.canGrab(hit.id)) return;
    // Presses on a card's own controls (links, buttons, fields) stay theirs.
    if (keyEventOwnedByInnerControl(event, { container: hit.element, ownsButtons: true, ownsCustomElements: true })) return;
    this.press = { pointerId: event.pointerId, id: hit.id, x: event.clientX, y: event.clientY, started: false, captured: false };
    togglePointerGesture(this, true, this.onPointerMove, this.onPointerUp, this.onPointerCancel);
  };

  private onPointerMove = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    // The primary button came up where this board never heard it: the press is over.
    if ((event.buttons & 1) === 0) {
      const started = press.started;
      this.endPress();
      if (started && this.grab?.mode === 'pointer') this.cancelGrab();
      return;
    }
    if (!press.started) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_THRESHOLD) return;
      if (!this.canGrab(press.id)) {
        this.endPress();
        return;
      }
      press.started = true;
      press.captured = capturePointer(this, press.pointerId);
      this.startGrab(press.id, 'pointer');
    }
    event.preventDefault();
    if (!this.reconcileGrab()) return;
    const to = this.hitTest(event.clientX, event.clientY);
    if (to) this.previewTo(to, false);
  };

  private onPointerUp = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    const started = press.started;
    this.endPress();
    if (!started || this.grab?.mode !== 'pointer') return;
    this.armClickSuppression();
    this.drop();
  };

  private onPointerCancel = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    const started = press.started;
    this.endPress();
    if (started && this.grab?.mode === 'pointer') this.cancelGrab();
  };

  private onClickCapture = (event: MouseEvent): void => {
    consumeSuppressedClick(event, 'lr-kanban');
  };

  private endPress(): void {
    const press = this.press;
    if (!press) return;
    this.press = null;
    togglePointerGesture(this, false, this.onPointerMove, this.onPointerUp, this.onPointerCancel);
    if (press.captured) releasePointer(this, press.pointerId);
  }

  /** The cell and index under a viewport point, or `null` outside every cell. Indices come from the
   *  committed placements in O(1) per rendered card; a rendered card or cell the data no longer has
   *  (a host change not yet rendered) is skipped, so the index is never negative. */
  private hitTest(x: number, y: number): LyraKanbanPlacement | null {
    const grab = this.grab;
    const root = this.shadowRoot;
    if (!grab || !root || typeof root.elementFromPoint !== 'function') return null;
    const hit = root.elementFromPoint(x, y);
    const cell = hit?.closest<HTMLElement>('[data-cell]');
    const column = cell?.dataset['column'];
    if (!cell || column === undefined) return null;
    const model = this.model;
    const lane = model.hasLanes ? (cell.dataset['lane'] ?? null) : null;
    const committed = model.cells.get(cellKey(column, lane));
    if (!committed) return null;
    const held = model.placements.get(grab.id);
    const heldIndex = held !== undefined && held.column === column && held.lane === lane ? held.index : -1;
    // The cell's size and positions counted without the moving card.
    const size = committed.length - (heldIndex >= 0 ? 1 : 0);
    let index = size;
    let lastRendered = -1;
    for (const element of cell.querySelectorAll<HTMLElement>('[data-card-id]')) {
      const id = element.dataset['cardId']!;
      if (id === grab.id) continue;
      const placed = model.placements.get(id);
      if (!placed || placed.column !== column || placed.lane !== lane) continue;
      const position = heldIndex >= 0 && heldIndex < placed.index ? placed.index - 1 : placed.index;
      const rect = element.getBoundingClientRect();
      if (y < rect.top + rect.height / 2) {
        index = position;
        break;
      }
      lastRendered = position;
      index = position + 1;
    }
    if (lastRendered < 0 && index === size && size > 0 && cell.querySelector('[data-card-id]') === null) index = 0;
    return { column, lane, index };
  }

  private ensureCellResizeObserver(): ResizeObserver | undefined {
    if (this.cellResizeObserver) return this.cellResizeObserver;
    const view = this.ownerDocument.defaultView;
    if (!view?.ResizeObserver) return undefined;
    this.cellResizeObserver = new view.ResizeObserver((entries) => {
      let changed = false;
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        if (el === this.observedStrideCard) {
          const cardHeight = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
          if (Number.isFinite(cardHeight) && cardHeight > 0) {
            const next = el.nextElementSibling as HTMLElement | null;
            let gap = 0;
            if (next && next.dataset['cardId'] !== undefined) {
              const marginTop = Number.parseFloat(view.getComputedStyle(next).marginBlockStart);
              if (Number.isFinite(marginTop) && marginTop > 0) gap = marginTop;
            }
            const stride = cardHeight + gap;
            if (Number.isFinite(stride) && stride > 0) {
              this.stride = stride;
              this.cellResizeObserver?.unobserve(el);
              this.observedStrideCard = undefined;
              changed = true;
            }
          }
          continue;
        }
        const key = el.dataset['key'];
        if (!key) continue;
        const height = entry.contentBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
        if (!Number.isFinite(height) || height <= 0) continue;
        // A list can come back at the same height but at a different scroll position.
        const top = el.scrollTop;
        if (this.cellHeights.get(key) === height && this.cellScroll.get(key)?.top === top) continue;
        this.cellHeights.set(key, height);
        this.cellScroll.set(key, { top, height });
        const cards = this.shownCells.get(key) ?? [];
        const next = this.viewportWindow(key, cards.length);
        const rendered = this.renderedWindows.get(key);
        if (!rendered || rendered.start !== next.start || rendered.end !== next.end) changed = true;
      }
      if (changed && this.isConnected) {
        this.cellResizeFrame.schedule(() => this.requestUpdate());
      }
    });
    return this.cellResizeObserver;
  }

  /** Observes one rendered card in the first windowed cell so stride arrives in the same
   *  ResizeObserver delivery as cell viewport heights, avoiding sync `getBoundingClientRect()`. */
  private observeFirstStrideCard(): void {
    const observer = this.ensureCellResizeObserver();
    if (!observer) return;
    for (const list of this.observedCells) {
      if (!list.isConnected) continue;
      const card = list.querySelector<HTMLElement>('[data-card-id]');
      if (!card) continue;
      this.observedStrideCard = card;
      observer.observe(card);
      return;
    }
  }

  private observeWindowedCell(list: HTMLElement | undefined): void {
    if (!list) return;
    const observer = this.ensureCellResizeObserver();
    if (!observer) return;
    if (!this.observedCells.has(list)) {
      this.observedCells.add(list);
      this.startedCells.add(list);
      observer.observe(list);
    }
    if (this.stride === 0 && !this.observedStrideCard) {
      const card = list.querySelector<HTMLElement>('[data-card-id]');
      if (card) {
        this.observedStrideCard = card;
        observer.observe(card);
      }
    }
  }

  /** Records where a cell's card list, which always carries its cell key, stands. */
  private storeScroll(list: HTMLElement): string {
    const key = list.dataset['key']!;
    this.cellScroll.set(key, { top: list.scrollTop, height: this.cellHeights.get(key) ?? list.clientHeight });
    return key;
  }

  /** Scrolls a moved, new or regrown list to the position its cards were rendered for. */
  private restoreScroll(list: HTMLElement): void {
    const top = this.cellScroll.get(list.dataset['key']!)?.top;
    if (!top || Math.abs(list.scrollTop - top) < 1) return;
    list.scrollTop = top;
    if (Math.abs(list.scrollTop - top) < 1) return;
    // The list became too short for it.
    this.storeScroll(list);
    this.cellResizeFrame.schedule(() => this.requestUpdate());
  }

  private onCellScroll = (event: Event): void => {
    const key = this.storeScroll(event.currentTarget as HTMLElement);
    // Re-render only when the scroll moves the rendered slice.
    const cards = this.shownCells.get(key) ?? [];
    const next = this.viewportWindow(key, cards.length);
    const rendered = this.renderedWindows.get(key);
    if (!rendered || rendered.start !== next.start || rendered.end !== next.end) this.requestUpdate();
  };

  /** Whether a cell of `count` cards renders a window. */
  private isWindowed(count: number): boolean {
    const threshold = finiteCount(this.virtualizeThreshold, 100);
    return threshold > 0 && count > threshold;
  }

  /** The slice `[start, end)` of a windowed cell that its scroll position shows, with overscan. */
  private viewportWindow(key: string, count: number): { start: number; end: number } {
    const stride = this.stride > 0 ? this.stride : DEFAULT_STRIDE;
    const scroll = this.cellScroll.get(key);
    const height = scroll && scroll.height > 0 ? scroll.height : stride * 8;
    // Filtering can shorten a list before the browser reports its clamped scroll position.
    const top = Math.max(0, Math.min(scroll?.top ?? 0, count * stride - height));
    return {
      start: Math.min(count, Math.max(0, Math.floor(top / stride) - OVERSCAN)),
      end: Math.min(count, Math.ceil((top + height) / stride) + OVERSCAN),
    };
  }

  private renderDefaultCard(card: LyraKanbanCard): TemplateResult {
    const description = typeof card.description === 'string' && card.description.trim() ? card.description : undefined;
    return html`<span part="card-label">${cardLabel(card)}</span>${description
      ? html`<span part="card-description">${description}</span>`
      : nothing}`;
  }

  private renderCell(
    column: string,
    lane: string | null,
    laneLabel: string,
    ids: { column: string; lane: string },
    tabStop: string | null,
  ): TemplateResult {
    const key = cellKey(column, lane);
    // Every model cell is in the shown cells, a preview included.
    const cards = this.shownCells.get(key)!;
    const windowed = this.isWindowed(cards.length);
    // Rows: a card with its index in the cell, or a spacer standing for unrendered cards.
    const rows: Array<{ key: string | symbol; card?: LyraKanbanCard; index: number; size: number }> = [];
    const pushCards = (from: number, to: number): void => {
      for (let index = from; index < to; index += 1) rows.push({ key: cards[index]!.id, card: cards[index]!, index, size: 0 });
    };
    if (windowed) {
      const { start, end } = this.viewportWindow(key, cards.length);
      this.renderedWindows.set(key, { start, end });
      const stride = this.stride > 0 ? this.stride : DEFAULT_STRIDE;
      // A spacer beside the kept card is new every time, so it never pairs with one beside another card.
      const spacer = (name: string | undefined, count: number): void => {
        rows.push({ key: name === undefined ? Symbol() : `\u0000${name}`, index: -1, size: Math.max(0, count) * stride });
      };
      // The tab stop (the moving card during a move) stays rendered at its own offset outside the
      // viewport slice, so the board always keeps a tab stop and focus never falls out of the DOM.
      let kept = -1;
      if (tabStop !== null) {
        const grab = this.grab;
        if (grab?.id === tabStop) {
          kept = grab.to.column === column && grab.to.lane === lane ? grab.to.index : -1;
        } else {
          const placed = this.model.placements.get(tabStop);
          if (placed && placed.column === column && placed.lane === lane) {
            kept = grab ? cards.findIndex((card) => card.id === tabStop) : placed.index;
          }
        }
      }
      if (kept >= 0 && kept < start) {
        spacer('before', kept);
        pushCards(kept, kept + 1);
        spacer(undefined, start - kept - 1);
      } else spacer('before', start);
      pushCards(start, end);
      if (kept >= end) {
        spacer(undefined, kept - end);
        pushCards(kept, kept + 1);
        spacer('after', cards.length - kept - 1);
      } else spacer('after', cards.length - end);
    } else {
      this.renderedWindows.delete(key);
      pushCards(0, cards.length);
    }
    const renderRow = (row: (typeof rows)[number]): TemplateResult => {
      const card = row.card;
      if (!card) {
        return html`<li class="spacer" role="none" aria-hidden="true"
          style=${styleMap({ 'block-size': `${row.size}px` })}></li>`;
      }
      const moving = this.grab?.id === card.id;
      const blocked = this.disabled || card.disabled === true;
      const cardPart = moving
        ? (blocked ? 'card card-grabbed card-disabled' : 'card card-grabbed')
        : (blocked ? 'card card-disabled' : 'card');
      const context: LyraKanbanCardContext = { column, lane, index: row.index, total: cards.length, grabbed: moving };
      return html`<li part=${cardPart} data-card-id=${card.id}
        tabindex=${card.id === tabStop ? '0' : '-1'} aria-disabled=${blocked ? 'true' : nothing}
        aria-describedby=${blocked ? nothing : 'help'} aria-setsize=${cards.length}
        aria-posinset=${row.index + 1} ?data-grabbed=${moving}><div part="content">${this.renderCard
          ? this.renderCard(card, context)
          : this.renderDefaultCard(card)}</div></li>`;
    };
    const listClass = windowed ? 'windowed' : cards.length > 24 ? 'large' : '';
    return html`<div part="cell" data-cell data-column=${column} data-lane=${lane ?? nothing}>
      ${this.model.hasLanes ? html`<span part="lane-label" id=${ids.lane}>${laneLabel}</span>` : nothing}
      <ul part="cards" role="list" class=${listClass} data-key=${key}
        ${windowed ? ref((el) => this.observeWindowedCell(el as HTMLElement | undefined)) : nothing}
        aria-labelledby=${this.model.hasLanes ? `${ids.column} ${ids.lane}` : ids.column}
        @scroll=${windowed ? this.onCellScroll : nothing}>${windowed
          ? repeatWindow(rows, (row) => row.key, renderRow)
          : repeat(rows, (row) => row.key, renderRow)}</ul>
      ${cards.length === 0 ? html`<p part="empty">${this.localize('kanbanEmptyCell')}</p>` : nothing}
    </div>`;
  }

  /** The one card in the tab order. */
  private tabStopId(): string | null {
    if (this.grab) return this.grab.id;
    if (this.activeId !== null && this.model.placements.has(this.activeId)) return this.activeId;
    const first = this.model.placements.keys().next();
    return first.done ? null : first.value;
  }

  override render(): TemplateResult {
    const model = this.model;
    const name = resolveAccessibleName(this, this.label);
    const tabStop = this.tabStopId();
    return html`<div part="base" role=${name === undefined ? nothing : 'group'} aria-label=${name ?? nothing}
      @keydown=${this.onKeyDown} @focusin=${this.onFocusIn} @focusout=${this.onFocusOut}
      @pointerdown=${this.onPointerDown}>
      <span id="help" class="sr-only">${this.localize('kanbanKeyboardHelp')}</span>
      <div part="board" style=${styleMap({ '--_lr-kanban-lanes': String(model.lanes.length) })}>
        ${repeat(model.columns, (column) => column.id, (column, c) => {
          const count = columnCount(model, column.id);
          const over = column.limit !== null && count > column.limit;
          const headerId = `column-${c}`;
          return html`<div part=${over ? 'column column-over-limit' : 'column'} role="group"
            aria-labelledby=${headerId} ?data-over-limit=${over}>
            <div part="column-header" id=${headerId}>
              <span part="column-label" id=${`${headerId}-label`}>${column.label}</span>
              <span part="column-count">${column.limit === null
                ? this.formatLocaleNumber(count)
                : this.localize('kanbanColumnCountLimit', undefined, {
                  count: this.formatLocaleNumber(count),
                  limit: this.formatLocaleNumber(column.limit),
                })}</span>
              ${over ? html`<span part="limit-status">${this.localize('kanbanOverLimit')}</span>` : nothing}
            </div>
            ${repeat(model.lanes, (lane) => lane.id, (lane, l) => this.renderCell(column.id, lane.id, lane.label, {
              column: `${headerId}-label`,
              lane: `lane-${c}-${l}`,
            }, tabStop))}
          </div>`;
        })}
      </div>
      ${this.limitCounts.map((count) => count === undefined ? nothing : html`
        <p part="limit" role="note">${this.localize('treeLimit', undefined, {
          count: this.formatLocaleNumber(count),
        })}</p>`)}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-kanban': LyraKanban;
  }
}
