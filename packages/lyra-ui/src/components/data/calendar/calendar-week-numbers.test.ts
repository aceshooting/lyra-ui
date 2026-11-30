import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-calendar.js';
import type { LyraCalendar } from '../../lr-calendar.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

describe('calendar week numbers', () => {
  it('leaves the default grid and the agenda without week buttons', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar view-date="2021-01-01"></lr-calendar>`);
    expect(el.shadowRoot!.querySelectorAll('[role="rowheader"]').length).to.equal(0);
    el.showWeekNumbers = true;
    el.view = 'agenda';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="week-number"]').length).to.equal(0);
  });

  it('labels each ISO week and activates the complete row without selecting a day', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar lang="en-GB" show-week-numbers first-day-of-week="mon"
      view-date="2021-01-01" value="2021-01-15"></lr-calendar>`);
    const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="rowheader"] button');
    expect(Array.from(buttons, button => button.textContent!.trim())).to.deep.equal(['53', '1', '2', '3', '4', '5']);
    await expect(el).to.be.accessible();
    expect(buttons[0]!.getAttribute('aria-label')).to.match(/^Week 53, .*December.*January/);
    await focusByKeyboard(buttons[0]!);
    const selected = oneEvent(el, 'lr-week-select');
    await sendKeys({ press: 'Enter' });
    expect((await selected).detail).to.deep.equal({ start: '2020-12-28', end: '2021-01-03' });
    expect(el.value).to.equal('2021-01-15');
    expect(el.shadowRoot!.querySelectorAll('[role="gridcell"][tabindex="0"]').length).to.equal(1);
  });

  it('keeps spoken ranges stable across ICU spacing conventions', async () => {
    const formatRange = Intl.DateTimeFormat.prototype.formatRange;
    const el = await fixture<LyraCalendar>(html`<lr-calendar lang="fr-FR" aria-label="Calendrier" without-navigation view-date="2021-01-01"
      first-day-of-week="mon" .strings=${{ calendarWeekLabel: '{range}' }}></lr-calendar>`);
    const expected = new Intl.DateTimeFormat('fr-FR', { calendar: 'gregory', month: 'long', day: 'numeric' })
      .formatRange(new Date(2020, 11, 28), new Date(2021, 0, 3)).replace(/\p{Zs}/gu, ' ');
    try {
      Intl.DateTimeFormat.prototype.formatRange = function (start, end) {
        return formatRange.call(this, start, end).replace(/\p{Zs}/gu, '\u2009');
      };
      el.showWeekNumbers = true;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="week-number"]')!.getAttribute('aria-label')).to.equal(expected);
    } finally {
      Intl.DateTimeFormat.prototype.formatRange = formatRange;
    }
  });

  it('keeps boundary rows aligned and exposes buttons only for complete supported ranges', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar show-week-numbers first-day-of-week="mon"
      view-date="0000-01-01"></lr-calendar>`);
    for (const month of ['0000-01-01', '9999-12-01']) {
      el.viewDate = month;
      await el.updateComplete;
      const rows = Array.from(el.shadowRoot!.querySelectorAll('[role="row"]'));
      expect(rows.length).to.equal(6);
      for (const row of rows) {
        const complete = row.querySelectorAll('[data-date]').length === 7;
        expect(row.querySelectorAll('[role="rowheader"]').length).to.equal(1);
        expect(row.querySelectorAll('[part="week-number"]').length).to.equal(complete ? 1 : 0);
      }
    }
  });

  it('aligns week one to the row containing January 4 and honors label overrides', async () => {
    const el = await fixture<LyraCalendar>(html`<lr-calendar lang="en-GB" dir="rtl" show-week-numbers
      first-day-of-week="sun" view-date="2026-01-01"
      .strings=${{ calendarWeekLabel: '{range} (#{number})' }}></lr-calendar>`);
    const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="week-number"]');
    expect(buttons[1]!.getAttribute('aria-label')).to.match(/January.*\(#1\)$/);
    const firstCell = buttons[1]!.closest('[role="row"]')!.querySelector('[role="gridcell"]')!;
    expect(buttons[1]!.getBoundingClientRect().left).to.be.at.least(firstCell.getBoundingClientRect().right - 1);
    const selected = oneEvent(el, 'lr-week-select');
    buttons[1]!.click();
    expect((await selected).detail).to.deep.equal({ start: '2026-01-04', end: '2026-01-10' });
  });
});
