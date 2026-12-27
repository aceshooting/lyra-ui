import { html, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { AnnouncementSinkController } from '@aceshooting/lyra-ui/utilities/announcer.js';
import {
  restoreSnapshot as validateSnapshot,
  type LyraGenSnapshot,
  type LyraGenSurfaceState,
  type LyraGenViewChanges,
} from './runtime.js';
import { resolveHostDataLimits } from './json-admission.js';
import { isUsableCatalog, LYRA_GEN_ISOLATED_TYPE } from './isolation.js';
import { resolveLimits } from './schema.js';
import { notifyFailureCategories, type LyraGenFailureCallback } from './diagnostics.js';
import { EXPORT_HEADING_KEYS, LYRA_GEN_STRINGS } from './localization.js';
import type { DataExportHeadings } from './data-export-types.js';
import { loadCatalogComponent, markCatalogComponentWarmed } from './preload.js';
import { styles } from './gen-view.styles.js';
import type { LyraGenFunctionRegistry } from './functions.js';
import type { LyraGenPartialView } from './partial-view.js';
import { LiveValues } from './live-values.js';
import { changedQueries, QueryRuns, type LyraGenQueryProvider, type LyraGenQueryRequest } from './query-runs.js';
import { placeChildren, type RenderedNode } from './rendered-node.js';
import {
  admitViewTransition,
  repeatsCommitted,
  parseResetPointers,
  resetFormState,
  resetOwnedState,
  syncAdoptedViewStyles,
  type CommittedBaseline,
  type GenViewAdmissionHost,
  type GenViewResetHost,
  type SnapshotRestoreEntry,
} from './gen-view-admission.js';
import {
  captureSurfaceFocus,
  installNodeEvents,
  restoreOrRescueFocus,
  SurfaceEventContainment,
  type GenViewInteractionHost,
} from './gen-view-interaction.js';
import {
  conflictsWithRevision,
  admissibleExportIds,
  convertExportTree,
  hasEntries,
  ISOLATED_DEFINITION,
  LYRA_GEN_EDIT_STRINGS,
  nodePathIn,
  normalizeRecovery,
  ownData,
  readsItem,
  readsLiveOrItem,
  RENDER_SLICE_MS,
  RENDER_SLICE_STEPS,
  requestFrame,
  RevisionSettlement,
  staticDefinitionsIn,
  viewIdentity,
  type LoadState,
  type LyraGenEditStringKey,
  type PreparedNode,
  type RenderInputs,
  type RenderPlan,
  type SourceChanges,
  type ViewIdentity,
} from './gen-view-helpers.js';
import { own } from './json-bytes.js';
import {
  announceLiveNodes,
  applyPreparedNode,
  computeSourceChanges,
  evaluateReadiness,
  inputsMatchAllButLive,
  nextRenderFrame,
  prepareNode,
  prepareTree,
  type GenViewPrepareContext,
  type GenViewReadinessHost,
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
  'lr-gen-warning': CustomEvent<LyraGenWarningDetail>;
}
/** `lr-gen-error` detail: why a view or state was rejected, a load failed or an action was refused. */
export interface LyraGenErrorDetail {
  readonly diagnostics: readonly LyraGenDiagnostic[];
}
/**
 * `lr-gen-warning` detail, for a view that renders. `isolated` lists the node ids
 * `recovery="isolate"` replaced. A `live.refused` diagnostic names a live or query value its property
 * could not take, so the node shows its own `props` instead, or a repeat that shows no items because
 * its value is not a readable list. A `limit.components` diagnostic names a repeat whose last items
 * are left out.
 */
export interface LyraGenWarningDetail {
  readonly diagnostics: readonly LyraGenDiagnostic[];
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
 * @event {CustomEvent<LyraGenErrorDetail>} lr-gen-error - A view or state was rejected, a load failed or an action was refused.
 * @event {CustomEvent<LyraGenWarningDetail>} lr-gen-warning - The view renders, with something left out: the `isolated` node ids were contained by `recovery="isolate"`, a property or repeat could not take its live value (`live.refused`), or a repeat was shortened (`limit.components`).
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
    this._recovery = normalizeRecovery(value);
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
  /** Trusted catalog; only its declared tags, properties, and loaders are used. Required before a document can be admitted. */
  @property({ attribute: false }) catalog?: LyraGenCatalog;
  /** Initial values, or authoritative values in controlled mode. Reassignment replaces local state. */
  @property({ attribute: false }) bindingState: JsonValue = {};
  /**
   * Host-published live data that nodes display through their `liveReads` member. Reassigning it
   * re-renders the affected properties without a new revision, a state change or revalidation, and
   * a `ready` view stays `ready` meanwhile.
   * Each value a node reads is copied and frozen once per assignment and bounded by the hard limits,
   * not by `limits`. A missing or `null` value leaves the node's own `props` value. So does one the
   * property cannot take (against its schema, above the hard limits, an accessor or a cycle), which
   * `lr-gen-warning` reports once as `live.refused`. A `repeat` shows no items for a value it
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
    return this.unadmitted ? 'loading' : this.readinessStatus;
  }

  /**
   * Resolves with how a committed document revision ended; never rejects. Without `revision` it waits
   * for the current document's revision (or the next one when there is no document yet); a revision
   * that already ended resolves at once, and a lower one that never rendered resolves `superseded`.
   */
  whenSettled(revision?: number): Promise<LyraGenSettled> {
    // While detached, only a document assigned since then still waits for its admission.
    const unadmitted = this.isConnected ? this.unadmitted : this.document !== this.detachedDocument;
    const document = viewIdentity(this.document);
    if (!this.previewing) return this.settlement.whenSettled(document, unadmitted, revision);
    // Under a preview the document only counts while it is being admitted, or for a call that names how it ended.
    const { running } = this.settlement;
    const outcome = !running && document && document.revision === revision ? this.settlement.outcomeOf(document) : undefined;
    return document && outcome ? Promise.resolve({ ...document, outcome }) : this.settlement.whenSettled(running, unadmitted, revision);
  }

  /** Whether the shown document or another input of its admission changed since the last update read them. */
  private get unadmitted(): boolean { return this.viewSource !== this.processedDocument || this.unadmittedInputs; }
  private get unadmittedInputs(): boolean {
    return (
      this.catalog !== this.processedCatalog ||
      this.limits !== this.processedLimits ||
      this.recovery !== this.processedRecovery ||
      this.legacy !== this.processedLegacy ||
      this.bindingState !== this.processedBindingState ||
      this.controlled !== this.processedControlled
    );
  }

  private readonly settlement = new RevisionSettlement();
  /** The document of the last disconnection, which that disconnection settled. */
  private detachedDocument?: LyraGenView;
  private readonly containment = new SurfaceEventContainment();
  /** Rendered elements a `visible` condition currently hides. */
  private readonly conditionHidden = new WeakSet<HTMLElement>();
  /** Rendered elements whose `aria-busy="true"` was applied by this view for a partial preview. */
  private readonly partialBusy = new WeakSet<HTMLElement>();
  private settle(outcome: LyraGenSettledOutcome): void {
    this.announceSettled(this.settlement.settle(outcome));
  }
  private announceSettled(details: readonly LyraGenSettled[]): void {
    for (const detail of details) this.emit('lr-gen-settled', detail);
  }

  private get previewing(): boolean {
    const preview = viewIdentity(ownData(this.partial, 'view'));
    if (!preview) return false;
    const document = viewIdentity(this.document);
    return !(document && document.surfaceId === preview.surfaceId && document.revision >= preview.revision);
  }
  private get viewSource(): LyraGenView | undefined { return this.previewing ? ownData(this.partial, 'view') as LyraGenView : this.document; }
  private previewNodes: ReadonlySet<string> = new Set();
  private acceptedPreview = false;
  private committedBase?: CommittedBaseline;
  private get committed(): { readonly view: LyraGenView; readonly state?: LyraGenSurfaceState } | undefined {
    if (this.acceptedPreview) return this.committedBase;
    return this.accepted && this.localState ? { view: this.accepted, state: this.localState } : undefined;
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

  private snapshotRestore?: SnapshotRestoreEntry;
  private processedLimits?: Partial<LyraGenLimits>;
  private processedRecovery: LyraGenRecoveryMode = 'strict';
  private processedLegacy = false;
  private processedControlled = false;
  private readonly pendingChanges = new Set<PropertyKey>();
  /** Whether a listener changed the inputs while the last update admitted them, so nothing of it renders. */
  private admissionDropped = false;
  private limitsCache?: { readonly input?: Partial<LyraGenLimits>; readonly value: Readonly<Required<LyraGenLimits>> };
  private get resolvedLimits(): Readonly<Required<LyraGenLimits>> {
    const cache = this.limitsCache;
    if (cache && cache.input === this.limits) return cache.value;
    const value = Object.freeze(resolveLimits(this.limits));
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
  private itemValues = new Map<string, JsonValue>();
  private readinessErrorGeneration?: number;
  private accepted?: LyraGenView;
  private acceptedSource?: LyraGenView;
  private acceptedCatalog?: LyraGenCatalog;
  private localState?: LyraGenSurfaceState;
  private invalid = false;
  private nodes = new Map<string, RenderedNode>();
  private exportRoot?: PreparedNode;
  private renderTask?: AbortController;
  private renderCurrent?: () => boolean;
  private readonly live = new LiveValues(() => this.acceptedPreview);
  private renderFailed?: () => boolean;
  private renderFollowUp = false;
  private committedInputs?: RenderInputs;
  private renderComplete: Promise<void> = Promise.resolve();
  private committedSource?: LyraGenView;
  private readonly loads = new Map<LyraGenComponent, LoadState>();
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
  private editModuleLoader: () => Promise<{ readonly PanelEditController: typeof PanelEditController }> = () => import('./gen-view-edit.js');
  private lastRenderedDirection?: 'ltr' | 'rtl';
  private formResets?: { readonly nodeId: string; readonly event: Event }[];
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
    this.adoptedViewStyles = syncAdoptedViewStyles(this.shadowRoot, this.viewStyles, this.adoptedViewStyles);
    this.setReadiness(this.viewSource ? 'loading' : 'empty');
    const document = this.previewing ? undefined : viewIdentity(this.document);
    if (document && !this.settlement.running && !this.invalid && this.settlement.outcomeOf(document) !== 'ready') this.settlement.begin(document, true);
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.adoptedViewStyles = syncAdoptedViewStyles(this.shadowRoot, [], this.adoptedViewStyles);
    super.disconnectedCallback();
    this.generation++;
    this.stopRender();
    this.stopReadiness();
    this.setReadiness(this.viewSource ? 'interrupted' : 'empty');
    // A document still waiting for its first update ends here too, after the one it replaces.
    const document = this.previewing ? undefined : viewIdentity(this.document);
    const ended = [...this.settlement.assign(viewIdentity(this.document), document)];
    const { running } = this.settlement;
    const recorded = document && this.settlement.outcomeOf(document);
    // A copy of a ready document adds nothing to its outcome, and one that was taken back even less.
    const kept = recorded !== undefined
      && (!this.unadmitted || (recorded === 'ready' && !this.unadmittedInputs && repeatsCommitted(this.admissionHost())));
    if (document && (this.unadmitted || (kept && !running))) this.settlement.begin(document, !kept);
    ended.push(...this.settlement.settle(kept && !running ? recorded : 'interrupted'));
    this.detachedDocument = this.document;
    this.cancelConfirmations();
    this.queries.stop();
    this.liveNodeTexts.clear();
    this.liveSurfaceId = undefined;
    this.editController?.clear();
    for (const [definition, state] of this.loads) if (state.status !== 'ready') this.loads.delete(definition);
    this.cancelFrame?.();
    this.cancelFrame = undefined;
    this.finishFrame?.();
    this.finishFrame = undefined;
    this.announceSettled(ended);
  }

  private stopRender(): void {
    this.renderTask?.abort();
    this.renderTask = undefined;
    this.renderCurrent = undefined;
  }

  private stopReadiness(): void {
    this.readinessTask?.abort();
    this.readinessTask = undefined;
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
      if (changed.has('document') || changed.has('partial')) {
        const document = viewIdentity(this.document);
        this.settlement.assign(document, this.previewing ? undefined : document);
      }
      this.stopRender();
      this.stopReadiness();
      this.setReadiness(this.viewSource ? 'interrupted' : 'empty');
      return;
    }
    const effective = this.consumePendingChanges(changed);
    const editOnly = effective.size > 0 && [...effective.keys()].every(key => key === 'editable');
    if (editOnly && this.readinessStatus === 'ready' && this.showsAccepted) return;
    const liveOnly = effective.size > 0 && [...effective.keys()].every(key => key === 'liveData');
    const coalesce = liveOnly && this.renderCurrent?.() === true;
    if (coalesce) this.renderFollowUp = true;
    else this.stopRender();
    if (!liveOnly || !this.showsAllButLive()) this.stopReadiness();
    this.processedDocument = this.viewSource;
    this.processedCatalog = this.catalog;
    this.processedBindingState = this.bindingState;
    this.processedLimits = this.limits;
    this.processedRecovery = this.recovery;
    this.processedLegacy = this.legacy;
    this.processedControlled = this.controlled;
    if (!liveOnly || this.readinessStatus !== 'ready' || !this.showsAllButLive()) {
      this.setReadiness(this.viewSource ? 'loading' : 'empty');
    }
    this.admissionDropped = !admitViewTransition(this.admissionHost(), effective);
    if (this.admissionDropped) {
      // The next update admits the inputs of now, together with what this one had to do.
      for (const key of effective.keys()) this.pendingChanges.add(key);
      return;
    }
    if (effective.has('liveData')) {
      this.live.forgetCopies();
      this.clearFailedNodes(readsLiveOrItem);
    }
    if (effective.has('functions')) this.clearFailedNodes(node => hasEntries(node.computes));
    if (effective.has('queryProvider')) this.clearFailedNodes(node => node.dataQuery !== undefined || readsItem(node));
    if (effective.has('enabledActions') || effective.has('confirmAction')) this.cancelConfirmations();
    this.syncQueries(effective.has('queryProvider') || effective.has('catalog'));
    if (this.accepted && !this.invalid && this.renderFailed?.()) this.setReadiness('error');
  }

  private admissionHost(): GenViewAdmissionHost {
    const self = this;
    return {
      get document() { return self.document; },
      get partial() { return self.partial; },
      get previewing() { return self.previewing; },
      get viewSource() { return self.viewSource; },
      get catalog() { return self.catalog; },
      get bindingState() { return self.bindingState; },
      get controlled() { return self.controlled; },
      get recovery() { return self.recovery; },
      get legacy() { return self.legacy; },
      get resolvedLimits() { return self.resolvedLimits; },
      get settlement() { return self.settlement; },
      get committed() { return self.committed; },
      get loads() { return self.loads; },
      get nodes() { return self.nodes; },
      get failedNodes() { return self.failedNodes; },
      get generation() { return self.generation; },
      set generation(value) { self.generation = value; },
      get invalid() { return self.invalid; },
      set invalid(value) { self.invalid = value; },
      get accepted() { return self.accepted; },
      set accepted(value) { self.accepted = value; },
      get acceptedSource() { return self.acceptedSource; },
      set acceptedSource(value) { self.acceptedSource = value; },
      get acceptedCatalog() { return self.acceptedCatalog; },
      set acceptedCatalog(value) { self.acceptedCatalog = value; },
      get acceptedPreview() { return self.acceptedPreview; },
      set acceptedPreview(value) { self.acceptedPreview = value; },
      get committedBase() { return self.committedBase; },
      set committedBase(value) { self.committedBase = value; },
      get localState() { return self.localState; },
      set localState(value) { self.localState = value; },
      get snapshotRestore() { return self.snapshotRestore; },
      set snapshotRestore(value) { self.snapshotRestore = value; },
      setPreviewNodes: nodes => { self.previewNodes = nodes; },
      clearReportedCut: () => { self.reportedCut = undefined; },
      clearFailedNodes: predicate => self.clearFailedNodes(predicate),
      cancelConfirmations: () => self.cancelConfirmations(),
      forgetLiveRefusals: () => self.live.forgetRefusals(),
      retryFailedQueries: () => self.queries.retryFailed(),
      definitionOf: node => self.definitionOf(node),
      announceSettled: details => self.announceSettled(details),
      emitWarning: (diagnostics, isolated) => self.emitWarning(diagnostics, isolated),
      rejectView: diagnostics => self.rejectView(diagnostics),
      stillAdmitting: () => self.isConnected && !self.unadmitted,
    };
  }

  private get stateValues(): JsonValue {
    return this.localState!.values;
  }

  private syncQueries(reset: boolean): void {
    if (reset) this.queries.stop();
    if (this.acceptedPreview && !this.invalid) {
      this.queries.keepSurface(this.accepted?.surfaceId);
      return;
    }
    const catalog = this.acceptedCatalog;
    if (!catalog || this.invalid || !this.isConnected) {
      this.queries.stop();
      return;
    }
    this.queries.sync(this.accepted, this.stateValues, catalog, this.resolvedLimits, this.queryProvider);
  }

  protected override render() {
    // Subscribe to inherited lang and dir changes so formatting and RTL edit controls stay reactive.
    void this.effectiveLocale;
    void this.effectiveDirection;
    return html`<div part="surface"></div>`;
  }

  private renderEmptyOrErrorSurface(surface: HTMLElement): void {
    const message = this.ownerDocument.createElement('p');
    message.setAttribute('part', this.invalid ? 'error' : 'empty');
    message.textContent = this.message(this.invalid ? 'genViewInvalid' : 'genViewEmpty');
    this.stopRender();
    this.editController?.clear();
    this.liveNodeTexts.clear();
    this.liveSurfaceId = undefined;
    surface.replaceChildren(message);
    this.nodes.clear();
    this.exportRoot = undefined;
    this.itemValues = new Map();
    this.committedInputs = undefined;
    this.setReadiness(this.invalid ? 'error' : 'empty');
  }

  /** Lit drops what a listener assigns while `willUpdate()` reports a refused or replaced view, so ask for it again. */
  private async requestMissedInputs(): Promise<void> {
    await Promise.resolve();
    if (!this.isConnected || !this.unadmitted) return;
    if (this.viewSource !== this.processedDocument) this.requestUpdate(this.previewing ? 'partial' : 'document', this.processedDocument);
    this.requestUpdate('catalog', this.processedCatalog);
    this.requestUpdate('bindingState', this.processedBindingState);
    this.requestUpdate('limits', this.processedLimits);
    this.requestUpdate('recovery', this.processedRecovery);
    this.requestUpdate('legacy', this.processedLegacy);
    this.requestUpdate('controlled', this.processedControlled);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.isConnected && this.unadmitted) void this.requestMissedInputs();
    const direction = this.effectiveDirection;
    const directionChanged = this.lastRenderedDirection !== undefined && this.lastRenderedDirection !== direction;
    this.lastRenderedDirection = direction;
    if (changed.has('strings')) {
      for (const record of this.nodes.values()) this.forwardStrings(record);
    }
    if ((changed.has('strings') || directionChanged) && this.editable && this.isConnected) {
      this.syncEditControls();
    }
    if (this.isConnected && changed.has('viewStyles')) {
      this.adoptedViewStyles = syncAdoptedViewStyles(this.shadowRoot, this.viewStyles, this.adoptedViewStyles);
    }
    const surface = this.renderRoot.querySelector<HTMLElement>('[part="surface"]');
    if (!surface || !this.isConnected || this.admissionDropped) return;
    this.containment.attach(surface);
    if (this.invalid || !this.accepted) {
      this.renderEmptyOrErrorSurface(surface);
    } else {
      surface.inert = this.acceptedPreview;
      const editOnly = changed.size > 0 && [...changed.keys()].every(key => key === 'editable');
      if (editOnly && this.showsAccepted) {
        if (!this.editable) this.editController?.clear();
        else if (this.editController) this.syncEditControls();
        else {
          const generation = this.generation;
          this.renderComplete = this.ensureEditController().then(
            () => { if (this.isConnected && this.editable && !this.invalid && this.generation === generation) this.syncEditControls(); },
            () => { if (this.isConnected && this.editable && !this.invalid && this.generation === generation) this.report('genViewLoadFailed', 'component.load'); },
          );
        }
      } else if (!this.renderTask && !this.renderFailed?.()) {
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
      partialBusy: this.partialBusy,
      previewNodes: this.previewNodes,
      stateValues: this.stateValues,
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
      installEvents: record => installNodeEvents(this.interactionHost(), record),
      fallbackPart: (node, loading) => this.fallbackPart(node, loading),
      message: key => this.message(key),
      failNode: (node, key, diagnose, boundary) => this.failNode(node, key, diagnose, boundary),
      forwardStrings: record => this.forwardStrings(record),
    };
  }

  private editContext(fallbackActive?: Element | null): GenViewEditContext {
    return {
      ownerDocument: this.ownerDocument,
      editable: this.editable && !this.acceptedPreview && !this.invalid,
      rtl: this.effectiveDirection === 'rtl',
      view: this.acceptedView,
      catalog: this.acceptedCatalog,
      nodes: this.nodes,
      localize: (key: LyraGenEditStringKey, values?: Record<string, string | number>) => this.localize(key, undefined, values),
      activeElement: () => this.shadowRoot?.activeElement ?? fallbackActive ?? null,
      canEmit: () => this.editable && this.showsAccepted && !this.acceptedPreview && !this.invalid && this.isConnected,
      emitPatch: request => { this.emit('lr-gen-patch-request', request); },
    };
  }

  private ensureEditController(): Promise<PanelEditController> {
    if (this.editController) return Promise.resolve(this.editController);
    if (this.editLoad) return this.editLoad;
    const pending = this.editModuleLoader().then(({ PanelEditController }) => {
      this.editController ??= new PanelEditController();
      return this.editController;
    }).catch((error: unknown) => {
      if (this.editLoad === pending) this.editLoad = undefined;
      throw error;
    });
    this.editLoad = pending;
    return pending;
  }

  private syncEditControls(fallbackActive?: Element | null): void {
    if (!this.editable || this.acceptedPreview || this.invalid) {
      this.editController?.clear();
      return;
    }
    this.editController?.sync(this.editContext(fallbackActive));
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
                try {
                  await this.ensureEditController();
                } catch {
                  if (!current()) return;
                  this.report('genViewLoadFailed', 'component.load');
                }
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
              this.checkReadiness();
              if (this.renderFollowUp) {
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
          await nextRenderFrame(this.ownerDocument, task.signal);
        } catch {
          if (!current()) return;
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
      catalog: this.acceptedCatalog!,
      locale: this.effectiveLocale,
      limits: this.limits,
      functions: this.functions,
      state: this.localState,
      live: this.liveData,
      queries: this.queries.read(),
    };
  }

  private showsAllButLive(): boolean {
    if (!this.accepted || !this.acceptedCatalog) return false;
    return inputsMatchAllButLive(this.committedInputs, this.renderInputs());
  }

  private sourceChanges(inputs: RenderInputs): SourceChanges | undefined {
    return computeSourceChanges(this.committedInputs, inputs, this.readinessErrorGeneration, this.nodes);
  }

  private commitRender(surface: HTMLElement, plan: RenderPlan): void {
    const capturedFocus = captureSurfaceFocus(this.shadowRoot, surface);
    const prepareCtx = this.prepareContext();
    for (const prepared of plan.commits) {
      applyPreparedNode(prepareCtx, prepared);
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
    this.syncEditControls(capturedFocus.focused);
    if (!this.acceptedPreview && this.accepted && this.isConnected) {
      const sameSurface = this.liveSurfaceId === this.accepted.surfaceId;
      announceLiveNodes(plan.root, this.liveNodeTexts, sameSurface, (text, politeness) => {
        this.announcements.announce(text, politeness);
      });
      this.liveSurfaceId = this.accepted.surfaceId;
    }
    restoreOrRescueFocus(capturedFocus, this.shadowRoot, surface);
  }

  private setReadiness(status: LyraGenViewStatus): void {
    const connectedStatus = !this.isConnected && this.viewSource ? 'interrupted' : status;
    this.readinessStatus = connectedStatus;
    this.setAttribute('aria-busy', connectedStatus === 'loading' ? 'true' : 'false');
  }

  /** Whether a component definition is actively rendered or part of the non-repeat static tree. */
  private isDefinitionActive(definition: LyraGenComponent): boolean {
    for (const record of this.nodes.values()) if (record.definition === definition) return true;
    return this.accepted !== undefined && staticDefinitionsIn(this.accepted.root, node => this.definitionOf(node)).has(definition);
  }

  private readinessHost(): GenViewReadinessHost {
    const self = this;
    return {
      get accepted() { return self.accepted; },
      get invalid() { return self.invalid; },
      get isConnected() { return self.isConnected; },
      get generation() { return self.generation; },
      get viewSource() { return self.viewSource; },
      get catalog() { return self.catalog; },
      get bindingState() { return self.bindingState; },
      get limits() { return self.limits; },
      get recovery() { return self.recovery; },
      get acceptedPreview() { return self.acceptedPreview; },
      get nodes() { return self.nodes; },
      get loads() { return self.loads; },
      get failedNodes() { return self.failedNodes; },
      get settlement() { return self.settlement; },
      get readinessTask() { return self.readinessTask; },
      set readinessTask(value) { self.readinessTask = value; },
      get readinessErrorGeneration() { return self.readinessErrorGeneration; },
      set readinessErrorGeneration(value) { self.readinessErrorGeneration = value; },
      get emittedReady() { return self.emittedReady; },
      set emittedReady(value) { self.emittedReady = value; },
      get readyView() { return self.readyView; },
      set readyView(value) { self.readyView = value; },
      definitionOf: node => self.definitionOf(node),
      stopReadiness: () => self.stopReadiness(),
      setReadiness: status => self.setReadiness(status),
      settle: outcome => self.settle(outcome),
      emitReady: detail => { self.emit('lr-gen-ready', detail); },
      announceSettled: details => self.announceSettled(details),
      report: (key, code) => self.report(key, code),
      requestUpdate: () => self.requestUpdate(),
    };
  }

  private checkReadiness(): void {
    evaluateReadiness(this.readinessHost());
  }

  private message(key: keyof typeof LYRA_GEN_STRINGS): string {
    return this.localize(key);
  }

  private emitError(diagnostics: readonly LyraGenDiagnostic[]): void {
    notifyFailureCategories(diagnostics, this.failureCategories);
    this.emit('lr-gen-error', { diagnostics });
  }

  private emitWarning(diagnostics: readonly LyraGenDiagnostic[], isolated: readonly string[] = []): void {
    notifyFailureCategories(diagnostics, this.failureCategories);
    this.emit('lr-gen-warning', { diagnostics, isolated: Object.freeze([...isolated]) });
  }

  private reportRefusedValues(root: LyraGenNode): void {
    const refused = this.live.report(root, () => this.message('genViewInvalidState'), this.resolvedLimits.maxDiagnostics);
    if (refused.length) this.emitWarning(refused);
  }

  private reportCutRepeat(view: LyraGenView, node: LyraGenNode): void {
    if (this.reportedCut?.surfaceId === view.surfaceId && this.reportedCut.revision === view.revision) return;
    this.reportedCut = { surfaceId: view.surfaceId, revision: view.revision };
    this.emitWarning([{
      code: 'limit.components',
      path: `${nodePathIn(this.accepted?.root, node.id)}/repeat`,
      message: 'The view exceeds the component count limit.',
      severity: 'warning',
      hint: 'The remaining items are not shown. Repeat a smaller template, or raise limits.maxComponents.',
    }]);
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
      const loader = definition.load;
      void loadCatalogComponent(loader).then(() => {
        if (!this.isConnected || this.catalog !== catalog || this.loads.get(definition) !== state) return;
        if (definition.tag.includes('-') && !this.ownerDocument.defaultView?.customElements.get(definition.tag)) throw new Error('Missing component registration.');
        markCatalogComponentWarmed(loader);
        state.status = 'ready';
        if (!this.invalid && this.viewSource === this.acceptedSource) this.requestUpdate();
      }).catch(() => {
        if (!this.isConnected || this.catalog !== catalog || this.loads.get(definition) !== state) return;
        state.status = 'error';
        if (this.invalid || this.viewSource !== this.acceptedSource) return;
        // An unexpanded repeat template does not fail a view until an item actually instantiates it.
        if (!this.isDefinitionActive(definition)) return;
        state.reported = true;
        this.setReadiness('error');
        this.report('genViewLoadFailed', 'component.load');
        this.requestUpdate();
      });
    }
    return state;
  }

  private definitionOf(node: LyraGenNode): LyraGenComponent {
    return node.type === LYRA_GEN_ISOLATED_TYPE ? ISOLATED_DEFINITION : own(this.acceptedCatalog?.components, node.type)!;
  }

  private detachedFailurePlaceholder(node: LyraGenNode, generation: number): PreparedNode {
    const record: RenderedNode = {
      node,
      definition: ISOLATED_DEFINITION,
      element: this.ownerDocument.createElement('p'),
      ready: false,
      defaults: new Map(),
      assigned: new Set(),
    };
    return { record, next: record, loading: { status: 'error', generation }, fresh: true, children: [], canAssemble: false };
  }

  private failNode(
    node: LyraGenNode,
    key: keyof typeof LYRA_GEN_STRINGS,
    diagnose: (nodePath: string) => readonly LyraGenDiagnostic[],
    boundary = false,
  ): PreparedNode {
    const generation = this.generation;
    const diagnostics = diagnose(nodePathIn(this.accepted?.root, node.id));
    if (boundary || diagnostics.some(diagnostic => diagnostic.code.startsWith('content.'))) {
      this.queries.stop();
      this.rejectView(diagnostics);
      const surface = this.renderRoot.querySelector<HTMLElement>('[part="surface"]');
      if (surface && this.isConnected) this.renderEmptyOrErrorSurface(surface);
      return this.detachedFailurePlaceholder(node, generation);
    }
    this.failedNodes.set(node.id, node);
    if (this.containsFailure(node)) {
      this.emitWarning(diagnostics.map(diagnostic => ({ ...diagnostic, severity: 'warning' as const })), [node.id]);
    } else {
      this.setReadiness('error');
      this.emitError(diagnostics);
    }
    // Re-check host liveness after synchronous event dispatch so disconnected hosts never re-trigger loads.
    if (!this.isConnected || this.invalid || this.generation !== generation) {
      return this.detachedFailurePlaceholder(node, generation);
    }
    if (this.mounted) this.announcements.announcePolite(this.message(key));
    return prepareNode(this.prepareContext(), node);
  }

  /** Whether the rest of the view still shows when `node` fails; a failed root leaves nothing to show. */
  private containsFailure(node: LyraGenNode): boolean {
    return this.recovery === 'isolate' && node.id !== this.accepted?.root.id;
  }

  private fallbackPart(node: LyraGenNode, loading: LoadState): string {
    if (this.failedNodes.has(node.id)) return this.containsFailure(node) ? 'isolated' : 'error';
    return loading.status === 'error' ? 'error' : 'loading';
  }

  private forwardStrings(record: RenderedNode): void {
    if (!record.ready || record.assigned.has('strings') || !record.element.localName.includes('-')) return;
    const target = record.element as unknown as { strings?: unknown };
    if (!('strings' in target)) return;
    target.strings = this.strings;
  }

  private get showsAccepted(): boolean {
    return this.committedSource === this.viewSource && this.committedInputs?.accepted === this.accepted;
  }

  private interactionHost(): GenViewInteractionHost {
    const self = this;
    return {
      get isConnected() { return self.isConnected; },
      get invalid() { return self.invalid; },
      get generation() { return self.generation; },
      get showsAccepted() { return self.showsAccepted; },
      get acceptedPreview() { return self.acceptedPreview; },
      get accepted() { return self.accepted; },
      get acceptedSource() { return self.acceptedSource; },
      get acceptedCatalog() { return self.acceptedCatalog; },
      get committedSource() { return self.committedSource; },
      get viewSource() { return self.viewSource; },
      get document() { return self.document; },
      get catalog() { return self.catalog; },
      get bindingState() { return self.bindingState; },
      get processedBindingState() { return self.processedBindingState; },
      get limits() { return self.limits; },
      get processedLimits() { return self.processedLimits; },
      get resolvedLimits() { return self.resolvedLimits; },
      get controlled() { return self.controlled; },
      get enabledActions() { return self.enabledActions; },
      get confirmAction() { return self.confirmAction; },
      get localState() { return self.localState; },
      get nodes() { return self.nodes; },
      get confirmations() { return self.confirmations; },
      get formResets() { return self.formResets; },
      containEvent: type => self.containment.contain(type),
      setLocalState: state => { self.localState = state; },
      clearFailedNodes: predicate => self.clearFailedNodes(predicate),
      cancelConfirmations: () => self.cancelConfirmations(),
      emitState: (nodeId, state) => self.emitState(nodeId, state),
      emitAction: action => { self.emit('lr-gen-action', action); },
      emitError: diagnostics => self.emitError(diagnostics),
      report: (key, code) => self.report(key, code),
      resetForm: nodeId => { resetFormState(self.resetHost(), nodeId); },
      requestUpdate: () => self.requestUpdate(),
    };
  }

  private resetHost(): GenViewResetHost {
    const self = this;
    return {
      get accepted() { return self.accepted; },
      get isConnected() { return self.isConnected; },
      get controlled() { return self.controlled; },
      get localState() { return self.localState; },
      get bindingState() { return self.bindingState; },
      get resolvedLimits() { return self.resolvedLimits; },
      get nodes() { return self.nodes; },
      setLocalState: state => { self.localState = state; },
      clearFailedNodes: predicate => self.clearFailedNodes(predicate),
      cancelConfirmations: () => self.cancelConfirmations(),
      emitState: (nodeId, state) => self.emitState(nodeId, state),
      requestUpdate: () => self.requestUpdate(),
      reportInvalidState: () => self.report('genViewInvalidState', 'state.invalid'),
    };
  }

  private emitState(nodeId: string, state: LyraGenSurfaceState): void {
    this.emit('lr-gen-state-change', { surfaceId: state.surfaceId, revision: state.revision, nodeId, values: state.values, dirty: state.dirty });
  }

  private cancelConfirmations(): void {
    for (const controller of this.confirmations.values()) controller.abort();
    this.confirmations.clear();
  }

  /** Restore a validated view and its dirty binding ownership silently; no action is replayed. */
  restoreSnapshot(input: unknown): LyraGenResult<LyraGenSnapshot> {
    if (!isUsableCatalog(this.catalog)) {
      return { ok: false, diagnostics: [{ code: 'view.catalog', path: '', message: 'Active catalog is missing or invalid.', severity: 'error' }] };
    }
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
   * reader sees. The copies of a repeat template get ids of their own (`row:sa`), so the result is
   * a valid view. `undefined` while nothing valid has been committed.
   */
  exportDisplayedView(): LyraGenView | undefined {
    const accepted = this.accepted;
    const root = this.exportRoot;
    if (!accepted || !root || this.invalid || this.acceptedPreview) return undefined;
    const converted = convertExportTree(root, this.failedNodes);
    return converted ? { ...accepted, root: admissibleExportIds(converted) } : undefined;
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
    const selected = parseResetPointers(pointers);
    if (selected === 'invalid') return;
    resetOwnedState(this.resetHost(), this.accepted.root.id, pointer => !selected || selected.has(pointer));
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
    const bindings = this.bindingState;
    const resets: { readonly nodeId: string; readonly event: Event }[] = [];
    this.formResets = resets;
    try {
      for (const record of this.nodes.values()) if (record.ready && record.definition.tag === 'form') (record.element as HTMLFormElement).reset();
    } finally { this.formResets = undefined; }
    let base = this.localState;
    const host = this.resetHost();
    for (const { nodeId, event } of resets) if (!event.defaultPrevented) base = resetFormState(host, nodeId, base, bindings) ?? base;
    resetOwnedState(host, this.accepted.root.id, (_pointer, ownerId) => !inForm.has(ownerId), false, base, bindings);
  }
}

declare global {
  interface HTMLElementTagNameMap { 'lr-gen-view': LyraGenViewElement }
}
