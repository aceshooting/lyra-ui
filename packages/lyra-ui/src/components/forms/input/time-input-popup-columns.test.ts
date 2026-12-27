import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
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
      style="position:relative;transform:scale(0.65);transform-origin:top left;block-size:320px;overflow:auto;--lr-positioning-strategy:absolute">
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

it('preserves browser shortcuts in the picker wheel and keeps unmodified and Shift navigation', async () => {
  const input = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="08:14"></lr-time-input>`);
  await input.show();
  const root = input.shadowRoot!;
  const minute = root.querySelector<HTMLButtonElement>('[data-column="minute"][data-value="14"]')!;
  await focusByKeyboard(minute);
  const column = minute.closest<HTMLElement>('[part="column"]')!;
  const initialScroll = column.scrollTop;
  let inputEvents = 0;
  let changeEvents = 0;
  input.addEventListener('lr-input', () => { inputEvents += 1; });
  input.addEventListener('lr-change', () => { changeEvents += 1; });

  for (const [description, init] of [
    ['already canceled', {}],
    ['Alt', { altKey: true }],
    ['Ctrl', { ctrlKey: true }],
    ['Meta', { metaKey: true }],
    ['composing', { isComposing: true }],
    ['legacy composing', { keyCode: 229 }],
  ] as const) {
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true, ...init });
    const canceled = description === 'already canceled';
    if (canceled) event.preventDefault();
    minute.dispatchEvent(event);
    expect(event.defaultPrevented, description).to.equal(canceled);
    expect(root.activeElement === minute, description).to.equal(true);
    expect(minute.tabIndex, description).to.equal(0);
    expect(column.scrollTop, description).to.equal(initialScroll);
  }

  for (const [press, value] of [
    ['ArrowDown', '15'], ['Shift+ArrowDown', '16'], ['ArrowUp', '15'], ['Home', '0'], ['End', '59'],
  ] as const) {
    await sendKeys({ press });
    const active = root.activeElement as HTMLElement | null;
    expect(active?.dataset['value'], press).to.equal(value);
    expect(active?.tabIndex, press).to.equal(0);
  }
  expect(minute.getAttribute('aria-selected')).to.equal('true');
  expect(input.value).to.equal('08:14');
  expect(inputEvents).to.equal(0);
  expect(changeEvents).to.equal(0);
  await input.hide();
});

it('reveals wheel keyboard destinations inside the column without scrolling an outer scrollport', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div
    style="position:relative;block-size:240px;overflow:auto;--lr-positioning-strategy:absolute">
    <div style="block-size:480px"></div>
    <lr-time-input hour-format="24" value="08:14"></lr-time-input>
    <div style="block-size:600px"></div>
  </div>`);
  const input = wrapper.querySelector('lr-time-input')!;
  input.scrollIntoView({ block: 'center' });
  await input.show();
  const current = input.shadowRoot!.querySelector<HTMLButtonElement>('[data-column="minute"][data-value="14"]')!;
  await focusByKeyboard(current);
  const column = current.closest<HTMLElement>('[part="column"]')!;
  wrapper.scrollTop += column.getBoundingClientRect().top - wrapper.getBoundingClientRect().top + 36;
  expect(column.getBoundingClientRect().top).to.be.below(wrapper.getBoundingClientRect().top);
  const outerPosition = wrapper.scrollTop;
  const pagePosition = window.scrollY;

  // Dispatch before the positioner responds to the scroll and relocates its clipped popup.
  current.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));

  const first = input.shadowRoot!.querySelector<HTMLButtonElement>('[data-column="minute"][data-value="0"]')!;
  expect(input.shadowRoot!.activeElement === first).to.equal(true);
  expect(first.getBoundingClientRect().top).to.be.at.least(column.getBoundingClientRect().top - 1);
  expect(wrapper.scrollTop).to.equal(outerPosition);
  expect(window.scrollY).to.equal(pagePosition);
  await input.hide();
});

it('projects a bounded seconds grid once and reuses it on a chrome-only update', async () => {
  const input = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="12" step="1"
    min="00:00:01" max="23:59:58" value="08:14:30"></lr-time-input>`);
  const cache = (input as unknown as { pickerColumnCache: { gridIndex(...grid: unknown[]): unknown; index: unknown } }).pickerColumnCache;
  const original = cache.gridIndex.bind(cache);
  let calls = 0;
  cache.gridIndex = (...grid) => {
    calls += 1;
    return original(...grid);
  };
  await input.show();
  expect(calls).to.equal(1);
  const { index } = cache;

  input.label = 'Choose a time';
  await input.updateComplete;

  expect(calls).to.equal(1);
  input.value = '08:14:31';
  await input.updateComplete;
  expect(calls, 'another value projects the columns again').to.equal(2);
  expect(cache.index === index, 'from the same grid').to.equal(true);
  const options = (column: string) => input.shadowRoot!
    .querySelectorAll(`[data-column="${column}"][role="option"]`).length;
  expect([options('hour'), options('minute'), options('second'), options('dayPeriod')])
    .to.deep.equal([12, 60, 60, 2]);
  await input.hide();
});

it('opens the picker only on an available Alt+ArrowDown shortcut', async () => {
  const input = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="08:14"></lr-time-input>`);
  const root = input.shadowRoot!;
  const field = root.querySelector<HTMLElement>('[data-segment="hour"]')!;
  await focusByKeyboard(field);
  let shows = 0;
  input.addEventListener('lr-show', () => { shows += 1; });
  for (const [description, init] of [
    ['already canceled', {}],
    ['composing', { isComposing: true }],
    ['legacy composing', { keyCode: 229 }],
    ['Ctrl+Alt', { ctrlKey: true }],
    ['Meta+Alt', { metaKey: true }],
  ] as const) {
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true, ...init,
    });
    const canceled = description === 'already canceled';
    if (canceled) event.preventDefault();
    field.dispatchEvent(event);
    await input.updateComplete;
    expect(event.defaultPrevented, description).to.equal(canceled);
    expect(input.open, description).to.equal(false);
    expect(shows, description).to.equal(0);
    expect(root.activeElement === field, description).to.equal(true);
  }

  for (const press of ['Alt+ArrowDown', 'Alt+Shift+ArrowDown']) {
    const opened = oneEvent(input, 'lr-after-show');
    await sendKeys({ press });
    await opened;
    expect(input.open, press).to.equal(true);
    expect(root.activeElement === field, press).to.equal(true);
    await input.hide();
  }
  expect(shows).to.equal(2);
  expect(input.value).to.equal('08:14');
});

it('roves between AM and PM and commits only when the focused period is activated', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <lr-time-input name="meeting" hour-format="12" value="00:14"></lr-time-input>
  </form>`);
  const el = form.querySelector('lr-time-input')!;
  await el.show();
  const am = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-column="dayPeriod"][data-value="am"]')!;
  const pm = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-column="dayPeriod"][data-value="pm"]')!;
  await focusByKeyboard(am);
  const changes: string[] = [];
  el.addEventListener('lr-change', event => changes.push(event.detail.value));
  await sendKeys({ press: 'End' });
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === pm).to.equal(true);
  expect([am.tabIndex, pm.tabIndex]).to.deep.equal([-1, 0]);
  expect(am.getAttribute('aria-selected')).to.equal('true');
  expect(new FormData(form).get('meeting')).to.equal('00:14');
  expect(changes).to.deep.equal([]);

  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.value).to.equal('12:14');
  expect(new FormData(form).get('meeting')).to.equal('12:14');
  expect(changes).to.deep.equal(['12:14']);
  expect(el.shadowRoot!.activeElement?.getAttribute('data-segment')).to.equal('dayPeriod');
});
