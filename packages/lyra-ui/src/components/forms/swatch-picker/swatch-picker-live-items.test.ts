import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-swatch-picker.js';
import type { LyraSwatchPicker, SwatchPickerItem } from './swatch-picker.class.js';

const green = { value: 'green', color: 'rgb(0, 128, 0)', label: 'Green' };

it('contains throwing item indices and fields while retaining a usable later swatch', async () => {
  const badField = { value: 'bad', get color(): string { throw new Error('unavailable color'); }, label: 'Bad' };
  const items: SwatchPickerItem[] = [green, badField, green];
  Object.defineProperty(items, '0', { get() { throw new Error('unavailable row'); } });
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Palette"></lr-swatch-picker>`);
  expect(() => { el.items = items; }).not.to.throw();
  await el.updateComplete;
  expect(el.items.map(item => item.value)).to.deep.equal(['green']);
  const swatch = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!;
  expect(swatch.getAttribute('aria-label')).to.equal('Green');
  await focusByKeyboard(swatch);
  swatch.click();
  expect(el.value).to.equal('green');
  await expect(el).to.be.accessible();
});

it('releases a removed focused palette and restores one tab stop when items return', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker .items=${[green]} aria-label="Palette"></lr-swatch-picker>`);
  const swatch = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!;
  await focusByKeyboard(swatch);
  let changes = 0;
  el.addEventListener('lr-change', () => { changes += 1; });
  el.items = [];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part~="swatch"]').length).to.equal(0);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  el.items = [green];
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="swatch"][tabindex="0"]').length === 1);
  expect(changes).to.equal(0);
});

it('ignores a same-array items assignment and takes a new array', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Palette"></lr-swatch-picker>`);
  const source: SwatchPickerItem[] = [green];
  el.items = source;
  const first = el.items;
  source.push({ value: 'blue', color: 'rgb(0, 0, 255)', label: 'Blue' });
  el.items = source;
  el.items = first;
  expect(el.items === first).to.equal(true);
  expect(el.items.length).to.equal(1);
  el.items = [...source];
  expect(el.items.length).to.equal(2);
});

it('re-reads a mutated item object when a new array is assigned', async () => {
  const item = { value: 'green', color: 'rgb(0, 128, 0)', label: 'Green', disabled: false };
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Palette" .items=${[item]}></lr-swatch-picker>`);
  item.label = 'Forest';
  item.disabled = true;
  el.items = [item];
  await el.updateComplete;
  expect(el.items[0]!.label).to.equal('Forest');
  expect(el.items[0]!.disabled).to.equal(true);
  const swatch = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!;
  expect(swatch.getAttribute('aria-label')).to.equal('Forest');
  expect(swatch.disabled).to.equal(true);
});

it('keeps a nested items assignment made by an item getter', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Palette"></lr-swatch-picker>`);
  const inner: SwatchPickerItem[] = [{ value: 'blue', color: 'rgb(0, 0, 255)', label: 'Blue' }];
  let reentered = false;
  const outer: SwatchPickerItem[] = [{
    value: 'green',
    color: 'rgb(0, 128, 0)',
    get label(): string {
      if (!reentered) {
        reentered = true;
        el.items = inner;
      }
      return 'Green';
    },
  }];
  el.items = outer;
  await el.updateComplete;
  expect(el.items.map((item) => item.value)).to.deep.equal(['blue']);
  el.items = outer;
  expect(el.items.map((item) => item.value), 'the outer array is still assignable').to.deep.equal(['green']);
});

it('reports no activation when a change-request listener disables the picker during a duplicate switch', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Palette" value="red" .items=${[
    { value: 'red', color: '#d1242f', label: 'Red' },
    { value: 'red', color: '#cf222e', label: 'Brick' },
  ]}></lr-swatch-picker>`);
  const log: string[] = [];
  el.addEventListener('lr-change-request', () => { el.disabled = true; });
  for (const name of ['lr-change', 'lr-activate']) el.addEventListener(name, () => log.push(name));
  const radios = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="radio"]');
  radios[1]!.click();
  await el.updateComplete;
  expect(log).to.deep.equal([]);
  expect([...radios].map((radio) => radio.getAttribute('aria-checked'))).to.deep.equal(['true', 'false']);
});

it('reports no activation when a change-request listener removes the proposed swatch', async () => {
  const items: SwatchPickerItem[] = [
    { value: 'red', color: '#d1242f', label: 'Red' },
    { value: 'blue', color: '#0969da', label: 'Blue' },
  ];
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Palette" value="red" .items=${items}></lr-swatch-picker>`);
  const log: string[] = [];
  el.addEventListener('lr-change-request', () => {
    el.items = [items[0]!];
    el.value = 'blue';
  });
  for (const name of ['lr-change', 'lr-activate']) el.addEventListener(name, () => log.push(name));
  el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="radio"]')[1]!.click();
  await el.updateComplete;
  expect(log).to.deep.equal([]);
});
