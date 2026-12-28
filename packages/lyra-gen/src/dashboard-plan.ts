import { exportableRoles } from './data-export.js';
import { own } from './json-bytes.js';
import { parsePointer, readPointer } from './references.js';
import { createSurfaceState, validateView } from './runtime.js';
import { jsonEqual, resolveHostDataLimits } from './json-admission.js';
import { HARD_LIMITS, snapshotJson, validateSchema } from './schema.js';
import type { JsonValue, LyraGenCatalog, LyraGenLimits, LyraGenNode, LyraGenView } from './types.js';

/** A static finding about a panel; `nodeId` names the panel it belongs to. */
export interface LyraDashboardPlanWarning {
  readonly nodeId: string;
  readonly code: 'param.unowned' | 'live.undeclared' | 'repeat.template' | 'panel.empty' | 'query.unknown' | 'layout.last-row';
  /** English explanation for developer review; localize user-facing text from `code`. */
  readonly message: string;
}
/** One argument of a bound query: a literal value or a read of a state pointer. */
export type LyraDashboardPlanParam =
  | { readonly name: string; readonly source: 'literal'; readonly value: JsonValue }
  | { readonly name: string; readonly source: 'state'; readonly pointer: string; readonly owned: boolean };
export interface LyraDashboardPlanControl {
  readonly nodeId: string;
  readonly role: string;
  readonly label?: string;
  /** State pointers this control owns through its bindings. */
  readonly statePaths: readonly string[];
}
export interface LyraDashboardPlanSources {
  readonly query?: { readonly name: string; readonly params: readonly LyraDashboardPlanParam[] };
  /** Pointers read from the query result, or from host live data when the node has no query. */
  readonly live: readonly string[];
  readonly repeat?: { readonly items: string; readonly key: string; readonly from: 'live' | 'state' | 'query'; readonly max: number };
}
export interface LyraDashboardPlanPanel {
  readonly nodeId: string;
  /** Component type of the panel node. */
  readonly role: string;
  readonly label?: string;
  readonly topLevel: boolean;
  readonly sources: LyraDashboardPlanSources;
  /** Interactive controls inside the panel (the node itself included). */
  readonly controls: readonly LyraDashboardPlanControl[];
  readonly warnings: readonly LyraDashboardPlanWarning[];
}
export interface LyraDashboardPlan {
  readonly surfaceId: string;
  readonly revision: number;
  readonly panels: readonly LyraDashboardPlanPanel[];
  /** Every control of the view, in document order. */
  readonly controls: readonly LyraDashboardPlanControl[];
  readonly warnings: readonly LyraDashboardPlanWarning[];
}
export interface LyraDashboardPlanOptions {
  /** True when the host publishes live data to the surface; otherwise `liveReads` without a query cannot resolve. */
  readonly liveData?: boolean;
}

const LABEL_PROPERTIES = ['title', 'label', 'heading', 'name', 'caption', 'aria-label'] as const;
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const freeze = <T extends object>(value: T): T => Object.freeze(value);

function labelOf(node: LyraGenNode, catalog: LyraGenCatalog): string | undefined {
  const declared = own(catalog.components, node.type)?.accessibleName?.properties ?? [];
  for (const property of [...declared, ...LABEL_PROPERTIES]) {
    const value = own(node.props, property);
    if (nonEmpty(value)) return value;
  }
  return nonEmpty(node.text) ? node.text : undefined;
}
const hasText = (node: LyraGenNode): boolean => nonEmpty(node.text) || (node.children?.some(hasText) ?? false);
/** A node whose own props carry data: a role that exports tabular data with any props set, or a non-empty array/object of a declared array/object property (bar-list `items`, table `rows`). */
const carriesData = (node: LyraGenNode, catalog: LyraGenCatalog): boolean => {
  const props = node.props ?? {};
  if (exportableRoles.has(node.type) && Object.keys(props).length > 0) return true;
  const declared = own(catalog.components, node.type)?.properties ?? {};
  return Object.entries(props).some(([name, value]) => {
    const schema = own(declared, name);
    const type = schema && 'type' in schema ? schema.type : undefined;
    return (type === 'array' || type === 'object') && value !== null && typeof value === 'object' && Object.keys(value).length > 0;
  });
};
const hasData = (node: LyraGenNode, catalog: LyraGenCatalog): boolean => carriesData(node, catalog) || (node.children?.some(child => hasData(child, catalog)) ?? false);
const isControl = (node: LyraGenNode, catalog: LyraGenCatalog): boolean => Object.keys(node.bindings ?? {}).length > 0 || node.action !== undefined || own(catalog.components, node.type)?.interactive === true;
const isPanelNode = (node: LyraGenNode): boolean => node.dataQuery !== undefined || node.repeat !== undefined || Object.keys(node.liveReads ?? {}).length > 0;

function walk(node: LyraGenNode, visit: (node: LyraGenNode) => void): void {
  visit(node);
  node.children?.forEach(child => walk(child, visit));
}
function controlOf(node: LyraGenNode, catalog: LyraGenCatalog): LyraDashboardPlanControl {
  const label = labelOf(node, catalog);
  return freeze({ nodeId: node.id, role: node.type, ...(label !== undefined ? { label } : {}), statePaths: freeze([...new Set(Object.values(node.bindings ?? {}))]) });
}
/** Columns of the desktop board grid (from 54rem); narrower boards use 2 and then 1. */
const BOARD_DESKTOP_COLUMNS = 3;

/** Grid columns a board child takes on the desktop grid: `metric-row` and `span: 'full'` take the row, `span: 2` two columns, anything else one. */
function boardSpan(child: LyraGenNode): number {
  if (child.type === 'metric-row') return BOARD_DESKTOP_COLUMNS;
  const span = child.props?.['span'];
  return span === 'full' ? BOARD_DESKTOP_COLUMNS : span === 2 ? 2 : 1;
}

type BoardCondition = NonNullable<LyraGenNode['visible']>;
/** Most shown/hidden combinations planned per board; a board with more is planned once with every conditional child shown. */
const MAX_LAYOUT_STATES = 32;

const describeCondition = (condition: BoardCondition): string => {
  const value = condition.value === undefined ? '' : ` ${typeof condition.value === 'string' ? condition.value : JSON.stringify(condition.value)}`;
  switch (condition.op) {
    case 'truthy': return `${condition.pointer} is set`;
    case 'falsy': return `${condition.pointer} is unset`;
    case 'equals': return `${condition.pointer} = ${value.trim()}`;
    case 'notEquals': return `${condition.pointer} != ${value.trim()}`;
    default: return `${condition.pointer} ${condition.op}${value}`;
  }
};
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function exclusiveOrdered(a: BoardCondition, b: BoardCondition): boolean {
  if (a.op === 'equals' && b.op === 'equals') return !jsonEqual(a.value, b.value);
  if (a.op === 'truthy' && b.op === 'falsy') return true;
  if (a.op === 'equals' && b.op === 'notEquals') return jsonEqual(a.value, b.value);
  if (isFiniteNumber(a.value) && isFiniteNumber(b.value)) {
    if (a.op === 'lt' && (b.op === 'gte' || b.op === 'gt')) return a.value <= b.value;
    if (a.op === 'lte' && b.op === 'gt') return a.value <= b.value;
    if (a.op === 'lte' && b.op === 'gte') return a.value < b.value;
    if (a.op === 'equals' && b.op === 'lt') return a.value >= b.value;
    if (a.op === 'equals' && b.op === 'lte') return a.value > b.value;
    if (a.op === 'equals' && b.op === 'gt') return a.value <= b.value;
    if (a.op === 'equals' && b.op === 'gte') return a.value < b.value;
  }
  if (a.op === 'in' && Array.isArray(a.value)) {
    if (b.op === 'equals') return !a.value.some(item => jsonEqual(item, b.value));
    if (b.op === 'in' && Array.isArray(b.value)) return !a.value.some(item => (b.value as readonly JsonValue[]).some(other => jsonEqual(item, other)));
  }
  return false;
}

/** Two conditions on the same state that can never hold together (distinct literals, complementary equality/bounds, truthy/falsy, disjoint sets). */
function exclusive(a: BoardCondition, b: BoardCondition): boolean {
  return exclusiveOrdered(a, b) || exclusiveOrdered(b, a);
}
/**
 * Whether one of these mutually exclusive conditions always holds. Named values (`equals`, `in`) are taken as
 * the choices of a control; comparisons have to meet, so `lte 5` with `gte 6` leaves 5.5 to neither.
 */
function exhaustive(group: readonly BoardCondition[]): boolean {
  if (group.every(({ op }) => op === 'equals' || op === 'in')) return true;
  if (group.some(({ op }) => op === 'truthy' || op === 'notEquals')) return group.length > 1;
  const below = group.find(({ op }) => op === 'lt' || op === 'lte');
  const above = group.find(({ op }) => op === 'gt' || op === 'gte');
  return below !== undefined && above !== undefined && below.value === above.value
    && (below.op === 'lte' || above.op === 'gte' || group.some(({ op, value }) => op === 'equals' && value === below.value));
}
/** One value of a layout variable: the predicates it makes true, and how to name it. */
interface LayoutChoice { readonly holds: ReadonlySet<string>; readonly description: string }
const predicateKey = (condition: BoardCondition): string => `${condition.source}|${condition.pointer}|${condition.op}|${JSON.stringify(condition.value ?? null)}`;

/**
 * Flow one set of shown board children through the desktop grid the way CSS auto-placement does (a
 * child that does not fit the rest of its row starts the next one); report the last row's fill.
 */
function flowRows(children: readonly LyraGenNode[]): { used: number; rows: number } {
  let used = 0;
  let rows = 0;
  for (const child of children) {
    const width = boardSpan(child);
    if (used === 0 || used + width > BOARD_DESKTOP_COLUMNS) { rows++; used = 0; }
    used = (used + width) % BOARD_DESKTOP_COLUMNS;
  }
  return { used, rows };
}

/**
 * Plan each board's desktop rows once per state its `visible` conditions allow, and warn at the last
 * shown child of the first state whose final row stays partly empty (naming every failing state).
 * `lr-gen-view` hides a conditional child, so it takes no slot: children whose conditions on one
 * state are provably mutually exclusive are alternatives (one shown per state, or none where
 * comparisons leave a gap), every other
 * conditional child is shown or hidden on its own. More than 32 states plan the all-shown board only.
 * One warning per board, keyed by that child's id.
 */
function lastRowWarnings(root: LyraGenNode): Map<string, LyraDashboardPlanWarning> {
  const warnings = new Map<string, LyraDashboardPlanWarning>();
  walk(root, node => {
    if (node.type !== 'board' || !node.children?.length) return;
    const children = node.children;
    // Children with an identical predicate share one truth value; predicates on one state that are
    // provably mutually exclusive are the values of one variable; every other predicate is its own.
    const predicates = new Map<string, BoardCondition>();
    for (const child of children) if (child.visible) predicates.set(predicateKey(child.visible), child.visible);
    const byState = new Map<string, BoardCondition[]>();
    for (const condition of predicates.values()) { const key = `${condition.source}:${condition.pointer}`; byState.set(key, [...(byState.get(key) ?? []), condition]); }
    const units: LayoutChoice[][] = [];
    for (const group of byState.values()) {
      const alternatives = group.length > 1 && group.every((one, index) => group.every((other, at) => index === at || exclusive(one, other)));
      if (alternatives) units.push([
        ...group.map(condition => ({ holds: new Set([predicateKey(condition)]), description: `when ${describeCondition(condition)}` })),
        ...(exhaustive(group) ? [] : [{ holds: new Set<string>(), description: `when no condition on ${group[0]!.pointer} holds` }]),
      ]);
      else for (const condition of group) units.push([{ holds: new Set([predicateKey(condition)]), description: `when ${describeCondition(condition)}` }, { holds: new Set<string>(), description: `when not (${describeCondition(condition)})` }]);
    }
    const count = units.reduce((product, unit) => product * unit.length, 1);
    let states: LayoutChoice[][] = [[]];
    if (count <= MAX_LAYOUT_STATES) for (const unit of units) states = states.flatMap(state => unit.map(choice => [...state, choice]));
    else states = [[{ holds: new Set(predicates.keys()), description: '' }]];
    const failing: { last: LyraGenNode; used: number; rows: number; description: string }[] = [];
    for (const state of states) {
      const shown = children.filter(child => !child.visible || state.some(choice => choice.holds.has(predicateKey(child.visible!))));
      if (!shown.length) continue;
      const { used, rows } = flowRows(shown);
      if (used !== 0) failing.push({ last: shown.at(-1)!, used, rows, description: state.map(choice => choice.description).filter(Boolean).join(' and ') });
    }
    const first = failing[0];
    if (first && !warnings.has(first.last.id)) {
      const where = failing.length > 1 && states.length > 1 ? ` in ${failing.length} of ${states.length} states, e.g. ${first.description}` : first.description ? ` ${first.description}` : '';
      warnings.set(first.last.id, freeze({ nodeId: first.last.id, code: 'layout.last-row', message: `The last row of board ${node.id} (row ${first.rows}) fills ${first.used} of ${BOARD_DESKTOP_COLUMNS} desktop columns${where}; give panels span 2 or "full", or add a panel, so no cell stays empty.` }));
    }
  });
  return warnings;
}
const covers = (owned: ReadonlySet<string>, pointer: string): boolean => {
  for (const path of owned) if (pointer === path || pointer.startsWith(`${path}/`)) return true;
  return false;
};

/**
 * Describe a view's dashboard panels (top-level children of the root, plus any node with a data
 * query, repeat or live reads): data sources, parameter origins, interactive controls with the state
 * they own, and static warnings. Pure, deterministic and DOM-free; it never runs a query or action.
 */
export function planDashboard(view: LyraGenView, catalog: LyraGenCatalog, options: LyraDashboardPlanOptions = {}): LyraDashboardPlan {
  const owned = new Set<string>();
  const controls: LyraDashboardPlanControl[] = [];
  walk(view.root, node => {
    Object.values(node.bindings ?? {}).forEach(pointer => owned.add(pointer));
    if (isControl(node, catalog)) controls.push(controlOf(node, catalog));
  });
  const layout = lastRowWarnings(view.root);
  const topLevel = new Set((view.root.children ?? []).map(child => child.id));
  const panels: LyraDashboardPlanPanel[] = [];
  const seen = new Set<string>();
  const build = (node: LyraGenNode): void => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    const warnings: LyraDashboardPlanWarning[] = [];
    const warn = (code: LyraDashboardPlanWarning['code'], message: string): void => { warnings.push(freeze({ nodeId: node.id, code, message })); };
    const sources: { query?: { name: string; params: LyraDashboardPlanParam[] }; live: string[]; repeat?: LyraDashboardPlanSources['repeat'] } = { live: Object.values(node.liveReads ?? {}) };
    const query = node.dataQuery;
    if (query) {
      const names = new Set([...Object.keys(query.params ?? {}), ...Object.keys(query.paramReads ?? {})]);
      const params: LyraDashboardPlanParam[] = [];
      for (const name of [...names].sort()) {
        const pointer = own(query.paramReads, name);
        if (pointer !== undefined) {
          const isOwned = covers(owned, pointer);
          params.push(freeze({ name, source: 'state' as const, pointer, owned: isOwned }));
          if (!isOwned) warn('param.unowned', `Query parameter ${name} reads state that no control owns.`);
        } else params.push(freeze({ name, source: 'literal' as const, value: own(query.params, name)! }));
      }
      sources.query = { name: query.name, params };
      if (!own(catalog.queries, query.name)) warn('query.unknown', `Query ${query.name} is not declared by the catalog.`);
    } else if (sources.live.length > 0 && options.liveData !== true) warn('live.undeclared', 'Live reads need a query or host live data, and none is declared.');
    if (node.repeat) {
      const from: 'live' | 'state' | 'query' = node.repeat.from === 'state' ? 'state' : query ? 'query' : 'live';
      sources.repeat = freeze({ items: node.repeat.items, key: node.repeat.key, from, max: node.repeat.max ?? 200 });
      if (node.children?.length !== 1) warn('repeat.template', 'A repeat needs exactly one item template child.');
    }
    const placed = layout.get(node.id);
    if (placed) warnings.push(placed);
    const inside: LyraDashboardPlanControl[] = [];
    walk(node, child => { if (isControl(child, catalog)) inside.push(controlOf(child, catalog)); });
    const isTop = topLevel.has(node.id);
    if (isTop && !query && !node.repeat && sources.live.length === 0 && inside.length === 0 && !hasText(node) && !hasData(node, catalog)) warn('panel.empty', 'Panel has no data, controls or text.');
    const label = labelOf(node, catalog);
    panels.push(freeze({
      nodeId: node.id, role: node.type, ...(label !== undefined ? { label } : {}), topLevel: isTop,
      sources: freeze({ ...(sources.query ? { query: freeze({ name: sources.query.name, params: freeze(sources.query.params) }) } : {}), live: freeze(sources.live), ...(sources.repeat ? { repeat: sources.repeat } : {}) }),
      controls: freeze(inside), warnings: freeze(warnings)
    }));
  };
  // A root that queries, repeats or reads live data is a panel too, so its sources and failures are never dropped.
  walk(view.root, node => { if (topLevel.has(node.id) || isPanelNode(node)) build(node); });
  const reported = new Set(panels.flatMap(panel => panel.warnings));
  // A board child that is not itself a plan panel still reports its layout warning at plan level.
  const layoutOnly = [...layout.values()].filter(warning => !reported.has(warning));
  return freeze({ surfaceId: view.surfaceId, revision: view.revision, panels: freeze(panels), controls: freeze(controls), warnings: freeze([...panels.flatMap(panel => panel.warnings), ...layoutOnly]) });
}

/** One query execution, as the host runs it for `lr-gen-view`. */
export interface LyraDashboardDryRunRequest {
  readonly surfaceId: string;
  readonly nodeId: string;
  readonly name: string;
  readonly params: JsonValue;
  readonly signal: AbortSignal;
}
export type LyraDashboardDryRunStatus = 'ok' | 'empty' | 'failed' | 'invalid-result' | 'oversized';
export interface LyraDashboardDryRunOptions {
  readonly queryProvider: (request: LyraDashboardDryRunRequest) => unknown;
  /** Host live data, used to judge panels that read live data without a query. */
  readonly liveData?: JsonValue;
  /** Initial values of bound state, as `lr-gen-view.bindingState`. */
  readonly bindingState?: JsonValue;
  readonly signal?: AbortSignal;
  /** Per-query ceiling in milliseconds (default 10000; longer values clamp to the 2147483647 ms timer maximum). */
  readonly timeoutMs?: number;
  /** At most this many queries run (default 50); the rest fail. */
  readonly maxQueries?: number;
  /** Treat an empty panel as not publishable (default false). */
  readonly emptyBlocksPublish?: boolean;
  /** Bounds for the view and its results, applied like the surface's `limits`: a result is held to the hard limits unless one is set here. */
  readonly limits?: Partial<LyraGenLimits>;
}
export interface LyraDashboardDryRunPanel {
  readonly nodeId: string;
  readonly role: string;
  readonly label?: string;
  readonly status: LyraDashboardDryRunStatus;
  /** Names of the queries run for this panel (itself and descendants). */
  readonly queries: readonly string[];
  /**
   * Generic English explanation for developer review, never raw error text. `status` is the stable
   * code: present localized application text keyed by it instead of this message.
   */
  readonly message?: string;
}
export interface LyraDashboardDryRun {
  /** False when the view did not validate against the catalog; nothing was run. */
  readonly valid: boolean;
  readonly aborted: boolean;
  readonly publishable: boolean;
  readonly panels: readonly LyraDashboardDryRunPanel[];
}

/** Whether the view could show the live value at `pointer`: present but inadmissible data is told apart from missing data. */
function liveValueState(data: JsonValue, pointer: string): 'ok' | 'missing' | 'unreadable' {
  const read = readPointer(data, pointer);
  // An `undefined` live member is treated as missing, matching `LiveValues.read()` in `lr-gen-view`.
  if (read.ok) return read.value === undefined ? 'missing' : snapshotJson(read.value, HARD_LIMITS).ok ? 'ok' : 'unreadable';
  const path = parsePointer(pointer);
  if (!path.ok) return 'missing';
  // A read fails alike for an absent member and an accessor; only the latter is unreadable.
  let current: unknown = data;
  try {
    for (const segment of path.value) {
      if (current === null || typeof current !== 'object') return 'missing';
      const descriptor = Object.getOwnPropertyDescriptor(current, segment);
      if (!descriptor) return 'missing';
      if (!('value' in descriptor)) return 'unreadable';
      current = descriptor.value;
    }
  } catch { return 'unreadable'; }
  return 'missing';
}
/** The longest delay a timer honours; longer delays overflow and fire immediately. */
const MAX_TIMEOUT_MS = 2_147_483_647;
const SEVERITY: Readonly<Record<LyraDashboardDryRunStatus, number>> = { ok: 0, empty: 1, oversized: 2, 'invalid-result': 3, failed: 4 };
const MESSAGES: Readonly<Record<LyraDashboardDryRunStatus, string | undefined>> = {
  ok: undefined, empty: 'The data source returned nothing to show.', failed: 'The data source could not be read.',
  'invalid-result': 'The data source returned data the catalog does not allow.', oversized: 'The data source returned more data than allowed.'
};
const isEmptyValue = (value: JsonValue): boolean => value === null || (Array.isArray(value) ? value.length === 0 : typeof value === 'object' && Object.keys(value).length === 0);

type Outcome = { readonly status: LyraDashboardDryRunStatus };
async function runQuery(provider: LyraDashboardDryRunOptions['queryProvider'], request: Omit<LyraDashboardDryRunRequest, 'signal'>, timeoutMs: number, outer: AbortSignal | undefined): Promise<{ readonly ok: true; readonly value: unknown } | { readonly ok: false }> {
  const controller = new AbortController();
  const stop = (): void => controller.abort();
  outer?.addEventListener('abort', stop, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const pending = Promise.resolve().then(() => provider({ ...request, signal: controller.signal }));
    pending.catch(() => undefined);
    const guard = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error('timeout')); }, timeoutMs);
      controller.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    });
    guard.catch(() => undefined);
    return { ok: true, value: await Promise.race([pending, guard]) };
  } catch { return { ok: false }; }
  finally { clearTimeout(timer); outer?.removeEventListener('abort', stop); }
}

/**
 * Execute every bound query once against the current state and judge each panel, without running
 * actions or changing state. A result is checked like `lr-gen-view` does: bounded JSON first, then
 * the catalog's result schema. Failures only carry generic messages; raw provider errors never leak.
 */
export async function dryRunDashboard(view: LyraGenView, catalog: LyraGenCatalog, options: LyraDashboardDryRunOptions): Promise<LyraDashboardDryRun> {
  const checked = validateView(view, catalog, options.limits ? { limits: options.limits } : {});
  if (!checked.ok) return freeze({ valid: false, aborted: false, publishable: false, panels: freeze([]) });
  const accepted = checked.value;
  const plan = planDashboard(accepted, catalog, { liveData: options.liveData !== undefined });
  const nodes = new Map<string, LyraGenNode>();
  walk(accepted.root, node => { if (!nodes.has(node.id)) nodes.set(node.id, node); });
  const supplied = snapshotJson(options.bindingState ?? {}, options.limits);
  let values: JsonValue = {};
  try { if (supplied.ok) values = createSurfaceState(accepted, supplied.value, options.limits).values; } catch { values = {}; }
  // Timers overflow past 2^31 - 1 ms and would fire at once, so longer ceilings clamp to it.
  const timeoutMs = typeof options.timeoutMs === 'number' && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? Math.min(options.timeoutMs, MAX_TIMEOUT_MS) : 10_000;
  const maxQueries = typeof options.maxQueries === 'number' && Number.isFinite(options.maxQueries) && options.maxQueries >= 0 ? Math.floor(options.maxQueries) : 50;
  const outcomes = new Map<string, Outcome>();
  let started = 0;
  let aborted = false;

  const judge = (node: LyraGenNode, value: JsonValue): LyraDashboardDryRunStatus => {
    const reads = Object.values(node.liveReads ?? {});
    if (isEmptyValue(value)) return 'empty';
    if (reads.length > 0 && reads.every(pointer => !readPointer(value, pointer).ok)) return 'empty';
    if (node.repeat && node.repeat.from !== 'state') {
      // A missing or non-array item list repeats nothing, exactly like an empty one.
      const items = readPointer(value, node.repeat.items);
      if (!items.ok || !Array.isArray(items.value) || items.value.length === 0) return 'empty';
    }
    return 'ok';
  };

  const queryNodes: LyraGenNode[] = [];
  walk(accepted.root, node => { if (node.dataQuery) queryNodes.push(node); });
  for (const node of queryNodes) {
    if (outcomes.has(node.id)) continue;
    const query = node.dataQuery!;
    const definition = own(catalog.queries, query.name);
    if (!definition || aborted || options.signal?.aborted) { aborted = aborted || options.signal?.aborted === true; outcomes.set(node.id, { status: 'failed' }); continue; }
    if (started >= maxQueries) { outcomes.set(node.id, { status: 'failed' }); continue; }
    const params: Record<string, JsonValue> = { ...query.params };
    for (const [key, pointer] of Object.entries(query.paramReads ?? {})) {
      const read = readPointer(values, pointer);
      if (read.ok) params[key] = read.value;
    }
    const resolved = validateSchema(params, definition.params, options.limits);
    if (!resolved.ok) { outcomes.set(node.id, { status: 'failed' }); continue; }
    started++;
    const response = await runQuery(options.queryProvider, { surfaceId: accepted.surfaceId, nodeId: node.id, name: query.name, params: resolved.value }, timeoutMs, options.signal);
    if (options.signal?.aborted) aborted = true;
    if (!response.ok) { outcomes.set(node.id, { status: 'failed' }); continue; }
    const bounds = resolveHostDataLimits(options.limits);
    const admitted = snapshotJson(response.value, bounds);
    if (!admitted.ok) { outcomes.set(node.id, { status: admitted.diagnostics.some(item => item.code.startsWith('limit.')) ? 'oversized' : 'invalid-result' }); continue; }
    if (definition.result && !validateSchema(admitted.value, definition.result, bounds).ok) { outcomes.set(node.id, { status: 'invalid-result' }); continue; }
    outcomes.set(node.id, { status: judge(node, admitted.value) });
  }

  const judgeLiveRepeat = (source: JsonValue, itemsPointer: string): 'ok' | 'empty' | 'invalid-result' => {
    const state = liveValueState(source, itemsPointer);
    if (state === 'unreadable') return 'invalid-result';
    if (state === 'missing') return 'empty';
    const items = readPointer(source, itemsPointer);
    if (!items.ok || !Array.isArray(items.value) || items.value.length === 0) return 'empty';
    return 'ok';
  };

  const panels: LyraDashboardDryRunPanel[] = plan.panels.map(panel => {
    const node = nodes.get(panel.nodeId)!;
    let status: LyraDashboardDryRunStatus = 'ok';
    const names: string[] = [];
    const worsen = (next: LyraDashboardDryRunStatus): void => { if (SEVERITY[next] > SEVERITY[status]) status = next; };
    walk(node, child => {
      const outcome = outcomes.get(child.id);
      if (outcome && child.dataQuery) { names.push(child.dataQuery.name); worsen(outcome.status); }
      else if (!child.dataQuery && options.liveData !== undefined) {
        const reads = Object.values(child.liveReads ?? {});
        // Like the view, only the values each panel node reads are judged, whatever else the host publishes.
        if (reads.length > 0) {
          const states = reads.map(pointer => liveValueState(options.liveData!, pointer));
          if (states.includes('unreadable')) worsen('invalid-result');
          else if (!states.includes('ok')) worsen('empty');
        }
        if (child.repeat && child.repeat.from !== 'state') {
          worsen(judgeLiveRepeat(options.liveData, child.repeat.items));
        }
      }
      if (child.repeat && child.repeat.from === 'state') {
        const items = readPointer(values, child.repeat.items);
        if (!items.ok || !Array.isArray(items.value) || items.value.length === 0) worsen('empty');
      }
    });
    const message = MESSAGES[status];
    return freeze({ nodeId: panel.nodeId, role: panel.role, ...(panel.label !== undefined ? { label: panel.label } : {}), status, queries: freeze(names), ...(message !== undefined ? { message } : {}) });
  });
  const blocked = panels.some(panel => panel.status === 'failed' || panel.status === 'invalid-result' || panel.status === 'oversized' || (options.emptyBlocksPublish === true && panel.status === 'empty'));
  return freeze({ valid: true, aborted, publishable: !blocked && !aborted, panels: freeze(panels) });
}
