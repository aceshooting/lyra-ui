import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { nextFrame } from '../../../../test/frames.js';
import type { LyraPreparedCategoryData, LyraPreparedSeriesData } from '../../../utilities/data-preparation.js';
import type { LyraChart } from './chart.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import '../../lr-chart.js';
import '../../lr-lite-chart.js';

function categories(): LyraPreparedCategoryData {
  return {
    kind: 'categories', revision: 'valid', aggregation: 'sum',
    counts: { sourceCount: 2, validCount: 2, invalidCount: 0 },
    categories: [{ id: 'a', label: 'Category A' }, { id: 'b', label: 'Category B' }],
    categoryCounts: [1, 1], series: [{ id: 's', label: 'Prepared values', values: [3, 7] }],
  };
}

function series(): LyraPreparedSeriesData {
  return {
    kind: 'series', revision: 'valid', getPoint: ref => ({ x: ref.sourceIndex, y: ref.sourceIndex * 2 }),
    series: [{ id: 's', label: 'Prepared values', counts: { sourceCount: 4, validCount: 4, invalidCount: 0 },
      xDomain: { min: 0, max: 3 }, yDomain: { min: 0, max: 6 },
      samples: [{ x: 0, y: 0, sourceIndex: 0, breakBefore: true }, { x: 3, y: 6, sourceIndex: 3, breakBefore: false }],
    }],
  };
}

/** 600 x 2 rectangular table cells: above `lr-chart`'s 1,000-cell table budget, within `maxRecords`. */
function raggedSeries(): LyraPreparedSeriesData {
  return {
    ...series(), series: [600, 1].map((count, index) => ({
      id: `s${index}`, label: `Series ${index}`, counts: { sourceCount: count, validCount: count, invalidCount: 0 },
      xDomain: { min: 0, max: count - 1 }, yDomain: { min: 0, max: count - 1 },
      samples: Array.from({ length: count }, (_, sourceIndex) => ({ x: sourceIndex, y: sourceIndex, sourceIndex, breakBefore: sourceIndex === 0 })),
    })),
  };
}

type PreparedTag = 'lr-chart' | 'lr-lite-chart';

/** `tags` limits an entry to the renderers that reject it; unset means both. */
const invalid: readonly { name: string; source(): unknown; maxRecords?: number; tags?: readonly PreparedTag[] }[] = [
  { name: 'a non-record category', source: () => ({ ...categories(), categories: [null] }) },
  { name: 'a non-array series collection', source: () => ({ ...categories(), series: {} }) },
  { name: 'an empty series collection', source: () => ({ ...categories(), series: [] }) },
  { name: 'a blank category identity', source: () => ({ ...categories(), categories: [{ id: ' ', label: 'A' }] }) },
  { name: 'an oversized category identity', source: () => ({ ...categories(), categories: [{ id: 'x'.repeat(257), label: 'A' }] }) },
  { name: 'non-string category metadata', source: () => ({ ...categories(), categories: [{ id: 'a', label: 5 }] }) },
  { name: 'duplicate category identities', source: () => ({ ...categories(), categories: [{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }] }) },
  { name: 'a category count length mismatch', source: () => ({ ...categories(), categoryCounts: [2] }) },
  { name: 'category counts that do not conserve observations', source: () => ({ ...categories(), categoryCounts: [2, 2] }) },
  { name: 'an unknown aggregation', source: () => ({ ...categories(), aggregation: 'median' }) },
  { name: 'a category value length mismatch', source: () => ({ ...categories(), series: [{ id: 's', label: 'S', values: [3] }] }) },
  { name: 'duplicate series identities', source: () => {
    const source = categories();
    return { ...source, series: [source.series[0], source.series[0]] };
  } },
  { name: 'aggregate metadata above the text budget', source: () => ({
    ...categories(), counts: { sourceCount: 64, validCount: 64, invalidCount: 0 },
    categories: Array.from({ length: 64 }, (_, index) => ({ id: `c${index}`, label: 'x'.repeat(1024) })),
    categoryCounts: Array<number>(64).fill(1),
    series: [{ id: 's', label: 'S', values: Array<number>(64).fill(1) }],
  }) },
  { name: 'a missing exact series reader', source: () => ({ ...series(), getPoint: null }) },
  { name: 'an insufficient exact-overlay budget', source: series, maxRecords: 4 },
  { name: 'a reversed numeric domain', source: () => {
    const source = series();
    return { ...source, series: [{ ...source.series[0], xDomain: { min: 3, max: 0 } }] };
  } },
  { name: 'a domain on an all-invalid series', source: () => {
    const source = series();
    return { ...source, series: [{ ...source.series[0], counts: { sourceCount: 4, validCount: 0, invalidCount: 4 }, samples: [] }] };
  } },
  { name: 'more samples than valid observations', source: () => {
    const source = series();
    return { ...source, series: [{ ...source.series[0], counts: { sourceCount: 4, validCount: 1, invalidCount: 3 } }] };
  } },
  { name: 'no samples for valid observations', source: () => {
    const source = series();
    return { ...source, series: [{ ...source.series[0], samples: [] }] };
  } },
  { name: 'a missing first path break', source: () => {
    const source = series();
    return { ...source, series: [{ ...source.series[0], samples: [{ x: 0, y: 0, sourceIndex: 0, breakBefore: false }] }] };
  } },
  { name: 'repeated source indices', source: () => {
    const source = series();
    return { ...source, series: [{ ...source.series[0], samples: [source.series[0]!.samples[0], source.series[0]!.samples[0]] }] };
  } },
  // lr-chart builds a rectangular table from every prepared row; lr-lite-chart bounds its
  // accessible alternative by maxRecords alone, so it admits this source (tested below).
  { name: 'a ragged series rectangle above the table budget', source: raggedSeries, tags: ['lr-chart'] },
];

for (const tag of ['lr-chart', 'lr-lite-chart'] as const) {
  for (const pending of [false, true]) {
    it(`${tag} keeps a prepared legend usable after writing back maxRecords${pending ? ' during a label update' : ''}`, async () => {
      const element = await fixture<LyraChart | LyraLiteChart>(tag === 'lr-chart'
        ? html`<lr-chart type="line" without-animation .preparedData=${series()}></lr-chart>`
        : html`<lr-lite-chart type="line" with-legend .preparedData=${series()}></lr-lite-chart>`);
      const button = () => element.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]');
      await waitUntil(() => !!button(), 'prepared legend did not render', { timeout: 5000 });
      await nextFrame();
      await element.updateComplete;
      const events: string[] = [];
      const target: EventTarget = element;
      target.addEventListener('lr-legend-visibility-change-request', () => events.push('request'));
      target.addEventListener('lr-legend-visibility-change', () => events.push('change'));
      const limit = element.maxRecords;
      if (pending) element.label = 'Measurements';
      element.maxRecords = limit;
      if (!pending) await element.updateComplete;
      button()!.click();
      await element.updateComplete;
      expect(events).to.deep.equal(['request', 'change']);
      expect(element.hiddenDatasets).to.deep.equal([0]);
      expect(button()!.getAttribute('aria-pressed')).to.equal('false');
    });
  }

  describe(`${tag} prepared provider admission`, () => {
    for (const entry of invalid.filter(candidate => candidate.tags?.includes(tag) ?? true)) {
      it(`rejects ${entry.name} and recovers on a valid replacement`, async () => {
        const template = tag === 'lr-chart'
          ? html`<lr-chart type="bar" without-animation with-data-table style="inline-size:360px;block-size:240px"
              .strings=${{ chartPreparedUnavailable: 'Prepared source rejected' }}
              .labels=${['Legacy category']} .datasets=${[{ label: 'Legacy values', data: [91] }]}
            ></lr-chart>`
          : html`<lr-lite-chart type="bar" with-data-table style="inline-size:360px"
              .strings=${{ chartPreparedUnavailable: 'Prepared source rejected' }}
              .labels=${['Legacy category']} .datasets=${[{ label: 'Legacy values', data: [91] }]}
            ></lr-lite-chart>`;
        const element = await fixture<LyraChart | LyraLiteChart>(template);
        element.maxRecords = entry.maxRecords ?? 1000;
        Reflect.set(element, 'preparedData', entry.source());
        await element.updateComplete;
        expect(element.shadowRoot!.textContent).to.include('Prepared source rejected');
        expect(element.shadowRoot!.querySelectorAll('tbody tr, [part="data-list"] li').length).to.equal(0);
        expect(element.exportData('csv')).not.to.include('Legacy values');
        element.maxRecords = 1000;
        element.preparedData = categories();
        await element.updateComplete;
        await waitUntil(() => element.shadowRoot!.textContent?.includes('Category A') === true, 'valid category replacement did not render', { timeout: 5000 });
        expect(element.shadowRoot!.textContent).not.to.include('Prepared source rejected');
        expect(element.exportData('csv')).to.include('Category A,3');
        expect(element.exportData('csv')).to.include('Category B,7');
      });
    }
  });
}

describe('lr-lite-chart prepared table budget', () => {
  it('admits a ragged series rectangle above the table-cell budget when it fits maxRecords', async () => {
    const element = await fixture<LyraLiteChart>(html`<lr-lite-chart type="bar" with-data-table style="inline-size:360px"
      .strings=${{ chartPreparedUnavailable: 'Prepared source rejected' }}
    ></lr-lite-chart>`);
    element.maxRecords = 1000;
    element.preparedData = raggedSeries();
    await element.updateComplete;
    expect(element.shadowRoot!.textContent).not.to.include('Prepared source rejected');
    // Every admitted observation (600 + 1) is named in the accessible list, unthinned.
    expect(element.shadowRoot!.querySelectorAll('[part="data-list"] li').length).to.equal(601);
    expect(element.shadowRoot!.textContent).to.include('601 displayed');
  });
});

describe('lr-chart prepared updates', () => {
  type Points = { x: number; y: number | null; label?: string }[];
  const stream = (shift: number, count = 1): LyraPreparedSeriesData => ({
    ...series(), revision: `r${shift}`, series: Array.from({ length: count }, (_, index) => ({
      id: `s${index}`, label: `Signal ${index}`, counts: { sourceCount: 4 + shift, validCount: 4 + shift, invalidCount: 0 },
      xDomain: { min: 0, max: 3 + shift }, yDomain: { min: 0, max: 6 + shift },
      samples: [0, 1, 3 + shift].map((x, at) => ({ x, y: x, sourceIndex: x, breakBefore: at !== 1 })),
    })),
  });
  const mounted = async (syncGroup = ''): Promise<LyraChart> => {
    const el = await fixture<LyraChart>(html`<lr-chart type="line" without-animation sync-group=${syncGroup} .preparedData=${stream(0)}></lr-chart>`);
    await waitUntil(() => el.chart !== undefined, 'chart did not initialize', { timeout: 5000 });
    await el.updateComplete;
    return el;
  };
  const points = (el: LyraChart, index = 0) => el.chart!.data.datasets[index]!.data as Points;
  const text = (el: LyraChart) => el.shadowRoot!.querySelector('[part="description"]')!.textContent!;

  it('ignores a replaced prepared legend after a synchronous export and accepts a direct update', async () => {
    const el = await mounted();
    const button = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!;
    let requests = 0;
    el.addEventListener('lr-legend-visibility-change-request', () => { requests++; });
    el.preparedData = stream(2);
    await el.updateComplete;
    button().click();
    expect(requests).to.equal(1);
    await el.updateComplete;
    el.addEventListener('click', () => {
      el.preparedData = series();
      el.exportData('csv');
    }, { capture: true, once: true });
    button().click();
    await el.updateComplete;
    expect(requests).to.equal(1);
    expect(button().textContent).to.contain('Prepared values');
    button().click();
    expect(requests).to.equal(2);
  });

  it('ignores a legend click when capture replaces the prepared series', async () => {
    const el = await mounted();
    const button = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!;
    const events: string[] = [];
    el.addEventListener('lr-legend-visibility-change-request', () => events.push('request'));
    el.addEventListener('lr-legend-visibility-change', () => events.push('change'));
    el.addEventListener('click', () => { el.preparedData = series(); }, { capture: true, once: true });
    button().click();
    await el.updateComplete;
    expect(events).to.deep.equal([]);
    expect(el.hiddenDatasets).to.equal(undefined);
    expect(button().textContent).to.contain('Prepared values');
    button().click();
    expect(events).to.deep.equal(['request', 'change']);
    expect(el.hiddenDatasets).to.deep.equal([0]);
  });

  it('updates compatible data in place, ignores a click callback of the replaced data and refreshes the text once settled', async () => {
    const el = await mounted();
    const peer = el.chart!;
    const before = text(el);
    const retired = peer.options['onClick'] as (event: unknown, elements: unknown, chart: unknown) => void;
    const selected: unknown[] = [];
    el.addEventListener('lr-source-point-select', event => selected.push((event as CustomEvent).detail));
    el.preparedData = stream(2);
    await el.updateComplete;
    expect(el.chart === peer).to.equal(true);
    expect(points(el).map(({ x, y }) => [x, y])).to.deep.equal([[0, 0], [1, 1], [5, null], [5, 5]]);
    expect(text(el)).to.equal(before);
    const first = peer.options['onClick'] as typeof retired;
    el.preparedData = stream(3);
    await el.updateComplete;
    first({ type: 'click', x: 0, y: 0 }, [], peer);
    expect(selected).to.deep.equal([]);
    await waitUntil(() => text(el) !== before, 'the description follows the settled data');
    const table = el.shadowRoot!.querySelector('table')!.textContent!;
    expect(table.includes('6')).to.equal(true);
  });

  it('draws the first replacement at once and the rest of the frame together, latest only', async () => {
    const el = await mounted();
    const peer = el.chart!;
    await nextFrame();
    const update = peer.update.bind(peer);
    let draws = 0;
    peer.update = (...args) => { draws++; update(...args); };
    for (let last = 2; last <= 9; last++) {
      el.preparedData = stream(last);
      await el.updateComplete;
    }
    expect(draws).to.equal(1);
    expect(points(el).at(-1)!.y).to.equal(5);
    await nextFrame();
    expect(draws).to.equal(2);
    expect(points(el).at(-1)!.y).to.equal(12);
    el.preparedData = stream(3);
    await el.updateComplete;
    expect(draws, 'still waits: this frame has drawn').to.equal(2);
    el.exportData('png');
    expect(draws, 'an exported image shows the latest data').to.equal(3);
    expect(points(el).at(-1)!.y).to.equal(6);
  });

  it('exports and photographs the latest prepared data while a replacement waits for the next frame', async () => {
    const el = await mounted();
    await nextFrame();
    el.preparedData = stream(2);
    await el.updateComplete;
    el.preparedData = stream(9);
    await el.updateComplete;
    expect(points(el).at(-1)!.y, 'the replacement waits').to.equal(5);
    expect(el.exportData('csv').trim().split('\r\n').at(-1)).to.match(/\b12\b/);

    await nextFrame();
    el.preparedData = stream(3);
    await el.updateComplete;
    el.preparedData = stream(20);
    await el.updateComplete;
    expect(await el.snapshotPng()).to.match(/^data:image\/png/);
    expect(points(el).at(-1)!.y).to.equal(23);
  });

  for (const updated of [true, false]) {
    it(`reveals a point of the latest prepared data ${updated ? 'while a replacement waits for the next frame' : 'in the task that assigned it'}`, async () => {
      const el = await mounted();
      await nextFrame();
      el.preparedData = stream(2);
      await el.updateComplete;
      el.preparedData = stream(9);
      if (updated) await el.updateComplete;
      expect(points(el).at(-1)!.y, 'the replacement waits').to.equal(5);
      // The data before had six points.
      const ref = { seriesId: 's0', sourceIndex: 7 };
      const revealed = el.revealSourcePoint(ref);
      // The caller may use its object again at once.
      ref.sourceIndex = 6;
      expect(await revealed).to.equal(true);
      await el.updateComplete;
      expect(points(el).some(({ x }) => x === 7)).to.equal(true);
      expect(points(el).some(({ y }) => y === 12), 'the latest data').to.equal(true);
    });
  }

  it('keeps synchronized charts current when prepared data is replaced', async () => {
    const el = await mounted('prepared-protocol-sync');
    el.preparedData = stream(2);
    await el.updateComplete;
    expect(points(el).at(-1)!.x).to.equal(5);
  });

  it('rebuilds for another series count or kind and reports data that stops being readable', async () => {
    const el = await mounted();
    el.preparedData = stream(1, 2);
    await el.updateComplete;
    expect(el.chart!.data.datasets.length).to.equal(2);
    const unavailable = () => el.shadowRoot!.querySelector('[part="error"]') !== null;
    const unreadable = new Proxy(stream(0), { getOwnPropertyDescriptor() { throw new TypeError('Unreadable'); } });
    for (const rejected of [unreadable, { ...stream(0), series: [] }]) {
      el.preparedData = rejected;
      await el.updateComplete;
      expect(unavailable()).to.equal(true);
      el.preparedData = stream(0);
      await waitUntil(() => !unavailable() && el.chart?.data.datasets.length === 1);
      await el.updateComplete;
    }
    el.type = 'bar';
    await el.updateComplete;
    el.preparedData = categories();
    await el.updateComplete;
    expect(el.chart!.data.datasets[0]!.label).to.equal('Prepared values');
    el.preparedData = null;
    el.labels = ['A'];
    el.datasets = [{ label: 'Own', data: [4] }];
    await el.updateComplete;
    expect(el.chart!.data.datasets[0]!.label).to.equal('Own');
  });

  it('refuses a snapshot of a chart outside the document', async () => {
    const el = document.createElement('lr-chart') as LyraChart;
    const reason = await el.snapshotPng().then(() => 'fulfilled', (error: DOMException) => error.name);
    expect(reason).to.equal('InvalidStateError');
  });

  it('rebuilds queued incompatible prepared updates on the next frame, skips direct update when legend shows values, clears on null, and rejects stale click callbacks at a live datum pixel', async () => {
    // 1. Queued incompatible series count triggers requestUpdate rebuild on next frame (L174).
    const el = await mounted();
    await nextFrame();
    el.preparedData = stream(2);
    await el.updateComplete;
    el.preparedData = stream(10, 2);
    await el.updateComplete;
    await nextFrame();
    await el.updateComplete;
    expect(el.chart!.data.datasets.length).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('[part~="legend-item"]').length).to.equal(2);
    el.remove();

    // 2. legend-display="value" bypasses direct update so legend reflects replacement immediately (L220).
    const valueChart = await fixture<LyraChart>(html`<lr-chart
      type="line"
      without-animation
      legend-display="value"
      .preparedData=${stream(0)}
    ></lr-chart>`);
    await waitUntil(() => valueChart.chart !== undefined);
    valueChart.preparedData = stream(2);
    await valueChart.updateComplete;
    const legendText = [...valueChart.shadowRoot!.querySelectorAll('[part~="legend-item"]')]
      .map((item) => item.textContent ?? '').join(' ');
    expect(legendText.includes('6')).to.equal(true);

    // 3. Clearing preparedData alone to null falls out of direct update and empties datasets (L222).
    valueChart.preparedData = null;
    await valueChart.updateComplete;
    expect(valueChart.chart!.data.datasets.length).to.equal(0);
    valueChart.remove();

    // 4. Stale onClick callback captured before a second direct update emits nothing at a real datum pixel, while current emits (L317).
    const clickChart = await mounted();
    const peer = clickChart.chart!;
    await nextFrame();
    clickChart.preparedData = stream(2);
    await clickChart.updateComplete;
    const staleClick = peer.options['onClick'] as (event: unknown, elements: unknown, chart: unknown) => void;
    await nextFrame();
    clickChart.preparedData = stream(3);
    await clickChart.updateComplete;
    const currentClick = peer.options['onClick'] as (event: unknown, elements: unknown, chart: unknown) => void;
    const pointElem = (peer as unknown as { getDatasetMeta(index: number): { data: Array<{ x: number; y: number }> } })
      .getDatasetMeta(0).data[0]!;
    const selected: unknown[] = [];
    clickChart.addEventListener('lr-datum-activate', (event) => selected.push((event as CustomEvent).detail));
    const origHit = peer.getElementsAtEventForMode;
    peer.getElementsAtEventForMode = () => [{ datasetIndex: 0, index: 0 } as never];
    try {
      staleClick({ type: 'click', x: pointElem.x, y: pointElem.y }, [], peer);
      expect(selected).to.deep.equal([]);
      currentClick({ type: 'click', x: pointElem.x, y: pointElem.y }, [], peer);
      expect(selected.length).to.equal(1);
    } finally {
      peer.getElementsAtEventForMode = origHit;
    }
  });
});
