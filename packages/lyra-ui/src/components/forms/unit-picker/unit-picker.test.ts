import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraUnitPicker } from './unit-picker.class.js';
import type { LyraCombobox } from '../combobox/combobox.class.js';
import { UNIT_CODES } from '../../../units.js';
import '../../lr-unit-picker.js';
import '../../../translations/fr/forms.js';
import '../../../translations/fr/shared.js';
import '../../../translations/ja/forms.js';
import '../../../translations/ja/shared.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

describe('<lr-unit-picker>', () => {
  it('offers standard measurement units without choosing or converting a value', async () => {
    const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker label="Unit"></lr-unit-picker>`);
    expect(el.value).to.equal('');
    el.click();
    await waitUntil(() => el.shadowRoot!.querySelectorAll('lr-option').length === UNIT_CODES.length);
    expect(UNIT_CODES.includes('kilometer')).to.equal(true);
    expect(UNIT_CODES.includes('celsius')).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('lr-option').length).to.equal(UNIT_CODES.length);
    expect(el.input === null).to.equal(true);
  });

  it('renders the default filter name and updates it through a strings override', async () => {
    const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker searchable lang="en" .units=${['meter']}></lr-unit-picker>`);
    const child = el.shadowRoot!.querySelector('lr-combobox')!;
    await child.updateComplete;
    expect(el.input?.getAttribute('aria-label')).to.equal('Unit');
    el.strings = { unitPickerLabel: 'Unité de mesure' };
    await el.updateComplete;
    await child.updateComplete;
    expect(el.input?.getAttribute('aria-label')).to.equal('Unité de mesure');
  });

  it('supports caller-defined units, symbols, groups, ordering and immutable snapshots', async () => {
    const units = [{ code: 'kWh', label: 'Kilowatt-hour', symbol: 'kWh', group: 'Energy' }, { code: 'MWh', label: 'Megawatt-hour', disabled: true }];
    const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker label="Energy unit" .units=${units} value="kWh"></lr-unit-picker>`);
    units[0]!.label = 'Changed';
    expect(el.units?.[0]).to.deep.equal({ code: 'kWh', label: 'Kilowatt-hour', symbol: 'kWh', group: 'Energy' });
    expect(el.validity.valid).to.equal(true);
    el.value = 'MWh';
    expect(el.validity.customError).to.equal(true);
    expect(el.value).to.equal('MWh');
  });

  it('formats secondary identifiers and symbols with the locale list pattern', async () => {
    const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker lang="ja" value="energy-credit"
      .units=${[{ code: 'energy-credit', label: 'Energy credit', symbol: 'EC' }]}></lr-unit-picker>`);
    const expected = new Intl.ListFormat('ja', { type: 'unit', style: 'short' }).format(['energy-credit', 'EC']);
    expect(el.shadowRoot!.querySelector('lr-option')!.sub).to.equal(expected);
  });

  it('renders localized populated choices accessibly with no implicit unit change', async () => {
    const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker lang="fr" searchable label="Unité" .units=${['meter', 'kilometer']} value="meter"></lr-unit-picker>`);
    const child = el.shadowRoot!.querySelector('lr-combobox')!;
    await child.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-option')!.label).to.contain('mètre');
    expect(el.value).to.equal('meter');
    await child.show();
    expect(child.shadowRoot!.querySelector('[role="listbox"]')!.getBoundingClientRect().height > 0).to.equal(true);
    expect(child.shadowRoot!.querySelectorAll('[part~="option"]').length).to.equal(2);
    await expect(el).to.be.accessible();
  });

  it('searches localized names and custom symbols while committing only an offered enabled unit', async () => {
    const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker searchable lang="fr" label="Unité" value="meter" .units=${[
      { code: 'meter', group: 'Length' }, { code: 'kilometer', group: 'Length' },
      { code: 'energy-credit', label: 'Energy credit', symbol: 'EC', group: 'Energy' },
    ]}></lr-unit-picker>`);
    const child = el.shadowRoot!.querySelector<LyraCombobox<false>>('lr-combobox')!;
    await child.updateComplete;
    const events: string[] = [];
    for (const name of ['input', 'lr-input', 'change', 'lr-change']) el.addEventListener(name, () => events.push(name));
    el.input!.value = 'kilomètre';
    el.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await waitUntil(() => child.shadowRoot!.querySelectorAll('[part~="option"]').length === 1);
    expect(child.shadowRoot!.querySelector('[part~="option"]')?.getAttribute('data-value')).to.equal('kilometer');
    expect(el.value).to.equal('meter');
    expect(events).to.deep.equal([]);
    el.input!.value = 'EC';
    el.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await waitUntil(() => child.shadowRoot!.querySelector('[part~="option"]')?.getAttribute('data-value') === 'energy-credit');
    child.shadowRoot!.querySelector<HTMLElement>('[part~="option"]')!.click();
    expect(el.value).to.equal('energy-credit');
    expect(events).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  });

  it('preserves custom identifier case, reset defaults and unavailable values without converting measurements', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-unit-picker label="Energy unit" name="unit"
      value=" kWh " .units=${['kWh', 'MWh']}></lr-unit-picker></form>`);
    const el = form.querySelector('lr-unit-picker')!;
    expect(el.value).to.equal('kWh');
    expect(new FormData(form).get('unit')).to.equal('kWh');
    el.value = ' MWh ';
    expect(new FormData(form).get('unit')).to.equal('MWh');
    el.defaultValue = ' kWh ';
    form.reset();
    expect(el.value).to.equal('kWh');
    el.formStateRestoreCallback(' MWh ', 'restore');
    expect(el.value).to.equal('MWh');
    el.units = [];
    expect(el.validity.customError).to.equal(true);
    expect(new FormData(form).get('unit')).to.equal('MWh');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-option').length).to.equal(0);
  });

  it('updates localized display and searchable names after a locale change without selection events', async () => {
    const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker searchable lang="en" label="Unit"
      value="meter" .units=${['meter', 'second']}></lr-unit-picker>`);
    const child = el.shadowRoot!.querySelector('lr-combobox')!;
    await child.updateComplete;
    const events: string[] = [];
    for (const name of ['input', 'lr-input', 'change', 'lr-change']) el.addEventListener(name, () => events.push(name));
    el.lang = 'fr';
    await waitUntil(() => el.shadowRoot!.querySelector('lr-option')?.label === 'mètre');
    await child.updateComplete;
    expect(el.input?.value).to.equal('mètre');
    el.input!.value = 'mèt';
    el.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await waitUntil(() => child.shadowRoot!.querySelectorAll('[part~="option"]').length === 1);
    expect(child.shadowRoot!.querySelector('[part~="option"]')?.getAttribute('data-value')).to.equal('meter');
    expect(el.value).to.equal('meter');
    expect(events).to.deep.equal([]);
  });

  it('does not commit a disabled matching unit through keyboard or pointer activation', async () => {
    const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker searchable label="Unit" value="meter" .units=${[
      { code: 'meter' }, { code: 'kWh', label: 'Kilowatt-hour', disabled: true },
    ]}></lr-unit-picker>`);
    const child = el.shadowRoot!.querySelector('lr-combobox')!;
    await child.updateComplete;
    const events: string[] = [];
    for (const name of ['input', 'lr-input', 'change', 'lr-change']) el.addEventListener(name, () => events.push(name));
    await focusByKeyboard(el.input!);
    el.input!.value = 'Kilowatt';
    el.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await waitUntil(() => child.shadowRoot!.querySelectorAll('[part~="option"]').length === 1);
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'Enter' });
    expect(el.value).to.equal('meter');
    expect(events).to.deep.equal([]);
    await child.show();
    const row = child.shadowRoot!.querySelector<HTMLElement>('[part~="option"][data-value="kWh"]')!;
    expect(row.getAttribute('aria-disabled')).to.equal('true');
    const rect = row.getBoundingClientRect();
    expect(rect.width > 0 && rect.height > 0).to.equal(true);
    await sendMouse({ type: 'click', position: [Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2)] });
    expect(el.value).to.equal('meter');
    expect(events).to.deep.equal([]);
  });

  it('examines at most 1024 caller rows even when preceding rows are invalid', async () => {
    const source = [...Array.from({ length: 1024 }, () => ''), 'meter'];
    const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker label="Unit" .units=${source}></lr-unit-picker>`);
    expect(el.units).to.deep.equal([]);
    source[1023] = 'meter';
    el.units = source;
    expect(el.units).to.deep.equal([{ code: 'meter' }]);
  });
});

it('revalidates the selected value synchronously when replacing the catalog', async () => {
  const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker value="meter"></lr-unit-picker>`);
  el.units = [];
  expect(el.validity.customError).to.equal(true);
  const codes = ['meter'];
  el.units = codes;
  codes.length = 0;
  expect(el.validity.valid).to.equal(true);
  expect(el.units?.length).to.equal(1);
  el.units = undefined;
  expect(el.validity.valid).to.equal(true);
});

describe('unit-picker popup strategy', () => {
  it('reads an unsupported positioning-strategy attribute back as unset', async () => {
    const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker positioning-strategy="sticky"></lr-unit-picker>`);
    expect(el.positioningStrategy).to.equal(undefined);
  });

  it('stops forwarding a cleared explicit strategy to the closed control', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="--lr-positioning-strategy: absolute">
      <lr-unit-picker></lr-unit-picker>
    </div>`);
    const el = wrapper.querySelector<LyraUnitPicker>('lr-unit-picker')!;
    const select = el.shadowRoot!.querySelector('lr-select')!;
    el.positioningStrategy = 'fixed';
    await el.updateComplete;
    expect(select.positioningStrategy).to.equal('fixed');
    el.positioningStrategy = undefined;
    await el.updateComplete;
    expect(select.positioningStrategy).to.equal('absolute');
  });
});

describe('lr-unit-picker direction and allocation', () => {
  const UNITS = [{ code: 'meter', label: 'متر', symbol: 'm' }, { code: 'kilometer', label: 'كيلومتر', symbol: 'km' },
    { code: 'mile', label: 'ميل', symbol: 'mi' }];

  it('keeps keyboard selection, layout direction and isolated symbols in an inherited RTL field', async () => {
    const host = await fixture<HTMLDivElement>(html`<div dir="rtl" lang="ar"><lr-unit-picker label="الوحدة" .units=${UNITS}></lr-unit-picker></div>`);
    const el = host.querySelector<LyraUnitPicker>('lr-unit-picker')!;
    const select = el.shadowRoot!.querySelector('lr-select')!;
    await select.updateComplete;
    const trigger = select.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    expect(getComputedStyle(trigger).direction).to.equal('rtl');
    await focusByKeyboard(el);
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => select.open, 'ArrowDown opens the RTL listbox');
    const listbox = select.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    await waitUntil(() => listbox.getBoundingClientRect().width > 0 && getComputedStyle(listbox).opacity === '1');
    const sub = select.shadowRoot!.querySelector<HTMLElement>('[part~="option-sub"]')!;
    expect(getComputedStyle(sub).unicodeBidi).to.equal('isolate');
    expect(getComputedStyle(listbox).direction).to.equal('rtl');
    await sendKeys({ press: 'End' });
    await sendKeys({ press: 'ArrowUp' });
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => el.value === 'kilometer' && !select.open, 'End, ArrowUp and Enter commit the second unit');
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => select.open);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !select.open);
    expect(el.value).to.equal('kilometer');
    expect(select.shadowRoot!.activeElement === trigger).to.equal(true);
  });

  it('fits a 320px allocation with long unit names and doubled text in both modes', async () => {
    const long = 'Kilowatt-hour equivalent of thermal energy delivered by the district heating network';
    for (const searchable of [false, true]) {
      const host = await fixture<HTMLDivElement>(html`<div style="inline-size:320px;font-size:200%">
        <lr-unit-picker label="Unit used for every metered energy reading" hint="Readings keep their original unit"
          ?searchable=${searchable} value="kwh-thermal" .units=${[{ code: 'kwh-thermal', label: long, symbol: 'kWh(th)' }, 'meter']}></lr-unit-picker>
      </div>`);
      const el = host.querySelector<LyraUnitPicker>('lr-unit-picker')!;
      await el.updateComplete;
      const control = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown>; show(): Promise<void> }>(searchable ? 'lr-combobox' : 'lr-select')!;
      await control.updateComplete;
      const frame = control.shadowRoot!.querySelector<HTMLElement>(searchable ? '[part~="combobox"]' : '[part="trigger"]')!;
      expect(frame.getBoundingClientRect().width).to.be.at.most(host.getBoundingClientRect().width + 1);
      expect(host.scrollWidth).to.be.at.most(host.clientWidth + 1);
      const bodyWidth = document.body.scrollWidth;
      await control.show();
      const listbox = control.shadowRoot!.querySelector<HTMLElement>('[part~="listbox"]')!;
      await waitUntil(() => listbox.getBoundingClientRect().width > 0 && getComputedStyle(listbox).opacity === '1');
      expect(listbox.scrollWidth).to.be.at.most(listbox.clientWidth + 1);
      expect(document.body.scrollWidth).to.be.at.most(bodyWidth + 1);
      expect(control.shadowRoot!.querySelectorAll('[part~="option"]').length).to.equal(2);
      await expect(el).to.be.accessible();
      host.remove();
    }
  });
});
