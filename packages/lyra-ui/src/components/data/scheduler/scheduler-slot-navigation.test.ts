import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraSchedulerEventMap, SchedulerCreateDetail } from './scheduler.class.js';
import '../../lr-scheduler.js';

async function mount(view: 'day' | 'work-week', date: string, dir = 'ltr') {
  const wrapper = await fixture<HTMLElement>(html`<div dir=${dir} style="width:60rem">
    <lr-scheduler editable time-zone="UTC" view=${view} view-date=${date} first-day-of-week="mon"
      day-start-hour="9" day-end-hour="11"></lr-scheduler></div>`);
  const el = wrapper.querySelector('lr-scheduler')!;
  await el.updateComplete;
  return el;
}

describe('<lr-scheduler> editable slot navigation', () => {
  for (const dir of ['ltr', 'rtl']) {
    it(`keeps time across work-week columns and clamps at both edges under ${dir}`, async () => {
      const el = await mount('work-week', '2026-12-30', dir);
      const root = el.shadowRoot!;
      const later = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
      const earlier = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
      const selected = () => [...root.querySelectorAll<HTMLElement>('[role="gridcell"][aria-selected="true"]')];
      const position = async (date: string, row: number) => {
        const day = String(Date.parse(date) / 86_400_000);
        await waitUntil(() => {
          const cell = root.activeElement as HTMLElement | null;
          return cell?.dataset['day'] === day && cell.dataset['slot'] === String(row);
        });
        expect(root.querySelectorAll('[role="gridcell"][tabindex="0"]')).to.have.length(1);
      };
      await focusByKeyboard(root.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')!);
      await sendKeys({ press: 'ArrowDown' });
      await sendKeys({ press: 'Shift+ArrowDown' });
      expect(selected().map(cell => cell.dataset['slot'])).to.deep.equal(['1', '2']);
      await sendKeys({ press: later });
      await position('2026-12-31', 2);
      expect(selected().map(cell => cell.dataset['slot'])).to.deep.equal(['2']);
      await sendKeys({ press: 'End' });
      await sendKeys({ press: later });
      await position('2027-01-01', 2);
      await sendKeys({ press: 'Home' });
      await sendKeys({ press: earlier });
      await position('2026-12-28', 2);
      await sendKeys({ press: 'Shift+ArrowUp' });
      await position('2026-12-28', 1);
      const request = oneEvent(el, 'lr-event-create-request');
      await sendKeys({ press: 'Enter' });
      const { detail } = await request as CustomEvent<SchedulerCreateDetail>;
      expect([detail.start.toISOString(), detail.end.toISOString()]).to.deep.equal([
        '2026-12-28T09:30:00.000Z', '2026-12-28T10:30:00.000Z',
      ]);
    });
  }

  for (const item of [
    { view: 'day', date: '2024-03-01', previous: ['2024-02-29', '2024-02-29', '2024-03-01'], next: ['2024-03-01', '2024-03-01', '2024-03-02'] },
    { view: 'work-week', date: '2027-01-04', previous: ['2026-12-28', '2026-12-28', '2027-01-02'], next: ['2027-01-04', '2027-01-04', '2027-01-09'] },
  ] as const) {
    it(`pages an empty editable ${item.view} across the period boundary while retaining a focused slot`, async () => {
      const el = await mount(item.view, item.date);
      const root = el.shadowRoot!;
      await focusByKeyboard(root.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')!);
      for (const [press, expected] of [['PageUp', item.previous], ['PageDown', item.next]] as const) {
        const changed = oneEvent(el, 'lr-range-change');
        await sendKeys({ press });
        const { detail } = await changed as LyraSchedulerEventMap['lr-range-change'];
        expect([detail.viewDate, detail.startDay, detail.endDay]).to.deep.equal(expected);
        expect([detail.start.getTime(), detail.end.getTime()]).to.deep.equal([Date.parse(expected[1]), Date.parse(expected[2])]);
        expect(el.viewDate).to.equal(expected[0]);
        await waitUntil(() => root.activeElement?.matches('[role="gridcell"][tabindex="0"]'));
        expect((root.activeElement as HTMLElement).dataset['day']).to.equal(String(Date.parse(expected[0]) / 86_400_000));
      }
    });
  }
});
