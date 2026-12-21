import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-number-input.js';
import '../../../translations/de/forms.js';
import type { LyraNumberInput } from './number-input.class.js';

function nativeOf(el: LyraNumberInput): HTMLInputElement {
  return el.shadowRoot!.querySelector<HTMLInputElement>('input')!;
}

async function typeInto(el: LyraNumberInput, text: string): Promise<void> {
  await focusByKeyboard(nativeOf(el));
  nativeOf(el).select();
  await sendKeys({ type: text });
  await el.updateComplete;
}

describe('lr-number-input localized', () => {
  beforeEach(() => {
    expectLocaleFallback('de', ['fieldRequired', 'valueInvalid']);
  });

  it('keeps the native number contract when unset', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="de" label="Amount" value="25000.5"></lr-number-input>`);
    expect(el.localized).to.equal(false);
    expect(nativeOf(el).type).to.equal('number');
    expect(nativeOf(el).value).to.equal('25000.5');
  });

  it('reads grouping and decimal separators of the effective locale into a canonical value', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form lang="de"><lr-number-input localized name="amount" label="Betrag" step="any"></lr-number-input></form>
    `);
    const el = form.querySelector<LyraNumberInput>('lr-number-input')!;
    expect(nativeOf(el).type).to.equal('text');
    await typeInto(el, '25.000');
    expect(el.value).to.equal('25000');
    expect(el.valueAsNumber).to.equal(25000);
    expect(new FormData(form).get('amount')).to.equal('25000');
    await typeInto(el, '10,24');
    expect(el.value).to.equal('10.24');
    expect(el.validity.valid).to.equal(true);
  });

  it('displays prefilled and programmatic values in the locale format and reformats on commit', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="de" localized label="Betrag" value="1234567.5" step="any"></lr-number-input>`);
    expect(nativeOf(el).value).to.equal('1.234.567,5');
    el.value = '10.50';
    await el.updateComplete;
    expect(nativeOf(el).value).to.equal('10,50');
    await typeInto(el, '25000');
    expect(nativeOf(el).value, 'raw text stays while typing').to.equal('25000');
    const changed = oneEvent(el, 'change');
    nativeOf(el).blur();
    nativeOf(el).dispatchEvent(new Event('change', { bubbles: true }));
    await changed;
    await el.updateComplete;
    expect(nativeOf(el).value).to.equal('25.000');
    el.lang = 'en';
    await el.updateComplete;
    expect(nativeOf(el).value).to.equal('25,000');
  });

  it('reports badInput for text that is not a number in the locale, keeping the typed text', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="de" localized label="Betrag" step="any"></lr-number-input>`);
    await typeInto(el, '10.24');
    expect(el.value).to.equal('');
    expect(el.validity.badInput).to.equal(true);
    expect(el.validity.valid).to.equal(false);
    expect(el.validationMessage).to.not.equal('');
    expect(nativeOf(el).value).to.equal('10.24');
    await typeInto(el, '10,24');
    expect(el.validity.valid).to.equal(true);
  });

  it('applies native range, step and required validity to the parsed value', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="de" localized label="Betrag" min="0" max="1000" step="0.5" required></lr-number-input>`);
    expect(el.validity.valueMissing).to.equal(true);
    await typeInto(el, '1.500');
    expect(el.validity.rangeOverflow).to.equal(true);
    await typeInto(el, '2,25');
    expect(el.validity.stepMismatch).to.equal(true);
    await typeInto(el, '2,5');
    expect(el.validity.valid).to.equal(true);
  });

  it('steps with the steppers and ArrowUp/ArrowDown, emitting the user-edit sequence', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="de" localized label="Betrag" value="999.5" step="0.5"></lr-number-input>`);
    el.stepUp();
    expect(el.value).to.equal('1000');
    await el.updateComplete;
    expect(nativeOf(el).value).to.equal('1.000');
    await focusByKeyboard(nativeOf(el));
    const input = oneEvent(el, 'lr-input');
    await sendKeys({ press: 'ArrowUp' });
    await input;
    expect(el.value).to.equal('1000.5');
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ press: 'ArrowDown' });
    expect(el.value).to.equal('999.5');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="stepper-increment"]')!.click();
    expect(el.value).to.equal('1000');
  });

  it('leaves composing arrows and the IME fallback for the input method', async () => {
    const el = await fixture<LyraNumberInput>(html`
      <lr-number-input localized label="Amount" value="1"></lr-number-input>
    `);
    const native = nativeOf(el);
    await focusByKeyboard(native);
    let edits = 0;
    el.addEventListener('lr-input', () => { edits++; });
    for (const composing of [true, false]) {
      const key = new KeyboardEvent('keydown', {
        key: 'ArrowUp', bubbles: true, composed: true, cancelable: true, isComposing: composing,
      });
      if (!composing) Object.defineProperty(key, 'keyCode', { value: 229 });
      native.dispatchEvent(key);
      expect(key.defaultPrevented).to.equal(false);
      expect(el.value).to.equal('1');
    }
    expect(edits).to.equal(0);
    await sendKeys({ press: 'ArrowUp' });
    expect(el.value).to.equal('2');
    expect(edits).to.equal(1);
  });

  it('keeps spinbutton semantics on the text field and passes axe', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="de" localized label="Betrag" value="25000" min="0" max="100000"></lr-number-input>`);
    const native = nativeOf(el);
    expect(native.getAttribute('role')).to.equal('spinbutton');
    expect(native.getAttribute('aria-valuenow')).to.equal('25000');
    expect(native.getAttribute('aria-valuetext')).to.equal('25.000');
    expect(native.getAttribute('aria-valuemin')).to.equal('0');
    expect(native.getAttribute('aria-valuemax')).to.equal('100000');
    expect(native.getAttribute('inputmode')).to.equal('numeric');
    await expect(el).to.be.accessible();
    el.localized = false;
    await el.updateComplete;
    expect(native.type).to.equal('number');
    expect(native.hasAttribute('role')).to.equal(false);
    expect(native.hasAttribute('aria-valuenow')).to.equal(false);
    expect(native.value).to.equal('25000');
  });

  it('restores the default display on form reset', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form lang="de"><lr-number-input localized name="amount" label="Betrag" value="1500" step="any"></lr-number-input></form>
    `);
    const el = form.querySelector<LyraNumberInput>('lr-number-input')!;
    await typeInto(el, 'abc');
    expect(el.validity.badInput).to.equal(true);
    form.reset();
    await el.updateComplete;
    expect(el.value).to.equal('1500');
    expect(nativeOf(el).value).to.equal('1.500');
    expect(el.validity.valid).to.equal(true);
  });

  it('renders a leading decimal with a zero and keeps fractional precision through form reset', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-number-input name="amount"
      lang="de" localized label="Betrag" value="-.50" step="any"></lr-number-input></form>`);
    const el = form.querySelector<LyraNumberInput>('lr-number-input')!;
    expect(nativeOf(el).value).to.equal('-0,50');
    expect(new FormData(form).get('amount')).to.equal('-.50');
    await typeInto(el, '1,250');
    expect(new FormData(form).get('amount')).to.equal('1.250');

    form.reset();
    await el.updateComplete;
    expect(nativeOf(el).value).to.equal('-0,50');
    expect(new FormData(form).get('amount')).to.equal('-.50');
  });

  it('keeps :state(focused) and pending draft intact when focus moves within the number input', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-number-input lang="en" localized label="Amount">
        <button slot="end" type="button" id="inner-action">Action</button>
      </lr-number-input>
      <button type="button" id="outside">Outside</button>
    </div>`);
    const el = wrapper.querySelector<LyraNumberInput>('lr-number-input')!;
    const innerButton = wrapper.querySelector<HTMLButtonElement>('#inner-action')!;
    const outsideButton = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    const native = nativeOf(el);
    const focusedOnFocusOut: boolean[] = [];
    el.addEventListener('focusout', () => focusedOnFocusOut.push(el.matches(':state(focused)')));

    await focusByKeyboard(native);
    native.value = '1000';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.matches(':state(focused)')).to.equal(true);
    expect(native.value).to.equal('1000');

    // Internal focusout (without native input blur->change) preserves both :state(focused) and the draft.
    native.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true, relatedTarget: innerButton }));
    await el.updateComplete;
    expect(focusedOnFocusOut).to.deep.equal([true]);
    expect(el.matches(':state(focused)')).to.equal(true);
    expect(native.value).to.equal('1000');

    // Real focus move to a slotted button inside the host keeps :state(focused) throughout focusout.
    innerButton.focus();
    await el.updateComplete;
    expect(focusedOnFocusOut).to.deep.equal([true, true]);
    expect(el.matches(':state(focused)')).to.equal(true);

    // Moving focus outside clears :state(focused) and commits any pending draft.
    native.value = '2000';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(native.value).to.equal('2000');
    outsideButton.focus();
    await el.updateComplete;
    expect(focusedOnFocusOut.at(-1)).to.equal(false);
    expect(el.matches(':state(focused)')).to.equal(false);
    expect(native.value).to.equal('2,000');
  });

  it('clears the localized constraint probe and rebinds keypad announcements on cross-document adoption', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    await new Promise<void>((resolve) => {
      if (iframe.contentDocument?.readyState === 'complete') resolve();
      else iframe.addEventListener('load', () => resolve(), { once: true });
    });
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="en" localized keypad min="1" label="Amount" value="5"></lr-number-input>`);
    expect(el.checkValidity()).to.equal(true);
    const targetDoc = iframe.contentDocument!;
    try {
      targetDoc.body.append(targetDoc.adoptNode(el));
      await el.updateComplete;
      expect(el.checkValidity()).to.equal(true);
      const digit = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="keypad-key"]')!;
      digit.click();
      await waitUntil(
        () => Boolean(targetDoc.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent?.trim()),
        'keypad announcement never landed in the adopted document sink',
      );
    } finally {
      el.remove();
      iframe.remove();
    }
  });
});

describe('lr-number-input localized draft and stepping integrity', () => {
  it('repaints the native text when a same-value write after blur or a form reset drops an unparsed draft', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-number-input lang="en" localized label="Amount"></lr-number-input></form>`);
    const el = form.querySelector<LyraNumberInput>('lr-number-input')!;
    await typeInto(el, 'abc');
    expect(el.value).to.equal('');
    expect(nativeOf(el).getAttribute('aria-valuetext'), 'the spoken value follows the typed draft').to.equal('abc');
    el.blur();
    el.value = '';
    await el.updateComplete;
    expect(nativeOf(el).value, 'a programmatic write replaces the draft').to.equal('');
    expect(nativeOf(el).hasAttribute('aria-valuetext')).to.equal(false);
    expect(el.validity.badInput).to.equal(false);
    await typeInto(el, 'xyz');
    form.reset();
    await el.updateComplete;
    expect(nativeOf(el).value, 'a reset replaces the draft').to.equal('');
    expect(el.validity.badInput).to.equal(false);
  });

  it('leaves ArrowUp/ArrowDown to the native text field while readonly or disabled', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="en" localized readonly label="Amount" value="5"></lr-number-input>`);
    for (const configure of [() => undefined, () => { el.readonly = false; el.disabled = true; }]) {
      configure();
      await el.updateComplete;
      const event = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true, cancelable: true });
      nativeOf(el).dispatchEvent(event);
      expect(event.defaultPrevented).to.equal(false);
      expect(el.value).to.equal('5');
    }
  });

  it('drops the checkpoint of a step that changed nothing', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="en" localized label="Amount" value="10" max="10"></lr-number-input>`);
    await focusByKeyboard(nativeOf(el));
    await sendKeys({ press: 'ArrowUp' });
    expect(el.value).to.equal('10');
    // A same-value programmatic write makes the value dirty, so a later default change no longer
    // reaches it; a vetoed edit must restore that dirty state, not the one before the no-op step.
    el.value = '10';
    el.addEventListener('lr-change-request', (event) => event.preventDefault());
    nativeOf(el).select();
    await sendKeys({ type: '4' });
    nativeOf(el).dispatchEvent(new Event('change', { bubbles: true }));
    expect(el.value).to.equal('10');
    el.setAttribute('value', '7');
    expect(el.value, 'a dirty value ignores a new default').to.equal('10');
  });

  it('commits a typed draft stepped by ArrowUp once, not again on the following change', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-number-input lang="en" localized label="Amount" value="5"></lr-number-input><button type="button">After</button></div>`);
    const el = wrapper.querySelector<LyraNumberInput>('lr-number-input')!;
    const requests: string[] = [];
    const changes: string[] = [];
    el.addEventListener('lr-change-request', (event) => requests.push(event.detail.value));
    el.addEventListener('lr-change', (event) => changes.push(event.detail.value));
    await typeInto(el, '6');
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    expect(el.value).to.equal('7');
    expect(nativeOf(el).value).to.equal('7');
    await focusByKeyboard(wrapper.querySelector('button')!);
    await el.updateComplete;
    expect(requests).to.deep.equal(['7']);
    expect(changes).to.deep.equal(['7']);
  });
});

describe('lr-number-input localized steps after typed text', () => {
  for (const [name, max, expected] of [
    ['two steps', '99', ['7', '8']],
    ['a step and a step into the bound', '7', ['7']],
  ] as const) {
    it(`commits ${name} once each and nothing more on blur`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div>
        <lr-number-input lang="en" localized label="Amount" value="5" max=${max}></lr-number-input>
        <button type="button">After</button>
      </div>`);
      const el = wrapper.querySelector<LyraNumberInput>('lr-number-input')!;
      const native = el.shadowRoot!.querySelector('input')!;
      const changes: string[] = [];
      el.addEventListener('lr-change', (event) => changes.push((event as CustomEvent<{ value: string }>).detail.value));
      await focusByKeyboard(native);
      native.select();
      await sendKeys({ type: '6' });
      await sendKeys({ press: 'ArrowUp' });
      await sendKeys({ press: 'ArrowUp' });
      await el.updateComplete;
      await focusByKeyboard(wrapper.querySelector('button')!);
      await el.updateComplete;
      expect(changes).to.deep.equal([...expected]);
    });
  }
});
