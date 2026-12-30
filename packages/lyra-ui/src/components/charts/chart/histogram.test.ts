import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import type { CSSResult, CSSResultOrNative } from 'lit';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-histogram.js';
// Registers the real shipped `de` catalog's `shared` and `charts` slices (a side effect, like every
// translation module) so the "invalidates localized bucket labels" test below can switch to `de-DE`
// without tripping the dev-mode locale-fallback warning that strict-console platform lanes treat as
// fatal -- the chart base reads `chart` from the shared slice and `histogramFrequency` from charts.
import '../../../translations/de/shared.js';
import '../../../translations/de/charts.js';
import { binnedBuckets, type LyraHistogram } from '../../lr-histogram.js';

expectLocaleFallback('de-DE', ['chartLegend']);

it('bins its values and renders a bar-chart Chart.js instance', async () => {
  const el = (await fixture(html`<lr-histogram bins="5"></lr-histogram>`)) as LyraHistogram;
  el.values = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null, 'chart never initialized', { timeout: 2000 });
  expect((el as any).chart.config.type).to.equal('bar');
  expect((el as any).chart.data.labels.length).to.equal(5);
});

it('ignores writes to the fixed bar type', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram></lr-histogram>`);
  expect(Reflect.set(el, 'type', 'line')).to.equal(true);
  expect(el.type).to.equal('bar');
});

it('ignores a non-bar type from declarative markup', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram type="line"></lr-histogram>`);
  expect(el.type).to.equal('bar');
  el.setAttribute('type', 'pie');
  await el.updateComplete;
  expect(el.type).to.equal('bar');
  el.removeAttribute('type');
  await el.updateComplete;
  expect(el.type).to.equal('bar');
});

it('normalizes unsafe HTML `bins` values before they reach the binning pass', () => {
  const el = document.createElement('lr-histogram') as LyraHistogram;

  el.setAttribute('bins', String(Number.MAX_SAFE_INTEGER));
  expect(el.bins).to.equal(1_000);

  el.setAttribute('bins', '3.9');
  expect(el.bins).to.equal(3);

  el.setAttribute('bins', 'Infinity');
  expect(el.bins).to.equal(0);

  el.values = [0, 1];
  el.bins = Number.MAX_SAFE_INTEGER;
  expect(binnedBuckets(el)).to.have.length(1_000);
});

it('memoizes the binning pass, reusing the same bucket array while `values`/`bins` are unchanged', async () => {
  const el = (await fixture(html`<lr-histogram bins="5"></lr-histogram>`)) as LyraHistogram;
  el.values = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const first = binnedBuckets(el);
  const second = binnedBuckets(el);
  expect(second).to.equal(first);

  el.values = [...el.values, 11];
  const third = binnedBuckets(el);
  expect(third).to.not.equal(first);

  el.bins = 3;
  const fourth = binnedBuckets(el);
  expect(fourth).to.not.equal(third);
});

it('is accessible', async () => {
  const el = (await fixture(html`<lr-histogram aria-label="Response-time distribution"></lr-histogram>`)) as LyraHistogram;
  el.values = [1, 2, 3];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  expect(el.shadowRoot!.querySelector('canvas')!.getAttribute('aria-label')).to.equal('Response-time distribution');
  expect(el.shadowRoot!.querySelectorAll('[role]')).to.have.length(2);
  expect(el.shadowRoot!.querySelectorAll('[part="legend"][role="group"]')).to.have.length(1);
  await expect(el).to.be.accessible();
});

it('redraws its derived labels and counts when values change after initialization', async () => {
  const el = (await fixture(html`<lr-histogram bins="2"></lr-histogram>`)) as LyraHistogram;
  el.values = [0, 1, 2, 3];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  el.values = [0, 0, 0, 10];
  await el.updateComplete;

  expect((el as any).chart.data.datasets[0].data).to.deep.equal([3, 1]);
});

it('visually hides the fallback data table via the sr-only sheet when with-data-table is off', async () => {
  const el = (await fixture(html`<lr-histogram></lr-histogram>`)) as LyraHistogram;
  el.values = [1, 2, 3];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  const table = el.shadowRoot!.querySelector('[part="data-table"] table') as HTMLTableElement;
  expect(table.classList.contains('sr-only')).to.be.true;
  // Proves the `.sr-only` class is actually backed by the shared a11y stylesheet (not just present
  // as a dead class name) -- without `srOnly` in `static styles`, this rule never applies and the
  // table would render fully visible despite carrying the class. `width`/`height` are intentionally
  // not asserted here: a `<table>` in the default auto layout algorithm treats a CSS `width` as a
  // minimum suggestion and grows to fit its content regardless, so those two sr-only properties
  // don't reliably reflect on a table element even when the rule is correctly applied.
  const computed = getComputedStyle(table);
  expect(computed.position).to.equal('absolute');
  expect(computed.overflow).to.equal('hidden');
  expect(computed.margin).to.equal('0px');
  expect(computed.insetBlockStart).to.equal('0px');
  expect(computed.insetInlineStart).to.equal('0px');

  el.withDataTable = true;
  await el.updateComplete;
  expect(table.classList.contains('sr-only')).to.be.false;
});

it('honors authored chart dimensions and styles its accessible legend', async () => {
  const el = (await fixture(html`
    <lr-histogram style="width: 22rem" height="16rem" .values=${[1, 2, 3]}></lr-histogram>
  `)) as LyraHistogram;
  await waitUntil(() => (el as any).chart != null);

  const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  const plot = el.shadowRoot!.querySelector<HTMLElement>('[part="plot"]')!;
  const legend = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]')!;
  expect(getComputedStyle(el).display).to.equal('block');
  expect(el.getBoundingClientRect().width).to.be.closeTo(22 * rootFontSize, 1);
  expect(plot.getBoundingClientRect().height).to.be.closeTo(16 * rootFontSize, 1);
  // The inline-flex button is blockified as a child of the flex legend container.
  expect(getComputedStyle(legend.parentElement!).display).to.equal('flex');
  expect(getComputedStyle(legend).display).to.equal('flex');
  expect(getComputedStyle(legend).alignItems).to.equal('center');
  expect(legend.getBoundingClientRect().width).to.be.at.least(24);
  expect(legend.getBoundingClientRect().height).to.be.at.least(24);
  expect(getComputedStyle(legend).minInlineSize).to.not.equal('0px');
  expect(getComputedStyle(legend).minBlockSize).to.not.equal('0px');
});

it('can shrink to a 320px allocation with a long series label', async () => {
  const wrapper = await fixture(html`
    <div style="display: flex; inline-size: 320px;">
      <lr-histogram series-label="A deliberately long translated frequency distribution label"></lr-histogram>
    </div>
  `);
  const el = wrapper.querySelector('lr-histogram') as LyraHistogram;
  el.values = [1, 2, 3, 4, 5];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  expect(getComputedStyle(el).minInlineSize).to.equal('0px');
  expect(el.getBoundingClientRect().width).to.be.at.most(320);
  const legend = el.shadowRoot!.querySelector<HTMLElement>('[part="legend"]')!;
  expect(legend.scrollWidth).to.be.at.most(320);
  expect(el.shadowRoot!.querySelector<HTMLElement>('[part="plot"]')!.getBoundingClientRect().width).to.be.at.most(320);
});

it('invalidates localized bucket labels when the effective locale changes', async () => {
  const el = (await fixture(html`
    <lr-histogram locale="en-US" .values=${[1000, 2000]} bins="2"></lr-histogram>
  `)) as LyraHistogram;
  const english = binnedBuckets(el)[0]!.label;
  el.locale = 'de-DE';
  await el.updateComplete;
  const german = binnedBuckets(el)[0]!.label;
  expect(german).to.not.equal(english);
  expect(german).to.contain('1.000');
});

it('allows a strings override to reach the histogram dataset label', async () => {
  const el = (await fixture(html`
    <lr-histogram .values=${[1, 2]} .strings=${{ histogramFrequency: 'Häufigkeit' }}></lr-histogram>
  `)) as LyraHistogram;
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  expect(el.datasets[0]?.label).to.equal('Häufigkeit');
  expect(
    [...el.shadowRoot!.querySelectorAll('[part="data-table"] thead th')].map((cell) =>
      cell.textContent?.trim(),
    ),
  ).to.include('Häufigkeit');
});

it('appends streamed samples through the purpose-specific appendSamples contract and caps values', () => {
  const el = document.createElement('lr-histogram') as LyraHistogram;
  el.values = [1, 2];

  el.appendSamples([3, null, 4], 4);

  expect(el.values).to.deep.equal([1, 2, 3, 4]);
});

it('keeps the inherited appendData contract as an alias for streamed samples', () => {
  const el = document.createElement('lr-histogram') as LyraHistogram;
  el.values = [1, 2];

  el.appendData('ignored category', [3, null, Number.POSITIVE_INFINITY, 4], 3);

  expect(el.values).to.deep.equal([2, 3, 4]);
});

it('keeps raw config options but strips type/data keys that contradict derived histogram data', () => {
  const el = document.createElement('lr-histogram') as LyraHistogram;
  el.values = [1, 2, 3];
  el.config = {
    type: 'line',
    data: { labels: ['not-a-bin'], datasets: [{ label: 'raw', data: [99] }] },
    options: { responsive: false },
  };
  const config = (el as unknown as { buildConfig(): any }).buildConfig();
  expect(config.type).to.equal('bar');
  expect(config.data.labels).to.not.deep.equal(['not-a-bin']);
  expect(config.options.responsive).to.equal(false);
});

it('does not recreate Chart.js after a values update is disconnected in the same tick', async () => {
  const el = (await fixture(html`<lr-histogram .values=${[1, 2, 3]}></lr-histogram>`)) as LyraHistogram;
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  el.values = [4, 5, 6];
  el.remove();
  await el.updateComplete;

  // Boolean projection, not `.to.equal(undefined)` on the live instance: chai's `assertEqual`
  // passes the live target explicitly as the failure's `actual`, and a live Chart.js instance
  // owns a real canvas/context that throws `DataCloneError` on structuredClone(), hanging the
  // file until the watchdog fires instead of failing cleanly.
  expect((el as any).chart == null).to.be.true;
});

it('paints visible pixels for an all-identical-value degenerate distribution', async () => {
  const el = (await fixture(html`<lr-histogram without-animation bins="5"
    style="inline-size:320px;block-size:200px"></lr-histogram>`)) as LyraHistogram;
  el.values = [7, 7, 7, 7, 7, 7];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null, 'chart never initialized', { timeout: 2000 });
  const canvas = el.shadowRoot!.querySelector('canvas')!;
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
  expect(
    pixels.some((value, index) => index % 4 === 3 && value > 0),
    'a single-bucket degenerate distribution still paints a visible bar instead of nothing',
  ).to.equal(true);
});

it('keeps histogram value redraws visibility-gated', async () => {
  const el = (await fixture(html`<lr-histogram .values=${[1, 2, 3]}></lr-histogram>`)) as LyraHistogram;
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);
  const chart = (el as any).chart;
  const data = chart.data;

  (el as any).visible = false;
  el.values = [10, 20, 30];
  await el.updateComplete;

  expect(chart.data).to.equal(data);
});

it('embeds its isolated range tick labels left-to-right on an RTL canvas, where WebKit ignores the isolate', async () => {
  const el = (await fixture(html`<lr-histogram dir="rtl" bins="2"></lr-histogram>`)) as LyraHistogram;
  el.values = [0, 1, 2, 3, 4];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null, 'chart never initialized', { timeout: 2000 });
  const ticks = ((el as any).chart.scales.x.ticks as { label: string }[]).map((tick) => tick.label);
  expect(ticks.length).to.equal(2);
  for (const label of ticks) {
    // The plain range label has no strong character, so the RTL canvas embeds it left-to-right.
    expect(label.startsWith('\u202a') && label.endsWith('\u202c'), JSON.stringify(label)).to.equal(true);
  }
});

it('exports and reports plain bucket labels without invisible isolate controls', () => {
  const el = document.createElement('lr-histogram') as LyraHistogram;
  el.bins = 2;
  el.values = [0, 1, 2, 3, 4];
  expect(el.labels.length).to.equal(2);
  expect(el.labels.filter((label) => /[\u2066-\u2069]/u.test(label))).to.deep.equal([]);
  expect(/[\u2066-\u2069]/u.test(el.exportData('csv'))).to.equal(false);
});

it('does not statically bundle the sync-group chrome styles', () => {
  type StyleEntry = CSSResultOrNative | readonly StyleEntry[];
  const sheets: string[] = [];
  const collect = (entry: StyleEntry): void => {
    if (Array.isArray(entry)) entry.forEach(collect);
    else if ('cssText' in entry) sheets.push((entry as CSSResult).cssText);
  };
  collect((customElements.get('lr-histogram') as typeof LyraHistogram).styles ?? []);
  expect(sheets.some((cssText) => cssText.includes('sync-crosshair'))).to.be.false;
});

it('honors sync-group, tooltip suppression and the legacy value formatter on the builtin renderer', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" sync-group="distribution"
    without-tooltip with-data-table bins="2"
    .samples=${[{ value: 1, category: 'North' }, { value: 3, category: 'South' }]}
    .valueFormatter=${(value: number) => `${value} items`}></lr-histogram>`);
  const child = el.shadowRoot!.querySelector('lr-lite-chart')!;
  expect(child.syncGroup).to.equal('distribution');
  await waitUntil(() => !!child.shadowRoot!.querySelector('[part="bar"]'));
  expect(child.shadowRoot!.querySelector('[part="bar"] title') === null).to.equal(true);
  await waitUntil(() => child.shadowRoot!.querySelector('tbody')?.textContent?.includes('items'));

  el.syncGroup = '';
  el.withoutTooltip = false;
  await el.updateComplete;
  await child.updateComplete;
  await waitUntil(() => !!child.shadowRoot!.querySelector('[part="bar"] title'));
});

it('renders threshold and range annotations and honors axis and grid visibility in the builtin plot', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" axes="y" grid="none" bins="3"
    .values=${[1, 2, 3]} .annotations=${[
      { value: 4, label: 'Target' }, { axis: 'x', from: 0, to: 1, label: 'Lower bins' },
    ]}></lr-histogram>`);
  const root = el.shadowRoot!.querySelector('lr-lite-chart')!.shadowRoot!;
  // The annotation drawing code loads on demand, after the first bars.
  await waitUntil(() => !!root.querySelector('[part="annotation"]'));
  expect(root.querySelector('[part="annotation"][aria-label="Target"] line') !== null).to.equal(true);
  expect(root.querySelector('[part="annotation"][aria-label="Lower bins"] rect') !== null).to.equal(true);
  expect(root.querySelectorAll('[part="grid-line"]').length).to.equal(0);
  expect(root.querySelector('[part="axis-label"][data-axis="x"]') === null).to.equal(true);
  expect(root.querySelector('[part="axis-label"][data-axis="y"]') !== null).to.equal(true);

  el.annotations = [];
  el.axes = 'both';
  el.grid = 'x';
  await el.updateComplete;
  await el.shadowRoot!.querySelector('lr-lite-chart')!.updateComplete;
  expect(root.querySelector('[part="annotation"]') === null).to.equal(true);
  expect(root.querySelector('[part="grid-line"][data-axis="x"]') !== null).to.equal(true);
  expect(root.querySelector('[part="grid-line"][data-axis="y"]') === null).to.equal(true);
});

it('keeps default bins on blank or removed bins attribute and avoids builtin plot overflow over notices', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram
    renderer="builtin" height="120px" bins="" with-data-table
    .distribution=${{
      revision: 'r1', counts: { sourceCount: 6, validCount: 6, invalidCount: 0 },
      domain: { min: 0, max: 10 }, edges: [0, 5, 10], binCounts: [2, 4], belowCount: 0, aboveCount: 0,
    }}
  ></lr-histogram>`);
  const plot = el.shadowRoot!.querySelector('lr-lite-chart')!;
  await el.updateComplete;
  await plot.updateComplete;
  expect(el.bins).to.equal(10);
  el.setAttribute('bins', '3');
  await el.updateComplete;
  expect(el.bins).to.equal(3);
  el.removeAttribute('bins');
  await el.updateComplete;
  expect(el.bins).to.equal(10);

  const limit = el.shadowRoot!.querySelector<HTMLElement>('[part="limit"]')!;
  expect(limit.getBoundingClientRect().top).to.be.at.least(plot.getBoundingClientRect().bottom - 1);
});

it('honors --fill-color-1 for unzoned bars when zones are set in Chart.js mode', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram
    without-animation bins="2" style="width:400px; --fill-color-1: rgb(11, 22, 33)"
    .values=${[0, 10]} .zones=${[{ from: 5, color: 'rgb(99, 88, 77)' }]}
  ></lr-histogram>`);
  await waitUntil(() => el.chart !== undefined);
  await el.updateComplete;
  const bg = el.chart!.data.datasets[0]!.backgroundColor as string[];
  expect(bg[0]).to.equal('rgb(11, 22, 33)');
  expect(bg[1]).to.equal('rgb(99, 88, 77)');
});

it('rejects a builtin PNG snapshot before the histogram has ever connected', async () => {
  const el = document.createElement('lr-histogram');
  el.renderer = 'builtin';
  let outcome: unknown;
  void el.snapshotPng().then(() => { outcome = 'resolved'; }, (error: unknown) => { outcome = error; });
  await waitUntil(() => outcome !== undefined, 'the disconnected snapshot stayed pending', { timeout: 500 });
  expect(outcome).to.be.instanceOf(DOMException).with.property('name', 'InvalidStateError');
});

it('rejects a builtin PNG snapshot with invalid bin boundaries and recovers when corrected', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram
    renderer="builtin" height="180px" .values=${[1, 2, 3]} .binEdges=${[0, 0]}
  ></lr-histogram>`);
  expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
  const outcome = await el.snapshotPng().then(() => 'resolved', (error: unknown) => error);
  expect(outcome).to.be.instanceOf(DOMException).with.property('name', 'InvalidStateError');
  el.binEdges = [0, 2, 4];
  expect(await el.snapshotPng()).to.match(/^data:image\/png;base64,/);
});

it('cancels a builtin PNG snapshot when the histogram is detached and reinserted in the same task', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram
    renderer="builtin" height="180px" .values=${[1, 2, 3]}
  ></lr-histogram>`);
  const wrapper = el.parentElement!;
  const outcome = el.snapshotPng().then(() => 'resolved', (error: unknown) => error);
  el.remove();
  wrapper.append(el);
  expect(await outcome).to.be.instanceOf(DOMException).with.property('name', 'InvalidStateError');
  expect(await el.snapshotPng()).to.match(/^data:image\/png;base64,/);
});

it('preserves an explicit empty host aria-label opt-out on the builtin renderer while falling back on whitespace', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram
    renderer="builtin"
    aria-label=""
    label="Response times"
    .values=${[1, 2, 3]}
  ></lr-histogram>`);
  const plot = el.shadowRoot!.querySelector('lr-lite-chart')!;
  await el.updateComplete;
  await plot.updateComplete;
  expect(plot.getAttribute('aria-label')).to.equal('');
  expect(plot.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('');

  el.setAttribute('aria-label', '   ');
  await el.updateComplete;
  await plot.updateComplete;
  expect(plot.hasAttribute('aria-label')).to.equal(false);
  expect(plot.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('Response times');

  el.setAttribute('aria-label', 'Custom latency');
  await el.updateComplete;
  await plot.updateComplete;
  expect(plot.getAttribute('aria-label')).to.equal('Custom latency');
  expect(plot.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('Custom latency');

  el.removeAttribute('aria-label');
  el.label = null;
  await el.updateComplete;
  await plot.updateComplete;
  expect(plot.hasAttribute('aria-label')).to.equal(false);
  expect(plot.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('Frequency');
});

for (const [name, change, bars] of [
  ['the same bins with other counts', { values: [0, 1, 1, 1, 9, 9, 9, 9, 10] }, 5],
  ['fewer bins than the hovered one', { bins: 2 }, 2],
  ['no values at all', { values: [] }, 0],
] as const) {
  it(`shows current values under a resting pointer when annotations change together with the data: ${name}`, async () => {
    const el = await fixture<LyraHistogram>(html`<lr-histogram without-animation bins="5" style="display: block; inline-size: 500px; block-size: 260px"
      .values=${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} .annotations=${[{ value: 1 }]}></lr-histogram>`);
    // The first annotated canvas loads the plugin on demand. Drawing also waits for visibility.
    await (el as unknown as { rendererReady?: Promise<void> }).rendererReady;
    expect(el.annotationFeatureState).to.equal('available');
    await waitUntil(() => el.chart !== undefined, 'the annotated chart is drawn');
    await twoFrames();
    // What the tooltip shows, beside what the data say now.
    const shown = (): { shown: unknown; current: unknown }[] => {
      const chart = el.chart as any;
      if (!chart?.tooltip?.opacity) return [];
      return chart.tooltip.dataPoints.map((point: any) => ({
        shown: [point.dataIndex, point.label, point.raw], current: [point.dataIndex, chart.data.labels[point.dataIndex], chart.data.datasets[0].data[point.dataIndex]],
      }));
    };
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    const last = (box: DOMRect, shift = 0): [number, number] => [Math.round(box.left + box.width * 0.9) + shift, Math.round(box.top + box.height / 2)];
    try {
      await hoverUntilMatched(canvas, 'the last bin is hovered', box => last(box));
      await waitUntil(() => shown().length > 0, 'the tooltip shows');
      expect((shown()[0]!.shown as unknown[])[0]).to.equal(4);
      Object.assign(el, change, { annotations: [{ value: 2 }] });
      await el.updateComplete;
      await twoFrames();
      const resting = shown();
      for (const point of resting) expect(point.shown).to.deep.equal(point.current);
      expect(resting.length > 0).to.equal(bars > 0);
      for (const point of resting) expect((point.shown as number[])[0]).to.equal(bars - 1);
      if (bars === 0) return;
      await sendMouse({ type: 'move', position: last(canvas.getBoundingClientRect(), 1) });
      await twoFrames();
      expect(resting, 'a move of the pointer changes nothing').to.deep.equal(shown());
    } finally {
      await resetMouse();
    }
  });
}
