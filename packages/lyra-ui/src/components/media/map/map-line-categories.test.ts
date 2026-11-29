import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { getWorkerUrl, setWorkerUrl } from '@aceshooting/lyra-map';
import '../../lr-map.js';
import type { LyraMap, LyraMapGeoJsonDataLayer } from './map.class.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';

let previousWorkerUrl: ReturnType<typeof getWorkerUrl>;
beforeEach(() => {
  previousWorkerUrl = getWorkerUrl();
  setWorkerUrl(new URL('/__lyra-map-worker__/worker.mjs', location.origin).href);
});
afterEach(() => { fixtureCleanup(); setWorkerUrl(previousWorkerUrl); });

for (const engine of ['modular', 'maplibre'] as const) {
  it(`renders categorical colors, dashed and solid routes with the ${engine} engine`, async function () {
    this.timeout(15000);
    requireWebgl2.call(this);
    let ready = false;
    const el = await fixture<LyraMap>(html`<lr-map .engine=${engine} zoom="12" center="[0,0]"
      style="width:320px;height:240px" .mapStyle=${{ version: 8, sources: {}, layers: [] }}
      @lr-map-load=${() => { ready = true; }}></lr-map>`);
    await waitUntil(() => ready, 'map load', { timeout: 10000 });
    const map = el.map as unknown as import('maplibre-gl').Map;
    const errors: string[] = [];
    map.on('error', event => errors.push(String(event.error)));
    const layer: LyraMapGeoJsonDataLayer = {
      sourceId: 'routes',
      geojson: { type: 'FeatureCollection', features: ['air', 'rail'].map((mode, index) => ({
        type: 'Feature', properties: { mode, day: mode === 'air' ? 'weekday' : 'weekend' },
        geometry: { type: 'LineString', coordinates: [[-0.1, index * 0.01], [0.1, index * 0.01]] },
      })) },
      line: { field: 'mode', width: 5, colors: [['air', 'red'], ['rail', 'blue']], dash: [['air', [3, 3]]] },
    };
    const scalarWidth: number | undefined = layer.line?.width;
    const scalarOpacity: number | undefined = layer.line?.opacity;
    expect(scalarWidth).to.equal(5);
    expect(scalarOpacity).to.equal(undefined);
    el.dataLayers = [layer];
    await el.updateComplete;
    await waitUntil(() => map.loaded() && map.queryRenderedFeatures().length >= 2, 'routes visible', { timeout: 5000 });
    const capture = <T>(read: (context: CanvasRenderingContext2D, source: HTMLCanvasElement) => T) => new Promise<T>(resolve => {
      map.once('render', () => {
        const canvas = document.createElement('canvas');
        const source = map.getCanvas();
        canvas.width = source.width;
        canvas.height = source.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(source, 0, 0);
        resolve(read(context, source));
      });
      map.triggerRepaint();
    });
    const rowAt = (latitude: number, source: HTMLCanvasElement) =>
      Math.round(map.project([0, latitude]).y * source.height / source.clientHeight);
    const countPixels = (channels = [0, 2]) => capture((context, source) => [0, 0.01].map((latitude, index) => {
      const pixels = context.getImageData(0, rowAt(latitude, source), source.width, 1).data;
      let count = 0;
      for (let offset = 0; offset < pixels.length; offset += 4) {
        if (pixels[offset + channels[index]!]! > 200 && pixels[offset + 3]! > 200) count++;
      }
      return count / source.width;
    }));
    const pixelAt = (latitude: number) => capture((context, source) =>
      context.getImageData(source.width / 2, rowAt(latitude, source), 1, 1).data);
    const opacityAt = async (latitude: number) => (await pixelAt(latitude))[3]!;
    const railWidth = () => capture((context, source) => {
      const ratio = source.height / source.clientHeight;
      const radius = Math.ceil(8 * ratio);
      const pixels = context.getImageData(source.width / 2, rowAt(0.01, source) - radius, 1, 2 * radius).data;
      let width = 0;
      for (let offset = 3; offset < pixels.length; offset += 4) width += pixels[offset]! / 255;
      return width / ratio;
    });
    const [air, rail] = await countPixels();
    expect(air).to.be.within(0.3, 0.7);
    expect(rail).to.be.greaterThan(0.95);
    for (const dash of [[2, 2], undefined] as const) {
      el.dataLayers = [{ ...layer, line: { ...layer.line, dash } }];
      await el.updateComplete;
      await waitUntil(() => map.loaded(), 'updated route paint ready');
      for (const fraction of await countPixels()) {
        expect(fraction).to.be.within(dash ? 0.3 : 0.95, dash ? 0.7 : 1);
      }
    }
    el.hiddenCategories = ['rail'];
    await el.updateComplete;
    await el.whenIdle();
    const [visible, hidden] = await countPixels();
    expect(visible).to.be.greaterThan(0.95);
    expect(hidden).to.equal(0);
    // A dash-only category still responds to legend muting when both routes share one ink.
    el.dataLayers = [{ ...layer, strokeColor: 'red', line: { field: 'mode', width: 5, dash: [['air', [3, 3]]] } }];
    await el.updateComplete; await el.whenIdle();
    const [dashed, muted] = await countPixels([0, 0]);
    expect(dashed).to.be.within(0.3, 0.7);
    expect(muted).to.equal(0);
    el.hiddenCategories = [];
    await el.updateComplete; await el.whenIdle();
    const [, restored] = await countPixels([0, 0]);
    expect(restored).to.be.greaterThan(0.95);

    el.dataLayers = [{ ...layer, strokeColor: 'red', line: {
      field: 'mode', width: 3, widthStops: [[13, 12], [11, 4]], opacity: 0.8, opacities: [['air', 0.5]],
    } }];
    await el.updateComplete; await el.whenIdle();
    let lineId = map.getStyle().layers.find(row => row.type === 'line')!.id;
    expect(map.getPaintProperty(lineId, 'line-width')).to.deep.equal([
      'interpolate', ['linear'], ['zoom'], 11, 4, 13, 12,
    ]);
    expect(map.getPaintProperty(lineId, 'line-opacity')).to.deep.equal([
      'match', ['get', 'mode'], 'air', 0.5, 0.8,
    ]);
    expect(await opacityAt(0)).to.be.closeTo(128, 8);
    expect(await railWidth()).to.be.closeTo(8 * 0.8, 1);
    el.zoom = 11;
    await el.updateComplete; await el.whenIdle();
    expect(await railWidth()).to.be.closeTo(4 * 0.8, 1);
    el.hiddenCategories = ['air', 'rail'];
    await el.updateComplete; await el.whenIdle();
    expect(map.getPaintProperty(lineId, 'line-opacity')).to.deep.equal([
      'match', ['get', 'mode'], 'air', 0.075, 'rail', 0.12, 0.8,
    ]);
    expect(await opacityAt(0)).to.be.closeTo(19, 5);
    expect(await opacityAt(0.01)).to.be.closeTo(31, 5);
    el.hiddenCategories = [];
    await el.updateComplete; await el.whenIdle();
    expect(map.getPaintProperty(lineId, 'line-opacity')).to.deep.equal([
      'match', ['get', 'mode'], 'air', 0.5, 0.8,
    ]);
    el.dataLayers = [{ ...layer, line: undefined }];
    await el.updateComplete; await el.whenIdle();
    expect(map.getPaintProperty(lineId, 'line-opacity')).to.equal(1);
    expect(map.getPaintProperty(lineId, 'line-width')).to.equal(2);

    const separate: LyraMapGeoJsonDataLayer['line'] = {
      field: 'mode', colors: [['air', 'red'], ['rail', 'blue']], width: 5,
      opacity: 0.8, opacityField: 'day', opacities: [['weekday', 0.5]],
    };
    el.dataLayers = [{ ...layer, line: separate }];
    await el.updateComplete; await el.whenIdle();
    expect(await opacityAt(0)).to.be.closeTo(128, 8);
    expect(await opacityAt(0.01)).to.be.closeTo(204, 8);
    expect((await pixelAt(0))[0]).to.be.greaterThan(200);
    expect((await pixelAt(0.01))[2]).to.be.greaterThan(200);
    el.hiddenCategories = ['air'];
    await el.updateComplete; await el.whenIdle();
    expect(await opacityAt(0)).to.be.closeTo(19, 5);
    expect(await opacityAt(0.01)).to.be.closeTo(204, 8);
    const source = map.getSource(map.getLayer(lineId)!.source);
    el.dataLayers = [{ ...layer, line: separate, geojson: { type: 'FeatureCollection', features: [{
      type: 'Feature', properties: { mode: 'air', day: 'weekend' },
      geometry: { type: 'LineString', coordinates: [[-0.1, 0], [0.1, 0]] },
    }] } }];
    await el.updateComplete; await el.whenIdle();
    expect(map.getSource(map.getLayer(lineId)!.source) === source).to.equal(true);
    expect(await opacityAt(0)).to.be.closeTo(31, 5);
    el.mapStyle = { version: 8, sources: {}, layers: [
      { id: 'transparent', type: 'background', paint: { 'background-opacity': 0 } },
    ] };
    await el.updateComplete; await el.whenIdle();
    expect(map.getLayer('transparent')?.id).to.equal('transparent');
    lineId = map.getStyle().layers.find(row => row.type === 'line')!.id;
    expect(await opacityAt(0)).to.be.closeTo(31, 5);
    el.dataLayers = [{ ...layer, line: { ...separate, opacityField: 'mode', opacities: [['rail', 0.4]] } }];
    await el.updateComplete; await el.whenIdle();
    expect(map.getPaintProperty(lineId, 'line-opacity')).to.deep.equal([
      'match', ['get', 'mode'], 'rail', 0.4, 'air', 0.12, 0.8,
    ]);
    el.hiddenCategories = [];
    el.dataLayers = [{ ...layer, line: { opacityField: 'day', opacities: [['weekday', 0.5]] } }];
    await el.updateComplete; await el.whenIdle();
    expect(map.getPaintProperty(lineId, 'line-opacity')).to.deep.equal([
      'match', ['get', 'day'], 'weekday', 0.5, 1,
    ]);
    expect(errors).to.deep.equal([]);
  });
}
