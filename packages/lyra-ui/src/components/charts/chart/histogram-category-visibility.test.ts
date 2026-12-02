import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-histogram.js';
import type { LyraHistogram } from './histogram.class.js';

const samples = (...labels: string[]) => labels.map((category, value) => ({ category, value }));

for (const renderer of ['chartjs', 'builtin'] as const) {
  it(`tracks hidden mapped categories through reordering and absence in ${renderer}`, async () => {
    const el = await fixture<LyraHistogram>(html`<lr-histogram renderer=${renderer} without-animation
      .categoryColors=${[['A', 'red']]} .samples=${samples('A', 'B', 'C')}></lr-histogram>`);
    const items = () => (el.shadowRoot!.querySelector('lr-lite-chart')?.shadowRoot ?? el.shadowRoot!)
      .querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]');
    await waitUntil(() => items().length === 3 && (renderer === 'builtin' || !!el.chart));
    items()[1]!.click();
    await waitUntil(() => items()[1]?.getAttribute('aria-pressed') === 'false');
    el.samples = samples('B', 'C', 'A');
    await waitUntil(() => items()[0]?.getAttribute('aria-pressed') === 'false');
    expect(el.hiddenDatasets).to.deep.equal([0]);
    el.samples = samples('C', 'A');
    await waitUntil(() => items().length === 2 && el.hiddenDatasets?.length === 0);
    expect([...items()].every(item => item.getAttribute('aria-pressed') === 'true')).to.equal(true);
    items()[1]!.click();
    el.samples = [];
    await el.updateComplete;
    expect(el.hiddenDatasets).to.deep.equal([]);
    el.samples = samples('C');
    await el.updateComplete;
    expect(el.hiddenDatasets).to.deep.equal([]);
    el.samples = samples('A', 'C', 'B');
    await waitUntil(() => items().length === 3 && el.hiddenDatasets?.length === 2);
    expect(el.hiddenDatasets).to.deep.equal([0, 2]);
    expect([...items()].map(item => item.getAttribute('aria-pressed'))).to.deep.equal(['false', 'true', 'false']);
    items()[2]!.click();
    el.samples = samples('B', 'C', 'A');
    await waitUntil(() => el.hiddenDatasets?.length === 1 && items()[2]?.getAttribute('aria-pressed') === 'false');
    expect(items()[0]!.getAttribute('aria-pressed')).to.equal('true');
    el.hiddenDatasets = [1];
    el.samples = samples('B', 'A', 'C');
    await el.updateComplete;
    expect(el.hiddenDatasets).to.deep.equal([1]);
    el.samples = samples('A', 'C', 'B');
    await el.updateComplete;
    expect(el.hiddenDatasets).to.deep.equal([1]);
  });

  it(`keeps index-based legend choices when category colors are unset in ${renderer}`, async () => {
    const el = await fixture<LyraHistogram>(html`<lr-histogram renderer=${renderer} without-animation
      .samples=${samples('A', 'B')}></lr-histogram>`);
    const items = () => (el.shadowRoot!.querySelector('lr-lite-chart')?.shadowRoot ?? el.shadowRoot!)
      .querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]');
    await waitUntil(() => items().length === 2 && (renderer === 'builtin' || !!el.chart));
    items()[0]!.click();
    await waitUntil(() => items()[0]?.getAttribute('aria-pressed') === 'false');
    el.samples = samples('B', 'A');
    await waitUntil(() => items()[0]?.getAttribute('aria-pressed') === 'false');
    expect(el.hiddenDatasets).to.deep.equal([0]);
  });
}

for (const renderer of ['chartjs', 'builtin'] as const) {
  it(`exposes the chart's keyed visibility contract through the ${renderer} histogram renderer`, async () => {
    const el = await fixture<LyraHistogram>(html`<lr-histogram renderer=${renderer} without-animation
      .datasetKeys=${['alpha', 'beta']} .hiddenDatasetKeys=${['beta']}
      .samples=${samples('A', 'B')}></lr-histogram>`);
    const items = () => (el.shadowRoot!.querySelector('lr-lite-chart')?.shadowRoot ?? el.shadowRoot!)
      .querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]');
    await waitUntil(() => items()[1]?.getAttribute('aria-pressed') === 'false' && (renderer === 'builtin' || !!el.chart));
    const details: unknown[] = [];
    el.addEventListener('lr-legend-visibility-change', event => details.push((event as CustomEvent).detail));
    items()[0]!.click();
    expect(details).to.deep.equal([{
      datasetIndex: 0, visible: false, hiddenDatasets: [0, 1], datasetKey: 'alpha', hiddenDatasetKeys: ['beta', 'alpha'],
    }]);
    expect(el.hiddenDatasetKeys).to.deep.equal(['beta', 'alpha']);
  });
}

for (const renderer of ['chartjs', 'builtin'] as const) {
  it(`clears the mapped-category hide preference when moving to numeric bins in ${renderer}`, async () => {
    const el = await fixture<LyraHistogram>(html`<lr-histogram renderer=${renderer} without-animation
      .categoryColors=${[['A', 'red']]} .samples=${samples('A', 'B')}></lr-histogram>`);
    const items = () => (el.shadowRoot!.querySelector('lr-lite-chart')?.shadowRoot ?? el.shadowRoot!)
      .querySelectorAll<HTMLButtonElement>('button[part~="legend-item"]');
    await waitUntil(() => items().length === 2 && (renderer === 'builtin' || !!el.chart));
    items()[0]!.click();
    await waitUntil(() => items()[0]?.getAttribute('aria-pressed') === 'false');

    el.samples = null;
    el.values = [0, 1, 2];
    await waitUntil(() => items().length === 1 && el.hiddenDatasets === undefined);
    expect(items()[0]!.getAttribute('aria-pressed')).to.equal('true');

    el.samples = samples('B', 'A');
    await waitUntil(() => items().length === 2);
    expect([...items()].map(item => item.getAttribute('aria-pressed'))).to.deep.equal(['true', 'true']);
  });
}
