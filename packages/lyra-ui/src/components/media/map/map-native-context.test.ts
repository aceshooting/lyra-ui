import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { nextFrame, settle } from '../../../../test/frames.js';
import { centerPixel, color, localStyle, mount, peer, setupNativeMap } from '../../../../test/map-native-fixtures.js';
import type { LyraMap, LyraMapGeoJsonDataLayer } from './map.class.js';
import type { LyraGeoJsonViewer } from '../../lr-geojson-viewer.js';
import '../../lr-geojson-viewer.js';

type Surface = 'modular' | 'maplibre' | 'lr-geojson-viewer';

// Keep the viewer's fitted bounds constant. The polygon moves between three distinct sample points.
function area(lng: number): LyraMapGeoJsonDataLayer['geojson'] {
  return { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [-16, -5] } },
    { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [16, 13] } },
    { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [
      [[lng - 2, 7], [lng + 2, 7], [lng + 2, 11], [lng - 2, 11], [lng - 2, 7]],
    ] } },
  ] };
}

async function bounded<T>(promise: Promise<T>, action: string): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      // wait-reason: bound missing context events, idle notifications and native repaints.
      timer = window.setTimeout(() => reject(new Error(`Timed out waiting for ${action}`)), 10000);
    })]);
  } finally { window.clearTimeout(timer); }
}

async function openSurface(surface: Surface) {
  if (surface === 'lr-geojson-viewer') {
    const viewer = await fixture<LyraGeoJsonViewer>(html`
      <lr-geojson-viewer style="inline-size:480px;--lr-map-height:360px"></lr-geojson-viewer>
    `);
    const load = async (lng: number) => {
      const loaded = oneEvent(viewer, 'lr-load');
      viewer.data = area(lng);
      await bounded(loaded, 'the viewer to render the new data');
    };
    await load(-10);
    const el = viewer.shadowRoot!.querySelector('lr-map')!;
    await waitUntil(() => !!el.map, 'The viewer constructs a native map', { timeout: 10000 });
    await bounded(el.whenIdle(), 'the initial viewer map');
    return { el, move: async (lng: number) => {
      await load(lng);
      expect(viewer.shadowRoot!.querySelector('lr-map') === el, 'The viewer retains its map').to.equal(true);
      await settle([el]);
    } };
  }
  const { el } = await mount(map => {
    map.engine = surface;
    map.dataLayers = [{ sourceId: 'area', geojson: area(-10) }];
    map.markers = [{ id: 'm', lngLat: [5, 5], label: 'Marker' }];
  });
  return { el, move: async (lng: number) => {
    el.dataLayers = [{ sourceId: 'area', geojson: area(lng) }];
    await settle([el]);
  } };
}

function sample(el: LyraMap, lng: number): Promise<number[]> {
  const map = peer(el), canvas = map.getCanvas(), point = map.project([lng, 9]);
  const x = point.x / canvas.clientWidth, y = point.y / canvas.clientHeight;
  expect(x > 0 && x < 1 && y > 0 && y < 1, 'The sampled location is on the map').to.equal(true);
  return bounded(centerPixel(el, x, y), `a native repaint at longitude ${lng}`);
}

async function interruptGraphics(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2')!;
  const extension = gl.getExtension('WEBGL_lose_context');
  if (!extension) throw new Error('WEBGL_lose_context is required to exercise context restoration');
  const lost = oneEvent(canvas, 'webglcontextlost');
  extension.loseContext();
  await bounded(lost, 'native context loss');
  await nextFrame();
  expect(gl.isContextLost()).to.equal(true);
  return async () => {
    const restored = oneEvent(canvas, 'webglcontextrestored');
    extension.restoreContext();
    await bounded(restored, 'native context restoration');
    await nextFrame();
    expect(gl.isContextLost()).to.equal(false);
  };
}

async function loseContext(surface: Surface) {
  const { el, move } = await openSurface(surface);
  const map = peer(el), canvas = map.getCanvas();
  const target = { origin: 'overlay', source: 'local-area', id: 7 } as const;
  if (surface !== 'lr-geojson-viewer') {
    expect(el.setFeatureState(target, { selected: true })).to.equal(true);
    await bounded(el.whenIdle(), 'the selection to settle');
    color(await bounded(centerPixel(el), 'the selected overlay'), [0, 0, 255, 255]);
  }
  const fill = await sample(el, -10), background = await sample(el, 10);
  expect(fill.some((value, i) => Math.abs(value - background[i]!) >= 50), 'The initial polygon is visible').to.equal(true);
  const resume = await interruptGraphics(canvas);
  const error = () => el.shadowRoot!.querySelector<HTMLElement>('[part~="error"]');
  expect(error() === null, 'A brief loss can still recover').to.equal(true);
  const restore = async (lng: number) => {
    expect(el.map === map && canvas.isConnected, 'The map survives until restoration').to.equal(true);
    await resume();
    await bounded(el.whenIdle(), 'the restored map to become idle');
    await el.updateComplete;
    expect(el.map === map && map.getCanvas() === canvas, 'The original canvas recovered').to.equal(true);
    expect(error() === null, 'Restoration clears the notice').to.equal(true);
    for (const x of [-10, 0, 10]) color(await sample(el, x), x === lng ? fill : background);
    if (surface !== 'lr-geojson-viewer') {
      expect(el.getFeatureState(target)).to.deep.equal({ selected: true });
      color(await bounded(centerPixel(el), 'the restored selection'), [0, 0, 255, 255]);
      expect(el.shadowRoot!.querySelectorAll('[part~="marker"]').length).to.equal(1);
    }
  };
  return { el, move, restore, error };
}

describe('Native map graphics context recovery', function () {
  this.timeout(45000);
  const cleanup = setupNativeMap();
  afterEach(cleanup);

  for (const surface of ['modular', 'maplibre', 'lr-geojson-viewer'] as const) {
    it(`${surface} renders only the newest data received while the context was lost`, async () => {
      const { move, restore } = await loseContext(surface);
      await move(0);
      await move(10);
      await restore(10);
    });

    it(`${surface} reports prolonged loss, rejects idle waits and recovers after a late restore`, async () => {
      const { el, restore, error } = await loseContext(surface);
      const idleResult = () => el.whenIdle().then(() => 'resolved', (reason: unknown) => reason instanceof Error ? reason.name : 'unknown');
      const waiting = idleResult();
      await waitUntil(() => {
        const notice = error();
        return !!notice?.textContent?.trim() && notice.getClientRects().length > 0 && getComputedStyle(notice).visibility === 'visible';
      }, 'A persistent context loss must show a visible error', { timeout: 10000 });
      expect(await bounded(waiting, 'the pending idle wait to settle')).to.equal('MapReadinessError');
      expect(await bounded(idleResult(), 'a new idle wait to settle')).to.equal('MapReadinessError');
      await restore(-10);
    });

    if (surface !== 'lr-geojson-viewer') {
      it(`${surface} retains the original basemap projection under a temporary override`, async () => {
        const { el } = await mount(map => {
          map.engine = surface;
          map.mapStyle = { ...localStyle(), projection: { type: 'globe' } };
        });
        const map = peer(el) as ReturnType<typeof peer> & { getProjection(): { type: unknown } };
        el.projection = 'mercator';
        await bounded(el.whenIdle(), 'the projection override');
        expect(map.getProjection().type).to.equal('mercator');
        const resume = await interruptGraphics(map.getCanvas());
        await resume();
        await bounded(el.whenIdle(), 'the overridden projection to recover');
        el.projection = undefined;
        await bounded(el.whenIdle(), 'the original projection');
        expect(map.getProjection().type).to.equal('globe');
      });

      it(`${surface} keeps the polygon, overlay and marker across a short loss without updates`, async () => {
        const { restore } = await loseContext(surface);
        await restore(-10);
      });
    }
  }
});
