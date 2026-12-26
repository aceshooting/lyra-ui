import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { LyraLiteChart } from '../../lr-lite-chart.js';
import { styles } from './lite-chart.styles.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { resolveLyraLocale } from '../../../localization.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { mount, categoryAxisLabels, BAR_LABELS, BAR_DATASETS } from '../../../../test/lite-chart-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', ['chartData', 'liteChartBarLabel']);

expectLocaleFallback('ar-EG', [
  'chartCategory',
  'chartData',
  'liteChartBarLabel',
]);

it('removes the deprecated v8 padLeft/hideAxis/selectedIndex accessors — valueAxisGutter/withoutValueAxis/selectedIndices are the only surface', () => {
  const proto = LyraLiteChart.prototype as unknown as Record<string, unknown>;
  expect(Object.getOwnPropertyDescriptor(proto, 'padLeft')).to.equal(undefined);
  expect(Object.getOwnPropertyDescriptor(proto, 'hideAxis')).to.equal(undefined);
  expect(Object.getOwnPropertyDescriptor(proto, 'selectedIndex')).to.equal(undefined);
});

it('renders hover feedback for keyboard-focusable bars and points', async () => {
  for (const type of ['bar', 'line'] as const) {
    const el = await mount(html`<lr-lite-chart
      type=${type}
      style="--lr-color-mix-partner: rgb(255, 255, 255); --lr-color-mix-hover: 50%;"
      .labels=${['A']}
      .datasets=${[{ label: 'Revenue', data: [1], color: 'rgb(0, 0, 0)' }]}
    ></lr-lite-chart>`);
    const mark = el.shadowRoot!.querySelector<SVGGraphicsElement>(
      type === 'bar' ? '[part="bar"]' : '[part="point"]',
    )!;
    const restingFill = getComputedStyle(mark).fill;
    const rect = mark.getBoundingClientRect();

    try {
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(
        () => getComputedStyle(mark).fill !== restingFill,
        `${type} mark never painted its hover feedback`,
      );
    } finally {
      await resetMouse();
    }
  }
});

it('does not acquire the canvas-only chart hover-outline token', async () => {
  const el = await mount(html`
    <lr-lite-chart
      style="--lr-chart-canvas-hover-outline-width: 9px; --lr-chart-canvas-hover-outline-color: rgb(1, 2, 3);"
      .labels=${['A']}
      .datasets=${[{ label: 'Revenue', data: [1] }]}
    ></lr-lite-chart>
  `);
  const mark = el.shadowRoot!.querySelector<SVGGraphicsElement>('[part="bar"]')!;

  expect(el.shadowRoot!.querySelector('[part="canvas"]') === null).to.be.true;
  expect(getComputedStyle(mark).outlineStyle).to.equal('none');
  expect(getComputedStyle(mark).outlineColor).to.not.equal('rgb(1, 2, 3)');
});

it('strokes default grid lines in the subtle border tier', async () => {
  const el = await mount(html`
    <lr-lite-chart data-lr-theme-scope
      style="--lr-theme-color-surface-border-subtle: rgb(1, 2, 3); --lr-theme-color-surface-border: rgb(7, 8, 9);"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
    ></lr-lite-chart>
  `);
  const gridLines = [...el.shadowRoot!.querySelectorAll<SVGGraphicsElement>('[part="grid-line"]')];
  expect(gridLines.length).to.be.greaterThan(0);
  expect(gridLines.map((line) => getComputedStyle(line).stroke)).to.deep.equal(
    gridLines.map(() => 'rgb(1, 2, 3)'),
  );
});

it('resolves the axis tick-label font size from --lr-chart-tick-font-size, defaulting to --lr-font-size-2xs', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${BAR_LABELS}
    .datasets=${[{ label: 'A', data: [1, 2, 3] }]}
  ></lr-lite-chart>`);
  const [tick] = categoryAxisLabels(el);
  expect(tick, 'a category tick renders').to.not.equal(undefined);
  // Default root font-size is 16px, so --lr-font-size-2xs's 0.625rem resolves to 10px.
  expect(getComputedStyle(tick!).fontSize).to.equal('10px');

  el.style.setProperty('--lr-chart-tick-font-size', '20px');
  await el.updateComplete;
  const [overridden] = categoryAxisLabels(el);
  expect(getComputedStyle(overridden!).fontSize).to.equal('20px');
});

it('rejects unsafe public height and series paint values while preserving valid ones', async () => {
  const el = await mount(html`<lr-lite-chart
    .height=${'12rem;position:fixed'}
    .withLegend=${true}
    .labels=${['A']}
    .datasets=${[{ label: 'Series', data: [1], color: 'url("data:image/svg+xml,<svg/>")' }]}
  ></lr-lite-chart>`);
  const bar = el.shadowRoot!.querySelector('[part="bar"]')!;
  const swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
  expect(el.style.getPropertyValue('--lr-chart-height')).to.equal('');
  expect(el.style.getPropertyValue('--_lr-chart-height')).to.equal('');
  expect(el.style.position).to.equal('');
  expect(bar.getAttribute('fill')).to.not.contain('url(');
  expect(swatch.style.background).to.not.contain('url(');

  el.height = 'calc(12rem + 2px)';
  el.datasets = [{ label: 'Series', data: [1], color: 'color-mix(in srgb, red 50%, blue)' }];
  await el.updateComplete;
  expect(el.style.getPropertyValue('--lr-chart-height')).to.equal('');
  expect(el.style.getPropertyValue('--_lr-chart-height')).to.equal('calc(12rem + 2px)');
  expect(el.shadowRoot!.querySelector('[part="bar"]')!.getAttribute('fill')).to.contain('color-mix');
});

it('parses without-zero-baseline from plain HTML', async () => {
  const el = await mount(html`<lr-lite-chart without-zero-baseline></lr-lite-chart>`);
  expect(el.withoutZeroBaseline).to.be.true;
});

it('renders one bar per label per dataset (grouped, not stacked)', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(6);
});

it('stacked bars still render one rect per (label, dataset) pair, just positioned differently', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    stacked
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(6);
});

it('stacked bar segments sit end-to-end (second segment starts where the first ends)', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    stacked
    .labels=${['only']}
    .datasets=${[
      { label: 'A', data: [10] },
      { label: 'B', data: [20] },
    ]}
  ></lr-lite-chart>`);
  const rects = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  expect(rects.length).to.equal(2);
  const a = rects[0]!;
  const b = rects[1]!;
  const aTop = Number(a.getAttribute('y'));
  const aBottom = aTop + Number(a.getAttribute('height'));
  const bTop = Number(b.getAttribute('y'));
  const bBottom = bTop + Number(b.getAttribute('height'));
  // Stacking accumulates from the zero baseline upward in dataset order: A
  // (the first dataset, value 10) occupies the segment nearest the
  // baseline — [0, 10] in value-space, i.e. the *bottom* of the stack — and
  // B (value 20) stacks on top of it, occupying [10, 30]. In pixel-space
  // (y grows downward), that means A's *top* edge (value 10) is where B's
  // *bottom* edge (also value 10) sits — not A's bottom (value 0, the very
  // baseline) meeting B's top (value 30, the very top of the stack).
  expect(aTop).to.be.closeTo(bBottom, 0.5);
  expect(aBottom).to.be.greaterThan(aTop); // sanity: A's rect isn't zero/negative height
  expect(bTop).to.be.lessThan(aTop); // B sits above A
});

it('grouped (non-stacked) bars for the same category do not overlap', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['only']}
    .datasets=${[
      { label: 'A', data: [5] },
      { label: 'B', data: [5] },
    ]}
  ></lr-lite-chart>`);
  const rects = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  expect(rects.length).to.equal(2);
  const a = rects[0]!;
  const b = rects[1]!;
  const aLeft = Number(a.getAttribute('x'));
  const aRight = aLeft + Number(a.getAttribute('width'));
  const bLeft = Number(b.getAttribute('x'));
  expect(bLeft).to.be.greaterThan(aLeft);
  expect(aRight).to.be.at.most(bLeft + 0.5);
});

it('renders a line path plus one point per value for type="line"', async () => {
  const el = await mount(html`<lr-lite-chart
    type="line"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(2);
  expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.equal(6);
});

it('falls back to type="bar" for an unrecognized type attribute value', async () => {
  const el = await mount(html`<lr-lite-chart
    type="not-a-real-chart-type"
    .labels=${['A']}
    .datasets=${[{ label: 'S', data: [1] }]}
  ></lr-lite-chart>`);
  expect(el.type).to.equal('bar');
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('[part="line"]').length).to.equal(0);
});

it('skips null values in a line series without throwing, and without a point for them', async () => {
  const el = await mount(html`<lr-lite-chart
    type="line"
    .labels=${['a', 'b', 'c']}
    .datasets=${[{ label: 'A', data: [1, null, 3] }]}
  ></lr-lite-chart>`);
  expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.equal(2);
});

it('emits lr-datum-activate with the right detail on bar click', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  const detailPromise = new Promise<CustomEvent>((resolve) =>
    el.addEventListener('lr-datum-activate', (e) => resolve(e as CustomEvent), { once: true }),
  );
  const rects = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  // Dataset B ('Tue') -> second dataset, index 1.
  rects[3]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const { detail } = await detailPromise;
  expect(detail).to.deep.equal({ kind: 'bar', datasetIndex: 1, index: 1, label: 'Tue', value: 5 });
});

it('emits lr-datum-activate on Enter and Space while a bar is focused, not on other keys', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['only']}
    .datasets=${[{ label: 'A', data: [7] }]}
  ></lr-lite-chart>`);
  const bar = el.shadowRoot!.querySelector('[part="bar"]')! as SVGRectElement;
  let count = 0;
  el.addEventListener('lr-datum-activate', () => count++);

  for (const init of [{ key: 'ArrowRight', altKey: true }, { key: ' ', ctrlKey: true },
    { key: 'Enter', metaKey: true }, { key: 'Enter', isComposing: true }, { key: 'End', keyCode: 229 }]) {
    const key = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    bar.dispatchEvent(key);
    expect(key.defaultPrevented).to.equal(false);
  }
  bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  expect(count).to.equal(0);

  bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(count).to.equal(1);

  bar.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  expect(count).to.equal(2);
});

it('does not rebuild the data-list sentences when an arrow key only moves the active mark', async () => {
  const labels = Array.from({ length: 40 }, (_, index) => `L${index}`);
  const el = await mount(html`<lr-lite-chart type="bar" .labels=${labels} .datasets=${[{ label: 'A', data: labels.map((_, index) => index + 1) }]}></lr-lite-chart>`);
  const original = (el as any).localize.bind(el);
  let summaries = 0;
  (el as any).localize = (key: string, ...rest: unknown[]) => {
    if (key === 'liteChartMarkSummary') summaries += 1;
    return original(key, ...rest);
  };
  el.shadowRoot!.querySelector('[part="bar"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await el.updateComplete;
  expect(summaries).to.be.lessThan(10);
});

it('uses one roving tab stop, arrow/Home/End navigation, and a data-table alternative for multi-series', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  const marks = () => [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  expect(marks().filter((mark) => mark.getAttribute('tabindex') === '0')).to.have.length(1);
  expect(marks().filter((mark) => mark.getAttribute('tabindex') === '-1')).to.have.length(5);

  marks()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await el.updateComplete;
  expect(marks()[1]!.getAttribute('tabindex')).to.equal('0');
  // `focusMark()` delegates announcement to the resulting native focus event,
  // so the live region receives exactly one update. Wait one frame for that
  // announcement to land before reading it.
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const liveRegion = el.shadowRoot!.querySelector('[part="live-region"]') as HTMLElement & { shadowRoot: ShadowRoot };
  expect(liveRegion.shadowRoot.querySelector('[part="region"]')!.textContent).to.contain('2 of 6');

  marks()[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  await el.updateComplete;
  expect(marks()[5]!.getAttribute('tabindex')).to.equal('0');
  marks()[5]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  await el.updateComplete;
  expect(marks()[0]!.getAttribute('tabindex')).to.equal('0');

  // BAR_DATASETS is multi-series, so the screen-reader alternative is the grouped data table
  // (one row per category, one column per series), not the flat single-series data list.
  expect((el.shadowRoot!.querySelector('[part="data-list"]')) == null).to.be.true;
  expect(el.shadowRoot!.querySelectorAll('[part="data-table"] tbody tr')).to.have.length(BAR_LABELS.length);
});

it('leaves the multi-series table unchanged when table formatting and totals are unset', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    stacked
    .labels=${['Q1']}
    .datasets=${[
      { label: 'Revenue', data: [12.5] },
      { label: 'Services', data: [7.5] },
    ]}
  ></lr-lite-chart>`);
  const table = el.shadowRoot!.querySelector('[part="data-table"]')!;
  expect(el.tableCellFormatter).to.equal(undefined);
  expect(el.tableTotals).to.be.false;
  expect([...table.querySelectorAll('thead th')].map((cell) => cell.textContent?.trim())).to.deep.equal([
    'Category',
    'Revenue',
    'Services',
  ]);
  const formatter = new Intl.NumberFormat(resolveLyraLocale(el));
  expect([...table.querySelectorAll('tbody td')].map((cell) => cell.textContent?.trim())).to.deep.equal([
    formatter.format(12.5),
    formatter.format(7.5),
  ]);
});

it('formats every finite multi-series table value with value-cell context', async () => {
  const calls: unknown[] = [];
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['Q1', 'Q2']}
    .datasets=${[
      { label: 'Revenue', data: [12.5, null] },
      { label: 'Services', data: [7.5, Number.NaN] },
    ]}
  ></lr-lite-chart>`);
  el.tableCellFormatter = (value, context) => {
    calls.push({ value, context });
    return `${context.seriesLabel}:${value.toFixed(2)}`;
  };
  await el.updateComplete;

  expect(
    [...el.shadowRoot!.querySelectorAll('[part="data-table"] tbody td')].map((cell) =>
      cell.textContent?.trim(),
    ),
  ).to.deep.equal(['Revenue:12.50', 'Services:7.50', '', '']);
  expect(calls).to.deep.equal([
    {
      value: 12.5,
      context: {
        kind: 'value',
        datasetIndex: 0,
        index: 0,
        label: 'Q1',
        seriesLabel: 'Revenue',
      },
    },
    {
      value: 7.5,
      context: {
        kind: 'value',
        datasetIndex: 1,
        index: 0,
        label: 'Q1',
        seriesLabel: 'Services',
      },
    },
  ]);
});

it('adds localized, formatted row totals only for stacked bar tables when tableTotals is set', async () => {
  const calls: unknown[] = [];
  const el = await mount(html`<lr-lite-chart
    type="bar"
    stacked
    .labels=${['Q1', 'Q2']}
    .datasets=${[
      { label: 'Revenue', data: [12.5, null] },
      { label: 'Services', data: [7.5, null] },
    ]}
    .strings=${{ chartTotal: 'Gesamt' }}
  ></lr-lite-chart>`);
  el.tableTotals = true;
  el.tableCellFormatter = (value, context) => {
    calls.push({ value, context });
    return `${context.kind}:${value.toFixed(2)}`;
  };
  await el.updateComplete;

  const table = el.shadowRoot!.querySelector('[part="data-table"]')!;
  expect([...table.querySelectorAll('thead th')].map((cell) => cell.textContent?.trim())).to.deep.equal([
    'Category',
    'Revenue',
    'Services',
    'Gesamt',
  ]);
  expect([...table.querySelectorAll('tbody tr')].map((row) =>
    [...row.querySelectorAll('td')].map((cell) => cell.textContent?.trim()),
  )).to.deep.equal([
    ['value:12.50', 'value:7.50', 'total:20.00'],
    ['', '', ''],
  ]);
  expect(calls).to.deep.include({
    value: 20,
    context: {
      kind: 'total',
      datasetIndex: null,
      index: 0,
      label: 'Q1',
      seriesLabel: null,
    },
  });

  el.type = 'line';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="data-table"] thead th')).to.have.length(3);
});

it('routes the unified formatter through the multi-series table (value and total cells alike), ahead of tableCellFormatter', async () => {
  const calls: unknown[] = [];
  const el = await mount(html`<lr-lite-chart
    type="bar"
    stacked
    .labels=${['Q1']}
    .datasets=${[
      { label: 'Revenue', data: [12.5] },
      { label: 'Services', data: [7.5] },
    ]}
  ></lr-lite-chart>`);
  el.tableTotals = true;
  el.tableCellFormatter = () => 'must not be reached: formatter takes priority';
  el.formatter = (context) => {
    calls.push(context);
    return `table:${context.value}`;
  };
  await el.updateComplete;

  const cells = [...el.shadowRoot!.querySelectorAll('[part="data-table"] tbody td')].map((cell) =>
    cell.textContent?.trim(),
  );
  expect(cells).to.deep.equal(['table:12.5', 'table:7.5', 'table:20']);
  const tableCalls = calls.filter((call) => (call as { surface: string }).surface === 'table');
  expect(tableCalls, 'a value cell and the total cell must both route through the table surface').to
    .have.lengthOf(3);
  expect(tableCalls).to.deep.include({
    value: 20,
    surface: 'table',
    datasetIndex: undefined,
    index: 0,
    label: 'Q1',
    seriesLabel: undefined,
    statistic: 'total',
    // This chart has one value scale, and naming it is what lets a formatter written against
    // <lr-chart>'s dual-axis context serve both components unchanged.
    axis: 'y',
  });
});

it('emits lr-datum-activate for a line point too, with the same detail shape', async () => {
  const el = await mount(html`<lr-lite-chart
    type="line"
    .labels=${['x']}
    .datasets=${[{ label: 'Series', data: [42] }]}
  ></lr-lite-chart>`);
  const detailPromise = new Promise<CustomEvent>((resolve) =>
    el.addEventListener('lr-datum-activate', (e) => resolve(e as CustomEvent), { once: true }),
  );
  el.shadowRoot!.querySelector('[part="point"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const { detail } = await detailPromise;
  expect(detail).to.deep.equal({ kind: 'point', datasetIndex: 0, index: 0, label: 'x', value: 42 });
});

it('renders no legend by default, and one legend-item per dataset when legend is set', async () => {
  const el = await mount(html`<lr-lite-chart
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  expect((el.shadowRoot!.querySelector('[part="legend"]')) == null).to.be.true;

  el.withLegend = true;
  await el.updateComplete;
  const items = el.shadowRoot!.querySelectorAll('[part="legend-item"]');
  expect(items.length).to.equal(2);
  expect(items[0]!.textContent).to.contain('A');
  expect(items[1]!.textContent).to.contain('B');
});

it('uses a series-provided color for its bar fill, and a default palette color otherwise', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['only']}
    .datasets=${[
      { label: 'Custom', data: [1], color: '#ff0000' },
      { label: 'Default', data: [1] },
    ]}
  ></lr-lite-chart>`);
  const rects = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  expect(rects[0]!.getAttribute('fill')).to.equal('#ff0000');
  expect(rects[1]!.getAttribute('fill')).to.be.a('string').and.not.equal('#ff0000');
});

it('carries every mark colour in a computed `color` so the hover/active mix has a base to read', async () => {
  // The hover and pressed rules mix the mark's own colour toward --lr-color-mix-partner, and CSS
  // cannot read the value of a `fill` presentation attribute -- so each mark mirrors its series
  // colour into `color`, and the stylesheet mixes from currentColor. Drop this and both states
  // silently start mixing the inherited host text colour instead, which is invisible to every
  // other assertion in this file.
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['only']}
    .datasets=${[
      { label: 'Custom', data: [1], color: 'rgb(255, 0, 0)' },
      { label: 'Themed', data: [1] },
    ]}
  ></lr-lite-chart>`);
  const rects = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  expect(rects.length).to.equal(2);
  expect(getComputedStyle(rects[0]!).color).to.equal('rgb(255, 0, 0)');
  // A var()-valued series colour resolves the same way, and differs from the literal above.
  expect(getComputedStyle(rects[1]!).color).to.not.equal('rgb(255, 0, 0)');
  expect(getComputedStyle(rects[1]!).color).to.equal(getComputedStyle(rects[1]!).fill);
});

it('carries a line-chart point colour in `color` too, for the same hover/active mix', async () => {
  const el = await mount(html`<lr-lite-chart
    type="line"
    .labels=${['a', 'b']}
    .datasets=${[{ label: 'Custom', data: [1, 2], color: 'rgb(0, 128, 0)' }]}
  ></lr-lite-chart>`);
  const points = [...el.shadowRoot!.querySelectorAll('[part="point"]')] as SVGCircleElement[];
  expect(points.length).to.equal(2);
  expect(getComputedStyle(points[0]!).color).to.equal('rgb(0, 128, 0)');
});

it('allows the categorical palette to be rethemed through semantic chart color variables', async () => {
  const el = await mount(html`<lr-lite-chart
    style="--lr-chart-color-2: rgb(1 2 3)"
    type="bar"
    .labels=${['only']}
    .datasets=${[
      { label: 'A', data: [1] },
      { label: 'B', data: [1] },
    ]}
  ></lr-lite-chart>`);
  const rects = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  expect(styles.cssText).to.not.match(/--lr-chart-color-1\s*:/);
  expect(rects[1]!.getAttribute('fill')).to.equal(
    'var(--lr-chart-color-2, var(--lr-color-chart-2))',
  );
  expect(getComputedStyle(rects[1]!).fill).to.equal('rgb(1, 2, 3)');
});

it('draws a gridline at the y=0 baseline while the zero baseline is on (the default)', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['only']}
    .datasets=${[{ label: 'A', data: [100] }]}
  ></lr-lite-chart>`);
  // The zero baseline pulls 0 into the domain even though every value is positive
  // and far from 0 — the nice-tick set should therefore include 0.
  const labels = [...el.shadowRoot!.querySelectorAll('[part="axis-label"]')]
    .map((t) => t.textContent)
    .filter((t) => /^-?\d+(\.\d+)?$/.test(t ?? ''));
  expect(labels).to.include('0');
});

it('renders x/y axis titles only when xLabel/yLabel are set', async () => {
  const bare = await mount(html`<lr-lite-chart
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  expect(bare.shadowRoot!.querySelectorAll('[part="axis-title"]').length).to.equal(0);

  const labeled = await mount(html`<lr-lite-chart
    x-label="Day"
    y-label="Count"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  const titles = [...labeled.shadowRoot!.querySelectorAll('[part="axis-title"]')].map((t) => t.textContent);
  expect(titles).to.include('Day');
  expect(titles).to.include('Count');
});

it('handles empty labels/datasets without throwing', async () => {
  const el = await mount(html`<lr-lite-chart></lr-lite-chart>`);
  expect((el.shadowRoot!.querySelector('svg')) != null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(0);
});

it('sets an aria-label on the svg from the dataset labels (role=group, not img, since bars/points inside are independently focusable)', async () => {
  const el = await mount(html`<lr-lite-chart
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  const svg = el.shadowRoot!.querySelector('svg')!;
  expect(svg.getAttribute('role')).to.equal('group');
  expect(svg.getAttribute('aria-label')).to.equal(
    new Intl.ListFormat(resolveLyraLocale(el), { type: 'conjunction' }).format(['A', 'B']),
  );
});

it('is accessible', async () => {
  const el = await mount(html`<lr-lite-chart
    with-legend
    x-label="Day"
    y-label="Count"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  await expect(el).to.be.accessible();
});

it('renders the legend with just the label when legendText is unset (unchanged default)', async () => {
  const el = await mount(html`<lr-lite-chart
    with-legend
    type="bar"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  const items = [...el.shadowRoot!.querySelectorAll('[part="legend-item"]')];
  expect(items.map((i) => i.textContent!.trim())).to.deep.equal(['A', 'B']);
  expect((el.shadowRoot!.querySelector('[part="legend-text"]')) == null).to.be.true;
});

it('appends legendText output next to each series label when set', async () => {
  const el = await mount(html`<lr-lite-chart
    with-legend
    type="bar"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
    .legendText=${(label: string, datasetIndex: number) => ` (${label}:${datasetIndex})`}
  ></lr-lite-chart>`);
  const texts = [...el.shadowRoot!.querySelectorAll('[part="legend-text"]')].map((n) => n.textContent);
  expect(texts).to.deep.equal([' (A:0)', ' (B:1)']);
});

it('sums only the finite values of a series into the legend total, skipping null/non-finite entries', async () => {
  const el = await mount(html`<lr-lite-chart
    with-legend
    type="bar"
    .labels=${['a', 'b', 'c']}
    .datasets=${[{ label: 'A', data: [2, null, 3] }]}
  ></lr-lite-chart>`);
  const totals: unknown[] = [];
  el.formatter = ({ value, surface }) => {
    if (surface === 'legend') totals.push(value);
    return `${surface}:${value}`;
  };
  await el.updateComplete;
  expect(totals).to.deep.equal([5]);
});

it('uses tickFormat for y-axis labels when provided', async () => {
  const el = await mount(html`<lr-lite-chart
    .labels=${['a', 'b']}
    .datasets=${[{ label: 'S', data: [10, 20] }]}
    .tickFormat=${(v: number) => `$${v.toFixed(2)}`}
  ></lr-lite-chart>`);
  const labels = Array.from(el.shadowRoot!.querySelectorAll('[part="axis-label"]')).map(
    (n) => n.textContent,
  );
  expect(labels.some((t) => t?.startsWith('$'))).to.be.true;
});

it('hands a custom tick formatter values on the step grid, without float noise', async () => {
  const seen: number[] = [];
  await mount(html`<lr-lite-chart
    .labels=${['a', 'b', 'c']}
    .datasets=${[{ label: 'S', data: [0.05, 0.27, 0.3] }]}
    .tickFormat=${(v: number) => {
      seen.push(v);
      return String(v);
    }}
  ></lr-lite-chart>`);
  expect(seen.length).to.be.greaterThan(2);
  expect(seen.filter((value) => String(value).length > 6).map(String)).to.deep.equal([]);
  expect(new Set(seen.map(String)).size, 'no duplicated tick from a noisy upper bound').to.equal(
    new Set(seen.map((value) => value.toFixed(6))).size,
  );
});

it('falls back to the default nice-number formatter without tickFormat', async () => {
  const el = await mount(html`<lr-lite-chart
    .labels=${['a', 'b']}
    .datasets=${[{ label: 'S', data: [10, 20] }]}
  ></lr-lite-chart>`);
  const labels = Array.from(el.shadowRoot!.querySelectorAll('[part="axis-label"]')).map(
    (n) => n.textContent,
  );
  expect(labels.some((t) => t?.startsWith('$'))).to.be.false;
});

it('renders the same data again safely when an update has no changed properties', async () => {
  const el = (await fixture(html`<lr-lite-chart
    .labels=${['a', 'b']}
    .datasets=${[{ label: 'S', data: [10, 20] }]}
  ></lr-lite-chart>`)) as LyraLiteChart;
  await el.updateComplete;
  const before = el.shadowRoot!.innerHTML;
  el.requestUpdate();
  await el.updateComplete;
  expect(el.shadowRoot!.innerHTML).to.equal(before);
});
