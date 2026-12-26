import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import type { LyraScheduler, SchedulerChangeDetail, SchedulerEvent } from './scheduler.class.js';
import '../../lr-scheduler.js';

// 2026-03-09 is a Monday. 2026-03-08 is the spring-forward Sunday in America/New_York (2:00-3:00 is
// skipped); with 30-minute rows from 1:00, rows 2 and 3 of that day are skipped.
const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => String(Date.parse(iso) / DAY_MS);
const root = (el: LyraScheduler) => el.shadowRoot!;
const eventButton = (el: LyraScheduler, key: string) => root(el).querySelector<HTMLElement>(`[data-event-key="${key}"]`);
const activeElement = (el: LyraScheduler) => root(el).activeElement as HTMLElement | null;
const settle = async (el: LyraScheduler) => {
  await new Promise(resolve => setTimeout(resolve, 50));
  await el.updateComplete;
};

async function mount(template: ReturnType<typeof html>): Promise<LyraScheduler> {
  const wrapper = await fixture<HTMLDivElement>(template);
  const el = wrapper.querySelector('lr-scheduler')!;
  await el.updateComplete;
  return el;
}

/** Requests a one-slot event from the focused slot grid and leaves it drawn as pending. */
async function createPending(el: LyraScheduler): Promise<HTMLElement> {
  await focusByKeyboard(root(el).querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')!);
  const created = oneEvent(el, 'lr-event-create-request');
  await sendKeys({ press: 'Enter' });
  await created;
  await el.updateComplete;
  return eventButton(el, 'new:0')!;
}

describe('<lr-scheduler> hardening', () => {
  it('holds a picked-up event that began before the visible week when moved to an earlier day', async () => {
    const events: SchedulerEvent[] = [{ id: 'early', date: '2026-03-08T22:00', end: '2026-03-09T02:00', title: 'Early' }];
    const el = await mount(html`<div style="inline-size: 60rem"><lr-scheduler editable time-zone="UTC" view-date="2026-03-11"
      first-day-of-week="mon" .events=${events}></lr-scheduler></div>`);
    await focusByKeyboard(eventButton(el, 'id:early')!);
    await sendKeys({ press: 'Space' });
    await waitUntil(() => eventButton(el, 'id:early')?.dataset['preview'] === 'true');
    await sendKeys({ press: 'ArrowLeft' });
    await el.updateComplete;
    expect(activeElement(el)?.dataset['dayIndex']).to.equal('0');
    await sendKeys({ press: 'ArrowRight' });
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    expect((await moved as CustomEvent<SchedulerChangeDetail>).detail.start.toISOString()).to.equal('2026-03-09T22:00:00.000Z');
  });

  it('leaves a pending new event unpicked by Space, so later events stay selectable', async () => {
    const events: SchedulerEvent[] = [{ id: 'standup', date: '2026-03-10T09:00', end: '2026-03-10T09:30', title: 'Standup' }];
    const el = await mount(html`<div style="inline-size: 60rem"><lr-scheduler editable time-zone="UTC" view-date="2026-03-10"
      first-day-of-week="mon" day-start-hour="8" day-end-hour="12" .events=${events}></lr-scheduler></div>`);
    const pending = await createPending(el);
    expect(pending.dataset['pending']).to.equal('true');
    await focusByKeyboard(pending);
    await sendKeys({ press: 'Space' });
    await settle(el);
    const selected = oneEvent(el, 'lr-event-select');
    eventButton(el, 'id:standup')!.click();
    const { detail } = await selected as CustomEvent<{ event: SchedulerEvent }>;
    expect(detail.event).to.equal(events[0]);
  });

  it('keeps a picked-up event inside the visible hours instead of dropping the pick-up', async () => {
    const events: SchedulerEvent[] = [{ id: 'late', date: '2026-03-10T10:30', end: '2026-03-10T11:00', title: 'Late' }];
    const el = await mount(html`<div style="inline-size: 60rem"><lr-scheduler editable time-zone="UTC" view-date="2026-03-10"
      first-day-of-week="mon" day-start-hour="9" day-end-hour="11" .events=${events}></lr-scheduler></div>`);
    await focusByKeyboard(eventButton(el, 'id:late')!);
    await sendKeys({ press: 'Space' });
    await waitUntil(() => eventButton(el, 'id:late')?.dataset['preview'] === 'true');
    await sendKeys({ press: 'ArrowDown' });
    await settle(el);
    expect([activeElement(el)?.dataset['eventKey'], eventButton(el, 'id:late')?.dataset['preview']]).to.deep.equal(['id:late', 'true']);
    await sendKeys({ press: 'ArrowUp' });
    await settle(el);
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    const { detail } = await moved as CustomEvent<SchedulerChangeDetail>;
    expect(detail.start.toISOString()).to.equal('2026-03-10T10:00:00.000Z');
  });

  it('shows the next day when a picked-up event crosses midnight in the collapsed layout', async () => {
    const events: SchedulerEvent[] = [{ id: 'night', date: '2026-03-10T23:30', end: '2026-03-11T00:00', title: 'Night' }];
    const el = await mount(html`<div style="inline-size: 320px"><lr-scheduler editable time-zone="UTC" view-date="2026-03-10"
      first-day-of-week="mon" .events=${events}></lr-scheduler></div>`);
    await waitUntil(() => root(el).querySelector('[part~="day-header"][aria-pressed]') !== null, 'collapsed layout');
    await focusByKeyboard(eventButton(el, 'id:night')!);
    await sendKeys({ press: 'Space' });
    await waitUntil(() => eventButton(el, 'id:night')?.dataset['preview'] === 'true');
    await sendKeys({ press: 'ArrowDown' });
    await settle(el);
    const active = activeElement(el);
    expect([active?.dataset['eventKey'], active?.dataset['dayIndex'], active?.dataset['preview']]).to.deep.equal(['id:night', '2', 'true']);
    expect(root(el).querySelector(`[part~="day-header"][data-day="${dayNumber('2026-03-11')}"]`)!.getAttribute('aria-pressed')).to.equal('true');
    const moved = oneEvent(el, 'lr-event-move-request');
    await sendKeys({ press: 'Enter' });
    const { detail } = await moved as CustomEvent<SchedulerChangeDetail>;
    expect(detail.start.toISOString()).to.equal('2026-03-11T00:00:00.000Z');
  });

  describe('daylight-saving gaps in the slot grid', () => {
    const springForward = () => mount(html`<div style="inline-size: 60rem"><lr-scheduler editable time-zone="America/New_York"
      view-date="2026-03-07" first-day-of-week="mon" day-start-hour="1" day-end-hour="3"></lr-scheduler></div>`);
    const stop = (el: LyraScheduler) => root(el).querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')!;

    it('never rests the tab stop on a skipped slot', async () => {
      const el = await mount(html`<div style="inline-size: 60rem"><lr-scheduler editable time-zone="America/New_York"
        view="day" view-date="2026-03-08" day-start-hour="2" day-end-hour="5"></lr-scheduler></div>`);
      expect([stop(el).dataset['slot'], stop(el).getAttribute('aria-disabled')]).to.deep.equal(['2', null]);
    });

    it('moves across days and day headers to the nearest available slot', async () => {
      const el = await springForward();
      await focusByKeyboard(stop(el));
      for (let index = 0; index < 3; index += 1) await sendKeys({ press: 'ArrowDown' });
      await waitUntil(() => activeElement(el)?.dataset['slot'] === '3');
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(() => activeElement(el)?.dataset['day'] === dayNumber('2026-03-08'));
      expect([activeElement(el)!.dataset['slot'], activeElement(el)!.getAttribute('aria-disabled')]).to.deep.equal(['1', null]);

      await sendKeys({ press: 'ArrowLeft' });
      for (let index = 0; index < 2; index += 1) await sendKeys({ press: 'ArrowDown' });
      await waitUntil(() => activeElement(el)?.dataset['slot'] === '3');
      root(el).querySelector<HTMLButtonElement>(`[part~="day-header"][data-day="${dayNumber('2026-03-08')}"]`)!.click();
      await el.updateComplete;
      expect([stop(el).dataset['day'], stop(el).dataset['slot'], stop(el).getAttribute('aria-disabled')])
        .to.deep.equal([dayNumber('2026-03-08'), '1', null]);
    });

    it('paints no hover fill or pointer affordance on a skipped slot', async () => {
      const el = await springForward();
      const gap = root(el).querySelector<HTMLElement>(`[role="gridcell"][data-day="${dayNumber('2026-03-08')}"][data-slot="3"]`)!;
      expect(gap.getAttribute('aria-disabled')).to.equal('true');
      const resting = getComputedStyle(gap).backgroundColor;
      try {
        await hoverUntilMatched(gap, 'the skipped slot never matched :hover');
        expect([getComputedStyle(gap).backgroundColor, getComputedStyle(gap).cursor]).to.deep.equal([resting, 'default']);
      } finally {
        await resetMouse();
      }
    });
  });

  it('falls back to the localized name for a whitespace-only aria-label or accessibleLabel', async () => {
    const attribute = await mount(html`<div><lr-scheduler aria-label="   " time-zone="UTC" view-date="2026-03-10"></lr-scheduler></div>`);
    expect(root(attribute).querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Scheduler');
    const property = await mount(html`<div><lr-scheduler .accessibleLabel=${'  '} time-zone="UTC" view-date="2026-03-10"></lr-scheduler></div>`);
    expect(root(property).querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Scheduler');
  });

  it('retitles a pending new event when its localized default changes', async () => {
    const el = await mount(html`<div style="inline-size: 60rem"><lr-scheduler editable time-zone="UTC" view-date="2026-03-10"
      first-day-of-week="mon" day-start-hour="8" day-end-hour="12"></lr-scheduler></div>`);
    const pending = await createPending(el);
    expect(pending.querySelector('[part="event-title"]')!.textContent).to.equal('New event');
    el.strings = { schedulerNewEvent: 'Draft booking' };
    await el.updateComplete;
    expect(eventButton(el, 'new:0')!.querySelector('[part="event-title"]')!.textContent).to.equal('Draft booking');
  });

  describe('slot grid tab stop', () => {
    const stops = (el: LyraScheduler) => [...root(el).querySelectorAll<HTMLElement>('[role="gridcell"][tabindex="0"]')]
      .map(cell => `${cell.dataset['day']}:${cell.dataset['slot']}:${cell.getAttribute('aria-disabled') ?? 'open'}`);
    const slotCell = (el: LyraScheduler, iso: string, slot: number) =>
      root(el).querySelector<HTMLElement>(`[role="gridcell"][data-day="${dayNumber(iso)}"][data-slot="${slot}"]`)!;
    const spring = async () => mount(html`<div style="inline-size: 60rem"><lr-scheduler editable view="day" time-zone="UTC" view-date="2026-03-08"
      day-start-hour="1" day-end-hour="6"></lr-scheduler></div>`);

    it('leaves a slot the new time zone skips', async () => {
      const el = await spring();
      await focusByKeyboard(slotCell(el, '2026-03-08', 2));
      await el.updateComplete;
      expect(stops(el)).to.deep.equal([`${dayNumber('2026-03-08')}:2:open`]);
      el.timeZone = 'America/New_York';
      await el.updateComplete;
      expect(slotCell(el, '2026-03-08', 2).getAttribute('aria-disabled')).to.equal('true');
      expect(stops(el)).to.deep.equal([`${dayNumber('2026-03-08')}:1:open`]);
    });

    it('stays inside a shortened day range', async () => {
      const el = await spring();
      await focusByKeyboard(slotCell(el, '2026-03-08', 9));
      await el.updateComplete;
      el.dayEndHour = 3;
      await el.updateComplete;
      expect(stops(el)).to.deep.equal([`${dayNumber('2026-03-08')}:3:open`]);
    });

    it('does not move onto a skipped slot that takes focus', async () => {
      const el = await spring();
      el.timeZone = 'America/New_York';
      await el.updateComplete;
      expect(stops(el)).to.deep.equal([`${dayNumber('2026-03-08')}:0:open`]);
      await focusByKeyboard(slotCell(el, '2026-03-08', 3));
      await el.updateComplete;
      expect(stops(el)).to.deep.equal([`${dayNumber('2026-03-08')}:0:open`]);
    });
  });

  describe('allocation', () => {
    const pressed = (el: LyraScheduler) => [...root(el).querySelectorAll('[part~="day-header"][aria-pressed]')].length;

    for (const [name, replacement] of [
      ['is missing', undefined],
      ['cannot be constructed', class { constructor() { throw new Error('blocked'); } }],
    ] as const) {
      it(`follows the window when ResizeObserver ${name}`, async () => {
        const original = window.ResizeObserver;
        window.ResizeObserver = replacement as unknown as typeof ResizeObserver;
        try {
          const el = await mount(html`<div style="inline-size: 20rem"><lr-scheduler time-zone="UTC" view-date="2026-03-10"
            first-day-of-week="mon"></lr-scheduler></div>`);
          await settle(el);
          expect(pressed(el)).to.equal(7);
          el.parentElement!.style.inlineSize = '60rem';
          window.dispatchEvent(new Event('resize'));
          await el.updateComplete;
          expect(pressed(el)).to.equal(0);
        } finally {
          window.ResizeObserver = original;
        }
      });
    }

    it('scrolls to the business hours once shown when ResizeObserver is missing', async () => {
      const original = window.ResizeObserver;
      window.ResizeObserver = undefined as unknown as typeof ResizeObserver;
      try {
        const el = await mount(html`<div style="display: none; inline-size: 60rem"><lr-scheduler time-zone="UTC" view-date="2026-03-10"
          style="--lr-scheduler-body-max-block-size: 10rem"></lr-scheduler></div>`);
        el.parentElement!.style.display = 'block';
        window.dispatchEvent(new Event('resize'));
        expect(root(el).querySelector('[part~="body"]')!.scrollTop).to.be.greaterThan(0);
      } finally {
        window.ResizeObserver = original;
      }
    });

    it('turns the day headers into toggles when the root font size collapses a fixed-size scheduler', async () => {
      const size = document.documentElement.style.fontSize;
      // A fixed block size too: a host that grows with its text is observed through its own box.
      const el = await mount(html`<div style="inline-size: 600px"><lr-scheduler time-zone="UTC" view-date="2026-03-10"
        first-day-of-week="mon" style="block-size: 600px; overflow: hidden"></lr-scheduler></div>`);
      await settle(el);
      expect(pressed(el)).to.equal(0);
      try {
        document.documentElement.style.fontSize = '32px';
        await waitUntil(() => pressed(el) === 7, 'the collapsed day headers never became toggles');
      } finally {
        document.documentElement.style.fontSize = size;
      }
      await waitUntil(() => pressed(el) === 0, 'the headers stayed toggles');
    });
  });

  describe('forced colors', () => {
    async function withForcedColors(run: () => Promise<void>): Promise<void> {
      try {
        await setForcedColors('active');
      } catch {
        return;
      }
      try {
        if (!matchMedia('(forced-colors: active)').matches) return;
        await run();
      } finally {
        await resetMouse();
        await setForcedColors('none');
      }
    }

    it('outlines only the collapsed layout\'s shown-day toggle', async () => {
      const el = await mount(html`<div style="inline-size: 60rem"><lr-scheduler time-zone="UTC" view-date="2026-03-10"
        first-day-of-week="mon"></lr-scheduler></div>`);
      await withForcedColors(async () => {
        const active = root(el).querySelector<HTMLElement>('[part~="day-header-active"]')!;
        expect(getComputedStyle(active).outlineStyle).to.equal('none');
      });
    });

    for (const part of ['previous-button', 'day-header', 'all-day-limit'] as const) {
      it(`gives ${part} a hover indicator that survives the forced palette`, async () => {
        const events: SchedulerEvent[] = Array.from({ length: 5 }, (_, index) => ({ id: `all-${index}`, date: '2026-03-10', title: `All ${index}` }));
        const el = await mount(html`<div style="inline-size: 60rem"><lr-scheduler time-zone="UTC" view-date="2026-03-10"
          first-day-of-week="mon" .events=${events}></lr-scheduler></div>`);
        await withForcedColors(async () => {
          const target = root(el).querySelector<HTMLElement>(`[part~="${part}"]:not([part~="day-header-active"])`)!;
          expect(getComputedStyle(target).outlineStyle).to.equal('none');
          await hoverUntilMatched(target, `${part} never matched :hover`);
          expect(getComputedStyle(target).outlineStyle).to.not.equal('none');
        });
      });
    }
  });

  it('emits no hit-area policy Comment nodes in editable week view and delegates day-header selection', async () => {
    const events: SchedulerEvent[] = [
      { id: 'all-1', date: '2026-03-10', title: 'All day' },
      { id: 'timed-1', date: '2026-03-10T09:00:00Z', end: '2026-03-10T10:00:00Z', title: 'Standup' },
    ];
    const el = await mount(html`<div style="inline-size: 60rem"><lr-scheduler editable time-zone="UTC"
      view-date="2026-03-10" first-day-of-week="mon" .events=${events}></lr-scheduler></div>`);
    const walker = document.createTreeWalker(root(el), NodeFilter.SHOW_COMMENT);
    const leakedComments: string[] = [];
    let current = walker.nextNode();
    while (current) {
      const text = current.nodeValue ?? '';
      if (text.includes('hit-area-exempt')) leakedComments.push(text);
      current = walker.nextNode();
    }
    expect(leakedComments).to.deep.equal([]);

    const headers = [...root(el).querySelectorAll<HTMLButtonElement>('[part~="day-header"]')];
    expect(headers).to.have.length(7);
    headers[3]!.click();
    await el.updateComplete;
    expect(headers[3]!.getAttribute('data-active')).to.equal('true');
    expect(headers[3]!.getAttribute('part')).to.include('day-header-active');
  });
});
