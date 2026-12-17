import { expect, oneEvent, waitUntil } from '@open-wc/testing';
import { centerPixel, clickCanvas, color, geometry, localStyle, mount, peer, setupNativeMap } from '../../../../test/map-native-fixtures.js';
import { createMapModule, createMapModuleDemo, createMapModulePublisher } from '../../../../test/map-module-composition.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraMapGeoJsonDataLayer, LyraMapOverlays } from './map.class.js';

/** Every node an admission walk would visit: containers, strings, numbers and booleans alike. */
function countValues(root: unknown): number {
  let count = 0; const stack: unknown[] = [root];
  while (stack.length) {
    const value = stack.pop(); count += 1;
    if (Array.isArray(value)) stack.push(...value);
    else if (value !== null && typeof value === 'object') stack.push(...Object.values(value));
  }
  return count;
}
/** A 100 x 71 grid of 2-degree cells with 25-vertex rings; cell (50, 35), id 3550, is centred on 0,0. */
function largeGrid(color: string) {
  const features = [];
  for (let j = 0; j < 71; j++) for (let i = 0; i < 100; i++) {
    const x = (i - 50) * 2, y = (j - 35) * 2, ring: number[][] = [];
    const corners = [[x - 1, y - 1], [x + 1, y - 1], [x + 1, y + 1], [x - 1, y + 1]];
    for (let side = 0; side < 4; side++) {
      const [ax, ay] = corners[side]!, [bx, by] = corners[(side + 1) % 4]!;
      for (let step = 0; step < 6; step++) ring.push([ax! + (bx! - ax!) * step / 6, ay! + (by! - ay!) * step / 6]);
    }
    ring.push([...ring[0]!]);
    features.push({ type: 'Feature', id: j * 100 + i, properties: { kind: i === 49 && j === 35 ? 'excluded' : 'cell', color },
      geometry: { type: 'Polygon', coordinates: [ring] } });
  }
  return { type: 'FeatureCollection', features };
}
function largeOverlays(data: unknown): LyraMapOverlays {
  return { sources: [{ id: 'grid', source: { type: 'geojson', data } },
    { id: 'marker', source: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[40, -10], [40, 10]] } } } }], layers: [
    { interactive: false, layer: { id: 'marker-line', type: 'line', source: 'marker', paint: { 'line-color': '#00ff00', 'line-width': 4 } } },
    { interactive: true, before: 'marker-line', layer: { id: 'grid-fill', type: 'fill', source: 'grid', minzoom: 2, maxzoom: 6,
      filter: ['!=', ['get', 'kind'], 'excluded'],
      paint: {
        'fill-color': ['coalesce', ['feature-state', 'color'], ['match', ['get', 'kind'], 'cell', ['get', 'color'], '#000000']],
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 2, 1, 5, 1, 5.5, 0],
      } } },
  ] };
}

describe('lr-map actual modular companion integration', function () {
  this.timeout(45000);
  const cleanup = setupNativeMap();
  afterEach(async () => {
    try { await resetMouse(); } finally { cleanup(); }
  });

  for (const engine of ['modular', 'maplibre'] as const) {
    it(`reads paged members of a clicked cluster with the actual ${engine} engine`, async () => {
      const { el } = await mount(map => {
        map.engine = engine;
        map.overlays = {};
        map.dataLayers = [{
          sourceId: 'pins',
          cluster: {},
          geojson: {
            type: 'FeatureCollection',
            features: [1, 2, 3].map(id => ({
              type: 'Feature',
              id,
              properties: { name: `Point ${id}` },
              geometry: { type: 'Point', coordinates: [id / 100, 0] },
            })),
          },
        }];
      });
      const clicked = oneEvent(el, 'lr-map-click');
      await clickCanvas(el);
      const { detail } = await clicked;
      expect(detail.origin).to.equal('cluster');
      expect(detail.sourceId).to.equal('pins');
      const clusterId = detail.feature?.properties?.['cluster_id'];
      expect(clusterId).to.be.a('number');
      const first = await el.getClusterLeaves(detail.sourceId, clusterId, { limit: 2 });
      const second = await el.getClusterLeaves(detail.sourceId, clusterId, { limit: 2, offset: 2 });
      expect(first).to.have.length(2);
      expect(second).to.have.length(1);
      const members = [...first, ...second].sort((a, b) => Number(a.id) - Number(b.id));
      expect(members.map(feature => feature.properties?.['name'])).to.deep.equal(['Point 1', 'Point 2', 'Point 3']);
      expect(members.map(feature => feature.geometry.type)).to.deep.equal(['Point', 'Point', 'Point']);
      expect(await el.getClusterLeaves(detail.sourceId, clusterId, { offset: 3 })).to.deep.equal([]);
    });

    it(`updates retained static canvas pixels by revision in ${engine}`, async () => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 8;
      const draw = (fill: string) => { const context = canvas.getContext('2d')!; context.fillStyle = fill; context.fillRect(0, 0, 8, 8); };
      draw('#ff0000');
      const layer = { kind: 'canvas' as const, sourceId: 'retained', canvas, animate: false,
        coordinates: [[-10, 10], [10, 10], [10, -10], [-10, -10]] as const };
      const { el } = await mount(element => { element.engine = engine; element.overlays = {}; element.dataLayers = [layer]; });
      const map = peer(el), id = Object.entries(map.getStyle().sources).find(([, source]) => (source as { type?: string }).type === 'canvas')![0];
      const source = map.getSource(id), nativeLayer = map.getLayer(`${id}-render`);
      color(await centerPixel(el), [255, 0, 0, 255]); draw('#0000ff');
      color(await centerPixel(el), [255, 0, 0, 255]);
      const uploaded = new Promise<number[]>(resolve => {
        const rendered = () => {
          map.off('render', rendered); const drawing = map.getCanvas(), gl = drawing.getContext('webgl2')!, rgba = new Uint8Array(4);
          gl.readPixels(Math.floor(drawing.width / 2), Math.floor(drawing.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
          resolve(Array.from(rgba));
        };
        map.on('render', rendered);
      });
      el.dataLayers = [{ ...layer, redrawRevision: 1 }]; await el.updateComplete; await el.whenIdle();
      color(await uploaded, [0, 0, 255, 255]);
      expect(map.getSource(id) === source).to.equal(true); expect(map.getLayer(`${id}-render`) === nativeLayer).to.equal(true);
      expect((source as { hasTransition(): boolean }).hasTransition()).to.equal(false);
      draw('#00ff00'); el.dataLayers = [{ ...layer, redrawRevision: 1 }]; await el.updateComplete; await el.whenIdle();
      color(await centerPixel(el), [0, 0, 255, 255]);
      el.mapStyle = localStyle(); await el.updateComplete; await el.whenIdle();
      color(await centerPixel(el), [0, 255, 0, 255]);
    });

    it(`updates and replays validated local image pixels without replacing its source in ${engine}`, async () => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 8;
      const image = (fill: string) => { const context = canvas.getContext('2d')!; context.fillStyle = fill; context.fillRect(0, 0, 8, 8); return canvas.toDataURL('image/png'); };
      const row = { kind: 'image' as const, sourceId: 'local', url: image('#ff0000'), coordinates: [[-10, 10], [10, 10], [10, -10], [-10, -10]] as const };
      const { el } = await mount(element => { element.engine = engine; element.overlays = {}; element.dataLayers = [row]; });
      const map = peer(el), id = Object.entries(map.getStyle().sources).find(([, source]) => (source as { type?: string }).type === 'image')![0];
      const source = map.getSource(id), layer = map.getLayer(`${id}-render`);
      color(await centerPixel(el), [255, 0, 0, 255]);
      el.dataLayers = [{ ...row, url: image('#0000ff') }]; await el.updateComplete; await el.whenIdle();
      color(await centerPixel(el), [0, 0, 255, 255]);
      expect(map.getSource(id) === source).to.equal(true); expect(map.getLayer(`${id}-render`) === layer).to.equal(true);
      el.mapStyle = localStyle(); await el.updateComplete; await el.whenIdle(); color(await centerPixel(el), [0, 0, 255, 255]);
    });
  }

  it('M05 exports fresh native pixels with attribution and excludes DOM overlays for both engines', async () => {
    for (const engine of ['modular', 'maplibre'] as const) {
      const { el } = await mount(map => { map.engine = engine; map.controls = { attribution: false }; });
      try {
        const overlay = document.createElement('div'); overlay.slot = 'anchor';
        overlay.style.cssText = 'inline-size:180px;block-size:100px;background:#00ff00'; el.append(overlay);
        el.anchorLngLat = [0, 0]; await el.updateComplete;
        await waitUntil(() => !el.shadowRoot!.querySelector<HTMLElement>('[part="anchor"]')!.hidden);
        el.mapStyle = localStyle(); await el.updateComplete; await el.whenIdle();
        expect(el.setFeatureState({ origin: 'overlay', source: 'local-area', id: 7 }, { selected: true })).to.equal(true);
        const blob = await el.exportImage();
        expect(blob.type, engine).to.equal('image/png');
        expect([...new Uint8Array(await blob.slice(0, 8).arrayBuffer())]).to.deep.equal([137, 80, 78, 71, 13, 10, 26, 10]);
        const bitmap = await createImageBitmap(blob);
        try {
          const native = peer(el).getCanvas(), canvas = document.createElement('canvas');
          expect(bitmap.width, engine).to.equal(native.width); expect(bitmap.height, engine).to.be.greaterThan(native.height);
          canvas.width = bitmap.width; canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0);
          color([...ctx.getImageData(Math.floor(native.width / 2), Math.floor(native.height / 2), 1, 1).data], [0, 0, 255, 255]);
          const footer = ctx.getImageData(0, native.height, bitmap.width, bitmap.height - native.height).data;
          let dark = 0; for (let i = 0; i < footer.length; i += 4) if (footer[i]! < 150 && footer[i + 1]! < 150 && footer[i + 2]! < 150 && footer[i + 3]! > 200) dark++;
          expect(dark, `${engine} attribution text painted with controls disabled`).to.be.greaterThan(20);
        } finally { bitmap.close(); }
        const withoutCredits = await createImageBitmap(await el.exportImage({ attribution: false }));
        try { expect(withoutCredits.height).to.equal(peer(el).getCanvas().height); } finally { withoutCredits.close(); }
      } finally { el.remove(); }
    }
  });

  it('renders a 600,000-value GeoJSON overlay with native paint, filter, zoom gating, order, picking and state across style swaps', async () => {
    const data = largeGrid('#ff0000');
    expect(countValues(data)).to.be.greaterThan(600_000);
    const { el } = await mount(map => { map.overlays = largeOverlays(data); });
    const map = peer(el); const clicks: { origin?: string; sourceId?: string; hit?: { id?: unknown; source: string } }[] = [];
    el.addEventListener('lr-map-click', event => { clicks.push(event.detail); });
    const ids = map.getStyle().layers.map(layer => layer.id);
    expect(ids.indexOf('grid-fill')).to.be.lessThan(ids.indexOf('marker-line'));
    color(await centerPixel(el), [255, 0, 0, 255]);
    await clickCanvas(el); await waitUntil(() => clicks.length === 1);
    expect(clicks[0]!.origin).to.equal('overlay'); expect(clicks[0]!.sourceId).to.equal('grid');
    expect(clicks[0]!.hit!.id).to.equal(3550); expect(clicks[0]!.hit!.source).to.equal('grid');
    const excluded = map.project([-2, 0]), box = map.getCanvas().getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(box.left + excluded.x), Math.round(box.top + excluded.y)] });
    await waitUntil(() => clicks.length === 2); expect(clicks[1]!.hit).to.equal(undefined);
    const target = { origin: 'overlay' as const, source: 'grid', id: 3550 };
    expect(el.setFeatureState(target, { color: '#0000ff' })).to.equal(true); await el.whenIdle();
    color(await centerPixel(el), [0, 0, 255, 255]);
    for (const [zoom, painted] of [[5.75, false], [6.5, false], [3, true]] as const) {
      expect(el.jumpTo({ zoom })).to.equal(true); await el.whenIdle();
      if (!painted) color(await centerPixel(el), [255, 255, 255, 255]);
      const count = clicks.length; await clickCanvas(el); await waitUntil(() => clicks.length > count);
      expect(clicks.at(-1)!.hit === undefined, `zoom ${zoom}`).to.equal(!painted);
    }
    for (let swap = 0; swap < 3; swap++) {
      el.mapStyle = localStyle(); await el.updateComplete; await el.whenIdle();
      expect(map.getSource('grid') !== undefined, `swap ${swap}`).to.equal(true);
      const order = map.getStyle().layers.map(layer => layer.id);
      expect(order.indexOf('grid-fill')).to.be.lessThan(order.indexOf('marker-line'));
      color(await centerPixel(el), [0, 0, 255, 255]);
    }
    const source = map.getSource('grid');
    el.overlays = largeOverlays(largeGrid('#00ff00')); await el.updateComplete; await el.whenIdle();
    expect(map.getSource('grid') === source).to.equal(true); expect(el.getFeatureState(target)).to.equal(undefined);
    color(await centerPixel(el), [0, 255, 0, 255]);
  });

  it('supplies lazy SDF icons, takes a sprite catalog beyond 64 and changes images without re-adding layers', async () => {
    const square = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#ffffff"/></svg>';
    const catalog = Array.from({ length: 100 }, (_, index) => ({ id: `poi-${index}`, width: 8, height: 8, pixelRatio: 1,
      source: { kind: 'svg' as const, markup: square.replace('#ffffff', '#ff0000') } }));
    const asked: string[] = [];
    const pins: LyraMapOverlays = { sources: [{ id: 'pins', source: { type: 'geojson', data: { type: 'FeatureCollection', features: [
      { type: 'Feature', id: 1, properties: { icon: 'station-body' }, geometry: { type: 'Point', coordinates: [0, 0] } }] } } }],
    layers: [{ interactive: true, layer: { id: 'pins-icon', type: 'symbol', source: 'pins',
      layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true }, paint: { 'icon-color': '#0000ff' } } }] };
    const { el } = await mount(map => {
      map.overlays = pins; map.images = catalog;
      map.imageProvider = async id => { asked.push(id); return { id, width: 32, height: 32, pixelRatio: 1, sdf: true, source: { kind: 'svg', markup: square } }; };
    });
    const map = peer(el);
    await waitUntil(() => map.hasImage('station-body'), 'provider image added'); await el.whenIdle();
    expect(asked).to.deep.equal(['station-body']); expect(map.hasImage('poi-99')).to.equal(true);
    color(await centerPixel(el), [0, 0, 255, 255]);
    const clicked = oneEvent(el, 'lr-map-click'); await clickCanvas(el);
    const detail = (await clicked).detail; expect(detail.sourceId).to.equal('pins'); expect(detail.hit?.id).to.equal(1);
    const layer = map.getLayer('pins-icon');
    el.images = [...catalog.slice(1), { ...catalog[0]!, id: 'poi-extra' }]; await el.updateComplete; await el.whenIdle();
    expect(map.hasImage('poi-0')).to.equal(false); expect(map.hasImage('poi-extra')).to.equal(true);
    expect(map.getLayer('pins-icon') === layer).to.equal(true);
    el.mapStyle = localStyle(); await el.updateComplete; await el.whenIdle();
    await waitUntil(() => map.hasImage('station-body'), 'provider image re-added after a style swap');
    expect(asked).to.deep.equal(['station-body']); color(await centerPixel(el), [0, 0, 255, 255]);
    el.overlays = {}; await el.updateComplete; await el.whenIdle();
    el.imageProvider = undefined; await el.updateComplete; await el.whenIdle();
    expect(map.hasImage('station-body')).to.equal(false);
  });

  it('M08 queries real canvas footprints through priority, zoom, category, update, replay and removal', async () => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 8;
    const context = canvas.getContext('2d')!; context.fillStyle = '#0000ff'; context.fillRect(0, 0, 2, 8);
    expect(context.getImageData(4, 4, 1, 1).data[3]).to.equal(0);
    const coordinates = [[-5, 5], [5, 5], [5, -5], [-5, -5]] as const;
    const bottom = { kind: 'canvas' as const, sourceId: 'bottom', canvas, coordinates, animate: false, minZoom: 0, maxZoom: 4, category: 'bottom' };
    const top = { ...bottom, sourceId: 'top', category: 'top' };
    const { el } = await mount(element => { element.overlays = {}; element.dataLayers = [bottom, top]; });
    const map = peer(el); const clicks: { sourceId?: string; hit?: { source: string; id?: unknown; sourceLayer?: string; target?: unknown } }[] = [];
    el.addEventListener('lr-map-click', event => { clicks.push(event.detail); });
    const hitLayers = () => map.getStyle().layers.filter(layer => layer.id.endsWith('-hit')).map(layer => layer.id);
    expect(hitLayers().length, 'interactive canvas requires real native footprint layers').to.equal(2);
    const point = map.project([0, 0]);
    const canvasBox = map.getCanvas().getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(canvasBox.left + point.x), Math.round(canvasBox.top + point.y)] });
    await waitUntil(() => map.getCanvas().style.cursor === 'pointer', 'Native footprint hover owns the pointer cursor');
    expect([...new Set(map.queryRenderedFeatures(point, { layers: hitLayers() }).map(feature => feature.layer.id))].sort()).to.deep.equal(hitLayers().sort());
    await clickCanvas(el); await waitUntil(() => clicks.length === 1);
    expect(clicks.at(-1)!.sourceId).to.equal('top'); expect(clicks.at(-1)!.hit!.source).to.equal('top');
    expect(clicks.at(-1)!.hit!.id).to.equal(undefined); expect(clicks.at(-1)!.hit!.sourceLayer).to.equal(undefined);
    expect(clicks.at(-1)!.hit!.target).to.equal(undefined);
    await clickCanvas(el, 0.9); await waitUntil(() => clicks.length === 2);
    expect(clicks.at(-1)!.sourceId).to.equal(undefined); expect(clicks.at(-1)!.hit).to.equal(undefined);
    el.dataLayers = [{ ...bottom, priority: 9 }, top]; await el.updateComplete; await el.whenIdle();
    await clickCanvas(el); await waitUntil(() => clicks.length === 3); expect(clicks.at(-1)!.sourceId).to.equal('bottom');
    el.hiddenCategories = ['bottom']; await el.updateComplete; await el.whenIdle();
    await clickCanvas(el); await waitUntil(() => clicks.length === 4); expect(clicks.at(-1)!.sourceId).to.equal('top');
    expect(el.jumpTo({ zoom: 5 })).to.equal(true); await el.whenIdle();
    await clickCanvas(el); await waitUntil(() => clicks.length === 5); expect(clicks.at(-1)!.hit).to.equal(undefined);
    expect(el.jumpTo({ zoom: 3 })).to.equal(true); await el.whenIdle();
    el.mapStyle = localStyle(); await el.updateComplete; await el.whenIdle();
    await clickCanvas(el); await waitUntil(() => clicks.length === 6); expect(clicks.at(-1)!.sourceId).to.equal('top');
    const moved = [[10, 5], [20, 5], [20, -5], [10, -5]] as const;
    el.dataLayers = [{ ...bottom, coordinates: moved }, { ...top, coordinates: moved }]; await el.updateComplete; await el.whenIdle();
    await clickCanvas(el); await waitUntil(() => clicks.length === 7); expect(clicks.at(-1)!.hit).to.equal(undefined);
    const movedPoint = map.project([15, 0]), box = map.getCanvas().getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.round(box.left + movedPoint.x), Math.round(box.top + movedPoint.y)] });
    await waitUntil(() => clicks.length === 8); expect(clicks.at(-1)!.sourceId).to.equal('top');
    el.dataLayers = []; await el.updateComplete; await el.whenIdle();
    expect(hitLayers()).to.deep.equal([]); expect(Object.keys(map.getStyle().sources)).to.deep.equal([]);
    expect(map.getCanvas().style.cursor).not.to.equal('pointer');
    await clickCanvas(el); await waitUntil(() => clicks.length === 9); expect(clicks.at(-1)!.hit).to.equal(undefined);
  });

  it('replays eight modules with attributed hits and feature state while updating and removing independently', async () => {
    let modules = createMapModuleDemo('#ff0000');
    // Place districts at the existing native harness's center for deterministic picking.
    modules = Object.freeze({ ...modules, districts: createMapModule('districts', geometry(7), '#ff0000') });
    const { el } = await mount(map => { map.overlays = {}; });
    const publish = createMapModulePublisher(value => { el.overlays = value; });
    publish(modules); await el.updateComplete; await el.whenIdle();
    const source = peer(el).getSource('city:districts:data');
    const target = { origin: 'overlay' as const, source: 'city:districts:data', id: 7 };
    color(await centerPixel(el, 0.49, 0.51), [255, 0, 0, 255]);
    expect(el.setFeatureState(target, { color: '#0000ff' })).to.equal(true);
    await el.whenIdle();
    color(await centerPixel(el, 0.49, 0.51), [0, 0, 255, 255]);
    // Districts cover the center; other modules do not cover this interior coordinate.
    const clicked = oneEvent(el, 'lr-map-click'); await clickCanvas(el, 0.49, 0.51);
    const detail = (await clicked).detail;
    expect(detail.hit?.origin).to.equal('overlay'); expect(detail.sourceId).to.equal('city:districts:data');
    expect(detail.hit?.id).to.equal(7);
    const roads = createMapModule('roads', modules.roads!.sources[0]!.source['data'] as object, '#00ff00');
    const { alerts: _removed, ...remaining } = modules;
    modules = Object.freeze({ ...remaining, roads }); publish(modules); await el.updateComplete; await el.whenIdle();
    expect(peer(el).getSource('city:districts:data') === source).to.equal(true);
    expect(el.getFeatureState(target)).to.deep.equal({ color: '#0000ff' });
    expect(peer(el).getSource('city:alerts:data')).to.equal(undefined);
    expect(peer(el).getLayer('city:alerts:fill')).to.equal(undefined);
    const assigned = el.overlays;
    expect(() => publish({ ...modules, selection: modules.districts })).to.throw('duplicate-source:city:districts:data');
    expect(el.overlays === assigned).to.equal(true);
    el.mapStyle = localStyle(); await el.updateComplete; await el.whenIdle();
    expect(peer(el).getStyle().layers.filter(layer => layer.id.startsWith('city:')).length).to.equal(7);
    expect(el.getFeatureState(target)).to.deep.equal({ color: '#0000ff' });
    color(await centerPixel(el, 0.49, 0.51), [0, 0, 255, 255]);
    const replayed = oneEvent(el, 'lr-map-click'); await clickCanvas(el, 0.49, 0.51);
    expect((await replayed).detail.sourceId).to.equal('city:districts:data');
  });

  for (const engine of ['modular', 'maplibre'] as const) it(`retains GeoJSON source identity while ordering groups and changing row bounds (${engine})`, async () => {
    const data = geometry(44);
    const row: LyraMapGeoJsonDataLayer = { sourceId: 'bounded-area', geojson: data as LyraMapGeoJsonDataLayer['geojson'], minZoom: 2, maxZoom: 5, before: 'local-fill', color: '#00ff00' };
    const { el } = await mount(map => { map.engine = engine; map.dataLayers = [row]; });
    const map = peer(el);
    const sourceId = Object.entries(map.getStyle().sources).find(([id, value]) => id !== 'local-area' &&
      (value as Record<string, unknown>)['type'] === 'geojson')![0];
    const source = map.getSource(sourceId), fill = `${sourceId}-fill`;
    expect(map.getStyle().layers.findIndex(layer => layer.id === fill)).to.be.lessThan(map.getStyle().layers.findIndex(layer => layer.id === 'local-fill'));
    expect(map.getLayer(fill)).to.include({ minzoom: 2, maxzoom: 5 });
    const clicked = oneEvent(el, 'lr-map-click'); await clickCanvas(el);
    expect((await clicked).detail.sourceId).to.equal('local-area');
    el.dataLayers = [{ ...row, before: undefined, minZoom: 3, maxZoom: 6 }];
    await el.updateComplete; await el.whenIdle();
    expect(map.getSource(sourceId) === source).to.equal(true);
    expect(map.getLayer(fill)).to.include({ minzoom: 3, maxzoom: 6 });
    // Unanchored generated groups follow their explicit declaration order, ahead of owned overlays.
    el.overlays = {}; await el.updateComplete; await el.whenIdle();
    const visible = oneEvent(el, 'lr-map-click'); await clickCanvas(el);
    expect((await visible).detail.sourceId).to.equal(row.sourceId);
    el.dataLayers = [{ ...row, before: undefined, minZoom: 3, maxZoom: 3 }];
    await el.updateComplete; await el.whenIdle();
    const hidden = oneEvent(el, 'lr-map-click'); await clickCanvas(el);
    expect((await hidden).detail.hit).to.equal(undefined);
    expect(map.getSource(sourceId) === source).to.equal(true);
    for (let index = 0; index < 3; index++) {
      el.mapStyle = localStyle(); await el.updateComplete; await el.whenStyleReady(); await el.whenIdle();
      const current = peer(el), layers = current.getStyle().layers.filter(layer => layer.id.startsWith('lr-data-layer-'));
      expect(layers.length).to.equal(3);
      for (const layer of layers) expect(current.getLayer(layer.id)).to.include({ minzoom: 3, maxzoom: 3 });
      const absent = oneEvent(el, 'lr-map-click'); await clickCanvas(el); expect((await absent).detail.hit).to.equal(undefined);
    }
  });

  it('adds a sprite catalog and lazy SDF provider together after the map is idle', async () => {
    const { el } = await mount(map => { map.overlays = {}; });
    const map = peer(el), asked: string[] = [];
    const square = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#ffffff"/></svg>';
    const catalog = Array.from({ length: 243 }, (_, index) => ({ id: `late-icon-${index}`, width: 8, height: 8, pixelRatio: 1,
      source: { kind: 'svg' as const, markup: square.replace('#ffffff', '#ff0000') } }));
    el.images = catalog;
    el.imageProvider = id => { asked.push(id); return { id, width: 32, height: 32, pixelRatio: 1, sdf: true,
      source: { kind: 'svg', markup: square } }; };
    el.overlays = { sources: [{ id: 'late-pins', source: { type: 'geojson', data: { type: 'FeatureCollection', features: [
      { type: 'Feature', id: 1, properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } },
    ] } } }], layers: [{ interactive: true, layer: { id: 'late-pins-icon', type: 'symbol', source: 'late-pins',
      layout: { 'icon-image': 'late-provider', 'icon-allow-overlap': true }, paint: { 'icon-color': '#0000ff' } } }] };
    await el.updateComplete; await el.whenIdle();
    await waitUntil(() => map.hasImage('late-provider'), 'late provider image added'); await el.whenIdle();
    expect(catalog.every(image => map.hasImage(image.id))).to.equal(true);
    expect(asked).to.deep.equal(['late-provider']);
    expect(el.map === map).to.equal(true); color(await centerPixel(el), [0, 0, 255, 255]);
    const clicked = oneEvent(el, 'lr-map-click'); await clickCanvas(el);
    const detail = (await clicked).detail;
    expect(detail.sourceId).to.equal('late-pins'); expect(detail.hit?.id).to.equal(1);
  });

});
