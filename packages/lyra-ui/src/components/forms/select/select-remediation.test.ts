import { aTimeout, expect, fixture, html, oneEvent } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';
import type { LyraOption } from '../../lr-option.js';

async function settle(control: LyraSelect): Promise<void> {
  await aTimeout(0);
  await control.updateComplete;
}

const trigger = (el: LyraSelect): HTMLButtonElement => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
const rows = (el: LyraSelect): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="option"]')];

it('gives each chip its own occurrence when an earlier committed value is unknown', async () => {
  const control = await fixture<LyraSelect>(html`<lr-select label="Choice" multiple>
    <lr-option value="same">First</lr-option>
    <lr-option value="same">Second</lr-option>
    <lr-option value="same">Third</lr-option>
  </lr-select>`);
  await settle(control);
  const [, second, third] = Array.from(control.querySelectorAll<LyraOption>('lr-option'));
  control.value = ['missing'];
  second!.selected = true;
  third!.selected = true;
  await settle(control);
  expect(control.value).to.deep.equal(['missing', 'same', 'same']);
  const chips = [...control.shadowRoot!.querySelectorAll('[part~="tag__content"]')].map(node => node.textContent!.trim());
  expect(chips).to.deep.equal(['missing', 'Second', 'Third']);
  const tagged: string[] = [];
  control.getTag = (option, index) => {
    tagged[index] = option.label;
    return option.label;
  };
  await settle(control);
  expect([tagged[0], tagged[1], tagged[2]]).to.deep.equal([undefined, 'Second', 'Third']);
});

it('renders the trigger role that matches what activation does', async () => {
  const unknown = await fixture<LyraSelect>(html`<lr-select label="Choice" auto-commit-single-option with-unknown-option value="stale">
    <lr-option value="a">A</lr-option>
  </lr-select>`);
  await settle(unknown);
  expect(trigger(unknown).getAttribute('role'), 'one authored option commits directly').to.equal('button');
  trigger(unknown).click();
  await settle(unknown);
  expect(unknown.value).to.equal('a');
  expect(unknown.open).to.equal(false);

  const capped = await fixture<LyraSelect>(html`<lr-select label="Choice" auto-commit-single-option max-render="1">
    <lr-option value="a">A</lr-option>
    <lr-option value="b">B</lr-option>
  </lr-select>`);
  await settle(capped);
  expect(trigger(capped).getAttribute('role'), 'a render cap does not make one choice').to.equal('combobox');
  expect(trigger(capped).getAttribute('aria-haspopup')).to.equal('listbox');
});

it('does not mark a pristine select touched when a fieldset disable forces its blur', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset>
    <lr-select required label="Choice"><lr-option value="a">A</lr-option></lr-select>
  </fieldset>`);
  const el = fieldset.querySelector<LyraSelect>('lr-select')!;
  await settle(el);
  await focusByKeyboard(trigger(el));
  fieldset.disabled = true;
  await settle(el);
  fieldset.disabled = false;
  await settle(el);
  expect(el.matches(':state(user-invalid)')).to.equal(false);
  expect(trigger(el).getAttribute('aria-invalid')).to.equal('false');
});

it('drops aria-invalid while disabled, matching its suppressed invalid states', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Choice"><lr-option value="a">A</lr-option></lr-select>`);
  await settle(el);
  el.setCustomValidity('Unavailable');
  el.reportValidity();
  await settle(el);
  expect(trigger(el).getAttribute('aria-invalid')).to.equal('true');
  el.disabled = true;
  await settle(el);
  expect(el.matches(':state(user-invalid)')).to.equal(false);
  expect(trigger(el).getAttribute('aria-invalid')).to.equal('false');
});

it('renders one synthetic row for a repeated unknown value', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Choice" multiple with-unknown-option>
    <lr-option value="a">A</lr-option>
  </lr-select>`);
  await settle(el);
  el.value = ['stale', 'stale'];
  el.open = true;
  await settle(el);
  const synthetic = rows(el).filter(row => row.hasAttribute('data-unknown-value'));
  expect(synthetic.length).to.equal(1);
  expect(new Set(rows(el).map(row => row.id)).size).to.equal(rows(el).length);
});

it('keeps a keyboard move made between an option change and its catalog refresh', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Choice" value="a">
    <lr-option value="a">A</lr-option>
    <lr-option value="b">B</lr-option>
    <lr-option value="c">C</lr-option>
  </lr-select>`);
  await settle(el);
  const shown = oneEvent(el, 'lr-after-show');
  el.open = true;
  await shown;
  const active = () => el.shadowRoot!.querySelector<HTMLElement>('[part~="option"][data-active]')?.dataset['value'];
  expect(active()).to.equal('a');
  el.querySelector('lr-option')!.dispatchEvent(new CustomEvent('lr-option-change', { bubbles: true, composed: true }));
  trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
  await settle(el);
  expect(active()).to.equal('b');
});

it('keeps an explicitly cleared default authoritative on form reset', async () => {
  const form = await fixture<HTMLFormElement>(html`<form></form>`);
  const select = document.createElement('lr-select') as LyraSelect;
  select.name = 'pick';
  const options = ['a', 'b'].map((value) => {
    const option = document.createElement('lr-option') as LyraOption;
    option.value = value;
    option.textContent = value.toUpperCase();
    return option;
  });
  options[0]!.selected = true;
  select.append(...options);
  form.append(select);
  await settle(select);
  expect(select.value).to.equal('a');
  select.defaultValue = null;
  select.value = 'b';
  form.reset();
  await settle(select);
  expect(select.value).to.equal('');
  expect(select.defaultValue).to.equal('');
});

it('stores a null restore state while a single select has nothing selected', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select name="pick" label="Choice">
    <lr-option value="">None</lr-option>
    <lr-option value="a">A</lr-option>
  </lr-select>`);
  await settle(el);
  const internals = (el as unknown as { internals: ElementInternals }).internals;
  const original = internals.setFormValue;
  const states: unknown[] = [];
  internals.setFormValue = function (this: ElementInternals, value, state) {
    states.push(state);
    return original.call(this, value, state);
  };
  try {
    el.value = 'a';
    el.value = '';
    el.value = null;
  } finally {
    internals.setFormValue = original;
  }
  expect(states).to.deep.equal(['a', '', null]);
});

it('paints no pointer feedback on disabled chip-remove and clear buttons', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Choice" multiple with-clear disabled
    style="--lr-transition-interactive: none"
    .value=${['a']}>
    <lr-option value="a">A</lr-option>
  </lr-select>`);
  await settle(el);
  for (const selector of ['[part~="tag__remove-button"]', '[part="clear-button"]']) {
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>(selector)!;
    expect(button.disabled, selector).to.equal(true);
    const resting = getComputedStyle(button);
    const before = [resting.color, resting.backgroundColor];
    try {
      const rect = button.getBoundingClientRect();
      await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      await settlePointer();
      if (!button.matches(':hover')) continue;
      const hovered = getComputedStyle(button);
      expect([hovered.color, hovered.backgroundColor], selector).to.deep.equal(before);
    } finally {
      await resetMouse();
    }
  }
});

it('mixes the accent hover from the themed trigger fill', async () => {
  const wrap = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style="--lr-color-brand: rgb(0, 0, 200); --lr-transition-fast: 0s; --lr-transition-interactive: none">
    <lr-select label="Themed" appearance="accent" style="--lr-select-trigger-fill: rgb(200, 0, 0)"><lr-option value="a">A</lr-option></lr-select>
    <lr-select label="Brand" appearance="accent"><lr-option value="a">A</lr-option></lr-select>
  </div>`);
  const [themed, brand] = [...wrap.querySelectorAll<LyraSelect>('lr-select')];
  await Promise.all([settle(themed!), settle(brand!)]);
  const hoveredFill = async (el: LyraSelect): Promise<string> => {
    try {
      await hoverUntilMatched(trigger(el), 'the accent trigger never matched :hover');
      return getComputedStyle(trigger(el)).backgroundColor;
    } finally {
      await resetMouse();
    }
  };
  expect(await hoveredFill(themed!)).to.not.equal(await hoveredFill(brand!));
});

it('restores the declared size and appearance when their attributes are removed', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Choice" size="l" appearance="filled"></lr-select>`);
  el.removeAttribute('size');
  el.removeAttribute('appearance');
  expect(el.size).to.equal('m');
  expect(el.appearance).to.equal('outlined');
});
