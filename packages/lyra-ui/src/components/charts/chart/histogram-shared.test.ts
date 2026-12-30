import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-histogram.js';
import type { LyraHistogram } from './histogram.class.js';
import type { LyraHistogramDistribution } from '../../../utilities/data-preparation.js';
import type { LyraChartSeries } from './chart-types.js';
import {
  derivedHistogramSeries, histogramBinActivation, histogramBuiltinFormatters, histogramBuiltinSeries, histogramDistributionSummary, histogramLegendPlacement,
} from './histogram-shared.js';

const text = {
  summary: (values: Record<string, string>) => `${values['validCount']} valid.`,
  range: (values: Record<string, string>) => `From ${values['min']} to ${values['max']}.`,
  separator: () => ' ',
};

function distribution(edges: readonly number[], domain: { min: number; max: number }): LyraHistogramDistribution {
  return {
    revision: 'r', counts: { sourceCount: 3, validCount: 3, invalidCount: 0 }, domain,
    edges, binCounts: edges.length > 1 ? edges.slice(1).map(() => 1) : [], belowCount: 0, aboveCount: 0,
  };
}

describe('histogram shared helpers', () => {
  it('resolves the bucket inputs once when stacking samples with default labels', () => {
    let reads = 0;
    const host = {
      get effectiveLocale() { reads++; return 'en'; },
      values: [], zones: [], categoryColors: [], datasets: [], distribution: null,
      bins: 2, binEdges: [0, 1, 2], withTailBins: true,
      samples: Array.from({ length: 10_000 }, (_, i) => ({ category: i % 2 ? 'odd' : 'even', value: i % 5 - 1 })),
    };
    for (const binClosure of ['left', 'right'] as const) {
      reads = 0;
      const result = derivedHistogramSeries(Object.assign(host, { binClosure }), 'Observations');
      const counts = binClosure === 'left' ? [1000, 1000, 2000, 1000] : [1000, 2000, 1000, 1000];
      expect(result.datasets.map(series => series.data)).to.deep.equal([counts, counts]);
      expect(result.labels.length).to.equal(4);
      expect(reads).to.equal(1);
    }
  });

  it('honors the --lr-histogram-fill-color-N and legacy --fill-color-N hooks for six series only, and keeps unlabeled series addressable', () => {
    // Untyped callers can omit labels; the builtin series still needs a string.
    const datasets = Array.from({ length: 7 }, (_v, index) => ({ data: [index] })) as unknown as LyraChartSeries[];
    const { series } = histogramBuiltinSeries(undefined, datasets, undefined);
    expect(series.map(entry => entry.label)).to.deep.equal(['', '', '', '', '', '', '']);
    expect(series[0]!.color).to.equal(
      'var(--lr-histogram-fill-color-1, var(--fill-color-1, var(--lr-chart-color-1, var(--lr-color-chart-1))))',
    );
    expect(series[5]!.color).to.include('--lr-histogram-fill-color-6');
    expect(series[5]!.color).to.include('--fill-color-6');
    // The seventh series falls back to the lite chart palette instead of an unmirrored hook.
    expect(series[6]!.color).to.equal(undefined);
    // An explicit series color always wins over the hooks.
    expect(histogramBuiltinSeries(undefined, [{ label: 'R', data: [1], color: 'red' }], undefined).series[0]!.color).to.equal('red');
  });

  it('formats observed extremes with the narrowest bin precision, falling back when no bin has width', () => {
    const format = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
    const narrow = histogramDistributionSummary(distribution([0, 0.25, 1], { min: 0.5, max: 0.75 }), 'en', format, text);
    expect(narrow).to.equal('3 valid From 0.5 to 0.75.');
    // Zero-width edges carry no precision; the caller's format applies.
    const flat = histogramDistributionSummary(distribution([5, 5], { min: 4.6, max: 5.4 }), 'en', format, text);
    expect(flat).to.equal('3 valid From 5 to 5.');
    expect(histogramDistributionSummary({ ...distribution([], { min: 0, max: 0 }), domain: null }, 'en', format, text))
      .to.equal('3 valid.');
  });

  it('mirrors physical legend positions under RTL but keeps logical ones', () => {
    expect(histogramLegendPlacement('right', 'bottom', false)).to.equal('inline-end');
    expect(histogramLegendPlacement('right', 'bottom', true)).to.equal('inline-start');
    expect(histogramLegendPlacement('left', 'bottom', true)).to.equal('inline-end');
    expect(histogramLegendPlacement('left', 'bottom', false)).to.equal('inline-start');
    expect(histogramLegendPlacement('start', 'bottom', true)).to.equal('inline-start');
    expect(histogramLegendPlacement('top', 'right', false)).to.equal('top');
    expect(histogramLegendPlacement('auto', 'bottom', false)).to.equal('bottom');
    expect(histogramLegendPlacement('end', 'bottom', true)).to.equal('inline-end');
    expect(histogramLegendPlacement('auto', 'right', true)).to.equal('inline-end');
    expect(histogramLegendPlacement(undefined, 'right', false)).to.equal('bottom');
  });

  it('reports inclusive upper edges only for the last bin and nothing for a bin that does not exist', async () => {
    const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" bins="2" without-animation
      .values=${[0, 1, 2, 3, 4]}></lr-histogram>`);
    expect(histogramBinActivation(el, 0)).to.deep.equal({ binRange: [0, 2], upperInclusive: false });
    expect(histogramBinActivation(el, 1)).to.deep.equal({ binRange: [2, 4], upperInclusive: true });
    expect(histogramBinActivation(el, 2)).to.equal(undefined);
    expect(histogramBinActivation(el, -1)).to.equal(undefined);
  });

  it('ignores stacked samples with a non-string category or a non-finite value', async () => {
    const samples = [
      { category: 'A', value: 1 }, { category: 7, value: 1 }, { category: 'B', value: Number.NaN },
      null, { category: 'B', value: Number.POSITIVE_INFINITY }, { category: 'C', value: 3 },
    ] as unknown as LyraHistogram['samples'];
    const el = await fixture<LyraHistogram>(html`<lr-histogram renderer="builtin" bins="2" without-animation
      .samples=${samples}></lr-histogram>`);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-lite-chart')?.datasets.length);
    const plot = el.shadowRoot!.querySelector('lr-lite-chart')!;
    expect(plot.datasets.map(series => series.label)).to.deep.equal(['A', 'C']);
    expect(plot.datasets.map(series => [...series.data])).to.deep.equal([[1, 0], [0, 1]]);
  });

  it('returns undefined from builtin point formatter when valueFormatter returns nullish', () => {
    const calls: string[] = [];
    const adapter = histogramBuiltinFormatters(
      undefined,
      ((value: number) => (value > 0 ? `${value}x` : undefined)) as unknown as NonNullable<LyraHistogram['valueFormatter']>,
      (label, value) => { calls.push(`${label}:${value}`); return `${label}:${value}`; },
    )!;
    expect(adapter.point('Bin 0', 0, 0)).to.equal(undefined);
    expect(calls).to.deep.equal([]);
    expect(adapter.point('Bin 1', 5, 0)).to.equal('Bin 1:5x');
  });
});
