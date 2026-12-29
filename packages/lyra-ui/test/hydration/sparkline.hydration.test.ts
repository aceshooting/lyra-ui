import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraSparkline } from '../../src/components/lr-sparkline.js';

it('hydrates adjacent series with independent directions and updates their values and paths', async () => {
  const pair = await ssrFixture<HTMLDivElement>(html`<div>
    <lr-sparkline dir="rtl" .values=${[1, 3, 2]}></lr-sparkline>
    <lr-sparkline dir="ltr" .values=${[3, 2, 1]}></lr-sparkline>
  </div>`);
  const charts = pair.querySelectorAll<LyraSparkline>('lr-sparkline');
  const first = charts.item(0);
  const second = charts.item(1);
  const check = (chart: LyraSparkline, start: number, last: number) => {
    const root = chart.shadowRoot!;
    expect(root.querySelector('[part~="line"]')!.getAttribute('d')!.startsWith(`M${start},`)).to.equal(true);
    expect(root.querySelector('svg')!.getAttribute('aria-label')).to.equal(`Trend of 3 values, last ${last}`);
  };
  check(first, 100, 2);
  check(second, 0, 1);
  first.dir = 'ltr';
  first.values = [1, 2, 3];
  second.dir = 'rtl';
  second.values = [2, 3, 4];
  await Promise.all([first.updateComplete, second.updateComplete]);
  check(first, 0, 3);
  check(second, 100, 4);
});
