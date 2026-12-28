import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { accessibleName } from '../../../../test/accessible-name.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../../translations/ar/shared.js';
import '../../../translations/ar/forms.js';
import '../../lr-duration-input.js';
import type { LyraDurationInput } from './duration-input.class.js';
import { durationWholeSeconds, parseDurationDraft } from './duration-value.js';

function edit(field: LyraDurationInput, text: string, type: 'input' | 'change' = 'input'): void {
  field.input!.value = text;
  field.input!.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
}

it('revalidates the submitted amount in the same task as a unit change', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-duration-input name="elapsed" value="0.5"></lr-duration-input></form>`);
  const field = form.querySelector('lr-duration-input')!;
  await field.updateComplete;
  let submits = 0;
  form.addEventListener('submit', event => { event.preventDefault(); submits++; });
  field.unit = 'seconds';
  form.requestSubmit();
  expect(submits).to.equal(0);
  await field.updateComplete;
  field.unit = 'minutes';
  form.requestSubmit();
  expect(submits).to.equal(1);
});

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

it('normalizes negative zero and the closed unit and format vocabularies', async () => {
  const field = await fixture<LyraDurationInput>(html`<lr-duration-input value="-0" label="Effort" locale="en"></lr-duration-input>`);
  expect(Object.is(field.value, 0)).to.equal(true);
  expect(field.input!.value).to.equal('0:00');
  field.value = -0;
  expect(Object.is(field.value, 0)).to.equal(true);
  field.setAttribute('format', 'bogus');
  field.setAttribute('unit', 'hours');
  expect(field.format).to.equal('h:mm');
  expect(field.unit).to.equal('minutes');
  field.removeAttribute('format');
  field.removeAttribute('unit');
  expect(field.format).to.equal('h:mm');
  expect(field.unit).to.equal('minutes');
  edit(field, '1:');
  expect(field.validationMessage).to.include('h:mm');
  expect(field.validationMessage).not.to.include('null');
});

it('names a whitespace-captioned field and lets slotted error content replace the surfaced message', async () => {
  const blank = await fixture<LyraDurationInput>(html`<lr-duration-input label="   " locale="en"></lr-duration-input>`);
  expect(accessibleName(blank.input!)).to.equal('Duration');
  const errorText = (field: LyraDurationInput) => field.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim();
  const plain = await fixture<LyraDurationInput>(html`<lr-duration-input label="Effort" locale="en"></lr-duration-input>`);
  edit(plain, '1:', 'change');
  await plain.updateComplete;
  expect(errorText(plain)).to.equal(plain.validationMessage);
  const slotted = await fixture<LyraDurationInput>(html`<lr-duration-input label="Effort" locale="en"
    ><span slot="error">Enter the effort as hours and minutes</span></lr-duration-input>`);
  edit(slotted, '1:', 'change');
  await slotted.updateComplete;
  expect(slotted.validity.badInput).to.equal(true);
  expect(errorText(slotted)).to.equal('');
});

it('drops a blank committed draft and re-formats a valid draft when the inherited locale changes', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div lang="ar-u-nu-arab"><lr-duration-input label="Effort"></lr-duration-input></div>`);
  const field = wrapper.querySelector('lr-duration-input')!;
  edit(field, '   ', 'change');
  await field.updateComplete;
  expect(field.input!.value).to.equal('');
  edit(field, '٢:٣٠');
  expect(field.value).to.equal(150);
  wrapper.setAttribute('lang', 'en');
  await waitUntil(() => field.input!.value === '2:30');
});

it('keeps the duration text left to right in a right-to-left layout', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div dir="rtl"><lr-duration-input label="Effort" value="90" locale="en"></lr-duration-input></div>`);
  const field = wrapper.querySelector('lr-duration-input')!;
  expect(field.input!.getAttribute('dir')).to.equal('ltr');
  expect(getComputedStyle(field.input!).direction).to.equal('ltr');
});

it('updates the native input value without mutating its defaultValue attribute on edits', async () => {
  const field = await fixture<LyraDurationInput>(html`<lr-duration-input label="Effort" value="90" locale="en"></lr-duration-input>`);
  expect(field.input!.value).to.equal('1:30');
  expect(field.input!.defaultValue).to.equal('');
  edit(field, '2:15');
  await field.updateComplete;
  expect(field.input!.value).to.equal('2:15');
  expect(field.input!.defaultValue).to.equal('');
  field.value = 30;
  await field.updateComplete;
  expect(field.input!.value).to.equal('0:30');
  expect(field.input!.defaultValue).to.equal('');
});

it('exposes appearance, pill, labelDisplay, :state(blank), and data-invalid aligned with sibling inputs', async () => {
  const field = await fixture<LyraDurationInput>(html`<lr-duration-input label="Effort" required locale="en"></lr-duration-input>`);
  const wrapper = field.shadowRoot!.querySelector<HTMLElement>('[part~="input-wrapper"]')!;
  const label = field.shadowRoot!.querySelector<HTMLElement>('[part="form-control-label"]')!;
  expect(field.appearance).to.equal('outlined');
  expect(field.pill).to.equal(false);
  expect(field.labelDisplay).to.equal('visible');
  expect(field.matches(':state(blank)')).to.equal(true);
  expect(field.hasAttribute('data-invalid')).to.equal(false);

  const outlinedRadius = getComputedStyle(wrapper).borderTopLeftRadius;
  field.pill = true;
  field.appearance = 'filled';
  field.labelDisplay = 'hidden';
  await field.updateComplete;
  expect(field.hasAttribute('pill')).to.equal(true);
  expect(field.getAttribute('appearance')).to.equal('filled');
  expect(field.getAttribute('label-display')).to.equal('hidden');
  expect(getComputedStyle(wrapper).borderTopLeftRadius).to.not.equal(outlinedRadius);
  expect(getComputedStyle(label).width).to.equal('1px');
  expect(accessibleName(field.input!)).to.equal('Effort');

  field.setAttribute('appearance', 'bogus');
  field.setAttribute('label-display', 'bogus');
  await field.updateComplete;
  expect(field.appearance).to.equal('outlined');
  expect(field.labelDisplay).to.equal('visible');

  edit(field, '1:');
  await field.updateComplete;
  expect(field.matches(':state(blank)')).to.equal(false);
  expect(field.hasAttribute('data-invalid')).to.equal(true);
  edit(field, '1:30', 'change');
  await field.updateComplete;
  expect(field.matches(':state(blank)')).to.equal(false);
  expect(field.hasAttribute('data-invalid')).to.equal(false);
  edit(field, '', 'change');
  await field.updateComplete;
  expect(field.matches(':state(blank)')).to.equal(true);
  expect(field.hasAttribute('data-invalid')).to.equal(true);
});

it('validates second-sized steps relative to the minimum and reports the unit', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <lr-duration-input label="Time" name="elapsed" unit="seconds" format="hh:mm:ss"
      min="17" step="15" value="17"></lr-duration-input>
  </form>`);
  const el = form.querySelector('lr-duration-input')!;
  expect(el.validity.valid).to.equal(true);
  edit(el, '00:00:31');
  await el.updateComplete;
  expect(el.input!.getAttribute('aria-invalid')).to.equal('true');
  expect(el.validity.stepMismatch).to.equal(true);
  expect(el.validationMessage).to.equal('Enter a duration in increments of 15 seconds.');
  edit(el, '00:00:32', 'change');
  await el.updateComplete;
  expect(el.validity.valid).to.equal(true);
  expect(el.input!.getAttribute('aria-invalid')).to.equal('false');
  expect(new FormData(form).get('elapsed')).to.equal('32');
});

describe('lr-duration-input attribute defaults and large values', () => {
  it('restores the false and off defaults when spellcheck, autocorrect or autocomplete is removed', async () => {
    const field = await fixture<LyraDurationInput>(html`<lr-duration-input label="Paid time" spellcheck="true" autocorrect="on" autocomplete="name"></lr-duration-input>`);
    expect([field.spellcheck, field.autocorrect, field.autocomplete]).to.deep.equal([true, true, 'name']);
    field.removeAttribute('spellcheck');
    field.removeAttribute('autocorrect');
    field.removeAttribute('autocomplete');
    await field.updateComplete;
    expect([field.spellcheck, field.autocorrect, field.autocomplete]).to.deep.equal([false, false, 'off']);
    expect(field.input!.getAttribute('spellcheck')).to.equal('false');
    expect(field.input!.getAttribute('autocomplete')).to.equal('off');
    field.autocorrect = null as unknown as boolean;
    expect(field.autocorrect, 'a null write keeps the off default').to.equal(false);
  });

  it('accepts a parsed whole-second duration whose minute amount is not exact in binary', async () => {
    const field = await fixture<LyraDurationInput>(html`<lr-duration-input label="Paid time" unit="minutes" step="0.016666666666666666"></lr-duration-input>`);
    // 279620 h 16 min 2 s: the minute amount round-trips to the seconds only within float error.
    edit(field, '279620:16:02', 'change');
    expect(field.value).to.equal(1_006_632_962 / 60);
    expect(field.validity.badInput).to.equal(false);
    expect(field.validity.stepMismatch, 'one second is a whole number of steps').to.equal(false);
    expect(field.validity.valid).to.equal(true);
    field.value = 1.5 + 1e-9;
    expect(field.validity.badInput, 'a fraction of a second is still bad input').to.equal(true);
    field.step = Number.MIN_VALUE;
    field.value = 1;
    expect(field.validity.stepMismatch, 'a step ratio past the number range cannot be verified').to.equal(true);
  });
});

describe('lr-duration-input amounts near the safe-integer ceiling', () => {
  it('rejects a fraction of a second at any magnitude', async () => {
    const field = await fixture<LyraDurationInput>(html`<lr-duration-input label="Elapsed" unit="seconds"></lr-duration-input>`);
    field.value = 3e14 + 0.5;
    expect(field.validity.badInput, 'seconds').to.equal(true);
    field.value = 3e14 + 1;
    expect(field.validity.valid, 'whole seconds').to.equal(true);
    field.unit = 'minutes';
    field.value = (3e14 + 0.5) / 60;
    await field.updateComplete;
    expect(field.validity.badInput, 'minutes').to.equal(true);
    field.value = (3e14 + 1) / 60;
    expect(field.validity.valid, 'whole seconds in minutes').to.equal(true);
  });

  it('reports a step mismatch for ratios too large to judge and for one second off a whole-second step', async () => {
    const field = await fixture<LyraDurationInput>(html`<lr-duration-input label="Elapsed" unit="seconds"></lr-duration-input>`);
    field.value = 1;
    field.step = 3e-15;
    await field.updateComplete;
    expect(field.validity.stepMismatch, 'tiny step').to.equal(true);
    field.step = 7;
    field.value = 7 * 4e14;
    await field.updateComplete;
    expect(field.validity.valid, 'on the grid').to.equal(true);
    field.value = 7 * 4e14 + 1;
    expect(field.validity.stepMismatch, 'one second off').to.equal(true);
    field.step = 0.1;
    field.value = 3;
    await field.updateComplete;
    expect(field.validity.valid, 'a decimal step still tolerates rounding').to.equal(true);
  });
});

describe('lr-duration-input readonly and size attributes', () => {
  it('validates again in the task that clears readonly and shows the error in the same render', async () => {
    const field = await fixture<LyraDurationInput>(html`<lr-duration-input label="Paid time" required></lr-duration-input>`);
    field.reportValidity();
    field.readonly = true;
    expect([field.hasAttribute('readonly'), field.checkValidity()]).to.deep.equal([true, true]);
    await field.updateComplete;
    expect(field.input!.getAttribute('aria-invalid')).to.equal('false');
    field.readonly = false;
    expect([field.hasAttribute('readonly'), field.checkValidity()]).to.deep.equal([false, false]);
    await field.updateComplete;
    expect(field.input!.getAttribute('aria-invalid')).to.equal('true');
    expect(field.shadowRoot!.querySelector<HTMLElement>('[part~="error"]')!.hidden).to.equal(false);
    field.setAttribute('readonly', '');
    expect(field.readonly).to.equal(true);
    field.removeAttribute('readonly');
    expect(field.readonly).to.equal(false);
  });

  it('restores the size and label-placement defaults when the attributes are removed', async () => {
    const field = await fixture<LyraDurationInput>(html`<lr-duration-input label="Paid time" size="l" label-placement="start"></lr-duration-input>`);
    field.removeAttribute('size');
    field.removeAttribute('label-placement');
    await field.updateComplete;
    expect([field.size, field.labelPlacement]).to.deep.equal(['m', 'top']);
    field.setAttribute('size', 'huge');
    field.setAttribute('label-placement', 'sideways');
    expect([field.size, field.labelPlacement]).to.deep.equal(['m', 'top']);
  });
});

it('forwards editing hints and an intentionally empty accessible name', async () => {
  const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(html`<lr-duration-input aria-label=""
    autocapitalize="words" autocomplete="on"></lr-duration-input>`);
  const input = el.shadowRoot!.querySelector('[part="input"]')!;
  expect(['autocapitalize', 'autocomplete', 'aria-label'].map((name) => input.getAttribute(name))).to.deep.equal(['words', 'on', '']);
});

it('refuses an amount that seconds cannot represent exactly', () => {
  expect(durationWholeSeconds(Number.MAX_SAFE_INTEGER, 'minutes')).to.equal(null);
  // Exact as seconds, but the same time in minutes rounds to another second.
  expect(parseDurationDraft('2501999792983:00:31', 'seconds', 'h:mm', 'en')).to.equal(9007199254738831);
  expect(parseDurationDraft('2501999792983:00:31', 'minutes', 'h:mm', 'en')).to.equal(null);
});

it('keeps reading a locale\'s own separator after many other locales', () => {
  for (let index = 0; index < 70; index++) {
    expect(parseDurationDraft('1:30', 'minutes', 'h:mm', `en-u-ca-gregory-x-n${index}`)).to.equal(90);
  }
  expect(parseDurationDraft('1.30', 'minutes', 'h:mm', 'fi')).to.equal(90);
});

it('reads a blank value attribute as no value, clears its default and forwards keyboard hints', async () => {
  const field = await fixture<LyraDurationInput>(html`
    <lr-duration-input label="Paid time" value=" " autocapitalize="none" autocomplete="off"></lr-duration-input>`);
  expect(field.value).to.equal(null);
  expect(field.input!.getAttribute('autocapitalize')).to.equal('none');
  expect(field.input!.getAttribute('autocomplete')).to.equal('off');
  field.defaultValue = 15;
  await field.updateComplete;
  expect(field.getAttribute('value')).to.equal('15');
  field.defaultValue = null;
  await field.updateComplete;
  expect(field.hasAttribute('value')).to.equal(false);
  expect(field.value).to.equal(null);
});

it('exposes static validators for form integration', async () => {
  const field = await fixture<LyraDurationInput>(html`<lr-duration-input required label="Duration"></lr-duration-input>`);
  const ctor = field.constructor as { validators?: Array<{ check(el: LyraDurationInput): unknown }> };
  expect(Array.isArray(ctor.validators) && ctor.validators.length > 0).to.equal(true);
  expect(field.checkValidity()).to.equal(false);
  field.value = 30;
  expect(field.checkValidity()).to.equal(true);
});
