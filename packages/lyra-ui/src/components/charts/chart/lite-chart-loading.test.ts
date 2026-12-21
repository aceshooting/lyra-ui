import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';

// Grouped charts import this on first use; loading it here keeps a slow host out of the waits below.
before(async () => { await import('./chart-sync.js'); });

const labels = ['a', 'b'];
const datasets = [{ label: 'S', data: [1, 2] }];

describe('lr-lite-chart loading', () => {
  it('shows a plot-sized skeleton, sets aria-busy and drops the marks', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${labels} .datasets=${datasets} height="200px" loading></lr-lite-chart>`);
    expect(el.getAttribute('aria-busy')).to.equal('true');
    const block = el.shadowRoot!.querySelector<HTMLElement>('[part="loading"]')!;
    expect(block.getAttribute('aria-hidden')).to.equal('true');
    expect(el.shadowRoot!.querySelector('svg') === null).to.equal(true);
    expect(block.getBoundingClientRect().height).to.be.at.least(199);
  });

  it('keeps the chart height when the data view arrives', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${labels} .datasets=${datasets} height="200px" loading></lr-lite-chart>`);
    const before = el.getBoundingClientRect().height;
    el.loading = false;
    await el.updateComplete;
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(el.shadowRoot!.querySelector('svg')).to.not.equal(null);
    expect(Math.abs(el.getBoundingClientRect().height - before)).to.be.lessThan(2);
  });

  it('arms resize observation when loading clears after initial mount and across loading toggles', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart style="inline-size:320px" height="200px" .labels=${labels} .datasets=${datasets} loading></lr-lite-chart>`);
    el.loading = false;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="bar"]').length === 2, 'bars should render after loading clears');

    el.loading = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg') === null).to.equal(true);
    el.style.inlineSize = '480px';
    el.loading = false;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="bar"]').length === 2, 'bars should re-render after loading toggle');
    await waitUntil(() => {
      const viewBox = el.shadowRoot!.querySelector('svg')?.getAttribute('viewBox') ?? '';
      return Number(viewBox.split(' ')[2]) >= 450;
    }, 'new svg should observe resize after toggle');
  });

  it('clears sibling sync presentation when entering loading or invalid preparedData state', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="inline-size:360px">
      <lr-lite-chart id="a" sync-group="loading-sync" .labels=${labels} .datasets=${datasets}></lr-lite-chart>
      <lr-lite-chart id="b" sync-group="loading-sync" .labels=${labels} .datasets=${datasets}></lr-lite-chart>
    </div>`);
    const a = host.querySelector<LyraLiteChart>('#a')!;
    const b = host.querySelector<LyraLiteChart>('#b')!;
    const measuredBar = (chart: LyraLiteChart) => {
      const bar = chart.shadowRoot!.querySelector<SVGGraphicsElement>('[part="bar"]');
      const box = bar?.getBoundingClientRect();
      return box && box.width > 0 && box.height > 0 ? bar : null;
    };
    const crosshair = () => b.shadowRoot!.querySelector('[part="sync-crosshair"]') !== null;
    try {
      for (const enter of [
        () => { a.loading = true; },
        () => { a.preparedData = { kind: 'unsupported' } as unknown as LyraLiteChart['preparedData']; },
      ]) {
        // Joining the group replaces native bar titles, so their absence marks both members as subscribed.
        await waitUntil(() => [a, b].every(chart => measuredBar(chart) !== null &&
          chart.shadowRoot!.querySelectorAll('[part="bar"] title').length === 0), 'both charts measure their bars and join the group');
        // A real pointer stays over the plot while it is replaced, so no pointerleave clears the peer.
        await hoverUntilMatched(measuredBar(a)!, 'pointer reaches the first bar');
        await waitUntil(crosshair, 'peer shows the shared crosshair');
        enter();
        await a.updateComplete;
        await waitUntil(() => !crosshair(), 'peer crosshair clears once the source leaves the plot');
        a.loading = false;
        await resetMouse();
      }
    } finally {
      await resetMouse();
    }
  });
});
