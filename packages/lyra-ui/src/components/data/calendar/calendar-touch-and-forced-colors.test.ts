import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-calendar.js';
import type { LyraCalendar } from '../../lr-calendar.js';

const events = [{ id: 'ev1', date: '2026-07-15', title: 'Standup' }];

describe('<lr-calendar> touch targets and forced colors', () => {
  it('enforces a 44px coarse-pointer touch floor on month events and agenda events', async () => {
    const el = await fixture<LyraCalendar>(html`
      <lr-calendar view-date="2026-07-01" .events=${events}></lr-calendar>
    `);
    await el.updateComplete;
    const monthEvent = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="event"]')!;
    const restore = forceCoarsePointer(el);
    try {
      const monthRect = monthEvent.getBoundingClientRect();
      expect(monthRect.height).to.be.at.least(44);
      expect(monthRect.width).to.be.at.least(44);

      el.view = 'agenda';
      await el.updateComplete;
      const agendaEvent = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="agenda-event"]')!;
      const agendaRect = agendaEvent.getBoundingClientRect();
      expect(agendaRect.height).to.be.at.least(44);
      expect(agendaRect.width).to.be.at.least(44);
    } finally {
      restore();
    }
  });

  it('draws forced-colors hover and active outlines on calendar actions and avoids Highlight on disabled selected days', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const wrapper = await fixture<HTMLDivElement>(html`<div>
        <span id="gray" style="forced-color-adjust: none; color: GrayText; background-color: Canvas"></span>
        <span id="hl" style="forced-color-adjust: none; color: HighlightText; background-color: Highlight"></span>
        <lr-calendar
          style="--lr-transition-interactive: none"
          view-date="2026-07-01"
          value="2026-07-15"
          min="2026-07-16"
          .events=${events}
        ></lr-calendar>
      </div>`);
      const el = wrapper.querySelector<LyraCalendar>('lr-calendar')!;
      await el.updateComplete;
      const gray = getComputedStyle(wrapper.querySelector('#gray')!);
      const hl = getComputedStyle(wrapper.querySelector('#hl')!);

      const disabledSelected = el.shadowRoot!.querySelector<HTMLElement>('[data-date="2026-07-15"]')!;
      expect(disabledSelected.getAttribute('aria-disabled')).to.equal('true');
      expect(getComputedStyle(disabledSelected).color).to.equal(gray.color);
      expect(getComputedStyle(disabledSelected).outlineColor).to.equal(gray.color);
      expect(getComputedStyle(disabledSelected).outlineColor).to.not.equal(hl.backgroundColor);

      const nextButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
      await hoverUntilMatched(nextButton, 'calendar next button never hovered');
      await waitUntil(() => getComputedStyle(nextButton).outlineStyle === 'dashed', 'calendar hover outline missing');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(nextButton).outlineStyle === 'double', 'calendar active outline missing');
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

for (const dir of ['ltr', 'rtl'] as const) {
  it(`keeps touch-sized days with week numbers apart and reachable at 320px in ${dir}`, async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar dir=${dir} with-week-numbers view-date="2026-07-01" style="inline-size: 320px"></lr-calendar>`);
    const root = el.shadowRoot!;
    const restore = forceCoarsePointer(el);
    try {
      const boxes = (selector: string) => [...root.querySelectorAll(selector)].map(node => node.getBoundingClientRect());
      const days = boxes('[part="week"]:first-child [part~="day"]').sort((a, b) => a.left - b.left);
      const names = boxes('[part="weekday"]').sort((a, b) => a.left - b.left);
      expect(days.length).to.equal(7);
      expect(days.slice(1).filter((day, index) => day.left < days[index]!.right - 0.5).length, 'overlapping days').to.equal(0);
      days.forEach((day, index) => expect(names[index]!.left, `weekday ${index}`).to.be.closeTo(day.left, 2));
      const scroller = root.querySelector<HTMLElement>('.month-scroll')!;
      expect(scroller.scrollWidth).to.be.greaterThan(scroller.clientWidth);
      expect(getComputedStyle(scroller).overflowX).to.equal('auto');
    } finally {
      restore();
    }
  });
}

it('does not clip day content that reaches below the last week at 700px', async () => {
  const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2026-07-01" style="inline-size: 700px; margin-block-end: 200px"
    .dayContent=${() => html`<span style="position: relative; display: block"><span class="reach" style="position: absolute; inset: 0 0 auto; block-size: 200px"></span></span>`}></lr-calendar>`);
  const scroller = el.shadowRoot!.querySelector<HTMLElement>('.month-scroll')!;
  const day = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="day"]')].at(-1)!;
  day.scrollIntoView({ block: 'center' });
  const reach = day.querySelector('.reach')!.getBoundingClientRect();
  const point = [reach.x + reach.width / 2, reach.bottom - 10] as const;
  expect(point[1]).to.be.greaterThan(scroller.getBoundingClientRect().bottom);
  expect(day.contains(el.shadowRoot!.elementFromPoint(...point))).to.equal(true);
});
