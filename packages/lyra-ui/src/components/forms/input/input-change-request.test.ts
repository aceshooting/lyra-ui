import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-input.js';
import '../../lr-number-input.js';
import '../../lr-native-time-input.js';
import '../../../translations/ro.js';
import type { LyraInput } from './input.class.js';

function draft(field: LyraInput, value: string): HTMLInputElement {
  const native = field.shadowRoot!.querySelector('input')!;
  native.value = value;
  native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  return native;
}

for (const commit of ['Enter', 'Tab']) {
  it(`vetoes typed edits on ${commit} and restores form data and the pristine default relationship`, async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-input name="amount" label="Amount" type="number" value="4"></lr-input>
      <button type="button">Next</button></form>`);
    const field = form.querySelector('lr-input')!;
    const seen: string[] = [];
    field.addEventListener('lr-change-request', event => {
      seen.push(`${event.detail.previousValue}→${event.detail.value}`);
      event.preventDefault();
    });
    for (const type of ['change', 'lr-change', 'submit']) form.addEventListener(type, event => {
      event.preventDefault();
      seen.push(type);
    });
    await focusByKeyboard(field.shadowRoot!.querySelector('input')!);
    await sendKeys({ press: 'End' });
    await sendKeys({ type: '2' });
    expect(new FormData(form).get('amount')).to.equal('42');
    await sendKeys({ press: commit });
    await waitUntil(() => field.value === '4');
    expect(new FormData(form).get('amount')).to.equal('4');
    expect(field.shadowRoot!.querySelector('input')!.value).to.equal('4');
    expect(seen).to.deep.equal(['4→42']);
    field.defaultValue = '6';
    expect(field.value).to.equal('6');
  });
}

it('uses authoritative replacements, reset and reconnection as the next edit baseline', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-input name="q" label="Query" value="initial"></lr-input></form>`);
  const field = form.querySelector('lr-input')!;
  const previous: string[] = [];
  field.addEventListener('lr-change-request', event => {
    previous.push(event.detail.previousValue);
    if (previous.length === 1) field.value = 'replacement';
    event.preventDefault();
  });
  const commit = (text: string) => draft(field, text).dispatchEvent(new Event('change', { bubbles: true }));
  commit('first');
  expect(field.value).to.equal('replacement');
  commit('second');
  expect(field.value).to.equal('replacement');
  form.reset();
  commit('third');
  expect(field.value).to.equal('initial');
  draft(field, 'retained');
  field.remove();
  form.append(field);
  await field.updateComplete;
  commit('fourth');
  expect(field.value).to.equal('retained');
  expect(previous).to.deep.equal(['initial', 'replacement', 'initial', 'retained']);
});

it('vetoes localized stepping and keypad Apply with canonical values', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-number-input name="amount" localized keypad
    locale="ro" value="1.5" step="0.5" label="Sumă" .strings=${{ periodPickerApply: 'Apply' }}></lr-number-input></form>`);
  const field = form.querySelector('lr-number-input')!;
  const proposed: string[] = [];
  const committed: string[] = [];
  field.addEventListener('lr-change-request', event => {
    proposed.push(`${event.detail.previousValue}→${event.detail.value}`);
    event.preventDefault();
  });
  form.addEventListener('change', () => committed.push('change'));
  field.shadowRoot!.querySelector<HTMLButtonElement>('[part~="stepper-up"]')!.click();
  const press = async (label: string) => {
    [...field.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="keypad-key"]')]
      .find(button => button.textContent?.trim() === label)!.click();
    await field.updateComplete;
  };
  await press('2');
  await press('Apply');
  expect(proposed).to.deep.equal(['1.5→2', '1.5→2']);
  expect(committed).to.deep.equal([]);
  expect(field.shadowRoot!.querySelector('input')!.value).to.equal('1,5');
  expect(new FormData(form).get('amount')).to.equal('1.5');
});

it('commits once across Enter and blur, then uses that value for the next proposal', async () => {
  const wrapper = await fixture(html`<div><lr-input label="Query" value="a"></lr-input><button>Next</button></div>`);
  const field = wrapper.querySelector('lr-input')!;
  const seen: string[] = [];
  field.addEventListener('lr-change-request', event => seen.push(`${event.detail.previousValue}→${event.detail.value}`));
  field.addEventListener('change', () => seen.push('change'));
  field.addEventListener('lr-change', event => seen.push(event.detail.value));
  await focusByKeyboard(field.shadowRoot!.querySelector('input')!);
  await sendKeys({ press: 'End' });
  await sendKeys({ type: 'b' });
  await sendKeys({ press: 'Enter' });
  await sendKeys({ press: 'Tab' });
  const control = draft(field, 'abc');
  control.dispatchEvent(new Event('change', { bubbles: true }));
  expect(seen).to.deep.equal(['a→ab', 'change', 'ab', 'ab→abc', 'change', 'abc']);
});

it('preserves a native time field when its whole-time proposal is vetoed', async () => {
  const field = await fixture(html`<lr-native-time-input label="Time" value="09:30"></lr-native-time-input>`);
  const control = field.shadowRoot!.querySelector('input')!;
  let proposals = 0;
  field.addEventListener('lr-change-request', event => {
    proposals++;
    event.preventDefault();
  });
  control.value = '10:15';
  control.dispatchEvent(new Event('change', { bubbles: true }));
  expect(proposals).to.equal(1);
  expect(control.value).to.equal('09:30');
});
