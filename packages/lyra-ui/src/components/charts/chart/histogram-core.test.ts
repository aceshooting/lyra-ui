import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import '../../lr-histogram.js';
import '../../lr-histogram-core.js';
import type { LyraHistogram, LyraHistogramDistribution } from './histogram.class.js';
import type { LyraHistogramCore } from './histogram-core.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';

type AnyHistogram = LyraHistogram | LyraHistogramCore;

const lite = (el: AnyHistogram) => el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart');

function distribution(overrides: Partial<LyraHistogramDistribution> = {}): LyraHistogramDistribution {
  return {
    revision: 'r1', counts: { sourceCount: 12, validCount: 11, invalidCount: 1 },
    domain: { min: -3, max: 140 }, edges: [0, 20, 60, 100], binCounts: [4, 3, 2],
    belowCount: 1, aboveCount: 1, ...overrides,
  };
}

/** Builds the same fixture through `<lr-histogram renderer="builtin">` and `<lr-histogram-core>`. */
async function pair(
  apply: (el: AnyHistogram) => void,
  { attributes = {}, width = '640px', dir }: { attributes?: Record<string, string>; width?: string; dir?: 'rtl' } = {},
): Promise<{ full: LyraHistogram; core: LyraHistogramCore }> {
  const host = await fixture<HTMLDivElement>(html`<div dir=${dir ?? 'ltr'} style="inline-size: ${width}"></div>`);
  const full = document.createElement('lr-histogram');
  full.renderer = 'builtin';
  const core = document.createElement('lr-histogram-core');
  for (const el of [full, core]) {
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    apply(el);
    host.append(el);
  }
  await full.updateComplete;
  await core.updateComplete;
  await lite(full)?.updateComplete;
  await lite(core)?.updateComplete;
  return { full, core };
}

/** Everything the builtin route forwards to the plot, plus the host-rendered notices. */
function observable(el: AnyHistogram) {
  const plot = lite(el);
  const limit = el.shadowRoot!.querySelector<HTMLElement>('[part="limit"]');
  return {
    error: el.shadowRoot!.querySelector('[part="error"]:not([hidden])')?.textContent?.trim() ?? null,
    limit: limit?.textContent ?? null,
    limitAssistiveOnly: limit?.classList.contains('sr-only') ?? null,
    labels: plot ? [...plot.labels] : null,
    datasets: plot?.datasets.map(series => ({
      label: series.label, data: [...series.data], color: series.color ?? null,
      colors: series.colors ? [...series.colors] : null,
    })) ?? null,
    stacked: plot?.stacked ?? null,
    hiddenDatasets: plot?.hiddenDatasets ? [...plot.hiddenDatasets] : null,
    legendPosition: plot?.legendPosition ?? null,
    withLegend: plot?.withLegend ?? null,
    scale: plot?.scaleType ?? null,
    label: plot?.label ?? null,
    roundedBars: plot?.roundedBars ?? null,
    withDataTable: plot?.withDataTable ?? null,
    dataTableToggle: plot?.dataTableToggle ?? null,
    xLabel: plot?.xLabel ?? null,
    yLabel: plot?.yLabel ?? null,
  };
}

const fixtures: readonly { name: string; apply: (el: AnyHistogram) => void; attributes?: Record<string, string> }[] = [
  { name: 'automatic bins', apply: el => { el.bins = 4; el.values = [1, 2, 2, 3, 5, 8, 13, 21]; } },
  {
    name: 'fixed edges with an index-aware label formatter',
    apply: el => {
      el.binEdges = [0, 20, 60, 100];
      el.values = [0, 19, 20, 59, 60, 100, 101];
      el.binLabelFormatter = (lower, upper, inclusive, index) => `#${index} [${lower}, ${upper}${inclusive ? ']' : ')'}`;
    },
  },
  { name: 'invalid fixed edges', apply: el => { el.binEdges = [5, 1]; el.values = [1, 2]; } },
  {
    name: 'categorized samples with category colors',
    apply: el => {
      el.bins = 2;
      el.samples = [{ value: 0, category: 'A' }, { value: 1, category: 'B' }, { value: 10, category: 'A' }];
      el.categoryColors = [['B', 'rgb(1, 2, 3)']];
    },
  },
  { name: 'too many categories', apply: el => { el.bins = 1000; el.samples = Array.from({ length: 100 }, (_, i) => ({ value: i, category: String(i) })); } },
  {
    name: 'zones',
    apply: el => { el.bins = 3; el.values = [0, 5, 10]; el.zones = [{ from: 3, color: 'red' }, { from: 'x' as never, color: 'blue' }]; },
  },
  {
    name: 'a distribution with outliers and a hidden limit summary',
    apply: el => { el.distribution = distribution(); },
    attributes: { 'without-limit-summary': '', 'series-label': 'Latency' },
  },
  {
    name: 'a distribution formatted per bin',
    apply: el => { el.distribution = distribution(); el.binLabelFormatter = (lower, upper, _inclusive, index) => `${index}:${lower}-${upper}`; },
  },
  { name: 'a distribution over the record budget', apply: el => { el.distribution = distribution(); }, attributes: { 'max-records': '2' } },
  { name: 'an invalid distribution', apply: el => { el.distribution = distribution({ binCounts: [99, 3, 2] }); } },
  { name: 'truncated raw values', apply: el => { expectDevWarning(collectionTruncationWarningKey(el.localName, 'values')); el.values = Array.from({ length: 10_050 }, (_, i) => i % 97); } },
  {
    name: 'chart inputs forwarded to the plot',
    apply: el => { el.values = [1, 2, 3]; el.hiddenDatasets = [0]; },
    attributes: {
      label: 'Latency', 'x-label': 'Milliseconds', 'y-label': 'Requests', 'scale-type': 'logarithmic',
      'rounded-bars': '', 'with-data-table': '', 'data-table-toggle': '', 'without-legend': '', 'legend-position': 'start',
    },
  },
];

describe('lr-histogram-core parity with the lr-histogram builtin renderer', () => {
  for (const { name, apply, attributes } of fixtures) {
    it(`renders ${name} identically`, async () => {
      const { full, core } = await pair(apply, { attributes });
      expect(observable(core)).to.deep.equal(observable(full));
      expect([...core.labels]).to.deep.equal([...full.labels]);
      expect(core.datasets.map(series => [series.label, series.data ? [...series.data] : null]))
        .to.deep.equal(full.datasets.map(series => [series.label, series.data ? [...series.data] : null]));
    });
  }

  it('sanity-checks the shared fixtures rather than comparing two empty states', async () => {
    const { core } = await pair(el => { el.distribution = distribution(); el.binLabelFormatter = (_l, _u, _i, index) => `bin ${index}`; });
    expect([...core.labels]).to.deep.equal(['bin 0', 'bin 1', 'bin 2']);
    expect(core.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.include('invalid samples: 1.');
    const rejected = await pair(el => { el.binEdges = [5, 1]; });
    expect(observable(rejected.core).error).to.be.a('string').and.not.equal('');
  });

  it('resolves logical, physical and automatic legend positions like the full histogram, including RTL', async () => {
    for (const [position, dir, width] of [
      ['start', undefined, '640px'], ['left', 'rtl', '640px'], ['right', undefined, '640px'],
      ['auto', undefined, '640px'], ['auto', 'rtl', '320px'], ['top', undefined, '640px'],
    ] as const) {
      const { full, core } = await pair(el => { el.values = [1, 2, 3]; }, { attributes: { 'legend-position': position }, dir, width });
      await waitUntil(() => lite(full)!.legendPosition === lite(core)!.legendPosition,
        `legend ${position} ${dir ?? 'ltr'} ${width}: ${lite(full)!.legendPosition} vs ${lite(core)!.legendPosition}`);
    }
    const narrow = await pair(el => { el.values = [1, 2]; }, { attributes: { 'legend-position': 'auto' }, width: '320px' });
    await waitUntil(() => lite(narrow.core)!.legendPosition === 'bottom');
  });

  it('localizes the default series label, honors a strings override and falls back to English', async () => {
    const { full, core } = await pair(el => { el.values = [1, 2, 3]; });
    expect(lite(core)!.datasets[0]!.label).to.equal('Frequency');
    for (const el of [full, core]) el.strings = { histogramFrequency: 'Häufigkeit' };
    await full.updateComplete;
    await core.updateComplete;
    expect(lite(core)!.datasets[0]!.label).to.equal('Häufigkeit');
    expect(observable(core)).to.deep.equal(observable(full));
  });

  it('appends samples into the same rolling window', async () => {
    const { full, core } = await pair(el => { el.bins = 3; el.values = [1, 2, 3]; });
    for (const el of [full, core]) el.appendSamples([4, null, 5, Number.NaN, 6], 4);
    await waitUntil(() => full.values.length === 4 && core.values.length === 4);
    expect([...core.values]).to.deep.equal([...full.values]);
    await full.updateComplete;
    await core.updateComplete;
    expect(observable(core)).to.deep.equal(observable(full));
    core.distribution = distribution();
    core.appendSamples([9]);
    await core.updateComplete;
    expect(core.values.length).to.equal(4);
  });

  it('preserves an explicit empty host aria-label opt-out identically to lr-histogram while falling back on whitespace', async () => {
    const { full, core } = await pair(el => { el.values = [1, 2, 3]; }, {
      attributes: { 'aria-label': '', label: 'Latency' },
    });
    for (const el of [full, core]) {
      const plot = lite(el)!;
      expect(plot.getAttribute('aria-label')).to.equal('');
      expect(plot.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('');
    }
    for (const el of [full, core]) el.setAttribute('aria-label', '   ');
    await full.updateComplete;
    await core.updateComplete;
    await lite(full)!.updateComplete;
    await lite(core)!.updateComplete;
    for (const el of [full, core]) {
      const plot = lite(el)!;
      expect(plot.hasAttribute('aria-label')).to.equal(false);
      expect(plot.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('Latency');
    }
    for (const el of [full, core]) el.setAttribute('aria-label', 'Custom latency');
    await full.updateComplete;
    await core.updateComplete;
    await lite(full)!.updateComplete;
    await lite(core)!.updateComplete;
    for (const el of [full, core]) {
      const plot = lite(el)!;
      expect(plot.getAttribute('aria-label')).to.equal('Custom latency');
      expect(plot.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('Custom latency');
    }
  });
});

describe('lr-histogram-core', () => {
  it('activates the exact bin interval by keyboard and passes axe when populated', async () => {
    const el = await fixture<LyraHistogramCore>(html`<lr-histogram-core bins="2" label="Response times"
      .values=${[0, 5, 10]}></lr-histogram-core>`);
    await waitUntil(() => lite(el)!.shadowRoot!.querySelectorAll('[part="bar"]').length === 2);
    await expect(el).to.be.accessible();
    const bars = lite(el)!.shadowRoot!.querySelectorAll<SVGGraphicsElement>('[part="bar"]');
    const activation = oneEvent(el, 'lr-datum-activate');
    await focusByKeyboard(bars[1]! as unknown as HTMLElement);
    await sendKeys({ press: 'Enter' });
    const detail = (await activation).detail;
    expect(detail.binRange).to.deep.equal([5, 10]);
    expect(detail.upperInclusive).to.equal(true);
  });

  it('paints bars from --lr-histogram-fill-color-N ahead of legacy --fill-color-N fallbacks', async () => {
    const canonical = await fixture<LyraHistogramCore>(html`<lr-histogram-core
      bins="2"
      style="--lr-histogram-fill-color-1: rgb(12, 34, 56); --fill-color-1: rgb(0, 128, 0)"
      .values=${[0, 5, 10]}
    ></lr-histogram-core>`);
    await waitUntil(() => lite(canonical)!.shadowRoot!.querySelector('[part="bar"]'));
    expect(getComputedStyle(lite(canonical)!.shadowRoot!.querySelector('[part="bar"]')!).fill).to.equal('rgb(12, 34, 56)');

    const legacy = await fixture<LyraHistogramCore>(html`<lr-histogram-core
      bins="2"
      style="--fill-color-1: rgb(0, 128, 0)"
      .values=${[0, 5, 10]}
    ></lr-histogram-core>`);
    await waitUntil(() => lite(legacy)!.shadowRoot!.querySelector('[part="bar"]'));
    expect(getComputedStyle(lite(legacy)!.shadowRoot!.querySelector('[part="bar"]')!).fill).to.equal('rgb(0, 128, 0)');
  });

  it('lets a listener veto a legend toggle and commits an accepted keyed choice', async () => {
    const el = await fixture<LyraHistogramCore>(html`<lr-histogram-core bins="2"
      .samples=${[{ value: 0, category: 'A' }, { value: 9, category: 'B' }]}
      .datasetKeys=${['a', 'b']}></lr-histogram-core>`);
    await waitUntil(() => lite(el)!.shadowRoot!.querySelector('[part~="legend-item"]'));
    const item = () => lite(el)!.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!;
    const veto = (event: Event) => event.preventDefault();
    el.addEventListener('lr-legend-visibility-change-request', veto, { once: true });
    item().click();
    await el.updateComplete;
    expect(el.hiddenDatasetKeys).to.equal(undefined);
    const changed = oneEvent(el, 'lr-legend-visibility-change');
    item().click();
    expect((await changed).detail.hiddenDatasetKeys).to.deep.equal(['a']);
    await el.updateComplete;
    expect([...lite(el)!.hiddenDatasets!]).to.deep.equal([0]);
  });

  it('keeps hidden category names across reordered samples with a category color map', async () => {
    const el = await fixture<LyraHistogramCore>(html`<lr-histogram-core bins="2"
      .categoryColors=${[['A', 'red'], ['B', 'blue']]}
      .samples=${[{ value: 0, category: 'A' }, { value: 9, category: 'B' }]}></lr-histogram-core>`);
    await waitUntil(() => lite(el)!.shadowRoot!.querySelector('[part~="legend-item"]'));
    lite(el)!.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!.click();
    await el.updateComplete;
    expect(el.hiddenDatasets).to.deep.equal([0]);
    el.samples = [{ value: 9, category: 'B' }, { value: 0, category: 'A' }];
    await el.updateComplete;
    expect(el.hiddenDatasets).to.deep.equal([1]);
  });

  it('ignores writes to the derived labels and datasets', async () => {
    const el = await fixture<LyraHistogramCore>(html`<lr-histogram-core bins="2" .values=${[1, 2]}></lr-histogram-core>`);
    const labels = el.labels;
    (el as { labels: readonly string[] }).labels = ['x'];
    (el as { datasets: readonly unknown[] }).datasets = [];
    expect(el.labels).to.equal(labels);
    expect(el.datasets.length).to.equal(1);
  });
});

it('places the legend on top for an unknown position and below the plot for a coordinate object', async () => {
  const core = await fixture<LyraHistogramCore>(html`<lr-histogram-core .values=${[1, 2, 3]}></lr-histogram-core>`);
  for (const [position, expected] of [['sideways', 'top'], [['left'], 'top'], [null, 'top'], [{ x: Number.NaN }, 'top'], [new Date(), 'top'], [{ x: 10, y: 20 }, 'bottom'], ['left', 'start']] as const) {
    core.legendPosition = position as unknown as LyraHistogramCore['legendPosition'];
    await core.updateComplete;
    await waitUntil(() => lite(core)?.legendPosition === expected, `legend ${JSON.stringify(position)} -> ${expected}`);
  }
});

it('keeps plot flow height, syncs host height, keeps default bins on blank attribute, cancels appends on adoption and announces unavailable inputs', async () => {
  const el = await fixture<LyraHistogramCore>(html`<lr-histogram-core
    height="120px" bins="" with-data-table
    .distribution=${distribution()}
    .strings=${{ chartPreparedUnavailable: 'Core histogram unavailable.' }}
  ></lr-histogram-core>`);
  await el.updateComplete;
  await lite(el)?.updateComplete;
  expect(el.bins).to.equal(10);
  expect(parseFloat(getComputedStyle(el).minBlockSize)).to.be.closeTo(120, 1);

  const plot = lite(el)!;
  const limit = el.shadowRoot!.querySelector<HTMLElement>('[part="limit"]')!;
  const plotRect = plot.getBoundingClientRect();
  const limitRect = limit.getBoundingClientRect();
  expect(limitRect.top).to.be.at.least(plotRect.bottom - 1);

  el.setAttribute('bins', '4');
  await el.updateComplete;
  expect(el.bins).to.equal(4);
  el.removeAttribute('bins');
  await el.updateComplete;
  expect(el.bins).to.equal(10);

  const before = sinkTexts('assertive').filter(text => text === 'Core histogram unavailable.').length;
  el.distribution = distribution({ binCounts: [99, 3, 2] });
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim()).to.equal('Core histogram unavailable.');
  expect(sinkTexts('assertive').filter(text => text === 'Core histogram unavailable.').length).to.equal(before + 1);

  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    const streaming = document.createElement('lr-histogram-core') as LyraHistogramCore;
    document.body.append(streaming);
    streaming.appendSamples([...Array.from({ length: 12_000 }, () => null), 42]);
    doc.body.append(streaming);
    await new Promise(resolve => setTimeout(resolve, 25));
    expect(streaming.values).to.deep.equal([]);
    streaming.remove();
  } finally {
    frame.remove();
  }
});

it('keeps an explicitly empty series label empty and localizes an omitted one', async () => {
  const strings = { histogramFrequency: 'Häufigkeit' };
  const omitted = await pair((el) => { el.values = [1, 2, 3]; el.strings = strings; });
  for (const el of [omitted.full, omitted.core]) expect(lite(el)!.datasets[0]!.label).to.equal('Häufigkeit');
  const empty = await pair((el) => { el.values = [1, 2, 3]; el.strings = strings; el.seriesLabel = ''; });
  for (const el of [empty.full, empty.core]) {
    expect(lite(el)!.datasets[0]!.label).to.equal('');
    await expect(el).to.be.accessible();
  }
});

it('hands a custom catalog locale to the plot unchanged', async () => {
  const { registerLyraLocale } = await import('../../../internal/localization-runtime.js');
  registerLyraLocale('x-histogram-plot', { ...LYRA_DEFAULT_STRINGS });
  const { full, core } = await pair((el) => { el.values = [1, 2, 3]; el.locale = 'x-histogram-plot'; });
  for (const el of [full, core]) expect(lite(el)!.locale).to.equal('x-histogram-plot');
});

it('handles a throwing-proxy values assignment safely and supports binClosure and withTailBins on lr-histogram-core', async () => {
  const el = await fixture<LyraHistogramCore>(html`<lr-histogram-core locale="en" .values=${[1, 2, 3]}></lr-histogram-core>`);
  const throwingProxy = new Proxy({}, {
    get() { throw new Error('hostile-getter'); },
    ownKeys() { throw new Error('hostile-own-keys'); },
    getOwnPropertyDescriptor() { throw new Error('hostile-descriptor'); },
    has() { throw new Error('hostile-has'); },
  });
  el.values = throwingProxy as unknown as readonly number[];
  await el.updateComplete;
  expect(el.datasets[0]!.data).to.deep.equal([]);

  el.binEdges = [-Infinity, 0, 10, Infinity];
  el.binClosure = 'right';
  el.values = [-2, 0, 10, 15];
  await el.updateComplete;
  expect(el.datasets[0]!.data).to.deep.equal([2, 1, 1]);
  expect(el.labels[0]).to.equal('≤ 0');
  expect(el.labels[2]).to.equal('> 10');

  el.binEdges = [0, 10];
  el.withTailBins = true;
  el.values = [-5, 5, 15];
  await el.updateComplete;
  expect(el.datasets[0]!.data).to.deep.equal([1, 1, 1]);
  expect([el.labels[0], el.labels[2]]).to.deep.equal(['< 0', '> 10']);

  // Zero-count tails stay present when withTailBins is enabled on finite edges.
  el.values = [5];
  await el.updateComplete;
  expect(el.datasets[0]!.data).to.deep.equal([0, 1, 0]);

  // Prepared distribution supports -Infinity/+Infinity outer edges and passes count as 5th formatter arg.
  el.binEdges = null;
  el.withTailBins = false;
  el.binLabelFormatter = (lower, upper, _upperInclusive, index, count) => `${index}:${lower}..${upper} (${count})`;
  el.distribution = {
    revision: 1,
    counts: { sourceCount: 4, validCount: 4, invalidCount: 0 },
    domain: { min: -2, max: 25 },
    edges: [-Infinity, 0, 10, Infinity],
    binCounts: [1, 2, 1],
    belowCount: 0,
    aboveCount: 0,
  };
  await el.updateComplete;
  expect([...el.labels]).to.deep.equal([
    '0:-Infinity..0 (1)',
    '1:0..10 (2)',
    '2:10..Infinity (1)',
  ]);
  expect(el.datasets[0]!.data).to.deep.equal([1, 2, 1]);

  el.withDataTable = true;
  el.dataTableToggle = true;
  await el.updateComplete;
  expect(el.hasAttribute('with-data-table')).to.equal(true);
  expect(el.hasAttribute('data-table-toggle')).to.equal(true);
  el.withDataTable = false;
  el.dataTableToggle = false;
  await el.updateComplete;
  expect(el.hasAttribute('with-data-table')).to.equal(false);
  expect(el.hasAttribute('data-table-toggle')).to.equal(false);
});

it('says when zones or category colors exceed the input limit', async () => {
  const both = await fixture<HTMLDivElement>(html`<div>
    <lr-histogram renderer="builtin" .values=${[1, 2]}></lr-histogram>
    <lr-histogram-core .values=${[1, 2]}></lr-histogram-core></div>`);
  for (const el of both.children as HTMLCollectionOf<AnyHistogram>) {
    const notice = async () => {
      await el.updateComplete;
      return el.shadowRoot!.querySelector('[part="limit"]')?.textContent;
    };
    expect(await notice()).to.equal(undefined);
    expectDevWarning(collectionTruncationWarningKey(el.localName, 'zones'));
    el.zones = Array.from({ length: 10_001 }, () => ({ from: 0, color: 'red' }));
    expect(await notice()).to.contain('Some chart data was omitted');
    el.zones = [];
    expect(await notice()).to.equal(undefined);
    expectDevWarning(collectionTruncationWarningKey(el.localName, 'categoryColors'));
    el.categoryColors = Array.from({ length: 10_001 }, () => ['A', 'red'] as const);
    expect(await notice(), 'only stacked samples use them').to.equal(undefined);
    el.samples = [{ value: 1, category: 'A' }];
    expect(await notice()).to.contain('Some chart data was omitted');
    el.distribution = distribution();
    expect(await notice()).to.contain('invalid samples: 1').and.not.to.contain('omitted');
    // The zone beyond the limit would have colored the last bin.
    el.zones = [...Array.from({ length: 10_000 }, (_, index) => ({ from: index - 10_000, color: 'red' })), { from: 60, color: 'blue' }];
    expect(await notice()).to.contain('invalid samples: 1').and.to.contain('Some chart data was omitted');
  }
});
