import { createInputMemo } from '../../../internal/input-memo.js';
import { html, isServer, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { captureFocusContinuity, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { resolveFirstDayOfWeek } from '../../../internal/calendar-core.js';
import { DAY_MS, parseEventTime, wallOf, wallToInstant, zoneOffsetReader, type ZoneOffset } from '../../../internal/calendar-event-time.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { focusFirstAvailable, isComposedFocusAvailable } from '../../../internal/focus-navigation.js';
import { isHandledOrComposingKey, isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import { armClickSuppression, capturePointer, consumeSuppressedClick, releasePointer } from '../../../internal/pointer-capture.js';
import { ReadableForegroundResolver } from '../../../internal/readable-foreground.js';
import { rowWindow } from '../../../internal/row-window.js';
import { sanitizeCssDeclarationValue, sanitizeCssLength } from '../../../internal/safe-css.js';
import { separatorArrowDirection, SeparatorDragController } from '../../../internal/separator-drag.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { rebindSubject, requestProposal } from '../../../internal/time-proposal.js';
import { TIME_SCALE_UNITS, unitMs } from './time-scale.js';
import { wheelZoomDelta, WHEEL_NOTCH_PX } from '../../../internal/wheel-zoom.js';
import type { LyraCalendarFirstDayOfWeek } from '../calendar/calendar.class.js';
import {
  minimumSpan,
  processGanttResizeEntries,
  readContentInlineSize,
  readUntransformedInlineSize,
  unitOffset,
  visualScaleOf,
  type GanttResizeTrackerState,
} from './gantt-layout.js';
import {
  buildGanttChangeProposal,
  computeGanttDragPlacement,
  computeGanttTableBounds,
  resolveGanttCellBarMove,
  resolveGanttGridKey,
  resolveGanttSplitterKey,
  resourceIdAtOffset,
  stepGanttGrabbedPlacement,
  type GanttGesture,
  type GanttProposal,
  type LyraGanttMoveDetail,
  type LyraGanttResizeDetail,
} from './gantt-interaction.js';
import {
  ancestorsOf,
  displayPlacement,
  indexDependencies,
  indexResourceNames,
  indexTaskRows,
  isValidWall,
  normalizeTasks,
  placedModel,
  resourceRows,
  rowIndex,
  rowKey,
  snapshotGanttDependencies,
  type GanttEdge,
  type GanttModel,
  type GanttNode,
  type GanttResourceRow,
  type GanttRow,
  type IndexedTaskRows,
  type LyraGanttDependency,
  type LyraGanttDependencyType,
  type LyraGanttResource,
  type LyraGanttTask,
  type Placement,
} from './gantt-model.js';
import {
  computeGanttRowMetrics,
  DEFAULT_GANTT_COLUMNS as DEFAULT_COLUMNS,
  formatGanttCellText,
  formatGanttDependencyText,
  formatGanttTaskLabel,
  normalizeGanttColumns,
  renderGanttBar,
  renderGanttFrame,
  renderGanttHeader,
  renderGanttResourceRow,
  renderGanttTaskRow,
  resolveGanttBarStyle,
  sameGanttCursor,
  type GanttCursor,
  type GanttLocalizeFn,
  type GanttMessageKey,
  type LyraGanttColumn,
  type LyraGanttColumnField,
  type LyraGanttScale,
  type LyraGanttView,
} from './gantt-render.js';
import {
  clampWall,
  ganttTimeline,
  progressPercent,
  rebasePlacement,
  renderedSpan,
  todayDelay,
  todayTime,
  visibleSpan,
  type GanttTimeline,
} from './gantt-timeline.js';
import { styles } from './gantt.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_ganttBlocks, LYRA_DEFAULT_ganttCancelled, LYRA_DEFAULT_ganttCollapse, LYRA_DEFAULT_ganttColumnDuration, LYRA_DEFAULT_ganttColumnEnd, LYRA_DEFAULT_ganttColumnProgress, LYRA_DEFAULT_ganttColumnResource, LYRA_DEFAULT_ganttColumnStart, LYRA_DEFAULT_ganttColumnTask, LYRA_DEFAULT_ganttDependencyConflict, LYRA_DEFAULT_ganttDependsOn, LYRA_DEFAULT_ganttExpand, LYRA_DEFAULT_ganttFinishToFinish, LYRA_DEFAULT_ganttFinishToStart, LYRA_DEFAULT_ganttInputLimit, LYRA_DEFAULT_ganttLabel, LYRA_DEFAULT_ganttMilestoneLabel, LYRA_DEFAULT_ganttMoved, LYRA_DEFAULT_ganttPickedUp, LYRA_DEFAULT_ganttProgress, LYRA_DEFAULT_ganttProgressChanged, LYRA_DEFAULT_ganttReassigned, LYRA_DEFAULT_ganttResizeTable, LYRA_DEFAULT_ganttResized, LYRA_DEFAULT_ganttStartToFinish, LYRA_DEFAULT_ganttStartToStart, LYRA_DEFAULT_ganttSummaryLabel, LYRA_DEFAULT_ganttTaskLabel, LYRA_DEFAULT_ganttToday, LYRA_DEFAULT_ganttUnassigned, LYRA_DEFAULT_ganttUnscheduled, LYRA_DEFAULT_ganttZoomIn, LYRA_DEFAULT_ganttZoomOut } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraGanttColumn,
  LyraGanttColumnField,
  LyraGanttDependency,
  LyraGanttDependencyType,
  LyraGanttMoveDetail,
  LyraGanttResizeDetail,
  LyraGanttResource,
  LyraGanttScale,
  LyraGanttTask,
  LyraGanttView,
};

export type {
  /** @deprecated Use `LyraGanttDependency`. */
  LyraGanttDependency as GanttDependency,
};
/** @deprecated Use `LyraGanttDependencyType`. */
export type GanttDependencyType = LyraGanttDependencyType;
export type {
  /** @deprecated Use `LyraGanttResource`. */
  LyraGanttResource as GanttResource,
  /** @deprecated Use `LyraGanttTask`. */
  LyraGanttTask as GanttTask,
  /** @deprecated Use `LyraGanttColumn`. */
  LyraGanttColumn as GanttColumn,
};
/** @deprecated Use `LyraGanttColumnField`. */
export type GanttColumnField = LyraGanttColumnField;
/** @deprecated Use `LyraGanttScale`. */
export type GanttScale = LyraGanttScale;
/** @deprecated Use `LyraGanttView`. */
export type GanttView = LyraGanttView;
export type {
  /** @deprecated Use `LyraGanttMoveDetail`. */
  LyraGanttMoveDetail as GanttMoveDetail,
  /** @deprecated Use `LyraGanttResizeDetail`. */
  LyraGanttResizeDetail as GanttResizeDetail,
};

export interface LyraGanttEventMap {
  'lr-task-select': CustomEvent<{ task: LyraGanttTask }>;
  'lr-task-toggle': CustomEvent<{ task: LyraGanttTask; expanded: boolean }>;
  'lr-task-move-request': CustomEvent<LyraGanttMoveDetail>;
  'lr-task-resize-request': CustomEvent<LyraGanttResizeDetail>;
  'lr-task-progress-request': CustomEvent<{ task: LyraGanttTask; progress: number; previousProgress: number }>;
  'lr-scale-change': CustomEvent<{ scale: LyraGanttScale; previousScale: LyraGanttScale }>;
  'lr-range-change': CustomEvent<{ start: Date; end: Date }>;
  'lr-table-resize': CustomEvent<{ inlineSize: string }>;
}

const VIEW = literalSetConverter<LyraGanttView>(['tasks', 'resources'], 'tasks');
const SCALE = literalSetConverter<LyraGanttScale>(['hour', 'day', 'week', 'month', 'quarter', 'year'], 'day');
/** Pointer travel, in CSS pixels, before a press on a bar becomes a drag. */
const DRAG_THRESHOLD = 4;
/** Rows assumed visible before the first measurement (server render, hidden first paint). */
const ESTIMATED_ROWS = 20;
const OVERSCAN = 5;
const RANGE_IDLE_MS = 150;

/**
 * `<lr-gantt>` — a horizontal time chart of hierarchical tasks beside a task table, with a
 * resource timeline view of the same records.
 *
 * Tasks carry an `id`, a `title`, an inclusive `start` and an exclusive `end` (`Date`, epoch ms,
 * ISO day or ISO date-time; an ISO-day start makes a day task that snaps and reports in whole
 * days). A zone-less date-time is a wall time in `timeZone`. A task without an end, with an end
 * not after its start, or with `milestone: true` is a milestone diamond. `parent` builds the tree:
 * a parent without its own dates spans its children, and its progress without its own value is
 * the leaves' progress weighted by duration (milestones weigh nothing). A dangling or cyclic
 * `parent` makes the task a root; trees deeper than 32 levels attach deeper tasks at level 32.
 * A task whose `start` cannot be parsed keeps its table row with no bar (`data-unscheduled`).
 * Records without an `id`, and later records repeating an id, are omitted. Every civil day is one
 * equal-width unit (daylight-saving safe); emitted times are `Date` instants.
 *
 * `dependencies` draw orthogonal connectors in `view="tasks"` for visible dependencies touching
 * the mounted row window (default `finish-to-start`), and describe every task's relationships in
 * both views. Dangling endpoints and self-edges are omitted; a violated dependency is drawn with
 * the `dependency-conflict` part and described as not satisfied. The component never schedules:
 * moving a task never moves its successors or children.
 *
 * `view="resources"` shows one row per `resources` entry (in order, plus a last "Unassigned" row
 * when needed) with its leaf tasks and milestones packed into lanes.
 *
 * The component never changes `tasks`, `dependencies` or `resources`. With `editable`, dragging a
 * bar requests a move (`lr-task-move-request`; vertical motion in the resource view also requests a
 * reassignment), dragging an edge handle a new start or end (`lr-task-resize-request`), and the progress
 * handle a new progress (`lr-task-progress-request`). Summary bars and milestones only move. Unless a
 * listener calls `preventDefault()`, the proposal stays drawn as pending (`data-pending`, part
 * `bar-pending`) until `tasks` is next assigned; a prevented request restores the original
 * placement and is announced as cancelled. `pointercancel`, lost pointer capture, Escape and
 * disconnection abandon a gesture without an event. Dragging near the chart edge scrolls it.
 *
 * Keyboard: the table and chart are one treegrid (`view="tasks"`) or grid (`view="resources"`)
 * with one tab stop. Arrow keys move between cells and rows (left and right are mirrored under
 * RTL); on a parent's title, Right expands then moves to the first child and Left collapses then
 * moves to the parent; Home/End go to the first/last cell, Ctrl+Home/End to the first/last row,
 * PageUp/PageDown by a page; Enter selects (`lr-task-select`); `*` expands the row's siblings;
 * `+`/`-` zoom; `T` scrolls to today. In the resource view Enter or F2 enters a timeline cell,
 * ArrowLeft/ArrowRight then move between its bars in time order, ArrowUp/ArrowDown to the nearest
 * bar in the adjacent lane, and Escape returns to the cell. With `editable`, Space picks a focused
 * bar up: ArrowLeft/ArrowRight move it by one snap unit, Shift with them change its end,
 * Shift+ArrowUp/ArrowDown change progress by 10%, ArrowUp/ArrowDown reassign it in the resource
 * view, Space or Enter drop it (requesting the change), and Escape, Tab or leaving the bar
 * cancel. A start-edge change is pointer-only; a move plus an end change reaches the same
 * placement. Ctrl or Meta with the mouse wheel zooms around the pointer; plain wheel scrolls.
 *
 * Rows are virtualized in `view="tasks"`: visible rows plus five on each side, and the focused
 * and dragged rows, are mounted.
 * Below a 40rem allocation the table shows only the title column; below 30rem it narrows and the
 * splitter is hidden; below 20rem the table is visually hidden (its row headers stay available to
 * assistive technology) and the toolbar is icon-only. Dates and numbers are formatted in the
 * effective locale and `timeZone`; week starts and non-working days follow the locale's week data.
 * A bar's `textColor` wins; otherwise a colored bar gets a readable foreground derived from its fill.
 * At most the first 10,000 tasks, 20,000 dependencies and 1,000 resources are used; a localized
 * notice reports omissions.
 *
 * @customElement lr-gantt
 * @slot start - Toolbar content before the built-in zoom and today buttons.
 * @slot end - Toolbar content after the built-in buttons.
 * @slot empty - Replaces the localized empty state when no task is admitted.
 * @event lr-task-select - A task was activated. Detail: `{ task }` (the caller's record).
 * @event lr-task-toggle - A parent row was expanded or collapsed. Detail: `{ task, expanded }`.
 * @event lr-task-move-request - Cancelable. A move (or, in the resource view, a reassignment) was requested. Detail: `{ task, start, end, previousStart, previousEnd, resourceId?, previousResourceId?, startDay?, endDay? }`.
 * @event lr-task-resize-request - Cancelable. A new start or end was requested. Detail: `{ task, edge, start, end, previousStart, previousEnd, startDay?, endDay? }`.
 * @event lr-task-progress-request - Cancelable. A new progress was requested. Detail: `{ task, progress, previousProgress }`.
 * @event lr-scale-change - The scale changed by zoom. Detail: `{ scale, previousScale }`.
 * @event lr-range-change - The visible time span settled after scrolling or zooming. Detail: `{ start, end }`.
 * @event lr-table-resize - The splitter resized the table. Detail: `{ inlineSize }`.
 * @csspart base - The wrapper around everything.
 * @csspart limit - Localized notice for cut `tasks`, and one for `resources` or `columns` in use.
 * @csspart header - The toolbar row with the start and end slots.
 * @csspart toolbar - The built-in buttons.
 * @csspart zoom-in-button - The zoom-in button.
 * @csspart zoom-out-button - The zoom-out button.
 * @csspart today-button - The button scrolling to today.
 * @csspart button-glyph - A toolbar button's icon.
 * @csspart body - The scrolling area holding the table and chart.
 * @csspart table - The table cells of a row (sticky at the inline start).
 * @csspart table-header - The column headers of the table.
 * @csspart column-header - One table column header.
 * @csspart splitter - The separator resizing the table.
 * @csspart row - One grid row (`row-selected` is added to the selected task's row).
 * @csspart cell - A table cell other than the title.
 * @csspart row-header - The title cell of a row.
 * @csspart toggle - The expand/collapse glyph of a parent row.
 * @csspart chart - The timeline cell of a row.
 * @csspart timescale - The two-tier time header.
 * @csspart timescale-major - The coarse tier of the time header.
 * @csspart timescale-minor - The fine tier of the time header.
 * @csspart tick - One timescale label.
 * @csspart rows - The layer holding every row, shading and connector.
 * @csspart lane - One lane of a resource row.
 * @csspart non-working - Shading of a non-working day.
 * @csspart bar - A task bar (`bar-summary`, `bar-critical`, `bar-pending` and `bar-selected` are added by state).
 * @csspart bar-label - The title inside or beside a bar.
 * @csspart progress - The completed share of a bar.
 * @csspart progress-handle - The handle dragging a bar's progress (editable). It follows the progress along the bar's lower edge, stopping short of the resize handles at either end.
 * @csspart resize-handle-start - The handle dragging a bar's earlier edge (editable).
 * @csspart resize-handle-end - The handle dragging a bar's later edge (editable).
 * @csspart milestone - A milestone diamond.
 * @csspart dependencies - The connector layer.
 * @csspart dependency - One connector (`dependency-conflict` is added when it is violated).
 * @csspart today-marker - The line at the current time.
 * @csspart empty - The empty state.
 * @cssprop [--lr-gantt-row-block-size=var(--lr-icon-button-size)] - Height of one row and lane.
 * @cssprop --lr-gantt-unit-inline-size - Width of one scale unit; defaults per scale (hour 3rem, day 2.5rem, week 5rem, month 6rem, quarter 8rem, year 10rem).
 * @cssprop [--lr-gantt-table-inline-size=var(--lr-size-20rem)] - Width of the task table.
 * @cssprop [--lr-gantt-body-max-block-size=var(--lr-size-36rem)] - Maximum height of the scrolling body.
 * @cssprop [--lr-gantt-gridline-color=var(--lr-color-border-subtle)] - Row and tick line color.
 * @cssprop [--lr-gantt-non-working-bg=var(--lr-color-surface-container-low)] - Non-working day shading.
 * @cssprop [--lr-gantt-row-hover-bg=var(--lr-color-surface-container-low)] - Hovered row fill.
 * @cssprop [--lr-gantt-row-selected-bg=var(--lr-color-brand-quiet)] - Selected row fill.
 * @cssprop [--lr-gantt-bar-bg=var(--lr-color-brand)] - Fill of bars without a `color`.
 * @cssprop [--lr-gantt-bar-color=var(--lr-color-on-brand)] - Text of bars without a `color` or `textColor`.
 * @cssprop [--lr-gantt-bar-radius=var(--lr-radius)] - Bar corner radius.
 * @cssprop --lr-gantt-bar-hover-tint - Tint over a hovered bar.
 * @cssprop [--lr-gantt-summary-bg=var(--lr-color-text)] - Fill of summary bars.
 * @cssprop [--lr-gantt-critical-bg=var(--lr-color-danger)] - Fill of critical bars.
 * @cssprop [--lr-gantt-progress-bg=var(--lr-color-text)] - Tint of the completed share.
 * @cssprop [--lr-gantt-milestone-bg=var(--lr-color-warning)] - Milestone fill.
 * @cssprop [--lr-gantt-dependency-color=var(--lr-color-text-quiet)] - Connector color.
 * @cssprop [--lr-gantt-dependency-conflict-color=var(--lr-color-danger)] - Violated connector color.
 * @cssprop [--lr-gantt-today-color=var(--lr-color-danger)] - Today line color.
 * @cssprop [--lr-gantt-splitter-hover-bg=var(--lr-color-brand-quiet)] - Hovered splitter fill.
 * @cssprop [--lr-gantt-button-hover-bg=var(--lr-color-brand-quiet)] - Hovered toolbar button fill.
 * @status experimental
 * @since 37.0.0
 */
export class LyraGantt extends LyraElement<LyraGanttEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    ganttBlocks: LYRA_DEFAULT_ganttBlocks,
    ganttCancelled: LYRA_DEFAULT_ganttCancelled,
    ganttCollapse: LYRA_DEFAULT_ganttCollapse,
    ganttColumnDuration: LYRA_DEFAULT_ganttColumnDuration,
    ganttColumnEnd: LYRA_DEFAULT_ganttColumnEnd,
    ganttColumnProgress: LYRA_DEFAULT_ganttColumnProgress,
    ganttColumnResource: LYRA_DEFAULT_ganttColumnResource,
    ganttColumnStart: LYRA_DEFAULT_ganttColumnStart,
    ganttColumnTask: LYRA_DEFAULT_ganttColumnTask,
    ganttDependencyConflict: LYRA_DEFAULT_ganttDependencyConflict,
    ganttDependsOn: LYRA_DEFAULT_ganttDependsOn,
    ganttExpand: LYRA_DEFAULT_ganttExpand,
    ganttFinishToFinish: LYRA_DEFAULT_ganttFinishToFinish,
    ganttFinishToStart: LYRA_DEFAULT_ganttFinishToStart,
    ganttInputLimit: LYRA_DEFAULT_ganttInputLimit,
    ganttLabel: LYRA_DEFAULT_ganttLabel,
    ganttMilestoneLabel: LYRA_DEFAULT_ganttMilestoneLabel,
    ganttMoved: LYRA_DEFAULT_ganttMoved,
    ganttPickedUp: LYRA_DEFAULT_ganttPickedUp,
    ganttProgress: LYRA_DEFAULT_ganttProgress,
    ganttProgressChanged: LYRA_DEFAULT_ganttProgressChanged,
    ganttReassigned: LYRA_DEFAULT_ganttReassigned,
    ganttResizeTable: LYRA_DEFAULT_ganttResizeTable,
    ganttResized: LYRA_DEFAULT_ganttResized,
    ganttStartToFinish: LYRA_DEFAULT_ganttStartToFinish,
    ganttStartToStart: LYRA_DEFAULT_ganttStartToStart,
    ganttSummaryLabel: LYRA_DEFAULT_ganttSummaryLabel,
    ganttTaskLabel: LYRA_DEFAULT_ganttTaskLabel,
    ganttToday: LYRA_DEFAULT_ganttToday,
    ganttUnassigned: LYRA_DEFAULT_ganttUnassigned,
    ganttUnscheduled: LYRA_DEFAULT_ganttUnscheduled,
    ganttZoomIn: LYRA_DEFAULT_ganttZoomIn,
    ganttZoomOut: LYRA_DEFAULT_ganttZoomOut,
    noData: LYRA_DEFAULT_noData,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['tasks', 'resources', 'columns']);
  /** Records are caller-owned; every emitted detail carries the original object. */
  protected static override readonly identityCollectionProperties = Object.freeze(['tasks', 'resources']);
  protected static readonly ownedCollectionLimits = Object.freeze({ resources: { entries: 1000 } });
  static override styles = [LyraElement.styles, srOnly, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    selectedId: 'selectedKey',
  };

  /** Tasks to show. Assign a new array to update: mutating an assigned array does not. */
  @property({ attribute: false }) tasks: readonly LyraGanttTask[] = [];
  private _dependencies: readonly LyraGanttDependency[] = snapshotGanttDependencies(undefined);
  /** Dependencies between tasks (at most 20,000 are used). Assign a new array to update.
   * @default [] */
  @property({ attribute: false })
  get dependencies(): readonly LyraGanttDependency[] { return this._dependencies; }
  set dependencies(value: readonly LyraGanttDependency[]) {
    if (value === this._dependencies) return;
    const previous = this._dependencies;
    const next = snapshotGanttDependencies(value);
    if (next === previous) return;
    this._dependencies = next;
    this.requestUpdate('dependencies', previous);
  }
  /** Resources of the resource view, in row order (at most 1,000). Assign a new array to update. */
  @property({ attribute: false }) resources: readonly LyraGanttResource[] = [];
  /** Table columns from a fixed field set (at most six, duplicates dropped); the title column is always first. */
  @property({ attribute: false }) columns: readonly LyraGanttColumn[] = DEFAULT_COLUMNS;
  /** `'tasks'` (default) shows the task tree; `'resources'` shows one row per resource. */
  @property({ reflect: true, converter: VIEW })
  view: LyraGanttView = 'tasks';
  /** Time-axis unit: `'hour'`, `'day'` (default), `'week'`, `'month'`, `'quarter'` or `'year'`. */
  @property({ reflect: true, converter: SCALE })
  scale: LyraGanttScale = 'day';
  /** First shown time (attribute `range-start`), ISO day or date-time; empty: one unit before the unit containing the earliest task. */
  @property({ attribute: 'range-start', converter: declaredDefaultConverter('') }) rangeStart = '';
  /** End of the shown time (attribute `range-end`); empty or not after the start: two units after the unit containing the latest task. */
  @property({ attribute: 'range-end', converter: declaredDefaultConverter('') }) rangeEnd = '';
  /** IANA time zone (attribute `time-zone`); empty (default) or unknown uses the runtime's zone. */
  @property({ attribute: 'time-zone', converter: declaredDefaultConverter('') }) timeZone = '';
  /** First day of week ticks and snapping: `'auto'` (default) follows the locale; `'sun'` through `'sat'` pin it. */
  @property({ attribute: 'first-day-of-week', converter: declaredDefaultConverter('auto') }) firstDayOfWeek: LyraCalendarFirstDayOfWeek = 'auto';
  /** Enable move, resize, progress and reassignment requests by pointer and keyboard. */
  @property({ type: Boolean, reflect: true }) editable = false;
  /** Key of the selected task (attribute `selected-key`); updated when a task is selected. */
  @property({ attribute: 'selected-key', converter: declaredDefaultConverter('') }) selectedKey = '';
  /** Key of the selected task (attribute `selected-id`). @deprecated Use `selected-key` (`selectedKey`). */
  @property({ attribute: 'selected-id', converter: declaredDefaultConverter('') }) selectedId = '';
  /** Width of the table (attribute `table-inline-size`), a CSS length; empty uses the token. The splitter writes it. */
  @property({ attribute: 'table-inline-size', converter: declaredDefaultConverter('') }) tableInlineSize = '';
  /** Show only the chart; titles stay available to assistive technology as row headers. */
  @property({ attribute: 'without-table', type: Boolean, reflect: true }) withoutTable = false;
  /** Hide the toolbar row and its slots. */
  @property({ attribute: 'without-header', type: Boolean, reflect: true }) withoutHeader = false;
  /** Hide dependency connectors and their descriptions. */
  @property({ attribute: 'without-dependencies', type: Boolean, reflect: true }) withoutDependencies = false;
  /** Hide the line at the current time. */
  @property({ attribute: 'without-today-marker', type: Boolean, reflect: true }) withoutTodayMarker = false;
  /** Do not shade the locale's non-working days. */
  @property({ attribute: 'without-non-working-days', type: Boolean, reflect: true }) withoutNonWorkingDays = false;
  /** Accessible name (attribute `aria-label`). A host `aria-label` wins; when absent, the localized default is used. */
  @property({ attribute: 'aria-label', converter: declaredDefaultConverter('') }) accessibleLabel = '';

  @state() private collapsedIds: ReadonlySet<string> = new Set();
  @state() private cursor: GanttCursor = { row: 0, col: 0 };
  /** The row under the cursor, to find it again after data changes. */
  private cursorKey?: string;
  @state() private preview?: GanttProposal;
  @state() private pending: ReadonlyMap<string, Placement> = new Map();
  @state() private chartScrollTop = 0;
  @state() private chartScrollLeft = 0;
  @state() private viewport = { block: 0, inline: 0, hostInline: 0, remPx: 16, unitPx: 0, rowPx: 0, tablePx: 0 };
  /** The current time, set on the client after the first render so server and client output match. */
  @state() private now?: number;

  private readonly announcements = new AnnouncementSinkController(this);
  private readonly foregrounds = new ReadableForegroundResolver(this);
  private readonly scrollFrame = new OwnedFrame(this);
  private readonly autoscrollFrame = new OwnedFrame(this);
  private readonly measureFrame = new OwnedFrame(this);
  private readonly rangeTimer = new OwnedTimeout(this);
  private readonly focusCheck = new OwnedTimeout(this);
  private readonly todayTimer = new OwnedTimeout(this);
  private readonly splitter = new SeparatorDragController(this, event => this.onSplitterMove(event), () => this.onSplitterEnd());
  private splitterStart?: { x: number; width: number; initialInlineSize: string };
  private gesture?: GanttGesture;
  private readonly dragClickKey = nextId('gantt-drag');
  private disarmDragClick?: () => void;
  /** The click that ends a drag selects nothing, here or in a listener above the chart. */
  private readonly dragClick = {
    capture: true,
    handleEvent: (event: Event): void => { consumeSuppressedClick(event, this.dragClickKey); },
  };
  private resizeObserver?: ResizeObserver;
  private readonly resizeTracker: GanttResizeTrackerState = { cachedRootFontSize: 0 };
  private wheelAccumulator = 0;
  private didInitialScroll = false;
  private scrollTaskToken = 0;
  private trackedFocus?: { readonly element: HTMLElement; readonly kind: 'grid' | 'splitter'; readonly barId?: string };
  private pendingFocusRepair?: { readonly element: HTMLElement; readonly kind: 'grid' | 'splitter'; readonly barId?: string };
  /** Scale-step anchor: the wall time kept at a viewport position across the next render. */
  private zoomAnchor?: { wall: number; offsetPx: number };
  /** The model whose parent defaults have already been applied. */
  private parentModel?: GanttModel;

  constructor() {
    super();
    new ThemeWatcher(this, () => { if (this.foregrounds.clear()) this.requestUpdate(); });
    repairControlFocusOnUpdate(this, () => [
      this.renderRoot.querySelector<HTMLElement>('[data-grid] [tabindex="0"]'),
      this.renderRoot.querySelector<HTMLElement>('[part~="today-button"]'),
    ], { siblings: false });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // The theme watcher reports changes around a chart that stays put. A move (in this document or
    // to another) can land in another theme, and colors rendered while detached have no foreground.
    this.foregrounds.clear();
    this.resizeTracker.cachedRootFontSize = 0;
    if (this.hasUpdated) {
      this.requestUpdate();
      // The body, row and unit sizes come from tokens that can differ here while the width stays the same.
      this.measureFrame.schedule(() => this.measure());
    }
    this.observeSize();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.remProbeElement = undefined;
    this.resizeTracker.observedInline = undefined;
    this.resizeTracker.observedBlock = undefined;
    this.endGesture();
    this.preview = undefined;
    this.scrollFrame.cancel();
    this.measureFrame.cancel();
    this.rangeTimer.cancel();
    this.focusCheck.cancel();
    this.todayTimer.cancel();
    this.disarmDragClick?.();
    this.disarmDragClick = undefined;
    this.splitterStart = undefined;
    this.wheelAccumulator = 0;
    this.zoomAnchor = undefined;
    this.trackedFocus = undefined;
    this.pendingFocusRepair = undefined;
    this.scrollTaskToken += 1;
    // A request nobody answered before the element left the document is not shown again.
    this.pending = new Map();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.resizeTracker.cachedRootFontSize = 0;
    this.announcements.adopted();
  }

  // ---- public methods ------------------------------------------------------------------------

  private prepareJump(): void {
    this.didInitialScroll = true;
    if (!this.viewport.unitPx && this.isConnected) this.measure();
  }

  private scrollToWall(wall: number, align: 'start' | 'center' = 'start'): void {
    if (!isValidWall(wall)) return;
    const chart = Math.max(0, this.viewport.inline - this.tablePx());
    const px = unitOffset(wall, this.range.origin, this.scale) * this.unitPx();
    this.scrollChartTo(px - (align === 'center' ? chart / 2 : 0), true);
  }

  /** Scrolls the chart so `value` is at the start (default) or center of the visible time. */
  scrollToDate(value: string | number | Date, options: { align?: 'start' | 'center' } = {}): void {
    if (isServer || !this.hasUpdated) return;
    const time = parseEventTime(value, this.offset);
    if (!time) return;
    this.scrollTaskToken += 1; // A task jump still waiting for its update does not override this one.
    this.prepareJump();
    const wall = time.kind === 'day' ? time.day * DAY_MS : wallOf(time.instant, this.offset);
    this.scrollToWall(wall, options.align ?? 'start');
  }

  /** Expands the task's ancestors and scrolls its row and bar into view. */
  scrollToTask(id: string): void {
    if (isServer || !this.hasUpdated) return;
    const targetId = String(id);
    const model = this.model;
    const node = model.nodes.get(targetId);
    if (!node) return;
    this.syncParents(model);
    const ancestors = ancestorsOf(model, node.id);
    if (ancestors.some(ancestor => this.collapsedIds.has(ancestor))) {
      const next = new Set(this.collapsedIds);
      ancestors.forEach(ancestor => next.delete(ancestor));
      this.collapsedIds = next;
    }
    const token = ++this.scrollTaskToken;
    void this.updateComplete.then(() => {
      if (!this.isConnected || token !== this.scrollTaskToken) return;
      const fresh = this.model.nodes.get(targetId);
      if (!fresh) return;
      const rows = this.displayRows();
      const index = this.view === 'tasks'
        ? this.taskRowIndexById.get(fresh.id) ?? -1
        : rows.findIndex(row => !('node' in row) && row.tasks.some(entry => entry.node.id === fresh.id));
      const body = this.body;
      if (!body || index < 0) return;
      this.prepareJump();
      const rowPx = this.rowPx();
      const top = this.rowOffset(index, fresh.id);
      // The sticky header covers the first two rows of the viewport.
      if (top < body.scrollTop || top + rowPx > body.scrollTop + this.viewport.block - 2 * rowPx) body.scrollTo({ top: Math.max(0, top - rowPx) });
      if (fresh.start !== undefined) this.scrollToWall(this.placementOf(fresh).start, 'center');
    });
  }

  /** Expands every parent row. */
  expandAll(): void {
    if (isServer || !this.hasUpdated) return;
    this.parentModel = this.model;
    this.collapsedIds = new Set();
  }

  /** Collapses every parent row. */
  collapseAll(): void {
    if (isServer || !this.hasUpdated) return;
    this.parentModel = this.model;
    this.collapsedIds = new Set([...this.parentModel.nodes.values()].filter(node => node.children.length).map(node => node.id));
    this.cursor = { row: 0, col: this.cursor.col };
    this.cursorKey = undefined;
  }

  // ---- derived model -------------------------------------------------------------------------

  private readonly offsetOf = createInputMemo(zoneOffsetReader);
  private get offset(): ZoneOffset { return this.offsetOf(this.timeZone); }

  private readonly modelOf = createInputMemo((tasks: readonly unknown[], zone: string): GanttModel =>
    normalizeTasks(Array.isArray(tasks) ? tasks : [], this.offsetOf(zone)));
  private get model(): GanttModel { return this.modelOf(this.tasks as readonly unknown[], this.timeZone); }

  private syncParents(model: GanttModel): void {
    if (model === this.parentModel) return;
    const collapsed = new Set<string>();
    for (const node of model.nodes.values()) {
      if (!node.children.length) continue;
      const known = this.parentModel?.nodes.get(node.id)?.children.length;
      if (known ? this.collapsedIds.has(node.id) : node.collapsed) collapsed.add(node.id);
    }
    this.parentModel = model;
    this.collapsedIds = collapsed;
  }

  private readonly edgesOf = createInputMemo(indexDependencies);
  private get edges(): { edges: GanttEdge[]; byTask: Map<string, GanttEdge[]> } {
    return this.edgesOf(this.model, this.dependencies as readonly unknown[]);
  }

  private readonly rowsOf = createInputMemo(indexTaskRows);
  private taskRowsEntry(): IndexedTaskRows {
    return this.rowsOf(this.model, this.collapsedIds);
  }
  private get taskRows(): GanttRow[] { return this.taskRowsEntry().rows; }
  private get taskRowIndexById(): ReadonlyMap<string, number> { return this.taskRowsEntry().indexById; }

  private readonly resourceNamesOf = createInputMemo(indexResourceNames);
  private get resourceNames(): ReadonlyMap<string, string> { return this.resourceNamesOf(this.resources as readonly unknown[]); }

  private resourceMemo?: { model: GanttModel; resources: readonly unknown[]; label: string; pending: ReadonlyMap<string, Placement>; preview?: GanttProposal; rows: GanttResourceRow[] };
  private get resourceRowList(): GanttResourceRow[] {
    const model = this.model;
    const resources = this.resources as readonly unknown[];
    const label = this.localize('ganttUnassigned');
    let memo = this.resourceMemo;
    if (memo?.model !== model || memo.resources !== resources || memo.label !== label || memo.pending !== this.pending || memo.preview !== this.preview) {
      // Pending and previewed placements repack their lanes, so a moved bar never overlaps another.
      const shifted = this.pending.size || this.preview ? placedModel(model, this.pending, this.preview) : model;
      memo = { model, resources, label, pending: this.pending, preview: this.preview, rows: resourceRows(shifted, Array.isArray(resources) ? resources : [], label) };
      this.resourceMemo = memo;
    }
    return memo.rows;
  }

  private displayRows(): readonly (GanttRow | GanttResourceRow)[] {
    return this.view === 'resources' ? this.resourceRowList : this.taskRows;
  }

  /** Shown placement: the live preview, else a pending request, else the record. */
  private placementOf(node: GanttNode): Placement {
    return displayPlacement(node, this.pending, this.preview);
  }

  private get firstDay(): number { return resolveFirstDayOfWeek(this.firstDayOfWeek, this.effectiveLocale); }

  private rangeMemo?: {
    model: GanttModel; rangeStart: string; rangeEnd: string; zone: string; now: number | undefined;
    range: GanttTimeline;
  };

  private get range(): GanttTimeline {
    const model = this.model;
    const unit = this.scale;
    const first = this.firstDay;
    const memo = this.rangeMemo;
    if (
      memo && memo.model === model && memo.range.scale === unit && memo.range.firstDay === first &&
      memo.rangeStart === this.rangeStart && memo.rangeEnd === this.rangeEnd &&
      memo.zone === this.timeZone && memo.now === this.now
    ) {
      return memo.range;
    }
    const range = ganttTimeline(model, unit, first, this.rangeStart, this.rangeEnd, this.now, this.offset);
    this.rangeMemo = { model, rangeStart: this.rangeStart, rangeEnd: this.rangeEnd, zone: this.timeZone, now: this.now, range };
    return range;
  }

  // ---- measurement ---------------------------------------------------------------------------

  private get body(): HTMLElement | null { return this.renderRoot.querySelector<HTMLElement>('[part="body"]'); }

  private remProbeElement?: Element;

  private readRootFontSize(): number {
    const view = this.ownerDocument.defaultView ?? globalThis;
    const size = parseFloat(view.getComputedStyle(this.ownerDocument.documentElement).fontSize) || 16;
    this.resizeTracker.cachedRootFontSize = size;
    return size;
  }

  private rootFontSize(): number {
    return this.resizeTracker.cachedRootFontSize || this.readRootFontSize();
  }

  private observeSize(): void {
    const view = this.ownerDocument.defaultView;
    if (isServer || this.resizeObserver || !view?.ResizeObserver) return;
    this.resizeObserver = new view.ResizeObserver((entries) => {
      if (processGanttResizeEntries(entries, this, this.remProbeElement, this.resizeTracker, this.viewport, () => this.readRootFontSize())) {
        this.measureFrame.schedule(() => this.measure());
      }
    });
    this.resizeObserver.observe(this);
    this.observeRem();
  }

  /** Root type-size changes move the container thresholds without resizing a fixed-size host. */
  private observeRem(): void {
    const probe = this.renderRoot?.querySelector('[data-probe="rem"]');
    if (probe && probe !== this.remProbeElement) {
      this.remProbeElement = probe;
      this.resizeObserver?.observe(probe);
    }
  }

  /** Reads the allocation and resolves the live unit, row and table sizes (resize, scale or token changes). */
  private measure(): void {
    if (!this.hasUpdated) return;
    const body = this.body;
    if (!body) return;
    const hostInline = this.resizeTracker.observedInline ?? readContentInlineSize(this);
    const probe = (name: string) => readUntransformedInlineSize(this.renderRoot.querySelector<HTMLElement>(`[data-probe="${name}"]`));
    const remPx = this.resizeTracker.cachedRootFontSize || (this.resizeTracker.cachedRootFontSize = probe('rem') || this.readRootFontSize());
    const next = { block: body.clientHeight, inline: body.clientWidth, hostInline, remPx, unitPx: probe('unit'), rowPx: probe('row'), tablePx: probe('table') };
    const current = this.viewport;
    if (Object.entries(next).some(([key, value]) => current[key as keyof typeof current] !== value)) this.viewport = next;
    if (next.inline && next.block) this.syncScroll(body);
    if (!this.didInitialScroll && next.inline > 0) this.initialScroll();
  }

  private get isTableHidden(): boolean {
    const { hostInline, remPx } = this.viewport;
    return this.withoutTable || (hostInline > 0 && hostInline < 20 * remPx);
  }

  private get isNarrowColumns(): boolean {
    const { hostInline, remPx } = this.viewport;
    return hostInline > 0 && hostInline < 40 * remPx;
  }

  private unitPx(): number { return this.viewport.unitPx || 40; }
  private rowPx(): number { return this.viewport.rowPx || 36; }
  private tablePx(): number { return this.isTableHidden ? 0 : this.viewport.tablePx; }

  /** Inline scroll offset from the inline start, positive in both directions. */
  private readInlineScroll(body: HTMLElement): number { return Math.abs(body.scrollLeft); }

  private scrollChartTo(px: number, smooth = false): void {
    const body = this.body;
    if (!body) return;
    const left = Math.max(0, px) * (this.effectiveDirection === 'rtl' ? -1 : 1);
    const hasMatchMedia = typeof this.ownerDocument.defaultView?.matchMedia === 'function';
    const behavior = hasMatchMedia ? motionScrollBehavior(this, smooth ? 'smooth' : 'instant') : 'instant';
    if (typeof body.scrollTo === 'function') body.scrollTo({ left, behavior });
    else body.scrollLeft = left;
  }

  private initialScroll(): void {
    this.didInitialScroll = true;
    const selected = this.selectedKey ? this.model.nodes.get(this.selectedKey) : undefined;
    if (selected?.start !== undefined) { this.scrollToTask(selected.id); return; }
    const { origin, end } = this.range;
    const now = this.now === undefined ? undefined : wallOf(this.now, this.offset);
    if (now !== undefined && now >= origin && now < end) this.scrollToWall(now, 'center');
  }

  private syncScroll(body: HTMLElement | null): void {
    this.chartScrollTop = body?.scrollTop ?? 0;
    this.chartScrollLeft = body ? this.readInlineScroll(body) : 0;
  }

  private onScroll(): void {
    this.scrollFrame.schedule(() => this.syncScroll(this.body));
    this.rangeTimer.schedule(RANGE_IDLE_MS, () => this.emitRange());
  }

  private emitRange(): void {
    const { from, to } = visibleSpan(this.range, this.viewport.inline - this.tablePx(), this.chartScrollLeft, this.unitPx());
    this.emit('lr-range-change', { start: this.instant(from), end: this.instant(to) });
  }

  // ---- lifecycle -----------------------------------------------------------------------------

  private classifyShadowFocus(element: Element | null): { readonly element: HTMLElement; readonly kind: 'grid' | 'splitter'; readonly barId?: string } | undefined {
    if (!isHtmlElement(element) || element.localName === 'button') return undefined;
    if (element.getAttribute('part') === 'splitter') return { element, kind: 'splitter' };
    const grid = this.renderRoot.querySelector('[data-grid]');
    if (grid?.contains(element)) return { element, kind: 'grid', barId: element.dataset['bar'] };
    return undefined;
  }

  private onBaseFocusIn(): void {
    const active = shadowFocusTarget(this);
    const tracked = this.classifyShadowFocus(active);
    if (tracked) this.trackedFocus = tracked;
    else this.trackedFocus = undefined;
  }

  private onBaseFocusOut(event: FocusEvent): void {
    const related = event.relatedTarget as Node | null;
    if (related && this.renderRoot.contains(related)) return;
    if (this.trackedFocus && this.trackedFocus.element.isConnected && isComposedFocusAvailable(this.trackedFocus.element)) {
      this.trackedFocus = undefined;
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.typeNames.clear();
    const readClock = (): void => { this.now = todayTime(this.scale); };
    if (this.now === undefined) this.seedFirstRenderState(readClock);
    else readClock();
    if (!isServer) {
      const active = shadowFocusTarget(this);
      const live = this.classifyShadowFocus(active);
      if (live) {
        this.trackedFocus = live;
        this.pendingFocusRepair = live;
      } else if (
        active === null &&
        this.trackedFocus &&
        (!this.trackedFocus.element.isConnected || !isComposedFocusAvailable(this.trackedFocus.element)) &&
        mayRestoreHostFocus(this)
      ) {
        this.pendingFocusRepair = this.trackedFocus;
        this.trackedFocus = undefined;
      }
    }
    if (changed.has('tasks') || changed.has('timeZone')) {
      const model = this.model;
      if (this.reRootedWarned !== model && model.reRooted && DEV_DIAGNOSTICS) {
        this.reRootedWarned = model;
        devWarnOnce('lr-gantt:depth', `lr-gantt: ${model.reRooted} task(s) nested deeper than 32 levels were attached at level 32.`);
      }
      this.syncParents(model);
      if (!model.nodes.size) this.syncScroll(null);
      const from = this.preview && displayPlacement(this.preview.node, this.pending);
      if (this.pending.size) this.pending = new Map();
      this.rebindProposal(from);
    }
    if (changed.has('view')) {
      this.cursor = { row: 0, col: 0 };
      this.cursorKey = undefined;
      if (this.preview || this.gesture) this.cancelPreview(false);
    }
    // A press that has not crossed the drag threshold has a gesture and no preview yet.
    if (changed.has('editable') && !this.editable && (this.preview || this.gesture)) this.cancelPreview(false);
    const clamped = this.clampedCursor();
    this.cursorKey &&= rowKey(this.displayRows()[clamped.row]);
    if (!sameGanttCursor(clamped, this.cursor)) this.cursor = clamped;
  }
  private reRootedWarned?: GanttModel;

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.observeRem();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.limitNotices().forEach((notice, index) => this.announcements.transition(`limit-${index}`, notice ? 'limited' : 'ready', notice, 'polite'));
    this.todayTimer.cancel();
    const delay = this.withoutTodayMarker || !this.viewport.inline || !this.body ? undefined : todayDelay(this.range, this.offset);
    if (delay !== undefined) this.todayTimer.schedule(delay, () => this.requestUpdate());
    const repair = this.pendingFocusRepair;
    this.pendingFocusRepair = undefined;
    if (repair && this.isConnected) {
      const active = shadowFocusTarget(this);
      const grid = this.renderRoot.querySelector<HTMLElement>('[data-grid]');
      const kept = repair.kind === 'splitter'
        ? active === repair.element && repair.element.isConnected && isComposedFocusAvailable(repair.element)
        : active !== null && isHtmlElement(active) && Boolean(grid?.contains(active)) && active.hasAttribute('tabindex') && isComposedFocusAvailable(active);
      if (!kept && mayRestoreHostFocus(this, repair.element)) {
        const grabbedBar = repair.barId && this.preview?.grabbed && this.preview.node.id === repair.barId
          ? this.barElement(repair.barId)
          : null;
        const fallbacks = repair.kind === 'splitter'
          ? [
            this.cursorElement(),
            this.renderRoot.querySelector<HTMLElement>('[part="today-button"]'),
            this.renderRoot.querySelector<HTMLElement>('[part="zoom-out-button"]'),
            this.renderRoot.querySelector<HTMLElement>('[part="zoom-in-button"]'),
          ]
          : [
            grabbedBar,
            this.cursorElement(),
            this.renderRoot.querySelector<HTMLElement>('[part="splitter"]'),
            this.renderRoot.querySelector<HTMLElement>('[part="today-button"]'),
            this.renderRoot.querySelector<HTMLElement>('[part="zoom-out-button"]'),
            this.renderRoot.querySelector<HTMLElement>('[part="zoom-in-button"]'),
          ];
        if (focusFirstAvailable(fallbacks)) {
          this.trackedFocus = this.classifyShadowFocus(shadowFocusTarget(this));
        }
      }
    }
    const tableLayoutChanged =
      (changed.has('tableInlineSize') && changed.get('tableInlineSize') !== undefined) ||
      (changed.has('withoutTable') && changed.get('withoutTable') !== undefined);
    if (tableLayoutChanged || (!this.viewport.unitPx && !this.resizeObserver)) {
      this.measureFrame.cancel();
      queueMicrotask(() => { if (this.isConnected) this.measure(); });
    } else if (!this.viewport.unitPx || changed.has('scale') || changed.has('view')) {
      this.measureFrame.schedule(() => this.measure());
    }
    const anchor = this.zoomAnchor;
    if (anchor && changed.has('scale')) {
      this.zoomAnchor = undefined;
      // The new unit width is read now: the measured state catches up after this update.
      const unit = readUntransformedInlineSize(this.renderRoot.querySelector<HTMLElement>('[data-probe="unit"]')) || this.unitPx();
      this.scrollChartTo(unitOffset(anchor.wall, this.range.origin, this.scale) * unit - anchor.offsetPx);
      this.rangeTimer.schedule(RANGE_IDLE_MS, () => this.emitRange());
    }
  }

  private limitNotices(): string[] {
    const [tasks, resources, columns] = ['tasks', 'resources', 'columns'].map(name => publicCollectionTruncation(this, name));
    // Only what the view uses.
    const shown = this.visibleColumns;
    const options = (columns && shown === this.effectiveColumns)
      || (resources && (this.view === 'resources' || shown.some(({ field }) => field === 'resource')));
    return [tasks ? this.localize('ganttInputLimit', undefined, {
      count: this.formatLocaleNumber(tasks.retained), total: this.formatLocaleNumber(tasks.source),
    }) : '', options ? this.localize('chartInputLimit') : ''];
  }

  // ---- formatting ----------------------------------------------------------------------------

  private readonly localizeKey: GanttLocalizeFn = (key: GanttMessageKey, values) => this.localize(key, undefined, values);

  private taskLabel(node: GanttNode, placement = this.placementOf(node)): string {
    return formatGanttTaskLabel(this.effectiveLocale, this.localizeKey, node, placement);
  }

  /** The dependency type names repeat for every edge end; they are looked up once per render. */
  private readonly typeNames = new Map<string, string>();
  private readonly localizeDependency: GanttLocalizeFn = (key, values) => {
    if (values) return this.localizeKey(key, values);
    let name = this.typeNames.get(key);
    if (name === undefined) this.typeNames.set(key, (name = this.localizeKey(key)));
    return name;
  };

  private dependencyText(id: string): string {
    return formatGanttDependencyText(
      this.effectiveLocale,
      this.localizeDependency,
      this.model,
      this.edges.byTask,
      id,
      this.withoutDependencies,
      node => this.placementOf(node),
    );
  }

  // ---- requests ------------------------------------------------------------------------------

  private instant(wall: number): Date {
    return new Date(wallToInstant(clampWall(wall, 0), this.offset));
  }

  private mergePending(node: GanttNode, patch: Partial<Placement>): void {
    const base = displayPlacement(node, this.pending);
    const pending = new Map(this.pending);
    pending.set(node.id, { ...base, ...patch });
    this.pending = pending;
  }

  private requestChange(proposal: GanttProposal): void {
    const node = rebindSubject([...this.model.nodes.values()], proposal.node);
    this.preview = undefined;
    // A listener may have ended editing since the last update.
    if (!this.editable) return;
    if (!node || node.start === undefined) {
      this.announcements.announcePolite(this.localize('ganttCancelled'));
      return;
    }
    const tasksBefore = this.tasks;
    const zoneBefore = this.timeZone;
    const built = buildGanttChangeProposal({
      kind: proposal.kind,
      edge: proposal.edge,
      node,
      next: proposal.placement,
      locale: this.effectiveLocale,
      localize: this.localizeKey,
      instant: wall => this.instant(wall),
      resourceNames: this.resourceNames,
    });
    const vetoed = () => this.announcements.announcePolite(this.localize('ganttCancelled'));
    const commit = () => {
      if (this.tasks === tasksBefore && this.timeZone === zoneBefore) this.mergePending(node, built.patch);
      this.announcements.announcePolite(built.message);
    };
    if (built.eventName === 'lr-task-progress-request') {
      requestProposal({ host: this, vetoed, commit, detail: built.detail, emit: (detail, init: { cancelable: true }) => this.emit('lr-task-progress-request', detail, init) });
    } else if (built.eventName === 'lr-task-resize-request') {
      requestProposal({ host: this, vetoed, commit, detail: built.detail, emit: (detail, init: { cancelable: true }) => this.emit('lr-task-resize-request', detail, init) });
    } else {
      requestProposal({ host: this, vetoed, commit, detail: built.detail, emit: (detail, init: { cancelable: true }) => this.emit('lr-task-move-request', detail, init) });
    }
  }

  private cancelPreview(announce: boolean): void {
    this.preview = undefined;
    this.endGesture();
    if (announce) this.announcements.announcePolite(this.localize('ganttCancelled'));
  }

  /** New data during a drag or pick-up: follow the task, or abandon the gesture when it is gone. */
  private rebindProposal(from?: Placement): void {
    const { preview } = this;
    const current = preview?.node ?? this.gesture?.node;
    if (!current) return;
    const fresh = rebindSubject([...this.model.nodes.values()], current);
    if (!fresh || fresh.start === undefined) { this.cancelPreview(true); return; }
    if (preview && from) {
      const placement = rebasePlacement(preview.placement, from, displayPlacement(fresh, this.pending), minimumSpan(this.scale, fresh.allDay));
      this.preview = { ...preview, node: fresh, placement };
    }
    if (this.gesture) this.gesture = { ...this.gesture, node: fresh };
  }

  // ---- keyboard ------------------------------------------------------------------------------

  private readonly columnsOf = createInputMemo(normalizeGanttColumns);
  private get effectiveColumns(): LyraGanttColumn[] { return this.columnsOf(this.columns); }

  private get visibleColumns(): readonly LyraGanttColumn[] {
    const columns = this.effectiveColumns;
    return this.view === 'resources' || this.isTableHidden || this.isNarrowColumns ? columns.slice(0, 1) : columns;
  }

  private columnCount(): number { return this.visibleColumns.length; }

  /** Grid columns reachable by keyboard: table columns (unless hidden), then the timeline. */
  private get lastCol(): number { return this.columnCount(); }
  private firstCol(): number { return this.isTableHidden ? this.lastCol : 0; }

  private focusCursor(cursor: GanttCursor): void {
    const keepFocus = captureFocusContinuity(this);
    this.moveCursor(cursor);
    this.scheduleAfterUpdate(() => {
      if (!keepFocus()) return;
      this.ensureRowVisible(cursor.row, cursor.bar);
      this.cursorElement()?.focus({ preventScroll: false });
    }, 'gantt-focus');
  }

  private cursorElement(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('[data-grid] [tabindex="0"]');
  }

  private barElement(id: string): HTMLElement | null {
    for (const element of this.renderRoot.querySelectorAll<HTMLElement>('[data-bar]')) {
      if (element.dataset['bar'] === id) return element;
    }
    return null;
  }

  private rowOffset(index: number, bar?: string): number {
    if (this.view === 'tasks') return index * this.rowPx();
    const rows = this.resourceRowList;
    const lane = bar === undefined ? 0 : rows[index]?.tasks.find(entry => entry.node.id === bar)?.lane ?? 0;
    return rows.slice(0, index).reduce((sum, row) => sum + row.lanes, lane) * this.rowPx();
  }

  private ensureRowVisible(index: number, bar?: string): void {
    const body = this.body;
    if (!body) return;
    const top = this.rowOffset(index, bar);
    const header = this.rowPx() * 2;
    if (top < body.scrollTop) body.scrollTo({ top });
    else if (top + this.rowPx() > body.scrollTop + body.clientHeight - header) body.scrollTo({ top: top + this.rowPx() * 3 - body.clientHeight });
  }

  private onGridKeyDown(event: KeyboardEvent): void {
    if (isHandledOrComposingKey(event)) return;
    const ctrlRowJump = event.ctrlKey && !event.altKey && !event.metaKey && (event.key === 'Home' || event.key === 'End');
    if (shouldIgnoreNavigationKey(event) && !ctrlRowJump) return;
    if (this.preview?.grabbed) { this.onGrabbedKeyDown(event); return; }
    const rows = this.displayRows();
    if (!rows.length) return;
    const cursor = this.clampedCursor();
    if (cursor.bar !== undefined) { this.onCellBarKeyDown(event, cursor); return; }
    const pageRows = Math.max(1, Math.floor((this.viewport.block || ESTIMATED_ROWS * this.rowPx()) / this.rowPx()) - 2);
    const action = resolveGanttGridKey({
      key: event.key,
      ctrlKey: event.ctrlKey,
      repeated: isRepeatedActivationKey(event),
      isRtl: this.effectiveDirection === 'rtl',
      view: this.view,
      editable: this.editable,
      isTableHidden: this.isTableHidden,
      row: cursor.row,
      col: cursor.col,
      firstCol: this.firstCol(),
      lastCol: this.lastCol,
      rowCount: rows.length,
      pageRows,
      taskRow: this.view === 'tasks' ? (rows[cursor.row] as GanttRow) : undefined,
      taskRowIndexById: this.taskRowIndexById,
    });
    if (action.type === 'ignore') return;
    if (action.type === 'enter-bar') {
      const entries = this.cellBars(cursor.row);
      if (entries.length) { event.preventDefault(); this.focusCursor({ row: cursor.row, col: cursor.col, bar: entries[0]!.node.id }); }
      return;
    }
    event.preventDefault();
    switch (action.type) {
      case 'move':
        if (action.row !== cursor.row || action.col !== cursor.col) this.focusCursor({ row: action.row, col: action.col });
        break;
      case 'toggle': this.toggle(action.node, action.expanded); break;
      case 'expand-siblings': {
        const siblings = action.parent === undefined ? this.model.roots : this.model.nodes.get(action.parent)!.children;
        const next = new Set(this.collapsedIds);
        siblings.forEach(id => next.delete(id));
        this.collapsedIds = next;
        break;
      }
      case 'zoom': this.zoom(action.direction, this.keyboardAnchor()); break;
      case 'today': this.scrollToDate(Date.now(), { align: 'center' }); break;
      case 'select': this.select(action.node); break;
      case 'pickup': this.pickUp(action.node); break;
      case 'noop-prevent': break;
    }
  }

  /** Bars of a resource row's timeline cell in time order. */
  private cellBars(row: number): { node: GanttNode; lane: number }[] {
    const entry = this.resourceRowList[row];
    return entry ? [...entry.tasks].sort((a, b) => this.placementOf(a.node).start - this.placementOf(b.node).start || a.node.order - b.node.order) : [];
  }

  private onCellBarKeyDown(event: KeyboardEvent, cursor: GanttCursor): void {
    const bars = this.cellBars(cursor.row);
    const index = bars.findIndex(entry => entry.node.id === cursor.bar);
    const current = bars[index]!;
    if (event.key === 'Escape') { event.preventDefault(); this.focusCursor({ row: cursor.row, col: cursor.col }); return; }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!isRepeatedActivationKey(event)) this.select(current.node);
      return;
    }
    if (event.key === ' ') {
      event.preventDefault();
      if (this.editable && !isRepeatedActivationKey(event)) this.pickUp(current.node);
      return;
    }
    const target = resolveGanttCellBarMove(bars, index, event.key, this.effectiveDirection === 'rtl', node => this.placementOf(node));
    if (!target) return;
    event.preventDefault();
    if (target !== current) this.focusCursor({ ...cursor, bar: target.node.id });
  }

  private keyboardAnchor(): number | undefined {
    const row = this.displayRows()[this.cursor.row];
    const node = row && 'node' in row ? row.node : undefined;
    return node?.start !== undefined ? this.placementOf(node).start : undefined;
  }

  private pickUp(node: GanttNode): void {
    if (node.start === undefined) return;
    this.preview = { kind: 'move', node, placement: this.placementOf(node), grabbed: true };
    this.announcements.announcePolite(this.localize('ganttPickedUp', undefined, { title: node.title }));
  }

  private onGrabbedKeyDown(event: KeyboardEvent): void {
    const preview = this.preview!;
    const node = preview.node;
    const { placement } = preview;
    const base = displayPlacement(node, this.pending);
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      this.cancelPreview(true);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (isRepeatedActivationKey(event)) return;
      const movedOrReassigned = placement.start !== base.start || placement.resourceId !== base.resourceId;
      const resizedEnd = !movedOrReassigned && placement.end !== base.end;
      const spatialKind: 'move' | 'resize' | undefined = movedOrReassigned ? 'move' : resizedEnd ? 'resize' : undefined;
      const progressChanged = placement.progress !== base.progress;
      if (!spatialKind && !progressChanged) { this.cancelPreview(false); return; }
      if (spatialKind) this.requestChange({ ...preview, kind: spatialKind, edge: 'end' });
      // A listener of the first request may have removed the chart.
      if (progressChanged && this.isConnected) this.requestChange({ ...preview, kind: 'progress' });
      return;
    }
    const stepResult = stepGanttGrabbedPlacement({
      key: event.key,
      shiftKey: event.shiftKey,
      isRtl: this.effectiveDirection === 'rtl',
      scale: this.scale,
      firstDay: this.firstDay,
      view: this.view,
      node,
      placement,
      resourceRows: this.resourceRowList,
    });
    if (!stepResult.handled) return;
    event.preventDefault();
    const { placement: next, reassignedRow } = stepResult;
    if (next === placement) return;
    this.preview = { ...preview, placement: next };
    if (reassignedRow !== undefined) {
      const targetRowIndex = reassignedRow;
      const keepFocus = captureFocusContinuity(this);
      this.moveCursor({ row: targetRowIndex, col: this.lastCol, bar: node.id });
      this.scheduleAfterUpdate(() => {
        const target = this.barElement(node.id);
        if (!target) return;
        this.ensureRowVisible(targetRowIndex, node.id);
        if (shadowFocusTarget(this) !== target && keepFocus()) target.focus({ preventScroll: false });
      }, 'gantt-focus');
    }
    const message = stepResult.announce === 'task'
      ? this.taskLabel(node, next)
      : stepResult.announce === 'progress'
        ? this.localize('ganttProgress', undefined, { percent: progressPercent(this.effectiveLocale, next.progress) })
        : stepResult.resourceName!;
    this.announcements.announcePolite(message);
  }

  private onGridFocusOut(): void {
    if (!this.preview?.grabbed) return;
    this.focusCheck.schedule(0, () => {
      if (!this.preview?.grabbed) return;
      const active = shadowFocusTarget(this);
      if (!isHtmlElement(active) || active.dataset['bar'] !== this.preview.node.id) this.cancelPreview(true);
    });
  }

  /** Focus landing on a cell or bar moves the grid's tab stop there. */
  private onGridFocusIn(event: FocusEvent): void {
    const target = event.composedPath()[0];
    if (!isHtmlElement(target)) return;
    const row = Number(target.closest<HTMLElement>('[data-row]')?.dataset['row']);
    const col = Number(target.dataset['col'] ?? (target.dataset['bar'] !== undefined ? this.lastCol : NaN));
    if (!Number.isInteger(row) || !Number.isInteger(col)) return;
    const bar = this.view === 'resources' ? target.dataset['bar'] : undefined;
    const cursor = { row, col, bar };
    this.moveCursor(sameGanttCursor(cursor, this.cursor) ? this.cursor : cursor);
  }

  private moveCursor(cursor: GanttCursor): void {
    this.cursor = cursor;
    this.cursorKey = rowKey(this.displayRows()[cursor.row]);
  }

  private clampedCursor(): GanttCursor {
    const row = rowIndex(this.displayRows(), this.cursor.row, this.cursorKey);
    const col = Math.min(Math.max(this.firstCol(), this.cursor.col), this.lastCol);
    const bar = this.cursor.bar !== undefined && this.view === 'resources' && this.cellBars(row).some(entry => entry.node.id === this.cursor.bar) ? this.cursor.bar : undefined;
    return { row, col, bar };
  }

  private toggle(node: GanttNode, expanded: boolean): void {
    const next = new Set(this.collapsedIds);
    if (expanded) next.delete(node.id); else next.add(node.id);
    this.collapsedIds = next;
    this.emit('lr-task-toggle', { task: node.source, expanded });
  }

  private select(node: GanttNode): void {
    this.selectedKey = node.id;
    this.emit('lr-task-select', { task: node.source });
  }

  // ---- zoom ----------------------------------------------------------------------------------

  /** Steps the scale finer (-1) or coarser (+1), keeping `anchor` (a wall time) in place. */
  private zoom(direction: -1 | 1, anchor?: number, anchorPx?: number): void {
    const index = TIME_SCALE_UNITS.indexOf(this.scale);
    const next = TIME_SCALE_UNITS[index + direction];
    if (!next) return;
    const body = this.body;
    const chart = Math.max(0, this.viewport.inline - this.tablePx());
    const { origin } = this.range;
    const scroll = body ? this.readInlineScroll(body) : 0;
    const offsetPx = anchorPx ?? (anchor === undefined ? chart / 2 : unitOffset(anchor, origin, this.scale) * this.unitPx() - scroll);
    const wall = anchor ?? origin + ((scroll + offsetPx) / this.unitPx()) * unitMs(this.scale);
    this.zoomAnchor = { wall, offsetPx: Math.min(Math.max(offsetPx, 0), chart || offsetPx) };
    const previousScale = this.scale;
    this.scale = next;
    this.emit('lr-scale-change', { scale: next, previousScale });
  }

  private onWheel(event: WheelEvent): void {
    if (!(event.ctrlKey || event.metaKey)) return;
    const delta = wheelZoomDelta(event, this.viewport.block);
    if (!delta) return;
    event.preventDefault();
    this.wheelAccumulator += delta;
    if (Math.abs(this.wheelAccumulator) < WHEEL_NOTCH_PX) return;
    const direction = this.wheelAccumulator > 0 ? 1 : -1;
    this.wheelAccumulator = 0;
    const body = this.body!;
    const rect = body.getBoundingClientRect();
    const { x: scaleX } = visualScaleOf(body);
    const rtl = this.effectiveDirection === 'rtl';
    const px = (rtl ? rect.right - event.clientX : event.clientX - rect.left) / scaleX - this.tablePx();
    const wall = this.range.origin + ((this.readInlineScroll(body) + px) / this.unitPx()) * unitMs(this.scale);
    this.zoom(direction, wall, px);
  }

  // ---- pointer -------------------------------------------------------------------------------

  private onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.gesture || this.preview?.grabbed) return;
    const path = event.composedPath();
    let element: HTMLElement | undefined;
    let handle: GanttGesture['handle'] = 'move';
    for (const node of path) {
      if (node === event.currentTarget) break;
      if (!isHtmlElement(node)) continue;
      if (node.dataset['handle'] && handle === 'move') handle = node.dataset['handle'] as GanttGesture['handle'];
      if (node.dataset['bar'] !== undefined) { element = node; break; }
    }
    if (!element || !this.editable || event.pointerType === 'touch') return;
    const task = this.model.nodes.get(element.dataset['bar']!);
    if (!task || task.start === undefined) return;
    const grid = event.currentTarget as HTMLElement;
    if ((task.children.length || task.milestone) && handle !== 'move') handle = 'move';
    const body = this.body!;
    const { x: scaleX } = visualScaleOf(body);
    this.gesture = {
      pointerId: event.pointerId, node: task, handle, element: grid,
      x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY,
      scrollLeft: this.readInlineScroll(body), unitPx: this.unitPx(),
      barPx: readUntransformedInlineSize(element) || element.getBoundingClientRect().width / scaleX, moved: false,
    };
    // Capture waits for the drag threshold: a captured press sends its click to the grid, never to the bar.
  }

  /** A press that leaves before the threshold keeps its drag, so its release is never missed. */
  private onPointerLeave(event: PointerEvent): void {
    if (this.gesture?.pointerId === event.pointerId) capturePointer(this.gesture.element, event.pointerId);
  }

  private onLostCapture(event: PointerEvent): void {
    if (this.gesture?.pointerId === event.pointerId) this.cancelPreview(false);
  }

  private onPointerMove(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    gesture.lastX = event.clientX;
    gesture.lastY = event.clientY;
    if (!gesture.moved && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < DRAG_THRESHOLD) return;
    if (!gesture.moved) {
      gesture.moved = true;
      capturePointer(gesture.element, gesture.pointerId);
    }
    this.updateDrag();
    this.autoscroll();
  }

  /** Recomputes the preview from the gesture's last pointer position and the current scroll. */
  private updateDrag(): void {
    const gesture = this.gesture!;
    const body = this.body!;
    const node = gesture.node;
    const rtl = this.effectiveDirection === 'rtl';
    const { x: scaleX } = visualScaleOf(body);
    const dx = ((gesture.lastX - gesture.x) / scaleX) * (rtl ? -1 : 1) + this.readInlineScroll(body) - gesture.scrollLeft;
    const { kind, edge, placement } = computeGanttDragPlacement({
      handle: gesture.handle,
      dx,
      unitPx: gesture.unitPx,
      barPx: gesture.barPx,
      scale: this.scale,
      firstDay: this.firstDay,
      view: this.view,
      node,
      base: displayPlacement(node, this.pending),
      targetResourceId: this.view === 'resources' && gesture.handle === 'move' ? this.resourceAt(gesture.lastY) : undefined,
    });
    const current = this.preview?.placement;
    if (!current || current.start !== placement.start || current.end !== placement.end || current.progress !== placement.progress || current.resourceId !== placement.resourceId) {
      this.preview = { kind, edge, node, placement };
    }
  }

  /** The resource id of the row under a client y; unassigned rows keep the current assignment. */
  private resourceAt(clientY: number): string | undefined {
    const rowsElement = this.renderRoot.querySelector<HTMLElement>('[part="rows"]')!;
    const { y: scaleY } = visualScaleOf(rowsElement);
    return resourceIdAtOffset(this.resourceRowList, (clientY - rowsElement.getBoundingClientRect().top) / scaleY, this.rowPx());
  }

  /** Scrolls while a drag is within 2rem of the body's edge, proportionally to the depth. */
  private autoscroll(): void {
    const gesture = this.gesture!;
    const body = this.body!;
    const rect = body.getBoundingClientRect();
    const { x: scaleX, y: scaleY } = visualScaleOf(body);
    const edge = 2 * this.rootFontSize();
    const localX = (gesture.lastX - rect.left) / scaleX;
    const localY = (gesture.lastY - rect.top) / scaleY;
    const start = this.effectiveDirection === 'rtl' ? 0 : this.tablePx();
    const end = body.clientWidth - (this.effectiveDirection === 'rtl' ? this.tablePx() : 0);
    const dx = localX < start + edge ? -(start + edge - localX) : localX > end - edge ? localX - (end - edge) : 0;
    const dy = localY < edge ? -(edge - localY) : localY > body.clientHeight - edge ? localY - (body.clientHeight - edge) : 0;
    if (!dx && !dy) return;
    this.autoscrollFrame.schedule(() => {
      if (this.gesture !== gesture) return;
      const beforeLeft = body.scrollLeft;
      const beforeTop = body.scrollTop;
      body.scrollBy({ left: Math.round(Math.min(Math.max(dx, -edge), edge) / 2), top: Math.round(Math.min(Math.max(dy, -edge), edge) / 2) });
      if (body.scrollLeft === beforeLeft && body.scrollTop === beforeTop) return;
      this.updateDrag();
      this.autoscroll();
    });
  }

  private onPointerUp(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    this.endGesture();
    const preview = this.preview;
    if (!gesture.moved || !preview) { this.preview = undefined; return; }
    const view = this.ownerDocument.defaultView;
    if (view) this.disarmDragClick = armClickSuppression(view, this.dragClickKey);
    const node = gesture.node;
    const base = displayPlacement(node, this.pending);
    const { placement } = preview;
    if (placement.start === base.start && placement.end === base.end && placement.progress === base.progress && placement.resourceId === base.resourceId) {
      this.preview = undefined;
      return;
    }
    this.requestChange(preview);
  }

  private onPointerCancel(event: PointerEvent): void {
    if (this.gesture?.pointerId === event.pointerId) this.cancelPreview(false);
  }

  private endGesture(): void {
    const gesture = this.gesture;
    this.gesture = undefined;
    this.autoscrollFrame.cancel();
    if (!gesture) return;
    releasePointer(gesture.element, gesture.pointerId);
  }

  private onHostKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.gesture && !shouldIgnoreNavigationKey(event)) {
      event.preventDefault();
      this.cancelPreview(true);
    }
  }

  private onBarClick(node: GanttNode): void {
    if (this.preview?.grabbed) return;
    this.select(node);
  }

  // ---- splitter ------------------------------------------------------------------------------

  private onSplitterDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    if (this.splitter.start(event, event.currentTarget as HTMLElement)) {
      event.preventDefault();
      this.splitterStart = { x: event.clientX, width: this.viewport.tablePx, initialInlineSize: this.tableInlineSize };
    }
  }

  private onSplitterMove(event: PointerEvent): void {
    const start = this.splitterStart;
    if (!start) return;
    const { x: scaleX } = visualScaleOf(this.body ?? this);
    const delta = ((event.clientX - start.x) / scaleX) * (this.effectiveDirection === 'rtl' ? -1 : 1);
    this.setTableWidth(start.width + delta, false);
  }

  private onSplitterEnd(): void {
    const start = this.splitterStart;
    if (!start) return;
    this.splitterStart = undefined;
    if (this.tableInlineSize !== start.initialInlineSize) {
      this.emit('lr-table-resize', { inlineSize: this.tableInlineSize });
    }
  }

  private tableBounds(): { readonly min: number; readonly max: number } {
    return computeGanttTableBounds(this.rootFontSize(), this.viewport.inline || this.clientWidth);
  }

  private setTableWidth(px: number, announce: boolean): void {
    const { min, max } = this.tableBounds();
    const next = `${Math.round(Math.min(max, Math.max(min, px)))}px`;
    if (next === this.tableInlineSize) return;
    this.tableInlineSize = next;
    if (announce) this.emit('lr-table-resize', { inlineSize: this.tableInlineSize });
  }

  private onSplitterKeyDown(event: KeyboardEvent): void {
    const rem = this.rootFontSize();
    const direction = separatorArrowDirection(event, 'inline', this.effectiveDirection === 'rtl');
    const next = resolveGanttSplitterKey(event.key, direction, shouldIgnoreNavigationKey(event), this.viewport.tablePx, rem, this.tableBounds());
    if (next === undefined) return;
    event.preventDefault();
    this.setTableWidth(next, true);
  }

  // ---- render --------------------------------------------------------------------------------

  private barStyle(node: GanttNode): Record<string, string | undefined> {
    return resolveGanttBarStyle(node, isServer, background => this.foregrounds.resolve(background));
  }

  private renderHeader(): TemplateResult | typeof nothing {
    return renderGanttHeader({
      withoutHeader: this.withoutHeader,
      scale: this.scale,
      localize: this.localizeKey,
      onZoom: direction => this.zoom(direction),
      onToday: () => this.scrollToDate(Date.now(), { align: 'center' }),
    });
  }

  private renderBar(node: GanttNode, focusable: boolean, lane = 0): TemplateResult | typeof nothing {
    return renderGanttBar({
      scale: this.scale,
      range: this.range,
      editable: this.editable,
      selectedId: this.selectedKey,
      withoutDependencies: this.withoutDependencies,
      pending: this.pending,
      previewNodeId: this.preview?.node.id,
      byTask: this.edges.byTask,
      placementOf: target => this.placementOf(target),
      barStyle: target => this.barStyle(target),
      taskLabel: (target, placement) => this.taskLabel(target, placement),
      dependencyText: id => this.dependencyText(id),
      onBarClick: target => this.onBarClick(target),
    }, node, focusable, lane);
  }

  private cellText(node: GanttNode, field: LyraGanttColumnField): string {
    return formatGanttCellText(this.effectiveLocale, this.localizeKey, node, field, this.placementOf(node), this.resourceNames);
  }

  private renderTaskRow(row: GanttRow, index: number, cursor: GanttCursor, columns: readonly LyraGanttColumn[]): TemplateResult {
    return renderGanttTaskRow({
      row,
      index,
      cursor,
      columns,
      selectedId: this.selectedKey,
      tableHidden: this.isTableHidden,
      lastCol: this.lastCol,
      localize: this.localizeKey,
      cellText: (node, field) => this.cellText(node, field),
      renderBar: (node, focusable, lane) => this.renderBar(node, focusable, lane),
      onToggle: (node, expanded) => this.toggle(node, expanded),
      onFocusCursor: next => this.focusCursor(next),
    });
  }

  private renderResourceRow(row: GanttResourceRow, index: number, cursor: GanttCursor, top: number, span: { from: number; to: number }): TemplateResult {
    return renderGanttResourceRow({
      row,
      index,
      cursor,
      top,
      span,
      activeBarId: this.gesture?.node.id ?? this.preview?.node.id,
      tableHidden: this.isTableHidden,
      lastCol: this.lastCol,
      placementOf: node => this.placementOf(node),
      renderBar: (node, focusable, lane) => this.renderBar(node, focusable, lane),
      onFocusCursor: next => this.focusCursor(next),
    });
  }

  override render(): TemplateResult {
    const label = hostAriaLabel(this) ?? this.localize('ganttLabel');
    const model = this.model;
    const tasksView = this.view === 'tasks';
    const rows = this.displayRows();
    const empty = model.nodes.size === 0 || rows.length === 0;
    const cursor = this.clampedCursor();
    const timeline = this.range;
    const columns = this.visibleColumns;
    const span = renderedSpan(timeline, this.viewport.inline - this.tablePx(), this.chartScrollLeft, this.unitPx());
    const rowPx = this.rowPx();
    const viewportRows = this.viewport.block ? this.viewport.block / rowPx : ESTIMATED_ROWS;
    const window = tasksView
      ? rowWindow({ scrollTop: this.chartScrollTop / rowPx, viewport: Math.max(0, viewportRows - 2), rowSize: 1, count: rows.length, overscan: OVERSCAN, pinned: cursor.row })
      : { start: 0, endExclusive: rows.length };
    const draggedId = this.gesture?.node.id ?? this.preview?.node.id;
    const { mounted, tops, totalRows } = computeGanttRowMetrics(
      tasksView,
      rows,
      window,
      cursor.row,
      draggedId !== undefined ? this.taskRowIndexById.get(draggedId) : undefined,
    );
    const now = this.now !== undefined && !this.withoutTodayMarker ? wallOf(this.now, this.offset) : undefined;
    const safeTableLength = sanitizeCssLength(this.tableInlineSize, 'height');
    const tableWidth = safeTableLength ? sanitizeCssDeclarationValue('inline-size', safeTableLength) : undefined;
    const bounds = this.viewport.inline ? this.tableBounds() : { min: 0, max: 0 };
    return html`<div part="base" @click=${this.dragClick} @keydown=${this.onHostKeyDown} @focusin=${this.onBaseFocusIn} @focusout=${this.onBaseFocusOut}>
      <span class="probe" data-probe="rem" aria-hidden="true"></span>
      ${this.limitNotices().map(notice => notice && html`<p part="limit">${notice}</p>`)}
      ${this.renderHeader()}
      ${empty ? html`<div part="empty"><slot name="empty">${this.localize('noData')}</slot></div>` : renderGanttFrame({
        label,
        tasksView,
        scale: this.scale,
        locale: this.effectiveLocale,
        timeline,
        span,
        columns,
        columnCount: this.columnCount(),
        rows,
        mounted,
        tops,
        totalRows,
        window,
        taskRowsEntry: this.taskRowsEntry(),
        byTask: this.edges.byTask,
        pending: this.pending,
        preview: this.preview,
        cursor,
        now,
        tableWidth,
        withoutTable: this.withoutTable,
        withoutDependencies: this.withoutDependencies,
        withoutNonWorkingDays: this.withoutNonWorkingDays,
        tablePx: this.viewport.tablePx,
        tableMin: bounds.min,
        tableMax: bounds.max,
        localize: this.localizeKey,
        renderTaskRow: (row, at, c, cols) => this.renderTaskRow(row, at, c, cols),
        renderResourceRow: (row, at, c, top, sp) => this.renderResourceRow(row, at, c, top, sp),
        onScroll: () => this.onScroll(),
        onWheel: event => this.onWheel(event),
        onGridKeyDown: event => this.onGridKeyDown(event),
        onGridFocusIn: event => this.onGridFocusIn(event),
        onGridFocusOut: () => this.onGridFocusOut(),
        onPointerDown: event => this.onPointerDown(event),
        onPointerMove: event => this.onPointerMove(event),
        onPointerUp: event => this.onPointerUp(event),
        onPointerLeave: event => this.onPointerLeave(event),
        onPointerCancel: event => this.onPointerCancel(event),
        onLostCapture: event => this.onLostCapture(event),
        onSplitterDown: event => this.onSplitterDown(event),
        onSplitterKeyDown: event => this.onSplitterKeyDown(event),
      })}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-gantt': LyraGantt;
  }
}
