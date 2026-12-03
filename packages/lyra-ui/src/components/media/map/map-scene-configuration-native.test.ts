import { expect, fixture, fixtureCleanup, html, oneEvent } from '@open-wc/testing';
import { getWorkerUrl, setWorkerUrl } from '@aceshooting/lyra-map';
import { LyraMap, LYRA_MAP_EMPTY_STYLE } from '../../lr-map.js';
import type { LyraMapInstance } from './map.class.js';
import { setColorScheme } from '../../../../test/wtr-media.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';

interface SceneMapElement extends LyraMap {
  projection: 'mercator' | 'globe' | undefined;
  terrain: { readonly source: string; readonly exaggeration?: number } | null | undefined;
}
interface NativeSceneMap extends LyraMapInstance {
  getProjection(): { type: unknown } | undefined;
  getTerrain(): unknown;
  getStyle(): { sources: Record<string, unknown>; layers: readonly { id: string }[] };
}
const style = () => ({ ...LYRA_MAP_EMPTY_STYLE, projection: { type: 'globe' }, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eeeeee' } }] });
async function mount(engine: 'modular' | 'maplibre'): Promise<SceneMapElement> {
  const el = await fixture<SceneMapElement>(html`<lr-map style="inline-size:400px;block-size:300px" .engine=${engine} .mapStyle=${style()} .controls=${{ attribution: false }}></lr-map>`);
  await el.whenStyleReady(); await el.whenIdle(); return el;
}
const native = (el: SceneMapElement) => el.map as NativeSceneMap;
async function idle(el: SceneMapElement) { await el.updateComplete; await el.whenIdle(); }

for (const engine of ['modular', 'maplibre'] as const) describe(`lr-map scene configuration with the ${engine} engine`, function () {
  this.timeout(45000);
  let previousWorkerUrl: string;
  before(requireWebgl2);
  beforeEach(() => { previousWorkerUrl = getWorkerUrl(); setWorkerUrl(new URL('/__lyra-map-worker__/worker.mjs', location.origin).href); });
  afterEach(() => { fixtureCleanup(); setWorkerUrl(previousWorkerUrl); });

  it('switches scoped and system basemaps and replays overlays on the same renderer', async () => {
    const light = { ...LYRA_MAP_EMPTY_STYLE, layers: [{ id: 'day', type: 'background' }] };
    const dark = URL.createObjectURL(new Blob([JSON.stringify({ ...LYRA_MAP_EMPTY_STYLE,
      layers: [{ id: 'night', type: 'background' }] })], { type: 'application/json' }));
    const overlays = { sources: [{ id: 'places', source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }],
      layers: [{ layer: { id: 'places-point', type: 'circle', source: 'places' } }] };
    const previous = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    try {
      await setColorScheme('light');
      const scope = await fixture<HTMLElement>(html`<section data-lr-mode="system" style="color-scheme:light dark">
        <lr-map style="inline-size:400px;block-size:300px" .engine=${engine} .mapStyle=${light}
          .mapStyleDark=${dark} .overlays=${overlays}></lr-map></section>`);
      const el = scope.querySelector('lr-map')!;
      await el.whenStyleReady();
      const map = el.map as NativeSceneMap;
      const layers = () => map.getStyle().layers.map(layer => layer.id);
      expect(layers()).to.deep.equal(['day', 'places-point']);
      const darkReady = oneEvent(el, 'lr-map-style-load');
      await setColorScheme('dark'); await darkReady;
      expect(layers()).to.deep.equal(['night', 'places-point']);
      const lightReady = oneEvent(el, 'lr-map-style-load');
      scope.style.colorScheme = 'light'; await lightReady;
      expect(layers()).to.deep.equal(['day', 'places-point']);
      expect(el.map === map).to.equal(true);
      el.mapStyleDark = undefined;
      await el.updateComplete;
      scope.style.colorScheme = 'dark';
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      expect(layers()).to.deep.equal(['day', 'places-point']);
    } finally { URL.revokeObjectURL(dark); await setColorScheme(previous); }
  });

  it('switches projection without replacing the map or caller layers and restores the baseline', async () => {
    const el = await mount(engine); const map = native(el); const center = map.getCenter();
    el.projection = 'mercator'; await idle(el);
    expect(map.getProjection()?.type).to.equal('mercator'); expect(el.map === map).to.equal(true);
    expect(map.getStyle().layers.map(layer => layer.id)).to.deep.equal(['background']);
    el.projection = undefined; await idle(el);
    expect(map.getProjection()?.type).to.equal('globe');
    expect(map.getCenter().lng).to.equal(center.lng); expect(map.getCenter().lat).to.equal(center.lat);
  });
  it('restores a full style projection expression through metadata-only feature preparation', async () => {
    const el = await mount(engine);
    const expression = ['interpolate', ['linear'], ['zoom'], 0, 'globe', 10, 'mercator'];
    el.mapStyle = { ...style(), projection: { type: expression } }; await idle(el);
    el.projection = 'mercator'; await idle(el);
    expect(native(el).getProjection()?.type).to.equal('mercator');
    el.projection = undefined; await idle(el);
    expect(native(el).getProjection()?.type).to.deep.equal(expression);
  });
  it('enables, scales and disables caller-owned terrain without removing its source', async () => {
    const el = await mount(engine); const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
    const context = canvas.getContext('2d')!; context.fillStyle = 'rgb(1, 134, 160)'; context.fillRect(0, 0, 128, 128);
    const tile = canvas.toDataURL('image/png');
    el.mapStyle = { ...style(), projection: { type: engine === 'maplibre' ? 'mercator' : 'globe' }, sources: { elevation: { type: 'raster-dem', tiles: [tile], tileSize: 128, maxzoom: 0, encoding: 'mapbox' } } };
    await idle(el);
    el.terrain = { source: 'elevation', exaggeration: 12 }; await idle(el);
    expect(native(el).getTerrain()).to.deep.equal({ source: 'elevation', exaggeration: 12 });
    el.terrain = { source: 'elevation', exaggeration: 0 }; await idle(el);
    expect(native(el).getTerrain()).to.deep.equal({ source: 'elevation', exaggeration: 0 });
    el.terrain = undefined; await idle(el); expect(native(el).getTerrain()).to.equal(null);
    el.terrain = { source: 'elevation', exaggeration: 1 }; await idle(el);
    el.terrain = null; await idle(el); expect(native(el).getTerrain()).to.equal(null);
    expect(Object.hasOwn(native(el).getStyle().sources, 'elevation')).to.equal(true);
  });

  it('captures the committed URL style instead of retaining the previous style baseline', async () => {
    const el = await mount(engine); el.projection = 'globe'; await idle(el);
    const url = URL.createObjectURL(new Blob([JSON.stringify({ ...style(), projection: { type: 'mercator' } })], { type: 'application/json' }));
    try {
      el.mapStyle = url; await el.whenStyleReady(); await idle(el);
      expect(native(el).getProjection()?.type).to.equal('globe');
      el.projection = undefined; await idle(el);
      expect(native(el).getProjection()?.type).to.equal('mercator');
    } finally { URL.revokeObjectURL(url); }
  });

});
