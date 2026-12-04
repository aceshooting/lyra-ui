import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-input.js';
import type { LyraInput } from './input.class.js';

function keys(el: LyraInput): HTMLButtonElement[] {
  return Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="keypad-key"]'));
}

function key(el: LyraInput, text: string): HTMLButtonElement {
  return keys(el).find(button => button.textContent?.trim() === text)!;
}

it('renders no keypad unless opted in', async () => {
  const el = await fixture<LyraInput>(html`<lr-input label="Tax ID"></lr-input>`);
  expect(el.keypad).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="keypad"]') === null).to.equal(true);
});

it('inserts digits at the caret of a free-text field and keeps form value and events in sync', async () => {
  const form = await fixture<HTMLFormElement>(html`<form style="inline-size: 320px"><lr-input keypad
    style="--lr-icon-button-size: 44px" label="Tax ID" name="tax" value="RO"></lr-input></form>`);
  const el = form.querySelector('lr-input')!;
  const events: string[] = [];
  el.addEventListener('input', event => events.push(`input:${(event as InputEvent).inputType}:${(event as InputEvent).data}`));
  el.addEventListener('lr-input', event => events.push(`lr-input:${event.detail.value}`));
  el.addEventListener('change', () => events.push('change'));
  el.addEventListener('lr-change', event => events.push(`lr-change:${event.detail.value}`));
  expect(keys(el).map(button => button.textContent!.trim())).to.deep.equal(
    ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '⌫'],
  );
  key(el, '1').click();
  key(el, '2').click();
  await el.updateComplete;
  expect(el.value).to.equal('RO12');
  expect(new FormData(form).get('tax')).to.equal('RO12');
  expect(events).to.deep.equal([
    'input:insertText:1', 'lr-input:RO1', 'change', 'lr-change:RO1',
    'input:insertText:2', 'lr-input:RO12', 'change', 'lr-change:RO12',
  ]);
  // Caret between the letters: the digit lands there and the caret follows it.
  el.setSelectionRange(1, 1);
  key(el, '3').click();
  await el.updateComplete;
  expect(el.value).to.equal('R3O12');
  expect(el.selectionStart).to.equal(2);
  // A selection is replaced; backspace removes the character before the caret.
  el.setSelectionRange(3, 5);
  key(el, '9').click();
  key(el, '⌫').click();
  await el.updateComplete;
  expect(el.value).to.equal('R3O');
  expect(el.input!.value).to.equal('R3O');
  const rect = key(el, '1').getBoundingClientRect();
  expect(rect.width).to.be.at.least(44);
  expect(rect.height).to.be.at.least(44);
  expect(el.scrollWidth).to.be.at.most(form.clientWidth);
  await expect(el).to.be.accessible();
});

it('activates keys from the keyboard and localizes the group and backspace names', async () => {
  const el = await fixture<LyraInput>(html`<lr-input keypad label="Cod fiscal" value="7"
    .strings=${{ kbdBackspaceWord: 'Șterge' }}></lr-input>`);
  expect(el.shadowRoot!.querySelector('[part="keypad"]')!.getAttribute('aria-label')).to.equal('Cod fiscal');
  expect(key(el, '⌫').getAttribute('aria-label')).to.equal('Șterge');
  await focusByKeyboard(key(el, '5'));
  await sendKeys({ press: 'Enter' });
  expect(el.value).to.equal('75');
  const fallback = await fixture<LyraInput>(html`<lr-input keypad aria-label="Search"></lr-input>`);
  expect(key(fallback, '⌫').getAttribute('aria-label')).to.equal('Backspace');
  expect(fallback.shadowRoot!.querySelector('[part="keypad"]')!.getAttribute('aria-label')).to.equal('Search');
});

it('respects maxlength, validity, disabled, readonly, veto and form reset', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-input keypad name="id" label="ID" value="A1"
    maxlength="3" pattern="[A-Z][0-9]+"></lr-input></form>`);
  const el = form.querySelector('lr-input')!;
  key(el, '⌫').click();
  await el.updateComplete;
  expect(el.value).to.equal('A');
  expect(el.validity.patternMismatch).to.equal(true);
  key(el, '2').click();
  key(el, '3').click();
  key(el, '4').click();
  await el.updateComplete;
  expect(el.value).to.equal('A23');
  expect(el.validity.valid).to.equal(true);
  el.addEventListener('lr-change-request', event => event.preventDefault(), { once: true });
  key(el, '⌫').click();
  await el.updateComplete;
  expect(el.value).to.equal('A23');
  el.readonly = true;
  await el.updateComplete;
  expect(key(el, '⌫').disabled).to.equal(true);
  el.readonly = false;
  el.disabled = true;
  await el.updateComplete;
  expect(keys(el).every(button => button.disabled)).to.equal(true);
  el.disabled = false;
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal('A1');
  expect(new FormData(form).get('id')).to.equal('A1');
});

it('backspace at the start is inert and never splits a surrogate pair', async () => {
  const el = await fixture<LyraInput>(html`<lr-input keypad label="Note" value="a😀"></lr-input>`);
  let edits = 0;
  el.addEventListener('lr-input', () => edits++);
  el.setSelectionRange(0, 0);
  key(el, '⌫').click();
  expect(edits).to.equal(0);
  el.setSelectionRange(3, 3);
  key(el, '⌫').click();
  expect(el.value).to.equal('a');
});

it('lays the keypad out under dir="rtl" and renders nothing for caretless types', async () => {
  const el = await fixture<HTMLDivElement>(html`<div dir="rtl" style="inline-size: 320px"><lr-input keypad label="ID"></lr-input></div>`);
  const input = el.querySelector('lr-input')!;
  await input.updateComplete;
  const seven = key(input, '7').getBoundingClientRect();
  const nine = key(input, '9').getBoundingClientRect();
  expect(seven.left > nine.left).to.equal(true);
  input.type = 'email';
  await input.updateComplete;
  expect(input.shadowRoot!.querySelector('[part="keypad"]') === null).to.equal(true);
});

it('backspace deletes a whole selection, not just the character before the caret', async () => {
  const el = await fixture<LyraInput>(html`<lr-input keypad label="ID" value="AB1234"></lr-input>`);
  const types: string[] = [];
  el.addEventListener('input', event => types.push((event as InputEvent).inputType));
  el.setSelectionRange(2, 5);
  key(el, '⌫').click();
  await el.updateComplete;
  expect(el.value).to.equal('AB4');
  expect(el.selectionStart).to.equal(2);
  expect(types).to.deep.equal(['deleteContentBackward']);
});

it('feeds keypad taps into the debounce like keystrokes, settling once after the last tap', async () => {
  const el = await fixture<LyraInput>(html`<lr-input keypad debounce="40" label="ID"></lr-input>`);
  const settled: string[] = [];
  el.addEventListener('lr-input-settled', event => settled.push(event.detail.value));
  key(el, '4').click();
  key(el, '2').click();
  await el.updateComplete;
  expect(settled, 'nothing settles while taps keep arriving').to.deep.equal([]);
  // wait-reason: proving the 40 ms debounce settles exactly once needs real time past it, with margin.
  await new Promise(resolve => setTimeout(resolve, 160));
  expect(el.value).to.equal('42');
  expect(settled).to.deep.equal(['42']);
});

it('lets an lr-input listener that rewrites value own the result of a keypad edit', async () => {
  const el = await fixture<LyraInput>(html`<lr-input keypad label="ID" value="12"></lr-input>`);
  const changes: string[] = [];
  el.addEventListener('lr-change', event => changes.push(event.detail.value));
  el.addEventListener('lr-input', () => { el.value = 'X'; }, { once: true });
  key(el, '3').click();
  await el.updateComplete;
  expect(el.value).to.equal('X');
  expect(el.input!.value).to.equal('X');
  expect(changes).to.deep.equal([]);
  key(el, '7').click();
  await el.updateComplete;
  expect(el.value).to.equal('X7');
  expect(changes).to.deep.equal(['X7']);
});
