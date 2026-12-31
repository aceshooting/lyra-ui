import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import '../../lr-histogram-core.js';
import type { LyraHistogramCore } from './histogram-core.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';

it('registers its SVG plot without the Chart.js chart wrapper and skips eager export preloading', async () => {
  expect(customElements.get('lr-lite-chart') !== undefined).to.equal(true);
  expect(customElements.get('lr-chart') === undefined).to.equal(true);
  expect(customElements.get('lr-histogram') === undefined).to.equal(true);
  const el = await fixture<LyraHistogramCore>(html`<lr-histogram-core bins="2" .values=${[1, 2, 3]}></lr-histogram-core>`);
  const plot = el.shadowRoot!.querySelector<LyraLiteChart>('lr-lite-chart')!;
  expect(plot.matches(':defined')).to.equal(true);
  await waitUntil(() => plot.shadowRoot!.querySelectorAll('[part="bar"]').length === 2);
  expect(customElements.get('lr-chart') === undefined).to.equal(true);

  const exportResources = performance
    .getEntriesByType('resource')
    .filter((entry) => /lite-chart-export(-png)?\.[jt]s|svg-raster\.[jt]s/.test(entry.name));
  expect(exportResources, 'lr-histogram-core must not preload dead PNG/SVG export chunks').to.deep.equal([]);

  let png = '';
  let svg = '';
  const warnings = await captureDevWarnings(() => {
    png = plot.exportData('png');
    svg = plot.exportStandaloneSvg();
  }, ['lyra-lite-chart-export:']);
  expect([png, svg]).to.deep.equal(['', '']);
  expect(warnings.length).to.equal(2);
});

it('keeps synchronous export-after-updateComplete on standalone lr-lite-chart', async () => {
  const standalone = await fixture<LyraLiteChart>(
    html`<lr-lite-chart
      style="inline-size:320px;--lr-chart-color-1:rgb(225, 21, 64)"
      .labels=${['A', 'B']}
      .datasets=${[{ label: 'Revenue', data: [3, 7] }]}
    ></lr-lite-chart>`,
  );
  await standalone.updateComplete;
  expect(standalone.exportData('png').startsWith('data:image/png;base64,')).to.equal(true);
  expect(standalone.exportStandaloneSvg()).to.include('<svg');
});
