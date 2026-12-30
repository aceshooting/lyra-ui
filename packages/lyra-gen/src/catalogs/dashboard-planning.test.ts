import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardCatalog, dashboardRoleNames, initialCatalog, liveDashboardCatalog, liveDashboardRoles } from '../catalog.js';
import { validateView } from '../runtime.js';
import type { JsonValue, LyraGenNode } from '../types.js';

const PLANNING_ROLES = ['pivot-table', 'kanban', 'gantt', 'scheduler', 'time-strip', 'data-view', 'openapi-viewer'] as const;

const overlay = dashboardCatalog();
const view = (root: LyraGenNode) => ({
  version: '1' as const,
  catalog: { id: overlay.id, version: overlay.version },
  surfaceId: 'planning-test',
  revision: 0,
  root,
});
const accepts = (root: LyraGenNode): void => {
  const result = validateView(view(root), overlay);
  assert.ok(result.ok, `${root.type}: ${JSON.stringify(result.diagnostics)}`);
};
const rejects = (root: LyraGenNode): void => {
  assert.equal(validateView(view(root), overlay).ok, false, `expected reject: ${JSON.stringify(root)}`);
};
const node = (type: string, props: Record<string, JsonValue>, extra: Partial<LyraGenNode> = {}): LyraGenNode => ({
  id: 'n',
  type,
  props,
  ...extra,
});

test('all seven planning and viewer roles exist in full dashboardCatalog and stay out of liveDashboardCatalog', () => {
  for (const role of PLANNING_ROLES) {
    assert.ok(dashboardRoleNames.includes(role), `dashboardRoleNames includes ${role}`);
    assert.ok(Object.hasOwn(overlay.components, role), `dashboardCatalog includes ${role}`);
    assert.equal(Object.hasOwn(initialCatalog.components, role), false, `initialCatalog omits ${role}`);
    assert.equal(Object.hasOwn(liveDashboardCatalog.components, role), false, `liveDashboardCatalog omits ${role}`);
    assert.equal(liveDashboardRoles.includes(role), false, `liveDashboardRoles omits ${role}`);
    const component = overlay.components[role]!;
    assert.ok(component.useWhen && component.examples?.length, `${role} has useWhen and examples`);
    for (const example of component.examples!) accepts(example);
  }
});

test('pivot-table, kanban, gantt, scheduler, time-strip, data-view and openapi-viewer enforce bounded schemas and refuse unsafe members', () => {
  accepts(node('pivot-table', {
    label: 'Sales by region',
    fields: [{ id: 'region', label: 'Region' }, { id: 'amount', label: 'Amount', type: 'number' }],
    measures: [{ id: 'total', aggregation: 'sum', field: 'amount', label: 'Total' }],
    rows: ['region'],
    data: [{ region: 'EU', amount: 120 }, { region: 'US', amount: 180 }],
    sort: { measure: 'total', direction: 'desc' },
  }));
  rejects(node('pivot-table', { label: 'Bad', fields: [], measures: [{ id: 'c', aggregation: 'count' }], data: [] }));
  rejects(node('pivot-table', {
    label: 'Bad',
    fields: [{ id: 'region', accessor: 'x => x' }],
    measures: [{ id: 'c', aggregation: 'count' }],
    data: [],
  }));

  accepts(node('kanban', {
    label: 'Release board',
    columns: [{ id: 'todo', label: 'To do', limit: 5 }, { id: 'done', label: 'Done' }],
    lanes: [{ id: 'core', label: 'Core' }],
    cards: [{ id: 'c1', column: 'todo', lane: 'core', label: 'Ship release' }],
    enforceLimits: true,
  }));
  rejects(node('kanban', { label: 'Empty cols', columns: [], cards: [] }));
  rejects(node('kanban', { label: 'Callback', columns: [{ id: 'a', label: 'A' }], cards: [], renderCard: 'fn' }));

  accepts(node('gantt', {
    accessibleLabel: 'Launch plan',
    tasks: [{ id: 't1', title: 'Design', start: '2026-05-01', end: '2026-05-10', progress: 0.5 }],
    dependencies: [{ from: 't1', to: 't2', type: 'finish-to-start' }],
    resources: [{ id: 'r1', name: 'Platform' }],
    scale: 'week',
    view: 'tasks',
  }));
  rejects(node('gantt', { accessibleLabel: 'No tasks', tasks: [] }));
  rejects(node('gantt', { accessibleLabel: 'Editable forbidden', tasks: [{ id: 't1', title: 'T' }], editable: true }));
  rejects(node('gantt', { accessibleLabel: 'Bad progress', tasks: [{ id: 't1', title: 'T', progress: 2 }] }));

  accepts(node('scheduler', {
    accessibleLabel: 'Team schedule',
    view: 'work-week',
    viewDate: '2026-05-04',
    slotDuration: 30,
    events: [{ id: 'e1', date: '2026-05-04T09:00:00Z', end: '2026-05-04T10:00:00Z', title: 'Standup' }],
  }));
  rejects(node('scheduler', { accessibleLabel: 'Editable forbidden', events: [], editable: true }));
  rejects(node('scheduler', { accessibleLabel: 'Bad slot', events: [], slotDuration: 3 }));

  accepts(node('time-strip', {
    label: 'Pipeline stages',
    min: 0,
    max: 100,
    kinds: [{ kind: 'build', label: 'Build', style: 'solid' }],
    segments: [{ start: 0, end: 40, kind: 'build', shortLabel: 'Build' }],
    marks: [{ value: 40, label: 'Done' }],
    laneMode: 'pack',
  }));
  rejects(node('time-strip', { label: 'Empty segments', segments: [] }));
  rejects(node('time-strip', { label: 'Raw color', segments: [{ start: 0, end: 10, kind: 'a', color: 'red' }] }));

  accepts(node('data-view', {
    label: 'Monthly revenue',
    columns: [{ id: 'month', label: 'Month', type: 'text' }, { id: 'rev', label: 'Revenue', type: 'number' }],
    rows: [{ month: 'Jan', rev: 120 }, { month: 'Feb', rev: 150 }],
    view: 'bar',
    views: ['table', 'bar', 'pie'],
  }));
  rejects(node('data-view', { label: 'No cols', columns: [], rows: [] }));
  rejects(node('data-view', { label: 'Bad view', columns: [{ id: 'a' }], rows: [], view: 'scatter' }));

  accepts(node('openapi-viewer', {
    ariaLabel: 'Orders API',
    spec: { openapi: '3.1.0', info: { title: 'Orders', version: '1.0.0' }, paths: { '/orders': { get: { summary: 'List orders' } } } },
    clients: ['curl', 'fetch'],
  }));
  const spec = { openapi: '3.1.0', servers: [{ url: 'https://api.example.com' }], components: { schemas: { Order: { properties: { id: { type: 'string' } } } } },
    paths: { '/orders': { get: { parameters: [{ name: 'limit', in: 'query' }], responses: { 200: { description: 'Orders' } } } } } };
  accepts(node('openapi-viewer', { ariaLabel: 'Orders API', spec }));
  accepts(node('openapi-viewer', { ariaLabel: 'Path param schema', spec: { paths: { '/orders': { parameters: [{ name: 'id', in: 'path', schema: { type: 'string' } }] } } } }));
  assert.match(overlay.components['openapi-viewer']!.useWhen ?? '', /flat path-level parameter schemas.*inside an operation parameter/u);
  rejects(node('openapi-viewer', { ariaLabel: 'Too deep', spec: { paths: { '/orders': { get: { parameters: [{ schema: { type: 'string' } }] } } } } }));
  rejects(node('openapi-viewer', { ariaLabel: 'Remote src forbidden', src: 'https://evil.example/openapi.json', spec: {} }));
  rejects(node('openapi-viewer', { ariaLabel: 'Fetcher forbidden', spec: {}, operationFetcher: 'fn' }));
});

test('a11y.hidden is stripped from ancestors containing any of the seven focusable roles', () => {
  for (const role of PLANNING_ROLES) {
    const sample = overlay.components[role]!.examples![0]!;
    const result = validateView(view({ id: 'wrap', type: 'stack', a11y: { hidden: true }, children: [sample] }), overlay);
    assert.ok(result.ok, role);
    assert.equal(result.value.root.a11y?.hidden, undefined, `${role}: hidden stripped`);
    assert.ok(result.diagnostics.some(item => item.code === 'a11y.hidden-focus'), `${role}: warning emitted`);
  }
});
