import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraScheduler, SchedulerChangeDetail, SchedulerCreateDetail, SchedulerEvent } from './scheduler.class.js';
import '../../lr-scheduler.js';

// 2026-03-09 is a Monday; every fixture pins the week start and, unless the case is about the
// zone itself, the time zone.
const EVENTS: SchedulerEvent[] = [
  { id: 'standup', date: '2026-03-10T09:00', end: '2026-03-10T09:30', title: 'Standup' },
  { id: 'review', date: '2026-03-10T09:00', end: '2026-03-10T10:30', title: 'Design review' },
  { id: 'offsite', date: '2026-03-11', end: '2026-03-13', title: 'Offsite' },
  { id: 'thu', date: '2026-03-12T14:00', end: '2026-03-12T15:00', title: 'Planning' },
];

const dayNumber = (iso: string) => String(Date.parse(iso) / 86_400_000);

async function mount(events: readonly SchedulerEvent[] = EVENTS, attrs: { editable?: boolean; zone?: string } = {}) {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem">
    <lr-scheduler time-zone=${attrs.zone ?? 'UTC'} view-date="2026-03-11" first-day-of-week="mon"
      ?editable=${attrs.editable ?? false} .events=${events}></lr-scheduler></div>`);
  const el = wrapper.querySelector('lr-scheduler')!;
  await el.updateComplete;
  return el;
}

const root = (el: LyraScheduler) => el.shadowRoot!;
const eventButton = (el: LyraScheduler, key: string) =>
  root(el).querySelector<HTMLElement>(`[data-event-key="${key}"]`)!;
const activeKey = (el: LyraScheduler) => (root(el).activeElement as HTMLElement | null)?.dataset['eventKey'];

describe('<lr-scheduler> keyboard and pointer edges', () => {
  it('walks events backwards, jumps to the first event and pages the period from an event', async () => {
    const el = await mount();
    await focusByKeyboard(eventButton(el, 'id:standup'));
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => activeKey(el) === 'id:review');
    // The first event has nothing before it: focus stays put.
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    expect(activeKey(el)).to.equal('id:review');
    await sendKeys({ press: 'End' });
    await waitUntil(() => activeKey(el) === 'id:thu');
    await sendKeys({ press: 'Home' });
    await waitUntil(() => activeKey(el) === 'id:review');

    const next = oneEvent(el, 'lr-range-change');
    await sendKeys({ press: 'PageDown' });
    expect(((await next) as CustomEvent<{ viewDate: string }>).detail.viewDate).to.equal('2026-03-18');
    expect(el.viewDate).to.equal('2026-03-18');
    el.viewDate = '2026-03-11';
    await el.updateComplete;
    await focusByKeyboard(eventButton(el, 'id:review'));
    const previous = oneEvent(el, 'lr-range-change');
    await sendKeys({ press: 'PageUp' });
    expect(((await previous) as CustomEvent<{ viewDate: string }>).detail.viewDate).to.equal('2026-03-04');
  });

  it('lets Space select an event while read-only instead of picking it up', async () => {
    const el = await mount();
    await focusByKeyboard(eventButton(el, 'id:thu'));
    const selected = oneEvent(el, 'lr-event-select');
    await sendKeys({ press: 'Space' });
    expect(((await selected) as CustomEvent<{ event: SchedulerEvent }>).detail.event).to.equal(EVENTS[3]);
    expect(eventButton(el, 'id:thu').dataset['preview']).to.equal('false');
  });

  it('moves a picked-up event earlier and to the previous day, stopping at the first column', async () => {
    const el = await mount(EVENTS, { editable: true });
    await focusByKeyboard(eventButton(el, 'id:thu'));
    await sendKeys({ press: 'Space' });
    await waitUntil(() => eventButton(el, 'id:thu').dataset['preview'] === 'true');
    await sendKeys({ press: 'ArrowUp' });
    for (let step = 0; step < 4; step += 1) await sendKeys({ press: 'ArrowLeft' });
    await waitUntil(() => eventButton(el, 'id:thu').dataset['dayIndex'] === '0');
    // Clicking the picked-up event does not also select it.
    let selections = 0;
    el.addEventListener('lr-event-select', () => { selections += 1; });
    eventButton(el, 'id:thu').click();
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    const { detail } = (await moved) as CustomEvent<SchedulerChangeDetail>;
    expect([detail.start.toISOString(), detail.end.toISOString()]).to.deep.equal([
      '2026-03-09T13:30:00.000Z', '2026-03-09T14:30:00.000Z',
    ]);
    expect(selections).to.equal(0);
  });

  it('drops a pick-up that returns to its origin without a request', async () => {
    const el = await mount(EVENTS, { editable: true });
    let requests = 0;
    for (const name of ['lr-event-move-request', 'lr-event-resize-request']) el.addEventListener(name, () => { requests += 1; });
    await focusByKeyboard(eventButton(el, 'id:thu'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'ArrowUp' });
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => eventButton(el, 'id:thu').dataset['preview'] === 'false');
    expect(requests).to.equal(0);
    expect(eventButton(el, 'id:thu').dataset['pending']).to.equal('false');
  });

  it('keeps a picked-up all-day event on its row: vertical keys do nothing, horizontal keys move days', async () => {
    const el = await mount(EVENTS, { editable: true });
    const bar = () => eventButton(el, 'id:offsite');
    await focusByKeyboard(bar());
    await sendKeys({ press: 'Space' });
    await waitUntil(() => bar().dataset['preview'] === 'true');
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    expect(bar().dataset['dayIndex']).to.equal('2');
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => bar().dataset['dayIndex'] === '3');
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    const { detail } = (await moved) as CustomEvent<SchedulerChangeDetail & { startDay?: string; endDay?: string }>;
    expect([detail.startDay, detail.endDay]).to.deep.equal(['2026-03-12', '2026-03-14']);
  });

  it('cancels a pointer drag with Escape', async () => {
    const el = await mount(EVENTS, { editable: true });
    let requests = 0;
    el.addEventListener('lr-event-move-request', () => { requests += 1; });
    const thu = eventButton(el, 'id:thu');
    await focusByKeyboard(thu);
    const columns = root(el).querySelectorAll<HTMLElement>('[part="day-column"]');
    const at = (index: number, minute: number) => {
      const rect = columns[index]!.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + (minute / 1440) * rect.height };
    };
    const pointer = (target: Element, type: string, point: { x: number; y: number }) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 9, button: 0, clientX: point.x, clientY: point.y, isPrimary: true }));
    pointer(thu, 'pointerdown', at(3, 14 * 60 + 10));
    pointer(thu, 'pointermove', at(4, 16 * 60 + 10));
    await waitUntil(() => eventButton(el, 'id:thu').dataset['preview'] === 'true');
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => eventButton(el, 'id:thu').dataset['preview'] === 'false');
    pointer(eventButton(el, 'id:thu'), 'pointerup', at(4, 16 * 60 + 10));
    await el.updateComplete;
    expect(requests).to.equal(0);
    expect(eventButton(el, 'id:thu').dataset['dayIndex']).to.equal('3');
  });

  it('ignores clicks and presses on a requested new event until the host answers', async () => {
    const el = await mount(EVENTS, { editable: true });
    const cell = root(el).querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')!;
    await focusByKeyboard(cell);
    const created = oneEvent(el, 'lr-event-create-request');
    await sendKeys({ press: 'Enter' });
    await created;
    await el.updateComplete;
    const pending = root(el).querySelector<HTMLElement>('[part~="event-pending"]')!;
    expect(pending.dataset['eventKey']!.startsWith('new:')).to.equal(true);
    let selections = 0;
    el.addEventListener('lr-event-select', () => { selections += 1; });
    pending.click();
    const rect = pending.getBoundingClientRect();
    pending.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, cancelable: true, pointerId: 4, button: 0, clientX: rect.left + 2, clientY: rect.top + 2, isPrimary: true }));
    await el.updateComplete;
    expect(selections).to.equal(0);
    expect(root(el).querySelectorAll('[part~="event-preview"]')).to.have.length(0);
  });

  it('follows a picked-up event to the replacement record that keeps its numeric id', async () => {
    // Records decoded from JSON often carry numeric ids; the scheduler keys them like strings.
    const events: SchedulerEvent[] = [{ id: 42 as unknown as string, date: '2026-03-12T14:00', end: '2026-03-12T15:00', title: 'Numbered' }];
    const el = await mount(events, { editable: true });
    await focusByKeyboard(eventButton(el, 'id:42'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowDown' });
    const replacement: SchedulerEvent[] = [{ ...events[0]! }];
    el.events = replacement;
    await el.updateComplete;
    expect(eventButton(el, 'id:42').dataset['preview']).to.equal('true');
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Space' });
    const { detail } = (await moved) as CustomEvent<SchedulerChangeDetail>;
    expect(detail.event).to.equal(replacement[0]);
    expect(detail.start.toISOString()).to.equal('2026-03-12T14:30:00.000Z');
  });

  it('skips the slots a spring-forward change removes', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem">
      <lr-scheduler editable view="day" time-zone="America/New_York" view-date="2026-03-08"
        day-start-hour="2" day-end-hour="5"></lr-scheduler></div>`);
    const el = wrapper.querySelector('lr-scheduler')!;
    await el.updateComplete;
    const cells = [...root(el).querySelectorAll<HTMLElement>('[role="gridcell"]')];
    expect(cells.map(cell => cell.getAttribute('aria-disabled'))).to.deep.equal(['true', 'true', null, null, null, null]);
    let created = 0;
    el.addEventListener('lr-event-create-request', () => { created += 1; });
    await focusByKeyboard(cells[0]!);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(created).to.equal(0);
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => (root(el).activeElement as HTMLElement | null)?.dataset['slot'] === '2');
    const request = oneEvent(el, 'lr-event-create-request');
    await sendKeys({ press: 'Enter' });
    const { detail } = (await request) as CustomEvent<SchedulerCreateDetail>;
    expect(detail.start.toISOString()).to.equal('2026-03-08T07:00:00.000Z');
  });
});

describe('<lr-scheduler> data and configuration edges', () => {
  it('uses the runtime zone for a blank or unknown time zone', async () => {
    for (const zone of ['', 'Not/AZone']) {
      const el = await mount(EVENTS, { zone });
      const time = eventButton(el, 'id:standup').querySelector('[part="event-time"]')!.textContent!;
      const expected = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' })
        .formatRange(new Date(2026, 2, 10, 9), new Date(2026, 2, 10, 9, 30)).replace(/\p{Zs}/gu, ' ');
      expect(time).to.equal(expected);
    }
  });

  it('extends an all-day event with an instant end into the day it reaches', async () => {
    const el = await mount([
      { id: 'reaches', date: '2026-03-10T00:00:00Z', end: '2026-03-12T12:00:00Z', allDay: true, title: 'Reaches Thursday' },
      { id: 'midnight', date: '2026-03-10T08:00:00Z', end: '2026-03-12T00:00:00Z', allDay: true, title: 'Ends at midnight' },
    ]);
    const span = (key: string) => eventButton(el, key).style.getPropertyValue('--_lr-scheduler-span');
    expect([span('id:reaches'), span('id:midnight')]).to.deep.equal(['3', '2']);
  });

  it('shows the whole day when the visible hours are inverted', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem">
      <lr-scheduler time-zone="UTC" view="day" view-date="2026-03-11" day-start-hour="18" day-end-hour="6"></lr-scheduler></div>`);
    const el = wrapper.querySelector('lr-scheduler')!;
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part="time-label"]')).to.have.length(24);
  });

  it('falls back to the current period for an unparseable view date', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem">
      <lr-scheduler time-zone="UTC" view-date="not-a-date" first-day-of-week="mon"></lr-scheduler>
      <lr-scheduler time-zone="UTC" view-date=${today} first-day-of-week="mon"></lr-scheduler></div>`);
    const [invalid, current] = [...wrapper.querySelectorAll('lr-scheduler')];
    await invalid!.updateComplete;
    await current!.updateComplete;
    const title = (el: Element) => el.shadowRoot!.querySelector('[part="title"]')!.textContent;
    expect(title(invalid!)).to.equal(title(current!));
  });

  it('shows the first working day when the view date falls on a weekend', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem">
      <lr-scheduler time-zone="UTC" lang="en-US" view="work-week" view-date="2026-03-14" first-day-of-week="mon"></lr-scheduler></div>`);
    const el = wrapper.querySelector('lr-scheduler')!;
    await el.updateComplete;
    const headers = [...root(el).querySelectorAll<HTMLElement>('[part~="day-header"]')];
    expect(headers).to.have.length(5);
    expect(headers.filter(header => header.dataset['active'] === 'true').map(header => header.dataset['day'])).to.deep.equal([dayNumber('2026-03-09')]);
  });

  it('paints an explicit text color over a colored event', async () => {
    const el = await mount([{ id: 'ink', date: '2026-03-10T09:00', end: '2026-03-10T10:00', title: 'Ink', color: '#202020', textColor: 'rgb(255, 204, 0)' }]);
    expect(getComputedStyle(eventButton(el, 'id:ink')).color).to.equal('rgb(255, 204, 0)');
  });

  it('renders an empty week when events is not an array', async () => {
    const el = await mount([]);
    el.events = null as unknown as SchedulerEvent[];
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-event-key]')).to.have.length(0);
    expect(root(el).querySelectorAll('[part="day-header"], [part~="day-header"]').length).to.equal(7);
  });

  it('caps rendered events in a busy week and says how many are shown', async () => {
    const events: SchedulerEvent[] = Array.from({ length: 520 }, (_, index) => ({
      id: `busy-${index}`,
      date: `2026-03-1${index % 5}T${String(8 + (index % 8)).padStart(2, '0')}:00`,
      end: `2026-03-1${index % 5}T${String(8 + (index % 8)).padStart(2, '0')}:30`,
      title: `Busy ${index}`,
    }));
    const el = await mount(events);
    const notice = root(el).querySelector('[part="limit"]');
    expect(notice?.textContent).to.equal('Showing 500 of 520 events. Provide a smaller date range to include other events.');
    expect(root(el).querySelectorAll('[data-event-key]')).to.have.length(500);
  });

  for (const early of [499, 500]) {
    it(`shows an event in the visible hours after ${early} events before them`, async () => {
      const events: SchedulerEvent[] = Array.from({ length: early }, (_, index) => ({
        id: `early-${index}`, date: '2026-03-11T01:00', end: '2026-03-11T02:00', title: `Early ${index}`,
      }));
      events.push({ id: 'shown', date: '2026-03-11T10:00', end: '2026-03-11T11:00', title: 'Shown' });
      const el = await mount(events);
      el.view = 'day';
      el.dayStartHour = 9;
      el.dayEndHour = 17;
      await el.updateComplete;
      expect([...root(el).querySelectorAll<HTMLElement>('[data-event-key]')].map((node) => node.dataset['eventKey'])).to.deep.equal(['id:shown']);
      expect(root(el).querySelector('[part="limit"]') === null).to.equal(true);
    });
  }
});
