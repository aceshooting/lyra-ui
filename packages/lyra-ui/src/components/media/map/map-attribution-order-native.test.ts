import { expect, fixture, fixtureCleanup, html, oneEvent, waitUntil } from '@open-wc/testing';
import { getWorkerUrl, setWorkerUrl } from '@aceshooting/lyra-map';
import { LyraMap, type LyraMapAttributionOrder } from '../../lr-map.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
void LyraMap;

const osm = '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';
const area = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {},
  geometry: { type: 'Polygon', coordinates: [[[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]]] } }] };
/** A long contributor credit declared before a short provider credit, both drawn. */
const style = () => ({ version: 8 as const, sources: {
  osm: { type: 'geojson', data: area, attribution: osm },
  tiles: { type: 'geojson', data: area, attribution: 'Tiles © Provider' },
}, layers: [
  { id: 'osm-fill', type: 'fill', source: 'osm', paint: { 'fill-color': '#ff0000' } },
  { id: 'tiles-fill', type: 'fill', source: 'tiles', paint: { 'fill-opacity': 0.5 } },
] });

describe('lr-map native declared attribution order', function () {
  this.timeout(30000);
  let workerUrl: string;
  before(requireWebgl2);
  beforeEach(() => {
    workerUrl = getWorkerUrl();
    setWorkerUrl(new URL('/__lyra-map-worker__/worker.mjs', location.origin).href);
  });
  afterEach(() => { fixtureCleanup(); setWorkerUrl(workerUrl); });

  async function credits(engine: 'modular' | 'maplibre', attributionOrder?: LyraMapAttributionOrder): Promise<string> {
    const element = document.createElement('lr-map') as LyraMap;
    element.engine = engine; element.initialization = 'eager'; element.mapStyle = style();
    element.style.cssText = 'inline-size:900px;block-size:300px';
    element.controls = { attribution: { compact: false, customAttribution: ['Survey team', '© OpenStreetMap contributors'],
      ...(attributionOrder ? { attributionOrder } : {}) } };
    const loaded = oneEvent(element, 'lr-map-load');
    const wrapper = await fixture<HTMLElement>(html`<section></section>`); wrapper.append(element);
    await loaded; await element.whenControlsReady(); await element.whenIdle();
    const content = (): string => (element.shadowRoot!.querySelector('[part~="attribution-content"]')?.textContent ?? '').replace(/\s+/g, ' ').trim();
    await waitUntil(() => content().includes('Tiles © Provider'), `${engine} source credits rendered`);
    const text = content();
    element.remove();
    return text;
  }

  for (const engine of ['modular', 'maplibre'] as const) {
    it(`renders ${engine} custom credits first, then source credits in declaration order, without duplicates`, async () => {
      expect(await credits(engine, 'declared')).to.equal('Survey team | © OpenStreetMap contributors | Tiles © Provider');
    });
    it(`keeps the ${engine} renderer's length order when no order is declared`, async () => {
      expect(await credits(engine)).to.equal('Survey team | Tiles © Provider | © OpenStreetMap contributors');
    });
  }
});
