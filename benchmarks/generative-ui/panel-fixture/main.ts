import '@aceshooting/lyra-ui/theme.css';
import { dashboardCatalog } from '../../../packages/lyra-gen/dist/catalog.js';
import '../../../packages/lyra-gen/dist/gen-view.js';
import type { LyraGenNode, LyraGenView } from '../../../packages/lyra-gen/dist/types.js';

const params = new URLSearchParams(location.search);
const collapsible = params.has('collapsible');
const catalog = dashboardCatalog(undefined, { panel: { expandable: true, collapsible } });
(window as unknown as { panelCatalog: unknown }).panelCatalog = catalog;

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const visuals: Record<string, LyraGenNode> = {
  line: { id: 'v', type: 'series-chart', props: { label: 'Requests and errors', type: 'line', area: true, labels: days, datasets: [{ label: 'Requests (k)', data: [120, 180, 150, 210, 190, 90, 80] }, { label: 'Errors', data: [2, 5, 4, 7, 3, 1, 1], axis: 'y2' }], yLabel: 'Requests (k)', y2Label: 'Errors' } },
  bar: { id: 'v', type: 'chart', props: { label: 'Orders by day', type: 'bar', labels: days, datasets: [{ label: 'Online', data: [42, 51, 38, 60, 72, 88, 64] }, { label: 'Retail', data: [30, 28, 35, 33, 41, 55, 47] }], withLegend: true } },
  doughnut: { id: 'v', type: 'donut-chart', props: { label: 'Revenue by channel', labels: ['Online', 'Retail', 'Partners', 'Wholesale'], datasets: [{ label: 'Revenue', data: [540, 320, 140, 90] }], legendDisplay: 'percentage' } },
  table: { id: 'v', type: 'table', props: { caption: 'Top accounts', columns: [{ key: 'c0', label: 'Account' }, { key: 'c1', label: 'Region' }, { key: 'c2', label: 'MRR ($)' }, { key: 'c3', label: 'Seats' }], rows: [{ c0: 'Acme Corporation', c1: 'EMEA', c2: 48200, c3: 310 }, { c0: 'Globex', c1: 'NA', c2: 39150, c3: 245 }, { c0: 'Initech', c1: 'APAC', c2: 22800, c3: 120 }, { c0: 'Umbrella Health', c1: 'NA', c2: 19400, c3: 98 }, { c0: 'Stark Logistics', c1: 'EMEA', c2: 15100, c3: 75 }] } },
  gauge: { id: 'v', type: 'gauge', props: { label: 'Disk usage', value: 86, min: 0, max: 100, valueText: '86%', thresholds: [{ at: 0, variant: 'success' }, { at: 70, variant: 'warning' }, { at: 85, variant: 'danger' }] } },
  heatmap: { id: 'v', type: 'heatmap', props: { label: 'Requests by weekday and hour', valueLabel: 'Requests', data: { kind: 'matrix', rowLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], colLabels: ['00', '04', '08', '12', '16', '20'], values: [[2, 3, 14, 20, 18, 9], [3, 2, 15, 22, 19, 10], [1, 2, 13, 19, 21, 12], [2, 4, 16, 24, 20, 11], [3, 3, 12, 18, 15, 14]] } } },
  barlist: { id: 'v', type: 'bar-list', props: { label: 'Top pages by visits', items: [{ label: '/home', value: 1840 }, { label: '/pricing', value: 920 }, { label: '/docs/getting-started', value: 610 }, { label: '/blog', value: 380 }, { label: '/careers', value: 120 }], sort: 'descending' } },
  funnel: { id: 'v', type: 'funnel', props: { label: 'Checkout funnel', stages: [{ label: 'Cart', value: 500 }, { label: 'Shipping', value: 310 }, { label: 'Paid', value: 205 }] } },
  treemap: { id: 'v', type: 'treemap', props: { label: 'Storage by team', nodes: [{ id: 'eng', label: 'Engineering', children: [{ id: 'eng-logs', label: 'Logs', value: 30 }, { id: 'eng-builds', label: 'Builds', value: 20 }] }, { id: 'ops', label: 'Operations', value: 25 }, { id: 'mkt', label: 'Marketing', value: 12 }] } },
  sankey: { id: 'v', type: 'sankey', props: { label: 'Ticket routing', nodes: [{ id: 'new', label: 'New' }, { id: 'triage', label: 'Triage' }, { id: 'done', label: 'Resolved' }, { id: 'esc', label: 'Escalated' }], links: [{ source: 'new', target: 'triage', value: 40 }, { source: 'triage', target: 'done', value: 32 }, { source: 'triage', target: 'esc', value: 8 }] } },
  alert: { id: 'v', type: 'alert', props: { open: true, variant: 'warning' }, text: 'Billing figures for the selected period lag by one day; totals may change.' },
};
const titles: Record<string, [string, string?]> = {
  line: ['Requests', 'Last 7 days'],
  bar: ['Orders by day and channel across every storefront and partner marketplace this week'],
  doughnut: ['Revenue mix', 'Quarter to date, all regions, excluding refunds and chargebacks processed after close'],
  table: ['Top accounts'],
  gauge: ['Disk', 'Primary volume'],
  heatmap: ['Request volume heatmap by weekday and hour of day (UTC)', 'Rolling 5 weekdays'],
  barlist: ['Top pages'],
  funnel: ['Checkout funnel', 'This week'],
  treemap: ['Storage by team and workload type, including logs, build caches and backups'],
  sankey: ['Ticket routing', 'Support queue'],
  alert: ['Data freshness'],
};

function view(root: LyraGenNode, id: string) {
  const el = document.createElement('lr-gen-view') as HTMLElement & { catalog: unknown; document: LyraGenView };
  el.catalog = catalog;
  el.document = { version: '1', catalog: { id: catalog.id, version: catalog.version }, surfaceId: id, revision: 0, root };
  el.className = 'cell';
  el.dataset['kind'] = id;
  return el;
}
const panel = (k: string): LyraGenNode => ({ id: `p-${k}`, type: 'panel', props: { label: titles[k]![0],  }, children: [{ ...visuals[k]!, id: `v-${k}` }] });
const card = (k: string): LyraGenNode => ({ id: `c-${k}`, type: 'card', children: [{ id: `h-${k}`, type: 'heading', text: titles[k]![0] }, ...(titles[k]![1] ? [{ id: `s-${k}`, type: 'text', text: titles[k]![1]! }] : []), { ...visuals[k]!, id: `v-${k}` }] });

const kpis = document.getElementById('kpis')!;
for (const [i, s] of [['Revenue', '$1.09M', 'vs last week', 4.2, 'up'], ['Active users', '18,420', 'Daily', 1.8, 'up'], ['Error rate', '0.42%', 'p95', -12, 'down'], ['Latency p95', '312 ms', 'All endpoints', 6, 'down']].entries())
  kpis.append(view({ id: `k${i}`, type: 'stat', props: { label: s[0], value: s[1], caption: s[2], deltaPercent: s[3], goodDirection: s[4] } }, `kpi-${i}`));
const panels = document.getElementById('panels')!;
const old = document.getElementById('old')!;
for (const k of Object.keys(visuals)) { panels.append(view(panel(k), `panel-${k}`)); old.append(view(card(k), `card-${k}`)); }
const compare = document.getElementById('compare')!;
for (const k of ['line', 'table', 'heatmap']) {
  const row = document.createElement('div'); row.className = 'compare';
  const a = document.createElement('div'); a.innerHTML = '<h3>Current: card + heading</h3>'; a.append(view(card(k), `cmp-card-${k}`));
  const b = document.createElement('div'); b.innerHTML = '<h3>New: panel</h3>'; b.append(view(panel(k), `cmp-panel-${k}`));
  row.append(a, b); compare.append(row);
}
const dark = document.getElementById('dark') as HTMLInputElement, rtl = document.getElementById('rtl') as HTMLInputElement;
const apply = () => { document.documentElement.classList.toggle('lr-dark', dark.checked); document.documentElement.dir = rtl.checked ? 'rtl' : 'ltr'; };
dark.checked = params.get('theme') === 'dark'; rtl.checked = params.get('dir') === 'rtl';
dark.onchange = rtl.onchange = apply; apply();
