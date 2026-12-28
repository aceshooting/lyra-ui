import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../../translations/de/forms.js';
import '../../../translations/de/shared.js';
import '../../lr-number-input.js';
import '../../lr-native-time-input.js';
import type { LyraNumberInput } from './number-input.class.js';
import type { LyraNativeTimeInput } from './native-time-input.class.js';

// An authored type (or password attribute) on a fixed-type field stays inert.
for (const tag of ['lr-number-input', 'lr-native-time-input']) expectStaleAttribute(tag, 'type');

const part = (el: Element, name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
const key = (el: LyraNumberInput, text: string) => Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="keypad-key"]'))
  .find(button => button.textContent?.trim() === text)!;

/** Types one digit and acts in the very next task: the debounce of that digit is still pending there,
 *  however long the key command takes to return. */
async function typeThen(el: LyraNumberInput, digit: string, act: () => void): Promise<void> {
  const acted = new Promise<void>(resolve => el.addEventListener('lr-input', () => {
    setTimeout(() => { act(); resolve(); });
  }, { once: true }));
  await focusByKeyboard(el.input!);
  await sendKeys({ type: digit });
  await acted;
}

describe('lr-number-input discrete edits', () => {
  it('settles the stepped value rather than the superseded keystroke', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input debounce="40" label="Quantity"></lr-number-input>`);
    const settled: string[] = [];
    el.addEventListener('lr-input-settled', event => settled.push(event.detail.value));
    await typeThen(el, '9', () => part(el, 'stepper-increment').click());
    expect(el.value).to.equal('10');
    // wait-reason: outlasts the 40 ms debounce with margin so every pending settle has fired before counting.
    await aTimeout(120);
    expect(settled).to.deep.equal(['10']);
  });

  it('settles a keypad tap that replaced a typed value', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input keypad debounce="40" label="Amount" step="any"></lr-number-input>`);
    const settled: string[] = [];
    el.addEventListener('lr-input-settled', event => settled.push(event.detail.value));
    await typeThen(el, '1', () => key(el, '5').click());
    expect(el.value).to.equal('5');
    // wait-reason: outlasts the 40 ms debounce with margin so every pending settle has fired before counting.
    await aTimeout(120);
    expect(settled).to.deep.equal(['5']);
  });

  it('clears a signed fraction to blank on keypad backspace instead of writing a lone sign', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input keypad label="Delta" value="-.5" step="any"></lr-number-input>`);
    key(el, '⌫').click();
    expect(el.value).to.equal('');
    expect(el.validity.badInput).to.equal(false);
  });

  it('commits a pending keyboard edit when Apply finishes an unchanged keypad session', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input keypad label="Amount" value="5" step="any"></lr-number-input>`);
    const requests: [string, string][] = [];
    const commits: string[] = [];
    el.addEventListener('lr-change-request', event => requests.push([event.detail.value, event.detail.previousValue]));
    el.addEventListener('lr-change', event => commits.push(event.detail.value));
    await focusByKeyboard(el.input!);
    await sendKeys({ press: 'End' });
    await sendKeys({ press: 'Backspace' });
    await sendKeys({ type: '6' });
    expect(el.value).to.equal('6');
    key(el, '6').click();
    await el.updateComplete;
    key(el, 'Apply').click();
    expect(requests).to.deep.equal([['6', '5']]);
    expect(commits).to.deep.equal(['6']);
  });
});

describe('lr-number-input focus state and live region', () => {
  it('clears :state(focused) when the focused field is removed', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-number-input label="Amount"></lr-number-input></div>`);
    const el = wrapper.querySelector('lr-number-input')!;
    await focusByKeyboard(el.input!);
    expect(el.matches(':state(focused)')).to.equal(true);
    el.remove();
    expect(el.matches(':state(focused)')).to.equal(false);
    wrapper.append(el);
    await el.updateComplete;
    expect(el.matches(':state(focused)')).to.equal(false);
  });

  it('mounts its polite live region with the keypad, before the first announcement', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input keypad label="Amount"></lr-number-input>`);
    expect(document.querySelector('[data-lr-live-region="polite"]') !== null).to.equal(true);
    el.keypad = false;
    await el.updateComplete;
    el.keypad = true;
    await el.updateComplete;
    expect(document.querySelector('[data-lr-live-region="polite"]') !== null).to.equal(true);
  });
});

describe('lr-number-input localized drafts', () => {
  it('re-formats a parsed draft when the locale changes before the commit', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input localized locale="de" label="Betrag" step="any"></lr-number-input>`);
    await focusByKeyboard(el.input!);
    await sendKeys({ type: '10,24' });
    expect(el.value).to.equal('10.24');
    el.locale = 'en';
    await el.updateComplete;
    expect(el.validity.valid).to.equal(true);
    expect(el.input!.value).to.equal('10.24');
  });

  it('keeps an unparsed draft reported as bad input when the locale changes', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input localized locale="de" label="Betrag" step="any"></lr-number-input>`);
    await focusByKeyboard(el.input!);
    await sendKeys({ type: '10.24' });
    expect(el.value).to.equal('');
    expect(el.validity.badInput).to.equal(true);
    el.locale = 'en';
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.badInput).to.equal(true);
    el.input!.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(el.input!.value).to.equal('10.24');
    expect(el.value).to.equal('');
    expect(el.validity.badInput).to.equal(true);
    el.input!.value = '10.25';
    el.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    expect(el.value).to.equal('10.25');
    expect(el.validity.badInput).to.equal(false);
  });

  it('commits a localized entry once when Enter re-formats it before blur', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-number-input localized locale="de" label="Betrag"></lr-number-input>
      <button type="button">Next</button></div>`);
    const el = wrapper.querySelector('lr-number-input')!;
    const commits: string[] = [];
    el.addEventListener('lr-change', event => commits.push(event.detail.value));
    await focusByKeyboard(el.input!);
    await sendKeys({ type: '25000' });
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.input!.value).to.equal('25.000');
    await focusByKeyboard(wrapper.querySelector('button')!);
    await el.updateComplete;
    expect(commits).to.deep.equal(['25000']);
  });

  it('publishes no spinbutton bounds for whitespace-only min and max', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input localized label="Amount" min="  " max="   " value="5"></lr-number-input>`);
    expect(el.input!.getAttribute('role')).to.equal('spinbutton');
    expect(el.input!.hasAttribute('aria-valuemin')).to.equal(false);
    expect(el.input!.hasAttribute('aria-valuemax')).to.equal(false);
  });
});

describe('fixed native types on reconnect', () => {
  it('keeps validity on the fixed type across a reconnect', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-number-input label="Count" minlength="3" value="1"></lr-number-input>
      <lr-native-time-input label="Start" maxlength="2" value="09:00"></lr-native-time-input>
    </div>`);
    const number = wrapper.querySelector<LyraNumberInput>('lr-number-input')!;
    const time = wrapper.querySelector<LyraNativeTimeInput>('lr-native-time-input')!;
    for (const el of [number, time]) {
      el.remove();
      el.setAttribute('type', 'text');
      wrapper.append(el);
      expect(el.validity.valid, el.localName).to.equal(true);
    }
    expect(number.type).to.equal('number');
    expect(time.type).to.equal('time');
  });
});

describe('lr-number-input stepper paint', () => {
  it('dims read-only steppers and eases every repainted channel with the shared transition', async () => {
    const readonly = await fixture<LyraNumberInput>(html`<lr-number-input readonly label="Count" value="1"></lr-number-input>`);
    const stepper = getComputedStyle(part(readonly, 'stepper-increment'));
    expect(stepper.cursor).to.equal('not-allowed');
    expect(Number(stepper.opacity)).to.be.lessThan(1);
    const editable = await fixture<LyraNumberInput>(html`<lr-number-input label="Count" value="1"></lr-number-input>`);
    const style = getComputedStyle(part(editable, 'stepper-increment'));
    expect(style.opacity).to.equal('1');
    expect(style.transitionProperty.split(',').map(name => name.trim())).to.include('border-color');
    const disabled = await fixture<LyraNumberInput>(html`<lr-number-input disabled label="Count" value="1"></lr-number-input>`);
    expect(getComputedStyle(part(disabled, 'stepper-increment')).opacity).to.equal('1');
  });
});

describe('detached validator contract and typed listeners', () => {
  it('declares number-input validity attributes without type and supports typed beforeinput listeners', async () => {
    const Ctor = customElements.get('lr-number-input') as unknown as {
      validators: ReadonlyArray<{ observedAttributes?: readonly string[] }>;
    };
    const attrs = Ctor.validators[0]?.observedAttributes ?? [];
    for (const attr of ['match', 'localized', 'decimal-separator', 'keypad', 'min', 'max', 'step']) {
      expect(attrs, attr).to.include(attr);
    }
    expect(attrs).to.not.include('type');

    const el = await fixture<LyraNumberInput>(html`<lr-number-input label="Amount"></lr-number-input>`);
    const seen: string[] = [];
    const onBeforeInput = (event: InputEvent) => { seen.push(event.inputType); };
    el.addEventListener('beforeinput', onBeforeInput);
    el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: '1' }));
    el.removeEventListener('beforeinput', onBeforeInput);
    el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward' }));
    expect(seen).to.deep.equal(['insertText']);
  });
});
