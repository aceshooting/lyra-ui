import { createDefaultFunctions, type LyraGenFunctionRegistry } from './functions.js';
import { HARD_LIMIT_VALUES, jsonEqual } from './json-admission.js';
import { own } from './json-bytes.js';
import { LYRA_GEN_ISOLATED_TYPE } from './isolation.js';
import { numberFormatter } from './catalogs/number-format.js';
import type { QueryReading } from './query-runs.js';
import type { RenderedNode } from './rendered-node.js';
import type { LyraGenSurfaceState } from './runtime.js';
import type {
  JsonValue,
  LyraGenCatalog,
  LyraGenComponent,
  LyraGenCondition,
  LyraGenLimits,
  LyraGenLiteralArgument,
  LyraGenNode,
  LyraGenNumberFormat,
  LyraGenRecoveryMode,
  LyraGenValueRef,
  LyraGenView,
} from './types.js';

export const defaultFunctions = /* @__PURE__ */ createDefaultFunctions();

/** Default English labels for opt-in panel editing controls; overridable through `.strings` or registered locales. */
export const LYRA_GEN_EDIT_STRINGS = Object.freeze({
  genViewEditToolbar: 'Panel actions',
  genViewEditToolbarNamed: '{label}: {title}',
  genViewEditMoveEarlier: 'Move panel earlier',
  genViewEditMoveLater: 'Move panel later',
  genViewEditTitle: 'Edit panel title',
  genViewEditTitleInput: 'Panel title',
  genViewEditTitleSave: 'Save title',
  genViewEditTitleCancel: 'Cancel title edit',
  genViewEditRemove: 'Remove panel',
});

export type LyraGenEditStringKey = keyof typeof LYRA_GEN_EDIT_STRINGS;

/** Longest a visible page waits for a paint before rendering anyway. */
const FRAME_FALLBACK = 1_000;

// Cooperative limits: one trusted constructor, adapter or setter cannot be preempted. A slice is
// time-budgeted; the step count only bounds a slice when the clock is coarse.
export const RENDER_SLICE_STEPS = 4096;
export const RENDER_SLICE_MS = 4;

/** Stand-in definition for isolation markers: a plain, non-interactive paragraph with no properties or events. */
export const ISOLATED_DEFINITION: LyraGenComponent = Object.freeze({ tag: 'p', properties: Object.freeze({}) }) as LyraGenComponent;

/** Module-load state for one catalog definition; `reported` tracks whether a failure was surfaced to the host. */
export interface LoadState {
  status: 'loading' | 'ready' | 'error';
  generation: number;
  reported?: boolean;
}

export type SettledOutcome = 'ready' | 'error' | 'interrupted' | 'superseded';

export interface SettledDetail {
  readonly surfaceId: string;
  readonly revision: number;
  readonly outcome: SettledOutcome;
}

interface SettleWaiter {
  readonly surfaceId: string | undefined;
  readonly revision: number | undefined;
  /** Waits for the document that was assigned at the call, not for a later revision. */
  readonly assigned: boolean;
  readonly resolve: (detail: SettledDetail) => void;
}

/**
 * Tracks per-revision settlement and `whenSettled()` waiters. Claiming a settlement before emitting
 * a preceding lifecycle event (such as `lr-gen-ready`) prevents a reentrant disconnect or reparent
 * inside that listener from turning a ready revision into `interrupted` or double-settling it.
 */
export class RevisionSettlement {
  pending?: ViewIdentity;
  /** A revision that already settled and is admitted again: its outcome answers waiters, without another event. */
  readmitted?: ViewIdentity;
  last?: SettledDetail;
  private readonly waiters: SettleWaiter[] = [];

  whenSettled(
    committed: ViewIdentity | undefined,
    hasPendingAdmission: boolean,
    revision?: number,
  ): Promise<SettledDetail> {
    const pending = this.pending;
    const target = revision ?? committed?.revision ?? pending?.revision;
    const targetSurface = committed?.surfaceId ?? pending?.surfaceId;
    const last = this.last;
    // A settled revision only answers for the surface it belongs to; another surface waits for its own.
    const sameSurface = last !== undefined && last.surfaceId === targetSurface;
    // A revision pending again (re-armed by a reconnect or a queued re-admission) waits for its new outcome.
    const reAdmittingTarget = hasPendingAdmission && (target === undefined || target === committed?.revision);
    const awaitingAgain = (pending !== undefined && pending.surfaceId === targetSurface && pending.revision === target) || reAdmittingTarget;
    if (last && sameSurface && !awaitingAgain && last.revision === target) return Promise.resolve(last);
    if (last && sameSurface && target !== undefined && target < last.revision) {
      return Promise.resolve({ surfaceId: last.surfaceId, revision: target, outcome: 'superseded' });
    }
    return new Promise(resolve => { this.waiters.push({ surfaceId: targetSurface, revision: target, assigned: committed !== undefined && target === committed.revision, resolve }); });
  }

  /** Atomically claim the armed revision, and record a pending one as `last`, before emitting preceding events. */
  claim(outcome: SettledOutcome): { readonly detail: SettledDetail; readonly repeated: boolean } | undefined {
    const { pending } = this;
    const identity = pending ?? this.readmitted;
    if (!identity) return undefined;
    this.pending = undefined;
    this.readmitted = undefined;
    const detail: SettledDetail = { surfaceId: identity.surfaceId, revision: identity.revision, outcome };
    if (pending) this.last = detail;
    return { detail, repeated: !pending };
  }

  /** Resolve matching waiters for a claimed settlement and emit `lr-gen-settled`, unless the revision had settled before. */
  finish(claimed: ReturnType<RevisionSettlement['claim']>, emit: (detail: SettledDetail) => void): void {
    if (!claimed) return;
    const { detail, repeated } = claimed;
    for (const waiter of this.waiters.splice(0)) {
      if (waiter.surfaceId !== undefined && waiter.surfaceId !== detail.surfaceId) {
        this.waiters.push(waiter);
        continue;
      }
      if (waiter.revision === undefined || waiter.revision === detail.revision) waiter.resolve(detail);
      else if (waiter.revision < detail.revision) {
        waiter.resolve({ surfaceId: detail.surfaceId, revision: waiter.revision, outcome: 'superseded' });
      } else this.waiters.push(waiter);
    }
    if (!repeated) emit(detail);
  }

  /** Answer waiters whose document was replaced by `document` before its admission, which no settlement will name. */
  release(document: ViewIdentity | undefined): void {
    for (const waiter of this.waiters.splice(0)) {
      const { surfaceId, revision, assigned } = waiter;
      if (!assigned || surfaceId === undefined || revision === undefined || (document?.surfaceId === surfaceId && document.revision >= revision)) this.waiters.push(waiter);
      else waiter.resolve({ surfaceId, revision, outcome: 'superseded' });
    }
  }

  settle(outcome: SettledOutcome, emit: (detail: SettledDetail) => void): void {
    this.finish(this.claim(outcome), emit);
  }
}

/** Whether `element` or any composed-tree ancestor (crossing enclosing shadow roots) matches `selector`. */
function matchesComposedAncestor(element: Element | null, selector: string): boolean {
  let current: Element | null = element;
  while (current) {
    if (current.closest(selector)) return true;
    const root = current.getRootNode();
    current = root && root !== current && 'host' in root ? (root as ShadowRoot).host : null;
  }
  return false;
}

/** Whether `element` or any composed-tree ancestor (including the host or an enclosing light-DOM container) is `inert`. */
export function isInertInComposedTree(element: Element | null): boolean {
  return matchesComposedAncestor(element, '[inert]');
}

/** Whether `element` or any composed-tree ancestor is hidden via the `hidden` attribute. */
export function isHiddenInComposedTree(element: Element | null): boolean {
  return matchesComposedAncestor(element, '[hidden]');
}

export interface ViewIdentity {
  readonly surfaceId: string;
  readonly revision: number;
}

export interface PreparedNode {
  readonly record: RenderedNode;
  readonly next: RenderedNode;
  readonly loading: LoadState;
  readonly fresh: boolean;
  readonly children: PreparedNode[];
  parent?: PreparedNode;
  canAssemble: boolean;
}

export interface RenderPlan {
  readonly root: PreparedNode;
  readonly records: Map<string, RenderedNode>;
  readonly commits: PreparedNode[];
  readonly items: ReadonlyMap<string, JsonValue>;
  /** The first repeat that had more items than the component limit leaves room for. */
  readonly cut: LyraGenNode | undefined;
}

/** The inputs one preparation read; a later preparation re-prepares only the nodes whose sources differ. */
export interface RenderInputs {
  readonly generation: number;
  readonly accepted: LyraGenView;
  readonly catalog: LyraGenCatalog;
  readonly locale: string;
  readonly limits?: Partial<LyraGenLimits>;
  readonly functions?: LyraGenFunctionRegistry;
  readonly state?: LyraGenSurfaceState;
  readonly live: JsonValue;
  readonly queries: ReadonlyMap<string, QueryReading>;
  items?: ReadonlyMap<string, JsonValue>;
}

/** Which sources changed since the committed preparation; `items` holds the repeat items it used. */
export interface SourceChanges {
  readonly state: boolean;
  readonly live: boolean;
  readonly queries: ReadonlySet<string>;
  readonly items: ReadonlyMap<string, JsonValue>;
}

/** A validated computation argument entry without a `source` is a literal `{ value }`. */
export type ComputationEntry = LyraGenValueRef | LyraGenLiteralArgument;
export type SourceFilter = Partial<Pick<SourceChanges, 'state' | 'live' | 'queries'>> & { readonly item?: boolean };

export const normalizeRecovery = (value: string | null | undefined): LyraGenRecoveryMode =>
  value === 'isolate' ? 'isolate' : 'strict';

export const compare = (left: JsonValue | undefined, condition: LyraGenCondition): boolean => {
  const expected = condition.value;
  switch (condition.op) {
    case 'truthy': return left !== undefined && left !== null && left !== false && left !== 0 && left !== '' && !(Array.isArray(left) && left.length === 0);
    case 'falsy': return !compare(left, { ...condition, op: 'truthy' });
    case 'equals': return left === expected;
    case 'notEquals': return left !== expected;
    case 'in': return Array.isArray(expected) && expected.includes(left as JsonValue);
    case 'gt': return typeof left === 'number' && typeof expected === 'number' && left > expected;
    case 'gte': return typeof left === 'number' && typeof expected === 'number' && left >= expected;
    case 'lt': return typeof left === 'number' && typeof expected === 'number' && left < expected;
    case 'lte': return typeof left === 'number' && typeof expected === 'number' && left <= expected;
  }
};

/** Host-owned default values, which win over the node's own props. */
export const hostOwnedDefaults = (definition: LyraGenComponent): Record<string, JsonValue> =>
  Object.fromEntries((definition.hostOwned ?? []).map(key => [key, definition.defaults![key]!]));


/**
 * Runs `callback` on the next animation frame. A page that cannot paint (a hidden tab or an
 * undisplayed frame) gets no frames, so a timer stands in: at once when the page is hidden, after a
 * bounded wait otherwise. Returns a canceller.
 */
export function requestFrame(win: Window, callback: () => void): () => void {
  let settled = false;
  let frame = 0;
  const stop = (): void => { settled = true; win.cancelAnimationFrame(frame); win.clearTimeout(timer); };
  const run = (): void => { if (settled) return; stop(); callback(); };
  const timer = win.setTimeout(run, win.document.visibilityState === 'hidden' ? 0 : FRAME_FALLBACK);
  frame = win.requestAnimationFrame(run);
  return () => { if (!settled) stop(); };
}

export const conflictsWithRevision = (previous: LyraGenView | undefined, next: LyraGenView): boolean =>
  previous?.surfaceId === next.surfaceId &&
  (next.revision < previous.revision || (next.revision === previous.revision && !jsonEqual(next, previous)));

/** An own data property of an unadmitted host or model value; accessors, inherited values and throwing proxies read as `undefined`. */
export const ownData = (target: unknown, key: string): unknown => {
  if (target === null || typeof target !== 'object') return undefined;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    return descriptor && 'value' in descriptor ? descriptor.value : undefined;
  } catch { return undefined; }
};

/** Node ids a streaming preview marks open, read defensively and bounded like any view. */
export const previewNodeIds = (partial: unknown): readonly string[] => {
  const ids = ownData(partial, 'partialNodes');
  try {
    if (!Array.isArray(ids)) return [];
    const length = Math.min(ids.length, HARD_LIMIT_VALUES.maxComponents);
    const out: string[] = [];
    for (let index = 0; index < length; index++) {
      const id = ownData(ids, String(index));
      if (typeof id === 'string') out.push(id);
    }
    return out;
  } catch { return []; }
};

/** Surface and revision of a view that has not been admitted yet, without invoking its accessors. */
export const viewIdentity = (view: unknown): ViewIdentity | undefined => {
  const surfaceId = ownData(view, 'surfaceId');
  const revision = ownData(view, 'revision');
  return typeof surfaceId === 'string' && typeof revision === 'number' && Number.isFinite(revision) ? { surfaceId, revision } : undefined;
};

export const countNodes = (node: LyraGenNode): number => {
  let count = 1;
  for (const child of node.children ?? []) count += countNodes(child);
  return count;
};

export const hasEntries = (record: Readonly<Record<string, unknown>> | undefined): boolean => record !== undefined && Object.keys(record).length > 0;

const computedFormatters = new WeakMap<LyraGenNumberFormat, { readonly locale: string; readonly format: (value: number) => string }>();

/** A validated computation `format` shows a finite numeric result as text; an unsupported option keeps the node's props. */
export const formatComputed = (format: LyraGenNumberFormat, value: number, locale: string): string | undefined => {
  let cached = computedFormatters.get(format);
  if (cached?.locale !== locale) {
    try { cached = { locale, format: numberFormatter(format as unknown as Readonly<Record<string, JsonValue>>, locale) }; }
    catch { return undefined; }
    computedFormatters.set(format, cached);
  }
  return cached.format(value);
};

export const literalArgument = (entry: ComputationEntry): entry is LyraGenLiteralArgument => !('source' in entry);

/** A normal render compares repeat items separately. A failed node must retry when its item may have changed. */
export const readsChangedSource = (node: LyraGenNode, changes: SourceFilter): boolean => {
  // A query node's live references read its own query result instead of host live data.
  const query = node.dataQuery !== undefined;
  if (query && changes.queries?.has(node.id)) return true;
  const { state = false, item = false } = changes;
  const live = changes.live === true && !query;
  if (!state && !live && !item) return false;
  if (state && (hasEntries(node.bindings) || hasEntries(node.reads))) return true;
  if (live && hasEntries(node.liveReads)) return true;
  if (item && hasEntries(node.itemReads)) return true;
  const reads = (entry: ComputationEntry): boolean =>
    !literalArgument(entry) && (entry.source === 'state' ? state : entry.source === 'item' ? item : live);
  if (node.visible && reads(node.visible)) return true;
  if (node.checks?.some(reads)) return true;
  for (const { arg } of Object.values(node.computes ?? {})) {
    if (Array.isArray(arg) ? arg.some(reads) : reads(arg as ComputationEntry)) return true;
  }
  return false;
};

const retryReaders = (sources: SourceFilter) => (node: LyraGenNode): boolean => readsChangedSource(node, sources);
export const readsItem = retryReaders({ item: true });
export const readsStateOrItem = retryReaders({ state: true, item: true });
export const readsLiveOrItem = retryReaders({ live: true, item: true });

/** JSON Pointer of a node in the accepted view, or '' for a node only a repeat renders. */
export function nodePathIn(root: LyraGenNode | undefined, id: string): string {
  const pending: { node: LyraGenNode; path: string }[] = root ? [{ node: root, path: '/root' }] : [];
  while (pending.length) {
    const { node, path } = pending.pop()!;
    if (node.id === id) return path;
    node.children?.forEach((child, index) => pending.push({ node: child, path: `${path}/children/${index}` }));
  }
  return '';
}

/** The component definitions a view uses, repeat templates included. */
export function definitionsIn(root: LyraGenNode, definitionOf: (node: LyraGenNode) => LyraGenComponent): Set<LyraGenComponent> {
  const definitions = new Set<LyraGenComponent>();
  const visit = (node: LyraGenNode): void => {
    definitions.add(definitionOf(node));
    node.children?.forEach(visit);
  };
  visit(root);
  return definitions;
}

/** Component definitions reachable without descending into repeat templates (unexpanded repeats stay excluded). */
export function staticDefinitionsIn(root: LyraGenNode, definitionOf: (node: LyraGenNode) => LyraGenComponent): Set<LyraGenComponent> {
  const definitions = new Set<LyraGenComponent>();
  const visit = (node: LyraGenNode): void => {
    definitions.add(definitionOf(node));
    if (!node.repeat) node.children?.forEach(visit);
  };
  visit(root);
  return definitions;
}

/** Build the exported snapshot tree from a committed preparation root, omitting hidden, isolated and failed nodes. */
export function convertExportTree(prepared: PreparedNode, failedNodes: ReadonlyMap<string, LyraGenNode>): LyraGenNode | undefined {
  const { record } = prepared;
  // A failed node shows its fallback, not its props, so it is omitted like an isolated one.
  if (record.hidden || record.node.type === LYRA_GEN_ISOLATED_TYPE || failedNodes.has(record.node.id)) return undefined;
  const children = prepared.children.map(child => convertExportTree(child, failedNodes)).filter((child): child is LyraGenNode => child !== undefined);
  const props = record.preparedInputs?.values ?? record.node.props;
  return {
    id: record.node.id,
    type: record.node.type,
    ...(props && Object.keys(props).length ? { props } : {}),
    ...(record.node.text !== undefined ? { text: record.node.text } : {}),
    ...(record.node.slot !== undefined ? { slot: record.node.slot } : {}),
    ...(record.node.a11y !== undefined ? { a11y: record.node.a11y } : {}),
    ...(children.length ? { children } : {}),
  };
}

/** Give the copies of a repeat template (`row@sa`) ids that a view accepts, without reusing an id of the tree. */
export function admissibleExportIds(root: LyraGenNode): LyraGenNode {
  const used = new Set<string>();
  const collect = (node: LyraGenNode): void => { used.add(node.id); node.children?.forEach(collect); };
  collect(root);
  const rename = (node: LyraGenNode): LyraGenNode => {
    let id = node.id;
    if (id.includes('@')) {
      const base = id.replaceAll('@', ':').slice(0, 120);
      id = base;
      for (let copy = 2; used.has(id); copy++) id = `${base}:${copy}`;
      used.add(id);
    }
    return { ...node, id, ...(node.children ? { children: node.children.map(rename) } : {}) };
  };
  return rename(root);
}

/** Extract announcement text for a node carrying `a11y.live`. */
export function liveNodeTextOf(record: RenderedNode): string {
  if (record.hidden || record.node.a11y?.hidden) return '';
  const direct = record.node.text?.trim();
  if (direct) return direct;
  const content = record.element.textContent?.trim();
  if (content) return content;
  const values = record.preparedInputs?.values;
  if (!values) return '';
  for (const key of ['message', 'text', 'description', 'heading', 'label', 'value']) {
    const candidate = own(values, key);
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return String(candidate);
  }
  return '';
}
