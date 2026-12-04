import { expect, fixtureCleanup, waitUntil } from '@open-wc/testing';
import '../../lr-map.js';
import type { LyraMap, LyraMapStyleSpecification } from '../../lr-map.js';
import { loadMaplibre } from './map-loader.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';

const LOCAL_STYLE = {
  version: 8,
  sources: { demo: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
  layers: [{ id: 'demo', type: 'fill', source: 'demo' }],
} satisfies LyraMapStyleSpecification;

/** The selection and focus rings paint up to this far outside the marker's own box. */
const RING = 4;

/** The one engine-only member this test reaches: MapLibre's event emitter. */
interface MaplibreEvented {
  fire(type: string): unknown;
}

afterEach(() => fixtureCleanup());

describe('lr-map marker popups', () => {
  for (const [name, lngLat, expected] of [
    ['above a pin with room above it', [0, -30], 'bottom'],
    ['below a pin near the top edge', [0, 45], 'top'],
  ] as const) {
    it(`open ${name} without covering the pin or its ring`, async function () {
      requireWebgl2.call(this);
      const module = await loadMaplibre();
      if (!module) throw new Error('maplibre-gl test peer is unavailable');
      const el = document.createElement('lr-map') as LyraMap;
      el.engine = 'maplibre';
      (el as unknown as { loadLibrary: () => Promise<typeof module> }).loadLibrary = () => Promise.resolve(module);
      el.style.cssText = 'inline-size: 320px; block-size: 400px';
      el.mapStyle = LOCAL_STYLE;
      el.center = [0, 0];
      el.zoom = 2;
      document.body.append(el);
      try {
        await waitUntil(() => el.map != null, 'map never initialized', { timeout: 4000 });
        // `fire()` is MapLibre's own evented API; the public `LyraMapInstance` type stays engine-neutral.
        (el.map as unknown as MaplibreEvented).fire('load');
        el.markers = [{ id: 'station', lngLat: [lngLat[0], lngLat[1]], label: 'Station A' }];
        await el.updateComplete;
        const marker = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
        marker.click();
        await waitUntil(() => el.shadowRoot!.querySelector('.maplibregl-popup') != null, 'popup never opened');
        const popup = el.shadowRoot!.querySelector('.maplibregl-popup') as HTMLElement;
        await waitUntil(() => getComputedStyle(popup).transform !== 'none', 'popup never positioned');
        expect(popup.className).to.include(`maplibregl-popup-anchor-${expected}`);
        const pin = marker.querySelector('svg')!.getBoundingClientRect();
        const box = popup.getBoundingClientRect();
        const clear = box.bottom <= pin.top - RING || box.top >= pin.bottom + RING ||
          box.right <= pin.left - RING || box.left >= pin.right + RING;
        expect(clear, `popup ${box.top}..${box.bottom} overlaps pin ${pin.top}..${pin.bottom}`).to.equal(true);
      } finally {
        el.remove();
      }
    });
  }
});
