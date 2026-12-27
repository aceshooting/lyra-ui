import { fixture, expect, waitUntil } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-bar-chart.js';
import '../../lr-line-chart.js';
import '../../lr-pie-chart.js';
import '../../lr-doughnut-chart.js';
import '../../lr-scatter-chart.js';
import '../../lr-bubble-chart.js';
import '../../lr-radar-chart.js';
import '../../lr-polar-area-chart.js';

const TAGS_WITH_TYPE: [string, string][] = [
  ['lr-bar-chart', 'bar'],
  ['lr-line-chart', 'line'],
  ['lr-pie-chart', 'pie'],
  ['lr-doughnut-chart', 'doughnut'],
  ['lr-scatter-chart', 'scatter'],
  ['lr-bubble-chart', 'bubble'],
  ['lr-radar-chart', 'radar'],
  ['lr-polar-area-chart', 'polarArea'],
];

for (const [tag, expectedType] of TAGS_WITH_TYPE) {
  it(`${tag} defaults its Chart.js type to "${expectedType}"`, async () => {
    const el = (await fixture(`<${tag}></${tag}>`)) as any;
    el.datasets = [{ label: 'x', data: [1, 2, 3] }];
    await el.updateComplete;
    await waitUntil(() => el.chart != null, `${tag} never initialized`, { timeout: 2000 });
    expect(el.chart.config.type).to.equal(expectedType);
  });

  it(`${tag} keeps the mirrored writable .type surface`, async () => {
    const el = (await fixture(`<${tag}></${tag}>`)) as any;
    const nextType = expectedType === 'line' ? 'bar' : 'line';
    el.type = nextType;
    await el.updateComplete;
    await waitUntil(() => el.chart != null && el.chart.config.type === nextType, `${tag} did not apply its writable type`, {
      timeout: 2000,
    });
    expect(el.type).to.equal(nextType);
    expect(el.chart.config.type).to.equal(nextType);
  });

  it(`${tag} accepts a type in markup and restores its own chart type on removal`, async () => {
    const nextType = expectedType === 'line' ? 'bar' : 'line';
    const el = (await fixture(`<${tag} type="${nextType}"></${tag}>`)) as any;
    el.datasets = [{ label: 'x', data: [1, 2, 3] }];
    await el.updateComplete;
    await waitUntil(
      () => el.chart != null && el.chart.config.type === nextType,
      `${tag} did not apply its declarative writable type`,
      { timeout: 2000 },
    );
    expect(el.type).to.equal(nextType);
    el.removeAttribute('type');
    expect(el.type).to.equal(expectedType);
    await el.updateComplete;
    await waitUntil(() => el.chart?.config.type === expectedType, `${tag} did not restore its chart type`, { timeout: 2000 });

    el.setAttribute('type', 'unknown');
    expect(el.type).to.equal('bar');
    el.removeAttribute('type');
    expect(el.type).to.equal(expectedType);
  });

  it(`${tag} is accessible`, async () => {
    const el = (await fixture(`<${tag}></${tag}>`)) as any;
    el.setAttribute('aria-label', `${tag} accessible name`);
    el.datasets = [{ label: 'x', data: [1, 2, 3] }];
    await el.updateComplete;
    await waitUntil(() => el.chart != null, `${tag} never initialized`, { timeout: 2000 });
    const canvas = el.shadowRoot.querySelector('canvas');
    expect(canvas.getAttribute('aria-label')).to.equal(`${tag} accessible name`);
    expect(canvas.getAttribute('role')).to.equal('application');
    expect(el.getAttribute('role')).to.equal(null);
    expect(el.shadowRoot.querySelectorAll('[role]')).to.have.length(2);
    expect(el.shadowRoot.querySelectorAll('[part="legend"][role="group"]')).to.have.length(1);
    await expect(el).to.be.accessible();
  });
}

describe('radial tick labels', () => {
  for (const tag of ['lr-radar-chart', 'lr-polar-area-chart']) {
    it(`${tag} hides the r-scale tick labels by default and shows them through config`, async () => {
      const el = (await fixture(`<${tag}></${tag}>`)) as any;
      el.labels = ['A', 'B', 'C'];
      el.datasets = [{ label: 'S', data: [1, 2, 3] }];
      await waitUntil(() => el.chart != null, `${tag} never initialized`, { timeout: 2000 });
      expect(el.chart.options.scales.r.ticks.display).to.equal(false);
      el.config = { options: { scales: { r: { ticks: { display: true } } } } };
      await waitUntil(() => el.chart?.options.scales.r.ticks.display === true, `${tag} kept hiding its ticks`, { timeout: 2000 });
    });
  }

  it('lr-chart type="radar" keeps its tick labels', async () => {
    const el = (await fixture('<lr-chart type="radar"></lr-chart>')) as any;
    el.labels = ['A', 'B', 'C'];
    el.datasets = [{ label: 'S', data: [1, 2, 3] }];
    await waitUntil(() => el.chart != null, 'lr-chart never initialized', { timeout: 2000 });
    expect(el.chart.options.scales.r.ticks.display).to.not.equal(false);
  });
});
