import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { accessibleName } from '../../../../test/accessible-name.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../../translations/ar/shared.js';
import '../../../translations/ar/forms.js';
import '../../lr-duration-input.js';
import type { LyraDurationInput } from './duration-input.class.js';

function edit(field: LyraDurationInput, text: string, type: 'input' | 'change' = 'input'): void {
  field.input!.value = text;
  field.input!.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
}

it('submits the parsed amount, preserves incomplete drafts and restores a dirty default on reset', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <lr-duration-input name="paid" label="Paid time" hint="Hours and minutes" value="475" required></lr-duration-input>
  </form>`);
  const field = form.querySelector('lr-duration-input')!;
  await field.updateComplete;
  expect(field.input!.value).to.equal('7:55');
  expect(new FormData(form).get('paid')).to.equal('475');
  const inputs: (number | null)[] = [];
  const changes: (number | null)[] = [];
  field.addEventListener('lr-input', event => inputs.push(event.detail.value));
  field.addEventListener('lr-change', event => changes.push(event.detail.value));
  edit(field, '32:');
  expect(field.value).to.equal(null);
  expect(field.validity.badInput).to.equal(true);
  expect(field.validity.valueMissing).to.equal(false);
  expect(new FormData(form).has('paid')).to.equal(false);
  await field.updateComplete;
  expect(field.input!.value).to.equal('32:');
  expect(field.input!.getAttribute('aria-invalid')).to.equal('true');
  expect(field.input!.getAttribute('aria-describedby')).to.equal('duration-error duration-hint');
  edit(field, '32:15');
  edit(field, '32:15', 'change');
  expect(inputs).to.deep.equal([null, 1935]);
  expect(changes).to.deep.equal([1935]);
  expect(new FormData(form).get('paid')).to.equal('1935');
  edit(field, '');
  expect(field.validity.valueMissing).to.equal(true);
  let canceled = false;
  field.addEventListener('lr-invalid', event => {
    event.preventDefault();
    canceled = event.defaultPrevented;
  }, { once: true });
  expect(field.checkValidity()).to.equal(false);
  expect(canceled).to.equal(true);
  edit(field, '0', 'change');
  expect(field.validity.valid).to.equal(true);
  expect(new FormData(form).get('paid')).to.equal('0');
  field.setAttribute('value', '120');
  expect(field.value).to.equal(0);
  field.setCustomValidity('Approval required');
  form.reset();
  await field.updateComplete;
  expect(field.value).to.equal(120);
  expect(field.input!.value).to.equal('2:00');
  expect(field.validationMessage).to.equal('Approval required');
  field.setCustomValidity('');
  expect(field.checkValidity()).to.equal(true);
});

it('applies numeric constraints in seconds including step bases and localized error overrides', async () => {
  const field = await fixture<LyraDurationInput>(html`<lr-duration-input unit="seconds" format="hh:mm:ss"
    min="5" max="25" step="10" label="Effort" locale="en"
    .strings=${{ durationInputMinimum: 'Minimum {min}', durationInputMaximum: 'Maximum {max}',
      durationInputStep: 'Interval {step}', durationInputInvalid: 'Expected {format}' }}></lr-duration-input>`);
  edit(field, '00:00:04');
  expect(field.validity.rangeUnderflow).to.equal(true);
  expect(field.validationMessage).to.equal('Minimum 5 seconds');
  edit(field, '00:00:30');
  expect(field.validity.rangeOverflow).to.equal(true);
  expect(field.validationMessage).to.equal('Maximum 25 seconds');
  edit(field, '00:00:06');
  expect(field.validity.stepMismatch).to.equal(true);
  expect(field.validationMessage).to.equal('Interval 10 seconds');
  edit(field, '00:00:15', 'change');
  expect(field.value).to.equal(15);
  expect(field.validity.valid).to.equal(true);
  field.min = NaN;
  field.max = Infinity;
  field.step = Infinity;
  await field.updateComplete;
  expect(field.validity.valid).to.equal(true);
  edit(field, '02:');
  expect(field.validationMessage).to.equal('Expected hh:mm:ss');
  field.value = null;
  await field.updateComplete;
  expect(field.input!.value).to.equal('');
  expect(field.validationMessage).to.equal('');
  field.value = 0.25;
  expect(field.validity.badInput).to.equal(true);
  field.value = Infinity;
  expect(field.value).to.equal(null);
});

it('uses localized digits, forwards caption and hint, and respects readonly and inherited disablement', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><fieldset><lr-duration-input name="hours" locale="ar-u-nu-arab"
    format="hh:mm:ss" unit="seconds"><span slot="label">Elapsed</span><span slot="hint">Include seconds</span>
    </lr-duration-input></fieldset></form>`);
  const field = form.querySelector('lr-duration-input')!;
  await field.updateComplete;
  await expect(field).to.be.accessible();
  expect(accessibleName(field.input!)).to.equal('Elapsed');
  field.setAttribute('aria-label', 'Total elapsed time');
  await field.updateComplete;
  expect(accessibleName(field.input!)).to.equal('Total elapsed time');
  edit(field, '٢٨:٠٧:٠٥', 'change');
  expect(field.value).to.equal(101225);
  await field.updateComplete;
  expect(field.input!.value).to.equal('٢٨:٠٧:٠٥');
  field.readonly = true;
  await field.updateComplete;
  edit(field, '12:00:00');
  expect(field.value).to.equal(101225);
  form.querySelector('fieldset')!.disabled = true;
  await field.updateComplete;
  expect(field.input!.disabled).to.equal(true);
  expect(new FormData(form).has('hours')).to.equal(false);
});

it('restores persisted values and preserves exact seconds when changing presentation', async () => {
  const field = await fixture<LyraDurationInput>(html`<lr-duration-input label="Time" locale="en"></lr-duration-input>`);
  expect(field.value).to.equal(null);
  expect(field.unit).to.equal('minutes');
  expect(field.format).to.equal('h:mm');
  field.formStateRestoreCallback('1.5', 'restore');
  await field.updateComplete;
  expect(field.input!.value).to.equal('0:01:30');
  field.format = 'hh:mm:ss';
  await field.updateComplete;
  expect(field.input!.value).to.equal('00:01:30');
  field.unit = 'seconds';
  field.value = 1;
  await field.updateComplete;
  expect(field.input!.value).to.equal('00:00:01');
  await focusByKeyboard(field);
  expect(field.shadowRoot!.activeElement === field.input).to.equal(true);
  field.blur();
  field.formStateRestoreCallback(new FormData(), 'restore');
  expect(field.value).to.equal(null);
});

it('submits the current duration on Enter and respects invalid drafts and readonly fields', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-duration-input label="Time" name="elapsed" required>
    </lr-duration-input><button type="submit" id="save">Save</button></form>`);
  const field = form.querySelector('lr-duration-input')!;
  const submissions: (FormDataEntryValue | null)[] = [];
  const submitters: (string | undefined)[] = [];
  form.addEventListener('submit', event => {
    event.preventDefault();
    submitters.push(event.submitter?.id);
    submissions.push(new FormData(form).get('elapsed'));
  });
  await focusByKeyboard(field);
  edit(field, '1:');
  await sendKeys({ press: 'Enter' });
  expect(submissions).to.deep.equal([]);
  edit(field, '1:30');
  await sendKeys({ press: 'Enter' });
  expect(submissions).to.deep.equal(['90']);
  expect(submitters).to.deep.equal(['save']);
  field.readonly = true;
  await field.updateComplete;
  await sendKeys({ press: 'Enter' });
  expect(submissions).to.deep.equal(['90']);
});
