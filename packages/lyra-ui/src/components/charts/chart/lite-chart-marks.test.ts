import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { fixture, expect, html, aTimeout } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { LyraLiteChart } from '../../lr-lite-chart.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { mount, categoryAxisLabels, valueAxisLabels, BAR_LABELS, BAR_DATASETS } from '../../../../test/lite-chart-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', ['chartData', 'liteChartBarLabel']);

expectLocaleFallback('ar-EG', [
  'chartCategory',
  'chartData',
  'liteChartBarLabel',
]);

// --- scale (linear vs sqrt) ------------------------------------------------------

it('scale="sqrt" produces a measurably different bar height than scale="linear" for the same non-trivial value (type="bar" only)', async () => {
  const labels = ['tiny', 'small', 'big'];
  const datasets = [{ label: 's', data: [1, 25, 100] }];

  const linearEl = (await fixture(
    html`<lr-lite-chart type="bar" scale="linear" .labels=${labels} .datasets=${datasets}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (linearEl as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (linearEl as unknown as { plotHeight: number }).plotHeight = 150;
  await linearEl.updateComplete;
  const linearBars = [...linearEl.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];

  const sqrtEl = (await fixture(
    html`<lr-lite-chart type="bar" scale="sqrt" .labels=${labels} .datasets=${datasets}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (sqrtEl as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (sqrtEl as unknown as { plotHeight: number }).plotHeight = 150;
  await sqrtEl.updateComplete;
  const sqrtBars = [...sqrtEl.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];

  // "small" (value 25 out of a domain maxing out at 100) is the "same
  // non-trivial value" compared across scales. Math.sqrt(25/100) = 0.5 vs.
  // the linear fraction 25/100 = 0.25 -- sqrt boosts it well above its linear
  // height (compressing the *range* between it and the dominant 100 value,
  // which is unchanged since sqrt(100/100) === 100/100 === 1 at the max).
  const linearHeight = Number(linearBars[1]!.getAttribute('height'));
  const sqrtHeight = Number(sqrtBars[1]!.getAttribute('height'));
  expect(sqrtHeight).to.not.be.closeTo(linearHeight, 0.5);
  expect(sqrtHeight).to.be.greaterThan(linearHeight);

  // The dominant/max value's bar is unaffected either way (both scales
  // saturate to the full plot height at the domain max).
  const linearMaxHeight = Number(linearBars[2]!.getAttribute('height'));
  const sqrtMaxHeight = Number(sqrtBars[2]!.getAttribute('height'));
  expect(sqrtMaxHeight).to.be.closeTo(linearMaxHeight, 0.5);
});

it('scale="sqrt" paints a non-stacked negative bar below the shared zero baseline', async () => {
  const el = (await fixture(
    html`<lr-lite-chart
      type="bar"
      scale="sqrt"
      .labels=${['negative', 'positive']}
      .datasets=${[{ label: 'values', data: [-25, 100] }]}
    ></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;

  const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  const negativeY = Number(bars[0]!.getAttribute('y'));
  const negativeHeight = Number(bars[0]!.getAttribute('height'));
  const positiveBottom =
    Number(bars[1]!.getAttribute('y')) +
    Number(bars[1]!.getAttribute('height'));
  expect(negativeHeight).to.be.greaterThan(0);
  expect(negativeY).to.be.closeTo(positiveBottom, 0.5);
});

it('scale has no effect on type="line" (regression)', async () => {
  const labels = ['tiny', 'small', 'big'];
  const datasets = [{ label: 's', data: [1, 25, 100] }];

  const linearEl = (await fixture(
    html`<lr-lite-chart type="line" scale="linear" .labels=${labels} .datasets=${datasets}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (linearEl as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (linearEl as unknown as { plotHeight: number }).plotHeight = 150;
  await linearEl.updateComplete;
  const linearPoints = [...linearEl.shadowRoot!.querySelectorAll('[part="point"]')] as SVGCircleElement[];

  const sqrtEl = (await fixture(
    html`<lr-lite-chart type="line" scale="sqrt" .labels=${labels} .datasets=${datasets}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (sqrtEl as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (sqrtEl as unknown as { plotHeight: number }).plotHeight = 150;
  await sqrtEl.updateComplete;
  const sqrtPoints = [...sqrtEl.shadowRoot!.querySelectorAll('[part="point"]')] as SVGCircleElement[];

  linearPoints.forEach((p, i) => {
    expect(Number(sqrtPoints[i]!.getAttribute('cy'))).to.be.closeTo(Number(p.getAttribute('cy')), 0.01);
  });
});

// --- withoutValueAxis ---------------------------------------------------------------------

it('withoutValueAxis suppresses gridlines and y-axis tick labels but leaves x-axis category labels alone', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    without-value-axis
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  expect(el.shadowRoot!.querySelectorAll('[part="grid-line"]').length).to.equal(0);
  expect(valueAxisLabels(el).length).to.equal(0);
  expect(categoryAxisLabels(el).length).to.equal(
    BAR_LABELS.length,
  );
});

it('renders gridlines and y-axis tick labels by default (withoutValueAxis unset, regression)', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  expect(el.shadowRoot!.querySelectorAll('[part="grid-line"]').length).to.be.greaterThan(0);
  expect(valueAxisLabels(el).length).to.be.greaterThan(0);
});

it('renders a visually hidden description paragraph wired to the svg via aria-describedby, when set', async () => {
  const el = (await fixture(html`
    <lr-lite-chart
      description="Quarterly revenue by product line."
      .labels=${['a']}
      .datasets=${[{ label: 'A', data: [1] }]}
    ></lr-lite-chart>
  `)) as LyraLiteChart;
  await el.updateComplete;
  const description = el.shadowRoot!.querySelector('[part="description"]') as HTMLElement | null;
  expect(description !== null).to.be.true;
  expect(description!.textContent).to.equal('Quarterly revenue by product line.');
  expect(description!.classList.contains('sr-only')).to.be.true;
  const svg = el.shadowRoot!.querySelector('svg')!;
  expect(svg.getAttribute('aria-describedby')).to.equal(description!.id);
});

it('omits the description paragraph and aria-describedby when description is unset', async () => {
  const el = (await fixture(html`
    <lr-lite-chart .labels=${['a']} .datasets=${[{ label: 'A', data: [1] }]}></lr-lite-chart>
  `)) as LyraLiteChart;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="description"]') == null).to.be.true;
  expect(el.shadowRoot!.querySelector('svg')!.hasAttribute('aria-describedby')).to.be.false;
});

it('positions y-axis labels and title at logical start in RTL', async () => {
  const el = await mount(html`
    <lr-lite-chart
      style="direction: rtl; inline-size: 320px;"
      y-label="Revenue"
      .labels=${['Q1', 'Q2']}
      .datasets=${[{ label: 'Revenue', data: [12, 20] }]}
    ></lr-lite-chart>
  `);

  const gridLine = el.shadowRoot!.querySelector('[part="grid-line"]')!;
  const tick = el.shadowRoot!.querySelector('[part="axis-label"]')!;
  const title = el.shadowRoot!.querySelector('[part="axis-title"]')!;
  expect(Number(tick.getAttribute('x'))).to.be.greaterThan(Number(gridLine.getAttribute('x2')));
  // `text-anchor="end"` in both directions -- SVG's start/end keywords already mirror with the
  // inherited `direction: rtl`, so a conditional here would double-mirror and paint the label back
  // across the gridlines instead of out into the gutter. Assert the actual rendered geometry (not
  // just the attribute) so a regression that flips this again is caught even if some future anchor
  // value happens to still read as a string.
  expect(tick.getAttribute('text-anchor')).to.equal('end');
  const tickBox = (tick as SVGTextElement).getBBox();
  expect(tickBox.x).to.be.greaterThanOrEqual(Number(gridLine.getAttribute('x2')));
  expect(Number(title.getAttribute('x'))).to.be.greaterThan(160);
  expect(title.getAttribute('transform')).to.contain('rotate(90');
});

it('can shrink to a 320px allocation with long chart content', async () => {
  const wrapper = await fixture(html`
    <div style="display: flex; inline-size: 320px;">
      <lr-lite-chart
        with-legend
        .labels=${['A category label that is intentionally very long', 'Another translated category label']}
        .datasets=${[{ label: 'A deliberately long translated revenue series label', data: [1, 2] }]}
      ></lr-lite-chart>
    </div>
  `);
  const el = wrapper.querySelector('lr-lite-chart') as LyraLiteChart;
  await el.updateComplete;

  expect(getComputedStyle(el).minInlineSize).to.equal('0px');
  expect(el.getBoundingClientRect().width).to.be.at.most(320);
});

// --- ResizeObserver entry without contentBoxSize (falls back to getBoundingClientRect) --------

it('falls back to getBoundingClientRect() for plotWidth/plotHeight when a ResizeObserver entry has no contentBoxSize', async () => {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class SpyResizeObserver extends OriginalRO {
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      callbacks.push(callback);
    }
  }
  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = SpyResizeObserver;
  try {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      .labels=${['a']}
      .datasets=${[{ label: 's', data: [1] }]}
    ></lr-lite-chart>`);
    const svgEl = el.shadowRoot!.querySelector('svg')!;
    const rectBefore = svgEl.getBoundingClientRect();
    const callback = callbacks[callbacks.length - 1];
    // No `contentBoxSize` on the entry at all -- forces the `box` lookup to be falsy so the
    // callback takes its getBoundingClientRect() fallback branch instead.
    callback!([{ target: svgEl } as unknown as ResizeObserverEntry], new OriginalRO(() => {}));
    await el.updateComplete;
    expect((el as unknown as { plotWidth: number }).plotWidth).to.be.closeTo(rectBefore.width, 1);
    expect((el as unknown as { plotHeight: number }).plotHeight).to.be.closeTo(rectBefore.height, 1);
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = OriginalRO;
  }
});

// --- interactiveMarks() label fallback for a hole in the labels array ---------------------------

it('falls back to an empty label in bar mark data when the labels array has a hole at that index', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${[undefined as unknown as string, 'b']}
    .datasets=${[{ label: 'S', data: [1, 2] }]}
  ></lr-lite-chart>`);
  const items = el.shadowRoot!.querySelectorAll('[part="data-list"] li');
  expect(items[0]!.textContent).to.equal('S, : 1 (1 of 2)');
});

it('falls back to an empty label in line mark data when the labels array has a hole at that index', async () => {
  const el = await mount(html`<lr-lite-chart
    type="line"
    .labels=${[undefined as unknown as string]}
    .datasets=${[{ label: 'S', data: [1, 2] }]}
  ></lr-lite-chart>`);
  const items = el.shadowRoot!.querySelectorAll('[part="data-list"] li');
  expect(items[0]!.textContent).to.equal('S, : 1 (1 of 2)');
});

// --- markAnnouncement() defensive guards --------------------------------------------------------

it('markAnnouncement returns an empty string for an out-of-range mark index (defensive guard)', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`);
  expect((el as unknown as { markAnnouncement: (i: number) => string }).markAnnouncement(99)).to.equal('');
});

it('markAnnouncement falls back to the localized generic series label when the mark references a dataset index that no longer exists', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`);
  const text = (
    el as unknown as {
      markAnnouncement: (i: number, marks: { datasetIndex: number; index: number; label: string; value: number }[]) => string;
    }
  ).markAnnouncement(0, [{ datasetIndex: 5, index: 0, label: 'a', value: 1 }]);
  expect(text).to.contain('Series');
});

// --- onMarkFocus()/focusMark() defensive guards -------------------------------------------------

it('onMarkFocus is a no-op for an out-of-range mark index (defensive guard)', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`);
  const before = (el as unknown as { activeMarkIndex: number }).activeMarkIndex;
  (el as unknown as { onMarkFocus: (i: number) => void }).onMarkFocus(99);
  expect((el as unknown as { activeMarkIndex: number }).activeMarkIndex).to.equal(before);
});

it('focusMark is a no-op for an out-of-range mark index (defensive guard)', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`);
  const before = (el as unknown as { activeMarkIndex: number }).activeMarkIndex;
  (el as unknown as { focusMark: (i: number) => void }).focusMark(99);
  await el.updateComplete;
  expect((el as unknown as { activeMarkIndex: number }).activeMarkIndex).to.equal(before);
});

it('focusMark tolerates the addressed mark disappearing before its scheduled re-focus resolves (defensive guard)', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" .labels=${['a', 'b']} .datasets=${[{ label: 's', data: [1, 2] }]}></lr-lite-chart>`);
  const priv = el as unknown as { focusMark: (i: number) => void };
  priv.focusMark(1); // valid index -- schedules a re-focus once the pending update resolves
  el.datasets = [{ label: 's', data: [1] }]; // synchronously shrinks marks to 1 before that resolves
  await el.updateComplete;
  await aTimeout(0);
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]')).to.have.length(1);
});

it('re-announces via onMarkFocus() instead of a redundant .focus() when the addressed mark is already the active element', async () => {
  const el = await mount(html`
    <lr-lite-chart
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
    ></lr-lite-chart>
  `);
  const marks = () => [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGGraphicsElement[];
  await focusByKeyboard(marks()[0]!); // real focus (unlike the synthetic-dispatch tests elsewhere in this file)
  expect((el.shadowRoot!.activeElement) === (marks()[0])).to.equal(true);

  const liveRegion = el.shadowRoot!.querySelector('lr-live-region') as any;
  const original = liveRegion.announce.bind(liveRegion);
  let announcements = 0;
  liveRegion.announce = (...args: unknown[]) => {
    announcements++;
    return original(...args);
  };

  // ArrowLeft at the first mark clamps back to the same index -- focusMark() still runs, but since
  // the target is already the real active element, calling .focus() on it again would be a no-op
  // that fires no native 'focus' event (and thus no announcement); the code must instead call
  // onMarkFocus() directly to keep the roving-focus announcement working at the boundary.
  marks()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  await el.updateComplete;
  await aTimeout(0);

  expect(announcements).to.equal(1);
  expect((el.shadowRoot!.activeElement) === (marks()[0])).to.equal(true);
});

// --- barValueToY() scale="sqrt" domainMax fallback for a non-positive hi ------------------------

it('scale="sqrt" falls back to a domainMax of 1 instead of dividing by a non-positive hi, for an all-negative domain', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" scale="sqrt" .withoutZeroBaseline=${true} .labels=${['a']} .datasets=${[{ label: 's', data: [-50] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const bar = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  expect(bar.getAttribute('height')).to.not.contain('NaN');
  expect(bar.getAttribute('height')).to.not.contain('Infinity');
});

// --- roundedBarPath() zero-height degrades to a plain rect path ---------------------------------

it('roundedBars degrades to a plain rectangle path for a zero-height bar instead of self-intersecting', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" rounded-bars .labels=${['a']} .datasets=${[{ label: 's', data: [0] }]}></lr-lite-chart>`);
  const mark = el.shadowRoot!.querySelector('[part="bar"]')!;
  expect(mark.tagName.toLowerCase()).to.equal('path');
  expect(mark.getAttribute('d')).to.not.include('Q');
});

// --- domain() stacked extent skips null/non-finite values ---------------------------------------

it('skips a null/non-finite value when computing the stacked domain extent, without throwing', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    stacked
    .labels=${['a']}
    .datasets=${[
      { label: 'A', data: [null] },
      { label: 'B', data: [10] },
    ]}
  ></lr-lite-chart>`);
  const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
  expect(bars.length).to.equal(1);
  expect(bars[0]!.getAttribute('height')).to.not.contain('NaN');
});

// --- emitPoint() value fallback for a dangling index -----------------------------------------

it('emits null (not undefined, and without throwing) for a point-click index that has no backing data value', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" .labels=${['a', 'b']} .datasets=${[{ label: 's', data: [1, 2] }]}></lr-lite-chart>`);
  const detailPromise = new Promise<CustomEvent>((resolve) =>
    el.addEventListener('lr-point-activate', (e) => resolve(e as CustomEvent), { once: true }),
  );
  (el as unknown as { emitPoint: (di: number, i: number) => void }).emitPoint(0, 99);
  const { detail } = await detailPromise;
  expect(detail.value).to.equal(null);
});

// --- onPointKeyDown() empty-marks guard ----------------------------------------------------------

it('onPointKeyDown is a no-op when there are no interactive marks at all', async () => {
  const el = await mount(html`<lr-lite-chart type="bar"></lr-lite-chart>`);
  expect(() =>
    (
      el as unknown as { onPointKeyDown: (e: KeyboardEvent, di: number, i: number, mi: number) => void }
    ).onPointKeyDown(new KeyboardEvent('keydown', { key: 'ArrowRight' }), 0, 0, 0),
  ).to.not.throw();
});

// --- RTL forward/backward key swap + ArrowUp/ArrowDown ------------------------------------------

it('keeps ArrowLeft/ArrowRight on the painted order under RTL, where category plots do not mirror', async () => {
  const el = await mount(html`<lr-lite-chart
    style="direction: rtl"
    type="bar"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  const mark = (index: number) => el.shadowRoot!.querySelector<SVGRectElement>(`[part="bar"][data-mark-index="${index}"]`)!;
  // The second mark is painted to the right of the first even under RTL.
  expect(Number(mark(1).getAttribute('x'))).to.be.greaterThan(Number(mark(0).getAttribute('x')));
  mark(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  await el.updateComplete;
  expect(mark(0).getAttribute('tabindex'), 'ArrowLeft at the left edge stays put').to.equal('0');
  mark(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await el.updateComplete;
  expect(mark(1).getAttribute('tabindex'), 'ArrowRight reaches the mark on the right').to.equal('0');
});

it('moves to the previous mark on ArrowUp and the next mark on ArrowDown (vertical-axis key aliases)', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" .labels=${BAR_LABELS} .datasets=${BAR_DATASETS}></lr-lite-chart>`);
  const marks = () => [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  marks()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  await el.updateComplete;
  expect(marks()[1]!.getAttribute('tabindex')).to.equal('0');
  marks()[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  await el.updateComplete;
  expect(marks()[0]!.getAttribute('tabindex')).to.equal('0');
});

// --- degenerate lo===hi domain: span fallback in renderGrid()/renderBars()/barValueToY() --------

it('falls back to a span of 1 instead of dividing by zero when the resolved domain lo equals hi (defensive floor around niceDomain\'s own invariant)', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" .labels=${['a']} .datasets=${[{ label: 's', data: [5] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  // domain() itself can never actually produce lo === hi (niceDomain() guarantees a nonzero span) --
  // monkeypatch it directly to exercise the defensive `|| 1` fallbacks in renderGrid()/renderBars()/
  // barValueToY() that guard against that invariant ever being violated.
  (el as unknown as { domain: () => { lo: number; hi: number; ticks: number[] } }).domain = () => ({
    lo: 5,
    hi: 5,
    ticks: [5],
  });
  el.requestUpdate();
  await el.updateComplete;
  const gridLine = el.shadowRoot!.querySelector('[part="grid-line"]') as SVGLineElement;
  const bar = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  expect(gridLine.getAttribute('y1')).to.not.contain('NaN');
  expect(gridLine.getAttribute('y1')).to.not.contain('Infinity');
  expect(bar.getAttribute('y')).to.not.contain('NaN');
  expect(bar.getAttribute('height')).to.not.contain('NaN');
  expect(bar.getAttribute('height')).to.not.contain('Infinity');
});

it('falls back to a span of 1 for type="line" too, when the resolved domain lo equals hi', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="line" .labels=${['a']} .datasets=${[{ label: 's', data: [5] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  (el as unknown as { domain: () => { lo: number; hi: number; ticks: number[] } }).domain = () => ({
    lo: 5,
    hi: 5,
    ticks: [5],
  });
  el.requestUpdate();
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]') as SVGPathElement;
  expect(path.getAttribute('d') ?? '').to.not.include('NaN');
  expect(path.getAttribute('d') ?? '').to.not.include('Infinity');
});

// --- stacked + scale="sqrt": totals pre-pass skips null/skip-zero values, and a zero-only ------
// --- category's share falls back to 0 instead of dividing by a zero total ----------------------

it('excludes null and skip-zero values from the stacked+sqrt per-category totals pre-pass, without throwing', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    stacked
    scale="sqrt"
    skip-zero
    .labels=${['a']}
    .datasets=${[
      { label: 'A', data: [null] },
      { label: 'B', data: [0] },
      { label: 'C', data: [50] },
    ]}
  ></lr-lite-chart>`);
  const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
  expect(bars.length).to.equal(1);
  expect(bars[0]!.getAttribute('height')).to.not.contain('NaN');
});

it('handles a stacked+sqrt category whose only positive-side value is exactly zero without dividing by zero', async () => {
  const el = await mount(html`
    <lr-lite-chart type="bar" stacked scale="sqrt" .labels=${['a']} .datasets=${[{ label: 's', data: [0] }]}></lr-lite-chart>
  `);
  el.style.height = '300px';
  await el.updateComplete;
  await aTimeout(0);
  const bar = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  expect((bar) != null).to.equal(true);
  expect(bar.getAttribute('height')).to.not.contain('NaN');
  expect(Number(bar.getAttribute('height'))).to.equal(0);
});

// --- minBarHeight: negative-side plain-stacked floor, and the separate non-stacked path ---------

it('floors a tiny negative stacked segment to at least minBarHeight px too (mirrors the positive-side floor)', async () => {
  const el = await mount(html`
    <lr-lite-chart
      type="bar"
      stacked
      min-bar-height="4"
      .labels=${['a']}
      .datasets=${[
        { label: 'big', data: [-1000] },
        { label: 'tiny', data: [-1] },
      ]}
    ></lr-lite-chart>
  `);
  el.style.height = '300px';
  await el.updateComplete;
  await aTimeout(0);
  const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
  expect(bars).to.have.length(2);
  const bigHeight = Number(bars[0]!.getAttribute('height'));
  const tinyHeight = Number(bars[1]!.getAttribute('height'));
  expect(tinyHeight).to.be.at.least(4);
  expect(bigHeight).to.be.greaterThan(tinyHeight);
});

it('floors a tiny non-stacked bar to at least minBarHeight px (separate code path from the plain-stacked floor above)', async () => {
  const el = await mount(html`
    <lr-lite-chart type="bar" min-bar-height="40" .labels=${['tiny', 'big']} .datasets=${[{ label: 's', data: [1, 1000] }]}></lr-lite-chart>
  `);
  el.style.height = '300px';
  await el.updateComplete;
  await aTimeout(0);
  const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
  expect(bars).to.have.length(2);
  const tinyHeight = Number(bars[0]!.getAttribute('height'));
  const bigHeight = Number(bars[1]!.getAttribute('height'));
  expect(tinyHeight).to.be.at.least(40);
  expect(bigHeight).to.be.greaterThan(tinyHeight);
});

it('gives only the active mark tabindex=0 among multiple roundedBars marks, the rest tabindex=-1', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" rounded-bars .labels=${['a', 'b']} .datasets=${[{ label: 's', data: [1, 2] }]}></lr-lite-chart>`);
  const marks = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGPathElement[];
  expect(marks).to.have.length(2);
  expect(marks.filter((m) => m.getAttribute('tabindex') === '0')).to.have.length(1);
  expect(marks.filter((m) => m.getAttribute('tabindex') === '-1')).to.have.length(1);
});

it('preserves an explicitly empty host aria-label on the semantic SVG instead of the derived chart name', async () => {
  const explicit = (await fixture(html`
    <lr-lite-chart
      aria-label=""
      aria-label="Legacy chart label"
      .labels=${['a']}
      .datasets=${[{ label: 'A', data: [1] }]}
    ></lr-lite-chart>
  `)) as LyraLiteChart;
  await explicit.updateComplete;
  const explicitSvg = explicit.shadowRoot!.querySelector('svg')!;
  expect(explicitSvg.hasAttribute('aria-label')).to.equal(true);
  expect(explicitSvg.getAttribute('aria-label')).to.equal('');

  const omitted = (await fixture(html`
    <lr-lite-chart
      .labels=${['a']}
      .datasets=${[{ label: 'A', data: [1] }]}
    ></lr-lite-chart>
  `)) as LyraLiteChart;
  await omitted.updateComplete;
  expect(omitted.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('A');
});

for (const mode of ['bar', 'rounded', 'line'] as const) {
  it(`preserves literal native SVG tooltip text and formatter updates for ${mode}`, async () => {
    const text = 'Literal </title><script>throw 42</script> &amp; < > \r\n العربية 😀';
    const el = (await mount(html`<lr-lite-chart
      type=${mode === 'line' ? 'line' : 'bar'}
      .roundedBars=${mode === 'rounded'}
      .labels=${['A']}
      .datasets=${[{ label: 'Values', data: [1] }]}
      .pointText=${() => text}
    ></lr-lite-chart>`)) as LyraLiteChart;

    const assertTitle = (expected: string) => {
      const title = el.shadowRoot!.querySelector('title')!;
      expect(title.textContent).to.equal(expected);
      expect(title.namespaceURI).to.equal('http://www.w3.org/2000/svg');
      expect(title.childElementCount).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('script').length).to.equal(0);
    };
    assertTitle(text);
    expect(el.shadowRoot!.querySelector('[data-mark-index]')!.getAttribute('aria-label')).to.equal(text);
    el.pointText = () => `Updated ${text}`;
    await el.updateComplete;
    assertTitle(`Updated ${text}`);
    expect(el.shadowRoot!.querySelector('[data-mark-index]')!.getAttribute('aria-label')).to.equal(`Updated ${text}`);
  });
}

it("stretches [part='base'] to fill a grid/flex-stretched host instead of shrink-wrapping to its own content", async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['A', 'B']}
    .datasets=${[{ label: 'Series', data: [1, 2] }]}
  ></lr-lite-chart>`);
  // Simulates the effect of a CSS Grid/flex row's default align-items: stretch growing the host
  // taller than its own content -- :host's block-size stays auto, so only [part='base'] filling it
  // (not shrink-wrapping) keeps the chart from leaving dead space below.
  el.style.blockSize = '500px';
  await el.updateComplete;

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(base).blockSize).to.equal('500px');
});
