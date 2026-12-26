import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import '../../lr-input.js';
import '../../lr-native-time-input.js';
import '../../lr-number-input.js';
import '../../lr-recurrence-input.js';
import type { LyraInput } from './input.class.js';
import type { LyraInputShared } from './input-shared.js';

describe('shared input validation messages', () => {
  it('prioritizes missing values and type over pattern and length without dropping flags', async () => {
    const el = await fixture<LyraInput>(html`<lr-input type="email" required pattern="z+" minlength="7"></lr-input>`);
    expect(el.validationMessage).to.equal('This field is required.');
    el.value = 'oops';
    expect(el.validity.patternMismatch && el.validity.tooShort && el.validity.typeMismatch).to.equal(true);
    expect(el.validationMessage).to.equal('Enter a valid email address.');
    el.type = 'url';
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Enter a valid URL.');
    el.value = 'https://example.com';
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Use the requested format.');
  });

  it('keeps title hints literal and inline errors independent of the current validation message', async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="Code" pattern="[0-9]+" title="Digits only"
      value="abc" error-text="Try the printed code"></lr-input>`);
    expect(el.validationMessage).to.equal('Use the requested format: Digits only');
    el.setCustomValidity('Server error');
    el.title = 'Use <b>0–9</b> {only}';
    el.strings = { inputPatternHint: 'Format / {title}' };
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Server error');
    expect(el.input!.getAttribute('aria-invalid')).to.equal('true');
    expect(el.input!.getAttribute('aria-describedby')?.split(' ')).to.include('input-error');
    expect(el.shadowRoot!.getElementById('input-error')!.textContent?.trim()).to.equal('Try the printed code');
    await expect(el).to.be.accessible();
    el.setCustomValidity('');
    expect(el.validationMessage).to.equal('Format / Use <b>0–9</b> {only}');
    el.title = '  ';
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Use the requested format.');
    el.removeAttribute('title');
    el.strings = { inputPatternMismatch: 'Format / code' };
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Format / code');
    el.pattern = '.*';
    await el.updateComplete;
    expect(el.validationMessage).to.equal('');
  });

  it('handles user edits, tightened limits and script values with the same normalized lengths', async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="Code" minlength="5"></lr-input>`);
    await focusByKeyboard(el.input!);
    await sendKeys({ type: 'abc' });
    await el.updateComplete;
    expect(el.validity.tooShort).to.equal(true);
    expect(el.validationMessage).to.equal('Minimum length: 5.');
    el.minlength = undefined;
    el.maxlength = 1.7;
    await el.updateComplete;
    expect(el.validity.tooLong).to.equal(true);
    expect(el.validationMessage).to.equal('Maximum length: 1.');
    el.value = '📚';
    expect(el.validationMessage).to.equal('Maximum length: 1.');
    el.maxlength = Number.NaN;
    await el.updateComplete;
    expect(el.validationMessage).to.equal('');
  });

  it('formats minlength and maxlength counts with the effective locale while preserving numeric pluralCount', async () => {
    registerLyraLocale('de-DE', { ...LYRA_DEFAULT_STRINGS });
    registerLyraLocale('ar-EG', { ...LYRA_DEFAULT_STRINGS });
    const deExpectedMin = new Intl.NumberFormat('de-DE').format(1200);
    const deExpectedMax = new Intl.NumberFormat('de-DE').format(2500);
    const arExpectedMin = new Intl.NumberFormat('ar-EG').format(1200);
    const arExpectedMax = new Intl.NumberFormat('ar-EG').format(2500);

    const el = await fixture<LyraInput>(html`<lr-input label="Bio" locale="de-DE" minlength="1200" value="short"></lr-input>`);
    expect(el.validity.tooShort).to.equal(true);
    expect(el.validationMessage).to.equal(`Minimum length: ${deExpectedMin}.`);

    el.locale = 'ar-EG';
    await el.updateComplete;
    expect(el.validationMessage).to.equal(`Minimum length: ${arExpectedMin}.`);

    el.minlength = undefined;
    el.maxlength = 2500;
    el.value = 'x'.repeat(2501);
    el.locale = 'de-DE';
    await el.updateComplete;
    expect(el.validity.tooLong).to.equal(true);
    expect(el.validationMessage).to.equal(`Maximum length: ${deExpectedMax}.`);

    el.locale = 'ar-EG';
    await el.updateComplete;
    expect(el.validationMessage).to.equal(`Maximum length: ${arExpectedMax}.`);

    // Pluralized overrides still resolve CLDR plural forms from the raw numeric pluralCount.
    el.locale = 'en-US';
    el.strings = {
      inputTooShort: { one: 'Need {min} char', other: 'Need {min} chars' },
      inputTooLong: { one: 'At most {max} char', other: 'At most {max} chars' },
    };
    el.maxlength = 1;
    el.value = 'ab';
    await el.updateComplete;
    expect(el.validationMessage).to.equal('At most 1 char');

    el.maxlength = 1200;
    el.value = 'x'.repeat(1201);
    await el.updateComplete;
    expect(el.validationMessage).to.equal('At most 1,200 chars');

    el.maxlength = undefined;
    el.minlength = 2;
    el.value = 'a';
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Need 2 chars');
  });

  it('reports the effective step, including invalid or omitted step and fractional increments', async () => {
    const el = await fixture<LyraInput>(html`<lr-input type="number" value="0.5"></lr-input>`);
    for (const step of [undefined, -2, 0, Number.NaN, Infinity]) {
      el.step = step;
      await el.updateComplete;
      expect(el.validationMessage).to.equal('Step size: 1.');
    }
    el.step = 0.00003;
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Step size: 0.00003.');
    el.step = 'any';
    await el.updateComplete;
    expect(el.validationMessage).to.equal('');
    el.value = 'bad';
    expect(el.validationMessage).to.equal('The value is invalid.');
  });

  it('refreshes registered messages and number formatting when inherited language changes', async () => {
    registerLyraLocale('ar-EG', { ...LYRA_DEFAULT_STRINGS, inputMinimum: 'الحد الأدنى {min}', inputLabel: 'رقم' });
    const parent = await fixture<HTMLElement>(html`<section lang="en" dir="rtl">
      <lr-number-input localized label="Amount" min="1234.56789" value="1"></lr-number-input>
    </section>`);
    const el = parent.firstElementChild as LyraInputShared;
    expect(el.validity.rangeUnderflow && el.validity.stepMismatch).to.equal(true);
    expect(el.validationMessage).to.equal('Minimum value: 1,234.56789.');
    parent.lang = 'ar-EG';
    const amount = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 5 }).format(1234.56789);
    await waitUntil(() => el.validationMessage === 'الحد الأدنى ' + amount);
    el.strings = { inputMinimum: '≥ {min}' };
    await el.updateComplete;
    expect(el.validationMessage).to.equal('≥ ' + amount);
    el.locale = 'en';
    el.min = 0;
    el.max = 0.5;
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Maximum value: 0.5.');
  });

  it('formats time bounds and step units for the native time field', async () => {
    const el = await fixture<LyraInputShared>(html`<lr-native-time-input value="09:30" min="12:30"></lr-native-time-input>`);
    expect(el.validationMessage).to.equal('Minimum value: 12:30 PM.');
    el.min = '09:00';
    el.step = 3600;
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Step size: 3,600 seconds.');
    el.step = undefined;
    el.value = '09:00:30';
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Step size: 60 seconds.');
  });

  it('formats date and local date-time bounds without shifting time zones', async () => {
    const el = await fixture<LyraInput>(html`<lr-input type="date" max="2026-01-01" value="2026-01-03"></lr-input>`);
    expect(el.validationMessage).to.equal('Maximum value: 1/1/2026.');
    el.max = 'invalid';
    el.min = '2026-01-02';
    el.step = 2;
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Step size: 2 days.');
    el.step = 'any';
    el.min = undefined;
    el.type = 'datetime-local';
    el.max = '2026-01-01T23:59:01.123';
    el.value = '2026-01-02T00:00';
    await el.updateComplete;
    expect(el.validationMessage).to.include('11:59:01.123');
  });

  it('ignores malformed bounds and unrelated constraints, preserving the bad-input fallback', async () => {
    const el = await fixture<LyraInput>(html`<lr-input type="number" value="2" min="invalid" max="NaN"
      pattern="abc" minlength="5" step="any"></lr-input>`);
    expect(el.validationMessage).to.equal('');
    el.strings = { valueInvalid: 'Check the number' };
    el.value = 'NaN';
    expect(el.validity.badInput).to.equal(true);
    expect(el.validationMessage).to.equal('Check the number');
    el.value = '5';
    el.max = 4;
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Maximum value: 4.');
    el.readonly = true;
    await el.updateComplete;
    expect(el.validationMessage).to.equal('');
  });

  it('preserves schedule parsing precedence over inherited constraints', async () => {
    const el = await fixture<LyraInputShared>(html`<lr-recurrence-input minlength="12" value="* * * * *"></lr-recurrence-input>`);
    expect(el.validationMessage).to.equal('Minimum length: 12.');
    el.value = 'oops';
    expect(el.validationMessage).to.equal('The value is invalid.');
  });
});

describe('intrinsic validation message safety', () => {
  it('clears a custom error safely over an empty per-field message', async () => {
    const field = await fixture<LyraInput>(html`<lr-input type="email" label="Address"></lr-input>`);
    field.setCustomValidity('Server error');
    field.strings = { inputEmailMismatch: '', valueInvalid: 'Check the address' };
    field.value = 'oops';
    await field.updateComplete;
    expect(field.validationMessage).to.equal('Server error');
    field.setCustomValidity('');
    expect(field.validationMessage).to.equal('Check the address');
    expect(field.validity.typeMismatch).to.equal(true);
    expect(field.validity.customError).to.equal(false);
  });

  it('uses the localized fallback when both per-field strings are blank', async () => {
    registerLyraLocale('fr-CA', { ...LYRA_DEFAULT_STRINGS, valueInvalid: 'Valeur incorrecte' });
    const field = await fixture<LyraInput>(html`<lr-input type="url" lang="fr-CA" label="Site"
      .strings=${{ inputUrlMismatch: ' ', valueInvalid: '' }} value="oops"></lr-input>`);
    expect(field.validationMessage).to.equal('Valeur incorrecte');
  });

  it('retains a nonempty message when both registered strings are blank', async () => {
    registerLyraLocale('x-blank-input', { ...LYRA_DEFAULT_STRINGS, inputEmailMismatch: '', valueInvalid: ' ' });
    const field = await fixture<LyraInput>(html`<lr-input type="email" locale="x-blank-input"
      label="Address" value="oops"></lr-input>`);
    expect(field.validationMessage).to.equal('The value is invalid.');
    expect(field.checkValidity()).to.equal(false);
  });

  it('explains both limits of a time window spanning midnight', async () => {
    const field = await fixture<LyraInputShared>(html`<lr-native-time-input label="Time" min="22:00" max="06:00"
      value="12:00"></lr-native-time-input>`);
    expect(field.validity.rangeUnderflow && field.validity.rangeOverflow).to.equal(true);
    expect(field.validationMessage).to.equal('Time must be between 10:00 PM and 6:00 AM across midnight.');
    for (const time of ['22:00', '00:00', '06:00']) {
      field.value = time;
      expect(field.validationMessage).to.equal('');
    }
  });
});
