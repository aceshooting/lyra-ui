import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../test/announcements.js';
import { captureReentrantUpdateWarning } from '../../../test/expected-lit-update.js';
import '../lr-calendar.js';
import '../lr-flame-graph.js';
import '../lr-log-viewer.js';
import '../lr-org-chart.js';
import type { LyraCalendar } from '../lr-calendar.js';
import type { LyraFlameGraph } from '../lr-flame-graph.js';
import type { LyraLogViewer } from '../lr-log-viewer.js';
import type { LyraOrgChart } from '../lr-org-chart.js';

const heard = (text: string): number => sinkTexts('polite').filter((message) => message.includes(text)).length;
const settled = async (): Promise<void> => { await nextFrame(); await nextFrame(); };

describe('a change that its own listener replaces', () => {
  for (const [view, name, written, newer, replaced] of [
    ['month', 'lr-month-change', '2031-07-01', 'July 2031', 'April 2031'],
    ['year', 'lr-year-change', '2045-03-01', '2045', '2032'],
  ] as const) {
    it(`is announced by lr-calendar as the ${view} that shows`, async () => {
      const el = await fixture<LyraCalendar>(html`<lr-calendar view=${view} view-date="2031-03-01" locale="en-US"></lr-calendar>`);
      el.addEventListener(name, () => { el.viewDate = written; }, { once: true });
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!.click();
      expect(el.viewDate).to.equal(written);
      await waitUntil(() => heard(newer) > 0);
      await settled();
      expect(heard(replaced)).to.equal(0);
    });
  }

  it('is not announced by lr-flame-graph after the newer zoom', async () => {
    const data = { id: 'root', name: 'root', value: 100, children: [
      { id: 'parse', name: 'parseStep', value: 60, children: [{ id: 'scan', name: 'scanStep', value: 40 }] },
    ] };
    const el = await fixture<LyraFlameGraph>(html`<lr-flame-graph label="Profile" .data=${data} focused-id="scan"
      .strings=${{ flameGraphZoomedAnnouncement: 'Zoomed {name}', flameGraphZoomResetAnnouncement: 'Back to {name}' }}></lr-flame-graph>`);
    await el.updateComplete;
    el.addEventListener('lr-frame-zoom', () => el.resetZoom(), { once: true });
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="breadcrumb-item"]')[1]!.click();
    expect(el.focusedId).to.equal(undefined);
    await waitUntil(() => heard('Back to root') > 0);
    await settled();
    expect(heard('Zoomed parseStep')).to.equal(0);
  });

  it('is not announced by lr-log-viewer when a listener turns following back on', async () => {
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer label="Log" follow .entries=${[{ id: 'a', message: 'Started' }]}
      .strings=${{ logViewerFollowPaused: 'Stopped following' }}></lr-log-viewer>`);
    await el.updateComplete;
    el.addEventListener('lr-follow-change', () => { el.follow = true; }, { once: true });
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="follow-toggle"]')!.click();
    await settled();
    expect(heard('Stopped following')).to.equal(0);
  });

  it('is not announced by lr-org-chart when a listener sets another zoom', async () => {
    const el = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team" zoom-step="0.25" .nodes=${[{ id: 'a', name: 'Ada' }]}
      .strings=${{ orgChartZoomAnnouncement: 'Chart zoom {percent}' }}></lr-org-chart>`);
    await el.updateComplete;
    el.addEventListener('lr-zoom-change', () => { el.zoom = 1; }, { once: true });
    // The event is sent after a render, so a listener that sets `zoom` causes one more.
    await captureReentrantUpdateWarning('lr-org-chart', async () => {
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in"]')!.click();
      await el.updateComplete;
      await settled();
    });
    expect(el.zoom).to.equal(1);
    expect(heard('Chart zoom 125')).to.equal(0);
  });
});
