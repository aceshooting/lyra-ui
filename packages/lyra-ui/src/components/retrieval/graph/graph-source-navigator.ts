import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import type { ComposedFocusRepairSnapshot } from '../../../internal/focus-navigation.js';
import type { AnnouncementSinkController } from '../../../internal/announcer.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import {
  GraphSourceCompositionController,
  type GraphSourceBridgeState,
  type GraphSourceCompositionProfile,
  type GraphSourceOptions,
} from '../../../internal/graph-source-composition.js';
import { graphChunks } from './graph-chunks.js';
import type { GraphHost, GraphMessages, GraphSource } from './graph-host.js';
import { isSourceRecordKey, normalizeGraphModel, type LyraGraphCommunity, type LyraGraphEdge, type LyraGraphNode, type NormalizedGraphModel } from './graph-model.js';
import type { GraphSourceController } from './graph-source-controller.js';
import type { GraphSourceRecord } from './graph-source-rows.js';
import type { GraphSourceRuntime } from './graph-source-runtime.js';

export type { GraphSourceOptions };

const EMPTY_MODEL: NormalizedGraphModel = Object.freeze({
  nodes: Object.freeze([]),
  links: Object.freeze([]),
  nodeTypes: Object.freeze([]),
  communities: Object.freeze([]),
});

const PENDING_SOURCE_SCENE = Object.freeze({
  state: Object.freeze({ pending: true, scene: undefined, error: undefined }),
}) as unknown as GraphSourceController;

/** Lightweight eager facade for local graph-model caching and lazy loading of the provider-mode
 *  `GraphSourceRuntime` only when `graphSource` is assigned. */
export class GraphSourceNavigator implements GraphSourceBridgeState {
  constructor(
    private readonly host: GraphHost,
    private readonly messages: GraphMessages,
    private readonly options: GraphSourceOptions,
  ) {}

  sourceEpoch = 0;
  sourceNavigation = 0;
  sourceInputs?: readonly unknown[];
  sourceRestoreFocus: ComposedFocusRepairSnapshot | null = null;

  #runtime?: GraphSourceRuntime;
  #runtimeLoad?: Promise<GraphSourceRuntime | undefined>;
  #runtimeFailed = false;
  #failureAnnounced = false;
  #preBound?: readonly [GraphSource, number];
  #compositionDirty = false;
  #composed = false;
  #normalizedGraphModel?: NormalizedGraphModel;
  #normalizedGraphSources?: readonly [
    readonly LyraGraphNode[],
    readonly LyraGraphEdge[],
    readonly LyraNodeTypeStyle[],
    readonly LyraGraphCommunity[],
  ];

  readonly sourceScene: GraphSourceController = new Proxy({} as GraphSourceController, {
    get: (_target, prop) => {
      const live = this.#runtime?.sourceScene;
      if (!live) return Reflect.get(PENDING_SOURCE_SCENE, prop, PENDING_SOURCE_SCENE);
      const value = Reflect.get(live, prop, live);
      return typeof value === 'function' ? value.bind(live) : value;
    },
  });

  readonly #sourceComposition = new GraphSourceCompositionController(
    this.host,
    () => {
      if (this.#runtime) {
        this.#runtime.onCompositionChanged();
      } else {
        const profile = this.#sourceComposition.profile;
        // As in the loaded runtime, a new filter starts at the first page. The first filter of a graph
        // that has not rendered its source keeps the page assigned with it.
        if (profile) {
          if (this.#composed || this.#pageSize !== undefined) this.host.sourcePageNumber = 1;
          this.#intent++;
        }
        this.#composed = !!profile;
        this.#compositionDirty = true;
        if (this.sourceMode) void this.#ensureRuntime();
        this.host.requestUpdate('sourceState', null);
      }
    },
    async keys => {
      if (!this.sourceMode || this.#sourceComposition.profile?.empty) return undefined;
      const runtime = await this.#ensureRuntime();
      return runtime?.resolveComposition(keys);
    },
    async key => {
      if (!this.sourceMode || this.#sourceComposition.profile?.empty) return undefined;
      if (this.#runtime) return this.#runtime.focusComposition(key);
      const profile = this.#sourceComposition.profile;
      const current = this.#navigate();
      const runtime = await this.#ensureRuntime();
      return current() && this.#sourceComposition.profile === profile ? runtime?.focusComposition(key) : undefined;
    },
  );

  compositionProfile(): Readonly<GraphSourceCompositionProfile> | undefined {
    return this.#sourceComposition.profile;
  }

  bumpNavigationForBind(source: GraphSource, epoch: number): void {
    if (this.#preBound && this.#preBound[0] === source && this.#preBound[1] === epoch) {
      this.#preBound = undefined;
      return;
    }
    this.#preBound = undefined;
    this.sourceNavigation++;
  }

  #preBindCurrentSource(): void {
    const source = this.host.graphSource;
    if (!source) {
      this.#preBound = undefined;
      return;
    }
    if (!this.#preBound || this.#preBound[0] !== source || this.#preBound[1] !== this.sourceEpoch) {
      this.#preBound = [source, this.sourceEpoch];
      this.sourceNavigation++;
    }
  }

  pendingLoad(): Promise<void> | undefined {
    return this.sourceMode && this.#runtimeLoad ? this.#runtimeLoad.then(() => undefined) : undefined;
  }

  /** Resolves without a runtime when its code cannot be fetched; the next host update asks again. */
  #ensureRuntime(): Promise<GraphSourceRuntime | undefined> {
    if (this.#runtime) return Promise.resolve(this.#runtime);
    if (this.#runtimeLoad) return this.#runtimeLoad;
    const pending = graphChunks.source().then(({ GraphSourceRuntime }) => {
      const runtime = new GraphSourceRuntime(this.host, this.messages, this.options, this);
      this.#runtime = runtime;
      this.#runtimeFailed = false;
      // The runtime's navigator replaces this one, and with it a focused retry button.
      runtime.captureSourceActionFocus();
      if (this.#compositionDirty) {
        this.#compositionDirty = false;
        runtime.applyPendingComposition();
      }
      if (this.sourceMode) runtime.syncGraphSource();
      this.host.requestUpdate('sourceState', null);
      return runtime;
    }, () => {
      this.#runtimeFailed = true;
      this.host.requestUpdate('sourceState', null);
      return undefined;
    }).finally(() => {
      if (this.#runtimeLoad === pending) this.#runtimeLoad = undefined;
    });
    this.#runtimeLoad = pending;
    return pending;
  }

  get sourceTotal(): number | null {
    if (this.sourceMode && this.#sourceComposition.profile?.empty) return 0;
    return this.#runtime ? this.#runtime.sourceTotal : null;
  }

  get sourceMode(): boolean { return this.host.graphSource !== undefined; }
  get sourceList(): boolean { return this.sourceMode && this.host.view === 'list'; }
  get sourceDiagramBlocked(): boolean {
    return this.sourceMode && (!this.#runtime || this.#runtime.sourceDiagramBlocked);
  }
  get navigatorOnly(): boolean {
    return this.sourceList || (this.sourceMode && !!this.#sourceComposition.profile?.empty);
  }

  syncGraphSource(): void {
    if (this.#runtime) {
      this.#runtime.syncGraphSource();
      return;
    }
    if (this.sourceMode) {
      this.#preBindCurrentSource();
      void this.#ensureRuntime();
    } else {
      this.#preBound = undefined;
    }
  }

  sourceAuthority(): () => boolean {
    const source = this.host.graphSource;
    const epoch = this.sourceEpoch;
    const owner = this.host.ownerDocument;
    const navigation = this.sourceNavigation;
    const unreadable = Symbol('unreadable');
    const readRevision = (): unknown => {
      try { return source?.revision; } catch { return unreadable; }
    };
    const revision = readRevision();
    if (revision === unreadable) return () => false;
    return () =>
      readRevision() === revision &&
      this.host.isConnected &&
      this.host.ownerDocument === owner &&
      this.host.graphSource === source &&
      this.sourceEpoch === epoch &&
      this.sourceNavigation === navigation;
  }

  #page = '';
  #intent = 0;
  /** Page size of the last update that waited for the runtime. */
  #pageSize?: number;
  #pageKey(): string {
    return `${this.host.sourcePageNumber}/${this.host.sourcePageSize}`;
  }

  /** The loaded runtime counts reveals, page assignments and new compositions as newer navigation;
   *  until then they are counted here. The result tells whether this navigation is still the newest. */
  #navigate(): () => boolean {
    this.#preBindCurrentSource();
    const current = this.sourceAuthority();
    this.#page = this.#pageKey();
    const intent = ++this.#intent;
    return () => current() && intent === this.#intent;
  }

  revealSourceRecord(key: string, focus: boolean): Promise<boolean> {
    if (!this.sourceMode || !isSourceRecordKey(key)) return Promise.resolve(false);
    if (this.#runtime) return this.#runtime.revealSourceRecord(key, focus);
    const current = this.#navigate();
    return this.#ensureRuntime().then((runtime) =>
      runtime && current() ? runtime.revealSourceRecord(key, focus) : false,
    );
  }

  ensureSourceScene(key: string, current: () => boolean): Promise<GraphSourceRecord | undefined> {
    if (this.#runtime) return this.#runtime.ensureSourceScene(key, current);
    return this.#ensureRuntime().then((runtime) =>
      runtime && current() ? runtime.ensureSourceScene(key, current) : undefined,
    );
  }

  renderWithDiagram(result: TemplateResult): TemplateResult {
    if (!this.sourceMode) return result;
    if (this.#runtime) return this.#runtime.renderWithDiagram(result);
    return html`<div class="source-layout"><div class="source-diagram"><div part="source-status" aria-busy=${String(!this.#runtimeFailed)}>${this.messages.localize(this.#runtimeFailed ? 'graphSourceSceneError' : 'loading')}</div></div>${this.renderSourceNavigator()}</div>`;
  }

  renderSourceNavigator(): TemplateResult {
    if (this.#runtime) return this.#runtime.renderSourceNavigator();
    return html`<section part="source-navigator" aria-label=${this.messages.localize('graphSourceRecords')} aria-busy=${String(!this.#runtimeFailed)} tabindex="-1"><p part="source-status">${this.messages.localize(this.#runtimeFailed ? 'graphSourceRecordsError' : 'loading')}</p>${this.#runtimeFailed ? html`<button type="button" part="source-action" @click=${() => this.host.requestUpdate()}>${this.messages.localize('retry')}</button>` : nothing}</section>`;
  }

  /** A single cached projection keeps every graph consumer on the same deterministic identity
   *  policy without rescanning the bounded public snapshots on every lookup or render branch. */
  get graphModel(): NormalizedGraphModel {
    if (this.sourceMode) {
      return this.#runtime ? this.#runtime.sourceGraphModel() : EMPTY_MODEL;
    }
    const sources = this.#normalizedGraphSources;
    if (
      !sources ||
      sources[0] !== this.host.nodes ||
      sources[1] !== this.host.edges ||
      sources[2] !== this.host.nodeTypes ||
      sources[3] !== this.host.communities
    ) {
      this.#normalizedGraphSources = [
        this.host.nodes,
        this.host.edges,
        this.host.nodeTypes,
        this.host.communities,
      ];
      this.#normalizedGraphModel = normalizeGraphModel(
        this.host.nodes,
        this.host.edges,
        this.host.nodeTypes,
        this.host.communities,
      );
    }
    return this.#normalizedGraphModel!;
  }

  disconnect(): void {
    this.sourceRestoreFocus = null;
    this.#preBound = undefined;
    this.#pageSize = undefined;
    this.sourceNavigation++;
    this.sourceEpoch++;
    this.sourceInputs = undefined;
    this.#runtime?.disconnect();
  }

  adopted(): void {
    this.#preBound = undefined;
    this.sourceEpoch++;
    this.sourceNavigation++;
    this.sourceInputs = undefined;
    this.#runtime?.adopted();
  }

  requestUpdate(name?: PropertyKey): void {
    if (name === undefined) {
      this.sourceEpoch = (this.sourceEpoch ?? 0) + 1;
      this.sourceNavigation = (this.sourceNavigation ?? 0) + 1;
    }
    if (this.#runtime) {
      this.#runtime.requestUpdate(name);
      return;
    }
    if (this.sourceMode && (name === undefined || ['graphSource', 'sourcePageNumber', 'sourcePageSize'].includes(String(name)))) {
      const page = this.#pageKey();
      if (page !== this.#page) {
        this.#page = page;
        this.#intent++;
      }
      const size = this.options.pageSize();
      if (this.#pageSize !== undefined && this.#pageSize !== size) {
        this.#pageSize = size;
        this.host.sourcePageNumber = 1;
      }
      this.#preBindCurrentSource();
      void this.#ensureRuntime();
    } else if (!this.sourceMode) {
      this.#preBound = undefined;
      this.#pageSize = undefined;
    }
  }

  prepare(changed: PropertyValues, announcements: AnnouncementSinkController): boolean {
    if (this.#runtime) return this.#runtime.prepare(changed, announcements);
    this.#pageSize = this.sourceMode ? this.options.pageSize() : undefined;
    if (!this.sourceMode) return false;
    // The update that shows a failure does not fetch again, or an offline page would never settle.
    if (!this.#runtimeFailed || !changed.has('sourceState')) void this.#ensureRuntime();
    if (this.#runtimeFailed && !this.#failureAnnounced) announcements.announceAssertive(this.messages.localize('graphSourceRecordsError'));
    this.#failureAnnounced = this.#runtimeFailed;
    return false;
  }

  afterUpdate(): void {
    this.#runtime?.afterUpdate();
  }
}
