import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap, type LyraMapChoroplethLayer } from '../../lr-map.js';
import { admitMapOverlays } from './map-overlay-admission.js';
import { loadMapFeatureStateRuntime } from './map-feature-loader.js';

class OwnedMap {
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

const originalObserver = window.IntersectionObserver;
const originalContext = HTMLCanvasElement.prototype.getContext;
const POINTS = { type: 'FeatureCollection' as const, features: [
  { type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: [1, 2] } },
] };

async function mount(configure?: (element: LyraMap) => void) {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: OwnedMap });
  configure?.(element); wrapper.append(element);
  await waitUntil(() => element.map !== undefined, 'map did not initialize');
  await element.updateComplete;
  return { element, peer: element.map as unknown as OwnedMap, wrapper };
}

async function load(element: LyraMap, peer: OwnedMap) {
  peer.ready = true; peer.fire('load'); await element.whenStyleReady();
}

describe('lr-map external data layers and labels', () => {
  // Exercises the steady state after the on-demand runtime has loaded; map-lazy-runtimes.test.ts covers the loading itself.
  before(() => loadMapFeatureStateRuntime());
  beforeEach(() => {
    OwnedMap.initialReady = false; OwnedMap.prepare = undefined;
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, writable: true,
      value(this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        return id === 'webgl2' ? {} : originalContext.call(this, id as never, ...(rest as []));
      } });
  });
  afterEach(() => {
    fixtureCleanup();
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: originalObserver });
    HTMLCanvasElement.prototype.getContext = originalContext;
  });

  for (const successor of ['static', 'animated', 'removed', 'replacement'] as const) {
    it(`finishes a canvas redraw superseded by a ${successor} source without pausing a newer animation`, async () => {
      const row = { kind: 'canvas' as const, sourceId: 'canvas', canvas: document.createElement('canvas'),
        coordinates: [[0, 1], [1, 1], [1, 0], [0, 0]] as const, animate: false, redrawRevision: 0 };
      const { element, peer } = await mount(el => { el.dataLayers = [row]; });
      await load(element, peer); await element.whenIdle();
      const id = [...peer.sources.keys()][0]!;
      const source = peer.sources.get(id)! as unknown as { play(): void; pause(): void };
      const play = source.play.bind(source), pause = source.pause.bind(source);
      let plays = 0, pauses = 0;
      source.play = () => {
        play(); plays++;
        if (plays !== 1) return;
        element.dataLayers = successor === 'removed' ? [] : [{ ...row, redrawRevision: 2,
          animate: successor === 'animated',
          canvas: successor === 'replacement' ? document.createElement('canvas') : row.canvas }];
      };
      source.pause = () => { pauses++; pause(); };
      element.dataLayers = [{ ...row, redrawRevision: 1 }];
      await element.updateComplete;
      await waitUntil(() => plays > 0, 'the requested redraw must call native play');
      await element.updateComplete; await element.whenIdle();
      expect(peer.removed).to.equal(false);
      expect(element.map !== undefined).to.equal(true);
      expect(pauses > 0).to.equal(successor === 'static' || successor === 'replacement');
      expect([...peer.sources.keys()].sort()).to.deep.equal(successor === 'removed' ? [] : [id, `${id}-hit-source`].sort());
      if (successor !== 'removed') {
        expect(Object.is(peer.sources.get(id), source)).to.equal(successor !== 'replacement');
        const descriptor = peer.sourceDescriptors.get(id) as { animate: boolean; canvas: HTMLCanvasElement };
        expect(descriptor.animate).to.equal(successor === 'animated');
        expect(descriptor.canvas === row.canvas).to.equal(successor !== 'replacement');
      }
    });
  }

  it('updates every GeoJSON member range without replacing the source or layers', async () => {
    const row = { sourceId: 'bounded', geojson: POINTS, minZoom: 3, maxZoom: 9 };
    const { element, peer } = await mount(el => { el.dataLayers = [row]; });
    await load(element, peer); await element.whenIdle();
    const sources = [...peer.sources.values()], layers = [...peer.layers.values()];
    expect(layers.length).to.equal(3);
    for (const layer of layers) expect(layer).to.include({ minzoom: 3, maxzoom: 9 });
    element.dataLayers = [{ ...row, minZoom: 5, maxZoom: 5 }];
    await element.updateComplete; await element.whenIdle();
    expect([...peer.sources.values()][0] === sources[0]).to.equal(true);
    expect([...peer.layers.values()].every((layer, index) => layer === layers[index])).to.equal(true);
    for (const layer of peer.layers.values()) expect(layer).to.include({ minzoom: 5, maxzoom: 5 });
    element.dataLayers = [{ sourceId: row.sourceId, geojson: POINTS }];
    await element.updateComplete; await element.whenIdle();
    for (const layer of peer.layers.values()) expect(layer).to.include({ minzoom: 0, maxzoom: 24 });
  });

  for (const rejectBudget of [false, true]) {
    it(`${rejectBudget ? 'disposes refused' : 'accepts'} large local image preparation before generated writes`, async () => {
      const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 448;
      const pixels = new ImageData(canvas.width, canvas.height); let seed = 0x12345678;
      for (let index = 0; index < pixels.data.length; index++) {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; pixels.data[index] = seed >>> 24;
      }
      canvas.getContext('2d')!.putImageData(pixels, 0, 0);
      const input = canvas.toDataURL('image/png');
      expect(input.length).to.be.greaterThan(1_048_576);
      expect(atob(input.split(',')[1]!).length).to.be.at.most(1_048_576);
      const { element, peer } = await mount(el => { el.dataLayers = [{ sourceId: 'geo', geojson: POINTS }]; });
      await load(element, peer); await element.whenIdle();
      const writes = peer.sourceWrites, sources = [...peer.sources.values()], order = [...peer.order];
      const create = URL.createObjectURL, revoke = URL.revokeObjectURL;
      const created: string[] = [], revoked: string[] = [];
      try {
        URL.createObjectURL = value => { const url = create.call(URL, value); created.push(url); return url; };
        URL.revokeObjectURL = url => { revoked.push(url); revoke.call(URL, url); };
        if (rejectBudget) element.overlays = { sources: [], layers: [{ layer: { id: 'large', type: 'background', metadata: { text: 'x'.repeat(1_048_500) } } }] };
        element.dataLayers = [{ sourceId: 'replacement', geojson: POINTS },
          { kind: 'image', sourceId: 'image', url: input, coordinates: [[-10, 10], [10, 10], [10, -10], [-10, -10]] }];
        await element.updateComplete;
        try { await element.whenIdle(); } catch { if (!rejectBudget) throw new Error('Valid prepared image was rejected.'); }
        expect(created.length).to.be.greaterThan(0);
        if (rejectBudget) {
          expect(peer.sourceWrites).to.equal(writes); expect(peer.order).to.deep.equal(order);
          expect([...peer.sources.values()].every((value, index) => value === sources[index])).to.equal(true);
          expect(created.every(url => revoked.includes(url))).to.equal(true);
        } else {
          const image = [...peer.sourceDescriptors.values()].find(value => (value as Record<string, unknown>)['type'] === 'image') as Record<string, unknown>;
          expect((image['url'] as string).startsWith('blob:')).to.equal(true);
          expect(revoked.includes(image['url'] as string)).to.equal(false);
        }
      } finally { element.remove(); URL.createObjectURL = create; URL.revokeObjectURL = revoke; }
    });
  }

  it('installs catalog images before icon-only vector symbols without glyphs', async () => {
    const { element, peer } = await mount(); await load(element, peer);
    // An empty style reaches native idle without a source mutation to drive the fake peer.
    peer.idle = true; peer.fire('idle'); await element.whenIdle();
    const add = peer.addLayer.bind(peer); let readyAtAdd = false;
    peer.addLayer = (layer, before) => {
      if ((layer as { type?: string }).type === 'symbol') readyAtAdd = peer.hasImage('pin');
      return add(layer, before);
    };
    element.images = [{ id: 'pin', width: 8, height: 8, pixelRatio: 1, sdf: true,
      source: { kind: 'svg', markup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3" fill="black"/></svg>' } }];
    element.dataLayers = [{ kind: 'vector', sourceId: 'icons', source: { url: 'https://example.test/vector.json' },
      sourceLayer: 'points', render: 'symbol', layout: { 'icon-image': 'pin' }, paint: { 'icon-color': '#123456' } }];
    await element.updateComplete; await element.whenIdle();
    expect(readyAtAdd).to.equal(true); expect(peer.removed).to.equal(false);
    const symbol = [...peer.layers.values()].find(value => (value as { type?: string }).type === 'symbol') as Record<string, unknown>;
    expect(symbol !== undefined).to.equal(true);
    expect(Object.hasOwn(symbol['layout'] as object, 'text-field')).to.equal(false);
  });

  it('resolves only typed vector color outputs and retains source identity across style omission', async () => {
    const row = { kind: 'vector' as const, sourceId: 'roads', source: { url: 'https://example.test/vector.json' }, sourceLayer: 'roads', render: 'line' as const };
    const { element, peer } = await mount(el => {
      el.style.setProperty('--route-color', '#123456');
      el.dataLayers = [{ ...row, paint: { 'line-color': ['match', ['get', 'var(--field)'], 'var(--label)', 'var(--route-color)', '#abcdef'], 'line-width': 4 },
        layout: { 'line-cap': 'round' as const }, filter: ['has', 'var(--filter-field)'] }];
    });
    await load(element, peer); await element.whenIdle();
    const [id, source] = [...peer.sources][0]!;
    const layer = peer.getLayer(`${id}-render`) as Record<string, unknown>;
    const paint = layer['paint'] as Record<string, unknown>;
    const color = JSON.stringify(paint['line-color']);
    expect(color).to.include('var(--field)'); expect(color).to.include('var(--label)');
    expect(color).not.to.include('var(--route-color)');
    expect(JSON.stringify(layer['filter'])).to.include('var(--filter-field)');
    element.dataLayers = [row]; await element.updateComplete; await element.whenIdle();
    expect(peer.getSource(id) === source).to.equal(true);
    expect(peer.getLayer(`${id}-render`) === layer).to.equal(true);
    expect(Object.hasOwn(layer, 'filter')).to.equal(false);
    expect(Object.hasOwn(layer['layout'] as object, 'line-cap')).to.equal(false);
  });

  it('keeps accepted native identities after a rejected proposal reserves their names', async () => {
    const row = { kind: 'vector' as const, sourceId: 'roads', source: { url: 'https://example.test/vector.json' }, sourceLayer: 'roads', render: 'line' as const };
    const { element, peer } = await mount(el => { el.dataLayers = [row, { sourceId: 'geo', geojson: POINTS }]; });
    await load(element, peer); await element.whenIdle();
    const internal = element as unknown as { externalSourceIds: Map<string, string> };
    const id = internal.externalSourceIds.get('roads')!, source = peer.getSource(id);
    const target = { origin: 'data-layer' as const, source: 'roads', sourceLayer: 'roads', id: 7 };
    expect(element.setFeatureState(target, { selected: true })).to.equal(true);
    expect(peer.stateWrites.at(-1)?.source).to.equal(id);
    const writes = peer.sourceWrites, order = [...peer.order];
    element.overlays = { sources: [], layers: [{ layer: { id, type: 'background' }, before: 'roads' }] };
    element.dataLayers = [{ ...row, before: id }, { sourceId: 'geo', geojson: POINTS }];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* Rejected proposal. */ }
    expect(internal.externalSourceIds.get('roads')).to.equal(id);
    expect(peer.getSource(id) === source).to.equal(true);
    expect(peer.sourceWrites).to.equal(writes); expect(peer.order).to.deep.equal(order);
    expect(element.getFeatureState(target)).to.deep.equal({ selected: true });
    element.overlays = { sources: [], layers: [] }; element.dataLayers = [row, { sourceId: 'geo', geojson: POINTS }];
    await element.updateComplete; await element.whenIdle();
    expect(internal.externalSourceIds.get('roads')).to.equal(id);
    expect(peer.getSource(id) === source).to.equal(true);
    expect(element.setFeatureState(target, { selected: false })).to.equal(true);
    expect(peer.stateWrites.at(-1)?.source).to.equal(id);
  });

  it('rejects one text unit beyond the complete compiled descriptor boundary before GeoJSON writes', async () => {
    const row = { kind: 'vector' as const, sourceId: 'roads', source: { url: 'https://example.test/vector.json' }, sourceLayer: 'roads', render: 'line' as const };
    const { element, peer } = await mount(el => { el.dataLayers = [row, { sourceId: 'g', geojson: POINTS }]; });
    await load(element, peer); await element.whenIdle();
    const id = [...peer.sourceDescriptors].find(([, value]) => (value as { type?: string }).type === 'vector')![0];
    const external = { sources: [{ id, source: peer.sourceDescriptors.get(id) }], layers: [{ layer: peer.getLayer(`${id}-render`) }] };
    const layer = (length: number) => ({ layer: { id: 'overlay', type: 'background', metadata: { text: 'x'.repeat(length) } } });
    const complete = (length: number) => ({ sources: external.sources, layers: [...external.layers, layer(length)] });
    let low = 0, high = 1_048_577;
    while (low + 1 < high) {
      const middle = Math.floor((low + high) / 2);
      if (admitMapOverlays(complete(middle)).ok) low = middle; else high = middle;
    }
    expect(admitMapOverlays(complete(low)).ok).to.equal(true);
    expect(admitMapOverlays(complete(low + 1)).ok).to.equal(false);
    expect(admitMapOverlays({ sources: [], layers: [layer(low + 1)] }).ok).to.equal(true);
    const source = [...peer.sources].find(([key]) => key !== id)![1]; let updates = 0;
    source.setData = () => { updates++; };
    const order = [...peer.order];
    element.overlays = { sources: [], layers: [layer(low + 1)] };
    element.dataLayers = [row, { sourceId: 'g', geojson: { ...POINTS, features: [] } }];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* Complete descriptor proposal exceeds admission. */ }
    expect(updates).to.equal(0); expect(peer.order).to.deep.equal(order); expect(peer.removed).to.equal(false);
  });

  it('rejects the combined resolved descriptor budget before changing GeoJSON', async () => {
    const row = { kind: 'vector' as const, sourceId: 'roads', source: { url: 'https://example.test/vector.json' }, sourceLayer: 'roads', render: 'line' as const };
    const { element, peer } = await mount(el => { el.dataLayers = [row, { sourceId: 'geo', geojson: POINTS }]; });
    await load(element, peer); await element.whenIdle();
    const writes = peer.sourceWrites, order = [...peer.order];
    const source = [...peer.sources.values()];
    element.overlays = { sources: [], layers: [{ layer: { id: 'large', type: 'background', metadata: { text: 'x'.repeat(1_048_500) } } }] };
    element.dataLayers = [{ ...row, paint: { 'line-width': 5 } }, { sourceId: 'replacement', geojson: POINTS }];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* Rejected proposal. */ }
    expect(peer.sourceWrites).to.equal(writes); expect(peer.order).to.deep.equal(order);
    expect([...peer.sources.values()].every((value, index) => value === source[index])).to.equal(true);
    expect(peer.removed).to.equal(false);
  });

  for (const glyphs of [false, true]) {
    it(`moves complete heatmap, cluster and icon groups ${glyphs ? 'with labels and cluster counts' : 'without glyphs'}`, async () => {
      const clustered = { sourceId: 'clusters', geojson: POINTS, cluster: {}, before: 'places' };
      const heat = { sourceId: 'heat', geojson: POINTS, kind: 'heatmap' as const, before: 'clusters' };
      const places = { sourceId: 'places', geojson: POINTS,
        point: { iconField: 'category', icons: [{ value: 'home', path: 'M0 0H24V24H0Z' }] },
        ...(glyphs ? { label: { field: 'name' } } : {}) };
      const { element, peer } = await mount(el => {
        if (glyphs) el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
        el.dataLayers = [clustered, places, heat];
      });
      await load(element, peer); await element.whenIdle();
      const sourceFor = (type: string): string => {
        const layer = [...peer.layers.values()].find(value => (value as Record<string, unknown>)['type'] === type);
        return (layer as Record<string, unknown>)['source'] as string;
      };
      const heatId = sourceFor('heatmap'), placesId = sourceFor('fill');
      const clusterId = [...peer.sourceDescriptors].find(([, source]) => (source as Record<string, unknown>)['cluster'] === true)![0];
      const clusterGroup = [`${clusterId}-cluster`, ...(glyphs ? [`${clusterId}-cluster-count`] : []), `${clusterId}-circle`];
      const placesGroup = [`${placesId}-fill`, `${placesId}-line`, `${placesId}-circle`, `${placesId}-point-icon`,
        ...(glyphs ? [`${placesId}-label`] : [])];
      expect(peer.order).to.deep.equal([`${heatId}-heatmap`, ...clusterGroup, ...placesGroup]);
      const handles = [...peer.sources], writes = peer.sourceWrites;
      element.dataLayers = [{ ...clustered, before: undefined }, { ...places, before: 'heat' }, heat];
      await element.updateComplete; await element.whenIdle();
      expect(peer.order).to.deep.equal([...placesGroup, `${heatId}-heatmap`, ...clusterGroup]);
      expect(peer.sourceWrites).to.equal(writes);
      expect(handles.every(([id, handle]) => peer.sources.get(id) === handle)).to.equal(true);
      expect(element.shadowRoot!.querySelectorAll('[part="configuration-error"]').length).to.equal(0);
    });
  }

  it('rejects exhausted external source identities without overwriting basemap sources and recovers when one is released', async () => {
    const { element, peer } = await mount();
    await load(element, peer);
    for (let index = 0; index < 512; index++) peer.addSource(`lr-external-layer-${index}`, { type: 'geojson', data: POINTS });
    await element.whenIdle();
    const handles = [...peer.sources], writes = peer.sourceWrites;
    const row = { kind: 'vector' as const, sourceId: 'roads', source: { url: 'https://example.test/vector.json' }, sourceLayer: 'roads', render: 'line' as const };
    element.dataLayers = [row];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* No safe source identity remains. */ }
    await waitUntil(() => element.shadowRoot!.querySelector('[part="configuration-error"]') !== null);
    expect(peer.sourceWrites).to.equal(writes);
    expect(handles.every(([id, handle]) => peer.sources.get(id) === handle)).to.equal(true);
    expect(peer.layers.size).to.equal(0);
    expect(peer.removed).to.equal(false);
    peer.removeSource('lr-external-layer-511');
    element.dataLayers = [{ ...row }];
    await element.updateComplete; await element.whenIdle();
    expect(peer.sourceWrites).to.equal(writes + 1);
    expect(peer.order).to.deep.equal(['lr-external-layer-511-render']);
    expect(handles.slice(0, -1).every(([id, handle]) => peer.sources.get(id) === handle)).to.equal(true);
    expect((peer.sourceDescriptors.get('lr-external-layer-511') as Record<string, unknown>)['type']).to.equal('vector');
    expect(element.shadowRoot!.querySelectorAll('[part="configuration-error"]').length).to.equal(0);
  });

  it('orders mixed logical groups and rejects cycles before touching accepted resources', async () => {
    const geo = { sourceId: 'geo', geojson: POINTS, before: 'roads' };
    const vector = { kind: 'vector' as const, sourceId: 'roads', source: { tiles: ['https://example.test/{z}/{x}/{y}.pbf'] }, sourceLayer: 'roads', render: 'line' as const };
    const { element, peer } = await mount(el => { el.dataLayers = [vector, geo]; });
    await load(element, peer); await element.whenIdle();
    const nativeGeo = [...peer.sourceDescriptors.entries()].find(([, source]) => (source as Record<string, unknown>)['type'] === 'geojson')![0];
    const nativeVector = [...peer.sourceDescriptors.entries()].find(([, source]) => (source as Record<string, unknown>)['type'] === 'vector')![0];
    expect(peer.order.slice(0, 3)).to.deep.equal([`${nativeGeo}-fill`, `${nativeGeo}-line`, `${nativeGeo}-circle`]);
    expect(peer.order[3]).to.equal(`${nativeVector}-render`);
    const order = [...peer.order], writes = peer.sourceWrites;
    element.dataLayers = [geo, { ...vector, before: 'geo' }];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* Rejected proposal. */ }
    expect(peer.removed).to.equal(false);
    expect(peer.sourceWrites).to.equal(writes);
    expect(peer.order).to.deep.equal(order);
    await waitUntil(() => Boolean(element.shadowRoot?.querySelector('[part="configuration-error"]')?.textContent?.trim()), 'rejected proposal feedback');
  });

  it('keeps rejected cluster identities private and orders the fresh group on recovery', async () => {
    const geo = { sourceId: 'geo', geojson: POINTS, before: 'roads' };
    const vector = { kind: 'vector' as const, sourceId: 'roads', source: { tiles: ['https://example.test/{z}/{x}/{y}.pbf'] }, sourceLayer: 'roads', render: 'line' as const };
    const { element, peer } = await mount(el => { el.dataLayers = [vector, geo]; });
    await load(element, peer); await element.whenIdle();
    const first = [...peer.sourceDescriptors].find(([, source]) => (source as Record<string, unknown>)['type'] === 'geojson')![0];
    const vectorId = [...peer.sourceDescriptors].find(([, source]) => (source as Record<string, unknown>)['type'] === 'vector')![0];
    const handle = peer.sources.get(first), vectorHandle = peer.sources.get(vectorId), order = [...peer.order], writes = peer.sourceWrites;
    const clustered = { ...geo, cluster: { radius: 30 } };
    element.dataLayers = [clustered, { ...vector, before: 'geo' }];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* Mixed-order cycle rejects the replacement. */ }
    expect(peer.sources.get(first) === handle).to.equal(true);
    expect(peer.sourceWrites).to.equal(writes); expect(peer.order).to.deep.equal(order);
    element.dataLayers = [vector, clustered];
    await element.updateComplete; await element.whenIdle();
    const second = [...peer.sourceDescriptors].find(([id, source]) => peer.sources.has(id) && (source as Record<string, unknown>)['type'] === 'geojson')![0];
    expect(second === first).to.equal(false); expect(peer.sources.has(first)).to.equal(false);
    expect(peer.order.some(id => id.startsWith(`${first}-`))).to.equal(false);
    expect(peer.order).to.deep.equal([`${second}-cluster`, `${second}-circle`, `${vectorId}-render`]);
    expect((peer.sourceDescriptors.get(second) as Record<string, unknown>)['clusterRadius']).to.equal(30);
    expect(peer.sources.get(vectorId) === vectorHandle).to.equal(true);
  });

  it('restores every changed GeoJSON range before retiring a failed peer and recovers on reconnect', async () => {
    const row = { sourceId: 'bounded', geojson: POINTS, minZoom: 3, maxZoom: 9 };
    const { element, peer, wrapper } = await mount(el => {
      el.dataLayers = [row];
      el.strings = { mapInitializationFailed: 'Map could not update' };
    });
    await load(element, peer); await element.whenIdle();
    const previous = structuredClone([...peer.layers]);
    const setRange = peer.setLayerZoomRange.bind(peer), remove = peer.remove.bind(peer);
    const writes: { id: string; min: number; max: number }[] = [];
    let atRetirement: [string, unknown][] = [];
    peer.remove = () => { atRetirement = structuredClone([...peer.layers]); remove(); };
    peer.setLayerZoomRange = (id, min, max) => {
      writes.push({ id, min, max });
      setRange(id, min, max);
      if (writes.length === 2) throw new Error('Renderer range update failed');
      return peer;
    };
    element.dataLayers = [{ ...row, minZoom: 5, maxZoom: 7 }];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* The failed native transaction rejects readiness. */ }
    await waitUntil(() => peer.removed, 'range failure did not retire the peer');
    expect(writes.length).to.equal(4);
    expect(writes.slice(2)).to.deep.equal(writes.slice(0, 2).reverse().map(({ id }) => ({ id, min: 3, max: 9 })));
    expect(atRetirement).to.deep.equal(previous);
    await waitUntil(() => element.shadowRoot?.textContent?.includes('Map could not update') === true);
    expect(element.shadowRoot?.textContent?.includes('Renderer range update failed')).to.equal(false);

    element.remove(); await Promise.resolve(); wrapper.append(element);
    await waitUntil(() => element.map !== undefined, 'reconnected map did not initialize');
    const recovered = element.map;
    if (!(recovered instanceof OwnedMap)) throw new Error('Expected the injected renderer');
    await load(element, recovered); await element.whenIdle();
    expect(recovered === peer).to.equal(false);
    expect(recovered.layers.size).to.equal(3);
    for (const layer of recovered.layers.values()) expect(layer).to.include({ minzoom: 5, maxzoom: 7 });
    expect(element.shadowRoot?.textContent?.includes('Map could not update')).to.equal(false);
  });

  it('keeps the newest controlled bounds when a native range write replaces the current proposal', async () => {
    const row = { sourceId: 'bounded', geojson: POINTS, minZoom: 3, maxZoom: 9 };
    const { element, peer } = await mount(el => { el.dataLayers = [row]; });
    await load(element, peer); await element.whenIdle();
    const setRange = peer.setLayerZoomRange.bind(peer);
    const writes: { min: number; max: number }[] = [];
    let replaced = false;
    peer.setLayerZoomRange = (id, min, max) => {
      writes.push({ min, max });
      setRange(id, min, max);
      if (!replaced) {
        replaced = true;
        element.dataLayers = [{ ...row, minZoom: 6, maxZoom: 8 }];
      }
      return peer;
    };
    await captureReentrantUpdateWarning(element.localName, async () => {
      element.dataLayers = [{ ...row, minZoom: 5, maxZoom: 7 }];
      await element.updateComplete; await element.whenIdle();
    });
    expect(replaced).to.equal(true);
    expect(writes[0]).to.deep.equal({ min: 5, max: 7 });
    expect(writes.length).to.be.greaterThan(1);
    expect(writes.slice(1).every(write => write.min === 6 && write.max === 8)).to.equal(true);
    expect(peer.removed).to.equal(false);
    for (const layer of peer.layers.values()) expect(layer).to.include({ minzoom: 6, maxzoom: 8 });
  });

  it('dims point photographs with their circles and restores both when a legend category returns', async () => {
    const { element, peer } = await mount(el => {
      el.style.setProperty('--lr-map-hidden-category-opacity', '0.25');
      el.dataLayers = [{ sourceId: 'stations', geojson: POINTS, point: { field: 'category', image: { field: 'thumbnail' } } }];
    });
    await load(element, peer); await element.whenIdle();
    const circle = peer.order.find(id => id.endsWith('-circle'));
    const photo = peer.order.find(id => id.endsWith('-point-image'));
    if (!circle || !photo) throw new Error('Expected the point and photo layers');
    const before = peer.sourceWrites;
    element.hiddenCategories = ['closed'];
    await element.updateComplete; await element.whenIdle();
    const muted = ['match', ['get', 'category'], 'closed', 0.25, 1];
    expect(peer.getPaintProperty(circle, 'circle-opacity')).to.deep.equal(muted);
    expect(peer.getPaintProperty(photo, 'icon-opacity')).to.deep.equal(muted);
    element.hiddenCategories = [];
    await element.updateComplete; await element.whenIdle();
    expect(peer.getPaintProperty(circle, 'circle-opacity')).to.equal(1);
    expect(peer.getPaintProperty(photo, 'icon-opacity')).to.equal(1);
    expect(peer.sourceWrites).to.equal(before);
  });

  it('updates heatmap paint in place and resets authored weight and zoom scales when cleared', async () => {
    const row = { sourceId: 'density', geojson: POINTS, kind: 'heatmap' as const };
    const { element, peer } = await mount(el => { el.dataLayers = [row]; });
    await load(element, peer); await element.whenIdle();
    const [sourceId] = peer.sources.keys();
    const layerId = `${sourceId}-heatmap`, layer = peer.layers.get(layerId);
    if (!sourceId || !layer) throw new Error('Expected the heatmap source and layer');
    const source = peer.sources.get(sourceId);
    const paint = (key: string) => peer.paint.get(`${layerId}:heatmap-${key}`);
    element.dataLayers = [{ ...row, heatmap: {
      weightField: 'visits', weightRange: [10, 30], intensity: [[12, 4], [2, 0.5]],
      radius: [[12, 60], [2, 8]], opacity: 0.4,
    } }];
    await element.updateComplete; await element.whenIdle();
    expect(paint('weight')).to.deep.equal(['interpolate', ['linear'], ['get', 'visits'], 10, 0, 30, 1]);
    expect(paint('intensity')).to.deep.equal(['interpolate', ['linear'], ['zoom'], 2, 0.5, 12, 4]);
    expect(paint('radius')).to.deep.equal(['interpolate', ['linear'], ['zoom'], 2, 8, 12, 60]);
    expect(paint('opacity')).to.equal(0.4);
    element.dataLayers = [row];
    await element.updateComplete; await element.whenIdle();
    expect(['weight', 'intensity', 'radius', 'opacity'].map(paint)).to.deep.equal([1, 1, 30, 1]);
    expect(peer.layers.get(layerId) === layer && peer.sources.get(sourceId) === source).to.equal(true);
  });

  it('updates and removes label-specific zoom bounds in place while retaining the row bounds', async () => {
    const row = { sourceId: 'places', geojson: POINTS, minZoom: 2, maxZoom: 9,
      label: { field: 'name', minZoom: 4 } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
    });
    await load(element, peer); await element.whenIdle();
    const labelId = [...peer.layers.keys()].find(id => id.endsWith('-label'));
    if (!labelId) throw new Error('Expected a rendered label layer');
    const label = peer.layers.get(labelId), source = [...peer.sources.values()][0];
    expect(label).to.include({ minzoom: 4, maxzoom: 9 });
    element.dataLayers = [{ ...row, label: { ...row.label, minZoom: 6 } }];
    await element.updateComplete; await element.whenIdle();
    expect(peer.layers.get(labelId) === label).to.equal(true);
    expect(label).to.include({ minzoom: 6, maxzoom: 9 });
    element.dataLayers = [{ ...row, label: { field: 'name' } }];
    await element.updateComplete; await element.whenIdle();
    expect(peer.layers.get(labelId) === label).to.equal(true);
    expect([...peer.sources.values()][0] === source).to.equal(true);
    expect(peer.layers.size).to.equal(4);
    for (const layer of peer.layers.values()) expect(layer).to.include({ minzoom: 2, maxzoom: 9 });
  });

  it('keeps a label off cluster bubbles only while its row is clustered', async () => {
    const row = { sourceId: 'places', geojson: POINTS, label: { field: 'name' } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [{ ...row, cluster: {} }];
    });
    await load(element, peer); await element.whenIdle();
    const labelFilter = (): unknown => {
      const id = [...peer.layers.keys()].find(layer => layer.endsWith('-label'));
      if (!id) throw new Error('Expected a rendered label layer');
      return (peer.layers.get(id) as Record<string, unknown>)['filter'];
    };
    const clustered = JSON.stringify(labelFilter());
    expect(clustered, 'a clustered label excludes cluster bubbles').to.include('point_count');
    element.dataLayers = [row];
    await element.updateComplete; await element.whenIdle();
    expect(labelFilter(), 'an unclustered label labels every feature').to.equal(undefined);
    element.dataLayers = [{ ...row, cluster: {} }];
    await element.updateComplete; await element.whenIdle();
    expect(JSON.stringify(labelFilter())).to.equal(clustered);
  });

  it('restores a label zoom update that mutates before throwing and reports localized failure', async () => {
    const row = { sourceId: 'places', geojson: POINTS, minZoom: 2, maxZoom: 9,
      label: { field: 'name', minZoom: 4 } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
      el.strings = { mapInitializationFailed: 'Label update unavailable' };
    });
    await load(element, peer); await element.whenIdle();
    const labelId = [...peer.layers.keys()].find(id => id.endsWith('-label'));
    if (!labelId) throw new Error('Expected a rendered label layer');
    const setRange = peer.setLayerZoomRange.bind(peer), remove = peer.remove.bind(peer);
    const writes: number[] = [];
    let retiredLabel: unknown;
    peer.remove = () => { retiredLabel = structuredClone(peer.layers.get(labelId)); remove(); };
    peer.setLayerZoomRange = (id, min, max) => {
      setRange(id, min, max);
      if (id === labelId) {
        writes.push(min);
        if (writes.length === 1) throw new Error('Renderer label update failed');
      }
      return peer;
    };
    element.dataLayers = [{ ...row, label: { ...row.label, minZoom: 6 } }];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* The failed native transaction rejects readiness. */ }
    await waitUntil(() => peer.removed, 'label failure did not retire the peer');
    expect(writes).to.deep.equal([6, 4]);
    expect(retiredLabel).to.include({ minzoom: 4, maxzoom: 9 });
    await waitUntil(() => element.shadowRoot?.textContent?.includes('Label update unavailable') === true);
    expect(element.shadowRoot?.textContent?.includes('Renderer label update failed')).to.equal(false);
  });

  it('rolls back a newly added label offset when the native paint update fails', async () => {
    const row = { sourceId: 'places', geojson: POINTS, label: { field: 'name', color: '#112233' } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
    });
    await load(element, peer); await element.whenIdle();
    const id = peer.order.find(layer => layer.endsWith('-label'))!;
    const label = peer.getLayer(id) as { layout: Record<string, unknown> };
    const offsets: unknown[] = [], colors: unknown[] = [];
    const layout = peer.setLayoutProperty.bind(peer), paint = peer.setPaintProperty.bind(peer);
    peer.setLayoutProperty = (target, key, value) => {
      if (target === id && key === 'text-offset') offsets.push(value);
      return layout(target, key, value);
    };
    peer.setPaintProperty = (target, key, value) => {
      paint(target, key, value);
      if (target === id && key === 'text-color') {
        colors.push(value);
        if (colors.length === 1) throw new Error('Cannot apply new label color');
      }
      return peer;
    };
    element.dataLayers = [{ ...row, label: { ...row.label, offset: [1, 2], color: '#334455' } }];
    await element.updateComplete;
    await waitUntil(() => peer.removed, 'failed label transaction retired the engine');
    expect(offsets).to.deep.equal([[1, 2], null]);
    expect(colors).to.deep.equal(['#334455', '#112233']);
    expect(Object.hasOwn(label.layout, 'text-offset')).to.equal(false);
  });

  it('repaints installed label colors after an inherited token change without replacing resources', async () => {
    const row = { sourceId: 'places', geojson: POINTS,
      label: { field: 'name', color: 'var(--label-ink)', haloColor: 'var(--label-halo)', haloWidth: 1 } };
    const { element, peer, wrapper } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
    });
    wrapper.style.setProperty('--label-ink', 'rgb(1, 2, 3)');
    wrapper.style.setProperty('--label-halo', 'rgb(4, 5, 6)');
    await load(element, peer); await element.whenIdle();
    const labelId = [...peer.layers.keys()].find(id => id.endsWith('-label'));
    if (!labelId) throw new Error('Expected a rendered label layer');
    const label = peer.layers.get(labelId), source = [...peer.sources.values()][0];
    expect(label).to.have.nested.property('paint.text-color', 'rgb(1, 2, 3)');
    expect(label).to.have.nested.property('paint.text-halo-color', 'rgb(4, 5, 6)');
    const sourceWrites = peer.sourceWrites, order = [...peer.order];
    wrapper.style.setProperty('--label-ink', 'rgb(7, 8, 9)');
    wrapper.style.setProperty('--label-halo', 'rgb(10, 11, 12)');
    await waitUntil(() => peer.paint.get(`${labelId}:text-color`) === 'rgb(7, 8, 9)' &&
      peer.paint.get(`${labelId}:text-halo-color`) === 'rgb(10, 11, 12)', 'label paint did not follow inherited tokens');
    await element.whenIdle();
    expect(peer.layers.get(labelId) === label).to.equal(true);
    expect([...peer.sources.values()][0] === source).to.equal(true);
    expect(peer.sourceWrites).to.equal(sourceWrites);
    expect(peer.order).to.deep.equal(order);
    expect(peer.removed).to.equal(false);
  });

  it('keeps positioned labels and sources installed across updates, removal and RTL', async () => {
    const row = { sourceId: 'places', geojson: POINTS, minZoom: 2, maxZoom: 8,
      label: { field: 'name', anchor: 'top' as const, offset: [0, 1.25] as const } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
    });
    await load(element, peer); await element.whenIdle();
    const label = [...peer.layers.values()].find(layer => (layer as Record<string, unknown>)['type'] === 'symbol') as Record<string, unknown>;
    expect(label !== undefined).to.equal(true);
    const source = [...peer.sources.values()][0];
    expect(label['layout']).to.include({ 'text-anchor': 'top' });
    expect((label['layout'] as Record<string, unknown>)['text-offset']).to.deep.equal([0, 1.25]);
    element.dir = 'rtl';
    element.dataLayers = [{ ...row, label: { ...row.label, offset: [-1, 2] as const } }];
    await element.updateComplete; await element.whenIdle();
    expect(peer.layers.get(label['id'] as string) === label).to.equal(true);
    expect((label['layout'] as Record<string, unknown>)['text-offset']).to.deep.equal([-1, 2]);
    element.dataLayers = [{ ...row, label: { field: 'name' } }];
    await element.updateComplete; await element.whenIdle();
    expect(peer.layers.get(label['id'] as string) === label).to.equal(true);
    expect([...peer.sources.values()][0] === source).to.equal(true);
    expect(Object.hasOwn(label['layout'] as object, 'text-anchor')).to.equal(false);
    expect(Object.hasOwn(label['layout'] as object, 'text-offset')).to.equal(false);
  });

  it('rejects an invalid live GeoJSON range before changing native state, then recovers', async () => {
    const row = { sourceId: 'bounded', geojson: POINTS, minZoom: 2, maxZoom: 8 };
    const { element, peer } = await mount(el => { el.dataLayers = [row]; });
    await load(element, peer); await element.whenIdle();
    const source = [...peer.sources.values()][0], writes = peer.sourceWrites, order = [...peer.order];
    element.dataLayers = [{ ...row, minZoom: 9, maxZoom: 1 }];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* Rejected proposal. */ }
    expect(peer.removed).to.equal(false); expect(peer.sourceWrites).to.equal(writes);
    expect(peer.order).to.deep.equal(order);
    element.dataLayers = [{ ...row, minZoom: 3 }];
    await element.updateComplete; await element.whenIdle();
    expect([...peer.sources.values()][0] === source).to.equal(true);
    for (const layer of peer.layers.values()) expect(layer).to.include({ minzoom: 3, maxzoom: 8 });
  });

  it('resolves an owned anchor to a default GeoJSON group without another ordering opt-in', async () => {
    const { element, peer } = await mount(el => {
      el.dataLayers = [{ sourceId: 'geo', geojson: POINTS }];
      el.overlays = { sources: [{ id: 'owned', source: { type: 'geojson', data: POINTS } }],
        layers: [{ before: 'geo', layer: { id: 'owned-circle', type: 'circle', source: 'owned' } }] };
    });
    await load(element, peer); await element.whenIdle();
    expect(peer.order[0]).to.equal('owned-circle');
    expect(peer.order.slice(1).every(id => id.startsWith('lr-data-layer-'))).to.equal(true);
  });

  it('recovers a corrected overlay proposal without requiring a new dataLayers array', async () => {
    const dataLayers = [{ sourceId: 'geo', geojson: POINTS, minZoom: 1, maxZoom: 9 }];
    const { element, peer } = await mount(el => { el.dataLayers = dataLayers; });
    await load(element, peer); await element.whenIdle();
    const retainedRows = element.dataLayers;
    const layer = { id: 'owned-circle', type: 'circle', source: 'owned' };
    const sources = [{ id: 'owned', source: { type: 'geojson', data: POINTS } }];
    element.overlays = { sources, layers: [{ layer }, { layer }] };
    await element.updateComplete; try { await element.whenIdle(); } catch { /* Rejected duplicate. */ }
    expect(peer.removed).to.equal(false);
    element.overlays = { sources, layers: [{ layer }] };
    await element.updateComplete; await element.whenIdle();
    expect(peer.layers.has(layer.id)).to.equal(true);
    expect(element.dataLayers === retainedRows).to.equal(true);
    expect(peer.removed).to.equal(false);
  });

  it('refreshes an edited choropleth in place and preserves its source across repeated refreshes', async () => {
    const feature = { ...POINTS.features[0]!, id: 'district', properties: { density: 5 } };
    const geojson = { ...POINTS, features: [feature] };
    const { element, peer } = await mount(el => {
      el.choropleth = { sourceId: 'density', geojson, field: 'density', stops: [[0, '#ffffff'], [100, '#102040']] };
    });
    await load(element, peer); await element.whenIdle();
    const source = peer.sources.get('density')!;
    const updates: unknown[] = [], replacements: unknown[] = [];
    source.updateData = diff => { updates.push(diff); };
    source.setData = data => { replacements.push(data); };
    feature.properties.density = 25;
    element.requestUpdate();
    await element.updateComplete; await element.whenIdle();
    expect(updates).to.deep.equal([{ update: [{ id: 'district', addOrUpdateProperties: [{ key: 'density', value: 25 }], removeProperties: [] }] }]);
    element.requestUpdate();
    await element.updateComplete; await element.whenIdle();
    expect(updates.length).to.equal(1);
    expect(replacements.length).to.equal(0);
    expect(peer.sources.get('density') === source).to.equal(true);
    expect(peer.order).to.deep.equal(['density-fill']);
  });

  it('prepares missing-value line capability for a choropleth and retires it with the source', async () => {
    const density: LyraMapChoroplethLayer = { sourceId: 'density', geojson: POINTS, field: 'density',
      stops: [[0, '#ffffff'], [100, '#102040']], noData: { color: '#808080', strokeColor: '#202040', strokeWidth: 3 } };
    const capabilities: unknown[] = [];
    OwnedMap.prepare = async requirements => { capabilities.push(requirements); };
    try {
      const { element, peer } = await mount(el => { el.choropleth = density; });
      await load(element, peer);
      await element.whenIdle();
      const layers = (capabilities.at(-1) as { layers: { type: string }[] }).layers;
      expect(layers.map(layer => layer.type)).to.deep.equal(['fill', 'line']);
      expect(peer.order).to.deep.equal(['density-fill', 'density-no-data-outline']);
      element.choropleth = undefined;
      await element.updateComplete; await element.whenIdle();
      expect(peer.order).to.deep.equal([]);
      expect(peer.sources.has('density')).to.equal(false);
    } finally { OwnedMap.prepare = undefined; }
  });

  it('appends a no-data outline when a peer cannot yet report the fill in its serialized order', async () => {
    const density: LyraMapChoroplethLayer = { sourceId: 'density', geojson: POINTS, field: 'density',
      stops: [[0, '#ffffff'], [100, '#102040']], noData: { color: '#808080', strokeColor: '#202040', strokeWidth: 3 } };
    const { element, peer } = await mount(el => { el.choropleth = density; });
    const style = peer.getStyle.bind(peer);
    // Some peers publish an incomplete style snapshot during resource installation.
    peer.getStyle = () => ({ layers: style().layers.filter(layer => layer.id !== 'density-fill') });
    peer.addLayer({ id: 'existing-layer' });
    await load(element, peer); await element.whenIdle();
    expect(peer.order).to.deep.equal(['existing-layer', 'density-fill', 'density-no-data-outline']);
    expect(peer.layers.get('density-no-data-outline')).to.include({ type: 'line', source: 'density' });
  });

  it('does not publish an initialization failure for a style replaced during renderer teardown', async () => {
    const { element, peer } = await mount();
    const remove = peer.remove.bind(peer);
    const replacement = { ...LYRA_MAP_EMPTY_STYLE, name: 'Replacement' };
    peer.remove = () => {
      remove();
      element.mapStyle = replacement;
    };
    peer.fire('error', { error: new Error('The previous renderer could not initialize') });
    await element.updateComplete;
    await waitUntil(() => element.map !== undefined && element.map !== (peer as unknown));
    const next = element.map as unknown as OwnedMap;
    await load(element, next);
    next.idle = true;
    next.fire('idle');
    await element.whenIdle();
    expect(next.options['style']).to.deep.equal(replacement);
    expect(peer.removed).to.equal(true);
    expect(element.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('uses admitted style sources for state when a renderer cannot serialize its basemap', async () => {
    const nativeLayer = { id: 'authored-circle', type: 'circle', source: 'authored' };
    const source = { type: 'geojson', data: POINTS };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, sources: { authored: source }, layers: [nativeLayer] };
    });
    peer.addSource('authored', source);
    peer.addLayer(nativeLayer);
    Object.defineProperty(peer, 'getStyle', { configurable: true, value: () => undefined });
    element.interactiveBasemapLayers = [{ layerId: nativeLayer.id }];
    await load(element, peer); await element.whenIdle();
    const target = { origin: 'basemap' as const, source: 'authored', id: 0 };
    expect(element.setFeatureState(target, { selected: true })).to.equal(true);
    expect(element.getFeatureState(target)).to.deep.equal({ selected: true });
    expect(peer.stateWrites.at(-1)).to.deep.equal({ source: 'authored', id: 0 });
  });

  it('clears rows from a revoked input array and accepts a readable replacement', async () => {
    const first = { sourceId: 'first', geojson: POINTS };
    const second = { sourceId: 'second', geojson: POINTS };
    const { element, peer } = await mount(el => { el.dataLayers = [first]; });
    await load(element, peer); await element.whenIdle();
    expect(peer.sources.size).to.equal(1);
    const revoked = Proxy.revocable([second], {});
    revoked.revoke();
    element.dataLayers = revoked.proxy;
    await element.updateComplete; await element.whenIdle();
    expect(peer.removed).to.equal(false);
    expect(peer.order).to.deep.equal([]);
    expect(peer.sources.size).to.equal(0);

    element.dataLayers = [first, second];
    await element.updateComplete; await element.whenIdle();
    expect(peer.sources.size).to.equal(2);
    expect(element.shadowRoot!.querySelector('[part="configuration-error"]') === null).to.equal(true);
  });

  it('keeps accepted layers until the renderer supports a requested group placement', async () => {
    const first = { sourceId: 'first', geojson: POINTS };
    const second = { sourceId: 'second', geojson: POINTS, before: 'first' };
    const { element, peer } = await mount(el => {
      el.dataLayers = [first];
      el.strings = { mapInitializationFailed: 'Layer placement unavailable' };
    });
    await load(element, peer); await element.whenIdle();
    const original = [...peer.order];
    const move = peer.moveLayer;
    Object.defineProperty(peer, 'moveLayer', { configurable: true, value: undefined });
    try {
      element.dataLayers = [first, second];
      await element.updateComplete;
      await waitUntil(() => element.shadowRoot!.querySelector('[part="configuration-error"]')?.textContent ===
        'Layer placement unavailable');
      expect(peer.order).to.deep.equal(original);
      expect(peer.sources.size).to.equal(1);
      expect(peer.removed).to.equal(false);
    } finally { Object.defineProperty(peer, 'moveLayer', { configurable: true, value: move, writable: true }); }

    element.dataLayers = [first, second];
    await element.updateComplete; await element.whenIdle();
    await waitUntil(() => element.shadowRoot!.querySelector('[part="configuration-error"]') === null);
    expect(peer.sources.size).to.equal(2);
    expect(peer.order.slice(-original.length)).to.deep.equal(original);
  });

  it('restores owned groups after a failed move without moving unrelated basemap layers', async () => {
    const first = { sourceId: 'first', geojson: POINTS, before: 'labels' };
    const second = { sourceId: 'second', geojson: POINTS, before: 'labels' };
    const { element, peer } = await mount(el => { el.dataLayers = [first, second]; });
    peer.addLayer({ id: 'base' }); peer.addLayer({ id: 'labels' });
    await load(element, peer); await element.whenIdle();
    const original = [...peer.order], moved: string[] = [];
    const move = peer.moveLayer.bind(peer), remove = peer.remove.bind(peer);
    let retired: string[] = [];
    peer.remove = () => { retired = [...peer.order]; remove(); };
    peer.moveLayer = (id, before) => {
      moved.push(id); move(id, before);
      if (moved.length === 1) throw new Error('Renderer could not finish the move');
    };
    element.dataLayers = [second, first];
    await element.updateComplete;
    try { await element.whenIdle(); } catch { /* Failed renderer is retired after restoration. */ }
    await waitUntil(() => peer.removed);
    expect(retired).to.deep.equal(original);
    expect(moved.length).to.be.greaterThan(1);
    expect(moved.some(id => id === 'base' || id === 'labels')).to.equal(false);
    expect(element.shadowRoot!.textContent).not.to.include('Renderer could not finish the move');
  });

  for (const failure of [false, true]) {
    it(`stops the old group ${failure ? 'rollback' : 'move'} when a renderer callback replaces public rows`, async () => {
      const first = { sourceId: 'first', geojson: POINTS, before: 'labels' };
      const second = { sourceId: 'second', geojson: POINTS, before: 'labels' };
      const { element, peer } = await mount(el => { el.dataLayers = [first, second]; });
      peer.addLayer({ id: 'base' }); peer.addLayer({ id: 'labels' });
      await load(element, peer); await element.whenIdle();
      const retained = [...peer.sources][0]!, original = [...peer.order];
      const move = peer.moveLayer.bind(peer);
      let calls = 0, resume: (() => void) | undefined;
      peer.moveLayer = (id, before) => {
        calls++; move(id, before);
        if (calls !== 1) return;
        OwnedMap.prepare = () => new Promise<void>(resolve => { resume = resolve; });
        element.dataLayers = [first];
        if (failure) throw new Error('Superseded renderer move');
      };
      try {
        await captureReentrantUpdateWarning(element.localName, async () => {
          element.dataLayers = [second, first];
          await element.updateComplete;
          await waitUntil(() => resume !== undefined, 'the replacement reached feature preparation');
          expect(calls, 'the obsolete move or rollback must stop before the replacement prepares').to.equal(1);
          expect(peer.removed).to.equal(false);
          OwnedMap.prepare = undefined;
          resume!();
          await element.whenIdle();
        });
        expect(peer.sources.size).to.equal(1);
        expect(peer.sources.get(retained[0]) === retained[1]).to.equal(true);
        expect(peer.order).to.deep.equal(original.filter(id => id === 'base' || id === 'labels' || id.startsWith(`${retained[0]}-`)));
        expect(element.shadowRoot!.querySelectorAll('[part="error"], [part="configuration-error"]').length).to.equal(0);
      } finally { OwnedMap.prepare = undefined; resume?.(); }
    });
  }

  it('routes a final mixed-order move failure through settled resource failure', async () => {
    const first = { sourceId: 'first', geojson: POINTS, minZoom: 1, before: 'owned-circle' };
    const second = { sourceId: 'second', geojson: POINTS, minZoom: 1, before: 'owned-circle' };
    const { element, peer } = await mount(el => {
      el.dataLayers = [first, second];
      el.overlays = { sources: [{ id: 'owned', source: { type: 'geojson', data: POINTS } }],
        layers: [{ layer: { id: 'owned-circle', type: 'circle', source: 'owned' } }] };
    });
    await load(element, peer); await element.whenIdle();
    let moves = 0;
    peer.moveLayer = () => { moves++; throw new Error('Native order failure'); };
    element.dataLayers = [second, first]; await element.updateComplete;
    try { await element.whenIdle(); } catch { /* Expected sanitized resource failure. */ }
    await waitUntil(() => peer.removed, 'failed final order did not retire peer');
    expect(moves).to.be.greaterThan(0);
    expect(element.shadowRoot?.textContent?.includes('Native order failure')).to.equal(false);
  });

  for (const removeLabel of [false, true]) it(`stops obsolete label and range work when a layout callback ${removeLabel ? 'removes labels' : 'replaces rows'}`, async () => {
    const row = { sourceId: 'places', geojson: POINTS, minZoom: 1, maxZoom: 9,
      label: { field: 'name', anchor: 'top' as const, offset: [0, 1] as const } };
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [row];
    });
    await load(element, peer); await element.whenIdle();
    const layout = peer.setLayoutProperty.bind(peer), range = peer.setLayerZoomRange.bind(peer);
    let interrupted = false; const ranges: number[] = [];
    peer.setLayoutProperty = (id, key, value) => {
      layout(id, key, value);
      if (!interrupted && key === 'text-anchor') {
        interrupted = true;
        element.dataLayers = [{ ...row, minZoom: 4, maxZoom: 6, ...(removeLabel ? { label: undefined } : {}) }];
      }
      return peer;
    };
    peer.setLayerZoomRange = (id, min, max) => { if (interrupted) ranges.push(max); return range(id, min, max); };
    await captureReentrantUpdateWarning(element.localName, async () => {
      element.dataLayers = [{ ...row, minZoom: 2, maxZoom: 8, label: { ...row.label, anchor: 'bottom' as const } }];
      await element.updateComplete; await element.whenIdle();
    });
    expect(interrupted).to.equal(true);
    expect(ranges.includes(8)).to.equal(false);
    expect(ranges.length).to.be.greaterThan(0);
    expect(ranges.every(value => value === 6)).to.equal(true);
    expect(peer.removed).to.equal(false);
    for (const layer of peer.layers.values()) expect(layer).to.include({ minzoom: 4, maxzoom: 6 });
    expect([...peer.layers.values()].filter(layer => (layer as Record<string, unknown>)['type'] === 'symbol').length).to.equal(removeLabel ? 0 : 1);
  });

  it('releases ordering limits after restoring a proposal with no anchors', async () => {
    const { element, peer } = await mount(el => {
      el.dataLayers = [{ sourceId: 'geo', geojson: POINTS, before: 'owned-circle' }];
      el.overlays = { sources: [{ id: 'owned', source: { type: 'geojson', data: POINTS } }],
        layers: [{ layer: { id: 'owned-circle', type: 'circle', source: 'owned' } }] };
    });
    await load(element, peer); await element.whenIdle();
    element.dataLayers = [{ sourceId: 'geo', geojson: POINTS }];
    await element.updateComplete; await element.whenIdle();
    const previous = [...peer.sources.keys()].find(id => id !== 'owned')!;
    element.dataLayers = [{ sourceId: 'g'.repeat(1025), geojson: POINTS, minZoom: 1, maxZoom: 7 }];
    await element.updateComplete; await element.whenIdle();
    expect(peer.sources.has(previous)).to.equal(false);
    expect(peer.removed).to.equal(false);
    const generated = [...peer.layers.entries()].filter(([id]) => id.startsWith('lr-data-layer-'));
    expect(generated.length).to.equal(3);
    for (const [, layer] of generated) expect(layer).to.include({ minzoom: 1, maxzoom: 7 });
  });

  it('coalesces generated paint changes and keeps equal snapshots repaint-free', async () => {
    const row = { sourceId: 'points', geojson: POINTS, color: '#ff0000' };
    const { element, peer } = await mount(el => { el.dataLayers = [row]; });
    await load(element, peer); await element.whenIdle();
    const source = [...peer.sources.values()][0], layers = [...peer.layers.values()]; peer.repaints = 0;
    element.dataLayers = [{ ...row, color: '#0000ff' }]; await element.updateComplete; await element.whenIdle();
    expect(peer.repaints).to.equal(1);
    expect([...peer.sources.values()][0] === source).to.equal(true);
    expect([...peer.layers.values()].every((layer, index) => layer === layers[index])).to.equal(true);
    element.dataLayers = [{ ...row, color: '#0000ff' }]; await element.updateComplete; await element.whenIdle();
    expect(peer.repaints).to.equal(1);
  });

  it('sanitizes repaint failure and retires the failed peer', async () => {
    const row = { sourceId: 'points', geojson: POINTS, color: '#ff0000' };
    const { element, peer } = await mount(el => { el.dataLayers = [row]; });
    await load(element, peer); await element.whenIdle();
    peer.triggerRepaint = () => { throw new Error('private repaint diagnostic'); };
    element.dataLayers = [{ ...row, color: '#0000ff' }]; await element.updateComplete;
    try { await element.whenIdle(); } catch { /* The existing sanitized resource failure is expected. */ }
    expect(peer.removed).to.equal(true);
    expect(element.shadowRoot?.textContent?.includes('private repaint diagnostic')).to.equal(false);
  });

  it('reports an image footprint click with authored source identity and no invented feature identity', async () => {
    const corners = [[0, 1], [1, 1], [1, 0], [0, 0]] as const;
    const { element, peer } = await mount(el => { el.dataLayers = [{ kind: 'image', sourceId: 'heat', url: 'https://example.test/a.png', coordinates: corners }]; });
    await load(element, peer);
    const layer = [...peer.layers.values()].find(value => (value as { id: string }).id.endsWith('-hit')) as { id: string; source: string } | undefined;
    expect(layer !== undefined, 'interactive image requires a native footprint layer').to.equal(true);
    const feature = (peer.sourceDescriptors.get(layer!.source) as { data: object }).data;
    peer.hits = [{ ...feature, layer: { id: layer!.id }, source: layer!.source }];
    let detail: unknown;
    element.addEventListener('lr-map-click', event => { detail = event.detail; });
    peer.fire('click', { point: { x: 1, y: 2 }, lngLat: { lng: 0.5, lat: 0.5 } });
    expect(detail).to.include({ origin: 'data-layer', sourceId: 'heat' });
    const hit = (detail as { hit: Record<string, unknown> }).hit;
    expect(hit['source']).to.equal('heat'); expect(hit['properties']).to.deep.equal({});
    expect(Object.hasOwn(hit, 'id') || Object.hasOwn(hit, 'sourceLayer') || Object.hasOwn(hit, 'target')).to.equal(false);
    expect(Object.isFrozen(hit)).to.equal(true);
    expect(element.setFeatureState({ origin: 'data-layer', source: 'heat', id: 1 }, { selected: true })).to.equal(false);
  });

  it('uses native hit order for image ties and explicit priority across overlapping footprints', async () => {
    const corners = [[0, 1], [1, 1], [1, 0], [0, 0]] as const;
    const rows = [
      { kind: 'image' as const, sourceId: 'bottom', url: 'https://example.test/a.png', coordinates: corners, priority: 4 },
      { kind: 'image' as const, sourceId: 'top', url: 'https://example.test/b.png', coordinates: corners, priority: 0 },
    ];
    const { element, peer } = await mount(el => { el.dataLayers = rows; }); await load(element, peer);
    // Native queries list rendered features topmost first, so derive the order from the render stack.
    const hitLayers = peer.order.filter(id => id.endsWith('-hit')).map(id => peer.layers.get(id)) as { id: string; source: string }[];
    expect(hitLayers.length).to.equal(2);
    peer.hits = hitLayers.slice().reverse().map(layer => ({ ...(peer.sourceDescriptors.get(layer.source) as { data: object }).data, layer: { id: layer.id } }));
    const sources: (string | undefined)[] = [];
    element.addEventListener('lr-map-click', event => { sources.push(event.detail.sourceId); });
    peer.fire('click', { point: { x: 1, y: 2 }, lngLat: { lng: 0.5, lat: 0.5 } });
    expect(sources).to.deep.equal(['bottom']);
    element.dataLayers = rows.map(row => ({ ...row, priority: 0 })); await element.updateComplete; await element.whenIdle();
    peer.fire('click', { point: { x: 1, y: 2 }, lngLat: { lng: 0.5, lat: 0.5 } });
    expect(sources).to.deep.equal(['bottom', 'top']);
  });

  it('clears footprint hover and excludes a hidden category without promoting its proxy to basemap state', async () => {
    const row = { kind: 'canvas' as const, sourceId: 'heat', canvas: document.createElement('canvas'),
      coordinates: [[0, 1], [1, 1], [1, 0], [0, 0]] as const, category: 'heat' };
    const { element, peer } = await mount(el => { el.dataLayers = [row]; }); await load(element, peer);
    const layer = [...peer.layers.values()].find(value => (value as { id: string }).id.endsWith('-hit')) as { id: string; source: string };
    expect(layer !== undefined).to.equal(true);
    peer.hits = [{ ...(peer.sourceDescriptors.get(layer.source) as { data: object }).data, layer: { id: layer.id } }];
    let entered = 0, left = 0; const clicked: (string | undefined)[] = [];
    element.addEventListener('lr-map-feature-enter', () => { entered++; }); element.addEventListener('lr-map-feature-leave', () => { left++; });
    element.addEventListener('lr-map-click', event => { clicked.push(event.detail.sourceId); });
    peer.fire('mousemove', { point: { x: 1, y: 2 }, lngLat: { lng: 0.5, lat: 0.5 } });
    expect(entered).to.equal(1); expect(peer.canvas.style.cursor).to.equal('pointer');
    element.interactiveBasemapLayers = [{ layerId: layer.id }]; element.hiddenCategories = ['heat'];
    await element.updateComplete; await element.whenIdle();
    expect(left).to.equal(1); expect(peer.canvas.style.cursor).to.equal('');
    expect(element.setFeatureState({ origin: 'basemap', source: layer.source, id: 1 }, { selected: true })).to.equal(false);
    peer.fire('click', { point: { x: 1, y: 2 }, lngLat: { lng: 0.5, lat: 0.5 } });
    expect(clicked).to.deep.equal([undefined]);
  });

  it('updates the footprint in place, restores it after style replacement and removes both owned resources', async () => {
    const row = { kind: 'image' as const, sourceId: 'heat', url: 'https://example.test/a.png', coordinates: [[0, 1], [1, 1], [1, 0], [0, 0]] as const };
    const { element, peer } = await mount(el => { el.dataLayers = [row]; }); await load(element, peer);
    const layer = [...peer.layers.values()].find(value => (value as { id: string }).id.endsWith('-hit')) as { id: string; source: string };
    expect(layer !== undefined).to.equal(true);
    const source = peer.sources.get(layer.source); const writes = peer.sourceWrites;
    const coordinates = [[2, 3], [3, 3], [3, 2], [2, 2]] as const;
    element.dataLayers = [{ ...row, coordinates }]; await element.updateComplete; await element.whenIdle();
    expect(peer.sources.get(layer.source) === source).to.equal(true); expect(peer.sourceWrites).to.equal(writes);
    expect((peer.sourceDescriptors.get(layer.source) as { data: { geometry: { coordinates: unknown } } }).data.geometry.coordinates).to.deep.equal([[...coordinates, coordinates[0]]]);
    element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE }; await element.updateComplete; await element.whenStyleReady();
    const replay = [...peer.layers.values()].find(value => (value as { id: string }).id.endsWith('-hit')) as { id: string; source: string };
    expect(replay !== undefined).to.equal(true);
    expect((peer.sourceDescriptors.get(replay.source) as { data: { geometry: { coordinates: unknown } } }).data.geometry.coordinates).to.deep.equal([[...coordinates, coordinates[0]]]);
    element.dataLayers = []; await element.updateComplete; await element.whenIdle();
    expect(peer.sources.size).to.equal(0); expect(peer.layers.size).to.equal(0);
  });

  it('reserves footprint identifiers without replacing an authored source and drops disabled interaction resources', async () => {
    const row = { kind: 'image' as const, sourceId: 'heat', url: 'https://example.test/a.png', coordinates: [[0, 1], [1, 1], [1, 0], [0, 0]] as const };
    const collision = 'lr-external-layer-0-hit-source';
    const { element, peer } = await mount(el => {
      el.overlays = { sources: [{ id: collision, source: { type: 'geojson', data: POINTS } }], layers: [] }; el.dataLayers = [row];
    }); await load(element, peer);
    const authored = peer.sources.get(collision);
    const layer = [...peer.layers.values()].find(value => (value as { id: string }).id.endsWith('-hit')) as { source: string };
    expect(layer.source).not.to.equal(collision); expect(authored !== undefined).to.equal(true);
    element.dataLayers = [{ ...row, interactive: false }]; await element.updateComplete; await element.whenIdle();
    expect([...peer.layers.keys()].some(id => id.endsWith('-hit'))).to.equal(false);
    expect(peer.sources.get(collision) === authored).to.equal(true);
    expect([...peer.layers.values()].some(value => (value as { type: string }).type === 'raster')).to.equal(true);
  });

  it('prepares actual external source families and vector source-layer before publishing style readiness', async () => {
    const prepared: unknown[] = []; OwnedMap.prepare = async input => { prepared.push(input); };
    const canvas = document.createElement('canvas');
    const corners = [[0, 1], [1, 1], [1, 0], [0, 0]] as const;
    const { element, peer } = await mount(el => {
      el.dataLayers = [
        { kind: 'vector', sourceId: 'roads', source: { tiles: ['https://example.test/{z}/{x}/{y}.pbf'] }, sourceLayer: 'transport', render: 'line' },
        { kind: 'raster', sourceId: 'tiles', source: { tiles: ['https://example.test/{z}/{x}/{y}.png'] } },
        { kind: 'image', sourceId: 'image', url: 'https://example.test/image.png', coordinates: corners },
        { kind: 'canvas', sourceId: 'canvas', canvas, coordinates: corners },
      ];
    });
    await load(element, peer);
    expect([...peer.sourceDescriptors.values()].map(source => (source as { type: string }).type)).to.deep.equal(['vector', 'raster', 'image', 'geojson', 'canvas', 'geojson']);
    const request = prepared.find(value => Object.values((value as { sources?: Record<string, unknown> }).sources ?? {}).some(source => (source as { type: string }).type === 'vector')) as { layers: Record<string, unknown>[] };
    expect(request.layers.some(layer => layer['source-layer'] === 'transport')).to.equal(true);
    expect([...peer.sourceDescriptors.values()].some(source => (source as { canvas?: unknown }).canvas === canvas)).to.equal(true);
    element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE }; await element.whenStyleReady();
    expect(peer.sourceDescriptors.size).to.equal(6);
  });

  it('retains a vector source for paint changes and reports its public source-layer on clicks', async () => {
    const row = { kind: 'vector' as const, sourceId: 'roads', source: { url: 'https://example.test/vector.json' }, sourceLayer: 'roads', render: 'line' as const };
    const { element, peer } = await mount(el => { el.dataLayers = [row]; }); await load(element, peer);
    const sourceId = [...peer.sources.keys()][0]; if (!sourceId) throw new Error('Missing source');
    const original = peer.sources.get(sourceId); const writes = peer.sourceWrites;
    const layer = peer.getLayer(`${sourceId}-render`) as { id: string };
    element.dataLayers = [{ ...row, width: 8 }]; await element.updateComplete;
    await waitUntil(() => peer.getPaintProperty(layer.id, 'line-width') === 8);
    expect(peer.sources.get(sourceId) === original).to.equal(true); expect(peer.sourceWrites).to.equal(writes);
    expect(peer.getLayer(layer.id) === layer).to.equal(true);
    peer.hits = [{ type: 'Feature', properties: {}, geometry: null, layer: { id: layer.id } }];
    let detail: unknown; element.addEventListener('lr-map-click', event => { detail = event.detail; });
    peer.fire('click', { point: { x: 1, y: 2 }, lngLat: { lng: 1, lat: 2 } });
    expect(detail).to.include({ origin: 'data-layer', sourceId: 'roads', sourceLayer: 'roads' });
  });

  it('keeps source identity when GeoJSON labels change and removes labels before their source', async () => {
    const { element, peer } = await mount(el => {
      el.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: 'https://example.test/{fontstack}/{range}.pbf' };
      el.dataLayers = [{ sourceId: 'points', geojson: POINTS, label: { field: 'name' } }];
    });
    await load(element, peer);
    const sourceId = [...peer.sources.keys()][0]; if (!sourceId) throw new Error('Missing source');
    const source = peer.sources.get(sourceId);
    expect(peer.layers.has(`${sourceId}-label`)).to.equal(true);
    element.dataLayers = [{ sourceId: 'points', geojson: POINTS, label: { field: 'localized', placement: 'point' } }];
    await element.updateComplete; await element.whenIdle(); expect(peer.sources.get(sourceId) === source).to.equal(true);
    element.dataLayers = []; await element.updateComplete; await element.whenIdle();
    expect(peer.layers.size).to.equal(0); expect(peer.sources.size).to.equal(0);
  });

  it('updates image and same-canvas sources in place through the component registry', async () => {
    const canvas = document.createElement('canvas'); const corners = [[0, 1], [1, 1], [1, 0], [0, 0]] as const;
    const { element, peer } = await mount(el => { el.dataLayers = [
      { kind: 'image', sourceId: 'image', url: 'https://example.test/a.png', coordinates: corners },
      { kind: 'canvas', sourceId: 'canvas', canvas, coordinates: corners },
    ]; }); await load(element, peer);
    const original = [...peer.sources.values()]; const writes = peer.sourceWrites;
    const moved = [[-1, 1], [1, 1], [1, -1], [-1, -1]] as const;
    element.dataLayers = [
      { kind: 'image', sourceId: 'image', url: 'https://example.test/b.png', coordinates: moved },
      { kind: 'canvas', sourceId: 'canvas', canvas, coordinates: moved, animate: false },
    ]; await element.updateComplete;
    await waitUntil(() => [...peer.sourceDescriptors.values()].some(source => (source as { animate?: boolean }).animate === false));
    await element.whenIdle();
    expect([...peer.sources.values()].every((source, index) => source === original[index])).to.equal(true);
    expect(peer.sourceWrites).to.equal(writes);
    expect([...peer.sourceDescriptors.values()].some(source => (source as { url?: string }).url === 'https://example.test/b.png')).to.equal(true);
  });

  it('supersedes external preparation and ignores its late failure', async () => {
    let rejectOld!: (error: unknown) => void; let preparing = false;
    OwnedMap.prepare = async input => {
      const sources = Object.values((input as { sources?: Record<string, { type?: string }> }).sources ?? {});
      if (sources.some(source => source.type === 'vector')) {
        preparing = true; await new Promise<void>((_resolve, reject) => { rejectOld = reject; });
      }
    };
    const { element, peer } = await mount(el => { el.dataLayers = [
      { kind: 'vector', sourceId: 'data', source: { tiles: ['https://example.test/{z}/{x}/{y}.pbf'] }, sourceLayer: 'roads', render: 'line' },
    ]; });
    peer.ready = true; peer.fire('load'); await waitUntil(() => preparing);
    element.dataLayers = [{ kind: 'raster', sourceId: 'data', source: { tiles: ['https://example.test/{z}/{x}/{y}.png'] } }];
    await element.whenStyleReady(); rejectOld(new Error('obsolete preparation')); await Promise.resolve();
    expect([...peer.layers.values()].map(layer => (layer as { type: string }).type)).to.deep.equal(['raster']);
    expect(element.map === peer).to.equal(true);
  });

  it('rejects requested labels without glyphs with localized feedback and no label mutation', async () => {
    const { element, peer } = await mount(el => {
      el.strings = { mapInitializationFailed: 'Labels unavailable' };
      el.dataLayers = [{ sourceId: 'points', geojson: POINTS, label: { field: 'name' } }];
    });
    peer.ready = true; peer.fire('load');
    await waitUntil(() => element.map === undefined); await element.updateComplete;
    expect(peer.layers.size).to.equal(0);
    expect(element.shadowRoot?.querySelector('[part="error"]')?.textContent).to.include('Labels unavailable');
  });

  for (const [name, declaration] of [
    ['URL shorthand', '/fonts/test.ttf'],
    ['font face array', [{ url: '/fonts/test.ttf' }]],
    ['Unicode ranges', [{ url: '/fonts/test.ttf', 'unicode-range': ['U+26', 'U+0000-00FF', 'U+6??'] }]],
    ['empty Unicode range list', [{ url: '/fonts/test.ttf', 'unicode-range': [] }]],
  ] as const) {
    it(`admits GeoJSON labels from native font files with ${name}`, async () => {
      const { element, peer } = await mount(el => {
        const style = { ...LYRA_MAP_EMPTY_STYLE };
        Object.defineProperty(style, 'font-faces', { value: { 'Test Font': declaration }, enumerable: true });
        el.mapStyle = style;
        el.dataLayers = [{ sourceId: 'points', geojson: POINTS, label: { field: 'name', font: ['Test Font'] } }];
      });
      await load(element, peer);
      const labels = [...peer.layers.values()].filter(layer => (layer as { type?: string }).type === 'symbol');
      expect(labels).to.have.length(1);
      expect((labels[0] as { layout: Record<string, unknown> }).layout['text-font']).to.deep.equal(['Test Font']);
      expect(element.map === peer).to.equal(true);
    });
  }

  it('admits native font files from the loaded URL style and retains PBF glyph styles', async () => {
    const { element, peer } = await mount(el => {
      el.mapStyle = '/styles/map.json';
      el.dataLayers = [{ sourceId: 'points', geojson: POINTS, label: { field: 'name', font: ['Test Font'] } }];
    });
    peer.getStyle = () => ({ layers: [], 'font-faces': { 'Test Font': [{ url: '/fonts/test.ttf' }] } });
    await load(element, peer);
    expect([...peer.layers.keys()].filter(id => id.endsWith('-label'))).to.have.length(1);
    peer.getStyle = () => ({ layers: [] });
    element.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, glyphs: '/fonts/{fontstack}/{range}.pbf' };
    await element.updateComplete;
    await element.whenStyleReady();
    expect([...peer.layers.keys()].filter(id => id.endsWith('-label'))).to.have.length(1);
  });

  it('includes cluster count labels with native font files and no PBF glyph URL', async () => {
    const { element, peer } = await mount(el => {
      const style = { ...LYRA_MAP_EMPTY_STYLE };
      Object.defineProperty(style, 'font-faces', { value: { 'Test Font': '/fonts/test.ttf' }, enumerable: true });
      el.mapStyle = style;
      el.dataLayers = [{ sourceId: 'points', geojson: POINTS, cluster: { zoomOnClick: true, countFont: ['Test Font'] } }];
    });
    await load(element, peer);
    expect([...peer.layers.keys()].some(id => id.endsWith('-cluster-count'))).to.equal(true);
  });

  for (const [name, faces] of [
    ['empty map', {}], ['empty family', { '': '/fonts/test.ttf' }],
    ['empty URL', { 'Test Font': '  ' }], ['empty face array', { 'Test Font': [] }],
    ['sparse face array', { 'Test Font': new Array<unknown>(1) }],
    ['sparse Unicode range array', { 'Test Font': [{ url: '/fonts/test.ttf', 'unicode-range': new Array<unknown>(1) }] }],
    ['too many font families', Object.fromEntries(Array.from({ length: 65 }, (_, index) => [`Font ${index}`, '/fonts/test.ttf']))],
    ['bare face object', { 'Test Font': { url: '/fonts/test.ttf' } }],
    ['missing URL', { 'Test Font': [{}] }], ['non-string URL', { 'Test Font': [{ url: 1 }] }],
    ['malformed Unicode range', { 'Test Font': [{ url: '/fonts/test.ttf', 'unicode-range': ['U+7F-00'] }] }],
    ['Unicode range outside scalar space', { 'Test Font': [{ url: '/fonts/test.ttf', 'unicode-range': ['U+110000'] }] }],
    ['malformed wildcard range', { 'Test Font': [{ url: '/fonts/test.ttf', 'unicode-range': ['U+12345??'] }] }],
    ['invalid Unicode syntax', { 'Test Font': [{ url: '/fonts/test.ttf', 'unicode-range': ['invalid'] }] }],
    ['non-array Unicode ranges', { 'Test Font': [{ url: '/fonts/test.ttf', 'unicode-range': 'U+26' }] }],
    ['non-string Unicode range', { 'Test Font': [{ url: '/fonts/test.ttf', 'unicode-range': [26] }] }],
    ['blank face URL', { 'Test Font': [{ url: ' ' }] }],
    ['unknown face member', { 'Test Font': [{ url: '/fonts/test.ttf', source: '/other.ttf' }] }],
  ] as const) {
    it(`rejects requested labels with ${name} font faces before any label mutation`, async () => {
      const { element, peer } = await mount(el => {
        const style = { ...LYRA_MAP_EMPTY_STYLE };
        Object.defineProperty(style, 'font-faces', { value: faces, enumerable: true });
        el.mapStyle = style;
        el.strings = { mapInitializationFailed: 'Labels unavailable' };
        el.dataLayers = [{ sourceId: 'points', geojson: POINTS, label: { field: 'name' } }];
      });
      peer.ready = true; peer.fire('load');
      await waitUntil(() => element.map === undefined); await element.updateComplete;
      expect(peer.layers.size).to.equal(0);
      expect(element.shadowRoot?.querySelector('[part="error"]')?.textContent).to.include('Labels unavailable');
    });
  }

  for (const kind of ['families', 'face members'] as const) {
    it(`rejects oversized native font ${kind} before inspecting record descriptors`, async () => {
      let descriptorReads = 0;
      const record = new Proxy({}, {
        ownKeys() { return Array.from({ length: kind === 'families' ? 65 : 3 }, (_, index) => `key${index}`); },
        getOwnPropertyDescriptor() {
          descriptorReads++;
          return { value: '/fonts/test.ttf', configurable: true, enumerable: true, writable: true };
        },
      });
      const faces = kind === 'families' ? record : { 'Test Font': [record] };
      const { element, peer } = await mount(el => {
        const style = { ...LYRA_MAP_EMPTY_STYLE };
        Object.defineProperty(style, 'font-faces', { value: faces, enumerable: true });
        el.mapStyle = style; el.strings = { mapInitializationFailed: 'Labels unavailable' };
        el.dataLayers = [{ sourceId: 'points', geojson: POINTS, label: { field: 'name' } }];
      });
      peer.ready = true; peer.fire('load');
      await waitUntil(() => element.map === undefined); await element.updateComplete;
      expect(descriptorReads).to.equal(0); expect(peer.layers.size).to.equal(0);
    });
  }

  it('does not admit non-enumerable or symbol-only font families', async () => {
    const faces = {};
    Object.defineProperty(faces, 'Test Font', { value: '/fonts/test.ttf' });
    Object.defineProperty(faces, Symbol('Font'), { value: '/fonts/test.ttf', enumerable: true });
    const { element, peer } = await mount(el => {
      const style = { ...LYRA_MAP_EMPTY_STYLE };
      Object.defineProperty(style, 'font-faces', { value: faces, enumerable: true });
      el.mapStyle = style; el.strings = { mapInitializationFailed: 'Labels unavailable' };
      el.dataLayers = [{ sourceId: 'points', geojson: POINTS, label: { field: 'name' } }];
    });
    peer.ready = true; peer.fire('load');
    await waitUntil(() => element.map === undefined); await element.updateComplete;
    expect(peer.layers.size).to.equal(0);
  });

  for (const kind of ['faces', 'ranges'] as const) {
    it(`rejects oversized native font ${kind} before reading their entries`, async () => {
      let entryReads = 0;
      const entries: unknown[] = []; entries.length = 1000000;
      const oversized = new Proxy(entries, {
        getOwnPropertyDescriptor(target, key) {
          if (typeof key === 'string' && /^\d+$/.test(key)) {
            entryReads++;
            return { value: kind === 'faces' ? { url: '/fonts/test.ttf' } : 'U+26',
              writable: true, configurable: true, enumerable: true };
          }
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      });
      const declaration = kind === 'faces' ? oversized : [{ url: '/fonts/test.ttf', 'unicode-range': oversized }];
      const { element, peer } = await mount(el => {
        const style = { ...LYRA_MAP_EMPTY_STYLE };
        Object.defineProperty(style, 'font-faces', { value: { 'Test Font': declaration }, enumerable: true });
        el.mapStyle = style; el.strings = { mapInitializationFailed: 'Labels unavailable' };
        el.dataLayers = [{ sourceId: 'points', geojson: POINTS, label: { field: 'name' } }];
      });
      peer.ready = true; peer.fire('load');
      await waitUntil(() => element.map === undefined); await element.updateComplete;
      expect(entryReads).to.equal(0); expect(peer.layers.size).to.equal(0);
      expect(element.shadowRoot?.querySelector('[part="error"]')?.textContent).to.include('Labels unavailable');
    });
  }

  for (const location of ['style', 'family', 'entry', 'face', 'ranges', 'range-entry', 'glyphs'] as const) {
    it(`does not invoke a ${location} font provider getter when rejecting labels`, async () => {
      let reads = 0;
      const getter = { enumerable: true, get() { reads++; throw new Error('Unreadable font provider'); } };
      const style = { ...LYRA_MAP_EMPTY_STYLE };
      const face = { url: '/fonts/test.ttf' };
      const faces = { 'Test Font': [face] };
      if (location === 'style') Object.defineProperty(style, 'font-faces', getter);
      else {
        Object.defineProperty(style, 'font-faces', { value: faces, enumerable: true });
        if (location === 'family') Object.defineProperty(faces, 'Test Font', getter);
        if (location === 'entry') Object.defineProperty(faces['Test Font'], '0', getter);
        if (location === 'range-entry') {
          const ranges = ['U+26']; Object.defineProperty(ranges, '0', getter);
          Object.defineProperty(face, 'unicode-range', { value: ranges, enumerable: true });
        }
        if (location === 'face') Object.defineProperty(face, 'url', getter);
        if (location === 'ranges') Object.defineProperty(face, 'unicode-range', getter);
        if (location === 'glyphs') Object.defineProperty(style, 'glyphs', getter);
      }
      const { element, peer } = await mount(el => {
        el.mapStyle = style; el.strings = { mapInitializationFailed: 'Labels unavailable' };
        el.dataLayers = [{ sourceId: 'points', geojson: POINTS, label: { field: 'name' } }];
      });
      peer.ready = true; peer.fire('load');
      await waitUntil(() => element.map === undefined); await element.updateComplete;
      expect(reads).to.equal(0); expect(peer.layers.size).to.equal(0);
      expect(element.shadowRoot?.querySelector('[part="error"]')?.textContent).to.include('Labels unavailable');
    });
  }

  it('switches one business source between GeoJSON and external families without leaving native resources', async () => {
    const { element, peer } = await mount(el => { el.dataLayers = [{ sourceId: 'same', geojson: POINTS }]; });
    await load(element, peer); expect(peer.layers.size).to.equal(3);
    element.dataLayers = [{ kind: 'raster', sourceId: 'same', source: { tiles: ['https://example.test/{z}/{x}/{y}.png'] } }];
    await element.updateComplete; await waitUntil(() => peer.layers.size === 1);
    expect(peer.sources.size).to.equal(1);
    element.dataLayers = [{ sourceId: 'same', geojson: POINTS }]; await element.updateComplete;
    await waitUntil(() => peer.layers.size === 3); expect(peer.sources.size).to.equal(1);
  });
  for (const reentrant of [false, true]) {
    it(`recovers complete choropleth paint and readiness after ${reentrant ? 'multiple nested generations' : 'data supersession'}`, async () => {
      const initial = { sourceId: 'regions', geojson: POINTS, field: 'value',
        stops: [[0, '#ff0000'], [1, '#ff0000']] as const, noData: { color: '#cccccc', strokeColor: '#000000' } };
      const { element, peer } = await mount(el => {
        el.choropleth = initial; el.style.setProperty('--lr-map-choropleth-fill-opacity', '0.4');
      });
      await load(element, peer); await element.whenIdle();
      const layerId = [...peer.layers.keys()].find(id => id.endsWith('-fill'))!;
      const source = [...peer.sources.values()][0], layer = peer.getLayer(layerId);
      for (const [key, value] of Object.entries((layer as { paint: Record<string, unknown> }).paint)) peer.paint.set(`${layerId}:${key}`, value);
      const original = peer.setPaintProperty.bind(peer); let interrupted = false;
      peer.repaints = 0;
      peer.setPaintProperty = (id, key, value) => {
        original(id, key, value);
        if (!interrupted && key === 'fill-color') {
          interrupted = true;
          if (reentrant) {
            const internal = element as unknown as { reconcileGeneratedLayers(): Promise<void> };
            void internal.reconcileGeneratedLayers();
            void internal.reconcileGeneratedLayers();
          } else element.dataLayers = [];
        }
        return peer;
      };
      const updatePaint = async () => {
        element.choropleth = { ...initial, stops: [[0, '#0000ff'], [1, '#0000ff']], noData: { color: '#cccccc', strokeColor: '#00ff00' } };
        await element.updateComplete; await element.whenIdle();
      };
      if (reentrant) await updatePaint();
      else expect(await captureReentrantUpdateWarning(element.localName, updatePaint)).to.equal(1);
      expect(interrupted).to.equal(true); expect(peer.removed).to.equal(false);
      expect(peer.getPaintProperty(layerId, 'fill-opacity')).to.equal(0.4);
      expect(JSON.stringify(peer.getPaintProperty(layerId, 'fill-outline-color'))).to.include('#00ff00');
      expect(JSON.stringify(peer.getPaintProperty(layerId, 'fill-color'))).to.include('#0000ff');
      expect(peer.repaints).to.be.greaterThan(0);
      expect([...peer.sources.values()][0] === source).to.equal(true); expect(peer.getLayer(layerId) === layer).to.equal(true);
    });
  }

});
