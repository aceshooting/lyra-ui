import { html, isServer, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { captureFocusContinuity, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { hostAriaLabel, nextId, srOnly } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { bdi } from '../../../internal/bidi.js';
import { dateTimeFormat, localeWeekend, resolveFirstDayOfWeek } from '../../../internal/calendar-core.js';
import { DAY_MS, dayOfWeek, dayToIso, parseEventTime, wallOf, wallToInstant, zoneOffsetReader, type ZoneOffset } from '../../../internal/calendar-event-time.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { focusFirstAvailable, isComposedFocusAvailable } from '../../../internal/focus-navigation.js';
import { calendarIcon, chevronIcon, minusIcon, plusIcon } from '../../../internal/icons.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { isHandledOrComposingKey, isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import { armClickSuppression, capturePointer, consumeSuppressedClick, releasePointer } from '../../../internal/pointer-capture.js';
import { ReadableForegroundResolver } from '../../../internal/readable-foreground.js';
import { rowWindow } from '../../../internal/row-window.js';
import { sanitizeCssColor, sanitizeCssDeclarationValue, sanitizeCssLength } from '../../../internal/safe-css.js';
import { separatorArrowDirection, SeparatorDragController } from '../../../internal/separator-drag.js';
import { styleMap } from '../../../internal/style-map.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { rebindSubject, requestProposal } from '../../../internal/time-proposal.js';
import { readOwnString } from '../../../internal/time-records.js';
import { TIME_SCALE_UNITS, addWall, floorWall, scaleTiers, unitMs, wallTicks, type TimeScaleUnit } from '../../../internal/time-scale.js';
import { wheelZoomDelta, WHEEL_NOTCH_PX } from '../../../internal/wheel-zoom.js';
import type { LyraCalendarFirstDayOfWeek } from '../calendar/calendar.class.js';
import { dependencySides, minimumSpan, routeDependency, snapWall, stepWall, unitOffset } from './gantt-layout.js';
import {
  ancestorsOf,
  dependencyConflict,
  flattenRows,
  normalizeDependencies,
  normalizeTasks,
  resourceRows,
  type GanttDependency,
  type GanttEdge,
  type GanttModel,
  type GanttNode,
  type GanttResource,
  type GanttResourceRow,
  type GanttRow,
  type GanttTask,
} from './gantt-model.js';
import { styles } from './gantt.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_ganttBlocks, LYRA_DEFAULT_ganttCancelled, LYRA_DEFAULT_ganttCollapse, LYRA_DEFAULT_ganttColumnDuration, LYRA_DEFAULT_ganttColumnEnd, LYRA_DEFAULT_ganttColumnProgress, LYRA_DEFAULT_ganttColumnResource, LYRA_DEFAULT_ganttColumnStart, LYRA_DEFAULT_ganttColumnTask, LYRA_DEFAULT_ganttDependencyConflict, LYRA_DEFAULT_ganttDependsOn, LYRA_DEFAULT_ganttExpand, LYRA_DEFAULT_ganttFinishToFinish, LYRA_DEFAULT_ganttFinishToStart, LYRA_DEFAULT_ganttInputLimit, LYRA_DEFAULT_ganttLabel, LYRA_DEFAULT_ganttMilestoneLabel, LYRA_DEFAULT_ganttMoved, LYRA_DEFAULT_ganttPickedUp, LYRA_DEFAULT_ganttProgress, LYRA_DEFAULT_ganttProgressChanged, LYRA_DEFAULT_ganttReassigned, LYRA_DEFAULT_ganttResizeTable, LYRA_DEFAULT_ganttResized, LYRA_DEFAULT_ganttStartToFinish, LYRA_DEFAULT_ganttStartToStart, LYRA_DEFAULT_ganttSummaryLabel, LYRA_DEFAULT_ganttTaskLabel, LYRA_DEFAULT_ganttToday, LYRA_DEFAULT_ganttUnassigned, LYRA_DEFAULT_ganttUnscheduled, LYRA_DEFAULT_ganttZoomIn, LYRA_DEFAULT_ganttZoomOut } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { GanttDependency, GanttDependencyType, GanttResource, GanttTask } from './gantt-model.js';

/** `'tasks'`: the task tree; `'resources'`: one row per resource with its tasks packed into lanes. */
export type GanttView = 'tasks' | 'resources';
/** Time-axis zoom level: the unit of the minor timescale ticks. */
export type GanttScale = 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';
/** Built-in table column fields. */
export type GanttColumnField = 'title' | 'start' | 'end' | 'duration' | 'progress' | 'resource';
export interface GanttColumn {
  readonly field: GanttColumnField;
  /** Header text; defaults to the localized field name. */
  readonly label?: string;
  /** CSS length of the column; defaults to an even share. */
  readonly width?: string;
}

/** Proposal carried by `lr-task-move`. */
export interface GanttMoveDetail {
  readonly task: GanttTask;
  readonly start: Date;
  readonly end: Date;
  readonly previousStart: Date;
  readonly previousEnd: Date;
  /** Present when the move reassigned the task (resource view). */
  readonly resourceId?: string;
  readonly previousResourceId?: string;
  /** Day tasks only: the first ISO day. */
  readonly startDay?: string;
  /** Day tasks only: the exclusive ISO end day. */
  readonly endDay?: string;
}

/** Proposal carried by `lr-task-resize`. */
export interface GanttResizeDetail {
  readonly task: GanttTask;
  readonly edge: 'start' | 'end';
  readonly start: Date;
  readonly end: Date;
  readonly previousStart: Date;
  readonly previousEnd: Date;
  readonly startDay?: string;
  readonly endDay?: string;
}

export interface LyraGanttEventMap {
  'lr-task-select': CustomEvent<{ task: GanttTask }>;
  'lr-task-toggle': CustomEvent<{ task: GanttTask; expanded: boolean }>;
  'lr-task-move': CustomEvent<GanttMoveDetail>;
  'lr-task-resize': CustomEvent<GanttResizeDetail>;
  'lr-task-progress': CustomEvent<{ task: GanttTask; progress: number; previousProgress: number }>;
  'lr-scale-change': CustomEvent<{ scale: GanttScale; previousScale: GanttScale }>;
  'lr-range-change': CustomEvent<{ start: Date; end: Date }>;
  'lr-table-resize': CustomEvent<{ inlineSize: string }>;
}

const VIEW = literalSetConverter<GanttView>(['tasks', 'resources'], 'tasks');
const SCALE = literalSetConverter<GanttScale>(['hour', 'day', 'week', 'month', 'quarter', 'year'], 'day');
const FIELDS: readonly GanttColumnField[] = ['title', 'start', 'end', 'duration', 'progress', 'resource'];
const DEFAULT_COLUMNS: readonly GanttColumn[] = Object.freeze([
  Object.freeze({ field: 'title' }),
  Object.freeze({ field: 'start' }),
  Object.freeze({ field: 'end' }),
]);
/** Maximum finite Date epoch ms (±100,000,000 days). */
const MAX_DATE_MS = 8_640_000_000_000_000;
const isValidWall = (value: number): boolean => Number.isFinite(value) && Math.abs(value) <= MAX_DATE_MS;
const clampWall = (value: number, fallback: number): number =>
  Number.isFinite(value) ? Math.min(MAX_DATE_MS, Math.max(-MAX_DATE_MS, value)) : fallback;
const FIELD_KEYS = {
  title: 'ganttColumnTask', start: 'ganttColumnStart', end: 'ganttColumnEnd',
  duration: 'ganttColumnDuration', progress: 'ganttColumnProgress', resource: 'ganttColumnResource',
} as const;
const TYPE_KEYS = {
  'finish-to-start': 'ganttFinishToStart', 'start-to-start': 'ganttStartToStart',
  'finish-to-finish': 'ganttFinishToFinish', 'start-to-finish': 'ganttStartToFinish',
} as const;
/** Pointer travel, in CSS pixels, before a press on a bar becomes a drag. */
const DRAG_THRESHOLD = 4;
/** Rows assumed visible before the first measurement (server render, hidden first paint). */
const ESTIMATED_ROWS = 20;
const OVERSCAN = 5;
const RANGE_IDLE_MS = 150;

type ChangeKind = 'move' | 'resize' | 'progress';

/** A displayed placement in wall-clock ms; `resourceId` only while reassigning. */
interface Placement {
  readonly start: number;
  readonly end: number;
  readonly progress: number;
  readonly resourceId?: string;
}

interface Proposal {
  readonly kind: ChangeKind;
  readonly node: GanttNode;
  readonly edge?: 'start' | 'end';
  readonly placement: Placement;
  /** Keyboard pick-up rather than a pointer drag. */
  readonly grabbed?: boolean;
}

interface Gesture {
  readonly pointerId: number;
  readonly node: GanttNode;
  readonly handle: 'move' | 'start' | 'end' | 'progress';
  readonly x: number;
  readonly y: number;
  readonly scrollLeft: number;
  readonly unitPx: number;
  readonly barPx: number;
  readonly element: HTMLElement;
  moved: boolean;
  lastX: number;
  lastY: number;
}

/** A grid position: a row index and a column (table columns, then the timeline cell). */
interface Cursor {
  readonly row: number;
  readonly col: number;
  /** Resource view: the bar focused inside the timeline cell. */
  readonly bar?: string;
}

function sanitizeColumnWidth(value: string | undefined): string | undefined {
  if (value === undefined || value.includes('!')) return undefined;
  return sanitizeCssDeclarationValue('grid-template-columns', value);
}

function normalizeColumns(value: unknown): GanttColumn[] {
  const columns: GanttColumn[] = [];
  const seen = new Set<string>();
  for (const column of Array.isArray(value) ? value as unknown[] : []) {
    if (!isSafeNonArrayObject(column)) continue;
    const field = readOwnString(column, 'field');
    if (!field || !FIELDS.includes(field as GanttColumnField) || seen.has(field)) continue;
    seen.add(field);
    columns.push({
      field: field as GanttColumnField,
      label: readOwnString(column, 'label'),
      width: sanitizeColumnWidth(readOwnString(column, 'width')),
    });
    if (columns.length === 6) break;
  }
  if (!columns.length) return [...DEFAULT_COLUMNS];
  const title = columns.findIndex(column => column.field === 'title');
  if (title < 0) return [{ field: 'title' }, ...columns.slice(0, 5)];
  return [columns[title]!, ...columns.filter((_, index) => index !== title)];
}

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
 * bar requests a move (`lr-task-move`; vertical motion in the resource view also requests a
 * reassignment), dragging an edge handle a new start or end (`lr-task-resize`), and the progress
 * handle a new progress (`lr-task-progress`). Summary bars and milestones only move. Unless a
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
 * notice reports omitted tasks.
 *
 * @customElement lr-gantt
 * @slot start - Toolbar content before the built-in zoom and today buttons.
 * @slot end - Toolbar content after the built-in buttons.
 * @slot empty - Replaces the localized empty state when no task is admitted.
 * @event lr-task-select - A task was activated. Detail: `{ task }` (the caller's record).
 * @event lr-task-toggle - A parent row was expanded or collapsed. Detail: `{ task, expanded }`.
 * @event lr-task-move - Cancelable. A move (or, in the resource view, a reassignment) was requested. Detail: `{ task, start, end, previousStart, previousEnd, resourceId?, previousResourceId?, startDay?, endDay? }`.
 * @event lr-task-resize - Cancelable. A new start or end was requested. Detail: `{ task, edge, start, end, previousStart, previousEnd, startDay?, endDay? }`.
 * @event lr-task-progress - Cancelable. A new progress was requested. Detail: `{ task, progress, previousProgress }`.
 * @event lr-scale-change - The scale changed by zoom. Detail: `{ scale, previousScale }`.
 * @event lr-range-change - The visible time span settled after scrolling or zooming. Detail: `{ start, end }`.
 * @event lr-table-resize - The splitter resized the table. Detail: `{ inlineSize }`.
 * @csspart base - The wrapper around everything.
 * @csspart limit - Localized notice shown when tasks were omitted by the input limit.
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
 * @since unreleased
 */
export class LyraGantt extends LyraElement<LyraGanttEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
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

  /** Tasks to show. Assign a new array to update: mutating an assigned array does not. */
  @property({ attribute: false }) tasks: readonly GanttTask[] = [];
  /** Dependencies between tasks (at most 20,000 are used). Assign a new array to update. */
  @property({ attribute: false }) dependencies: readonly GanttDependency[] = [];
  /** Resources of the resource view, in row order (at most 1,000). Assign a new array to update. */
  @property({ attribute: false }) resources: readonly GanttResource[] = [];
  /** Table columns from a fixed field set (at most six, duplicates dropped); the title column is always first. */
  @property({ attribute: false }) columns: readonly GanttColumn[] = DEFAULT_COLUMNS;
  private _view: GanttView = 'tasks';
  /** `'tasks'` (default) shows the task tree; `'resources'` shows one row per resource. */
  @property({ reflect: true, converter: VIEW })
  get view(): GanttView { return this._view; }
  set view(value: GanttView) {
    const normalized = VIEW.normalizeReflected(this, 'view', value);
    const previous = this._view;
    if (previous === normalized) return;
    this._view = normalized;
    this.requestUpdate('view', previous);
  }
  private _scale: GanttScale = 'day';
  /** Time-axis unit: `'hour'`, `'day'` (default), `'week'`, `'month'`, `'quarter'` or `'year'`. */
  @property({ reflect: true, converter: SCALE })
  get scale(): GanttScale { return this._scale; }
  set scale(value: GanttScale) {
    const normalized = SCALE.normalizeReflected(this, 'scale', value);
    const previous = this._scale;
    if (previous === normalized) return;
    this._scale = normalized;
    this.requestUpdate('scale', previous);
  }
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
  /** Id of the selected task (attribute `selected-id`); updated when a task is selected. */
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
  @property({ attribute: 'aria-label' }) accessibleLabel = '';

  @state() private collapsedIds: ReadonlySet<string> = new Set();
  @state() private cursor: Cursor = { row: 0, col: 0 };
  @state() private preview?: Proposal;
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
  private readonly splitter = new SeparatorDragController(this, event => this.onSplitterMove(event), () => this.onSplitterEnd());
  private splitterStart?: { x: number; width: number; initialInlineSize: string };
  private gesture?: Gesture;
  private readonly dragClickKey = nextId('gantt-drag');
  private disarmDragClick?: () => void;
  /** The click that ends a drag selects nothing, here or in a listener above the chart. */
  private readonly dragClick = {
    capture: true,
    handleEvent: (event: Event): void => { consumeSuppressedClick(event, this.dragClickKey); },
  };
  private resizeObserver?: ResizeObserver;
  /** The host's content inline size as last reported by the observer. */
  private observedInline?: number;
  private wheelAccumulator = 0;
  private didInitialScroll = false;
  private scrollTaskToken = 0;
  private trackedFocus?: { readonly element: HTMLElement; readonly kind: 'grid' | 'splitter'; readonly barId?: string };
  private pendingFocusRepair?: { readonly element: HTMLElement; readonly kind: 'grid' | 'splitter'; readonly barId?: string };
  /** Scale-step anchor: the wall time kept at a viewport position across the next render. */
  private zoomAnchor?: { wall: number; offsetPx: number };
  /** Ids seen by the last `tasks` assignment, so new parents take their record's `collapsed`. */
  private knownParents = new Set<string>();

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
    if (this.hasUpdated) this.requestUpdate();
    this.observeSize();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.observedInline = undefined;
    this.endGesture();
    this.preview = undefined;
    this.scrollFrame.cancel();
    this.measureFrame.cancel();
    this.rangeTimer.cancel();
    this.focusCheck.cancel();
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
    this.announcements.adopted();
  }

  // ---- public methods ------------------------------------------------------------------------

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
      const top = this.rowOffset(index);
      const rowPx = this.rowPx();
      if (top < body.scrollTop || top + rowPx > body.scrollTop + this.viewport.block - rowPx) body.scrollTo({ top: Math.max(0, top - rowPx) });
      if (fresh.start !== undefined) this.scrollToWall(this.placementOf(fresh).start, 'center');
    });
  }

  /** Expands every parent row. */
  expandAll(): void {
    if (isServer || !this.hasUpdated) return;
    this.collapsedIds = new Set();
  }

  /** Collapses every parent row. */
  collapseAll(): void {
    if (isServer || !this.hasUpdated) return;
    this.collapsedIds = new Set([...this.model.nodes.values()].filter(node => node.children.length).map(node => node.id));
    this.cursor = { row: 0, col: this.cursor.col };
  }

  // ---- derived model -------------------------------------------------------------------------

  private offsetMemo?: { zone: string; read: ZoneOffset };
  private get offset(): ZoneOffset {
    if (this.offsetMemo?.zone !== this.timeZone) this.offsetMemo = { zone: this.timeZone, read: zoneOffsetReader(this.timeZone) };
    return this.offsetMemo.read;
  }

  private modelMemo?: { tasks: readonly unknown[]; zone: string; model: GanttModel };
  private get model(): GanttModel {
    const tasks = this.tasks as readonly unknown[];
    if (this.modelMemo?.tasks !== tasks || this.modelMemo.zone !== this.timeZone) {
      this.modelMemo = { tasks, zone: this.timeZone, model: normalizeTasks(Array.isArray(tasks) ? tasks : [], this.offset) };
    }
    return this.modelMemo.model;
  }

  private edgesMemo?: { model: GanttModel; dependencies: readonly unknown[]; edges: GanttEdge[]; byTask: Map<string, GanttEdge[]> };
  private get edges(): { edges: GanttEdge[]; byTask: Map<string, GanttEdge[]> } {
    const model = this.model;
    const dependencies = this.dependencies as readonly unknown[];
    if (this.edgesMemo?.model !== model || this.edgesMemo.dependencies !== dependencies) {
      const edges = normalizeDependencies(Array.isArray(dependencies) ? dependencies : [], model);
      const byTask = new Map<string, GanttEdge[]>();
      for (const edge of edges) {
        for (const id of [edge.from, edge.to]) {
          const list = byTask.get(id);
          if (list) list.push(edge); else byTask.set(id, [edge]);
        }
      }
      this.edgesMemo = { model, dependencies, edges, byTask };
    }
    return this.edgesMemo;
  }

  private rowsMemo?: { model: GanttModel; collapsed: ReadonlySet<string>; rows: GanttRow[]; indexById: ReadonlyMap<string, number> };
  private taskRowsEntry(): { rows: GanttRow[]; indexById: ReadonlyMap<string, number> } {
    const model = this.model;
    if (this.rowsMemo?.model !== model || this.rowsMemo.collapsed !== this.collapsedIds) {
      const rows = flattenRows(model, this.collapsedIds);
      const indexById = new Map<string, number>();
      rows.forEach((row, index) => indexById.set(row.node.id, index));
      this.rowsMemo = { model, collapsed: this.collapsedIds, rows, indexById };
    }
    return this.rowsMemo;
  }
  private get taskRows(): GanttRow[] { return this.taskRowsEntry().rows; }
  private get taskRowIndexById(): ReadonlyMap<string, number> { return this.taskRowsEntry().indexById; }

  private resourceNamesMemo?: { resources: readonly unknown[]; names: ReadonlyMap<string, string> };
  private get resourceNames(): ReadonlyMap<string, string> {
    const resources = this.resources as readonly unknown[];
    if (this.resourceNamesMemo?.resources !== resources) {
      const names = new Map<string, string>();
      for (const value of Array.isArray(resources) ? resources : []) {
        if (!isSafeNonArrayObject(value)) continue;
        const id = readOwnString(value, 'id');
        if (!id || names.has(id)) continue;
        names.set(id, readOwnString(value, 'name') || id);
      }
      this.resourceNamesMemo = { resources, names };
    }
    return this.resourceNamesMemo.names;
  }

  private resourceMemo?: { model: GanttModel; resources: readonly unknown[]; label: string; pending: ReadonlyMap<string, Placement>; preview?: Proposal; rows: GanttResourceRow[] };
  private get resourceRowList(): GanttResourceRow[] {
    const model = this.model;
    const resources = this.resources as readonly unknown[];
    const label = this.localize('ganttUnassigned');
    let memo = this.resourceMemo;
    if (memo?.model !== model || memo.resources !== resources || memo.label !== label || memo.pending !== this.pending || memo.preview !== this.preview) {
      // Pending and previewed placements repack their lanes, so a moved bar never overlaps another.
      const shifted = this.pending.size || this.preview ? this.placedModel(model) : model;
      memo = { model, resources, label, pending: this.pending, preview: this.preview, rows: resourceRows(shifted, Array.isArray(resources) ? resources : [], label) };
      this.resourceMemo = memo;
    }
    return memo.rows;
  }

  /** The model with pending and previewed placements applied (resource view lanes). */
  private placedModel(model: GanttModel): GanttModel {
    const nodes = new Map(model.nodes);
    for (const node of model.nodes.values()) {
      const placement = this.placementOf(node);
      if (placement.start !== node.start || placement.end !== node.end || placement.resourceId !== node.resourceId) {
        nodes.set(node.id, { ...node, start: placement.start, end: placement.end, resourceId: placement.resourceId });
      }
    }
    return { ...model, nodes };
  }

  private displayRows(): readonly (GanttRow | GanttResourceRow)[] {
    return this.view === 'resources' ? this.resourceRowList : this.taskRows;
  }

  /** Displayed placement without an active preview: a pending request, else the record. */
  private basePlacementOf(node: GanttNode): Placement {
    return this.pending.get(node.id) ?? { start: node.start ?? 0, end: node.end ?? 0, progress: node.progress, resourceId: node.resourceId };
  }

  /** Shown placement: the live preview, else a pending request, else the record. */
  private placementOf(node: GanttNode): Placement {
    if (this.preview?.node.id === node.id) return this.preview.placement;
    return this.basePlacementOf(node);
  }

  private get firstDay(): number { return resolveFirstDayOfWeek(this.firstDayOfWeek, this.effectiveLocale); }

  private parseWall(value: string): number | undefined {
    const time = parseEventTime(String(value ?? ''), this.offset);
    if (!time) return undefined;
    const wall = time.kind === 'day' ? time.day * DAY_MS : wallOf(time.instant, this.offset);
    return isValidWall(wall) ? wall : undefined;
  }

  private rangeMemo?: {
    model: GanttModel; scale: GanttScale; first: number; rangeStart: string; rangeEnd: string; zone: string; now: number | undefined;
    range: { origin: number; end: number; units: number };
  };

  /** The shown span in wall ms: explicit bounds, else one unit before and two units after the floored task span. */
  private get range(): { origin: number; end: number; units: number } {
    const model = this.model;
    const unit = this.scale;
    const first = this.firstDay;
    const memo = this.rangeMemo;
    if (
      memo && memo.model === model && memo.scale === unit && memo.first === first &&
      memo.rangeStart === this.rangeStart && memo.rangeEnd === this.rangeEnd &&
      memo.zone === this.timeZone && memo.now === this.now
    ) {
      return memo.range;
    }
    let origin = this.parseWall(this.rangeStart);
    let end = this.parseWall(this.rangeEnd);
    if (origin !== undefined && end !== undefined && end <= origin) origin = end = undefined;
    const nowWall = this.now !== undefined ? wallOf(this.now, this.offset) : 0;
    const fallback = isValidWall(nowWall) ? nowWall : 0;
    const safeAdd = (base: number, count: number): number => {
      const floored = floorWall(base, unit, first);
      const anchor = isValidWall(floored) ? floored : clampWall(base, fallback);
      const moved = addWall(anchor, unit, count);
      return isValidWall(moved) ? moved : clampWall(moved, count < 0 ? -MAX_DATE_MS : MAX_DATE_MS);
    };
    origin ??= safeAdd(model.min ?? end ?? fallback, -1);
    end ??= safeAdd(model.max ?? model.min ?? origin, 2);
    if (!isValidWall(origin)) origin = clampWall(origin, fallback);
    if (!isValidWall(end)) end = clampWall(end, origin);
    if (end <= origin) {
      const extended = addWall(origin, unit, 1);
      end = isValidWall(extended) && extended > origin ? extended : Math.min(MAX_DATE_MS, origin + unitMs(unit));
      if (end <= origin) origin = Math.max(-MAX_DATE_MS, end - unitMs(unit));
    }
    const range = { origin, end, units: Math.max(1, (end - origin) / unitMs(unit)) };
    this.rangeMemo = { model, scale: unit, first, rangeStart: this.rangeStart, rangeEnd: this.rangeEnd, zone: this.timeZone, now: this.now, range };
    return range;
  }

  // ---- measurement ---------------------------------------------------------------------------

  private get body(): HTMLElement | null { return this.renderRoot.querySelector<HTMLElement>('[part="body"]'); }

  private rootFontSize(): number {
    const view = this.ownerDocument.defaultView ?? globalThis;
    return parseFloat(view.getComputedStyle(this.ownerDocument.documentElement).fontSize) || 16;
  }

  private observeSize(): void {
    const view = this.ownerDocument.defaultView;
    if (isServer || this.resizeObserver || !view?.ResizeObserver) return;
    this.resizeObserver = new view.ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === this) this.observedInline = entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
      }
      this.measureFrame.schedule(() => this.measure());
    });
    this.resizeObserver.observe(this);
    this.observeRem();
  }

  /** Root type-size changes move the container thresholds without resizing a fixed-size host. */
  private observeRem(): void {
    const probe = this.renderRoot?.querySelector('[data-probe="rem"]');
    if (probe) this.resizeObserver?.observe(probe);
  }

  /** The untransformed content inline size, the box the container queries respond to. */
  private contentInlineSize(): number {
    const style = (this.ownerDocument.defaultView ?? globalThis).getComputedStyle(this);
    const size = parseFloat(style.inlineSize);
    if (!Number.isFinite(size)) return this.getBoundingClientRect().width;
    if (style.boxSizing !== 'border-box') return size;
    const edges = [style.paddingInlineStart, style.paddingInlineEnd, style.borderInlineStartWidth, style.borderInlineEndWidth];
    return Math.max(0, edges.reduce((rest, edge) => rest - (parseFloat(edge) || 0), size));
  }

  /** Reads the allocation and resolves the live unit, row and table sizes (resize, scale or token changes). */
  private measure(): void {
    // Before the first update a server-rendered shadow root already holds a body; measuring it
    // then would make the hydrating render differ from the server output. updated() measures next.
    if (!this.hasUpdated) return;
    const body = this.body;
    if (!body) return;
    const hostInline = this.observedInline ?? this.contentInlineSize();
    const remPx = this.rootFontSize();
    const probe = (name: string) => this.renderRoot.querySelector<HTMLElement>(`[data-probe="${name}"]`)?.getBoundingClientRect().width ?? 0;
    const next = { block: body.clientHeight, inline: body.clientWidth, hostInline, remPx, unitPx: probe('unit'), rowPx: probe('row'), tablePx: probe('table') };
    const current = this.viewport;
    if (Object.entries(next).some(([key, value]) => current[key as keyof typeof current] !== value)) this.viewport = next;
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
    const reduce = this.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
    if (smooth && !reduce && typeof body.scrollTo === 'function') body.scrollTo({ left, behavior: 'smooth' });
    else body.scrollLeft = left;
  }

  private initialScroll(): void {
    if (this.didInitialScroll || isServer) return;
    this.didInitialScroll = true;
    const selected = this.selectedId ? this.model.nodes.get(this.selectedId) : undefined;
    if (selected?.start !== undefined) { this.scrollToTask(selected.id); return; }
    const { origin, end } = this.range;
    const now = this.now === undefined ? undefined : wallOf(this.now, this.offset);
    if (now !== undefined && now >= origin && now < end) this.scrollToDate(this.now!, { align: 'center' });
  }

  private onScroll(): void {
    this.scrollFrame.schedule(() => {
      const body = this.body;
      if (!body) return;
      const top = body.scrollTop;
      const left = this.readInlineScroll(body);
      if (top !== this.chartScrollTop) this.chartScrollTop = top;
      if (left !== this.chartScrollLeft) this.chartScrollLeft = left;
    });
    this.rangeTimer.schedule(RANGE_IDLE_MS, () => this.emitRange());
  }

  /** Visible wall span of the chart. */
  private visibleSpan(): { from: number; to: number } {
    const { origin, end } = this.range;
    const unit = unitMs(this.scale);
    const chart = Math.max(0, this.viewport.inline - this.tablePx());
    const from = origin + (this.chartScrollLeft / this.unitPx()) * unit;
    const to = chart > 0 ? from + (chart / this.unitPx()) * unit : end;
    return { from: Math.max(origin, from), to: Math.min(end, to) };
  }

  private emitRange(): void {
    if (!this.isConnected) return;
    const { from, to } = this.visibleSpan();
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
      const parents = [...model.nodes.values()].filter(node => node.children.length);
      const collapsed = new Set<string>();
      for (const node of parents) {
        if (this.knownParents.has(node.id) ? this.collapsedIds.has(node.id) : node.collapsed) collapsed.add(node.id);
      }
      this.knownParents = new Set(parents.map(node => node.id));
      this.collapsedIds = collapsed;
      if (this.pending.size) this.pending = new Map();
      this.rebindProposal();
    }
    if (changed.has('view')) {
      this.cursor = { row: 0, col: 0 };
      if (this.preview) this.cancelPreview(false);
    }
    if (changed.has('editable') && !this.editable && this.preview) this.cancelPreview(false);
    const clamped = this.clampedCursor();
    if (clamped.row !== this.cursor.row || clamped.col !== this.cursor.col || clamped.bar !== this.cursor.bar) {
      this.cursor = clamped;
    }
  }
  private reRootedWarned?: GanttModel;

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (isServer) return;
    this.observeRem();
    // After the first update, so a hydrating render matches the server output.
    queueMicrotask(() => { if (this.isConnected) this.now = Date.now(); });
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const limit = publicCollectionTruncation(this, 'tasks');
    const notice = limit ? this.limitText(limit.retained, limit.source) : '';
    this.announcements.transition('tasks-limit', notice ? 'limited' : 'ready', notice, 'polite');
    if (isServer) return;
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
    if (['scale', 'tableInlineSize', 'withoutTable', 'view'].some(name => changed.has(name)) || !this.viewport.unitPx) queueMicrotask(() => this.measure());
    const anchor = this.zoomAnchor;
    if (anchor && changed.has('scale')) {
      this.zoomAnchor = undefined;
      // The new unit width is read now: the measured state catches up after this update.
      const unit = this.renderRoot.querySelector<HTMLElement>('[data-probe="unit"]')?.getBoundingClientRect().width || this.unitPx();
      this.scrollChartTo(unitOffset(anchor.wall, this.range.origin, this.scale) * unit - anchor.offsetPx);
      this.rangeTimer.schedule(RANGE_IDLE_MS, () => this.emitRange());
    }
  }

  private limitText(count: number, total: number): string {
    const number = getNumberFormat(this.effectiveLocale);
    return this.localize('ganttInputLimit', undefined, { count: number.format(count), total: number.format(total) });
  }

  // ---- formatting ----------------------------------------------------------------------------

  private format(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    return dateTimeFormat(this.effectiveLocale, { ...options, timeZone: 'UTC' });
  }

  private safeFormatDate(format: Intl.DateTimeFormat, wall: number): string {
    if (!isValidWall(wall)) return '';
    try { return format.format(new Date(wall)); } catch { return ''; }
  }

  private safeFormatRange(format: Intl.DateTimeFormat, start: number, end: number): string {
    if (!isValidWall(start)) return '';
    if (!isValidWall(end)) return this.safeFormatDate(format, start);
    const [from, to] = start <= end ? [start, end] : [end, start];
    try {
      return format.formatRange(new Date(from), new Date(to)).replace(/\p{Zs}/gu, ' ');
    } catch {
      return this.safeFormatDate(format, from);
    }
  }

  /** Wall times format as UTC so the shown fields are exactly the wall-clock fields. */
  private wallText(wall: number, allDay: boolean): string {
    return this.safeFormatDate(
      this.format(allDay ? { year: 'numeric', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
      wall,
    );
  }

  private rangeText(start: number, end: number, allDay: boolean): string {
    const last = allDay ? Math.max(start, end - DAY_MS) : end;
    const format = this.format(allDay ? { year: 'numeric', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    return this.safeFormatRange(format, start, last);
  }

  private percent(value: number): string {
    return getNumberFormat(this.effectiveLocale, { style: 'percent', maximumFractionDigits: 0 }).format(value);
  }

  private durationText(node: GanttNode, placement = this.placementOf(node)): string {
    if (node.start === undefined) return '';
    const span = Math.max(0, placement.end - placement.start);
    const days = span % DAY_MS === 0 || node.allDay;
    return getNumberFormat(this.effectiveLocale, { style: 'unit', unit: days ? 'day' : 'hour', unitDisplay: 'short', maximumFractionDigits: 1 })
      .format(span / (days ? DAY_MS : 3_600_000));
  }

  private taskLabel(node: GanttNode, placement = this.placementOf(node)): string {
    const title = node.title;
    if (node.start === undefined) return `${title}, ${this.localize('ganttUnscheduled')}`;
    if (node.milestone) return this.localize('ganttMilestoneLabel', undefined, { title, date: this.wallText(placement.start, node.allDay) });
    const values = { title, range: this.rangeText(placement.start, placement.end, node.allDay), progress: this.localize('ganttProgress', undefined, { percent: this.percent(placement.progress) }) };
    return this.localize(node.children.length ? 'ganttSummaryLabel' : 'ganttTaskLabel', undefined, values);
  }

  private dependencyText(id: string): string {
    if (this.withoutDependencies) return '';
    const nodes = this.model.nodes;
    return (this.edges.byTask.get(id) ?? []).map((edge) => {
      const other = nodes.get(edge.from === id ? edge.to : edge.from)!;
      const text = this.localize(edge.to === id ? 'ganttDependsOn' : 'ganttBlocks', undefined, { title: other.title, type: this.localize(TYPE_KEYS[edge.type]) });
      return this.edgeConflict(edge) ? this.localize('ganttDependencyConflict', undefined, { dependency: text }) : text;
    }).join('; ');
  }

  private edgeConflict(edge: GanttEdge): boolean {
    const nodes = this.model.nodes;
    const from = nodes.get(edge.from)!;
    const to = nodes.get(edge.to)!;
    if (from.start === undefined || to.start === undefined) return false;
    return dependencyConflict(edge.type, this.placementOf(from), this.placementOf(to));
  }

  // ---- requests ------------------------------------------------------------------------------

  private instant(wall: number): Date {
    const clamped = clampWall(wall, 0);
    const value = wallToInstant(clamped, this.offset);
    return new Date(Number.isFinite(value) ? value : clamped);
  }

  private mergePending(node: GanttNode, patch: Partial<Placement>): void {
    const base = this.basePlacementOf(node);
    const pending = new Map(this.pending);
    pending.set(node.id, { ...base, ...patch });
    this.pending = pending;
  }

  private requestChange(proposal: Proposal): void {
    const node = rebindSubject([...this.model.nodes.values()], proposal.node);
    this.preview = undefined;
    if (!node || node.start === undefined) {
      this.announcements.announcePolite(this.localize('ganttCancelled'));
      return;
    }
    const tasksBefore = this.tasks;
    const zoneBefore = this.timeZone;
    const original = { start: node.start, end: node.end!, progress: node.progress, resourceId: node.resourceId };
    const next = proposal.placement;
    const vetoed = () => this.announcements.announcePolite(this.localize('ganttCancelled'));
    const commit = (patch: Partial<Placement>, message: string) => () => {
      if (this.tasks === tasksBefore && this.timeZone === zoneBefore) this.mergePending(node, patch);
      this.announcements.announcePolite(message);
    };
    if (proposal.kind === 'progress') {
      const progress = Math.round(next.progress * 100) / 100;
      requestProposal({
        host: this, vetoed,
        commit: commit({ progress }, this.localize('ganttProgressChanged', undefined, { title: node.title, percent: this.percent(progress) })),
        detail: Object.freeze({ task: node.source, progress, previousProgress: original.progress }),
        emit: (detail, init: { cancelable: true }) => this.emit('lr-task-progress', detail, init),
      });
      return;
    }
    const times = {
      start: this.instant(next.start), end: this.instant(next.end),
      previousStart: this.instant(original.start), previousEnd: this.instant(original.end),
      ...(node.allDay ? { startDay: dayToIso(Math.floor(next.start / DAY_MS)), endDay: dayToIso(Math.floor(next.end / DAY_MS)) } : {}),
    };
    const range = this.rangeText(next.start, next.end, node.allDay);
    if (proposal.kind === 'resize') {
      requestProposal({
        host: this, vetoed,
        commit: commit({ start: next.start, end: next.end }, this.localize('ganttResized', undefined, { title: node.title, range })),
        detail: Object.freeze({ task: node.source, edge: proposal.edge ?? 'end', ...times }),
        emit: (detail, init: { cancelable: true }) => this.emit('lr-task-resize', detail, init),
      });
      return;
    }
    const reassigned = next.resourceId !== original.resourceId;
    const resourceName = reassigned
      ? (next.resourceId !== undefined ? this.resourceNames.get(next.resourceId) : undefined) ?? this.localize('ganttUnassigned')
      : '';
    requestProposal({
      host: this, vetoed,
      commit: commit(
        { start: next.start, end: next.end, ...(reassigned ? { resourceId: next.resourceId } : {}) },
        reassigned
          ? this.localize('ganttReassigned', undefined, { title: node.title, resource: resourceName })
          : this.localize('ganttMoved', undefined, { title: node.title, range }),
      ),
      detail: Object.freeze({ task: node.source, ...times, ...(reassigned ? { resourceId: next.resourceId, previousResourceId: original.resourceId } : {}) }),
      emit: (detail, init: { cancelable: true }) => this.emit('lr-task-move', detail, init),
    });
  }

  private cancelPreview(announce: boolean): void {
    this.preview = undefined;
    this.endGesture();
    if (announce) this.announcements.announcePolite(this.localize('ganttCancelled'));
  }

  /** New data during a drag or pick-up: follow the task, or abandon the gesture when it is gone. */
  private rebindProposal(): void {
    const current = this.preview?.node ?? this.gesture?.node;
    if (!current) return;
    const fresh = rebindSubject([...this.model.nodes.values()], current);
    if (!fresh || fresh.start === undefined) { this.cancelPreview(true); return; }
    if (this.preview) this.preview = { ...this.preview, node: fresh };
    if (this.gesture) this.gesture = { ...this.gesture, node: fresh };
  }

  // ---- keyboard ------------------------------------------------------------------------------

  private get effectiveColumns(): GanttColumn[] {
    if (this.columnsMemo?.source !== this.columns) this.columnsMemo = { source: this.columns, columns: normalizeColumns(this.columns) };
    return this.columnsMemo.columns;
  }
  private columnsMemo?: { source: unknown; columns: GanttColumn[] };

  private get visibleColumns(): readonly GanttColumn[] {
    const columns = this.effectiveColumns;
    return this.view === 'resources' || this.isTableHidden || this.isNarrowColumns ? columns.slice(0, 1) : columns;
  }

  private columnCount(): number { return this.visibleColumns.length; }

  /** Grid columns reachable by keyboard: table columns (unless hidden), then the timeline. */
  private get lastCol(): number { return this.columnCount(); }
  private firstCol(): number { return this.isTableHidden ? this.lastCol : 0; }

  private focusCursor(cursor: Cursor): void {
    const keepFocus = captureFocusContinuity(this);
    this.cursor = cursor;
    this.scheduleAfterUpdate(() => {
      if (!keepFocus()) return;
      this.ensureRowVisible(cursor.row);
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

  private rowOffset(index: number): number {
    if (this.view === 'tasks') return index * this.rowPx();
    return this.resourceRowList.slice(0, index).reduce((sum, row) => sum + row.lanes, 0) * this.rowPx();
  }

  private ensureRowVisible(index: number): void {
    const body = this.body;
    if (!body) return;
    const top = this.rowOffset(index);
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
    const rtl = this.effectiveDirection === 'rtl';
    const cursor = this.clampedCursor();
    let { row, col } = cursor;
    const pageRows = Math.max(1, Math.floor((this.viewport.block || ESTIMATED_ROWS * this.rowPx()) / this.rowPx()) - 2);
    if (cursor.bar !== undefined) { this.onCellBarKeyDown(event, cursor); return; }
    const taskRow = this.view === 'tasks' ? rows[row] as GanttRow : undefined;
    switch (event.key) {
      case 'ArrowDown': row = Math.min(rows.length - 1, row + 1); break;
      case 'ArrowUp': row = Math.max(0, row - 1); break;
      case 'PageDown': row = Math.min(rows.length - 1, row + pageRows); break;
      case 'PageUp': row = Math.max(0, row - pageRows); break;
      case 'Home': if (event.ctrlKey) row = 0; else col = this.firstCol(); break;
      case 'End': if (event.ctrlKey) row = rows.length - 1; else col = this.lastCol; break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        const forward = (event.key === 'ArrowRight') !== rtl;
        if (taskRow && col === 0 && !this.isTableHidden && taskRow.expanded !== undefined && forward !== taskRow.expanded) {
          this.toggle(taskRow.node, forward);
          break;
        }
        if (taskRow && col === 0 && !this.isTableHidden && forward && taskRow.expanded) { row = Math.min(rows.length - 1, row + 1); break; }
        if (taskRow && col === 0 && !this.isTableHidden && !forward && taskRow.node.parent !== undefined) {
          row = this.taskRowIndexById.get(taskRow.node.parent) ?? row;
          break;
        }
        col = Math.min(this.lastCol, Math.max(this.firstCol(), col + (forward ? 1 : -1)));
        break;
      }
      case '*':
        if (taskRow) {
          const parent = taskRow.node.parent;
          const siblings = parent === undefined ? this.model.roots : this.model.nodes.get(parent)!.children;
          const next = new Set(this.collapsedIds);
          siblings.forEach(id => next.delete(id));
          this.collapsedIds = next;
        }
        break;
      case '+': case '=': this.zoom(-1, this.keyboardAnchor()); break;
      case '-': case '_': this.zoom(1, this.keyboardAnchor()); break;
      case 't': case 'T': this.scrollToDate(this.now ?? Date.now(), { align: 'center' }); break;
      case 'Enter':
      case 'F2':
        if (isRepeatedActivationKey(event)) break;
        if (this.view === 'resources' && col === this.lastCol) {
          const entries = this.cellBars(row);
          if (entries.length) { event.preventDefault(); this.focusCursor({ row, col, bar: entries[0]!.node.id }); }
          return;
        }
        if (event.key === 'Enter' && taskRow) this.select(taskRow.node);
        break;
      case ' ':
        if (taskRow && col === this.lastCol && this.editable) {
          event.preventDefault();
          if (!isRepeatedActivationKey(event)) this.pickUp(taskRow.node);
          return;
        }
        return;
      default: return;
    }
    event.preventDefault();
    if (row !== cursor.row || col !== cursor.col) this.focusCursor({ row, col });
  }

  /** Bars of a resource row's timeline cell in time order. */
  private cellBars(row: number): { node: GanttNode; lane: number }[] {
    const entry = this.resourceRowList[row];
    return entry ? [...entry.tasks].sort((a, b) => this.placementOf(a.node).start - this.placementOf(b.node).start || a.node.order - b.node.order) : [];
  }

  private onCellBarKeyDown(event: KeyboardEvent, cursor: Cursor): void {
    const bars = this.cellBars(cursor.row);
    const index = bars.findIndex(entry => entry.node.id === cursor.bar);
    const current = bars[index];
    if (!current) { this.focusCursor({ row: cursor.row, col: cursor.col }); return; }
    const rtl = this.effectiveDirection === 'rtl';
    let target = current;
    switch (event.key) {
      case 'Escape': event.preventDefault(); this.focusCursor({ row: cursor.row, col: cursor.col }); return;
      case 'ArrowLeft':
      case 'ArrowRight': target = bars[index + ((event.key === 'ArrowRight') !== rtl ? 1 : -1)] ?? current; break;
      case 'ArrowUp':
      case 'ArrowDown': {
        const lane = current.lane + (event.key === 'ArrowDown' ? 1 : -1);
        const start = this.placementOf(current.node).start;
        const candidates = bars.filter(entry => entry.lane === lane);
        target = candidates.sort((a, b) => Math.abs(this.placementOf(a.node).start - start) - Math.abs(this.placementOf(b.node).start - start))[0] ?? current;
        break;
      }
      case 'Enter':
        if (!isRepeatedActivationKey(event)) this.select(current.node);
        break;
      case ' ':
        event.preventDefault();
        if (this.editable && !isRepeatedActivationKey(event)) this.pickUp(current.node);
        return;
      default: return;
    }
    event.preventDefault();
    if (target !== current) this.focusCursor({ ...cursor, bar: target.node.id });
  }

  private keyboardAnchor(): number | undefined {
    const row = this.displayRows()[this.cursor.row];
    const node = row && 'node' in row ? row.node : this.cursor.bar ? this.model.nodes.get(this.cursor.bar) : undefined;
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
    const base = this.basePlacementOf(node);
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
      // A listener of the first request may have removed the chart or ended editing.
      if (progressChanged && this.isConnected && this.editable) this.requestChange({ ...preview, kind: 'progress' });
      return;
    }
    const rtl = this.effectiveDirection === 'rtl';
    let next = placement;
    let message = '';
    let reassignedRow: number | undefined;
    const summary = node.children.length > 0;
    const firstDay = this.firstDay;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        const step = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
        if (event.shiftKey) {
          if (summary || node.milestone) break;
          const stepped = stepWall(placement.end, this.scale, node.allDay, step, firstDay);
          const end = clampWall(Math.max(stepped, placement.start + minimumSpan(this.scale, node.allDay)), placement.end);
          next = { ...placement, end };
        } else {
          const duration = placement.end - placement.start;
          const start = clampWall(stepWall(placement.start, this.scale, node.allDay, step, firstDay), placement.start);
          const end = clampWall(start + duration, placement.end);
          next = { ...placement, start, end: end >= start ? end : start };
        }
        message = this.taskLabel(node, next);
        break;
      }
      case 'ArrowUp':
      case 'ArrowDown': {
        const step = event.key === 'ArrowUp' ? 1 : -1;
        if (event.shiftKey) {
          if (summary || node.milestone) break;
          next = { ...placement, progress: Math.min(1, Math.max(0, Math.round((placement.progress + step * 0.1) * 10) / 10)) };
          message = this.localize('ganttProgress', undefined, { percent: this.percent(next.progress) });
        } else if (this.view === 'resources') {
          const rows = this.resourceRowList;
          let index = placement.resourceId === undefined ? -1 : rows.findIndex(row => row.id === placement.resourceId);
          if (index < 0) index = rows.findIndex(row => row.id === undefined);
          if (index < 0) break;
          const targetIndex = index - step;
          const target = rows[targetIndex];
          if (!target || target.id === undefined) break;
          next = { ...placement, resourceId: target.id };
          reassignedRow = targetIndex;
          message = target.name;
        }
        break;
      }
      default: return;
    }
    event.preventDefault();
    if (next === placement) return;
    this.preview = { ...preview, placement: next };
    if (reassignedRow !== undefined) {
      const targetRowIndex = reassignedRow;
      const keepFocus = captureFocusContinuity(this);
      this.cursor = { row: targetRowIndex, col: this.lastCol, bar: node.id };
      this.scheduleAfterUpdate(() => {
        const target = this.barElement(node.id);
        if (!target) return;
        this.ensureRowVisible(targetRowIndex);
        if (shadowFocusTarget(this) !== target && keepFocus()) target.focus({ preventScroll: false });
      }, 'gantt-focus');
    }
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
    const cursor = this.cursor;
    if (cursor.row !== row || cursor.col !== col || cursor.bar !== bar) this.cursor = { row, col, bar };
  }

  private clampedCursor(): Cursor {
    const count = this.displayRows().length;
    const row = Math.min(Math.max(0, this.cursor.row), Math.max(0, count - 1));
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
    this.selectedId = node.id;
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
    const rtl = this.effectiveDirection === 'rtl';
    const px = (rtl ? rect.right - event.clientX : event.clientX - rect.left) - this.tablePx();
    const wall = this.range.origin + ((this.readInlineScroll(body) + px) / this.unitPx()) * unitMs(this.scale);
    this.zoom(direction, wall, px);
  }

  // ---- pointer -------------------------------------------------------------------------------

  private onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.gesture || this.preview?.grabbed) return;
    const path = event.composedPath();
    let element: HTMLElement | undefined;
    let handle: Gesture['handle'] = 'move';
    for (const node of path) {
      if (node === event.currentTarget) break;
      if (!isHtmlElement(node)) continue;
      if (node.dataset['handle'] && handle === 'move') handle = node.dataset['handle'] as Gesture['handle'];
      if (node.dataset['bar'] !== undefined) { element = node; break; }
    }
    if (!element || !this.editable || event.pointerType === 'touch') return;
    const task = this.model.nodes.get(element.dataset['bar']!);
    if (!task || task.start === undefined) return;
    const grid = isHtmlElement(event.currentTarget) ? event.currentTarget : this.renderRoot.querySelector<HTMLElement>('[data-grid]');
    if (!grid) return;
    if ((task.children.length || task.milestone) && handle !== 'move') handle = 'move';
    const body = this.body!;
    this.gesture = {
      pointerId: event.pointerId, node: task, handle, element: grid,
      x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY,
      scrollLeft: this.readInlineScroll(body), unitPx: this.unitPx(),
      barPx: element.getBoundingClientRect().width, moved: false,
    };
    capturePointer(grid, event.pointerId);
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
    gesture.moved = true;
    this.updateDrag();
    this.autoscroll();
  }

  /** Recomputes the preview from the gesture's last pointer position and the current scroll. */
  private updateDrag(): void {
    const gesture = this.gesture;
    const body = this.body;
    if (!gesture || !body) return;
    const node = gesture.node;
    const rtl = this.effectiveDirection === 'rtl';
    const dx = (gesture.lastX - gesture.x) * (rtl ? -1 : 1) + this.readInlineScroll(body) - gesture.scrollLeft;
    const delta = (dx / gesture.unitPx) * unitMs(this.scale);
    const base = this.basePlacementOf(node);
    const firstDay = this.firstDay;
    let placement: Placement = base;
    let kind: ChangeKind = 'move';
    let edge: 'start' | 'end' | undefined;
    const min = minimumSpan(this.scale, node.allDay);
    switch (gesture.handle) {
      case 'start':
        kind = 'resize'; edge = 'start';
        placement = { ...base, start: clampWall(Math.min(snapWall(base.start + delta, this.scale, node.allDay, firstDay), base.end - min), base.start) };
        break;
      case 'end':
        kind = 'resize'; edge = 'end';
        placement = { ...base, end: clampWall(Math.max(snapWall(base.end + delta, this.scale, node.allDay, firstDay), base.start + min), base.end) };
        break;
      case 'progress':
        kind = 'progress';
        placement = { ...base, progress: Math.min(1, Math.max(0, Math.round((base.progress + dx / Math.max(1, gesture.barPx)) * 100) / 100)) };
        break;
      default: {
        const duration = base.end - base.start;
        const start = clampWall(snapWall(base.start + delta, this.scale, node.allDay, firstDay), base.start);
        const end = clampWall(start + duration, base.end);
        placement = { ...base, start, end: end >= start ? end : start };
        if (this.view === 'resources') placement = { ...placement, resourceId: this.resourceAt(gesture.lastY) ?? base.resourceId };
      }
    }
    const current = this.preview?.placement;
    if (!current || current.start !== placement.start || current.end !== placement.end || current.progress !== placement.progress || current.resourceId !== placement.resourceId) {
      this.preview = { kind, edge, node, placement };
    }
  }

  /** The resource id of the row under a client y; unassigned rows keep the current assignment. */
  private resourceAt(clientY: number): string | undefined {
    const rowsElement = this.renderRoot.querySelector<HTMLElement>('[part="rows"]');
    if (!rowsElement) return undefined;
    const y = clientY - rowsElement.getBoundingClientRect().top;
    let top = 0;
    for (const row of this.resourceRowList) {
      top += row.lanes * this.rowPx();
      if (y < top) return row.id;
    }
    return undefined;
  }

  /** Scrolls while a drag is within 2rem of the body's edge, proportionally to the depth. */
  private autoscroll(): void {
    const gesture = this.gesture;
    const body = this.body;
    if (!gesture?.moved || !body) return;
    const rect = body.getBoundingClientRect();
    const edge = 2 * this.rootFontSize();
    const start = rect.left + (this.effectiveDirection === 'rtl' ? 0 : this.tablePx());
    const end = rect.right - (this.effectiveDirection === 'rtl' ? this.tablePx() : 0);
    const dx = gesture.lastX < start + edge ? -(start + edge - gesture.lastX) : gesture.lastX > end - edge ? gesture.lastX - (end - edge) : 0;
    const dy = gesture.lastY < rect.top + edge ? -(rect.top + edge - gesture.lastY) : gesture.lastY > rect.bottom - edge ? gesture.lastY - (rect.bottom - edge) : 0;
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
    const base = this.basePlacementOf(node);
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
    const delta = (event.clientX - start.x) * (this.effectiveDirection === 'rtl' ? -1 : 1);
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

  private tableBounds(): { min: number; max: number } {
    const rem = this.rootFontSize();
    return { min: 6 * rem, max: Math.max(6 * rem, (this.viewport.inline || this.clientWidth) * 0.7) };
  }

  private setTableWidth(px: number, announce: boolean): void {
    const { min, max } = this.tableBounds();
    const width = Math.round(Math.min(max, Math.max(min, px)));
    const next = `${width}px`;
    if (next === this.tableInlineSize) return;
    this.tableInlineSize = next;
    if (announce) this.emit('lr-table-resize', { inlineSize: this.tableInlineSize });
  }

  private onSplitterKeyDown(event: KeyboardEvent): void {
    const rem = this.rootFontSize();
    const direction = separatorArrowDirection(event, 'inline', this.effectiveDirection === 'rtl');
    const { min, max } = this.tableBounds();
    let next: number | undefined;
    if (direction) next = this.viewport.tablePx + direction * rem;
    else if (event.key === 'Home' && !shouldIgnoreNavigationKey(event)) next = min;
    else if (event.key === 'End' && !shouldIgnoreNavigationKey(event)) next = max;
    if (next === undefined) return;
    event.preventDefault();
    this.setTableWidth(next, true);
  }

  // ---- render --------------------------------------------------------------------------------

  private barStyle(node: GanttNode): Record<string, string | undefined> {
    const background = node.color ? sanitizeCssColor(node.color) : undefined;
    const explicit = node.textColor ? sanitizeCssColor(node.textColor) : undefined;
    const foreground = explicit ?? (background && !isServer ? this.foregrounds.resolve(background) : undefined);
    return { '--_lr-gantt-fill': background, '--_lr-gantt-ink': foreground };
  }

  private renderHeader(): TemplateResult | typeof nothing {
    if (this.withoutHeader) return nothing;
    const index = TIME_SCALE_UNITS.indexOf(this.scale);
    return html`<div part="header">
      <slot name="start"></slot>
      <div part="toolbar">
        <button part="zoom-out-button" type="button" aria-label=${this.localize('ganttZoomOut')} ?disabled=${index >= TIME_SCALE_UNITS.length - 1}
          @click=${() => this.zoom(1)}><span part="button-glyph">${minusIcon()}</span></button>
        <button part="zoom-in-button" type="button" aria-label=${this.localize('ganttZoomIn')} ?disabled=${index <= 0}
          @click=${() => this.zoom(-1)}><span part="button-glyph">${plusIcon()}</span></button>
        <button part="today-button" type="button" aria-label=${this.localize('ganttToday')}
          @click=${() => this.scrollToDate(this.now ?? Date.now(), { align: 'center' })}><span part="button-glyph">${calendarIcon()}</span><span class="label">${this.localize('ganttToday')}</span></button>
      </div>
      <slot name="end"></slot>
    </div>`;
  }

  private tickLabel(start: number, end: number, unit: TimeScaleUnit, major: boolean): string {
    switch (unit) {
      case 'hour': return this.safeFormatDate(this.format({ hour: 'numeric' }), start);
      case 'day': return this.safeFormatDate(this.format(major ? { weekday: 'short', month: 'short', day: 'numeric' } : { day: 'numeric' }), start);
      case 'week': return this.safeFormatDate(this.format({ month: 'short', day: 'numeric' }), start);
      case 'month': return this.safeFormatDate(this.format(major ? { month: 'long', year: 'numeric' } : { month: 'short' }), start);
      case 'quarter': return this.safeFormatRange(this.format({ month: 'short' }), start, Math.max(start, end - DAY_MS));
      default: return this.safeFormatDate(this.format({ year: 'numeric' }), start);
    }
  }

  /** The rendered time span: the visible span plus one viewport on each side (estimated before measurement). */
  private renderedSpan(): { from: number; to: number } {
    const { origin, end } = this.range;
    const unit = unitMs(this.scale);
    const chartUnits = (Math.max(0, this.viewport.inline - this.tablePx()) || 60 * this.unitPx()) / this.unitPx();
    const first = this.chartScrollLeft / this.unitPx();
    return { from: Math.max(origin, origin + (first - chartUnits) * unit), to: Math.min(end, origin + (first + 2 * chartUnits) * unit) };
  }

  private renderTicks(unit: TimeScaleUnit, major: boolean, span: { from: number; to: number }): TemplateResult[] {
    const { origin, end } = this.range;
    const result: TemplateResult[] = [];
    for (const tick of wallTicks(span.from, span.to, unit, this.firstDay, 400)) {
      const tickStart = Math.max(tick.start, origin);
      const tickEnd = Math.min(tick.end, end);
      if (tickEnd <= tickStart) continue;
      result.push(html`<span part="tick" style=${styleMap({
        '--_lr-gantt-at': String(unitOffset(tickStart, origin, this.scale)),
        '--_lr-gantt-length': String(unitOffset(tickEnd, tickStart, this.scale)),
      })}>${this.tickLabel(tick.start, tick.end, unit, major)}</span>`);
    }
    return result;
  }

  private renderBar(node: GanttNode, focusable: boolean, lane = 0): TemplateResult | typeof nothing {
    if (node.start === undefined) return nothing;
    const { origin } = this.range;
    const placement = this.placementOf(node);
    const pending = this.pending.has(node.id);
    const previewing = this.preview?.node.id === node.id;
    const summary = node.children.length > 0;
    const selected = node.id === this.selectedId;
    const describedBy = this.withoutDependencies || !this.edges.byTask.has(node.id) ? undefined : `gantt-deps-${node.order}`;
    const style = {
      ...this.barStyle(node),
      '--_lr-gantt-at': String(unitOffset(placement.start, origin, this.scale)),
      '--_lr-gantt-length': String(unitOffset(placement.end, placement.start, this.scale)),
      '--_lr-gantt-progress': String(placement.progress),
      '--_lr-gantt-lane': String(lane),
    };
    const parts = [node.milestone ? 'milestone' : 'bar', summary ? 'bar-summary' : '', node.critical ? 'bar-critical' : '',
      pending || previewing ? 'bar-pending' : '', selected ? 'bar-selected' : ''].filter(Boolean).join(' ');
    const handles = this.editable && !summary && !node.milestone;
    // hit-area-exempt: a bar's box is its time span; its handles carry the minimum hit area.
    return html`<div part=${parts} role="button" data-bar=${node.id} tabindex=${focusable ? '0' : '-1'}
      aria-label=${this.taskLabel(node, placement)} aria-describedby=${describedBy ?? nothing}
      aria-pressed=${selected ? 'true' : 'false'}
      data-pending=${pending ? 'true' : nothing} data-preview=${previewing ? 'true' : nothing}
      style=${styleMap(style)}
      @click=${() => this.onBarClick(node)}
      @keyup=${(event: KeyboardEvent) => { if (event.key === ' ' && this.editable) event.preventDefault(); }}
    >${node.milestone ? nothing : html`<span part="progress" aria-hidden="true"></span>`}<span part="bar-label" aria-hidden="true">${bdi(node.title)}</span>${handles ? html`<span part="resize-handle-start" data-handle="start" aria-hidden="true"></span><span part="resize-handle-end" data-handle="end" aria-hidden="true"></span><span part="progress-handle" data-handle="progress" aria-hidden="true"></span>` : nothing}${describedBy ? html`<span id=${describedBy} class="sr-only">${this.dependencyText(node.id)}</span>` : nothing}</div>`;
  }

  private cellText(node: GanttNode, field: GanttColumnField): string {
    if (node.start === undefined && field !== 'title' && field !== 'resource') return field === 'start' ? this.localize('ganttUnscheduled') : '';
    const placement = this.placementOf(node);
    switch (field) {
      case 'start': return this.wallText(placement.start, node.allDay);
      case 'end': return this.wallText(node.allDay && !node.milestone ? placement.end - DAY_MS : placement.end, node.allDay);
      case 'duration': return this.durationText(node, placement);
      case 'progress': return this.percent(placement.progress);
      case 'resource': return placement.resourceId === undefined ? '' : this.resourceNames.get(placement.resourceId) ?? placement.resourceId;
      default: return node.title;
    }
  }

  private renderTaskRow(row: GanttRow, index: number, cursor: Cursor, columns: readonly GanttColumn[]): TemplateResult {
    const { node } = row;
    const selected = node.id === this.selectedId;
    const tableHidden = this.isTableHidden;
    const stop = (col: number) => (cursor.row === index && cursor.col === col ? '0' : '-1');
    const toggle = row.expanded === undefined ? nothing : html`<span part="toggle" aria-hidden="true" data-expanded=${row.expanded ? 'true' : 'false'}
      title=${this.localize(row.expanded ? 'ganttCollapse' : 'ganttExpand', undefined, { title: node.title })}
      @click=${(event: Event) => { event.stopPropagation(); this.toggle(node, !row.expanded); }}>${chevronIcon()}</span>`;
    return html`<div role="row" part=${selected ? 'row row-selected' : 'row'} data-row=${index} aria-rowindex=${index + 2}
      aria-level=${row.level} aria-setsize=${row.setSize} aria-posinset=${row.posInSet}
      aria-expanded=${row.expanded === undefined ? nothing : row.expanded ? 'true' : 'false'} aria-selected=${selected ? 'true' : 'false'}
      data-unscheduled=${node.start === undefined ? 'true' : nothing}
      style=${styleMap({ '--_lr-gantt-row': String(index), '--_lr-gantt-depth': String(row.level - 1) })}>
      <div part="table" role="none">${columns.map((column, col) => col === 0
        ? html`<div role="rowheader" part="row-header" data-col="0" tabindex=${tableHidden ? nothing : stop(0)}
            @click=${() => this.focusCursor({ row: index, col: 0 })}>${toggle}<span class="title">${bdi(node.title)}</span></div>`
        : html`<div role="gridcell" part="cell" data-col=${col} tabindex=${stop(col)}>${this.cellText(node, column.field)}</div>`)}</div>
      <div role="gridcell" part="chart" data-col=${this.lastCol} tabindex=${node.start === undefined ? stop(this.lastCol) : nothing}
        >${this.renderBar(node, cursor.row === index && cursor.col === this.lastCol)}</div>
    </div>`;
  }

  private renderResourceRow(row: GanttResourceRow, index: number, cursor: Cursor, top: number, span: { from: number; to: number }): TemplateResult {
    const inCell = cursor.row === index && cursor.bar !== undefined;
    const activeBarId = this.gesture?.node.id ?? this.preview?.node.id;
    const tasks = row.tasks.filter(entry => {
      if (entry.node.id === cursor.bar || entry.node.id === activeBarId) return true;
      const placement = this.placementOf(entry.node);
      return placement.end >= span.from && placement.start <= span.to;
    });
    return html`<div role="row" part="row" data-row=${index} aria-rowindex=${index + 2}
      style=${styleMap({ '--_lr-gantt-top': String(top), '--_lr-gantt-lanes': String(row.lanes) })}>
      <div part="table" role="none"><div role="rowheader" part="row-header" data-col="0" tabindex=${this.isTableHidden ? nothing : cursor.row === index && cursor.col === 0 ? '0' : '-1'}
        @click=${() => this.focusCursor({ row: index, col: 0 })}><span class="title">${bdi(row.name)}</span></div></div>
      <div role="gridcell" part="chart" data-col=${this.lastCol} tabindex=${cursor.row === index && cursor.col === this.lastCol && !inCell ? '0' : '-1'}>
        ${Array.from({ length: row.lanes }, (_, lane) => html`<span part="lane" aria-hidden="true" style=${styleMap({ '--_lr-gantt-lane': String(lane) })}></span>`)}
        ${repeat(tasks, entry => entry.node.id, entry => this.renderBar(entry.node, inCell && cursor.bar === entry.node.id, entry.lane))}
      </div>
    </div>`;
  }

  private renderShading(span: { from: number; to: number }): TemplateResult[] {
    if (this.withoutNonWorkingDays || !['hour', 'day', 'week'].includes(this.scale)) return [];
    const weekend = localeWeekend(this.effectiveLocale);
    const { origin, end } = this.range;
    const result: TemplateResult[] = [];
    for (let day = Math.floor(span.from / DAY_MS); day * DAY_MS < span.to && result.length < 400; day += 1) {
      if (!weekend.includes(dayOfWeek(day))) continue;
      const start = Math.max(day * DAY_MS, origin);
      const finish = Math.min((day + 1) * DAY_MS, end);
      if (finish <= start) continue;
      result.push(html`<span part="non-working" aria-hidden="true" style=${styleMap({
        '--_lr-gantt-at': String(unitOffset(start, origin, this.scale)),
        '--_lr-gantt-length': String(unitOffset(finish, start, this.scale)),
      })}></span>`);
    }
    return result;
  }

  private renderDependencies(rows: readonly GanttRow[], first: number, last: number): TemplateResult | typeof nothing {
    if (this.withoutDependencies || this.view !== 'tasks' || last <= first) return nothing;
    const { origin, units } = this.range;
    // Routed left to right; the layer is mirrored in CSS under RTL, so a server render that cannot
    // know the direction still matches the client.
    const height = last - first;
    const visibleRows = this.taskRowIndexById;
    const byTask = this.edges.byTask;
    const seen = new Set<GanttEdge>();
    const paths: TemplateResult[] = [];
    for (let at = first; at < last; at += 1) {
      const list = byTask.get(rows[at]!.node.id);
      if (!list) continue;
      for (const edge of list) {
        if (seen.has(edge)) continue;
        seen.add(edge);
        const fromRow = visibleRows.get(edge.from);
        const toRow = visibleRows.get(edge.to);
        if (fromRow === undefined || toRow === undefined) continue;
        const from = rows[fromRow]!.node;
        const to = rows[toRow]!.node;
        if (from.start === undefined || to.start === undefined) continue;
        const [fromSide, toSide] = dependencySides(edge.type);
        const a = this.placementOf(from);
        const b = this.placementOf(to);
        const anchor = (placement: Placement, side: 'start' | 'end', row: number) => ({
          x: unitOffset(side === 'start' ? placement.start : placement.end, origin, this.scale), y: row - first + 0.5,
        });
        const points = routeDependency(anchor(a, fromSide, fromRow), fromSide, anchor(b, toSide, toRow), toSide, { rtl: false, width: units });
        const conflict = this.edgeConflict(edge);
        const x = (value: number) => `${(value / units) * 100}%`;
        const y = (value: number) => `${(Math.min(Math.max(value, -0.5), height + 0.5) / height) * 100}%`;
        paths.push(svg`<g part=${conflict ? 'dependency dependency-conflict' : 'dependency'}>${points.slice(1).map((point, index) => {
          const previous = points[index]!;
          const lastSegment = index === points.length - 2;
          return svg`<line x1=${x(previous.x)} y1=${y(previous.y)} x2=${x(point.x)} y2=${y(point.y)}
            marker-end=${lastSegment ? `url(#gantt-arrow${conflict ? '-conflict' : ''})` : nothing}></line>`;
        })}</g>`);
      }
    }
    if (!paths.length) return nothing;
    return html`<svg part="dependencies" aria-hidden="true" focusable="false"
      style=${styleMap({ '--_lr-gantt-row': String(first), '--_lr-gantt-span': String(height) })}>
      <defs>
        <marker id="gantt-arrow" class="arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 6 3 0 6z"></path></marker>
        <marker id="gantt-arrow-conflict" class="arrow conflict" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 6 3 0 6z"></path></marker>
      </defs>${paths}</svg>`;
  }

  override render(): TemplateResult {
    const label = hostAriaLabel(this) ?? this.localize('ganttLabel');
    const limit = publicCollectionTruncation(this, 'tasks');
    const model = this.model;
    const tasksView = this.view === 'tasks';
    const rows = this.displayRows();
    const empty = model.nodes.size === 0 || rows.length === 0;
    const cursor = this.clampedCursor();
    const { origin, end, units } = this.range;
    const columns = this.visibleColumns;
    const { major, minor } = scaleTiers(this.scale);
    const span = this.renderedSpan();
    const rowPx = this.rowPx();
    const viewportRows = this.viewport.block ? this.viewport.block / rowPx : ESTIMATED_ROWS;
    const window = tasksView
      ? rowWindow({ scrollTop: this.chartScrollTop / rowPx, viewport: Math.max(0, viewportRows - 2), rowSize: 1, count: rows.length, overscan: OVERSCAN, pinned: cursor.row })
      : { start: 0, endExclusive: rows.length };
    const mountedSet = new Set<number>();
    for (let at = window.start; at < window.endExclusive; at += 1) mountedSet.add(at);
    if (tasksView && rows.length) {
      if (cursor.row >= 0 && cursor.row < rows.length) mountedSet.add(cursor.row);
      const draggedId = this.gesture?.node.id ?? this.preview?.node.id;
      const draggedRow = draggedId !== undefined ? this.taskRowIndexById.get(draggedId) : undefined;
      if (draggedRow !== undefined && draggedRow >= 0 && draggedRow < rows.length) mountedSet.add(draggedRow);
    }
    const mounted = [...mountedSet].sort((a, b) => a - b);
    const tops: number[] = [];
    if (!tasksView) (rows as GanttResourceRow[]).reduce((sum, row) => { tops.push(sum); return sum + row.lanes; }, 0);
    const totalRows = tasksView ? rows.length : (rows as GanttResourceRow[]).reduce((sum, row) => sum + row.lanes, 0);
    const now = this.now !== undefined && !this.withoutTodayMarker ? wallOf(this.now, this.offset) : undefined;
    const safeTableLength = sanitizeCssLength(this.tableInlineSize, 'height');
    const tableWidth = safeTableLength ? sanitizeCssDeclarationValue('inline-size', safeTableLength) : undefined;
    const timescaleLabel = this.safeFormatRange(this.format({ year: 'numeric', month: 'short', day: 'numeric' }), origin, Math.max(origin, end - 1));
    return html`<div part="base" @click=${this.dragClick} @keydown=${this.onHostKeyDown} @focusin=${this.onBaseFocusIn} @focusout=${this.onBaseFocusOut}>
      <span class="probe" data-probe="rem" aria-hidden="true"></span>
      ${limit ? html`<p part="limit">${this.limitText(limit.retained, limit.source)}</p>` : nothing}
      ${this.renderHeader()}
      ${empty ? html`<div part="empty"><slot name="empty">${this.localize('noData')}</slot></div>` : html`<div class="frame"
        data-without-table=${this.withoutTable ? 'true' : 'false'}
        style=${styleMap({ '--_lr-gantt-units': String(units), '--_lr-gantt-table': tableWidth, '--_lr-gantt-columns': columns.map(column => column.width ?? 'minmax(0, 1fr)').join(' ') })}>
        <span class="probe" data-probe="unit" aria-hidden="true"></span><span class="probe" data-probe="row" aria-hidden="true"></span>
        <div part="body" @scroll=${this.onScroll} @wheel=${this.onWheel}>
          <div data-grid role=${tasksView ? 'treegrid' : 'grid'} aria-label=${label} aria-rowcount=${rows.length + 1} aria-colcount=${this.columnCount() + 1}
            @keydown=${this.onGridKeyDown} @focusin=${this.onGridFocusIn} @focusout=${this.onGridFocusOut}
            @pointerdown=${this.onPointerDown} @pointermove=${this.onPointerMove} @pointerup=${this.onPointerUp}
            @pointercancel=${this.onPointerCancel} @lostpointercapture=${this.onLostCapture}>
            <div role="row" class="head" aria-rowindex="1">
              <div part="table-header" role="none" data-probe="table">${columns.map((column, col) => html`<div role="columnheader" part="column-header" class=${col === 0 ? 'first' : nothing}
                >${col === 0 && !tasksView ? this.localize('ganttColumnResource') : column.label ?? this.localize(FIELD_KEYS[column.field])}</div>`)}</div>
              <div role="columnheader" part="timescale"><span class="sr-only">${timescaleLabel}</span>
                <div part="timescale-major" aria-hidden="true">${this.renderTicks(major, true, span)}</div>
                <div part="timescale-minor" aria-hidden="true">${this.renderTicks(minor, false, span)}</div>
              </div>
            </div>
            <div part="rows" style=${styleMap({ '--_lr-gantt-count': String(totalRows) })}>
              ${this.renderShading(span)}
              ${now !== undefined && now >= origin && now < end ? html`<span part="today-marker" aria-hidden="true" style=${styleMap({ '--_lr-gantt-at': String(unitOffset(now, origin, this.scale)) })}></span>` : nothing}
              ${tasksView ? this.renderDependencies(rows as GanttRow[], window.start, window.endExclusive) : nothing}
              ${tasksView
                ? repeat(mounted, at => (rows[at] as GanttRow).node.id, at => this.renderTaskRow(rows[at] as GanttRow, at, cursor, columns))
                : repeat(mounted, at => { const id = (rows[at] as GanttResourceRow).id; return id === undefined ? '__unassigned__' : `r:${id}`; }, at => this.renderResourceRow(rows[at] as GanttResourceRow, at, cursor, tops[at]!, span))}
            </div>
          </div>
        </div>
        ${this.withoutTable ? nothing : html`<!-- hit-area-exempt: a thin painted rule; its ::before supplies the full-size pointer target. -->
          <div part="splitter" role="separator" tabindex="0" aria-orientation="vertical"
          aria-label=${this.localize('ganttResizeTable')} aria-valuenow=${Math.round(this.viewport.tablePx)}
          aria-valuemin=${Math.round(this.viewport.inline ? this.tableBounds().min : 0)} aria-valuemax=${Math.round(this.viewport.inline ? this.tableBounds().max : 0)}
          @pointerdown=${this.onSplitterDown} @keydown=${this.onSplitterKeyDown}></div>`}
      </div>`}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-gantt': LyraGantt;
  }
}
