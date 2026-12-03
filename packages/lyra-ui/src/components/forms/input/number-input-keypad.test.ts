import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../../translations/ro.js';
import '../../lr-number-input.js';
import type { LyraNumberInput } from './number-input.class.js';

function key(el: LyraNumberInput, text: string): HTMLButtonElement {
  return Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="keypad-key"]'))
    .find(button => button.textContent?.trim() === text)!;
}

it('edits a form-associated value with localized decimal and action keys, limits, and one commit', async () => {
  const form = await fixture<HTMLFormElement>(html`<form style="inline-size: 320px"><lr-number-input keypad
    without-steppers style="--lr-icon-button-size: 44px" locale="ro" label="Sumă" name="amount" value="7" step="any" fraction-digits="2"
    max-digits="4" .strings=${{ kbdBackspaceWord: 'Șterge', periodPickerApply: 'Aplică', cancel: 'Renunță' }}></lr-number-input></form>`);
  const el = form.querySelector('lr-number-input')!;
  const edits: string[] = [];
  const commits: string[] = [];
  el.addEventListener('lr-input', event => edits.push(event.detail.value));
  el.addEventListener('lr-change', event => commits.push(event.detail.value));
  for (const digit of ['1', '2', ',', '3', '4', '5']) key(el, digit).click();
  await el.updateComplete;
  expect(key(el, '⌫').getAttribute('aria-label')).to.equal('Șterge');
  expect(el.shadowRoot!.querySelector('output')!.textContent).to.equal('12,34');
  expect(edits).to.deep.equal(['1', '12', '12', '12.3', '12.34']);
  expect(el.value).to.equal('12.34');
  expect(new FormData(form).get('amount')).to.equal('12.34');
  expect(commits).to.deep.equal([]);
  await waitUntil(() => sinkTexts().includes('12,34'));
  const rect = key(el, '1').getBoundingClientRect();
  expect(rect.width).to.be.at.least(44);
  expect(rect.height).to.be.at.least(44);
  const button = key(el, 'Aplică');
  await focusByKeyboard(button);
  await sendKeys({ press: 'Enter' });
  expect(commits).to.deep.equal(['12.34']);
  expect(el.scrollWidth).to.be.at.most(form.clientWidth);
  await expect(el).to.be.accessible();
});

it('supports integer-only entry, cancellation, external value replacement and disabled controls', async () => {
  const el = await fixture<LyraNumberInput>(html`<lr-number-input label="Count" value="629"></lr-number-input>`);
  expect(el.shadowRoot!.querySelector('[part="keypad"]') === null).to.equal(true);
  el.keypad = true;
  el.fractionDigits = 0;
  el.maxDigits = 2;
  await el.updateComplete;
  expect(key(el, '.') === undefined).to.equal(true);
  key(el, '⌫').click();
  key(el, '3').click();
  expect(el.value).to.equal('62');
  await el.updateComplete;
  key(el, 'Cancel').click();
  expect(el.value).to.equal('629');
  key(el, '1').click();
  el.value = '77';
  await el.updateComplete;
  expect(key(el, 'Cancel').disabled).to.equal(true);
  el.readonly = true;
  await el.updateComplete;
  key(el, '1').click();
  expect(el.value).to.equal('77');
  el.readonly = false;
  el.disabled = true;
  await el.updateComplete;
  expect(key(el, '1').disabled).to.equal(true);
});

it('limits fractional digits independently and applies only valid entries', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-number-input keypad name="amount" label="Amount"
    value="2" fraction-digits="2" max-digits="6" step="0.5" min="0" max="4"></lr-number-input></form>`);
  const el = form.querySelector('lr-number-input')!;
  let commits = 0;
  el.addEventListener('change', () => commits++);
  for (const digit of ['3', '.', '1', '2', '3']) key(el, digit).click();
  await el.updateComplete;
  expect(el.value).to.equal('3.12');
  key(el, 'Apply').click();
  expect(el.validity.stepMismatch).to.equal(true);
  expect(commits).to.equal(0);
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal('2');
  expect(key(el, 'Cancel').disabled).to.equal(true);
  key(el, '4').click();
  await el.updateComplete;
  key(el, 'Apply').click();
  expect(commits).to.equal(1);
});

it('keeps canonical form values and localized native input payloads when cancelling decimal entry', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-number-input keypad localized locale="ro"
    label="Sumă" name="amount" value="7" step="any" .strings=${{ cancel: 'Renunță' }}></lr-number-input></form>`);
  const el = form.querySelector('lr-number-input')!;
  const edits: [string, string | null, FormDataEntryValue | null][] = [];
  let commits = 0;
  form.addEventListener('input', event => {
    const input = event as InputEvent;
    edits.push([input.inputType, input.data, new FormData(form).get('amount')]);
  });
  form.addEventListener('change', () => commits++);
  for (const digit of [',', '5', '⌫', 'Renunță']) {
    key(el, digit).click();
    await el.updateComplete;
  }
  expect(edits).to.deep.equal([
    ['insertReplacementText', ',', '0'],
    ['insertText', '5', '0.5'],
    ['deleteContentBackward', null, '0'],
    ['insertReplacementText', '7', '7'],
  ]);
  expect(commits).to.equal(0);
  expect(el.valueAsNumber).to.equal(7);
});

it('finishes unchanged drafts without a commit and ignores empty backspace and repeated separators', async () => {
  const el = await fixture<LyraNumberInput>(html`<lr-number-input keypad label="Amount" step="any"></lr-number-input>`);
  const edits: string[] = [];
  let commits = 0;
  el.addEventListener('lr-input', event => edits.push(event.detail.value));
  el.addEventListener('lr-change-request', () => commits++);
  el.addEventListener('lr-change', () => commits++);
  key(el, '⌫').click();
  key(el, 'Apply').click();
  expect(edits).to.deep.equal([]);
  key(el, '4').click();
  key(el, '⌫').click();
  await el.updateComplete;
  expect(key(el, 'Apply').disabled).to.equal(false);
  key(el, 'Apply').click();
  await el.updateComplete;
  expect(key(el, 'Cancel').disabled).to.equal(true);
  key(el, '.').click();
  key(el, '.').click();
  await el.updateComplete;
  key(el, 'Cancel').click();
  await el.updateComplete;
  expect(edits).to.deep.equal(['4', '', '0', '']);
  expect(el.shadowRoot!.querySelector('output')!.textContent).to.equal('');
  expect(commits).to.equal(0);
});

it('restores signed decimal text and canonical form data when cancelling backspaces', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-number-input keypad locale="ro" name="n"
    label="Sumă" value="-1.5" step="any" .strings=${{cancel: 'Renunță'}}></lr-number-input></form>`);
  const el = form.querySelector('lr-number-input')!;
  const payloads: (string | null)[] = [];
  form.addEventListener('input', event => payloads.push((event as InputEvent).data));
  for (const action of ['⌫', '⌫', '⌫', 'Renunță']) {
    key(el, action).click();
    await el.updateComplete;
  }
  expect(payloads).to.deep.equal([null, null, null, '-1,5']);
  expect(el.shadowRoot!.querySelector('output')!.textContent).to.equal('-1,5');
  expect(new FormData(form).get('n')).to.equal('-1.5');
});
