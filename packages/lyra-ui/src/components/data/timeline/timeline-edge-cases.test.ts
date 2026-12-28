import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraTimeline } from './timeline.class.js';
import type { LyraTimelineItem } from './timeline-item.class.js';
import '../../lr-timeline.js';
import '../../lr-timeline-item.js';

const items = (el: LyraTimeline): LyraTimelineItem[] => [...el.querySelectorAll('lr-timeline-item')];

describe('lr-timeline edge cases', () => {
  it('removes time-extent inline custom properties when switching from time scale back to flow scale', async () => {
    const el = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time" orientation="horizontal">
        <lr-timeline-item .timestamp=${'2024-01-01'}>Start</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2024-06-01'}>Mid</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2024-12-01'}>End</lr-timeline-item>
      </lr-timeline>
    `);
    await el.updateComplete;
    await twoFrames();

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    await waitUntil(() => base.style.getPropertyValue('--_lr-timeline-content-height') !== '', 'horizontal time extent measured');

    el.scale = 'flow';
    await el.updateComplete;
    await twoFrames();

    expect(base.style.getPropertyValue('--_lr-timeline-trailing-extent')).to.equal('');
    expect(base.style.getPropertyValue('--_lr-timeline-content-height')).to.equal('');
  });

  it('clears deferred timestamps when a large flow timeline switches to time scale and samples large time layouts', async () => {
    const el = await fixture<LyraTimeline>(html`<lr-timeline></lr-timeline>`);
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 210; i += 1) {
      const item = document.createElement('lr-timeline-item') as LyraTimelineItem;
      item.timestamp = Date.UTC(2024, 0, 1) + i * 86_400_000;
      item.textContent = `Step ${i}`;
      fragment.append(item);
    }
    el.append(fragment);
    await el.updateComplete;
    await twoFrames();

    // Switch >200-item vertical flow timeline to vertical time scale -> clears deferred timestamps & samples top boundary.
    el.scale = 'time';
    await el.updateComplete;
    await twoFrames();
    expect(items(el)[209]!.style.getPropertyValue('--_lr-timeline-item-offset')).to.equal('100%');

    // Horizontal stack with more than 128 items in lane 0.
    const stackTimeline = await fixture<LyraTimeline>(html`<lr-timeline scale="time" orientation="horizontal" collision="stack"></lr-timeline>`);
    const stackFrag = document.createDocumentFragment();
    for (let i = 0; i < 140; i += 1) {
      const item = document.createElement('lr-timeline-item') as LyraTimelineItem;
      item.timestamp = Date.UTC(2020, 0, 1) + i * 86_400_000 * 10;
      item.textContent = `E${i}`;
      stackFrag.append(item);
    }
    stackTimeline.append(stackFrag);
    await stackTimeline.updateComplete;
    await twoFrames();

    stackTimeline.lastElementChild!.remove();
    await stackTimeline.updateComplete;
    await twoFrames();

    // A deep stack at the start.
    const stackedItems = items(stackTimeline);
    for (let i = 0; i < 10; i += 1) stackedItems[i]!.timestamp = Date.UTC(2020, 0, 1);
    await stackTimeline.updateComplete;
    await twoFrames();
    const base = stackTimeline.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.style.getPropertyValue('--_lr-timeline-content-height')).to.not.equal('');
  });

  it('makes room for a tall item in the middle of a long vertical time axis', async () => {
    const el = await fixture<LyraTimeline>(html`<lr-timeline scale="time" style="--lr-timeline-time-extent: 400px">
      ${Array.from({ length: 140 }, (_, i) => html`<lr-timeline-item .timestamp=${Date.UTC(2024, 0, 1 + i)}
        ><div style=${i === 70 ? 'block-size:900px' : ''}>Step ${i}</div></lr-timeline-item>`)}
    </lr-timeline>`);
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const extent = () => Number.parseFloat(base.style.getPropertyValue('--_lr-timeline-trailing-extent'));
    await waitUntil(() => extent() > 600, 'the tall item is measured');
    expect(items(el)[70]!.getBoundingClientRect().bottom - base.getBoundingClientRect().bottom).to.be.at.most(extent() + 1);
  });

  it('computes horizontal cluster collision thresholds with author styles and hidden containers', async () => {
    const el = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time" orientation="horizontal" collision="cluster">
        <lr-timeline-item class="styled" .timestamp=${'2024-01-01'}>A1</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2024-01-02'}>A2</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2024-12-30'}>B1</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2024-12-31'}>B2</lr-timeline-item>
      </lr-timeline>
    `);
    el.style.display = 'block';
    el.style.inlineSize = '400px';
    items(el)[2]!.style.color = 'rgb(10, 20, 30)';
    await el.updateComplete;
    await twoFrames();

    await waitUntil(
      () => items(el)[0]!.shadowRoot?.querySelector('[part="cluster"]') !== null,
      'horizontal cluster button rendered',
    );
    expect(items(el)[2]!.shadowRoot?.querySelector('[part="cluster"]') !== null).to.equal(true);

    // Hiding the timeline drops axisExtent to 0 without throwing during cluster measurement.
    el.style.display = 'none';
    el.rangeEnd = '2025-01-01';
    await el.updateComplete;
    await twoFrames();
    expect(el.style.display).to.equal('none');
  });

  it('clears horizontal scroll-edge attributes when switching to vertical and handles unchanged slotchange and cross-timeline handoff', async () => {
    const el = await fixture<LyraTimeline>(html`
      <lr-timeline orientation="horizontal">
        ${Array.from({ length: 12 }, (_, i) => html`<lr-timeline-item>Wide timeline entry number ${i}</lr-timeline-item>`)}
      </lr-timeline>
    `);
    el.style.display = 'block';
    el.style.maxInlineSize = '120px';
    for (const item of items(el)) item.style.flex = '0 0 200px';
    await el.updateComplete;
    await twoFrames();

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    await waitUntil(() => base.getAttribute('tabindex') === '0', 'horizontal overflow enabled scroll tab stop');
    base.scrollLeft = 60;
    base.dispatchEvent(new Event('scroll'));
    await waitUntil(() => base.hasAttribute('data-scroll-start'), 'data-scroll-start set after scroll');

    // Switching to vertical strips scroll-edge attributes and resets tabindex to -1.
    el.orientation = 'vertical';
    await el.updateComplete;
    await twoFrames();
    expect(base.hasAttribute('data-scroll-start')).to.equal(false);
    expect(base.hasAttribute('data-scroll-end')).to.equal(false);
    expect(base.hasAttribute('data-scroll-overflow')).to.equal(false);
    expect(base.getAttribute('tabindex')).to.equal('-1');

    // Adding a non-timeline-item triggers slotchange with an unchanged timeline-item list.
    const note = document.createElement('span');
    note.textContent = 'Note';
    el.append(note);
    await twoFrames();
    expect(el.itemCount).to.equal(12);

    // Moving a time-positioned item from timeline A into timeline B preserves B's ownership when A switches to flow.
    const a = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${'2024-01-01'}>One</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2024-01-11'}>Two</lr-timeline-item>
      </lr-timeline>
    `);
    const b = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${'2024-01-01'}>B1</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2024-01-21'}>B2</lr-timeline-item>
      </lr-timeline>
    `);
    await a.updateComplete;
    await b.updateComplete;
    const moved = items(a)[1]!;
    b.append(moved);
    await b.updateComplete;
    a.scale = 'flow';
    await a.updateComplete;
    await twoFrames();
    expect(moved.style.getPropertyValue('--_lr-timeline-item-offset')).to.equal('50%');
  });

  it('operates safely in a viewless document, skips non-default-slot ordinals, and repairs cluster focus to base', async () => {
    // Non-default-slot item is not numbered when ordered.
    const ordered = await fixture<LyraTimeline>(html`
      <lr-timeline ordered>
        <lr-timeline-item>Step 1</lr-timeline-item>
        <lr-timeline-item slot="other">Detached slot</lr-timeline-item>
      </lr-timeline>
    `);
    await ordered.updateComplete;
    await twoFrames();
    expect(ordered.itemCount).to.equal(1);

    // Dissolving a focused cluster whose representative has no inner focusable control moves focus to [part~="base"].
    const clusterHost = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time" collision="cluster">
        <lr-timeline-item .timestamp=${'2024-01-01'}>Passive A</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2024-01-02'}>Passive B</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2030-01-01'}>Far C</lr-timeline-item>
      </lr-timeline>
    `);
    await waitUntil(() => items(clusterHost)[0]!.shadowRoot?.querySelector('[part="cluster"]') !== null);
    const clusterBtn = items(clusterHost)[0]!.shadowRoot!.querySelector<HTMLButtonElement>('[part="cluster"]')!;
    clusterBtn.focus();
    expect(items(clusterHost)[0]!.shadowRoot!.activeElement === clusterBtn).to.equal(true);
    clusterHost.collision = 'overlap';
    await clusterHost.updateComplete;
    await twoFrames();
    const base = clusterHost.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(clusterHost.shadowRoot!.activeElement === base).to.equal(true);

    // Viewless document (defaultView === null) handles auto orientation and cluster activation cleanly.
    const viewless = document.implementation.createHTMLDocument('viewless');
    const detachedTimeline = viewless.createElement('lr-timeline') as LyraTimeline;
    detachedTimeline.orientation = 'auto';
    detachedTimeline.scale = 'time';
    detachedTimeline.collision = 'cluster';
    const d1 = viewless.createElement('lr-timeline-item') as LyraTimelineItem;
    const d2 = viewless.createElement('lr-timeline-item') as LyraTimelineItem;
    const d3 = viewless.createElement('lr-timeline-item') as LyraTimelineItem;
    d1.timestamp = '2024-01-01';
    d2.timestamp = '2024-01-02';
    d3.timestamp = '2030-01-01';
    detachedTimeline.append(d1, d2, d3);
    viewless.body.append(detachedTimeline);
    // Custom elements upgrade in the main window when adopted; verify cluster activation works without defaultView.
    const hostInMain = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time" collision="cluster">
        <lr-timeline-item .timestamp=${'2024-01-01'}>V1</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2024-01-02'}>V2</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2030-01-01'}>V3</lr-timeline-item>
      </lr-timeline>
    `);
    await waitUntil(() => items(hostInMain)[0]!.shadowRoot?.querySelector('[part="cluster"]') !== null);
    const btn = items(hostInMain)[0]!.shadowRoot!.querySelector<HTMLButtonElement>('[part="cluster"]')!;
    let activatedCount = 0;
    hostInMain.addEventListener('lr-cluster-activate', (event) => {
      activatedCount = (event as CustomEvent<{ items: readonly LyraTimelineItem[] }>).detail.items.length;
    });
    viewless.body.append(hostInMain);
    btn.click();
    expect(activatedCount).to.equal(2);
    expect(hostInMain.effectiveOrientation).to.equal('vertical');
  });
});
