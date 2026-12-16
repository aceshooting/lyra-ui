import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-geojson-viewer.js';
import { LyraMap } from '../../media/map/map.class.js';
import type { LyraGeoJsonViewer } from './geojson-viewer.class.js';

const point = (name: string, coordinates: [number, number]) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates },
  properties: { name },
});

const FIRST = { type: 'FeatureCollection', features: [point('Alpha depot', [-122.42, 37.77]), point('Alpha yard', [-122.5, 37.8])] };
const SECOND = { type: 'FeatureCollection', features: [point('Bravo harbor', [2.35, 48.85]), point('Bravo pier', [2.4, 48.9])] };

const part = (el: LyraGeoJsonViewer, name: string): Element | null => el.shadowRoot!.querySelector(`[part="${name}"]`);
const loaded = (el: LyraGeoJsonViewer): Promise<void> => waitUntil(
  () => part(el, 'metadata') !== null, 'viewer never loaded', { timeout: 4000 },
);
const forceMissingMap = (el: LyraGeoJsonViewer): void => {
  (el as unknown as { forceMissingMaplibreForTesting: boolean }).forceMissingMaplibreForTesting = true;
};

describe('lr-geojson-viewer hardening', () => {
  it('exposes a deeply frozen data snapshot', async () => {
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
    forceMissingMap(el);
    el.data = structuredClone(FIRST);
    const snapshot = el.data as typeof FIRST;
    expect(Object.isFrozen(snapshot)).to.equal(true);
    expect(Object.isFrozen(snapshot.features)).to.equal(true);
    expect(Object.isFrozen(snapshot.features[0]!.geometry.coordinates)).to.equal(true);
    expect(() => { (snapshot.features as unknown[]).push({}); }).to.throw(TypeError);
  });

  for (const [label, value] of [
    ['Date', new Date(0)],
    ['Map', new Map([['a', 1]])],
    ['typed array', new Uint8Array([1, 2])],
    ['Set', new Set([1])],
    ['RegExp', /x/g],
  ] as const) {
    it(`rejects a non-plain ${label} member instead of coercing it`, async () => {
      const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
      forceMissingMap(el);
      const failed = oneEvent(el, 'lr-render-error');
      el.data = { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { value } };
      await failed;
      expect(el.data).to.equal(null);
      expect(part(el, 'error')).to.not.equal(null);
    });
  }

  it('cancels a host-data load synchronously when data is cleared', async () => {
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
    forceMissingMap(el);
    el.data = structuredClone(FIRST);
    await el.updateComplete;
    const transport = (el as unknown as { transport: { generation: number } }).transport;
    const before = transport.generation;
    el.data = null;
    expect(transport.generation).to.not.equal(before);
  });

  it('retires a pending anchor retry when the host data is replaced', async () => {
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
    forceMissingMap(el);
    const timing = el as unknown as { anchorTimeoutMs: number; anchorRetryIntervalMs: number };
    timing.anchorTimeoutMs = 3000;
    timing.anchorRetryIntervalMs = 5;
    el.data = structuredClone(FIRST);
    await loaded(el);
    const results: boolean[] = [];
    el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent<{ found: boolean }>).detail.found));
    el.anchor = { kind: 'text-quote', quote: 'Bravo harbor' };
    await el.updateComplete;
    await aTimeout(30);
    el.data = structuredClone(SECOND);
    await waitUntil(() => part(el, 'metadata')?.textContent?.includes('Bravo harbor') === true, 'replacement never loaded', { timeout: 4000 });
    // wait-reason: the retired retry must not fire; nothing to poll for, so give it time to try.
    await aTimeout(100);
    expect(results).to.deep.equal([]);
  });

  it('forwards strings overrides to the composed json viewer fallback', async () => {
    const strings = { copy: 'Duplicate' };
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer .strings=${strings}></lr-geojson-viewer>`);
    forceMissingMap(el);
    el.data = structuredClone(FIRST);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-json-viewer') !== null, 'json fallback never rendered', { timeout: 4000 });
    const child = el.shadowRoot!.querySelector('lr-json-viewer') as HTMLElement & { strings: Record<string, unknown> };
    expect(child.strings['copy']).to.equal('Duplicate');
  });

  it('forwards strings overrides to the composed map', async () => {
    const strings = { close: 'Closer' };
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer .strings=${strings}></lr-geojson-viewer>`);
    el.data = structuredClone(FIRST);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-map') !== null || part(el, 'missing-library') !== null, 'never settled', { timeout: 4000 });
    const map = el.shadowRoot!.querySelector('lr-map') as (HTMLElement & { strings: Record<string, unknown> }) | null;
    if (map) expect(map.strings['close']).to.equal('Closer');
  });

  it('frames the data again after a genuine disconnect and reconnect', async () => {
    let fits = 0;
    const original = LyraMap.prototype.fitBounds;
    LyraMap.prototype.fitBounds = function () { fits++; return true; };
    try {
      const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
      el.data = structuredClone(FIRST);
      await waitUntil(() => fits === 1 || part(el, 'missing-library') !== null, 'map was never framed', { timeout: 4000 });
      if (part(el, 'missing-library') !== null) return;
      const parent = el.parentElement!;
      el.remove();
      await aTimeout(20);
      parent.append(el);
      await waitUntil(() => fits === 2, 'map was not framed again after reconnecting', { timeout: 4000 });
    } finally {
      LyraMap.prototype.fitBounds = original;
    }
  });

  it('accepts a canvas-ready callback for host data while src changes underneath it', async () => {
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
    el.data = structuredClone(FIRST);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-map') !== null || part(el, 'missing-library') !== null, 'never settled', { timeout: 4000 });
    const map = el.shadowRoot!.querySelector('lr-map');
    if (!map) return;
    await el.updateComplete;
    const seam = el as unknown as { onMapCanvasReady(map: Element, canvas: HTMLCanvasElement): void; mapReady: boolean; registeredMap: Element | null };
    expect(seam.registeredMap === map).to.equal(true);
    el.src = 'https://example.test/ignored-while-data-is-set.geojson';
    seam.onMapCanvasReady(map, document.createElement('canvas'));
    expect(seam.mapReady).to.equal(true);
  });

  it('ignores a canvas-ready callback from a map whose host data was replaced or cleared', async () => {
    for (const next of [structuredClone(SECOND), null]) {
      const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer aria-label="Map"></lr-geojson-viewer>`);
      el.removeAttribute('aria-label');
      el.data = structuredClone(FIRST);
      await waitUntil(() => el.shadowRoot!.querySelector('lr-map') !== null || part(el, 'missing-library') !== null, 'never settled', { timeout: 4000 });
      const map = el.shadowRoot!.querySelector('lr-map');
      if (!map) return;
      await el.updateComplete;
      const seam = el as unknown as { onMapCanvasReady(map: Element, canvas: HTMLCanvasElement): void; mapReady: boolean; registeredMap: Element | null };
      expect(seam.registeredMap === map).to.equal(true);
      if (seam.mapReady) continue; // this engine already drew the canvas, so the race cannot be staged
      const base = part(el, 'base')!;
      expect(base.getAttribute('role')).to.equal('region');
      el.data = next;
      seam.onMapCanvasReady(map, document.createElement('canvas'));
      expect(seam.mapReady, next ? 'replaced' : 'cleared').to.equal(false);
      expect(base.getAttribute('role'), next ? 'replaced' : 'cleared').to.equal('region');
    }
  });
});
