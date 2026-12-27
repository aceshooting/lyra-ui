import { elementUpdated, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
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

  it('is announced once by lr-calendar when a listener navigates back or opens the month view', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar view="year" view-date="2051-03-01" locale="en-US"></lr-calendar>`);
    const button = (name: string): HTMLButtonElement => el.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="${name}-button"]`)!;
    await elementUpdated(el);
    el.addEventListener('lr-year-change', () => button('previous').click(), { once: true });
    button('next').click();
    await waitUntil(() => heard('205') > 0);
    await settled();
    expect(sinkTexts('polite').filter((text) => text.includes('205'))).to.deep.equal(['2051']);
    el.addEventListener('lr-year-change', () => { el.view = 'month'; el.viewDate = '2065-07-01'; }, { once: true });
    button('next').click();
    await waitUntil(() => heard('2065') > 0);
    await settled();
    expect(sinkTexts('polite').filter((text) => text.includes('2065'))).to.deep.equal(['July 2065']);
  });

  it('is announced once by lr-flame-graph when a listener zooms away and back', async () => {
    const data = { id: 'root', name: 'root', value: 100, children: [
      { id: 'parse', name: 'parseAgain', value: 60, children: [{ id: 'scan', name: 'scanAgain', value: 40 }] },
    ] };
    const el = await fixture<LyraFlameGraph>(html`<lr-flame-graph label="Profile" .data=${data} focused-id="scan"
      .strings=${{ flameGraphZoomedAnnouncement: 'Zoomed {name}', flameGraphZoomResetAnnouncement: 'Back to {name}' }}></lr-flame-graph>`);
    await el.updateComplete;
    el.addEventListener('lr-frame-zoom', () => { el.resetZoom(); el.focusedId = 'parse'; }, { once: true });
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="breadcrumb-item"]')[1]!.click();
    await waitUntil(() => heard('Zoomed parseAgain') > 0);
    await settled();
    expect(heard('Zoomed parseAgain')).to.equal(1);
  });

  it('is not announced by lr-log-viewer when a listener undoes it, from every control', async () => {
    const entries = Array.from({ length: 80 }, (_, i) => ({ id: `e${i}`, message: `Line ${i}`, fields: { step: i } }));
    const el = await fixture<LyraLogViewer>(html`<lr-log-viewer label="Log" style="display:block;height:180px" .entries=${entries}
      .strings=${{ logViewerFollowPaused: 'Follow off', logViewerFollowResumed: 'Follow on', logViewerDetailExpanded: 'Row open', logViewerDetailCollapsed: 'Row closed' }}></lr-log-viewer>`);
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part~="viewport"]')!;
    const scrollTo = async (top: number): Promise<void> => {
      viewport.scrollTop = top;
      viewport.dispatchEvent(new Event('scroll'));
      await settled();
    };
    const follows: boolean[] = [];
    el.addEventListener('lr-follow-change', (event) => follows.push(event.detail.following));
    await scrollTo(0);
    el.addEventListener('lr-follow-change', () => { el.follow = false; }, { once: true });
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="jump-to-latest"]')!.click();
    await settled();
    expect(follows).to.deep.equal([true]);
    expect([heard('Follow on'), heard('Follow off')]).to.deep.equal([0, 0]);

    el.follow = true;
    await el.updateComplete;
    await scrollTo(viewport.scrollHeight);
    el.addEventListener('lr-follow-change', () => { el.follow = true; }, { once: true });
    await scrollTo(0);
    expect(follows).to.deep.equal([true, false]);
    expect([heard('Follow on'), heard('Follow off')]).to.deep.equal([0, 0]);

    const expand = (): boolean => el.shadowRoot!.querySelector('[part~="expand-button"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    const rows: boolean[] = [];
    el.addEventListener('lr-log-select', (event) => {
      rows.push(event.detail.expanded);
      if (rows.length === 1) expand();
    });
    expand();
    await settled();
    expect(rows).to.deep.equal([true, false]);
    expect([heard('Row open'), heard('Row closed')]).to.deep.equal([0, 0]);
  });

  it('is announced by lr-org-chart as the branch and the person that show', async () => {
    const el = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team"
      .nodes=${[{ id: 'a', name: 'Ada' }, { id: 'b', parentId: 'a', name: 'Bob' }, { id: 'c', parentId: 'a', name: 'Cy' }]}
      .strings=${{ orgChartBranchCollapsed: 'Collapsed {name}', orgChartNodeSelected: 'Selected {name}' }}></lr-org-chart>`);
    await el.updateComplete;
    el.addEventListener('lr-toggle', () => { el.collapsedKeys = []; }, { once: true });
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="toggle"]')!.click();
    await settled();
    expect(heard('Collapsed Ada')).to.equal(0);
    el.addEventListener('lr-select', () => { el.selectedKey = 'c'; }, { once: true });
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="card"]')[1]!.click();
    await waitUntil(() => heard('Selected Cy') > 0);
    await settled();
    expect([heard('Selected Bob'), heard('Selected Cy')]).to.deep.equal([0, 1]);
  });

  it('is not announced by lr-org-chart when the zoom ends where it began', async () => {
    const el = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team" zoom-step="0.25" .nodes=${[{ id: 'a', name: 'Ada' }]}
      .strings=${{ orgChartZoomAnnouncement: 'Same zoom {percent}' }}></lr-org-chart>`);
    await el.updateComplete;
    const undoes: readonly (() => void)[] = [() => { el.zoom = 1; }, () => el.zoomOut()];
    for (const undo of undoes) {
      el.addEventListener('lr-zoom-change', undo, { once: true });
      await captureReentrantUpdateWarning('lr-org-chart', async () => {
        el.zoomIn();
        await el.updateComplete;
        await settled();
      });
      expect(el.zoom).to.equal(1);
    }
    expect(heard('Same zoom')).to.equal(0);
    el.zoomIn();
    await el.updateComplete;
    await waitUntil(() => heard('Same zoom 125') === 1, 'a later zoom is announced');
  });

  it('is not announced by lr-org-chart for a disabled person', async () => {
    const el = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team"
      .nodes=${[{ id: 'a', name: 'Ada' }, { id: 'b', parentId: 'a', name: 'Bob' }, { id: 'd', parentId: 'a', name: 'Dan', disabled: true }]}
      .strings=${{ orgChartNodeSelected: 'Picked {name}' }}></lr-org-chart>`);
    await el.updateComplete;
    el.addEventListener('lr-select', () => { el.selectedKey = 'd'; }, { once: true });
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="card"]')[1]!.click();
    await settled();
    expect(el.selectedKey).to.equal('d');
    expect(heard('Picked')).to.equal(0);
  });
});
