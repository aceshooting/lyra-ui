import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { readScrollbarColor, readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraScheduler, LyraSchedulerEventMap, SchedulerChangeDetail, SchedulerCreateDetail, SchedulerEvent } from './scheduler.class.js';
import '../../lr-scheduler.js';
// The German catalog's data slice, for the effective-locale formatting case.
import '../../../translations/de/data.js';

// 2026-03-09 is a Monday. Every fixture pins the zone and the week start.
const EVENTS: SchedulerEvent[] = [
  { id: 'standup', date: '2026-03-10T09:00', end: '2026-03-10T09:30', title: 'Standup' },
  { id: 'review', date: '2026-03-10T09:00', end: '2026-03-10T10:30', title: 'Design review', color: '#7a1f9c' },
  { id: 'lunch', date: '2026-03-10T09:15', end: '2026-03-10T09:45', title: 'Pairing' },
  { id: 'offsite', date: '2026-03-11', end: '2026-03-13', title: 'Offsite' },
  { id: 'thu', date: '2026-03-12T14:00', end: '2026-03-12T15:00', title: 'Planning' },
];

async function mount(events: readonly SchedulerEvent[] = EVENTS, attrs: { editable?: boolean; dir?: string; width?: string; view?: string } = {}) {
  const wrapper = await fixture<HTMLDivElement>(html`<div dir=${attrs.dir ?? 'ltr'} style=${`inline-size: ${attrs.width ?? '60rem'}`}>
    <lr-scheduler time-zone="UTC" view-date="2026-03-11" first-day-of-week="mon" view=${attrs.view ?? 'week'}
      ?editable=${attrs.editable ?? false} .events=${events}></lr-scheduler></div>`);
  const el = wrapper.querySelector('lr-scheduler')!;
  await el.updateComplete;
  return el;
}

const root = (el: LyraScheduler) => el.shadowRoot!;
const eventButton = (el: LyraScheduler, id: string, dayIndex?: number) =>
  root(el).querySelector<HTMLElement>(`[data-event-key="id:${id}"]${dayIndex === undefined ? '' : `[data-day-index="${dayIndex}"]`}`)!;
const cssVar = (node: HTMLElement, name: string) => Number(node.style.getPropertyValue(name));
const activeKey = (el: LyraScheduler) => (root(el).activeElement as HTMLElement | null)?.dataset['eventKey'];

describe('<lr-scheduler>', () => {
  it('renders a populated accessible week with overlap columns and an all-day row', async () => {
    const el = await mount();
    const headers = [...root(el).querySelectorAll<HTMLElement>('[part~="day-header"]')];
    expect(headers.map(header => header.querySelector('.sr-only')!.textContent)).to.deep.equal([
      'Monday, March 9', 'Tuesday, March 10', 'Wednesday, March 11', 'Thursday, March 12',
      'Friday, March 13', 'Saturday, March 14', 'Sunday, March 15',
    ]);
    expect(root(el).querySelectorAll('[part~="event"]')).to.have.length(4);
    const review = eventButton(el, 'review');
    const standup = eventButton(el, 'standup');
    const pairing = eventButton(el, 'lunch');
    expect(cssVar(review, '--_lr-scheduler-at')).to.equal(18);
    expect(cssVar(review, '--_lr-scheduler-length')).to.equal(3);
    expect([review, standup, pairing].map(node => cssVar(node, '--_lr-scheduler-columns'))).to.deep.equal([3, 3, 3]);
    expect(new Set([review, standup, pairing].map(node => cssVar(node, '--_lr-scheduler-column'))).size).to.equal(3);
    expect(review.textContent!.replace(/\s+/g, ' ').trim()).to.match(/^Design review 9:00\s?–\s?10:30\s?AM Tuesday, March 10$/);
    const offsite = eventButton(el, 'offsite');
    expect(offsite.getAttribute('part')).to.equal('all-day-event');
    expect(cssVar(offsite, '--_lr-scheduler-first')).to.equal(3);
    expect(cssVar(offsite, '--_lr-scheduler-span')).to.equal(2);
    expect(root(el).querySelector('[part="all-day-label"]')!.textContent).to.equal('All day');
    await expect(el).to.be.accessible();
  });

  it('shows the locale work week and a single day', async () => {
    const el = await mount(EVENTS, { view: 'work-week' });
    expect(root(el).querySelectorAll('[part~="day-header"]')).to.have.length(5);
    el.view = 'day';
    el.viewDate = '2026-03-10';
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part="day-column"]')).to.have.length(1);
    expect(root(el).querySelectorAll('[part~="event"]')).to.have.length(3);
    expect(root(el).querySelector('[part="title"]')!.textContent).to.equal('Tuesday, March 10, 2026');
  });

  it('omits malformed rows while keeping valid siblings', async () => {
    const el = await mount([
      { id: 'bad-date', date: 'soon', title: 'Bad' },
      { id: 'blank', date: '2026-03-10T08:00', title: '  ' },
      null,
      { id: 'good', date: Date.UTC(2026, 2, 10, 8), title: 'Good' },
    ] as unknown as SchedulerEvent[]);
    expect([...root(el).querySelectorAll<HTMLElement>('[data-event-key]')].map(node => node.dataset['eventKey'])).to.deep.equal(['id:good']);
  });

  it('positions instants by wall time in the time zone, across the spring-forward change', async () => {
    const el = await mount([
      { id: 'utc', date: '2026-03-10T14:00:00Z', title: 'Instant' },
    ]);
    expect(cssVar(eventButton(el, 'utc'), '--_lr-scheduler-at')).to.equal(28);
    el.timeZone = 'America/New_York';
    await el.updateComplete;
    expect(cssVar(eventButton(el, 'utc'), '--_lr-scheduler-at')).to.equal(20);

    el.view = 'day';
    el.viewDate = '2026-03-08';
    el.events = [
      { id: 'before', date: Date.UTC(2026, 2, 8, 6, 30), title: 'Before' },
      { id: 'after', date: Date.UTC(2026, 2, 8, 7), title: 'After' },
      { id: 'across', date: Date.UTC(2026, 2, 8, 6), end: Date.UTC(2026, 2, 8, 8), title: 'Across' },
    ];
    await el.updateComplete;
    expect(cssVar(eventButton(el, 'before'), '--_lr-scheduler-at')).to.equal(3);
    expect(cssVar(eventButton(el, 'after'), '--_lr-scheduler-at')).to.equal(6);
    const across = eventButton(el, 'across');
    expect(cssVar(across, '--_lr-scheduler-at')).to.equal(2);
    expect(cssVar(across, '--_lr-scheduler-length')).to.equal(6);

    // The skipped 02:00 and 02:30 slots are unavailable; the grid steps over them, and a request
    // always ends after it starts.
    el.editable = true;
    await el.updateComplete;
    const cell = (slot: number) => root(el).querySelector<HTMLElement>(`[part~="slot"][data-slot="${slot}"]`)!;
    expect([4, 5].map(slot => cell(slot).getAttribute('aria-disabled'))).to.deep.equal(['true', 'true']);
    expect(cell(3).getAttribute('aria-disabled')).to.equal(null);
    await focusByKeyboard(cell(3));
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => (root(el).activeElement as HTMLElement | null)?.dataset['slot'] === '6');
    const created = oneEvent(el, 'lr-event-create-request');
    await sendKeys({ press: 'Enter' });
    const { detail } = (await created) as CustomEvent<SchedulerCreateDetail>;
    expect(detail.start.toISOString()).to.equal('2026-03-08T07:00:00.000Z');
    expect(detail.end.toISOString()).to.equal('2026-03-08T07:30:00.000Z');
    expect(detail.end > detail.start).to.equal(true);
    expect(detail.allDay).to.equal(false);
  });

  it('selects an event by click and by keyboard with the caller’s record', async () => {
    const el = await mount();
    const clicked = oneEvent(el, 'lr-event-select');
    eventButton(el, 'thu').click();
    expect(((await clicked) as CustomEvent<{ event: SchedulerEvent }>).detail.event).to.equal(EVENTS[4]);
    await focusByKeyboard(eventButton(el, 'standup'));
    const keyed = oneEvent(el, 'lr-event-select');
    await sendKeys({ press: 'Enter' });
    expect(((await keyed) as CustomEvent<{ event: SchedulerEvent }>).detail.event.title).to.equal('Standup');
  });

  it('moves between events in time and across days, mirrored under RTL', async () => {
    const el = await mount();
    await focusByKeyboard(eventButton(el, 'review'));
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => activeKey(el) === 'id:standup');
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => activeKey(el) === 'id:offsite');
    await sendKeys({ press: 'End' });
    await waitUntil(() => activeKey(el) === 'id:thu');
    expect(root(el).querySelectorAll('[data-event-key][tabindex="0"]')).to.have.length(1);

    const rtl = await mount(EVENTS, { dir: 'rtl' });
    await focusByKeyboard(eventButton(rtl, 'standup'));
    await sendKeys({ press: 'ArrowLeft' });
    await waitUntil(() => activeKey(rtl) === 'id:offsite');
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => activeKey(rtl)?.startsWith('id:') && activeKey(rtl) !== 'id:offsite');
  });

  it('picks up, moves and drops an event by keyboard as a cancelable request', async () => {
    const el = await mount(EVENTS, { editable: true });
    await focusByKeyboard(eventButton(el, 'thu'));
    let selected = 0;
    el.addEventListener('lr-event-select', () => { selected += 1; });
    await sendKeys({ press: 'Space' });
    await waitUntil(() => eventButton(el, 'thu').dataset['preview'] === 'true');
    expect(sinkTexts().some(text => text.startsWith('Picked up Planning'))).to.equal(true);
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => eventButton(el, 'thu')?.dataset['dayIndex'] === '4');
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Space' });
    const { detail } = (await moved) as CustomEvent<SchedulerChangeDetail>;
    expect(detail.event).to.equal(EVENTS[4]);
    expect(detail.start.toISOString()).to.equal('2026-03-13T14:30:00.000Z');
    expect(detail.end.toISOString()).to.equal('2026-03-13T15:30:00.000Z');
    expect(detail.previousStart.toISOString()).to.equal('2026-03-12T14:00:00.000Z');
    expect(selected).to.equal(0);
    await el.updateComplete;
    expect(eventButton(el, 'thu').getAttribute('part')).to.contain('event-pending');
    expect(EVENTS[4]!.date).to.equal('2026-03-12T14:00');
    // The host's next assignment replaces the pending placement.
    el.events = [...EVENTS];
    await el.updateComplete;
    expect(eventButton(el, 'thu').dataset['pending']).to.equal('false');
    expect(eventButton(el, 'thu').dataset['dayIndex']).to.equal('3');
  });

  it('resizes by keyboard and restores the original when the host vetoes', async () => {
    const el = await mount(EVENTS, { editable: true });
    el.addEventListener('lr-event-resize-request', event => event.preventDefault());
    await focusByKeyboard(eventButton(el, 'thu'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'Shift+ArrowDown' });
    await waitUntil(() => cssVar(eventButton(el, 'thu'), '--_lr-scheduler-length') === 3);
    const resized = oneEvent(el, 'lr-event-resize-request');
    await sendKeys({ press: 'Enter' });
    const event = (await resized) as CustomEvent<SchedulerChangeDetail>;
    expect(event.defaultPrevented).to.equal(true);
    expect(event.detail.end.toISOString()).to.equal('2026-03-12T15:30:00.000Z');
    await el.updateComplete;
    const thu = eventButton(el, 'thu');
    expect(thu.dataset['pending']).to.equal('false');
    expect(cssVar(thu, '--_lr-scheduler-length')).to.equal(2);
    expect(sinkTexts()).to.include('Change cancelled');
  });

  it('cancels a keyboard pick-up with Escape without a request', async () => {
    const el = await mount(EVENTS, { editable: true });
    let requests = 0;
    el.addEventListener('lr-event-move-request', () => { requests += 1; });
    await focusByKeyboard(eventButton(el, 'thu'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => eventButton(el, 'thu').dataset['preview'] === 'false');
    expect(cssVar(eventButton(el, 'thu'), '--_lr-scheduler-at')).to.equal(28);
    expect(requests).to.equal(0);
  });

  describe('pointer gestures', () => {
    function pointer(target: Element, type: string, x: number, y: number, pointerId = 7) {
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId, button: 0, clientX: x, clientY: y, isPrimary: true }));
    }
    function point(el: LyraScheduler, dayIndex: number, minute: number) {
      const column = root(el).querySelectorAll<HTMLElement>('[part="day-column"]')[dayIndex]!.getBoundingClientRect();
      return { x: column.left + column.width / 2, y: column.top + (minute / 1440) * column.height };
    }

    it('creates a range by dragging over empty time', async () => {
      const el = await mount(EVENTS, { editable: true });
      expect(root(el).querySelectorAll('[role="gridcell"]').length).to.equal(48 * 7);
      await expect(el).to.be.accessible();
      const slots = root(el).querySelector('[part="slots"]')!;
      const from = point(el, 0, 600 + 1);
      const to = point(el, 0, 660 + 20);
      const cell = root(el).querySelector('[part~="slot"][data-day][data-slot="20"]')!;
      pointer(cell, 'pointerdown', from.x, from.y);
      pointer(slots, 'pointermove', to.x, to.y);
      await el.updateComplete;
      expect(root(el).querySelectorAll('[part~="event-preview"]')).to.have.length(1);
      const created = oneEvent(el, 'lr-event-create-request');
      pointer(slots, 'pointerup', to.x, to.y);
      const { detail } = (await created) as CustomEvent<SchedulerCreateDetail>;
      expect(detail.start.toISOString()).to.equal('2026-03-09T10:00:00.000Z');
      expect(detail.end.toISOString()).to.equal('2026-03-09T11:30:00.000Z');
      await el.updateComplete;
      expect(root(el).querySelector('[part~="event-pending"]')!.textContent).to.contain('New event');
    });

    it('keeps every day column at the full grid height after an event moves between days', async () => {
      const el = await mount(EVENTS, { editable: true });
      const start = point(el, 3, 14 * 60 + 10);
      const target = point(el, 4, 16 * 60 + 10);
      pointer(eventButton(el, 'thu'), 'pointerdown', start.x, start.y);
      pointer(eventButton(el, 'thu'), 'pointermove', target.x, target.y);
      await el.updateComplete;
      const moved = oneEvent(el, 'lr-event-move-request');
      pointer(eventButton(el, 'thu'), 'pointerup', target.x, target.y);
      await moved;
      el.events = [...EVENTS];
      await el.updateComplete;
      const grid = root(el).querySelector<HTMLElement>('[part="columns"]')!.getBoundingClientRect().height;
      const heights = [...root(el).querySelectorAll<HTMLElement>('[part="day-column"]')].map(column => column.getBoundingClientRect().height);
      expect(grid).to.be.above(0);
      expect(heights).to.deep.equal(heights.map(() => grid));
    });

    it('moves and resizes an event by dragging, and a cancelled pointer leaves no change', async () => {
      const el = await mount(EVENTS, { editable: true });
      const thu = eventButton(el, 'thu');
      const start = point(el, 3, 14 * 60 + 10);
      const target = point(el, 4, 16 * 60 + 10);
      pointer(thu, 'pointerdown', start.x, start.y);
      pointer(thu, 'pointermove', target.x, target.y);
      await el.updateComplete;
      const moved = oneEvent(el, 'lr-event-move-request');
      pointer(eventButton(el, 'thu'), 'pointerup', target.x, target.y);
      const move = ((await moved) as CustomEvent<SchedulerChangeDetail>).detail;
      expect(move.start.toISOString()).to.equal('2026-03-13T16:00:00.000Z');
      expect(move.end.toISOString()).to.equal('2026-03-13T17:00:00.000Z');

      el.events = [...EVENTS];
      await el.updateComplete;
      const handle = eventButton(el, 'thu').querySelector('[part="event-resize-handle"]')!;
      const end = point(el, 3, 16 * 60 - 5);
      pointer(handle, 'pointerdown', end.x, end.y);
      pointer(handle, 'pointermove', end.x, end.y + 8);
      await el.updateComplete;
      const resized = oneEvent(el, 'lr-event-resize-request');
      pointer(handle, 'pointerup', end.x, end.y + 8);
      expect(((await resized) as CustomEvent<SchedulerChangeDetail>).detail.end.toISOString()).to.equal('2026-03-12T16:00:00.000Z');

      el.events = [...EVENTS];
      await el.updateComplete;
      let requests = 0;
      el.addEventListener('lr-event-move-request', () => { requests += 1; });
      pointer(eventButton(el, 'thu'), 'pointerdown', start.x, start.y);
      pointer(eventButton(el, 'thu'), 'pointermove', target.x, target.y);
      await el.updateComplete;
      expect(eventButton(el, 'thu').dataset['preview']).to.equal('true');
      pointer(eventButton(el, 'thu'), 'pointercancel', target.x, target.y);
      await el.updateComplete;
      pointer(eventButton(el, 'thu'), 'pointerup', target.x, target.y);
      await el.updateComplete;
      expect(requests).to.equal(0);
      expect(eventButton(el, 'thu').dataset['preview']).to.equal('false');
      expect(eventButton(el, 'thu').dataset['dayIndex']).to.equal('3');
    });

    it('ignores gestures while read-only and renders no editing affordances', async () => {
      const el = await mount();
      expect(root(el).querySelectorAll('[part="slots"]')).to.have.length(0);
      expect(root(el).querySelectorAll('[part="event-resize-handle"]')).to.have.length(0);
      let requests = 0;
      for (const name of ['lr-event-create-request', 'lr-event-move-request', 'lr-event-resize-request']) el.addEventListener(name, () => { requests += 1; });
      const thu = eventButton(el, 'thu');
      const start = point(el, 3, 14 * 60 + 10);
      pointer(thu, 'pointerdown', start.x, start.y);
      pointer(thu, 'pointermove', start.x + 200, start.y + 100);
      pointer(thu, 'pointerup', start.x + 200, start.y + 100);
      await el.updateComplete;
      expect(requests).to.equal(0);
    });
  });

  it('navigates by period and reports the new range', async () => {
    const el = await mount();
    const changed = oneEvent(el, 'lr-range-change');
    root(el).querySelector<HTMLButtonElement>('[part~="next-button"]')!.click();
    const { detail } = (await changed) as LyraSchedulerEventMap['lr-range-change'];
    expect(detail).to.deep.equal({
      viewDate: '2026-03-18',
      start: new Date('2026-03-16T00:00:00Z'),
      end: new Date('2026-03-23T00:00:00Z'),
      startDay: '2026-03-16',
      endDay: '2026-03-23',
    });
    expect(el.viewDate).to.equal('2026-03-18');
    expect(root(el).querySelector('[part~="previous-button"]')!.getAttribute('aria-label')).to.equal('Previous week');
  });

  // Midnight is 05:00Z before the change on 2026-03-08 and 04:00Z after it; Beirut skips midnight itself.
  for (const [zone, view, from, start, end, startDay, endDay] of [
    ['America/New_York', 'day', '2026-03-07', '2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z', '2026-03-08', '2026-03-09'],
    ['America/New_York', 'week', '2026-02-25', '2026-03-02T05:00:00.000Z', '2026-03-09T04:00:00.000Z', '2026-03-02', '2026-03-09'],
    ['America/New_York', 'day', '2026-10-31', '2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z', '2026-11-01', '2026-11-02'],
    ['Asia/Beirut', 'day', '2026-03-28', '2026-03-28T22:00:00.000Z', '2026-03-29T21:00:00.000Z', '2026-03-29', '2026-03-30'],
  ] as const) {
    it(`reports the ${view} range from ${startDay} in ${zone} across a clock change`, async () => {
      const el = await mount([], { view });
      el.timeZone = zone;
      el.viewDate = from;
      await el.updateComplete;
      const changed = oneEvent(el, 'lr-range-change');
      root(el).querySelector<HTMLButtonElement>('[part~="next-button"]')!.click();
      const { detail } = (await changed) as LyraSchedulerEventMap['lr-range-change'];
      expect([detail.start.toISOString(), detail.end.toISOString(), detail.startDay, detail.endDay]).to.deep.equal([start, end, startDay, endDay]);
    });
  }

  it('collapses to one day at 320px with the day headers as a toggle strip', async () => {
    const el = await mount(EVENTS, { width: '320px' });
    const shownColumns = () => [...root(el).querySelectorAll<HTMLElement>('[part="day-column"]')].filter(column => getComputedStyle(column).display !== 'none');
    expect(shownColumns()).to.have.length(1);
    expect(shownColumns()[0]!.dataset['day']).to.equal(String(Date.UTC(2026, 2, 11) / 86_400_000));
    const headers = [...root(el).querySelectorAll<HTMLElement>('[part~="day-header"]')];
    expect(headers.every(header => header.getBoundingClientRect().width > 0)).to.equal(true);
    // The toggle semantics follow the measured allocation (a resize observation after mount).
    await waitUntil(() => headers[0]!.hasAttribute('aria-pressed'));
    expect(headers.map(header => header.getAttribute('aria-pressed'))).to.deep.equal(['false', 'false', 'true', 'false', 'false', 'false', 'false']);
    const selected = oneEvent(el, 'lr-date-select');
    headers[1]!.click();
    expect(((await selected) as CustomEvent<{ date: string }>).detail.date).to.equal('2026-03-10');
    await el.updateComplete;
    expect(shownColumns()[0]!.dataset['day']).to.equal(String(Date.UTC(2026, 2, 10) / 86_400_000));
    expect(el.scrollWidth <= el.clientWidth + 1).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('stops interactive transitions under reduced motion', async () => {
    const el = await mount();
    const review = eventButton(el, 'review');
    try {
      await setReducedMotion('no-preference');
      const moving = getComputedStyle(review).transitionDuration.split(',').some(value => parseFloat(value) >= 0.01);
      await setReducedMotion('reduce');
      await waitUntil(() => getComputedStyle(review).transitionDuration.split(',').every(value => parseFloat(value) < 0.01));
      expect(moving).to.equal(true);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('renders built-in English with no locale and honours a strings override', async () => {
    const el = await mount();
    expect(root(el).querySelector('[part~="today-button"]')!.textContent!.trim()).to.equal('Today');
    expect(root(el).querySelector('section')!.getAttribute('aria-label')).to.equal('Scheduler');
    el.strings = { schedulerAllDay: 'Toute la journée', schedulerToday: 'Aujourd’hui', schedulerNextWeek: 'Semaine suivante' };
    await el.updateComplete;
    expect(root(el).querySelector('[part="all-day-label"]')!.textContent).to.equal('Toute la journée');
    expect(root(el).querySelector('[part~="today-button"]')!.textContent!.trim()).to.equal('Aujourd’hui');
    expect(root(el).querySelector('[part~="next-button"]')!.getAttribute('aria-label')).to.equal('Semaine suivante');
  });

  it('formats dates through the effective locale', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div lang="de"><lr-scheduler time-zone="UTC" view="day" view-date="2026-03-10"></lr-scheduler></div>`);
    const el = wrapper.querySelector('lr-scheduler')!;
    await el.updateComplete;
    expect(root(el).querySelector('[part="title"]')!.textContent).to.equal('Dienstag, 10. März 2026');
  });

  it('draws the current-time line only in today’s column unless hidden', async () => {
    const el = await fixture<LyraScheduler>(html`<lr-scheduler view="day"></lr-scheduler>`);
    expect(root(el).querySelectorAll('[part="now-indicator"]')).to.have.length(1);
    el.withoutNowIndicator = true;
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part="now-indicator"]')).to.have.length(0);
  });

  it('keeps focus in the events tab stop when new data removes the focused event', async () => {
    const el = await mount();
    await focusByKeyboard(eventButton(el, 'thu'));
    el.events = EVENTS.filter(event => event.id !== 'thu');
    await el.updateComplete;
    await waitUntil(() => activeKey(el) !== undefined);
    expect(activeKey(el)).to.equal(root(el).querySelector<HTMLElement>('[data-event-key][tabindex="0"]')!.dataset['eventKey']);
  });

  it('caps the all-day row at three lanes with a per-day notice', async () => {
    const many = Array.from({ length: 5 }, (_, index) => ({ id: `a${index}`, date: '2026-03-10', title: `All ${index}` }));
    const el = await mount(many);
    expect(root(el).querySelectorAll('[part~="all-day-event"]')).to.have.length(3);
    expect(root(el).querySelector('[part="all-day-limit"]')!.textContent).to.equal('+2 more');
  });
});

it('uses themed scrollbars but keeps the header, all-day row and body gutters aligned', async () => {
  const el = await mount();
  const selector = '[part="day-headers"], [part="all-day-row"], [part="body"]';
  const rows = root(el).querySelectorAll<HTMLElement>(selector);
  expect(Array.from(rows, row => row.getAttribute('part'))).to.deep.equal(['day-headers', 'all-day-row', 'body']);
  for (const row of rows) {
    expect(readScrollbarWidth(row, selector)).to.equal('auto');
    expect(getComputedStyle(row).scrollbarGutter).to.equal('stable');
    expect(readScrollbarColor(row) ?? 'auto').to.equal('auto');
  }

  const colors = 'rgb(255, 0, 0) rgb(0, 0, 255)';
  el.style.setProperty('--lr-theme-scrollbar-width', 'thin');
  el.style.setProperty('--lr-theme-scrollbar-gutter', 'auto');
  el.style.setProperty('--lr-theme-scrollbar-color', colors);
  for (const row of rows) {
    const part = row.getAttribute('part')!;
    expect(readScrollbarWidth(row, selector), part).to.equal('thin');
    expect(getComputedStyle(row).scrollbarGutter, part).to.equal('stable');
    const color = readScrollbarColor(row);
    if (color === null) expect(CSS.supports('scrollbar-color', 'red blue')).to.equal(false);
    else expect(color, part).to.equal(colors);
  }
});

it('keeps the keyboard focus ring on a nav button hovered under forced colors', async () => {
  const el = await mount();
  const nav = root(el).querySelector<HTMLElement>("button[part~='nav']")!;
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    await focusByKeyboard(nav);
    const ring = [getComputedStyle(nav).outlineStyle, getComputedStyle(nav).outlineWidth];
    await hoverUntilMatched(nav, 'the pointer reaches the nav button');
    expect([getComputedStyle(nav).outlineStyle, getComputedStyle(nav).outlineWidth]).to.deep.equal(ring);
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('restores first-day-of-week to "auto" when removed', async () => {
  const el = await mount();
  expect(el.firstDayOfWeek).to.equal('mon');
  el.removeAttribute('first-day-of-week');
  await el.updateComplete;
  expect(el.firstDayOfWeek).to.equal('auto');
});

it('preserves Highlight background on hovered and pressed selected slots under forced colors', async () => {
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const el = await mount(EVENTS, { editable: true });
    el.dataset['lrMotion'] = 'reduce';
    const slot = root(el).querySelector<HTMLElement>('[part~="slot"][tabindex="0"]')!;
    await focusByKeyboard(slot);
    await sendKeys({ press: 'Shift+ArrowDown' });
    await el.updateComplete;
    const selected = root(el).querySelector<HTMLElement>('[part~="slot-selected"]')!;
    const probe = document.createElement('div');
    probe.style.forcedColorAdjust = 'none';
    probe.style.backgroundColor = 'Highlight';
    document.body.append(probe);
    const highlightBg = getComputedStyle(probe).backgroundColor;
    probe.remove();
    expect(getComputedStyle(selected).backgroundColor).to.equal(highlightBg);
    await hoverUntilMatched(selected, 'pointer hovers selected slot');
    expect(getComputedStyle(selected).backgroundColor).to.equal(highlightBg);
    await sendMouse({ type: 'down' });
    await waitUntil(() => selected.matches(':active'), 'selected slot enters active state');
    expect(getComputedStyle(selected).backgroundColor).to.equal(highlightBg);
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
