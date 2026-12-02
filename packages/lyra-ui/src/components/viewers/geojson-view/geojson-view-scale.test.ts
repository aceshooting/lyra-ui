import { expect, fixture, html, waitUntil, nextFrame } from '@open-wc/testing';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';
import '../../lr-geojson-viewer.js';
import type { LyraGeoJsonViewer } from './geojson-viewer.class.js';
import type { LyraMap } from '../../media/map/map.class.js';
const data = { type: 'FeatureCollection', features: Array.from({ length: 1000 }, (_, id) => ({ type: 'Feature', id, geometry: { type: 'Point', coordinates: [0, 0] }, properties: {} })) };
async function viewer() {
  const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
  (el as unknown as { forceMissingMaplibreForTesting: boolean }).forceMissingMaplibreForTesting = true;
  return el;
}
it('registers neither renderer before a GeoJSON source is available', () => {
  expect(customElements.get('lr-json-viewer') === undefined).equal(true);
  expect(customElements.get('lr-map') === undefined).equal(true);
});
it('rejects responses over four MiB before JSON parsing', async () => {
  const fetch = window.fetch; const parse = JSON.parse; let parses = 0;
  const payload = ' '.repeat(4 * 1024 * 1024) + JSON.stringify(data);
  window.fetch = async () => new Response(payload);
  JSON.parse = function(text: string, reviver?: (this: unknown, key: string, value: unknown) => unknown) { if (text === payload) parses++; return parse(text, reviver); };
  try {
    const el = await viewer(); el.src = 'https://example.test/large.geojson';
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part="error"], [part="metadata"]'));
    expect(parses).equal(0);
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).equal(true);
    recordScaleMeasurement('lr-geojson-viewer', 'n=1000 oversized response preparse', { parses });
  } finally { window.fetch = fetch; JSON.parse = parse; }
});
it('retains a loaded thousand-feature document across disconnect and reconnect', async () => {
  const fetch = window.fetch; let fetches = 0;
  window.fetch = async () => { fetches++; return new Response(JSON.stringify(data)); };
  try {
    const el = await viewer(); el.src = 'https://example.test/features.geojson';
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part="metadata"]'));
    expect(el.shadowRoot!.querySelector('lr-json-viewer')).to.exist;
    expect(customElements.get('lr-map') === undefined).equal(true);
    const parent = el.parentNode!; el.remove(); parent.appendChild(el);
    await el.updateComplete; await nextFrame(); await nextFrame();
    expect(fetches).equal(1);
    recordScaleMeasurement('lr-geojson-viewer', 'n=1000 reconnect', { fetches });
  } finally { window.fetch = fetch; }
});
it('keeps the child data-layer identity stable on an unrelated viewer render', async () => {
  await import('../../lr-map.js');
  const el = await viewer();
  (el as unknown as { loadState: unknown }).loadState = { kind: 'loaded', value: data, metadata: '{}', featureCount:1000, center:[0,0], zoom:1, peerAvailable:true };
  await el.updateComplete;
  const child = el.shadowRoot!.querySelector('lr-map') as LyraMap;
  await child.updateComplete;
  const before = child.dataLayers;
  el.name = 'Updated name'; await el.updateComplete;
  expect(child.dataLayers === before).equal(true);
});
it('rejects oversized pretty metadata before serializing the parsed document', async () => {
  let nested: unknown = Array.from({ length: 40000 }, () => 0);
  for (let depth = 0; depth < 55; depth++) nested = [nested];
  const document = { type: 'Feature', geometry: null, properties: { nested } };
  const payload = JSON.stringify(document); const stringify = JSON.stringify; const fetch = window.fetch; let serializations = 0;
  window.fetch = async () => new Response(payload);
  JSON.stringify = function(value: unknown, ...args: unknown[]) {
    if ((value as { type?: string } | null)?.type === 'Feature') serializations++;
    return Reflect.apply(stringify, JSON, [value, ...args]);
  } as typeof JSON.stringify;
  try {
    const el = await viewer(); el.src = 'https://example.test/metadata.geojson';
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part="error"]'));
    expect(serializations).equal(0);
  } finally { JSON.stringify = stringify; window.fetch = fetch; }
});

for (const [name, text] of [
  ['supplementary Unicode', '\u{1f30d}\u{1f680}'],
  ['unpaired surrogates', '\ud800x\udfff\ud800'],
  ['escaped controls and punctuation', '\b\t\n\f\r\u0000\u001f"\\'],
] as const) {
  it(`preserves ${name} in GeoJSON metadata keys and values`, async () => {
    const feature = { type: 'Feature', geometry: null, properties: { [text]: text } };
    const payload = JSON.stringify(feature);
    const fetch = window.fetch;
    window.fetch = async () => new Response(payload);
    try {
      const el = await viewer();
      el.src = 'https://example.test/unicode.geojson';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="metadata"]') !== null,
        'valid Unicode metadata remains readable without a map peer');
      const shown = el.shadowRoot!.querySelector('[part="metadata"]')!.textContent!;
      expect(JSON.parse(shown)).to.deep.equal(feature);
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
      const fallback = el.shadowRoot!.querySelector('lr-json-viewer');
      expect(fallback?.data).to.deep.equal(feature);
    } finally { window.fetch = fetch; }
  });
}

it('bounds long metadata and gives the overflowing text a keyboard stop', async () => {
  const previous = window.fetch;
  window.fetch = async () => new Response(JSON.stringify(data));
  try {
    const el = await viewer();
    const empty = el.shadowRoot!.querySelector('p')!;
    expect(getComputedStyle(empty).marginBlockStart).to.equal('0px');
    el.dir = 'rtl';
    el.src = '/features.geojson';
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part="metadata"]'));
    const pre = el.shadowRoot!.querySelector<HTMLElement>('[part="metadata"]')!;
    expect(getComputedStyle(pre).direction).to.equal('ltr');
    expect(getComputedStyle(pre).marginBlockStart).to.equal('0px');
    expect(pre.scrollHeight).to.be.greaterThan(pre.clientHeight);
    await waitUntil(() => pre.tabIndex === 0);
    pre.scrollTop = 50;
    expect(pre.scrollTop).to.be.greaterThan(0);
  } finally { window.fetch = previous; }
});

it('renames the overflowing metadata region in place and releases its tab stop after clearing the source', async () => {
  const el = await viewer();
  el.strings = { scrollerLabel: 'Feature metadata' };
  el.data = data;
  await waitUntil(() => el.shadowRoot!.querySelector('[part="metadata"]')?.getAttribute('aria-label') === 'Feature metadata');
  const metadata = el.shadowRoot!.querySelector<HTMLElement>('[part="metadata"]')!;
  const content = metadata.textContent;
  expect(metadata.tabIndex).to.equal(0);
  expect(metadata.getAttribute('role')).to.equal('region');

  el.strings = { scrollerLabel: 'Métadonnées géographiques' };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="metadata"]') === metadata).to.equal(true);
  expect(metadata.getAttribute('aria-label')).to.equal('Métadonnées géographiques');
  expect(metadata.tabIndex).to.equal(0);
  expect(metadata.textContent).to.equal(content);

  el.data = undefined;
  await waitUntil(() => el.shadowRoot!.querySelector('[part="metadata"]') === null);
  expect(metadata.hasAttribute('tabindex')).to.equal(false);
  expect(metadata.hasAttribute('aria-label')).to.equal(false);
});
