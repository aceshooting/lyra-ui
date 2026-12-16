import { expect, fixture, html } from '@open-wc/testing';
import { svg } from 'lit';
import { categoryBandName, renderCategoryBands, resolveCategoryBands, type LyraLiteChartCategoryBand } from './lite-chart-category-bands.js';

const band = (over: Partial<Record<keyof LyraLiteChartCategoryBand, unknown>> = {}): LyraLiteChartCategoryBand =>
  ({ start: 0, end: 1, label: 'Band', ...over }) as LyraLiteChartCategoryBand;

it('names a band from its readable text only and skips bands without any', () => {
  expect([band(), band({ accessibleLabel: ' Named ' }), band({ label: 5 }), band({ label: ' ', accessibleLabel: 7 })].map(categoryBandName))
    .to.deep.equal(['Band', 'Named', '', '']);
  const usable = [band(), band({ label: '', labelVisible: false, accessibleLabel: 'Hidden' })];
  const resolved = resolveCategoryBands([null as unknown as LyraLiteChartCategoryBand, band({ label: 5 }), band({ label: '' }), ...usable], ['a', 'b'], 2);
  expect(resolved.map(range => range.band)).to.deep.equal(usable);
});

it('paints only bands that have room in the plot', async () => {
  const ranges = [0, 1, 2, 3].map(start => ({ band: band({ placement: start === 3 ? 'strip' : 'behind', label: `Band ${start}` }), start, end: start }));
  const bounds = (start: number): [number, number] | undefined => start === 0 ? undefined : start === 1 ? [20, 20] : [start * 20, start * 20 + 20];
  const plot = await fixture<HTMLElement>(html`<div><svg width="200" height="60">${
    svg`${renderCategoryBands(ranges, bounds, 'probe', 0, 200, 10, 50, 0, 8, 'en')}`
  }</svg></div>`);
  expect([...plot.querySelectorAll('rect')].filter(rect => rect.getBoundingClientRect().width > 0).length).to.be.greaterThan(0);
  expect(['Band 0', 'Band 1', 'Band 2', 'Band 3'].map(label => plot.textContent!.includes(label))).to.deep.equal([false, false, true, false]);
});
