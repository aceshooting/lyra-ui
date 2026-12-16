import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import '../lr-timeline.js';
import '../lr-timeline-item.js';
import '../lr-scroller.js';
import '../lr-tab-group.js';
import '../lr-tab.js';
import '../lr-tab-panel.js';
import type { LyraTimeline } from '../lr-timeline.js';
import type { LyraTabGroup } from '../lr-tab-group.js';

const state = (el: Element, name: string): boolean => el.matches(`:state(${name})`);

describe('lr-timeline :state(stacked)', () => {
  it('is set while the items run as a column and cleared while they run as a row', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 60rem">
      <lr-timeline aria-label="Release"><lr-timeline-item>Queued</lr-timeline-item><lr-timeline-item>Built</lr-timeline-item></lr-timeline></div>`);
    const timeline = wrapper.querySelector<LyraTimeline>('lr-timeline')!;
    await timeline.updateComplete;
    expect(state(timeline, 'stacked'), 'vertical by default').to.equal(true);
    timeline.orientation = 'horizontal';
    await timeline.updateComplete;
    expect(state(timeline, 'stacked')).to.equal(false);
    timeline.orientation = 'auto';
    await waitUntil(() => timeline.effectiveOrientation === 'horizontal', 'a wide auto timeline runs as a row');
    expect(state(timeline, 'stacked')).to.equal(false);
    wrapper.style.inlineSize = '8rem';
    await waitUntil(() => timeline.effectiveOrientation === 'vertical', 'a narrow auto timeline stacks');
    await timeline.updateComplete;
    expect(state(timeline, 'stacked')).to.equal(true);
  });
});

describe('lr-scroller :state(focus-visible)', () => {
  it('follows keyboard focus on the viewport', async () => {
    const outside = await fixture<HTMLElement>(html`<div><button id="before">Before</button>
      <lr-scroller style="inline-size: 10rem"><div style="inline-size: 40rem">Wide</div></lr-scroller></div>`);
    const scroller = outside.querySelector('lr-scroller')!;
    await (scroller as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    const viewport = scroller.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    expect(state(scroller, 'focus-visible')).to.equal(false);
    await focusByKeyboard(viewport);
    await waitUntil(() => state(scroller, 'focus-visible'), 'keyboard focus sets the state');
    await focusByKeyboard(outside.querySelector<HTMLElement>('#before')!);
    await waitUntil(() => !state(scroller, 'focus-visible'), 'leaving clears the state');
  });
});

describe('lr-tab-group reveals the active tab', () => {
  const group = () => fixture<LyraTabGroup>(html`<lr-tab-group style="inline-size: 12rem" without-scroll-controls>
    ${Array.from({ length: 12 }, (_, i) => html`<lr-tab panel=${`p${i}`}>Tab number ${i}</lr-tab><lr-tab-panel name=${`p${i}`}>${i}</lr-tab-panel>`)}
  </lr-tab-group>`);

  it('scrolls a tab activated from code into view without moving focus', async () => {
    const el = await group();
    await el.updateComplete;
    await nextFrame();
    const last = el.querySelectorAll('lr-tab')[11]!.getAttribute('panel')!;
    const before = document.activeElement;
    el.active = last;
    await el.updateComplete;
    await nextFrame();
    const button = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tab"]')].at(-1)!;
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    expect(box.right).to.be.at.most(list.right + 1);
    expect(box.left).to.be.at.least(list.left - 1);
    expect(document.activeElement === before).to.equal(true);
  });
});
