import type { LyraGenComponent, LyraGenNode, LyraGenSchema } from '../types.js';
import { array, boolean, choice, count, documentation, label, number, object, scalar, string } from './shared.js';

/**
 * Full-dashboard planning, analytical data-view and OpenAPI viewer roles.
 * Kept outside `liveDashboardCatalog` so lean live-chat bundles never pull these heavy components.
 */
const example = (id: string, type: string, props: Record<string, unknown>): LyraGenNode => ({ id, type, props } as LyraGenNode);
const identity: LyraGenSchema = { type: 'string', minLength: 1, maxLength: 128 };
const epochOrNumber: LyraGenSchema = { type: 'number', minimum: -9e12, maximum: 9e12 };
const isoOrEpoch: LyraGenSchema = { anyOf: [string(64), epochOrNumber] };
const openScalarRecord: LyraGenSchema = {
  type: 'object',
  properties: {},
  additionalProperties: scalar,
  maxProperties: 32,
  propertyNames: { type: 'string', maxLength: 128 },
};
const firstDayOfWeek = choice('auto', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat');

/** Bounded plain JSON document for embedded OpenAPI specs; remote `src` URLs stay forbidden. */
function boundedSpecValue(depth: number): LyraGenSchema {
  const leaf: LyraGenSchema = { anyOf: [string(2048), number, boolean, { type: 'null' }] };
  if (depth <= 0) return leaf;
  const inner = boundedSpecValue(depth - 1);
  return {
    anyOf: [
      leaf,
      array(inner, 100),
      { type: 'object', properties: {}, additionalProperties: inner, maxProperties: 100, propertyNames: { type: 'string', maxLength: 128 } },
    ],
  };
}

const pivotField = object({
  id: identity,
  label,
  type: choice('string', 'number', 'date'),
  order: choice('asc', 'desc', 'source'),
}, ['id']);

const pivotMeasure = object({
  id: identity,
  aggregation: choice('sum', 'count', 'avg', 'min', 'max', 'distinct'),
  field: identity,
  label,
}, ['id', 'aggregation']);

const pivotSort: LyraGenSchema = {
  anyOf: [
    object({ measure: identity, direction: choice('asc', 'desc') }, ['measure', 'direction']),
    { type: 'null' },
  ],
};

const kanbanColumn = object({ id: identity, label, limit: count(1000) }, ['id', 'label']);
const kanbanLane = object({ id: identity, label }, ['id', 'label']);
const kanbanCard = object({
  id: identity,
  column: identity,
  lane: identity,
  label,
  description: string(512),
  disabled: boolean,
}, ['id', 'column', 'label']);

const ganttTask = object({
  id: identity,
  title: label,
  start: isoOrEpoch,
  end: isoOrEpoch,
  milestone: boolean,
  parent: identity,
  resourceId: identity,
  progress: { type: 'number', minimum: 0, maximum: 1 },
  collapsed: boolean,
  critical: boolean,
}, ['id', 'title']);

const ganttDependency = object({
  from: identity,
  to: identity,
  type: choice('finish-to-start', 'start-to-start', 'finish-to-finish', 'start-to-finish'),
}, ['from', 'to']);

const ganttResource = object({ id: identity, name: label }, ['id', 'name']);

const schedulerEvent = object({
  id: identity,
  date: isoOrEpoch,
  end: isoOrEpoch,
  title: label,
  allDay: boolean,
}, ['date', 'title']);

const timeStripKind = object({
  kind: identity,
  label,
  style: choice('solid', 'outline', 'pattern'),
  height: { type: 'number', minimum: 0, maximum: 1 },
}, ['kind']);

const timeStripSegment = object({
  start: number,
  end: number,
  kind: identity,
  label: string(256),
  shortLabel: string(64),
}, ['start', 'end', 'kind']);

const timeStripEdge = object({ start: number, end: number, label: string(128) }, ['start', 'end']);
const timeStripAnnotation = object({ start: number, end: number, label: string(128) }, ['start', 'end', 'label']);
const timeStripMark = object({ value: number, label: string(128) }, ['value']);
const timeStripTick = object({ value: number, label: string(128) }, ['value', 'label']);

const dataViewKind = choice('table', 'bar', 'pie');
const dataViewColumn = object({
  id: identity,
  label,
  type: choice('text', 'number'),
  additive: boolean,
}, ['id']);

export const dashboardPlanningRoles: Readonly<Record<string, LyraGenComponent>> = Object.freeze({
  'pivot-table': {
    tag: 'lr-pivot-table',
    properties: {
      label,
      fields: { ...array(pivotField, 32), minItems: 1 } as LyraGenSchema,
      measures: { ...array(pivotMeasure, 16), minItems: 1 } as LyraGenSchema,
      rows: array(identity, 8),
      columns: array(identity, 8),
      data: array(openScalarRecord, 500),
      sort: pivotSort,
      withBuilder: boolean,
      maxRenderedRows: count(500, 1),
      maxRenderedColumns: count(100, 1),
    },
    required: ['label', 'fields', 'measures', 'data'],
    accessibleName: { required: true, properties: ['label'] },
    minimumBlockSize: '14rem',
    useWhen: 'Cross-tabulate up to 500 plain records across row and column dimensions with sum, count, average, min, max or distinct aggregations.',
    examples: [example('pivot', 'pivot-table', {
      label: 'Revenue by region and quarter',
      fields: [{ id: 'region', label: 'Region' }, { id: 'quarter', label: 'Quarter' }, { id: 'amount', label: 'Amount', type: 'number' }],
      measures: [{ id: 'total', aggregation: 'sum', field: 'amount', label: 'Total' }],
      rows: ['region'],
      columns: ['quarter'],
      data: [{ region: 'EU', quarter: 'Q1', amount: 420 }, { region: 'US', quarter: 'Q1', amount: 510 }],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-pivot-table.js'),
    documentation: documentation('lr-pivot-table'),
  },
  kanban: {
    tag: 'lr-kanban',
    properties: {
      label,
      columns: { ...array(kanbanColumn, 20), minItems: 1 } as LyraGenSchema,
      lanes: array(kanbanLane, 20),
      cards: array(kanbanCard, 200),
      enforceLimits: boolean,
      disabled: boolean,
    },
    required: ['label', 'columns', 'cards'],
    accessibleName: { required: true, properties: ['label'] },
    minimumBlockSize: '14rem',
    useWhen: 'Display up to 200 work items organised by status columns and optional swimlanes, with optional work-in-progress column limits.',
    examples: [example('board-tasks', 'kanban', {
      label: 'Sprint board',
      columns: [{ id: 'todo', label: 'To do', limit: 5 }, { id: 'doing', label: 'In progress', limit: 3 }, { id: 'done', label: 'Done' }],
      cards: [{ id: 'card-1', column: 'doing', label: 'Review telemetry pipeline' }, { id: 'card-2', column: 'done', label: 'Publish API docs' }],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-kanban.js'),
    documentation: documentation('lr-kanban'),
  },
  gantt: {
    tag: 'lr-gantt',
    properties: {
      accessibleLabel: label,
      tasks: { ...array(ganttTask, 200), minItems: 1 } as LyraGenSchema,
      dependencies: array(ganttDependency, 200),
      resources: array(ganttResource, 50),
      view: choice('tasks', 'resources'),
      scale: choice('hour', 'day', 'week', 'month', 'quarter', 'year'),
      rangeStart: string(64),
      rangeEnd: string(64),
      firstDayOfWeek,
      withoutDependencies: boolean,
      withoutHeader: boolean,
      withoutTable: boolean,
      withoutTodayMarker: boolean,
      withoutNonWorkingDays: boolean,
    },
    required: ['accessibleLabel', 'tasks'],
    accessibleName: { required: true, properties: ['accessibleLabel'] },
    minimumBlockSize: '16rem',
    useWhen: 'Show a read-only project schedule of up to 200 tasks, milestones, progress and dependencies across time or resources.',
    examples: [example('roadmap', 'gantt', {
      accessibleLabel: 'Release schedule',
      scale: 'week',
      tasks: [
        { id: 'design', title: 'Design review', start: '2026-05-01', end: '2026-05-08', progress: 1 },
        { id: 'build', title: 'Implementation', start: '2026-05-08', end: '2026-05-22', progress: 0.4 },
      ],
      dependencies: [{ from: 'design', to: 'build', type: 'finish-to-start' }],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-gantt.js'),
    documentation: documentation('lr-gantt'),
  },
  scheduler: {
    tag: 'lr-scheduler',
    properties: {
      accessibleLabel: label,
      events: array(schedulerEvent, 250),
      view: choice('day', 'week', 'work-week'),
      viewDate: string(64),
      dayStartHour: count(23),
      dayEndHour: count(24, 1),
      businessHoursStart: count(23),
      businessHoursEnd: count(24, 1),
      slotDuration: count(120, 5),
      firstDayOfWeek,
      withoutHeader: boolean,
      withoutNavigation: boolean,
      withoutNowIndicator: boolean,
    },
    required: ['accessibleLabel', 'events'],
    accessibleName: { required: true, properties: ['accessibleLabel'] },
    minimumBlockSize: '16rem',
    useWhen: 'Show up to 250 timed or all-day events on a day, week or work-week time grid.',
    examples: [example('schedule', 'scheduler', {
      accessibleLabel: 'On-call schedule',
      view: 'work-week',
      viewDate: '2026-05-04',
      events: [{ id: 'ev-1', date: '2026-05-04T09:00:00Z', end: '2026-05-04T10:30:00Z', title: 'Incident review' }],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-scheduler.js'),
    documentation: documentation('lr-scheduler'),
  },
  'time-strip': {
    tag: 'lr-time-strip',
    properties: {
      label,
      min: number,
      max: number,
      kinds: array(timeStripKind, 16),
      segments: { ...array(timeStripSegment, 250), minItems: 1 } as LyraGenSchema,
      marks: array(timeStripMark, 32),
      ticks: array(timeStripTick, 32),
      bands: array(timeStripEdge, 32),
      annotations: array(timeStripAnnotation, 32),
      bandLabel: string(128),
      bandPlacement: choice('top', 'bottom'),
      laneMode: choice('single', 'pack'),
      markLabelPlacement: choice('none', 'top', 'bottom'),
      summary: string(512),
      table: choice('disclosure', 'hidden', 'none'),
      withEmptyAxis: boolean,
      withoutLegend: boolean,
    },
    required: ['label', 'segments'],
    accessibleName: { required: true, properties: ['label'] },
    minimumBlockSize: '6rem',
    useWhen: 'Plot up to 250 continuous intervals, stages or shifts along a numeric axis with optional marks, bands and packed lanes.',
    examples: [example('stages', 'time-strip', {
      label: 'Build pipeline phases',
      min: 0,
      max: 120,
      kinds: [{ kind: 'compile', label: 'Compile', style: 'solid' }, { kind: 'test', label: 'Test', style: 'pattern' }],
      segments: [{ start: 0, end: 45, kind: 'compile', shortLabel: 'Compile' }, { start: 45, end: 110, kind: 'test', shortLabel: 'Test' }],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-time-strip.js'),
    documentation: documentation('lr-time-strip'),
  },
  'data-view': {
    tag: 'lr-data-view',
    properties: {
      label,
      sublabel: string(256),
      columns: { ...array(dataViewColumn, 16), minItems: 1 } as LyraGenSchema,
      rows: array(openScalarRecord, 500),
      view: dataViewKind,
      views: array(dataViewKind, 3),
      labelColumn: { anyOf: [identity, { type: 'null' }] },
      valueColumn: { anyOf: [identity, { type: 'null' }] },
      maxSlices: count(12, 2),
      withoutExport: boolean,
    },
    required: ['label', 'columns', 'rows'],
    accessibleName: { required: true, properties: ['label'] },
    minimumBlockSize: '14rem',
    useWhen: 'Present up to 500 records with a built-in view switcher across table, bar chart and pie chart representations.',
    examples: [example('revenue-view', 'data-view', {
      label: 'Revenue by channel',
      columns: [{ id: 'channel', label: 'Channel', type: 'text' }, { id: 'revenue', label: 'Revenue', type: 'number' }],
      rows: [{ channel: 'Direct', revenue: 420 }, { channel: 'Partner', revenue: 280 }],
      view: 'table',
      views: ['table', 'bar', 'pie'],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-data-view.js'),
    documentation: documentation('lr-data-view'),
  },
  'openapi-viewer': {
    tag: 'lr-openapi-viewer',
    properties: {
      ariaLabel: label,
      spec: boundedSpecValue(6),
      clients: array(string(64), 12),
    },
    required: ['ariaLabel', 'spec'],
    displayData: ['spec'],
    accessibleName: { required: true, properties: ['ariaLabel'] },
    minimumBlockSize: '16rem',
    useWhen: 'Render an inline OpenAPI JSON specification at most six containers deep, the spec itself included: servers, endpoints, parameter names, flat path-level parameter schemas, response codes and flat component schemas fit; a schema inside an operation parameter, request or response does not. Never pass remote src URLs.',
    examples: [example('api-doc', 'openapi-viewer', {
      ariaLabel: 'Billing API reference',
      spec: { openapi: '3.1.0', info: { title: 'Billing API', version: '1.0.0' }, paths: { '/invoices': { get: { summary: 'List invoices' } } } },
      clients: ['curl', 'fetch'],
    })],
    load: () => import('@aceshooting/lyra-ui/components/lr-openapi-viewer.js'),
    documentation: documentation('lr-openapi-viewer'),
  },
} satisfies Record<string, LyraGenComponent>);
