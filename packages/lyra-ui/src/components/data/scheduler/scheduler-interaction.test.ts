import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraScheduler, SchedulerChangeDetail, SchedulerEvent } from './scheduler.class.js';
import '../../lr-scheduler.js';

// 2026-03-09 is a Monday; every fixture pins the zone and the week start.
const EVENTS: SchedulerEvent[] = [
  { id: 'standup', date: '2026-03-10T09:00', end: '2026-03-10T09:30', title: 'Standup' },
  { id: 'offsite', date: '2026-03-11', end: '2026-03-13', title: 'Offsite' },
  { id: 'thu', date: '2026-03-12T14:00', end: '2026-03-12T15:00', title: 'Planning' },
];

async function mount(events: readonly SchedulerEvent[] = EVENTS, options: { editable?: boolean; width?: string; slot?: number } = {}) {
  const wrapper = await fixture<HTMLDivElement>(html`<div style=${`inline-size: ${options.width ?? '60rem'}`}>
    <lr-scheduler time-zone="UTC" view-date="2026-03-11" first-day-of-week="mon" slot-duration=${options.slot ?? 30}
      ?editable=${options.editable ?? false} .events=${events}></lr-scheduler></div>`);
  const el = wrapper.querySelector('lr-scheduler')!;
  await el.updateComplete;
  // Firefox keeps the scroll position of the test before, where a real mouse cannot reach the header.
  wrapper.scrollIntoView({ block: 'start' });
  return el;
}

const root = (el: LyraScheduler) => el.shadowRoot!;
const eventButton = (el: LyraScheduler, id: string) => root(el).querySelector<HTMLElement>(`[data-event-key="id:${id}"]`)!;
const activeKey = (el: LyraScheduler) => (root(el).activeElement as HTMLElement | null)?.dataset['eventKey'];
const visible = (node: Element | null) => Boolean(node && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden');
const tabStops = (el: LyraScheduler, selector: string) => [...root(el).querySelectorAll<HTMLElement>(`${selector}[tabindex="0"]`)];

function pointer(target: Element, type: string, x: number, y: number, init: PointerEventInit = {}) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 9, button: 0, clientX: x, clientY: y, isPrimary: true, pointerType: 'mouse', ...init }));
}
function point(el: LyraScheduler, dayIndex: number, minute: number) {
  const column = root(el).querySelectorAll<HTMLElement>('[part="day-column"]')[dayIndex]!.getBoundingClientRect();
  return { x: column.left + column.width / 2, y: column.top + (minute / 1440) * column.height };
}
function countEvents(el: LyraScheduler, names: readonly string[]) {
  const seen: Event[] = [];
  for (const name of names) el.addEventListener(name, event => seen.push(event));
  return seen;
}

describe('<lr-scheduler> collapsed layout', () => {
  it('keeps the events and slot tab stops on the shown day, before and after choosing another day', async () => {
    const el = await mount(EVENTS, { editable: true, width: '320px' });
    const check = () => {
      const events = tabStops(el, '[data-event-key]');
      const slots = tabStops(el, '[part~="slot"]');
      expect(events).to.have.length(1);
      expect(slots).to.have.length(1);
      expect(visible(events[0]!), 'event tab stop is visible').to.equal(true);
      expect(visible(slots[0]!), 'slot tab stop is visible').to.equal(true);
      return events[0]!.dataset['eventKey'];
    };
    expect(check()).to.equal('id:offsite');
    root(el).querySelectorAll<HTMLButtonElement>('[part~="day-header"]')[3]!.click();
    await el.updateComplete;
    expect(['id:offsite', 'id:thu']).to.include(check());
    root(el).querySelectorAll<HTMLButtonElement>('[part~="day-header"]')[1]!.click();
    await el.updateComplete;
    expect(check()).to.equal('id:standup');
  });

  it('keeps a visible slot tab stop when an event key shows another day', async () => {
    const el = await mount(EVENTS, { editable: true, width: '320px' });
    const press = async (target: Element, key: string) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
    };
    const headers = root(el).querySelectorAll<HTMLButtonElement>('[part~="day-header"]');
    await waitUntil(() => headers[1]!.hasAttribute('aria-pressed'));
    headers[1]!.click();
    await el.updateComplete;
    await press(tabStops(el, '[part~="slot"]')[0]!, 'ArrowDown');
    const selected = countEvents(el, ['lr-date-select']);
    await press(eventButton(el, 'standup'), 'ArrowRight');
    const [slot, ...rest] = tabStops(el, '[part~="slot"]');
    expect(rest).to.have.length(0);
    expect([slot!.dataset['day'], slot!.dataset['slot'], visible(slot!)]).to.deep.equal([headers[2]!.dataset['day'], '1', true]);
    expect(selected).to.have.length(0);
  });

  it('shows the moved continuation when a later segment is picked up in a narrow week', async () => {
    const el = await mount([{ id: 'night', title: 'Night', date: '2026-03-10T22:00', end: '2026-03-11T04:00' }],
      { editable: true, width: '320px' });
    await waitUntil(() => root(el).querySelector('[part~="day-header"]')!.hasAttribute('aria-pressed'));
    await focusByKeyboard(tabStops(el, '[data-event-key]')[0]!);
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    const stop = tabStops(el, '[data-event-key]')[0]!;
    expect([stop.dataset['dayIndex'], stop.dataset['preview'], visible(stop), root(el).activeElement === stop])
      .to.deep.equal(['3', 'true', true, true]);
  });

  it('exposes aria-pressed on the day headers only while collapsed', async () => {
    const wide = await mount();
    expect(root(wide).querySelector('[part~="day-header"]')!.hasAttribute('aria-pressed')).to.equal(false);
    const narrow = await mount(EVENTS, { width: '320px' });
    await waitUntil(() => root(narrow).querySelector('[part~="day-header"]')!.hasAttribute('aria-pressed'));
  });
});

describe('<lr-scheduler> all-day overflow', () => {
  const many = Array.from({ length: 5 }, (_, index) => ({ id: `a${index}`, date: '2026-03-10', title: `All ${index}` }));

  it('keeps hidden lanes out of keyboard navigation', async () => {
    const el = await mount(many);
    await focusByKeyboard(eventButton(el, 'a0'));
    await sendKeys({ press: 'End' });
    await el.updateComplete;
    expect(activeKey(el)).to.equal('id:a2');
    expect(tabStops(el, '[data-event-key]')).to.have.length(1);
  });

  it('reveals the hidden lanes from a focusable "+N more" disclosure', async () => {
    const el = await mount(many);
    const more = root(el).querySelector<HTMLElement>('[part~="all-day-limit"]')!;
    expect(more.localName).to.equal('button');
    expect(more.getAttribute('aria-expanded')).to.equal('false');
    await focusByKeyboard(more);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="all-day-event"]')).to.have.length(5);
    const less = root(el).querySelector<HTMLElement>('[part~="all-day-limit"]')!;
    expect(less.getAttribute('aria-expanded')).to.equal('true');
    expect(less.textContent!.trim()).to.equal('Show less');
    less.click();
    await el.updateComplete;
    expect(root(el).querySelectorAll('[part~="all-day-event"]')).to.have.length(3);
  });
});

describe('<lr-scheduler> change details and data changes', () => {
  it('reports all-day moves as ISO days', async () => {
    const el = await mount(EVENTS, { editable: true });
    await focusByKeyboard(eventButton(el, 'offsite'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Space' });
    const { detail } = (await moved) as CustomEvent<SchedulerChangeDetail>;
    expect(detail.allDay).to.equal(true);
    expect([detail.startDay, detail.endDay]).to.deep.equal(['2026-03-12', '2026-03-14']);
  });

  for (const [from, to] of [['standup', 'offsite'], ['offsite', 'standup']] as const) {
    it(`abandons a drop when ${from} changes between timed and all-day before render`, async () => {
      const el = await mount(EVENTS, { editable: true });
      const requests = countEvents(el, ['lr-event-move-request', 'lr-event-resize-request']);
      await focusByKeyboard(eventButton(el, from));
      await sendKeys({ press: 'Space' });
      await sendKeys({ press: 'ArrowRight' });
      const button = eventButton(el, from);
      expect(button.dataset['preview']).to.equal('true');
      el.events = [{ ...EVENTS.find(item => item.id === to)!, id: from }];
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await el.updateComplete;
      expect(requests).to.have.length(0);
      expect(root(el).querySelectorAll('[data-preview="true"]')).to.have.length(0);
    });
  }

  it('drops a drag relative to a new placement supplied just before pointerup', async () => {
    const el = await mount(EVENTS, { editable: true });
    const requests = countEvents(el, ['lr-event-move-request']);
    const start = point(el, 3, 14 * 60 + 10);
    const target = point(el, 3, 15 * 60 + 10);
    pointer(eventButton(el, 'thu'), 'pointerdown', start.x, start.y);
    pointer(eventButton(el, 'thu'), 'pointermove', target.x, target.y);
    await el.updateComplete;
    const button = eventButton(el, 'thu');
    const fresh = { ...EVENTS[2]!, date: '2026-03-12T10:00', end: '2026-03-12T11:00' };
    el.events = [fresh];
    pointer(button, 'pointerup', target.x, target.y);
    expect(requests).to.have.length(1);
    const { detail } = requests[0] as CustomEvent<SchedulerChangeDetail>;
    expect(detail.event).to.equal(fresh);
    expect(detail.previousStart.toISOString()).to.equal('2026-03-12T10:00:00.000Z');
    expect(detail.start.toISOString()).to.equal('2026-03-12T11:00:00.000Z');
    await el.updateComplete;
    expect(eventButton(el, 'thu').dataset['pending']).to.equal('true');
  });

  it('abandons a pick-up whose event disappears from new data', async () => {
    const el = await mount(EVENTS, { editable: true });
    const requests = countEvents(el, ['lr-event-move-request', 'lr-event-resize-request']);
    await focusByKeyboard(eventButton(el, 'thu'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowDown' });
    el.events = EVENTS.filter(event => event.id !== 'thu');
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-preview="true"]')).to.have.length(0);
    expect(sinkTexts()).to.include('Change cancelled');
    expect(requests).to.have.length(0);
  });

  it('keeps a pick-up and its focus across new data that still holds the event', async () => {
    const el = await mount(EVENTS, { editable: true });
    await focusByKeyboard(eventButton(el, 'thu'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowDown' });
    const fresh = EVENTS.map(event => ({ ...event }));
    el.events = fresh;
    await el.updateComplete;
    await waitUntil(() => activeKey(el) === 'id:thu');
    expect(eventButton(el, 'thu').dataset['preview']).to.equal('true');
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Space' });
    const { detail } = (await moved) as CustomEvent<SchedulerChangeDetail>;
    expect(detail.event).to.equal(fresh[2]);
    expect(detail.start.toISOString()).to.equal('2026-03-12T14:30:00.000Z');
  });

  it('applies a resize to the new time of a refreshed event', async () => {
    const at = (date: string, end: string): SchedulerEvent[] => [{ id: 'review', date: `2026-03-10T${date}`, end: `2026-03-10T${end}`, title: 'Review' }];
    const el = await mount(at('09:00', '10:00'), { editable: true });
    await focusByKeyboard(eventButton(el, 'review'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'Shift+ArrowDown' });
    el.events = at('11:00', '12:00');
    await el.updateComplete;
    await waitUntil(() => activeKey(el) === 'id:review');
    const resized = oneEvent(el, 'lr-event-resize-request');
    await sendKeys({ press: 'Enter' });
    const { detail } = (await resized) as CustomEvent<SchedulerChangeDetail>;
    expect([detail.start, detail.end, detail.previousStart, detail.previousEnd].map(date => date.toISOString().slice(11, 16)))
      .to.deep.equal(['11:00', '12:30', '11:00', '12:00']);
  });

  it('keeps an unmoved pick-up of a refreshed event without a change', async () => {
    const el = await mount(EVENTS, { editable: true });
    const requests = countEvents(el, ['lr-event-move-request', 'lr-event-resize-request']);
    await focusByKeyboard(eventButton(el, 'thu'));
    await sendKeys({ press: 'Space' });
    el.events = [{ ...EVENTS[2]!, date: '2026-03-13T08:00', end: '2026-03-13T09:00' }];
    await el.updateComplete;
    await waitUntil(() => activeKey(el) === 'id:thu', 'focus follows the event to its new day');
    await sendKeys({ press: 'Enter' });
    expect(requests).to.have.length(0);
  });

  it('abandons a pick-up whose event becomes an all-day event or leaves the week', async () => {
    for (const change of [{ date: '2026-03-12', end: '2026-03-13' }, { date: '2026-03-20T14:00', end: '2026-03-20T15:00' }]) {
      const el = await mount(EVENTS, { editable: true });
      const requests = countEvents(el, ['lr-event-move-request', 'lr-event-resize-request']);
      await focusByKeyboard(eventButton(el, 'thu'));
      await sendKeys({ press: 'Space' });
      await sendKeys({ press: 'ArrowDown' });
      el.events = [{ ...EVENTS[2]!, ...change }];
      await el.updateComplete;
      expect(root(el).querySelectorAll('[data-preview="true"]')).to.have.length(0);
      expect(requests).to.have.length(0);
    }
  });

  it('announces an unanswered request as requested and drops its ghost on disconnect', async () => {
    const el = await mount(EVENTS, { editable: true });
    await focusByKeyboard(eventButton(el, 'thu'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'Space' });
    await el.updateComplete;
    expect(eventButton(el, 'thu').dataset['pending']).to.equal('true');
    expect(sinkTexts().some(text => text.startsWith('Requested moving Planning'))).to.equal(true);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-pending="true"]')).to.have.length(0);
  });

  it('keeps focus on the picked-up segment’s day for a multi-day timed event', async () => {
    const el = await mount([{ id: 'night', date: '2026-03-10T22:00', end: '2026-03-11T02:00', title: 'Night' }], { editable: true });
    const second = root(el).querySelector<HTMLElement>('[data-event-key="id:night"][data-day-index="2"]')!;
    await focusByKeyboard(second);
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    await waitUntil(() => activeKey(el) === 'id:night');
    expect((root(el).activeElement as HTMLElement).dataset['dayIndex']).to.equal('2');
  });
});

describe('<lr-scheduler> pointer details', () => {
  it('drags an all-day event across days', async () => {
    const el = await mount(EVENTS, { editable: true });
    const requests = countEvents(el, ['lr-event-move-request']);
    const bar = eventButton(el, 'offsite');
    const rect = bar.getBoundingClientRect();
    const from = { x: point(el, 2, 0).x, y: rect.top + rect.height / 2 };
    const to = { x: point(el, 4, 0).x, y: from.y };
    pointer(bar, 'pointerdown', from.x, from.y);
    pointer(bar, 'pointermove', to.x, to.y);
    await el.updateComplete;
    pointer(eventButton(el, 'offsite'), 'pointerup', to.x, to.y);
    expect(requests).to.have.length(1);
    expect((requests[0] as CustomEvent<SchedulerChangeDetail>).detail.startDay).to.equal('2026-03-13');
  });

  it('does not start a drag from a touch press, so the grid can scroll', async () => {
    const el = await mount(EVENTS, { editable: true });
    const thu = eventButton(el, 'thu');
    expect(getComputedStyle(thu).touchAction).not.to.equal('none');
    const start = point(el, 3, 14 * 60 + 10);
    pointer(thu, 'pointerdown', start.x, start.y, { pointerType: 'touch' });
    pointer(thu, 'pointermove', start.x + 150, start.y + 80, { pointerType: 'touch' });
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-preview="true"]')).to.have.length(0);
  });

  it('abandons a drag on lostpointercapture and on disconnect', async () => {
    const el = await mount(EVENTS, { editable: true });
    const requests = countEvents(el, ['lr-event-move-request']);
    const start = point(el, 3, 14 * 60 + 10);
    const target = point(el, 4, 16 * 60 + 10);
    pointer(eventButton(el, 'thu'), 'pointerdown', start.x, start.y);
    pointer(eventButton(el, 'thu'), 'pointermove', target.x, target.y);
    await el.updateComplete;
    pointer(eventButton(el, 'thu'), 'lostpointercapture', target.x, target.y);
    pointer(eventButton(el, 'thu'), 'pointerup', target.x, target.y);
    await el.updateComplete;
    expect(root(el).querySelectorAll('[data-preview="true"]')).to.have.length(0);

    pointer(eventButton(el, 'thu'), 'pointerdown', start.x, start.y);
    pointer(eventButton(el, 'thu'), 'pointermove', target.x, target.y);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    pointer(eventButton(el, 'thu'), 'pointerup', target.x, target.y);
    await el.updateComplete;
    expect(requests).to.have.length(0);
    expect(root(el).querySelectorAll('[data-preview="true"]')).to.have.length(0);
  });

  it('keeps a drag under the pointer while the grid scrolls, also when it drops without moving again', async () => {
    const el = await mount(EVENTS, { editable: true });
    const requests = countEvents(el, ['lr-event-move-request']);
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    const starts = () => requests.map(event => (event as CustomEvent<SchedulerChangeDetail>).detail.start.toISOString().slice(11, 16));
    for (const moveAgain of [true, false]) {
      const press = point(el, 3, 14 * 60 + 10);
      pointer(eventButton(el, 'thu'), 'pointerdown', press.x, press.y);
      pointer(eventButton(el, 'thu'), 'pointermove', press.x, press.y + 10);
      const before = body.scrollTop;
      body.scrollTop = before > 40 ? before - 40 : before + 40;
      expect(body.scrollTop).not.to.equal(before);
      const target = point(el, 3, 16 * 60 + 10);
      if (moveAgain) pointer(eventButton(el, 'thu'), 'pointermove', target.x, target.y);
      await el.updateComplete;
      pointer(eventButton(el, 'thu'), 'pointerup', target.x, target.y);
      await el.updateComplete;
      el.events = [...EVENTS];
      await el.updateComplete;
    }
    expect(starts()).to.deep.equal(['16:00', '16:00']);
  });

  it('selects a timed and an all-day event with a real mouse click while editable', async () => {
    const el = await mount(EVENTS, { editable: true });
    const selects = countEvents(el, ['lr-event-select']);
    const requests = countEvents(el, ['lr-event-move-request', 'lr-event-create-request']);
    try {
      for (const id of ['thu', 'offsite']) {
        const rect = eventButton(el, id).getBoundingClientRect();
        await sendMouse({ type: 'click', position: [rect.left + rect.width / 2, rect.top + 6] });
        await el.updateComplete;
      }
    } finally {
      await resetMouse();
    }
    expect(selects.map(event => (event as CustomEvent<{ event: SchedulerEvent }>).detail.event.id)).to.deep.equal(['thu', 'offsite']);
    expect(requests).to.have.length(0);
  });

  it('ends a press that leaves the grid before it became a drag, so the next click still selects', async () => {
    const el = await mount(EVENTS, { editable: true });
    const selects = countEvents(el, ['lr-event-select']);
    const rect = eventButton(el, 'thu').getBoundingClientRect();
    const inside: [number, number] = [rect.left + rect.width / 2, rect.top + 6];
    const outside = root(el).querySelector('[part~="today-button"]')!.getBoundingClientRect();
    try {
      await sendMouse({ type: 'move', position: inside });
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'move', position: [outside.left + 4, outside.top + 4] });
      await sendMouse({ type: 'up' });
      await sendMouse({ type: 'move', position: [inside[0], inside[1] + 60] });
      await el.updateComplete;
      expect(root(el).querySelectorAll('[data-preview="true"]')).to.have.length(0);
      await sendMouse({ type: 'click', position: inside });
      await waitUntil(() => selects.length === 1, 'the click selects');
    } finally {
      await resetMouse();
    }
  });

  it('does not select the event a real mouse drag just moved', async () => {
    const el = await mount(EVENTS, { editable: true });
    const selects = countEvents(el, ['lr-event-select']);
    const moves = countEvents(el, ['lr-event-move-request']);
    const rect = eventButton(el, 'thu').getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2);
    const y = Math.round(rect.top + 6);
    try {
      await sendMouse({ type: 'move', position: [x, y] });
      await sendMouse({ type: 'down' });
      await sendMouse({ type: 'move', position: [x, y + 40] });
      await sendMouse({ type: 'move', position: [x, y + 60] });
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
    await waitUntil(() => moves.length === 1);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(selects).to.have.length(0);
  });
});

describe('<lr-scheduler> slot grid', () => {
  it('lets Escape through unless it collapses a selection', async () => {
    const el = await mount(EVENTS, { editable: true });
    const cell = root(el).querySelector<HTMLElement>('[part~="slot"][tabindex="0"]')!;
    await focusByKeyboard(cell);
    const escape = () => {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
      (root(el).activeElement as HTMLElement).dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(escape()).to.equal(false);
    await sendKeys({ press: 'Shift+ArrowDown' });
    await el.updateComplete;
    expect(escape()).to.equal(true);
  });

  it('keeps the keyboard grid at quarter hours when slots are shorter', async () => {
    const el = await mount(EVENTS, { editable: true, slot: 5 });
    expect(root(el).querySelectorAll('[role="gridcell"]').length).to.equal(96 * 7);
  });
});

describe('<lr-scheduler> forced colors', () => {
  it('keeps events outlined and the selected range highlighted', async function () {
    await setForcedColors('active').catch(() => undefined);
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await mount(EVENTS, { editable: true });
      const thu = eventButton(el, 'thu');
      expect(getComputedStyle(thu).borderTopStyle).to.equal('solid');
      expect(getComputedStyle(eventButton(el, 'offsite')).borderTopStyle).to.equal('solid');
      const cell = root(el).querySelector<HTMLElement>('[part~="slot"][tabindex="0"]')!;
      await focusByKeyboard(cell);
      await sendKeys({ press: 'Shift+ArrowDown' });
      await el.updateComplete;
      const probe = document.createElement('span');
      probe.style.cssText = 'forced-color-adjust: none; background-color: Highlight; color: HighlightText';
      document.body.append(probe);
      const { backgroundColor: highlight, color: highlightText } = getComputedStyle(probe);
      probe.remove();
      expect(getComputedStyle(root(el).querySelector('[part~="slot-selected"]')!).backgroundColor).to.equal(highlight);
      const focused = root(el).querySelector<HTMLElement>('[part~="slot-selected"]:focus-visible')!;
      expect(getComputedStyle(focused).outlineStyle).to.equal('solid');
      expect(getComputedStyle(focused).outlineColor).to.equal(highlightText);
      expect(getComputedStyle(focused).outlineColor).not.to.equal(highlight);
      expect(parseFloat(getComputedStyle(focused).outlineOffset)).to.be.lessThan(0);
    } finally {
      await setForcedColors('none').catch(() => undefined);
    }
  });
});

describe('<lr-scheduler> initial scroll', () => {
  it('scrolls to the business hours once a hidden scheduler is shown', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div hidden><lr-scheduler time-zone="UTC" view-date="2026-03-11"></lr-scheduler></div>`);
    const el = wrapper.querySelector('lr-scheduler')!;
    await el.updateComplete;
    wrapper.hidden = false;
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => body.scrollTop > 0, 'scrolled to business hours', { timeout: 2000 });
  });

  it('shows the first hour label and the title of a half-hour event whole', async () => {
    const el = await mount();
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => body.scrollTop > 0, 'scrolled to business hours', { timeout: 2000 });
    const top = body.getBoundingClientRect().top;
    const nine = [...root(el).querySelectorAll<HTMLElement>('[part="time-label"]')].find((label) => label.textContent!.trim().startsWith('9'))!;
    expect(nine.getBoundingClientRect().top).to.be.at.least(top - 1);
    const title = eventButton(el, 'standup').querySelector<HTMLElement>('[part="event-title"]')!;
    expect(title.clientHeight).to.be.at.least(title.scrollHeight - 1);
  });
});

describe('<lr-scheduler> gesture ownership and focus continuity', () => {
  for (const edit of ['move', 'resize']) {
    it(`abandons a keyboard ${edit} when an unrelated ID-less event replaces its source`, async () => {
      const first = { date: '2026-03-10T09:00', end: '2026-03-10T10:00', title: 'Original' };
      const el = await mount([first], { editable: true });
      const requests = countEvents(el, ['lr-event-move-request', 'lr-event-resize-request']);
      await focusByKeyboard(root(el).querySelector<HTMLElement>('[part~="event"]')!);
      await sendKeys({ press: 'Space' });
      await sendKeys({ press: edit === 'resize' ? 'Shift+ArrowDown' : 'ArrowDown' });
      el.events = [{ ...first, title: 'Replacement' }];
      await el.updateComplete;
      await sendKeys({ press: 'Enter' });
      expect(requests.length).to.equal(0);
      expect(root(el).querySelectorAll('[data-preview="true"], [data-pending="true"]').length).to.equal(0);
    });
  }

  it('preserves distinct buttons when a caller ID looks like a duplicate suffix', async () => {
    const row = { date: '2026-03-10T09:00', end: '2026-03-10T10:00' };
    const events = [{ ...row, id: 'x', title: 'First' }, { ...row, id: 'x', title: 'Second' }, { ...row, id: 'x~1', title: 'Third' }];
    const el = await mount(events);
    const buttons = [...root(el).querySelectorAll<HTMLButtonElement>('[part~="event"]')];
    await focusByKeyboard(buttons[0]!);
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(root(el).activeElement === buttons[1]).to.equal(true);
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(root(el).activeElement === buttons[2]).to.equal(true);
    const selected = oneEvent(el, 'lr-event-select');
    await sendKeys({ press: 'Enter' });
    expect(((await selected) as CustomEvent<{ event: SchedulerEvent }>).detail.event === events[2]).to.equal(true);
  });

  it('does not deliver an obsolete pointer resize before the replacement array has rendered', async () => {
    const first = { date: '2026-03-10T09:00', end: '2026-03-10T10:00', title: 'Original' };
    const el = await mount([first], { editable: true });
    const control = root(el).querySelector<HTMLElement>('[part~="event"]')!;
    const start = point(el, 1, 10 * 60);
    const end = point(el, 1, 11 * 60);
    const requests = countEvents(el, ['lr-event-resize-request']);
    pointer(control.querySelector('[data-resize]')!, 'pointerdown', start.x, start.y);
    pointer(control, 'pointermove', end.x, end.y);
    el.events = [{ ...first, title: 'Replacement' }];
    pointer(control, 'pointerup', end.x, end.y);
    expect(requests.length).to.equal(0);
  });

  it('leaves consumed arrows and modified or composing activation keys to their owners', async () => {
    const el = await mount(EVENTS, { editable: true });
    const requests = countEvents(el, ['lr-event-move-request']);
    await focusByKeyboard(eventButton(el, 'standup'));
    await sendKeys({ press: 'Space' });
    const emitKey = (key: string, init: KeyboardEventInit = {}, handled = false) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true, ...init });
      if (handled) event.preventDefault();
      eventButton(el, 'standup').dispatchEvent(event);
      return event;
    };
    emitKey('ArrowDown', {}, true);
    await sendKeys({ press: 'ArrowDown' });
    for (const [key, init] of [['Enter', { ctrlKey: true }], ['Escape', { isComposing: true }]] as const) {
      expect(emitKey(key, init).defaultPrevented).to.equal(false);
    }
    await sendKeys({ press: 'Enter' });
    expect(requests.length).to.equal(1);
    expect((requests[0] as CustomEvent<SchedulerChangeDetail>).detail.start.toISOString()).to.equal('2026-03-10T09:30:00.000Z');
  });

  it('ignores composing Escape during a pointer move', async () => {
    const el = await mount(EVENTS, { editable: true });
    const requests = countEvents(el, ['lr-event-move-request']);
    const start = point(el, 3, 14 * 60 + 10);
    const target = point(el, 4, 16 * 60 + 10);
    pointer(eventButton(el, 'thu'), 'pointerdown', start.x, start.y);
    pointer(eventButton(el, 'thu'), 'pointermove', target.x, target.y);
    await el.updateComplete;
    const escape = new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, cancelable: true, bubbles: true, composed: true });
    eventButton(el, 'thu').dispatchEvent(escape);
    expect(escape.defaultPrevented).to.equal(false);
    pointer(eventButton(el, 'thu'), 'pointerup', target.x, target.y);
    expect(requests.length).to.equal(1);
  });

  it('reports the exclusive local midnight after a 23-hour all-day event', async () => {
    const el = await mount([{ id: 'release', date: '2026-03-07', title: 'Release' }], { editable: true });
    el.timeZone = 'America/New_York';
    el.viewDate = '2026-03-07';
    await el.updateComplete;
    await focusByKeyboard(eventButton(el, 'release'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    const { detail } = (await moved) as CustomEvent<SchedulerChangeDetail>;
    expect([detail.startDay, detail.endDay]).to.deep.equal(['2026-03-08', '2026-03-09']);
    expect([detail.start.toISOString(), detail.end.toISOString()]).to.deep.equal(['2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z']);
  });

  for (const change of ['remove', 'navigate']) {
    it(`retains a day-header focus target when a read-only period becomes empty by ${change}`, async () => {
      const el = await mount([EVENTS[0]!]);
      el.withoutHeader = change === 'remove';
      el.withoutNavigation = change === 'navigate';
      await el.updateComplete;
      await focusByKeyboard(eventButton(el, 'standup'));
      if (change === 'remove') el.events = [];
      else await sendKeys({ press: 'PageDown' });
      await el.updateComplete;
      await waitUntil(() => root(el).activeElement?.matches('[part~="day-header"]') === true);
    });
  }
});

describe('<lr-scheduler> slot cursor and a shorter range', () => {
  const active = (el: LyraScheduler) => (root(el).activeElement as HTMLElement | null)?.dataset['slot'];
  const state = (el: LyraScheduler) => {
    const stop = tabStops(el, '[part~="slot"]').map(slot => slot.dataset['slot']);
    const selected = [...root(el).querySelectorAll<HTMLElement>('[role="gridcell"][aria-selected="true"]')].map(slot => slot.dataset['slot']);
    return { stop, selected };
  };
  async function range(el: LyraScheduler, end: number) { el.dayEndHour = end; await el.updateComplete; }
  async function atLastSlot() {
    const el = await mount([], { editable: true });
    el.dayStartHour = 9;
    await range(el, 11);
    await focusByKeyboard(tabStops(el, '[part~="slot"]')[0]!);
    for (let step = 0; step < 3; step += 1) await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(active(el)).to.equal('3');
    return el;
  }

  it('keeps the slot that took focus when the range grows again', async () => {
    const el = await atLastSlot();
    (root(el).activeElement as HTMLElement).blur();
    await range(el, 10);
    await focusByKeyboard(tabStops(el, '[part~="slot"]')[0]!);
    expect(active(el)).to.equal('1');
    await range(el, 11);
    expect([active(el), state(el)]).to.deep.equal(['1', { stop: ['1'], selected: ['1'] }]);
  });

  it('keeps focus, tab stop and selection together when the range shrinks under the focus', async () => {
    const el = await atLastSlot();
    await range(el, 10);
    expect([active(el), state(el)]).to.deep.equal(['1', { stop: ['1'], selected: ['1'] }]);
    await range(el, 11);
    expect([active(el), state(el)]).to.deep.equal(['1', { stop: ['1'], selected: ['1'] }]);
  });

  const focusedCell = (el: LyraScheduler) => {
    const { day, slot } = (root(el).activeElement as HTMLElement | null)?.dataset ?? {};
    return `${new Date(Number(day) * 86400000).toISOString().slice(0, 10)} ${slot}`;
  };
  const stopIsFocused = (el: LyraScheduler) => {
    const stops = tabStops(el, '[part~="slot"]');
    return stops.length === 1 && stops[0] === root(el).activeElement && stops[0]!.getAttribute('aria-selected') === 'true';
  };

  it('keeps focus on the same day when the view hides days before it', async () => {
    const el = await mount([], { editable: true });
    el.firstDayOfWeek = 'sun';
    await el.updateComplete;
    await focusByKeyboard(tabStops(el, '[part~="slot"]')[0]!);
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    const before = focusedCell(el);
    el.view = 'work-week';
    await el.updateComplete;
    expect([focusedCell(el), stopIsFocused(el)]).to.deep.equal([before, true]);
    el.view = 'week';
    await el.updateComplete;
    expect([focusedCell(el), stopIsFocused(el)]).to.deep.equal([before, true]);
  });

  it('moves focus with the slot cursor when the application shows another week', async () => {
    const el = await atLastSlot();
    el.viewDate = '2026-03-25';
    await el.updateComplete;
    expect(stopIsFocused(el), focusedCell(el)).to.equal(true);
  });

  it('leaves focus alone outside the slots, and keeps it in the scheduler when editing ends', async () => {
    const el = await atLastSlot();
    const outside = document.createElement('button');
    el.after(outside);
    outside.focus();
    await range(el, 10);
    el.viewDate = '2026-03-25';
    await el.updateComplete;
    expect(document.activeElement === outside).to.equal(true);
    await focusByKeyboard(tabStops(el, '[part~="slot"]')[0]!);
    el.editable = false;
    await el.updateComplete;
    expect(root(el).activeElement?.matches('button')).to.equal(true);
  });

  it('returns to the chosen slot when no slot took focus meanwhile', async () => {
    const el = await atLastSlot();
    (root(el).activeElement as HTMLElement).blur();
    await range(el, 10);
    await range(el, 11);
    expect(state(el)).to.deep.equal({ stop: ['3'], selected: ['3'] });
  });
});
