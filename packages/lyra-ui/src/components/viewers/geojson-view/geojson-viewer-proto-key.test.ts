import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-geojson-viewer.js';
import type { LyraGeoJsonViewer } from './geojson-viewer.class.js';

const OriginalObserver = window.IntersectionObserver;

describe('lr-geojson-viewer __proto__ members', () => {
  // Keep the nested map visibility-gated: the case covers admission, not map construction.
  beforeEach(() => { window.IntersectionObserver = class extends OriginalObserver { override observe(): void {} }; });
  afterEach(() => { window.IntersectionObserver = OriginalObserver; });

  it('keeps a parsed "__proto__" property as plain data in the snapshot', async () => {
    const data = JSON.parse('{"type":"Feature","geometry":{"type":"Point","coordinates":[1,2]},"properties":{"__proto__":{"polluted":"yes"},"name":"Depot"}}') as Record<string, unknown>;
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer .data=${data}></lr-geojson-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="metadata"]') !== null, 'metadata never rendered', { timeout: 4000 });
    const metadata = JSON.parse(el.shadowRoot!.querySelector('[part="metadata"]')!.textContent!) as { properties: Record<string, unknown> };
    expect(Object.getOwnPropertyNames(metadata.properties).sort()).to.deep.equal(['__proto__', 'name']);
    expect(JSON.stringify(Object.getOwnPropertyDescriptor(metadata.properties, '__proto__')!.value)).to.equal('{"polluted":"yes"}');
    expect(({} as Record<string, unknown>)['polluted']).to.equal(undefined);
    // Clearing data that is already cleared stays a no-op.
    el.data = null;
    await el.updateComplete;
    el.data = null;
    await el.updateComplete;
    expect(el.data).to.equal(null);
  });
});
