import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { listenUntilPointerEnd } from '../../../internal/document-pointer.js';
import { isRtl } from '../../../internal/rtl.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import {
  html,
  nothing,
  type TemplateResult,
  type PropertyValues,
} from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { resolveCssLength } from '../../../internal/css-length.js';
import { blankNumberConverter, lengthOrNumberConverter } from '../../../internal/converters.js';
import { createElementFor } from '../../../internal/definition-registry.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { NESTED_INTERACTIVE_SELECTOR } from '../../../internal/nested-interactive.js';
import { nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { isAccessibilityVisible } from '../../../internal/accessibility-exposure.js';
import {
  Announcer,
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import { isHandledOrComposingKey } from '../../../internal/key-guards.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import {
  isArrowKey,
  finiteInteger,
  finiteRange,
} from '../../../internal/numbers.js';
import { styles } from './dashboard-grid.styles.js';
import type { LyraDashboardCell, LyraDashboardCollisionPolicy } from './layout.js';
import {
  clampDashboardCandidate,
  createDashboardSpatialIndex,
  findDashboardCollisions,
  normalizeLyraDashboardCollisionPolicy,
  projectDashboardLayout,
  resolveDashboardPlacement,
  snapshotDashboardLayout,
  sortDashboardSpatial,
  type DashboardAuthoredCellSnapshot,
  type DashboardSpatialIndex,
} from './layout-internal.js';
import {
  createWidgetDocument,
  type LyraWidgetDocument,
} from '../../../internal/widget-document.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { armClickSuppression, capturePointer, consumeSuppressedClick, isCaptureHandover, isDragDistance, isReleasedMouse, releasePointer } from '../../../internal/pointer-capture.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_dashboardCellCollisionRejected, LYRA_DEFAULT_dashboardCellMoved, LYRA_DEFAULT_dashboardCellResized, LYRA_DEFAULT_dashboardGridLabel } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_flowItemAnnouncement, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** A light-DOM-adopted default cell (`<lr-widget>` wrapping an `<lr-widget-renderer>`) -- a
 *  structural type, not an import of `LyraWidget`/`LyraWidgetRenderer`, so this module never
 *  depends on the `widget`/`widget-renderer` components' own class module load order. */
interface DefaultCellEl extends HTMLElement {
  label: string;
  strings?: Partial<LyraLocaleStrings>;
}
interface WidgetRendererEl extends HTMLElement {
  document: LyraWidgetDocument | null;
  strings?: Partial<LyraLocaleStrings>;
}

const GEOMETRY_KEYS = ['cellId', 'x', 'y', 'w', 'h', 'minW', 'maxW', 'minH', 'maxH', 'locked'] as const;
const sortedByLayout = new WeakMap<readonly LyraDashboardCell[], readonly LyraDashboardCell[]>();
const assignedWidgets = new WeakMap<Element, unknown>();
const handledPointerDowns = new WeakSet<Event>();

function sameCellGeometry(a: LyraDashboardCell, b: LyraDashboardCell): boolean {
  return GEOMETRY_KEYS.every((key) => a[key] === b[key]);
}

function sameGeometry(a: readonly LyraDashboardCell[], b: readonly LyraDashboardCell[]): boolean {
  return a === b || (a.length === b.length && a.every((cell, i) => sameCellGeometry(cell, b[i]!)));
}
const UNMATCHED_AUTHORED_CELL_WARNING_KEY = 'lyra-dashboard-grid-unmatched-authored-cell';
const UNMATCHED_AUTHORED_CELL_WARNING =
  '<lr-dashboard-grid>: an authored child has a cell-id that matches no layout entry and will not render.';

interface CellDragState {
  pointerId: number;
  captureTried?: boolean;
  cellId: string;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
  w: number;
  h: number;
  colPitch: number;
  rowPitch: number;
  wrapper: HTMLElement;
  ownerWindow: Window;
  rtlFlip: number;
  layout: readonly LyraDashboardCell[];
  spatialIndex: DashboardSpatialIndex;
  previewFrame: OwnedFrame;
  releaseListeners: () => void;
  pendingClientX?: number;
  pendingClientY?: number;
  moved?: boolean;
  currentX?: number;
  currentY?: number;
}

interface CellResizeState {
  pointerId: number;
  cellId: string;
  startClientX: number;
  startClientY: number;
  startW: number;
  startH: number;
  x: number;
  y: number;
  colPitch: number;
  rowPitch: number;
  wrapper: HTMLElement;
  captureTarget: HTMLElement;
  ownerWindow: Window;
  rtlFlip: number;
  layout: readonly LyraDashboardCell[];
  spatialIndex: DashboardSpatialIndex;
  previewFrame: OwnedFrame;
  releaseListeners: () => void;
  pendingClientX?: number;
  pendingClientY?: number;
  moved?: boolean;
  currentW?: number;
  currentH?: number;
}

interface PendingPlacementAnnouncement {
  readonly cellId: string;
  readonly kind: 'move' | 'resize';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface LyraDashboardCellMoveDetail {
  readonly cellId: string;
  readonly position: Readonly<{ x: number; y: number }>;
  readonly previous: Readonly<{ x: number; y: number }>;
}

export interface LyraDashboardCellResizeDetail {
  readonly cellId: string;
  readonly size: Readonly<{ w: number; h: number }>;
  readonly previous: Readonly<{ w: number; h: number }>;
}

export interface LyraDashboardCollisionDetail {
  readonly cellId: string;
  readonly collidedCellIds: readonly string[];
  readonly policy: LyraDashboardCollisionPolicy;
  readonly accepted: boolean;
}

export interface LyraDashboardLayoutChangeDetail {
  readonly layout: readonly LyraDashboardCell[];
}

export interface LyraDashboardGridEventMap {
  'lr-cell-move': CustomEvent<LyraDashboardCellMoveDetail>;
  'lr-cell-resize': CustomEvent<LyraDashboardCellResizeDetail>;
  'lr-collision': CustomEvent<LyraDashboardCollisionDetail>;
  'lr-layout-change': CustomEvent<LyraDashboardLayoutChangeDetail>;
}

/**
 * `<lr-dashboard-grid>` — a responsive, keyboard-accessible widget grid: positions `layout`
 * entries (`LyraDashboardCell`: `x`/`y`/`w`/`h` grid units + a widget descriptor) on a CSS Grid,
 * composing `<lr-widget>` + `<lr-widget-renderer>` for each cell's default content, and owns all
 * drag/resize/collision interaction as controlled events -- it never mutates `layout` itself, nor
 * ever touches `localStorage`/network; the host applies (or ignores) every emitted event and owns
 * persistence entirely, mirroring `lr-flow-canvas`/`lr-table`'s own controlled-component
 * convention. Readonly (viewer) by default; opt into editor gestures individually via
 * `cells-draggable`/`cells-resizable`, or lock the whole grid via `readonly`.
 *
 * Cell content: a `layout` entry with no matching light-DOM child (matched by `cell-id`) gets a
 * default `<lr-widget label="...">` wrapping a version-two `<lr-widget-renderer>` document
 * auto-created and adopted into `slot="cell-{cellId}"` -- this component's own job is the grid
 * layout/drag/resize/collision/persistence-event mechanics *around* that content, not widget
 * rendering itself (see `lr-widget-renderer`'s own doc for its declarative-tree contract). A
 * consumer wanting full control over one cell's markup can instead author
 * `<div cell-id="...">...</div>` as a direct child; it is adopted in place of the default cell.
 *
 * Keyboard: cells share one roving tabindex in row-major spatial order. Arrow
 * keys/Home/End move the roving focus (RTL-aware: physical Left/Right always match what the
 * cursor visually does, matching `lr-flow-canvas`'s own convention). While a cell has focus,
 * Ctrl/Cmd+Arrow moves it by one grid unit and Ctrl/Cmd+Shift+Arrow resizes it by one grid unit
 * (Right/Down grow, Left/Up shrink; under RTL the visual direction applies, so ArrowLeft widens) -- the full keyboard-operable equivalent of the pointer
 * drag/resize gestures below, per this library's accessibility bar (no pointer-only interaction).
 * A chord that adds Alt/Option is left alone: screen readers and OS window tiling own it.
 *
 * Collision: every move/resize request -- pointer or keyboard -- is resolved through `collision`
 * (`'reject'` the default, `'push'`, or `'overlap'`; see `resolveLyraDashboardPlacement()` for
 * the exact rule). A rejected request leaves `layout` untouched and announces immediately. An
 * accepted request emits `lr-cell-move`/`lr-cell-resize` plus a `lr-layout-change` snapshot of the full
 * proposed layout (including any `'push'` cascade) -- the host's one persistence hook: listen for
 * it and persist `event.detail.layout` however it likes (`localStorage`, a network call, neither).
 * A listener can apply the requested move or resize itself, or change labels and widgets, during one
 * of these events: `lr-layout-change` still follows with the full proposal for the cells it assigned.
 * Only a listener that replaces the cells (adds or removes one, or gives one a geometry, limit or lock
 * that is neither the earlier nor the proposed one) ends the request: the events that would follow
 * are not sent.
 * Success is announced only after a controlled `layout` assignment applies the requested target
 * geometry; a host that ignores a request produces no false move/resize confirmation.
 * Pointer movement snaps to the rendered track-plus-gutter pitch, including public CSS column,
 * row-height, and gap overrides in either text direction.
 *
 * Responsive: below a ~40rem container allocation (`@container`, not the viewport -- a dashboard
 * grid is commonly embedded in a panel of varying width), cells stack into a single flowing
 * column in the same row-major order the grid itself renders them in, instead of overflowing or
 * shrinking columns unreadably. A cell that currently owns a resize handle retains the shared
 * interactive-action block-size floor, so the absolute handle cannot overlap the preceding cell
 * or gap when consumer-authored content is shorter than the handle. Host, grid, cell, and slotted
 * custom-content boundaries all permit intrinsic shrinkage and inherit `overflow-wrap: break-word`,
 * so an unbroken direct text run cannot widen the stack while consumer content keeps its own
 * min-content size; a consumer-owned scrollport can still
 * opt into `overflow: auto`/`white-space: nowrap` and contains its own extent.
 *
 * @customElement lr-dashboard-grid
 * @slot cell-{cellId} - A `layout` entry's cell content; auto-populated by a default composed
 *   `<lr-widget>`/`<lr-widget-renderer>` pair unless a light-DOM `[cell-id="{cellId}"]` child is
 *   authored instead.
 * @event lr-cell-move - `detail: { cellId, position, previous }` — an accepted move request.
 * @event lr-cell-resize - `detail: { cellId, size, previous }` — an accepted resize request.
 * @event lr-collision - `detail: { cellId, collidedCellIds, policy, accepted }` — a move/resize request
 *   overlapped at least one other cell, regardless of whether `policy` ultimately accepted it.
 * @event lr-layout-change - `detail: { layout }` — the full proposed layout after any accepted
 *   move/resize (including a `'push'` cascade); the host's persistence hook.
 * @csspart base - The grid root.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next change of the layout tries again.
 * @csspart empty - The `lr-empty` shown when `layout` is empty.
 * @csspart cell - A single cell's positioned wrapper.
 * @csspart resize-handle - The pointer resize grip in a cell's trailing/bottom corner (only
 *   rendered while `cells-resizable`); the Ctrl/Cmd+Shift+Arrow keyboard path is the resize
 *   handle's full accessible equivalent, so the handle itself is `aria-hidden`.
 * @csspart live-region - The `aria-hidden` mirror of the current move/resize/collision
 *   announcement. Rejections announce immediately; accepted moves/resizes announce after the
 *   host applies matching controlled `layout`. Spoken copy reaches the shared light-DOM polite
 *   sink only while the grid and all composed ancestors remain exposed to the accessibility tree.
 * @cssprop [--lr-dashboard-grid-columns=12] - Author override for the column count; otherwise the
 *   normalized `columns` property supplies the computed value.
 * @cssprop [--lr-dashboard-grid-row-height=80px] - Author override for row track
 *   height; otherwise the normalized `rowHeight` property supplies a pixel value.
 * @cssprop [--lr-dashboard-grid-gap=8px] - Author override for the gap between cells;
 *   otherwise the normalized `gap` property supplies a pixel value.
 * @cssprop [--lr-dashboard-grid-cell-hover-outline-color=var(--lr-color-border-strong)] - Outline
 *   color of a draggable cell's mouse-hover outline; cells that cannot be dragged show none.
 *   Set to `transparent` to opt out.
 * @cssprop [--lr-dashboard-grid-collision-outline-color=var(--lr-color-danger)] - Outline color
 *   of a cell whose current drag/resize preview collides with another cell.
 * @cssprop [--lr-dashboard-grid-interaction-shadow=var(--lr-shadow-m)] - Box shadow applied to a
 *   cell for the duration of its pointer drag or resize interaction.
 * @cssprop [--lr-dashboard-grid-resize-handle-hover-bg=var(--lr-color-brand-quiet)] - Background
 *   of `resize-handle` on hover; also feeds its pressed background via `color-mix()`.
 * @cssprop [--lr-dashboard-grid-resize-handle-hit-area=24px] - Size of the square
 *   `resize-handle` pointer target in a cell's trailing/bottom corner. Coarse or hover-less pointers
 *   use at least `--lr-icon-button-size`.
 * @cssprop [--lr-dashboard-grid-resize-handle-color=var(--lr-color-border-strong)] - Colour of the
 *   corner grip that keeps `resize-handle` visible at rest.
 * @status stable
 * @since 4.1.0
 */
export class LyraDashboardGrid extends LyraElement<LyraDashboardGridEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    dashboardCellCollisionRejected: LYRA_DEFAULT_dashboardCellCollisionRejected,
    dashboardCellMoved: LYRA_DEFAULT_dashboardCellMoved,
    dashboardCellResized: LYRA_DEFAULT_dashboardCellResized,
    dashboardGridLabel: LYRA_DEFAULT_dashboardGridLabel,
    flowItemAnnouncement: LYRA_DEFAULT_flowItemAnnouncement,
    noData: LYRA_DEFAULT_noData,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-collision',
    'lr-layout-change',
  ]);

  static override styles = [LyraElement.styles, missingNoticeStyles, styles, srOnly];

  /** Projects a host-authored `aria-describedby` onto the shadow element that owns the role. */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot?.querySelector<HTMLElement>('[part="base"]') ?? null,
  );

  private authoredLayout: readonly DashboardAuthoredCellSnapshot[] =
    Object.freeze([]);
  private layoutInput?: unknown;
  private effectiveLayout: readonly LyraDashboardCell[] = Object.freeze([]);
  private omitted = 0;

  /** Input positions beyond the 1,000-position `layout` limit on the latest assignment. */
  get omittedCells(): number { return this.omitted; }

  /** The grid's immutable, bounded cell snapshot. Assign a new readonly collection to update it
   * (the same array is ignored); every move/resize remains a request event that the host applies
   * or ignores, and success is announced only when this controlled round trip contains the
   * requested target geometry. Invalid records are skipped and duplicate ids use the first valid
   * occurrence. */
  @property({ attribute: false })
  get layout(): readonly LyraDashboardCell[] {
    return this.effectiveLayout;
  }
  set layout(value: readonly LyraDashboardCell[]) {
    if (value === this.layoutInput) return;
    this.layoutInput = value;
    const previous = this.effectiveLayout;
    this.omitted = 0;
    this.authoredLayout = snapshotDashboardLayout(value, count => { this.omitted = count; });
    this.effectiveLayout = projectDashboardLayout(
      this.authoredLayout,
      this.safeColumns
    );
    this.announceAppliedPlacement();
    this.requestUpdate('layout', previous);
  }
  /** Column count of the underlying CSS Grid. */
  @property({ converter: blankNumberConverter(12) })
  columns = 12;
  /** Row track height (also the pointer-resize/drag row snap pitch, together with `gap`): a number
   *  of pixels, or a CSS length (`px`, `rem`, `em`, `vw`, `vh`) resolved to pixels when the grid
   *  renders -- `rem` against the document root, `em` against this element. A numeric attribute
   *  value parses to a number. */
  @property({ attribute: 'row-height', converter: lengthOrNumberConverter(80) })
  rowHeight: number | string = 80;
  /** Gap between cells on both axes: a number of pixels, or a CSS length resolved like
   *  `rowHeight`. A numeric attribute value parses to a number. */
  @property({ converter: lengthOrNumberConverter(8) }) gap: number | string = 8;
  private collisionValue: LyraDashboardCollisionPolicy = 'reject';
  /** How a move/resize that would overlap another cell is resolved. Foreign runtime values
   * normalize to the safe `reject` policy. */
  @property()
  get collision(): LyraDashboardCollisionPolicy {
    return this.collisionValue;
  }
  set collision(value: LyraDashboardCollisionPolicy) {
    const previous = this.collisionValue;
    this.collisionValue = normalizeLyraDashboardCollisionPolicy(value);
    this.requestUpdate('collision', previous);
  }
  /** Opts into pointer-drag + Ctrl/Cmd+Arrow keyboard move for unlocked cells. */
  @property({ type: Boolean, attribute: 'cells-draggable' }) cellsDraggable =
    false;
  /** Opts into the pointer resize handle + Ctrl/Cmd+Shift+Arrow keyboard resize for unlocked cells. */
  @property({ type: Boolean, attribute: 'cells-resizable' }) cellsResizable =
    false;
  /** Disables every drag/resize gesture grid-wide, regardless of `cells-draggable`/
   *  `cells-resizable` or a cell's own `locked`. */
  @property({ type: Boolean, reflect: true }) readonly = false;

  /** Overrides the grid region's accessible name; falls back to a generic localized label. Fed
   *  only by a host `aria-label`, matching `lr-flow-canvas`'s own host-override pattern. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  private get safeColumns(): number {
    return finiteInteger(this.columns, 12, 1, 48);
  }
  private get safeRowHeight(): number {
    return finiteRange(this.lengthInPixels(this.rowHeight), 80, 1);
  }
  private get safeGap(): number {
    return finiteRange(this.lengthInPixels(this.gap), 8, 0);
  }
  /** A `rowHeight`/`gap` value in pixels: a number as given, a CSS length resolved against this
   *  element, `NaN` for anything unresolvable (which the callers replace with their default). */
  private lengthInPixels(value: number | string | null | undefined): number {
    if (typeof value === 'number') return value;
    if (typeof value !== 'string') return Number.NaN;
    return resolveCssLength(value, { host: this }) ?? Number.NaN;
  }

  private get sortedLayout(): readonly LyraDashboardCell[] {
    const layout = this.effectiveLayout;
    let sorted = sortedByLayout.get(layout);
    if (!sorted) sortedByLayout.set(layout, (sorted = sortDashboardSpatial(layout)));
    return sorted;
  }

  private readonly announcementSink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly announcer = new Announcer({
    onFlush: (text) => {
      this.liveText = text;
      if (isAccessibilityVisible(this)) {
        this.announcementSink.announcePolite(text);
      }
    },
  });
  @state() private liveText = '';
  @state() private activeCellIndex = 0;
  @state() private activeCellId = '';

  private cellDrag?: CellDragState;
  private cellResize?: CellResizeState;
  private pendingCellFocusRepair: ComposedFocusRepairSnapshot | null = null;
  private readonly childObserver = new OwnedMutationObserver(this, (records) => this.onChildMutation(records));
  private defaultCellSyncQueued = false;
  private readonly ownedDefaultCells = new WeakSet<Element>();
  private readonly warnedUnmatchedCells = new WeakSet<Element>();
  private readonly authoredSlotBaselines = new WeakMap<
    Element,
    string | null
  >();
  private readonly managedAuthoredCells = new Set<Element>();
  private pendingPlacementAnnouncement?: PendingPlacementAnnouncement;

  override connectedCallback(): void {
    super.connectedCallback();
    this.bindOwnerRealmResources();
    this.scheduleDefaultCellSync();
  }

  override disconnectedCallback(): void {
    this.announcer.cancel();
    this.childObserver.clear();
    this.defaultCellSyncQueued = false;
    this.restoreManagedAuthoredSlots();
    this.clearSuppressedClick();
    this.pendingPlacementAnnouncement = undefined;
    this.cancelCellDrag();
    this.cancelCellResize();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.announcementSink.adopted();
    this.childObserver.clear();
    this.clearSuppressedClick();
    if (this.isConnected) {
      this.bindOwnerRealmResources();
      this.scheduleDefaultCellSync();
    }
  }

  private bindOwnerRealmResources(): void {
    const ownerDocument = this.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    if (ownerWindow) this.announcer.setTimerHost(ownerWindow);
    this.observeChildren();
  }

  /** Watches the host's direct children and each child's `cell-id`, never the authored subtree. */
  private observeChildren(): void {
    this.childObserver.clear();
    if (!this.isConnected) return;
    this.childObserver.observe(this, { childList: true });
    for (const child of this.children) {
      // Library default cells are keyed by identity, never by a `cell-id` an author could change.
      if (this.ownedDefaultCells.has(child)) continue;
      this.childObserver.observe(child, { attributes: true, attributeFilter: ['cell-id'] });
    }
  }

  private onChildMutation(records: MutationRecord[]): void {
    if (records.some((record) => record.type === 'childList')) this.observeChildren();
    this.scheduleDefaultCellSync();
  }

  private scheduleDefaultCellSync(): void {
    if (!this.isConnected || this.defaultCellSyncQueued) return;
    this.defaultCellSyncQueued = true;
    queueMicrotask(() => {
      this.defaultCellSyncQueued = false;
      if (this.isConnected) this.syncDefaultCells();
    });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('columns')) {
      this.effectiveLayout = projectDashboardLayout(
        this.authoredLayout,
        this.safeColumns
      );
    }
    if (changed.has('layout') || changed.has('columns')) {
      const cells = this.sortedLayout;
      const nextIds = new Set(cells.map((cell) => cell.cellId));
      this.pendingCellFocusRepair = this.captureCellFocusRepair(cells.length === 0, nextIds);
      // Server rendering has neither an owner document nor observable light-DOM children. The
      // model-driven cell wrappers/slots remain complete without synthesizing default light-DOM
      // widgets; the browser creates those after upgrade, where their node ownership is real.
      if (this.ownerDocument && this.isConnected) {
        if (this.hasUpdated) this.syncDefaultCells();
        else this.seedFirstRenderState(() => this.syncDefaultCells());
      }
      const retainedIndex = cells.findIndex(
        (cell) => cell.cellId === this.activeCellId
      );
      const nextIndex =
        cells.length === 0
          ? 0
          : retainedIndex >= 0
          ? retainedIndex
          : Math.min(this.activeCellIndex, cells.length - 1);
      this.activeCellIndex = nextIndex;
      this.activeCellId = cells[nextIndex]?.cellId ?? '';
    }
    if (changed.has('strings')) {
      this.syncDefaultCellStrings();
    }
    if (
      this.cellDrag &&
      (!sameGeometry(this.cellDrag.layout, this.effectiveLayout) ||
        changed.has('columns') ||
        changed.has('rowHeight') ||
        changed.has('gap') ||
        ((changed.has('cellsDraggable') || changed.has('readonly')) &&
          !this.canDragCell(this.cellDrag.cellId)))
    ) {
      this.cancelCellDrag();
    }
    if (
      this.cellResize &&
      (!sameGeometry(this.cellResize.layout, this.effectiveLayout) ||
        changed.has('columns') ||
        changed.has('rowHeight') ||
        changed.has('gap') ||
        ((changed.has('cellsResizable') || changed.has('readonly')) &&
          !this.canResizeCell(this.cellResize.cellId)))
    ) {
      this.cancelCellResize();
    }
  }

  private captureCellFocusRepair(
    emptying: boolean,
    nextIds: ReadonlySet<string>,
  ): ComposedFocusRepairSnapshot | null {
    if (!this.ownerDocument || !this.hasUpdated) return null;
    const active = activeFocusFromHost(this);
    if (!active || !composedContains(this, active)) return null;
    if (emptying) return captureComposedFocusRepair(this, () => this);
    const renderedCells = this.renderRoot.querySelectorAll<HTMLElement>('[part="cell"]');
    for (const cellEl of renderedCells) {
      if (!composedContains(cellEl, active)) continue;
      const cellId = cellEl.dataset['cellId']!;
      if (!nextIds.has(cellId) || shadowFocusTarget(this) === cellEl) {
        return captureComposedFocusRepair(cellEl, () => this);
      }
      return null;
    }
    return null;
  }

  private syncDefaultCellStrings(): void {
    for (const child of Array.from(this.children)) {
      if (!this.ownedDefaultCells.has(child)) continue;
      const widget = child as DefaultCellEl;
      widget.strings = this.strings;
      const renderer = widget.querySelector(tag('widget-renderer')) as WidgetRendererEl | null;
      if (renderer) renderer.strings = this.strings;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const repair = this.pendingCellFocusRepair;
    this.pendingCellFocusRepair = null;
    if (!repair) return;
    applyComposedFocusRepair(repair, () => [
      this.renderRoot.querySelector<HTMLElement>('[part="cell"][tabindex="0"]'),
      this.renderRoot.querySelector<HTMLElement>('[part="base"]'),
    ]);
  }

  // ---------------------------------------------------------------------
  // Default cell adoption (light-DOM, by cell-id)
  // ---------------------------------------------------------------------

  private cellLabel(cell: LyraDashboardCell): string {
    return normalizeLabel(cell.label) ?? cell.cellId;
  }

  private restoreAuthoredSlot(child: Element): void {
    if (!this.authoredSlotBaselines.has(child)) return;
    const baseline = this.authoredSlotBaselines.get(child);
    if (baseline === null) child.removeAttribute('slot');
    else if (baseline !== undefined) child.setAttribute('slot', baseline);
    this.authoredSlotBaselines.delete(child);
    this.managedAuthoredCells.delete(child);
  }

  private restoreManagedAuthoredSlots(): void {
    for (const child of this.managedAuthoredCells) {
      this.restoreAuthoredSlot(child);
    }
    this.managedAuthoredCells.clear();
  }

  /** Reconciles direct light-DOM children by live `cell-id`. The first authored child owns a
   * cell; library defaults are tracked by identity rather than by a forgeable attribute. */
  private syncDefaultCells(): void {
    if (!this.isConnected) return;
    const ids = new Set(this.effectiveLayout.map((cell) => cell.cellId));
    const authoredById = new Map<string, Element>();
    const ownedById = new Map<string, Element[]>();

    for (const child of Array.from(this.children)) {
      if (this.ownedDefaultCells.has(child)) {
        // A library default cell carries its cellId as `data-cell-id`, not the public `cell-id`
        // attribute (see createDefaultCell()) -- it's this component's own internal bookkeeping,
        // not an author-facing attribute an arbitrary child element (like <lr-widget> here) needs
        // to recognize, so it goes through the universally dev-mode-exempt `data-*` prefix instead
        // of triggering the unknown-attribute diagnostic on a foreign concern.
        const ownedCellId = attributeOf(child, 'data-cell-id');
        if (!ownedCellId) {
          child.remove();
          continue;
        }
        const matches = ownedById.get(ownedCellId) ?? [];
        matches.push(child);
        ownedById.set(ownedCellId, matches);
        continue;
      }

      const cellId = attributeOf(child, 'cell-id');
      if (cellId && ids.has(cellId) && !authoredById.has(cellId)) {
        authoredById.set(cellId, child);
        this.warnedUnmatchedCells.delete(child);
        if (!this.authoredSlotBaselines.has(child)) {
          this.authoredSlotBaselines.set(child, attributeOf(child, 'slot'));
        }
        this.managedAuthoredCells.add(child);
        child.setAttribute('slot', `cell-${cellId}`);
      } else {
        this.restoreAuthoredSlot(child);
        if (
          cellId &&
          !ids.has(cellId) &&
          !this.warnedUnmatchedCells.has(child)
        ) {
          this.warnedUnmatchedCells.add(child);
          // Keep unmatched authored content intact; without a corresponding named slot it remains
          // undisplayed, while its original slot value is available again on disconnect/retarget.
          devWarnOnce(UNMATCHED_AUTHORED_CELL_WARNING_KEY, UNMATCHED_AUTHORED_CELL_WARNING);
        }
      }
    }

    const selectedAuthored = new Set(authoredById.values());
    for (const managed of [...this.managedAuthoredCells]) {
      if (!this.contains(managed) || !selectedAuthored.has(managed)) {
        this.restoreAuthoredSlot(managed);
      }
    }

    // New default cells are appended in one batch, in layout order, after every removal.
    const created = this.ownerDocument.createDocumentFragment();
    let childListChanged = false;
    const remove = (defaultCell: Element): void => {
      defaultCell.remove();
      childListChanged = true;
    };
    for (const cell of this.effectiveLayout) {
      const owned = ownedById.get(cell.cellId) ?? [];
      if (authoredById.has(cell.cellId)) {
        for (const defaultCell of owned) remove(defaultCell);
        continue;
      }
      const existing = owned.shift();
      if (existing) {
        existing.setAttribute('slot', `cell-${cell.cellId}`);
        this.updateDefaultCell(existing as DefaultCellEl, cell);
      } else {
        created.append(this.createDefaultCell(cell));
      }
      for (const duplicate of owned) remove(duplicate);
      ownedById.delete(cell.cellId);
    }

    for (const stale of ownedById.values()) {
      for (const defaultCell of stale) remove(defaultCell);
    }
    if (created.childNodes.length > 0) {
      this.appendChild(created);
      childListChanged = true;
    }
    // This pass already reflects the current children, so the child-list records its own writes
    // queued are dropped by re-arming the observer instead of triggering a second pass.
    if (childListChanged) this.observeChildren();
    // Default cells live in light DOM, so their deferred registrations are found on the host.
    ensureLazyChildren(this, 'dashboard-grid', true, this);
  }

  /** Settles after the default-cell widgets and renderers this grid created have rendered too. */
  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await awaitLazyChildren(this, super.getUpdateComplete());
    await Promise.all(Array.from(
      this.querySelectorAll(`:scope > [data-dashboard-grid-default-cell], :scope > [data-dashboard-grid-default-cell] > ${tag('widget-renderer')}`),
      (child) => Promise.resolve((child as Element & { updateComplete?: Promise<unknown> }).updateComplete),
    ));
    return complete;
  }

  private createDefaultCell(cell: LyraDashboardCell): Element {
    const widget = createElementFor(this, tag('widget')) as DefaultCellEl;
    widget.setAttribute('data-cell-id', cell.cellId);
    widget.setAttribute('data-dashboard-grid-default-cell', '');
    widget.setAttribute('slot', `cell-${cell.cellId}`);
    this.ownedDefaultCells.add(widget);
    const renderer = createElementFor(this, tag('widget-renderer'));
    widget.appendChild(renderer);
    this.updateDefaultCell(widget, cell);
    return widget;
  }

  private updateDefaultCell(
    widget: DefaultCellEl,
    cell: LyraDashboardCell
  ): void {
    widget.label = this.cellLabel(cell);
    widget.strings = this.strings;
    const renderer = widget.querySelector(
      tag('widget-renderer')
    ) as WidgetRendererEl | null;
    if (renderer) {
      renderer.strings = this.strings;
      if (assignedWidgets.get(renderer) !== cell.widget) {
        assignedWidgets.set(renderer, cell.widget);
        renderer.document =
          cell.widget == null
            ? null
            : createWidgetDocument(cell.widget);
      }
    }
  }

  // ---------------------------------------------------------------------
  // Roving focus / keyboard move & resize
  // ---------------------------------------------------------------------

  private onCellFocus(cellId: string): void {
    const index = this.sortedLayout.findIndex((cell) => cell.cellId === cellId);
    if (index >= 0) {
      if (this.activeCellIndex !== index) this.activeCellIndex = index;
      if (this.activeCellId !== cellId) this.activeCellId = cellId;
    }
  }

  private cellElement(cellId: string): HTMLElement | null {
    const ownerCss = this.ownerDocument.defaultView?.CSS;
    if (typeof ownerCss?.escape === 'function') {
      try {
        const candidate = this.renderRoot.querySelector<HTMLElement>(
          `[part="cell"][data-cell-id="${ownerCss.escape(cellId)}"]`
        );
        if (candidate?.getAttribute('data-cell-id') === cellId)
          return candidate;
      } catch {
        // A partial DOM can expose CSS.escape while rejecting selector construction.
      }
    }
    return (
      Array.from(
        this.renderRoot.querySelectorAll<HTMLElement>(
          '[part="cell"][data-cell-id]'
        )
      ).find(
        (candidate) => candidate.getAttribute('data-cell-id') === cellId
      ) ?? null
    );
  }

  private focusCellAt(index: number): void {
    const cells = this.sortedLayout;
    this.activeCellIndex = index;
    const cell = cells[index]!; // safe: the only caller clamps index into sortedLayout
    this.activeCellId = cell.cellId;
    const number = getNumberFormat(this.effectiveLocale);
    this.announcer.announce(
      this.localize('flowItemAnnouncement', undefined, {
        item: this.cellLabel(cell),
        index: number.format(index + 1),
        total: number.format(cells.length),
      })
    );
    // Waits for this grid's own render only (not the default widgets' lazy bodies), and moves
    // focus only while this request is the latest one and the cell is still the roving target, and
    // focus has neither left for somewhere else nor gone to another cell meanwhile.
    const generation = ++this.cellFocusGeneration;
    const origin = activeFocusFromHost(this);
    void super.getUpdateComplete().then(() => {
      if (generation !== this.cellFocusGeneration || !this.isConnected || this.activeCellId !== cell.cellId) return;
      if (activeFocusFromHost(this) !== origin &&
        shadowFocusTarget(this)?.getAttribute('part') !== 'cell') return;
      this.cellElement(cell.cellId)?.focus();
    });
  }

  private cellFocusGeneration = 0;

  private get gridRtl(): boolean {
    return isRtl(this.renderRoot.querySelector('[part="base"]') ?? this);
  }

  private onCellKeyDown(e: KeyboardEvent, cell: LyraDashboardCell): void {
    const owner = e.currentTarget as HTMLElement;
    if (e.composedPath()[0] !== owner || isHandledOrComposingKey(e)) return;
    const isMod = e.ctrlKey || e.metaKey;
    // Ctrl+Alt+Arrow and Cmd+Option+Arrow belong to screen readers (VoiceOver, NVDA, JAWS) and to
    // OS window tiling, so an Alt-modified chord never moves or resizes a cell.
    if (isMod && !e.altKey && isArrowKey(e.key)) {
      // An earlier listener of this key can have replaced the cell this render shows.
      const live = this.effectiveLayout.find((candidate) => candidate.cellId === cell.cellId);
      const handled = live !== undefined && (e.shiftKey
        ? this.keyboardResize(live, e.key)
        : this.keyboardMove(live, e.key));
      if (handled) e.preventDefault();
      return;
    }
    if (e.altKey || isMod || e.shiftKey) return;
    const cells = this.sortedLayout;
    const index = cells.findIndex((c) => c.cellId === cell.cellId);
    if (index < 0) return;
    const rtl = this.gridRtl;
    const forwardKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = rtl ? 'ArrowRight' : 'ArrowLeft';
    let next = index;
    if (e.key === forwardKey || e.key === 'ArrowDown')
      next = Math.min(cells.length - 1, index + 1);
    else if (e.key === backwardKey || e.key === 'ArrowUp')
      next = Math.max(0, index - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = cells.length - 1;
    else return;
    if (next !== index) {
      e.preventDefault();
      this.focusCellAt(next);
    }
  }

  private keyboardMove(cell: LyraDashboardCell, key: string): boolean {
    if (!this.cellsDraggable || this.readonly || cell.locked) return false;
    const rtlFlip = this.gridRtl ? -1 : 1;
    let dx = 0;
    let dy = 0;
    if (key === 'ArrowRight') dx = rtlFlip;
    else if (key === 'ArrowLeft') dx = -rtlFlip;
    else if (key === 'ArrowDown') dy = 1;
    else dy = -1; // ArrowUp: the only caller passes arrow keys (isArrowKey)
    return this.commitPlacement(
      cell.cellId,
      { x: cell.x + dx, y: cell.y + dy, w: cell.w, h: cell.h },
      'move'
    );
  }

  private keyboardResize(cell: LyraDashboardCell, key: string): boolean {
    if (!this.cellsResizable || this.readonly || cell.locked) return false;
    // Visual contract, matching keyboardMove(): the arrow pointing toward the growing inline-end
    // edge widens the cell, so under RTL ArrowLeft widens and ArrowRight narrows.
    const rtlFlip = this.gridRtl ? -1 : 1;
    let dw = 0;
    let dh = 0;
    if (key === 'ArrowRight') dw = rtlFlip;
    else if (key === 'ArrowLeft') dw = -rtlFlip;
    else if (key === 'ArrowDown') dh = 1;
    else dh = -1; // ArrowUp: the only caller passes arrow keys (isArrowKey)
    return this.commitPlacement(
      cell.cellId,
      { x: cell.x, y: cell.y, w: cell.w + dw, h: cell.h + dh },
      'resize'
    );
  }

  // ---------------------------------------------------------------------
  // Shared commit path (keyboard nudge, and a pointer gesture's final drop)
  // ---------------------------------------------------------------------

  private announceAppliedPlacement(): void {
    const pending = this.pendingPlacementAnnouncement;
    if (!pending) return;
    this.pendingPlacementAnnouncement = undefined;
    const cell = this.effectiveLayout.find(
      (candidate) => candidate.cellId === pending.cellId
    );
    if (!cell) return;
    const applied =
      pending.kind === 'move'
        ? cell.x === pending.x && cell.y === pending.y
        : cell.w === pending.w && cell.h === pending.h;
    if (!applied) return;
    const number = getNumberFormat(this.effectiveLocale);
    if (pending.kind === 'move') {
      this.announcer.announce(
        this.localize('dashboardCellMoved', undefined, {
          label: this.cellLabel(cell),
          x: number.format(cell.x + 1),
          y: number.format(cell.y + 1),
        })
      );
      return;
    }
    this.announcer.announce(
      this.localize('dashboardCellResized', undefined, {
        label: this.cellLabel(cell),
        w: number.format(cell.w),
        h: number.format(cell.h),
      })
    );
  }

  private commitPlacement(
    cellId: string,
    requested: { x: number; y: number; w: number; h: number },
    kind: 'move' | 'resize'
  ): boolean {
    const layout = this.effectiveLayout;
    const cell = layout.find((candidate) => candidate.cellId === cellId);
    if (!cell || cell.locked) return false;
    const result = resolveDashboardPlacement(layout, cellId, requested, this.safeColumns, this.collision);
    // The proposal for the cells the grid holds now, or undefined once a listener gave it others: a
    // host that saves the old proposal would bring back what the listener removed. Cells that stand
    // where they were or where the proposal puts them are the same ones, partly applied.
    const liveProposal = (): readonly LyraDashboardCell[] | undefined => {
      const live = this.effectiveLayout;
      if (!this.isConnected || live.length !== layout.length) return undefined;
      if (live === layout) return result.layout;
      const indexes = new Map(layout.map((entry, index) => [entry.cellId, index]));
      const proposal: LyraDashboardCell[] = [];
      for (const entry of live) {
        const index = indexes.get(entry.cellId);
        if (index === undefined) return undefined;
        const proposed = result.layout[index]!;
        if (!sameCellGeometry(entry, layout[index]!) && !sameCellGeometry(entry, proposed)) return undefined;
        const { x, y, w, h } = proposed;
        proposal.push(Object.freeze({ ...entry, x, y, w, h }));
      }
      return Object.freeze(proposal);
    };
    if (result.collidedCellIds.length > 0) {
      this.emit(
        'lr-collision',
        Object.freeze({
          cellId,
          collidedCellIds: result.collidedCellIds,
          policy: this.collision,
          accepted: result.accepted,
        })
      );
      if (result.accepted ? !liveProposal() : this.effectiveLayout !== layout) return true;
    }
    if (!result.accepted) {
      this.announcer.announce(
        this.localize('dashboardCellCollisionRejected', undefined, {
          label: this.cellLabel(cell),
        })
      );
      return true;
    }
    const updated = result.layout.find(
      (candidate) => candidate.cellId === cellId
    )!;
    // `requested` is clamped (bounds + this cell's own min/max) before ever reaching collision
    // resolution, so e.g. a shrink-past-minW request can come back byte-identical to `cell` --
    // that's a real no-op, not a move/resize, and must not emit a spurious event.
    const unchanged =
      kind === 'move'
        ? updated.x === cell.x && updated.y === cell.y
        : updated.w === cell.w && updated.h === cell.h;
    if (unchanged) return false;
    this.pendingPlacementAnnouncement = {
      cellId,
      kind,
      x: updated.x,
      y: updated.y,
      w: updated.w,
      h: updated.h,
    };
    if (kind === 'move') {
      this.emit(
        'lr-cell-move',
        Object.freeze({
          cellId,
          position: Object.freeze({ x: updated.x, y: updated.y }),
          previous: Object.freeze({ x: cell.x, y: cell.y }),
        })
      );
    } else {
      this.emit(
        'lr-cell-resize',
        Object.freeze({
          cellId,
          size: Object.freeze({ w: updated.w, h: updated.h }),
          previous: Object.freeze({ w: cell.w, h: cell.h }),
        })
      );
    }
    const proposal = liveProposal();
    if (proposal) this.emit('lr-layout-change', Object.freeze({ layout: proposal }));
    else this.pendingPlacementAnnouncement = undefined;
    return true;
  }

  // ---------------------------------------------------------------------
  // Pointer drag (move)
  // ---------------------------------------------------------------------

  private cellStyle(cell: LyraDashboardCell): {
    'grid-column': string;
    'grid-row': string;
  } {
    return {
      'grid-column': `${cell.x + 1} / span ${cell.w}`,
      'grid-row': `${cell.y + 1} / span ${cell.h}`,
    };
  }

  /** Column/row pixel pitch, measured once per gesture (not re-measured on every pointermove). */
  private measurePitch(ownerWindow: Window): { colPitch: number; rowPitch: number } {
    const baseEl = this.renderRoot.querySelector<HTMLElement>('[part="base"]')!;
    const rect = baseEl.getBoundingClientRect();
    const scale = layoutScale(baseEl);
    const computed = ownerWindow.getComputedStyle(baseEl);
    const columns = this.safeColumns;
    const contentWidth = rect.width / scale.x - finiteRange(Number.parseFloat(computed.borderLeftWidth), 0, 0)
      - finiteRange(Number.parseFloat(computed.borderRightWidth), 0, 0)
      - finiteRange(Number.parseFloat(computed.paddingLeft), 0, 0)
      - finiteRange(Number.parseFloat(computed.paddingRight), 0, 0);
    const contentHeight = rect.height / scale.y - finiteRange(Number.parseFloat(computed.borderTopWidth), 0, 0)
      - finiteRange(Number.parseFloat(computed.borderBottomWidth), 0, 0)
      - finiteRange(Number.parseFloat(computed.paddingTop), 0, 0)
      - finiteRange(Number.parseFloat(computed.paddingBottom), 0, 0);
    const resolveGap = (value: string, basis: number): number => {
      if (value === 'normal') return 0;
      const magnitude = Number.parseFloat(value);
      return finiteRange(value.endsWith('%') ? magnitude * basis / 100 : magnitude, this.safeGap, 0);
    };
    const columnGap = resolveGap(computed.columnGap, contentWidth);
    const rowGap = resolveGap(computed.rowGap, contentHeight);
    // Grid's resolved track list contains the used pixel widths, including CSS column overrides.
    const columnWidth = finiteRange(
      Number.parseFloat(computed.gridTemplateColumns),
      Math.max(0, (contentWidth - columnGap * (columns - 1)) / columns),
      0
    );
    const rowHeight = finiteRange(Number.parseFloat(computed.gridAutoRows), this.safeRowHeight, 0);
    const colPitch = (columnWidth + columnGap) * scale.x;
    const rowPitch = (rowHeight + rowGap) * scale.y;
    return {
      colPitch: colPitch > 0 ? colPitch : 1,
      rowPitch: rowPitch > 0 ? rowPitch : 1,
    };
  }

  private resetCellInlineStyle(cellId: string, wrapper: HTMLElement): void {
    wrapper.removeAttribute('data-collision');
    const cell = this.effectiveLayout.find(
      (candidate) => candidate.cellId === cellId
    );
    if (cell) {
      const style = this.cellStyle(cell);
      wrapper.style.gridColumn = style['grid-column'];
      wrapper.style.gridRow = style['grid-row'];
    }
  }

  private canDragCell(cellId: string): boolean {
    const cell = this.layout.find((candidate) => candidate.cellId === cellId);
    return (
      this.cellsDraggable && !this.readonly && cell !== undefined && !cell.locked
    );
  }

  private canResizeCell(cellId: string): boolean {
    const cell = this.layout.find((candidate) => candidate.cellId === cellId);
    return (
      this.cellsResizable && !this.readonly && cell !== undefined && !cell.locked
    );
  }

  private cancelCellDrag(): void {
    const drag = this.cellDrag;
    if (!drag) return;
    this.cellDrag = undefined;
    drag.previewFrame.cancel();
    releasePointer(drag.wrapper, drag.pointerId);
    drag.wrapper.removeAttribute('data-dragging');
    this.resetCellInlineStyle(drag.cellId, drag.wrapper);
    drag.releaseListeners();
  }

  /** Without capture the release may never arrive once the window loses focus, so the gesture ends
   *  there instead of following the pointer after it returns. */
  private onWindowBlur(): void {
    const { cellDrag: drag, cellResize: resize } = this;
    if (drag && !drag.wrapper.hasPointerCapture?.(drag.pointerId)) this.cancelCellDrag();
    if (resize && !resize.captureTarget.hasPointerCapture?.(resize.pointerId)) this.cancelCellResize();
  }

  private cancelCellResize(): void {
    const resize = this.cellResize;
    if (!resize) return;
    this.cellResize = undefined;
    resize.previewFrame.cancel();
    releasePointer(resize.captureTarget, resize.pointerId);
    resize.wrapper.removeAttribute('data-resizing');
    this.resetCellInlineStyle(resize.cellId, resize.wrapper);
    resize.releaseListeners();
  }

  /** Whether the pointer landed on an interactive control inside `wrapper` rather than on the
   *  cell's own drag surface. */
  private hasInteractiveTarget(e: PointerEvent, wrapper: HTMLElement): boolean {
    const path = e.composedPath();
    const stop = path.indexOf(wrapper);
    for (const node of stop < 0 ? path : path.slice(0, stop)) {
      const element = node as Element;
      if (
        typeof element.matches === 'function' &&
        node !== wrapper &&
        element.matches(NESTED_INTERACTIVE_SELECTOR)
      )
        return true;
    }
    return false;
  }

  private onCellPointerDown(e: PointerEvent, cell: LyraDashboardCell): void {
    if (
      !this.cellsDraggable ||
      this.readonly ||
      cell.locked ||
      this.cellDrag ||
      this.cellResize ||
      handledPointerDowns.has(e) ||
      !e.isPrimary ||
      e.button !== 0
    )
      return;
    const wrapper = e.currentTarget as HTMLElement;
    // Walk the *composed* path, not `closest()` + `contains()`: cell content is slotted light DOM
    // while `wrapper` lives in this shadow root, so `wrapper.contains(slottedControl)` is always
    // false (`contains()` walks the node tree, not the flat tree) and the guard never fired.
    // `composedPath()` crosses both the slot and any nested shadow root, and truncating it at
    // `wrapper` bounds the search to what is actually inside this cell.
    if (this.hasInteractiveTarget(e, wrapper)) return;
    const ownerWindow = wrapper.ownerDocument.defaultView;
    if (!ownerWindow) return;
    const pitch = this.measurePitch(ownerWindow);
    const layout = this.effectiveLayout;
    handledPointerDowns.add(e);
    this.cellDrag = {
      pointerId: e.pointerId,
      cellId: cell.cellId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: cell.x,
      startY: cell.y,
      w: cell.w,
      h: cell.h,
      ...pitch,
      wrapper,
      previewFrame: new OwnedFrame(this),
      releaseListeners: listenUntilPointerEnd(ownerWindow, this.onCellPointerUp, {
        // Slotted content may stop the release from bubbling.
        capture: 'end',
        lostCapture: true,
        extra: {
          pointermove: (event) => this.onCellPointerMove(event as PointerEvent),
          blur: () => this.onWindowBlur(),
        },
      }),
      ownerWindow,
      rtlFlip: this.gridRtl ? -1 : 1,
      layout,
      spatialIndex: createDashboardSpatialIndex(layout, this.safeColumns),
    };
    wrapper.setAttribute('data-dragging', '');

  }

  private onCellPointerMove = (e: PointerEvent): void => {
    const drag = this.cellDrag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (isReleasedMouse(e) || !this.canDragCell(drag.cellId)) {
      this.cancelCellDrag();
      return;
    }
    // Not on pointerdown: capture would take the click from the cell's own content.
    if (!drag.captureTried && isDragDistance(e.clientX - drag.startClientX, e.clientY - drag.startClientY)) {
      drag.captureTried = true;
      capturePointer(drag.wrapper, drag.pointerId);
    }
    drag.pendingClientX = e.clientX;
    drag.pendingClientY = e.clientY;
    if (drag.previewFrame.pending) return;
    drag.previewFrame.schedule(() => {
      if (this.cellDrag === drag) this.applyDragPreview(drag);
    });
  };

  private applyDragPreview(drag: CellDragState): void {
    if (
      drag.pendingClientX === undefined ||
      drag.pendingClientY === undefined
    ) {
      return;
    }
    const clientX = drag.pendingClientX;
    const clientY = drag.pendingClientY;
    drag.pendingClientX = undefined;
    drag.pendingClientY = undefined;
    const dxUnits = Math.round(
      ((clientX - drag.startClientX) * drag.rtlFlip) / drag.colPitch
    );
    const dyUnits = Math.round((clientY - drag.startClientY) / drag.rowPitch);
    const { x, y } = clampDashboardCandidate(
      {},
      {
        x: drag.startX + dxUnits,
        y: drag.startY + dyUnits,
        w: drag.w,
        h: drag.h,
      },
      drag.spatialIndex.columns
    );
    drag.wrapper.style.gridColumn = `${x + 1} / span ${drag.w}`;
    drag.wrapper.style.gridRow = `${y + 1} / span ${drag.h}`;
    if (this.collision !== 'overlap') {
      const collides =
        findDashboardCollisions(drag.spatialIndex, {
          cellId: drag.cellId,
          x,
          y,
          w: drag.w,
          h: drag.h,
        }).length > 0;
      drag.wrapper.toggleAttribute('data-collision', collides);
    } else {
      drag.wrapper.removeAttribute('data-collision');
    }
    drag.currentX = x;
    drag.currentY = y;
    if (x !== drag.startX || y !== drag.startY) drag.moved = true;
  }

  private flushDragPreview(drag: CellDragState): void {
    drag.previewFrame.cancel();
    this.applyDragPreview(drag);
  }

  private onCellPointerUp = (e: PointerEvent): void => {
    const drag = this.cellDrag;
    if (!drag || e.pointerId !== drag.pointerId || isCaptureHandover(e, drag.wrapper)) return;
    if (e.type !== 'pointerup' || !this.canDragCell(drag.cellId)) {
      this.cancelCellDrag();
      return;
    }
    this.flushDragPreview(drag);
    this.cellDrag = undefined;
    releasePointer(drag.wrapper, drag.pointerId);
    drag.wrapper.removeAttribute('data-dragging');
    drag.releaseListeners();
    const x = drag.currentX ?? drag.startX;
    const y = drag.currentY ?? drag.startY;
    if (x !== drag.startX || y !== drag.startY) {
      this.commitPlacement(drag.cellId, { x, y, w: drag.w, h: drag.h }, 'move');
    }
    if (drag.moved) this.armClickSuppression(drag.cellId, drag.ownerWindow);
    this.resetCellInlineStyle(drag.cellId, drag.wrapper);
    this.requestUpdate();
  };

  // ---------------------------------------------------------------------
  // Pointer resize
  // ---------------------------------------------------------------------

  private onResizeHandlePointerDown(
    e: PointerEvent,
    cell: LyraDashboardCell
  ): void {
    if (
      !this.cellsResizable ||
      this.readonly ||
      cell.locked ||
      this.cellResize ||
      this.cellDrag ||
      !e.isPrimary ||
      e.button !== 0
    )
      return;
    const wrapper = (e.currentTarget as HTMLElement).closest(
      '[part="cell"]'
    ) as HTMLElement | null;
    if (!wrapper) return;
    const ownerWindow = wrapper.ownerDocument.defaultView;
    if (!ownerWindow) return;
    const pitch = this.measurePitch(ownerWindow);
    const layout = this.effectiveLayout;
    handledPointerDowns.add(e);
    const captureTarget = e.currentTarget as HTMLElement;
    this.cellResize = {
      pointerId: e.pointerId,
      cellId: cell.cellId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startW: cell.w,
      startH: cell.h,
      x: cell.x,
      y: cell.y,
      ...pitch,
      wrapper,
      captureTarget,
      previewFrame: new OwnedFrame(this),
      releaseListeners: listenUntilPointerEnd(ownerWindow, this.onResizeHandlePointerUp, {
        // Slotted content may stop the release from bubbling.
        capture: 'end',
        lostCapture: true,
        extra: {
          pointermove: (event) => this.onResizeHandlePointerMove(event as PointerEvent),
          blur: () => this.onWindowBlur(),
        },
      }),
      ownerWindow,
      rtlFlip: this.gridRtl ? -1 : 1,
      layout,
      spatialIndex: createDashboardSpatialIndex(layout, this.safeColumns),
    };
    capturePointer(captureTarget, e.pointerId);
    wrapper.setAttribute('data-resizing', '');

  }

  private onResizeHandlePointerMove = (e: PointerEvent): void => {
    const resize = this.cellResize;
    if (!resize || e.pointerId !== resize.pointerId) return;
    if (isReleasedMouse(e) || !this.canResizeCell(resize.cellId)) {
      this.cancelCellResize();
      return;
    }
    resize.pendingClientX = e.clientX;
    resize.pendingClientY = e.clientY;
    if (resize.previewFrame.pending) return;
    resize.previewFrame.schedule(() => {
      if (this.cellResize === resize) this.applyResizePreview(resize);
    });
  };

  private applyResizePreview(resize: CellResizeState): void {
    if (
      resize.pendingClientX === undefined ||
      resize.pendingClientY === undefined
    ) {
      return;
    }
    const clientX = resize.pendingClientX;
    const clientY = resize.pendingClientY;
    resize.pendingClientX = undefined;
    resize.pendingClientY = undefined;
    const dwUnits = Math.round(
      ((clientX - resize.startClientX) * resize.rtlFlip) / resize.colPitch
    );
    const dhUnits = Math.round(
      (clientY - resize.startClientY) / resize.rowPitch
    );
    const { w, h } = clampDashboardCandidate(
      resize.spatialIndex.byId.get(resize.cellId) ?? {},
      {
        x: resize.x,
        y: resize.y,
        w: resize.startW + dwUnits,
        h: resize.startH + dhUnits,
      },
      resize.spatialIndex.columns
    );
    resize.wrapper.style.gridColumn = `${resize.x + 1} / span ${w}`;
    resize.wrapper.style.gridRow = `${resize.y + 1} / span ${h}`;
    if (this.collision !== 'overlap') {
      const collides =
        findDashboardCollisions(resize.spatialIndex, {
          cellId: resize.cellId,
          x: resize.x,
          y: resize.y,
          w,
          h,
        }).length > 0;
      resize.wrapper.toggleAttribute('data-collision', collides);
    } else {
      resize.wrapper.removeAttribute('data-collision');
    }
    resize.currentW = w;
    resize.currentH = h;
    if (w !== resize.startW || h !== resize.startH) resize.moved = true;
  }

  private flushResizePreview(resize: CellResizeState): void {
    resize.previewFrame.cancel();
    this.applyResizePreview(resize);
  }

  private onResizeHandlePointerUp = (e: PointerEvent): void => {
    const resize = this.cellResize;
    if (!resize || e.pointerId !== resize.pointerId) return;
    if (e.type !== 'pointerup' || !this.canResizeCell(resize.cellId)) {
      this.cancelCellResize();
      return;
    }
    this.flushResizePreview(resize);
    this.cellResize = undefined;
    releasePointer(resize.captureTarget, resize.pointerId);
    resize.wrapper.removeAttribute('data-resizing');
    resize.releaseListeners();
    const w = resize.currentW ?? resize.startW;
    const h = resize.currentH ?? resize.startH;
    if (w !== resize.startW || h !== resize.startH) {
      this.commitPlacement(
        resize.cellId,
        { x: resize.x, y: resize.y, w, h },
        'resize'
      );
    }
    if (resize.moved) {
      this.armClickSuppression(resize.cellId, resize.ownerWindow);
    }
    this.resetCellInlineStyle(resize.cellId, resize.wrapper);
    this.requestUpdate();
  };

  // ---------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------

  private readonly gestureKey = nextId('dashboard-grid-gesture');
  private disposeClickSuppression?: () => void;

  private clearSuppressedClick(): void {
    this.disposeClickSuppression?.();
    this.disposeClickSuppression = undefined;
  }

  private armClickSuppression(cellId: string, ownerWindow: Window): void {
    this.clearSuppressedClick();
    this.disposeClickSuppression = armClickSuppression(ownerWindow, `${this.gestureKey}:${cellId}`);
  }

  private onCellClick(e: MouseEvent, cellId: string): void {
    consumeSuppressedClick(e, `${this.gestureKey}:${cellId}`);
  }

  private renderCell(cell: LyraDashboardCell, active: boolean): TemplateResult {
    const resizableHere = this.cellsResizable && !this.readonly && !cell.locked;
    return html`<div
      part="cell"
      role="group"
      tabindex=${active ? '0' : '-1'}
      aria-label=${this.cellLabel(cell)}
      data-cell-id=${cell.cellId}
      ?data-resizable=${resizableHere}
      ?data-draggable=${this.cellsDraggable && !this.readonly && !cell.locked}
      style=${styleMap(this.cellStyle(cell))}
      @keydown=${(e: KeyboardEvent) => this.onCellKeyDown(e, cell)}
      @focus=${() => this.onCellFocus(cell.cellId)}
      @pointerdown=${(e: PointerEvent) => this.onCellPointerDown(e, cell)}
      @click=${(e: MouseEvent) => this.onCellClick(e, cell.cellId)}
    >
      <slot name=${`cell-${cell.cellId}`}></slot>
      ${resizableHere
        ? // hit-area-exempt: an aria-hidden, untabbable drag grip whose keyboard equivalent is
          // Ctrl/Cmd+Shift+Arrow; it keeps to the WCAG 2.5.8 minimum over the widget's corner
          // and is floored at the icon-button size for coarse pointers (see the styles).
          html`<button
            part="resize-handle"
            type="button"
            tabindex="-1"
            aria-hidden="true"
            @pointerdown=${(e: PointerEvent) =>
              this.onResizeHandlePointerDown(e, cell)}
          ></button>`
        : nothing}
    </div>`;
  }

  override render(): TemplateResult {
    const cells = this.sortedLayout;
    // An explicitly empty aria-label stays the documented opt-out; whitespace alone is blank.
    const label = this.accessibleLabel === ''
      ? ''
      : normalizeLabel(this.accessibleLabel) ?? this.localize('dashboardGridLabel');
    if (cells.length === 0) {
      return html`<div part="base" role="region" aria-label=${label} tabindex="-1">
        <lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>
      </div>`;
    }
    const retainedIndex = cells.findIndex(
      (cell) => cell.cellId === this.activeCellId
    );
    const activeIndex =
      retainedIndex >= 0
        ? retainedIndex
        : Math.min(this.activeCellIndex, cells.length - 1);
    return html`${renderMissingNotice(this)}<div
      part="base"
      role="region"
      aria-label=${label}
      style=${styleMap({
        '--_lr-dashboard-grid-computed-columns': String(this.safeColumns),
        '--_lr-dashboard-grid-computed-row-height': `${this.safeRowHeight}px`,
        '--_lr-dashboard-grid-computed-gap': `${this.safeGap}px`,
      })}
    >
      ${repeat(
        cells,
        (cell) => cell.cellId,
        (cell, i) => this.renderCell(cell, i === activeIndex)
      )}
      <div part="live-region" class="sr-only" aria-hidden="true">
        ${this.liveText}
      </div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-dashboard-grid': LyraDashboardGrid;
  }
}
