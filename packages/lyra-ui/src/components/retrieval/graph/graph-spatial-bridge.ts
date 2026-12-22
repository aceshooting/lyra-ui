import type { PropertyValues, ReactiveController, TemplateResult } from 'lit';
import {
  ENGINE_3D_REASON_MESSAGE,
  ENGINE_3D_SHOWING_MESSAGE,
  type Engine3dFallbackDetail,
  type Engine3dMessageKey,
  type Engine3dPreference,
} from '../../../internal/engine-3d.js';
import type { layeredLayout } from '../../../internal/layered-layout.js';
import { finiteRange } from '../../../internal/numbers.js';
import type { GraphActions } from './graph-actions.js';
import type { GraphEngineColumns } from './graph-engine-columns.js';
import type { GraphHost, GraphMessages, LyraGraphNodeLabelsMode } from './graph-host.js';
import { graphLinkIdentity, type LyraGraphCamera, type LyraGraphPosition, type LyraGraphView } from './graph-model.js';
import type { LyraGraphNodeRenderErrorDetail, LyraGraphNodeRenderer } from './graph-node-renderer.js';
import { categoricalPaletteColor, sanitizeNodeColor, type GraphScene } from './graph-scene.js';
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
  readonly d3LoadFailed: () => boolean;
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
      ? this.#spatialLoad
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
      : this.hooks.d3LoadFailed() || (this.host.layout === 'layered' && this.optionalLoadFailure === 'layered');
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
      this.spatial = this.#createSpatial(GraphSpatialController);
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
    await this.ensureSpatial();
    if (!this.host.isConnected || this.host.view === '2d' || !currentSource()) return false;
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
    if (this.spatial) {
      this.spatial.fit(padding);
      return;
    }
    if (this.host.isConnected) {
      void this.ensureSpatial()
        .then(() => this.host.updateComplete)
        .then(() => {
          if (this.host.isConnected && this.host.view !== '2d') this.spatial?.fit(padding);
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

  #createSpatial(Controller: typeof GraphSpatialController): GraphSpatialController {
    return new Controller(this.host, {
      repaint: () => this.hooks.repaint(),
      model: () => this.catalog.graphModel,
      columns: () => (this.catalog.sourceMode ? undefined : this.hooks.engineColumns()),
      sourceMode: () => this.catalog.sourceMode,
      engineFallback: (detail) => {
        this.hooks.emitEngineFallback(detail);
        this.hooks.announceAssertive(this.messages.localize('sentencePair', undefined, {
          first: this.messages.localize(ENGINE_3D_REASON_MESSAGE[detail.reason]),
          second: this.messages.localize(ENGINE_3D_SHOWING_MESSAGE[detail.to]),
        }));
      },
      engineMessage: (key: Engine3dMessageKey) => this.messages.localize(key),
      nodeRenderError: (detail) => {
        this.hooks.emitNodeRenderError(detail);
        this.hooks.announceAssertive(this.messages.localize('graphCustomNodesError'));
      },
      effectNotice: (key) => this.hooks.announceAssertive(this.messages.localize(
        key === 'graphGlowUnavailable' ? 'graphGlowUnavailable' : 'graphCustomNodesUnavailable',
      )),
      categoryColors: () => this.scene.withCanvasColorResolver((resolve) =>
        Array.from({ length: 8 }, (_, index) => resolve(categoricalPaletteColor(index)))),
      locale: () => this.messages.locale(),
      direction: () => this.messages.direction(),
      pageText: (values) => this.messages.localize('graphSpatialPage', undefined, values),
      viewport: () => ({ width: this.viewport.safeWidth, height: this.viewport.safeHeight }),
      messages: () => this.#spatialMessages(),
      communityText: (values) => this.messages.localize('graphCommunity', undefined, values),
      nodeText: (node) => this.scene.nodeAccessibleText(node),
      edgeText: (edge) => this.scene.linkAccessibleText(edge),
      nodeTooltip: (node) => this.scene.nodeTooltipText(node),
      edgeTooltip: (edge) => this.scene.linkTooltipText(edge),
      nodeShape: (node) => this.scene.nodeShape(node),
      paint: (nodes, edges) => this.scene.withCanvasColorResolver((resolve) => {
        const css = this.viewport.computedStyle();
        const nodeDefault = css.getPropertyValue('--lr-graph-node-fill').trim() || css.getPropertyValue('--lr-color-brand').trim();
        const edgeDefault = css.getPropertyValue('--lr-graph-edge-color').trim() || css.getPropertyValue('--lr-color-border').trim();
        const rawDimmed = css.getPropertyValue('--lr-graph-dimmed-opacity').trim();
        return {
          nodes: new Map(nodes.map(({ node }) => [node.id, resolve(this.scene.nodeFill(node) ?? nodeDefault)])),
          edges: new Map(edges.map((edge) => [graphLinkIdentity(edge), resolve(sanitizeNodeColor(edge.color) ?? edgeDefault)])),
          visibleEdges: new Set(edges.filter((edge) => this.scene.isInteractiveLink(edge, resolve, edgeDefault)).map(graphLinkIdentity)),
          text: resolve(css.getPropertyValue('--lr-color-text').trim()),
          labelHalo: resolve(css.getPropertyValue('--lr-color-surface').trim()),
          selected: resolve(css.getPropertyValue('--lr-graph-selected-color').trim() || css.getPropertyValue('--lr-color-success').trim()),
          font: css.getPropertyValue('--lr-font').trim() || css.fontFamily,
          fontSize: this.scene.edgeLabelFontPx(),
          dimmedOpacity: finiteRange(rawDimmed === '' ? Number.NaN : Number(rawDimmed), 0.35, 0, 1),
        };
      }),
      activate: (hit, event) => {
        if (this.catalog.sourceDiagramBlocked) return;
        if (hit.kind === 'node') {
          const position = this.spatial?.position(hit.id);
          if (!position) return;
          const current = this.actions.selectionActionAuthority();
          this.messages.emit('lr-node-activate', { nodeId: hit.id, ...position });
          if (current()) this.actions.emitSelectionIntent('node', hit.id, event.ctrlKey || event.metaKey);
        } else this.actions.onLinkClick(hit.edge, event);
      },
      expand: (nodeId) => this.messages.emit('lr-node-expand', { nodeId }),
      hover: (phase, hit) => {
        if (hit.kind === 'node') {
          this.messages.emit(phase === 'enter' ? 'lr-node-enter' : 'lr-node-leave', { nodeId: hit.id });
        } else {
          this.actions.emitEdgeHover(phase, this.actions.linkHoverDetail(hit.edge));
        }
      },
      community: (community) => this.actions.onCommunityClick(community),
      cameraChanged: (camera) => this.hooks.emitCameraChange(camera),
      viewChanged: () => this.hooks.emitViewChange(this.host.view),
      unavailable: () => this.hooks.announceAssertive(this.messages.localize('graphSpatialUnavailable')),
      clearSelection: () => this.actions.clearSelection(),
      afterUpdate: (callback, key) => this.hooks.afterUpdate(callback, key),
    });
  }

  #spatialMessages(): Readonly<Record<string, string>> {
    const loc = this.messages.localize;
    return {
      customError: loc('graphCustomNodesError'),
      customUnavailable: loc('graphCustomNodesUnavailable'),
      glowUnavailable: loc('graphGlowUnavailable'),
      controls: loc('graphSpatialControls'),
      view3d: loc('graphView3d'),
      viewList: loc('graphViewList'),
      fit: loc('graphFit'),
      left: loc('graphOrbitLeft'),
      right: loc('graphOrbitRight'),
      up: loc('graphOrbitUp'),
      down: loc('graphOrbitDown'),
      instructions: loc('graphSpatialInstructions'),
      unavailable: loc('graphSpatialUnavailable'),
      zoomIn: loc('zoomIn'),
      zoomOut: loc('zoomOut'),
      previous: loc('previous'),
      next: loc('next'),
      dataList: loc('graphDataList'),
      noData: loc('noData'),
    };
  }
}
