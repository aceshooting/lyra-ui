import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraScheduler, SchedulerChangeDetail, SchedulerEvent } from './scheduler.class.js';
import '../../lr-scheduler.js';

// 2026-03-09 is a Monday. Standup and review share Tuesday's column.
const EVENTS: SchedulerEvent[] = [
  { id: 'standup', date: '2026-03-10T09:00', end: '2026-03-10T09:30', title: 'Standup' },
  { id: 'review', date: '2026-03-10T09:00', end: '2026-03-10T10:30', title: 'Design review' },
  { id: 'thu', date: '2026-03-12T14:00', end: '2026-03-12T15:00', title: 'Planning' },
];

async function mount() {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem">
    <lr-scheduler editable time-zone="UTC" view-date="2026-03-11" first-day-of-week="mon" .events=${EVENTS}></lr-scheduler></div>`);
  const el = wrapper.querySelector('lr-scheduler')!;
  await el.updateComplete;
  return el;
}

const eventButton = (el: LyraScheduler, id: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-event-key="id:${id}"]`)!;
const activeKey = (el: LyraScheduler) => (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['eventKey'];

describe('<lr-scheduler> keyboard pick-up focus', () => {
  for (const change of ['a shorter day', 'a new week']) it(`repairs focus in one update when a picked-up event disappears with ${change}`, async () => {
    const el = await mount();
    const slot = () => el.shadowRoot!.querySelector<HTMLElement>('[part~="slot"][tabindex="0"]')!;
    const late = el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="slot"]');
    await focusByKeyboard(late[late.length - 1]!);
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === slot()).to.equal(true);
    const previous = Number(slot().dataset['slot']);
    await focusByKeyboard(eventButton(el, 'standup'));
    await sendKeys({ press: 'Space' });
    await waitUntil(() => eventButton(el, 'standup').dataset['preview'] === 'true');
    if (change === 'a shorter day') el.dayEndHour = 12;
    else el.viewDate = '2026-03-18';
    el.events = [];
    const settled = await el.updateComplete;
    expect(el.shadowRoot!.activeElement === slot()).to.equal(true);
    expect(Number(slot().dataset['slot'])).to.be.lessThan(previous);
    expect(settled, 'focus repair requested another update').to.equal(true);
  });

  for (const [key, dayIndex, start] of [
    ['ArrowRight', '2', '2026-03-11T09:00:00.000Z'],
    ['ArrowLeft', '0', '2026-03-09T09:00:00.000Z'],
  ] as const) {
    it(`keeps a picked-up event focused and held when ${key} moves it out of a day with other events`, async () => {
      const el = await mount();
      await focusByKeyboard(eventButton(el, 'standup'));
      await sendKeys({ press: 'Space' });
      await waitUntil(() => eventButton(el, 'standup').dataset['preview'] === 'true');
      await sendKeys({ press: key });
      await waitUntil(() => eventButton(el, 'standup').dataset['dayIndex'] === dayIndex);
      // Let the after-update focus work and any focus-loss check settle before reading the state.
      await new Promise(resolve => setTimeout(resolve, 50));
      await el.updateComplete;
      expect([activeKey(el), eventButton(el, 'standup').dataset['preview']]).to.deep.equal(['id:standup', 'true']);

      const moved = oneEvent(el, 'lr-event-move-request');
      await sendKeys({ press: 'Enter' });
      const { detail } = (await moved) as CustomEvent<SchedulerChangeDetail>;
      expect([detail.event.title, detail.start.toISOString()]).to.deep.equal(['Standup', start]);
      await el.updateComplete;
      expect(activeKey(el)).to.equal('id:standup');
    });
  }
});
