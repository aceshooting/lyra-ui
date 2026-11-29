import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-time-input.js';
import type { LyraTimeInput } from './time-input.class.js';

for (const direction of ['ltr', 'rtl']) {
  it(`fits a compact time field's picker to its columns in ${direction} within the available viewport`, async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input dir=${direction} hour-format="24"
      value="08:14" style="inline-size:5rem;--column-width:3rem"></lr-time-input>`);
    await el.show();
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    const columns = Array.from(panel.querySelectorAll<HTMLElement>('[part="column"]'));
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(columns.length).to.equal(2);
    for (const column of columns) expect(column.getBoundingClientRect().width).to.be.closeTo(3 * rem, 1);
    expect(panel.clientWidth).to.be.greaterThan(el.clientWidth);
    expect(panel.scrollWidth).to.be.at.most(panel.clientWidth + 1);
    el.style.setProperty('--column-width', '70vw');
    await el.hide();
    await el.show();
    const bounds = panel.getBoundingClientRect();
    expect(bounds.left).to.be.at.least(-1);
    expect(bounds.right).to.be.at.most(document.documentElement.clientWidth + 1);
    expect(panel.scrollWidth).to.be.greaterThan(panel.clientWidth);
    await el.hide();
  });
}

for (const format of ['12', '24']) {
  it(`reveals every selected ${format}-hour option on open and reopen without moving focus or the outer scroller`, async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div dir="rtl"
      style="position:relative;block-size:320px;overflow:auto;--lr-positioning-strategy:absolute">
      <div style="block-size:600px"></div>
      <lr-time-input hour-format=${format} step="1" value="20:14:57"></lr-time-input>
      <div style="block-size:700px"></div>
    </div>`);
    const el = wrapper.querySelector('lr-time-input')!;
    await el.updateComplete;
    el.scrollIntoView({ block: 'start' });
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="expand-button"]')!;
    await focusByKeyboard(toggle);
    for (const value of ['20:14:57', '09:52:28']) {
      el.value = value;
      await el.updateComplete;
      const before = wrapper.scrollTop;
      const page = window.scrollY;
      const focus = el.shadowRoot!.activeElement;
      await el.show();
      const selected = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="column-item-selected"]'));
      expect(selected.length).to.equal(format === '12' ? 4 : 3);
      for (const option of selected) {
        const column = option.closest<HTMLElement>('[part="column"]')!;
        const box = column.getBoundingClientRect();
        const item = option.getBoundingClientRect();
        expect(item.top, option.dataset['column']).to.be.at.least(box.top - 1);
        expect(item.bottom, option.dataset['column']).to.be.at.most(box.bottom + 1);
      }
      expect(wrapper.scrollTop).to.equal(before);
      expect(window.scrollY).to.equal(page);
      expect(el.shadowRoot!.activeElement === focus).to.equal(true);
      await el.hide();
    }
  });
}
