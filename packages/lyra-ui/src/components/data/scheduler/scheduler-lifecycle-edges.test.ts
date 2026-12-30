import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraScheduler, SchedulerChangeDetail, SchedulerCreateDetail, SchedulerEvent } from './scheduler.class.js';
import { formatSchedulerItemTime, schedulerPointAt, type SchedulerItem } from './scheduler-model.js';
import '../../lr-scheduler.js';

// 2026-03-09 is a Monday; every fixture pins the zone and the week start.
const EVENTS: SchedulerEvent[] = [
  { id: 'tue', date: '2026-03-10T09:00', end: '2026-03-10T10:00', title: 'Review' },
  { id: 'thu', date: '2026-03-12T14:00', end: '2026-03-12T15:00', title: 'Planning' },
];
const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => String(Date.parse(iso) / DAY_MS);
const root = (el: LyraScheduler) => el.shadowRoot!;
const eventButton = (el: LyraScheduler, key: string) => root(el).querySelector<HTMLElement>(`[data-event-key="${key}"]`)!;
const active = (el: LyraScheduler) => (root(el).activeElement as HTMLElement | null)?.dataset;
const tabStop = (el: LyraScheduler) => {
  const cell = root(el).querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')!;
  return { day: cell.dataset['day'], slot: cell.dataset['slot'] };
};
const grabbed = (el: LyraScheduler, key: string) => eventButton(el, key).dataset['preview'] === 'true';

async function mount(overrides: Partial<LyraScheduler> = {}): Promise<LyraScheduler> {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem">
    <lr-scheduler time-zone="UTC" view-date="2026-03-11" first-day-of-week="mon" .events=${EVENTS}></lr-scheduler></div>`);
  const el = wrapper.querySelector('lr-scheduler')!;
  Object.assign(el, overrides);
  await el.updateComplete;
  return el;
}

async function pickUp(el: LyraScheduler, key: string): Promise<void> {
  await focusByKeyboard(eventButton(el, key));
  await sendKeys({ press: 'Space' });
  await waitUntil(() => grabbed(el, key));
}

const requests = (el: LyraScheduler) => {
  const seen: string[] = [];
  for (const name of ['lr-event-create-request', 'lr-event-move-request', 'lr-event-resize-request']) el.addEventListener(name, () => seen.push(name));
  return seen;
};

/** A keydown the browser would send for a held key, or one already owned by composition. */
const keydown = (target: Element, key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

const pointer = (target: Element, type: string, x: number, y: number, pointerId = 7) =>
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId, button: 0, clientX: x, clientY: y, isPrimary: true }));

const columnPoint = (el: LyraScheduler, index: number, hour: number): [number, number] => {
  const rect = root(el).querySelectorAll('[part="day-column"]')[index]!.getBoundingClientRect();
  return [rect.left + rect.width / 2, rect.top + (hour / 24) * rect.height];
};

describe('<lr-scheduler> theme and lifecycle', () => {
  const ink = (el: LyraScheduler) => getComputedStyle(eventButton(el, 'id:themed')).color;

  it('re-derives readable event text after refreshTheme() and after moving to another theme', async () => {
    const el = await mount({ events: [{ id: 'themed', date: '2026-03-10T09:00', end: '2026-03-10T10:00', title: 'Themed', color: 'var(--team)' }] });
    const home = el.parentElement!;
    home.style.setProperty('--team', 'rgb(0, 0, 60)');
    el.refreshTheme();
    await el.updateComplete;
    const onDark = ink(el);
    home.style.setProperty('--team', 'rgb(255, 255, 200)');
    el.refreshTheme();
    await el.updateComplete;
    await waitUntil(() => ink(el) !== onDark, 'light fills get dark text');

    const darkTeam = await fixture<HTMLDivElement>(html`<div style="--team: rgb(0, 0, 60)"></div>`);
    darkTeam.append(el);
    await el.updateComplete;
    await waitUntil(() => ink(el) === onDark, 'the new theme’s dark fill gets light text');
  });

  it('moves the current-time line when the minute turns', async () => {
    const realNow = Date.now;
    const started = performance.now();
    const base = Date.parse('2026-03-11T12:00:59.700Z');
    Date.now = () => base + (performance.now() - started);
    try {
      const el = await mount();
      const at = () => root(el).querySelector<HTMLElement>('[part="now-indicator"]')!.style.getPropertyValue('--_lr-scheduler-at');
      const before = Number(at());
      // Two whole minutes pass between this paint and the next tick.
      Date.now = () => base + 120_000;
      await waitUntil(() => Number(at()) > before, 'the line follows the clock', { timeout: 3000 });
      expect(Number(at())).to.be.closeTo((12 * 60 + 2.995) / 30, 0.01);
    } finally {
      Date.now = realNow;
    }
  });

  it('keeps the reader’s scroll position when a shown scheduler is resized', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem">
      <lr-scheduler style="block-size: 20rem" time-zone="UTC" view="day" view-date="2026-03-11"></lr-scheduler></div>`);
    const el = wrapper.querySelector('lr-scheduler')!;
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => body.scrollTop > 0, 'opens at the business hours');
    body.scrollTop = 0;
    wrapper.style.inlineSize = '20rem';
    const header = root(el).querySelector('[part="base"]')!;
    await waitUntil(() => header.getBoundingClientRect().width < 400);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(body.scrollTop).to.equal(0);
  });

  it('shows the start time alone when the platform cannot format a range', async () => {
    const prototype = Intl.DateTimeFormat.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'formatRange')!;
    // An engine that formats date ranges but rejects a range of times.
    Object.defineProperty(prototype, 'formatRange', {
      configurable: true,
      value(this: Intl.DateTimeFormat, start: Date, end: Date) {
        if (this.resolvedOptions().hour !== undefined) throw new RangeError('unsupported');
        return (descriptor.value as Intl.DateTimeFormat['formatRange']).call(this, start, end);
      },
    });
    try {
      const el = await mount({ view: 'day', viewDate: '2026-03-10', events: [EVENTS[0]!] });
      expect(eventButton(el, 'id:tue').querySelector('[part="event-time"]')!.textContent!.replace(/\s/gu, ' ')).to.equal('9:00 AM');
    } finally {
      Object.defineProperty(prototype, 'formatRange', descriptor);
    }
  });

  it('says how many events a too large collection kept', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-scheduler', 'events'));
    const event = EVENTS[0]!;
    const el = await mount({ events: Array.from({ length: 10_050 }, (_, index) => ({ ...event, id: `bulk-${index}`, date: '2026-05-01', end: undefined } as unknown as SchedulerEvent)) });
    const notice = root(el).querySelector('[part="limit"]')!.textContent!;
    expect(notice).to.match(/^Showing 10,000 of 10,050 events/);
    await waitUntil(() => sinkTexts().includes(notice));
  });
});

describe('<lr-scheduler> period navigation', () => {
  it('returns to today and stops at the last representable day', async () => {
    const el = await mount({ view: 'day' });
    const today = new Date().toISOString().slice(0, 10);
    const back = oneEvent(el, 'lr-range-change');
    root(el).querySelector<HTMLElement>('[part~="today-button"]')!.click();
    expect((await back as CustomEvent<{ viewDate: string }>).detail.viewDate).to.be.oneOf([today, new Date().toISOString().slice(0, 10)]);

    el.viewDate = '9999-12-31';
    await el.updateComplete;
    let changes = 0;
    el.addEventListener('lr-range-change', () => { changes += 1; });
    root(el).querySelector<HTMLElement>('[part~="next-button"]')!.click();
    await el.updateComplete;
    expect([el.viewDate, changes]).to.deep.equal(['9999-12-31', 0]);
  });

  it('leaves focus where a range-change listener put it', async () => {
    const el = await mount();
    const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
    await focusByKeyboard(eventButton(el, 'id:tue'));
    el.addEventListener('lr-range-change', () => outside.focus(), { once: true });
    await sendKeys({ press: 'PageDown' });
    await el.updateComplete;
    expect(el.viewDate).to.equal('2026-03-18');
    expect(document.activeElement === outside).to.equal(true);
  });

  it('moves the slot tab stop to the same time on a chosen day', async () => {
    const el = await mount({ editable: true });
    await focusByKeyboard(root(el).querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')!);
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => tabStop(el).slot === '1');
    const picked = oneEvent(el, 'lr-date-select');
    root(el).querySelector<HTMLElement>(`[part~="day-header"][data-day="${dayNumber('2026-03-13')}"]`)!.click();
    expect((await picked as CustomEvent<{ date: string }>).detail.date).to.equal('2026-03-13');
    await el.updateComplete;
    expect(tabStop(el)).to.deep.equal({ day: dayNumber('2026-03-13'), slot: '1' });
  });
});

describe('<lr-scheduler> keyboard pick-up boundaries', () => {
  it('drops the pick-up without a request when the view changes or editing is turned off', async () => {
    for (const change of [{ viewDate: '2026-03-12' }, { editable: false }] as Partial<LyraScheduler>[]) {
      const el = await mount({ editable: true });
      const seen = requests(el);
      await pickUp(el, 'id:thu');
      await sendKeys({ press: 'ArrowDown' });
      Object.assign(el, change);
      await el.updateComplete;
      expect(grabbed(el, 'id:thu')).to.equal(false);
      expect(eventButton(el, 'id:thu').querySelector('[part="event-time"]')!.textContent!.replace(/\s/gu, ' ')).to.equal('2:00 – 3:00 PM');
      expect(seen).to.deep.equal([]);
    }
  });

  it('cancels and announces when focus leaves the picked-up event', async () => {
    const el = await mount({ editable: true });
    const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
    await pickUp(el, 'id:thu');
    outside.focus();
    await waitUntil(() => !grabbed(el, 'id:thu'));
    await waitUntil(() => sinkTexts().some(text => /cancel/i.test(text)));
  });

  it('puts focus back on the original day when Escape undoes a day move', async () => {
    const el = await mount({ editable: true });
    await pickUp(el, 'id:tue');
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => active(el)?.['dayIndex'] === '2');
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => active(el)?.['dayIndex'] === '1' && active(el)?.['eventKey'] === 'id:tue');
    expect(grabbed(el, 'id:tue')).to.equal(false);
  });

  it('ignores a held Space on pick-up, drop and slot creation', async () => {
    const el = await mount({ editable: true });
    const seen = requests(el);
    await focusByKeyboard(eventButton(el, 'id:thu'));
    expect(keydown(eventButton(el, 'id:thu'), ' ', { repeat: true }).defaultPrevented).to.equal(true);
    await el.updateComplete;
    expect(grabbed(el, 'id:thu')).to.equal(false);
    await pickUp(el, 'id:thu');
    await sendKeys({ press: 'ArrowDown' });
    keydown(eventButton(el, 'id:thu'), ' ', { repeat: true });
    await el.updateComplete;
    expect(grabbed(el, 'id:thu')).to.equal(true);
    await sendKeys({ press: 'Escape' });
    keydown(root(el).querySelector('[role="gridcell"][tabindex="0"]')!, 'Enter', { repeat: true });
    expect(seen).to.deep.equal([]);
  });

  it('shows the day that still draws an event whose start leaves the visible hours', async () => {
    const el = await mount({ editable: true, dayStartHour: 8, dayEndHour: 12, events: [{ id: 'night', date: '2026-03-10T11:30', end: '2026-03-11T08:30', title: 'Night' }] });
    await pickUp(el, 'id:night');
    expect(active(el)?.['dayIndex']).to.equal('1');
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => active(el)?.['dayIndex'] === '2');
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    expect((await moved as CustomEvent<SchedulerChangeDetail>).detail.start.toISOString()).to.equal('2026-03-10T12:00:00.000Z');
  });

  it('follows the moved start when the focused continuation leaves the week', async () => {
    const el = await mount({ editable: true, events: [{ id: 'weekend', date: '2026-03-14T22:00', end: '2026-03-15T02:00', title: 'Weekend' }] });
    const sunday = root(el).querySelector<HTMLElement>('[data-event-key="id:weekend"][data-day-index="6"]')!;
    await focusByKeyboard(sunday);
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => root(el).querySelectorAll('[data-event-key="id:weekend"]').length === 1);
    await waitUntil(() => active(el)?.['dayIndex'] === '6');
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    expect((await moved as CustomEvent<SchedulerChangeDetail>).detail.start.toISOString()).to.equal('2026-03-15T22:00:00.000Z');
  });

  it('moves an event that began before the visible week onto its first day', async () => {
    const el = await mount({ editable: true, events: [{ id: 'early', date: '2026-03-08T22:00', end: '2026-03-09T02:00', title: 'Early' }] });
    await pickUp(el, 'id:early');
    await sendKeys({ press: 'ArrowRight' });
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    expect((await moved as CustomEvent<SchedulerChangeDetail>).detail.start.toISOString()).to.equal('2026-03-09T22:00:00.000Z');
  });
});

describe('<lr-scheduler> slot grid boundaries', () => {
  it('stays put and requests nothing when every visible slot was skipped', async () => {
    const el = await mount({ editable: true, timeZone: 'America/New_York', view: 'day', viewDate: '2026-03-08', dayStartHour: 2, dayEndHour: 3 });
    const seen = requests(el);
    const cells = [...root(el).querySelectorAll<HTMLElement>('[role="gridcell"]')];
    expect(cells.map(cell => cell.getAttribute('aria-disabled'))).to.deep.equal(['true', 'true']);
    expect(tabStop(el).slot).to.equal('0');
    await focusByKeyboard(cells[0]!);
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(tabStop(el).slot).to.equal('0');
    expect(seen).to.deep.equal([]);
  });

  it('clamps an extended selection to a shortened day', async () => {
    const el = await mount({ editable: true, view: 'day', dayStartHour: 8, dayEndHour: 12 });
    await focusByKeyboard(root(el).querySelector<HTMLElement>('[role="gridcell"][data-slot="5"]')!);
    for (let step = 0; step < 2; step += 1) await sendKeys({ press: 'Shift+ArrowDown' });
    await waitUntil(() => root(el).querySelectorAll('[part~="slot-selected"]').length === 3);
    el.dayEndHour = 10;
    await el.updateComplete;
    expect([...root(el).querySelectorAll<HTMLElement>('[part~="slot-selected"]')].map(cell => cell.dataset['slot'])).to.deep.equal(['3']);
  });

  it('leaves composing keys alone and acts from the tab stop for keys sent to the grid itself', async () => {
    const el = await mount({ editable: true });
    const grid = root(el).querySelector('[role="grid"]')!;
    expect(keydown(grid, 'ArrowDown', { isComposing: true }).defaultPrevented).to.equal(false);
    await el.updateComplete;
    expect(tabStop(el).slot).to.equal('0');
    const created = oneEvent(el, 'lr-event-create-request');
    expect(keydown(grid, 'Enter').defaultPrevented).to.equal(true);
    expect((await created as CustomEvent<SchedulerCreateDetail>).detail.start.toISOString()).to.equal('2026-03-11T00:00:00.000Z');
  });
});

describe('<lr-scheduler> pointer gesture boundaries', () => {
  it('requests nothing for a press without travel, a drag back to the start or a second pointer', async () => {
    const el = await mount({ editable: true });
    const seen = requests(el);
    const thu = () => eventButton(el, 'id:thu');
    const [x, y] = columnPoint(el, 3, 14.25);
    pointer(thu(), 'pointerdown', x, y);
    pointer(thu(), 'pointermove', x + 2, y + 1);
    pointer(thu(), 'pointerup', x + 2, y + 1);
    await el.updateComplete;
    expect(grabbed(el, 'id:thu')).to.equal(false);

    pointer(thu(), 'pointerdown', x, y);
    pointer(root(el).querySelectorAll('[part="day-column"]')[0]!, 'pointerdown', ...columnPoint(el, 0, 3), 8);
    pointer(thu(), 'pointermove', ...columnPoint(el, 4, 16.25));
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="event-preview"]')).to.have.length(1);
    expect(eventButton(el, 'id:thu').dataset['dayIndex']).to.equal('4');
    pointer(thu(), 'pointermove', x, y);
    // A further move inside the same slot keeps the same placement.
    pointer(thu(), 'pointermove', x + 1, y);
    pointer(thu(), 'pointerup', x + 1, y);
    await el.updateComplete;
    expect(eventButton(el, 'id:thu').dataset['dayIndex']).to.equal('3');
    expect(grabbed(el, 'id:thu')).to.equal(false);
    expect(seen).to.deep.equal([]);
  });

  it('creates nothing from a press on the time gutter or after the scheduler was hidden', async () => {
    const el = await mount({ editable: true });
    const gutter = root(el).querySelector('[part="time-gutter"]')!;
    const rect = gutter.getBoundingClientRect();
    pointer(gutter, 'pointerdown', rect.left + 2, rect.top + 40);
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="event-preview"]')).to.have.length(0);
    el.style.display = 'none';
    pointer(root(el).querySelector('[part="day-column"]')!, 'pointerdown', 10, 10);
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="event-preview"]')).to.have.length(0);
  });

  it('drags the replacement record when the data changes between press and move', async () => {
    const el = await mount({ editable: true });
    pointer(eventButton(el, 'id:thu'), 'pointerdown', ...columnPoint(el, 3, 14.25));
    const replacement = EVENTS.map(event => ({ ...event }));
    el.events = replacement;
    await el.updateComplete;
    pointer(eventButton(el, 'id:thu'), 'pointermove', ...columnPoint(el, 4, 14.25));
    const moved = oneEvent(el, 'lr-event-move-request');
    pointer(eventButton(el, 'id:thu'), 'pointerup', ...columnPoint(el, 4, 14.25));
    const { detail } = await moved as CustomEvent<SchedulerChangeDetail>;
    expect(detail.event === replacement[1]).to.equal(true);
    expect(detail.start.toISOString()).to.equal('2026-03-13T14:00:00.000Z');
  });
});

it('keeps its events in a document without a window and draws them again on return', async () => {
  const el = await mount();
  const home = el.parentElement!;
  const windowless = document.implementation.createHTMLDocument('Windowless');
  windowless.body.append(windowless.adoptNode(el));
  el.events = [{ id: 'moved', date: '2026-03-11T09:00', end: '2026-03-11T10:00', title: 'Moved' }];
  await el.updateComplete;
  expect(el.ownerDocument.defaultView).to.equal(null);
  expect(eventButton(el, 'id:moved').textContent).to.contain('Moved');
  home.append(document.adoptNode(el));
  await el.updateComplete;
  expect(eventButton(el, 'id:moved').getBoundingClientRect().height).to.be.greaterThan(0);
});

it('falls back to defaults for null date and zone properties and for inverted business hours', async () => {
  const el = await mount({ businessHoursStart: 9, businessHoursEnd: 17 });
  Object.assign(el, { timeZone: null });
  await el.updateComplete;
  expect(eventButton(el, 'id:tue').textContent).to.contain('9:00');
  expect(root(el).querySelectorAll('[part="off-hours"]')).to.have.length(14);
  Object.assign(el, { businessHoursStart: 17, businessHoursEnd: 9, viewDate: null });
  await el.updateComplete;
  expect(root(el).querySelectorAll('[part="off-hours"]')).to.have.length(0);
  const shown = [...root(el).querySelectorAll<HTMLElement>('[part~="day-header"]')].map(header => Number(header.dataset['day']));
  expect(shown).to.have.length(7);
  expect(Math.min(...shown.map(value => Math.abs(value - Date.now() / DAY_MS)))).to.be.lessThan(2);
});

it('paints an event’s own text color with or without a fill', async () => {
  const at = { date: '2026-03-10T09:00', end: '2026-03-10T10:00' };
  const el = await mount({ events: [
    { ...at, id: 'ink', title: 'Ink', textColor: 'rgb(200, 0, 0)' },
    { ...at, id: 'both', title: 'Both', color: 'rgb(0, 0, 90)', textColor: 'rgb(255, 255, 0)' },
  ] });
  const styles = ['id:ink', 'id:both'].map(key => {
    const { style } = eventButton(el, key);
    return [style.getPropertyValue('--_lr-scheduler-event-fill'), style.getPropertyValue('--_lr-scheduler-event-ink')];
  });
  expect(styles).to.deep.equal([['', 'rgb(200, 0, 0)'], ['rgb(0, 0, 90)', 'rgb(255, 255, 0)']]);
});

it('formats a span across midnight in the runtime zone and keeps doing so past the cache limit', () => {
  const start = new Date(2026, 2, 10, 23, 30).getTime();
  const item = (from: number): SchedulerItem => ({ allDay: false, start: from, end: from + 3_600_000 }) as SchedulerItem;
  const offset = (instant: number) => -new Date(instant).getTimezoneOffset() * 60_000;
  const text = () => formatSchedulerItemTime(item(start), false, 'en', undefined, 30, offset);
  const first = text();
  expect(first).to.contain('11:30');
  for (let index = 1; index <= 4096; index += 1) formatSchedulerItemTime(item(start + index * 60_000), true, 'en', undefined, 30);
  expect(text()).to.equal(first);
});

it('maps a point over a column without height to the start of the range', () => {
  expect(schedulerPointAt([{ day: 3, left: 0, right: 10, top: 0, height: 0 }], 5, 5, [60, 120])).to.deep.equal({ day: 3, minute: 60 });
});

it('gives a short event its own length, and one slot only to an event without a length', async () => {
  const cases: [string, string | undefined, number][] = [
    ['2026-10-20T09:00Z', '2026-10-20T09:10Z', 10],
    ['2026-10-20T09:15Z', '2026-10-20T09:20Z', 5],
    ['2026-10-21T09:00Z', undefined, 30],
    ['2026-10-22T09:00Z', '2026-10-22T08:00Z', 30],
    // The clocks go back in between: the end reads earlier than the start.
    ['2026-10-25T02:50+02:00', '2026-10-25T02:10+01:00', 20],
  ];
  const el = await mount({ timeZone: 'Europe/Paris', viewDate: '2026-10-20',
    events: cases.map(([date, end], index) => ({ id: `e${index}`, date, ...(end && { end }), title: 'Call' })) });
  cases.forEach(([date, , minutes], index) => {
    const { style } = eventButton(el, `id:e${index}`);
    expect(Number(style.getPropertyValue('--_lr-scheduler-length')) * 30, date).to.be.closeTo(minutes, 0.001);
    expect(style.getPropertyValue('--_lr-scheduler-columns'), date).to.equal('');
  });
  expect(eventButton(el, 'id:e0').querySelector('[part="event-time"]')!.textContent!.replace(/\s/gu, ' ')).to.equal('11:00 – 11:10 AM');
});

it('resizes from the second occurrence of a repeated hour without moving the start', async () => {
  const date = '2026-10-25T02:00+01:00';
  const event = { id: 'call', title: 'Call', date, end: '2026-10-25T02:10+01:00' };
  const el = await mount({ editable: true, timeZone: 'Europe/Paris', viewDate: '2026-10-25', events: [event] });
  await pickUp(el, 'id:call');
  await sendKeys({ press: 'Shift+ArrowDown' });
  const resized = oneEvent(el, 'lr-event-resize-request');
  await sendKeys({ press: 'Enter' });
  const { detail } = await resized as CustomEvent<SchedulerChangeDetail>;
  expect([detail.start.getTime(), detail.end.getTime()]).to.deep.equal([Date.parse(date), Date.parse('2026-10-25T02:40+01:00')]);
});

it('reports the original slot duration when resizing an event without an end', async () => {
  const event = { id: 'call', title: 'Call', date: '2026-03-11T09:00Z' };
  const el = await mount({ editable: true, slotDuration: 20, events: [event] });
  await pickUp(el, 'id:call');
  await sendKeys({ press: 'Shift+ArrowDown' });
  const resized = oneEvent(el, 'lr-event-resize-request');
  await sendKeys({ press: 'Enter' });
  const { detail } = await resized as CustomEvent<SchedulerChangeDetail>;
  expect(detail.previousEnd.getTime() - detail.previousStart.getTime()).to.equal(20 * 60_000);
});

it('keeps short and repeated-hour spans through pick-up, refresh and move', async () => {
  for (const [timeZone, date, end, minutes] of [
    ['UTC', '2026-10-20T09:10Z', '2026-10-20T09:20Z', 10],
    ['Europe/Paris', '2026-10-25T02:50+02:00', '2026-10-25T02:35+01:00', 45],
  ] as const) {
    const event = { id: 'call', title: 'Call', date, end };
    const el = await mount({ editable: true, timeZone, viewDate: '2026-10-20', dayStartHour: timeZone === 'UTC' ? 9 : 0, events: [event] });
    await pickUp(el, 'id:call');
    const duration = () => Number(eventButton(el, 'id:call').style.getPropertyValue('--_lr-scheduler-length')) * 30;
    expect(duration()).to.be.closeTo(minutes, 0.001);
    if (timeZone === 'UTC') {
      // The entire 08:40–08:50 span would fall before the first visible hour.
      await sendKeys({ press: 'ArrowUp' });
      await el.updateComplete;
      expect(active(el)?.['eventKey']).to.equal('id:call');
    }
    // Keep the Paris move across the clock change: 02:20 CEST to 02:05 CET.
    await sendKeys({ press: timeZone === 'UTC' ? 'ArrowLeft' : 'ArrowUp' });
    el.events = [{ ...event }];
    await el.updateComplete;
    await waitUntil(() => active(el)?.['eventKey'] === 'id:call');
    expect(duration()).to.be.closeTo(minutes, 0.001);
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    const { detail } = await moved as CustomEvent<SchedulerChangeDetail>;
    expect(detail.start.getTime()).to.equal(Date.parse(date) - (timeZone === 'UTC' ? DAY_MS : 30 * 60_000));
    expect(detail.end.getTime() - detail.start.getTime()).to.equal(minutes * 60_000);
  }
});

it('abandons a press or drag when its view changes, even alongside fresh data', async () => {
  for (const change of [{ viewDate: '2026-03-18' }, { view: 'day' }, { timeZone: 'Europe/Paris' },
    { firstDayOfWeek: 'sun' }, { dayStartHour: 15 }, { dayEndHour: 12 }]) {
    const el = await mount({ editable: true });
    const seen = requests(el);
    const body = root(el).querySelector('[part="body"]')!;
    pointer(eventButton(el, 'id:thu'), 'pointerdown', ...columnPoint(el, 3, 14.25));
    if ('timeZone' in change) {
      pointer(body, 'pointermove', ...columnPoint(el, 4, 14.25));
      await el.updateComplete;
      expect(grabbed(el, 'id:thu')).to.equal(true);
      el.events = EVENTS.map(event => ({ ...event }));
    }
    Object.assign(el, change);
    await el.updateComplete;
    const target = columnPoint(el, 0, 15.25);
    pointer(body, 'pointermove', ...target);
    pointer(body, 'pointerup', ...target);
    expect(seen).to.deep.equal([]);
  }
});

it('ends a pick-up but keeps requested changes when the visible hours or the week start change', async () => {
  for (const change of [{ dayEndHour: 12 }, { dayStartHour: 8 }, { firstDayOfWeek: 'sun' }]) {
    const el = await mount({ editable: true });
    await pickUp(el, 'id:tue');
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => eventButton(el, 'id:tue').dataset['pending'] === 'true');
    await pickUp(el, 'id:thu');
    Object.assign(el, change);
    await el.updateComplete;
    const button = eventButton(el, 'id:tue');
    expect(button.dataset['pending']).to.equal('true');
    expect(root(el).querySelectorAll('[data-preview="true"]').length).to.equal(0);
    let selected = 0;
    el.addEventListener('lr-event-select', () => { selected += 1; });
    button.click();
    expect(selected).to.equal(1);
  }
});

it('forgets a press on an event when editing is turned off before the release', async () => {
  const el = await mount({ editable: true });
  const at = columnPoint(el, 3, 14.25);
  pointer(eventButton(el, 'id:thu'), 'pointerdown', ...at);
  el.editable = false;
  await el.updateComplete;
  pointer(eventButton(el, 'id:thu'), 'pointerup', ...at);
  el.editable = true;
  await el.updateComplete;
  pointer(root(el).querySelectorAll('[part="day-column"]')[0]!, 'pointerdown', ...columnPoint(el, 0, 3.1), 8);
  await el.updateComplete;
  expect(root(el).querySelectorAll('[part~="event-preview"]')).to.have.length(1);
});

it('draws an empty calendar while its events are still undefined', async () => {
  const el = await fixture<LyraScheduler>(html`<lr-scheduler time-zone="UTC" view-date="2026-03-11" .events=${undefined}></lr-scheduler>`);
  expect(root(el).querySelectorAll('[part="day-column"]').length).to.be.greaterThan(0);
  el.events = EVENTS;
  await el.updateComplete;
  expect(eventButton(el, 'id:tue') !== null).to.equal(true);
});
