import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { LyraLiteChart } from '../../lr-lite-chart.js';
import { resolveLyraLocale } from '../../../localization.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { mount, categoryAxisLabels, type TextBox, textGeometryBox, valueAxisLabels } from '../../../../test/lite-chart-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', ['chartData', 'liteChartBarLabel']);

expectLocaleFallback('ar-EG', [
  'chartCategory',
  'chartData',
  'liteChartBarLabel',
]);

// --- maxLabels ---------------------------------------------------------------

it('maxLabels decimates which axis-label text elements render, always keeping the first and last (bars are never decimated)', async () => {
  const labels = Array.from({ length: 20 }, (_, i) => `L${i}`);
  const el = await mount(html`<lr-lite-chart
    type="bar"
    max-labels="5"
    .labels=${labels}
    .datasets=${[{ label: 's', data: labels.map((_, i) => i + 1) }]}
  ></lr-lite-chart>`);
  const axisLabels = [...categoryAxisLabels(el)].map(
    (n) => n.textContent,
  );
  expect(axisLabels.length).to.be.lessThan(labels.length);
  expect(axisLabels).to.include('L0');
  expect(axisLabels).to.include('L19');
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(20);
});

it('maxLabels distributes labels evenly without bunching the final sampled label against the endpoint', async () => {
  const labels = Array.from({ length: 30 }, (_, i) => `L${i}`);
  const el = await mount(html`<lr-lite-chart
    type="line"
    max-labels="10"
    .labels=${labels}
    .datasets=${[{ label: 's', data: labels.map((_, i) => i) }]}
  ></lr-lite-chart>`);
  const axisLabels = [...categoryAxisLabels(el)].map(
    (node) => node.textContent,
  );
  expect(axisLabels).to.deep.equal(['L0', 'L3', 'L6', 'L10', 'L13', 'L16', 'L19', 'L23', 'L26', 'L29']);
});

it('applies maxLabels to the retained record sample instead of losing requested labels at the intersection', async () => {
  const labels = Array.from({ length: 5_000 }, (_, index) => `L${index}`);
  const el = await mount(html`<lr-lite-chart
    type="line"
    max-labels="10"
    .labels=${labels}
    .datasets=${[
      { label: 'Revenue', data: labels.map((_, index) => index) },
      { label: 'Cost', data: labels.map((_, index) => index / 2) },
    ]}
  ></lr-lite-chart>`);
  const axisLabels = [
    ...categoryAxisLabels(el),
  ].map((node) => node.textContent);

  expect(axisLabels).to.have.length(10);
  expect(axisLabels[0]).to.equal('L0');
  expect(axisLabels.at(-1)).to.equal('L4999');
});

it('keeps decimated date labels clear of each other and the y-axis ticks at narrow widths', async () => {
  const labels = Array.from({ length: 30 }, (_, i) => `07-${String(i + 1).padStart(2, '0')}`);
  const el = await mount(html`<lr-lite-chart
    type="line"
    max-labels="10"
    height="260px"
    style="width: 332px"
    .labels=${labels}
    .datasets=${[{ label: 'Filed', data: labels.map((_, i) => i % 5) }]}
  ></lr-lite-chart>`);
  const xLabels = categoryAxisLabels(el);
  const yLabels = valueAxisLabels(el);
  const overlaps = (left: TextBox, right: TextBox) =>
    left.left < right.right &&
    left.right > right.left &&
    left.top < right.bottom &&
    left.bottom > right.top;

  for (let index = 0; index < xLabels.length; index++) {
    const rect = textGeometryBox(xLabels[index]!);
    expect(
      xLabels.slice(index + 1).some((label) => overlaps(rect, textGeometryBox(label))),
      `x-axis label ${xLabels[index]!.textContent} overlaps another x-axis label`,
    ).to.be.false;
    expect(
      yLabels.some((label) => overlaps(rect, textGeometryBox(label))),
      `x-axis label ${xLabels[index]!.textContent} overlaps a y-axis tick`,
    ).to.be.false;
  }
});

it('widens the clip for a label max-labels keeps, instead of clipping it as if all n were still drawn (bug)', async () => {
  const labels = Array.from({ length: 40 }, (_, i) => `Category ${String(i).padStart(2, '0')}`);
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="fit"
    max-labels="4"
    style="width: 600px"
    .labels=${labels}
    .datasets=${[{ label: 's', data: labels.map((_, i) => i + 1) }]}
  ></lr-lite-chart>`);
  const axisLabels = [
    ...categoryAxisLabels(el),
  ];
  expect(axisLabels.length).to.equal(4);
  for (const label of axisLabels) {
    expect(
      label.textContent,
      'a surviving decimated label must render its full text -- the space a survivor owns is the ' +
        'decimation stride times the slot, not one bare slot sized as if all 40 categories rendered',
    ).to.match(/^Category \d\d$/);
  }
});

it('renders every label when maxLabels is unset, even for a long category list (regression)', async () => {
  const labels = Array.from({ length: 20 }, (_, i) => `L${i}`);
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${labels}
    .datasets=${[{ label: 's', data: labels.map((_, i) => i + 1) }]}
  ></lr-lite-chart>`);
  const axisLabels = [...categoryAxisLabels(el)];
  expect(axisLabels.length).to.equal(20);
});

it('maxLabels="auto" derives a deterministic category-label density from the resolved plot width', async () => {
  const labels = Array.from({ length: 12 }, (_, index) =>
    `2026-08-${String(index + 1).padStart(2, '0')}`,
  );
  const el = (await fixture(html`<lr-lite-chart
    type="bar"
    max-labels="auto"
    .labels=${labels}
    .datasets=${[{ label: 'Revenue', data: labels.map((_, index) => index + 1) }]}
  ></lr-lite-chart>`)) as LyraLiteChart;
  const chart = el as unknown as { plotWidth: number; plotHeight: number };
  chart.plotWidth = 420;
  chart.plotHeight = 200;
  await el.updateComplete;

  const renderedLabelCount = () =>
    categoryAxisLabels(el).length;
  const wideCount = renderedLabelCount();

  chart.plotWidth = 220;
  await el.updateComplete;
  const narrowCount = renderedLabelCount();

  chart.plotWidth = 420;
  await el.updateComplete;
  expect(renderedLabelCount()).to.equal(wideCount);
  expect(wideCount).to.equal(4);
  expect(narrowCount).to.equal(2);
});

it('keeps an explicit numeric maxLabels authoritative over automatic density', async () => {
  const labels = Array.from({ length: 12 }, (_, index) =>
    `2026-08-${String(index + 1).padStart(2, '0')}`,
  );
  const el = (await fixture(html`<lr-lite-chart
    type="bar"
    max-labels="7"
    .labels=${labels}
    .datasets=${[{ label: 'Revenue', data: labels.map((_, index) => index + 1) }]}
  ></lr-lite-chart>`)) as LyraLiteChart;
  const chart = el as unknown as { plotWidth: number; plotHeight: number };
  chart.plotWidth = 120;
  chart.plotHeight = 200;
  await el.updateComplete;

  expect(
    categoryAxisLabels(el).length,
  ).to.equal(7);
});

it('renders every label (no cap) when maxLabels is non-finite, instead of crashing or hiding every label', async () => {
  const labels = Array.from({ length: 20 }, (_, i) => `L${i}`);
  const el = await mount(html`<lr-lite-chart
    type="bar"
    max-labels="not-a-number"
    .labels=${labels}
    .datasets=${[{ label: 's', data: labels.map((_, i) => i + 1) }]}
  ></lr-lite-chart>`);
  const axisLabels = [...categoryAxisLabels(el)];
  expect(axisLabels.length).to.equal(20);
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(20);
});

it('does not crash and still keeps the first/last label for a negative maxLabels', async () => {
  const labels = Array.from({ length: 20 }, (_, i) => `L${i}`);
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${labels}
    .datasets=${[{ label: 's', data: labels.map((_, i) => i + 1) }]}
  ></lr-lite-chart>`);
  el.maxLabels = -5;
  await el.updateComplete;
  const axisLabels = [...categoryAxisLabels(el)].map(
    (n) => n.textContent,
  );
  expect(axisLabels).to.include('L0');
  expect(axisLabels).to.include('L19');
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(20);
});

it('caps an enormous finite maxLabels request at the shared 1,000-record ceiling', () => {
  const el = document.createElement('lr-lite-chart') as LyraLiteChart;
  el.maxLabels = 1_000_000;
  const renderedIndexes = Array.from({ length: 1_000 }, (_, index) =>
    Math.round((index * 1_000_000) / 999),
  );

  const indexes = (el as any).visibleLabelIndexes(
    1_000_001,
    400,
    renderedIndexes,
  ) as Set<number>;
  expect(indexes.size).to.equal(1_000);
  expect(indexes.has(0)).to.equal(true);
  expect(indexes.has(1_000_000)).to.equal(true);
});

it('keeps the single label of a one-category chart when maxLabels caps it below 2 slots', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    max-labels="0"
    .labels=${['solo']}
    .datasets=${[{ label: 's', data: [1] }]}
  ></lr-lite-chart>`);
  const axisLabels = [...categoryAxisLabels(el)].map(
    (n) => n.textContent,
  );
  expect(axisLabels).to.deep.equal(['solo']);
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(1);
});

// --- barX coordinate override -------------------------------------------------

it('barX overrides the internally computed per-category x-origin for both bars and their labels', async () => {
  const el = (await fixture(
    html`<lr-lite-chart
      type="bar"
      .labels=${['only']}
      .datasets=${[{ label: 's', data: [5] }]}
      .barX=${() => 500}
    ></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const rect = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  const label = el.shadowRoot!.querySelector('[part="axis-label"][text-anchor="middle"]') as SVGTextElement;
  const x = Number(rect.getAttribute('x'));
  const labelX = Number(label.getAttribute('x'));
  // Without the override, a single category's internal origin would be
  // plotX (36) -- well below 490. The override pins it at 500 instead.
  expect(x).to.be.greaterThan(490);
  const slot = 300 - 36 - 8; // a single category spans the whole plot width
  const groupW = slot * 0.8; // BAR_GROUP_GAP = 0.2, one dataset -> groupCount 1
  expect(x).to.be.closeTo(500 + (slot - groupW) / 2, 0.5);
  expect(labelX).to.be.closeTo(500 + slot / 2, 0.5);
});

it('leaves bar/label x-position at the internal per-category formula when barX is unset (regression)', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" .labels=${['x', 'y', 'z']} .datasets=${[{ label: 's', data: [1, 2, 3] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  const firstLabel = [...categoryAxisLabels(el)].find(
    (n) => n.textContent === 'x',
  ) as SVGTextElement;
  const firstBarCenter = Number(bars[0]!.getAttribute('x')) + Number(bars[0]!.getAttribute('width')) / 2;
  expect(Math.abs(firstBarCenter - Number(firstLabel.getAttribute('x')))).to.be.lessThan(1);
});

it('resolves a stateful barX callback once per rendered category and falls back from non-finite output', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['first', 'last']}
    .datasets=${[
      { label: 'A', data: [1, 2] },
      { label: 'B', data: [3, 4] },
    ]}
  ></lr-lite-chart>`);
  let calls = 0;
  el.barX = (index) => {
    calls++;
    return index === 0 ? Number.POSITIVE_INFINITY : 101;
  };
  await el.updateComplete;

  const bars = [...el.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')];
  const labels = [...categoryAxisLabels(el)];
  expect(calls).to.equal(2);
  expect([...bars, ...labels]
    .flatMap((node) => ['x', 'y', 'width', 'height'].map((name) => node.getAttribute(name)))
    .filter((value): value is string => value != null)
    .join(' ')).to.not.match(/(?:NaN|Infinity)/);
  const secondLabel = labels.find((label) => label.textContent === 'last')!;
  const secondBars = bars.filter((bar) => bar.getAttribute('data-index') === '1');
  // `barX` controls the category origin. A grouped category has one bar per series around that
  // origin, so its axis label must align with the group's center rather than either individual bar.
  const secondCenter = secondBars.reduce(
    (sum, bar) => sum + Number(bar.getAttribute('x')) + Number(bar.getAttribute('width')) / 2,
    0,
  ) / secondBars.length;
  expect(Number(secondLabel.getAttribute('x'))).to.be.closeTo(secondCenter, 1);
});

// --- pointText tooltip formatter -----------------------------------------------

it('pointText overrides the per-bar title-derived accessible name', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['a']}
    .datasets=${[{ label: 'S', data: [42] }]}
    .pointText=${(label: string, value: number, datasetIndex: number) => `custom ${label} ${value} ${datasetIndex}`}
  ></lr-lite-chart>`);
  const rect = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  expect(rect.querySelector('title')!.textContent).to.equal('custom a 42 0');
  expect(rect.getAttribute('aria-label')).to.equal('custom a 42 0');
});

it('pointText overrides the per-point title-derived accessible name for type="line" too', async () => {
  const el = await mount(html`<lr-lite-chart
    type="line"
    .labels=${['x']}
    .datasets=${[{ label: 'S', data: [7] }]}
    .pointText=${(label: string, value: number, datasetIndex: number) => `pt ${label}:${value}#${datasetIndex}`}
  ></lr-lite-chart>`);
  const point = el.shadowRoot!.querySelector('[part="point"]') as SVGCircleElement;
  expect(point.querySelector('title')!.textContent).to.equal('pt x:7#0');
  expect(point.getAttribute('aria-label')).to.equal('pt x:7#0');
});

it('falls back to the built-in raw-value title when pointText is unset (regression)', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['a']}
    .datasets=${[{ label: 'S', data: [42] }]}
  ></lr-lite-chart>`);
  const rect = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  expect(rect.querySelector('title')!.textContent).to.equal('S, a: 42');
  expect(rect.getAttribute('aria-label')).to.equal('S, a: 42');
});

it('formats the built-in bar/point label through localize() and Intl instead of a hard-coded template', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['a']}
    .datasets=${[{ label: 'S', data: [1234.5] }]}
  ></lr-lite-chart>`);
  const rect = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  const expected = `S, a: ${new Intl.NumberFormat(resolveLyraLocale(el)).format(1234.5)}`;
  expect(rect.getAttribute('aria-label')).to.equal(expected);
  expect(rect.querySelector('title')!.textContent).to.equal(expected);
});

// --- roundedBars ----------------------------------------------------------------

it('roundedBars renders each bar as a rounded-corner path instead of a plain rect', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    rounded-bars
    .labels=${['a']}
    .datasets=${[{ label: 's', data: [42] }]}
  ></lr-lite-chart>`);
  const mark = el.shadowRoot!.querySelector('[part="bar"]')!;
  expect(mark.tagName.toLowerCase()).to.equal('path');
  expect(mark.getAttribute('d')).to.include('Q');
  expect((mark.querySelector('title')) != null).to.equal(true);
});

it('renders square-cornered rects by default (roundedBars unset, regression)', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['a']}
    .datasets=${[{ label: 's', data: [42] }]}
  ></lr-lite-chart>`);
  const mark = el.shadowRoot!.querySelector('[part="bar"]')!;
  expect(mark.tagName.toLowerCase()).to.equal('rect');
});

// --- skipZero ---------------------------------------------------------------------

it('skipZero omits the mark entirely for an exact-zero value, while still rendering non-zero and skipping null/non-finite as before', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    skip-zero
    .labels=${['a', 'b', 'c', 'd']}
    .datasets=${[{ label: 's', data: [0, 5, null, NaN] }]}
  ></lr-lite-chart>`);
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(1);
});

it('renders a zero-height but focusable/titled bar for a zero value by default (skipZero unset, regression)', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['a']}
    .datasets=${[{ label: 's', data: [0] }]}
  ></lr-lite-chart>`);
  const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
  expect(bars.length).to.equal(1);
  expect(bars[0]!.getAttribute('tabindex')).to.equal('0');
});

// --- valueAxisGutter ------------------------------------------------------------------

it('valueAxisGutter overrides the default 36px left padding, shifting the plot origin', async () => {
  const defaultEl = (await fixture(
    html`<lr-lite-chart type="bar" .labels=${['only']} .datasets=${[{ label: 's', data: [5] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (defaultEl as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (defaultEl as unknown as { plotHeight: number }).plotHeight = 150;
  await defaultEl.updateComplete;
  const defaultX = Number((defaultEl.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement).getAttribute('x'));

  const el = (await fixture(
    html`<lr-lite-chart type="bar" value-axis-gutter="80" .labels=${['only']} .datasets=${[{ label: 's', data: [5] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const x = Number((el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement).getAttribute('x'));

  expect(x).to.be.greaterThan(defaultX);
  // plotX(80) + (slot - groupW)/2, slot = 300 - 80 - 8 = 212, groupW = slot*0.8 = 169.6
  expect(x).to.be.closeTo(80 + (212 - 212 * 0.8) / 2, 0.5);
});

it('valueAxisGutter="auto" fits long locale-formatted currency ticks without clipping them', async () => {
  const currency = new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
  });
  const el = (await fixture(html`<lr-lite-chart
    type="bar"
    value-axis-gutter="auto"
    .labels=${['Q1', 'Q2']}
    .datasets=${[{ label: 'Umsatz', data: [1234.56, 9876.54] }]}
    .tickFormat=${(value: number) => currency.format(value)}
  ></lr-lite-chart>`)) as LyraLiteChart;
  const chart = el as unknown as { plotWidth: number; plotHeight: number };
  chart.plotWidth = 400;
  chart.plotHeight = 240;
  await el.updateComplete;

  const gridLine = el.shadowRoot!.querySelector('[part="grid-line"]')!;
  const gutter = Number(gridLine.getAttribute('x1'));
  const ticks = valueAxisLabels(el);
  expect(gutter).to.be.greaterThan(36);
  expect(ticks.some((tick) => tick.textContent?.includes('€'))).to.be.true;
  for (const tick of ticks) {
    expect(tick.getBBox().x).to.be.at.least(-0.5);
  }
});

it('uses the unified formatter ahead of tickFormat for both automatic gutter sizing and tick text', async () => {
  const el = (await fixture(html`<lr-lite-chart
    type="bar"
    value-axis-gutter="auto"
    .labels=${['only']}
    .datasets=${[{ label: 'Revenue', data: [100] }]}
    .formatter=${({ surface }: { surface: string }) =>
      surface === 'tick' ? 'fmt' : 'value'}
    .tickFormat=${() => `ignored-${'W'.repeat(100)}`}
  ></lr-lite-chart>`)) as LyraLiteChart;
  const chart = el as unknown as { plotWidth: number; plotHeight: number };
  chart.plotWidth = 400;
  chart.plotHeight = 200;
  await el.updateComplete;

  const gutter = Number(
    el.shadowRoot!.querySelector('[part="grid-line"]')!.getAttribute('x1'),
  );
  const ticks = valueAxisLabels(el);
  expect(gutter).to.equal(36);
  expect(ticks.map((tick) => tick.textContent)).to.deep.equal(
    ticks.map(() => 'fmt'),
  );
});

it('bounds a pathological automatic value-axis label instead of letting it consume the plot', async () => {
  const el = (await fixture(html`<lr-lite-chart
    type="bar"
    value-axis-gutter="auto"
    .labels=${['only']}
    .datasets=${[{ label: 'Revenue', data: [100] }]}
    .tickFormat=${() => 'W'.repeat(1_000)}
  ></lr-lite-chart>`)) as LyraLiteChart;
  const chart = el as unknown as { plotWidth: number; plotHeight: number };
  chart.plotWidth = 400;
  chart.plotHeight = 200;
  await el.updateComplete;

  const gutter = Number(
    el.shadowRoot!.querySelector('[part="grid-line"]')!.getAttribute('x1'),
  );
  expect(gutter).to.equal(160);
  expect(el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')).to.not.match(
    /(?:NaN|Infinity)/,
  );
});

it('keeps automatic value-axis sizing stable in scroll layout when the observed SVG width changes', async () => {
  const el = (await fixture(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    value-axis-gutter="auto"
    .labels=${['only']}
    .datasets=${[{ label: 'Revenue', data: [100] }]}
    .tickFormat=${(value: number) => `USD ${value.toFixed(2)}`}
  ></lr-lite-chart>`)) as LyraLiteChart;
  const chart = el as unknown as { plotWidth: number; plotHeight: number };
  chart.plotWidth = 400;
  chart.plotHeight = 200;
  await el.updateComplete;
  const resolvedGutter = () =>
    Number(el.shadowRoot!.querySelector('[part="grid-line"]')!.getAttribute('x1'));
  const initial = resolvedGutter();

  // Scroll mode observes its explicitly-sized SVG, not the host. A gutter cap derived from this
  // callback value would feed its own width back into the next render and progressively collapse.
  chart.plotWidth = 80;
  await el.updateComplete;
  expect(resolvedGutter()).to.equal(initial);
  expect(initial).to.be.greaterThan(36);
});

it('keeps an explicit numeric valueAxisGutter authoritative over automatic tick sizing', async () => {
  const el = (await fixture(html`<lr-lite-chart
    type="bar"
    value-axis-gutter="52"
    .labels=${['only']}
    .datasets=${[{ label: 'Revenue', data: [100] }]}
    .tickFormat=${() => 'W'.repeat(1_000)}
  ></lr-lite-chart>`)) as LyraLiteChart;
  const chart = el as unknown as { plotWidth: number; plotHeight: number };
  chart.plotWidth = 400;
  chart.plotHeight = 200;
  await el.updateComplete;

  expect(
    Number(el.shadowRoot!.querySelector('[part="grid-line"]')!.getAttribute('x1')),
  ).to.equal(52);
});

it('restores the legacy axis defaults when the automatic sizing attributes are removed', async () => {
  const labels = Array.from({ length: 6 }, (_, index) =>
    `2026-08-${String(index + 1).padStart(2, '0')}`,
  );
  const el = (await fixture(html`<lr-lite-chart
    type="bar"
    max-labels="auto"
    value-axis-gutter="auto"
    .labels=${labels}
    .datasets=${[{ label: 'Revenue', data: labels.map((_, index) => index + 100) }]}
    .tickFormat=${(value: number) => `USD ${value.toFixed(2)}`}
  ></lr-lite-chart>`)) as LyraLiteChart;
  const chart = el as unknown as { plotWidth: number; plotHeight: number };
  chart.plotWidth = 220;
  chart.plotHeight = 200;
  await el.updateComplete;

  const renderedCategoryLabels = () =>
    categoryAxisLabels(el);
  const resolvedGutter = () =>
    Number(el.shadowRoot!.querySelector('[part="grid-line"]')!.getAttribute('x1'));
  expect(renderedCategoryLabels().length).to.be.lessThan(labels.length);
  const autoGutter = resolvedGutter();
  expect(autoGutter).to.be.greaterThan(36);

  el.removeAttribute('max-labels');
  el.removeAttribute('value-axis-gutter');
  await el.updateComplete;

  expect(el.maxLabels).to.be.undefined;
  expect(el.valueAxisGutter).to.be.undefined;
  expect(renderedCategoryLabels().length).to.equal(labels.length);
  // Unset drops the automatic breathing room but still keeps long tick labels unclipped.
  expect(resolvedGutter()).to.be.at.least(36);
  expect(resolvedGutter()).to.be.lessThan(autoGutter);
  for (const tick of valueAxisLabels(el)) expect(tick.getBBox().x).to.be.at.least(-0.5);
});

it('falls back to the 36px default axis gutter when value-axis-gutter is non-finite, instead of a NaN bar position', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" value-axis-gutter="not-a-number" .labels=${['only']} .datasets=${[{ label: 's', data: [5] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const bar = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  const x = Number(bar.getAttribute('x'));
  // plotX(36, the fallback default) + (slot - groupW)/2, slot = 300 - 36 - 8 = 256, groupW = slot*0.8.
  expect(x).to.be.closeTo(36 + (256 - 256 * 0.8) / 2, 0.5);
  expect(bar.getAttribute('x')).to.not.contain('NaN');
});

it('clamps a negative valueAxisGutter to 0 instead of a negative axis gutter, without throwing', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" .labels=${['only']} .datasets=${[{ label: 's', data: [5] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  el.valueAxisGutter = -50;
  await el.updateComplete;
  const bar = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  const x = Number(bar.getAttribute('x'));
  // plotX(clamped to 0) + (slot - groupW)/2, slot = 300 - 0 - 8 = 292, groupW = slot*0.8.
  expect(x).to.be.closeTo(0 + (292 - 292 * 0.8) / 2, 0.5);
  expect(x).to.be.at.least(0);
});

// --- barGapRatio ----------------------------------------------------------------

it('barGapRatio overrides the default 0.2 gap fraction, changing bar width relative to slot', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" bar-gap-ratio="0.5" .labels=${['only']} .datasets=${[{ label: 's', data: [5] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const bar = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  const slot = 300 - 36 - 8; // a single category spans the whole plot (default valueAxisGutter)
  const expectedWidth = slot * (1 - 0.5); // groupCount 1, no BAR_GAP term
  expect(Number(bar.getAttribute('width'))).to.be.closeTo(expectedWidth, 0.5);
});

it('uses the default 0.2 gap fraction when barGapRatio is unset (regression)', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" .labels=${['only']} .datasets=${[{ label: 's', data: [5] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const bar = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  const slot = 300 - 36 - 8;
  const expectedWidth = slot * (1 - 0.2);
  expect(Number(bar.getAttribute('width'))).to.be.closeTo(expectedWidth, 0.5);
});

it('clamps an out-of-range bar-gap-ratio into [0, 1] instead of an inverted/oversized bar, without throwing', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" bar-gap-ratio="5" .labels=${['only']} .datasets=${[{ label: 's', data: [5] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const bar = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  // Clamped to 1 -> groupW = slot * (1 - 1) = 0.
  const width = Number(bar.getAttribute('width'));
  expect(width).to.be.at.least(0);
  expect(width).to.be.closeTo(0, 0.5);
  expect(bar.getAttribute('width')).to.not.contain('NaN');
});

it('falls back to the default 0.2 gap fraction when barGapRatio is non-finite, instead of NaN bar geometry', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" .labels=${['only']} .datasets=${[{ label: 's', data: [5] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  el.barGapRatio = Number.NaN;
  await el.updateComplete;
  const bar = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  const slot = 300 - 36 - 8;
  const expectedWidth = slot * (1 - 0.2);
  expect(Number(bar.getAttribute('width'))).to.be.closeTo(expectedWidth, 0.5);
});
