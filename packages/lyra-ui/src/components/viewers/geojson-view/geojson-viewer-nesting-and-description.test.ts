import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-geojson-viewer.js';

describe('lr-geojson-viewer nesting and description', () => {
  for (const depth of [10, 80]) {
    it(`${depth === 10 ? 'reads' : 'refuses'} collections nested ${depth} deep`, async () => {
      let geometry: unknown = { type: 'Point', coordinates: [1, 2] };
      for (let level = 0; level < depth; level++) geometry = { type: 'GeometryCollection', geometries: [geometry] };
      const el = await fixture<HTMLElement & { data: unknown }>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
      const errors: string[] = [];
      el.addEventListener('lr-render-error', event => { errors.push(String((event as CustomEvent<{ error: Error }>).detail.error.name)); });
      el.data = { type: 'Feature', properties: { name: 'Nested' }, geometry };
      await waitUntil(() => errors.length > 0 || el.shadowRoot!.querySelector('[part="metadata"]'), 'settled', { timeout: 5000 });
      expect(errors.length).to.equal(depth === 10 ? 0 : 1);
    });
  }

  it('puts the description given on the viewer on its named region', async () => {
    const holder = await fixture<HTMLElement>(html`<div><p id="geo-help">Stores by region</p>
      <lr-geojson-viewer aria-describedby="geo-help"></lr-geojson-viewer></div>`);
    const el = holder.querySelector('lr-geojson-viewer') as HTMLElement & { data: unknown };
    el.data = { type: 'Point', coordinates: [1, 2] };
    const region = () => el.shadowRoot!.querySelector<HTMLElement>('[role="region"]');
    await waitUntil(() => region(), 'region shown', { timeout: 5000 });
    await waitUntil(() => {
      const id = region()!.getAttribute('aria-describedby');
      return region()!.ariaDescription === 'Stores by region' || (id && el.shadowRoot!.getElementById(id)?.textContent?.includes('Stores by region'))
        || region()!.ariaDescribedByElements?.some(element => element.id === 'geo-help');
    }, 'description forwarded');
  });
});
