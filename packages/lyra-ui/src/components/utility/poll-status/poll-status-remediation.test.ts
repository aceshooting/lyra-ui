import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { ownedTimerPending } from '../../../../test/timer-probe.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-poll-status.js';
import type { LyraPollStatus } from '../../lr-poll-status.js';

for (const direction of ['ltr', 'rtl']) {
  for (const state of ['inactive', 'refreshing'] as const) {
    it(`wraps an unbroken localized ${state} label within 320px in ${direction}`, async () => {
      const label = 'InternationalRefreshStatusWithoutBreaks'.repeat(5);
      const root = await fixture<HTMLDivElement>(html`<div dir=${direction} style="inline-size:320px">
        <lr-poll-status .active=${state !== 'inactive'} .nextInMs=${0}
          .strings=${{ pollInactive: label, pollRefreshing: label }}></lr-poll-status>
      </div>`);
      const viewer = root.querySelector<LyraPollStatus>('lr-poll-status')!;
      await waitUntil(() => viewer.shadowRoot!.querySelector('[part="countdown"]')?.textContent === label);
      const control = viewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="pause-button"]')!;
      const rect = root.getBoundingClientRect();
      const viewerRect = viewer.getBoundingClientRect();
      expect(viewerRect.left).to.be.at.least(rect.left - 1);
      expect(viewerRect.right).to.be.at.most(rect.right + 1);
      expect(viewer.scrollWidth).to.be.at.most(root.clientWidth);
      expect(control.getBoundingClientRect().width).to.be.at.least(parseFloat(getComputedStyle(control).minInlineSize));
      expect(control.disabled).to.equal(state === 'inactive');
      if (state !== 'inactive') {
        control.click();
        await viewer.updateComplete;
        expect(viewer.paused).to.equal(true);
        control.click();
        await viewer.updateComplete;
        expect(viewer.paused).to.equal(false);
      }
    });
  }
}

describe('lr-poll-status inactive remainder', () => {
  const realNow = Date.now;
  let offset = 0;
  beforeEach(() => {
    offset = 0;
    Date.now = () => realNow() + offset;
  });
  afterEach(() => {
    Date.now = realNow;
  });
  const remaining = (el: LyraPollStatus): number => (el as unknown as { remainingMs: number }).remainingMs;
  const due = (el: LyraPollStatus): boolean => (el as unknown as { due: boolean }).due;

  it('keeps the full delay for a poll mounted inactive', async () => {
    const el = await fixture<LyraPollStatus>(html`<lr-poll-status active="false" next-in-ms="10000"></lr-poll-status>`);
    offset = 60_000;
    el.active = true;
    await el.updateComplete;
    expect(due(el)).to.equal(false);
    expect(remaining(el)).to.be.above(9000);
  });

  it('restarts the frozen remainder when restart() runs while inactive', async () => {
    const el = await fixture<LyraPollStatus>(html`<lr-poll-status next-in-ms="10000"></lr-poll-status>`);
    offset = 8000;
    el.active = false;
    await el.updateComplete;
    el.restart();
    offset = 60_000;
    el.active = true;
    await el.updateComplete;
    expect(remaining(el)).to.be.above(9000);
  });

  it('keeps the inactive remainder across a pause toggled while inactive', async () => {
    const el = await fixture<LyraPollStatus>(html`<lr-poll-status next-in-ms="10000"></lr-poll-status>`);
    offset = 4000;
    el.active = false;
    await el.updateComplete;
    offset = 30_000;
    el.paused = true;
    await el.updateComplete;
    offset = 60_000;
    el.active = true;
    await el.updateComplete;
    el.paused = false;
    await el.updateComplete;
    expect(due(el)).to.equal(false);
    expect(remaining(el)).to.be.within(5000, 6100);
  });

  it('does not arm a deadline before its first update has computed it', async () => {
    const el = document.createElement('lr-poll-status') as LyraPollStatus;
    el.nextInMs = 10_000;
    document.body.append(el);
    try {
      expect(ownedTimerPending(el, 'tickTimer')).to.equal(false);
      await el.updateComplete;
      expect(ownedTimerPending(el, 'tickTimer')).to.equal(true);
      expect(due(el)).to.equal(false);
    } finally {
      el.remove();
    }
  });
});

it('mixes the pressed pause fill from its hover override and keeps countdown digits tabular', async () => {
  const el = await fixture<LyraPollStatus>(html`<lr-poll-status next-in-ms="10000"
    style="--lr-transition-interactive: none; --lr-color-brand-quiet: rgb(1, 2, 3); --lr-poll-status-pause-hover-bg: rgb(200, 0, 0)"></lr-poll-status>`);
  const countdown = el.shadowRoot!.querySelector<HTMLElement>('[part="countdown"]')!;
  expect(getComputedStyle(countdown).fontVariantNumeric).to.equal('tabular-nums');
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="pause-button"]')!;
  try {
    await hoverUntilMatched(button, 'pause-button never registered :hover');
    await sendMouse({ type: 'down' });
    await waitUntil(() => button.matches(':active'), 'pause-button never registered :active');
    const pressed = getComputedStyle(button).backgroundColor;
    el.style.removeProperty('--lr-poll-status-pause-hover-bg');
    await waitUntil(() => getComputedStyle(button).backgroundColor !== pressed, 'the pressed pause fill ignored its hover override');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});
