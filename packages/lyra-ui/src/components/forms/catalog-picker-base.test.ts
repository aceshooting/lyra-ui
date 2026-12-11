import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../lr-country-picker.js';
import '../lr-time-zone-picker.js';
import '../lr-unit-picker.js';
import { LyraCountryPicker as LyraCountryPickerClass, type LyraCountryPicker } from './country-picker/country-picker.class.js';
import { resolveValidityAnchor } from '../../internal/anchored-validity.js';
import type { LyraTimeZonePicker } from './time-zone-picker/time-zone-picker.class.js';
import type { LyraUnitPicker } from './unit-picker/unit-picker.class.js';
import type { LyraSelect } from './select/select.class.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import type { LyraCombobox } from './combobox/combobox.class.js';
import { COUNTRY_CODES } from '../../countries.js';
import { getTimeZoneCodes } from '../../time-zones.js';

for (const kind of ['country', 'time-zone'] as const) {
  it(`offers the built-in ${kind} catalog tail in the actual popup`, async () => {
    const el = kind === 'country'
      ? await fixture<LyraCountryPicker>(html`<lr-country-picker></lr-country-picker>`)
      : await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker></lr-time-zone-picker>`);
    const codes = kind === 'country' ? COUNTRY_CODES : getTimeZoneCodes();
    const child = el.shadowRoot!.querySelector<LyraSelect<false>>('lr-select')!;
    el.click();
    await waitUntil(() => child.querySelectorAll('lr-option').length === codes.length);
    await child.updateComplete;
    const options = child.shadowRoot!.querySelectorAll<HTMLElement>('[part~="option"]');
    expect(options.length).to.equal(codes.length);
    options[options.length - 1]!.click();
    await el.updateComplete;
    expect(el.value).to.equal(codes[codes.length - 1]);
  });
}

for (const first of ['unit', 'time-zone'] as const) {
  it(`isolates shared admitted catalog labels when ${first} resolves first`, async () => {
    const unit = document.createElement('lr-unit-picker') as LyraUnitPicker;
    const zone = document.createElement('lr-time-zone-picker') as LyraTimeZonePicker;
    if (first === 'unit') { unit.units = ['kilometer-per-hour']; zone.timeZones = unit.units; }
    else { zone.timeZones = ['kilometer-per-hour']; unit.units = zone.timeZones; }
    unit.value = zone.value = 'kilometer-per-hour';
    const firstEl = first === 'unit' ? unit : zone;
    const secondEl = first === 'unit' ? zone : unit;
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    host.append(firstEl); await firstEl.updateComplete;
    host.append(secondEl); await secondEl.updateComplete;
    const unitOption = unit.shadowRoot!.querySelector('lr-option') as HTMLElement & {label:string};
    const zoneOption = zone.shadowRoot!.querySelector('lr-option') as HTMLElement & {label:string};
    expect(zoneOption.label).to.equal('kilometer-per-hour');
    expect(unitOption.label).to.not.equal(zoneOption.label);
  });
}

it('discloses the 1,000-row popup cap and reaches a custom tail through search', async function () {
  // Mounts two successive 1,000-option controls, including the lazy searchable module.
  this.timeout(20000);
  const entries = Array.from({length:1024}, (_, index) => `Custom/Zone${index}`);
  const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker .timeZones=${entries}></lr-time-zone-picker>`);
  const child = el.shadowRoot!.querySelector<LyraSelect<false>>('lr-select')!;
  el.click();
  await waitUntil(() => child.querySelectorAll('lr-option').length === 1024);
  await child.updateComplete;
  expect(child.shadowRoot!.querySelectorAll('[part~="option"]').length).to.equal(1000);
  expect(child.shadowRoot!.querySelector('[part="option-overflow"]')?.textContent).to.contain('24');
  expect(child.getAttribute('exportparts')).to.contain('option-overflow:select-option-overflow');
  el.value = entries[1023]!; await el.updateComplete; await child.updateComplete;
  expect(child.shadowRoot!.querySelectorAll('[part~="option"]').length).to.equal(1000);
  expect(child.shadowRoot!.textContent).to.contain(entries[1023]!);
  el.value = ''; el.searchable = true; await el.updateComplete;
  const combo = el.shadowRoot!.querySelector<LyraCombobox<false>>('lr-combobox')!;
  await combo.updateComplete;
  await focusByKeyboard(combo.input!);
  combo.input!.value = 'Zone1023';
  combo.input!.dispatchEvent(new InputEvent('input', {bubbles:true,composed:true}));
  await combo.updateComplete;
  await sendKeys({press:'ArrowDown'}); await sendKeys({press:'Enter'});
  await el.updateComplete;
  expect(el.value).to.equal(entries[1023]);
});

for (const searchable of [false, true]) {
  it(`projects authored errors onto the ${searchable ? 'editable' : 'compact'} picker focus target`, async () => {
    const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker ?searchable=${searchable} value="meter" error-text="Review this"></lr-unit-picker>`);
    if (searchable) await waitUntil(() => Boolean(el.input));
    const child = el.shadowRoot!.querySelector<LyraSelect<false> | LyraCombobox<false>>('lr-select, lr-combobox')!;
    await child.updateComplete;
    const anchor = child.shadowRoot!.querySelector<HTMLElement>('[aria-invalid]')!;
    expect(anchor.getAttribute('aria-invalid')).to.equal('true');
    expect(el.checkValidity()).to.equal(true);
    el.errorText = '';
    await el.updateComplete;
    await child.updateComplete;
    expect(anchor.getAttribute('aria-invalid')).to.equal('false');
    const error = document.createElement('span');
    error.slot = 'error';
    error.textContent = 'Review this option';
    el.append(error);
    await waitUntil(() => anchor.getAttribute('aria-invalid') === 'true');
    error.remove();
    await waitUntil(() => anchor.getAttribute('aria-invalid') === 'false');
  });
}

it('restores the searchable picker native autocomplete default after removing an override', async () => {
  const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker searchable></lr-unit-picker>`);
  await waitUntil(() => Boolean(el.input));
  expect(el.input!.autocomplete).to.equal('off');
  el.setAttribute('autocomplete', 'on');
  await el.updateComplete;
  expect(el.input!.autocomplete).to.equal('on');
  el.removeAttribute('autocomplete');
  await el.updateComplete;
  expect(el.input!.autocomplete).to.equal('off');
});

it('projects dynamically added unit adornments through either trigger and removes the empty slot', async () => {
  const el = await fixture<LyraUnitPicker>(html`<lr-unit-picker label="Unit" value="meter"></lr-unit-picker>`);
  const marker = document.createElement('span');
  marker.slot = 'end';
  marker.textContent = 'SI';
  expect(el.shadowRoot!.querySelectorAll('slot[name="end"]').length).to.equal(0);
  el.append(marker);
  for (const searchable of [false, true]) {
    el.searchable = searchable;
    const tag = searchable ? 'lr-combobox' : 'lr-select';
    await waitUntil(() => el.shadowRoot!.querySelector(tag)?.shadowRoot
      ?.querySelector<HTMLSlotElement>('slot[name="end"]')?.assignedElements({ flatten: true }).includes(marker) === true);
  }
  marker.remove();
  await waitUntil(() => el.shadowRoot!.querySelectorAll('slot[name="end"]').length === 0);
});

describe('catalog picker supporting content and naming', () => {
  const childOf = (el: LyraCountryPicker) => el.shadowRoot!.querySelector<LyraSelect<false>>('lr-select')!;

  it('lets slotted label, hint and error content replace the matching properties', async () => {
    const el = await fixture<LyraCountryPicker>(html`<lr-country-picker label="Property label" hint="Property hint"
      error-text="Property error" .countries=${['FR']}><span slot="label">Slotted label</span>
      <span slot="hint">Slotted hint</span><span slot="error">Slotted error</span></lr-country-picker>`);
    const child = childOf(el);
    await child.updateComplete;
    const ownText = (part: string) => child.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!.textContent!.trim();
    expect([ownText('form-control-label'), ownText('hint'), ownText('error')]).to.deep.equal(['', '', '']);
    expect(child.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!.hidden).to.equal(false);
  });

  it('forwards an error slot only while error content is supplied', async () => {
    const el = await fixture<LyraCountryPicker>(html`<lr-country-picker label="Country" .countries=${['FR']}></lr-country-picker>`);
    const child = childOf(el);
    await child.updateComplete;
    const error = child.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    expect(el.shadowRoot!.querySelector('slot[name="error"]') === null).to.equal(true);
    expect(error.hidden).to.equal(true);
    const message = document.createElement('span');
    message.slot = 'error';
    message.textContent = 'Pick a supported country';
    el.append(message);
    await waitUntil(() => !error.hidden, 'added error content is forwarded');
    message.remove();
    await waitUntil(() => error.hidden, 'removed error content hides the error part');
  });

  it('keeps an external aria-labelledby name under a whitespace-only aria-label', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><span id="catalog-external-name">Destination</span>
      <lr-country-picker aria-labelledby="catalog-external-name" aria-label="   " .countries=${['FR']}></lr-country-picker></div>`);
    const el = host.querySelector<LyraCountryPicker>('lr-country-picker')!;
    await childOf(el).updateComplete;
    await el.updateComplete;
    const anchor = resolveValidityAnchor(childOf(el))!;
    await waitUntil(() => anchor.ariaLabelledByElements?.some((element) => element.id === 'catalog-external-name') === true,
      'the external label stays forwarded');
  });

  it('resolves no catalog rows for an unset picker until its options mount', async () => {
    const prototype = LyraCountryPickerClass.prototype as unknown as { resolveRows(this: LyraCountryPicker): readonly unknown[] };
    const original = prototype.resolveRows;
    const resolvedBy: LyraCountryPicker[] = [];
    prototype.resolveRows = function (this: LyraCountryPicker) {
      resolvedBy.push(this);
      return original.call(this);
    };
    try {
      const el = await fixture<LyraCountryPicker>(html`<lr-country-picker label="Country"></lr-country-picker>`);
      await childOf(el).updateComplete;
      expect(resolvedBy.filter((picker) => picker === el).length).to.equal(0);
      el.click();
      await waitUntil(() => childOf(el).querySelectorAll('lr-option').length === COUNTRY_CODES.length, 'options mount on use');
      expect(resolvedBy.filter((picker) => picker === el).length).to.be.greaterThan(0);
    } finally {
      prototype.resolveRows = original;
    }
  });

  it('keeps resolved rows through fieldset disablement and user interaction, and refreshes on request', async () => {
    const prototype = LyraCountryPickerClass.prototype as unknown as { resolveRows(this: LyraCountryPicker): readonly unknown[] };
    const original = prototype.resolveRows;
    let resolved = 0;
    prototype.resolveRows = function (this: LyraCountryPicker) {
      resolved++;
      return original.call(this);
    };
    try {
      const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-country-picker label="Country"
        .countries=${['FR', 'DE', 'LU']}></lr-country-picker><button type="button">Next</button></fieldset>`);
      const el = fieldset.querySelector<LyraCountryPicker>('lr-country-picker')!;
      await focusByKeyboard(el);
      await waitUntil(() => childOf(el).querySelectorAll('lr-option').length === 3, 'options mount on focus');
      await sendKeys({ press: 'Tab' });
      await el.updateComplete;
      expect(el.matches(':state(user-valid)')).to.equal(true);
      fieldset.disabled = true;
      await el.updateComplete;
      fieldset.disabled = false;
      await el.updateComplete;
      expect(resolved).to.equal(1);
      el.requestUpdate();
      await el.updateComplete;
      expect(resolved).to.equal(2);
    } finally {
      prototype.resolveRows = original;
    }
  });
});
