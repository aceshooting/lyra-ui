import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { getWorkerUrl, setWorkerUrl } from '@aceshooting/lyra-map';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { LYRA_MAP_EMPTY_STYLE, LyraMap } from '../../lr-map.js';

interface NativeTrackMap {
  getLayer(id: string): unknown;
  getPaintProperty(id: string, property: string): unknown;
  getSource(id: string): { getData(): Promise<{ features: { geometry: { coordinates: unknown } }[] }> } | undefined;
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  isMoving(): boolean;
}

describe('route playback on native map engines', function () {
  this.timeout(45000);
  before(requireWebgl2);
  let worker: string;
  beforeEach(() => { worker = getWorkerUrl(); setWorkerUrl(new URL('/__lyra-map-worker__/worker.mjs', location.origin).href); });
  afterEach(() => { fixtureCleanup(); setWorkerUrl(worker); });
  for (const engine of ['modular', 'maplibre'] as const) {
    it(`eases toward a fixed follow zoom and jumps under reduced motion on ${engine}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div data-lr-motion="system"><lr-map .engine=${engine} initialization="eager"
        .mapStyle=${LYRA_MAP_EMPTY_STYLE} max-zoom="9" playback-follow-zoom="7" playback-follow-duration="300"></lr-map></div>`);
      const map = wrapper.querySelector('lr-map') as LyraMap;
      await map.whenIdle();
      const native = map.map as unknown as NativeTrackMap;
      map.playbackTrack = [{ time: 0, longitude: 2, latitude: 40 }, { time: 1_000, longitude: 4, latitude: 42 }];
      map.playbackFollow = true;
      await map.updateComplete;
      await waitUntil(() => native.isMoving());
      await waitUntil(() => !native.isMoving());
      expect(native.getCenter().lng).to.be.closeTo(2, 0.001);
      expect(native.getZoom()).to.be.closeTo(7, 0.001);

      wrapper.setAttribute('data-lr-motion', 'reduce');
      map.playbackFollowZoom = 20;
      await map.updateComplete;
      await waitUntil(() => native.getZoom() === 9);
      map.seekTrack(1_000);
      expect(native.isMoving()).to.equal(false);
      expect(native.getCenter().lng).to.be.closeTo(4, 0.001);
      expect(native.getZoom()).to.be.closeTo(9, 0.001);

      map.removeAttribute('playback-follow-zoom');
      await map.updateComplete;
      await map.whenIdle();
      map.seekTrack(0);
      expect(native.getZoom()).to.be.closeTo(9, 0.001);
    });

    it(`raises follow zoom to a floor and keeps closer views on ${engine}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div data-lr-motion="reduce"><lr-map .engine=${engine}
        initialization="eager" .mapStyle=${LYRA_MAP_EMPTY_STYLE} zoom="3" max-zoom="12"
        playback-follow-min-zoom="7"></lr-map></div>`);
      const map = wrapper.querySelector('lr-map') as LyraMap;
      await map.whenIdle();
      const native = map.map as unknown as NativeTrackMap;
      map.playbackTrack = [
        { time: 1_000, longitude: 2, latitude: 40 },
        { time: 2_000, longitude: 4, latitude: 42 },
      ];
      map.playbackFollow = true;
      await map.updateComplete;
      await waitUntil(() => native.getZoom() === 7);

      map.jumpTo({ zoom: 10 });
      map.seekTrack(2_000);
      expect(native.getCenter().lng).to.be.closeTo(4, 0.001);
      expect(native.getZoom()).to.equal(10);

      map.playbackFollowZoom = 6;
      await map.updateComplete;
      await waitUntil(() => native.getZoom() === 6);
      map.playbackFollowZoom = undefined;
      await map.updateComplete;
      await waitUntil(() => native.getZoom() === 7);

      map.playbackFollowMinZoom = 20;
      await map.updateComplete;
      await waitUntil(() => native.getZoom() === 12);
      map.setAttribute('playback-follow-min-zoom', '');
      await map.updateComplete;
      expect(map.playbackFollowMinZoom).to.equal(undefined);
      map.jumpTo({ zoom: 4 });
      map.seekTrack(1_000);
      expect(native.getZoom()).to.equal(4);
    });

    it(`draws, seeks, restores and clears an owned trail on ${engine}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div data-lr-motion="system"><lr-map .engine=${engine} initialization="eager"
        .mapStyle=${LYRA_MAP_EMPTY_STYLE} .overlays=${{ sources: [{ id: 'observations', source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }] }}></lr-map></div>`);
      const map = wrapper.querySelector('lr-map') as LyraMap;
      await map.whenIdle();
      const native = map.map as unknown as NativeTrackMap;
      map.playbackTrack = [{ time: 0, longitude: 2, latitude: 40 }, { time: 1000, longitude: 4, latitude: 42 }];
      map.seekTrack(500);
      await map.updateComplete; await map.whenIdle();
      async function geometry() {
        const data = await native.getSource('lyra-track-playback')!.getData();
        return data.features.map(feature => feature.geometry.coordinates);
      }
      expect(await geometry()).to.deep.equal([[[2, 40], [3, 41]], [3, 41]]);
      const trailId = 'lyra-track-playback-trail';
      const headId = 'lyra-track-playback-head';
      const paint = { trailColor: '#ff0000', trailWidth: 5, trailOpacity: 0.5, headColor: '#0000ff',
        headRadius: 8, headStrokeColor: '#ffffff', headStrokeWidth: 1 };
      map.playbackPaint = paint;
      paint.trailWidth = 99;
      await map.updateComplete; await map.whenIdle();
      const readPaint = () => [
        ...['line-color', 'line-width', 'line-opacity'].map(property => native.getPaintProperty(trailId, property)),
        ...['circle-color', 'circle-radius', 'circle-stroke-color', 'circle-stroke-width'].map(property => native.getPaintProperty(headId, property)),
      ];
      expect(readPaint()).to.deep.equal(['#ff0000', 5, 0.5, '#0000ff', 8, '#ffffff', 1]);
      expect(await geometry()).to.deep.equal([[[2, 40], [3, 41]], [3, 41]]);
      const zoom = native.getZoom();
      map.playbackFollow = true;
      expect(await map.updateComplete, 'enabling follow completes the current render').to.equal(true);
      await map.whenIdle();
      expect(native.getCenter().lng).to.be.closeTo(3, 0.001);
      expect(native.getZoom()).to.equal(zoom);
      map.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, name: 'Replacement' };
      await map.updateComplete; await map.whenIdle();
      expect(await geometry()).to.deep.equal([[[2, 40], [3, 41]], [3, 41]]);
      expect(readPaint()).to.deep.equal(['#ff0000', 5, 0.5, '#0000ff', 8, '#ffffff', 1]);
      wrapper.setAttribute('data-lr-motion', 'reduce');
      map.seekTrack(750);
      await map.updateComplete; await map.whenIdle();
      expect(await geometry()).to.deep.equal([[2, 40]]);
      map.playbackFollow = false;
      map.playbackPaint = undefined;
      map.setPlaybackTrack([
        { time: 1_000, longitude: 2, latitude: 40 },
        { time: 1_000, longitude: 3, latitude: 41 },
        { time: 2_000, longitude: 4, latitude: 42 },
        { time: 2_000, longitude: 5, latitude: 43 },
      ], { allowEqualTimestamps: true });
      await map.updateComplete; await map.whenIdle();
      expect(await geometry()).to.deep.equal([[[2, 40], [3, 41]], [3, 41]]);
      map.seekTrack(2_000);
      await map.updateComplete; await map.whenIdle();
      expect(await geometry()).to.deep.equal([[[2, 40], [3, 41], [4, 42], [5, 43]], [5, 43]]);
      const points = Array.from({ length: 11_000 }, (_value, index) =>
        ({ time: index, longitude: index / 1_000, latitude: (index % 2) / 100 }));
      map.playbackTrack = points;
      expect(map.seekTrack(points.length - 1)).to.equal(true);
      await map.updateComplete; await map.whenIdle();
      expect((await geometry())[0]).to.have.lengthOf(points.length);
      expect(native.getPaintProperty(trailId, 'line-width')).to.equal(3);
      expect(native.getPaintProperty(headId, 'circle-radius')).to.equal(6);
      map.playbackTrack = [];
      await map.updateComplete; await map.whenIdle();
      expect(Boolean(native.getSource('lyra-track-playback'))).to.equal(false);
      expect(Boolean(native.getLayer('lyra-track-playback-head'))).to.equal(false);
      expect(Boolean(native.getSource('observations'))).to.equal(true);
    });
  }
});
