import { expect, fixture, html } from '@open-wc/testing';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import type { LyraWaterfallChart } from './waterfall-chart.class.js';
import {
  buildWaterfallModel,
  formatWaterfallValue,
  type LyraWaterfallStep,
} from './waterfall-chart-model.js';
import { layoutWaterfall } from './waterfall-chart-layout.js';
import '../../lr-waterfall-chart.js';

const WATERFALL_FALLBACK_KEYS = [
  'chartTotal',
  'chartLegend',
  'chartData',
  'waterfallChartLabel',
  'waterfallLegendPositive',
  'waterfallLegendNegative',
  'waterfallLegendSubtotal',
  'waterfallLegendUnchanged',
  'waterfallColumnStep',
  'waterfallColumnDelta',
  'waterfallColumnRunningTotal',
  'waterfallShowTable',
  'waterfallHideTable',
  'waterfallStepDeltaSummary',
  'waterfallStepTotalSummary',
  'waterfallStepSelected',
  'waterfallSummary',
];
expectLocaleFallback('de-DE', WATERFALL_FALLBACK_KEYS);
expectLocaleFallback('ar', WATERFALL_FALLBACK_KEYS);

const PNL_STEPS: readonly LyraWaterfallStep[] = [
  { id: 'open', label: 'Opening ARR', value: 1200, kind: 'total', note: 'Q1 base' },
  { id: 'new', label: 'New logos', value: 420 },
  { id: 'churn', label: 'Churn', value: -165 },
  { id: 'sub', label: 'Mid-quarter', value: 1455, kind: 'subtotal' },
  { id: 'flat', label: 'FX impact', value: 0 },
  { id: 'close', label: 'Ending ARR', value: 1455, kind: 'total' },
];

describe('<lr-waterfall-chart> model, rendering, formatting, localization, and boundaries', () => {
  it('renders an accessible empty state by default and honors empty-label and removeAttribute()', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart label="Variance" empty-label="No variance recorded"></lr-waterfall-chart>
    `);

    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]');
    expect(empty !== null).to.equal(true);
    expect(empty?.textContent?.trim()).to.equal('No variance recorded');
    expect(empty?.getAttribute('aria-label')).to.equal('Variance');
    await expect(el).to.be.accessible();

    el.removeAttribute('empty-label');
    el.removeAttribute('label');
    el.removeAttribute('selected-key');
    el.removeAttribute('orientation');
    await el.updateComplete;

    const emptyAfter = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]');
    expect(emptyAfter?.textContent?.trim()).to.equal('No data');
    expect(emptyAfter?.getAttribute('aria-label')).to.equal('Waterfall chart');
    expect(el.orientation).to.equal('vertical');
    await expect(el).to.be.accessible();
  });

  it('prefers host aria-label over label property', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart
        aria-label="Host override chart"
        label="Ignored property label"
        .steps=${PNL_STEPS}
      ></lr-waterfall-chart>
    `);

    const plot = el.shadowRoot!.querySelector<SVGSVGElement>('svg[part="plot"]');
    expect(plot?.getAttribute('aria-label')).to.equal('Host override chart');

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(plot?.getAttribute('aria-label')).to.equal('Ignored property label');
    await expect(el).to.be.accessible();
  });

  it('renders vertical bars, connectors, value labels, patterns, legend, readout, and accessible table', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart label="Quarterly ARR" .steps=${PNL_STEPS}></lr-waterfall-chart>
    `);

    const bars = el.shadowRoot!.querySelectorAll<SVGGElement>('[part~="bar"]');
    const connectors = el.shadowRoot!.querySelectorAll<SVGLineElement>('[part="connector"]');
    const values = el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="bar-value"]');
    const patterns = el.shadowRoot!.querySelectorAll<SVGPatternElement>('defs pattern');
    const legendItems = el.shadowRoot!.querySelectorAll<HTMLLIElement>('[part="legend-item"]');
    const baseline = el.shadowRoot!.querySelector<SVGLineElement>('[part="baseline"]');
    const tableWrap = el.shadowRoot!.querySelector<HTMLElement>('[part="table-wrap"]');
    const rows = el.shadowRoot!.querySelectorAll<HTMLTableRowElement>('[part="table"] tbody tr');
    const readout = el.shadowRoot!.querySelector<HTMLElement>('[part="readout"]');

    expect(bars.length).to.equal(6);
    expect(connectors.length).to.equal(5);
    expect(values.length).to.equal(6);
    expect(patterns.length).to.equal(4);
    expect(legendItems.length).to.equal(4);
    expect(baseline !== null).to.equal(true);
    expect(tableWrap?.classList.contains('sr-only')).to.equal(true);
    expect(rows.length).to.equal(6);
    expect(readout?.textContent?.includes('6 steps')).to.equal(true);

    // Explicit sign for positive/negative deltas; unsigned for zero, subtotal, and total.
    const valueTexts = Array.from(values, (node) => node.textContent?.trim() ?? '');
    expect(valueTexts[0]).to.equal('1,200');
    expect(valueTexts[1]).to.equal('+420');
    expect(valueTexts[2]).to.equal('-165');
    expect(valueTexts[3]).to.equal('1,455');
    expect(valueTexts[4]).to.equal('0');
    expect(valueTexts[5]).to.equal('1,455');

    // Pattern overlays exist on positive, negative, subtotal, and neutral bars; total stays solid.
    expect(bars[0]?.querySelector('.bar-pattern') === null).to.equal(true);
    expect(bars[1]?.querySelector('.bar-pattern')?.getAttribute('fill')?.startsWith('url(#')).to.equal(true);
    expect(bars[2]?.querySelector('.bar-pattern')?.getAttribute('fill')?.startsWith('url(#')).to.equal(true);
    expect(bars[3]?.querySelector('.bar-pattern')?.getAttribute('fill')?.startsWith('url(#')).to.equal(true);
    expect(bars[4]?.querySelector('.bar-pattern')?.getAttribute('fill')?.startsWith('url(#')).to.equal(true);
    expect(bars[5]?.querySelector('.bar-pattern') === null).to.equal(true);

    await expect(el).to.be.accessible();
  });

  it('handles all-positive, all-negative, zero-crossing, auto-sum subtotal/total, and all-zero datasets', async () => {
    const allPositive = buildWaterfallModel([
      { label: 'A', value: 10 },
      { label: 'B', value: 25 },
      { label: 'Sum', value: Number.NaN, kind: 'total' },
    ]);
    expect(allPositive.steps.length).to.equal(3);
    expect(allPositive.steps[2]?.start).to.equal(0);
    expect(allPositive.steps[2]?.end).to.equal(35);
    expect(allPositive.steps[2]?.runningTotal).to.equal(35);
    expect(allPositive.minValue).to.equal(0);
    expect(allPositive.maxValue).to.equal(35);

    const allNegative = buildWaterfallModel([
      { label: 'Loss 1', value: -40 },
      { label: 'Loss 2', value: -20 },
      { label: 'Net', value: -60, kind: 'total' },
    ]);
    expect(allNegative.steps[1]?.start).to.equal(-40);
    expect(allNegative.steps[1]?.end).to.equal(-60);
    expect(allNegative.axisMin <= -60).to.equal(true);
    expect(allNegative.axisMax).to.equal(0);

    const zeroCrossing = buildWaterfallModel([
      { label: 'Start', value: 50, kind: 'total' },
      { label: 'Drop', value: -120 },
      { label: 'Recover', value: 90 },
    ]);
    expect(zeroCrossing.steps[1]?.start).to.equal(50);
    expect(zeroCrossing.steps[1]?.end).to.equal(-70);
    expect(zeroCrossing.steps[2]?.start).to.equal(-70);
    expect(zeroCrossing.steps[2]?.end).to.equal(20);
    expect(zeroCrossing.axisMin <= -70).to.equal(true);
    expect(zeroCrossing.axisMax >= 50).to.equal(true);

    const allZero = buildWaterfallModel([
      { label: 'Zero delta', value: -0 },
      { label: 'Zero total', value: 0, kind: 'total' },
    ]);
    expect(allZero.axisMin).to.equal(0);
    expect(allZero.axisMax).to.equal(1);
    expect(allZero.ticks).to.deep.equal([0, 1]);
    expect(Object.is(allZero.steps[0]?.delta, 0)).to.equal(true);

    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart
        label="Zero crossing"
        .steps=${[
          { label: 'Start', value: 50, kind: 'total' },
          { label: 'Drop', value: -120 },
          { label: 'Recover', value: 90 },
        ]}
      ></lr-waterfall-chart>
    `);
    const bars = el.shadowRoot!.querySelectorAll<SVGGElement>('[part~="bar"]');
    expect(bars.length).to.equal(3);
    // Negative bar height is finite and strictly positive.
    const dropRect = bars[1]?.querySelector<SVGRectElement>('.bar-fill');
    expect(Number(dropRect?.getAttribute('height')) > 0).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('normalizes orientation reflected attribute and JS writes cleanly', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart orientation="bogus" .steps=${PNL_STEPS}></lr-waterfall-chart>
    `);

    expect(el.orientation).to.equal('vertical');
    expect(el.getAttribute('orientation')).to.equal('vertical');

    el.orientation = 'horizontal';
    await el.updateComplete;
    expect(el.getAttribute('orientation')).to.equal('horizontal');
    const bars = el.shadowRoot!.querySelectorAll<SVGGElement>('[part~="bar"]');
    expect(bars.length).to.equal(6);
    await expect(el).to.be.accessible();

    // Invalid JS property write normalizes back to 'vertical' and repairs reflected attribute.
    el.orientation = 'diagonal' as unknown as 'vertical';
    await el.updateComplete;
    expect(el.orientation).to.equal('vertical');
    expect(el.getAttribute('orientation')).to.equal('vertical');

    // Repeating same value is a no-op.
    el.orientation = 'vertical';
    await el.updateComplete;
    expect(el.orientation).to.equal('vertical');
  });

  it('supports without-connectors, without-values, and with-data-table attributes and removal', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart
        without-connectors
        without-values
        with-data-table
        .steps=${PNL_STEPS}
      ></lr-waterfall-chart>
    `);

    expect(el.withoutConnectors).to.equal(true);
    expect(el.withoutValues).to.equal(true);
    expect(el.withDataTable).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="connector"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="bar-value"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="table-wrap"]')?.classList.contains('sr-only')).to.equal(false);
    await expect(el).to.be.accessible();

    el.removeAttribute('without-connectors');
    el.removeAttribute('without-values');
    el.removeAttribute('with-data-table');
    await el.updateComplete;

    expect(el.withoutConnectors).to.equal(false);
    expect(el.withoutValues).to.equal(false);
    expect(el.withDataTable).to.equal(false);
    expect(el.shadowRoot!.querySelectorAll('[part="connector"]').length).to.equal(5);
    expect(el.shadowRoot!.querySelectorAll('[part="bar-value"]').length).to.equal(6);
    expect(el.shadowRoot!.querySelector('[part="table-wrap"]')?.classList.contains('sr-only')).to.equal(true);
  });

  it('formats values using effectiveLocale and guarded custom formatValue callbacks', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart
        locale="de-DE"
        .steps=${[
          { label: 'Start', value: 1200.5, kind: 'total' },
          { label: 'Plus', value: 45.25 },
          { label: 'Tiny', value: 1e-20 },
        ]}
      ></lr-waterfall-chart>
    `);

    const values = Array.from(
      el.shadowRoot!.querySelectorAll('[part="bar-value"]'),
      (node) => node.textContent?.trim() ?? '',
    );
    expect(values[0]).to.equal('1.200,5');
    expect(values[1]).to.equal('+45,25');
    expect(values[2]?.toLowerCase().includes('e')).to.equal(true);

    // Custom formatter receives value and step.
    el.formatValue = (value, step) => `${step?.label ?? 'tick'}:${value}`;
    await el.updateComplete;
    const customValues = Array.from(
      el.shadowRoot!.querySelectorAll('[part="bar-value"]'),
      (node) => node.textContent?.trim() ?? '',
    );
    expect(customValues[0]).to.equal('Start:1200.5');

    // Throwing formatter and nullish-returning formatter safely fall back to Intl.NumberFormat.
    el.formatValue = () => {
      throw new Error('boom');
    };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="bar-value"]')?.textContent?.trim()).to.equal('1.200,5');

    el.formatValue = () => undefined as unknown as string;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="bar-value"]')?.textContent?.trim()).to.equal('1.200,5');

    // Direct helper check for non-finite values.
    expect(formatWaterfallValue(Number.NaN, 'en-US', { explicitSign: true })).to.equal('0');
  });

  it('applies .strings overrides across every localized key and component string key', async () => {
    const el = await fixture<LyraWaterfallChart>(html`<lr-waterfall-chart></lr-waterfall-chart>`);

    // Empty state: overrides `noData` and `waterfallChartLabel`.
    el.strings = {
      noData: 'CUSTOM_EMPTY',
      waterfallChartLabel: 'CUSTOM_WATERFALL_NAME',
    };
    await el.updateComplete;
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]');
    expect(empty?.textContent?.trim()).to.equal('CUSTOM_EMPTY');
    expect(empty?.getAttribute('aria-label')).to.equal('CUSTOM_WATERFALL_NAME');

    // Populated + truncated state: exercises every remaining localize() and resolveWaterfallText() key.
    const overLimitSteps: LyraWaterfallStep[] = [
      { id: 's0', label: 'Gain', value: 10 },
      { id: 's1', label: 'Drop', value: -4 },
      { id: 's2', label: 'Sub', value: 6, kind: 'subtotal' },
      { id: 's3', label: 'Flat', value: 0 },
      { id: 's4', label: 'End', value: 6, kind: 'total' },
      ...Array.from({ length: 200 }, (_, idx) => ({ label: `Extra ${idx}`, value: 1 })),
    ];
    el.steps = overLimitSteps;
    el.strings = {
      noData: 'CUSTOM_EMPTY',
      chartData: 'CUSTOM_CHART_DATA',
      chartLegend: 'CUSTOM_LEGEND',
      chartTotal: 'CUSTOM_TOTAL',
      chartInputLimit: 'CUSTOM_LIMIT_NOTICE',
      waterfallChartLabel: 'CUSTOM_WATERFALL_NAME',
      waterfallLegendPositive: 'CUSTOM_POS',
      waterfallLegendNegative: 'CUSTOM_NEG',
      waterfallLegendSubtotal: 'CUSTOM_SUB',
      waterfallLegendUnchanged: 'CUSTOM_FLAT',
      waterfallColumnStep: 'CUSTOM_COL_STEP',
      waterfallColumnDelta: 'CUSTOM_COL_DELTA',
      waterfallColumnRunningTotal: 'CUSTOM_COL_TOTAL',
      waterfallShowTable: 'CUSTOM_SHOW_TABLE',
      waterfallHideTable: 'CUSTOM_HIDE_TABLE',
      waterfallStepDeltaSummary: 'DELTA:{label}|{kind}|{delta}|{total}',
      waterfallStepTotalSummary: 'TOTAL:{label}|{kind}|{total}',
      waterfallStepSelected: 'SEL:{summary}',
      waterfallSummary: 'SUM:{count}|{total}',
    };
    await el.updateComplete;

    const legend = el.shadowRoot!.querySelector<HTMLElement>('[part="legend"]');
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="table-toggle"]');
    const table = el.shadowRoot!.querySelector<HTMLTableElement>('[part="table"]');
    const limit = el.shadowRoot!.querySelector<HTMLElement>('[part="limit"]');
    const readout = el.shadowRoot!.querySelector<HTMLElement>('[part="readout"]');
    const bars = el.shadowRoot!.querySelectorAll<SVGGElement>('[part~="bar"]');

    expect(legend?.getAttribute('aria-label')).to.equal('CUSTOM_LEGEND');
    expect(legend?.textContent?.includes('CUSTOM_POS')).to.equal(true);
    expect(legend?.textContent?.includes('CUSTOM_NEG')).to.equal(true);
    expect(legend?.textContent?.includes('CUSTOM_SUB')).to.equal(true);
    expect(legend?.textContent?.includes('CUSTOM_TOTAL')).to.equal(true);
    expect(toggle?.textContent?.trim()).to.equal('CUSTOM_SHOW_TABLE');
    expect(table?.querySelector('caption')?.textContent?.includes('CUSTOM_CHART_DATA')).to.equal(true);
    expect(table?.querySelector('thead')?.textContent?.includes('CUSTOM_COL_STEP')).to.equal(true);
    expect(table?.querySelector('thead')?.textContent?.includes('CUSTOM_COL_DELTA')).to.equal(true);
    expect(table?.querySelector('thead')?.textContent?.includes('CUSTOM_COL_TOTAL')).to.equal(true);
    expect(limit?.textContent?.trim()).to.equal('CUSTOM_LIMIT_NOTICE');
    expect(readout?.textContent?.includes('SUM:200|')).to.equal(true);
    expect(bars[0]?.getAttribute('aria-label')?.startsWith('DELTA:Gain|CUSTOM_POS|')).to.equal(true);
    expect(bars[3]?.getAttribute('aria-label')?.startsWith('DELTA:Flat|CUSTOM_FLAT|')).to.equal(true);
    expect(bars[4]?.getAttribute('aria-label')?.startsWith('TOTAL:End|CUSTOM_TOTAL|')).to.equal(true);

    el.withDataTable = true;
    await el.updateComplete;
    expect(toggle?.textContent?.trim()).to.equal('CUSTOM_HIDE_TABLE');
  });

  it('survives hostile inputs, deduplicates IDs, sanitizes colors, and detaches caller arrays', async () => {
    const el = await fixture<LyraWaterfallChart>(html`<lr-waterfall-chart></lr-waterfall-chart>`);

    // Revoked proxy input.
    const { proxy, revoke } = Proxy.revocable([{ label: 'A', value: 10 }], {});
    revoke();
    el.steps = proxy as unknown as LyraWaterfallStep[];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);

    // Non-array inputs.
    el.steps = null as unknown as LyraWaterfallStep[];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
    expect(buildWaterfallModel('not-an-array').steps.length).to.equal(0);

    // Sparse huge array does not hang and triggers truncation notice.
    const sparse = new Array<LyraWaterfallStep>(10_005);
    sparse[0] = { id: 'dup', label: 'First', value: 100, color: '#2266aa' };
    sparse[1] = { id: 'dup-2', label: 'Second', value: 50, color: 'url(https://evil.example/x)' };
    sparse[2] = { id: 'dup', label: 'Third', value: -20 };
    sparse[3] = { id: 'dup', label: 'Fourth', value: 10, color: 'red; background: url(x)' };
    const warnings = await captureDevWarnings(async () => {
      el.steps = sparse;
      await el.updateComplete;
    });
    expect(warnings.some((line) => line.includes('kept 10000 of 10005'))).to.equal(true);

    const bars = el.shadowRoot!.querySelectorAll<SVGGElement>('[part~="bar"]');
    expect(bars.length).to.equal(4);
    const ids = Array.from(bars, (bar) => bar.dataset['stepId']);
    expect(new Set(ids).size).to.equal(4);
    expect(el.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);

    // Sanitized color applies only to valid color, rejected on injection payloads.
    expect(bars[0]?.querySelector<SVGRectElement>('.bar-fill')?.style.getPropertyValue('--_lr-waterfall-step-color')).to.equal('#2266aa');
    expect(bars[1]?.querySelector<SVGRectElement>('.bar-fill')?.style.getPropertyValue('--_lr-waterfall-step-color')).to.equal('');
    expect(bars[3]?.querySelector<SVGRectElement>('.bar-fill')?.style.getPropertyValue('--_lr-waterfall-step-color')).to.equal('');

    // Throwing getters, cyclic objects, and __proto__ payloads.
    const throwingEntry = {};
    Object.defineProperty(throwingEntry, 'label', {
      enumerable: true,
      get() {
        throw new Error('hostile getter');
      },
    });
    const cyclic: Record<string, unknown> = { label: 'Cyclic', value: 25 };
    cyclic['self'] = cyclic;
    const protoPayload = JSON.parse('{"label":"Safe","value":15,"__proto__":{"polluted":true}}') as LyraWaterfallStep;
    const malformed = [
      null,
      42,
      { label: '   ', value: 10 },
      throwingEntry,
      cyclic,
      protoPayload,
      { label: 'Non-finite delta', value: Number.POSITIVE_INFINITY },
    ] as unknown as LyraWaterfallStep[];

    el.steps = malformed;
    await el.updateComplete;
    expect(({} as { polluted?: unknown }).polluted).to.equal(undefined);
    expect(el.shadowRoot!.querySelectorAll('[part~="bar"]').length).to.equal(3);

    // Direct model test against unsafe descriptor array element and direct sparse array.
    const directHostile: unknown[] = [{ label: 'Ok', value: 5 }];
    Object.defineProperty(directHostile, '1', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    const directModel = buildWaterfallModel(directHostile);
    expect(directModel.steps.length).to.equal(1);

    // Owned collection detachment: mutating caller array afterwards has no effect.
    const mutable: LyraWaterfallStep[] = [{ label: 'Immutable', value: 42 }];
    el.steps = mutable;
    await el.updateComplete;
    mutable.push({ label: 'Mutated', value: 99 });
    el.requestUpdate();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="bar"]').length).to.equal(1);
  });

  it('handles extreme finite domains and dense layouts cleanly in both orientations', () => {
    const extreme = buildWaterfallModel([
      { label: 'Low', value: -1e308, kind: 'total' },
      { label: 'High', value: 1e308, kind: 'total' },
    ]);
    expect(extreme.ticks).to.deep.equal([-1e308, 0, 1e308]);

    const extremePositive = buildWaterfallModel([
      { label: 'Big', value: Number.MAX_VALUE, kind: 'total' },
    ]);
    expect(extremePositive.axisMax).to.equal(Number.MAX_VALUE);

    const extremeNegative = buildWaterfallModel([
      { label: 'NegBig', value: -Number.MAX_VALUE, kind: 'total' },
    ]);
    expect(extremeNegative.axisMin).to.equal(-Number.MAX_VALUE);

    const directTruncated = buildWaterfallModel(new Array<LyraWaterfallStep>(10_002));
    expect(directTruncated.truncated).to.equal(true);
    expect(directTruncated.steps.length).to.equal(0);

    const verticalLayout = layoutWaterfall(extreme, {
      orientation: 'vertical',
      width: 300,
      height: 240,
      rtl: false,
      showValues: true,
    });
    expect(verticalLayout.bars.every((bar) => Number.isFinite(bar.x) && Number.isFinite(bar.y))).to.equal(true);

    const horizontalLayout = layoutWaterfall(extreme, {
      orientation: 'horizontal',
      width: 300,
      height: 240,
      rtl: true,
      showValues: true,
    });
    expect(horizontalLayout.bars.every((bar) => Number.isFinite(bar.x) && Number.isFinite(bar.width))).to.equal(true);

    const horizontalWide = layoutWaterfall(
      buildWaterfallModel([
        { label: 'Start', value: 40, kind: 'total' },
        { label: 'Drop', value: -90 },
        { label: 'Flat', value: 0 },
        { label: 'End', value: -50, kind: 'total' },
      ]),
      {
        orientation: 'horizontal',
        width: 560,
        height: 300,
        rtl: false,
        showValues: true,
      },
    );
    expect(horizontalWide.bars.length).to.equal(4);
    expect(horizontalWide.bars[2]?.width).to.equal(2);

    const horizontalNoValues = layoutWaterfall(extreme, {
      orientation: 'horizontal',
      width: 560,
      height: 300,
      rtl: false,
      showValues: false,
    });
    expect(horizontalNoValues.bars.length).to.equal(2);

    // Dense 30-step narrow layout skips crowded category labels rather than overlapping.
    const denseModel = buildWaterfallModel(
      Array.from({ length: 30 }, (_, index) => ({
        label: `VeryLongCategoryNameNumber${index}`,
        value: index % 2 === 0 ? 15 : -10,
      })),
    );
    const denseVertical = layoutWaterfall(denseModel, {
      orientation: 'vertical',
      width: 320,
      height: 260,
      rtl: false,
      showValues: true,
    });
    const shownLabels = denseVertical.bars.filter((bar) => bar.showCategoryLabel).length;
    expect(shownLabels < denseVertical.bars.length).to.equal(true);
    expect(denseVertical.bars[denseVertical.bars.length - 1]?.showCategoryLabel).to.equal(true);

    // Positive-total waterfall with a negative delta still reserves negative-label padding so labels never overlap.
    const nonNegativeRunning = buildWaterfallModel([
      { label: 'Opening', value: 100 },
      { label: 'Refund', value: -100 },
      { label: 'Ending', value: 0, kind: 'total' },
    ]);
    expect(nonNegativeRunning.axisMin).to.equal(0);

    const verticalPositiveTotal = layoutWaterfall(nonNegativeRunning, {
      orientation: 'vertical',
      width: 560,
      height: 300,
      rtl: false,
      showValues: true,
    });
    expect(verticalPositiveTotal.height - verticalPositiveTotal.plotBottom).to.equal(54);
    const refundVertical = verticalPositiveTotal.bars[1]!;
    expect(refundVertical.categoryY - refundVertical.valueY).to.be.at.least(20);

    const horizontalPositiveTotal = layoutWaterfall(nonNegativeRunning, {
      orientation: 'horizontal',
      width: 560,
      height: 300,
      rtl: false,
      showValues: true,
    });
    const refundHorizontal = horizontalPositiveTotal.bars[1]!;
    expect(refundHorizontal.valueX - refundHorizontal.categoryX).to.be.at.least(50);

    const horizontalPositiveRtl = layoutWaterfall(nonNegativeRunning, {
      orientation: 'horizontal',
      width: 560,
      height: 300,
      rtl: true,
      showValues: true,
    });
    const refundHorizontalRtl = horizontalPositiveRtl.bars[1]!;
    expect(refundHorizontalRtl.categoryX - refundHorizontalRtl.valueX).to.be.at.least(50);
  });

  it('stays accessible in dark theme and RTL direction', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart
        data-lr-theme="dark"
        dir="rtl"
        locale="ar"
        with-data-table
        selected-key="new"
        label="جسر الإيرادات"
        .steps=${PNL_STEPS}
      ></lr-waterfall-chart>
    `);

    const selectedBar = el.shadowRoot!.querySelector<SVGGElement>('[part~="bar-selected"]');
    expect(selectedBar?.dataset['stepId']).to.equal('new');
    expect(selectedBar?.getAttribute('aria-pressed')).to.equal('true');
    await expect(el).to.be.accessible();
  });

  it('keeps SVG anchors physically aligned and isolates signed numeric readouts under RTL', async () => {
    const rtlSteps: LyraWaterfallStep[] = [
      { id: 'open', label: 'الافتتاح', value: 120, kind: 'total' },
      { id: 'gain', label: 'إيرادات', value: 45 },
      { id: 'loss', label: 'تكاليف', value: -35 },
      { id: 'close', label: 'الإغلاق', value: 130, kind: 'total' },
    ];
    const wrap = await fixture<HTMLDivElement>(html`
      <div style="width: 560px" dir="rtl">
        <lr-waterfall-chart
          dir="rtl"
          selected-key="loss"
          with-data-table
          .steps=${rtlSteps}
        ></lr-waterfall-chart>
      </div>
    `);
    const el = wrap.querySelector<LyraWaterfallChart>('lr-waterfall-chart')!;
    await el.updateComplete;

    // Vertical RTL: SVG plot locks physical LTR so Y-axis ticks stay in the right gutter.
    const plot = el.shadowRoot!.querySelector<SVGSVGElement>('[part="plot"]')!;
    expect(getComputedStyle(plot).direction).to.equal('ltr');

    const vBars = [...el.shadowRoot!.querySelectorAll<SVGRectElement>('[part~="bar"] .bar-fill')];
    const maxVBarRight = Math.max(...vBars.map((bar) => bar.getBoundingClientRect().right));
    const tickLabels = [...el.shadowRoot!.querySelectorAll<SVGTextElement>('.axis-tick-label')];
    expect(tickLabels.length).to.be.greaterThan(0);
    for (const tick of tickLabels) {
      const style = getComputedStyle(tick);
      expect(style.direction).to.equal('ltr');
      expect(style.unicodeBidi).to.equal('isolate');
      expect(tick.getBoundingClientRect().left).to.be.at.least(maxVBarRight - 1);
    }

    // Readout & table numeric cells stay LTR-isolated while table cells preserve RTL column direction.
    const readoutValues = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.readout-value')];
    expect(readoutValues.length).to.be.greaterThan(0);
    for (const readoutVal of readoutValues) {
      const style = getComputedStyle(readoutVal);
      expect(style.direction).to.equal('ltr');
      expect(style.unicodeBidi).to.equal('isolate');
    }
    const numericCells = [...el.shadowRoot!.querySelectorAll<HTMLTableCellElement>('[part="table"] tbody td')];
    expect(numericCells.length).to.equal(rtlSteps.length * 2);
    for (const cell of numericCells) {
      expect(getComputedStyle(cell).direction).to.equal('rtl');
      const isolated = cell.querySelector('bdi');
      expect(isolated?.getAttribute('dir')).to.equal('ltr');
    }

    // Horizontal RTL: category labels stay in the right gutter and bar values stay outside their bars.
    el.orientation = 'horizontal';
    await el.updateComplete;

    const hBarGroups = [...el.shadowRoot!.querySelectorAll<SVGGElement>('[part~="bar"]')];
    const hFillRects = hBarGroups.map((group) => group.querySelector<SVGRectElement>('.bar-fill')!.getBoundingClientRect());
    const maxHBarRight = Math.max(...hFillRects.map((rect) => rect.right));
    const categoryLabels = [...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="bar-label"]')];
    expect(categoryLabels.length).to.equal(rtlSteps.length);
    for (const label of categoryLabels) {
      expect(getComputedStyle(label).unicodeBidi).to.equal('plaintext');
      expect(label.getBoundingClientRect().left).to.be.at.least(maxHBarRight - 1);
    }

    const barValues = [...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="bar-value"]')];
    expect(barValues.length).to.equal(rtlSteps.length);
    for (let i = 0; i < barValues.length; i += 1) {
      const valEl = barValues[i]!;
      const style = getComputedStyle(valEl);
      expect(style.direction).to.equal('ltr');
      expect(style.unicodeBidi).to.equal('isolate');
      const valRect = valEl.getBoundingClientRect();
      const fillRect = hFillRects[i]!;
      const overlapsBar = valRect.left < fillRect.right - 1 && valRect.right > fillRect.left + 1;
      expect(overlapsBar, `horizontal RTL bar value ${i} must not overlap its bar`).to.equal(false);
    }
  });
});

it('builds an empty model from steps whose length cannot be read', () => {
  const hostile = new Proxy([], { getOwnPropertyDescriptor() { throw new Error('unreadable'); } });
  expect(buildWaterfallModel(hostile)).to.deep.equal(buildWaterfallModel([]));
});

it('formats readout running total and table caption using localized chartValueLabel and accessibleLabelSeparator', async () => {
  const el = await fixture<LyraWaterfallChart>(html`
    <lr-waterfall-chart
      label="Budget"
      selected-key="a"
      .steps=${[
        { id: 'a', label: 'Start', value: 120, kind: 'total' as const },
        { id: 'b', label: 'Bonus', value: 30 },
      ]}
      .strings=${{
        waterfallColumnRunningTotal: 'Cumul',
        chartValueLabel: '{label} : {value}',
        accessibleLabelSeparator: ' / ',
        chartData: 'Tableau',
      }}
    ></lr-waterfall-chart>
  `);
  await el.updateComplete;
  const readoutText = el.shadowRoot!.querySelector('[part="readout"]')!.textContent!;
  expect(readoutText).to.include('Cumul : 120');
  const captionText = el.shadowRoot!.querySelector('[part="table"] caption')!.textContent!;
  expect(captionText).to.equal('Budget / Tableau');
});

it('reflects without-legend and omits the legend while keeping the table toggle, plot, and readout intact', async () => {
  const el = await fixture<LyraWaterfallChart>(html`<lr-waterfall-chart
    label="Bridge"
    .steps=${[
      { id: 'start', label: 'Start', value: 100, kind: 'total' as const },
      { id: 'delta', label: 'Gain', value: 40 },
    ]}
  ></lr-waterfall-chart>`);
  await el.updateComplete;
  expect(el.withoutLegend).to.equal(false);
  expect(el.hasAttribute('without-legend')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="legend"]') !== null).to.equal(true);

  el.withoutLegend = true;
  await el.updateComplete;
  expect(el.hasAttribute('without-legend')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="legend"]') === null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="table-toggle"]') !== null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part~="bar"]').length).to.equal(2);

  el.withoutLegend = false;
  await el.updateComplete;
  expect(el.hasAttribute('without-legend')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="legend"]') !== null).to.equal(true);
});

it('keeps deprecated selected-id synced with selected-key without reflecting and warns once in dev', async () => {
  const warnings = await captureDevWarnings(async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart label="Alias" selected-id="new" .steps=${PNL_STEPS}></lr-waterfall-chart>
    `);
    expect(el.selectedKey).to.equal('new');
    expect(el.selectedId).to.equal('new');
    expect(el.hasAttribute('selected-key')).to.equal(false);
    expect(el.shadowRoot!.querySelector<SVGGElement>('[part~="bar-selected"]')?.dataset['stepId']).to.equal('new');

    el.selectedKey = 'churn';
    await el.updateComplete;
    expect(el.selectedId).to.equal('churn');
    expect(el.hasAttribute('selected-key')).to.equal(false);
    expect(el.getAttribute('selected-id')).to.equal('new');
    expect(el.shadowRoot!.querySelector<SVGGElement>('[part~="bar-selected"]')?.dataset['stepId']).to.equal('churn');

    el.selectedId = 'close';
    await el.updateComplete;
    expect(el.selectedKey).to.equal('close');
    expect(el.shadowRoot!.querySelector<SVGGElement>('[part~="bar-selected"]')?.dataset['stepId']).to.equal('close');
  }, ['lyra-deprecated:lr-waterfall-chart:']);
  expect(warnings).to.have.length(1);
  expect(warnings[0]).to.include('selectedId').and.include('selected-key');
});

it('reads an empty selected-key while no step is selected', async () => {
  const warnings = await captureDevWarnings(async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart label="Unset" .steps=${PNL_STEPS}></lr-waterfall-chart>
    `);
    const selected = () => el.shadowRoot!.querySelectorAll('[part~="bar-selected"]').length;
    expect([el.selectedKey, el.selectedId, selected()]).to.deep.equal(['', undefined, 0]);
    el.setAttribute('selected-key', 'new');
    await el.updateComplete;
    expect([el.selectedKey, el.selectedId, selected()]).to.deep.equal(['new', 'new', 1]);
    el.removeAttribute('selected-key');
    await el.updateComplete;
    expect([el.selectedKey, el.selectedId, selected()]).to.deep.equal(['', undefined, 0]);
  }, ['lyra-deprecated:lr-waterfall-chart:']);
  expect(warnings).to.deep.equal([]);
});

it('does not stamp deprecated alias attributes onto the host when canonical properties change', async () => {
  const el = await fixture<LyraWaterfallChart>(html`
    <lr-waterfall-chart label="Canonical writes" .steps=${PNL_STEPS}></lr-waterfall-chart>
  `);
  el.withoutConnectors = true;
  el.withoutValues = true;
  el.withDataTable = true;
  el.selectedKey = 'new';
  await el.updateComplete;

  expect(el.showConnectors).to.equal(false);
  expect(el.showValues).to.equal(false);
  expect(el.showTable).to.equal(true);
  expect(el.selectedId).to.equal('new');
  expect(el.hasAttribute('show-connectors')).to.equal(false);
  expect(el.hasAttribute('show-values')).to.equal(false);
  expect(el.hasAttribute('show-table')).to.equal(false);
  expect(el.hasAttribute('selected-id')).to.equal(false);
  expect(el.hasAttribute('without-connectors')).to.equal(true);
  expect(el.hasAttribute('without-values')).to.equal(true);
  expect(el.hasAttribute('with-data-table')).to.equal(true);
});

it('says that steps were omitted when none of the admitted ones can be drawn', async () => {
  const el = await fixture<LyraWaterfallChart>(html`<lr-waterfall-chart label="Late"></lr-waterfall-chart>`);
  const shown = (name: string): boolean => el.shadowRoot!.querySelector(`[part="${name}"]`) !== null;
  expect([shown('empty'), shown('limit')]).to.deep.equal([true, false]);
  const late = new Array<LyraWaterfallStep>(10_001);
  late[10_000] = { id: 'late', label: 'Late', value: 5 };
  await captureDevWarnings(async () => {
    el.steps = late;
    await el.updateComplete;
  });
  expect([shown('empty'), shown('limit')]).to.deep.equal([true, true]);
});
