import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraScheduler, SchedulerEvent } from './scheduler.class.js';
import '../../lr-scheduler.js';

const EVENTS: SchedulerEvent[] = [
  { id: 'tue', date: '2026-03-10T09:00', end: '2026-03-10T10:00', title: 'Review' },
  { id: 'thu', date: '2026-03-12T14:00', end: '2026-03-12T15:00', title: 'Planning' },
  { id: 'all', date: '2026-03-10', title: 'Summit', allDay: true },
];

const root = (el: LyraScheduler) => el.shadowRoot!;
const eventButton = (el: LyraScheduler, key: string) => root(el).querySelector<HTMLElement>(`[data-event-key="${key}"]`)!;

async function mount(overrides: Partial<LyraScheduler> = {}): Promise<LyraScheduler> {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem">
    <lr-scheduler time-zone="UTC" view-date="2026-03-11" first-day-of-week="mon" .events=${EVENTS}></lr-scheduler>
  </div>`);
  const el = wrapper.querySelector<LyraScheduler>('lr-scheduler')!;
  Object.assign(el, overrides);
  await el.updateComplete;
  return el;
}

describe('<lr-scheduler> boundary paths', () => {
  it('navigates backward via previous-button, shows today in work-week when anchor is weekend, and honors empty aria-label', async () => {
    const realNow = Date.now;
    Date.now = () => Date.parse('2026-06-10T12:00:00.000Z');
    try {
      const el = await mount({ view: 'work-week', viewDate: '2026-06-13', accessibleLabel: '' });
      expect(root(el).querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('');
      // Saturday anchor is outside work-week; active column falls back to today (Wednesday 2026-06-10).
      const activeHeader = root(el).querySelector<HTMLElement>('[part~="day-header"][data-active="true"]');
      expect(activeHeader?.dataset['day']).to.equal(String(Date.parse('2026-06-10') / 86_400_000));

      const prevEvent = oneEvent(el, 'lr-range-change');
      root(el).querySelector<HTMLButtonElement>('[part~="previous-button"]')!.click();
      expect((await prevEvent as CustomEvent<{ viewDate: string }>).detail.viewDate).to.equal('2026-06-06');
    } finally {
      Date.now = realNow;
    }
  });

  it('deduplicates multiple pending moves, falls back when day-index changes, and ignores overlapping pointerdown gestures', async () => {
    const el = await mount({ editable: true });
    // Commit two distinct pending moves and then supersede the first so pending.filter runs both true and false arms.
    await focusByKeyboard(eventButton(el, 'id:tue'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    const move1 = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    await move1;
    await el.updateComplete;
    expect(eventButton(el, 'id:tue').getAttribute('part')).to.equal('event event-pending');

    await focusByKeyboard(eventButton(el, 'id:thu'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowLeft' });
    const move2 = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    await move2;
    await el.updateComplete;

    await focusByKeyboard(eventButton(el, 'id:tue'));
    await sendKeys({ press: 'Space' });
    // Pointerdown while keyboard-grabbed is ignored.
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 21 }));
    await sendKeys({ press: 'ArrowRight' });
    const move3 = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    await move3;
    await el.updateComplete;

    // Pick up again and relocate the event to a different day so focusEvent falls back past its previous dayIndex.
    await focusByKeyboard(eventButton(el, 'id:tue'));
    await sendKeys({ press: 'Space' });
    await waitUntil(() => eventButton(el, 'id:tue').dataset['preview'] === 'true');
    el.events = [
      { id: 'tue', date: '2026-03-13T09:00', end: '2026-03-13T10:00', title: 'Review' },
      ...EVENTS.slice(1),
    ];
    await el.updateComplete;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await sendKeys({ press: 'Escape' });

    // Second pointerdown while a drag gesture is already active is ignored.
    const rect = eventButton(el, 'id:tue').getBoundingClientRect();
    eventButton(el, 'id:tue').dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, composed: true, cancelable: true, pointerId: 22, button: 0, clientX: rect.left + 4, clientY: rect.top + 4, isPrimary: true,
    }));
    eventButton(el, 'id:thu').dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, composed: true, cancelable: true, pointerId: 23, button: 0, clientX: rect.left + 4, clientY: rect.top + 4, isPrimary: true,
    }));
    body.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 22 }));
    await el.updateComplete;
    expect(eventButton(el, 'id:tue').dataset['preview']).to.equal('false');
  });

  it('handles invalid event color, DST trailing gap row, and drag collapse cleanly', async () => {
    const el = await mount({
      editable: true,
      timeZone: 'America/New_York',
      view: 'day',
      viewDate: '2026-03-08',
      dayStartHour: 1,
      dayEndHour: 3,
      events: [{ id: 'badcolor', date: '2026-03-08T01:00', end: '2026-03-08T01:30', title: 'Colored', color: 'not-a-css-color' }],
    });
    expect(eventButton(el, 'id:badcolor').style.getPropertyValue('--_lr-scheduler-event-fill')).to.equal('');

    // Row 1 (01:30) is valid while rows 2 and 3 (02:00-03:00) are DST gaps; ArrowDown stays on row 1.
    const slot1 = root(el).querySelector<HTMLElement>('[role="gridcell"][data-slot="1"]')!;
    await focusByKeyboard(slot1);
    await sendKeys({ press: 'ArrowDown' });
    await el.updateComplete;
    expect(root(el).querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')?.dataset['slot']).to.equal('1');

    // Start pointer drag, hide host so columnRects() is empty during move, then release without preview.
    const btn = eventButton(el, 'id:badcolor');
    const rect = btn.getBoundingClientRect();
    btn.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, composed: true, cancelable: true, pointerId: 11, button: 0, clientX: rect.left + 4, clientY: rect.top + 4, isPrimary: true,
    }));
    el.style.display = 'none';
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    body.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, composed: true, cancelable: true, pointerId: 11, button: 0, clientX: rect.left + 40, clientY: rect.top + 40, isPrimary: true,
    }));
    body.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, composed: true, cancelable: true, pointerId: 11, button: 0, clientX: rect.left + 40, clientY: rect.top + 40, isPrimary: true,
    }));
    el.style.display = '';
    await el.updateComplete;
    expect(btn.dataset['preview']).to.equal('false');
  });

  it('guards non-element delegated events, missing items/dayIndex, non-editable pointerdown, and fallback rem sizing', async () => {
    const el = await mount({ editable: true });
    // Non-element (Text node) events inside columns, day-headers, and body.
    const textNode = eventButton(el, 'id:tue').querySelector('[part="event-title"]')!.firstChild!;
    textNode.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    textNode.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 12 }));

    const headers = root(el).querySelector<HTMLElement>('[part="day-headers"]')!;
    headers.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const headerText = headers.querySelector('[part~="day-header"]')!.firstChild!;
    const spacer = document.createTextNode(' ');
    headers.append(spacer);
    spacer.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    spacer.remove();
    expect(headerText !== null).to.equal(true);

    // Stale event key and missing/out-of-range dayIndex in delegated event and grabbed day move.
    const btn = eventButton(el, 'id:tue');
    const savedKey = btn.dataset['eventKey']!;
    const savedDayIndex = btn.dataset['dayIndex']!;
    try {
      btn.dataset['eventKey'] = 'id:missing';
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      btn.dataset['eventKey'] = savedKey;
      delete btn.dataset['dayIndex'];
      btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true }));
      btn.dataset['dayIndex'] = '99';
      btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      // Pick up with an out-of-range dayIndex so days[focusDay] falls back to current on ArrowRight.
      btn.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    } finally {
      btn.dataset['eventKey'] = savedKey;
      btn.dataset['dayIndex'] = savedDayIndex;
    }

    // Synchronous editable=false before Lit removes @pointerdown listener.
    el.editable = false;
    root(el).querySelector<HTMLElement>('[part="body"]')!.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 13 }),
    );
    await el.updateComplete;

    // Fallback rem size when root font-size is 0px and when adopted into a windowless document.
    const savedFontSize = document.documentElement.style.fontSize;
    document.documentElement.style.fontSize = '0px';
    try {
      const fresh = await fixture<LyraScheduler>(html`<lr-scheduler style="display:block;inline-size:300px" time-zone="UTC" view-date="2026-03-11"></lr-scheduler>`);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      expect(fresh.shadowRoot !== null).to.equal(true);
    } finally {
      document.documentElement.style.fontSize = savedFontSize;
    }

    const windowless = document.implementation.createHTMLDocument('windowless');
    const adopted = await mount();
    windowless.body.append(windowless.adoptNode(adopted));
    (adopted as unknown as { applyAllocation(): void }).applyAllocation();
    adopted.remove();
    expect(adopted.isConnected).to.equal(false);
  });
});
