import { expect, fixtureCleanup, waitUntil } from '@open-wc/testing';
import { captureReentrantUpdateWarning } from '../../../../test/expected-lit-update.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE } from '../../lr-map.js';
import { admitMapOverlays } from './map-overlay-admission.js';
import { loadMapFeatureStateRuntime } from './map-feature-loader.js';
import { OwnedMap, originalObserver, originalContext, POINTS, mount, load } from '../../../../test/map-external-component-fixtures.js';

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
});
