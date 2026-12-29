import { html, nothing, type TemplateResult } from 'lit';
import { guard } from 'lit/directives/guard.js';
import { repeat } from 'lit/directives/repeat.js';
import { bdi } from '../../../internal/bidi.js';
import { DAY_MS } from '../../../internal/calendar-event-time.js';
import { calendarIcon, chevronIcon, minusIcon, plusIcon } from '../../../internal/icons.js';
import { getListFormat } from '../../../internal/intl-cache.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { sanitizeCssColor, sanitizeCssDeclarationValue } from '../../../internal/safe-css.js';
import { repeatWindow } from '../../../internal/keyed-window.js';
import { styleMap } from '../../../internal/style-map.js';
import { readOwnString } from '../../../internal/time-records.js';
import { scaleTiers, TIME_SCALE_UNITS } from './time-scale.js';
import { unitOffset } from './gantt-layout.js';
import {
  dependencyConflict,
  rowKey,
  type GanttEdge,
  type GanttModel,
  type GanttNode,
  type GanttResourceRow,
  type GanttRow,
  type IndexedTaskRows,
  type Placement,
  type PlacementPreview,
} from './gantt-model.js';
import {
  durationText,
  progressPercent,
  rangeText,
  renderDependencies,
  renderShading,
  renderTicks,
  timescaleText,
  wallText,
  type GanttTimeline,
} from './gantt-timeline.js';

/** `'tasks'`: the task tree; `'resources'`: one row per resource with its tasks packed into lanes. */
export type LyraGanttView = 'tasks' | 'resources';

/** Time-axis zoom level: the unit of the minor timescale ticks. */
export type LyraGanttScale = 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';

/** @deprecated Use `LyraGanttScale`. */
export type GanttScale = LyraGanttScale;

/** Built-in table column fields. */
export type LyraGanttColumnField = 'title' | 'start' | 'end' | 'duration' | 'progress' | 'resource';

/** @deprecated Use `LyraGanttColumnField`. */
export type GanttColumnField = LyraGanttColumnField;

export interface LyraGanttColumn {
  readonly field: LyraGanttColumnField;
  /** Header text; defaults to the localized field name. */
  readonly label?: string;
  /** CSS length of the column; defaults to an even share. */
  readonly width?: string;
}

/** @deprecated Use `LyraGanttColumn`. */
export type GanttColumn = LyraGanttColumn;

/** A grid position: a row index and a column (table columns, then the timeline cell). */
export interface GanttCursor {
  readonly row: number;
  readonly col: number;
  /** Resource view: the bar focused inside the timeline cell. */
  readonly bar?: string;
}

export const sameGanttCursor = (a: GanttCursor, b: GanttCursor): boolean =>
  a.row === b.row && a.col === b.col && a.bar === b.bar;

const FIELDS: readonly GanttColumnField[] = ['title', 'start', 'end', 'duration', 'progress', 'resource'];

export const DEFAULT_GANTT_COLUMNS: readonly GanttColumn[] = Object.freeze([
  Object.freeze({ field: 'title' }),
  Object.freeze({ field: 'start' }),
  Object.freeze({ field: 'end' }),
]);

const GANTT_FIELD_KEYS = {
  title: 'ganttColumnTask',
  start: 'ganttColumnStart',
  end: 'ganttColumnEnd',
  duration: 'ganttColumnDuration',
  progress: 'ganttColumnProgress',
  resource: 'ganttColumnResource',
} as const;

const TYPE_KEYS = {
  'finish-to-start': 'ganttFinishToStart',
  'start-to-start': 'ganttStartToStart',
  'finish-to-finish': 'ganttFinishToFinish',
  'start-to-finish': 'ganttStartToFinish',
} as const;

/** The messages that the helpers of this component look up through its `localize`. The closed set keeps
 *  other messages out of the default strings of the component. */
export type GanttMessageKey =
  | 'ganttBlocks'
  | 'ganttCancelled'
  | 'ganttCollapse'
  | 'ganttColumnDuration'
  | 'ganttColumnEnd'
  | 'ganttColumnProgress'
  | 'ganttColumnResource'
  | 'ganttColumnStart'
  | 'ganttColumnTask'
  | 'ganttDependencyConflict'
  | 'ganttDependsOn'
  | 'ganttExpand'
  | 'ganttFinishToFinish'
  | 'ganttFinishToStart'
  | 'ganttMilestoneLabel'
  | 'ganttMoved'
  | 'ganttPickedUp'
  | 'ganttProgress'
  | 'ganttProgressChanged'
  | 'ganttReassigned'
  | 'ganttResizeTable'
  | 'ganttResized'
  | 'ganttStartToFinish'
  | 'ganttStartToStart'
  | 'ganttSummaryLabel'
  | 'ganttTaskLabel'
  | 'ganttToday'
  | 'ganttUnassigned'
  | 'ganttUnscheduled'
  | 'ganttZoomIn'
  | 'ganttZoomOut';

export type GanttLocalizeFn = (
  key: GanttMessageKey,
  values?: Record<string, string | number>,
) => string;

function sanitizeColumnWidth(value: string | undefined): string | undefined {
  if (value === undefined || value.includes('!')) return undefined;
  return sanitizeCssDeclarationValue('grid-template-columns', value);
}

export function normalizeGanttColumns(value: unknown): GanttColumn[] {
  const columns: GanttColumn[] = [];
  const seen = new Set<string>();
  for (const column of Array.isArray(value) ? (value as unknown[]) : []) {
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
  if (!columns.length) return [...DEFAULT_GANTT_COLUMNS];
  const title = columns.findIndex(column => column.field === 'title');
  if (title < 0) return [{ field: 'title' }, ...columns.slice(0, 5)];
  return [columns[title]!, ...columns.filter((_, index) => index !== title)];
}

const DEPENDENCY_LIST_SEP_CACHE_LIMIT = 64;
const dependencyListSepCache = new Map<string, string | null>();
let lastListFormatCtor: unknown = Intl.ListFormat;

/** Joins independent dependency clauses using locale-appropriate punctuation (preserving `; ` for
 *  Latin/comma-separated locales whose clauses already contain commas, while adopting native
 *  punctuation such as Arabic `؛ ` or CJK `；` for non-Latin locales). */
function formatDependencyList(locale: string, items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (Intl.ListFormat !== lastListFormatCtor) {
    lastListFormatCtor = Intl.ListFormat;
    dependencyListSepCache.clear();
  }
  let cached = dependencyListSepCache.get(locale);
  if (cached !== undefined) {
    dependencyListSepCache.delete(locale);
    dependencyListSepCache.set(locale, cached);
  } else {
    const listFormat = getListFormat(locale, { style: 'short', type: 'unit' });
    const separator = listFormat.formatToParts(['a', 'b']).find(part => part.type === 'literal')?.value ?? ', ';
    cached = separator.includes('،') ? '؛ ' : separator.includes('、') || separator.includes('，') ? '；' : separator.trim() === ',' ? '; ' : null;
    if (dependencyListSepCache.size >= DEPENDENCY_LIST_SEP_CACHE_LIMIT) {
      const oldest = dependencyListSepCache.keys().next().value;
      if (oldest !== undefined) dependencyListSepCache.delete(oldest);
    }
    dependencyListSepCache.set(locale, cached);
  }
  if (cached !== null) return items.join(cached);
  return getListFormat(locale, { style: 'short', type: 'unit' }).format(items);
}

export function formatGanttTaskLabel(
  locale: string,
  localize: GanttLocalizeFn,
  node: GanttNode,
  placement: Placement,
): string {
  const title = node.title;
  if (node.start === undefined) {
    return getListFormat(locale, { style: 'short', type: 'unit' }).format([title, localize('ganttUnscheduled')]);
  }
  if (node.milestone) {
    return localize('ganttMilestoneLabel', { title, date: wallText(locale, placement.start, node.allDay) });
  }
  const values = {
    title,
    range: rangeText(locale, placement.start, placement.end, node.allDay),
    progress: localize('ganttProgress', { percent: progressPercent(locale, placement.progress) }),
  };
  return localize(node.children.length ? 'ganttSummaryLabel' : 'ganttTaskLabel', values);
}

function isGanttEdgeConflict(
  model: GanttModel,
  edge: GanttEdge,
  placementOf: (node: GanttNode) => Placement,
): boolean {
  const from = model.nodes.get(edge.from)!;
  const to = model.nodes.get(edge.to)!;
  if (from.start === undefined || to.start === undefined) return false;
  return dependencyConflict(edge.type, placementOf(from), placementOf(to));
}

export function formatGanttDependencyText(
  locale: string,
  localize: GanttLocalizeFn,
  model: GanttModel,
  byTask: ReadonlyMap<string, GanttEdge[]>,
  id: string,
  withoutDependencies: boolean,
  placementOf: (node: GanttNode) => Placement,
): string {
  if (withoutDependencies) return '';
  const nodes = model.nodes;
  const clauses = (byTask.get(id) ?? []).map((edge) => {
    const other = nodes.get(edge.from === id ? edge.to : edge.from)!;
    const text = localize(edge.to === id ? 'ganttDependsOn' : 'ganttBlocks', {
      title: other.title,
      type: localize(TYPE_KEYS[edge.type]),
    });
    return isGanttEdgeConflict(model, edge, placementOf)
      ? localize('ganttDependencyConflict', { dependency: text })
      : text;
  });
  return formatDependencyList(locale, clauses);
}

export function formatGanttCellText(
  locale: string,
  localize: GanttLocalizeFn,
  node: GanttNode,
  field: GanttColumnField,
  placement: Placement,
  resourceNames: ReadonlyMap<string, string>,
): string {
  if (node.start === undefined && field !== 'title' && field !== 'resource') {
    return field === 'start' ? localize('ganttUnscheduled') : '';
  }
  switch (field) {
    case 'start': return wallText(locale, placement.start, node.allDay);
    case 'end': return wallText(locale, node.allDay && !node.milestone ? Math.max(placement.start, placement.end - DAY_MS) : placement.end, node.allDay);
    case 'duration': return durationText(locale, node, placement);
    case 'progress': return progressPercent(locale, placement.progress);
    case 'resource': return placement.resourceId === undefined ? '' : resourceNames.get(placement.resourceId) ?? placement.resourceId;
    default: return node.title;
  }
}

export interface GanttBarRenderContext {
  readonly scale: GanttScale;
  readonly range: GanttTimeline;
  readonly editable: boolean;
  readonly selectedId: string;
  readonly withoutDependencies: boolean;
  readonly pending: ReadonlyMap<string, Placement>;
  readonly previewNodeId: string | undefined;
  readonly byTask: ReadonlyMap<string, GanttEdge[]>;
  readonly placementOf: (node: GanttNode) => Placement;
  readonly barStyle: (node: GanttNode) => Record<string, string | undefined>;
  readonly taskLabel: (node: GanttNode, placement: Placement) => string;
  readonly dependencyText: (id: string) => string;
  readonly onBarClick: (node: GanttNode) => void;
}

export function renderGanttHeader(params: {
  readonly withoutHeader: boolean;
  readonly scale: GanttScale;
  readonly localize: GanttLocalizeFn;
  readonly onZoom: (direction: -1 | 1) => void;
  readonly onToday: () => void;
}): TemplateResult | typeof nothing {
  if (params.withoutHeader) return nothing;
  const index = TIME_SCALE_UNITS.indexOf(params.scale);
  return html`<div part="header">
    <slot name="start"></slot>
    <div part="toolbar">
      <button part="zoom-out-button" type="button" aria-label=${params.localize('ganttZoomOut')} ?disabled=${index >= TIME_SCALE_UNITS.length - 1}
        @click=${() => params.onZoom(1)}><span part="button-glyph">${minusIcon()}</span></button>
      <button part="zoom-in-button" type="button" aria-label=${params.localize('ganttZoomIn')} ?disabled=${index <= 0}
        @click=${() => params.onZoom(-1)}><span part="button-glyph">${plusIcon()}</span></button>
      <button part="today-button" type="button" aria-label=${params.localize('ganttToday')}
        @click=${params.onToday}><span part="button-glyph">${calendarIcon()}</span><span class="label">${params.localize('ganttToday')}</span></button>
    </div>
    <slot name="end"></slot>
  </div>`;
}

export function renderGanttBar(
  ctx: GanttBarRenderContext,
  node: GanttNode,
  focusable: boolean,
  lane = 0,
): TemplateResult | typeof nothing {
  if (node.start === undefined) return nothing;
  const { origin, end } = ctx.range;
  const placement = ctx.placementOf(node);
  // Only the paint is bounded. Keep the full placement for requests and descriptions,
  // and keep the keyboard target even when the whole task lies outside the timeline.
  const first = Math.max(origin, placement.start);
  const last = Math.min(end, placement.end);
  const point = placement.start === placement.end;
  const outside = point ? first !== placement.start || first >= end : last <= first;
  const duration = placement.end - placement.start;
  const completed = duration * placement.progress - (first - placement.start);
  const progress = last > first ? Math.max(0, Math.min(1, completed / (last - first))) : placement.progress;
  const pending = ctx.pending.has(node.id);
  const previewing = ctx.previewNodeId === node.id;
  const summary = node.children.length > 0;
  const selected = node.id === ctx.selectedId;
  const describedBy = ctx.withoutDependencies || !ctx.byTask.has(node.id) ? undefined : `gantt-deps-${node.order}`;
  const style = {
    ...ctx.barStyle(node),
    '--_lr-gantt-at': String(outside ? 0 : unitOffset(first, origin, ctx.scale)),
    '--_lr-gantt-length': String(outside ? 0 : unitOffset(last, first, ctx.scale)),
    '--_lr-gantt-progress': String(progress),
    '--_lr-gantt-lane': String(lane),
  };
  let parts = node.milestone ? 'milestone' : 'bar';
  if (summary) parts += ' bar-summary';
  if (node.critical) parts += ' bar-critical';
  if (pending || previewing) parts += ' bar-pending';
  if (selected) parts += ' bar-selected';
  const handles = ctx.editable && !summary && !node.milestone && !outside;
  // hit-area-exempt: a bar's box is its time span; its handles carry the minimum hit area.
  return html`<div part=${parts} role="button" data-bar=${node.id} tabindex=${focusable ? '0' : '-1'}
    aria-label=${ctx.taskLabel(node, placement)} aria-describedby=${describedBy ?? nothing}
    aria-pressed=${selected ? 'true' : 'false'}
    data-pending=${pending ? 'true' : nothing} data-preview=${previewing ? 'true' : nothing}
    ?data-outside=${outside} ?data-at-end=${last === end}
    style=${styleMap(style)}
    @click=${() => ctx.onBarClick(node)}
    @keyup=${(event: KeyboardEvent) => { if (event.key === ' ' && ctx.editable) event.preventDefault(); }}
  >${node.milestone ? nothing : html`<span part="progress" aria-hidden="true"></span>`}<span part="bar-label" aria-hidden="true">${bdi(node.title)}</span>${
    handles && first === placement.start ? html`<span part="resize-handle-start" data-handle="start" aria-hidden="true"></span>` : nothing}${
    handles && last === placement.end ? html`<span part="resize-handle-end" data-handle="end" aria-hidden="true"></span>` : nothing}${
    handles ? html`<span part="progress-handle" data-handle="progress" aria-hidden="true"></span>` : nothing}${
    describedBy ? html`<span id=${describedBy} class="sr-only">${ctx.dependencyText(node.id)}</span>` : nothing}</div>`;
}

export function renderGanttTaskRow(params: {
  readonly row: GanttRow;
  readonly index: number;
  readonly cursor: GanttCursor;
  readonly columns: readonly GanttColumn[];
  readonly selectedId: string;
  readonly tableHidden: boolean;
  readonly lastCol: number;
  readonly localize: GanttLocalizeFn;
  readonly cellText: (node: GanttNode, field: GanttColumnField) => string;
  readonly renderBar: (node: GanttNode, focusable: boolean, lane?: number) => TemplateResult | typeof nothing;
  readonly onToggle: (node: GanttNode, expanded: boolean) => void;
  readonly onFocusCursor: (cursor: GanttCursor) => void;
}): TemplateResult {
  const { row, index, cursor, columns, selectedId, tableHidden, lastCol } = params;
  const { node } = row;
  const selected = node.id === selectedId;
  const stop = (col: number) => (cursor.row === index && cursor.col === col ? '0' : '-1');
  const toggle = row.expanded === undefined ? nothing : html`<span part="toggle" aria-hidden="true" data-expanded=${row.expanded ? 'true' : 'false'}
    title=${params.localize(row.expanded ? 'ganttCollapse' : 'ganttExpand', { title: node.title })}
    @click=${(event: Event) => { event.stopPropagation(); params.onToggle(node, !row.expanded); }}>${chevronIcon()}</span>`;
  return html`<div role="row" part=${selected ? 'row row-selected' : 'row'} data-row=${index} aria-rowindex=${index + 2}
    aria-level=${row.level} aria-setsize=${row.setSize} aria-posinset=${row.posInSet}
    aria-expanded=${row.expanded === undefined ? nothing : row.expanded ? 'true' : 'false'} aria-selected=${selected ? 'true' : 'false'}
    data-unscheduled=${node.start === undefined ? 'true' : nothing}
    style=${styleMap({ '--_lr-gantt-row': String(index), '--_lr-gantt-depth': String(row.level - 1) })}>
    <div part="table" role="none">${columns.map((column, col) => col === 0
      ? html`<div role="rowheader" part="row-header" data-col="0" tabindex=${tableHidden ? nothing : stop(0)}
          @click=${() => params.onFocusCursor({ row: index, col: 0 })}>${toggle}<span class="title">${bdi(node.title)}</span></div>`
      : html`<div role="gridcell" part="cell" data-col=${col} tabindex=${stop(col)}>${params.cellText(node, column.field)}</div>`)}</div>
    <div role="gridcell" part="chart" data-col=${lastCol} tabindex=${node.start === undefined ? stop(lastCol) : nothing}
      >${params.renderBar(node, cursor.row === index && cursor.col === lastCol)}</div>
  </div>`;
}

export function renderGanttResourceRow(params: {
  readonly row: GanttResourceRow;
  readonly index: number;
  readonly cursor: GanttCursor;
  readonly top: number;
  readonly span: { readonly from: number; readonly to: number };
  readonly activeBarId: string | undefined;
  readonly tableHidden: boolean;
  readonly lastCol: number;
  readonly placementOf: (node: GanttNode) => Placement;
  readonly renderBar: (node: GanttNode, focusable: boolean, lane?: number) => TemplateResult | typeof nothing;
  readonly onFocusCursor: (cursor: GanttCursor) => void;
}): TemplateResult {
  const { row, index, cursor, top, span, activeBarId, tableHidden, lastCol } = params;
  const inCell = cursor.row === index && cursor.bar !== undefined;
  const tasks = row.tasks.filter(entry => {
    if (entry.node.id === cursor.bar || entry.node.id === activeBarId) return true;
    const placement = params.placementOf(entry.node);
    return placement.end >= span.from && placement.start <= span.to;
  });
  return html`<div role="row" part="row" data-row=${index} aria-rowindex=${index + 2}
    style=${styleMap({ '--_lr-gantt-top': String(top), '--_lr-gantt-lanes': String(row.lanes) })}>
    <div part="table" role="none"><div role="rowheader" part="row-header" data-col="0" tabindex=${tableHidden ? nothing : cursor.row === index && cursor.col === 0 ? '0' : '-1'}
      @click=${() => params.onFocusCursor({ row: index, col: 0 })}><span class="title">${bdi(row.name)}</span></div></div>
    <div role="gridcell" part="chart" data-col=${lastCol} tabindex=${cursor.row === index && cursor.col === lastCol && !inCell ? '0' : '-1'}>
      ${Array.from({ length: row.lanes }, (_, lane) => html`<span part="lane" aria-hidden="true" style=${styleMap({ '--_lr-gantt-lane': String(lane) })}></span>`)}
      ${repeat(tasks, entry => entry.node.id, entry => params.renderBar(entry.node, inCell && cursor.bar === entry.node.id, entry.lane))}
    </div>
  </div>`;
}

export function resolveGanttBarStyle(
  node: GanttNode,
  isServer: boolean,
  resolveForeground: (background: string) => string | undefined,
): Record<string, string | undefined> {
  const background = node.color ? sanitizeCssColor(node.color) : undefined;
  const explicit = node.textColor ? sanitizeCssColor(node.textColor) : undefined;
  const foreground = explicit ?? (background && !isServer ? resolveForeground(background) : undefined);
  return { '--_lr-gantt-fill': background, '--_lr-gantt-ink': foreground };
}

export interface GanttFrameRenderParams {
  readonly label: string;
  readonly tasksView: boolean;
  readonly scale: GanttScale;
  readonly locale: string;
  readonly timeline: GanttTimeline;
  readonly span: { readonly from: number; readonly to: number };
  readonly columns: readonly GanttColumn[];
  readonly columnCount: number;
  readonly rows: readonly (GanttRow | GanttResourceRow)[];
  readonly mounted: readonly number[];
  readonly tops: readonly number[];
  readonly totalRows: number;
  readonly window: { readonly start: number; readonly endExclusive: number };
  readonly taskRowsEntry: IndexedTaskRows;
  readonly byTask: ReadonlyMap<string, GanttEdge[]>;
  readonly pending: ReadonlyMap<string, Placement>;
  readonly preview: PlacementPreview | undefined;
  readonly cursor: GanttCursor;
  readonly now: number | undefined;
  readonly tableWidth: string | undefined;
  readonly withoutTable: boolean;
  readonly withoutDependencies: boolean;
  readonly withoutNonWorkingDays: boolean;
  readonly tablePx: number;
  readonly tableMin: number;
  readonly tableMax: number;
  readonly localize: GanttLocalizeFn;
  readonly renderTaskRow: (row: GanttRow, index: number, cursor: GanttCursor, columns: readonly GanttColumn[]) => TemplateResult;
  readonly renderResourceRow: (row: GanttResourceRow, index: number, cursor: GanttCursor, top: number, span: { readonly from: number; readonly to: number }) => TemplateResult;
  readonly onScroll: () => void;
  readonly onWheel: (event: WheelEvent) => void;
  readonly onGridKeyDown: (event: KeyboardEvent) => void;
  readonly onGridFocusIn: (event: FocusEvent) => void;
  readonly onGridFocusOut: () => void;
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly onPointerMove: (event: PointerEvent) => void;
  readonly onPointerUp: (event: PointerEvent) => void;
  readonly onPointerLeave: (event: PointerEvent) => void;
  readonly onPointerCancel: (event: PointerEvent) => void;
  readonly onSplitterDown: (event: PointerEvent) => void;
  readonly onSplitterKeyDown: (event: KeyboardEvent) => void;
}

/** Computes mounted row indices (including pinned cursor/dragged rows) and resource-lane row offsets. */
export function computeGanttRowMetrics(
  tasksView: boolean,
  rows: readonly (GanttRow | GanttResourceRow)[],
  window: { readonly start: number; readonly endExclusive: number },
  cursorRow: number,
  draggedRow: number | undefined,
): { readonly mounted: number[]; readonly tops: number[]; readonly totalRows: number } {
  const mounted: number[] = [];
  for (let at = window.start; at < window.endExclusive; at += 1) mounted.push(at);
  if (tasksView && rows.length) {
    const insertPinned = (row: number | undefined): void => {
      if (row === undefined || row < 0 || row >= rows.length) return;
      if (row >= window.start && row < window.endExclusive) return;
      let idx = 0;
      while (idx < mounted.length && mounted[idx]! < row) idx += 1;
      if (mounted[idx] !== row) mounted.splice(idx, 0, row);
    };
    insertPinned(cursorRow);
    insertPinned(draggedRow);
  }
  const tops: number[] = [];
  const totalRows = tasksView
    ? rows.length
    : (rows as readonly GanttResourceRow[]).reduce((sum, row) => { tops.push(sum); return sum + row.lanes; }, 0);
  return { mounted, tops, totalRows };
}

export function renderGanttFrame(params: GanttFrameRenderParams): TemplateResult {
  const { timeline, span, columns, rows, mounted, tops, totalRows, window: rowWin, cursor, now } = params;
  const { origin, end, units } = timeline;
  const { major, minor } = scaleTiers(params.scale);
  const timescaleLabel = timescaleText(params.locale, timeline);
  return html`<div class="frame"
    data-without-table=${params.withoutTable ? 'true' : 'false'}
    style=${styleMap({ '--_lr-gantt-units': String(units), '--_lr-gantt-table': params.tableWidth, '--_lr-gantt-columns': columns.map(column => column.width ?? 'minmax(0, 1fr)').join(' ') })}>
    <span class="probe" data-probe="unit" aria-hidden="true"></span><span class="probe" data-probe="row" aria-hidden="true"></span>
    <div part="body" @scroll=${params.onScroll} @wheel=${params.onWheel}>
      <div data-grid role=${params.tasksView ? 'treegrid' : 'grid'} aria-label=${params.label} aria-rowcount=${rows.length + 1} aria-colcount=${params.columnCount + 1}
        @keydown=${params.onGridKeyDown} @focusin=${params.onGridFocusIn} @focusout=${params.onGridFocusOut}
        @pointerdown=${params.onPointerDown} @pointermove=${params.onPointerMove} @pointerup=${params.onPointerUp}
        @pointerleave=${params.onPointerLeave} @pointercancel=${params.onPointerCancel} @lostpointercapture=${params.onPointerCancel}>
        <div role="row" class="head" aria-rowindex="1">
          <div part="table-header" role="none" data-probe="table">${columns.map((column, col) => html`<div role="columnheader" part="column-header" class=${col === 0 ? 'first' : nothing}
            >${col === 0 && !params.tasksView ? params.localize('ganttColumnResource') : column.label ?? params.localize(GANTT_FIELD_KEYS[column.field])}</div>`)}</div>
          <div role="columnheader" part="timescale"><span class="sr-only">${timescaleLabel}</span>
            ${guard([timeline, span.from, span.to, params.scale, params.locale], () => html`<div part="timescale-major" aria-hidden="true">${renderTicks(timeline, span, major, true, params.locale)}</div>
            <div part="timescale-minor" aria-hidden="true">${renderTicks(timeline, span, minor, false, params.locale)}</div>`)}
          </div>
        </div>
        <div part="rows" style=${styleMap({ '--_lr-gantt-count': String(totalRows) })}>
          ${guard([timeline, span.from, span.to, params.locale, params.withoutNonWorkingDays], () => renderShading(timeline, span, params.locale, params.withoutNonWorkingDays))}
          ${now !== undefined && now >= origin && now < end ? html`<span part="today-marker" aria-hidden="true" style=${styleMap({ '--_lr-gantt-at': String(unitOffset(now, origin, params.scale)) })}></span>` : nothing}
          ${guard([timeline, rowWin.start, rowWin.endExclusive, params.taskRowsEntry, params.byTask, params.pending, params.preview, params.withoutDependencies, params.tasksView], () =>
            params.tasksView && !params.withoutDependencies && rowWin.endExclusive > rowWin.start
              ? renderDependencies(timeline, rowWin, params.taskRowsEntry, params.byTask, params.pending, params.preview) : nothing)}
          ${params.tasksView
            // A new entry in each gap keeps a row past it in place while the window moves.
            ? repeatWindow(mounted.flatMap((at, index) => index && at - mounted[index - 1]! > 1 ? [-1, at] : [at]),
              at => at < 0 ? Symbol() : rowKey(rows[at]),
              at => at < 0 ? nothing : params.renderTaskRow(rows[at] as GanttRow, at, cursor, columns))
            : repeat(mounted, at => rowKey(rows[at]), at => params.renderResourceRow(rows[at] as GanttResourceRow, at, cursor, tops[at]!, span))}
        </div>
      </div>
      ${params.withoutTable ? nothing
        // hit-area-exempt: a thin painted rule; its ::before supplies the full-size pointer target.
        : html`<div class="splitter-track"><div class="splitter-anchor">
          <div part="splitter" role="separator" tabindex="0" aria-orientation="vertical"
            aria-label=${params.localize('ganttResizeTable')} aria-valuenow=${Math.round(params.tablePx)}
            aria-valuemin=${Math.round(params.tableMin)} aria-valuemax=${Math.round(params.tableMax)}
            @pointerdown=${params.onSplitterDown} @keydown=${params.onSplitterKeyDown}></div>
        </div></div>`}
    </div>
  </div>`;
}
