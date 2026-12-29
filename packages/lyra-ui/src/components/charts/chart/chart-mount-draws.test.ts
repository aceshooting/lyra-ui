import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-chart.js';
import type { LyraChart } from './chart.class.js';
import { ChartTokenCache } from './chart-token-cache.js';

interface Internals { samplingWidth: number; buildConfig(): unknown }

describe('draws of one mounted chart', () => {
  const cases: ReadonlyArray<[string, Partial<LyraChart>]> = [
    ['plain', {}],
    ['zoomable', { zoomable: true }],
    ['data labels', { dataLabels: true }],
    ['stack totals', { stacked: true, stackTotals: true }],
    ['annotations', { annotations: [{ axis: 'y', value: 1.5 }] }],
    ['automatic legend', { legendPosition: 'auto' }],
  ];
  for (const [name, properties] of cases) {
    it(`builds one configuration and one Chart.js instance: ${name}`, async () => {
      const el = document.createElement('lr-chart') as LyraChart;
      const internals = el as unknown as Internals;
      let builds = 0;
      const buildConfig = internals.buildConfig;
      internals.buildConfig = function (...args) { builds++; return buildConfig.apply(this, args); };
      const instances = new Set<object>();
      el.style.cssText = 'display:block;width:320px';
      Object.assign(el, { type: 'bar', labels: ['A', 'B'], datasets: [{ label: 'Load', data: [1, 2] }], withoutAnimation: true }, properties);
      const host = await fixture<HTMLElement>(html`<div></div>`);
      host.append(el);
      await waitUntil(() => { if (el.chart) instances.add(el.chart); return el.chart !== undefined; }, 'drawn', { timeout: 5000 });
      for (let i = 0; i < 6; i++) { await nextFrame(); if (el.chart) instances.add(el.chart); }
      expect(builds, 'configurations').to.equal(1);
      expect(instances.size, 'instances').to.equal(1);
      const chart = el.chart!;
      const canvas = el.shadowRoot!.querySelector('canvas')!;
      const width = canvas.width;
      const plotWidth = el.chartArea!.width;
      el.style.width = '620px';
      await waitUntil(() => internals.samplingWidth === 620 && canvas.width > width &&
        (el.chartArea?.width ?? 0) > plotWidth, 'the canvas and plot grow');
      await el.updateComplete;
      if (name === 'plain') {
        // Chart.js resizes the same two bars without asking for another configuration.
        expect(el.chart === chart, 'same instance').to.equal(true);
        expect(builds, 'same sample').to.equal(1);
      } else {
        await waitUntil(() => builds > 1, 'width-dependent configuration');
      }
    });
  }

  it('reads the style context once per draw', async () => {
    const scope = await fixture<HTMLElement>(html`<div></div>`);
    const cache = new ChartTokenCache(scope);
    const original = window.getComputedStyle;
    let reads = 0;
    window.getComputedStyle = function (this: Window, element: Element, pseudo?: string | null) {
      if (element === document.documentElement) reads++;
      return original.call(window, element, pseudo);
    } as typeof window.getComputedStyle;
    try {
      cache.beginThemeDraw();
      cache.sync();
      cache.sync();
      cache.sync();
      expect(reads).to.equal(1);
      await Promise.resolve();
      cache.sync();
      expect(reads, 'an abandoned draw').to.equal(2);
    } finally {
      window.getComputedStyle = original;
    }
  });
});
