import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { LyraChart, type LyraChartSeries, type LyraSpatialChartSource } from '../../lr-chart.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { loadChartJs } from './chart-core-loader.js';
import {
  bidiStyles,
  canvasSentence,
  canvasTextDirection,
  firstStrongDirection,
  isolateCanvasLabel,
  isolateCanvasText,
  isolatedMessage,
  isolateHtml,
  isolateScaleTickLabels,
  isolateTooltipLines,
} from './chart-bidi.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartPointLabel',
  'chartSummary',
  'chartSummaryEmpty',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendIncreasing',
  'chartTypeBar',
  'loading',
]);

expectLocaleFallback('ar', [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartSummary',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendIncreasing',
  'chartTypeBar',
  'chartValueLabel',
  'liteChartMarkSummary',
  'loading',
]);

expectLocaleFallback('ar-EG', [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartPointLabel',
  'chartSummary',
  'chartSummaryEmpty',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendFlat',
  'chartTypeBar',
  'loading',
]);

// Unsupported-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-chart', 'horizontal');

expectStaleAttribute('lr-chart', 'annotations');

testLegendVisibilityEvents('chart', async (controlledHidden = false) => {
  const element = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  element.labels = ['A'];
  element.datasets = [{ label: 'Revenue', data: [1] }];
  element.hiddenDatasets = controlledHidden ? [0] : undefined;
  await element.updateComplete;
  return element;
});

describe('chart-bidi helpers', () => {
  const LRE = '\u202a';
  const RLE = '\u202b';
  const PDF = '\u202c';
  const ARABIC_UNIT = 'كيلوبايت';

  describe('firstStrongDirection', () => {
    it('reads the first strong letter and skips digits, punctuation and symbols', () => {
      expect(firstStrongDirection('2.4 MiB/s')).to.equal('ltr');
      expect(firstStrongDirection('-3 °C')).to.equal('ltr');
      expect(firstStrongDirection(`12 ${ARABIC_UNIT}`)).to.equal('rtl');
      expect(firstStrongDirection('٢٫٤ שקל')).to.equal('rtl');
      expect(firstStrongDirection('9:00')).to.equal(null);
      expect(firstStrongDirection('')).to.equal(null);
    });

    it('honors explicit marks and skips the content of an isolate, as rule P2 requires', () => {
      expect(firstStrongDirection('\u200f12')).to.equal('rtl');
      expect(firstStrongDirection('\u061c-12')).to.equal('rtl');
      expect(firstStrongDirection('\u200e-12')).to.equal('ltr');
      expect(firstStrongDirection(`\u2067${ARABIC_UNIT}\u2069 MiB`)).to.equal('ltr');
      expect(firstStrongDirection('\u20660.0–1.0\u2069')).to.equal(null);
    });

    it('skips an embedded value, the isolate stand-in the canvas path interpolates', () => {
      expect(firstStrongDirection(`${LRE}1.5 MiB/s${PDF} :${ARABIC_UNIT}`)).to.equal('rtl');
      expect(firstStrongDirection(`${RLE}${ARABIC_UNIT}${PDF} for Up`)).to.equal('ltr');
      expect(firstStrongDirection(`${LRE}a${RLE}b${PDF}c${PDF}`)).to.equal(null);
      // A PDF inside an isolate cannot close an embedding opened outside it.
      expect(firstStrongDirection(`${LRE}\u2068${PDF}\u2069a${PDF}${ARABIC_UNIT}`)).to.equal('rtl');
      // A PDI closes the embeddings opened inside its isolate.
      expect(firstStrongDirection(`\u2068${LRE}\u2069Up`)).to.equal('ltr');
    });
  });

  describe('isolateCanvasText', () => {
    it('returns a label already in the canvas direction unchanged, so LTR charts keep their strings', () => {
      expect(isolateCanvasText('2.4 MiB/s', 'ltr')).to.equal('2.4 MiB/s');
      expect(isolateCanvasText('1,000', 'ltr')).to.equal('1,000');
      expect(isolateCanvasText(`12 ${ARABIC_UNIT}`, 'rtl')).to.equal(`12 ${ARABIC_UNIT}`);
      expect(isolateCanvasText('', 'rtl')).to.equal('');
    });

    it('embeds a label whose first-strong direction differs from the canvas, defaulting to LTR', () => {
      expect(isolateCanvasText('2.4 MiB/s', 'rtl')).to.equal(`${LRE}2.4 MiB/s${PDF}`);
      expect(isolateCanvasText('-3', 'rtl')).to.equal(`${LRE}-3${PDF}`);
      expect(isolateCanvasText(`12 ${ARABIC_UNIT}`, 'ltr')).to.equal(`${RLE}12 ${ARABIC_UNIT}${PDF}`);
    });

    it('is idempotent across the repeated draws of one Chart.js update', () => {
      const once = isolateCanvasText('2.4 MiB/s', 'rtl');
      expect(isolateCanvasText(once, 'rtl')).to.equal(once);
      const sentence = `${LRE}Up: ${LRE}2.4 MiB/s${PDF}${PDF}`;
      expect(isolateCanvasText(sentence, 'rtl')).to.equal(sentence);
    });

    it('embeds a line that merely starts and ends with two separate embeddings', () => {
      const line = `${LRE}1${PDF} of ${LRE}2${PDF}`;
      expect(isolateCanvasText(line, 'rtl')).to.equal(`${LRE}${line}${PDF}`);
    });

    it('maps multi-line Chart.js labels line by line and passes non-strings through', () => {
      expect(isolateCanvasLabel(['9:00', 'AM'], 'rtl')).to.deep.equal([`${LRE}9:00${PDF}`, `${LRE}AM${PDF}`]);
      expect(isolateCanvasLabel(null, 'rtl')).to.equal(null);
      expect(isolateCanvasLabel(4, 'rtl')).to.equal(4);
    });
  });

  describe('canvasSentence', () => {
    const format = (label: string) => (value: string) => `${label}: ${value}`;

    it('embeds the value against the direction the line is painted in, which is its label\'s', () => {
      expect(canvasSentence(format('حجم'), '1.5 MiB/s')).to.equal(`حجم: ${LRE}1.5 MiB/s${PDF}`);
      expect(canvasSentence(format('حجم'), '-3')).to.equal(`حجم: ${LRE}-3${PDF}`);
      expect(canvasSentence(format('Up'), `12 ${ARABIC_UNIT}`)).to.equal(`Up: ${RLE}12 ${ARABIC_UNIT}${PDF}`);
    });

    it('leaves a value that already reads in the line\'s direction unchanged', () => {
      expect(canvasSentence(format('Up'), '1.5 MiB/s')).to.equal('Up: 1.5 MiB/s');
      expect(canvasSentence(format('حجم'), `12 ${ARABIC_UNIT}`)).to.equal(`حجم: 12 ${ARABIC_UNIT}`);
      // A label with no strong character reads left-to-right, the P3 default the line gets too.
      expect(canvasSentence(format('42'), '1.5 MiB/s')).to.equal('42: 1.5 MiB/s');
    });

    it('produces a line the whole-line isolation leaves in its label\'s direction', () => {
      expect(isolateCanvasText(canvasSentence(format('حجم'), '1.5 MiB/s'), 'rtl')).to.equal(
        `حجم: ${LRE}1.5 MiB/s${PDF}`,
      );
      expect(isolateCanvasText(canvasSentence(format('حجم'), '1.5 MiB/s'), 'ltr')).to.equal(
        `${RLE}حجم: ${LRE}1.5 MiB/s${PDF}${PDF}`,
      );
    });
  });

  describe('canvasTextDirection', () => {
    it('prefers a Chart.js element\'s configured textDirection over the host direction', () => {
      expect(canvasTextDirection({ options: { textDirection: 'ltr' } }, 'rtl')).to.equal('ltr');
      expect(canvasTextDirection({ options: { textDirection: 'rtl' } }, 'ltr')).to.equal('rtl');
      expect(canvasTextDirection({ options: { textDirection: 'auto' } }, 'rtl')).to.equal('rtl');
      expect(canvasTextDirection({ options: {} }, 'rtl')).to.equal('rtl');
      expect(canvasTextDirection(undefined, 'ltr')).to.equal('ltr');
    });
  });

  describe('Chart.js hook helpers', () => {
    it('isolates every tick label on a scale', () => {
      const scale = { ticks: [{ value: 0, label: '0 MiB/s' }, { value: 1, label: ['1', 'MiB/s'] }, { value: 2 }] };
      isolateScaleTickLabels(scale, 'rtl');
      expect(scale.ticks.map((tick) => (tick as { label?: unknown }).label)).to.deep.equal([
        `${LRE}0 MiB/s${PDF}`,
        [`${LRE}1${PDF}`, `${LRE}MiB/s${PDF}`],
        undefined,
      ]);
    });

    it('isolates every drawn tooltip line once, however many times the tooltip redraws', () => {
      const tooltip = {
        title: ['9:00 AM'],
        beforeBody: [],
        body: [{ before: [], lines: ['Up: 2.4 MiB/s', `حجم: 12 ${ARABIC_UNIT}`], after: [] }],
        afterBody: [],
        footer: ['Σ 3.5 MiB/s'],
      };
      isolateTooltipLines(tooltip, 'rtl');
      isolateTooltipLines(tooltip, 'rtl');
      expect(tooltip.title).to.deep.equal([`${LRE}9:00 AM${PDF}`]);
      expect(tooltip.body[0]!.lines).to.deep.equal([`${LRE}Up: 2.4 MiB/s${PDF}`, `حجم: 12 ${ARABIC_UNIT}`]);
      expect(tooltip.footer).to.deep.equal([`${LRE}Σ 3.5 MiB/s${PDF}`]);
    });
  });

  describe('isolateHtml', () => {
    it('wraps only content whose direction differs from the context', () => {
      const wrapped = (content: unknown, context: 'ltr' | 'rtl') => typeof isolateHtml(content, context) !== 'string';
      expect(wrapped('2.4 MiB/s', 'ltr'), 'LTR text in LTR').to.equal(false);
      expect(wrapped('-3', 'ltr'), 'neutral-led text in LTR').to.equal(false);
      expect(wrapped(1999, 'rtl'), 'a number in RTL').to.equal(false);
      expect(wrapped('1999', 'rtl'), 'bare digits in RTL').to.equal(false);
      expect(wrapped('1,999.5', 'rtl'), 'a grouped decimal number in RTL').to.equal(false);
      expect(wrapped('١٬٩٩٩٫٥', 'rtl'), 'Arabic-Indic digits with Arabic separators in RTL').to.equal(false);
      expect(wrapped('1\u00a0999', 'rtl'), 'no-break-space-grouped digits in RTL').to.equal(false);
      expect(wrapped('1 999', 'rtl'), 'space-separated digits in RTL').to.equal(true);
      expect(wrapped('1,,999', 'rtl'), 'doubled separators in RTL').to.equal(true);
      expect(wrapped('', 'rtl'), 'empty text').to.equal(false);
      expect(wrapped(`حجم 12 ${'\u0645'}`, 'rtl'), 'RTL text in RTL').to.equal(false);
      expect(wrapped('2.4 MiB/s', 'rtl'), 'LTR text in RTL').to.equal(true);
      expect(wrapped('-3', 'rtl'), 'a signed number in RTL').to.equal(true);
      expect(wrapped('حجم 12', 'ltr'), 'RTL text in LTR').to.equal(true);
      expect(wrapped(html`<b>x</b>`, 'ltr'), 'non-text content').to.equal(true);
    });

    it('leaves only numbers that already render in logical order under RTL unwrapped', async () => {
      const order = async (text: string): Promise<boolean> => {
        const el = await fixture<HTMLElement>(html`<p dir="rtl" style="display: inline-block">${text}</p>`);
        const node = [...el.childNodes].find((child): child is Text => child instanceof Text && child.data !== '')!;
        const box = (index: number): DOMRect => {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + 1);
          return range.getBoundingClientRect();
        };
        return box(0).left < box(text.length - 1).left;
      };
      for (const text of ['1,999.5', '12.25', '1,000,000', '1\u00a0999', '1\u202f999,5', '١٬٩٩٩٫٥']) {
        expect(await order(text), `${text} unwrapped`).to.equal(true);
        expect(typeof isolateHtml(text, 'rtl'), text).to.equal('string');
      }
      for (const text of ['1 999', '-3', '1\'999']) {
        expect(await order(text), `${text} needs isolating`).to.equal(false);
        expect(typeof isolateHtml(text, 'rtl'), text).to.not.equal('string');
      }
    });

    it('adds no element to a large left-to-right data table', async () => {
      const el = (await fixture(html`<lr-chart type="line"></lr-chart>`)) as LyraChart;
      el.labels = Array.from({ length: 50 }, (_, i) => `Item ${i}`);
      el.datasets = [{ label: 'S', data: Array.from({ length: 50 }, (_, i) => i - 25) }];
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="data-table"] tbody tr').length).to.equal(50);
      expect(el.shadowRoot!.querySelectorAll('[part="data-table"] .bidi').length).to.equal(0);
    });
  });

  describe('isolatedMessage', () => {
    it('isolates each named value in its own span and keeps the accessible text identical', async () => {
      const template = (values: Record<string, string | number>) =>
        '{label}: {value} ({count})'.replace(/\{(\w+)\}/g, (_match, name: string) => String(values[name]));
      const style = document.createElement('style');
      style.textContent = bidiStyles.cssText;
      document.head.append(style);
      try {
        const el = await fixture<HTMLElement>(
          html`<p dir="rtl">${isolatedMessage(template, { label: 'Up', value: '2.4 MiB/s', count: 3 }, ['label', 'value'])}</p>`,
        );
        expect(el.textContent).to.equal('Up: 2.4 MiB/s (3)');
        const spans = [...el.querySelectorAll('span.bidi')];
        expect(spans.map((span) => span.textContent)).to.deep.equal(['Up', '2.4 MiB/s']);
        expect(spans.map((span) => getComputedStyle(span).unicodeBidi)).to.deep.equal(['plaintext', 'plaintext']);
        expect(el.querySelectorAll('bdi').length, 'no element whose directionality the DOM must track').to.equal(0);
        const value = [...spans[1]!.childNodes].find((node): node is Text => node instanceof Text && node.data !== '')!;
        const box = (needle: string): DOMRect => {
          const range = document.createRange();
          range.setStart(value, value.data.indexOf(needle));
          range.setEnd(value, value.data.indexOf(needle) + needle.length);
          return range.getBoundingClientRect();
        };
        expect(box('2.4').left, 'the isolated value keeps number-unit order under RTL').to.be.below(box('MiB/s').left);
      } finally {
        style.remove();
      }
    });
  });

  describe('canvas rendering of isolated labels', () => {
    // Proves the chosen mechanism in the engine running this suite. First-strong/left-to-right
    // ISOLATES (U+2066-U+2068) reorder correctly in Chromium and Gecko canvases but are ignored by
    // WebKit's, which is why the canvas path embeds instead.
    function paint(text: string, direction: CanvasDirection): string {
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 40;
      const context = canvas.getContext('2d')!;
      context.font = '16px sans-serif';
      context.direction = direction;
      context.textAlign = 'left';
      context.fillStyle = '#000';
      context.fillText(text, 10, 26);
      return canvas.toDataURL();
    }

    it('paints an LTR number-unit label in logical order on an RTL canvas', () => {
      const reference = paint('2.4 MiB/s', 'ltr');
      expect(paint('2.4 MiB/s', 'rtl') === reference, 'the unisolated label is reordered').to.equal(false);
      expect(paint(isolateCanvasText('2.4 MiB/s', 'rtl'), 'rtl') === reference).to.equal(true);
    });

    it('paints an Arabic-script label in its own direction on an LTR canvas', () => {
      const label = `${ARABIC_UNIT} (12)`;
      const reference = paint(label, 'rtl');
      expect(paint(isolateCanvasText(label, 'ltr'), 'ltr') === reference).to.equal(true);
    });
  });
});

describe('lr-chart style-src CSP', () => {
  it('paints series and band legend swatches without inline style attribute writes (style-src CSP)', async () => {
    const el = await fixture<LyraChart>(html`<lr-chart type="line" without-animation></lr-chart>`);
    const line: LyraChartSeries = { label: 'Median', data: [5, 5, 5, 5], color: 'rgb(10, 20, 30)' };
    el.labels = ['Mon', 'Tue', 'Wed', 'Thu'];
    el.datasets = [line];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });
    // The band renders a brand-new swatch whose computed property name differs from the line's.
    const writes = await recordInlineStyleWrites(async () => {
      el.datasets = [line, { label: 'Envelope', type: 'band', lower: [2, 2, 2, 2], upper: [8, 8, 8, 8], color: 'rgb(255, 0, 0)', bandOpacity: 0.5 }];
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="legend-swatch"]').length === 2);
    });
    expect(writes).to.deep.equal([]);
    const [series, band] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="legend-swatch"]')];
    expect([series!.style.backgroundColor, series!.style.getPropertyValue('--_lr-chart-swatch-color')]).to.deep.equal(['rgb(10, 20, 30)', '']);
    expect([
      band!.style.backgroundColor,
      band!.style.getPropertyValue('--_lr-chart-swatch-color'),
      band!.style.getPropertyValue('--_lr-chart-swatch-opacity'),
    ]).to.deep.equal(['', 'rgb(255, 0, 0)', '0.5']);
  });
});

describe('lr-chart feature loaders, canvas fallback layout and spatial effectiveData memo', () => {
  it('resets optional feature loader states to idle on demand drop, disconnect and renderer switch', async () => {
    const coreMod = (await loadChartJs())!;
    const el = document.createElement('lr-chart') as LyraChart;
    type LoaderResult = { kind: 'feature-unavailable'; mod: typeof coreMod };
    type FeatureInternals = {
      loadLibrary: (withZoom: boolean) => Promise<typeof coreMod | null>;
      loadZoomFeature: () => Promise<LoaderResult>;
      loadDataLabelsFeature: () => Promise<LoaderResult>;
      loadAnnotationFeature: () => Promise<LoaderResult>;
      zoomFeatureState: string;
      dataLabelsFeatureState: string;
      annotationFeatureState: string;
      syncRenderer(): void;
    };
    const internals = el as unknown as FeatureInternals;
    let resolveCore!: (value: typeof coreMod | null) => void;
    let resolveZoom!: (value: LoaderResult) => void;
    let resolveDataLabels!: (value: LoaderResult) => void;
    let resolveAnnotations!: (value: LoaderResult) => void;
    let zoomCalls = 0;
    let dataLabelsCalls = 0;
    let annotationCalls = 0;
    internals.loadLibrary = () => new Promise(resolve => { resolveCore = resolve; });
    internals.loadZoomFeature = () => {
      zoomCalls += 1;
      return new Promise(resolve => { resolveZoom = resolve; });
    };
    internals.loadDataLabelsFeature = () => {
      dataLabelsCalls += 1;
      return new Promise(resolve => { resolveDataLabels = resolve; });
    };
    internals.loadAnnotationFeature = () => {
      annotationCalls += 1;
      return new Promise(resolve => { resolveAnnotations = resolve; });
    };
    el.zoomable = true;
    el.dataLabels = true;
    el.annotations = [{ axis: 'y', value: 1 }];
    document.body.append(el);
    try {
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['loading', 'loading', 'loading']);

      el.zoomable = false;
      el.dataLabels = false;
      el.annotations = [];
      resolveZoom({ kind: 'feature-unavailable', mod: coreMod });
      resolveDataLabels({ kind: 'feature-unavailable', mod: coreMod });
      resolveAnnotations({ kind: 'feature-unavailable', mod: coreMod });
      await aTimeout(0);
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['idle', 'idle', 'idle']);

      el.zoomable = true;
      el.dataLabels = true;
      el.annotations = [{ axis: 'y', value: 2 }];
      resolveCore(coreMod);
      await waitUntil(
        () => zoomCalls === 2 && dataLabelsCalls === 2 && annotationCalls === 2,
        'optional features requested again after resetting to idle',
      );
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['loading', 'loading', 'loading']);

      el.remove();
      await aTimeout(0);
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['idle', 'idle', 'idle']);

      document.body.append(el);
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['loading', 'loading', 'loading']);
      Object.defineProperty(el, 'usesChartJs', { configurable: true, get: () => false });
      internals.syncRenderer();
      expect([internals.zoomFeatureState, internals.dataLabelsFeatureState, internals.annotationFeatureState])
        .to.deep.equal(['idle', 'idle', 'idle']);
    } finally {
      Reflect.deleteProperty(el, 'usesChartJs');
      el.remove();
    }
  });

  it('omits data-legend-position while canvasUnavailable so the error surface spans full width', async () => {
    const original = HTMLCanvasElement.prototype.getContext;
    const el = document.createElement('lr-chart') as LyraChart;
    el.legendPosition = 'right';
    el.labels = ['Jan'];
    el.datasets = [{ label: 'Sales', data: [10] }];
    try {
      HTMLCanvasElement.prototype.getContext = (() => null) as typeof original;
      document.body.append(el);
      await waitUntil(
        () => el.shadowRoot?.querySelector('[part="error"]') !== null,
        'canvas unavailable fallback rendered',
        { timeout: 5000 },
      );
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('data-legend-position')).to.equal(false);

      HTMLCanvasElement.prototype.getContext = original;
      el.datasets = [{ label: 'Sales', data: [20] }];
      await waitUntil(() => el.chart !== undefined, 'canvas recovered', { timeout: 5000 });
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('data-legend-position')).to.equal('inline-end');
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
      el.remove();
    }
  });

  it('memoizes effectiveData in spatial mode and clears the cache on spatial updates and disconnect', async () => {
    const points = [
      { id: 'p1', seriesId: 's1', sourceIndex: 0, x: 1, y: 2 },
      { id: 'p2', seriesId: 's1', sourceIndex: 1, x: 8, y: 9 },
    ];
    const source: LyraSpatialChartSource = {
      kind: 'spatial',
      revision: 1,
      count: 2,
      bounds: { minX: 0, maxX: 10, minY: 0, maxY: 10 },
      series: [{ id: 's1', label: 'Series 1' }],
      getPoint: (id) => points.find((point) => point.id === id) ?? null,
      query: ({ bounds }) => {
        const matched = points.filter(
          (point) => point.x >= bounds.minX && point.x <= bounds.maxX && point.y >= bounds.minY && point.y <= bounds.maxY,
        );
        return {
          matchedCount: matched.length,
          points: matched,
          bins: matched.length ? [{ bounds, count: matched.length }] : [],
        };
      },
    };
    const el = await fixture<LyraChart>(html`<lr-chart type="scatter" without-animation .preparedData=${source}></lr-chart>`);
    const internals = el as unknown as {
      spatialActive: boolean;
      spatial?: { loading: boolean };
      spatialEffective?: unknown;
      effectiveData(): { labels: unknown[]; datasets: { data?: unknown[] }[] };
      dataTableSample(effective?: unknown): unknown;
    };
    await waitUntil(
      () => el.chart !== undefined && internals.spatialActive && internals.spatial?.loading === false,
      'spatial chart rendered',
      { timeout: 5000 },
    );
    await el.updateComplete;

    const first = internals.effectiveData();
    const second = internals.effectiveData();
    expect(first === second).to.equal(true);
    expect(Object.isFrozen(first)).to.equal(true);
    expect(Object.isFrozen(first.labels)).to.equal(true);
    expect(Object.isFrozen(first.datasets)).to.equal(true);
    expect(Object.isFrozen(first.datasets[0])).to.equal(true);
    expect(Object.isFrozen(first.datasets[0]!.data)).to.equal(true);
    expect(internals.dataTableSample(first) === internals.dataTableSample(second)).to.equal(true);

    el.viewport = { minX: 0, maxX: 5, minY: 0, maxY: 5 };
    await waitUntil(() => internals.spatial?.loading === false, 'spatial viewport settled', { timeout: 5000 });
    await el.updateComplete;
    const afterViewport = internals.effectiveData();
    expect(afterViewport === first).to.equal(false);
    expect(afterViewport.datasets[0]!.data!.length).to.equal(1);
    expect(internals.effectiveData() === afterViewport).to.equal(true);

    el.remove();
    await aTimeout(0);
    expect(internals.spatialEffective === undefined).to.equal(true);
  });
});
