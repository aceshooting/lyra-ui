import type { LyraGraphNodeMesh } from './graph-node-renderer.js';
import { createEngine3dLoader, type Engine3dHost, type Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import { engine3dFailureReason, webgl2Available, type Engine3dFallbackReason } from '../../../internal/engine-3d.js';
import { tag } from '../../../internal/prefix.js';

const loader = createEngine3dLoader({ entry: 'graph', tag: tag('graph'), load: () => import('@aceshooting/lyra-3d/graph') });
const gl2Loader = createEngine3dLoader({ entry: 'graph-gl2', tag: tag('graph'), load: () => import('@aceshooting/lyra-3d/graph-gl2') });
export interface GraphComponentEngine extends Engine3dInstance { setAppearance(appearance: unknown): void; setNodeMeshes?(meshes: readonly (LyraGraphNodeMesh | null)[] | undefined): void; setGlow?(enabled: boolean): Promise<void>; }
export interface GraphEngineRequest {
  readonly preference: unknown;
  /** True only for an eligible local-data 3D view. Source authority remains with the component. */
  readonly eligible: boolean;
  readonly visible: boolean;
  /** True when custom 3D triangle node meshes or Three.js post-processing glow are requested. */
  readonly needsThree?: boolean;
  readonly container: HTMLElement;
  readonly host: Engine3dHost;
  readonly failure: (reason: Engine3dFallbackReason) => void;
}
export interface GraphEngineAdapterServices {
  readonly create?: () => Promise<Engine3dInstance | null>;
  readonly available?: () => boolean;
}
/** Owns a replaceable optional engine; semantic state and fallback presentation stay with the host. */
export class GraphEngineAdapter {
  private generation = 0;
  private engine?: Engine3dInstance;
  private activeGl2 = false;
  private readonly disposed = new WeakSet<Engine3dInstance>();
  constructor(private readonly services: GraphEngineAdapterServices = {}) {}
  get usingDefaultGl2(): boolean { return this.activeGl2; }
  private release(engine: Engine3dInstance): void {
    if (this.disposed.has(engine)) return;
    this.disposed.add(engine);
    try { engine.dispose(); } catch { /* Ownership ends even when the peer cannot dispose. */ }
  }
  close(): void { this.generation++; this.activeGl2 = false; const previous = this.engine; this.engine = undefined; if (previous) this.release(previous); }
  async open(request: GraphEngineRequest): Promise<GraphComponentEngine | null> {
    this.close(); const generation = this.generation;
    if (request.preference !== 'webgl' || !request.eligible || !request.visible) return null;
    const available = this.services.available
      ? this.services.available()
      : webgl2Available(() => request.container.ownerDocument.createElement('canvas'));
    if (generation !== this.generation) return null;
    if (!available) { request.failure('unsupported'); return null; }
    const useGl2 = !this.services.create && !request.needsThree;
    let engine: Engine3dInstance | null;
    try { engine = await (this.services.create ?? (() => (useGl2 ? gl2Loader : loader).create()))(); }
    catch { if (generation === this.generation) request.failure('unavailable'); return null; }
    if (generation !== this.generation) { if (engine) this.release(engine); return null; }
    if (!engine) { request.failure('unavailable'); return null; }
    let appearance = false; try { appearance = typeof (engine as Partial<GraphComponentEngine>).setAppearance === 'function'; } catch { /* Invalid optional companion capability. */ }
    if (generation !== this.generation) { this.release(engine); return null; }
    if (!appearance) { this.release(engine); request.failure('unavailable'); return null; }
    this.engine = engine;
    this.activeGl2 = useGl2;
    const current = () => generation === this.generation && this.engine === engine;
    let callbackThrew = false; let callbackError: unknown;
    const invoke = (action: () => void) => { if (!current()) return; try { action(); } catch (error) { callbackThrew = true; callbackError = error; throw error; } };
    const host: Engine3dHost = {
      hover: (item) => { invoke(() => request.host.hover(item)); },
      pick: (item, modifiers) => { invoke(() => request.host.pick(item, modifiers)); },
      camera: (camera) => { invoke(() => request.host.camera(camera)); },
      lost: (reason, detail) => { invoke(() => request.host.lost(reason, detail)); },
      restored: () => { invoke(() => request.host.restored?.()); },
      rendering: (info) => { invoke(() => request.host.rendering?.(info)); },
      progress: (loaded, total) => { invoke(() => request.host.progress?.(loaded, total)); },
    };
    try { await engine.mount(request.container, host); }
    catch (error) {
      const active = current(); if (active) { this.engine = undefined; this.generation++; }
      this.release(engine); if (callbackThrew && Object.is(error, callbackError)) throw error;
      if (active) request.failure(engine3dFailureReason(error)); return null;
    }
    if (!current()) { this.release(engine); return null; }
    return engine as GraphComponentEngine;
  }
}
