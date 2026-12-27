import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../test/expected-locale-fallbacks.js';
import type { LyraOtpInput } from './otp-input/otp-input.class.js';
import type { LyraPhoneInput } from './phone-input/phone-input.class.js';
import type { LyraNumberInput } from './input/number-input.class.js';
import type { LyraTimeInput } from './input/time-input.class.js';
import '../lr-otp-input.js';
import '../lr-phone-input.js';
import '../lr-number-input.js';
import '../lr-time-input.js';

for (const lang of ['ar', 'ar-EG', 'fa']) {
  expectLocaleFallback(lang, [
    'otpInputIncomplete', 'otpInputLabel', 'fieldRequired', 'valueInvalid', 'phoneInputIncomplete', 'phoneInputInvalid', 'countryPickerLabel',
    'numberInputDecrease', 'numberInputIncrease', 'timeInputHour', 'timeInputMinute', 'timeInputSecond', 'timeInputEmptySegment',
    'timeInputOpen', 'timeInputPopup', 'timeInputInvalid', 'timeInputAm', 'timeInputPm', 'timeInputIncomplete', 'inputMinimum', 'inputMaximum', 'inputStepMismatch', 'clear', 'select',
  ]);
}

function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.setSelectionRange(text.length, text.length);
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: text, inputType: 'insertText' }));
}

function press(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
}

const LANGUAGES = [['ar', '٠١٢٣٤٥٦٧٨٩'], ['ar-EG', '٠١٢٣٤٥٦٧٨٩'], ['fa', '۰۱۲۳۴۵۶۷۸۹'], ['en', '٠١٢٣٤٥٦٧٨٩']] as const;

for (const [lang, digits] of LANGUAGES) {
  const native = (text: string): string => text.replace(/\d/g, (digit) => digits[Number(digit)]!);

  describe(`digits of the script on a page in ${lang}`, () => {
    it('fills lr-otp-input by key, by edit and by paste', async () => {
      const el = await fixture<LyraOtpInput>(html`<lr-otp-input lang=${lang} length="4" label="Code"></lr-otp-input>`);
      const control = el.shadowRoot!.querySelector('input')!;
      for (const key of native('1204')) press(control, key);
      expect(el.value).to.equal('1204');
      type(control, native('5678'));
      expect(el.value).to.equal('5678');
      const clipboardData = new DataTransfer();
      clipboardData.setData('text', native('90 12'));
      const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(paste, 'clipboardData', { value: clipboardData });
      control.dispatchEvent(paste);
      expect(el.value).to.equal('9012');
    });

    it('makes a valid number in lr-phone-input and keeps the caret', async () => {
      const el = await fixture<LyraPhoneInput>(html`<lr-phone-input lang=${lang} label="Phone"></lr-phone-input>`);
      const control = el.shadowRoot!.querySelector('input')!;
      control.value = native('+12025550123');
      control.setSelectionRange(5, 5);
      control.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: native('2') }));
      expect(el.value).to.equal('+12025550123');
      expect(el.validity.valid).to.equal(true);
      expect(control.value).to.equal('+12025550123');
      expect(control.selectionStart).to.equal(5);
      type(control, native('+1202'));
      expect(el.inputValue).to.equal('+1202');
      expect(el.value).to.equal('+1202');
      type(control, native('0202'));
      expect(el.getAttribute('data-phone-status')).to.equal('incomplete');
    });

    it('reaches the value of lr-number-input localized', async () => {
      const el = await fixture<LyraNumberInput>(html`<lr-number-input localized lang=${lang} label="Amount"></lr-number-input>`);
      type(el.shadowRoot!.querySelector('input')!, native('1234'));
      expect(el.value).to.equal('1234');
      expect(el.validity.valid).to.equal(true);
    });

    it('sets the segments of lr-time-input', async () => {
      const el = await fixture<LyraTimeInput>(html`<lr-time-input lang=${lang} hour-format="24" label="Start"></lr-time-input>`);
      await focusByKeyboard(el);
      for (const key of native('1430')) press(el.shadowRoot!.activeElement!, key);
      await sendKeys({ press: 'Tab' });
      expect(el.value).to.equal('14:30');
    });
  });
}
