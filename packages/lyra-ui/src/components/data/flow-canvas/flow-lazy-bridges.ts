import { html, nothing, type TemplateResult } from 'lit';
import type { LyraGraphOverview, LyraGraphScene, LyraSourceBounds } from '../../../data-sources.js';
import { trackLazyChildLoad } from '../../../internal/lazy-children.js';
import type { FlowEditing, FlowEditingHost, FlowEditingOptions } from './flow-editing.js';
import type { FlowAllocation, FlowListRenderOptions } from './flow-list.js';
import type { FlowModelIndex } from './flow-model-index.js';
import type { FlowSourceController, FlowSourceHost, FlowSourceOptions } from './flow-source-controller.js';
import type { FlowEdge, FlowListEntry, FlowNode } from './flow-types.js';
import type { FlowViewport } from './flow-viewport.js';

type FlowSourceModule = typeof import('./flow-source-controller.js');
type FlowEditingModule = typeof import('./flow-editing.js');
type FlowListModule = typeof import('./flow-list.js');

const EMPTY_FLOW_NODES: readonly FlowNode[] = Object.freeze([]);
const EMPTY_FLOW_EDGES: readonly FlowEdge[] = Object.freeze([]);
const EMPTY_LIST_ENTRIES: readonly FlowListEntry[] = Object.freeze([]);

const defaultLoaders = {
  source: (): Promise<FlowSourceModule> => import('./flow-source-controller.js'),
  editing: (): Promise<FlowEditingModule> => import('./flow-editing.js'),
  list: (): Promise<FlowListModule> => import('./flow-list.js'),
};
let loaders = defaultLoaders;
let sourceModule: FlowSourceModule | undefined;
let sourceModulePromise: Promise<FlowSourceModule> | undefined;
let editingModule: FlowEditingModule | undefined;
let editingModulePromise: Promise<FlowEditingModule> | undefined;
let listModule: FlowListModule | undefined;
let listModulePromise: Promise<FlowListModule> | undefined;

/** @internal Resets cached lazy modules and optionally overrides dynamic loaders for tests. */
export function setFlowLazyBridgeLoadersForTest(overrides?: Partial<typeof defaultLoaders>): void {
  sourceModule = undefined;
  sourceModulePromise = undefined;
  editingModule = undefined;
  editingModulePromise = undefined;
  listModule = undefined;
  listModulePromise = undefined;
  loaders = overrides ? { ...defaultLoaders, ...overrides } : defaultLoaders;
}

/** @internal Makes the list renderer available to a synchronous server render. */
export function installFlowListModule(mod: FlowListModule): void {
  listModule = mod;
}

/** Notice for a part of the canvas whose code could not be loaded. */
export function renderFlowLoadFailure(localize: (key: 'graphSourceSceneError' | 'retry') => string, retry: () => void): TemplateResult {
  return html`<div part="source-status" class="source-scene-status">${localize('graphSourceSceneError')}<button type="button" @click=${retry}>${localize('retry')}</button></div>`;
}

function loadFlowSourceModule(): Promise<FlowSourceModule> {
  return (sourceModulePromise ??= loaders.source().then(
    (mod) => {
      sourceModule = mod;
      return mod;
    },
    (error: unknown) => {
      sourceModulePromise = undefined;
      throw error;
    },
  ));
}

function loadFlowEditingModule(): Promise<FlowEditingModule> {
  return (editingModulePromise ??= loaders.editing().then(
    (mod) => {
      editingModule = mod;
      return mod;
    },
    (error: unknown) => {
      editingModulePromise = undefined;
      throw error;
    },
  ));
}

function loadFlowListModule(): Promise<FlowListModule> {
  return (listModulePromise ??= loaders.list().then(
    (mod) => {
      listModule = mod;
      return mod;
    },
    (error: unknown) => {
      listModulePromise = undefined;
      throw error;
    },
  ));
}

/** Lazy host bridge for `FlowSourceController`; stays inert until `graphSource` is assigned. */
export class FlowSourceBridge {
  #controller?: FlowSourceController;
  #pending?: Promise<FlowSourceController | undefined>;
  #loadFailed = false;
  #epoch = 0;
  /** Changes with every page assignment, which retires a reveal that still waits for the controller. */
  #pageIntent = 0;

  constructor(
    private readonly host: FlowSourceHost,
    private readonly options: FlowSourceOptions,
  ) {}

  get controller(): FlowSourceController | undefined { return this.#controller; }
  /** Whether the last attempt to load the source controller failed; each host update tries again. */
  get loadFailed(): boolean { return this.#loadFailed && !this.#controller; }
  get nodes(): readonly FlowNode[] { return this.#controller?.nodes ?? EMPTY_FLOW_NODES; }
  get edges(): readonly FlowEdge[] { return this.#controller?.edges ?? EMPTY_FLOW_EDGES; }
  get total(): number | null { return this.#controller?.total ?? null; }
  get world(): LyraSourceBounds | undefined { return this.#controller?.world; }
  get overview(): LyraGraphOverview | null { return this.#controller?.overview ?? null; }
  get acceptedScene(): LyraGraphScene<FlowNode, FlowEdge> | undefined { return this.#controller?.acceptedScene; }

  #attachSync(): FlowSourceController | undefined {
    if (this.#controller) return this.#controller;
    if (!sourceModule || !this.host.isConnected || this.host.renderRoot === undefined) return undefined;
    this.#controller = new sourceModule.FlowSourceController(this.host, this.options);
    return this.#controller;
  }

  #ensureLoaded(): Promise<FlowSourceController | undefined> {
    const ready = this.#attachSync();
    if (ready) return Promise.resolve(ready);
    if (this.#pending) return this.#pending;
    const epoch = this.#epoch;
    const work = loadFlowSourceModule().then(
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.#loadFailed = false;
        if (epoch !== this.#epoch || !this.host.isConnected || this.host.graphSource === undefined) return undefined;
        const controller = this.#attachSync();
        if (!controller) return undefined;
        controller.sync();
        controller.requestScene();
        controller.requestOverview();
        this.options.invalidate();
        return controller;
      },
      () => {
        if (this.#pending === work) this.#pending = undefined;
        // Only the first failure asks for an update: that update is the next attempt.
        if (!this.#loadFailed && this.host.isConnected && this.host.graphSource !== undefined) {
          this.#loadFailed = true;
          this.options.invalidate();
        }
        return undefined;
      },
    );
    this.#pending = work;
    trackLazyChildLoad(this.host, work);
    return work;
  }

  preload(): void {
    if (this.host.graphSource !== undefined) void this.#ensureLoaded();
  }

  reset(): void {
    this.#epoch += 1;
    this.#pending = undefined;
    this.#controller?.reset();
  }

  pageChanged(resized = false): void {
    this.#pageIntent += 1;
    if (this.#controller) this.#controller.pageChanged(resized);
    else if (this.host.graphSource !== undefined) void this.#ensureLoaded();
  }

  authority(): () => boolean {
    if (this.#controller) return this.#controller.authority();
    const source = this.host.graphSource;
    const owner = this.host.ownerDocument;
    const epoch = this.#epoch;
    const owned = (): boolean =>
      this.host.isConnected && this.host.graphSource === source && this.#epoch === epoch && this.host.ownerDocument === owner;
    if (!source) return owned;
    let revision: unknown;
    try { revision = source.revision; } catch { return () => false; }
    if (!owned()) return () => false;
    return () => {
      if (!owned()) return false;
      try {
        return owned() && source.revision === revision;
      } catch {
        return false;
      }
    };
  }

  sync(): void {
    if (!this.host.isConnected || this.host.graphSource === undefined) return;
    const controller = this.#attachSync();
    if (controller) controller.sync();
    else void this.#ensureLoaded();
  }

  requestScene(): void {
    if (!this.host.isConnected || this.host.graphSource === undefined) return;
    const controller = this.#attachSync();
    if (controller) controller.requestScene();
    else void this.#ensureLoaded();
  }

  requestOverview(): void {
    if (!this.host.isConnected || this.host.graphSource === undefined) return;
    const controller = this.#attachSync();
    if (controller) controller.requestOverview();
    else void this.#ensureLoaded();
  }

  async reveal(key: string): Promise<boolean> {
    if (this.host.graphSource === undefined) return false;
    const epoch = this.#epoch;
    const pageIntent = this.#pageIntent;
    const controller = this.#controller ?? await this.#ensureLoaded();
    if (!controller || epoch !== this.#epoch || pageIntent !== this.#pageIntent || !this.host.isConnected || this.host.graphSource === undefined) return false;
    return controller.reveal(key);
  }

  recordStatus(): string {
    return this.#controller?.recordStatus() ?? '';
  }

  renderSceneStatus(): TemplateResult | typeof nothing {
    return this.#controller?.renderSceneStatus() ?? nothing;
  }

  renderNavigator(): TemplateResult | typeof nothing {
    return this.#controller?.renderNavigator() ?? nothing;
  }
}

/** Lazy host bridge for `FlowEditing`; loads only when dragging, connecting, or dropping is opted in. */
export class FlowEditingBridge {
  #controller?: FlowEditing;
  #pending?: Promise<FlowEditing | undefined>;
  #surface?: HTMLElement;
  loadFailed = false;

  constructor(
    private readonly host: FlowEditingHost,
    private readonly camera: FlowViewport,
    private readonly model: FlowModelIndex,
    private readonly options: FlowEditingOptions,
  ) {}

  get controller(): FlowEditing | undefined { return this.#controller; }
  get connectionLineEl(): SVGPathElement | undefined {
    return (this.#controller as unknown as { connectionLineEl?: SVGPathElement } | undefined)?.connectionLineEl;
  }

  #editingEnabled(): boolean {
    return this.host.nodesDraggable || this.host.connectable || this.host.droppable;
  }

  #attachSync(): FlowEditing | undefined {
    if (this.#controller) return this.#controller;
    if (!editingModule) return undefined;
    const controller = new editingModule.FlowEditing(this.host, this.camera, this.model, this.options);
    this.#controller = controller;
    this.loadFailed = false;
    if (this.#surface) controller.bindDropTarget(this.#surface);
    return controller;
  }

  /** Repeated updates and gestures must not keep fetching a failed module. */
  sync(): void {
    if (!this.#editingEnabled()) this.loadFailed = false;
    else if (!this.loadFailed) void this.ensureReady();
  }

  ensureReady(): Promise<FlowEditing | undefined> {
    if (!this.#editingEnabled()) return Promise.resolve(undefined);
    const ready = this.#attachSync();
    if (ready) return Promise.resolve(ready);
    if (this.#pending) return this.#pending;
    const work = loadFlowEditingModule().then(
      () => {
        if (this.#pending === work) this.#pending = undefined;
        return this.#attachSync();
      },
      () => {
        if (this.#pending === work) this.#pending = undefined;
        if (this.#editingEnabled()) {
          this.loadFailed = true;
          this.host.requestUpdate('editingLoad', false);
        }
        return undefined;
      },
    );
    this.#pending = work;
    trackLazyChildLoad(this.host, work);
    return work;
  }

  bindDropTarget(surface: HTMLElement): void {
    this.#surface = surface;
    if (this.#controller) this.#controller.bindDropTarget(surface);
    else this.sync();
  }

  reserveNodes(ids: Set<string>): void {
    this.#controller?.reserveNodes(ids);
  }

  clearClickSuppression(): void {
    this.#controller?.clearClickSuppression();
  }

  suppressesClick(event: MouseEvent): boolean {
    return this.#controller?.suppressesClick(event) ?? false;
  }

  onNodePointerDown(event: PointerEvent, node: FlowNode): void {
    const controller = this.#attachSync();
    if (controller) controller.onNodePointerDown(event, node);
    else if (this.host.nodesDraggable) this.sync();
  }

  readonly onWorldPointerDown = (event: PointerEvent): void => {
    const controller = this.#attachSync();
    if (controller) controller.onWorldPointerDown(event);
    else if (this.host.connectable) this.sync();
  };

  endNodeDrag(commit: boolean): void {
    this.#controller?.endNodeDrag(commit);
  }

  cancelConnect(): void {
    this.#controller?.cancelConnect();
  }

  endConnect(): void {
    this.#controller?.endConnect();
  }
}

/** Lazy host bridge for the narrow/list presentation and its allocation observer. */
export class FlowListBridge {
  #allocation?: FlowAllocation;
  loadFailed = false;
  #pending?: Promise<unknown>;
  #listOrder?: { nodes: readonly FlowNode[]; edges: readonly FlowEdge[]; entries: readonly FlowListEntry[] };

  constructor(
    private readonly host: HTMLElement,
    private readonly onResize: () => void,
    private readonly onLoaded: () => Promise<unknown> | void,
    private readonly onFailure?: () => void,
    private readonly wanted: () => boolean = () => true,
  ) {}

  /** A failure that nobody waits for is tried again by the next use. */
  #failed(): boolean {
    return (this.loadFailed = this.host.isConnected && this.wanted());
  }

  /** The load a hydrating update must wait for: the server already rendered the list. */
  pendingLoad(): Promise<unknown> | undefined {
    return listModule ? undefined : loadFlowListModule().catch(() => { this.#failed(); });
  }

  ensureLoaded(): boolean {
    if (listModule) return true;
    if (this.#pending) return false;
    const work = loadFlowListModule().then(
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.loadFailed = false;
        if (!this.host.isConnected) return;
        return this.onLoaded();
      },
      () => {
        if (this.#pending === work) this.#pending = undefined;
        if (this.#failed()) this.onFailure?.();
      },
    );
    this.#pending = work;
    trackLazyChildLoad(this.host, work);
    return false;
  }

  observeAllocation(active: boolean): void {
    if (!active) {
      this.#allocation?.observe(false);
      return;
    }
    if (!listModule) {
      if (!this.loadFailed) this.ensureLoaded();
      return;
    }
    this.#allocation ??= new listModule.FlowAllocation(this.host, this.onResize);
    this.#allocation.observe(true);
  }

  isNarrow(previous: boolean): boolean {
    if (!listModule) return previous;
    this.#allocation ??= new listModule.FlowAllocation(this.host, this.onResize);
    return this.#allocation.isNarrow(previous);
  }

  entries(nodes: readonly FlowNode[], edges: readonly FlowEdge[]): readonly FlowListEntry[] {
    if (!listModule) return EMPTY_LIST_ENTRIES;
    if (this.#listOrder?.nodes !== nodes || this.#listOrder.edges !== edges) {
      this.#listOrder = { nodes, edges, entries: listModule.flowListEntries(nodes, edges) };
    }
    return this.#listOrder.entries;
  }

  render(options: FlowListRenderOptions): TemplateResult | typeof nothing {
    return listModule ? listModule.renderFlowList(options) : nothing;
  }
}
