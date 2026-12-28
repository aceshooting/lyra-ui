import { numberFormat, numberFormatProblems, numberFormatProperties } from './number-format.js';
import type { LyraGenCatalog, LyraGenComponent, LyraGenSchema } from '../types.js';
import { array, boolean, choice, documentation, label, number, object, string, variant } from './shared.js';
import { answerRoles } from './answers.js';
import { dashboardExtraRoles } from './dashboard-extras.js';
import { dashboardPlanningRoles } from './dashboard-planning.js';
import { dashboardExtendedRoles } from './dashboard-extended.js';
import { chartExtraRoles } from './charts-extra.js';
import { sankeyProblems } from './flow-problems.js';
import { technicalAnswerRoles } from './answers-technical.js';
import { richAnswerRoles } from './answers-rich.js';
import { answerMediaRoles } from './answers-media.js';
import {
  boardRole,
  dashboardPanelRole,
  dashboardStat,
  liveDashboardTierOne,
  liveDashboardTierThree,
  liveDashboardTierTwo,
  metricRowRole,
  type LyraGenDashboardPanelOptions,
} from './live-dashboard-roles.js';

export { dashboardPanelRole, type LyraGenDashboardPanelOptions };

const identity = string(128);
const treemapLeaf = object({ id: identity, label, value: number }, ['id', 'label', 'value']);
const treemapBranch = object({ id: identity, label, value: number, children: array(treemapLeaf, 50) }, ['id', 'label']);
const treemapRoot = object({ id: identity, label, value: number, children: array(treemapBranch, 20) }, ['id', 'label']);

/** Structure and richer charts. Nesting is explicit: tabs and panels only inside `tabs`, items only inside `timeline`. */
const tierTwo: Readonly<Record<string, LyraGenComponent>> = {
  tabs: liveDashboardTierTwo['tabs']!,
  tab: liveDashboardTierTwo['tab']!,
  'tab-panel': liveDashboardTierTwo['tab-panel']!,
  details: liveDashboardTierTwo['details']!,
  timeline: {
    tag: 'lr-timeline',
    properties: { label, orientation: choice('horizontal', 'vertical', 'auto'), ordered: boolean, markerPlacement: choice('start', 'end', 'alternate') },
    required: ['label'],
    accessibleName: { required: true, properties: ['label'] },
    children: ['timeline-item'],
    useWhen: 'Show at most a few dozen dated events in order, such as an incident history.',
    examples: [{ id: 'incident', type: 'timeline', props: { label: 'Incident timeline', ordered: true }, children: [{ id: 'detected', type: 'timeline-item', props: { timestamp: '2026-11-20T08:00:00Z', variant: 'danger' }, text: 'Errors detected' }] }],
    load: () => import('@aceshooting/lyra-ui/components/lr-timeline.js'),
    documentation: documentation('lr-timeline'),
  },
  'timeline-item': {
    tag: 'lr-timeline-item',
    properties: { timestamp: string(64), variant, active: boolean },
    text: true,
    accessibleName: { required: true, text: true },
    useWhen: 'One event inside a timeline; timestamp is an ISO 8601 date or date-time.',
    examples: [{ id: 'resolved', type: 'timeline-item', props: { timestamp: '2026-11-20T09:30:00Z', variant: 'success' }, text: 'Service restored' }],
    load: () => import('@aceshooting/lyra-ui/components/lr-timeline-item.js'),
    documentation: documentation('lr-timeline-item'),
  },
  'series-chart': liveDashboardTierTwo['series-chart']!,
  treemap: {
    tag: 'lr-treemap',
    properties: { label, format: numberFormat, description: string(1024), nodes: { ...array(treemapRoot, 50), minItems: 1 } as LyraGenSchema, withDataTable: boolean, dataTableToggle: boolean },
    hostProperties: ['valueFormatter'],
    prepareProperties: numberFormatProperties,
    validateProperties: numberFormatProblems,
    required: ['label', 'nodes'],
    accessibleName: { required: true, properties: ['label'] },
    minimumBlockSize: '14rem',
    useWhen: 'Show how a total splits into nested parts, at most three levels deep.',
    examples: [{ id: 'spend', type: 'treemap', props: { label: 'Cloud spend by service', nodes: [{ id: 'compute', label: 'Compute', value: 620 }, { id: 'storage', label: 'Storage', value: 240 }] } }],
    load: () => import('@aceshooting/lyra-ui/components/lr-treemap.js'),
    documentation: documentation('lr-treemap'),
  },
  sankey: {
    tag: 'lr-sankey',
    properties: { label, format: numberFormat, description: string(1024), nodes: { ...array(object({ id: identity, label }, ['id', 'label']), 50), minItems: 2 } as LyraGenSchema, links: { ...array(object({ source: identity, target: identity, value: number, label: string(256) }, ['source', 'target', 'value']), 200), minItems: 1 } as LyraGenSchema, withDataTable: boolean, dataTableToggle: boolean },
    required: ['label', 'nodes', 'links'],
    hostProperties: ['valueFormatter'],
    prepareProperties: numberFormatProperties,
    validateProperties: sankeyProblems,
    accessibleName: { required: true, properties: ['label'] },
    minimumBlockSize: '14rem',
    useWhen: 'Show weighted flows between up to 50 named stages, such as traffic sources to outcomes; flows only run forward, never in a loop.',
    examples: [{ id: 'flows', type: 'sankey', props: { label: 'Visitor flow', nodes: [{ id: 'search', label: 'Search' }, { id: 'signup', label: 'Sign-up' }], links: [{ source: 'search', target: 'signup', value: 120 }] } }],
    load: () => import('@aceshooting/lyra-ui/components/lr-sankey.js'),
    documentation: documentation('lr-sankey'),
  },
  'word-cloud': {
    tag: 'lr-word-cloud',
    properties: { words: { ...array(object({ text: string(64), weight: number, group: string(64) }, ['text', 'weight']), 200), minItems: 1 } as LyraGenSchema, scale: choice('linear', 'sqrt'), wordRotation: choice('none', 'mixed'), withLegend: boolean },
    required: ['words'],
    minimumBlockSize: '12rem',
    useWhen: 'Show the relative weight of at most 200 terms, such as topics in feedback.',
    examples: [{ id: 'topics', type: 'word-cloud', props: { words: [{ text: 'latency', weight: 12 }, { text: 'pricing', weight: 7 }] } }],
    load: () => import('@aceshooting/lyra-ui/components/lr-word-cloud.js'),
    documentation: documentation('lr-word-cloud'),
  },
};

const roles: Readonly<Record<string, LyraGenComponent>> = {
  board: boardRole,
  'metric-row': metricRowRole,
  panel: dashboardPanelRole(),
  ...liveDashboardTierOne,
  ...tierTwo,
  ...liveDashboardTierThree,
  ...answerRoles,
  ...chartExtraRoles,
  ...technicalAnswerRoles,
  ...richAnswerRoles,
  ...answerMediaRoles,
  ...dashboardExtraRoles,
  ...dashboardPlanningRoles,
  ...dashboardExtendedRoles,
};

/** Roles added by the dashboard overlay, in a stable order. */
export const dashboardRoleNames: readonly string[] = Object.freeze(Object.keys(roles));

/** Overlay role definitions; throws when the base already defines one of them, except a role added later, where the base role stays. */
export function dashboardComponents(base: LyraGenCatalog, options: { readonly panel?: LyraGenDashboardPanelOptions; readonly extras?: boolean } = {}): Readonly<Record<string, LyraGenComponent>> {
  const omitted = new Set([
    ...(options.extras === false ? Object.keys(dashboardExtraRoles) : []),
    ...Object.keys(dashboardExtendedRoles).filter(role => Object.hasOwn(base.components, role)),
  ]);
  for (const role of dashboardRoleNames) if (!omitted.has(role) && Object.hasOwn(base.components, role)) throw new TypeError(`The base catalog already defines ${role}.`);
  const kept = omitted.size ? Object.fromEntries(Object.entries(roles).filter(([role]) => !omitted.has(role))) : roles;
  const configured = options.panel ? { ...kept, panel: dashboardPanelRole(options.panel) } : kept;
  const stat = base.components['stat'];
  if (stat) return stat.tag === 'lr-stat' ? { ...configured, stat: dashboardStat(stat) } : configured;
  return { ...configured, 'metric-row': { ...metricRowRole, children: [], examples: [] } };
}
