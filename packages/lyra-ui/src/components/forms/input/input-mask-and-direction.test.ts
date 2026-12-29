import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-input.js';
import '../../lr-duration-input.js';
import type { LyraInput } from './input.class.js';
import { formatMaskedValue, invokeInputAdapter, parseMaskedValue, projectCaretAfterFormat } from './input-mask.js';
import type { LyraDurationInput } from './duration-input.class.js';

describe('lr-input formatting hooks, direction, hint display, and live disabled guards', () => {
  it('formats display text via mask while keeping canonical value and FormData unmasked', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-input name="phone" label="Phone" mask="(999) 999-9999"></lr-input>
      </form>
    `);
    const el = form.querySelector('lr-input') as LyraInput;
    await el.updateComplete;
    const native = el.input!;

    native.value = '4155551234';
    native.setSelectionRange(10, 10);
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText' }));
    await el.updateComplete;

    expect(el.value).to.equal('4155551234');
    expect(native.value).to.equal('(415) 555-1234');
    expect(new FormData(form).get('phone')).to.equal('4155551234');
  });

  it('preserves caret position when editing mid-string under a mask and handles backspace without trapping', async () => {
    const el = await fixture<LyraInput>(html`
      <lr-input label="Phone" mask="(999) 999-9999" value="4155551234"></lr-input>
    `);
    await el.updateComplete;
    const native = el.input!;
    expect(native.value).to.equal('(415) 555-1234');

    // Insert '9' right after '4' -> "(4915) 555-1234" -> canonical "4915555123" -> "(491) 555-5123"
    native.value = '(4915) 555-1234';
    native.setSelectionRange(3, 3);
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText' }));
    await el.updateComplete;

    expect(el.value).to.equal('4915555123');
    expect(native.value).to.equal('(491) 555-5123');
    expect(native.selectionStart).to.equal(3);

    // Backspace from "(415) 5" to "(415) " drops trailing literals instead of re-adding ") "
    el.value = '4155';
    await el.updateComplete;
    expect(native.value).to.equal('(415) 5');

    native.value = '(415) ';
    native.setSelectionRange(6, 6);
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'deleteContentBackward' }));
    await el.updateComplete;

    expect(el.value).to.equal('415');
    expect(native.value).to.equal('(415');
    expect(native.selectionStart).to.equal(4);
  });

  it('supports formatValue and parseValue adapters and fails safely if a callback throws', async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="Code"></lr-input>`);
    el.formatValue = (v: string) => v.toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
    el.parseValue = (s: string) => s.replace(/\s+/g, '').toLowerCase();
    await el.updateComplete;

    const native = el.input!;
    native.value = 'ab12cd34';
    native.setSelectionRange(8, 8);
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText' }));
    await el.updateComplete;

    expect(el.value).to.equal('ab12cd34');
    expect(native.value).to.equal('AB12 CD34');

    el.formatValue = () => { throw new Error('boom'); };
    el.requestUpdate();
    await el.updateComplete;
    expect(native.value).to.equal('ab12cd34');
  });

  it('applies input-dir, --lr-input-text-align, hint-display="hidden", and --lr-keypad-key-min-size', async () => {
    const el = await fixture<LyraInput>(html`
      <div dir="rtl">
        <lr-input
          label="Token"
          hint="Enter token"
          hint-display="hidden"
          input-dir="ltr"
          keypad
          value="abc"
          style="--lr-input-text-align: center; --lr-keypad-key-min-size: 40px;"
        ></lr-input>
      </div>
    `);
    const inputEl = el.querySelector('lr-input') as LyraInput;
    await inputEl.updateComplete;
    const native = inputEl.input!;
    const hint = inputEl.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;
    const key = inputEl.shadowRoot!.querySelector<HTMLElement>('[part="keypad-key"]')!;

    expect(native.getAttribute('dir')).to.equal('ltr');
    expect(getComputedStyle(native).direction).to.equal('ltr');
    expect(getComputedStyle(native).textAlign).to.equal('center');
    expect(hint.getBoundingClientRect().width).to.be.at.most(1);
    expect(native.getAttribute('aria-describedby')).to.include(hint.id);
    expect(getComputedStyle(key).minInlineSize).to.equal('40px');
    expect(getComputedStyle(key).minBlockSize).to.equal('40px');

    inputEl.inputDir = 'plaintext';
    await inputEl.updateComplete;
    expect(native.getAttribute('dir')).to.equal('auto');
    expect(getComputedStyle(native).unicodeBidi).to.equal('plaintext');
  });

  it('blocks same-task native input, change, and focus when fieldset disables or readonly is set', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-input label="Name" value="initial"></lr-input>
        <lr-duration-input label="Elapsed" value="90"></lr-duration-input>
      </fieldset>
    `);
    const textInput = fieldset.querySelector('lr-input') as LyraInput;
    const durationInput = fieldset.querySelector('lr-duration-input') as LyraDurationInput;
    await Promise.all([textInput.updateComplete, durationInput.updateComplete]);

    let textEvents = 0;
    let durationEvents = 0;
    for (const ev of ['input', 'change', 'focus', 'lr-input', 'lr-change']) {
      textInput.addEventListener(ev, () => { textEvents += 1; });
      durationInput.addEventListener(ev, () => { durationEvents += 1; });
    }

    // Disable fieldset synchronously without awaiting render
    fieldset.disabled = true;
    const nativeText = textInput.input!;
    nativeText.value = 'mutated';
    nativeText.dispatchEvent(new FocusEvent('focus', { bubbles: false, composed: false }));
    nativeText.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    nativeText.dispatchEvent(new Event('change', { bubbles: true }));

    const nativeDur = durationInput.input!;
    nativeDur.value = '9:99';
    nativeDur.dispatchEvent(new FocusEvent('focus', { bubbles: false, composed: false }));
    nativeDur.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    nativeDur.dispatchEvent(new Event('change', { bubbles: true }));

    expect(textEvents).to.equal(0);
    expect(textInput.value).to.equal('initial');
    expect(nativeText.value).to.equal('initial');

    expect(durationEvents).to.equal(0);
    expect(durationInput.value).to.equal(90);
    expect(nativeDur.value).to.equal('1:30');

    // Re-enable and verify readonly blocks input/change synchronously too
    fieldset.disabled = false;
    textInput.readonly = true;
    durationInput.readonly = true;
    nativeText.value = 'ro-edit';
    nativeText.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    nativeText.dispatchEvent(new Event('change', { bubbles: true }));
    nativeDur.value = '2:00';
    nativeDur.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    nativeDur.dispatchEvent(new Event('change', { bubbles: true }));

    expect(textEvents).to.equal(0);
    expect(textInput.value).to.equal('initial');
    expect(nativeText.value).to.equal('initial');
    expect(durationEvents).to.equal(0);
    expect(durationInput.value).to.equal(90);
    expect(nativeDur.value).to.equal('1:30');
  });
});

describe('input mask helpers', () => {
  it('matches digit, letter and alphanumeric slots, skipping what does not fit', () => {
    expect(formatMaskedValue('x1-Ab?9', '#a-**')).to.equal('1A-b9');
    expect(parseMaskedValue('1A-b9', '#a-**')).to.equal('1Ab9');
    expect(parseMaskedValue('a!7', '99')).to.equal('7');
    expect(formatMaskedValue('12', '9a')).to.equal('1');
    expect(formatMaskedValue('', '99')).to.equal('');
    expect(parseMaskedValue('12', '')).to.equal('');
  });

  it('projects the caret by logical characters and survives failing adapters', () => {
    const digits = (text: string): string => text.replace(/\D/g, '');
    expect(projectCaretAfterFormat('123', 0, '12-3', digits)).to.equal(0);
    expect(projectCaretAfterFormat('123', 2, '', digits)).to.equal(0);
    expect(projectCaretAfterFormat('--1', 2, '1', digits)).to.equal(0);
    expect(projectCaretAfterFormat('123', 9, '12', digits)).to.equal(2);
    expect(projectCaretAfterFormat('12345', 4, '12-', digits), 'fewer digits than before the caret').to.equal(3);
    expect(invokeInputAdapter(undefined, 'a', 'b')).to.equal('b');
    expect(invokeInputAdapter(() => 4 as unknown as string, 'a', 'b')).to.equal('b');
    expect(invokeInputAdapter(() => { throw new Error('no'); }, 'a', 'b')).to.equal('b');
  });
});

describe('lr-input masks whose literal text contains letters or digits', () => {
  for (const [mask, typed, value, shown] of [
    ['+1 (999) 999-9999', '1415', '1415', '+1 (141) 5'],
    ['2026-99-99', '2012', '2012', '2026-20-12'],
    ['ID-aaa', 'IDx', 'IDx', 'ID-IDx'],
    ['1999', '112', '112', '1112'],
    ['99-20-99', '1224', '1224', '12-20-24'],
  ] as const) {
    it(`keeps every character typed into ${mask}`, async () => {
      const el = await fixture<LyraInput>(html`<lr-input label="Code" mask=${mask}></lr-input>`);
      const native = el.input!;
      for (const ch of typed) {
        const caret = native.selectionStart ?? native.value.length;
        native.value = native.value.slice(0, caret) + ch + native.value.slice(caret);
        native.setSelectionRange(caret + 1, caret + 1);
        native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: ch }));
        await el.updateComplete;
      }
      expect(el.value).to.equal(value);
      expect(native.value).to.equal(shown);
      expect(native.selectionStart).to.equal(shown.length);
      expect(parseMaskedValue(formatMaskedValue(value, mask), mask)).to.equal(value);
    });
  }

  it('still drops a pasted or partly deleted prefix', () => {
    expect(parseMaskedValue('14155551234', '+1 (999) 999-9999')).to.equal('4155551234');
    expect(parseMaskedValue('+14155551234', '+1 (999) 999-9999')).to.equal('4155551234');
    expect(parseMaskedValue('+1 415', '+1 (999) 999-9999')).to.equal('415');
    expect(parseMaskedValue('2026-', '2026-99-99')).to.equal('');
    expect(parseMaskedValue('ID-ab', 'ID-aaa')).to.equal('ab');
  });
});

for (const finalInput of ['none', 'after', 'before'] as const) {
  it(`leaves composing text alone and formats it once composition ends (final input: ${finalInput})`, async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="Code"></lr-input>`);
    el.formatValue = (value: string) => value.toUpperCase();
    el.parseValue = (text: string) => text.normalize('NFKC').toLowerCase();
    await el.updateComplete;
    const native = el.input!;
    const values: string[] = [];
    el.addEventListener('lr-input', (event) => values.push(event.detail.value));
    const send = (isComposing: boolean) => native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, isComposing }));
    for (const text of ['ａ', 'ａｂ']) {
      native.value = text;
      send(true);
      await el.updateComplete;
    }
    expect([native.value, el.value]).to.deep.equal(['ａｂ', '']);
    if (finalInput === 'before') send(false);
    native.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, composed: true, data: 'ａｂ' }));
    if (finalInput === 'after') send(false);
    await el.updateComplete;
    expect([native.value, el.value]).to.deep.equal(['AB', 'ab']);
    expect(values).to.deep.equal(['ab']);
  });
}
