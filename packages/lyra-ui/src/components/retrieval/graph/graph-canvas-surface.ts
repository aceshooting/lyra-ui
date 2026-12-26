import { html, type TemplateResult } from 'lit';
import { createLazySurfaceProxy } from './graph-lazy-proxy.js';
import type { GraphActions } from './graph-actions.js';
import type { GraphCanvasRuntime } from './graph-canvas-runtime.js';
import { graphChunks } from './graph-chunks.js';
import type { GraphHost, GraphMessages } from './graph-host.js';
import type { GraphScene } from './graph-scene.js';
import type { GraphViewport } from './graph-viewport.js';

const CANVAS_OWN_KEYS: ReadonlySet<PropertyKey> = new Set([
  'ensureLoaded',
  'pendingLoad',
  'render',
]);
const CANVAS_FALLBACK_METHODS: ReadonlySet<PropertyKey> = new Set([
  'applyCanvasInteractions',
  'bindCanvasZoom',
  'cancelFrames',
  'cancelGestures',
  'drawCanvas',
  'ensureCanvasOwnerRealm',
  'flushCanvasDrag',
  'hitTest',
  'markCanvasCameraDirty',
  'markCanvasDirty',
  'nodeAtCanvasPoint',
  'onCanvasPointerMove',
  'redrawPickCanvas',
  'refreshCanvasGeometry',
  'releaseDetachedResources',
  'releaseOffscreenResources',
  'retire',
  'scheduleCanvasDraw',
  'setUpCanvasSurface',
  'stopDprWatch',
  'updateCanvasHover',
  'updateCanvasTooltip',
  'watchCanvasDpr',
]);

const IDLE_FRAME = Object.freeze({ pending: false, cancel(): void {} });

// oxlint-disable-next-line typescript/no-unsafe-declaration-merging -- createLazySurfaceProxy() supplies the merged members from the lazy runtime.
export interface GraphCanvasSurface extends Omit<GraphCanvasRuntime, 'render'> {}

/** Lightweight eager facade that loads the 2D canvas surface & drawing engine only when `renderer="canvas"` is active. */
// oxlint-disable-next-line typescript/no-unsafe-declaration-merging -- createLazySurfaceProxy() supplies the merged members from the lazy runtime.
export class GraphCanvasSurface {
  #runtime?: GraphCanvasRuntime;
  #load?: Promise<void>;
  #applyOverrides!: (runtime: GraphCanvasRuntime) => void;
  readonly canvasDrawFrame = IDLE_FRAME as unknown as GraphCanvasRuntime['canvasDrawFrame'];
  readonly hoverFrame = IDLE_FRAME as unknown as GraphCanvasRuntime['hoverFrame'];
  canvasDrawPending = false;
  pickDirty = true;

  constructor(
    private readonly host: GraphHost,
    private readonly viewport: GraphViewport,
    private readonly scene: GraphScene,
    private readonly actions: GraphActions,
    private readonly messages: GraphMessages,
    private readonly canvasElement: () => HTMLCanvasElement | undefined,
  ) {
    const { proxy, applyPendingOverrides } = createLazySurfaceProxy<GraphCanvasSurface, GraphCanvasRuntime>(
      this,
      () => this.#runtime,
      CANVAS_OWN_KEYS,
      CANVAS_FALLBACK_METHODS,
    );
    this.#applyOverrides = applyPendingOverrides;
    return proxy;
  }

  pendingLoad(): Promise<void> | undefined {
    return this.host.view === '2d' && this.host.renderer === 'canvas' ? this.#load : undefined;
  }

  ensureLoaded(): Promise<void> {
    if (this.#runtime) return Promise.resolve();
    if (this.#load) return this.#load;
    const pending = graphChunks.canvas().then(({ GraphCanvasRuntime }) => {
      const runtime = new GraphCanvasRuntime(
        this.host,
        this.viewport,
        this.scene,
        this.actions,
        this.messages,
        this.canvasElement,
      );
      this.#applyOverrides(runtime);
      this.#runtime = runtime;
      if (this.host.isConnected && this.host.view === '2d' && this.host.renderer === 'canvas') {
        runtime.markCanvasDirty();
        this.host.requestUpdate('canvasModule', null);
      }
    }).finally(() => {
      if (this.#load === pending) this.#load = undefined;
    });
    this.#load = pending;
    return pending;
  }

  render(
    limitNotices: TemplateResult,
    hostOwnsGraphSemantics: boolean,
    graphLiveText: string,
  ): TemplateResult {
    if (this.#runtime) return this.#runtime.render(limitNotices, hostOwnsGraphSemantics, graphLiveText);
    // The lifecycle controller awaits the same load and shows its failure.
    this.ensureLoaded().catch(() => undefined);
    return html`<div part="base">${limitNotices}</div>`;
  }
}
