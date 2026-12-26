import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { serveMapWorker } from '../../../lyra-ui/test/map-worker.js';
import { setReducedMotion } from '../../../lyra-ui/test/wtr-media.js';
// The grid-format case renders under de-DE; the German catalog supplies the view's own strings there.
import '@aceshooting/lyra-translations/de.js';
import { dashboardCatalog, initialCatalog, liveDashboardCatalog, mapCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenCatalog, LyraGenNode, LyraGenView } from '../../src/types.js';
import { chartExtraRoles } from '../../src/catalogs/charts-extra.js';
import { technicalAnswerRoles } from '../../src/catalogs/answers-technical.js';
import { richAnswerRoles } from '../../src/catalogs/answers-rich.js';
import { answerMediaRoles } from '../../src/catalogs/answers-media.js';

interface UpdatingElement extends HTMLElement { readonly updateComplete: Promise<boolean> }
const overlay = dashboardCatalog();
/** Chart, technical and rich roles have their own conformance suites, each asserting a scenario per role. */
const ownSuites = new Set([...Object.keys(chartExtraRoles), ...Object.keys(technicalAnswerRoles), ...Object.keys(richAnswerRoles), ...Object.keys(answerMediaRoles)]);
const overlayRoles = Object.keys(overlay.components).filter(role => !Object.hasOwn(initialCatalog.components, role) && !ownSuites.has(role));

/** Authored independently of the reviewed examples; every overlay role needs one (checked below). */
const scenarios: Readonly<Record<string, LyraGenNode>> = {
  board: { id: 'subject', type: 'board', children: [{ id: 'child', type: 'panel', props: { label: 'Details' } }] },
  'metric-row': { id: 'subject', type: 'metric-row', children: [{ id: 'stat-child', type: 'stat', props: { label: 'Visits', value: '12' } }] },
  panel: { id: 'subject', type: 'panel', props: { label: 'Disk usage' }, children: [{ id: 'panel-text', type: 'text', text: '86% used across 4 volumes.' }] },
  'tile-map': { id: 'subject', type: 'tile-map', props: { label: 'Regional sales', regions: [{ code: 'FR', value: 22 }, { code: 'LU', value: 45 }], withDataTable: true } },
  gauge: { id: 'subject', type: 'gauge', props: { label: 'Disk usage', value: 86, min: 0, max: 100, valueText: '86%', thresholds: [{ at: 0, variant: 'success' }, { at: 70, variant: 'warning' }, { at: 85, variant: 'danger' }] } },
  sparkline: { id: 'subject', type: 'sparkline', props: { label: 'Error rate this week', values: [3, 2, 4, 1, 0, 2, 1], mark: 'bar', trend: 'negative' } },
  'progress-bar': { id: 'subject', type: 'progress-bar', props: { label: 'Backfill progress', value: 65, max: 100, withValue: true, variant: 'brand' } },
  'progress-ring': { id: 'subject', type: 'progress-ring', props: { label: 'Checks passed', value: 7, max: 9 } },
  'budget-meter': { id: 'subject', type: 'budget-meter', props: { label: 'API calls this month', used: 8200, limit: 10000, unit: 'calls' } },
  'number-ticker': { id: 'subject', type: 'number-ticker', props: { value: 0.42, type: 'percent', maximumFractionDigits: 1 } },
  funnel: { id: 'subject', type: 'funnel', props: { label: 'Checkout funnel', stages: [{ label: 'Cart', value: 500 }, { label: 'Shipping', value: 310 }, { label: 'Paid', value: 205 }], comparison: [{ label: 'Cart', value: 450 }, { label: 'Shipping', value: 300 }, { label: 'Paid', value: 190 }], comparisonLabel: 'Last week' } },
  'poll-status': { id: 'subject', type: 'poll-status', props: { active: true, nextInMs: 15000 } },
  tabs: { id: 'subject', type: 'tabs', props: { label: 'Service views' }, children: [
    { id: 'latency-tab', type: 'tab', slot: 'nav', props: { panel: 'latency' }, text: 'Latency' },
    { id: 'errors-tab', type: 'tab', slot: 'nav', props: { panel: 'errors' }, text: 'Errors' },
    { id: 'latency-panel', type: 'tab-panel', props: { name: 'latency' }, children: [{ id: 'latency-text', type: 'text', text: 'Median 120 ms.' }] },
    { id: 'errors-panel', type: 'tab-panel', props: { name: 'errors' }, children: [{ id: 'errors-text', type: 'text', text: 'No errors today.' }] },
  ] },
  tab: { id: 'tab-parent', type: 'tabs', props: { label: 'Single view' }, children: [
    { id: 'subject', type: 'tab', slot: 'nav', props: { panel: 'only' }, text: 'Only view' },
    { id: 'only-panel', type: 'tab-panel', props: { name: 'only' }, children: [{ id: 'only-text', type: 'text', text: 'Content.' }] },
  ] },
  'tab-panel': { id: 'panel-parent', type: 'tabs', props: { label: 'Panel view' }, children: [
    { id: 'panel-tab', type: 'tab', slot: 'nav', props: { panel: 'main' }, text: 'Main' },
    { id: 'subject', type: 'tab-panel', props: { name: 'main' }, children: [{ id: 'main-text', type: 'text', text: 'Main content.' }] },
  ] },
  details: { id: 'subject', type: 'details', props: { summary: 'Data sources', open: true }, children: [{ id: 'sources-text', type: 'text', text: 'Billing export and usage logs.' }] },
  timeline: { id: 'subject', type: 'timeline', props: { label: 'Deployment history', ordered: true }, children: [
    { id: 'deploy-1', type: 'timeline-item', props: { timestamp: '2026-11-18T10:00:00Z' }, text: 'Version 4 deployed' },
    { id: 'deploy-2', type: 'timeline-item', props: { timestamp: '2026-11-21T15:30:00Z', variant: 'warning' }, text: 'Rollback started' },
  ] },
  'timeline-item': { id: 'item-parent', type: 'timeline', props: { label: 'Single event' }, children: [{ id: 'subject', type: 'timeline-item', props: { timestamp: '2026-11-22T12:00:00Z', variant: 'success' }, text: 'Audit passed' }] },
  'series-chart': { id: 'subject', type: 'series-chart', props: { label: 'Requests and errors', type: 'line', area: true, labels: ['08:00', '09:00', '10:00'], datasets: [{ label: 'Requests', data: [120, 180, 150] }, { label: 'Errors', data: [2, null, 4], axis: 'y2' }], yLabel: 'Requests', y2Label: 'Errors', withDataTable: true } },
  treemap: { id: 'subject', type: 'treemap', props: { label: 'Storage by team', nodes: [{ id: 'eng', label: 'Engineering', children: [{ id: 'eng-logs', label: 'Logs', value: 30 }, { id: 'eng-builds', label: 'Builds', value: 20 }] }, { id: 'ops', label: 'Operations', value: 25 }] } },
  sankey: { id: 'subject', type: 'sankey', props: { label: 'Ticket routing', nodes: [{ id: 'new', label: 'New' }, { id: 'triage', label: 'Triage' }, { id: 'done', label: 'Resolved' }], links: [{ source: 'new', target: 'triage', value: 40 }, { source: 'triage', target: 'done', value: 32 }] } },
  heatmap: { id: 'subject', type: 'heatmap', props: { label: 'Requests by weekday and hour', valueLabel: 'Requests', data: { kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed'], colLabels: ['00', '06', '12', '18'], values: [[2, 8, 20, 11], [3, 9, 22, 10], [1, 7, 19, 12]] } } },
  'data-grid': { id: 'subject', type: 'data-grid', props: { label: 'Open incidents', columns: [{ field: 'c0', label: 'Incident', sortable: true }, { field: 'c1', label: 'Severity' }, { field: 'c2', label: 'Age (h)', sortable: true, align: 'end' }], data: [{ c0: 'INC-12', c1: 'High', c2: 5 }, { c0: 'INC-13', c1: 'Low', c2: 30 }] } },
  'time-range': { id: 'subject', type: 'time-range', props: { min: 0, max: 30, start: 7, end: 14, step: 1, startLabel: 'First day', endLabel: 'Last day' } },
  'filter-bar': { id: 'subject', type: 'filter-bar', props: { label: 'Incident filters', filters: [{ filterId: 'severity', label: 'Severity', type: 'select', options: [{ value: 'high', label: 'High' }, { value: 'low', label: 'Low' }] }], value: { severity: 'high' } } },
  'format-number': { id: 'subject', type: 'format-number', props: { value: 0.256, type: 'percent', maximumFractionDigits: 1 } },
  'format-date': { id: 'subject', type: 'format-date', props: { date: '2026-11-20T14:30:00Z', dateStyle: 'long' } },
  'relative-time': { id: 'subject', type: 'relative-time', props: { date: '2026-11-20T14:30:00Z', numeric: 'auto' } },
  'format-bytes': { id: 'subject', type: 'format-bytes', props: { value: 3221225472, decimals: 1 } },
  callout: { id: 'subject', type: 'callout', props: { heading: 'Data freshness', variant: 'warning' }, text: 'Billing figures lag by one day.' },
  tag: { id: 'subject', type: 'tag', props: { variant: 'success' }, text: 'Healthy' },
  chip: { id: 'subject', type: 'chip', props: { selected: true }, text: 'Team: Platform' },
  rating: { id: 'subject', type: 'rating', props: { label: 'Customer satisfaction', value: 4, max: 5 } },
  kbd: { id: 'subject', type: 'kbd', props: { keys: 'Shift+R' } },
  divider: { id: 'subject', type: 'divider', props: { orientation: 'horizontal' } },
  avatar: { id: 'subject', type: 'avatar', props: { label: 'Morgan Lee', initials: 'ML' } },
  'avatar-group': { id: 'subject', type: 'avatar-group', props: { label: 'On-call engineers', max: 2 }, children: [
    { id: 'a1', type: 'avatar', props: { label: 'Morgan Lee', initials: 'ML' } },
    { id: 'a2', type: 'avatar', props: { label: 'Sam Ortiz', initials: 'SO' } },
    { id: 'a3', type: 'avatar', props: { label: 'Kai Chen', initials: 'KC' } },
  ] },
  accordion: { id: 'subject', type: 'accordion', props: { mode: 'single-collapsible' }, children: [
    { id: 'q1', type: 'accordion-item', props: { label: 'Why did costs rise?', expanded: true }, children: [{ id: 'q1-text', type: 'text', text: 'Storage grew after the backfill.' }] },
    { id: 'q2', type: 'accordion-item', props: { label: 'What changes next month?' }, children: [{ id: 'q2-text', type: 'text', text: 'Reserved capacity starts.' }] },
  ] },
  'accordion-item': { id: 'item-parent', type: 'accordion', props: {}, children: [{ id: 'subject', type: 'accordion-item', props: { label: 'Assumptions', expanded: true }, children: [{ id: 'assumption', type: 'text', text: 'Prices fixed at list.' }] }] },
  tree: { id: 'subject', type: 'tree', props: { label: 'Org units', data: [{ id: 'eng', label: 'Engineering', expanded: true, children: [{ id: 'web', label: 'Web', children: [{ id: 'web-ui', label: 'UI' }] }] }, { id: 'ops', label: 'Operations' }] } },
  'box-plot': { id: 'subject', type: 'box-plot', props: { label: 'Build time by runner (min)', labels: ['Small', 'Large'], datasets: [{ label: 'Builds', data: [{ min: 4, q1: 6, median: 7, q3: 9, max: 15 }, { min: 2, q1: 3, median: 4, q3: 5, max: 8 }] }], withDataTable: true } },
  histogram: { id: 'subject', type: 'histogram', props: { label: 'Response sizes (KB)', values: [2, 3, 3, 4, 8, 9, 9, 10, 15, 22], bins: 5, xLabel: 'KB', yLabel: 'Responses' } },
  'scatter-chart': { id: 'subject', type: 'scatter-chart', props: { label: 'Queue depth against wait time', xLabel: 'Depth', yLabel: 'Wait (s)', datasets: [{ label: 'Workers', points: [{ x: 1, y: 0.5 }, { x: 4, y: 2.2 }, { x: 9, y: 6.1 }] }] } },
  'period-picker': { id: 'subject', type: 'period-picker', props: { ariaLabel: 'Reporting period', value: 'month:2026-11', min: '2025-01-01', granularities: 'year month week' } },
  'description-list': { id: 'subject', type: 'description-list', props: { items: [{ label: 'Owner', value: 'Platform team' }, { label: 'Hosts', value: 42 }, { label: 'Source', value: 'Billing export', align: 'end' }] } },
  'format-duration': { id: 'subject', type: 'format-duration', props: { value: 93784, display: 'long', maxUnits: 2 } },
  'histogram-core': { id: 'subject', type: 'histogram-core', props: { label: 'Response times (ms)', values: [80, 95, 120, 130, 180, 240, 410], bins: 4, zones: [{ from: 0, color: 'var(--lr-color-success)' }, { from: 200, color: 'var(--lr-color-danger)' }], withDataTable: true } },
  'word-cloud': { id: 'subject', type: 'word-cloud', props: { words: [{ text: 'timeout', weight: 9 }, { text: 'billing', weight: 5 }, { text: 'login', weight: 3 }] } },
  'pivot-table': { id: 'subject', type: 'pivot-table', props: { label: 'Sales by region', fields: [{ id: 'region', label: 'Region' }, { id: 'quarter', label: 'Quarter' }, { id: 'amount', label: 'Amount', type: 'number' }], measures: [{ id: 'total', aggregation: 'sum', field: 'amount', label: 'Total' }], rows: ['region'], columns: ['quarter'], data: [{ region: 'EU', quarter: 'Q1', amount: 120 }, { region: 'US', quarter: 'Q1', amount: 180 }] } },
  kanban: { id: 'subject', type: 'kanban', props: { label: 'Release board', columns: [{ id: 'todo', label: 'To do', limit: 5 }, { id: 'done', label: 'Done' }], cards: [{ id: 'c1', column: 'todo', label: 'Review release notes' }, { id: 'c2', column: 'done', label: 'Tag release' }] } },
  gantt: { id: 'subject', type: 'gantt', props: { accessibleLabel: 'Migration plan', scale: 'week', tasks: [{ id: 't1', title: 'Audit', start: '2026-05-01', end: '2026-05-07', progress: 1 }, { id: 't2', title: 'Cutover', start: '2026-05-07', end: '2026-05-14', progress: 0.5 }], dependencies: [{ from: 't1', to: 't2', type: 'finish-to-start' }] } },
  scheduler: { id: 'subject', type: 'scheduler', props: { accessibleLabel: 'Maintenance calendar', view: 'work-week', viewDate: '2026-05-04', events: [{ id: 'e1', date: '2026-05-04T09:00:00Z', end: '2026-05-04T10:00:00Z', title: 'Database backup' }] } },
  'time-strip': { id: 'subject', type: 'time-strip', props: { label: 'Deploy stages', min: 0, max: 100, kinds: [{ kind: 'build', label: 'Build', style: 'solid' }, { kind: 'verify', label: 'Verify', style: 'pattern' }], segments: [{ start: 0, end: 40, kind: 'build', shortLabel: 'Build' }, { start: 40, end: 90, kind: 'verify', shortLabel: 'Verify' }] } },
  'data-view': { id: 'subject', type: 'data-view', props: { label: 'Orders by channel', columns: [{ id: 'channel', label: 'Channel', type: 'text' }, { id: 'orders', label: 'Orders', type: 'number' }], rows: [{ channel: 'Direct', orders: 42 }, { channel: 'Partner', orders: 28 }], view: 'table', views: ['table', 'bar', 'pie'] } },
  'openapi-viewer': { id: 'subject', type: 'openapi-viewer', props: { ariaLabel: 'Orders API', spec: { openapi: '3.1.0', info: { title: 'Orders API', version: '1.0.0' }, paths: { '/orders': { get: { summary: 'List orders' } } } }, clients: ['curl', 'fetch'] } },
  'waterfall-chart': { id: 'subject', type: 'waterfall-chart', props: { label: 'ARR bridge', steps: [{ id: 'open', label: 'Open', value: 1000, kind: 'total' }, { id: 'new', label: 'New', value: 300 }, { id: 'churn', label: 'Churn', value: -120 }, { id: 'close', label: 'Close', value: 1180, kind: 'total' }] } },
  'flame-graph': { id: 'subject', type: 'flame-graph', props: { label: 'Trace profile', unit: 'ms', data: { id: 'root', name: 'run', value: 250, children: [{ id: 'a', name: 'plan', value: 90 }, { id: 'b', name: 'exec', value: 160 }] } } },
  'log-viewer': { id: 'subject', type: 'log-viewer', props: { label: 'Service logs', entries: [{ id: 'e1', timestamp: '2026-11-24T09:00:00Z', level: 'info', source: 'api', message: 'Started' }, { id: 'e2', timestamp: '2026-11-24T09:01:00Z', level: 'error', source: 'api', message: 'Timeout' }] } },
  'diagram-viewer': { id: 'subject', type: 'diagram-viewer', props: { label: 'Pipeline', format: 'flowchart', code: 'flowchart TD\n  A[Build] --> B[Test]' } },
  barcode: { id: 'subject', type: 'barcode', props: { label: 'SKU barcode', format: 'code128', value: 'SKU-4201' } },
  masonry: { id: 'subject', type: 'masonry', props: { label: 'Highlights', minColumnWidth: 200 }, children: [{ id: 'm1', type: 'card', children: [{ id: 'm1-t', type: 'text', text: 'Card one' }] }, { id: 'm2', type: 'card', children: [{ id: 'm2-t', type: 'text', text: 'Card two' }] }] },
  'comment-thread': { id: 'subject', type: 'comment-thread', props: { label: 'Review notes', comments: [{ id: 'c1', author: 'Ada', body: 'Looks clean.' }, { id: 'c2', parentId: 'c1', author: 'Grace', body: 'Approved.' }] } },
  'tree-select': { id: 'subject', type: 'tree-select', props: { label: 'Team', nodes: [{ id: 'eng', label: 'Engineering', children: [{ id: 'fe', label: 'Frontend' }] }], value: 'fe' } },
  'search-query-input': { id: 'subject', type: 'search-query-input', props: { label: 'Query', value: 'status:open', facets: [{ key: 'status', label: 'Status', options: [{ value: 'open' }, { value: 'closed' }] }] } },
  'key-value-input': { id: 'subject', type: 'key-value-input', props: { label: 'Headers', entries: [{ id: 'h1', key: 'x-region', value: 'eu' }] } },
  'transfer-list': { id: 'subject', type: 'transfer-list', props: { label: 'Columns', items: [{ value: 'a', label: 'Region' }, { value: 'b', label: 'Revenue' }], value: ['a'] } },
};

function findSubject(node: LyraGenNode): LyraGenNode {
  if (node.id === 'subject') return node;
  for (const child of node.children ?? []) { const found = findSubject(child); if (found.id === 'subject') return found; }
  return node;
}

async function mount(root: LyraGenNode, catalog: LyraGenCatalog = overlay, dir: 'ltr' | 'rtl' = 'ltr'): Promise<{ host: LyraGenViewElement; subject: UpdatingElement }> {
  const document: LyraGenView = { version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'dashboard-qualification', revision: 0, root };
  const wrapper = await fixture<HTMLDivElement>(html`<div dir=${dir}><lr-gen-view .catalog=${catalog} .document=${document}></lr-gen-view></div>`);
  const host = wrapper.querySelector<LyraGenViewElement>('lr-gen-view')!;
  await waitUntil(() => host.status === 'ready' || host.status === 'error', 'Dashboard role settled', { timeout: 5000 });
  expect(host.status).to.equal('ready');
  const subject = host.shadowRoot!.querySelector<UpdatingElement>('[data-gen-id="subject"]');
  expect(subject !== null).to.equal(true);
  await subject!.updateComplete;
  return { host, subject: subject! };
}

describe('dashboard overlay rendered qualification', () => {
  it('lays out equal metrics and one-, two- and full-column panels from the board allocation', async () => {
    const root: LyraGenNode = { id: 'subject', type: 'board', children: [
      { id: 'metrics', type: 'metric-row', children: [
        { id: 'visits', type: 'stat', props: { label: 'Visits', value: '12' } },
        { id: 'events', type: 'stat', props: { label: 'Events', value: '20' } },
        { id: 'alerts', type: 'stat', props: { label: 'Alerts', value: '6' } },
      ] },
      { id: 'narrow', type: 'panel', props: { label: 'Summary', span: 1 } },
      { id: 'wide', type: 'panel', props: { label: 'Incidents', span: 2 }, children: [{
        id: 'issues', type: 'table', props: {
          caption: 'Incidents',
          columns: ['Date', 'Source', 'Status', 'Priority', 'Owner'].map((label, index) => ({ key: `c${index}`, label })),
          rows: [{ c0: 'Monday', c1: 'Service', c2: 'Open', c3: 'Low', c4: 'Team' }],
        },
      }] },
      { id: 'full', type: 'panel', props: { label: 'All activity', span: 'full' } },
    ] };
    for (const dir of ['ltr', 'rtl'] as const) {
      const { host, subject } = await mount(root, liveDashboardCatalog, dir);
      expect(Object.hasOwn(host.elementForNode('wide')!, 'span')).to.equal(false);
      const rect = (id: string) => host.elementForNode(id)!.getBoundingClientRect();
      const bounds = () => subject.getBoundingClientRect();
      host.style.inlineSize = '940px';
      expect(rect('metrics').width).to.be.closeTo(bounds().width, 1);
      expect(rect('visits').width).to.be.closeTo(rect('events').width, 1);
      expect(rect('visits').top).to.be.closeTo(rect('events').top, 1);
      expect(rect('alerts').width).to.be.closeTo(rect('events').width, 1);
      expect(rect('alerts').top).to.be.closeTo(rect('events').top, 1);
      expect(rect('wide').top).to.be.closeTo(rect('narrow').top, 1);
      expect(rect('wide').width).to.be.greaterThan(2 * rect('narrow').width);
      expect(rect('full').width).to.be.closeTo(bounds().width, 1);

      host.style.inlineSize = '650px';
      expect(rect('wide').top).to.be.at.least(rect('narrow').bottom);
      expect(rect('wide').width).to.be.closeTo(bounds().width, 1);
      expect(rect('narrow').width).to.be.lessThan(bounds().width);

      host.style.inlineSize = '320px';
      for (const id of ['metrics', 'narrow', 'wide', 'full']) {
        expect(rect(id).width).to.be.closeTo(bounds().width, 1);
      }
      expect(rect('alerts').top).to.be.at.least(rect('events').bottom);
      expect(rect('wide').top).to.be.at.least(rect('narrow').bottom);

      const current = host.document!;
      const wide = host.elementForNode('wide')!;
      host.style.inlineSize = '940px';
      host.document = { ...current, revision: current.revision + 1, root: {
        ...root, children: root.children!.map(node => node.id === 'wide' ? { ...node, props: { label: 'Incidents', span: 1 } } : node),
      } };
      await host.updateComplete;
      expect(host.elementForNode('wide') === wide).to.equal(true);
      expect(rect('wide').width).to.be.closeTo(rect('narrow').width, 1);
    }
  });

  it('wraps a generated Bar List label through host view styles and restores component defaults', async () => {
    const { host, subject } = await mount({ id: 'subject', type: 'bar-list', props: {
      label: 'Top pages',
      items: [{ label: 'A customer-facing page with a long display title', value: 42 }],
    } });
    host.style.inlineSize = '640px';
    const label = subject.shadowRoot!.querySelector('[part="label"]')!;
    const original = getComputedStyle(label).whiteSpace;
    const wrapped = new CSSStyleSheet();
    wrapped.replaceSync('[data-gen-type="bar-list"]::part(label) { white-space: normal; }');
    host.viewStyles = [wrapped, wrapped];
    await host.updateComplete;
    expect(getComputedStyle(label).whiteSpace).to.equal('normal');
    expect(host.shadowRoot!.adoptedStyleSheets.filter(sheet => sheet === wrapped).length).to.equal(1);

    const preserve = new CSSStyleSheet();
    host.shadowRoot!.adoptedStyleSheets = [...host.shadowRoot!.adoptedStyleSheets, preserve];
    const replacement = new CSSStyleSheet();
    replacement.replaceSync('[data-gen-type="bar-list"]::part(label) { white-space: pre-line; }');
    host.viewStyles = [replacement];
    await host.updateComplete;
    expect(getComputedStyle(label).whiteSpace).to.equal('pre-line');
    expect(host.shadowRoot!.adoptedStyleSheets.includes(preserve)).to.equal(true);
    expect(host.shadowRoot!.adoptedStyleSheets.includes(wrapped)).to.equal(false);
    expect(host.elementForNode('subject') === subject).to.equal(true);

    const parent = host.parentElement!;
    host.remove();
    parent.append(host);
    await host.updateComplete;
    expect(getComputedStyle(label).whiteSpace).to.equal('pre-line');

    host.viewStyles = [];
    await host.updateComplete;
    expect(getComputedStyle(label).whiteSpace).to.equal(original);
  });

  it('filters a generated grid from a search field with its retrieval modes hidden', async () => {
    const root: LyraGenNode = { id: 'root', type: 'stack', children: [
      { id: 'subject', type: 'search', props: { label: 'Filter colors', query: '', withoutMode: true }, bindings: { query: '/filter' } },
      { id: 'colors', type: 'data-grid', props: {
        label: 'Colors', columns: [{ field: 'c0', label: 'Color' }], data: [{ c0: 'Red' }, { c0: 'Blue' }],
      }, reads: { searchTerm: '/filter' } },
    ] };
    const { host, subject } = await mount(root);
    expect(subject.shadowRoot!.querySelector('[part="mode"]') === null).to.equal(true);
    const grid = host.shadowRoot!.querySelector<UpdatingElement & { filteredCount: number }>('[data-gen-id="colors"]')!;
    const field = subject.shadowRoot!.querySelector<UpdatingElement>('[part="query"]')!;
    await field.updateComplete;
    const input = field.shadowRoot!.querySelector('input')!;
    expect(grid.filteredCount).to.equal(2);
    input.value = 'blue';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await waitUntil(() => grid.filteredCount === 1 && grid.shadowRoot!.querySelector('[part~="row"]')?.textContent?.includes('Blue') === true,
      'The input filters the rendered rows');
  });

  it('formats generated grid number columns in the view locale and sorts them by the raw value', async () => {
    const document: LyraGenView = { version: '1', catalog: { id: overlay.id, version: overlay.version }, surfaceId: 'grid-format', revision: 0, root: { id: 'orders', type: 'data-grid', props: {
      label: 'Orders',
      columns: [{ field: 'c0', label: 'Order', width: 200 }, { field: 'c1', label: 'Total', sortable: true, format: { kind: 'number', style: 'currency', currency: 'EUR', currencyKey: 'c2' } }],
      data: [{ c0: 'B', c1: 10, c2: 'USD' }, { c0: 'A', c1: 9.5 }, { c0: 'C', c1: -2.25 }, { c0: 'D', c1: 100 }],
    } } };
    const parent = await fixture<HTMLElement>(html`<section lang="de-DE"><lr-gen-view .catalog=${overlay} .document=${document}></lr-gen-view></section>`);
    const host = parent.querySelector<LyraGenViewElement>('lr-gen-view')!;
    await waitUntil(() => host.status === 'ready', 'Grid rendered', { timeout: 5000 });
    type Grid = UpdatingElement & { sort: readonly { id: string; desc: boolean }[]; getProcessedRows(): readonly Record<string, unknown>[] };
    const grid = host.elementForNode('orders') as Grid;
    await grid.updateComplete;
    const currency = (value: number, code: string): string => new Intl.NumberFormat('de-DE', { style: 'currency', currency: code }).format(value);
    await waitUntil(() => grid.shadowRoot!.querySelectorAll('[part~="row"]').length === 4, 'Rows rendered');
    const text = grid.shadowRoot!.textContent!.replace(/\s+/gu, ' ');
    for (const expected of [currency(10, 'USD'), currency(9.5, 'EUR'), currency(-2.25, 'EUR'), currency(100, 'EUR')]) expect(text).to.include(expected.replace(/\s+/gu, ' '));
    grid.sort = [{ id: 'c1', desc: false }];
    await grid.updateComplete;
    expect(grid.getProcessedRows().map(row => row['c0'])).to.deep.equal(['C', 'A', 'B', 'D']);
    grid.sort = [{ id: 'c1', desc: true }];
    await grid.updateComplete;
    expect(grid.getProcessedRows().map(row => row['c0'])).to.deep.equal(['D', 'B', 'A', 'C']);
  });

  it('forwards matrix label widths while preserving the default gutter', async () => {
    const data = { kind: 'matrix', rowLabels: ['Luxembourg and surrounding towns'], colLabels: ['Mon'], values: [[9]] };
    for (const width of [undefined, 'auto', 96.5] as const) {
      const props = { label: 'Temperature', data, ...(width === undefined ? {} : { rowLabelWidth: width }) };
      const { subject } = await mount({ id: 'subject', type: 'heatmap', props });
      const heatmap = subject as UpdatingElement & { rowLabelWidth?: number | 'auto'; matrixGeometry?: { padLeft: number } };
      heatmap.style.inlineSize = '600px';
      expect(heatmap.rowLabelWidth).to.equal(width);
      await waitUntil(() => {
        const gutter = heatmap.matrixGeometry?.padLeft;
        return width === 'auto' ? gutter !== undefined && gutter > 60 && gutter <= 240 : gutter === (width ?? 60);
      }, 'Matrix row gutter follows the generated property');
    }
  });

  it('opens a generated warning in the live dashboard catalog with sibling content', async () => {
    const { subject } = await mount({ id: 'root', type: 'stack', children: [
      { id: 'summary', type: 'text', text: 'Regional results' },
      { id: 'subject', type: 'alert', props: { variant: 'warning' }, text: 'One source has incomplete data.' },
    ] }, liveDashboardCatalog);
    const base = subject.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => !base.hidden && base.getBoundingClientRect().height > 0, 'Generated warning is visible');
    expect(subject.textContent).to.include('One source has incomplete data.');
  });

  it('fits bounded rounded heatmap cells and paints sparse column labels in the live catalog', async () => {
    const data = {
      kind: 'matrix', rowLabels: ['Traffic'],
      colLabels: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'],
      values: [Array.from({ length: 12 }, (_, index) => index + 1)],
    };
    type Heatmap = UpdatingElement & {
      fitToWidth: boolean;
      colLabelInterval: number;
      matrixGeometry?: { cellSize: number; cellRadius?: number };
    };
    const { subject: plain } = await mount({ id: 'subject', type: 'heatmap', props: { label: 'Traffic', data } }, liveDashboardCatalog);
    const unchanged = plain as Heatmap;
    expect(unchanged.fitToWidth).to.equal(false);
    expect(unchanged.colLabelInterval).to.equal(1);
    await waitUntil(() => unchanged.matrixGeometry?.cellSize === 22, 'Default geometry uses the fixed cell size');
    expect(unchanged.matrixGeometry?.cellRadius).to.equal(undefined);

    const { subject } = await mount({ id: 'subject', type: 'heatmap', props: {
      label: 'Traffic', data, fitToWidth: true, minCellSize: 20, maxCellSize: 28, cellRadius: 4, colLabelInterval: 3,
    } }, liveDashboardCatalog);
    const fitted = subject as Heatmap;
    fitted.style.inlineSize = '288px';
    await waitUntil(() => fitted.matrixGeometry?.cellSize === 20, 'Narrow allocation reaches the requested floor');
    expect(fitted.matrixGeometry?.cellRadius).to.equal(4);

    const canvas = fitted.shadowRoot!.querySelector<HTMLCanvasElement>('canvas[part="canvas"]')!;
    const context = canvas.getContext('2d')!;
    const fillText = context.fillText.bind(context);
    const painted = new Set<string>();
    context.fillText = (...args) => { painted.add(args[0]); fillText(...args); };
    try {
      fitted.style.inlineSize = '630px';
      await waitUntil(() => fitted.matrixGeometry?.cellSize === 28 && painted.has('J'), 'Wide allocation reaches the cap and paints column labels');
      expect(data.colLabels.filter(label => painted.has(label))).to.deep.equal(['A', 'D', 'G', 'J']);
    } finally {
      Reflect.deleteProperty(context, 'fillText');
    }
  });

  it('renders formatted ranking values and treemap table cells with the view locale', async () => {
    const format = { style: 'currency', currency: 'EUR' };
    const catalog = overlay;
    for (const role of ['bar-list', 'treemap']) {
      const props: NonNullable<LyraGenNode['props']> = role === 'bar-list'
        ? { label: 'Spend', format, items: [{ label: 'Compute', value: 12.5 }] }
        : { label: 'Spend', format, withDataTable: true, nodes: [{ id: 'compute', label: 'Compute', value: 12.5 }] };
      const document: LyraGenView = {
        version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: 'spend', revision: 0,
        root: { id: 'subject', type: role, props },
      };
      const host = await fixture<LyraGenViewElement>(html`<lr-gen-view lang="en" .catalog=${catalog}
        .document=${document}></lr-gen-view>`);
      await waitUntil(() => host.status === 'ready', `${role} rendered`, { timeout: 5000 });
      const chart = host.shadowRoot!.querySelector<UpdatingElement>('[data-gen-id="subject"]')!;
      await chart.updateComplete;
      const text = chart.shadowRoot!.querySelector(role === 'bar-list' ? '[part="value"]' : 'tbody')?.textContent;
      expect(text).to.include(new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' }).format(12.5));
    }
  });

  it('keeps an explicit populated scenario for every overlay role', () => {
    expect(Object.keys(scenarios).sort()).to.deep.equal([...overlayRoles].sort());
  });

  for (const [role, root] of Object.entries(scenarios)) {
    it(`renders populated ${role} with its trusted tag and accessible semantics in LTR and RTL`, async () => {
      for (const dir of ['ltr', 'rtl'] as const) {
        const { host, subject } = await mount(root, overlay, dir);
        expect(subject.localName).to.equal(overlay.components[role]!.tag);
        for (const [key, value] of Object.entries(findSubject(root).props ?? {})) {
          const actual = Reflect.get(subject, key);
          if (role === 'tree-select' && key === 'nodes') {
            expect(actual).to.deep.equal([{ id: 'eng', label: 'Engineering', hasChildren: true, children: [{ id: 'fe', label: 'Frontend' }] }]);
          } else if (role === 'key-value-input' && key === 'entries') {
            expect(actual).to.deep.equal([{ id: 'h1', key: 'x-region', value: 'eu', enabled: true, secret: false }]);
          } else {
            expect(actual).to.deep.equal(value);
          }
        }
        if (role === 'comment-thread') {
          expect(Reflect.get(subject, 'withoutReply')).to.equal(true);
          expect(Reflect.get(subject, 'readonly')).to.equal(true);
        }
        if (role === 'tree') {
          // A pre-expanded branch fades in. Check its settled child text and background together.
          const parent = subject.querySelector<UpdatingElement>('[role="treeitem"][expanded]');
          expect(parent != null).to.equal(true);
          await parent!.updateComplete;
          const children = parent!.shadowRoot!.querySelector('[part="children"]')!;
          await Promise.all(children.getAnimations().map(animation => animation.finished));
        }
        await expect(host).to.be.accessible();
      }
    });
  }

  for (const [role, root] of Object.entries(scenarios)) {
    it(`settles the ${role} role under reduced motion`, async () => {
      await setReducedMotion('reduce');
      try {
        const { host } = await mount(root);
        await expect(host).to.be.accessible();
      } finally { await setReducedMotion('no-preference'); }
    });
  }

  it('maximizes a generated panel card and restores it in place under host policy', async () => {
    const root: LyraGenNode = { id: 'root', type: 'stack', children: [
      { id: 'subject', type: 'panel', props: { label: 'Disk usage' }, children: [{ id: 'panel-text', type: 'text', text: '86% used.' }] },
    ] };
    const { host, subject } = await mount(root, liveDashboardCatalog);
    const panel = subject as UpdatingElement & { expandable: boolean; collapsible: boolean; fullscreen: boolean };
    expect([panel.expandable, panel.collapsible, panel.fullscreen]).to.deep.equal([true, false, false]);
    const toggle = () => panel.shadowRoot!.querySelector<HTMLButtonElement>('[part~="fullscreen-button"]');
    expect(toggle() !== null).to.equal(true);
    toggle()!.click();
    await waitUntil(() => panel.fullscreen, 'The panel maximizes from its toggle');
    await panel.updateComplete;
    await expect(host).to.be.accessible();
    toggle()!.click();
    await waitUntil(() => !panel.fullscreen, 'The panel restores from the same toggle');
    expect(panel.parentNode === subject.parentNode && host.shadowRoot!.contains(panel)).to.equal(true);
    const locked = dashboardCatalog(initialCatalog, { panel: { expandable: false, collapsible: true } });
    const { subject: plain } = await mount({ id: 'subject', type: 'panel', props: { label: 'Disk usage' } }, locked);
    expect([Reflect.get(plain, 'expandable'), Reflect.get(plain, 'collapsible')]).to.deep.equal([false, true]);
  });

  it('drives a gauge and a progress bar live from one slider through reads', async () => {
    const root: LyraGenNode = { id: 'root', type: 'stack', children: [
      { id: 'limit', type: 'slider', props: { label: 'Target load', min: 0, max: 100, step: 1, value: 30 }, bindings: { value: '/target' } },
      { id: 'subject', type: 'gauge', props: { label: 'Target preview', value: 0, max: 100 }, reads: { value: '/target' } },
      { id: 'bar', type: 'progress-bar', props: { label: 'Target share', value: 0, max: 100 }, reads: { value: '/target' } },
    ] };
    const { host, subject } = await mount(root, liveDashboardCatalog);
    const bar = host.shadowRoot!.querySelector<HTMLElement>('[data-gen-id="bar"]')!;
    expect(Reflect.get(subject, 'value')).to.equal(30);
    const slider = host.shadowRoot!.querySelector<HTMLElement & { value: number }>('[data-gen-id="limit"]')!;
    slider.value = 75;
    slider.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true }));
    await waitUntil(() => Reflect.get(subject, 'value') === 75 && Reflect.get(bar, 'value') === 75, 'Read-bound roles follow the slider');
    await expect(host).to.be.accessible();
  });

  // The engine loads on demand and may start before a case ends. Never restored: a late start must still find its worker.
  before(serveMapWorker);

  it('renders a generated map with host-owned style and bounded markers', async () => {
    const mapStyle = { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#dde4ea' } }] };
    const mapStyleDark = { version: 8, sources: {}, layers: [{ id: 'night', type: 'background' }] };
    const catalog = mapCatalog(overlay, { mapStyle, mapStyleDark });
    const root: LyraGenNode = { id: 'subject', type: 'map', props: { label: 'Regional offices', center: [10, 50], zoom: 3, markers: [{ id: 'berlin', lngLat: [13.4, 52.52], label: 'Berlin' }, { id: 'madrid', lngLat: [-3.7, 40.42], label: 'Madrid' }] } };
    const { host, subject } = await mount(root, catalog);
    expect(subject.localName).to.equal('lr-map');
    expect(JSON.stringify(Reflect.get(subject, 'mapStyle'))).to.equal(JSON.stringify(mapStyle));
    expect(JSON.stringify(Reflect.get(subject, 'mapStyleDark'))).to.equal(JSON.stringify(mapStyleDark));
    expect((Reflect.get(subject, 'markers') as readonly { label: string }[]).map(marker => marker.label)).to.deep.equal(['Berlin', 'Madrid']);
    expect(Reflect.get(subject, 'label')).to.equal('Regional offices');
    await expect(host).to.be.accessible();
  });

  it('colours host-declared regions from generated choropleth values', async () => {
    const mapStyle = { version: 8, sources: {}, layers: [] };
    const square = (code: string, x: number) => ({ type: 'Feature' as const, properties: { code }, geometry: { type: 'Polygon', coordinates: [[[x, 0], [x + 4, 0], [x + 4, 4], [x, 4], [x, 0]]] } });
    const catalog = mapCatalog(overlay, { mapStyle, regions: { geojson: { type: 'FeatureCollection', features: [square('west', 0), square('east', 5)] }, idProperty: 'code' } });
    const root: LyraGenNode = { id: 'subject', type: 'map', props: { label: 'Sales by region', center: [4, 2], zoom: 3, choropleth: { values: { west: 12, east: 30 } }, choroplethLegend: true } };
    const { host, subject } = await mount(root, catalog);
    const layer = Reflect.get(subject, 'choropleth') as { field: string; geojson: { features: { properties: Record<string, unknown> }[] } };
    expect(layer.geojson.features.map(feature => feature.properties[layer.field])).to.deep.equal([12, 30]);
    expect(Reflect.get(subject, 'choroplethLegend')).to.equal(true);
    await expect(host).to.be.accessible();
  });
});
