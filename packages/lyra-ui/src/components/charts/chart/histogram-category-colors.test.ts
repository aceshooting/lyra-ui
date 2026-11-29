import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-histogram.js';
import type { LyraHistogram } from './histogram.class.js';

const initialSamples = [
  { category: 'Night', value: 0 },
  { category: 'Day', value: 0 },
  { category: 'Twilight', value: 0 },
  { category: 'Night', value: 10 },
];

function colorsByLabel(histogram: LyraHistogram): [string, string | undefined][] {
  if (histogram.renderer === 'chartjs') {
    return (histogram.chart?.data.datasets ?? []).map(({ label, backgroundColor }) => {
      const color = Array.isArray(backgroundColor) ? backgroundColor[0] : backgroundColor;
      return [typeof label === 'string' ? label : '', typeof color === 'string' ? color : undefined];
    });
  }
  const plot = histogram.shadowRoot!.querySelector('lr-lite-chart');
  return (plot?.datasets ?? []).map(({ label }, index) => {
    const bar = plot?.shadowRoot?.querySelector(`[part="bar"][data-index="0"][data-dataset-index="${index}"]`);
    return [label, bar ? getComputedStyle(bar).fill : undefined];
  });
}

const mapped = 'rgb(22, 46, 80)';
const revised = 'rgb(26, 51, 96)';
const day = 'rgb(225, 115, 25)';

for (const renderer of ['builtin', 'chartjs'] as const) {
  it(`keeps explicit and fallback category colors through filtering in ${renderer}`, async () => {
    const el = await fixture<LyraHistogram>(html`<lr-histogram .renderer=${renderer} series-label="Night"
      bins="2" without-animation .samples=${initialSamples}></lr-histogram>`);
    await waitUntil(() => colorsByLabel(el).length === 3 && colorsByLabel(el).every(([, color]) => !!color));
    const defaultColors = colorsByLabel(el);
    const categoryColors = [
      ['Night', mapped],
      ['Night', revised],
      ['Day', 'url(#invalid)'],
      ['Day', day],
    ] as const;
    el.categoryColors = categoryColors;
    await waitUntil(() => colorsByLabel(el)[0]?.[1] === mapped && colorsByLabel(el)[1]?.[1] === day);
    const fallback = colorsByLabel(el)[2]![1];
    expect(fallback).to.be.a('string');
    expect(el.categoryColors).not.to.equal(categoryColors);
    expect(Object.isFrozen(el.categoryColors)).to.equal(true);
    expect(Object.isFrozen(el.categoryColors[0])).to.equal(true);

    el.samples = [initialSamples[2]!, initialSamples[0]!, initialSamples[3]!];
    await waitUntil(() => colorsByLabel(el).length === 2 && colorsByLabel(el)[0]?.[0] === 'Twilight' &&
      colorsByLabel(el)[0]?.[1] === fallback && colorsByLabel(el)[1]?.[1] === mapped);
    expect(colorsByLabel(el)).to.deep.equal([['Twilight', fallback], ['Night', mapped]]);

    el.categoryColors = [['Night', revised]];
    await waitUntil(() => colorsByLabel(el)[1]?.[1] === revised);
    el.samples = initialSamples;
    el.categoryColors = [['Night', 'url(#invalid)']];
    await waitUntil(() => JSON.stringify(colorsByLabel(el)) === JSON.stringify(defaultColors));
    el.categoryColors = [];
    await el.updateComplete;
    expect(colorsByLabel(el)).to.deep.equal(defaultColors);

    el.categoryColors = [['Night', mapped]];
    el.values = [0, 10];
    el.samples = null;
    el.zones = [{ from: 0, color: day }];
    await waitUntil(() => colorsByLabel(el).length === 1 && colorsByLabel(el)[0]?.[1] === day);
  });
}
