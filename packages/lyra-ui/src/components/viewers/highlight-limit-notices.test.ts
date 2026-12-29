import { expect, fixtureSync, waitUntil } from '@open-wc/testing';
import { expectDevWarning } from '../../../test/expected-dev-warnings.js';
import '../../all.js';
import { collectionTruncationWarningKey } from '../../internal/collection-snapshot.js';

type Host = HTMLElement & { updateComplete: Promise<unknown> } & Record<string, unknown>;
type Row = Record<string, unknown>;

const range = <T>(count: number, entry: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => entry(index));
const regions = (count: number): Row[] => range(count, (index) => ({ id: String(index), anchor: { kind: 'region', rect: { x: 1, y: 1, width: 5, height: 5 } } }));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const SVG = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';

function mount(tag: string, properties: Row): Host {
  for (const property of Object.keys(properties)) expectDevWarning(collectionTruncationWarningKey(tag, property));
  const el = Object.assign(document.createElement(tag), { lang: 'en-US', ...properties }) as unknown as Host;
  fixtureSync('<div></div>').append(el);
  return el;
}
const notices = (el: Host, part = 'limit'): string[] =>
  [...el.shadowRoot!.querySelectorAll(`[part="${part}"]`)].map((note) => note.textContent!.trim());

describe('notices about highlights, chart data and map content that is left out', () => {
  /** Tag, document, what shows it, highlights, their limit, and the properties that take the document away. */
  const viewers: [string, Row, string, (count: number) => Row[], number, Row][] = [
    ['lr-svg-viewer', { src: SVG }, '[part="svg"]', regions, 100, { src: '' }],
    ['lr-image-viewer', { src: SVG }, '[part="highlight"]', regions, 200, { src: '' }],
    ['lr-document-preview', { src: PNG, mimeType: 'image/png' }, '[part~="region-highlight"]', regions, 100, { src: '', mimeType: 'text/plain' }],
    ['lr-xml-viewer', { xml: `<a>${'<b/>'.repeat(120)}</a>` }, '[part~="node"]',
      (count) => range(count, (index) => ({ id: String(index), anchor: { kind: 'node-path', path: [index] } })), 100, { xml: '' }],
    ['lr-notebook-viewer', {
      notebook: { nbformat: 4, nbformat_minor: 5, metadata: {}, cells: range(120, () => ({ cell_type: 'raw', metadata: {}, source: 'text' })) },
    }, 'lr-virtual-list', (count) => range(count, (index) => ({ id: String(index), anchor: { kind: 'node-path', path: [index] } })), 100, { notebook: null }],
  ];
  for (const [tag, properties, ready, highlights, limit, gone] of viewers) {
    it(`${tag} tells how many highlights it draws`, async () => {
      const el = mount(tag, { ...properties, highlights: highlights(limit + 5) });
      await waitUntil(() => el.shadowRoot!.querySelector(ready), `${tag} content`);
      await waitUntil(() => notices(el).length > 0, `${tag} notice`);
      expect(notices(el)).to.deep.equal([`Showing ${limit} of ${limit + 5} highlights.`]);
      el['highlights'] = highlights(limit);
      await el.updateComplete;
      expect(notices(el)).to.deep.equal([]);
      el['highlights'] = highlights(limit + 5);
      await waitUntil(() => notices(el).length > 0, `${tag} notice again`);
      Object.assign(el, gone);
      await waitUntil(() => notices(el).length === 0, `${tag} without its document`);
    });
  }

  it('lr-box-plot tells when boxes were cut, also for its export', async () => {
    expectDevWarning('lr-chart-series-cap');
    const box = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };
    const el = mount('lr-box-plot', { labels: ['a'], datasets: [{ label: 'First', data: range(9000, () => box) }] });
    await waitUntil(() => notices(el, 'data-truncation').length > 0, 'chart library');
    expect(notices(el, 'data-truncation').join()).to.contain('an input limit was reached');
    expect((el as unknown as { exportData(format: string): string }).exportData('csv').trim().split('\n').length).to.be.below(9001);
    el['datasets'] = [{ label: 'First', data: [box] }];
    await el.updateComplete;
    expect(notices(el, 'data-truncation')).to.deep.equal([]);
  });

  for (const [tag, property] of [
    ['lr-chart', 'annotations'], ['lr-scatter-chart', 'annotations'], ['lr-histogram', 'annotations'],
    ['lr-histogram-core', 'annotations'], ['lr-lite-chart', 'annotations'], ['lr-lite-chart', 'categoryBands'],
  ] as const) {
    it(`${tag} tells when ${property} were cut`, async () => {
      // One entry to draw is enough: the limit counts all of them, and drawing thousands takes seconds.
      const entry = property === 'annotations' ? { type: 'line', value: 1 } : { from: 0, to: 0 };
      const el = mount(tag, { labels: ['a'], values: [1], datasets: [{ label: 'First', data: [1] }], [property]: range(10_001, (index) => (index ? { type: 'none' } : entry)) });
      await waitUntil(() => el.shadowRoot!.textContent!.includes('an input limit was reached'), `${tag} notice`);
    });
  }

  it('lr-map tells while it shows a map that markers are left out', async () => {
    const el = document.createElement('lr-map') as unknown as Host;
    el['loadLibrary'] = () => new Promise(() => {});
    Object.assign(el, { lang: 'en-US', markers: range(2001, () => ({ lngLat: [1, 2] })) });
    fixtureSync('<div></div>').append(el);
    await el.updateComplete;
    const { view } = el['session'] as { view: Row };
    const states: [boolean, string | undefined, number][] = [[true, undefined, 0], [false, 'style-required', 0], [false, undefined, 1]];
    for (const [loading, failure, count] of states) {
      Object.assign(view, { loading, failure });
      await el.updateComplete;
      expect(notices(el), `${loading} ${failure}`).to.deep.equal(Array(count).fill('Only the first 2,000 items are shown.'));
    }
    el['markers'] = [];
    await el.updateComplete;
    expect(notices(el)).to.deep.equal([]);
  });
});
