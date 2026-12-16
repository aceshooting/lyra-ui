import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-calendar.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraCalendar } from '../../lr-calendar.js';

const day = (el: LyraCalendar, date: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[data-date="${date}"]`)!;

describe('lr-calendar view transitions', () => {
  it('steps a year forward from the year view header', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar view="year" view-date="2024-03-01"></lr-calendar>`);
    const changes: { year: number; viewDate: string }[] = [];
    el.addEventListener('lr-year-change', event => changes.push((event as CustomEvent<{ year: number; viewDate: string }>).detail));
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!.click();
    await el.updateComplete;
    expect(changes).to.deep.equal([{ year: 2025, viewDate: '2025-03-01' }]);
    expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent).to.include('2025');
  });

  for (const [view, viewDate, last] of [['month', '9999-11-01', '9999-12-01'], ['year', '9998-06-01', '9999-06-01']] as const) {
    it(`stops at the last supported date when the ${view} view is stepped twice at once`, async () => {
      const el = await fixture<LyraCalendar>(html`<lr-calendar view=${view} view-date=${viewDate}></lr-calendar>`);
      const steps: string[] = [];
      el.addEventListener(`lr-${view}-change`, event => steps.push((event as CustomEvent<{ viewDate: string }>).detail.viewDate));
      const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!;
      next.click();
      next.click();
      await el.updateComplete;
      expect(steps).to.deep.equal([last]);
      expect(el.viewDate).to.equal(last);
      expect(next.disabled).to.equal(true);
    });
  }

  it('opens the chosen month from the year view and focuses a day in it', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar view="year" view-date="2024-03-01"></lr-calendar>`);
    const month = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="month-select"]')[6]!;
    await focusByKeyboard(month);
    month.click();
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('data-date') === '2024-07-01', 'the drill-down did not focus a day');
    expect(el.view).to.equal('month');
  });

  it('does not report a month drill-down that its month-change listener redirected', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar view="year" view-date="2024-03-01"></lr-calendar>`);
    const selected: string[] = [];
    el.addEventListener('lr-month-select', event => selected.push((event as CustomEvent<{ viewDate: string }>).detail.viewDate));
    el.addEventListener('lr-month-change', () => { el.view = 'agenda'; }, { once: true });
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="month-select"]')[6]!.click();
    await el.updateComplete;
    expect(el.view).to.equal('agenda');
    expect(el.viewDate).to.equal('2024-07-01');
    expect(selected).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part="agenda"]').length).to.equal(1);
  });

  it('keeps focus on the focused day when the view date moves inside the same month', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar value="2024-03-12" view-date="2024-03-01"></lr-calendar>`);
    await focusByKeyboard(day(el, '2024-03-12'));
    el.viewDate = '2024-03-20';
    await el.updateComplete;
    await waitUntil(() => !el.isUpdatePending);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-date')).to.equal('2024-03-12');
    expect(day(el, '2024-03-12').tabIndex).to.equal(0);
  });

  it('derives event text again when it returns under a different surface', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div data-lr-theme-scope style="--lr-color-surface: #ffffff; --lr-color-text: #111111">
      <lr-calendar view-date="2024-03-01" .events=${[{ date: '2024-03-05', title: 'Kickoff', color: 'rgba(0, 0, 0, 0.1)' }]}></lr-calendar>
    </div>`);
    const el = wrapper.querySelector('lr-calendar')!;
    const textColor = (): string => getComputedStyle(el.shadowRoot!.querySelector('[part="event"]')!).color;
    const light = textColor();
    el.remove();
    wrapper.style.setProperty('--lr-color-surface', '#101010');
    wrapper.style.setProperty('--lr-color-text', '#f5f5f5');
    wrapper.append(el);
    await el.updateComplete;
    await waitUntil(() => textColor() !== light, 'the event kept the text color of the previous surface');
  });
});
