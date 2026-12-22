import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraSwatchPicker } from '../../lr-swatch-picker.js';
import type { SwatchPickerItem } from './swatch-picker.class.js';
import '../../lr-swatch-picker.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';

const items = [{ value: 'a', color: 'var(--lr-color-brand)', label: 'Alpha' }, { value: 'b', color: 'var(--lr-color-success)', label: 'Beta' }];

for (const path of ['host', 'native']) {
  it(`swatch-picker blocks same-task disabled ${path} activation`, async () => {
    const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Pick" .items=${items}></lr-swatch-picker>`);
    const original = el.value;
    const changes: string[] = [];
    el.addEventListener('lr-change', (event) => changes.push(event.detail.value));
    el.disabled = true;
    if (path === 'host') el.click();
    else el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!.click();
    expect(el.value).to.equal(original);
    expect(changes).to.deep.equal([]);
    await el.updateComplete;
    el.disabled = false;
    await el.updateComplete;
    el.click();
    expect(el.value).to.equal('a');
    expect(changes).to.deep.equal(['a']);
  });
}

it('swatch-picker preserves outside focus and emits no internal focus after same-task disablement', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><button>Outside</button><lr-swatch-picker aria-label="Pick" .items=${items}></lr-swatch-picker></div>`);
  const outside = wrapper.querySelector('button')!;
  const el = wrapper.querySelector<LyraSwatchPicker>('lr-swatch-picker')!;
  await el.updateComplete;
  outside.focus();
  let focuses = 0;
  el.shadowRoot!.addEventListener('focus', () => focuses += 1, true);
  el.disabled = true;
  el.focus();
  expect(document.activeElement === outside).to.equal(true);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  expect(focuses).to.equal(0);
  await el.updateComplete;
  el.disabled = false;
  await el.updateComplete;
  el.focus();
  expect(el.shadowRoot!.activeElement?.part.contains('swatch')).to.equal(true);
  expect(focuses).to.equal(1);
});

const key = (el: LyraSwatchPicker, from: number, name: string): void => {
  el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="swatch"]')[from]!.dispatchEvent(
    new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true }),
  );
};

it('tags the selected swatch with the swatch-selected part so it can be styled from outside', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><style>lr-swatch-picker::part(swatch-selected) { opacity: 0.5; }</style><lr-swatch-picker aria-label="Pick" value="b" .items=${items}></lr-swatch-picker></div>`);
  const el = wrapper.querySelector<LyraSwatchPicker>('lr-swatch-picker')!;
  await el.updateComplete;
  const [first, second] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="swatch"]')];
  expect(getComputedStyle(first!).opacity).to.equal('1');
  expect(getComputedStyle(second!).opacity).to.equal('0.5');
});

it('moves through a wrapped row with Up and Down as well as Left and Right', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Pick" value="a" .items=${items}></lr-swatch-picker>`);
  await el.updateComplete;
  key(el, 0, 'ArrowDown');
  expect(el.value).to.equal('b');
  key(el, 1, 'ArrowUp');
  expect(el.value).to.equal('a');
});

it('renders an unavailable swatch disabled and keeps it out of selection and navigation', async () => {
  const row = [items[0]!, { ...items[1]!, disabled: true }, { value: 'c', color: 'var(--lr-color-warning)', label: 'Gamma' }];
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Pick" value="a" .items=${row}></lr-swatch-picker>`);
  await el.updateComplete;
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="swatch"]')];
  expect(buttons.map((button) => button.disabled)).to.deep.equal([false, true, false]);
  buttons[1]!.click();
  expect(el.value).to.equal('a');
  key(el, 0, 'ArrowRight');
  expect(el.value).to.equal('c');
  el.value = 'b';
  await el.updateComplete;
  expect(buttons.map((button) => button.tabIndex)).to.deep.equal([0, -1, -1]);
});

it('blur() releases the swatch that owns focus after a controlled value write moved selection', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Pick" value="a" .items=${items}></lr-swatch-picker>`);
  const [first] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="swatch"]')];
  await focusByKeyboard(first!);
  el.value = 'b';
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === first).to.equal(true);
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it('treats an items array whose length cannot be read as an empty palette', async () => {
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Pick" .items=${items}></lr-swatch-picker>`);
  const hostile = new Proxy([...items], {
    get(target, key, receiver) {
      if (key === 'length') throw new Error('hostile length');
      return Reflect.get(target, key, receiver) as unknown;
    },
  }) as SwatchPickerItem[];
  let failure = '';
  try {
    el.items = hostile;
  } catch (error) {
    failure = (error as Error).message;
  }
  expect(failure).to.equal('');
  expect(el.items.length).to.equal(0);
});

it('keeps the selected gemstone glyph halo after moving to another document', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  await new Promise<void>((resolve) => {
    if (iframe.contentDocument?.readyState === 'complete') resolve();
    else iframe.addEventListener('load', () => resolve(), { once: true });
  });
  const el = document.createElement('lr-swatch-picker');
  el.mode = 'gemstone';
  el.items = [{ value: 'ruby', color: '#e63950', label: 'Ruby', gemstone: 'ruby' }];
  el.value = 'ruby';
  document.body.append(el);
  try {
    const glyph = (): Element | null => el.shadowRoot?.querySelector('[data-lr-gemstone-selected]') ?? null;
    await waitUntil(() => glyph() !== null);
    await el.updateComplete;
    expect(getComputedStyle(glyph()!).filter).to.contain('drop-shadow');
    const target = iframe.contentDocument!;
    target.body.append(target.adoptNode(el));
    await el.updateComplete;
    expect(iframe.contentWindow!.getComputedStyle(glyph()!).filter).to.contain('drop-shadow');
    // Adopting to another document and back without rendering in between still re-adopts the sheet.
    target.adoptNode(el);
    document.adoptNode(el);
    document.body.append(el);
    await el.updateComplete;
    expect(getComputedStyle(glyph()!).filter).to.contain('drop-shadow');
  } finally {
    el.remove();
    iframe.remove();
  }
});

it('drops a pending focus-reveal frame and view reference when adopted into another document', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  await new Promise<void>((resolve) => {
    if (iframe.contentDocument?.readyState === 'complete') resolve();
    else iframe.addEventListener('load', () => resolve(), { once: true });
  });
  const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Pick" .items=${items} value="a"></lr-swatch-picker>`);
  const first = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!;
  let scrolled = 0;
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function () { scrolled += 1; };
  const target = iframe.contentDocument!;
  try {
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
    target.body.append(target.adoptNode(el));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await new Promise<void>((resolve) => iframe.contentWindow!.requestAnimationFrame(() => resolve()));
    expect(scrolled).to.equal(0);
  } finally {
    Element.prototype.scrollIntoView = originalScrollIntoView;
    el.remove();
    iframe.remove();
  }
});

it('restores default size on attribute removal and normalizes invalid size attributes', async () => {
  const el = await fixture<LyraSwatchPicker>(
    html`<lr-swatch-picker aria-label="Pick" size="l" .items=${items}></lr-swatch-picker>`,
  );
  await el.updateComplete;
  el.removeAttribute('size');
  await el.updateComplete;
  expect(el.size).to.equal('m');

  const invalid = await fixture<LyraSwatchPicker>(
    html`<lr-swatch-picker aria-label="Pick" size="bogus" .items=${items}></lr-swatch-picker>`,
  );
  await invalid.updateComplete;
  expect(invalid.size).to.equal('m');
  expect(invalid.getAttribute('size')).to.equal('m');
});

it('exposes swatch scroll-margin-inline, resting filter, and reduced-motion-guarded hover transform', async () => {
  try {
    const wrap = await fixture<HTMLDivElement>(html`<div>
      <lr-swatch-picker aria-label="Default" .items=${items}></lr-swatch-picker>
      <lr-swatch-picker data-lr-theme-scope
        aria-label="Themed"
        style="
          --lr-transition-fast: 0ms;
          --lr-swatch-picker-swatch-scroll-margin-inline: 14px;
          --lr-swatch-picker-swatch-filter: brightness(0.9);
          --lr-swatch-picker-swatch-hover-transform: translateY(-4px);
        "
        .items=${items}
      ></lr-swatch-picker>
    </div>`);
    const [defEl, themedEl] = Array.from(wrap.querySelectorAll<LyraSwatchPicker>('lr-swatch-picker'));
    await Promise.all([defEl!.updateComplete, themedEl!.updateComplete]);

    // Unset regression: 0px scroll margin, none filter, none hover transform.
    const defSwatch = defEl!.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!;
    expect(getComputedStyle(defSwatch).scrollMarginInlineStart).to.equal('0px');
    expect(getComputedStyle(defSwatch).filter).to.equal('none');
    expect(getComputedStyle(defSwatch).transform).to.equal('none');

    // Resting scroll-margin-inline and filter reach [part~="swatch"].
    const themedSwatch = themedEl!.shadowRoot!.querySelector<HTMLButtonElement>('[part~="swatch"]')!;
    expect(getComputedStyle(themedSwatch).scrollMarginInlineStart).to.equal('14px');
    expect(getComputedStyle(themedSwatch).scrollMarginInlineEnd).to.equal('14px');
    expect(getComputedStyle(themedSwatch).filter).to.include('brightness(0.9)');

    // Hover applies --lr-swatch-picker-swatch-hover-transform; active resets to none.
    await hoverUntilMatched(themedSwatch, 'pointer reaches swatch');
    await waitUntil(() => getComputedStyle(themedSwatch).transform !== 'none', 'hover transform applies');
    await sendMouse({ type: 'down' });
    await waitUntil(() => themedSwatch.matches(':active') && getComputedStyle(themedSwatch).transform === 'none', 'active resets transform');
    await sendMouse({ type: 'up' });

    // Under prefers-reduced-motion: reduce, hover transform is suppressed to none.
    await setReducedMotion('reduce');
    await hoverUntilMatched(themedSwatch, 'pointer remains on swatch under reduced motion');
    await waitUntil(() => getComputedStyle(themedSwatch).transform === 'none', 'reduced motion drops hover transform');
  } finally {
    await resetMouse();
    await setReducedMotion('no-preference');
  }
});
