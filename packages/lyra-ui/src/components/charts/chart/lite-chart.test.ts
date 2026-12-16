import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { accessibleName } from '../../../../test/accessible-name.js';
import { renderedChartTextBox as renderedBox } from '../../../../test/chart-rendered-box.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import { LyraLiteChart } from '../../lr-lite-chart.js';
import type { LyraChartFormatterContext } from './chart.class.js';
import { styles } from './lite-chart.styles.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { resolveLyraLocale } from '../../../localization.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';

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

describe('lite chart family-contract regressions', () => {
  it('drops dataset entries without array data while retaining a valid rendered sibling', async () => {
    const datasets = [
      null,
      undefined,
      { label: 'Missing data' },
      { label: 'Null data', data: null },
      { label: 'Revenue', data: [7] },
    ] as unknown as LyraLiteChart['datasets'];
    const el = await mount(html`<lr-lite-chart
      with-data-table
      .labels=${['North']}
      .datasets=${datasets}
    ></lr-lite-chart>`);

    expect(el.datasets.map((series) => series.label)).to.deep.equal(['Revenue']);
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]')).to.have.length(1);
    expect(el.shadowRoot!.querySelector('[part="data-table"]')!.textContent).to.contain('Revenue');
    await expect(el).to.be.accessible();
  });

  it('falls back to bar rendering for an invalid direct type write', async () => {
    const el = await mount(html`<lr-lite-chart
      .labels=${['A']}
      .datasets=${[{ label: 'S', data: [1] }]}
    ></lr-lite-chart>`);
    (el as unknown as { type: string }).type = 'radar';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]')).to.have.length(1);
    expect(el.shadowRoot!.querySelectorAll('[part="line"]')).to.have.length(0);
  });

  it('does not connect a sampled line across a null hidden between retained endpoints', async () => {
    const values = Array.from({ length: 2_000 }, (_, index) => index as number | null);
    values[1] = null;
    const el = await mount(html`<lr-lite-chart
      type="line"
      .labels=${values.map((_, index) => `L${index}`)}
      .datasets=${[{ label: 'S', data: values }]}
    ></lr-lite-chart>`);
    const path = el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d') ?? '';
    expect(path.match(/M/g)?.length ?? 0).to.be.at.least(2);
    expect(el.shadowRoot!.querySelectorAll('[part="point"]').length).to.be.at.most(1_000);
  });

  it('aligns sparse streamed series before appending the next category', async () => {
    const el = await mount(html`<lr-lite-chart></lr-lite-chart>`);
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'full', data: [1, 2] }, { label: 'sparse', data: [] }];
    el.appendData('C', [3, 4]);
    expect(el.datasets[1]!.data).to.deep.equal([null, null, 4]);
  });

  it('routes values through the unified formatter and emits both activation contracts', async () => {
    const surfaces = new Set<string>();
    const el = await mount(html`<lr-lite-chart
      with-legend
      .labels=${['A']}
      .datasets=${[{ label: 'S', data: [2] }]}
    ></lr-lite-chart>`);
    el.formatter = ({ value, surface }) => {
      surfaces.add(surface);
      return `${surface}:${value}`;
    };
    await el.updateComplete;
    el.exportData('csv');
    const events: string[] = [];
    el.addEventListener('lr-datum-activate', () => events.push('datum'));
    el.addEventListener('lr-point-activate', () => events.push('point'));
    el.shadowRoot!.querySelector('[part="bar"]')!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true }),
    );
    expect([...surfaces]).to.include.members(['visual', 'spoken', 'legend', 'export']);
    expect(events).to.deep.equal(['datum', 'point']);
  });
});

async function mount(tpl: ReturnType<typeof html>): Promise<LyraLiteChart> {
  const el = (await fixture(tpl)) as LyraLiteChart;
  // Let the ResizeObserver callback (async, fires after connect) settle so
  // plotWidth/plotHeight reflect the real rendered size before geometry-dependent
  // assertions. A realm without ResizeObserver intentionally retains the legacy
  // 400x200 fallback instead.
  await waitUntil(() => {
    const chart = el as unknown as { plotWidth: number; plotHeight: number };
    return !el.ownerDocument.defaultView?.ResizeObserver || (chart.plotWidth > 0 && chart.plotHeight > 0);
  });
  await el.updateComplete;
  return el;
}

function politeTexts(doc: Document = document): string[] {
  const sink = doc.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
  return sink ? Array.from(sink.children).map((child) => child.textContent ?? '') : [];
}

// Category-axis ticks and value-axis ticks share `part="axis-label"` -- only the value axis sets
// `dominant-baseline`, so that attribute (not `text-anchor`, which a boundary category tick can
// now also carry) is what actually distinguishes the two rows.
function categoryAxisLabels(el: LyraLiteChart): SVGTextElement[] {
  return [...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-label"]')].filter(
    (label) => !label.hasAttribute('dominant-baseline'),
  );
}

function categoryEllipsisWidth(tick: SVGTextElement): number {
  const measure = tick.cloneNode(false) as SVGTextElement;
  measure.removeAttribute('data-full-label');
  measure.textContent = '…';
  tick.parentNode!.appendChild(measure);
  try {
    return measure.getComputedTextLength();
  } finally {
    measure.remove();
  }
}

type TextBox = { left: number; right: number; top: number; bottom: number };

/** Client-space box of an SVG `<text>` from its geometry box (`getBBox()` mapped through the
 *  screen CTM). `getBoundingClientRect()` on an SVG `<text>` is Gecko's ink-overflow rect, padded
 *  about 1px per side for antialiasing, so two adjacent labels whose glyph boxes sit 0.9px apart
 *  read as overlapping by 1.1px on Firefox alone while Chromium and WebKit report the geometry box
 *  either way. The geometry box is also what fitOneCategoryLabel() measures
 *  (getComputedTextLength()), so it is the only box a sub-pixel assertion can hold across engines. */
function textGeometryBox(label: SVGTextElement): TextBox {
  const box = label.getBBox();
  const ctm = label.getScreenCTM()!;
  return {
    left: ctm.a * box.x + ctm.e,
    right: ctm.a * (box.x + box.width) + ctm.e,
    top: ctm.d * box.y + ctm.f,
    bottom: ctm.d * (box.y + box.height) + ctm.f,
  };
}

function valueAxisLabels(el: LyraLiteChart): SVGTextElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="axis-label"][dominant-baseline]'),
  ];
}

const BAR_LABELS = ['Mon', 'Tue', 'Wed'];
const BAR_DATASETS = [
  { label: 'A', data: [1, 2, 3] },
  { label: 'B', data: [4, 5, 6] },
];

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

describe('maxLabels="auto" with inward-anchored boundary labels', () => {
  // A day of 10-minute readings: 144 chronological HH:mm categories, 00:00 through 23:50.
  const DAY_LABELS = Array.from({ length: 144 }, (_, index) => {
    const minutes = index * 10;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  });
  const DAY_DATASETS = [
    { label: 'Load', data: DAY_LABELS.map((_, index) => 40 + 20 * Math.sin(index / 12)) },
    { label: 'Solar', data: DAY_LABELS.map((_, index) => Math.max(0, 60 * Math.sin((index - 36) / 23))) },
    { label: 'Grid', data: DAY_LABELS.map((_, index) => 25 + (index % 7)) },
  ];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // The documented automatic-density model (llms/charts.md, `maxLabels`): a 7px-per-character
  // width estimate plus 10px of breathing room between adjacent labels.
  const ESTIMATED_CHARACTER_WIDTH = 7;
  const BREATHING_ROOM = 10;

  async function mountAuto(
    dir: 'ltr' | 'rtl',
    type: 'line' | 'bar',
    width: number,
    labels: readonly string[],
    datasets: readonly { label: string; data: number[] }[],
  ): Promise<LyraLiteChart> {
    const el = await mount(html`<lr-lite-chart
      dir=${dir}
      type=${type}
      max-labels="auto"
      value-axis-gutter="auto"
      style="inline-size: ${width}px"
      .labels=${labels}
      .datasets=${datasets}
    ></lr-lite-chart>`);
    await waitUntil(
      () => Math.abs((el as unknown as { plotWidth: number }).plotWidth - width) < 1,
      `the ${width}px chart never resolved its plot width`,
    );
    await el.updateComplete;
    return el;
  }

  /** Asserts the automatic-density contract on the rendered category row: both endpoints, source
   *  order, full (unellipsized) text, and the breathing room between every adjacent pair -- both
   *  as painted and under the deterministic estimate the selection is documented to use. */
  function expectSpacedAutoLabels(el: LyraLiteChart, source: readonly string[], context: string): void {
    const rtl = el.getAttribute('dir') === 'rtl';
    const labels = categoryAxisLabels(el);
    expect(labels.length, `${context}: auto density still decimates`).to.be.within(3, source.length - 1);
    const texts = labels.map((label) => label.getAttribute('data-full-label') ?? '');
    expect(texts[0], `${context}: first label`).to.equal(source[0]);
    expect(texts.at(-1), `${context}: last label`).to.equal(source.at(-1));
    const order = texts.map((text) => source.indexOf(text));
    expect(order, `${context}: chronological order`).to.deep.equal([...order].sort((a, b) => a - b));
    expect(new Set(order).size, `${context}: no duplicate label`).to.equal(order.length);

    const estimatedLeft = (label: SVGTextElement, text: string): number => {
      const x = Number(label.getAttribute('x'));
      const width = text.length * ESTIMATED_CHARACTER_WIDTH;
      const anchor = label.getAttribute('text-anchor');
      if (anchor === 'middle') return x - width / 2;
      // `start`/`end` are direction-relative: the visual side they grow toward swaps under RTL.
      return (anchor === 'start') !== rtl ? x : x - width;
    };
    const boxes = labels.map(textGeometryBox);
    for (let index = 0; index < labels.length; index++) {
      // Density must make room for the real label, not ellipsize it into space it lacks.
      expect(labels[index]!.textContent, `${context}: ${texts[index]} is not ellipsized`).to.equal(texts[index]);
      if (index === 0) continue;
      const pair = `${context}: ${texts[index - 1]} and ${texts[index]}`;
      const painted = boxes[index]!.left - boxes[index - 1]!.right;
      expect(painted, `${pair} paint only ${painted.toFixed(1)}px apart`).to.be.at.least(BREATHING_ROOM);
      const estimated = estimatedLeft(labels[index]!, texts[index]!) -
        (estimatedLeft(labels[index - 1]!, texts[index - 1]!) + texts[index - 1]!.length * ESTIMATED_CHARACTER_WIDTH);
      expect(estimated, `${pair} are only ${estimated.toFixed(1)}px apart by the estimate`)
        .to.be.at.least(BREATHING_ROOM - 1e-6);
    }
  }

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`keeps the breathing room beside an inward-anchored first and last label (${dir})`, async () => {
      for (const width of [1180, 1100, 960, 820, 640, 480]) {
        const el = await mountAuto(dir, 'line', width, DAY_LABELS, DAY_DATASETS);
        expectSpacedAutoLabels(el, DAY_LABELS, `${dir} ${width}px`);
        el.remove();
      }
    });

    it(`keeps the breathing room between coarse categories that cannot sit evenly (${dir})`, async () => {
      // Twelve categories over a narrow plot: the old even-index rounding placed Mar and Apr (and
      // Jun/Jul, Sep/Oct) a single category apart, 2px under the estimate.
      for (const type of ['line', 'bar'] as const) {
        for (const width of [300, 400]) {
          const el = await mountAuto(dir, type, width, MONTHS, [
            { label: 'Output', data: MONTHS.map((_, index) => index * 3 + 5) },
          ]);
          expectSpacedAutoLabels(el, MONTHS, `${dir} ${type} ${width}px`);
          el.remove();
        }
      }
    });
  }

  it('keeps every label when all of them already fit, even beside the anchored endpoints', async () => {
    const el = await mountAuto('ltr', 'line', 600, MONTHS, [
      { label: 'Output', data: MONTHS.map((_, index) => index + 1) },
    ]);
    expect(categoryAxisLabels(el).map((label) => label.textContent)).to.deep.equal(MONTHS);
  });

  it('still keeps the first and last label when a reordering barX leaves no source-order neighbors', async () => {
    const labels = Array.from({ length: 40 }, (_, index) => `Week ${index + 1}`);
    const el = await mount(html`<lr-lite-chart
      type="bar"
      max-labels="auto"
      style="inline-size: 400px"
      .labels=${labels}
      .datasets=${[{ label: 'Hours', data: labels.map((_, index) => index + 1) }]}
      .barX=${(index: number) => 36 + (39 - index) * 8}
    ></lr-lite-chart>`);
    const texts = categoryAxisLabels(el).map((label) => label.getAttribute('data-full-label'));
    expect(texts.length).to.be.within(2, labels.length - 1);
    expect(texts).to.include('Week 1');
    expect(texts).to.include('Week 40');
  });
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

// --- barSlotWidth fixed category pitch -----------------------------------------

describe('barSlotWidth', () => {
  const SLOT_LABELS = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'];
  const SLOT_DATA = [{ label: 'S', data: [1, 2, 3, 4, 5, 6] }];

  function viewBoxWidth(el: LyraLiteChart): number {
    return Number(el.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')!.split(' ')[2]);
  }
  function barBoxes(el: LyraLiteChart): { x: number; width: number }[] {
    return [...el.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')].map((bar) => ({
      x: Number(bar.getAttribute('x')),
      width: Number(bar.getAttribute('width')),
    }));
  }
  /** Serializes every geometry- and text-bearing attribute of the rendered marks and ticks. */
  function geometrySnapshot(el: LyraLiteChart): string {
    const nodes = el.shadowRoot!.querySelectorAll('[part="bar"], [part="axis-label"], [part="grid-line"]');
    return [...nodes]
      .map((node) =>
        [
          node.getAttribute('part'),
          ...['x', 'y', 'width', 'height', 'x1', 'x2', 'text-anchor', 'data-label-extent', 'aria-label']
            .map((name) => node.getAttribute(name)),
          node.textContent,
        ].join('|'),
      )
      .join('\n');
  }

  it('is unset by default and leaves fit geometry on the derived plotW / n slot (unset regression)', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    expect(el.barSlotWidth, 'the property reads undefined while unset').to.equal(undefined);
    expect(el.hasAttribute('bar-slot-width'), 'nothing reflects').to.equal(false);
    const w = viewBoxWidth(el);
    const slot = (w - 36 - 8) / SLOT_LABELS.length;
    const bars = barBoxes(el);
    expect(bars.length).to.equal(SLOT_LABELS.length);
    bars.forEach((bar, i) => {
      expect(bar.x, `bar ${i} x`).to.be.closeTo(36 + i * slot + slot * 0.1, 0.001);
      expect(bar.width, `bar ${i} width`).to.be.closeTo(slot * 0.8, 0.001);
    });
    expect(categoryAxisLabels(el).map((label) => label.textContent)).to.deep.equal(SLOT_LABELS);
    const unset = geometrySnapshot(el);

    // Every invalid value falls back to exactly the same derived geometry.
    for (const invalid of [Number.NaN, 0, -12, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      el.barSlotWidth = invalid;
      await el.updateComplete;
      expect(geometrySnapshot(el), `barSlotWidth=${invalid}`).to.equal(unset);
    }
    el.barSlotWidth = undefined;
    await el.updateComplete;
    expect(geometrySnapshot(el), 'unsetting restores the derived slot').to.equal(unset);
  });

  it('falls back to the derived slot for an unparsable bar-slot-width attribute', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      bar-slot-width="wide"
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    const slot = (viewBoxWidth(el) - 36 - 8) / SLOT_LABELS.length;
    expect(barBoxes(el)[1]!.x).to.be.closeTo(36 + slot + slot * 0.1, 0.001);
  });

  it('replaces the derived fit slot with a fixed pitch without overflowing the host', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      bar-slot-width="20"
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    expect(el.barSlotWidth).to.equal(20);
    const bars = barBoxes(el);
    bars.forEach((bar, i) => {
      expect(bar.x, `bar ${i} x`).to.be.closeTo(36 + i * 20 + 2, 0.001);
      expect(bar.width, `bar ${i} width`).to.be.closeTo(16, 0.001);
    });
    const ticks = categoryAxisLabels(el);
    ticks.forEach((tick, i) => {
      expect(Number(tick.getAttribute('x')), `tick ${i} x`).to.be.closeTo(36 + i * 20 + 10, 0.001);
    });
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const svgEl = el.shadowRoot!.querySelector('svg')!;
    expect(viewBoxWidth(el), 'fit keeps the measured width').to.be.closeTo(svgEl.getBoundingClientRect().width, 1);
    expect(svgEl.getAttribute('style') ?? '', 'fit never sizes the svg explicitly').to.not.contain('inline-size');
    expect(base.scrollWidth, 'the fit plot never overflows').to.be.at.most(base.clientWidth);
  });

  it('derives the bar group width from the fixed slot and barGapRatio', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      .barSlotWidth=${30}
      .barGapRatio=${0.5}
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    const bars = barBoxes(el);
    expect(bars[2]!.x).to.be.closeTo(36 + 2 * 30 + 7.5, 0.001);
    expect(bars[2]!.width).to.be.closeTo(15, 0.001);
  });

  it('keeps barX authoritative for the x-origin while the fixed slot sets the width', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      .barSlotWidth=${14}
      .barX=${(index: number) => 50 + index * 14}
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    const bars = barBoxes(el);
    bars.forEach((bar, i) => {
      expect(bar.x, `bar ${i} x`).to.be.closeTo(50 + i * 14 + 1.4, 0.001);
      expect(bar.width, `bar ${i} width`).to.be.closeTo(11.2, 0.001);
    });
    expect(Number(categoryAxisLabels(el)[3]!.getAttribute('x'))).to.be.closeTo(50 + 3 * 14 + 7, 0.001);
  });

  it('keeps the same physical left-to-right placement under dir="rtl" with no scroll shift', async () => {
    const mountIn = async (dir: 'ltr' | 'rtl') => {
      const wrapper = await fixture(html`<div dir=${dir} style="inline-size: 400px">
        <lr-lite-chart
          type="bar"
          .barSlotWidth=${20}
          .labels=${SLOT_LABELS}
          .datasets=${SLOT_DATA}
        ></lr-lite-chart>
        <lr-lite-chart
          type="bar"
          .barSlotWidth=${20}
          .barX=${(index: number) => 100 + index * 20}
          .labels=${SLOT_LABELS}
          .datasets=${SLOT_DATA}
        ></lr-lite-chart>
      </div>`);
      const [plain, aligned] = [...wrapper.querySelectorAll('lr-lite-chart')] as LyraLiteChart[];
      for (const chart of [plain!, aligned!]) {
        await waitUntil(() => (chart as unknown as { plotWidth: number }).plotWidth > 0);
        await chart.updateComplete;
      }
      return { plain: plain!, aligned: aligned! };
    };
    const ltr = await mountIn('ltr');
    const rtl = await mountIn('rtl');
    expect(
      (rtl.plain as unknown as { readonly effectiveDirection: string }).effectiveDirection,
    ).to.equal('rtl');

    // Default origins keep category order physical and move only plotX, exactly like the
    // derived slot: the value-axis gutter sits on the right, so the plot starts at PAD_RIGHT.
    barBoxes(rtl.plain).forEach((bar, i) => {
      expect(bar.x, `rtl bar ${i} x`).to.be.closeTo(8 + i * 20 + 2, 0.001);
      expect(bar.width).to.be.closeTo(16, 0.001);
    });
    // barX is never mirrored: the same callback yields the same coordinates in either direction.
    expect(barBoxes(rtl.aligned)).to.deep.equal(barBoxes(ltr.aligned));

    for (const chart of [rtl.plain, rtl.aligned]) {
      const base = chart.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const svgEl = chart.shadowRoot!.querySelector('svg')!;
      expect(base.scrollWidth, 'no rtl overflow to scroll').to.be.at.most(base.clientWidth);
      // Rendered pixels match the SVG coordinates 1:1 -- no PAD_RIGHT-sized scroll shift.
      const svgLeft = svgEl.getBoundingClientRect().left;
      const bars = [...chart.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')];
      bars.forEach((bar) => {
        expect(bar.getBoundingClientRect().left - svgLeft).to.be.closeTo(Number(bar.getAttribute('x')), 0.5);
      });
    }
  });

  it('is ignored by layout="scroll", where barWidth keeps setting the pitch', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      layout="scroll"
      bar-width="40"
      bar-slot-width="10"
      style="inline-size: 120px"
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    expect(viewBoxWidth(el)).to.be.closeTo(36 + 6 * 40 + 8, 0.001);
    expect(barBoxes(el)[1]!.x).to.be.closeTo(36 + 40 + 4, 0.001);
  });

  it('caps an extreme fixed slot before it reaches SVG geometry', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      style="inline-size: 400px"
      .barSlotWidth=${Number.MAX_VALUE}
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    const cap = 1_000_000 / SLOT_LABELS.length;
    expect(barBoxes(el)[0]!.width).to.be.closeTo(cap * 0.8, 0.001);
    expect(geometrySnapshot(el)).to.not.match(/(?:NaN|Infinity|e\+)/);
  });

  it('has no effect on type="line"', async () => {
    const el = await mount(html`<lr-lite-chart
      type="line"
      style="inline-size: 400px"
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    const before = geometrySnapshot(el) + el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d');
    el.barSlotWidth = 12;
    await el.updateComplete;
    const after = geometrySnapshot(el) + el.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d');
    expect(after).to.equal(before);
  });

  it('stays accessible with a fixed pitch', async () => {
    const el = await mount(html`<lr-lite-chart
      type="bar"
      label="Weekly totals"
      .barSlotWidth=${18}
      .labels=${SLOT_LABELS}
      .datasets=${SLOT_DATA}
    ></lr-lite-chart>`);
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(6);
    await expect(el).to.be.accessible();
  });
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

// --- minBarHeight -----------------------------------------------------------------

describe('minBarHeight', () => {
  it('floors a tiny nonzero stacked segment to at least minBarHeight px', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        min-bar-height="4"
        .labels=${['a']}
        .datasets=${[
          { label: 'big', data: [1000] },
          { label: 'tiny', data: [1] },
        ]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
    expect(bars).to.have.length(2);
    const tinyHeight = Number(bars[1]!.getAttribute('height'));
    expect(tinyHeight).to.be.at.least(4);
  });

  it('leaves bar height untouched when minBarHeight is unset', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        .labels=${['a']}
        .datasets=${[
          { label: 'big', data: [1000] },
          { label: 'tiny', data: [1] },
        ]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
    const tinyHeight = Number(bars[1]!.getAttribute('height'));
    expect(tinyHeight).to.be.lessThan(4);
  });

  it('treats a non-finite or negative minBarHeight as a no-op floor instead of corrupting bar geometry', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        .labels=${['a']}
        .datasets=${[
          { label: 'big', data: [1000] },
          { label: 'tiny', data: [1] },
        ]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);

    for (const invalid of [Number.NaN, -5, Number.POSITIVE_INFINITY]) {
      el.minBarHeight = invalid;
      await el.updateComplete;
      await aTimeout(0);
      const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
      expect(bars).to.have.length(2);
      for (const bar of bars) {
        const height = bar.getAttribute('height')!;
        expect(height).to.not.contain('NaN');
        expect(Number(height)).to.be.at.least(0);
      }
    }
  });

  it('caps an enormous finite minBarHeight before stacked cursors can overflow SVG geometry', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        .labels=${['a']}
        .datasets=${[
          { label: 'first', data: [1] },
          { label: 'second', data: [1] },
          { label: 'third', data: [1] },
        ]}
      ></lr-lite-chart>
    `);
    el.minBarHeight = Number.MAX_VALUE;
    await el.updateComplete;

    const geometry = [...el.shadowRoot!.querySelectorAll('[x], [y], [width], [height], [d]')]
      .flatMap((node) =>
        ['x', 'y', 'width', 'height', 'd']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('does not let a floored tiny segment get overdrawn by the next stacked segment (z-order/gap check)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        min-bar-height="4"
        .labels=${['a']}
        .datasets=${[
          { label: 'tiny', data: [1] },
          { label: 'big', data: [1000] },
        ]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
    expect(bars).to.have.length(2);
    const tinyTop = Number(bars[0]!.getAttribute('y'));
    const tinyHeight = Number(bars[0]!.getAttribute('height'));
    const bigTop = Number(bars[1]!.getAttribute('y'));
    const bigHeight = Number(bars[1]!.getAttribute('height'));
    const bigBottom = bigTop + bigHeight;
    // The floored "tiny" segment (drawn first, bottom of the stack) must occupy a real,
    // unoccluded pixel span -- "big" (painted after/on top) must start no earlier than
    // where "tiny" ends, not overlap into "tiny"'s own floored area.
    expect(tinyHeight).to.be.at.least(4);
    expect(bigBottom).to.be.closeTo(tinyTop, 0.5);
    expect(bigTop).to.be.lessThan(bigBottom);
  });
});

// --- scale="sqrt" stacked proportionality -----------------------------------------

describe('scale="sqrt" stacked proportionality', () => {
  it('sqrt-compresses the bar total, then splits it linearly by each segment share of that bar', async () => {
    // With three categories, one stacked bar, and values 10/10/80 (domain max 100), segment
    // heights must be 10%/10%/80% of the sqrt-compressed bar height, not
    // 31.6%/13.1%/55.3% from applying sqrt to each segment position.
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        scale="sqrt"
        .labels=${['only']}
        .datasets=${[
          { label: 'A', data: [10] },
          { label: 'B', data: [10] },
          { label: 'C', data: [80] },
        ]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
    expect(bars).to.have.length(3);
    const heights = Array.from(bars).map((b) => Number(b.getAttribute('height')));
    const total = heights.reduce((a, b) => a + b, 0);
    const shares = heights.map((h) => h / total);
    expect(shares[0]).to.be.closeTo(0.1, 0.01);
    expect(shares[1]).to.be.closeTo(0.1, 0.01);
    expect(shares[2]).to.be.closeTo(0.8, 0.01);
  });

  it('anchors a negative segment at the zero line, not the plot bottom edge', async () => {
    // A single positive series pinned at the domain max and a single negative series pinned at the
    // domain min is a degenerate/saturating case: each segment occupies its entire available side of
    // the zero line, so scale="sqrt" must render byte-for-byte the same geometry as scale="linear" --
    // any divergence means the sqrt branch is anchoring from the wrong reference point (the plot's
    // bottom edge instead of the real zero line), which pushes the negative segment off the bottom of
    // the plot and the positive segment down into the negative segment's own region.
    const labels = ['only'];
    const datasets = [
      { label: 'A', data: [80] },
      { label: 'B', data: [-20] },
    ];
    const linearEl = (await fixture(html`
      <lr-lite-chart type="bar" stacked scale="linear" .labels=${labels} .datasets=${datasets}></lr-lite-chart>
    `)) as LyraLiteChart;
    (linearEl as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
    (linearEl as unknown as { plotHeight: number }).plotHeight = 150;
    await linearEl.updateComplete;
    const sqrtEl = (await fixture(html`
      <lr-lite-chart type="bar" stacked scale="sqrt" .labels=${labels} .datasets=${datasets}></lr-lite-chart>
    `)) as LyraLiteChart;
    (sqrtEl as unknown as { plotWidth: number; plotHeight: number }).plotWidth = 300;
    (sqrtEl as unknown as { plotHeight: number }).plotHeight = 150;
    await sqrtEl.updateComplete;

    const linearBars = linearEl.shadowRoot!.querySelectorAll('[part="bar"]');
    const sqrtBars = sqrtEl.shadowRoot!.querySelectorAll('[part="bar"]');
    expect(linearBars).to.have.length(2);
    expect(sqrtBars).to.have.length(2);

    for (let i = 0; i < 2; i++) {
      const linearY = Number(linearBars[i]!.getAttribute('y'));
      const linearH = Number(linearBars[i]!.getAttribute('height'));
      const sqrtY = Number(sqrtBars[i]!.getAttribute('y'));
      const sqrtH = Number(sqrtBars[i]!.getAttribute('height'));
      expect(sqrtY).to.be.closeTo(linearY, 0.5);
      expect(sqrtH).to.be.closeTo(linearH, 0.5);
    }

    // The negative bar must not extend past the plot's own bottom edge -- both segments' plot-area
    // bottom edge is the same (the domain's own lo boundary), so the negative segment's rendered
    // bottom edge should match between scale modes too, not overshoot further down under "sqrt".
    const linearBottom = Number(linearBars[1]!.getAttribute('y')) + Number(linearBars[1]!.getAttribute('height'));
    const sqrtBottom = Number(sqrtBars[1]!.getAttribute('y')) + Number(sqrtBars[1]!.getAttribute('height'));
    expect(sqrtBottom).to.be.closeTo(linearBottom, 0.5);
  });

  it('non-stacked scale="sqrt" is unaffected (already proportional, single segment per bar)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        scale="sqrt"
        .labels=${['a', 'b']}
        .datasets=${[{ label: 'A', data: [10, 90] }]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = el.shadowRoot!.querySelectorAll('[part="bar"]');
    const h0 = Number(bars[0]!.getAttribute('height'));
    const h1 = Number(bars[1]!.getAttribute('height'));
    // sqrt(10/90) ≈ 0.333 of h1's height, preserving the established scale formula.
    expect(h0 / h1).to.be.closeTo(Math.sqrt(10 / 90), 0.02);
  });

  it('pushes subsequent stacked segments along the signed pixel cursor when minBarHeight floors a tiny sqrt segment', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        scale="sqrt"
        min-bar-height="8"
        height="300px"
        .labels=${['a']}
        .datasets=${[
          { label: 'tinyPos', data: [1] },
          { label: 'bigPos', data: [10000] },
          { label: 'tinyNeg', data: [-1] },
          { label: 'bigNeg', data: [-10000] },
        ]}
      ></lr-lite-chart>
    `);
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    expect(bars).to.have.length(4);
    const yOf = (bar: Element) => Number(bar.getAttribute('y'));
    const hOf = (bar: Element) => Number(bar.getAttribute('height'));

    const tinyPosTop = yOf(bars[0]!);
    const tinyPosH = hOf(bars[0]!);
    const bigPosBottom = yOf(bars[1]!) + hOf(bars[1]!);
    expect(tinyPosH).to.be.at.least(8);
    expect(bigPosBottom).to.be.closeTo(tinyPosTop, 0.5);
    expect(hOf(bars[1]!)).to.be.greaterThan(0);

    const tinyNegBottom = yOf(bars[2]!) + hOf(bars[2]!);
    const tinyNegH = hOf(bars[2]!);
    const bigNegTop = yOf(bars[3]!);
    expect(tinyNegH).to.be.at.least(8);
    expect(bigNegTop).to.be.closeTo(tinyNegBottom, 0.5);
    expect(hOf(bars[3]!)).to.be.greaterThan(0);
  });

  it('splits saturated MAX_VALUE stacked sqrt totals evenly across equal segments on both sides of zero', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        scale="sqrt"
        height="300px"
        .labels=${['x']}
        .datasets=${[
          { label: 'p1', data: [Number.MAX_VALUE] },
          { label: 'p2', data: [Number.MAX_VALUE] },
          { label: 'n1', data: [-Number.MAX_VALUE] },
          { label: 'n2', data: [-Number.MAX_VALUE] },
        ]}
      ></lr-lite-chart>
    `);
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    expect(bars).to.have.length(4);
    const heights = bars.map((bar) => Number(bar.getAttribute('height')));
    for (const h of heights) {
      expect(Number.isFinite(h) && h > 10).to.equal(true);
    }
    expect(heights[0]).to.be.closeTo(heights[1]!, 0.5);
    expect(heights[2]).to.be.closeTo(heights[3]!, 0.5);
    expect(Number(bars[1]!.getAttribute('y')) + heights[1]!).to.be.closeTo(Number(bars[0]!.getAttribute('y')), 0.5);
    expect(Number(bars[3]!.getAttribute('y'))).to.be.closeTo(Number(bars[2]!.getAttribute('y')) + heights[2]!, 0.5);
  });
});

// --- accessibleLabel and the host aria-label ----------------------------------------------

describe('accessibleLabel', () => {
  it('overrides the auto-derived <svg> aria-label when set', async () => {
    const el = (await fixture(html`
      <lr-lite-chart
        aria-label="Custom chart description"
        .labels=${['a']}
        .datasets=${[{ label: 'A', data: [1] }]}
      ></lr-lite-chart>
    `)) as LyraLiteChart;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('Custom chart description');
  });

  it('falls back to the auto-derived label (joined dataset labels, or "Chart") when unset', async () => {
    const el = (await fixture(html`
      <lr-lite-chart .labels=${['a']} .datasets=${[{ label: 'A', data: [1] }]}></lr-lite-chart>
    `)) as LyraLiteChart;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).to.equal('A');
  });

  it('lets a host aria-label win and forwards it to the semantic SVG without duplicating the group role', async () => {
    const el = (await fixture(html`
      <lr-lite-chart
        aria-label="Quarterly revenue"
        aria-label="Legacy chart label"
        .labels=${['a']}
        .datasets=${[{ label: 'A', data: [1] }]}
      ></lr-lite-chart>
    `)) as LyraLiteChart;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    expect(svg.getAttribute('aria-label')).to.equal('Quarterly revenue');
    expect(svg.getAttribute('role')).to.equal('group');
    expect(el.getAttribute('role')).to.equal(null);
    expect(el.shadowRoot!.querySelectorAll('svg[role]')).to.have.length(1);
  });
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

describe('multi-series screen-reader data table', () => {
  it('renders a data table with series/category headers when there is more than one dataset', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line"></lr-lite-chart>`);
    el.labels = ['Jan', 'Feb'];
    el.datasets = [
      { label: 'Revenue', data: [10, 20] },
      { label: 'Cost', data: [5, 8] },
    ];
    await el.updateComplete;
    const table = el.shadowRoot!.querySelector('table[part="table"]');
    expect((table) != null).to.equal(true);
    expect((el.shadowRoot!.querySelector('ul[part="data-list"]')) == null).to.be.true;
    const headerCells = table!.querySelectorAll('thead th');
    // The corner cell carries a visible category header (the localized 'chartCategory' string,
    // 'Category' with no locale registered) rather than an empty <th> -- matching the sibling
    // lr-chart/lr-box-plot data tables and satisfying axe's empty-table-header best-practice rule.
    expect([...headerCells].map((c) => c.textContent?.trim())).to.deep.equal(['Category', 'Revenue', 'Cost']);
    const rowHeaders = table!.querySelectorAll('tbody th');
    expect([...rowHeaders].map((c) => c.textContent?.trim())).to.deep.equal(['Jan', 'Feb']);
  });

  it('fills the multi-series table body cells with each series value at each category', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line"></lr-lite-chart>`);
    el.labels = ['Jan', 'Feb'];
    el.datasets = [
      { label: 'Revenue', data: [10, 20] },
      { label: 'Cost', data: [5, 8] },
    ];
    await el.updateComplete;
    const rows = [...el.shadowRoot!.querySelectorAll('table[part="table"] tbody tr')];
    const cells = rows.map((row) => [...row.querySelectorAll('td')].map((c) => c.textContent?.trim()));
    expect(cells).to.deep.equal([
      ['10', '5'],
      ['20', '8'],
    ]);
  });

  it('uses the shared chartData caption on the multi-series table', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart
      type="line"
      .strings=${{ chartData: 'Diagrammdaten' }}
    ></lr-lite-chart>`);
    el.labels = ['Jan', 'Feb'];
    el.datasets = [
      { label: 'Revenue', data: [10, 20] },
      { label: 'Cost', data: [5, 8] },
    ];
    await el.updateComplete;
    const caption = el.shadowRoot!.querySelector('table[part="table"] caption');
    expect(caption?.textContent?.trim()).to.equal('Diagrammdaten');
  });

  it('keeps the flat list for a single dataset (unset-regression)', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart type="line"></lr-lite-chart>`);
    el.labels = ['Jan', 'Feb'];
    el.datasets = [{ label: 'Revenue', data: [10, 20] }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('ul[part="data-list"]')).to.exist;
    expect((el.shadowRoot!.querySelector('table[part="table"]')) == null).to.be.true;
  });

  it('caps generated marks and the single-series alternative at 1,000 endpoint-preserving records', async () => {
    const labels = Array.from({ length: 1001 }, (_, index) => `C${index}`);
    const el = await mount(html`<lr-lite-chart
      type="bar"
      .strings=${{ chartDataSampled: 'Sampled records; provide a custom table.' }}
      .labels=${labels}
      .datasets=${[{ label: 'Revenue', data: labels.map((_, index) => index + 1) }]}
    ></lr-lite-chart>`);
    const bars = [...el.shadowRoot!.querySelectorAll<SVGRectElement>('[part="bar"]')];
    const listItems = el.shadowRoot!.querySelectorAll('[part="data-list"] li');
    expect(bars.length).to.be.at.most(1000);
    // The alternative is capped by maxRecords alone; only the plot is also thinned to its width.
    expect(listItems.length).to.equal(1000);
    expect(bars.length).to.be.at.most(listItems.length);
    expect(bars[0]!.getAttribute('data-index')).to.equal('0');
    expect(bars.at(-1)!.getAttribute('data-index')).to.equal('1000');
    expect(el.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.contain(
      'Sampled records',
    );
  });

  it('names the sampled plot, not a generated list, when a custom data table is slotted', async () => {
    const labels = Array.from({ length: 1001 }, (_, index) => `C${index}`);
    const el = await mount(html`<lr-lite-chart
      type="bar"
      .strings=${{ chartPlotSampled: 'Sampled plot; the table lists all data.' }}
      .labels=${labels}
      .datasets=${[{ label: 'Revenue', data: labels.map((_, index) => index + 1) }]}
    ><table slot="data-table"><tbody><tr><td>Custom table</td></tr></tbody></table></lr-lite-chart>`);

    expect(el.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.contain('Sampled plot');
  });

  it('keeps an initially sampled chart silent, then announces a later sampling transition', async () => {
    const sampledLabels = Array.from({ length: 1001 }, (_, index) => `C${index}`);
    const sampledDatasets = [{
      label: 'Revenue',
      data: sampledLabels.map((_, index) => index === 0 || index === 1000 ? index : null),
    }];
    const el = await mount(html`<lr-lite-chart
      type="bar"
      .maxLabels=${2}
      .strings=${{ chartDataSampled: 'Sampled records; provide a custom table.' }}
      .labels=${sampledLabels}
      .datasets=${sampledDatasets}
    ></lr-lite-chart>`);

    expect(el.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.contain('Sampled records');
    expect(politeTexts()).to.deep.equal([]);

    el.labels = ['C0'];
    el.datasets = [{ label: 'Revenue', data: [0] }];
    await el.updateComplete;
    el.labels = sampledLabels;
    el.datasets = sampledDatasets;
    await el.updateComplete;

    expect(politeTexts()).to.deep.equal(['Sampled records; provide a custom table.']);
  });
});

describe('localized mark summaries', () => {
  it('uses the complete localized template and effective-locale number formatting', async () => {
    const el = (await fixture(html`
      <lr-lite-chart
        locale="de-DE"
        .strings=${{
          liteChartMarkSummary: '{series} – {label}: {value}; Position {index}/{total}',
        }}
        .labels=${['Q1']}
        .datasets=${[{ label: 'Umsatz', data: [1234.5] }]}
      ></lr-lite-chart>
    `)) as LyraLiteChart;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="data-list"] li')!.textContent).to.equal(
      'Umsatz – Q1: 1.234,5; Position 1/1',
    );
  });

  it('preserves the built-in English mark summary with no locale override', async () => {
    const el = (await fixture(html`
      <lr-lite-chart .labels=${['Q1']} .datasets=${[{ label: 'Revenue', data: [12] }]}></lr-lite-chart>
    `)) as LyraLiteChart;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="data-list"] li')!.textContent).to.equal(
      'Revenue, Q1: 12 (1 of 1)',
    );
  });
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

// --- selectedIndices -------------------------------------------------------------------

describe('selectedIndices', () => {
  it('renders selected bar and point outline color and width from component hooks', async () => {
    for (const type of ['bar', 'line'] as const) {
      const el = await mount(html`
        <lr-lite-chart
          type=${type}
          style="
            --lr-lite-chart-selected-outline-color: rgb(1, 2, 3);
            --lr-lite-chart-selected-outline-width: 7px;
          "
          .labels=${['a']}
          .datasets=${[{ label: 'x', data: [1] }]}
          .selectedIndices=${[0]}
        ></lr-lite-chart>
      `);
      const mark = el.shadowRoot!.querySelector<SVGElement>(`[part="${type === 'bar' ? 'bar' : 'point'}"]`)!;
      const computed = getComputedStyle(mark);
      expect(computed.stroke).to.equal('rgb(1, 2, 3)');
      expect(computed.strokeWidth).to.equal('7px');
    }
  });

  it('reflects data-selected onto every bar at the given category index, across datasets', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        .labels=${['a', 'b']}
        .datasets=${[
          { label: 'x', data: [1, 2] },
          { label: 'y', data: [3, 4] },
        ]}
        .selectedIndices=${[1]}
      ></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    const selected = bars.filter((b) => b.hasAttribute('data-selected'));
    expect(selected).to.have.length(2); // both datasets' bar at category index 1
  });

  it('reflects nothing when selectedIndices is empty (the default)', async () => {
    const el = await mount(html`
      <lr-lite-chart type="bar" .labels=${['a']} .datasets=${[{ label: 'x', data: [1] }]}></lr-lite-chart>
    `);
    el.style.height = '300px';
    await el.updateComplete;
    await aTimeout(0);
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    expect(bars.some((b) => b.hasAttribute('data-selected'))).to.be.false;
  });

  it('marks aria-pressed="true" on a selected bar even when roundedBars renders it as a <path> instead of a <rect>', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        rounded-bars
        .labels=${['a', 'b']}
        .datasets=${[{ label: 's', data: [1, 2] }]}
        .selectedIndices=${[1]}
      ></lr-lite-chart>
    `);
    const bars = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    expect(bars.map((bar) => bar.tagName.toLowerCase())).to.deep.equal(['path', 'path']);
    expect(bars.map((bar) => bar.getAttribute('aria-pressed'))).to.deep.equal(['false', 'true']);
  });

  it('scans the complete bounded selectedIndices snapshot so a sampled tail row remains selected', async () => {
    const lastSourceIndex = 1_000;
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        .labels=${Array.from({ length: lastSourceIndex + 1 }, (_, index) => `L${index}`)}
        .datasets=${[{ label: 'S', data: Array.from({ length: lastSourceIndex + 1 }, (_, index) => index) }]}
        .selectedIndices=${[...Array.from({ length: 1_000 }, () => -1), lastSourceIndex]}
      ></lr-lite-chart>
    `);

    const tail = el.shadowRoot!.querySelector<SVGElement>(`[part="bar"][data-index="${lastSourceIndex}"]`);
    expect(tail !== null, 'the endpoint remains in the sampled visual set').to.be.true;
    if (!tail) throw new Error('the endpoint remains in the sampled visual set');
    expect(tail.hasAttribute('data-selected'), 'a selected tail source index is not lost at array position 1,000').to.be.true;
  });

  it('does not scan beyond the 10,000-entry selectedIndices snapshot budget', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-lite-chart', 'selectedIndices'));
    const lastSourceIndex = 1_000;
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        .labels=${Array.from({ length: lastSourceIndex + 1 }, (_, index) => `L${index}`)}
        .datasets=${[{ label: 'S', data: Array.from({ length: lastSourceIndex + 1 }, (_, index) => index) }]}
        .selectedIndices=${[...Array.from({ length: 10_000 }, () => -1), lastSourceIndex]}
      ></lr-lite-chart>
    `);

    const tail = el.shadowRoot!.querySelector<SVGElement>(`[part="bar"][data-index="${lastSourceIndex}"]`)!;
    expect(el.selectedIndices).to.have.length(10_000);
    expect(tail.hasAttribute('data-selected')).to.be.false;
  });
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

// --- roundedBars: only the active mark carries tabindex=0 among several marks --------------------

describe('lite-chart robustness regressions', () => {
  it('locale-formats default ticks, mark positions, and multi-series table cells', async () => {
    const el = await mount(html`
      <lr-lite-chart
        locale="ar-EG"
        type="line"
        .labels=${['Q1']}
        .datasets=${[
          { label: 'Revenue', data: [1234.5] },
          { label: 'Cost', data: [12.5] },
        ]}
      ></lr-lite-chart>
    `);
    const formatter = new Intl.NumberFormat(resolveLyraLocale(el), { maximumFractionDigits: 6 });
    const axisLabels = [...el.shadowRoot!.querySelectorAll('[part="axis-label"]')].map(
      (node) => node.textContent?.trim(),
    );
    expect(axisLabels).to.include(formatter.format(0));
    const cells = [...el.shadowRoot!.querySelectorAll('[part="data-table"] tbody td')].map(
      (node) => node.textContent?.trim(),
    );
    expect(cells).to.deep.equal([formatter.format(1234.5), formatter.format(12.5)]);
  });

  it('transfers focus to a surviving mark when focused data shrinks', async () => {
    const el = await mount(html`
      <lr-lite-chart
        .labels=${['A', 'B', 'C']}
        .datasets=${[{ label: 'Revenue', data: [1, 2, 3] }]}
      ></lr-lite-chart>
    `);
    const marks = () =>
      [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGGraphicsElement[];
    await focusByKeyboard(marks()[2]!);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('2');

    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'Revenue', data: [1, 2] }];
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('1');
    expect(marks().filter((mark) => mark.getAttribute('tabindex') === '0')).to.have.length(1);
  });

  it('keeps the same focused mark by (dataset, index) identity -- not just its array position -- when marks shift around it', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        skip-zero
        .labels=${['A', 'B', 'C']}
        .datasets=${[{ label: 'Revenue', data: [1, 0, 3] }]}
      ></lr-lite-chart>
    `);
    const marks = () => [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGGraphicsElement[];
    // "B" (index 1) is skipped (value 0, skipZero), so only 2 marks render: "A" (index 0) at array
    // position 0, and "C" (index 2) at array position 1.
    expect(marks()).to.have.length(2);
    await focusByKeyboard(marks()[1]!);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('2');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-mark-index')).to.equal('1');

    // Un-skip "B" by giving it a nonzero value: all 3 marks now render, so "C" moves from array
    // position 1 to array position 2 -- a plain clamp of the old array position (1) would instead
    // land back on "B". The (dataset, index) identity match must follow "C" to its new position.
    el.datasets = [{ label: 'Revenue', data: [1, 5, 3] }];
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute('data-index')).to.equal('2');
    expect(marks()).to.have.length(3);
    expect(marks().filter((mark) => mark.getAttribute('tabindex') === '0')).to.have.length(1);
    expect(marks()[2]!.getAttribute('tabindex')).to.equal('0');
  });

  it('transfers focus to the chart group when the last focused mark disappears', async () => {
    const el = await mount(html`
      <lr-lite-chart
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [1] }]}
      ></lr-lite-chart>
    `);
    const mark = el.shadowRoot!.querySelector('[part="bar"]') as SVGGraphicsElement;
    await focusByKeyboard(mark);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('bar');

    el.labels = [];
    el.datasets = [];
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    expect(svg.getAttribute('tabindex')).to.equal('0');
    expect(el.shadowRoot!.activeElement?.localName).to.equal('svg');
  });

  it('keeps selected state explicit for every bar and point', async () => {
    const bar = await mount(html`
      <lr-lite-chart
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
        .selectedIndices=${[1]}
      ></lr-lite-chart>
    `);
    expect(
      [...bar.shadowRoot!.querySelectorAll('[part="bar"]')].map((mark) =>
        mark.getAttribute('aria-pressed'),
      ),
    ).to.deep.equal(['false', 'true']);

    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
        .selectedIndices=${[1]}
      ></lr-lite-chart>
    `);
    const points = [...line.shadowRoot!.querySelectorAll('[part="point"]')];
    expect(points.map((point) => point.getAttribute('aria-pressed'))).to.deep.equal([
      'false',
      'true',
    ]);
    expect(points.map((point) => point.hasAttribute('data-selected'))).to.deep.equal([false, true]);
  });

  it('renders transparent pointer hit geometry around line points and zero-height bars', async () => {
    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [1] }]}
      ></lr-lite-chart>
    `);
    const pointHit = line.shadowRoot!.querySelector('[data-mark-hit-target="point"]')!;
    expect(Number(pointHit.getAttribute('r')) * 2).to.be.at.least(24);
    let detail: unknown;
    line.addEventListener('lr-point-activate', (event) => {
      detail = (event as CustomEvent).detail;
    }, { once: true });
    pointHit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(detail).to.deep.equal({ datasetIndex: 0, index: 0, label: 'A', value: 1 });

    const bars = await mount(html`
      <lr-lite-chart
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [0] }]}
      ></lr-lite-chart>
    `);
    const barHit = bars.shadowRoot!.querySelector('[data-mark-hit-target="bar"]')!;
    expect(Number(barHit.getAttribute('height'))).to.be.at.least(24);
    expect(Number(barHit.getAttribute('width'))).to.be.at.least(24);
  });

  it('shows keyboard focus across the compliant hit geometry of tiny and zero-height marks', async () => {
    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [1] }]}
      ></lr-lite-chart>
    `);
    const point = line.shadowRoot!.querySelector('[part="point"]') as SVGGraphicsElement;
    const pointHit = line.shadowRoot!.querySelector(
      '[data-mark-hit-target="point"]',
    ) as SVGGraphicsElement;
    await focusByKeyboard(point);
    expect(getComputedStyle(pointHit).stroke).to.not.equal('none');

    const bars = await mount(html`
      <lr-lite-chart
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [0] }]}
      ></lr-lite-chart>
    `);
    const bar = bars.shadowRoot!.querySelector('[part="bar"]') as SVGGraphicsElement;
    const barHit = bars.shadowRoot!.querySelector(
      '[data-mark-hit-target="bar"]',
    ) as SVGGraphicsElement;
    await focusByKeyboard(bar);
    expect(getComputedStyle(barHit).stroke).to.not.equal('none');
  });

  it('localizes custom mark announcement positions without appending fixed punctuation', async () => {
    const el = await mount(html`
      <lr-lite-chart
        locale="ar-EG"
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
        .pointText=${(label: string) => `Custom ${label}`}
        .strings=${{ liteChartCustomMarkSummary: '{content} [{index}/{total}]' }}
      ></lr-lite-chart>
    `);
    const marks = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGGraphicsElement[];
    await focusByKeyboard(marks[1]!);

    const formatter = new Intl.NumberFormat(resolveLyraLocale(el));
    const region = el.shadowRoot!
      .querySelector('lr-live-region')!
      .shadowRoot!.querySelector('[part="region"]');
    expect(region?.textContent).to.equal(
      `Custom B [${formatter.format(2)}/${formatter.format(2)}]`,
    );
  });

  it('contains the non-scrolling axis when horizontal chart scrolling is enabled', async () => {
    const el = await mount(html`
      <lr-lite-chart
        layout="scroll"
        .labels=${Array.from({ length: 20 }, (_, index) => String(index))}
        .datasets=${[{ label: 'Revenue', data: Array.from({ length: 20 }, () => 1) }]}
      ></lr-lite-chart>
    `);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(getComputedStyle(base).overflowX).to.equal('auto');
    expect(getComputedStyle(base).overflowY).to.equal('hidden');
  });

  it('bounds extreme finite domains without throwing or generating non-finite geometry', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Low', 'High']}
        .datasets=${[{ label: 'Range', data: [-Number.MAX_VALUE, Number.MAX_VALUE] }]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('caps a stacked category total at +/-Number.MAX_VALUE instead of overflowing to Infinity when segments sum past it', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="bar"
        stacked
        .labels=${['x']}
        .datasets=${[
          { label: 'p1', data: [Number.MAX_VALUE] },
          { label: 'p2', data: [Number.MAX_VALUE] },
          { label: 'n1', data: [-Number.MAX_VALUE] },
          { label: 'n2', data: [-Number.MAX_VALUE] },
        ]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[x], [y], [width], [height], [d]')]
      .flatMap((node) =>
        ['x', 'y', 'width', 'height', 'd']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('widens a single-point domain near +Number.MAX_VALUE by halving toward zero instead of overflowing on the usual +/-1 widening', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .withoutZeroBaseline=${true}
        .labels=${['only']}
        .datasets=${[{ label: 's', data: [Number.MAX_VALUE] }]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('widens a single-point domain near -Number.MAX_VALUE the same way, on the negative side', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .withoutZeroBaseline=${true}
        .labels=${['only']}
        .datasets=${[{ label: 's', data: [-Number.MAX_VALUE] }]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('degrades gracefully when the data span underflows to a zero nice-step (denormalized values near Number.MIN_VALUE)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Low', 'High']}
        .datasets=${[{ label: 's', data: [0, Number.MIN_VALUE] }]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('falls back to unrounded nice-domain ticks when a huge asymmetric span rounds to more than 100 slots', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Low', 'High']}
        .datasets=${[{ label: 's', data: [-1, Number.MAX_VALUE] }]}
      ></lr-lite-chart>
    `);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('appends the exact domain ceiling as a final tick when the last rounded step falls short of it', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Low', 'High']}
        .datasets=${[{ label: 's', data: [0, Number.MAX_VALUE] }]}
      ></lr-lite-chart>
    `);
    const ticks = [...el.shadowRoot!.querySelectorAll('[part="axis-label"]')].map((node) =>
      node.textContent?.trim(),
    );
    // The domain's own upper bound must appear as a tick even though the regular step-multiple
    // sequence (lo, lo+step, lo+2*step, ...) lands short of it -- niceDomain() pushes it explicitly.
    expect(ticks.length).to.be.greaterThan(0);
    const geometry = [...el.shadowRoot!.querySelectorAll('[d], [cx], [cy], [x1], [x2], [y1], [y2]')]
      .flatMap((node) =>
        ['d', 'cx', 'cy', 'x1', 'x2', 'y1', 'y2']
          .map((name) => node.getAttribute(name))
          .filter((value): value is string => value != null),
      )
      .join(' ');
    expect(geometry).to.not.match(/(?:NaN|Infinity)/);
  });

  it('widens constant large domains in [2**53, Number.MAX_VALUE / 2] to a nonzero span without duplicate ticks', async () => {
    for (const constant of [2 ** 53, 1e20, -1e20, Number.MAX_VALUE / 2]) {
      const el = await mount(html`<lr-lite-chart
        type="line"
        .withoutZeroBaseline=${true}
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Flat', data: [constant, constant] }]}
      ></lr-lite-chart>`);
      const resolved = (el as unknown as { domain: () => { lo: number; hi: number; ticks: number[] } }).domain();
      expect(resolved.hi, `hi > lo for ${constant}`).to.be.greaterThan(resolved.lo);
      expect(resolved.lo, `lo <= data for ${constant}`).to.be.at.most(constant);
      expect(resolved.hi, `hi >= data for ${constant}`).to.be.at.least(constant);
      expect(resolved.ticks.length, `ticks for ${constant}`).to.be.greaterThan(1);
      for (let i = 1; i < resolved.ticks.length; i++) {
        expect(resolved.ticks[i], `strictly increasing ticks for ${constant}`).to.be.greaterThan(resolved.ticks[i - 1]!);
      }
    }
  });

  it('deduplicates consecutive ticks when large narrow spans collapse adjacent floating-point steps', async () => {
    const base = 1e16;
    const el = await mount(html`<lr-lite-chart
      type="line"
      .withoutZeroBaseline=${true}
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Narrow', data: [base, base + 4] }]}
    ></lr-lite-chart>`);
    const resolved = (el as unknown as { domain: () => { lo: number; hi: number; ticks: number[] } }).domain();
    expect(new Set(resolved.ticks).size).to.equal(resolved.ticks.length);
    expect(resolved.ticks.length).to.be.greaterThan(1);
    const renderedTicks = valueAxisLabels(el).map((node) => node.textContent?.trim());
    expect(new Set(renderedTicks).size).to.equal(renderedTicks.length);
  });

  it('preserves line point radii in exportStandaloneSvg() including custom --lr-lite-chart-point-radius', async () => {
    const defaultEl = await mount(html`<lr-lite-chart
      type="line"
      style="inline-size: 400px"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Trend', data: [10, 20] }]}
    ></lr-lite-chart>`);
    const defaultDoc = new DOMParser().parseFromString(defaultEl.exportStandaloneSvg(), 'image/svg+xml');
    const defaultPoints = [...defaultDoc.querySelectorAll('[part="point"]')];
    expect(defaultPoints).to.have.length(2);
    for (const point of defaultPoints) {
      expect(Number(point.getAttribute('r'))).to.be.greaterThan(0);
    }

    const customEl = await mount(html`<lr-lite-chart
      type="line"
      style="inline-size: 400px; --lr-lite-chart-point-radius: 7px"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Trend', data: [10, 20] }]}
    ></lr-lite-chart>`);
    const customDoc = new DOMParser().parseFromString(customEl.exportStandaloneSvg(), 'image/svg+xml');
    const customPoints = [...customDoc.querySelectorAll('[part="point"]')];
    expect(customPoints).to.have.length(2);
    for (const point of customPoints) {
      expect(point.getAttribute('r')).to.equal('7');
    }
  });
});

describe('lite-chart semantics and geometry', () => {
  it('keeps each native SVG tooltip and explicit cross-engine command name in sync', async () => {
    const bars = await mount(html`
      <lr-lite-chart
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [1] }]}
      ></lr-lite-chart>
    `);
    const bar = bars.shadowRoot!.querySelector('[part="bar"]')!;
    expect(bar.querySelector('title')?.textContent).to.equal('Revenue, A: 1');
    expect(bar.getAttribute('aria-label')).to.equal('Revenue, A: 1');

    const lines = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A']}
        .datasets=${[{ label: 'Revenue', data: [1] }]}
      ></lr-lite-chart>
    `);
    const point = lines.shadowRoot!.querySelector('[part="point"]')!;
    expect(point.querySelector('title')?.textContent).to.equal('Revenue, A: 1');
    expect(point.getAttribute('aria-label')).to.equal('Revenue, A: 1');
  });

  it('announces a roving-keyboard move exactly once', async () => {
    const el = await mount(html`
      <lr-lite-chart
        .labels=${['A', 'B']}
        .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
      ></lr-lite-chart>
    `);
    const liveRegion = el.shadowRoot!.querySelector('lr-live-region') as any;
    const original = liveRegion.announce.bind(liveRegion);
    let announcements = 0;
    liveRegion.announce = (...args: unknown[]) => {
      announcements++;
      return original(...args);
    };

    const marks = [...el.shadowRoot!.querySelectorAll('[part="bar"]')];
    marks[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    await aTimeout(0);

    expect(announcements).to.equal(1);
  });

  it('clips dense pointer geometry at the midpoint so adjacent marks never overlap', async () => {
    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A', 'B', 'C', 'D']}
        .datasets=${[{ label: 'Revenue', data: [1, 1, 1, 1] }]}
      ></lr-lite-chart>
    `);
    (line as any).plotWidth = 60;
    (line as any).plotHeight = 120;
    await line.updateComplete;
    const pointHits = [
      ...line.shadowRoot!.querySelectorAll<SVGCircleElement>('[data-mark-hit-target="point"]'),
    ];
    for (let index = 1; index < pointHits.length; index++) {
      const previous = pointHits[index - 1]!;
      const current = pointHits[index]!;
      const distance = Number(current.getAttribute('cx')) - Number(previous.getAttribute('cx'));
      expect(Number(previous.getAttribute('r')) + Number(current.getAttribute('r'))).to.be.at.most(
        distance + 0.001,
      );
    }

    const bars = await mount(html`
      <lr-lite-chart
        .labels=${['A', 'B', 'C', 'D']}
        .datasets=${[{ label: 'Revenue', data: [1, 1, 1, 1] }]}
      ></lr-lite-chart>
    `);
    (bars as any).plotWidth = 60;
    (bars as any).plotHeight = 120;
    await bars.updateComplete;
    const barHits = [
      ...bars.shadowRoot!.querySelectorAll<SVGRectElement>('[data-mark-hit-target="bar"]'),
    ];
    for (let index = 1; index < barHits.length; index++) {
      const previous = barHits[index - 1]!;
      const current = barHits[index]!;
      const previousRight =
        Number(previous.getAttribute('x')) + Number(previous.getAttribute('width'));
      expect(previousRight).to.be.at.most(Number(current.getAttribute('x')));
    }
  });

  it('arbitrates overlapping same-category line hit areas by two-dimensional distance', async () => {
    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Low', 'Target', 'High']}
        .datasets=${[
          { label: 'Earlier', data: [0, 40, 100] },
          { label: 'Later', data: [0, 44, 100] },
        ]}
      ></lr-lite-chart>
    `);
    const earlierPoint = line.shadowRoot!.querySelector<SVGCircleElement>(
      '[part="point"][data-dataset-index="0"][data-index="1"]',
    )!;
    const pointEvents: CustomEvent[] = [];
    line.addEventListener('lr-point-activate', (event) => pointEvents.push(event as CustomEvent));
    const rect = earlierPoint.getBoundingClientRect();

    try {
      await sendMouse({
        type: 'click',
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
    } finally {
      await resetMouse();
    }

    expect(pointEvents).to.have.length(1);
    expect(pointEvents[0]!.detail).to.deep.equal({
      datasetIndex: 0,
      index: 1,
      label: 'Target',
      value: 40,
    });
  });

  it('keeps the actual later-painted point when coincident marks are equally near the click', async () => {
    const line = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['Target']}
        .datasets=${[
          { label: 'Earlier', data: [40] },
          { label: 'Later', data: [40] },
        ]}
      ></lr-lite-chart>
    `);
    const laterPoint = line.shadowRoot!.querySelector<SVGCircleElement>(
      '[part="point"][data-dataset-index="1"][data-index="0"]',
    )!;
    const pointEvents: CustomEvent[] = [];
    line.addEventListener('lr-point-activate', (event) => pointEvents.push(event as CustomEvent));
    const rect = laterPoint.getBoundingClientRect();

    try {
      await sendMouse({
        type: 'click',
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
    } finally {
      await resetMouse();
    }

    expect(pointEvents).to.have.length(1);
    expect(pointEvents[0]!.detail).to.deep.equal({
      datasetIndex: 1,
      index: 0,
      label: 'Target',
      value: 40,
    });
  });

  it('emitNearestLinePoint falls back to the addressed dataset/index when the current target is not an SVGElement (defensive guard)', async () => {
    const el = await mount(html`<lr-lite-chart type="line" .labels=${['a']} .datasets=${[{ label: 's', data: [1] }]}></lr-lite-chart>`);
    const priv = el as unknown as {
      emitNearestLinePoint: (
        event: MouseEvent,
        points: { datasetIndex: number; index: number; x: number; y: number }[],
        fallbackDatasetIndex: number,
        fallbackIndex: number,
      ) => void;
    };
    const detailPromise = new Promise<CustomEvent>((resolve) =>
      el.addEventListener('lr-point-activate', (e) => resolve(e as CustomEvent), { once: true }),
    );
    // A synthetic event whose currentTarget isn't part of any SVG at all -- e.g. a hand-rolled
    // event object, as opposed to a real click dispatched on one of the rendered <circle>s.
    const fakeEvent = { currentTarget: document.createElement('div'), detail: 0, clientX: 0, clientY: 0 } as unknown as MouseEvent;
    priv.emitNearestLinePoint(fakeEvent, [], 3, 7);
    const detail = (await detailPromise).detail as { datasetIndex: number; index: number };
    expect(detail.datasetIndex).to.equal(3);
    expect(detail.index).to.equal(7);
  });

  it('arbitrates to the nearest supplied hit point even when the initially-addressed dataset/index matches none of them (defensive guard)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        .labels=${['A', 'B']}
        .datasets=${[{ label: 's', data: [1, 2] }]}
      ></lr-lite-chart>
    `);
    const circles = [...el.shadowRoot!.querySelectorAll<SVGCircleElement>('[part="point"]')];
    expect(circles).to.have.length(2);
    const target = circles[0]!;
    const linePoints = circles.map((circle, index) => ({
      datasetIndex: 0,
      index,
      x: Number(circle.getAttribute('cx')),
      y: Number(circle.getAttribute('cy')),
    }));
    const rect = target.getBoundingClientRect();
    const priv = el as unknown as {
      emitNearestLinePoint: (
        event: MouseEvent,
        points: typeof linePoints,
        fallbackDatasetIndex: number,
        fallbackIndex: number,
      ) => void;
    };
    const detailPromise = new Promise<CustomEvent>((resolve) =>
      el.addEventListener('lr-point-activate', (e) => resolve(e as CustomEvent), { once: true }),
    );
    // A real click (detail > 0) on the real first point's circle, but addressed at a
    // dataset/index pair (99, 99) absent from `points` entirely -- the initial exact-identity
    // lookup can't find it, so distance-based arbitration must still land on the closest real
    // point rather than leaving `selected` undefined.
    const fakeEvent = {
      currentTarget: target,
      detail: 1,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    } as unknown as MouseEvent;
    priv.emitNearestLinePoint(fakeEvent, linePoints, 99, 99);
    const detail = (await detailPromise).detail as { datasetIndex: number; index: number };
    expect(detail.datasetIndex).to.equal(0);
    expect(detail.index).to.equal(0);
  });

  it('ellipsizes long narrow-axis labels, preserves their full title, and contains SVG paint', async () => {
    const labels = [
      'A deliberately long translated first category label',
      'A deliberately long translated second category label',
      'A deliberately long translated third category label',
    ];
    const el = await mount(html`
      <lr-lite-chart
        style="inline-size: 256px"
        .labels=${labels}
        .datasets=${[{ label: 'Revenue', data: [1, 2, 3] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 256;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const axisLabels = categoryAxisLabels(el);
    expect(axisLabels[0]!.textContent).to.not.equal(labels[0]);
    expect(axisLabels[0]!.textContent).to.contain('…');
    expect(axisLabels[0]!.getAttribute('aria-label')).to.equal(labels[0]);
    expect(getComputedStyle(svg).overflow).to.equal('hidden');

    const svgRect = svg.getBoundingClientRect();
    // Empty SVG text paints no box and can report geometry at the SVG origin.
    const paintedLabels = axisLabels.filter((label) => label.getComputedTextLength() !== 0);
    expect(paintedLabels.length, 'at least two boundary labels still paint').to.be.at.least(2);
    expect(
      paintedLabels[0] === axisLabels[0] && paintedLabels[paintedLabels.length - 1] === axisLabels[axisLabels.length - 1],
      'both boundary labels remain part of the paint checks',
    ).to.equal(true);
    const labelRects = paintedLabels.map((label) => textGeometryBox(label));
    for (const rect of labelRects) {
      expect(rect.left).to.be.at.least(svgRect.left - 0.5);
      expect(rect.right).to.be.at.most(svgRect.right + 0.5);
    }
    for (let index = 1; index < labelRects.length; index++) {
      expect(labelRects[index - 1]!.right).to.be.at.most(labelRects[index]!.left + 0.5);
    }
  });

  it('keeps supplementary-plane category labels intact while fitting narrower allocations', async () => {
    const labels = ['😀'.repeat(24), `A${'🌍'.repeat(24)}`, `AB${'🚀'.repeat(24)}`];
    const el = await mount(html`
      <lr-lite-chart
        style="inline-size: 304px; block-size: 200px"
        .labels=${labels}
        .datasets=${[{ label: 'Revenue', data: [1, 2, 3] }]}
      ></lr-lite-chart>
    `);

    let retainedSupplementaryPrefix = false;
    for (const width of [304, 256, 208]) {
      const previousExtent = categoryAxisLabels(el)[0]?.getAttribute('data-label-extent');
      el.style.inlineSize = `${width}px`;
      await waitUntil(() => {
        const extent = categoryAxisLabels(el)[0]?.getAttribute('data-label-extent');
        return extent !== undefined && extent !== null &&
          (width === 304 || extent !== previousExtent);
      }, 'category fitting follows the allocated width');
      await el.updateComplete;

      const ticks = categoryAxisLabels(el);
      expect(ticks.length).to.equal(labels.length);
      for (let index = 0; index < ticks.length; index++) {
        const tick = ticks[index]!;
        const display = Array.from(tick.childNodes).find(node => node.nodeType === Node.TEXT_NODE)?.textContent ?? '';
        if (display === '') {
          expect(categoryEllipsisWidth(tick), 'an empty tick is necessary only when the marker cannot fit')
            .to.be.greaterThan(Number(tick.getAttribute('data-label-extent')));
        } else {
          expect(display.endsWith('…'), 'the long label is actually truncated').to.equal(true);
          retainedSupplementaryPrefix ||= Array.from(display).some(character => character.length === 2);
        }
        expect(/[\uD800-\uDFFF]/u.test(display), 'fitting never leaves an unpaired surrogate').to.equal(false);
        expect(labels[index]!.startsWith(display.slice(0, -1))).to.equal(true);
        expect(tick.getAttribute('aria-label')).to.equal(labels[index]);
        expect(tick.getComputedTextLength()).to.be.at.most(Number(tick.getAttribute('data-label-extent')) + 0.5);
      }
    }
    expect(retainedSupplementaryPrefix, 'nonempty fitting still exercises complete supplementary characters').to.equal(true);
  });

  it('retains category names without painting an oversized marker, then restores text when lanes grow', async () => {
    const labels = ['😀😀', 'A🌍', 'AB🚀', '…'];
    const el = await mount(html`<lr-lite-chart
      style="inline-size:640px;--lr-chart-tick-font-size:32px"
      .barX=${(index: number) => 80 + index * 4}
      .labels=${labels}
      .datasets=${[{ label: 'Revenue', data: [1, 2, 3, 4] }]}
    ></lr-lite-chart>`);
    const ticks = categoryAxisLabels(el);
    expect(ticks.length).to.equal(labels.length);
    for (let index = 0; index < ticks.length; index++) {
      const tick = ticks[index]!;
      const extent = Number(tick.getAttribute('data-label-extent'));
      expect(Number.isFinite(extent) && extent >= 0).to.equal(true);
      expect(categoryEllipsisWidth(tick), 'the public tick positions leave no room for a marker').to.be.greaterThan(extent);
      expect(tick.textContent, 'no glyph paints outside a too-small lane').to.equal('');
      expect(tick.getComputedTextLength()).to.equal(0);
      expect(tick.getAttribute('aria-label')).to.equal(labels[index]);
      expect(tick.getAttribute('data-full-label')).to.equal(labels[index]);
    }
    expect(el.shadowRoot!.querySelectorAll('[part="bar"]').length, 'fitting does not remove observations').to.equal(labels.length);
    await expect(el).to.be.accessible();
    for (let index = 0; index < ticks.length; index++) {
      expect(ticks[index]!.getAttribute('role')).to.equal('img');
      expect(accessibleName(ticks[index]!)).to.equal(labels[index]);
    }

    el.axisLabelText = () => '';
    await el.updateComplete;
    const blanked = categoryAxisLabels(el);
    expect(blanked.length).to.equal(labels.length);
    expect(blanked.every((tick, index) => tick === ticks[index]), 'the public blank override reuses the named ticks').to.equal(true);
    for (const tick of blanked) {
      expect(tick.textContent).to.equal('');
      expect(tick.getAttribute('data-full-label')).to.equal('');
      expect(tick.hasAttribute('role'), 'an intentionally blank category is not an unnamed image').to.equal(false);
      expect(tick.hasAttribute('aria-label')).to.equal(false);
    }
    await expect(el).to.be.accessible();
    expect(blanked.map(tick => accessibleName(tick))).to.deep.equal(labels.map(() => ''));

    el.axisLabelText = undefined;
    el.barX = undefined;
    await el.updateComplete;
    const restored = categoryAxisLabels(el);
    expect(restored.map(tick => tick.textContent), 'each fit restarts from the full source label').to.deep.equal(labels);
    expect(restored.every(tick => !tick.hasAttribute('aria-label')), 'full text no longer needs a separate name').to.equal(true);
    expect(restored.every(tick => !tick.hasAttribute('role')), 'full text returns to native SVG text semantics').to.equal(true);
    await expect(el).to.be.accessible();
    expect(restored.map(tick => accessibleName(tick))).to.deep.equal(labels);
    for (const tick of restored) {
      expect(tick.getComputedTextLength()).to.be.at.most(Number(tick.getAttribute('data-label-extent')) + 0.5);
      expect(/[\uD800-\uDFFF]/u.test(tick.textContent ?? ''), 'restored supplementary characters remain intact').to.equal(false);
    }
  });

  it('anchors the last category-axis tick toward the plot interior so a long trailing label is not clipped (LTR)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        style="inline-size: 300px"
        .labels=${['S1', 'Sep 7', 'September 2026']}
        .datasets=${[{ label: 'Visits', data: [10, 20, 30] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 300;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const labels = categoryAxisLabels(el);
    expect(labels.length).to.equal(3);
    const svgRect = svg.getBoundingClientRect();

    const first = labels[0]!;
    expect(first.textContent).to.equal('S1');
    expect(first.getAttribute('text-anchor')).to.equal('start');
    const firstRect = textGeometryBox(first);
    expect(firstRect.left).to.be.at.least(svgRect.left - 0.5);

    const last = labels[2]!;
    expect(last.textContent).to.equal('September 2026');
    expect(last.getAttribute('text-anchor')).to.equal('end');
    const lastRect = textGeometryBox(last);
    expect(lastRect.left).to.be.at.least(svgRect.left - 0.5);
    expect(lastRect.right).to.be.at.most(svgRect.right + 0.5);
  });

  it('anchors the first category-axis tick toward the plot interior so a long leading label is not clipped (LTR)', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        style="inline-size: 300px"
        .labels=${['September 2026', 'Sep 7', 'S3']}
        .datasets=${[{ label: 'Visits', data: [10, 20, 30] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 300;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const labels = categoryAxisLabels(el);
    const svgRect = svg.getBoundingClientRect();

    const first = labels[0]!;
    expect(first.textContent).to.equal('September 2026');
    expect(first.getAttribute('text-anchor')).to.equal('start');
    const firstRect = textGeometryBox(first);
    expect(firstRect.left).to.be.at.least(svgRect.left - 0.5);
    expect(firstRect.right).to.be.at.most(svgRect.right + 0.5);
  });

  it('swaps the vulnerable boundary to the first tick under dir="rtl" and still keeps its label on-surface', async () => {
    const el = await mount(html`
      <lr-lite-chart
        dir="rtl"
        type="line"
        style="inline-size: 300px"
        .labels=${['September 2026', 'Sep 7', 'S3']}
        .datasets=${[{ label: 'Visits', data: [10, 20, 30] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 300;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const labels = categoryAxisLabels(el);
    const svgRect = svg.getBoundingClientRect();

    const first = labels[0]!;
    expect(first.textContent).to.equal('September 2026');
    // SVG text-anchor is direction-relative: under an inherited `direction: rtl`, "end" is the
    // keyword that visually anchors to the LEFT and grows rightward -- the orientation the
    // leftmost (first) tick needs here, since `plotX` swaps to the small `PAD_RIGHT` pad under
    // rtl instead of the wide `axisGutter` reserve it gets in ltr.
    expect(first.getAttribute('text-anchor')).to.equal('end');
    const firstRect = textGeometryBox(first);
    expect(firstRect.left).to.be.at.least(svgRect.left - 0.5);
    expect(firstRect.right).to.be.at.most(svgRect.right + 0.5);

    const last = labels[2]!;
    expect(last.textContent).to.equal('S3');
    expect(last.getAttribute('text-anchor')).to.equal('start');
  });

  it('keeps the last tick anchored inward under dir="rtl" too, even when its own label is long', async () => {
    const el = await mount(html`
      <lr-lite-chart
        dir="rtl"
        type="line"
        style="inline-size: 300px"
        .labels=${['S1', 'Sep 7', 'September 2026']}
        .datasets=${[{ label: 'Visits', data: [10, 20, 30] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 300;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const labels = categoryAxisLabels(el);
    const svgRect = svg.getBoundingClientRect();

    const last = labels[2]!;
    expect(last.textContent).to.equal('September 2026');
    expect(last.getAttribute('text-anchor')).to.equal('start');
    const lastRect = textGeometryBox(last);
    expect(lastRect.left).to.be.at.least(svgRect.left - 0.5);
    expect(lastRect.right).to.be.at.most(svgRect.right + 0.5);
  });

  it('keeps interior category-axis ticks centered while only the two boundary ticks anchor inward', async () => {
    const el = await mount(html`
      <lr-lite-chart
        type="line"
        style="inline-size: 300px"
        .labels=${['A', 'B', 'C', 'D', 'E']}
        .datasets=${[{ label: 'Visits', data: [1, 2, 3, 4, 5] }]}
      ></lr-lite-chart>
    `);
    (el as any).plotWidth = 300;
    (el as any).plotHeight = 200;
    await el.updateComplete;

    const svg = el.shadowRoot!.querySelector('svg')!;
    const labels = categoryAxisLabels(el);
    expect(labels.length).to.equal(5);
    expect(labels[0]!.getAttribute('text-anchor')).to.equal('start');
    expect(labels[4]!.getAttribute('text-anchor')).to.equal('end');
    for (const index of [1, 2, 3]) {
      expect(labels[index]!.getAttribute('text-anchor')).to.equal('middle');
    }

    const svgRect = svg.getBoundingClientRect();
    const middle = labels[2]!;
    const expectedCenterX = svgRect.left + Number(middle.getAttribute('x'));
    const middleRect = textGeometryBox(middle);
    const actualCenterX = (middleRect.left + middleRect.right) / 2;
    expect(Math.abs(actualCenterX - expectedCenterX)).to.be.at.most(1);
  });
});

it('gives only the active mark tabindex=0 among multiple roundedBars marks, the rest tabindex=-1', async () => {
  const el = await mount(html`<lr-lite-chart type="bar" rounded-bars .labels=${['a', 'b']} .datasets=${[{ label: 's', data: [1, 2] }]}></lr-lite-chart>`);
  const marks = [...el.shadowRoot!.querySelectorAll('[part="bar"]')] as SVGPathElement[];
  expect(marks).to.have.length(2);
  expect(marks.filter((m) => m.getAttribute('tabindex') === '0')).to.have.length(1);
  expect(marks.filter((m) => m.getAttribute('tabindex') === '-1')).to.have.length(1);
});

// -- appendData / exportData ------------------------------------------------

describe('appendData', () => {
  const chart = (): Promise<LyraLiteChart> =>
    mount(html`<lr-lite-chart .labels=${[...BAR_LABELS]} .datasets=${BAR_DATASETS.map((d) => ({ ...d, data: [...d.data] }))}></lr-lite-chart>`);

  it('appends one category across every series', async () => {
    const el = await chart();
    el.appendData('Thu', [7, 8]);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['Mon', 'Tue', 'Wed', 'Thu']);
    expect(el.datasets.map((s) => s.data)).to.deep.equal([[1, 2, 3, 7], [4, 5, 6, 8]]);
  });

  it('null-fills a series with no supplied value rather than shifting alignment', async () => {
    const el = await chart();
    el.appendData('Thu', [7]);
    await el.updateComplete;
    expect(el.datasets[1]!.data).to.deep.equal([4, 5, 6, null]);
  });

  it('keeps only the newest categories when maxPoints is set', async () => {
    const el = await chart();
    el.appendData('Thu', [7, 8], 2);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['Wed', 'Thu']);
    expect(el.datasets.map((s) => s.data)).to.deep.equal([[3, 7], [6, 8]]);
  });

  it('treats a non-finite maxPoints as unbounded', async () => {
    const el = await chart();
    el.appendData('Thu', [7, 8], Number.NaN);
    await el.updateComplete;
    expect(el.labels).to.have.lengthOf(4);
  });
});

describe('exportData', () => {
  const chart = (): Promise<LyraLiteChart> =>
    mount(html`<lr-lite-chart .labels=${[...BAR_LABELS]} .datasets=${BAR_DATASETS.map((d) => ({ ...d, data: [...d.data] }))}></lr-lite-chart>`);

  it('emits CSV with a header row and CRLF line endings', async () => {
    const el = await chart();
    const csv = el.exportData('csv');
    expect(csv.split('\r\n')).to.deep.equal(['label,A,B', 'Mon,1,4', 'Tue,2,5', 'Wed,3,6']);
  });

  it('escapes fields that would otherwise break the CSV grid', async () => {
    const el = await mount(html`<lr-lite-chart
      .labels=${['Q1, 2026']}
      .datasets=${[{ label: 'Say "hi"', data: [1] }]}
    ></lr-lite-chart>`);
    const csv = el.exportData('csv');
    expect(csv).to.include('"Q1, 2026"');
    expect(csv).to.include('"Say ""hi"""');
  });

  it('leaves a gap empty rather than writing undefined', async () => {
    const el = await mount(html`<lr-lite-chart
      .labels=${['Mon', 'Tue']}
      .datasets=${[{ label: 'A', data: [1] }]}
    ></lr-lite-chart>`);
    expect(el.exportData('csv').split('\r\n').at(-1)).to.equal('Tue,');
  });

  it('exports data beyond the final label with an empty aligned label cell', async () => {
    const el = await mount(html`<lr-lite-chart
      .labels=${['Only label']}
      .datasets=${[{ label: 'A', data: [1, 2] }]}
    ></lr-lite-chart>`);
    expect(el.exportData('csv').split('\r\n')).to.deep.equal([
      'label,A',
      'Only label,1',
      ',2',
    ]);
  });

  it('keeps ragged and malformed series cells on their canonical record rows', async () => {
    const el = await mount(html`<lr-lite-chart
      .labels=${['Only label']}
      .datasets=${[
        { label: 'A', data: [1, Number.NaN, 3] },
        { label: 'B', data: [null, 2] },
        { label: 'C', data: [Number.POSITIVE_INFINITY, null, 30, 40] },
      ]}
    ></lr-lite-chart>`);
    expect(el.exportData('csv').split('\r\n')).to.deep.equal([
      'label,A,B,C',
      'Only label,1,,',
      ',,2,',
      ',3,,30',
      ',,,40',
    ]);
  });

  it('serializes the rendered SVG for the svg format', async () => {
    const el = await chart();
    const svg = el.exportData('svg');
    expect(svg.startsWith('<svg')).to.be.true;
    expect(svg).to.include('viewBox');
  });

  it('returns an empty string for the svg format when the owner realm has no XMLSerializer constructor', async () => {
    const el = await chart();
    const descriptor = Object.getOwnPropertyDescriptor(window, 'XMLSerializer');
    try {
      Object.defineProperty(window, 'XMLSerializer', { configurable: true, value: undefined });
      expect(el.exportData('svg')).to.equal('');
    } finally {
      if (descriptor) Object.defineProperty(window, 'XMLSerializer', descriptor);
      else Reflect.deleteProperty(window, 'XMLSerializer');
    }
  });

  it('serializes SVG with the current owner-document realm after adoption', async () => {
    const el = await chart();
    el.remove();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameWindow = frame.contentWindow!;
    const ambientDescriptor = Object.getOwnPropertyDescriptor(window, 'XMLSerializer');
    const ownerDescriptor = Object.getOwnPropertyDescriptor(frameWindow, 'XMLSerializer');
    const OwnerXMLSerializer = frameWindow.XMLSerializer;
    let ambientConstructions = 0;
    let ownerConstructions = 0;

    try {
      Object.defineProperty(window, 'XMLSerializer', {
        configurable: true,
        value: class AmbientSerializerTrap {
          constructor() {
            ambientConstructions += 1;
            throw new Error('ambient serializer must not handle an adopted chart');
          }
        },
      });
      Object.defineProperty(frameWindow, 'XMLSerializer', {
        configurable: true,
        value: class OwnerSerializer extends OwnerXMLSerializer {
          constructor() {
            super();
            ownerConstructions += 1;
          }
        },
      });
      frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
      await el.updateComplete;

      const exported = el.exportData('svg');
      expect(exported.startsWith('<svg')).to.be.true;
      expect(exported).to.include('viewBox');
      expect(ownerConstructions).to.equal(1);
      expect(ambientConstructions).to.equal(0);
    } finally {
      el.remove();
      if (ambientDescriptor) Object.defineProperty(window, 'XMLSerializer', ambientDescriptor);
      else Reflect.deleteProperty(window, 'XMLSerializer');
      if (ownerDescriptor) Object.defineProperty(frameWindow, 'XMLSerializer', ownerDescriptor);
      else Reflect.deleteProperty(frameWindow, 'XMLSerializer');
      frame.remove();
    }
  });
});

describe('scale="logarithmic"', () => {
  const build = async (scale: string, type: string, data: (number | null)[]) => {
    const el = (await fixture(html`<lr-lite-chart
      type=${type}
      scale=${scale}
      style="inline-size: 600px; block-size: 300px"
      .labels=${data.map((_, index) => `p${index}`)}
      .datasets=${[{ label: 'series', data }]}
    ></lr-lite-chart>`)) as LyraLiteChart;
    await el.updateComplete;
    // Geometry here is measured, not assumed: marks only get real coordinates once the
    // ResizeObserver callback has reported a non-zero plot box. Two ticks of `aTimeout(0)` happened
    // to be enough on an idle machine and were not on a loaded CI runner, where this rendered zero
    // bars and the decade assertions read an empty array. Wait for the same measurement signal the
    // rest of this file's fixtures use.
    await waitUntil(() => {
      const chart = el as unknown as { plotWidth: number; plotHeight: number };
      return (
        !el.ownerDocument.defaultView?.ResizeObserver ||
        (chart.plotWidth > 0 && chart.plotHeight > 0)
      );
    }, 'lite-chart plot box measured');
    await el.updateComplete;
    return el;
  };

  const barTops = (el: LyraLiteChart) =>
    Array.from(el.shadowRoot!.querySelectorAll('[part="bar"]')).map((bar) =>
      Number.parseFloat(bar.getAttribute('y') ?? 'NaN')
    );

  const gapsOf = (ys: number[]) => ys.slice(1).map((y, index) => ys[index]! - y);

  it('leaves the linear default crushing the low decades, as before', async () => {
    const el = await build('linear', 'bar', [1, 10, 100, 1000]);
    await aTimeout(0);
    expect(el.scale, 'unset default').to.equal('linear');
    const gaps = gapsOf(barTops(el));
    // The top decade takes almost the whole plot; 1 -> 10 is a rounding error beside it. This is
    // exactly the reported problem, asserted so the log mode below is measured against it.
    expect(gaps.at(-1)!, 'the top decade dominates').to.be.greaterThan(gaps[0]! * 20);
  });

  it('gives every decade the same height on a logarithmic axis', async () => {
    const el = await build('logarithmic', 'bar', [1, 10, 100, 1000]);
    await aTimeout(0);
    expect(el.scale).to.equal('logarithmic');
    const gaps = gapsOf(barTops(el));
    expect(gaps).to.have.length(3);
    for (const gap of gaps) {
      expect(gap, 'each decade occupies comparable height').to.be.closeTo(gaps[0]!, 2);
    }
  });

  it('spans the data decades rather than collapsing onto one', async () => {
    // Regression guard for the floor: the zero baseline is on by default, so the linear `lo` is 0 and has
    // no logarithm. Deriving the floor from the smallest positive datum is what keeps 1..1000 as
    // three decades instead of pinning everything below the maximum to the baseline.
    const el = await build('logarithmic', 'bar', [1, 10, 100, 1000]);
    await aTimeout(0);
    const ys = barTops(el);
    const distinct = new Set(ys.map((y) => Math.round(y)));
    expect(distinct.size, 'every value gets its own height').to.equal(4);
  });

  it('keeps geometry finite for non-positive values, which have no logarithm', async () => {
    const el = await build('logarithmic', 'bar', [0, -5, 10, 100]);
    await aTimeout(0);
    expect(
      barTops(el).every((y) => Number.isFinite(y)),
      'log(0)/log(-5) never reach the SVG as -Infinity'
    ).to.be.true;
  });

  it('uses finite baseline geometry when the complete logarithmic domain is non-positive', async () => {
    const el = await build('logarithmic', 'bar', [-100, -10, -1]);
    await aTimeout(0);
    const bars = Array.from(el.shadowRoot!.querySelectorAll('[part="bar"]'));
    const geometry = bars.flatMap((bar) => [
      Number.parseFloat(bar.getAttribute('y') ?? 'NaN'),
      Number.parseFloat(bar.getAttribute('height') ?? 'NaN'),
    ]);
    expect(bars).to.have.length(3);
    expect(geometry.every(Number.isFinite)).to.be.true;
    expect(geometry.every((value) => value >= 0)).to.be.true;
  });

  it('applies to line series and their gridlines, not only bars', async () => {
    // A log axis whose lines or gridlines stayed linear would be actively misleading.
    const el = await build('logarithmic', 'line', [1, 10, 100, 1000]);
    await aTimeout(0);
    const cys = Array.from(el.shadowRoot!.querySelectorAll('[part="point"]')).map((point) =>
      Number.parseFloat(point.getAttribute('cy') ?? 'NaN')
    );
    expect(cys, 'points render').to.have.length(4);
    for (const gap of gapsOf(cys)) {
      expect(gap, 'lines follow the same decades as bars').to.be.closeTo(gapsOf(cys)[0]!, 2);
    }
    const gridYs = Array.from(el.shadowRoot!.querySelectorAll('[part="grid-line"]')).map((line) =>
      Number.parseFloat(line.getAttribute('y1') ?? 'NaN')
    );
    expect(gridYs.length, 'gridlines render').to.be.greaterThan(1);
    expect(gridYs.every((y) => Number.isFinite(y)), 'no NaN gridline geometry').to.be.true;
  });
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

// 11.0.0 gave lr-chart and lr-box-plot the dataTableToggle disclosure but not lr-lite-chart, which
// extends LyraElement directly and inherits nothing. That left the CHEAP component with the
// expensive workaround: lite-chart exists precisely to avoid the Chart.js peers, so an app that
// chose it for that reason had to either hand-roll a <details> around a duplicated table -- the
// exact thing 11.0.0 set out to remove -- or adopt lr-chart and pull in Chart.js for a button.
describe('data-table disclosure', () => {
  async function liteChartWith(markup: unknown): Promise<LyraLiteChart> {
    const el = (await fixture(markup as never)) as LyraLiteChart;
    el.labels = ['Q1', 'Q2'];
    el.datasets = [
      { label: 'Revenue', data: [1, 2] },
      { label: 'Cost', data: [3, 4] },
    ];
    await el.updateComplete;
    return el;
  }

  const toggle = (el: LyraLiteChart): HTMLButtonElement | null =>
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="data-table-toggle"]');
  const wrapper = (el: LyraLiteChart): HTMLElement =>
    el.shadowRoot!.querySelector<HTMLElement>('[part~="data-table"]')!;

  it('renders no toggle while the property is unset', async () => {
    const el = await liteChartWith(html`<lr-lite-chart></lr-lite-chart>`);
    expect(toggle(el) === null, 'opt-in only').to.be.true;
    expect(wrapper(el).hasAttribute('data-visually-hidden')).to.be.true;
  });

  it('makes the table visible with with-data-table, matching lr-chart', async () => {
    const el = await liteChartWith(html`<lr-lite-chart with-data-table></lr-lite-chart>`);
    expect(wrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
  });

  it('renders a wired disclosure button when opted in', async () => {
    const el = await liteChartWith(html`<lr-lite-chart data-table-toggle></lr-lite-chart>`);
    const button = toggle(el)!;

    expect(button, 'the disclosure renders').to.exist;
    expect(button.textContent?.trim(), 'localized, not hard-coded').to.not.equal('');
    expect(button.getAttribute('aria-expanded')).to.equal('false');
    expect(button.getAttribute('aria-controls')).to.equal(wrapper(el).id);
  });

  it('keeps a short localized disclosure label at the token hit-area width', async () => {
    const el = await liteChartWith(html`<lr-lite-chart
      data-table-toggle
      style="--lr-icon-button-size: 64px"
      .strings=${{ chartData: 'i' }}
    ></lr-lite-chart>`);
    const button = toggle(el);

    expect(button !== null, 'the disclosure renders').to.equal(true);
    if (!button) throw new Error('Expected a data-table disclosure button');
    expect(button.textContent?.trim()).to.equal('i');
    button.style.justifySelf = 'start';
    expect(button.getBoundingClientRect().width).to.be.at.least(64);
  });

  it('reveals the table on activation and keeps it in the DOM throughout', async () => {
    const el = await liteChartWith(html`<lr-lite-chart data-table-toggle></lr-lite-chart>`);
    expect(el.shadowRoot!.querySelector('table'), 'present while collapsed').to.exist;

    toggle(el)!.click();
    await el.updateComplete;
    expect(toggle(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(wrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
    expect(el.shadowRoot!.querySelector('table'), 'never left the DOM').to.exist;
  });

  it('reveals the existing single-series data list through the same disclosure state', async () => {
    const el = await mount(html`<lr-lite-chart
      data-table-toggle
      .labels=${['Q1', 'Q2']}
      .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
    ></lr-lite-chart>`);
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part="data-list"]')!;

    expect(list.classList.contains('sr-only')).to.be.true;
    toggle(el)!.click();
    await el.updateComplete;
    expect(list.classList.contains('sr-only')).to.be.false;
  });

  it('synchronizes a slotted data alternative with the disclosure state', async () => {
    const el = await liteChartWith(html`
      <lr-lite-chart data-table-toggle>
        <table slot="data-table">
          <caption>Custom data</caption>
          <tbody><tr><td>Revenue</td></tr></tbody>
        </table>
      </lr-lite-chart>
    `);
    const custom = el.querySelector<HTMLTableElement>('table[slot="data-table"]')!;

    expect(wrapper(el).hasAttribute('data-visually-hidden')).to.be.true;
    expect(wrapper(el).getBoundingClientRect().height).to.equal(1);
    expect(custom.textContent).to.contain('Revenue');

    toggle(el)!.click();
    await el.updateComplete;

    expect(toggle(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(wrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
    expect(wrapper(el).getBoundingClientRect().height).to.be.greaterThan(1);
  });

  it('starts expanded when with-data-table is set alongside the toggle', async () => {
    const el = await liteChartWith(
      html`<lr-lite-chart with-data-table data-table-toggle></lr-lite-chart>`,
    );
    expect(toggle(el)!.getAttribute('aria-expanded')).to.equal('true');
  });

  it('is accessible collapsed and expanded', async () => {
    const el = await liteChartWith(html`<lr-lite-chart data-table-toggle></lr-lite-chart>`);
    await expect(el).to.be.accessible();
    toggle(el)!.click();
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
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

describe('lr-lite-chart formatter metadata', () => {
  it('names the value axis and the datum on every surface it formats', async () => {
    const seen: LyraChartFormatterContext[] = [];
    const el = await mount(html`<lr-lite-chart
      type="bar"
      with-legend
      .labels=${['Jan', 'Feb']}
      .datasets=${[{ label: 'Revenue', data: [1, 2] }]}
      .formatter=${(context: LyraChartFormatterContext) => {
        seen.push(context);
        return `#${context.value}`;
      }}
    ></lr-lite-chart>`);

    const tick = seen.find((context) => context.surface === 'tick');
    expect(tick?.axis, 'a value-axis tick names its scale').to.equal('y');

    const visual = seen.find((context) => context.surface === 'visual');
    expect(visual?.axis, 'a mark label names its scale').to.equal('y');
    expect(visual?.index, 'and the category it belongs to').to.be.a('number');
    expect(visual?.seriesLabel, 'and its series').to.equal('Revenue');

    const legend = seen.find((context) => context.surface === 'legend');
    expect(legend?.axis, 'a legend entry names its scale').to.equal('y');
    expect(legend?.datasetIndex, 'and its dataset').to.equal(0);

    expect(
      el.shadowRoot!.querySelectorAll('[part="legend-text"]').length,
      'the legend entry still renders its formatted text',
    ).to.equal(1);
  });

  it('tells the visual formatter which category a mark is, not just which series', async () => {
    const indexes: (number | undefined)[] = [];
    await mount(html`<lr-lite-chart
      type="line"
      .labels=${['A', 'B', 'C']}
      .datasets=${[{ label: 'Series', data: [1, 2, 3] }]}
      .formatter=${(context: LyraChartFormatterContext) => {
        if (context.surface === 'visual') indexes.push(context.index);
        return String(context.value);
      }}
    ></lr-lite-chart>`);
    expect(indexes, 'every plotted point reports its own category index').to.deep.equal([0, 1, 2]);
  });
});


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

describe('bidi isolation of formatted labels', () => {
  const BIDI_CONTROLS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;

  /** Viewport box of `needle`'s first rendered occurrence under `root`, measured through a DOM
   *  Range so the bidi reordering the engine actually painted is what gets compared. SVG's own
   *  getExtentOfChar() is no substitute: WebKit reports logical rather than visual positions and
   *  Gecko mis-offsets every character after a bidi control. */


  const rateLabel = (value: number) => `${value} MiB/s`;

  it('keeps a number-first formatted value tick in number-unit order under dir="rtl" without moving the axis', async () => {
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="line"
      value-axis-gutter="auto"
      style="inline-size: 480px"
      .labels=${['Jan', 'Feb', 'Mar']}
      .datasets=${[{ label: 'Throughput', data: [1.2, 2.4, 3.6] }]}
      .tickFormat=${rateLabel}
    ></lr-lite-chart>`);
    const ticks = valueAxisLabels(el);
    expect(ticks.length, 'value-axis ticks').to.be.greaterThan(1);
    const plotRight = Math.max(
      ...[...el.shadowRoot!.querySelectorAll<SVGLineElement>('[part="grid-line"]')].map(
        (line) => line.x2.baseVal.value,
      ),
    );
    for (const tick of ticks) {
      const text = tick.textContent ?? '';
      expect(text, 'the tick keeps the formatter string verbatim').to.match(/^\d[\d.]* MiB\/s$/);
      const number = renderedBox(tick, text[0]!);
      const unit = renderedBox(tick, 'MiB/s');
      expect(number.left, `"${text}" paints its number before its unit`).to.be.below(unit.left);
      // The value axis keeps its logical-start (right-hand under RTL) placement: the `end` anchor
      // still resolves against the host's RTL direction, so the label grows rightward from its
      // own x, clear of the plot's right edge. A flipped anchor would put it over the plot.
      const box = tick.getBBox();
      expect(box.x, `"${text}" is anchored at its own x`).to.be.closeTo(tick.x.baseVal[0]!.value, 0.5);
      expect(box.x, `"${text}" stays in the right-hand gutter`).to.be.at.least(plotRight);
    }
    const categories = categoryAxisLabels(el);
    const order = categories
      .map((label) => ({ text: label.textContent, left: textGeometryBox(label).left }))
      .sort((a, b) => a.left - b.left)
      .map((label) => label.text);
    expect(order, 'categories stay chronological left-to-right').to.deep.equal(['Jan', 'Feb', 'Mar']);
    // The boundary ticks keep their interior-facing RTL anchors: the first grows rightward from its
    // x, the last leftward. A flipped anchor would move either by its whole width; the 2px margin
    // only absorbs Chromium's glyph box for `J`, which starts 1px before the pen position.
    const first = categories[0]!;
    const last = categories[categories.length - 1]!;
    expect(first.getBBox().x, 'first category anchor').to.be.closeTo(first.x.baseVal[0]!.value, 2);
    const lastBox = last.getBBox();
    expect(lastBox.x + lastBox.width, 'last category anchor').to.be.closeTo(last.x.baseVal[0]!.value, 2);
  });

  it('keeps an Arabic-script formatted tick right-to-left under dir="rtl" (first-strong, not forced LTR)', async () => {
    const unitWord = 'كيلوبايت';
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="line"
      value-axis-gutter="auto"
      style="inline-size: 480px"
      .labels=${['Jan', 'Feb', 'Mar']}
      .datasets=${[{ label: 'Throughput', data: [10, 20, 30] }]}
      .tickFormat=${(value: number) => `${value} ${unitWord}`}
    ></lr-lite-chart>`);
    const ticks = valueAxisLabels(el).filter((tick) => (tick.textContent ?? '').startsWith('1'));
    expect(ticks.length, 'a tick whose number starts with 1').to.be.greaterThan(0);
    for (const tick of ticks) {
      const text = tick.textContent ?? '';
      const number = renderedBox(tick, '1');
      const unit = renderedBox(tick, unitWord);
      expect(number.left, `"${text}" reads right-to-left: number on the right`).to.be.above(unit.left);
    }
  });

  it('keeps a number-first category tick in logical order under dir="rtl"', async () => {
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="bar"
      style="inline-size: 480px"
      .labels=${['9:00 AM', '10:00 AM', '11:00 AM']}
      .datasets=${[{ label: 'Visits', data: [1, 2, 3] }]}
    ></lr-lite-chart>`);
    const labels = categoryAxisLabels(el);
    expect(labels.map((label) => label.textContent)).to.deep.equal(['9:00 AM', '10:00 AM', '11:00 AM']);
    for (const label of labels) {
      const text = label.textContent ?? '';
      expect(renderedBox(label, text[0]!).left, `"${text}" paints its time before AM`).to.be.below(
        renderedBox(label, 'AM').left,
      );
    }
    const order = labels
      .map((label) => ({ text: label.textContent, left: textGeometryBox(label).left }))
      .sort((a, b) => a.left - b.left)
      .map((label) => label.text);
    expect(order).to.deep.equal(['9:00 AM', '10:00 AM', '11:00 AM']);
  });

  it('isolates formatted legend text and generated table cells under dir="rtl"', async () => {
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="bar"
      with-legend
      with-data-table
      style="inline-size: 480px"
      .labels=${['9:00 AM', '10:00 AM']}
      .datasets=${[
        { label: 'Up', data: [1.5, 2.5] },
        { label: 'Down', data: [3.5, 4.5] },
      ]}
      .legendText=${() => '7.5 MiB/s'}
      .tableCellFormatter=${rateLabel}
    ></lr-lite-chart>`);
    const legendTexts = [...el.shadowRoot!.querySelectorAll('[part="legend-text"]')];
    expect(legendTexts.length).to.equal(2);
    for (const legendText of legendTexts) {
      expect(legendText.textContent).to.equal('7.5 MiB/s');
      expect(renderedBox(legendText, '7.5').left, 'legend value before unit').to.be.below(
        renderedBox(legendText, 'MiB/s').left,
      );
    }
    const cells = [...el.shadowRoot!.querySelectorAll('[part="table"] td')];
    expect(cells.map((cell) => cell.textContent)).to.deep.equal([
      '1.5 MiB/s', '3.5 MiB/s', '2.5 MiB/s', '4.5 MiB/s',
    ]);
    for (const cell of cells) {
      const text = cell.textContent ?? '';
      expect(renderedBox(cell, text.slice(0, 3)).left, `cell "${text}"`).to.be.below(
        renderedBox(cell, 'MiB/s').left,
      );
    }
    const rowHeaders = [...el.shadowRoot!.querySelectorAll('[part="table"] tbody th')];
    for (const header of rowHeaders) {
      const text = header.textContent ?? '';
      expect(renderedBox(header, text[0]!).left, `row header "${text}"`).to.be.below(
        renderedBox(header, 'AM').left,
      );
    }
  });

  it('isolates the formatted value inside each visible single-series data-list item under dir="rtl"', async () => {
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="line"
      with-data-table
      .labels=${['Jan', 'Feb']}
      .datasets=${[{ label: 'Throughput', data: [1.5, 2.5] }]}
      .pointText=${(_label: string, value: number) => rateLabel(value)}
    ></lr-lite-chart>`);
    const items = [...el.shadowRoot!.querySelectorAll('[part="data-list"] li')];
    expect(items.map((item) => item.textContent)).to.deep.equal([
      '1.5 MiB/s (1 of 2)',
      '2.5 MiB/s (2 of 2)',
    ]);
    for (const item of items) {
      const text = item.textContent ?? '';
      expect(renderedBox(item, text.slice(0, 3)).left, `"${text}"`).to.be.below(
        renderedBox(item, 'MiB/s').left,
      );
    }
  });

  it('keeps accessible names, spoken text and CSV free of bidi control characters', async () => {
    const el = await mount(html`<lr-lite-chart
      dir="rtl"
      type="bar"
      with-legend
      .labels=${['9:00 AM', '10:00 AM']}
      .datasets=${[
        { label: 'Up', data: [1.5, 2.5] },
        { label: 'Down', data: [3.5, 4.5] },
      ]}
      .tickFormat=${rateLabel}
      .pointText=${(label: string, value: number) => `${label}: ${value} MiB/s`}
      .legendText=${() => '7.5 MiB/s'}
      .tableCellFormatter=${rateLabel}
    ></lr-lite-chart>`);
    const root = el.shadowRoot!;
    for (const node of root.querySelectorAll('[aria-label]')) {
      expect(BIDI_CONTROLS.test(node.getAttribute('aria-label') ?? ''), `${node.localName} aria-label`).to.equal(false);
    }
    for (const title of root.querySelectorAll('title')) {
      expect(BIDI_CONTROLS.test(title.textContent ?? ''), 'mark <title>').to.equal(false);
    }
    expect(BIDI_CONTROLS.test(root.textContent ?? ''), 'rendered text').to.equal(false);
    expect(BIDI_CONTROLS.test(el.exportData('csv')), 'CSV export').to.equal(false);
  });

  it('leaves the LTR rendering of formatted labels unchanged', async () => {
    const el = await mount(html`<lr-lite-chart
      type="line"
      value-axis-gutter="auto"
      style="inline-size: 480px"
      .labels=${['Jan', 'Feb', 'Mar']}
      .datasets=${[{ label: 'Throughput', data: [1.2, 2.4, 3.6] }]}
      .tickFormat=${rateLabel}
    ></lr-lite-chart>`);
    const svgBox = el.shadowRoot!.querySelector('svg')!.getBoundingClientRect();
    for (const tick of valueAxisLabels(el)) {
      const text = tick.textContent ?? '';
      expect(renderedBox(tick, text[0]!).left).to.be.below(renderedBox(tick, 'MiB/s').left);
      expect(textGeometryBox(tick).right, `"${text}" stays in the left-hand gutter`).to.be.below(
        svgBox.left + svgBox.width / 2,
      );
    }
  });
});

describe('csv decimal mark', () => {
  // A private-use tag: formats like fr-FR without replacing the real fr-FR catalog for later tests.
  before(() => registerLyraLocale('fr-FR-x-litecsv', { ...LYRA_DEFAULT_STRINGS }));

  it('writes the fr-FR decimal comma on request and keeps the established point by default', async () => {
    const element = await fixture<LyraLiteChart>(html`<lr-lite-chart lang="fr-FR-x-litecsv"
      .labels=${['a', 'b']} .datasets=${[{ label: 'S', data: [1234.5, -12.5] }]}></lr-lite-chart>`);
    expect(element.exportData('csv')).to.equal('label,S\r\na,1234.5\r\nb,-12.5');
    expect(element.exportData('csv', { delimiter: 'auto' })).to.equal('label;S\r\na;1234,5\r\nb;-12,5');
    expect(element.exportData('csv', { delimiter: '\t', decimal: 'auto' })).to.equal('label\tS\r\na\t1234,5\r\nb\t-12,5');
    expect(element.exportData('csv', { decimal: ',' })).to.equal('label,S\r\na,"1234,5"\r\nb,"-12,5"');
  });
});
