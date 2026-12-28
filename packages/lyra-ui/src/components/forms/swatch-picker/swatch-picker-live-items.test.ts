import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-swatch-picker.js';
import type { LyraSwatchPicker, SwatchPickerItem } from './swatch-picker.class.js';

const green = { value: 'green', color: 'rgb(0, 128, 0)', label: 'Green' };

for (const type of ['click', 'keydown']) {
  it(`ignores a removed swatch when a capture listener replaces the palette during ${type}`, async () => {
    const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker .items=${[green]} aria-label="Palette"></lr-swatch-picker>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!;
    await focusByKeyboard(button);
    const events: string[] = [];
    for (const name of ['lr-change-request', 'lr-change', 'lr-activate']) el.addEventListener(name, () => events.push(name));
    el.addEventListener(type, () => { el.items = [{ value: 'blue', color: 'blue', label: 'Blue' }]; }, { capture: true });
    if (type === 'click') button.click();
    else button.dispatchEvent(new KeyboardEvent(type, { key: 'ArrowRight', bubbles: true, composed: true }));
    expect(el.items[0]?.value).to.equal('blue');
    expect(el.value).to.equal(null);
    expect(events).to.deep.equal([]);
  });
}

it('forwards host focus and clicks to a replacement palette without reviving stale actions', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><button>Outside</button>
    <lr-swatch-picker .items=${[green]} aria-label="Palette"></lr-swatch-picker></div>`);
  const el = wrapper.querySelector('lr-swatch-picker')!;
  const outside = wrapper.querySelector('button')!;
  await focusByKeyboard(outside);
  const activations: string[] = [];
  el.addEventListener('lr-activate', event => activations.push(event.detail.value));
  el.items = [{ value: 'blue', color: 'blue', label: 'Blue' }];
  el.focus({ preventScroll: true });
  el.click();
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('data-value')).to.equal('blue');
  expect(el.value).to.equal('blue');
  expect(activations).to.deep.equal(['blue']);

  el.items = [green];
  el.focus();
  outside.focus();
  await el.updateComplete;
  expect(document.activeElement === outside).to.equal(true);
  for (const cancel of ['disable', 'remove']) {
    el.items = [{ ...green, label: cancel }];
    el.click();
    if (cancel === 'disable') el.disabled = true;
    else { el.remove(); wrapper.append(el); }
    await el.updateComplete;
    el.disabled = false;
  }
  expect(activations).to.deep.equal(['blue']);
});

it('activates the rendered occurrence when duplicate values reorder before rendering', async () => {
  const lime = { ...green, color: 'lime', label: 'Lime' };
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker .items=${[green, lime]} aria-label="Palette"></lr-swatch-picker>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!;
  el.items = [lime, green];
  button.click();
  await el.updateComplete;
  expect(el.value).to.equal('green');
  expect(button.getAttribute('aria-checked')).to.equal('true');
});

it('starts arrow navigation at the surviving focused occurrence during a reorder', async () => {
  const blue = { value: 'blue', color: 'blue', label: 'Blue' };
  const red = { value: 'red', color: 'red', label: 'Red' };
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker .items=${[green, blue, red]} aria-label="Palette"></lr-swatch-picker>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!;
  await focusByKeyboard(button);
  el.items = [red, green, blue];
  button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(el.value).to.equal('blue');
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('data-value') === 'blue');
});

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

it('treats a sparse hole as no swatch even when the array inherits an entry there', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Palette"></lr-swatch-picker>`);
  const items: SwatchPickerItem[] = new Array<SwatchPickerItem>(2);
  items[1] = green;
  const inherited = Object.create(Array.prototype) as Record<number, SwatchPickerItem>;
  inherited[0] = { value: 'inherited', color: 'rgb(1, 2, 3)', label: 'Inherited' };
  Object.setPrototypeOf(items, inherited);
  el.items = items;
  await el.updateComplete;
  expect(el.items.map((item) => item.value)).to.deep.equal(['green']);
  expect(el.shadowRoot!.querySelectorAll('[part~="swatch"]').length).to.equal(1);
});

it('stops reading an array once one of its getters assigned items again', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Palette"></lr-swatch-picker>`);
  const outer: SwatchPickerItem[] = [green, green];
  let later = 0;
  Object.defineProperty(outer, '0', { get() { el.items = [green]; return green; } });
  Object.defineProperty(outer, '1', { get() { later += 1; return green; } });
  el.items = outer;
  expect(el.items.length).to.equal(1);
  expect(later).to.equal(0);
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

for (const [name, label] of [['invalid', () => ''], ['throwing', () => { throw new Error('unavailable label'); }]] as const) {
  it(`stops reading rows once an ${name} field getter assigned items again`, async () => {
    const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Palette"></lr-swatch-picker>`);
    let later = 0;
    el.items = [
      { value: 'bad', color: 'red', get label(): string { el.items = [green]; return label(); } },
      { get value(): string { later += 1; return 'later'; }, color: 'red', label: 'Later' },
    ];
    expect(el.items.map((item) => item.value)).to.deep.equal(['green']);
    expect(later).to.equal(0);
  });
}

it('reads no row of an array whose length getter assigned items again', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Palette"></lr-swatch-picker>`);
  let reads = 0;
  el.items = new Proxy([green], {
    get(target, property, receiver) {
      if (property === 'length') el.items = [{ ...green, value: 'inner' }];
      if (property === '0') reads += 1;
      return Reflect.get(target, property, receiver) as unknown;
    },
  });
  expect(el.items.map((item) => item.value)).to.deep.equal(['inner']);
  expect(reads).to.equal(0);
});

it('keeps the newer snapshot of an item object whose getter assigned items again', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Palette"></lr-swatch-picker>`);
  let reentered = false;
  const shared: SwatchPickerItem = {
    value: 'shared',
    color: 'red',
    get label(): string {
      if (!reentered) {
        reentered = true;
        el.items = [shared];
        return 'Superseded';
      }
      return 'Shared';
    },
  };
  el.items = [shared];
  const snapshot = el.items[0];
  // An equal newcomer ahead of it must not take over the surviving object's snapshot.
  el.items = [{ value: 'shared', color: 'red', label: 'Shared' }, shared];
  expect(el.items[1] === snapshot, 'the surviving item keeps its identity').to.equal(true);
});
