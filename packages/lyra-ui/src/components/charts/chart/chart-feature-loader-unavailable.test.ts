import { expect, waitUntil } from '@open-wc/testing';
import { loadChartJsWithDataLabelsResult, loadChartJsWithAnnotationResult, loadChartJsWithZoomResult } from './chart-feature-loader.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';
beforeEach(() => rearmDevWarnings('lr-chart-peer:'));

for (const [feature, load] of [
  ['zoom', loadChartJsWithZoomResult], ['data labels', loadChartJsWithDataLabelsResult],
  ['annotations', loadChartJsWithAnnotationResult],
] as const) {
  it(`retries a transient ${feature} failure while keeping the core available`, async () => {
    const warn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    let imports = 0;
    try {
      const first = await load(() => {
        imports++;
        return Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
      });
      expect(first.kind).to.equal('feature-unavailable');
      const second = await load(() => {
        imports++;
        return Promise.resolve({ id: 'retry-plugin' });
      });
      expect(second.kind).to.equal('available');
      expect(first.kind !== 'core-unavailable' && second.kind !== 'core-unavailable' && first.mod === second.mod).to.equal(true);
      expect(imports).to.equal(2);
      expect(warnings.flat().map(String).join(' ')).to.contain('chartjs-plugin-');
      expect(warnings.flat().map(String).join(' ')).not.to.contain('pnpm add');
    } finally {
      console.warn = warn;
    }
  });
}

it('draws the chart without its features when their own code cannot load', async () => {
  const frame = document.createElement('iframe');
  frame.title = 'Isolated chart feature loader';
  frame.style.cssText = 'inline-size: 480px; block-size: 320px';
  const registration = new URL('../../lr-chart.ts', import.meta.url).href;
  const features = new URL('./chart-feature-loader.ts', import.meta.url).href;
  const rejected = `data:text/javascript,${encodeURIComponent("throw new Error('offline');")}`;
  frame.srcdoc = `<!doctype html><html><head><script type="importmap">${JSON.stringify({
    imports: { [features]: rejected, [features.replace(/\.ts$/, '.js')]: rejected },
  })}</script><script type="module" src="${registration}"></script></head><body></body></html>`;
  document.body.append(frame);
  try {
    await waitUntil(() => !!frame.contentWindow?.customElements.get('lr-chart'), 'iframe chart registers', { timeout: 5000 });
    const owner = frame.contentDocument!;
    const el = owner.createElement('lr-chart');
    Object.assign(el, {
      zoomable: true, dataLabels: true, withoutAnimation: true, labels: ['A', 'B'], datasets: [{ label: 'Sales', data: [1, 2] }],
      annotations: [{ axis: 'y', value: 1, label: 'Limit' }],
      strings: { chartZoomUnavailable: 'No zoom', chartDataLabelsUnavailable: 'No labels', chartAnnotationsUnavailable: 'No annotations' },
    });
    owner.body.append(el);
    await waitUntil(() => el.chart !== undefined, 'core chart drawn', { timeout: 5000 });
    await waitUntil(() => el.featureWarningMessages().length === 3, 'every missing feature named');
    expect(el.featureWarningMessages()).to.have.members(['No zoom', 'No labels', 'No annotations']);
    expect(el.shadowRoot!.querySelectorAll('lr-skeleton').length).to.equal(0);
    expect(el.getAttribute('aria-busy')).to.equal('false');
  } finally {
    frame.remove();
  }
});
