import { html, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { AnnouncementSinkController } from '@aceshooting/lyra-ui/utilities/announcer.js';
import { initialCatalog } from './catalogs/examples.js';
import {
  createAction,
  createSurfaceState,
  diffViews,
  reconcileSurfaceState,
  restoreSnapshot as validateSnapshot,
  validateView,
  type LyraGenSnapshot,
  type LyraGenSurfaceState,
  type LyraGenViewChanges,
} from './runtime.js';
import { setSurfaceStateWithLimits } from './surface-state.js';
import { resolveHostDataLimits } from './json-admission.js';
import { LYRA_GEN_ISOLATED_TYPE, validateCanonicalView } from './isolation.js';
import { readPointer } from './references.js';
import { resolveLimits, snapshotJson, validateSchema } from './schema.js';
import { notifyFailureCategories, type LyraGenFailureCallback } from './diagnostics.js';
import { EXPORT_HEADING_KEYS, LYRA_GEN_STRINGS } from './localization.js';
import type { DataExportHeadings } from './data-export.js';
import { loadCatalogComponent } from './preload.js';
import { styles } from './gen-view.styles.js';
import type { LyraGenFunctionRegistry } from './functions.js';
import type { LyraGenPartialView } from './partial-view.js';
import { LiveValues } from './live-values.js';
import { changedQueries, QueryRuns, type LyraGenQueryProvider, type LyraGenQueryRequest } from './query-runs.js';
import { elementProperty, keepReaderChange, placeChildren, type RenderedNode } from './rendered-node.js';
import {
  conflictsWithRevision,
  convertExportTree,
  definitionsIn,
  failedLoad,
  hasEntries,
  ISOLATED_DEFINITION,
  LYRA_GEN_EDIT_STRINGS,
  nodePathIn,
  normalizeRecovery,
  own,
  ownData,
  previewNodeIds,
  readsItem,
  readsLiveOrItem,
  readsStateOrItem,
  RENDER_SLICE_MS,
  RENDER_SLICE_STEPS,
  requestFrame,
  viewIdentity,
  type LoadState,
  type LyraGenEditStringKey,
  type PreparedNode,
  type RenderInputs,
  type RenderPlan,
  type SourceChanges,
  type ViewIdentity,
} from './gen-view-helpers.js';
import {
  announceLiveNodes,
  applyPreparedNode,
  prepareNode,
  prepareTree,
  settleChild,
  type GenViewPrepareContext,
} from './gen-view-render.js';
import type {
  GenViewEditContext,
  LyraGenPatchRequest,
  PanelEditController,
} from './gen-view-edit.js';
import type {
  JsonValue,
  LyraGenAction,
  LyraGenCatalog,
  LyraGenComponent,
  LyraGenDiagnostic,
  LyraGenLimits,
  LyraGenNode,
  LyraGenRecoveryMode,
  LyraGenResult,
  LyraGenView,
} from './types.js';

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
export type { LyraGenQueryProvider, LyraGenQueryRequest, LyraGenPatchRequest };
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
  'lr-gen-patch-request': CustomEvent<LyraGenPatchRequest>;
  'lr-gen-error': CustomEvent<LyraGenErrorDetail>;
}
/**
 * `lr-gen-error` detail. `rejected` is `false` only for a view that renders, with warnings: `isolated`
 * lists the node ids `recovery="isolate"` replaced, a `live.refused` diagnostic names a live or
 * query value its property could not take, so the node shows its own `props` instead, or a repeat
 * that shows no items because its value is not a readable list, and a `limit.components` warning
 * names a repeat whose last items are left out. Check `rejected` (or `status`) before treating the
 * event as a failure.
 */
export interface LyraGenErrorDetail {
  readonly diagnostics: readonly LyraGenDiagnostic[];
  /** `true` for a rejected view or state, a failed load or a refused action. */
  readonly rejected: boolean;
  /** Ids of the nodes replaced by isolation markers; empty when there are none. */
  readonly isolated: readonly string[];
}

const DEFAULT_VIEW_STRINGS = Object.freeze({ ...LYRA_GEN_STRINGS, ...LYRA_GEN_EDIT_STRINGS });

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
 * A ready view stays ready, and not busy, while it shows new live data.
 * Readiness never moves focus or announces completion automatically.
 *
 * @event {CustomEvent<LyraGenSettled>} lr-gen-settled - Once per committed document revision when it ends, with `outcome` `ready` (after `lr-gen-ready`), `error` (rejected or a load failed), `interrupted` (the element was disconnected) or `superseded` (another document replaced it first). `whenSettled()` resolves with the same detail.
 * @event {CustomEvent<LyraGenReady>} lr-gen-ready - Once per successfully rendered surface revision, after child updates settle; `changes` lists the node ids added, changed or removed since the previous ready revision of the same surface.
 * @event {CustomEvent<LyraGenAction>} lr-gen-action - A validated host action request; no work is executed.
 * @event {CustomEvent<LyraGenStateChange>} lr-gen-state-change - User edit or reset proposal, including complete bound values.
 * @event {CustomEvent<LyraGenPatchRequest>} lr-gen-patch-request - Revision-checked direct-manipulation patch request emitted when `editable` is enabled.
 * @event {CustomEvent<LyraGenErrorDetail>} lr-gen-error - Validation, loading, or action failure (`rejected: true`), or warnings for a view that renders (`rejected: false`): its `isolated` node ids were contained by `recovery="isolate"`, or a property or repeat could not take its live value (`live.refused`). Check `rejected` before treating it as a failure.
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
 * @csspart edit-controls - Direct-manipulation toolbar attached to a dashboard panel when `editable` is enabled.
 * @csspart edit-action - Direct-manipulation button inside `edit-controls`.
 * @csspart edit-move-earlier - Button requesting a move before the previous panel.
 * @csspart edit-move-later - Button requesting a move after the next panel.
 * @csspart edit-title - Button opening inline title editing for a panel.
 * @csspart edit-title-input - Text input shown while editing a panel title inline.
 * @csspart edit-title-save - Button committing an inline panel title edit.
 * @csspart edit-title-cancel - Button cancelling an inline panel title edit.
 * @csspart edit-remove - Button requesting removal of a panel.
 * @cssprop --lr-gen-loading-block-size - Default reserved block size during loading.
 */
export class LyraGenViewElement extends LyraElement<LyraGenViewEventMap> {
  static override styles = [LyraElement.styles, styles];
  /** @internal Scoped English defaults for this companion. */
  protected static readonly defaultStrings = DEFAULT_VIEW_STRINGS;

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
  /**
   * Host resource limits for generated content; omitted values keep defaults and overrides cannot
   * exceed hard ceilings. Query results are held to the hard ceilings unless a limit is set here.
   */
  @property({ attribute: false }) limits?: Partial<LyraGenLimits>;
  private _recovery: LyraGenRecoveryMode = 'strict';
  /**
   * Validation recovery. `strict` (default; any other value behaves as strict) rejects the whole view on
   * any error; `isolate` replaces only a component-local defective node by a localized fallback with
   * part `isolated` and keeps every other node, its state, focus and actions.
   * @attr recovery
   */
  @property({
    reflect: true,
    converter: {
      fromAttribute: (value: string | null): LyraGenRecoveryMode => normalizeRecovery(value),
      toAttribute: (value: LyraGenRecoveryMode): string => normalizeRecovery(value),
    },
  })
  get recovery(): LyraGenRecoveryMode { return this._recovery; }
  set recovery(value: LyraGenRecoveryMode) {
    const previous = this._recovery;
    const normalized = normalizeRecovery(value);
    this._recovery = normalized;
    this.requestUpdate('recovery', previous);
  }
  /**
   * Bring a stored document up to today's contract before validation, like `validateView(view, catalog,
   * { legacy: true, normalize: true })`: each role's trusted `legacy` normalizer rewrites retired props
   * and the `normalize` repairs apply (for example a hidden legend on a multi-dataset chart is kept),
   * so an older stored document renders instead of having those nodes rejected or isolated. Off by default.
   * @attr legacy
   */
  @property({ type: Boolean, reflect: true }) legacy = false;
  /**
   * Opt-in direct-manipulation mode for dashboard panels. When `true`, renders accessible panel
   * controls (reorder earlier/later, inline title edit, remove) that emit revision-checked
   * `lr-gen-patch-request` proposals without mutating the document in place. Off by default.
   * @attr editable
   */
  @property({ type: Boolean, reflect: true }) editable = false;
  /** Complete view; publish a higher revision to patch the same surface. */
  @property({ attribute: false }) document?: LyraGenView;
  /** Trusted catalog; only its declared tags, properties, and loaders are used. */
  @property({ attribute: false }) catalog: LyraGenCatalog = initialCatalog;
  /** Initial values, or authoritative values in controlled mode. Reassignment replaces local state. */
  @property({ attribute: false }) bindingState: JsonValue = {};
  /**
   * Host-published live data that nodes display through their `liveReads` member. Reassigning it
   * re-renders the affected properties without a new revision, a state change or revalidation, and
   * a `ready` view stays `ready` meanwhile.
   * Each value a node reads is copied and frozen once per assignment and bounded by the hard limits,
   * not by `limits`. A missing or `null` value leaves the node's own `props` value. So does one the
   * property cannot take (against its schema, above the hard limits, an accessor or a cycle), which
   * `lr-gen-error` reports once as a `live.refused` warning. A `repeat` shows no items for a value it
   * cannot list and reports it the same way. Assign new data instead of changing it in place.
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

  /**
   * Current renderer state; a disconnected nonempty view is interrupted. When only `liveData` changes,
   * a `ready` view stays `ready` unless the update fails or shows a component that still loads.
   */
  get status(): LyraGenViewStatus {
    if (!this.viewSource) return 'empty';
    if (!this.isConnected) return 'interrupted';
    if (
      this.viewSource !== this.processedDocument ||
      this.catalog !== this.processedCatalog ||
      this.bindingState !== this.processedBindingState ||
      this.limits !== this.processedLimits ||
      this.recovery !== this.processedRecovery ||
      this.legacy !== this.processedLegacy ||
      this.controlled !== this.processedControlled
    ) return 'loading';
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
    const target = revision ?? committed?.revision ?? pending?.revision;
    const targetSurface = committed?.surfaceId ?? pending?.surfaceId;
    const last = this.lastSettled;
    // A settled revision only answers for the surface it belongs to; another surface waits for its own.
    const sameSurface = last !== undefined && last.surfaceId === targetSurface;
    // A revision pending again (re-armed by a reconnect or a queued re-admission) waits for its new outcome.
    const reAdmittingTarget = this.hasPendingAdmission(committed) && (target === undefined || target === committed?.revision);
    const awaitingAgain = (pending !== undefined && pending.surfaceId === targetSurface && pending.revision === target) || reAdmittingTarget;
    if (last && sameSurface && !awaitingAgain && (target === undefined ? committed?.revision === last.revision : last.revision === target)) return Promise.resolve(last);
    if (last && sameSurface && target !== undefined && target < last.revision) return Promise.resolve({ surfaceId: last.surfaceId, revision: target, outcome: 'superseded' });
    return new Promise(resolve => { this.settleWaiters.push({ surfaceId: targetSurface, revision: target, resolve }); });
  }

  private hasPendingAdmission(committed: ViewIdentity | undefined): boolean {
    if (!this.isConnected || this.previewing || !committed) return false;
    return (
      this.viewSource !== this.processedDocument ||
      this.catalog !== this.processedCatalog ||
      this.limits !== this.processedLimits ||
      this.recovery !== this.processedRecovery ||
      this.legacy !== this.processedLegacy ||
      this.bindingState !== this.processedBindingState ||
      this.controlled !== this.processedControlled
    );
  }

  private pendingSettle?: ViewIdentity;
  /** Rendered elements a `visible` condition currently hides. */
  private readonly conditionHidden = new WeakSet<HTMLElement>();
  private lastSettled?: LyraGenSettled;
  private readonly settleWaiters: { readonly surfaceId: string | undefined; readonly revision: number | undefined; readonly resolve: (detail: LyraGenSettled) => void }[] = [];
  private settle(outcome: LyraGenSettledOutcome): void {
    const pending = this.pendingSettle;
    if (!pending) return;
    this.pendingSettle = undefined;
    const detail: LyraGenSettled = { surfaceId: pending.surfaceId, revision: pending.revision, outcome };
    this.lastSettled = detail;
    for (const waiter of this.settleWaiters.splice(0)) {
      if (waiter.surfaceId !== undefined && waiter.surfaceId !== detail.surfaceId) {
        this.settleWaiters.push(waiter);
        continue;
      }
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

  /** Whether document admission, module loading or child rendering is pending: `status` is `loading`. */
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
  private processedRecovery: LyraGenRecoveryMode = 'strict';
  private processedLegacy = false;
  private processedControlled = false;
  private readonly pendingChanges = new Set<PropertyKey>();
  private limitsCache?: { readonly input?: Partial<LyraGenLimits>; readonly value: Readonly<Required<LyraGenLimits>> };
  private get resolvedLimits(): Readonly<Required<LyraGenLimits>> {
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
  private readonly queries = new QueryRuns(() => resolveHostDataLimits(this.limits), call => {
    if (call.status === 'error') this.report('genViewLoadFailed', 'query.failed');
    else this.clearFailedNodes(node => readsItem(node) || this.queries.get(node.id)?.call === call);
    this.requestUpdate();
  });
  private reportedCut?: ViewIdentity;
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
  private readonly live = new LiveValues(() => this.acceptedPreview);
  /** Whether the inputs of the last render that threw are still current. */
  private renderFailed?: () => boolean;
  /** Live data changed while a render was in flight; it re-prepares the affected nodes after committing. */
  private renderFollowUp = false;
  /** Inputs of the last committed preparation, for incremental re-preparation. */
  private committedInputs?: RenderInputs;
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
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly liveNodeTexts = new Map<string, string>();
  private liveSurfaceId?: string;
  private editController?: PanelEditController;
  private editLoad?: Promise<PanelEditController>;
  private cancelFrame?: () => void;
  private finishFrame?: () => void;
  private mounted = false;

  override attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, _old, value);
    if (name === 'recovery' && (value === null || (value !== 'strict' && value !== 'isolate'))) {
      this.requestUpdate('recovery', null);
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.syncViewStyles(this.viewStyles);
    this.setReadiness(this.viewSource ? 'loading' : 'empty');
    // A reconnect re-renders the committed revision, so it is pending again unless it already ended
    // ready, or was rejected (a rejected document is only validated again when an input changes).
    const document = this.previewing ? undefined : viewIdentity(this.document);
    if (document && !this.pendingSettle && !this.invalid && !(this.lastSettled?.outcome === 'ready' && this.lastSettled.surfaceId === document.surfaceId && this.lastSettled.revision === document.revision)) {
      this.pendingSettle = { surfaceId: document.surfaceId, revision: document.revision };
    }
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
    if (!this.pendingSettle && !this.previewing) {
      const pendingDoc = viewIdentity(this.document);
      if (pendingDoc && (this.document !== this.processedDocument || this.pendingChanges.size > 0)) {
        this.pendingSettle = { surfaceId: pendingDoc.surfaceId, revision: pendingDoc.revision };
      }
    }
    this.settle('interrupted');
    this.cancelConfirmations();
    this.queries.stop();
    this.liveNodeTexts.clear();
    this.liveSurfaceId = undefined;
    this.editController?.clear();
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

  private consumePendingChanges(changed: PropertyValues): PropertyValues {
    if (this.pendingChanges.size === 0) return changed;
    const merged = new Map<PropertyKey, unknown>(changed);
    for (const key of this.pendingChanges) if (!merged.has(key)) merged.set(key, undefined);
    this.pendingChanges.clear();
    return merged;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.isConnected) {
      for (const key of changed.keys()) this.pendingChanges.add(key);
      this.renderTask?.abort();
      this.renderTask = undefined;
      this.renderCurrent = undefined;
      this.readinessTask?.abort();
      this.readinessTask = undefined;
      this.setReadiness(this.viewSource ? 'interrupted' : 'empty');
      return;
    }
    const effective = this.consumePendingChanges(changed);
    const editOnly = effective.size > 0 && [...effective.keys()].every(key => key === 'editable');
    if (editOnly && this.readinessStatus === 'ready' && this.showsAccepted) return;
    const liveOnly = effective.size > 0 && [...effective.keys()].every(key => key === 'liveData');
    // Rapid live data must not restart a render before it commits: let it finish, then re-prepare
    // only the nodes that read live data.
    const coalesce = liveOnly && this.renderCurrent?.() === true;
    if (coalesce) this.renderFollowUp = true;
    else {
      this.renderTask?.abort();
      this.renderTask = undefined;
      this.renderCurrent = undefined;
    }
    // Keep an in-flight readiness check for the already-committed document running while live data streams.
    if (!liveOnly || !this.showsAllButLive()) {
      this.readinessTask?.abort();
      this.readinessTask = undefined;
    }
    this.processedDocument = this.viewSource;
    this.processedCatalog = this.catalog;
    this.processedBindingState = this.bindingState;
    this.processedLimits = this.limits;
    this.processedRecovery = this.recovery;
    this.processedLegacy = this.legacy;
    this.processedControlled = this.controlled;
    // A ready view shows new live data in place, so it stays ready unless that fails or needs a load.
    if (!liveOnly || this.readinessStatus !== 'ready' || !this.showsAllButLive()) this.setReadiness(this.viewSource ? 'loading' : 'empty');
    // Every path, including an empty or rejected view, reconciles the running queries afterwards.
    this.admit(effective);
    if (effective.has('liveData')) {
      this.live.forgetCopies();
      this.clearFailedNodes(readsLiveOrItem);
    }
    if (effective.has('functions')) this.clearFailedNodes(node => hasEntries(node.computes));
    if (effective.has('queryProvider')) this.clearFailedNodes(node => node.dataQuery !== undefined || readsItem(node));
    if (effective.has('enabledActions') || effective.has('confirmAction')) this.cancelConfirmations();
    this.syncQueries(effective.has('queryProvider') || effective.has('catalog'));
    // A failed render stays failed until one of its inputs changes; `updated()` starts no new one.
    if (this.accepted && !this.invalid && this.renderFailed?.()) this.setReadiness('error');
  }

  /** Validate and accept the current view source, or clear or reject it. */
  private admit(changed: PropertyValues): void {
    const reAdmitState = (changed.has('bindingState') || changed.has('controlled')) && (!this.accepted || this.invalid || this.acceptedSource !== this.viewSource) && Boolean(this.viewSource);
    const fullAdmission = changed.has('document') || changed.has('partial') || changed.has('catalog') || changed.has('limits') || changed.has('recovery') || changed.has('legacy') || reAdmitState;
    const stateAdmission = !fullAdmission && (changed.has('bindingState') || changed.has('controlled')) && Boolean(this.accepted);
    if (fullAdmission || stateAdmission) {
      const document = this.previewing ? undefined : viewIdentity(this.document);
      if (changed.has('document') || changed.has('partial')) {
        const pending = this.pendingSettle;
        if (pending && !(document && document.surfaceId === pending.surfaceId && document.revision === pending.revision)) this.settle('superseded');
      }
      const reAdmittingInput = changed.has('catalog') || changed.has('limits') || changed.has('recovery') || changed.has('legacy') || changed.has('bindingState') || changed.has('controlled');
      if (document && !this.pendingSettle) {
        const sameSettled = this.lastSettled?.surfaceId === document.surfaceId && this.lastSettled.revision === document.revision;
        const alreadyReady = sameSettled && this.lastSettled?.outcome === 'ready';
        const alreadySettled = sameSettled && (this.lastSettled?.outcome === 'ready' || this.lastSettled?.outcome === 'error');
        if (reAdmittingInput || (changed.has('document') && !alreadyReady) || (changed.has('partial') && !alreadySettled)) {
          this.pendingSettle = { surfaceId: document.surfaceId, revision: document.revision };
        }
      }
    }
    if (fullAdmission) {
      this.generation++;
      this.cancelConfirmations();
      for (const state of this.loads.values()) if (state.status === 'error' && state.data) { state.status = 'ready'; state.data = false; }
      this.failedNodes.clear();
      // A new document retries components and queries whose earlier load failed, such as after a network blip.
      if (changed.has('document')) {
        this.live.forgetRefusals();
        for (const [definition, state] of this.loads) if (failedLoad(state)) this.loads.delete(definition);
        this.queries.retryFailed();
      }
      if (changed.has('catalog')) { this.loads.clear(); this.nodes.clear(); this.reportedCut = undefined; }
      if (changed.has('limits')) this.reportedCut = undefined;
      if (!this.viewSource) { this.accepted = undefined; this.localState = undefined; this.committedBase = undefined; this.acceptedPreview = false; this.invalid = false; this.reportedCut = undefined; return; }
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
        const used = definitionsIn(result.value.root, node => this.definitionOf(node));
        for (const definition of this.loads.keys()) if (!used.has(definition)) this.loads.delete(definition);
        this.invalid = false;
        this.validateState();
      } catch { this.rejectView([{ code: 'state.invalid', path: '', message: 'Initial state could not be admitted.', severity: 'error' }]); }
    } else if (stateAdmission && this.accepted) {
      this.cancelConfirmations();
      this.clearFailedNodes(readsStateOrItem);
      const supplied = snapshotJson(this.bindingState, this.resolvedLimits);
      if (!supplied.ok) { this.rejectView(supplied.diagnostics); return; }
      try {
        this.localState = createSurfaceState(this.accepted, supplied.value, this.resolvedLimits);
        const base = this.committedBase;
        if (base) this.committedBase = { view: base.view, state: createSurfaceState(base.view, supplied.value, this.resolvedLimits) };
        this.invalid = false;
        this.validateState();
      } catch { this.rejectView([{ code: 'state.invalid', path: '', message: 'Initial state could not be admitted.', severity: 'error' }]); }
    }
  }

  /** Start, keep or end the data queries the current view and state ask for; never blocks rendering. */
  private syncQueries(reset: boolean): void {
    if (reset) this.queries.stop();
    // A streaming preview is inert: it starts no query and keeps only the same surface's committed runs.
    if (this.acceptedPreview && !this.invalid) this.queries.keepSurface(this.accepted?.surfaceId);
    else this.queries.sync(this.invalid || !this.isConnected ? undefined : this.accepted, this.localState?.values ?? {}, this.catalog, this.resolvedLimits, this.queryProvider);
  }

  protected override render() {
    // The generated tree formats in this locale after the commit, so record it as the rendered
    // locale here: a later change back to an earlier locale then still schedules an update.
    void this.effectiveLocale;
    return html`<div part="surface"></div>`;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('strings')) {
      for (const record of this.nodes.values()) this.forwardStrings(record);
      if (this.editable && this.isConnected) this.syncEditControls();
    }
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
      this.editController?.clear();
      this.liveNodeTexts.clear();
      this.liveSurfaceId = undefined;
      surface.replaceChildren(message);
      this.nodes.clear();
      // Nothing valid is displayed, so the detached tree and its items are released.
      this.exportRoot = undefined;
      this.itemValues = new Map();
      this.committedInputs = undefined;
      this.setReadiness(this.invalid ? 'error' : 'empty');
    } else {
      surface.inert = this.acceptedPreview;
      const editOnly = changed.size > 0 && [...changed.keys()].every(key => key === 'editable');
      if (editOnly && this.showsAccepted) {
        if (!this.editable) this.editController?.clear();
        else if (this.editController) this.syncEditControls();
        else this.renderComplete = this.ensureEditController().then(() => { if (this.isConnected && this.editable && !this.invalid) this.syncEditControls(); });
      } else if (!this.renderTask && !this.renderFailed?.()) {
        // A coalesced live update keeps the in-flight render, which re-prepares after committing. A
        // render that threw is not retried until one of its inputs changes.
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

  private prepareContext(): GenViewPrepareContext {
    return {
      ownerDocument: this.ownerDocument,
      nodes: this.nodes,
      failedNodes: this.failedNodes,
      conditionHidden: this.conditionHidden,
      previewNodes: this.previewNodes,
      localState: this.localState,
      live: this.live,
      liveData: this.liveData,
      queries: this.queries,
      functions: this.functions,
      locale: this.effectiveLocale,
      resolvedLimits: this.resolvedLimits,
      setItemValues: items => { this.itemValues = items; },
      getItemValue: id => this.itemValues.get(id),
      setItemValue: (id, value) => { this.itemValues.set(id, value); },
      definitionOf: node => this.definitionOf(node),
      load: definition => this.load(definition),
      installEvents: record => this.installEvents(record),
      fallbackPart: (node, loading) => this.fallbackPart(node, loading),
      message: key => this.message(key),
      failNode: (node, key, diagnose) => this.failNode(node, key, diagnose),
      forwardStrings: record => this.forwardStrings(record),
    };
  }

  private editContext(): GenViewEditContext {
    return {
      ownerDocument: this.ownerDocument,
      editable: this.editable && !this.acceptedPreview && !this.invalid,
      rtl: this.effectiveDirection === 'rtl',
      view: this.acceptedView,
      catalog: this.acceptedCatalog,
      nodes: this.nodes,
      localize: (key: LyraGenEditStringKey) => this.localize(key),
      canEmit: () => this.editable && this.showsAccepted && !this.acceptedPreview && !this.invalid && this.isConnected,
      emitPatch: request => { this.emit('lr-gen-patch-request', request); },
    };
  }

  private ensureEditController(): Promise<PanelEditController> {
    if (this.editController) return Promise.resolve(this.editController);
    return (this.editLoad ??= import('./gen-view-edit.js').then(({ PanelEditController }) => {
      this.editController ??= new PanelEditController();
      return this.editController;
    }));
  }

  private syncEditControls(): void {
    if (!this.editable || this.acceptedPreview || this.invalid) {
      this.editController?.clear();
      return;
    }
    this.editController?.sync(this.editContext());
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
    let preparation = prepareTree(this.prepareContext(), accepted.root, this.sourceChanges(inputs));
    try {
      while (current()) {
        try {
          const started = performance.now();
          let work = 0;
          do {
            const step = preparation.next();
            if (!current()) return;
            if (step.done) {
              if (this.editable && !this.acceptedPreview && !this.editController) {
                await this.ensureEditController();
                if (!current()) return;
              }
              this.commitRender(surface, step.value);
              if (!current()) return;
              if (this.readinessErrorGeneration === generation) this.readinessErrorGeneration = undefined;
              this.committedSource = source;
              inputs.items = step.value.items;
              this.committedInputs = inputs;
              if (!this.acceptedPreview) {
                this.reportRefusedValues(accepted.root);
                if (step.value.cut) this.reportCutRepeat(accepted, step.value.cut);
              }
              if (!current()) return;
              // Transition to ready once the document itself has rendered, even if more live data arrived meanwhile.
              this.checkReadiness();
              if (this.renderFollowUp) {
                // Live data changed meanwhile: yield a frame so readiness settles, then re-prepare only what reads live data.
                this.renderFollowUp = false;
                inputs = this.renderInputs();
                preparation = prepareTree(this.prepareContext(), accepted.root, this.sourceChanges(inputs));
                break;
              }
              this.renderTask = undefined;
              this.renderCurrent = undefined;
              return;
            }
          } while (++work < RENDER_SLICE_STEPS && performance.now() - started < RENDER_SLICE_MS);
          await this.nextRenderFrame(task.signal);
        } catch {
          if (!current()) return;
          // A trusted setter or adapter that throws would throw again on an identical render.
          const failed = inputs;
          this.readinessErrorGeneration = this.generation;
          this.setReadiness('error');
          if (this.renderFollowUp || this.liveData !== failed.live) {
            if (!this.renderFollowUp) {
              this.live.forgetCopies();
              this.clearFailedNodes(readsLiveOrItem);
            }
            this.renderFollowUp = false;
            this.report('genViewLoadFailed', 'component.properties');
            if (!current()) return;
            inputs = this.renderInputs();
            preparation = prepareTree(this.prepareContext(), accepted.root, undefined);
            continue;
          }
          this.renderFailed = () => this.generation === failed.generation && this.accepted === failed.accepted && this.catalog === failed.catalog &&
            this.effectiveLocale === failed.locale && this.limits === failed.limits && this.functions === failed.functions &&
            this.localState === failed.state && this.liveData === failed.live && this.bindingState === bindings && changedQueries(failed.queries, this.queries.read()).size === 0;
          this.settle('error');
          this.report('genViewLoadFailed', 'component.properties');
          return;
        }
      }
    } finally {
      if (this.renderTask === task) { this.renderTask = undefined; this.renderCurrent = undefined; }
    }
  }

  private renderInputs(): RenderInputs {
    return {
      generation: this.generation,
      accepted: this.accepted!,
      catalog: this.catalog,
      locale: this.effectiveLocale,
      limits: this.limits,
      functions: this.functions,
      state: this.localState,
      live: this.liveData,
      queries: this.queries.read(),
    };
  }

  /** Whether the committed view was prepared from the current inputs, live data aside. */
  private showsAllButLive(): boolean {
    const shown = this.committedInputs;
    const inputs = this.renderInputs();
    return shown !== undefined && (Object.keys(inputs) as (keyof RenderInputs)[]).every(key =>
      key === 'live' || (key === 'queries' ? changedQueries(shown.queries, inputs.queries).size === 0 : shown[key] === inputs[key]));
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
    for (const record of this.nodes.values()) if (!record.ready) return undefined;
    return { state: previous.state !== inputs.state, live: previous.live !== inputs.live, queries: changedQueries(previous.queries, inputs.queries), items: previous.items };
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

  private commitRender(surface: HTMLElement, plan: RenderPlan): void {
    let focused = this.shadowRoot?.activeElement ?? null;
    while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
    const prepareCtx = this.prepareContext();
    for (const prepared of plan.commits) {
      applyPreparedNode(prepareCtx, prepared);
      // An isolation marker owns its localized text and has no generated children.
      if (prepared.record.ready && prepared.record.node.type !== LYRA_GEN_ISOLATED_TYPE) {
        const toolbar = this.editable && !this.acceptedPreview ? this.editController?.toolbarFor(prepared.record.node.id) : undefined;
        placeChildren(prepared.record.childMount ?? prepared.record.element, [
          ...(toolbar ? [toolbar] : []),
          ...(prepared.record.text && prepared.record.node.text !== undefined ? [prepared.record.text] : []),
          ...prepared.children.map(child => child.record.element),
        ]);
      }
    }
    placeChildren(surface, [plan.root.record.element]);
    this.nodes = plan.records;
    this.exportRoot = plan.root;
    this.syncEditControls();
    if (!this.acceptedPreview && this.accepted && this.isConnected) {
      const sameSurface = this.liveSurfaceId === this.accepted.surfaceId;
      announceLiveNodes(plan.root, this.liveNodeTexts, sameSurface, (text, politeness) => {
        this.announcements.announce(text, politeness);
      });
      this.liveSurfaceId = this.accepted.surfaceId;
    }
    // Realm-neutral: elements of an adopted or framed view come from another window's constructors.
    const restore = focused as (Element & { focus?: (options?: FocusOptions) => void }) | null;
    if (restore && typeof restore.focus === 'function' && restore.isConnected && !this.shadowRoot?.activeElement) {
      // Only a real reorder detaches a focused subtree; a node that keeps its place never moves.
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
    if (this.readinessErrorGeneration === this.generation || [...this.nodes.values()].some(record => this.loads.get(record.definition)?.status === 'error') || (this.failedNodes.size > 0 && this.recovery !== 'isolate')) {
      this.readinessTask?.abort();
      this.readinessTask = undefined;
      this.setReadiness('error');
      this.settle('error');
      return;
    }
    if ([...this.nodes.values()].some(record => !record.ready && !this.failedNodes.has(record.node.id))) {
      this.readinessTask?.abort();
      this.readinessTask = undefined;
      this.setReadiness('loading');
      return;
    }
    if (this.readinessTask) return;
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
      try { await settleChild(record.element, task.signal); }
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

  /** Live values a property could not take leave the node's own `props`, so the host is told, once per value. */
  private reportRefusedValues(root: LyraGenNode): void {
    const refused = this.live.report(root, () => this.message('genViewInvalidState'), this.resolvedLimits.maxDiagnostics);
    if (refused.length) this.emitError(refused, Object.freeze([]));
  }

  /** Rows left out to stay inside the component limit are reported once per committed view. */
  private reportCutRepeat(view: LyraGenView, node: LyraGenNode): void {
    if (this.reportedCut?.surfaceId === view.surfaceId && this.reportedCut.revision === view.revision) return;
    this.reportedCut = { surfaceId: view.surfaceId, revision: view.revision };
    this.emitError([{
      code: 'limit.components',
      path: `${nodePathIn(this.accepted?.root, node.id)}/repeat`,
      message: 'The view exceeds the component count limit.',
      severity: 'warning',
      hint: 'The remaining items are not shown. Repeat a smaller template, or raise limits.maxComponents.',
    }], Object.freeze([]));
  }

  private rejectView(diagnostics: readonly LyraGenDiagnostic[]): void {
    this.invalid = true;
    this.emittedReady = undefined;
    this.reportedCut = undefined;
    this.setReadiness('error');
    this.emitError(diagnostics);
    this.settle('error');
    if (this.mounted) this.announcements.announcePolite(this.message('genViewInvalid'));
  }

  private report(key: keyof typeof LYRA_GEN_STRINGS, code: string): void {
    const message = this.message(key);
    this.emitError([{ code, path: '', message, severity: 'error' }]);
    if (this.mounted) this.announcements.announcePolite(message);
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

  /**
   * Contain a node whose own values cannot be prepared: only this node renders a fallback (part
   * `error`, or `isolated` under `recovery="isolate"`, which keeps the view ready), and the
   * diagnostics carry the node's path in the accepted view.
   */
  private failNode(node: LyraGenNode, key: keyof typeof LYRA_GEN_STRINGS, diagnose: (nodePath: string) => readonly LyraGenDiagnostic[]): PreparedNode {
    this.failedNodes.set(node.id, node);
    const isolate = this.recovery === 'isolate';
    if (!isolate) this.setReadiness('error');
    const diagnostics = diagnose(nodePathIn(this.accepted?.root, node.id));
    this.emitError(isolate ? diagnostics.map(diagnostic => ({ ...diagnostic, severity: 'warning' as const })) : diagnostics, isolate ? Object.freeze([node.id]) : undefined);
    if (this.mounted) this.announcements.announcePolite(this.message(key));
    return prepareNode(this.prepareContext(), node);
  }

  private fallbackPart(node: LyraGenNode, loading: LoadState): string {
    if (this.failedNodes.has(node.id)) return this.recovery === 'isolate' ? 'isolated' : 'error';
    return loading.status === 'error' ? 'error' : 'loading';
  }

  /** Per-instance `.strings` overrides do not cross shadow roots, so a generated Lyra child gets this
   *  view's own object, unless the generated node sets `strings` itself. */
  private forwardStrings(record: RenderedNode): void {
    if (!record.ready || record.assigned.has('strings') || !record.element.localName.includes('-')) return;
    const target = record.element as unknown as { strings?: unknown };
    if (!('strings' in target)) return;
    target.strings = this.strings;
  }

  /**
   * Whether the displayed tree is the accepted view. It stays so while live data or state of the same
   * view is being prepared, so its actions, submits and resets keep working during a steady feed.
   */
  private get showsAccepted(): boolean {
    return this.committedSource === this.viewSource && this.committedInputs?.accepted === this.accepted;
  }

  private installEvents(record: RenderedNode): void {
    const events = new Set([...(record.definition.events ?? []), ...Object.values(record.definition.bindings ?? {}).map(binding => binding.event)]);
    if (record.definition.tag === 'form') events.add('reset');
    for (const name of events) record.element.addEventListener(name, event => {
      if (event.target !== record.element || this.nodes.get(record.node.id) !== record || !this.accepted || this.invalid || !this.isConnected || this.catalog !== this.acceptedCatalog) return;
      const target = record.element as unknown as Record<string, unknown>;
      if (target['disabled'] === true || target['effectiveDisabled'] === true || record.element.closest('[inert]')) return;
      if ((name === 'reset' || name === 'submit') && !this.showsAccepted) { event.preventDefault(); return; }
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
        if (binding.event !== name) continue;
        const pointer = own(record.node.bindings, propertyName);
        if (pointer === undefined) { keepReaderChange(record, propertyName); continue; }
        const owner = own(this.localState?.owners, pointer);
        if (owner?.nodeId !== record.node.id || owner.property !== propertyName || owner.type !== record.node.type) continue;
        if (!this.localState || target['readonly'] === true || target['readOnly'] === true) continue;
        let proposed: unknown = target[elementProperty(record.definition, binding.property)];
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
            this.clearFailedNodes(readsStateOrItem);
            this.cancelConfirmations();
          }
          this.emitState(record.node.id, next.value);
          this.requestUpdate();
        } else {
          this.report('genViewInvalidState', 'state.limit');
          this.requestUpdate();
        }
      }
      if (this.showsAccepted && record.node.action && record.definition.events?.includes(name)) void this.requestAction(record, name === 'submit', event);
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
        this.clearFailedNodes(readsStateOrItem);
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
    // The native reset gave each unbound field its element's default; the next render brings back the authored value.
    for (const record of this.nodes.values()) if (form.element.contains(record.element)) record.readerChanged?.clear();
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
    const converted = convertExportTree(root, this.failedNodes);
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
    if (this.invalid || !this.accepted || this.acceptedPreview || !this.acceptedCatalog) return;
    const selected = pointers === undefined ? undefined : new Set(pointers);
    this.resetOwned(this.accepted.root.id, pointer => !selected || selected.has(pointer));
  }

  /**
   * Reset generated native forms through their native reset, then every bound control outside a
   * form, to their accepted defaults, and publish state proposals (one per form, then one for the
   * remaining controls). Use `resetState()` to reset chosen state paths only.
   */
  reset(): void {
    if (this.invalid || !this.accepted || this.acceptedPreview || !this.acceptedCatalog) return;
    const catalog = this.acceptedCatalog;
    const inForm = new Set<string>();
    const visit = (node: LyraGenNode, form: boolean): void => {
      const isForm = form || own(catalog.components, node.type)?.tag === 'form';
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
