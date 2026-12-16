import type { LyraGenCatalog, LyraGenComponent, LyraGenNode, LyraGenResult } from './types.js';
import { createCatalog as createCatalogDefinition } from './catalog-core.js';
import { initialCatalog as builtInCatalog } from './catalogs/examples.js';
import { catalogPresetRoles } from './catalogs/presets.js';
import type { LyraGenCatalogPresetName } from './catalogs/presets.js';
export { catalogPresetNames, catalogPresetRoles } from './catalogs/presets.js';
export type { LyraGenCatalogPresetName } from './catalogs/presets.js';
import { answerBlockComponents, blockTargetRoles } from './catalogs/blocks.js';
import { dashboardComponents, type LyraGenDashboardPanelOptions } from './catalogs/dashboard.js';
export { dashboardPanelRole, dashboardRoleNames } from './catalogs/dashboard.js';
export type { LyraGenDashboardPanelOptions } from './catalogs/dashboard.js';
import { mapComponents, type LyraGenMapOptions } from './catalogs/geo.js';
import { mediaComponents, type LyraGenMediaOptions } from './catalogs/answers-media.js';
import { admitMcpAppOptions, mcpAppActions, mcpAppComponents, mcpToolCallAction, type LyraGenMcpAppOptions } from './catalogs/mcp.js';
export type { LyraGenMcpAppOptions, LyraGenMcpAppResource } from './catalogs/mcp.js';
export { mcpToolCallAction } from './catalogs/mcp.js';
export type { LyraGenMapOptions, LyraGenMapRegions } from './catalogs/geo.js';
export type { LyraGenMediaAsset, LyraGenMediaOptions } from './catalogs/answers-media.js';
export { preloadCatalog } from './preload.js';
import { withRoleIndex } from './catalogs/role-index.js';
export type { LyraGenPreloadFailure, LyraGenPreloadResult } from './preload.js';

/** Create a trusted host catalog. Generated content must never construct this definition. */
export function createCatalog(definition: LyraGenCatalog): LyraGenCatalog {
  return createCatalogDefinition(definition);
}

/** A reviewed, bounded subset of Lyra APIs, independent of the complete component inventory. */
export const initialCatalog: LyraGenCatalog = builtInCatalog;

/** Narrow a catalog deliberately; unknown roles and missing child dependencies are refused. */
export function subsetCatalog(catalog: LyraGenCatalog, roles: readonly string[], actionNames: readonly string[] = []): LyraGenResult<LyraGenCatalog> {
  const diagnostics: { code: string; path: string; message: string; severity: 'error' }[] = [];
  if (!roles.length) return { ok: false, diagnostics: [{ code: 'catalog.empty', path: '/components', message: 'Select at least one catalog role.', severity: 'error' }] };
  const components: Record<string, LyraGenComponent> = Object.create(null) as Record<string, LyraGenComponent>;
  for (const role of roles) {
    if (!Object.hasOwn(catalog.components, role)) diagnostics.push({ code: 'catalog.role', path: '/components', message: `Unknown catalog role: ${role}`, severity: 'error' });
    else components[role] = catalog.components[role]!;
  }
  const collectTypes = (node: LyraGenNode | undefined, into: Set<string>): void => {
    if (!node || typeof node !== 'object') return;
    if (typeof node.type === 'string') into.add(node.type);
    if (Array.isArray(node.children)) for (const child of node.children) collectTypes(child, into);
  };
  for (const [role, definition] of Object.entries(components)) {
    if (definition.expand) {
      const targets = new Set<string>(blockTargetRoles.get(definition.expand) ?? []);
      for (const example of definition.examples ?? []) {
        try { collectTypes(definition.expand(example), targets); } catch { /* Invalid example is validated separately. */ }
      }
      for (const target of targets) {
        if (!Object.hasOwn(components, target)) diagnostics.push({ code: 'catalog.dependency', path: `/components/${role}/expand`, message: `Expandable role ${role} requires selected target role ${target}.`, severity: 'error' });
      }
    }
    if (Array.isArray(definition.children)) {
      const optional = new Set(definition.optionalChildren);
      const selected = definition.children.filter(child => Object.hasOwn(components, child));
      for (const child of definition.children) if (!Object.hasOwn(components, child) && !optional.has(child)) diagnostics.push({ code: 'catalog.dependency', path: `/components/${role}/children`, message: `Role ${role} requires selected child role ${child}.`, severity: 'error' });
      // A role that needs children cannot keep that promise once every child role is dropped.
      if (definition.minChildren !== undefined && definition.minChildren > 0 && selected.length === 0 && definition.children.length > 0) diagnostics.push({ code: 'catalog.dependency', path: `/components/${role}/children`, message: `Role ${role} needs at least one selected child role.`, severity: 'error' });
      // An unselected optional child becomes unavailable, so generated content cannot place it here.
      if (selected.length !== definition.children.length) {
        const limits = definition.childLimits ? Object.fromEntries(Object.entries(definition.childLimits).filter(([child]) => selected.includes(child))) : undefined;
        const { childLimits: _all, ...rest } = definition;
        components[role] = { ...rest, children: selected, optionalChildren: selected.filter(child => optional.has(child)), ...(limits && Object.keys(limits).length ? { childLimits: limits } : {}) };
      }
    }
  }
  const actions = Object.fromEntries(actionNames.filter(name => {
    if (catalog.actions && Object.hasOwn(catalog.actions, name)) return true;
    diagnostics.push({ code: 'catalog.action', path: '/actions', message: `Unknown catalog action: ${name}`, severity: 'error' });
    return false;
  }).map(name => [name, catalog.actions![name]!]));
  if (diagnostics.length) return { ok: false, diagnostics };
  return { ok: true, value: createCatalog({ id: catalog.id, version: catalog.version, components, actions, ...(catalog.queries ? { queries: catalog.queries } : {}), ...(catalog.fieldPolicy ? { fieldPolicy: catalog.fieldPolicy } : {}) }), diagnostics: [] };
}

/** Select a reviewed request preset; action authority is empty unless the host names source actions. */
export function selectCatalogPreset(name: LyraGenCatalogPresetName, source: LyraGenCatalog = initialCatalog, actionNames: readonly string[] = []): LyraGenResult<LyraGenCatalog> {
  if (!Object.hasOwn(catalogPresetRoles, name)) return { ok: false, diagnostics: [{ code: 'catalog.preset', path: '', message: 'Unknown reviewed catalog preset.', severity: 'error' }] };
  const selected = subsetCatalog(source, catalogPresetRoles[name], actionNames);
  if (!selected.ok) return selected;
  return { ok: true, value: createCatalog({ ...selected.value, id: `${source.id}/${name}` }), diagnostics: selected.diagnostics };
}

function reviewedPreset(name: LyraGenCatalogPresetName): LyraGenCatalog {
  const selected = selectCatalogPreset(name);
  if (!selected.ok) throw new TypeError(`Reviewed preset ${name} has an invalid role dependency.`);
  return selected.value;
}

export const chatCatalog = /* @__PURE__ */ reviewedPreset('chat');
export const formsCatalog = /* @__PURE__ */ reviewedPreset('forms');
export const dataCatalog = /* @__PURE__ */ reviewedPreset('data');
export const retrievalCatalog = /* @__PURE__ */ reviewedPreset('retrieval');
/** Generic operation status, metrics and messages; actions still require explicit host definitions. */
export const agentOpsCatalog = /* @__PURE__ */ reviewedPreset('agent-ops');
export const catalogPresets: Readonly<Record<LyraGenCatalogPresetName, LyraGenCatalog>> = /* @__PURE__ */ Object.freeze({
  chat: chatCatalog, forms: formsCatalog, data: dataCatalog, retrieval: retrievalCatalog, 'agent-ops': agentOpsCatalog,
});

/**
 * Opt-in overlay adding the composite answer blocks `kpi-row`, `comparison` and `steps` and the
 * read-only `stepper` primitive they expand into. The result has id `<base id>+blocks` and the base
 * version; `stat` always accepts `deltaPercent` and `goodDirection`, even over a custom base that
 * omits them. The base catalog is not modified. Throws a `TypeError` when the base lacks `row`, `stat` or `table`, or already defines
 * a block or `stepper` role.
 */
export function answerBlocksCatalog(base: LyraGenCatalog = initialCatalog): LyraGenCatalog {
  return createCatalog({ ...base, id: `${base.id}+blocks`, version: base.version, components: { ...base.components, ...withRoleIndex(answerBlockComponents(base)) } });
}

/**
 * Opt-in overlay adding the reviewed live-dashboard roles: a titled `panel` card (`lr-widget`) whose
 * maximize toggle is on and collapse toggle off unless `options.panel` says otherwise, metrics (`gauge`, `sparkline`,
 * `progress-bar`, `progress-ring`, `budget-meter`, `number-ticker`, `funnel`, `poll-status`),
 * structure (`board`, `metric-row`, `tabs` with `tab` and `tab-panel`, `details`, `timeline` with `timeline-item`) and
 * charts (`series-chart`, `treemap`, `sankey`, `word-cloud`). The result has id
 * `<base id>+dashboard` and the base version; the base catalog is not modified. Throws a `TypeError`
 * when the base already defines one of the added roles.
 */
export function dashboardCatalog(base: LyraGenCatalog = initialCatalog, options: LyraGenDashboardOptions = {}): LyraGenCatalog {
  return createCatalog({ ...base, id: `${base.id}+dashboard`, version: base.version, components: { ...base.components, ...withRoleIndex(dashboardComponents(base, options)) } });
}

/** Host policy for `dashboardCatalog()`. */
export interface LyraGenDashboardOptions {
  /** Controls every generated `panel` card: maximize (default on) and collapse (default off). */
  readonly panel?: LyraGenDashboardPanelOptions;
  /**
   * Set `false` to leave out `period-picker`, `description-list`, `format-duration` and `histogram-core`, which
   * otherwise add about 4.1K characters to the JSON catalog prompt. Default `true`.
   */
  readonly extras?: boolean;
}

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
  const overlay = dashboardCatalog(initialCatalog, { extras: false });
  const selected = subsetCatalog(overlay, liveDashboardRoles);
  if (!selected.ok) throw new TypeError('The live dashboard preset has an invalid role dependency.');
  return createCatalog({ ...selected.value, id: `${overlay.id}/live` });
})();

/**
 * Opt-in overlay adding the `map` role over a host-owned basemap: generated content supplies only a
 * label, camera (`center`, `zoom`) and at most 500 labelled markers; `options.mapStyle` and optional `options.mapStyleDark` are assigned by
 * the trusted adapter and is never part of the prompt or the generated schema. The result has id
 * `<base id>+map`. Throws a `TypeError` without a style or when the base already defines `map`.
 */
export function mapCatalog(base: LyraGenCatalog, options: LyraGenMapOptions): LyraGenCatalog {
  return createCatalog({ ...base, id: `${base.id}+map`, version: base.version, components: { ...base.components, ...withRoleIndex(mapComponents(base, options)) } });
}

/**
 * Opt-in overlay adding a `media-card` role (id `<base id>+media`) whose `src` may only use the exact
 * HTTPS origins the host approves, or, with `options.assets`, an `asset` id enum over host-reviewed addresses
 * (same-origin paths allowed). Throws a `TypeError` without at least one canonical origin or reviewed asset.
 */
export function mediaCatalog(base: LyraGenCatalog, options: LyraGenMediaOptions): LyraGenCatalog {
  return createCatalog({ ...base, id: `${base.id}+media`, version: base.version, components: { ...base.components, ...withRoleIndex(mediaComponents(base, options)) } });
}

/**
 * Opt-in overlay adding a sandboxed `mcp-app` role (id `<base id>+mcp-app`). The host reviews every
 * resource, sandbox setting and allowed tool; generated content only picks a resource id, a label and
 * bounded input, and app tool requests surface as a confirmed `mcp-tool-call` action for the host.
 */
export function mcpAppCatalog(base: LyraGenCatalog, options: LyraGenMcpAppOptions): LyraGenCatalog {
  // One admission feeds both the role and the action, so they cannot see different options.
  const admitted = admitMcpAppOptions(options);
  const actions = mcpAppActions(options, admitted);
  if (base.actions && Object.keys(actions).some(name => Object.hasOwn(base.actions!, name))) throw new TypeError(`The base catalog already defines ${mcpToolCallAction}.`);
  return createCatalog({ ...base, id: `${base.id}+mcp-app`, version: base.version, components: { ...base.components, ...withRoleIndex(mcpAppComponents(base, options, admitted)) }, actions: { ...base.actions, ...actions } });
}
