import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { LyraLiteChart } from '../../lr-lite-chart.js';
import { styles } from './lite-chart.styles.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { resolveLyraLocale } from '../../../localization.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { mount, categoryAxisLabels, type TextBox, textGeometryBox, valueAxisLabels, BAR_LABELS, BAR_DATASETS } from '../../../../test/lite-chart-fixtures.js';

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

it('emits lr-point-activate with the right detail on bar click', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  const detailPromise = new Promise<CustomEvent>((resolve) =>
    el.addEventListener('lr-point-activate', (e) => resolve(e as CustomEvent), { once: true }),
  );
  const rects = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  // Dataset B ('Tue') -> second dataset, index 1.
  rects[3]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const { detail } = await detailPromise;
  expect(detail).to.deep.equal({ datasetIndex: 1, index: 1, label: 'Tue', value: 5 });
});

it('emits lr-point-activate on Enter and Space while a bar is focused, not on other keys', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['only']}
    .datasets=${[{ label: 'A', data: [7] }]}
  ></lr-lite-chart>`);
  const bar = el.shadowRoot!.querySelector('[part="bar"]')! as SVGRectElement;
  let count = 0;
  el.addEventListener('lr-point-activate', () => count++);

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

it('emits lr-point-activate for a line point too, with the same detail shape', async () => {
  const el = await mount(html`<lr-lite-chart
    type="line"
    .labels=${['x']}
    .datasets=${[{ label: 'Series', data: [42] }]}
  ></lr-lite-chart>`);
  const detailPromise = new Promise<CustomEvent>((resolve) =>
    el.addEventListener('lr-point-activate', (e) => resolve(e as CustomEvent), { once: true }),
  );
  el.shadowRoot!.querySelector('[part="point"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const { detail } = await detailPromise;
  expect(detail).to.deep.equal({ datasetIndex: 0, index: 0, label: 'x', value: 42 });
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

it('re-renders when the tick formatter callback is replaced by reference', async () => {
  const first = (value: number) => `first-${value}`;
  const second = (value: number) => `second-${value}`;
  const el = await mount(html`<lr-lite-chart
    .labels=${['a', 'b']}
    .datasets=${[{ label: 'S', data: [10, 20] }]}
    .tickFormat=${first}
  ></lr-lite-chart>`);

  expect(el.shadowRoot!.textContent).to.include('first-');
  el.tickFormat = second;
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.include('second-');
  expect(el.shadowRoot!.textContent).to.not.include('first-');
});

it('re-renders when the bar position callback is replaced by reference', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${['a']}
    .datasets=${[{ label: 'S', data: [10] }]}
    .barX=${() => 40}
  ></lr-lite-chart>`);

  const before = Number(el.shadowRoot!.querySelector('[part="bar"]')!.getAttribute('x'));
  el.barX = () => 140;
  await el.updateComplete;
  const after = Number(el.shadowRoot!.querySelector('[part="bar"]')!.getAttribute('x'));
  expect(after).to.not.equal(before);
});

it('draws a bar from the axis lo, not the domain zero, without the zero baseline', async () => {
  const el = (await fixture(
    // This property binding exercises the same branch as the explicit
    // `without-zero-baseline` attribute covered above.
    html`<lr-lite-chart type="bar" .withoutZeroBaseline=${true} .labels=${['a']} .datasets=${[{ label: 's', data: [95] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  el.style.setProperty('--lr-chart-height', '200px');
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 400;
  (el as unknown as { plotHeight: number }).plotHeight = 200;
  await el.updateComplete;
  const rect = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  const y = Number(rect.getAttribute('y'));
  const height = Number(rect.getAttribute('height'));
  // The bar's bottom edge (y + height) must sit at the plot's own bottom
  // edge (the axis lo), not overshoot past it.
  const plotBottom = 8 + (200 - 8 - 20); // PAD_TOP + plotH, mirrors render()'s own math
  expect(y + height).to.be.at.most(plotBottom + 0.5);
});

it('draws a bar from the axis hi, not the domain zero, without the zero baseline when every value is negative', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" .withoutZeroBaseline=${true} .labels=${['a']} .datasets=${[{ label: 's', data: [-95] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 400;
  (el as unknown as { plotHeight: number }).plotHeight = 200;
  await el.updateComplete;
  const rect = el.shadowRoot!.querySelector('[part="bar"]') as SVGRectElement;
  const y = Number(rect.getAttribute('y'));
  // The bar's top edge (y) must sit at the plot's own top edge (the axis
  // hi, which is negative and close to -95 here), not overshoot above it
  // into negative/off-plot territory the way clamping to a literal 0
  // baseline would (0 is way above this all-negative domain's hi).
  const plotTop = 8; // PAD_TOP, mirrors render()'s own math
  expect(y).to.be.at.least(plotTop - 0.5);
});

it('centers each category label on its own bar group instead of a line-endpoint position', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="bar" .labels=${['x', 'y', 'z']} .datasets=${[{ label: 's', data: [1, 2, 3] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const bars = Array.from(el.shadowRoot!.querySelectorAll('[part="bar"]')) as SVGRectElement[];
  const labels = Array.from(el.shadowRoot!.querySelectorAll('[part="axis-label"]')).filter(
    (n) => !n.hasAttribute('y1'), // exclude gridline text reuse if any
  ) as SVGTextElement[];
  const firstBarCenter = Number(bars[0]!.getAttribute('x')) + Number(bars[0]!.getAttribute('width')) / 2;
  const firstLabelX = Number(labels.find((l) => l.textContent === 'x')!.getAttribute('x'));
  expect(Math.abs(firstBarCenter - firstLabelX)).to.be.lessThan(1);
});

it('breaks the line at a null value instead of bridging across it', async () => {
  const el = (await fixture(
    html`<lr-lite-chart type="line" .labels=${['a', 'b', 'c']} .datasets=${[{ label: 's', data: [1, null, 3] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]') as SVGPathElement;
  // Two "M" (moveto) commands means two disjoint segments -- a single M
  // followed by only L commands would mean the null was bridged.
  expect((path.getAttribute('d')!.match(/M/g) ?? []).length).to.equal(2);
});

it('breaks the line at multiple disjoint null gaps, producing one M per segment', async () => {
  const el = (await fixture(
    html`<lr-lite-chart
      type="line"
      .labels=${['a', 'b', 'c', 'd', 'e']}
      .datasets=${[{ label: 's', data: [1, null, 3, null, 5] }]}
    ></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]') as SVGPathElement;
  // Three disjoint single-point segments -> three M commands, zero L commands
  // (a lone point can't have a line drawn to/from it).
  const d = path.getAttribute('d')!;
  expect((d.match(/M/g) ?? []).length).to.equal(3);
  expect((d.match(/L/g) ?? []).length).to.equal(0);
});

it('renders no invalid/NaN geometry when every value is non-finite', async () => {
  const el = await mount(
    html`<lr-lite-chart type="line" .labels=${['a']} .datasets=${[{ label: 's', data: [NaN] }]}></lr-lite-chart>`,
  );
  const path = el.shadowRoot!.querySelector('[part="line"]') as SVGPathElement;
  expect(path.getAttribute('d') ?? '').to.not.include('NaN');
});

it('excludes a non-finite (Infinity/NaN) value from the line path and its points, same as null', async () => {
  const el = (await fixture(
    html`<lr-lite-chart
      type="line"
      .labels=${['a', 'b', 'c']}
      .datasets=${[{ label: 's', data: [1, Infinity, 3] }]}
    ></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const path = el.shadowRoot!.querySelector('[part="line"]') as SVGPathElement;
  const d = path.getAttribute('d')!;
  expect(d).to.not.include('Infinity');
  expect((d.match(/M/g) ?? []).length).to.equal(2);
  expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.equal(2);
});

it('excludes a non-finite (NaN) bar value, same as null, without throwing', async () => {
  const el = (await fixture(
    html`<lr-lite-chart
      type="bar"
      .labels=${['a', 'b']}
      .datasets=${[{ label: 's', data: [NaN, 4] }]}
    ></lr-lite-chart>`,
  )) as LyraLiteChart;
  (el as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
  (el as unknown as { plotHeight: number }).plotHeight = 150;
  await el.updateComplete;
  const rects = el.shadowRoot!.querySelectorAll('[part="bar"]');
  expect(rects.length).to.equal(1);
});

it('withholds fit-mode geometry until its first ResizeObserver measurement', async () => {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class FakeResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      callbacks.push(callback);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
    FakeResizeObserver as unknown as typeof ResizeObserver;

  try {
    const el = (await fixture(
      html`<lr-lite-chart
        type="bar"
        style="width: 320px"
        .labels=${['a', 'b']}
        .datasets=${[{ label: 's', data: [1, 2] }]}
      ></lr-lite-chart>`,
    )) as LyraLiteChart;
    await el.updateComplete;

    expect(callbacks.length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="grid-line"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="axis-label"]').length).to.equal(0);

    callbacks[0]!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 320, blockSize: 280 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg');
    expect(svg?.getAttribute('viewBox')).to.equal('0 0 320 280');
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('[part="grid-line"]').length).to.be.greaterThan(0);
    expect(categoryAxisLabels(el).length).to.equal(2);
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = OriginalRO;
  }
});

it('keeps the hydrated fallback nodes until fit measurement has a usable size', async () => {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class FakeResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      callbacks.push(callback);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
    FakeResizeObserver as unknown as typeof ResizeObserver;

  try {
    const host = (await fixture(html`<div></div>`)) as HTMLDivElement;
    const el = document.createElement('lr-lite-chart') as LyraLiteChart;
    el.labels = ['a', 'b'];
    el.datasets = [{ label: 's', data: [1, 2] }];
    // An already-open shadow root is the parser-visible signal that LyraElement uses for a
    // declarative-shadow-DOM hydration mount.
    el.attachShadow({ mode: 'open' });
    host.append(el);
    await el.updateComplete;

    expect(callbacks.length).to.equal(1);
    expect(el.shadowRoot!.querySelector('svg')?.getAttribute('viewBox')).to.equal('0 0 400 200');
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]')).to.have.length(2);
    expect(el.shadowRoot!.querySelectorAll('[part="grid-line"]')).to.have.length.greaterThan(0);

    const [bar] = el.shadowRoot!.querySelectorAll('[part="bar"]');
    const [tick] = el.shadowRoot!.querySelectorAll('[part="axis-label"][data-axis="y"]');
    const chart = el as unknown as { fitMeasurementAvailable: boolean };
    await waitUntil(() => chart.fitMeasurementAvailable, 'the browser measurement seed ran');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="bar"]') === bar).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="axis-label"][data-axis="y"]') === tick).to.equal(true);

    callbacks[0]!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 0, blockSize: 280 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="bar"]') === bar).to.equal(true);

    callbacks[0]!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 320, blockSize: 280 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('svg')?.getAttribute('viewBox')).to.equal('0 0 320 280');
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]')).to.have.length(2);
    expect(el.shadowRoot!.querySelector('[part="bar"]') === bar).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="axis-label"][data-axis="y"]') === tick).to.equal(true);
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = OriginalRO;
  }
});

it('fits axis titles/category labels only once per ResizeObserver delivery, from updated() after Lit re-renders — not a second, redundant pass against the still-stale pre-render geometry inside the callback itself', async () => {
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class FakeResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      callbacks.push(callback);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
    FakeResizeObserver as unknown as typeof ResizeObserver;

  try {
    const el = (await fixture(
      html`<lr-lite-chart
        type="bar"
        style="width: 320px"
        y-label="Revenue"
        .labels=${['a', 'b']}
        .datasets=${[{ label: 's', data: [1, 2] }]}
      ></lr-lite-chart>`,
    )) as LyraLiteChart;
    await el.updateComplete;
    // First delivery only escapes `awaitingFitMeasurement()` (no axis-title exists yet to fit
    // against) — settle it before spying so the spy only observes the SECOND delivery, the one
    // that fits real, already-rendered axis-title geometry.
    callbacks[0]!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 320, blockSize: 280 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="axis-title"]')).to.exist;

    const priv = el as unknown as Record<string, (() => void) | undefined>;
    const originalFitAxisTitles = (priv['fitAxisTitles'] as () => void).bind(el);
    const originalFitCategoryLabels = (priv['fitCategoryLabels'] as () => void).bind(el);
    let axisTitleCalls = 0;
    let categoryLabelCalls = 0;
    priv['fitAxisTitles'] = () => {
      axisTitleCalls++;
      originalFitAxisTitles();
    };
    priv['fitCategoryLabels'] = () => {
      categoryLabelCalls++;
      originalFitCategoryLabels();
    };

    callbacks[0]!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 200, blockSize: 150 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;

    // updated() (which runs once Lit has re-rendered `data-title-extent` against the real new
    // plotWidth/plotHeight) always fits exactly once per delivery. A second, synchronous call
    // from inside the ResizeObserver callback itself -- before that re-render lands -- would
    // measure against the previous frame's still-stale geometry and is pure redundant work.
    expect(axisTitleCalls).to.equal(1);
    expect(categoryLabelCalls).to.equal(1);
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = OriginalRO;
  }
});

it('re-arms the ResizeObserver on reconnect after a disconnect, so a resize still triggers a re-render', async () => {
  // A real browser's ResizeObserver notification timing across a
  // synchronous disconnect+reconnect is inherently racy in headless test
  // runs (the entry delivery is scheduled by the UA, not deterministic
  // microtask ordering), so this spies on the real ResizeObserver
  // constructor/observe instead of waiting on real layout timing -- it
  // still exercises the real class (via `extends`), just records calls.
  const observeCalls: Element[] = [];
  const callbacks: ResizeObserverCallback[] = [];
  const OriginalRO = window.ResizeObserver;
  class SpyResizeObserver extends OriginalRO {
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      callbacks.push(callback);
    }
    override observe(target: Element, options?: ResizeObserverOptions): void {
      observeCalls.push(target);
      super.observe(target, options);
    }
  }
  (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = SpyResizeObserver;

  try {
    const el = (await fixture(
      html`<lr-lite-chart type="bar" .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`,
    )) as LyraLiteChart;
    const svgEl = el.shadowRoot!.querySelector('svg')!;

    // First mount: connectedCallback() cannot create the observer while svgEl is still absent, so
    // firstUpdated() creates and arms it -- exactly one observe() call, on the real <svg>.
    expect(observeCalls.length).to.equal(1);
    expect((observeCalls[0]) === (svgEl)).to.equal(true);

    const parent = el.parentNode!;
    parent.removeChild(el);
    // A genuine disconnect disconnects the old observer a microtask later; a same-task move keeps it.
    await new Promise((resolve) => setTimeout(resolve, 0));
    parent.appendChild(el); // connectedCallback() re-creates + re-observes

    // Re-arming on reconnect: a *second* observe() call, still targeting the
    // same underlying <svg> (Lit's shadow root/DOM survives a disconnect, so
    // svgEl is already populated by the time connectedCallback() runs here --
    // unlike on first mount).
    expect(observeCalls.length).to.equal(2);
    expect((observeCalls[1]) === (svgEl)).to.equal(true);

    // Prove it's not just "observe() was called" theater: feed the *new*
    // (post-reconnect) observer's callback a synthetic resize entry, the way
    // the browser would after a real layout change, and confirm it actually
    // re-renders (plotWidth/plotHeight update, moving the viewBox).
    const viewBoxBefore = svgEl.getAttribute('viewBox');
    const latestCallback = callbacks[callbacks.length - 1];
    latestCallback!(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 321, blockSize: 123 }] } as unknown as ResizeObserverEntry],
      new OriginalRO(() => {}),
    );
    await el.updateComplete;
    const viewBoxAfter = el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox');
    expect(viewBoxAfter).to.equal('0 0 321 123');
    expect(viewBoxAfter).to.not.equal(viewBoxBefore);
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = OriginalRO;
  }
});

it('armResizeObserver() is a no-op when called again for the same already-armed document/target (e.g. a duplicate connectedCallback)', async () => {
  const el = await mount(html`<lr-lite-chart .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`);
  const priv = el as unknown as { resizeObserver?: ResizeObserver };
  const before = priv.resizeObserver;
  expect(before).to.exist;
  // Still connected, same document, same <svg> target -- connectedCallback() (which calls
  // armResizeObserver()) firing again must recognize the existing observer instead of tearing it
  // down and recreating it.
  el.connectedCallback();
  expect(priv.resizeObserver).to.equal(before);
});

it('tolerates a realm with no ResizeObserver constructor instead of throwing', async () => {
  const OriginalRO = window.ResizeObserver;
  (window as unknown as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver = undefined;
  try {
    const el = (await fixture(
      html`<lr-lite-chart .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`,
    )) as LyraLiteChart;
    await el.updateComplete;
    expect((el as unknown as { resizeObserver?: ResizeObserver }).resizeObserver).to.be.undefined;
    expect(el.shadowRoot!.querySelector('svg')?.getAttribute('viewBox')).to.equal('0 0 400 200');
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(1);
  } finally {
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = OriginalRO;
  }
});

it('constructs its resize observer in the adopted owner realm and ignores its stale callback', async () => {
  const el = (await fixture(
    html`<lr-lite-chart .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`,
  )) as LyraLiteChart;
  await el.updateComplete;
  el.remove();
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument;
  const frameWindow = iframe.contentWindow;
  if (!frameDocument || !frameWindow) {
    iframe.remove();
    throw new Error('The iframe realm was unavailable.');
  }
  const originalResizeObserver = frameWindow.ResizeObserver;
  let chartCallback: ResizeObserverCallback | undefined;
  let disconnects = 0;
  class OwnerResizeObserver implements ResizeObserver {
    private readonly callback: ResizeObserverCallback;
    private observesChart = false;
    constructor(callback: ResizeObserverCallback) { this.callback = callback; }
    observe(target: Element): void {
      if (target === el.shadowRoot!.querySelector('svg')) {
        this.observesChart = true;
        chartCallback = this.callback;
      }
    }
    unobserve(): void {}
    disconnect(): void { if (this.observesChart) disconnects += 1; }
  }
  frameWindow.ResizeObserver = OwnerResizeObserver;

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    expect(chartCallback, 'the adopted owner constructs and arms the chart observer').to.be.a('function');
    const before = el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox');
    const staleCallback = chartCallback!;

    document.adoptNode(el);
    expect(disconnects, 'adoption disconnects the previous realm observer').to.equal(1);
    staleCallback(
      [{ target: el.shadowRoot!.querySelector('svg')!, contentBoxSize: [{ inlineSize: 999, blockSize: 777 }] } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox'),
      'the stale callback cannot update adopted chart geometry',
    ).to.equal(before);
  } finally {
    frameWindow.ResizeObserver = originalResizeObserver;
    if (el.ownerDocument !== document) document.adoptNode(el);
    el.remove();
    iframe.remove();
  }
});

// --- layout="scroll" -------------------------------------------------------

it('layout="scroll" gives every bar a fixed width and lets the plot exceed the host width via horizontal scroll', async () => {
  const labels = Array.from({ length: 30 }, (_, i) => `C${i}`);
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    style="width: 120px"
    .labels=${labels}
    .datasets=${[{ label: 'S', data: labels.map((_, i) => i + 1) }]}
  ></lr-lite-chart>`);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const svgEl = el.shadowRoot!.querySelector('svg')!;
  expect(getComputedStyle(base).overflowX).to.equal('auto');
  const hostWidth = el.getBoundingClientRect().width;
  const svgWidth = svgEl.getBoundingClientRect().width;
  expect(hostWidth).to.be.closeTo(120, 2);
  // 30 categories * the default 32px barWidth alone is already ~960px, far
  // past the 120px host -- proves the plot isn't squeezed to fit.
  expect(svgWidth).to.be.greaterThan(hostWidth + 100);
  const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  expect(bars.length).to.equal(30);
  // Single dataset: bar width = slot(32) * (1 - BAR_GROUP_GAP(0.2)) = 25.6.
  expect(Number(bars[0]!.getAttribute('width'))).to.be.closeTo(25.6, 0.5);
});

it('barWidth (attribute "bar-width") sets the fixed per-bar width used by layout="scroll"', async () => {
  const labels = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    bar-width="50"
    style="width: 80px"
    .labels=${labels}
    .datasets=${[{ label: 'S', data: labels.map(() => 1) }]}
  ></lr-lite-chart>`);
  const svgEl = el.shadowRoot!.querySelector('svg')!;
  const viewBoxW = Number(svgEl.getAttribute('viewBox')!.split(' ')[2]);
  // w = plotX(36, no yLabel) + n(8)*barWidth(50) + PAD_RIGHT(8) = 444.
  expect(viewBoxW).to.be.closeTo(444, 0.5);
});

it('falls back to the 32px default barWidth when the bar-width attribute is non-finite, instead of a NaN slot width', async () => {
  const labels = ['a', 'b'];
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    bar-width="not-a-number"
    style="width: 80px"
    .labels=${labels}
    .datasets=${[{ label: 'S', data: labels.map(() => 1) }]}
  ></lr-lite-chart>`);
  const svgEl = el.shadowRoot!.querySelector('svg')!;
  const viewBoxW = Number(svgEl.getAttribute('viewBox')!.split(' ')[2]);
  // w = plotX(36, no yLabel) + n(2)*barWidth(32, the default fallback) + PAD_RIGHT(8) = 108.
  expect(viewBoxW).to.be.closeTo(108, 0.5);
  expect(svgEl.getAttribute('viewBox')).to.not.contain('NaN');
});

it('clamps a negative barWidth to 0 instead of a negative slot width, without throwing', async () => {
  const labels = ['a', 'b'];
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    style="width: 80px"
    .labels=${labels}
    .datasets=${[{ label: 'S', data: labels.map(() => 1) }]}
  ></lr-lite-chart>`);
  el.barWidth = -10;
  await el.updateComplete;
  const svgEl = el.shadowRoot!.querySelector('svg')!;
  const viewBoxW = Number(svgEl.getAttribute('viewBox')!.split(' ')[2]);
  // w = plotX(36) + n(2)*barWidth(clamped to 0) + PAD_RIGHT(8) = 44.
  expect(viewBoxW).to.be.closeTo(44, 0.5);
  const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  for (const bar of bars) {
    expect(Number(bar.getAttribute('width'))).to.be.at.least(0);
    expect(bar.getAttribute('width')).to.not.contain('NaN');
  }
});

it('caps an extreme finite scroll barWidth before it reaches SVG viewBox or inline-size', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    .barWidth=${Number.MAX_VALUE}
    .labels=${['first', 'last']}
    .datasets=${[{ label: 'S', data: [1, 2] }]}
  ></lr-lite-chart>`);
  const svg = el.shadowRoot!.querySelector('svg')!;
  const viewBox = svg.getAttribute('viewBox')!;
  const inlineSize = svg.getAttribute('style')!;
  expect(viewBox).to.not.match(/(?:NaN|Infinity)/);
  expect(inlineSize).to.not.match(/(?:NaN|Infinity)/);
  expect(Number(viewBox.split(' ')[2])).to.be.at.most(1_000_000 + 36 + 8);
});

it('keeps bars and their axis labels aligned in layout="scroll" (no drift between the two width models)', async () => {
  const labels = ['x', 'y', 'z', 'w', 'v'];
  const el = await mount(html`<lr-lite-chart
    type="bar"
    layout="scroll"
    style="width: 60px"
    .labels=${labels}
    .datasets=${[{ label: 's', data: [1, 2, 3, 4, 5] }]}
  ></lr-lite-chart>`);
  const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGRectElement[];
  const axisLabels = [...categoryAxisLabels(el)] as SVGTextElement[];
  const firstBarCenter = Number(bars[0]!.getAttribute('x')) + Number(bars[0]!.getAttribute('width')) / 2;
  const firstLabelX = Number(axisLabels.find((l) => l.textContent === 'x')!.getAttribute('x'));
  expect(Math.abs(firstBarCenter - firstLabelX)).to.be.lessThan(1);
});

it('layout="fit" (the default) leaves the svg without an inline width override and the base container non-scrollable, unchanged from before layout existed', async () => {
  const el = await mount(html`<lr-lite-chart
    type="bar"
    .labels=${BAR_LABELS}
    .datasets=${BAR_DATASETS}
  ></lr-lite-chart>`);
  expect(el.layout).to.equal('fit');
  expect(el.getAttribute('layout')).to.equal('fit'); // reflected attribute
  const svgEl = el.shadowRoot!.querySelector('svg')!;
  expect(svgEl.hasAttribute('style')).to.be.false;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(getComputedStyle(base).overflowX).to.equal('visible');
});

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
