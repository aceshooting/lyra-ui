import type { PropertyValues, ReactiveController, TemplateResult } from 'lit';
import type { Engine3dFallbackDetail, Engine3dPreference } from '../../../internal/engine-3d.js';
import type { layeredLayout } from '../../../internal/layered-layout.js';
import type { GraphActions } from './graph-actions.js';
import type { GraphEngineColumns } from './graph-engine-columns.js';
import type { GraphHost, GraphMessages, LyraGraphNodeLabelsMode } from './graph-host.js';
import type { LyraGraphCamera, LyraGraphPosition, LyraGraphView } from './graph-model.js';
import type { LyraGraphNodeRenderErrorDetail, LyraGraphNodeRenderer } from './graph-node-renderer.js';
import type { GraphScene } from './graph-scene.js';
import type { GraphSourceNavigator } from './graph-source-navigator.js';
import type { GraphSpatialController, GraphSpatialHost } from './graph-spatial-controller.js';
import { spatialNodePosition } from './graph-spatial-model.js';
import type { GraphViewport } from './graph-viewport.js';

export type GraphSpatialModule = typeof import('./graph-spatial-controller.js');
export type GraphLayeredModule = typeof import('../../../internal/layered-layout.js');

export interface GraphSpatialBridgeHost extends Omit<GraphHost, 'nodeLabels' | 'view'>, Omit<GraphSpatialHost, 'nodeLabels' | 'view'> {
  readonly nodeLabels?: LyraGraphNodeLabelsMode;
  view: LyraGraphView;
  readonly engine: Engine3dPreference;
  readonly camera?: LyraGraphCamera;
  readonly glow: boolean;
  readonly nodeRenderer: LyraGraphNodeRenderer | null | undefined;
  readonly layout: string;
}

export interface GraphSpatialBridgeHooks {
  readonly loadSpatialController: () => Promise<GraphSpatialModule>;
  readonly loadLayeredLayout: () => Promise<GraphLayeredModule>;
  readonly repaint: () => void;
  readonly engineColumns: () => GraphEngineColumns | undefined;
  readonly engineColumnsInvalid: () => boolean;
  readonly load2dFailed: () => boolean;
  readonly setLoading: (value: boolean) => void;
  readonly setLoadFailed: (value: boolean) => void;
  readonly announceAssertive: (message: string) => void;
  readonly announcePolite: (message: string) => void;
  readonly emitEngineFallback: (detail: Engine3dFallbackDetail) => void;
  readonly emitNodeRenderError: (detail: LyraGraphNodeRenderErrorDetail) => void;
  readonly emitCameraChange: (camera: LyraGraphCamera) => void;
  readonly emitViewChange: (view: LyraGraphView) => void;
  readonly afterUpdate: (callback: () => void, key?: string) => void;
}

/** Coordinates lazy loading and lifecycle of the spatial 3D/list controller and optional layered layout. */
export class GraphSpatialBridge implements ReactiveController {
  spatial?: GraphSpatialController;
  #spatialLoad?: Promise<void>;
  #spatialGeneration = 0;
  #cameraRequest = 0;
  layeredEngine?: typeof layeredLayout;
  #layeredLoad?: Promise<void>;
  #layeredGeneration = 0;
  optionalLoadFailure?: 'spatial' | 'layered';

  constructor(
    private readonly host: GraphSpatialBridgeHost,
    private readonly viewport: GraphViewport,
    private readonly scene: GraphScene,
    private readonly actions: GraphActions,
    private readonly catalog: GraphSourceNavigator,
    private readonly messages: GraphMessages,
    private readonly hooks: GraphSpatialBridgeHooks,
  ) {
    host.addController(this);
  }

  hostConnected(): void {}

  static loadDefaultSpatial(): Promise<GraphSpatialModule> {
    return import('./graph-spatial-controller.js');
  }

  static loadDefaultLayered(): Promise<GraphLayeredModule> {
    return import('../../../internal/layered-layout.js');
  }

  pendingLoad(): Promise<void> | undefined {
    return this.host.view !== '2d'
      ? (this.#spatialLoad ?? this.spatial?.pendingLoad())
      : this.host.layout === 'layered'
        ? this.#layeredLoad
        : undefined;
  }

  disconnect(): void {
    this.#spatialGeneration++;
    this.#layeredGeneration++;
    this.#spatialLoad = undefined;
    this.#layeredLoad = undefined;
    this.spatial?.disconnect();
  }

  syncWillUpdate(changed: PropertyValues): void {
    if (changed.has('view')) {
      this.#spatialGeneration++;
      this.#spatialLoad = undefined;
      if (this.host.view !== '2d') {
        this.#layeredGeneration++;
        this.#layeredLoad = undefined;
      }
    }
    if (
      (this.optionalLoadFailure === 'spatial' && this.host.view === '2d')
      || (this.optionalLoadFailure === 'layered' && (this.host.view !== '2d' || this.host.layout !== 'layered'))
    ) {
      this.optionalLoadFailure = undefined;
    }
    const failed = this.host.view !== '2d'
      ? this.optionalLoadFailure === 'spatial'
      : this.hooks.load2dFailed() || (this.host.layout === 'layered' && this.optionalLoadFailure === 'layered');
    this.hooks.setLoadFailed(failed);
    if (changed.has('layout') && this.host.layout !== 'layered') {
      this.#layeredGeneration++;
      this.#layeredLoad = undefined;
      if (this.host.view === '2d') this.hooks.setLoading(!this.viewport.d3 && !failed);
    }
    if (this.host.view !== '2d' && !failed && !this.catalog.sourceList) void this.ensureSpatial();
    if (this.host.view === '2d' && this.host.layout === 'layered' && !failed) void this.ensureLayered();
  }

  ensureSpatial(): Promise<void> {
    if (this.spatial || !this.host.isConnected || this.host.view === '2d' || this.catalog.sourceList) {
      return Promise.resolve();
    }
    if (this.#spatialLoad) return this.#spatialLoad;
    const generation = ++this.#spatialGeneration;
    const pending = this.hooks.loadSpatialController().then(({ GraphSpatialController }) => {
      if (generation !== this.#spatialGeneration || !this.host.isConnected || this.host.view === '2d' || this.catalog.sourceList) {
        return;
      }
      this.spatial = new GraphSpatialController(this.host, GraphSpatialController.createOptions({
        messages: this.messages,
        repaint: () => this.hooks.repaint(),
        model: () => this.catalog.graphModel,
        columns: () => (this.catalog.sourceMode ? undefined : this.hooks.engineColumns()),
        sourceMode: () => this.catalog.sourceMode,
        sourceDiagramBlocked: () => this.catalog.sourceDiagramBlocked,
        viewport: () => ({ width: this.viewport.safeWidth, height: this.viewport.safeHeight }),
        computedStyle: () => this.viewport.computedStyle(),
        withCanvasColorResolver: (callback) => this.scene.withCanvasColorResolver(callback),
        nodeAccessibleText: (node) => this.scene.nodeAccessibleText(node),
        linkAccessibleText: (edge) => this.scene.linkAccessibleText(edge),
        nodeTooltipText: (node) => this.scene.nodeTooltipText(node),
        linkTooltipText: (edge) => this.scene.linkTooltipText(edge),
        nodeShape: (node) => this.scene.nodeShape(node),
        nodeFill: (node) => this.scene.nodeFill(node),
        isInteractiveLink: (edge, resolve, defaultPaint) => this.scene.isInteractiveLink(edge, resolve, defaultPaint),
        edgeLabelFontPx: () => this.scene.edgeLabelFontPx(),
        position: (id) => this.spatial?.position(id),
        selectionActionAuthority: () => this.actions.selectionActionAuthority(),
        emitSelectionIntent: (kind, id, toggle) => this.actions.emitSelectionIntent(kind, id, toggle),
        onLinkClick: (edge, event) => this.actions.onLinkClick(edge, event),
        onCommunityClick: (community) => this.actions.onCommunityClick(community),
        emitEdgeHover: (phase, edge) => this.actions.emitEdgeHover(phase, this.actions.linkHoverDetail(edge)),
        clearSelection: () => this.actions.clearSelection(),
        announceAssertive: (message) => this.hooks.announceAssertive(message),
        emitEngineFallback: (detail) => this.hooks.emitEngineFallback(detail),
        emitNodeRenderError: (detail) => this.hooks.emitNodeRenderError(detail),
        emitCameraChange: (camera) => this.hooks.emitCameraChange(camera),
        emitViewChange: () => this.hooks.emitViewChange(this.host.view),
        afterUpdate: (callback, key) => this.hooks.afterUpdate(callback, key),
      }));
      this.optionalLoadFailure = undefined;
      this.hooks.setLoadFailed(false);
      this.hooks.repaint();
    }, () => {
      if (generation === this.#spatialGeneration && this.host.isConnected && this.host.view !== '2d') {
        this.optionalLoadFailure = 'spatial';
        this.hooks.setLoadFailed(true);
        this.hooks.announceAssertive(this.messages.localize('graphSpatialUnavailable'));
        this.hooks.repaint();
      }
    }).finally(() => { if (this.#spatialLoad === pending) this.#spatialLoad = undefined; });
    this.#spatialLoad = pending;
    return pending;
  }

  ensureLayered(): Promise<void> {
    if (this.layeredEngine || !this.host.isConnected || this.host.view !== '2d' || this.host.layout !== 'layered') {
      return Promise.resolve();
    }
    if (this.#layeredLoad) return this.#layeredLoad;
    const generation = ++this.#layeredGeneration;
    this.hooks.setLoading(true);
    const pending = this.hooks.loadLayeredLayout().then(({ layeredLayout }) => {
      if (generation !== this.#layeredGeneration || !this.host.isConnected || this.host.view !== '2d' || this.host.layout !== 'layered') {
        return;
      }
      this.layeredEngine = layeredLayout;
      this.optionalLoadFailure = undefined;
      this.hooks.setLoading(!this.viewport.d3);
      this.hooks.setLoadFailed(false);
      if (this.viewport.d3) this.scene.rebuildSimulation();
      this.hooks.repaint();
    }, () => {
      if (generation === this.#layeredGeneration && this.host.isConnected && this.host.layout === 'layered') {
        this.optionalLoadFailure = 'layered';
        this.hooks.setLoading(false);
        this.hooks.setLoadFailed(true);
      }
    }).finally(() => { if (this.#layeredLoad === pending) this.#layeredLoad = undefined; });
    this.#layeredLoad = pending;
    return pending;
  }

  async focusNodeSpatial(
    id: string,
    zoom: number | undefined,
    currentSource: () => boolean,
  ): Promise<boolean> {
    if (!this.host.isConnected) return false;
    // A later focus or fit takes precedence, even when both calls share the same load.
    const request = ++this.#cameraRequest;
    await this.ensureSpatial();
    if (request !== this.#cameraRequest || !this.host.isConnected || this.host.view === '2d' || !currentSource()) return false;
    const focused = this.spatial?.focusNode(id, zoom);
    if (focused) {
      const columns = this.hooks.engineColumns();
      const columnRow = !this.catalog.sourceMode ? columns?.row(id) : undefined;
      const node = columnRow === undefined
        ? this.catalog.graphModel.nodes.find((candidate) => candidate.id === id)
        : { id, label: columns?.columns.labels?.[columnRow] };
      if (node) {
        this.hooks.announcePolite(this.messages.localize('graphNodeFocused', undefined, {
          label: this.scene.nodeAccessibleText(node),
        }));
      }
    }
    return focused ?? false;
  }

  fitSpatial(padding: number | undefined): void {
    const request = ++this.#cameraRequest;
    if (this.spatial) {
      this.spatial.fit(padding);
      return;
    }
    if (this.host.isConnected) {
      void this.ensureSpatial()
        .then(() => this.host.updateComplete)
        .then(() => {
          if (request === this.#cameraRequest && this.host.isConnected && this.host.view !== '2d') this.spatial?.fit(padding);
        });
    }
  }

  position3d(id: string): LyraGraphPosition | undefined {
    if (!this.catalog.sourceMode && this.host.graphColumns !== undefined && this.hooks.engineColumnsInvalid()) {
      return undefined;
    }
    if (this.host.view === '2d') return undefined;
    if (this.spatial) return this.spatial.position(id);
    const columns = this.hooks.engineColumns();
    if (!this.catalog.sourceMode && columns) {
      const row = columns.row(id);
      const positions = columns.data.positions;
      return row === undefined
        ? undefined
        : positions
          ? Object.freeze({ x: positions[row * 3]!, y: positions[row * 3 + 1]!, z: positions[row * 3 + 2]! })
          : spatialNodePosition({ id });
    }
    const node = this.scene.visibleNodes().find((candidate) => candidate.id === id);
    return node ? spatialNodePosition(node) : undefined;
  }

  screenPosition3d(id: string): { x: number; y: number } | undefined {
    return this.spatial?.screenPosition(id);
  }

  renderSpatial(limitNotices: TemplateResult): TemplateResult | undefined {
    return this.spatial?.render(limitNotices);
  }
}
