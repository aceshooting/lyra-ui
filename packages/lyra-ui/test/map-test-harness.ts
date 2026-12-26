import { fixture, html, waitUntil } from '@open-wc/testing';
import { installMapEnvironment } from './map-environment.js';
import {
  ControlMapEngine,
  FakeAttributionControl,
  FakeGeolocateControl,
  FakeMapControl,
} from './map-control-engine.js';
import '../src/components/lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../src/components/lr-map.js';

export {
  ControlMapEngine,
  FakeAttributionControl,
  FakeGeolocateControl,
  FakeMapControl,
};

/**
 * Replaces `HTMLCanvasElement.prototype.getContext` so `'webgl2'` resolves to `webgl2Result`
 * (an empty object by default) while delegating all other context IDs to the original method.
 * Returns an idempotent restore function that puts back the exact original property descriptor.
 */
export function installWebgl2Stub(webgl2Result: unknown = {}): () => void {
  const canvas = HTMLCanvasElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(canvas, 'getContext');
  const original = canvas.getContext;
  let restored = false;
  Object.defineProperty(canvas, 'getContext', {
    configurable: true,
    writable: true,
    value(this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
      return id === 'webgl2' ? webgl2Result : original.call(this, id as never, ...(rest as []));
    },
  });
  return () => {
    if (restored) return;
    restored = true;
    if (descriptor) Object.defineProperty(canvas, 'getContext', descriptor);
    else canvas.getContext = original;
  };
}

/**
 * Replaces `window.IntersectionObserver` with `value` (`undefined` by default) and returns an
 * idempotent restore function that restores the exact original descriptor or removes the property.
 */
export function stubIntersectionObserver(value: unknown = undefined): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  let restored = false;
  Object.defineProperty(window, 'IntersectionObserver', {
    configurable: true,
    writable: true,
    value,
  });
  return () => {
    if (restored) return;
    restored = true;
    if (descriptor) Object.defineProperty(window, 'IntersectionObserver', descriptor);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  };
}

/**
 * Captures the current `location.href` and `history.state` and returns an idempotent restore
 * function that resets them via `history.replaceState`.
 */
export function preserveHistoryState(): () => void {
  const originalUrl = location.href;
  const originalState: unknown = history.state;
  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    history.replaceState(originalState, '', originalUrl);
  };
}

export interface MapTestEnvOptions {
  /** Stub `HTMLCanvasElement.prototype.getContext('webgl2')`. Set `false` to skip; pass a value (e.g. `null`) to customize the return value. Defaults to `{}`. */
  readonly webgl2?: boolean | unknown;
  /** Stub `window.IntersectionObserver`. Set `false` to skip; pass a constructor to install a custom observer. Defaults to `undefined`. */
  readonly intersectionObserver?: boolean | unknown;
  /** Capture and restore `location.href` and `history.state` on restore. Defaults to `false`. */
  readonly preserveHistory?: boolean;
}

/**
 * Installs standard map test environment stubs (WebGL2 context, IntersectionObserver, and optional
 * URL/history snapshot) and returns an idempotent `restore()` function.
 */
export function installMapTestEnv(options: MapTestEnvOptions = {}): () => void {
  const cleanups: Array<() => void> = [];
  const useDefaultWebgl2 = options.webgl2 === undefined || options.webgl2 === true;
  const useDefaultObserver = options.intersectionObserver === undefined || options.intersectionObserver === true;

  if (useDefaultWebgl2 && useDefaultObserver) {
    cleanups.push(installMapEnvironment());
  } else {
    if (options.webgl2 !== false) {
      cleanups.push(installWebgl2Stub(useDefaultWebgl2 ? {} : options.webgl2));
    }
    if (options.intersectionObserver !== false) {
      cleanups.push(stubIntersectionObserver(useDefaultObserver ? undefined : options.intersectionObserver));
    }
  }
  if (options.preserveHistory) {
    cleanups.push(preserveHistoryState());
  }

  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    for (let index = cleanups.length - 1; index >= 0; index -= 1) {
      cleanups[index]!();
    }
  };
}

/** Controllable `IntersectionObserver` double for visibility-gated map initialization suites. */
export class ControlledIntersectionObserver {
  target?: Element;
  readonly targets = new Set<Element>();
  disconnected = false;
  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {}
  observe(target: Element): void {
    this.target = target;
    this.targets.add(target);
  }
  unobserve(target: Element): void {
    this.targets.delete(target);
  }
  disconnect(): void {
    this.disconnected = true;
    this.targets.clear();
  }
  emit(isIntersecting: boolean, target: Element | undefined = this.target): void {
    if (!target) return;
    this.callback(
      [{ target, isIntersecting } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
  admit(target: Element | undefined = this.target): void {
    this.emit(true, target);
  }
}

export interface ControlledObserverHarness {
  readonly instances: ControlledIntersectionObserver[];
  readonly Observer: new (callback: IntersectionObserverCallback, options?: IntersectionObserverInit) => ControlledIntersectionObserver;
  install(): () => void;
}

/** Creates an isolated `ControlledIntersectionObserver` class and instance log for one suite. */
export function createControlledIntersectionObserver(): ControlledObserverHarness {
  const instances: ControlledIntersectionObserver[] = [];
  class ScopedObserver extends ControlledIntersectionObserver {
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      super(callback, options);
      instances.push(this);
    }
  }
  return {
    instances,
    Observer: ScopedObserver,
    install: () => stubIntersectionObserver(ScopedObserver),
  };
}

/**
 * Extended `ControlMapEngine` double with static `beforeGetCenter` hook, recorded `queryPoint`,
 * and opt-in microtask idle scheduling (`autoIdle = false` by default so readiness/idle tests
 * control `peer.fire('idle')` explicitly).
 */
export class HarnessControlMap extends ControlMapEngine {
  static beforeGetCenter: (() => void) | undefined;
  queryPoint?: unknown;
  autoIdle = false;

  override getCenter() {
    (this.constructor as typeof HarnessControlMap).beforeGetCenter?.();
    return super.getCenter();
  }

  override triggerRepaint(): void {
    if (this.autoIdle) super.triggerRepaint();
  }

  override addSource(id: string, source?: unknown): this {
    if (this.autoIdle) return super.addSource(id, source);
    this.sourceDescriptors.set(id, source);
    this.idle = false;
    this.sources.set(id, {
      setData: () => { this.idle = false; },
      updateData: () => { this.idle = false; },
    });
    this.afterAddSource?.();
    return this;
  }

  override removeSource(id: string): this {
    if (this.autoIdle) return super.removeSource(id);
    this.beforeRemoveSource?.(id);
    this.sources.delete(id);
    this.sourceDescriptors.delete(id);
    return this;
  }

  override addLayer(layer: { id: string }, before?: string): this {
    if (this.autoIdle) return super.addLayer(layer, before);
    this.layers.set(layer.id, layer);
    this.order.splice(before ? this.order.indexOf(before) : this.order.length, 0, layer.id);
    return this;
  }

  override removeLayer(id: string): this {
    if (this.autoIdle) return super.removeLayer(id);
    this.layers.delete(id);
    this.order = this.order.filter((value) => value !== id);
    return this;
  }

  override queryRenderedFeatures(point: unknown, options: { layers: readonly string[] }): unknown[] {
    this.queryPoint = point;
    return super.queryRenderedFeatures(point, options);
  }
}

export type CornerControlLike = FakeMapControl & { onAdd?(): HTMLElement; onRemove?(): void };

/**
 * `ControlMapEngine` double that populates a realistic `.maplibregl-control-container` DOM tree
 * (navigation group, geolocate button, scale bar, and attribution disclosure) inside the map
 * container. Subclasses can override static flags to tailor the fixture chrome.
 */
export class ChromeControlMap extends ControlMapEngine {
  static attributionOpen = false;
  static includeZoomOut = true;
  static compassTransform = '';
  static scaleWidth = '51px';
  static scaleLabel = '10 km';
  static attributionInnerHtml = '<a href="https://example.com/credits">Credits</a>';
  static appendAddedControls = false;

  readonly chrome = document.createElement('div');

  constructor(options: Record<string, unknown>) {
    super(options);
    const ctor = this.constructor as typeof ChromeControlMap;
    const container = options['container'] as HTMLElement;
    this.chrome.className = 'maplibregl-control-container';

    const topLeft = document.createElement('div');
    topLeft.className = 'maplibregl-ctrl-top-left';
    const topRight = document.createElement('div');
    topRight.className = 'maplibregl-ctrl-top-right';

    const bottomLeft = document.createElement('div');
    bottomLeft.className = 'maplibregl-ctrl-bottom-left';
    const scale = document.createElement('div');
    scale.className = 'maplibregl-ctrl maplibregl-ctrl-scale';
    scale.style.width = ctor.scaleWidth;
    scale.textContent = ctor.scaleLabel;
    bottomLeft.append(scale);

    const bottomRight = document.createElement('div');
    bottomRight.className = 'maplibregl-ctrl-bottom-right';
    const navGroup = document.createElement('div');
    navGroup.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    const navNames = ctor.includeZoomOut
      ? (['zoom-in', 'zoom-out', 'compass'] as const)
      : (['zoom-in', 'compass'] as const);
    for (const name of navNames) {
      const button = document.createElement('button');
      button.className = `maplibregl-ctrl-${name}`;
      const icon = document.createElement('span');
      icon.className = 'maplibregl-ctrl-icon';
      if (name === 'compass' && ctor.compassTransform) icon.style.transform = ctor.compassTransform;
      button.append(icon);
      navGroup.append(button);
    }

    const geoGroup = document.createElement('div');
    geoGroup.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    const geoButton = document.createElement('button');
    geoButton.className = 'maplibregl-ctrl-geolocate';
    const geoIcon = document.createElement('span');
    geoIcon.className = 'maplibregl-ctrl-icon';
    geoButton.append(geoIcon);
    geoGroup.append(geoButton);

    const attrib = document.createElement('details');
    attrib.className = ctor.attributionOpen
      ? 'maplibregl-ctrl maplibregl-ctrl-attrib maplibregl-compact maplibregl-compact-show'
      : 'maplibregl-ctrl maplibregl-ctrl-attrib maplibregl-compact';
    if (ctor.attributionOpen) attrib.open = true;
    const summary = document.createElement('summary');
    summary.className = 'maplibregl-ctrl-attrib-button';
    const inner = document.createElement('div');
    inner.className = 'maplibregl-ctrl-attrib-inner';
    inner.innerHTML = ctor.attributionInnerHtml;
    attrib.append(summary, inner);

    bottomRight.append(navGroup, geoGroup, attrib);
    this.chrome.append(topLeft, topRight, bottomLeft, bottomRight);
    container.append(this.canvas, this.chrome);
  }

  override addControl(control: CornerControlLike, position = 'bottom-right'): void {
    super.addControl(control);
    if ((this.constructor as typeof ChromeControlMap).appendAddedControls) {
      const item = control.onAdd?.();
      if (item) this.chrome.querySelector(`.maplibregl-ctrl-${position}`)?.append(item);
    }
  }

  override removeControl(control: CornerControlLike): void {
    if ((this.constructor as typeof ChromeControlMap).appendAddedControls) {
      control.onRemove?.();
    }
    super.removeControl(control);
  }
}

/**
 * Scripted MapLibre-compatible peer implementing `projection` and `terrain` style properties plus
 * optional control mounting, for scene configuration and scene control component suites.
 */
export class ScenePeerMap {
  readonly canvas = document.createElement('canvas');
  readonly listeners = new Map<string, Set<() => void>>();
  readonly roots = new Map<object, HTMLElement>();
  readonly writes: string[] = [];
  readonly preparations: unknown[] = [];
  ready = false;
  removed = false;
  gate?: Promise<void>;
  deferStyle = false;
  pendingStyle?: Record<string, unknown>;
  style: Record<string, unknown>;
  projection: unknown;
  terrain: unknown;

  constructor(options: { style: Record<string, unknown>; container?: HTMLElement }) {
    options.container?.append(this.canvas);
    this.style = options.style;
    this.projection = this.style['projection'];
    this.terrain = this.style['terrain'] ?? null;
  }

  addControl(control: { onAdd(map: ScenePeerMap): HTMLElement }): this {
    const root = control.onAdd(this);
    this.roots.set(control, root);
    this.canvas.parentNode?.append(root);
    return this;
  }

  removeControl(control: { onRemove?(): void }): this {
    this.roots.get(control)?.remove();
    this.roots.delete(control);
    control.onRemove?.();
    return this;
  }

  getContainer(): HTMLElement { return this.canvas.parentElement!; }
  on(type: string, listener: () => void): this {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
    return this;
  }
  off(type: string, listener: () => void): this { this.listeners.get(type)?.delete(listener); return this; }
  once(type: string, listener: () => void): this {
    const run = () => { this.off(type, run); listener(); };
    return this.on(type, run);
  }
  fire(type: string): void { for (const listener of [...(this.listeners.get(type) ?? [])]) listener(); }
  getCanvas(): HTMLCanvasElement { return this.canvas; }
  getCenter() { return { lng: 0, lat: 0 }; }
  getZoom(): number { return 2; }
  setCenter(): void {}
  setZoom(): void {}
  resize(): void {}
  isStyleLoaded(): boolean { return this.ready; }
  loaded(): boolean { return this.ready; }
  isMoving(): boolean { return false; }
  getStyle(): Record<string, unknown> { return { ...this.style, projection: this.projection, terrain: this.terrain }; }
  getProjection(): unknown { return this.projection; }
  getTerrain(): unknown { return this.terrain; }
  setProjection(value: unknown): this { this.writes.push('projection'); this.projection = value; return this; }
  setTerrain(value: unknown): this { this.writes.push('terrain'); this.terrain = value; return this; }
  prepareFeatures(value: unknown): Promise<void> { this.preparations.push(value); return this.gate ?? Promise.resolve(); }
  getSource(): undefined { return undefined; }
  getLayer(): undefined { return undefined; }
  queryRenderedFeatures(): unknown[] { return []; }
  remove(): void { this.removed = true; this.listeners.clear(); }
  setStyle(value: Record<string, unknown>): this {
    if (this.deferStyle) { this.ready = false; this.pendingStyle = value; return this; }
    this.style = value;
    this.projection = value['projection'];
    this.terrain = value['terrain'] ?? null;
    this.ready = true;
    this.fire('style.load');
    return this;
  }
}

/** Builds a `loadLibrary` factory returning a scripted MapLibre-compatible module object. */
export function createControlMapLibrary(
  MapClass: new (options: Record<string, unknown>) => unknown = ControlMapEngine,
  overrides: Record<string, unknown> = {},
): () => Promise<Record<string, unknown>> {
  return async () => ({
    Map: MapClass,
    NavigationControl: FakeMapControl,
    ScaleControl: FakeMapControl,
    GeolocateControl: FakeGeolocateControl,
    AttributionControl: FakeAttributionControl,
    ...overrides,
  });
}

export interface MountControlMapOptions<TMap> {
  readonly mapClass?: new (options: Record<string, unknown>) => TMap;
  readonly library?: Record<string, unknown>;
  readonly configure?: (element: LyraMap) => void;
  readonly inlineSize?: string;
  readonly blockSize?: string;
  readonly wrapperInlineSize?: string;
  readonly wrapperBlockSize?: string;
  readonly initialization?: LyraMap['initialization'];
  readonly controls?: LyraMap['controls'];
  readonly fireLoad?: boolean;
}

export interface MountedControlMap<TMap> {
  readonly element: LyraMap;
  readonly peer: TMap;
  readonly wrapper: HTMLDivElement;
  readonly root: ShadowRoot;
}

/**
 * Mounts an `<lr-map>` wired to a scripted engine class, waits for engine construction and Lit
 * update completion, and optionally fires `'load'` + awaits `whenStyleReady()`.
 */
export async function mountControlMap<TMap = ControlMapEngine>(
  options: MountControlMapOptions<TMap> = {},
): Promise<MountedControlMap<TMap>> {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  if (options.wrapperInlineSize) wrapper.style.inlineSize = options.wrapperInlineSize;
  if (options.wrapperBlockSize) wrapper.style.blockSize = options.wrapperBlockSize;
  const element = document.createElement('lr-map') as LyraMap;
  element.engine = 'maplibre';
  element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  if (options.inlineSize) element.style.inlineSize = options.inlineSize;
  if (options.blockSize) element.style.blockSize = options.blockSize;
  if (options.initialization !== undefined) element.initialization = options.initialization;
  if (options.controls !== undefined) element.controls = options.controls;
  const MapCtor = (options.mapClass ?? ControlMapEngine) as new (opts: Record<string, unknown>) => unknown;
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = createControlMapLibrary(
    MapCtor,
    options.library,
  );
  options.configure?.(element);
  wrapper.append(element);
  await waitUntil(() => element.map !== undefined);
  await element.updateComplete;
  const peer = element.map as unknown as TMap;
  if (options.fireLoad) {
    (peer as unknown as { fire(type: string): void }).fire('load');
    await element.updateComplete;
    await element.whenStyleReady();
  }
  return { element, peer, wrapper, root: element.shadowRoot! };
}
