import { hasFieldBindings } from './binding-kinds.js';
import { createCatalog } from './catalog-core.js';
import { dataComponents } from './catalogs/data.js';
import { liveFormComponents, reviewedLiveBaseExamples, structuralComponents } from './catalogs/live-base-roles.js';
import {
  boardRole,
  dashboardPanelRole,
  dashboardStat,
  liveDashboardAnswerRoles,
  liveDashboardTierOne,
  liveDashboardTierThree,
  liveDashboardTierTwo,
  metricRowRole,
} from './catalogs/live-dashboard-roles.js';
import { withRoleIndex } from './catalogs/role-index.js';
import type { LyraGenCatalog, LyraGenComponent } from './types.js';

/**
 * Layout, metric, chart and driving-control roles a live dashboard answer needs, with no actions.
 * The full overlay is a reviewed pool larger than one prompt budget; prompt with a preset like this
 * one, or `subsetCatalog()` it to the roles a request needs.
 */
export const liveDashboardRoles: readonly string[] = Object.freeze([
  'stack', 'row', 'text', 'heading', 'card', 'board', 'metric-row', 'panel', 'badge', 'alert', 'empty', 'skeleton', 'stat', 'table', 'chart', 'slider', 'switch', 'select', 'option',
  'tile-map', 'gauge', 'sparkline', 'progress-bar', 'progress-ring', 'budget-meter', 'number-ticker', 'funnel', 'poll-status',
  'tabs', 'tab', 'tab-panel', 'details', 'series-chart', 'heatmap', 'data-grid', 'time-range', 'filter-bar',
  'format-number', 'relative-time', 'callout', 'tag',
]);

/** The dashboard overlay narrowed to `liveDashboardRoles`; id `lyra-reviewed+dashboard/live`. */
export const liveDashboardCatalog: LyraGenCatalog = /* @__PURE__ */ (() => {
  const baseRoles: Record<string, LyraGenComponent> = Object.create(null) as Record<string, LyraGenComponent>;
  for (const [role, component] of Object.entries({ ...structuralComponents, ...liveFormComponents, ...dataComponents })) {
    const metadata = reviewedLiveBaseExamples[role]!;
    baseRoles[role] = {
      ...withRoleIndex({ [role]: component })[role]!,
      ...(hasFieldBindings(component) ? { fieldPurpose: 'general' as const } : {}),
      useWhen: metadata.useWhen,
      examples: [metadata.example],
    };
  }
  const overlayRoles: Record<string, LyraGenComponent> = withRoleIndex({
    board: boardRole,
    'metric-row': metricRowRole,
    panel: dashboardPanelRole(),
    ...liveDashboardTierOne,
    ...liveDashboardTierTwo,
    ...liveDashboardTierThree,
    ...liveDashboardAnswerRoles,
    stat: dashboardStat(baseRoles['stat']!),
  });
  const pool: Record<string, LyraGenComponent> = { ...baseRoles, ...overlayRoles };
  const selectedSet = new Set(liveDashboardRoles);
  const components: Record<string, LyraGenComponent> = Object.create(null) as Record<string, LyraGenComponent>;
  for (const role of liveDashboardRoles) {
    const definition = pool[role]!;
    if (Array.isArray(definition.children)) {
      const optional = new Set(definition.optionalChildren);
      const selected = definition.children.filter(child => selectedSet.has(child));
      if (selected.length !== definition.children.length) {
        const limits = definition.childLimits ? Object.fromEntries(Object.entries(definition.childLimits).filter(([child]) => selected.includes(child))) : undefined;
        const { childLimits: _all, ...rest } = definition;
        components[role] = { ...rest, children: selected, optionalChildren: selected.filter(child => optional.has(child)), ...(limits && Object.keys(limits).length ? { childLimits: limits } : {}) };
        continue;
      }
    }
    components[role] = definition;
  }
  return createCatalog({ id: 'lyra-reviewed+dashboard/live', version: '1', components, actions: {} });
})();
