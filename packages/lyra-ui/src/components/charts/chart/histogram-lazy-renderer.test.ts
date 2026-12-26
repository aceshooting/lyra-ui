import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { oncePerPage } from '../../../../test/once-per-page.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { fetchedModule } from '../../../../test/resource-entries.js';
import '../../lr-histogram.js';
import type { LyraHistogram } from './histogram.class.js';

it('rejects a snapshot if the builtin renderer fails to register', async () => {
  expect(customElements.get('lr-lite-chart') === undefined).to.equal(true);
  defineLazyChildren('histogram', { 'lite-chart': () => Promise.reject(new Error('offline')) });
  try {
    const warnings = await captureDevWarnings(async () => {
      const el = await fixture<LyraHistogram>(html`<lr-histogram
        renderer="builtin" height="180px" .values=${[1, 2, 3]}
      ></lr-histogram>`);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
      const outcome = await el.snapshotPng().then(() => 'resolved', (error: unknown) => error);
      expect(outcome).to.be.instanceOf(DOMException).with.property('name', 'NotSupportedError');
      expect(
        fetchedModule(/\/chart-canvas-runtime\.(?:ts|js)$/, { control: '/lr-histogram.ts' }),
        'builtin histogram must not fetch the Chart.js canvas runtime',
      ).to.equal(false);
    });
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.contain('<lr-lite-chart> could not be registered');
  } finally {
    // Off the page first: with the real loader back, its next update would register the chart early.
    document.querySelector('lr-histogram')?.remove();
    defineLazyChildren('histogram', { 'lite-chart': () => import('../../lr-lite-chart.js') });
  }
});

it('registers the builtin chart on demand and keeps it available on a renderer round trip', async function () {
  oncePerPage(this);
  expect(customElements.get('lr-lite-chart') === undefined).to.equal(true);
  const el = await fixture<LyraHistogram>(html`<lr-histogram bins="2" .values=${[1, 2, 3]}></lr-histogram>`);
  await waitUntil(() => el.chart !== undefined, undefined, { timeout: 5000 });
  expect(customElements.get('lr-lite-chart') === undefined).to.equal(true);

  el.renderer = 'builtin';
  await el.updateComplete;
  const child = () => el.shadowRoot!.querySelector('lr-lite-chart');
  const plot = () => child()?.shadowRoot?.querySelector('[part="bar"]');
  expect(child()?.matches(':defined')).to.equal(true);
  await waitUntil(() => !!plot(), undefined, { timeout: 5000 });
  expect(el.chart === undefined).to.equal(true);

  el.renderer = 'chartjs';
  await waitUntil(() => el.chart !== undefined, undefined, { timeout: 5000 });
  expect(plot() === undefined).to.equal(true);
  el.renderer = 'builtin';
  await el.updateComplete;
  await waitUntil(() => !!plot(), undefined, { timeout: 5000 });
});

it('announces builtinUnavailable assertively and recovers once lr-lite-chart is defined or renderer switches back', async () => {
  const el = await fixture<LyraHistogram>(html`<lr-histogram
    renderer="builtin" bins="2" .values=${[1, 2, 3]}
    .strings=${{ chartRenderUnavailable: 'Builtin histogram unavailable.' }}
  ></lr-histogram>`);
  await el.updateComplete;
  const before = sinkTexts('assertive').filter(text => text === 'Builtin histogram unavailable.').length;
  const internal = el as unknown as { builtinUnavailable: boolean };
  internal.builtinUnavailable = true;
  await el.updateComplete;
  expect(sinkTexts('assertive').filter(text => text === 'Builtin histogram unavailable.').length).to.equal(before + 1);
  // Because lr-lite-chart is already :defined, updated() clears the stale unavailable flag.
  await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') === null);

  internal.builtinUnavailable = true;
  el.renderer = 'chartjs';
  await el.updateComplete;
  expect(internal.builtinUnavailable).to.equal(false);
});
