import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraScheduler } from './scheduler.class.js';
import '../../lr-scheduler.js';

const EVENTS = [{ id: 'thu', date: '2026-03-12T14:00', end: '2026-03-12T15:00', title: 'Planning' }];

function pointer(target: Element, type: string, x: number, y: number) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 9, button: 0, clientX: x, clientY: y, isPrimary: true, pointerType: 'mouse' }));
}

describe('<lr-scheduler> drag click', () => {
  it('stops the click that ends a drag before any listener above the scheduler, and only that one', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 60rem"><lr-scheduler editable time-zone="UTC"
      view-date="2026-03-11" first-day-of-week="mon" .events=${EVENTS}></lr-scheduler></div>`);
    const el = wrapper.querySelector<LyraScheduler>('lr-scheduler')!;
    await el.updateComplete;
    const clicks: EventTarget[] = [];
    wrapper.addEventListener('click', event => clicks.push(event.target!));
    const selects: unknown[] = [];
    el.addEventListener('lr-event-select', event => selects.push(event));
    const button = el.shadowRoot!.querySelector<HTMLElement>('[data-event-key="id:thu"]')!;
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + 4;
    const moved = oneEvent(el, 'lr-event-move-request');
    pointer(button, 'pointerdown', x, y);
    pointer(button, 'pointermove', x, y + 60);
    pointer(button, 'pointerup', x, y + 60);
    await moved;
    // The click a real release synthesises, possibly retargeted to the captured body.
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }));
    expect(clicks, 'the drag click never reaches the page').to.have.length(0);
    expect(selects).to.have.length(0);
    await new Promise(resolve => setTimeout(resolve, 20));
    el.events = [...EVENTS];
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLElement>('[data-event-key="id:thu"]')!.click();
    await waitUntil(() => selects.length === 1, 'a later genuine click selects');
    expect(clicks).to.have.length(1);
  });
});
