import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { TemplateResult } from 'lit';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import '../lr-country-picker.js';
import '../lr-currency-picker.js';
import '../lr-time-zone-picker.js';
import '../lr-unit-picker.js';
import type { LyraCatalogPickerBase } from './catalog-picker-base.js';
import type { LyraCombobox } from './combobox/combobox.class.js';
import type { LyraSelect } from './select/select.class.js';

type Picker = LyraCatalogPickerBase;
const cases: Array<{ name: string; codes: [string, string, string]; mount: (value: string) => TemplateResult }> = [
  { name: 'lr-country-picker', codes: ['FR', 'DE', 'IT'],
    mount: (value) => html`<lr-country-picker label="Country" value=${value} .countries=${['FR', 'DE', 'IT']}></lr-country-picker>` },
  { name: 'lr-currency-picker', codes: ['EUR', 'USD', 'GBP'],
    mount: (value) => html`<lr-currency-picker label="Currency" value=${value} .currencies=${['EUR', 'USD', 'GBP']}></lr-currency-picker>` },
  { name: 'lr-time-zone-picker', codes: ['Europe/Paris', 'Europe/Berlin', 'Asia/Tokyo'],
    mount: (value) => html`<lr-time-zone-picker label="Zone" value=${value}
      .timeZones=${['Europe/Paris', 'Europe/Berlin', 'Asia/Tokyo']}></lr-time-zone-picker>` },
  { name: 'lr-unit-picker', codes: ['meter', 'kilogram', 'second'],
    mount: (value) => html`<lr-unit-picker label="Unit" value=${value} .units=${['meter', 'kilogram', 'second']}></lr-unit-picker>` },
];

function track(el: Picker) {
  const log: string[] = [];
  const state = { mode: 'veto' as 'veto' | 'resolve' | 'allow', resolveTo: '' };
  el.addEventListener('lr-change-request', (event) => {
    const { value, previousValue } = event.detail;
    log.push(`request:${value}:${previousValue}:${el.value}:${String(event.cancelable)}`);
    if (state.mode === 'veto') event.preventDefault();
    if (state.mode === 'resolve') el.value = state.resolveTo;
  });
  for (const name of ['input', 'lr-input', 'change', 'lr-change']) el.addEventListener(name, () => log.push(name));
  return { log, state };
}

async function pick(el: Picker, value: string): Promise<void> {
  const child = el.shadowRoot!.querySelector<LyraSelect<false>>('lr-select')!;
  el.click();
  await waitUntil(() => child.shadowRoot!.querySelector(`[part="option"][data-value="${value}"]`), 'the option renders');
  child.shadowRoot!.querySelector<HTMLElement>(`[part="option"][data-value="${value}"]`)!.click();
  await el.updateComplete;
  await child.updateComplete;
}

for (const { name, codes: [first, second, third], mount } of cases) {
  it(`${name} lets a listener veto or resolve a selection before it commits`, async () => {
    const el = await fixture<Picker>(mount(first));
    const { log, state } = track(el);
    const child = el.shadowRoot!.querySelector<LyraSelect<false>>('lr-select')!;

    await pick(el, second);
    expect(el.value).to.equal(first);
    expect(child.value, 'the visible control keeps the current value').to.equal(first);
    expect(log).to.deep.equal([`request:${second}:${first}:${first}:true`]);

    log.length = 0;
    state.mode = 'resolve';
    state.resolveTo = third;
    await pick(el, second);
    expect(el.value, 'a listener write wins over the proposal').to.equal(third);
    expect(child.value).to.equal(third);
    expect(log).to.deep.equal([`request:${second}:${first}:${first}:true`]);

    log.length = 0;
    state.mode = 'allow';
    await pick(el, second);
    expect(el.value).to.equal(second);
    expect(log).to.deep.equal([`request:${second}:${third}:${third}:true`, 'input', 'lr-input', 'change', 'lr-change']);
  });
}

it('vetoes a searchable picker selection the same way', async () => {
  const el = await fixture<Picker>(html`<lr-country-picker searchable label="Country" value="FR"
    .countries=${['FR', 'DE', 'IT']}></lr-country-picker>`);
  await waitUntil(() => Boolean(el.input));
  const { log } = track(el);
  const combo = el.shadowRoot!.querySelector<LyraCombobox<false>>('lr-combobox')!;
  await combo.updateComplete;
  await focusByKeyboard(combo.input!);
  combo.input!.value = 'Germany';
  combo.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  await combo.updateComplete;
  await sendKeys({ press: 'ArrowDown' });
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.value).to.equal('FR');
  expect(log).to.deep.equal(['request:DE:FR:FR:true']);
});

it('restores a compact picker when a request listener removes the proposed option', async () => {
  const el = await fixture(html`<lr-country-picker label="Country" value="FR"
    .countries=${['FR', 'DE', 'IT']}></lr-country-picker>`) as HTMLElementTagNameMap['lr-country-picker'];
  const { log, state } = track(el);
  state.mode = 'allow';
  el.addEventListener('lr-change-request', () => {
    el.countries = ['FR', 'IT'];
  }, { once: true });

  await pick(el, 'DE');
  const child = el.shadowRoot!.querySelector<LyraSelect<false>>('lr-select')!;
  expect(el.value).to.equal('FR');
  expect(child.value).to.equal('FR');
  expect(log).to.deep.equal(['request:DE:FR:FR:true']);
  await pick(el, 'IT');
  expect(el.value).to.equal('IT');
  expect(log.slice(1)).to.deep.equal(['request:IT:FR:FR:true', 'input', 'lr-input', 'change', 'lr-change']);
});

it('lets a host veto clearing a searchable selection and reports an accepted clear as one change', async () => {
  const el = await fixture<Picker>(html`<lr-country-picker searchable clearable required label="Country" value="FR"
    .countries=${['FR', 'DE']}></lr-country-picker>`);
  const { log, state } = track(el);
  await waitUntil(() => Boolean(el.input));
  const combo = el.shadowRoot!.querySelector<LyraCombobox<false>>('lr-combobox')!;
  const clear = combo.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
  clear.click();
  await el.updateComplete;
  expect(log).to.deep.equal(['request::FR:FR:true']);
  expect(el.value).to.equal('FR');
  expect(el.checkValidity()).to.equal(true);

  state.mode = 'allow';
  clear.click();
  await el.updateComplete;
  expect(log.slice(1)).to.deep.equal(['request::FR:FR:true', 'input', 'lr-input', 'change', 'lr-change']);
  expect(el.value).to.equal('');
  expect(el.validity.valueMissing).to.equal(true);
});

describe('catalog picker rejected and invalidated proposals', () => {
  async function openOption(el: Picker, value: string): Promise<HTMLElement> {
    const child = el.shadowRoot!.querySelector<LyraSelect<false>>('lr-select')!;
    el.click();
    await waitUntil(() => child.shadowRoot!.querySelector(`[part="option"][data-value="${value}"]`), 'the option renders');
    return child.shadowRoot!.querySelector<HTMLElement>(`[part="option"][data-value="${value}"]`)!;
  }

  for (const mutation of ['disable', 'detach', 'remove-entry'] as const) {
    it(`leaves the visible control unchanged when a request listener performs ${mutation}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div><lr-country-picker label="Country" value="FR"
        .countries=${['FR', 'DE', 'IT']}></lr-country-picker></div>`);
      const el = wrapper.querySelector<HTMLElementTagNameMap['lr-country-picker']>('lr-country-picker')!;
      const child = el.shadowRoot!.querySelector<LyraSelect<false>>('lr-select')!;
      const events: string[] = [];
      for (const type of ['input', 'change', 'lr-input', 'lr-change', 'lr-activate']) el.addEventListener(type, () => events.push(type));
      el.addEventListener('lr-change-request', () => {
        if (mutation === 'disable') el.disabled = true;
        else if (mutation === 'detach') el.remove();
        else el.countries = ['FR', 'IT'];
      }, { once: true });
      const option = await openOption(el, 'DE');
      option.click();
      expect(el.value).to.equal('FR');
      expect(child.value, 'the visible control never committed').to.equal('FR');
      expect(events).to.deep.equal([]);
    });
  }

  it('rejects a proposal before listeners when its fieldset was disabled in the same task', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-country-picker label="Country" value="FR"
      .countries=${['FR', 'DE', 'IT']}></lr-country-picker></fieldset>`);
    const el = fieldset.querySelector<HTMLElementTagNameMap['lr-country-picker']>('lr-country-picker')!;
    const child = el.shadowRoot!.querySelector<LyraSelect<false>>('lr-select')!;
    const events: string[] = [];
    for (const type of ['input', 'change', 'lr-change-request', 'lr-activate']) el.addEventListener(type, () => events.push(type));
    const option = await openOption(el, 'DE');
    fieldset.disabled = true;
    option.click();
    expect(el.value).to.equal('FR');
    expect(child.value).to.equal('FR');
    expect(events).to.deep.equal([]);
  });
});

describe('catalog picker proposals withdrawn before they commit', () => {
  const popupEvents = (el: Picker): string[] => {
    const events: string[] = [];
    for (const type of ['lr-hide', 'lr-after-hide', 'lr-activate', 'lr-clear', 'change', 'lr-change']) {
      el.addEventListener(type, () => events.push(type));
    }
    return events;
  };

  it('treats an entry a listener removed like a veto: the popup stays open', async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-country-picker']>(html`<lr-country-picker label="Country" value="FR"
      .countries=${['FR', 'DE', 'IT']}></lr-country-picker>`);
    const child = el.shadowRoot!.querySelector<LyraSelect<false>>('lr-select')!;
    const events = popupEvents(el);
    el.addEventListener('lr-change-request', () => { el.countries = ['FR', 'IT']; }, { once: true });
    await pick(el, 'DE');
    expect([el.value, child.value, child.open]).to.deep.equal(['FR', 'FR', true]);
    expect(events).to.deep.equal([]);
  });

  for (const when of ['before the choice', 'from a request listener'] as const) {
    it(`keeps a searchable filter uncommitted when its fieldset is disabled ${when}`, async () => {
      const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-country-picker searchable label="Country" value="FR"
        .countries=${['FR', 'DE', 'IT']}></lr-country-picker></fieldset>`);
      const el = fieldset.querySelector<Picker>('lr-country-picker')!;
      await waitUntil(() => Boolean(el.input));
      const combo = el.shadowRoot!.querySelector<LyraCombobox<false>>('lr-combobox')!;
      await combo.updateComplete;
      await focusByKeyboard(combo.input!);
      combo.input!.value = 'Ger';
      combo.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      await combo.updateComplete;
      const events = popupEvents(el);
      if (when === 'before the choice') fieldset.disabled = true;
      else el.addEventListener('lr-change-request', () => { fieldset.disabled = true; }, { once: true });
      combo.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!.click();
      // Engines differ on whether disabling the fieldset closes the popup in the same task (Edge
      // does), so only the uncommitted value and the absence of commit events are asserted here.
      expect([el.value, combo.value]).to.deep.equal(['FR', 'FR']);
      expect(events.filter((type) => !type.endsWith('hide')), 'in the same task').to.deep.equal([]);
      await el.updateComplete;
      await combo.updateComplete;
      await waitUntil(() => !combo.open, 'the disabled picker closes its popup');
      await combo.updateComplete;
      expect(combo.input!.value, 'the disabled field shows the current value').to.equal('France');
      expect(events.filter((type) => !type.endsWith('hide'))).to.deep.equal([]);
    });
  }

  it('commits nothing when a listener adopts a detached picker into another document', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Destination"></iframe>`);
    const el = await fixture<Picker>(html`<lr-country-picker searchable clearable label="Country" value="FR"
      .countries=${['FR', 'DE']}></lr-country-picker>`);
    await waitUntil(() => Boolean(el.input));
    const combo = el.shadowRoot!.querySelector<LyraCombobox<false>>('lr-combobox')!;
    await combo.updateComplete;
    const clear = combo.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    el.remove();
    const events = popupEvents(el);
    let requests = 0;
    el.addEventListener('lr-change-request', () => {
      requests++;
      frame.contentDocument!.body.append(el);
    }, { once: true });
    clear.click();
    expect([requests, el.value, events]).to.deep.equal([1, 'FR', []]);
    el.remove();
  });
});

describe('catalog picker autocorrect normalization', () => {
  it('normalizes string writes and re-renders when the attribute is removed', async () => {
    const el = await fixture<HTMLElementTagNameMap['lr-country-picker']>(html`<lr-country-picker searchable label="Country"
      autocorrect="on" .countries=${['FR', 'DE']}></lr-country-picker>`);
    await waitUntil(() => Boolean(el.input));
    const combo = el.shadowRoot!.querySelector<LyraCombobox<false>>('lr-combobox')!;
    expect(combo.getAttribute('autocorrect')).to.equal('on');
    el.removeAttribute('autocorrect');
    await el.updateComplete;
    expect(el.autocorrect).to.equal(true);
    expect(combo.hasAttribute('autocorrect'), 'no stale authored hint').to.equal(false);
    for (const value of ['off', 'false', 'OFF']) {
      (el as unknown as { autocorrect: string }).autocorrect = value;
      expect(el.autocorrect, value).to.equal(false);
    }
    (el as unknown as { autocorrect: string }).autocorrect = 'on';
    expect(el.autocorrect).to.equal(true);
  });
});
