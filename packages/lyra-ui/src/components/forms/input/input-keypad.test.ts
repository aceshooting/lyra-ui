import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-input.js';
import type { LyraInput } from './input.class.js';

function keys(el: LyraInput): HTMLButtonElement[] {
  return Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="keypad-key"]'));
}

/** The delete key shows an icon, so it is the one digit-pad key without text. */
function key(el: LyraInput, text: string): HTMLButtonElement {
  return keys(el).find(button => button.textContent?.trim() === text)!;
}

it('masks staged passwords and keeps their contents out of announcements even while revealed', async () => {
  const el = await fixture<LyraInput>(html`<lr-input type="password" keypad keypad-commit="staged" value="pin"></lr-input>`);
  const output = () => el.shadowRoot!.querySelector('[part="keypad-output"]')!.textContent;
  expect(output()).to.equal('•••');
  el.value = 'code';
  await el.updateComplete;
  expect(output()).to.equal('••••');
  el.setSelectionRange(4, 4);
  key(el, '7').click();
  await el.updateComplete;
  expect(output()).to.equal('•••••');
  await waitUntil(() => sinkTexts().includes('•••••'));
  el.passwordVisible = true;
  await el.updateComplete;
  expect(output()).to.equal('code7');
  key(el, 'Cancel').click();
  await waitUntil(() => sinkTexts().includes('••••'));
  expect(sinkTexts().some(text => text.includes('code'))).to.equal(false);
  el.passwordVisible = false;
  await el.updateComplete;
  expect(output()).to.equal('••••');
});

for (const mode of ['immediate', 'staged'] as const) {
  it(`counts canonical digits toward maxlength on the ${mode} keypad`, async () => {
    const el = await fixture<LyraInput>(html`<lr-input keypad keypad-commit=${mode} mask="99-99" maxlength="4" value="123"></lr-input>`);
    el.setSelectionRange(4, 4);
    key(el, '4').click();
    await el.updateComplete;
    if (mode === 'staged') key(el, 'Apply').click();
    await el.updateComplete;
    expect(el.value).to.equal('1234');
    expect(el.input!.value).to.equal('12-34');
  });

  it(`ignores extra digits on a full ${mode} mask and still permits selection replacement`, async () => {
    const el = await fixture<LyraInput>(html`<lr-input keypad keypad-commit=${mode} mask="99-99" maxlength="4" value="1234"></lr-input>`);
    const events: string[] = [];
    for (const name of ['input', 'lr-input', 'lr-change-request', 'change', 'lr-change']) el.addEventListener(name, () => events.push(name));
    for (const caret of [5, 0]) {
      el.setSelectionRange(caret, caret);
      key(el, '5').click();
      await el.updateComplete;
      expect(el.value).to.equal('1234');
      expect(events).to.deep.equal([]);
      if (mode === 'staged') {
        expect(el.shadowRoot!.querySelector('[part="keypad-output"]')!.textContent).to.equal('12-34');
        expect(key(el, 'Apply').disabled).to.equal(true);
      }
    }
    el.setSelectionRange(0, 1);
    key(el, '5').click();
    await el.updateComplete;
    if (mode === 'staged') key(el, 'Apply').click();
    expect(el.value).to.equal('5234');
  });
}

it('keeps staged taps inside nested closed roots and discards a draft on an outside press', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const parent = document.createElement('div');
  wrapper.attachShadow({ mode: 'closed' }).append(parent);
  const root = parent.attachShadow({ mode: 'closed' });
  const el = document.createElement('lr-input');
  el.keypad = true;
  el.keypadCommit = 'staged';
  const sibling = document.createElement('button');
  root.append(el, sibling);
  await el.updateComplete;
  for (const text of ['1', '2', 'Apply']) {
    const button = key(el, text);
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    button.click();
    await el.updateComplete;
  }
  expect(el.value).to.equal('12');
  for (const outside of [sibling, parent, document.body]) {
    key(el, '3').click();
    await el.updateComplete;
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(key(el, 'Apply').disabled).to.equal(true);
  }
});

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
    ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', ''],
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
  key(el, '').click();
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
  expect(key(el, '').getAttribute('aria-label')).to.equal('Șterge');
  await focusByKeyboard(key(el, '5'));
  await sendKeys({ press: 'Enter' });
  expect(el.value).to.equal('75');
  const fallback = await fixture<LyraInput>(html`<lr-input keypad aria-label="Search"></lr-input>`);
  expect(key(fallback, '').getAttribute('aria-label')).to.equal('Backspace');
  expect(fallback.shadowRoot!.querySelector('[part="keypad"]')!.getAttribute('aria-label')).to.equal('Search');
});

it('respects maxlength, validity, disabled, readonly, veto and form reset', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-input keypad name="id" label="ID" value="A1"
    maxlength="3" pattern="[A-Z][0-9]+"></lr-input></form>`);
  const el = form.querySelector('lr-input')!;
  key(el, '').click();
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
  key(el, '').click();
  await el.updateComplete;
  expect(el.value).to.equal('A23');
  el.readonly = true;
  await el.updateComplete;
  expect(key(el, '').disabled).to.equal(true);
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
  key(el, '').click();
  expect(edits).to.equal(0);
  el.setSelectionRange(3, 3);
  key(el, '').click();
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
  key(el, '').click();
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

it('defaults keypadCommit to immediate with no readout or action keys and normalizes invalid attributes', async () => {
  const el = await fixture<LyraInput>(html`<lr-input keypad keypad-commit="bogus" label="ID" value="A"></lr-input>`);
  expect(el.keypadCommit).to.equal('immediate');
  expect(el.getAttribute('keypad-commit')).to.equal('immediate');
  expect(el.shadowRoot!.querySelector('[part="keypad-output"]') === null).to.equal(true);
  expect(key(el, 'Apply') === undefined).to.equal(true);
  expect(key(el, 'Cancel') === undefined).to.equal(true);
  key(el, '9').click();
  await el.updateComplete;
  expect(el.value).to.equal('A9');
});

it('buffers staged keypad edits into a live readout until Apply commits once and respects change veto', async () => {
  const form = await fixture<HTMLFormElement>(html`<form style="inline-size: 320px">
    <lr-input keypad keypad-commit="staged" name="code" label="Tax code" value="RO"
      .strings=${{ periodPickerApply: 'Aplică', cancel: 'Renunță', kbdBackspaceWord: 'Șterge' }}></lr-input>
  </form>`);
  const el = form.querySelector('lr-input')!;
  const events: string[] = [];
  el.addEventListener('input', event => events.push(`input:${(event as InputEvent).inputType}:${(event as InputEvent).data}`));
  el.addEventListener('lr-input', event => events.push(`lr-input:${event.detail.value}`));
  el.addEventListener('change', () => events.push('change'));
  el.addEventListener('lr-change', event => events.push(`lr-change:${event.detail.value}`));

  const output = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="keypad-output"]')!;
  expect(output().textContent).to.equal('RO');
  expect(key(el, 'Aplică').disabled).to.equal(true);
  expect(key(el, 'Renunță').disabled).to.equal(true);
  expect(key(el, '').getAttribute('aria-label')).to.equal('Șterge');

  // Digit and backspace taps update only the readout and polite announcement without mutating value or emitting events.
  key(el, '1').click();
  key(el, '2').click();
  key(el, '').click();
  key(el, '3').click();
  await el.updateComplete;
  expect(output().textContent).to.equal('RO13');
  expect(el.value).to.equal('RO');
  expect(el.input!.value).to.equal('RO');
  expect(new FormData(form).get('code')).to.equal('RO');
  expect(events).to.deep.equal([]);
  expect(key(el, 'Aplică').disabled).to.equal(false);
  expect(key(el, 'Renunță').disabled).to.equal(false);
  await waitUntil(() => sinkTexts().includes('RO13'));
  await expect(el).to.be.accessible();

  // Keyboard activation of Apply commits once and returns focus to the native input.
  await focusByKeyboard(key(el, 'Aplică'));
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.value).to.equal('RO13');
  expect(el.input!.value).to.equal('RO13');
  expect(new FormData(form).get('code')).to.equal('RO13');
  expect(output().textContent).to.equal('RO13');
  expect(key(el, 'Aplică').disabled).to.equal(true);
  expect(key(el, 'Renunță').disabled).to.equal(true);
  expect(el.shadowRoot!.activeElement === el.input).to.equal(true);
  expect(events).to.deep.equal([
    'input:insertReplacementText:RO13',
    'lr-input:RO13',
    'change',
    'lr-change:RO13',
  ]);

  // A vetoed lr-change-request restores the committed value cleanly.
  el.addEventListener('lr-change-request', event => event.preventDefault(), { once: true });
  key(el, '9').click();
  await el.updateComplete;
  key(el, 'Aplică').click();
  await el.updateComplete;
  expect(el.value).to.equal('RO13');
  expect(output().textContent).to.equal('RO13');
});

it('discards staged drafts on Cancel, Escape, and outside pointer press without mutating value or emitting events', async () => {
  const wrap = await fixture<HTMLDivElement>(html`<div>
    <button id="outside" type="button">Outside</button>
    <lr-input keypad keypad-commit="staged" label="Code" value="AB"></lr-input>
  </div>`);
  const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
  const el = wrap.querySelector<LyraInput>('lr-input')!;
  const events: string[] = [];
  for (const name of ['input', 'lr-input', 'change', 'lr-change']) {
    el.addEventListener(name, () => events.push(name));
  }
  const output = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="keypad-output"]')!;

  // Built-in English labels and Cancel via keyboard.
  expect(key(el, 'Apply') !== undefined).to.equal(true);
  expect(key(el, 'Cancel') !== undefined).to.equal(true);
  key(el, '7').click();
  await el.updateComplete;
  expect(output().textContent).to.equal('AB7');
  await focusByKeyboard(key(el, 'Cancel'));
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.value).to.equal('AB');
  expect(output().textContent).to.equal('AB');
  expect(key(el, 'Cancel').disabled).to.equal(true);
  expect(el.shadowRoot!.activeElement === el.input).to.equal(true);

  // Escape discards the draft and restores focus to the input.
  await focusByKeyboard(key(el, '8'));
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(output().textContent).to.equal('AB8');
  await sendKeys({ press: 'Escape' });
  await el.updateComplete;
  expect(el.value).to.equal('AB');
  expect(output().textContent).to.equal('AB');
  expect(key(el, 'Apply').disabled).to.equal(true);
  expect(el.shadowRoot!.activeElement === el.input).to.equal(true);

  // Outside pointerdown discards the draft without stealing focus from the clicked target.
  key(el, '5').click();
  await el.updateComplete;
  expect(output().textContent).to.equal('AB5');
  outside.focus();
  outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(el.value).to.equal('AB');
  expect(output().textContent).to.equal('AB');
  expect(key(el, 'Apply').disabled).to.equal(true);
  expect(document.activeElement === outside).to.equal(true);
  expect(events).to.deep.equal([]);
});

it('handles staged caret insertion, selection replacement, maxlength, surrogate backspace, empty and unchanged Apply', async () => {
  const el = await fixture<LyraInput>(html`<lr-input keypad keypad-commit="staged" label="ID" value="a😀" maxlength="5"></lr-input>`);
  const events: string[] = [];
  el.addEventListener('lr-change', event => events.push(event.detail.value));
  const output = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="keypad-output"]')!;

  // Caret at 0: backspace is inert and does not start a draft.
  el.setSelectionRange(0, 0);
  key(el, '').click();
  await el.updateComplete;
  expect(key(el, 'Apply').disabled).to.equal(true);

  // Backspace removes whole surrogate pair; applying an unchanged draft emits nothing.
  el.setSelectionRange(3, 3);
  key(el, '1').click();
  key(el, '').click();
  await el.updateComplete;
  expect(output().textContent).to.equal('a😀');
  expect(key(el, 'Apply').disabled).to.equal(false);
  key(el, 'Apply').click();
  await el.updateComplete;
  expect(events).to.deep.equal([]);

  // Delete surrogate pair and apply empty draft.
  el.setSelectionRange(3, 3);
  key(el, '').click();
  key(el, '').click();
  await el.updateComplete;
  expect(output().textContent).to.equal('');
  key(el, 'Apply').click();
  await el.updateComplete;
  expect(el.value).to.equal('');
  expect(events).to.deep.equal(['']);

  // Selection deletion with backspace in staged mode, then replacement + maxlength clamping.
  el.value = 'AB12';
  await el.updateComplete;
  el.setSelectionRange(1, 3);
  key(el, '').click();
  await el.updateComplete;
  expect(output().textContent).to.equal('A2');
  key(el, 'Apply').click();
  await el.updateComplete;
  expect(el.value).to.equal('A2');

  el.value = 'AB12';
  await el.updateComplete;
  el.setSelectionRange(1, 3);
  key(el, '9').click();
  key(el, '8').click();
  key(el, '7').click();
  key(el, '6').click();
  await el.updateComplete;
  expect(output().textContent).to.equal('A9872');
  key(el, 'Apply').click();
  await el.updateComplete;
  expect(el.value).to.equal('A9872');
  expect(el.selectionStart).to.equal(4);
});

it('clears staged drafts on clear button, form reset, disabled, readonly, commit switch, disconnect, and works in RTL', async () => {
  const form = await fixture<HTMLFormElement>(html`<form dir="rtl" style="inline-size: 320px">
    <fieldset>
      <lr-input keypad keypad-commit="staged" clearable name="ref" label="Ref" value="AB"></lr-input>
    </fieldset>
  </form>`);
  const fieldset = form.querySelector('fieldset')!;
  const el = form.querySelector<LyraInput>('lr-input')!;
  const output = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="keypad-output"]')!;

  // RTL layout places 7 to the right of 9 and fits 320px without horizontal overflow.
  expect(key(el, '7').getBoundingClientRect().left > key(el, '9').getBoundingClientRect().left).to.equal(true);
  expect(el.scrollWidth).to.be.at.most(form.clientWidth);

  // Clear button discards active draft and clears committed value.
  key(el, '1').click();
  await el.updateComplete;
  expect(output().textContent).to.equal('AB1');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!.click();
  await el.updateComplete;
  expect(el.value).to.equal('');
  expect(output().textContent).to.equal('');
  expect(key(el, 'Apply').disabled).to.equal(true);

  // Form reset discards active draft and restores defaultValue.
  key(el, '4').click();
  await el.updateComplete;
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal('AB');
  expect(output().textContent).to.equal('AB');
  expect(key(el, 'Apply').disabled).to.equal(true);

  // Readonly and fieldset disablement discard active drafts and disable all keys.
  key(el, '2').click();
  await el.updateComplete;
  el.readonly = true;
  await el.updateComplete;
  expect(output().textContent).to.equal('AB');
  expect(keys(el).every(button => button.disabled)).to.equal(true);
  el.readonly = false;
  await el.updateComplete;
  key(el, '3').click();
  await el.updateComplete;
  fieldset.disabled = true;
  await el.updateComplete;
  expect(output().textContent).to.equal('AB');
  expect(keys(el).every(button => button.disabled)).to.equal(true);
  fieldset.disabled = false;
  await el.updateComplete;

  // Switching keypadCommit back to immediate discards active draft cleanly.
  key(el, '6').click();
  await el.updateComplete;
  el.keypadCommit = 'immediate';
  await el.updateComplete;
  expect(el.value).to.equal('AB');
  expect(el.shadowRoot!.querySelector('[part="keypad-output"]') === null).to.equal(true);

  // Disconnect, reconnect, and cross-document adoption while a staged draft is active reset cleanly.
  el.keypadCommit = 'staged';
  await el.updateComplete;
  key(el, '5').click();
  await el.updateComplete;
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  await el.updateComplete;
  expect(el.value).to.equal('AB');
  expect(output().textContent).to.equal('AB');
  expect(key(el, 'Apply').disabled).to.equal(true);

  key(el, '8').click();
  await el.updateComplete;
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const targetDoc = iframe.contentDocument!;
    targetDoc.body.append(targetDoc.adoptNode(el));
    await el.updateComplete;
    expect(el.value).to.equal('AB');
    expect(key(el, 'Apply').disabled).to.equal(true);
  } finally {
    el.remove();
    iframe.remove();
  }
});

it('ignores staged presses that arrive after the field stops accepting them', async () => {
  const el = await fixture<LyraInput>(html`<lr-input keypad keypad-commit="staged" label="PIN"></lr-input>`);
  const action = (text: string): HTMLButtonElement =>
    [...el.shadowRoot!.querySelectorAll('button')].find(button => button.textContent!.trim() === text)!;
  key(el, '1').click();
  await el.updateComplete;
  el.readonly = true;
  action('Apply').click();
  key(el, '2').click();
  expect(el.value).to.equal('');
  el.readonly = false;
  await el.updateComplete;
  el.keypadCommit = 'immediate';
  action('Apply').click();
  expect(el.value).to.equal('');
});

it('announces an emptied draft when it is cancelled and takes no dismiss listener while detached', async () => {
  const el = await fixture<LyraInput>(html`<lr-input keypad keypad-commit="staged" label="PIN"></lr-input>`);
  const cancel = (): void => [...el.shadowRoot!.querySelectorAll('button')]
    .find(button => button.textContent!.trim() === 'Cancel')!.click();
  key(el, '1').click();
  await el.updateComplete;
  cancel();
  await el.updateComplete;
  await waitUntil(() => sinkTexts('polite').length > 0);
  expect(el.value).to.equal('');
  const press = key(el, '3');
  const host = el.parentElement!;
  el.remove();
  press.click();
  expect(el.value).to.equal('');
  // The detached press left a draft; once reattached, Escape discards it.
  host.append(el);
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect([...el.shadowRoot!.querySelectorAll('button')]
    .find(button => button.textContent!.trim() === 'Apply')!.disabled).to.equal(true);
});
