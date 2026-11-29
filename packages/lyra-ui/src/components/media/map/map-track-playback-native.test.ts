import { expect, fixture, fixtureCleanup, html } from '@open-wc/testing';
import { getWorkerUrl, setWorkerUrl } from '@aceshooting/lyra-map';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { LYRA_MAP_EMPTY_STYLE, LyraMap } from '../../lr-map.js';

interface NativeTrackMap {
  getLayer(id: string): unknown;
  getSource(id: string): { getData(): Promise<{ features: { geometry: { coordinates: unknown } }[] }> } | undefined;
  getCenter(): { lng: number; lat: number };
}

describe('route playback on native map engines', function () {
  this.timeout(45000);
  before(requireWebgl2);
  let worker: string;
  beforeEach(() => { worker = getWorkerUrl(); setWorkerUrl(new URL('/__lyra-map-worker__/worker.mjs', location.origin).href); });
  afterEach(() => { fixtureCleanup(); setWorkerUrl(worker); });
  for (const engine of ['modular', 'maplibre'] as const) {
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
      map.playbackFollow = true;
      expect(await map.updateComplete, 'enabling follow completes the current render').to.equal(true);
      await map.whenIdle();
      expect(native.getCenter().lng).to.be.closeTo(3, 0.001);
      map.mapStyle = { ...LYRA_MAP_EMPTY_STYLE, name: 'Replacement' };
      await map.updateComplete; await map.whenIdle();
      expect(await geometry()).to.deep.equal([[[2, 40], [3, 41]], [3, 41]]);
      wrapper.setAttribute('data-lr-motion', 'reduce');
      map.seekTrack(750);
      await map.updateComplete; await map.whenIdle();
      expect(await geometry()).to.deep.equal([[2, 40]]);
      map.playbackTrack = [];
      await map.updateComplete; await map.whenIdle();
      expect(Boolean(native.getSource('lyra-track-playback'))).to.equal(false);
      expect(Boolean(native.getLayer('lyra-track-playback-head'))).to.equal(false);
      expect(Boolean(native.getSource('observations'))).to.equal(true);
    });
  }
});
