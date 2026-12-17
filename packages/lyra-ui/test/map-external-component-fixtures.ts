import { fixture, html, waitUntil } from '@open-wc/testing';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../src/components/lr-map.js';

export class OwnedMap {
  sourceWrites = 0;
  stateWrites: { source: string; sourceLayer?: string; id: string | number }[] = [];
  setFeatureState(target: { source: string; sourceLayer?: string; id: string | number }): void { this.stateWrites.push(target); }
  removeFeatureState(): void {}
  hits: unknown[] = [];
  static initialReady = false;
  static prepare: ((requirements: unknown) => Promise<void>) | undefined;
  readonly listeners = new Map<string, Set<(event: Record<string, unknown>) => void>>();
  readonly canvas = document.createElement('canvas');
  readonly sources = new Map<string, { setData: (data: unknown) => void; updateData: (data: unknown) => void }>();
  readonly layers = new Map<string, unknown>();
  readonly images = new Map<string, ImageData>();
  sourceDescriptors = new Map<string, unknown>();
  order: string[] = [];
  readonly paint = new Map<string, unknown>();
  ready = OwnedMap.initialReady;
  idle = false;
  synchronousStyle = true;
  removed = false;
  center = { lng: 0, lat: 0 };
  zoom = 2;
  constructor(readonly options: Record<string, unknown>) {}
  on(type: string, listener: (event: Record<string, unknown>) => void): this {
    const listeners = this.listeners.get(type) ?? new Set();
    this.listeners.set(type, listeners); listeners.add(listener); return this;
  }
  off(type: string, listener: (event: Record<string, unknown>) => void): this {
    this.listeners.get(type)?.delete(listener); return this;
  }
  once(type: string, listener: (event: Record<string, unknown>) => void): this {
    const run = (event: Record<string, unknown>) => { this.off(type, run); listener(event); };
    return this.on(type, run);
  }
  fire(type: string, event: Record<string, unknown> = {}): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener({ type, ...event });
  }
  private invalidate(): void {
    this.idle = false;
    queueMicrotask(() => {
      if (!this.ready || this.removed) return;
      this.idle = true;
      this.fire('idle');
    });
  }
  isStyleLoaded(): boolean { return this.ready; }
  loaded(): boolean { return this.idle; }
  isMoving(): boolean { return false; }
  getCanvas(): HTMLCanvasElement { return this.canvas; }
  getCenter() { return this.center; }
  getZoom(): number { return this.zoom; }
  setCenter(value: [number, number]): void { this.center = { lng: value[0], lat: value[1] }; this.invalidate(); }
  setZoom(value: number): void { this.zoom = value; this.invalidate(); }
  jumpTo(options: { center?: [number, number]; zoom?: number }): void {
    this.invalidate(); this.fire('movestart');
    if (options.center) this.setCenter(options.center);
    if (options.zoom !== undefined) this.setZoom(options.zoom);
    this.fire('moveend');
  }
  resize(): void {}
  remove(): void { this.removed = true; this.listeners.clear(); }
  setStyle(): this {
    this.sources.clear(); this.layers.clear(); this.images.clear(); this.sourceDescriptors.clear(); this.order = []; this.invalidate();
    this.ready = this.synchronousStyle;
    if (this.ready) this.fire('style.load');
    return this;
  }
  prepareFeatures(requirements: unknown): Promise<void> { return OwnedMap.prepare?.(requirements) ?? Promise.resolve(); }
  getSource(id: string) { return this.sources.get(id); }
  addSource(id: string, source: unknown): this {
    this.sourceWrites++; this.sourceDescriptors.set(id, source); this.invalidate();
    const update = (values: Record<string, unknown>): void => {
      this.sourceDescriptors.set(id, { ...this.sourceDescriptors.get(id) as Record<string, unknown>, ...values }); this.invalidate();
    };
    const native = { setData: (data: unknown) => { update({ data }); }, updateData: () => { this.invalidate(); },
      setCoordinates: (coordinates: unknown) => { update({ coordinates }); },
      updateImage: (image: Record<string, unknown>) => { update(image); },
      play: () => { update({ animate: true }); }, pause: () => { update({ animate: false }); } };
    this.sources.set(id, native); return this;
  }
  removeSource(id: string): this { this.sources.delete(id); return this; }
  getLayer(id: string): unknown { return this.layers.get(id); }
  addLayer(layer: { id: string }, before?: string): this { this.layers.set(layer.id, structuredClone(layer)); this.order.splice(before ? this.order.indexOf(before) : this.order.length, 0, layer.id); return this; }
  removeLayer(id: string): this { this.layers.delete(id); this.order = this.order.filter(value => value !== id); return this; }
  setPaintProperty(id: string, key: string, value: unknown): this { this.paint.set(`${id}:${key}`, value); return this; }
  getPaintProperty(id: string, key: string): unknown { return this.paint.get(`${id}:${key}`); }
  getLayoutProperty(): unknown { return undefined; }
  setLayoutProperty(id: string, key: string, value: unknown): this {
    const layer = this.layers.get(id) as Record<string, unknown>;
    const layout = (layer['layout'] ??= {}) as Record<string, unknown>;
    if (value === null) delete layout[key]; else layout[key] = value;
    return this;
  }
  setFilter(id: string, value: unknown): this {
    const layer = this.layers.get(id) as Record<string, unknown>;
    if (value === null) delete layer['filter']; else layer['filter'] = value;
    return this;
  }
  setLayerZoomRange(id: string, minzoom: number, maxzoom: number): this {
    Object.assign(this.layers.get(id) as object, { minzoom, maxzoom }); return this;
  }
  repaints = 0;
  triggerRepaint(): void { this.repaints++; }
  getStyle() { return { layers: this.order.map(id => ({ id })) }; }
  moveLayer(id: string, before?: string): void { this.order = this.order.filter(value => value !== id); this.order.splice(before ? this.order.indexOf(before) : this.order.length, 0, id); }
  hasImage(id: string): boolean { return this.images.has(id); }
  addImage(id: string, pixels: ImageData): void { this.images.set(id, pixels); }
  updateImage(id: string, pixels: ImageData): void { this.images.set(id, pixels); }
  removeImage(id: string): void { this.images.delete(id); }
  queryRenderedFeatures(): unknown[] { return this.hits; }
}

export const originalObserver = window.IntersectionObserver;

export const originalContext = HTMLCanvasElement.prototype.getContext;

export const POINTS = { type: 'FeatureCollection' as const, features: [
  { type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: [1, 2] } },
] };

export async function mount(configure?: (element: LyraMap) => void) {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: OwnedMap });
  configure?.(element); wrapper.append(element);
  await waitUntil(() => element.map !== undefined, 'map did not initialize');
  await element.updateComplete;
  return { element, peer: element.map as unknown as OwnedMap, wrapper };
}

export async function load(element: LyraMap, peer: OwnedMap) {
  peer.ready = true; peer.fire('load'); await element.whenStyleReady();
}
