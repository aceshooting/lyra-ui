import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-sparkline.js';
import type { LyraSparkline } from '../../lr-sparkline.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('reuses the 100000-point projection for an accessible-label change', async () => {
  const el = await fixture<LyraSparkline>(html`<lr-sparkline></lr-sparkline>`);
  let reads = 0;
  const values = Array.from({ length: 100_000 }, (_, index) => index);
  Object.defineProperty(values, '99999', { get() { reads++; return 99999; } });
  el.values = values;
  await el.updateComplete;
  reads = 0;
  el.label = 'Changed'; await el.updateComplete;
  expect(reads).to.equal(0);
  recordScaleMeasurement('lr-sparkline', '100000 points label change', { sourceReads: reads });
});


it('refreshes mutated values on an explicit update', async () => {
  const values = [1, 2, 3];
  const el = await fixture<LyraSparkline>(html`<lr-sparkline .values=${values}></lr-sparkline>`);
  const seam = el as unknown as { plotValues(): number[] };
  values[1] = 99;
  el.requestUpdate(); await el.updateComplete;
  expect(seam.plotValues()).to.deep.equal([1, 99, 3]);
});

it('keeps exact paths when a moving series switches curves, fills and dense bars', async () => {
  const series = await fixture<LyraSparkline>(html`<lr-sparkline min="0" max="10"></lr-sparkline>`);
  const reference = await fixture<LyraSparkline>(html`<lr-sparkline min="0" max="10"></lr-sparkline>`);
  const paths = (chart: LyraSparkline) =>
    Array.from(chart.shadowRoot!.querySelectorAll('path'), path => path.getAttribute('d'));
  const compare = async () => {
    await Promise.all([series.updateComplete, reference.updateComplete]);
    expect(paths(series)).to.deep.equal(paths(reference));
  };
  const windowAt = (tick: number) => Array.from({ length: 67 }, (_, i) => ((i + tick) % 12) + 0.125);
  const update = async (values: number[] | Float64Array) => {
    series.values = values as unknown as readonly number[];
    reference.data = values.join(' ');
    await compare();
  };
  await update(windowAt(0));
  await update(windowAt(1));
  for (const curve of ['step', 'natural', 'linear'] as const) {
    series.curve = curve;
    reference.curve = curve;
    await compare();
    const line = series.shadowRoot!.querySelector('[part="line"]')!.getAttribute('d')!;
    expect(line).to.include(curve === 'step' ? ' H' : curve === 'natural' ? ' C' : ' L');
  }
  for (const fill of ['line', 'gradient'] as const) {
    series.fillStyle = fill;
    reference.fillStyle = fill;
    await compare();
    expect(paths(series)).to.have.length(fill === 'line' ? 1 : 2);
  }
  series.mark = 'bar';
  reference.mark = 'bar';
  await update(windowAt(2));
  await update(windowAt(3));
  const typed = new Float64Array(windowAt(4));
  typed[13] = 9.75;
  await update(typed);
  expect(paths(series)[0]?.match(/Z/gu)).to.have.length(67);
  typed[13] = 2.25;
  await update(Array.from(typed));
  series.mark = 'line';
  reference.mark = 'line';
  await compare();
});
