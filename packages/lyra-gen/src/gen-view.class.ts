import { html, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { acquireAnnouncementSink, type AnnouncementSink } from '@aceshooting/lyra-ui/utilities/announcer.js';
import { initialCatalog } from './catalogs/examples.js';
import { validateContentProperties } from './content-policy.js';
import { createAction, createSurfaceState, diffViews, reconcileSurfaceState, restoreSnapshot as validateSnapshot, validateView, type LyraGenSnapshot, type LyraGenSurfaceState, type LyraGenViewChanges } from './runtime.js';
import { setSurfaceStateWithLimits } from './surface-state.js';
import { HARD_LIMIT_VALUES, jsonEqual } from './json-admission.js';
import { propertyProblems, validateCanonicalView } from './isolation.js';
import { readPointer } from './references.js';
import { escapePointerSegment, resolveLimits, snapshotJson, validateSchema } from './schema.js';
import { notifyFailureCategories, type LyraGenFailureCallback } from './diagnostics.js';
import { EXPORT_HEADING_KEYS, LYRA_GEN_STRINGS } from './localization.js';
import type { DataExportHeadings } from './data-export.js';
import { LYRA_GEN_ISOLATED_TYPE } from './isolation.js';
import { loadCatalogComponent } from './preload.js';
import { inheritedAccessibleName, ownAccessibleName } from './accessible-name.js';
import { styles } from './gen-view.styles.js';
import { createDefaultFunctions, type LyraGenFunctionRegistry } from './functions.js';
import type { LyraGenPartialView } from './partial-view.js';
import { keepSeriesKey } from './series-key.js';
import type { LyraGenCondition, LyraGenDataQuery, LyraGenLiteralArgument, LyraGenNumberFormat, LyraGenQueryDefinition, LyraGenValueRef } from './types.js';
import { numberFormatter } from './catalogs/number-format.js';
import type { JsonValue, LyraGenAction, LyraGenCatalog, LyraGenComponent, LyraGenDiagnostic, LyraGenLimits, LyraGenNode, LyraGenRecoveryMode, LyraGenResult, LyraGenView } from './types.js';

export type LyraGenViewStatus = 'empty' | 'loading' | 'ready' | 'error' | 'interrupted';
export interface LyraGenReady {
  readonly surfaceId: string;
  readonly revision: number;
  /**
   * Nodes this revision added, changed or removed relative to the previous ready revision of the
   * same surface; absent for a surface's first ready revision.
   */
  readonly changes?: LyraGenViewChanges;
}
/** How a revision ended: `ready` rendered, `error` was rejected or failed to load, `interrupted` by a disconnect, `superseded` by another document. */
export type LyraGenSettledOutcome = 'ready' | 'error' | 'interrupted' | 'superseded';
/** `lr-gen-settled` detail, and what `whenSettled()` resolves: the final outcome of one document revision. */
export interface LyraGenSettled {
  readonly surfaceId: string;
  readonly revision: number;
  readonly outcome: LyraGenSettledOutcome;
}
export type LyraGenConfirmation = (action: LyraGenAction, signal: AbortSignal) => boolean | Promise<boolean>;
/** One host data query run; resolve with bounded JSON data. Respect `signal`: superseded runs are aborted. */
export interface LyraGenQueryRequest {
  readonly surfaceId: string;
  readonly nodeId: string;
  readonly name: string;
  readonly params: JsonValue;
  readonly signal: AbortSignal;
}
export type LyraGenQueryProvider = (request: LyraGenQueryRequest) => unknown;
interface QueryRun { key: string; controller: AbortController; status: 'pending' | 'ready' | 'error'; value?: JsonValue }
export interface LyraGenStateChange {
  readonly surfaceId: string;
  readonly revision: number;
  readonly nodeId: string;
  readonly values: JsonValue;
  readonly dirty: readonly string[];
}
export interface LyraGenViewEventMap {
  'lr-gen-action': CustomEvent<LyraGenAction>;
  'lr-gen-ready': CustomEvent<LyraGenReady>;
  'lr-gen-settled': CustomEvent<LyraGenSettled>;
  'lr-gen-state-change': CustomEvent<LyraGenStateChange>;
  'lr-gen-error': CustomEvent<LyraGenErrorDetail>;
}
/**
 * `lr-gen-error` detail. `rejected` is `false` only for an accepted view whose component-local defects
 * were contained by `recovery="isolate"`: it renders, `isolated` lists the replaced node ids and the
 * diagnostics are warnings. Check `rejected` (or `status`) before treating the event as a failure.
 */
export interface LyraGenErrorDetail {
  readonly diagnostics: readonly LyraGenDiagnostic[];
  /** `true` for a rejected view or state, a failed load or a refused action. */
  readonly rejected: boolean;
  /** Ids of the nodes replaced by isolation markers; empty when `rejected` is `true`. */
  readonly isolated: readonly string[];
}
interface RenderedNode {
  node: LyraGenNode;
  definition: LyraGenComponent;
  element: HTMLElement;
  childMount?: HTMLElement;
  ready: boolean;
  defaults: Map<string, unknown>;
  assigned: Set<string>;
  /** Last authored value of each `initialProperties` entry, so the control keeps its own later changes. */
  initialApplied?: Map<string, unknown>;
  preparedInputs?: { readonly locale: string; readonly values: Readonly<Record<string, JsonValue>> };
  prepared?: Readonly<Record<string, unknown>>;
  text?: Text;
  /** Whether the node's `visible` condition currently hides it. */
  hidden?: boolean;
}
const defaultFunctions = /* @__PURE__ */ createDefaultFunctions();
const compare = (left: JsonValue | undefined, condition: LyraGenCondition): boolean => {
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
/** `data` marks an error caused by property preparation, which a later document may repair; module failures stay sticky. */
interface LoadState { status: 'loading' | 'ready' | 'error'; generation: number; data?: boolean }
/** A failed component load, as opposed to data the component could not accept. */
/** Host-owned default values, which win over the node's own props. */
const hostOwnedDefaults = (definition: LyraGenComponent): Record<string, JsonValue> =>
  Object.fromEntries((definition.hostOwned ?? []).map(key => [key, definition.defaults![key]!]));
const failedLoad = (state: LoadState): boolean => state.status === 'error' && !state.data;
/** Longest a visible page waits for a paint before rendering anyway. */
const FRAME_FALLBACK = 1_000;
/**
 * Runs `callback` on the next animation frame. A page that cannot paint (a hidden tab or an
 * undisplayed frame) gets no frames, so a timer stands in: at once when the page is hidden, after a
 * bounded wait otherwise. Returns a canceller.
 */
function requestFrame(win: Window, callback: () => void): () => void {
  let settled = false;
  let frame = 0;
  const stop = (): void => { settled = true; win.cancelAnimationFrame(frame); win.clearTimeout(timer); };
  const run = (): void => { if (settled) return; stop(); callback(); };
  const timer = win.setTimeout(run, win.document.visibilityState === 'hidden' ? 0 : FRAME_FALLBACK);
  frame = win.requestAnimationFrame(run);
  return () => { if (!settled) stop(); };
}
const conflictsWithRevision = (previous: LyraGenView | undefined, next: LyraGenView): boolean =>
  previous?.surfaceId === next.surfaceId &&
  (next.revision < previous.revision || (next.revision === previous.revision && !jsonEqual(next, previous)));
/** An own data property of an unadmitted host or model value; accessors, inherited values and throwing proxies read as `undefined`. */
const ownData = (target: unknown, key: string): unknown => {
  if (target === null || typeof target !== 'object') return undefined;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    return descriptor && 'value' in descriptor ? descriptor.value : undefined;
  } catch { return undefined; }
};
/** Whether every query run still has the status and value a preparation read. */
const sameQueries = (runs: ReadonlyMap<string, QueryRun>, read: ReadonlyMap<string, QuerySignature>): boolean => {
  if (runs.size !== read.size) return false;
  for (const [nodeId, run] of runs) {
    const signature = read.get(nodeId);
    if (signature?.run !== run || signature.status !== run.status || signature.value !== run.value) return false;
  }
  return true;
};
/** Node ids a streaming preview marks open, read defensively and bounded like any view. */
const previewNodeIds = (partial: unknown): readonly string[] => {
  const ids = ownData(partial, 'partialNodes');
  try {
    if (!Array.isArray(ids)) return [];
    const length = Math.min(ids.length, HARD_LIMIT_VALUES.maxComponents);
    const out: string[] = [];
    for (let index = 0; index < length; index++) { const id = ownData(ids, String(index)); if (typeof id === 'string') out.push(id); }
    return out;
  } catch { return []; }
};
interface ViewIdentity { readonly surfaceId: string; readonly revision: number }
/** Surface and revision of a view that has not been admitted yet, without invoking its accessors. */
const viewIdentity = (view: unknown): ViewIdentity | undefined => {
  const surfaceId = ownData(view, 'surfaceId'), revision = ownData(view, 'revision');
  return typeof surfaceId === 'string' && typeof revision === 'number' && Number.isFinite(revision) ? { surfaceId, revision } : undefined;
};

interface PreparedNode {
  readonly record: RenderedNode;
  readonly next: RenderedNode;
  readonly loading: LoadState;
  readonly fresh: boolean;
  readonly children: PreparedNode[];
  parent?: PreparedNode;
  canAssemble: boolean;
}
interface RenderPlan {
  readonly root: PreparedNode;
  readonly records: Map<string, RenderedNode>;
  readonly definitions: Set<LyraGenComponent>;
  readonly commits: PreparedNode[];
  readonly items: ReadonlyMap<string, JsonValue>;
}
interface QuerySignature { readonly run: QueryRun; readonly status: QueryRun['status']; readonly value?: JsonValue }
/** The inputs one preparation read; a later preparation re-prepares only the nodes whose sources differ. */
interface RenderInputs {
  readonly generation: number;
  readonly accepted: LyraGenView;
  readonly catalog: LyraGenCatalog;
  readonly locale: string;
  readonly limits?: Partial<LyraGenLimits>;
  readonly functions?: LyraGenFunctionRegistry;
  readonly state?: LyraGenSurfaceState;
  readonly live: JsonValue;
  readonly queries: ReadonlyMap<string, QuerySignature>;
  items?: ReadonlyMap<string, JsonValue>;
}
/** Which sources changed since the committed preparation; `items` holds the repeat items it used. */
interface SourceChanges {
  readonly state: boolean;
  readonly live: boolean;
  readonly queries: ReadonlySet<string>;
  readonly items: ReadonlyMap<string, JsonValue>;
}
interface QueryRequest { readonly key: string; readonly name: string; readonly params: JsonValue }
interface QueryRequestCache {
  readonly definition: LyraGenQueryDefinition;
  readonly limits: Readonly<LyraGenLimits>;
  readonly surfaceId: string;
  readonly reads: readonly (JsonValue | undefined)[];
  readonly request?: QueryRequest;
}
const own = <T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined;
const EMPTY_QUERIES: ReadonlySet<string> = new Set();
const EMPTY_ITEMS: ReadonlyMap<string, JsonValue> = new Map();
const hasEntries = (record: Readonly<Record<string, unknown>> | undefined): boolean => {
  for (const key in record) if (Object.hasOwn(record, key)) return true;
  return false;
};
const computedFormatters = new WeakMap<LyraGenNumberFormat, { readonly locale: string; readonly format: (value: number) => string }>();
/** A validated computation `format` shows a finite numeric result as text; an unsupported option keeps the node's props. */
const formatComputed = (format: LyraGenNumberFormat, value: number, locale: string): string | undefined => {
  let cached = computedFormatters.get(format);
  if (cached?.locale !== locale) {
    try { cached = { locale, format: numberFormatter(format as unknown as Readonly<Record<string, JsonValue>>, locale) }; }
    catch { return undefined; }
    computedFormatters.set(format, cached);
  }
  return cached.format(value);
};
/** A validated computation argument entry without a `source` is a literal `{ value }`. */
type ComputationEntry = LyraGenValueRef | LyraGenLiteralArgument;
const literalArgument = (entry: ComputationEntry): entry is LyraGenLiteralArgument => !('source' in entry);
/** Whether preparing `node` reads a source in `changes` (repeat items are compared separately). */
const readsChangedSource = (node: LyraGenNode, changes: SourceChanges): boolean => {
  // A query node's live references read its own query result instead of host live data.
  const query = node.dataQuery !== undefined;
  if (query && changes.queries.has(node.id)) return true;
  const state = changes.state, live = changes.live && !query;
  if (!state && !live) return false;
  if (state && (hasEntries(node.bindings) || hasEntries(node.reads))) return true;
  if (live && hasEntries(node.liveReads)) return true;
  const reads = (ref: LyraGenValueRef): boolean => ref.source === 'state' ? state : ref.source !== 'item' && live;
  if (node.visible && reads(node.visible)) return true;
  if (node.checks?.some(reads)) return true;
  for (const computation of Object.values(node.computes ?? {})) {
    const arg = computation.arg;
    if (Array.isArray(arg) ? (arg as readonly ComputationEntry[]).some(entry => !literalArgument(entry) && reads(entry)) : !literalArgument(arg as ComputationEntry) && reads(arg as LyraGenValueRef)) return true;
  }
  return false;
};
/** Whether preparing `node` reads repeat-item values directly. */
const readsItem = (node: LyraGenNode): boolean => {
  if (hasEntries(node.itemReads)) return true;
  if (node.visible?.source === 'item') return true;
  if (node.checks?.some(check => check.source === 'item')) return true;
  for (const computation of Object.values(node.computes ?? {})) {
    const arg = computation.arg;
    if (Array.isArray(arg) ? (arg as readonly ComputationEntry[]).some(entry => !literalArgument(entry) && entry.source === 'item') : !literalArgument(arg as ComputationEntry) && (arg as LyraGenValueRef).source === 'item') return true;
  }
  return false;
};

/** Stand-in definition for isolation markers: a plain, non-interactive paragraph with no properties or events. */
const ISOLATED_DEFINITION: LyraGenComponent = Object.freeze({ tag: 'p', properties: Object.freeze({}) }) as LyraGenComponent;

// Cooperative limits: one trusted constructor, adapter or setter cannot be preempted. A slice is
// time-budgeted; the step count only bounds a slice when the clock is coarse.
const RENDER_SLICE_STEPS = 4096;
const RENDER_SLICE_MS = 4;

/**
 * Render a validated, bounded generated view using a host-owned component catalog.
 * Stable node identities retain control DOM and dirty values across increasing revisions.
 * Model data cannot choose module paths, event listeners, HTML, or action permissions.
 *
 * Native form nodes contain form-associated Lyra controls. Their own validation and reset
 * contracts remain active; this renderer is a form container, not a form-associated control.
 * Submit actions without an explicit payload receive the current bound values.
 *
 * Per-instance `strings` overrides reach every generated Lyra child too, unless the generated
 * node sets that child's `strings` itself; the locale is inherited through the document as usual.
 *
 * Read-only status and busy describe renderer readiness. The host aria-busy attribute is
 * managed by this component. Ready means encountered modules and generated child updates
 * have settled; it does not certify remote data or media loaded independently by a child.
 * Readiness never moves focus or announces completion automatically.
 *
 * @event {CustomEvent<LyraGenSettled>} lr-gen-settled - Once per committed document revision when it ends, with `outcome` `ready` (after `lr-gen-ready`), `error` (rejected or a load failed), `interrupted` (the element was disconnected) or `superseded` (another document replaced it first). `whenSettled()` resolves with the same detail.
 * @event {CustomEvent<LyraGenReady>} lr-gen-ready - Once per successfully rendered surface revision, after child updates settle; `changes` lists the node ids added, changed or removed since the previous ready revision of the same surface.
 * @event {CustomEvent<LyraGenAction>} lr-gen-action - A validated host action request; no work is executed.
 * @event {CustomEvent<LyraGenStateChange>} lr-gen-state-change - User edit or reset proposal, including complete bound values.
 * @event {CustomEvent<LyraGenErrorDetail>} lr-gen-error - Validation, loading, or action failure (`rejected: true`), or warnings for an accepted view whose `isolated` node ids were contained by `recovery="isolate"` (`rejected: false`); check `rejected` before treating it as a failure.
 * @cssprop [--lr-gen-heading-font-size=var(--lr-font-size-lg)] - Generated heading size.
 * @cssprop [--lr-gen-heading-font-weight=var(--lr-font-weight-semibold)] - Generated heading weight.
 * @cssprop [--lr-gen-heading-margin=0] - Generated heading margin.
 * @cssprop [--lr-gen-text-font-size=var(--lr-font-size-m)] - Generated paragraph size.
 * @cssprop [--lr-gen-text-margin=0] - Generated paragraph margin.
 * @cssprop [--lr-gen-board-intrinsic-inline-size=20rem] - Inline size a dashboard board container claims while shrink-to-fit layout sizes it.
 * @csspart surface - Generated content container.
 * @csspart loading - A pending component's localized placeholder.
 * @csspart error - A localized failure message.
 * @csspart empty - Empty-document message.
 * @csspart partial - A generated component whose subtree is still streaming in a `partial` preview.
 * @csspart query-pending - A generated component whose data query is running; it keeps its last result.
 * @csspart query-failed - A generated component whose latest data query failed; it keeps its last result.
 * @csspart changed - A generated component added or changed by the latest ready revision of the same surface; cleared at the next ready revision. Unstyled by default, so a host highlight (for example a short animation) is opt-in and should respect `prefers-reduced-motion`.
 * @csspart isolated - Non-interactive fallback that replaces one component contained by `recovery="isolate"`.
 * @cssprop --lr-gen-loading-block-size - Default reserved block size during loading.
 */
export class LyraGenViewElement extends LyraElement<LyraGenViewEventMap> {
  static override styles = [LyraElement.styles, styles];
  /** @internal Scoped English defaults for this companion. */
  protected static readonly defaultStrings = LYRA_GEN_STRINGS;

  /** Host-owned constructed sheets adopted after the view styles. Replace the array to update it.
   * Each sheet must belong to this element's document. Generated content supplies no CSS. */
  @property({ attribute: false }) viewStyles: readonly CSSStyleSheet[] = [];
  private adoptedViewStyles: readonly CSSStyleSheet[] = [];

  private syncViewStyles(sheets: readonly CSSStyleSheet[]): void {
    const root = this.shadowRoot;
    if (!root || !('adoptedStyleSheets' in root)) return;
    if (sheets.length === 0 && this.adoptedViewStyles.length === 0) return;
    const retained = root.adoptedStyleSheets.filter(sheet => !this.adoptedViewStyles.includes(sheet));
    const additions = [...new Set(sheets)].filter(sheet => !retained.includes(sheet));
    try {
      root.adoptedStyleSheets = [...retained, ...additions];
      this.adoptedViewStyles = additions;
    } catch (error) {
      // Native adoption rejects non-constructed sheets and sheets belonging to another document.
      if (!(error && typeof error === 'object' && 'name' in error && error.name === 'NotAllowedError')) throw error;
      root.adoptedStyleSheets = retained;
      this.adoptedViewStyles = [];
    }
  }

  /** Optional local observation of coarse failure categories; receives no source or diagnostic details. */
  @property({ attribute: false }) failureCategories?: LyraGenFailureCallback;
  /** Host resource limits; omitted values keep defaults and overrides cannot exceed hard ceilings. */
  @property({ attribute: false }) limits?: Partial<LyraGenLimits>;
  /**
   * Validation recovery. `strict` (default; any other value behaves as strict) rejects the whole view on
   * any error; `isolate` replaces only a component-local defective node by a localized fallback with
   * part `isolated` and keeps every other node, its state, focus and actions.
   * @attr recovery
   */
  @property({ reflect: true }) recovery: LyraGenRecoveryMode = 'strict';
  /**
   * Bring a stored document up to today's contract before validation, like `validateView(view, catalog,
   * { legacy: true, normalize: true })`: each role's trusted `legacy` normalizer rewrites retired props
   * and the `normalize` repairs apply (for example a hidden legend on a multi-dataset chart is kept),
   * so an older stored document renders instead of having those nodes rejected or isolated. Off by default.
   * @attr legacy
   */
  @property({ type: Boolean, reflect: true }) legacy = false;
  /** Complete view; publish a higher revision to patch the same surface. */
  @property({ attribute: false }) document?: LyraGenView;
  /** Trusted catalog; only its declared tags, properties, and loaders are used. */
  @property({ attribute: false }) catalog: LyraGenCatalog = initialCatalog;
  /** Initial values, or authoritative values in controlled mode. Reassignment replaces local state. */
  @property({ attribute: false }) bindingState: JsonValue = {};
  /**
   * Host-published live data that nodes display through their `liveReads` member. Reassigning it
   * re-renders the affected properties without a new revision, a state change or revalidation;
   * a value that is missing or violates its property schema leaves the node's own `props` value.
   * Each value a node reads is copied and frozen once per assignment; a value that cannot be
   * admitted within the hard limits (accessors, throwing proxies, cycles) reads as missing. Assign
   * new data instead of changing it in place.
   */
  @property({ attribute: false }) liveData: JsonValue = {};
  /**
   * Host executor for catalog `queries` that generated nodes name through `dataQuery`. It runs once per
   * distinct argument set; a parameter change aborts the superseded run. While a run is pending or
   * after it fails, the node keeps its last result and carries the `query-pending` or `query-failed`
   * part. Without a provider, query nodes show their own props.
   */
  @property({ attribute: false }) queryProvider?: LyraGenQueryProvider;
  /** Host pure-function registry for generated `computes`; defaults to the built-in bounded functions (formatNumber, pluralCategory, sum, count, multiply, divide, percentOf, round, clamp). */
  @property({ attribute: false }) functions?: LyraGenFunctionRegistry;
  /**
   * A streaming preview from a progressive parser. It renders until the committed `document` for the
   * same surface and revision arrives: the surface is inert, no `lr-gen-ready` fires, no data query
   * starts, state is not reconciled, and nodes whose subtree is still open carry the `partial` part and
   * `aria-busy`. The committed state and revision are kept apart from the preview: the commit is
   * reconciled and revision-checked against the last committed document. A preview without a readable
   * own `view.surfaceId` and `view.revision` is ignored. Clear it when the stream fails or is cancelled.
   */
  @property({ attribute: false }) partial?: LyraGenPartialView;
  /** Emit edit proposals and keep displaying bindingState until the host updates it. */
  @property({ type: Boolean }) controlled = false;
  /** Optional host allowlist that further narrows the catalog's action permissions. */
  @property({ attribute: false }) enabledActions?: readonly string[];
  /** Host-only confirmation callback for catalog actions marked confirm. */
  @property({ attribute: false }) confirmAction?: LyraGenConfirmation;

  /** Current renderer state; a disconnected nonempty view is interrupted. */
  get status(): LyraGenViewStatus {
    if (!this.viewSource) return 'empty';
    if (!this.isConnected) return 'interrupted';
    if (this.viewSource !== this.processedDocument || this.catalog !== this.processedCatalog || this.bindingState !== this.processedBindingState || this.limits !== this.processedLimits) return 'loading';
    return this.readinessStatus;
  }

  /**
   * Resolves with how a committed document revision ended; never rejects. Without `revision` it waits
   * for the current document's revision (or the next one when there is no document yet); a revision
   * that already ended resolves at once, and a lower one that never rendered resolves `superseded`.
   */
  whenSettled(revision?: number): Promise<LyraGenSettled> {
    const committed = this.previewing ? undefined : viewIdentity(this.document);
    const pending = this.pendingSettle;
    const target = revision ?? pending?.revision ?? committed?.revision;
    const last = this.lastSettled;
    // A settled revision only answers for the surface it belongs to; another surface waits for its own.
    const sameSurface = last !== undefined && last.surfaceId === (pending?.surfaceId ?? viewIdentity(this.document)?.surfaceId);
    // A revision pending again (re-armed by a reconnect) waits for its new outcome, not the earlier one.
    const awaitingAgain = pending !== undefined && pending.revision === target;
    if (last && sameSurface && !awaitingAgain && (target === undefined ? viewIdentity(this.document)?.revision === last.revision : last.revision === target)) return Promise.resolve(last);
    if (last && sameSurface && target !== undefined && target < last.revision) return Promise.resolve({ surfaceId: last.surfaceId, revision: target, outcome: 'superseded' });
    return new Promise(resolve => { this.settleWaiters.push({ revision: target, resolve }); });
  }
  private pendingSettle?: { readonly surfaceId: string; readonly revision: number };
  /** Rendered elements a `visible` condition currently hides. */
  private readonly conditionHidden = new WeakSet<HTMLElement>();
  private lastSettled?: LyraGenSettled;
  private readonly settleWaiters: { readonly revision: number | undefined; readonly resolve: (detail: LyraGenSettled) => void }[] = [];
  private settle(outcome: LyraGenSettledOutcome): void {
    const pending = this.pendingSettle;
    if (!pending) return;
    this.pendingSettle = undefined;
    const detail: LyraGenSettled = { surfaceId: pending.surfaceId, revision: pending.revision, outcome };
    this.lastSettled = detail;
    for (const waiter of this.settleWaiters.splice(0)) {
      if (waiter.revision === undefined || waiter.revision === detail.revision) waiter.resolve(detail);
      else if (waiter.revision < detail.revision) waiter.resolve({ surfaceId: detail.surfaceId, revision: waiter.revision, outcome: 'superseded' });
      else this.settleWaiters.push(waiter);
    }
    this.emit('lr-gen-settled', detail);
  }

  /**
   * The streaming preview while it is ahead of the committed document, otherwise the document. A
   * preview whose view has no readable surface id and revision is ignored.
   */
  private get previewing(): boolean {
    const preview = viewIdentity(ownData(this.partial, 'view'));
    if (!preview) return false;
    const document = viewIdentity(this.document);
    return !(document && document.surfaceId === preview.surfaceId && document.revision >= preview.revision);
  }
  private get viewSource(): LyraGenView | undefined { return this.previewing ? ownData(this.partial, 'view') as LyraGenView : this.document; }
  private previewNodes: ReadonlySet<string> = new Set();
  private acceptedPreview = false;
  /** The last committed view and its state while a streaming preview is displayed instead. */
  private committedBase?: { readonly view: LyraGenView; readonly state: LyraGenSurfaceState };
  /** The committed baseline: the accepted view itself unless a preview is displayed. */
  private get committed(): { readonly view: LyraGenView; readonly state?: LyraGenSurfaceState } | undefined {
    if (this.acceptedPreview) return this.committedBase;
    return this.accepted ? { view: this.accepted, ...(this.localState ? { state: this.localState } : {}) } : undefined;
  }

  /** Whether current document admission, module loading, or child rendering is pending. */
  get busy(): boolean { return this.status === 'loading'; }

  /**
   * The accepted, normalized view of the current surface and revision, paired with `surfaceState`.
   * `undefined` while the view is empty, rejected, or only a streaming `partial` preview. It changes in
   * the update that admits a new document, so read it after `updateComplete`.
   */
  get acceptedView(): LyraGenView | undefined {
    return this.accepted && this.localState && !this.invalid && !this.acceptedPreview ? this.accepted : undefined;
  }

  /**
   * The current binding state of `acceptedView`: a frozen snapshot of its surface id, revision, bound
   * values, dirty pointers and owners. Uncontrolled, it follows accepted edits, resets and revision
   * reconciliation; controlled, it reflects the host's `bindingState`, never an unaccepted proposal.
   * Pass it, or this element, to `exportViewData()` and `createModelContext()`. `undefined` whenever
   * `acceptedView` is.
   */
  get surfaceState(): LyraGenSurfaceState | undefined {
    return this.acceptedView ? this.localState : undefined;
  }

  private snapshotRestore?: { readonly snapshot: LyraGenSnapshot; readonly catalog: LyraGenCatalog };
  private processedLimits?: Partial<LyraGenLimits>;
  private limitsCache?: { readonly input?: Partial<LyraGenLimits>; readonly value: Readonly<LyraGenLimits> };
  private get resolvedLimits(): Readonly<LyraGenLimits> {
    const cache = this.limitsCache;
    if (cache && cache.input === this.limits) return cache.value;
    const value = Object.freeze(resolveLimits(this.limits ?? {}));
    this.limitsCache = { input: this.limits, value };
    return value;
  }

  private readinessStatus: LyraGenViewStatus = 'empty';
  private processedDocument?: LyraGenView;
  private processedCatalog?: LyraGenCatalog;
  private processedBindingState?: JsonValue;
  private readinessTask?: AbortController;
  private emittedReady?: LyraGenReady;
  private readyView?: LyraGenView;
  private readonly queryRuns = new Map<string, QueryRun>();
  /** Current item of every rendered repeat-template node, rebuilt on each preparation. */
  private itemValues = new Map<string, JsonValue>();
  private readinessErrorGeneration?: number;
  private accepted?: LyraGenView;
  private acceptedSource?: LyraGenView;
  private acceptedCatalog?: LyraGenCatalog;
  private localState?: LyraGenSurfaceState;
  private invalid = false;
  private nodes = new Map<string, RenderedNode>();
  /** The committed preparation tree, kept so `exportSnapshot()` can describe what is displayed. */
  private exportRoot?: PreparedNode;
  private renderTask?: AbortController;
  /** Whether the in-flight render still matches every input except live data. */
  private renderCurrent?: () => boolean;
  private liveSnapshot?: { readonly input: unknown; readonly values: Map<string, LyraGenResult<JsonValue>> };
  /**
   * An owned, frozen copy of the live value at `pointer`, admitted within the hard ceiling and taken
   * once per assignment (or `requestUpdate('liveData')`). Only values nodes read are copied, so an
   * update costs what it displays, and the size of the host's other data neither slows nor fails it.
   */
  private readLiveData(pointer: string): LyraGenResult<JsonValue> {
    const input: unknown = this.liveData;
    if (!this.liveSnapshot || this.liveSnapshot.input !== input) this.liveSnapshot = { input, values: new Map() };
    const { values } = this.liveSnapshot;
    let result = values.get(pointer);
    if (!result) {
      const found = readPointer((input ?? {}) as JsonValue, pointer);
      result = found.ok ? snapshotJson(found.value, HARD_LIMIT_VALUES) : found;
      values.set(pointer, result);
    }
    return result;
  }
  /** Whether the inputs of the last render that threw are still current. */
  private renderFailed?: () => boolean;
  /** Live data changed while a render was in flight; it re-prepares the affected nodes after committing. */
  private renderFollowUp = false;
  /** Inputs of the last committed preparation, for incremental re-preparation. */
  private committedInputs?: RenderInputs;
  private readonly queryRequests = new WeakMap<LyraGenDataQuery, QueryRequestCache>();
  private renderComplete: Promise<void> = Promise.resolve();
  private committedSource?: LyraGenView;
  private readonly loads = new Map<LyraGenComponent, LoadState>();
  /** Nodes whose own values could not be prepared in this generation; each renders its own fallback. */
  private readonly failedNodes = new Map<string, LyraGenNode>();
  private clearFailedNodes(predicate: (node: LyraGenNode) => boolean): void {
    for (const [id, node] of this.failedNodes) if (predicate(node)) this.failedNodes.delete(id);
  }
  private readonly confirmations = new Map<string, AbortController>();
  private generation = 0;
  private announcement?: AnnouncementSink;
  private cancelFrame?: () => void;
  private finishFrame?: () => void;
  private mounted = false;

  override connectedCallback(): void {
    super.connectedCallback();
    this.syncViewStyles(this.viewStyles);
    this.announcement = acquireAnnouncementSink('polite', { document: this.ownerDocument, source: this });
    this.setReadiness(this.viewSource ? 'loading' : 'empty');
    // A reconnect re-renders the committed revision, so it is pending again unless it already ended
    // ready, or was rejected (a rejected document is only validated again when an input changes).
    const document = this.previewing ? undefined : viewIdentity(this.document);
    if (document && !this.pendingSettle && !this.invalid && !(this.lastSettled?.outcome === 'ready' && this.lastSettled.surfaceId === document.surfaceId && this.lastSettled.revision === document.revision)) this.pendingSettle = { surfaceId: document.surfaceId, revision: document.revision };
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.syncViewStyles([]);
    super.disconnectedCallback();
    this.generation++;
    this.renderTask?.abort();
    this.renderTask = undefined;
    this.readinessTask?.abort();
    this.readinessTask = undefined;
    this.setReadiness(this.viewSource ? 'interrupted' : 'empty');
    this.settle('interrupted');
    this.cancelConfirmations();
    for (const run of this.queryRuns.values()) run.controller.abort();
    this.queryRuns.clear();
    this.announcement?.release();
    this.announcement = undefined;
    // A reconnected view starts pending loads again and retries components that failed to load.
    for (const [definition, state] of this.loads) if (state.status === 'loading' || failedLoad(state)) this.loads.delete(definition);
    this.cancelFrame?.();
    this.cancelFrame = undefined;
    this.finishFrame?.();
    this.finishFrame = undefined;
  }

  /** Coalesce property bursts into one paint without leaving disconnected updates pending. */
  protected override async scheduleUpdate(): Promise<void> {
    const win = this.ownerDocument.defaultView;
    if (this.isConnected && win) {
      await new Promise<void>(resolve => {
        this.finishFrame = resolve;
        this.cancelFrame = requestFrame(win, () => {
          this.cancelFrame = undefined;
          this.finishFrame = undefined;
          resolve();
        });
      });
    }
    await super.scheduleUpdate();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Rapid live data must not restart a render before it commits: let it finish, then re-prepare
    // only the nodes that read live data.
    const coalesce = changed.size > 0 && [...changed.keys()].every(key => key === 'liveData') && this.renderCurrent?.() === true;
    if (coalesce) this.renderFollowUp = true;
    else {
      this.renderTask?.abort();
      this.renderTask = undefined;
      this.renderCurrent = undefined;
    }
    this.readinessTask?.abort();
    this.readinessTask = undefined;
    this.processedDocument = this.viewSource;
    this.processedCatalog = this.catalog;
    this.processedBindingState = this.bindingState;
    this.processedLimits = this.limits;
    this.setReadiness(this.viewSource ? 'loading' : 'empty');
    // Every path, including an empty or rejected view, reconciles the running queries afterwards.
    this.admit(changed);
    if (changed.has('liveData')) this.liveSnapshot = undefined;
    if (changed.has('liveData')) this.clearFailedNodes(node => readsChangedSource(node, { state: false, live: true, queries: EMPTY_QUERIES, items: EMPTY_ITEMS }) || readsItem(node));
    if (changed.has('functions')) this.clearFailedNodes(node => hasEntries(node.computes));
    if (changed.has('queryProvider')) this.clearFailedNodes(node => node.dataQuery !== undefined || readsItem(node));
    if (changed.has('enabledActions') || changed.has('confirmAction')) this.cancelConfirmations();
    this.syncQueries(changed.has('queryProvider') || changed.has('catalog'));
    // A failed render stays failed until one of its inputs changes; `updated()` starts no new one.
    if (this.accepted && !this.invalid && this.renderFailed?.()) this.setReadiness('error');
  }

  /** Validate and accept the current view source, or clear or reject it. */
  private admit(changed: PropertyValues): void {
    if (changed.has('document') || changed.has('partial') || changed.has('catalog') || changed.has('limits') || changed.has('recovery') || changed.has('legacy')) {
      if (changed.has('document') || changed.has('partial')) {
        const document = this.previewing ? undefined : viewIdentity(this.document);
        const pending = this.pendingSettle;
        if (pending && !(document && document.surfaceId === pending.surfaceId && document.revision === pending.revision)) this.settle('superseded');
        if (document && !this.pendingSettle && changed.has('document') && !(this.lastSettled?.surfaceId === document.surfaceId && this.lastSettled.revision === document.revision && this.lastSettled.outcome === 'ready')) this.pendingSettle = { surfaceId: document.surfaceId, revision: document.revision };
      }
      this.generation++;
      this.cancelConfirmations();
      for (const state of this.loads.values()) if (state.status === 'error' && state.data) { state.status = 'ready'; state.data = false; }
      this.failedNodes.clear();
      // A new document retries components and queries whose earlier load failed, such as after a network blip.
      if (changed.has('document')) {
        for (const [definition, state] of this.loads) if (failedLoad(state)) this.loads.delete(definition);
        for (const run of this.queryRuns.values()) if (run.status === 'error') run.controller.abort();
      }
      if (changed.has('catalog')) { this.loads.clear(); this.nodes.clear(); }
      if (!this.viewSource) { this.accepted = undefined; this.localState = undefined; this.committedBase = undefined; this.acceptedPreview = false; this.invalid = false; return; }
      const validation = { limits: this.resolvedLimits, recovery: this.recovery === 'isolate' ? 'isolate' as const : 'strict' as const };
      const result = this.legacy ? validateView(this.viewSource, this.catalog, { ...validation, legacy: true, normalize: true }) : validateCanonicalView(this.viewSource, this.catalog, validation);
      if (!result.ok) { this.rejectView(result.diagnostics); return; }
      if (result.isolated?.length && result.diagnostics.length) this.emitError(result.diagnostics, Object.freeze(result.isolated.map(isolation => isolation.nodeId)));
      const rendered = this.accepted;
      // Previews never move the committed baseline: state and revision checks always compare against
      // the last committed view, however many previews rendered since.
      const base = this.committed;
      const previous = base?.view;
      const preview = this.previewing;
      this.previewNodes = new Set(preview ? previewNodeIds(this.partial) : []);
      if (!preview && conflictsWithRevision(previous, result.value)) {
        this.rejectView([{ code: 'revision.conflict', path: '/revision', message: 'A view revision cannot move backwards.', severity: 'error' }]);
        return;
      }
      try {
        const stateInput = snapshotJson(this.bindingState, this.resolvedLimits);
        if (!stateInput.ok) { this.rejectView(stateInput.diagnostics); return; }
        const baseState = base?.state;
        const sameSurface = previous !== undefined && baseState !== undefined && previous.surfaceId === result.value.surfaceId;
        const fresh = !sameSurface || changed.has('bindingState') || this.controlled || changed.has('catalog');
        let state: LyraGenSurfaceState;
        if (fresh || !previous || !baseState) state = createSurfaceState(result.value, stateInput.value, this.resolvedLimits);
        // A preview only displays the committed values; it is inert, so nothing is reconciled for it.
        else if (preview || result.value.revision <= previous.revision) state = baseState;
        else {
          const reconciled = reconcileSurfaceState(baseState, previous, result.value);
          if (!reconciled.ok) { this.rejectView(reconciled.diagnostics); return; }
          state = reconciled.value;
        }
        if (rendered?.surfaceId !== result.value.surfaceId) this.nodes.clear();
        if (this.snapshotRestore?.snapshot.view === this.viewSource && this.snapshotRestore.catalog === this.catalog) state = this.snapshotRestore.snapshot.state;
        this.snapshotRestore = undefined;
        if (preview && !this.acceptedPreview && rendered && this.localState) this.committedBase = { view: rendered, state: this.localState };
        else if (!preview) this.committedBase = undefined;
        if (preview && fresh && this.committedBase && this.committedBase.view.surfaceId === result.value.surfaceId) {
          // A host state change during a preview also replaces the committed baseline's state.
          this.committedBase = { view: this.committedBase.view, state: createSurfaceState(this.committedBase.view, stateInput.value, this.resolvedLimits) };
        }
        this.localState = state;
        this.accepted = result.value;
        this.acceptedPreview = preview;
        this.acceptedSource = this.viewSource;
        this.acceptedCatalog = this.catalog;
        this.retainLoads(result.value.root);
        this.invalid = false;
        this.validateState();
      } catch { this.rejectView([{ code: 'state.invalid', path: '', message: 'Initial state could not be admitted.', severity: 'error' }]); }
    } else if ((changed.has('bindingState') || changed.has('controlled')) && this.accepted) {
      this.cancelConfirmations();
      this.clearFailedNodes(node => readsChangedSource(node, { state: true, live: false, queries: EMPTY_QUERIES, items: EMPTY_ITEMS }) || readsItem(node));
      const supplied = snapshotJson(this.bindingState, this.resolvedLimits);
      if (!supplied.ok) { this.rejectView(supplied.diagnostics); return; }
      try {
        this.localState = createSurfaceState(this.accepted, supplied.value, this.resolvedLimits);
        const base = this.committedBase;
        if (base) this.committedBase = { view: base.view, state: createSurfaceState(base.view, supplied.value, this.resolvedLimits) };
        this.invalid = false;
        this.validateState();
      }
      catch { this.rejectView([{ code: 'state.invalid', path: '', message: 'Initial state could not be admitted.', severity: 'error' }]); }
    }
  }

  /** Start, keep or abort one run per query node from the current view and state; never blocks rendering. */
  private syncQueries(reset: boolean): void {
    if (this.acceptedPreview && !this.invalid) {
      // A streaming preview is inert: it starts no query and keeps only the same surface's committed runs.
      const prefix = `${this.accepted?.surfaceId}\u0000`;
      for (const [nodeId, run] of this.queryRuns) if (reset || !run.key.startsWith(prefix)) { run.controller.abort(); this.queryRuns.delete(nodeId); }
      return;
    }
    const view = this.invalid ? undefined : this.accepted;
    const wanted = new Map<string, QueryRequest>();
    if (view && this.queryProvider && this.isConnected) {
      const limits = this.resolvedLimits;
      const values = this.localState?.values ?? {};
      const visit = (node: LyraGenNode): void => {
        const query = node.dataQuery;
        const definition = query ? own(this.catalog.queries, query.name) : undefined;
        if (query && definition) {
          const reads = Object.values(query.paramReads ?? {}).map(pointer => { const value = readPointer(values, pointer); return value.ok ? value.value : undefined; });
          const cached = this.queryRequests.get(query);
          // The serialized key is computed once per query and distinct parameter reads.
          let request = cached?.request;
          if (!cached || cached.definition !== definition || cached.limits !== limits || cached.surfaceId !== view.surfaceId || cached.reads.length !== reads.length || cached.reads.some((value, index) => !Object.is(value, reads[index]))) {
            const params: Record<string, JsonValue> = { ...query.params };
            Object.keys(query.paramReads ?? {}).forEach((key, index) => { const value = reads[index]; if (value !== undefined) params[key] = value; });
            const checked = validateSchema(params, definition.params, limits);
            request = checked.ok ? { key: `${view.surfaceId}\u0000${query.name}\u0000${JSON.stringify(checked.value)}`, name: query.name, params: checked.value } : undefined;
            this.queryRequests.set(query, { definition, limits, surfaceId: view.surfaceId, reads, ...(request ? { request } : {}) });
          }
          if (request) wanted.set(node.id, request);
        }
        node.children?.forEach(visit);
      };
      visit(view.root);
    }
    for (const [nodeId, run] of this.queryRuns) {
      if (reset || wanted.get(nodeId)?.key !== run.key) { run.controller.abort(); if (reset || !wanted.has(nodeId)) this.queryRuns.delete(nodeId); }
    }
    for (const [nodeId, request] of wanted) {
      const previous = this.queryRuns.get(nodeId);
      if (previous && previous.key === request.key && !previous.controller.signal.aborted) continue;
      const controller = new AbortController();
      const run: QueryRun = { key: request.key, controller, status: 'pending', ...(previous?.value !== undefined ? { value: previous.value } : {}) };
      this.queryRuns.set(nodeId, run);
      const provider = this.queryProvider!;
      const definition = own(this.catalog.queries, request.name)!;
      void Promise.resolve().then(() => provider({ surfaceId: view!.surfaceId, nodeId, name: request.name, params: request.params, signal: controller.signal })).then(result => {
        if (controller.signal.aborted || this.queryRuns.get(nodeId) !== run) return;
        const admitted = snapshotJson(result, this.resolvedLimits);
        const valid = admitted.ok && (!definition.result || validateSchema(admitted.value, definition.result, this.resolvedLimits).ok);
        if (!valid) throw new Error('Invalid query result.');
        run.status = 'ready';
        run.value = admitted.value;
        this.failedNodes.delete(nodeId);
        this.clearFailedNodes(readsItem);
        this.requestUpdate();
      }).catch(() => {
        if (controller.signal.aborted || this.queryRuns.get(nodeId) !== run) return;
        run.status = 'error';
        this.report('genViewLoadFailed', 'query.failed');
        this.requestUpdate();
      });
    }
  }

  protected override render() {
    // The generated tree formats in this locale after the commit, so record it as the rendered
    // locale here: a later change back to an earlier locale then still schedules an update.
    void this.effectiveLocale;
    return html`<div part="surface"></div>`;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('strings')) for (const record of this.nodes.values()) this.forwardStrings(record);
    if (this.isConnected && changed.has('viewStyles')) this.syncViewStyles(this.viewStyles);
    const surface = this.renderRoot.querySelector<HTMLElement>('[part="surface"]');
    if (!surface || !this.isConnected) return;
    if (this.invalid || !this.accepted) {
      const message = this.ownerDocument.createElement('p');
      message.setAttribute('part', this.invalid ? 'error' : 'empty');
      message.textContent = this.message(this.invalid ? 'genViewInvalid' : 'genViewEmpty');
      this.renderTask?.abort();
      this.renderTask = undefined;
      this.renderCurrent = undefined;
      surface.replaceChildren(message);
      this.nodes.clear();
      // Nothing valid is displayed, so the detached tree and its items are released.
      this.exportRoot = undefined;
      this.itemValues = new Map();
      this.committedInputs = undefined;
      this.setReadiness(this.invalid ? 'error' : 'empty');
    } else {
      surface.inert = this.acceptedPreview;
      // A coalesced live update keeps the in-flight render, which re-prepares after committing. A
      // render that threw is not retried until one of its inputs changes.
      if (!this.renderTask && !this.renderFailed?.()) {
        const task = new AbortController();
        this.renderTask = task;
        this.renderComplete = this.renderInSlices(surface, task);
      }
    }
    this.mounted = true;
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await super.getUpdateComplete();
    const rendered = this.renderComplete;
    await rendered;
    return complete && rendered === this.renderComplete;
  }

  private async renderInSlices(surface: HTMLElement, task: AbortController): Promise<void> {
    const accepted = this.accepted!;
    const source = this.viewSource;
    const catalog = this.catalog;
    const state = this.localState;
    const bindings = this.bindingState;
    const limits = this.limits;
    const locale = this.effectiveLocale;
    const functions = this.functions;
    const generation = this.generation;
    const current = (): boolean => this.effectiveLocale === locale && !task.signal.aborted && this.isConnected && !this.invalid && this.accepted === accepted && this.viewSource === source && this.catalog === catalog && this.localState === state && this.bindingState === bindings && this.limits === limits && this.functions === functions && this.generation === generation;
    this.renderCurrent = current;
    this.renderFollowUp = false;
    this.renderFailed = undefined;
    let inputs = this.renderInputs();
    let preparation = this.prepareTree(accepted.root, this.sourceChanges(inputs));
    try {
      while (current()) {
        const started = performance.now();
        let work = 0;
        do {
          const step = preparation.next();
          if (!current()) return;
          if (step.done) {
            this.commitRender(surface, step.value);
            if (!current()) return;
            this.committedSource = source;
            inputs.items = step.value.items;
            this.committedInputs = inputs;
            if (this.renderFollowUp) {
              // Live data changed meanwhile: re-prepare only what reads it, then settle once.
              this.renderFollowUp = false;
              inputs = this.renderInputs();
              preparation = this.prepareTree(accepted.root, this.sourceChanges(inputs));
              continue;
            }
            this.renderTask = undefined;
            this.renderCurrent = undefined;
            this.checkReadiness();
            return;
          }
        } while (++work < RENDER_SLICE_STEPS && performance.now() - started < RENDER_SLICE_MS);
        await this.nextRenderFrame(task.signal);
      }
    } catch {
      if (!current()) return;
      // A trusted setter or adapter that throws would throw again on an identical render.
      const failed = this.renderInputs();
      this.renderFailed = () => this.generation === failed.generation && this.accepted === failed.accepted && this.catalog === failed.catalog &&
        this.effectiveLocale === failed.locale && this.limits === failed.limits && this.functions === failed.functions &&
        this.localState === failed.state && this.liveData === failed.live && this.bindingState === bindings && sameQueries(this.queryRuns, failed.queries);
      this.readinessErrorGeneration = this.generation;
      this.setReadiness('error');
      this.settle('error');
      this.report('genViewLoadFailed', 'component.properties');
    } finally {
      if (this.renderTask === task) { this.renderTask = undefined; this.renderCurrent = undefined; }
    }
  }

  private renderInputs(): RenderInputs {
    const queries = new Map<string, QuerySignature>();
    for (const [nodeId, run] of this.queryRuns) queries.set(nodeId, { run, status: run.status, ...(run.value !== undefined ? { value: run.value } : {}) });
    return {
      generation: this.generation, accepted: this.accepted!, catalog: this.catalog, locale: this.effectiveLocale, limits: this.limits,
      functions: this.functions, state: this.localState, live: this.liveData, queries,
    };
  }

  /**
   * The source changes since the committed preparation, or `undefined` when everything must be
   * prepared again: a new document, catalog, locale, limits or functions, or any node or module
   * that is not ready.
   */
  private sourceChanges(inputs: RenderInputs): SourceChanges | undefined {
    const previous = this.committedInputs;
    if (!previous?.items || previous.generation !== inputs.generation || previous.accepted !== inputs.accepted || previous.catalog !== inputs.catalog ||
      previous.locale !== inputs.locale || previous.limits !== inputs.limits || previous.functions !== inputs.functions ||
      this.readinessErrorGeneration === this.generation) return undefined;
    for (const state of this.loads.values()) if (state.status !== 'ready') return undefined;
    for (const record of this.nodes.values()) if (!record.ready) return undefined;
    const queries = new Set<string>();
    for (const [nodeId, signature] of inputs.queries) {
      const before = previous.queries.get(nodeId);
      if (before?.run !== signature.run || before.status !== signature.status || before.value !== signature.value) queries.add(nodeId);
    }
    for (const nodeId of previous.queries.keys()) if (!inputs.queries.has(nodeId)) queries.add(nodeId);
    return { state: previous.state !== inputs.state, live: previous.live !== inputs.live, queries, items: previous.items };
  }

  /** The committed node without preparing it again, when none of the sources it reads changed. */
  private reusePrepared(node: LyraGenNode, changes: SourceChanges, parent?: PreparedNode): PreparedNode | undefined {
    const previous = this.nodes.get(node.id);
    if (!previous?.ready || previous.node.type !== node.type) return undefined;
    const definition = this.definitionOf(node);
    if (previous.definition !== definition) return undefined;
    const loading = this.load(definition);
    if (loading.status !== 'ready' || readsChangedSource(node, changes)) return undefined;
    if (this.itemValues.get(node.id) !== changes.items.get(node.id)) return undefined;
    const ancestorRoles = definition.accessibleName?.fromAncestor;
    const ancestorProperty = definition.accessibleName?.properties?.[0];
    if (ancestorRoles?.length && ancestorProperty && !ownAccessibleName(definition, node)) {
      const inherited = inheritedAccessibleName(parent, ancestorRoles);
      const ancestorSchema = own(definition.properties, ancestorProperty);
      const expected = inherited !== undefined && ancestorSchema && validateSchema(inherited, ancestorSchema, this.resolvedLimits).ok ? inherited : undefined;
      if (expected !== previous.preparedInputs?.values[ancestorProperty]) return undefined;
    }
    // Committing re-applies the kept values, so a control that changed its own property is restored.
    return { record: previous, next: previous, loading, fresh: false, children: [], canAssemble: false };
  }

  private nextRenderFrame(signal: AbortSignal): Promise<void> {
    const win = this.ownerDocument.defaultView;
    if (!win || signal.aborted) return Promise.resolve();
    return new Promise(resolve => {
      const finish = (): void => { signal.removeEventListener('abort', cancel); resolve(); };
      const cancelFrame = requestFrame(win, finish);
      const cancel = (): void => { cancelFrame(); finish(); };
      signal.addEventListener('abort', cancel, { once: true });
    });
  }

  private *prepareTree(root: LyraGenNode, changes?: SourceChanges): Generator<void, RenderPlan> {
    const records = new Map<string, RenderedNode>();
    const definitions = new Set<LyraGenComponent>();
    const ordered: PreparedNode[] = [];
    const items = new Map<string, JsonValue>();
    this.itemValues = items;
    const pending: { nodes: readonly LyraGenNode[]; index: number; parent?: PreparedNode }[] = [{ nodes: [root], index: 0 }];
    while (pending.length) {
      const entry = pending[pending.length - 1]!;
      if (entry.index === entry.nodes.length) { pending.pop(); continue; }
      const node = entry.nodes[entry.index++]!;
      const prepared = (changes && this.reusePrepared(node, changes, entry.parent)) ?? this.prepareNode(node, entry.parent);
      prepared.parent = entry.parent;
      entry.parent?.children.push(prepared);
      ordered.push(prepared);
      records.set(node.id, prepared.record);
      definitions.add(prepared.next.definition);
      const children = node.repeat ? this.expandRepeat(node) : node.children;
      if (prepared.next.ready && children?.length) pending.push({ nodes: children, index: 0, parent: prepared });
      yield;
    }
    const commits: PreparedNode[] = [];
    for (let index = ordered.length - 1; index >= 0; index--) {
      const prepared = ordered[index]!;
      if (prepared.canAssemble) {
        for (const child of prepared.children) {
          (prepared.next.childMount ?? prepared.next.element).appendChild(child.next.element);
          yield;
        }
      } else {
        commits.push(prepared);
        if (prepared.parent) prepared.parent.canAssemble = false;
      }
      yield;
    }
    return { root: ordered[0]!, records, definitions, commits, items };
  }

  /** Instantiate a repeat template once per keyed item; ids are `<template id>@<encoded key>`, which no declared id can equal. */
  private expandRepeat(node: LyraGenNode): readonly LyraGenNode[] {
    const repeat = node.repeat!;
    const template = node.children?.[0];
    if (!template) return [];
    const items = repeat.from === 'state' ? readPointer(this.localState?.values ?? {}, repeat.items)
      : node.dataQuery ? readPointer(this.queryRuns.get(node.id)?.value ?? {}, repeat.items) : this.readLiveData(repeat.items);
    if (!items.ok || !Array.isArray(items.value)) return [];
    const limit = Math.min(200, repeat.max ?? 200);
    const seen = new Set<string>();
    const expanded: LyraGenNode[] = [];
    for (const item of items.value as readonly JsonValue[]) {
      if (expanded.length >= limit) break;
      const key = readPointer(item, repeat.key);
      if (!key.ok) continue;
      const value = key.value;
      const encoded = typeof value === 'number' && Number.isSafeInteger(value) ? `n${value}` : typeof value === 'string' && value.length > 0 && value.length <= 64 ? `s${[...value].map(char => /[A-Za-z0-9.-]/u.test(char) ? char : `_${char.codePointAt(0)!.toString(16).padStart(4, '0')}`).join('')}` : undefined;
      if (encoded === undefined || seen.has(encoded)) continue;
      seen.add(encoded);
      const clone = (child: LyraGenNode): LyraGenNode => {
        const id = `${child.id}@${encoded}`;
        this.itemValues.set(id, item);
        return { ...child, id, ...(child.children ? { children: child.children.map(clone) } : {}) };
      };
      expanded.push(clone(template));
    }
    return expanded;
  }

  private commitRender(surface: HTMLElement, plan: RenderPlan): void {
    let focused = this.shadowRoot?.activeElement ?? null;
    while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
    for (const prepared of plan.commits) {
      this.applyPrepared(prepared);
      // An isolation marker owns its localized text and has no generated children.
      if (prepared.record.ready && prepared.record.node.type !== LYRA_GEN_ISOLATED_TYPE) this.placeChildren(prepared.record.childMount ?? prepared.record.element, [
        ...(prepared.record.text && prepared.record.node.text !== undefined ? [prepared.record.text] : []),
        ...prepared.children.map(child => child.record.element),
      ]);
    }
    this.placeChildren(surface, [plan.root.record.element]);
    this.nodes = plan.records;
    this.exportRoot = plan.root;
    for (const definition of this.loads.keys()) if (!plan.definitions.has(definition)) this.loads.delete(definition);
    // Realm-neutral: elements of an adopted or framed view come from another window's constructors.
    const restore = focused as (Element & { focus?: (options?: FocusOptions) => void }) | null;
    if (restore && typeof restore.focus === 'function' && restore.isConnected && !this.shadowRoot?.activeElement) {
      // A real reorder may detach a focused subtree; same-position patches never move it.
      restore.focus({ preventScroll: true });
    }
  }

  private setReadiness(status: LyraGenViewStatus): void {
    const connectedStatus = !this.isConnected && this.viewSource ? 'interrupted' : status;
    this.readinessStatus = connectedStatus;
    this.setAttribute('aria-busy', connectedStatus === 'loading' ? 'true' : 'false');
  }

  private checkReadiness(): void {
    if (!this.accepted || this.invalid || !this.isConnected) return;
    if (this.readinessErrorGeneration === this.generation || [...this.loads.values()].some(state => state.status === 'error') || (this.failedNodes.size > 0 && this.recovery !== 'isolate')) {
      this.setReadiness('error');
      this.settle('error');
      return;
    }
    if ([...this.nodes.values()].some(record => !record.ready && !this.failedNodes.has(record.node.id))) {
      this.setReadiness('loading');
      return;
    }
    const task = new AbortController();
    this.readinessTask = task;
    const generation = this.generation;
    const accepted = this.accepted;
    const source = this.viewSource;
    const catalog = this.catalog;
    const bindingState = this.bindingState;
    const limits = this.limits;
    const records = [...this.nodes.values()];
    const current = (): boolean => !task.signal.aborted && this.isConnected && this.generation === generation && this.accepted === accepted && this.viewSource === source && this.catalog === catalog && this.bindingState === bindingState && this.limits === limits && !this.invalid;
    const settled = Promise.all(records.map(async record => {
      try { await this.settleChild(record.element, task.signal); }
      catch (error: unknown) {
        if (current()) {
          const load = this.loads.get(record.definition);
          if (load) load.status = 'error';
        }
        throw error;
      }
    }));
    void settled.then(() => {
      if (!current()) return;
      if (this.acceptedPreview) return;
      this.setReadiness('ready');
      if (this.emittedReady?.surfaceId === accepted.surfaceId && this.emittedReady.revision === accepted.revision) { this.settle('ready'); return; }
      const previous = this.readyView?.surfaceId === accepted.surfaceId ? this.readyView : undefined;
      const changes = previous ? diffViews(previous, accepted) : undefined;
      const marked = new Set([...(changes?.added ?? []), ...(changes?.changed ?? [])]);
      for (const record of this.nodes.values()) if (record.ready && record.node.type !== LYRA_GEN_ISOLATED_TYPE) record.element.part.toggle('changed', marked.has(record.node.id));
      const detail: LyraGenReady = changes ? { surfaceId: accepted.surfaceId, revision: accepted.revision, changes } : { surfaceId: accepted.surfaceId, revision: accepted.revision };
      this.emittedReady = detail;
      this.readyView = accepted;
      this.emit('lr-gen-ready', detail);
      this.settle('ready');
    }).catch(() => {
      if (!current()) return;
      this.readinessErrorGeneration = generation;
      this.setReadiness('error');
      this.settle('error');
      this.report('genViewLoadFailed', 'component.update');
      this.requestUpdate();
    }).finally(() => {
      if (this.readinessTask === task) this.readinessTask = undefined;
    });
  }

  private async settleChild(element: HTMLElement, signal: AbortSignal): Promise<void> {
    const child = element as HTMLElement & { readonly updateComplete?: Promise<unknown>; readonly isUpdatePending?: boolean };
    for (let cycle = 0; cycle < 32 && !signal.aborted; cycle++) {
      const pending = child.updateComplete;
      if (!pending || typeof pending.then !== 'function') return;
      let abort: () => void = () => {};
      const interrupted = new Promise<void>(resolve => { abort = resolve; signal.addEventListener('abort', abort, { once: true }); });
      let result: unknown;
      try { result = await Promise.race([pending, interrupted]); }
      finally { signal.removeEventListener('abort', abort); }
      if (signal.aborted || (result !== false && child.isUpdatePending !== true)) return;
    }
    if (!signal.aborted) throw new Error('Child update did not settle within the render budget.');
  }

  private message(key: keyof typeof LYRA_GEN_STRINGS): string {
    return this.localize(key);
  }

  private validateState(): void {
    if (!this.localState || !this.accepted) return;
    const admitted = snapshotJson(this.localState.values, this.resolvedLimits);
    if (!admitted.ok) { this.rejectView(admitted.diagnostics); return; }
    for (const [pointer, owner] of Object.entries(this.localState.owners)) {
      const value = readPointer(this.localState.values, pointer);
      const schema = own(own(this.catalog.components, owner.type)?.properties, owner.property);
      if (value.ok && (!schema || !validateSchema(value.value, schema, this.resolvedLimits).ok)) {
        this.rejectView([{ code: 'state.schema', path: pointer, message: 'A bound value violates its component schema.', severity: 'error' }]);
        return;
      }
    }
  }

  /** `isolated` is given only for an accepted view with contained components, which is not a rejection. */
  private emitError(diagnostics: readonly LyraGenDiagnostic[], isolated?: readonly string[]): void {
    notifyFailureCategories(diagnostics, this.failureCategories);
    this.emit('lr-gen-error', { diagnostics, rejected: isolated === undefined, isolated: isolated ?? Object.freeze([]) });
  }

  private rejectView(diagnostics: readonly LyraGenDiagnostic[]): void {
    this.invalid = true;
    this.setReadiness('error');
    this.emitError(diagnostics);
    this.settle('error');
    if (this.mounted) this.announcement?.announce(this.message('genViewInvalid'));
  }

  private report(key: keyof typeof LYRA_GEN_STRINGS, code: string): void {
    const message = this.message(key);
    this.emitError([{ code, path: '', message, severity: 'error' }]);
    if (this.mounted) this.announcement?.announce(message);
  }

  private retainLoads(root: LyraGenNode): void {
    const definitions = new Set<LyraGenComponent>();
    const visit = (node: LyraGenNode): void => {
      definitions.add(this.definitionOf(node));
      node.children?.forEach(visit);
    };
    visit(root);
    for (const definition of this.loads.keys()) if (!definitions.has(definition)) this.loads.delete(definition);
  }

  private load(definition: LyraGenComponent): LoadState {
    const previous = this.loads.get(definition);
    if (previous) return previous;
    const state: LoadState = { status: definition.load ? 'loading' : 'ready', generation: this.generation };
    this.loads.set(definition, state);
    if (definition.load) {
      const catalog = this.catalog;
      // Shared with preloadCatalog(): a module already warming or loaded is not requested again.
      void loadCatalogComponent(definition.load).then(() => {
        if (!this.isConnected || this.catalog !== catalog || this.loads.get(definition) !== state) return;
        if (definition.tag.includes('-') && !this.ownerDocument.defaultView?.customElements.get(definition.tag)) throw new Error('Missing component registration.');
        state.status = 'ready';
        if (!this.invalid && this.viewSource === this.acceptedSource) this.requestUpdate();
      }).catch(() => {
        if (!this.isConnected || this.catalog !== catalog || this.loads.get(definition) !== state) return;
        state.status = 'error';
        if (this.invalid || this.viewSource !== this.acceptedSource) return;
        this.setReadiness('error');
        this.report('genViewLoadFailed', 'component.load');
        this.requestUpdate();
      });
    }
    return state;
  }

  private definitionOf(node: LyraGenNode): LyraGenComponent {
    return node.type === LYRA_GEN_ISOLATED_TYPE ? ISOLATED_DEFINITION : own(this.catalog.components, node.type)!;
  }

  private prepareNode(node: LyraGenNode, parent?: PreparedNode): PreparedNode {
    const isolated = node.type === LYRA_GEN_ISOLATED_TYPE;
    const definition = this.definitionOf(node);
    const loading = this.load(definition);
    const previous = this.nodes.get(node.id);
    const ready = loading.status === 'ready' && !this.failedNodes.has(node.id);
    const fresh = !previous || previous.node.type !== node.type || previous.definition !== definition || previous.ready !== ready;
    const record: RenderedNode = fresh
      ? { node, definition, element: this.ownerDocument.createElement(ready ? definition.tag : 'p'), ready, defaults: new Map(), assigned: new Set() }
      : previous;
    if (fresh) {
      record.element.dataset['genId'] = node.id;
      if (ready && node.type === 'board' && definition.tag === 'div') {
        record.childMount = this.ownerDocument.createElement('div');
        record.childMount.setAttribute('data-gen-board-grid', '');
        record.element.appendChild(record.childMount);
      }
      if (ready && !isolated) this.installEvents(record);
    }
    const next: RenderedNode = { ...record, node, defaults: new Map(record.defaults), assigned: new Set(record.assigned), ...(record.initialApplied ? { initialApplied: new Map(record.initialApplied) } : {}) };
    const prepared: PreparedNode = { record, next, loading, fresh, children: [], canAssemble: fresh };
    if (isolated) { if (fresh || record.element.textContent !== this.message('genViewInvalid')) this.applyPrepared(prepared); return prepared; }
    if (!ready) {
      // A retried load turns a failure placeholder back into a loading one.
      if (fresh || record.element.getAttribute('part') !== this.fallbackPart(node, loading)) this.applyPrepared(prepared);
      return prepared;
    }
    const target = record.element as unknown as Record<string, unknown>;
    const values: Record<string, JsonValue> = { ...definition.defaults, ...node.props, ...hostOwnedDefaults(definition) };
    for (const propertyName of Object.keys(node.bindings ?? {})) if (!next.defaults.has(propertyName)) next.defaults.set(propertyName, target[propertyName]);
    for (const [propertyName, pointer] of Object.entries(node.bindings ?? {})) {
      const value = readPointer(this.localState?.values ?? {}, pointer);
      if (value.ok) values[propertyName] = value.value;
      else if (!Object.hasOwn(values, propertyName)) {
        const fallback = snapshotJson(next.defaults.get(propertyName), this.resolvedLimits);
        if (fallback.ok) values[propertyName] = fallback.value;
      }
    }
    // A read value replaces the generated property only while it exists and satisfies the property schema.
    for (const [propertyName, pointer] of Object.entries(node.reads ?? {})) {
      const value = readPointer(this.localState?.values ?? {}, pointer);
      const schema = own(definition.properties, propertyName);
      if (value.ok && schema && validateSchema(value.value, schema, this.resolvedLimits).ok) values[propertyName] = value.value;
    }
    const item = this.itemValues.get(node.id);
    if (item !== undefined) for (const [propertyName, pointer] of Object.entries(node.itemReads ?? {})) {
      const value = readPointer(item, pointer);
      const schema = own(definition.properties, propertyName);
      if (value.ok && schema && validateSchema(value.value, schema, this.resolvedLimits).ok) values[propertyName] = value.value;
    }
    const queryRun = node.dataQuery ? this.queryRuns.get(node.id) : undefined;
    const readLive = (pointer: string): LyraGenResult<JsonValue> => node.dataQuery ? readPointer(queryRun?.value ?? {}, pointer) : this.readLiveData(pointer);
    // Admitted live values are frozen, so one that passed its schema here is not validated again below.
    let validated: Map<string, JsonValue> | undefined;
    for (const [propertyName, pointer] of Object.entries(node.liveReads ?? {})) {
      const value = readLive(pointer);
      const schema = own(definition.properties, propertyName);
      if (value.ok && schema && validateSchema(value.value, schema, this.resolvedLimits).ok) {
        values[propertyName] = value.value;
        (validated ??= new Map()).set(propertyName, value.value);
      }
    }
    const resolve = (ref: LyraGenValueRef): JsonValue | undefined => {
      if (ref.source === 'item' && item === undefined) return undefined;
      const read = ref.source === 'state' ? readPointer(this.localState?.values ?? {}, ref.pointer) : ref.source === 'item' ? readPointer(item!, ref.pointer) : readLive(ref.pointer);
      return read.ok ? read.value : undefined;
    };
    next.hidden = node.visible ? !compare(resolve(node.visible), node.visible) : false;
    const nameProperty = node.a11y?.label !== undefined ? definition.accessibleName?.properties?.[0] : undefined;
    if (nameProperty && (values[nameProperty] === undefined || values[nameProperty] === '')) values[nameProperty] = node.a11y!.label!;
    // A role that takes its name from a labelled ancestor (a panel title) gets it unless the node named itself.
    const ancestorRoles = definition.accessibleName?.fromAncestor;
    const ancestorProperty = definition.accessibleName?.properties?.[0];
    if (ancestorRoles?.length && ancestorProperty && (values[ancestorProperty] === undefined || values[ancestorProperty] === '') && !ownAccessibleName(definition, node)) {
      const inherited = inheritedAccessibleName(parent, ancestorRoles);
      const ancestorSchema = own(definition.properties, ancestorProperty);
      if (inherited !== undefined && ancestorSchema && validateSchema(inherited, ancestorSchema, this.resolvedLimits).ok) values[ancestorProperty] = inherited;
    }
    if (node.checks?.some(check => !compare(resolve(check), check)) && Object.hasOwn(definition.properties, 'disabled')) values['disabled'] = true;
    for (const [propertyName, computation] of Object.entries(node.computes ?? {})) {
      const arg = computation.arg;
      const single = arg as ComputationEntry;
      const argument: JsonValue | undefined = Array.isArray(arg) ? (arg as readonly ComputationEntry[]).map(entry => literalArgument(entry) ? entry.value : resolve(entry) ?? null) : literalArgument(single) ? single.value : resolve(single);
      if (argument === undefined) continue;
      const result = (this.functions ?? defaultFunctions).call({ name: computation.fn, arguments: argument, locale: this.effectiveLocale }, this.resolvedLimits);
      const schema = own(definition.properties, propertyName);
      const shown = result.ok && computation.format && typeof result.value === 'number' ? formatComputed(computation.format, result.value, this.effectiveLocale) : result.ok ? result.value : undefined;
      if (shown !== undefined && schema && validateSchema(shown, schema, this.resolvedLimits).ok) values[propertyName] = shown;
    }
    // Host-owned values always win, over reads, live data, item data and computes as well as props.
    Object.assign(values, hostOwnedDefaults(definition));
    // Several datasets always keep the legend that tells them apart.
    Object.assign(values, keepSeriesKey(definition, values));
    const locale = this.effectiveLocale;
    if (next.preparedInputs?.locale !== locale || !jsonEqual(next.preparedInputs.values, values)) {
      for (const [propertyName, value] of Object.entries(values)) {
        if (validated?.has(propertyName) && validated.get(propertyName) === value) continue;
        const schema = own(definition.properties, propertyName);
        if (!schema || !validateSchema(value, schema, this.resolvedLimits).ok) {
          return this.failNode(node, 'genViewInvalidState', at => [{ code: 'state.schema', path: `${at}/props/${escapePointerSegment(propertyName)}`, message: this.message('genViewInvalidState'), severity: 'error' }]);
        }
      }
      // Cross-field checks run on the values this node renders, which state, live data or computes may supply.
      const problems = propertyProblems(definition, values);
      if (problems.length) {
        return this.failNode(node, 'genViewLoadFailed', at => problems.map(problem => ({ code: 'props.invalid', path: `${at}/props${problem.path}`, message: problem.message, severity: 'error' as const, ...(problem.hint ? { hint: problem.hint } : {}) })));
      }
      try {
        const adapted = definition.prepareProperties ? definition.prepareProperties(Object.freeze(values), { locale: this.effectiveLocale }) : values;
        next.prepared = Object.freeze({ ...adapted });
        const diagnostics = validateContentProperties(next.prepared, definition);
        if (diagnostics.length) return this.failNode(node, 'genViewInvalidState', at => diagnostics.map(diagnostic => ({ ...diagnostic, path: at + diagnostic.path })));
        next.preparedInputs = { locale, values };
      } catch {
        return this.failNode(node, 'genViewLoadFailed', at => [{ code: 'component.properties', path: `${at}/props`, message: this.message('genViewLoadFailed'), severity: 'error', hint: 'The component rejected these property values; check that they agree with each other.' }]);
      }
    }
    if (node.text !== undefined) next.text ??= this.ownerDocument.createTextNode(node.text);
    if (fresh) this.applyPrepared(prepared);
    return prepared;
  }

  /**
   * Contain a node whose own values cannot be prepared: only this node renders a fallback (part
   * `error`, or `isolated` under `recovery="isolate"`, which keeps the view ready), and the
   * diagnostics carry the node's path in the accepted view.
   */
  private failNode(node: LyraGenNode, key: keyof typeof LYRA_GEN_STRINGS, diagnose: (nodePath: string) => readonly LyraGenDiagnostic[]): PreparedNode {
    this.failedNodes.set(node.id, node);
    const isolate = this.recovery === 'isolate';
    if (!isolate) this.setReadiness('error');
    const diagnostics = diagnose(this.nodePath(node.id));
    this.emitError(isolate ? diagnostics.map(diagnostic => ({ ...diagnostic, severity: 'warning' as const })) : diagnostics, isolate ? Object.freeze([node.id]) : undefined);
    if (this.mounted) this.announcement?.announce(this.message(key));
    return this.prepareNode(node);
  }

  /** JSON Pointer of a node in the accepted view, or '' for a node only a repeat renders. */
  private nodePath(id: string): string {
    const pending: { node: LyraGenNode; path: string }[] = this.accepted ? [{ node: this.accepted.root, path: '/root' }] : [];
    while (pending.length) {
      const { node, path } = pending.pop()!;
      if (node.id === id) return path;
      node.children?.forEach((child, index) => pending.push({ node: child, path: `${path}/children/${index}` }));
    }
    return '';
  }

  private fallbackPart(node: LyraGenNode, loading: LoadState): string {
    if (this.failedNodes.has(node.id)) return this.recovery === 'isolate' ? 'isolated' : 'error';
    return loading.status === 'error' ? 'error' : 'loading';
  }

  private applyPrepared(prepared: PreparedNode): void {
    const { record, next, loading } = prepared;
    Object.assign(record, next);
    const { element, node, definition } = record;
    element.slot = node.slot ?? '';
    if (node.type === LYRA_GEN_ISOLATED_TYPE || (!record.ready && this.fallbackPart(node, loading) === 'isolated')) {
      element.setAttribute('part', 'isolated');
      element.setAttribute('role', 'group');
      element.dataset['genType'] = node.type;
      const text = this.message('genViewInvalid');
      if (element.textContent !== text) element.textContent = text;
      // The group is named by its own visible text.
      if (element.getAttribute('aria-label') !== text) element.setAttribute('aria-label', text);
      return;
    }
    if (!record.ready) {
      const part = this.fallbackPart(node, loading);
      element.setAttribute('part', part);
      element.setAttribute('aria-busy', part === 'loading' ? 'true' : 'false');
      element.textContent = this.message(part === 'error' ? 'genViewLoadFailed' : 'genViewLoading');
      if (definition.minimumBlockSize) element.style.minBlockSize = definition.minimumBlockSize;
      return;
    }
    element.dataset['genType'] = node.type;
    // Only a hide this view applied is undone, so a revision dropping `visible` shows the node again.
    if (record.hidden) { element.hidden = true; this.conditionHidden.add(element); }
    else if (node.visible || this.conditionHidden.has(element)) { element.hidden = false; this.conditionHidden.delete(element); }
    const partial = this.previewNodes.has(node.id);
    element.part.toggle('partial', partial);
    if (partial) element.setAttribute('aria-busy', 'true'); else if (element.getAttribute('aria-busy') === 'true' && record.ready) element.removeAttribute('aria-busy');
    const a11y = node.a11y;
    if (a11y?.description) element.setAttribute('aria-description', a11y.description); else element.removeAttribute('aria-description');
    if (a11y?.live) element.setAttribute('aria-live', a11y.live); else element.removeAttribute('aria-live');
    if (a11y?.hidden) element.setAttribute('aria-hidden', 'true'); else element.removeAttribute('aria-hidden');
    const run = node.dataQuery ? this.queryRuns.get(node.id) : undefined;
    element.part.toggle('query-pending', run?.status === 'pending');
    element.part.toggle('query-failed', run?.status === 'error');
    const target = element as unknown as Record<string, unknown>;
    const values = record.prepared ?? {};
    if (node.type === 'panel' && definition.tag === 'lr-widget') {
      const span = values['span'];
      if (span === 2 || span === 'full') element.dataset['genPanelSpan'] = String(span);
      else delete element.dataset['genPanelSpan'];
    }
    for (const propertyName of record.assigned) if (!Object.hasOwn(values, propertyName)) {
      target[propertyName] = record.defaults.get(propertyName);
      record.assigned.delete(propertyName);
      record.initialApplied?.delete(propertyName);
    }
    const initialChanged = !definition.initialProperties || definition.initialProperties.some(name => Object.hasOwn(values, name) && !(record.initialApplied?.has(name) && jsonEqual(record.initialApplied.get(name), values[name])));
    for (const [propertyName, value] of Object.entries(values)) {
      if (!Object.hasOwn(definition.properties, propertyName) && !definition.hostProperties?.includes(propertyName)) continue;
      if (node.type === 'panel' && definition.tag === 'lr-widget' && propertyName === 'span') continue;
      if (!record.defaults.has(propertyName)) record.defaults.set(propertyName, target[propertyName]);
      if (definition.initialProperties?.includes(propertyName)) {
        // Initial values are assigned together once per authored change, then belong to the control.
        const applied = record.initialApplied ??= new Map();
        if (!initialChanged) { record.assigned.add(propertyName); continue; }
        applied.set(propertyName, value);
      }
      if (!Object.is(target[propertyName], value)) target[propertyName] = value;
      record.assigned.add(propertyName);
    }
    if (record.text && node.text !== undefined) {
      if (record.text.data !== node.text) record.text.data = node.text;
      if (prepared.fresh) element.appendChild(record.text);
    }
    this.forwardStrings(record);
  }

  /** Per-instance `.strings` overrides do not cross shadow roots, so a generated Lyra child gets this
   *  view's own object, unless the generated node sets `strings` itself. */
  private forwardStrings(record: RenderedNode): void {
    if (!record.ready || record.assigned.has('strings') || !record.element.localName.includes('-')) return;
    const target = record.element as unknown as { strings?: unknown };
    if (!('strings' in target)) return;
    target.strings = this.strings;
  }

  private placeChildren(parent: Node, children: readonly Node[]): void {
    let cursor = parent.firstChild;
    for (const child of children) {
      if (cursor === child) cursor = cursor.nextSibling;
      else parent.insertBefore(child, cursor);
    }
    while (cursor) { const next = cursor.nextSibling; parent.removeChild(cursor); cursor = next; }
  }

  private installEvents(record: RenderedNode): void {
    const events = new Set([...(record.definition.events ?? []), ...Object.values(record.definition.bindings ?? {}).map(binding => binding.event)]);
    if (record.definition.tag === 'form') events.add('reset');
    for (const name of events) record.element.addEventListener(name, event => {
      if (event.target !== record.element || this.nodes.get(record.node.id) !== record || !this.accepted || this.invalid || !this.isConnected || this.catalog !== this.acceptedCatalog) return;
      const target = record.element as unknown as Record<string, unknown>;
      if (target['disabled'] === true || target['effectiveDisabled'] === true || record.element.closest('[inert]')) return;
      if ((name === 'reset' || name === 'submit') && (this.renderTask || this.committedSource !== this.viewSource)) { event.preventDefault(); return; }
      if (name === 'reset') {
        // reset() collects its own form resets and applies them after every form reset ran.
        if (this.formResets) { this.formResets.push({ nodeId: record.node.id, event }); return; }
        const source = this.committedSource, bindings = this.processedBindingState, generation = this.generation;
        const controlled = this.controlled;
        queueMicrotask(() => {
          if (!event.defaultPrevented && this.generation === generation && this.viewSource === source &&
            this.bindingState === bindings && this.catalog === this.acceptedCatalog && this.controlled === controlled) {
            this.resetForm(record.node.id);
          }
        });
        return;
      }
      if (name === 'submit') {
        event.preventDefault();
        if (!(record.element as HTMLFormElement).reportValidity()) return;
      }
      for (const [propertyName, binding] of Object.entries(record.definition.bindings ?? {})) {
        const pointer = own(record.node.bindings, propertyName);
        const owner = pointer === undefined ? undefined : own(this.localState?.owners, pointer);
        if (owner?.nodeId !== record.node.id || owner.property !== propertyName || owner.type !== record.node.type) continue;
        if (pointer === undefined || binding.event !== name || !this.localState || target['readonly'] === true || target['readOnly'] === true) continue;
        let proposed: unknown = target[binding.property];
        if (binding.fromEvent) {
          const current = readPointer(this.localState.values, pointer);
          try { proposed = binding.fromEvent(event, current.ok ? current.value : undefined); } catch { this.report('genViewInvalidState', 'state.schema'); continue; }
          if (proposed === undefined) continue;
        }
        const schema = own(record.definition.properties, propertyName);
        const value = schema ? validateSchema(proposed, schema, this.resolvedLimits) : undefined;
        if (!value?.ok) { this.report('genViewInvalidState', 'state.schema'); this.requestUpdate(); continue; }
        const next = setSurfaceStateWithLimits(this.localState, pointer, value.value, this.localState.revision, this.resolvedLimits);
        if (next.ok) {
          if (!this.controlled) {
            this.localState = next.value;
            this.clearFailedNodes(node => readsChangedSource(node, { state: true, live: false, queries: EMPTY_QUERIES, items: EMPTY_ITEMS }) || readsItem(node));
            this.cancelConfirmations();
          }
          this.emitState(record.node.id, next.value);
          this.requestUpdate();
        } else {
          this.report('genViewInvalidState', 'state.limit');
          this.requestUpdate();
        }
      }
      if (!this.renderTask && this.committedSource === this.viewSource && record.node.action && record.definition.events?.includes(name)) void this.requestAction(record, name === 'submit', event);
    });
  }

  private emitState(nodeId: string, state: LyraGenSurfaceState): void {
    this.emit('lr-gen-state-change', { surfaceId: state.surfaceId, revision: state.revision, nodeId, values: state.values, dirty: state.dirty });
  }

  private async requestAction(record: RenderedNode, submit: boolean, event?: Event): Promise<void> {
    const view = this.accepted;
    const sourceDocument = this.document;
    const sourceCatalog = this.catalog;
    const sourceConfirmation = this.confirmAction;
    const sourceActions = this.enabledActions;
    const sourceState = this.bindingState;
    const sourceLocalState = this.localState;
    const name = record.node.action?.name;
    if (!view || this.acceptedPreview || this.document !== this.acceptedSource || this.catalog !== this.acceptedCatalog || !name || (this.enabledActions && !this.enabledActions.includes(name))) { this.report('genViewActionDenied', 'action.denied'); return; }
    let payload: JsonValue | undefined;
    if (submit && record.node.action?.payload === undefined) {
      let complete = true;
      const included = (node: LyraGenNode): LyraGenNode => {
        const rendered = this.nodes.get(node.id);
        if (!rendered?.ready) complete = false;
        const control = rendered?.element as unknown as Record<string, unknown> | undefined;
        const disabled = control?.['disabled'] === true || control?.['effectiveDisabled'] === true;
        // A repeat's children are its template, rendered only as per-item copies under other ids.
        return { ...node, bindings: disabled ? {} : node.bindings, children: node.repeat ? node.children : node.children?.map(included) };
      };
      const root = included(record.node);
      if (!complete) { this.report('genViewActionDenied', 'action.incomplete'); return; }
      payload = createSurfaceState({ ...view, root }, this.localState?.values, this.resolvedLimits).values;
    }
    if (!submit && event && record.definition.eventPayload) {
      try {
        const derived = record.definition.eventPayload(event);
        if (derived !== undefined) {
          const admitted = snapshotJson(derived, this.resolvedLimits);
          if (!admitted.ok) { this.report('genViewActionDenied', 'action.payload'); return; }
          payload = admitted.value;
        }
      } catch { this.report('genViewActionDenied', 'action.payload'); return; }
    }
    const action = createAction(view, record.node.id, this.catalog, payload, this.resolvedLimits);
    if (!action.ok) { this.emitError(action.diagnostics); return; }
    if (own(this.catalog.actions, name)?.confirm) {
      if (!this.confirmAction) { this.report('genViewConfirmationRequired', 'action.confirmation'); return; }
      this.confirmations.get(record.node.id)?.abort();
      const controller = new AbortController();
      this.confirmations.set(record.node.id, controller);
      const current = () => !controller.signal.aborted && this.isConnected && this.accepted === view &&
        this.document === sourceDocument && this.catalog === sourceCatalog && this.confirmAction === sourceConfirmation &&
        this.enabledActions === sourceActions && this.bindingState === sourceState && this.localState === sourceLocalState &&
        (!this.enabledActions || this.enabledActions.includes(name));
      try {
        const confirmed = await this.confirmAction(action.value, controller.signal);
        if (confirmed !== true || !current()) { controller.abort(); return; }
      } catch { if (current()) this.report('genViewActionDenied', 'action.denied'); return; }
      finally { if (this.confirmations.get(record.node.id) === controller) this.confirmations.delete(record.node.id); }
    }
    this.emit('lr-gen-action', action.value);
  }

  private cancelConfirmations(): void {
    for (const controller of this.confirmations.values()) controller.abort();
    this.confirmations.clear();
  }

  /**
   * Reset the owned state paths `include` selects to their accepted defaults and publish one proposal
   * from `nodeId` (also when none matched, if `always`), starting from `base` (default: the local
   * state). Returns the proposed state, or `undefined` when nothing was proposed.
   */
  private resetOwned(nodeId: string, include: (pointer: string, ownerId: string) => boolean, always = false, base = this.localState, bindings: JsonValue = this.bindingState): LyraGenSurfaceState | undefined {
    if (!this.accepted || !this.isConnected || !base) return undefined;
    try {
      const fresh = createSurfaceState(this.accepted, bindings, this.resolvedLimits);
      let next = base;
      const paths = new Set<string>();
      for (const [pointer, owner] of Object.entries(fresh.owners)) {
        if (!include(pointer, owner.nodeId)) continue;
        const value = readPointer(fresh.values, pointer);
        const fallback = snapshotJson(this.nodes.get(owner.nodeId)?.defaults.get(owner.property), this.resolvedLimits);
        // Without a default there is nothing to restore, so the edited value stays and stays dirty.
        if (!value.ok && !fallback.ok) continue;
        const changed = setSurfaceStateWithLimits(next, pointer, value.ok ? value.value : fallback.ok ? fallback.value : null, next.revision, this.resolvedLimits);
        if (!changed.ok) continue;
        next = changed.value;
        paths.add(pointer);
      }
      if (!paths.size && !always) return undefined;
      next = Object.freeze({ ...next, dirty: Object.freeze(next.dirty.filter(pointer => !paths.has(pointer))) });
      if (!this.controlled) {
        this.localState = next;
        this.clearFailedNodes(node => readsChangedSource(node, { state: true, live: false, queries: EMPTY_QUERIES, items: EMPTY_ITEMS }) || readsItem(node));
        this.cancelConfirmations();
      }
      this.emitState(nodeId, next);
      this.requestUpdate();
      return next;
    } catch { this.report('genViewInvalidState', 'state.invalid'); return undefined; }
  }

  /** Native form reset: every binding owned inside the form's subtree. */
  private resetForm(nodeId: string, base?: LyraGenSurfaceState, bindings?: JsonValue): LyraGenSurfaceState | undefined {
    const form = this.nodes.get(nodeId);
    if (!form) return undefined;
    const resetIds = new Set<string>();
    const visit = (node: LyraGenNode): void => { resetIds.add(node.id); node.children?.forEach(visit); };
    visit(form.node);
    return this.resetOwned(nodeId, (_pointer, ownerId) => resetIds.has(ownerId), true, base ?? this.localState, bindings ?? this.bindingState);
  }
  /** Form resets reset() triggers, collected while its native resets run. */
  private formResets?: { readonly nodeId: string; readonly event: Event }[];

  /** Restore a validated view and its dirty binding ownership silently; no action is replayed. */
  restoreSnapshot(input: unknown): LyraGenResult<LyraGenSnapshot> {
    const restored = validateSnapshot(input, this.catalog, { limits: this.resolvedLimits });
    if (!restored.ok) return restored;
    const previous = this.committed?.view;
    const next = restored.value.view;
    if (conflictsWithRevision(previous, next)) return { ok: false, diagnostics: [{ code: 'revision.conflict', path: '/revision', message: 'A snapshot cannot replace an existing revision with different content.', severity: 'error' }] };
    this.snapshotRestore = { snapshot: restored.value, catalog: this.catalog };
    this.document = restored.value.view;
    this.bindingState = restored.value.state.values;
    this.requestUpdate();
    return restored;
  }

  /**
   * The rendered element of a generated node in the current committed revision, or `undefined`
   * when the id is unknown, still loading, failed or isolated. Element identity is stable across
   * revisions and keyed reorders while the node keeps its id and type; every rendered element also
   * carries `data-gen-id` and `data-gen-type`. Use it to highlight, scroll to or annotate a node,
   * never to change generated properties.
   */
  elementForNode(nodeId: string): HTMLElement | undefined {
    const record = this.nodes.get(nodeId);
    return record?.ready && record.node.type !== LYRA_GEN_ISOLATED_TYPE && record.element.isConnected ? record.element : undefined;
  }

  /**
   * The view as currently displayed: repeat templates expanded per item, hidden nodes omitted, and
   * each node's props holding the resolved values (state bindings and reads, item reads, live
   * data, query results and computes). Data export and printing read it, so they match what the
   * reader sees. `undefined` while nothing valid has been committed.
   */
  exportSnapshot(): LyraGenView | undefined {
    const accepted = this.accepted;
    const root = this.exportRoot;
    // A streaming preview is not committed, matching `acceptedView`.
    if (!accepted || !root || this.invalid || this.acceptedPreview) return undefined;
    const convert = (prepared: PreparedNode): LyraGenNode | undefined => {
      const { record } = prepared;
      // A failed node shows its fallback, not its props, so it is omitted like an isolated one.
      if (record.hidden || record.node.type === LYRA_GEN_ISOLATED_TYPE || this.failedNodes.has(record.node.id)) return undefined;
      const children = prepared.children.map(convert).filter((child): child is LyraGenNode => child !== undefined);
      const props = record.preparedInputs?.values ?? record.node.props;
      return { id: record.node.id, type: record.node.type, ...(props ? { props } : {}), ...(record.node.text !== undefined ? { text: record.node.text } : {}), ...(children.length ? { children } : {}) };
    };
    const converted = convert(root);
    return converted ? { ...accepted, root: converted } : undefined;
  }

  /**
   * The default column headings of exported tables in the view's locale (`genExport<Name>` strings,
   * overridable through `.strings` or a registered locale). Pass them, or let `exportViewData(view)`
   * read them, and override single keys with `options.headings`.
   */
  exportHeadings(): DataExportHeadings {
    return Object.fromEntries(EXPORT_HEADING_KEYS.map(key => [key, this.localize(`genExport${key[0]!.toUpperCase()}${key.slice(1)}` as keyof typeof LYRA_GEN_STRINGS)])) as unknown as DataExportHeadings;
  }

  /**
   * Reset bound state to its accepted defaults: the host `bindingState` value when it supplies one,
   * otherwise the node's own `props` value, otherwise the element's initial value. `pointers` limits
   * the reset to those owned state paths (unknown paths are ignored); omitted, every owned binding is
   * reset, including dashboard controls such as filters, sliders, ranges and selections outside any
   * form. The reset paths are no longer dirty. Publishes one `lr-gen-state-change` proposal from the
   * root node when any owned path is reset; a `controlled` view keeps showing `bindingState` until
   * the host accepts it.
   */
  resetState(pointers?: readonly string[]): void {
    if (this.invalid || !this.accepted) return;
    const selected = pointers === undefined ? undefined : new Set(pointers);
    this.resetOwned(this.accepted.root.id, pointer => !selected || selected.has(pointer));
  }

  /**
   * Reset generated native forms through their native reset, then every bound control outside a
   * form, to their accepted defaults, and publish state proposals (one per form, then one for the
   * remaining controls). Use `resetState()` to reset chosen state paths only.
   */
  reset(): void {
    if (this.invalid || !this.accepted) return;
    const inForm = new Set<string>();
    const visit = (node: LyraGenNode, form: boolean): void => {
      const isForm = form || this.catalog.components[node.type]?.tag === 'form';
      if (isForm) inForm.add(node.id);
      node.children?.forEach(child => visit(child, isForm));
    };
    visit(this.accepted.root, false);
    // The proposals chain: each starts from the previous one, so a controlled host that accepts one
    // synchronously neither cancels nor undoes the others. All of them start from the host values
    // current at the call.
    const bindings = this.bindingState;
    const resets: { readonly nodeId: string; readonly event: Event }[] = [];
    this.formResets = resets;
    try {
      for (const record of this.nodes.values()) if (record.ready && record.definition.tag === 'form') (record.element as HTMLFormElement).reset();
    } finally { this.formResets = undefined; }
    let base = this.localState;
    for (const { nodeId, event } of resets) if (!event.defaultPrevented) base = this.resetForm(nodeId, base, bindings) ?? base;
    this.resetOwned(this.accepted.root.id, (_pointer, ownerId) => !inForm.has(ownerId), false, base, bindings);
  }
}

declare global {
  interface HTMLElementTagNameMap { 'lr-gen-view': LyraGenViewElement }
}
