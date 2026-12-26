import { html, type TemplateResult } from 'lit';
import { createLazySurfaceProxy } from './graph-lazy-proxy.js';
import type { GraphActions } from './graph-actions.js';
import { graphChunks } from './graph-chunks.js';
import type { GraphHost, GraphMessages } from './graph-host.js';
import type { GraphScene } from './graph-scene.js';
import type { GraphSvgRuntime } from './graph-svg-runtime.js';
import type { GraphViewport } from './graph-viewport.js';

const SVG_OWN_KEYS: ReadonlySet<PropertyKey> = new Set([
  'ensureLoaded',
  'pendingLoad',
  'render',
]);
const SVG_FALLBACK_METHODS: ReadonlySet<PropertyKey> = new Set([
  'applyInteractions',
  'releaseDetachedDom',
  'tick',
  'updateFocusHalo',
  'updateEdgeLabelZoomGate',
  'updateNodeLabelZoomGate',
]);

// oxlint-disable-next-line typescript/no-unsafe-declaration-merging -- createLazySurfaceProxy() supplies the merged members from the lazy runtime.
export interface GraphSvgSurface extends Omit<GraphSvgRuntime, 'render'> {}

/** Lightweight eager facade that loads the 2D SVG renderer only when `view="2d" renderer="svg"` is active. */
// oxlint-disable-next-line typescript/no-unsafe-declaration-merging -- createLazySurfaceProxy() supplies the merged members from the lazy runtime.
export class GraphSvgSurface {
  #runtime?: GraphSvgRuntime;
  #load?: Promise<void>;
  #applyOverrides!: (runtime: GraphSvgRuntime) => void;

  constructor(
    private readonly host: GraphHost,
    private readonly viewport: GraphViewport,
    private readonly scene: GraphScene,
    private readonly actions: GraphActions,
    private readonly messages: GraphMessages,
  ) {
    const { proxy, applyPendingOverrides } = createLazySurfaceProxy<GraphSvgSurface, GraphSvgRuntime>(
      this,
      () => this.#runtime,
      SVG_OWN_KEYS,
      SVG_FALLBACK_METHODS,
    );
    this.#applyOverrides = applyPendingOverrides;
    return proxy;
  }

  pendingLoad(): Promise<void> | undefined {
    return this.host.view === '2d' && this.host.renderer === 'svg' ? this.#load : undefined;
  }

  ensureLoaded(): Promise<void> {
    if (this.#runtime) return Promise.resolve();
    if (this.#load) return this.#load;
    const pending = graphChunks.svg().then(({ GraphSvgRuntime }) => {
      const runtime = new GraphSvgRuntime(
        this.host,
        this.viewport,
        this.scene,
        this.actions,
        this.messages,
      );
      this.#applyOverrides(runtime);
      this.#runtime = runtime;
      if (this.host.isConnected && this.host.view === '2d' && this.host.renderer === 'svg') {
        this.host.requestUpdate('svgModule', null);
      }
    }).finally(() => {
      if (this.#load === pending) this.#load = undefined;
    });
    this.#load = pending;
    return pending;
  }

  render(limitNotices: TemplateResult, hostOwnsGraphSemantics: boolean): TemplateResult {
    if (this.#runtime) return this.#runtime.render(limitNotices, hostOwnsGraphSemantics);
    // The lifecycle controller awaits the same load and shows its failure.
    this.ensureLoaded().catch(() => undefined);
    return html`<div part="base">${limitNotices}</div>`;
  }
}
