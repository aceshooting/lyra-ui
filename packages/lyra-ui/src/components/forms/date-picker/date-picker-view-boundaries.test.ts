import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-date-picker.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';

const part = (el: LyraDatePicker, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
const key = (target: Element, name: string): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};
const rovingItem = (el: LyraDatePicker): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>('[data-view-start][tabindex="0"]');
const viewGrid = (el: LyraDatePicker): Element => part(el, 'view-grid');

describe('lr-date-picker view boundaries', () => {
  it('moves from the current period when the key comes from the grid itself', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-15" view="months"></lr-date-picker>`);
    key(viewGrid(el), 'ArrowRight');
    await el.updateComplete;
    expect(rovingItem(el)?.dataset['viewStart']).to.equal('2026-08-01');
  });

  it('stays put for Home, End and arrows when every period is unavailable', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker view="months" today="2026-07-15"
      disabled-days-of-week="sun mon tue wed thu fri sat"></lr-date-picker>`);
    let moves = 0;
    el.addEventListener('lr-view-change', () => { moves++; });
    const item = el.shadowRoot!.querySelector('[data-view-start]')!;
    const first = (item as HTMLElement).dataset['viewStart'];
    for (const name of ['Home', 'End', 'ArrowRight', 'ArrowUp']) expect(key(item, name).defaultPrevented, name).to.equal(true);
    expect(key(viewGrid(el), 'ArrowRight').defaultPrevented).to.equal(false);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-view-start]')!.dataset['viewStart']).to.equal(first);
    expect(moves).to.equal(0);
    // Zooming out still works, from the visible page.
    part(el, 'title').click();
    await el.updateComplete;
    expect(el.view).to.equal('years');
    expect(moves).to.equal(1);
  });

  it('stays on the day when no day of the previous month or before the current one is enabled', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-15" min="2026-07-15"></lr-date-picker>`);
    key(el.shadowRoot!.querySelector('[data-date="2026-07-15"]')!, 'PageUp');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="day"][tabindex="0"]')!.dataset['date']).to.equal('2026-07-15');
  });

  it('re-selecting the shown view through a drill-down reports no view change', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-15" view="decades"></lr-date-picker>`);
    let moves = 0;
    el.addEventListener('lr-view-change', () => { moves++; });
    part(el, 'title').click();
    await el.updateComplete;
    expect(el.view).to.equal('decades');
    expect(moves).to.equal(0);
  });

  it('restores both caption selects when a pick cannot move the view', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-15" caption-layout="dropdown"></lr-date-picker>`);
    const [month, year] = [...el.shadowRoot!.querySelectorAll('select')];
    for (const [select, shown] of [[month!, '6'], [year!, '2026']] as const) {
      const blank = document.createElement('option');
      blank.value = 'none';
      select.append(blank);
      select.value = 'none';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      expect(select.value).to.equal(shown);
      blank.remove();
    }
    expect(el.value).to.equal('2026-07-15');
  });

  it('clears a whole-week preview when the pointer leaves the week number', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="week" with-week-numbers today="2026-07-15"></lr-date-picker>`);
    const weekNumber = el.shadowRoot!.querySelector<HTMLElement>('[part="weeknumber"][data-selectable]')!;
    const previewed = (): number => el.shadowRoot!.querySelectorAll('[part~="day-range-preview"]').length;
    const resting = previewed();
    weekNumber.dispatchEvent(new PointerEvent('pointerenter'));
    await el.updateComplete;
    expect(previewed()).to.be.greaterThan(resting);
    weekNumber.dispatchEvent(new PointerEvent('pointerleave'));
    await el.updateComplete;
    expect(previewed()).to.equal(resting);
  });
});
