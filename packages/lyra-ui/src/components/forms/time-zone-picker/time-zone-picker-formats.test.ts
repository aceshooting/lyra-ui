import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-time-zone-picker.js';
import type { LyraTimeZonePicker } from '../../lr-time-zone-picker.js';
import type { LyraSelect } from '../../lr-select.js';

describe('lr-time-zone-picker label-format, allow-unknown-value, and base contracts', () => {
  it('falls back to timeZonePickerLabel when label is whitespace-only and normalizes reflected attrs', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`
      <lr-time-zone-picker
        label="   "
        size="bogus"
        label-display="bogus"
        label-placement="bogus"
        label-format="bogus"
      ></lr-time-zone-picker>
    `);
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.getAttribute('label-display')).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.getAttribute('label-placement')).to.equal('top');
    expect(el.labelFormat).to.equal('display');
    expect(el.getAttribute('label-format')).to.equal('display');

    const inner = el.shadowRoot!.querySelector<LyraSelect>('lr-select')!;
    await inner.updateComplete;
    const trigger = inner.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!;
    expect(trigger.getAttribute('aria-label')).to.equal('Time zone');

    el.size = 'l';
    el.labelDisplay = 'hidden';
    el.labelPlacement = 'start';
    el.labelFormat = 'iana';
    await el.updateComplete;
    el.removeAttribute('size');
    el.removeAttribute('label-display');
    el.removeAttribute('label-placement');
    el.removeAttribute('label-format');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.labelFormat).to.equal('display');
  });

  it('supports label-format="iana" while preserving display default', async () => {
    const displayEl = await fixture<LyraTimeZonePicker>(html`
      <lr-time-zone-picker label="Zone" .timeZones=${['America/New_York', 'UTC']} value="America/New_York"></lr-time-zone-picker>
    `);
    await displayEl.updateComplete;
    const displaySelect = displayEl.shadowRoot!.querySelector<LyraSelect>('lr-select')!;
    await displaySelect.updateComplete;
    const displayOption = displaySelect.querySelector<HTMLElement & { label: string }>('lr-option[value="America/New_York"]')!;
    expect(displayOption.label).to.equal('America/New York');

    const ianaEl = await fixture<LyraTimeZonePicker>(html`
      <lr-time-zone-picker label="Zone" label-format="iana" .timeZones=${['America/New_York', 'UTC']} value="America/New_York"></lr-time-zone-picker>
    `);
    await ianaEl.updateComplete;
    const ianaSelect = ianaEl.shadowRoot!.querySelector<LyraSelect>('lr-select')!;
    await ianaSelect.updateComplete;
    const ianaOption = ianaSelect.querySelector<HTMLElement & { label: string }>('lr-option[value="America/New_York"]')!;
    expect(ianaOption.label).to.equal('America/New_York');
  });

  it('accepts unknown values when allow-unknown-value is set while rejecting disabled entries and required empty', async () => {
    const strict = await fixture<LyraTimeZonePicker>(html`
      <lr-time-zone-picker label="Zone" .timeZones=${['UTC']} value="Mars/Olympus"></lr-time-zone-picker>
    `);
    await strict.updateComplete;
    expect(strict.checkValidity()).to.equal(false);

    const permissive = await fixture<LyraTimeZonePicker>(html`
      <lr-time-zone-picker
        label="Zone"
        allow-unknown-value
        required
        .timeZones=${[{ code: 'UTC' }, { code: 'Europe/Paris', disabled: true }]}
        value="Mars/Olympus"
      ></lr-time-zone-picker>
    `);
    await permissive.updateComplete;
    expect(permissive.checkValidity()).to.equal(true);
    const inner = permissive.shadowRoot!.querySelector<LyraSelect>('lr-select')!;
    await inner.updateComplete;
    expect(inner.shadowRoot!.querySelector('[part="unknown-value"]') === null).to.equal(true);

    // Explicit disabled catalog entry still fails validation even when allow-unknown-value is true.
    permissive.value = 'Europe/Paris';
    await permissive.updateComplete;
    expect(permissive.checkValidity()).to.equal(false);

    // Required empty value still fails valueMissing.
    permissive.value = '';
    await permissive.updateComplete;
    expect(permissive.validity.valueMissing).to.equal(true);
    expect(permissive.checkValidity()).to.equal(false);
  });
});
