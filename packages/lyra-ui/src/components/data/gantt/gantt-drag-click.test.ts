import { expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { TASKS, bar, mountGantt } from '../../../../test/gantt-fixtures.js';

function pointer(target: Element, type: string, x: number, y: number) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 7, button: 0, clientX: x, clientY: y, isPrimary: true, pointerType: 'mouse' }));
}

describe('<lr-gantt> drag click', () => {
  it('stops the click that ends a drag before a listener above the chart', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS}></lr-gantt>`);
    const host = el.parentElement!;
    const clicks: Event[] = [];
    host.addEventListener('click', event => clicks.push(event));
    const selects: Event[] = [];
    el.addEventListener('lr-task-select', event => selects.push(event));
    const spec = bar(el, 'spec')!;
    const rect = spec.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2);
    const y = Math.round(rect.top + rect.height / 2);
    const unit = parseFloat(getComputedStyle(el).fontSize) * 2.5;
    const moved = oneEvent(el, 'lr-task-move-request');
    pointer(spec, 'pointerdown', x, y);
    pointer(spec, 'pointermove', x + Math.round(unit * 2), y);
    pointer(spec, 'pointerup', x + Math.round(unit * 2), y);
    await moved;
    bar(el, 'spec')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }));
    expect(clicks).to.have.length(0);
    expect(selects).to.have.length(0);
    await new Promise(resolve => setTimeout(resolve, 20));
    bar(el, 'review')!.click();
    await waitUntil(() => selects.length === 1);
    expect(clicks).to.have.length(1);
  });
});
