import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import type { LyraPhoneInput, LyraPhoneNumberAdapter } from '../../lr-phone-input.js';
import '../../lr-phone-input.js';
import { focusAfterPointer } from '../../../../test/wtr-focus.js';

const adapter: LyraPhoneNumberAdapter = {
  countries: [{ code: 'LU', callingCode: '352' }, { code: 'FR', callingCode: '33' }],
  parse: (input) => ({ status: input === '12' ? 'incomplete' : input ? 'invalid' : 'empty', formatted: input }),
};
const mount = async () => fixture<LyraPhoneInput>(html`<lr-phone-input label="Phone" default-country="LU" .adapter=${adapter}></lr-phone-input>`);
const settle = async (el: LyraPhoneInput) => { await el.updateComplete; await aTimeout(0); await el.updateComplete; };

it('phone-input safely removes default-country without changing null readback', async () => {
  const el = await mount();
  el.setAttribute('default-country', 'FR');
  await settle(el);
  expect(el.country).to.equal('LU');
  el.removeAttribute('default-country');
  await settle(el);
  expect(el.defaultCountry).to.equal(null);
  expect(el.country).to.equal('LU');
  el.setAttribute('default-country', '');
  await settle(el);
  expect(el.defaultCountry).to.equal('');
  el.setAttribute('default-country', 'FR');
  await settle(el);
  expect(el.defaultCountry).to.equal('FR');
  el.country = '';
  await settle(el);
  expect(el.country).to.equal('FR');
});

for (const path of ['property', 'attribute'] as const) {
  it(`phone-input honors explicit country-label ${path} copy and restores localized omission`, async () => {
    const el = await mount();
    el.strings = { countryPickerLabel: 'Choisir' };
    await settle(el);
    const country = el.shadowRoot!.querySelector('select')!;
    expect(el.countryLabel).to.equal('Country');
    expect(country.getAttribute('aria-label')).to.equal('Choisir');
    for (const text of ['Choose country', 'Country', '']) {
      if (path === 'property') el.countryLabel = text;
      else el.setAttribute('country-label', text);
      await settle(el);
      expect(country.getAttribute('aria-label')).to.equal(text);
    }
    el.setAttribute('country-label', 'Supplied');
    el.removeAttribute('country-label');
    await settle(el);
    expect(el.countryLabel).to.equal('Country');
    expect(country.getAttribute('aria-label')).to.equal('Choisir');
  });

  for (const [property, attribute, value, defaultText, key] of [
    ['incompleteText', 'incomplete-text', '12', 'This phone number is incomplete.', 'phoneInputIncomplete'],
    ['invalidText', 'invalid-text', 'invalid', 'Enter a valid phone number.', 'phoneInputInvalid'],
  ] as const) {
    it(`phone-input honors explicit ${attribute} ${path} messages while retaining native invalidity`, async () => {
      const el = await mount();
      el.strings = { [key]: 'Localized reason' };
      await settle(el);
      const input = el.input!;
      const edit = () => {
        input.value = value;
        input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      };
      expect(el[property]).to.equal(defaultText);
      edit();
      expect(el.validationMessage).to.equal('Localized reason');
      for (const text of ['Caller reason', defaultText, '']) {
        if (path === 'property') el[property] = text;
        else el.setAttribute(attribute, text);
        await settle(el);
        edit();
        expect(el.validationMessage).to.equal(text || 'Localized reason');
        expect(el.validity.valid).to.equal(false);
        expect(el.validity[property === 'incompleteText' ? 'badInput' : 'typeMismatch']).to.equal(true);
      }
      el.setAttribute(attribute, 'Supplied');
      el.removeAttribute(attribute);
      await settle(el);
      edit();
      expect(el[property]).to.equal(defaultText);
      expect(el.validationMessage).to.equal('Localized reason');
    });
  }
}

it('phone-input formats each country name once per catalog and locale, not on every keystroke', async () => {
  const countries = Array.from({ length: 200 }, (_, index) => ({
    code: String.fromCharCode(65 + Math.floor(index / 26), 65 + (index % 26)),
    callingCode: String(1 + (index % 900)),
  }));
  const el = await fixture<LyraPhoneInput>(html`<lr-phone-input .countries=${countries}></lr-phone-input>`);
  await settle(el);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  const original = Intl.DisplayNames.prototype.of;
  let calls = 0;
  Intl.DisplayNames.prototype.of = function (...args: Parameters<typeof original>) {
    calls += 1;
    return original.apply(this, args);
  };
  try {
    for (const text of ['5', '55', '555']) {
      input.value = text;
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      await el.updateComplete;
    }
  } finally {
    Intl.DisplayNames.prototype.of = original;
  }
  expect(el.inputValue).to.equal('555');
  expect(el.shadowRoot!.querySelectorAll('[part="country-select"] option').length).to.equal(200);
  expect(calls, 'Intl.DisplayNames#of calls across three keystrokes').to.equal(0);
});

describe('phone-input IME composition', () => {
  // Formats full-width digits to ASCII, the way a real adapter normalizes IME output.
  const formatting: LyraPhoneNumberAdapter = {
    countries: [{ code: 'JP', callingCode: '81' }],
    parse: (input) => ({ status: input ? 'incomplete' : 'empty', formatted: input.normalize('NFKC') }),
  };
  const compose = (input: HTMLInputElement, text: string) => {
    input.value = text;
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, isComposing: true, data: text }));
  };

  for (const finalInput of ['none', 'after', 'before'] as const) {
    it(`leaves composing text alone and commits once at the end of composition (final input: ${finalInput})`, async () => {
      const el = await fixture<LyraPhoneInput>(html`<lr-phone-input .adapter=${formatting}></lr-phone-input>`);
      await settle(el);
      const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
      const lrInputs: string[] = [];
      el.addEventListener('lr-input', (event) => lrInputs.push((event as CustomEvent<{ inputValue: string }>).detail.inputValue));
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, composed: true }));
      compose(input, '０');
      compose(input, '０９');
      expect(input.value, 'the composing text is not rewritten').to.equal('０９');
      expect(lrInputs).to.deep.equal([]);
      const final = () => input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: '０９' }));
      if (finalInput === 'before') final();
      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, composed: true, data: '０９' }));
      if (finalInput === 'after') final();
      await el.updateComplete;
      expect(input.value).to.equal('09');
      expect(el.inputValue).to.equal('09');
      expect(lrInputs).to.deep.equal(['09']);
    });
  }
});

it('phone-input renders label, hint and error text before their slotted content and describes error before hint', async () => {
  const el = await fixture<LyraPhoneInput>(html`
    <lr-phone-input label="Phone" hint="Mobile preferred" error-text="Required for delivery" .adapter=${adapter}>
      <span slot="label">(work)</span>
      <span slot="hint">We never call after 8pm.</span>
      <span slot="error">See the policy.</span>
    </lr-phone-input>
  `);
  await settle(el);
  const part = (name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
  const shown = (name: string) => {
    const slot = part(name).querySelector('slot') as HTMLSlotElement;
    return `${part(name).textContent!.trim()}|${slot.assignedElements().map((node) => node.textContent).join('')}`;
  };
  expect([shown('form-control-label'), shown('hint'), shown('error')]).to.deep.equal([
    'Phone|(work)',
    'Mobile preferred|We never call after 8pm.',
    'Required for delivery|See the policy.',
  ]);
  expect(el.input!.getAttribute('aria-describedby')!.split(/\s+/)).to.deep.equal([part('error').id, part('hint').id]);
});

it('phone-input honors the with-label and with-hint SSR presence hints', async () => {
  const el = await fixture<LyraPhoneInput>(html`<lr-phone-input with-label with-hint></lr-phone-input>`);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="form-control-label"]')!.hasAttribute('hidden')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="hint"]')!.hasAttribute('hidden')).to.equal(false);
});

it('phone-input leaves validation text to error-text, paints the danger edge once unfocused, and never writes host aria-invalid', async () => {
  const root = await fixture<HTMLElement>(html`<div><lr-phone-input required label="Phone" .adapter=${adapter}></lr-phone-input>
    <button type="button">Away</button><span style="color: var(--lr-color-danger)">probe</span></div>`);
  const el = root.querySelector<LyraPhoneInput>('lr-phone-input')!;
  await settle(el);
  const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="input-wrapper"]')!;
  const danger = getComputedStyle(root.querySelector('span')!).color;
  el.reportValidity();
  await settle(el);
  expect(el.hasAttribute('data-invalid')).to.equal(true);
  expect(el.hasAttribute('aria-invalid'), 'the telephone input owns aria-invalid').to.equal(false);
  expect(el.input!.getAttribute('aria-invalid')).to.equal('true');
  expect(el.shadowRoot!.querySelector('[part="error"]')!.hasAttribute('hidden'), 'no automatic message').to.equal(true);
  await focusAfterPointer(root.querySelector('button')!);
  await settle(el);
  expect(getComputedStyle(wrapper).borderTopColor, 'default danger edge').to.equal(danger);
});

for (const blocked of ['disabled', 'readonly'] as const) {
  it(`suppresses a queued native change immediately after ${blocked} is set and resumes after it clears`, async () => {
    const el = await mount();
    const input = el.input!;
    const value = el.value, country = el.country;
    const events: string[] = [];
    for (const name of ['change', 'lr-change']) el.addEventListener(name, () => events.push(name));
    el[blocked] = true;
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await settle(el);
    expect(events).to.deep.equal([]);
    expect(el.value).to.equal(value);
    expect(el.country).to.equal(country);

    el[blocked] = false;
    await settle(el);
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(events).to.deep.equal(['change', 'lr-change']);
    expect(el.value).to.equal(value);
  });
}

for (const boundary of ['selectionStart', 'selectionEnd'] as const) {
  it(`forwards a null ${boundary} assignment as a native zero boundary without changing the value`, async () => {
    const el = await mount();
    const input = el.input!;
    input.value = '123456';
    input.setSelectionRange(2, 5);
    const value = el.value;
    el[boundary] = null;
    expect([el.selectionStart, el.selectionEnd]).to.deep.equal(boundary === 'selectionStart' ? [0, 5] : [0, 0]);
    expect([input.selectionStart, input.selectionEnd]).to.deep.equal([el.selectionStart, el.selectionEnd]);
    expect(input.value).to.equal('123456');
    expect(el.value).to.equal(value);
  });
}

describe('phone-input country commits, native control sync and focus', () => {
  const native = (el: LyraPhoneInput) => ({
    input: el.shadowRoot!.querySelector<HTMLInputElement>('input[part="input"]')!,
    select: el.shadowRoot!.querySelector<HTMLSelectElement>('[part="country-select"]')!,
  });
  const pickCountry = (el: LyraPhoneInput, code: string): void => {
    const { select } = native(el);
    select.value = code;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const type = (el: LyraPhoneInput, text: string): void => {
    const { input } = native(el);
    input.value = text;
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  };

  it('keeps a disabled field with a custom error out of aria-invalid', async () => {
    const el = await mount();
    el.setCustomValidity('Rejected');
    el.reportValidity();
    await settle(el);
    expect(native(el).input.getAttribute('aria-invalid')).to.equal('true');
    el.disabled = true;
    await settle(el);
    expect(native(el).input.getAttribute('aria-invalid')).to.equal('false');
  });

  it('counts a country pick as interaction and shows listeners the reformatted text', async () => {
    const formatting: LyraPhoneNumberAdapter = {
      countries: [{ code: 'LU', callingCode: '352' }, { code: 'FR', callingCode: '33' }],
      parse: (input, country) => {
        const digits = input.replace(/\D/g, '');
        if (!digits) return { status: 'empty' };
        return { status: 'incomplete', formatted: country === 'FR' ? digits.replace(/(\d{2})(?=\d)/g, '$1 ') : digits };
      },
    };
    const el = await fixture<LyraPhoneInput>(html`<lr-phone-input default-country="LU" .adapter=${formatting}></lr-phone-input>`);
    await settle(el);
    type(el, '0612');
    await settle(el);
    const seen: string[] = [];
    el.addEventListener('lr-change', () => seen.push(el.input!.value), { once: true });
    pickCountry(el, 'FR');
    await settle(el);
    expect([seen, el.inputValue, el.hasAttribute('data-invalid')]).to.deep.equal([['06 12'], '06 12', true]);
  });

  it('writes a listener-reverted country and number back to the native controls', async () => {
    const el = await mount();
    await settle(el);
    el.addEventListener('lr-change', () => { el.country = 'LU'; }, { once: true });
    pickCountry(el, 'FR');
    await settle(el);
    expect([el.country, native(el).select.value]).to.deep.equal(['LU', 'LU']);
    el.addEventListener('lr-input', () => { el.value = ''; }, { once: true });
    type(el, '12');
    await settle(el);
    expect([el.inputValue, native(el).input.value]).to.deep.equal(['', '']);
  });

  it('parses typed text once when the adapter detects a country, offered or not', async () => {
    let parses = 0;
    const detecting: LyraPhoneNumberAdapter = {
      countries: [{ code: 'LU', callingCode: '352' }, { code: 'FR', callingCode: '33' }],
      parse: (input) => {
        parses += 1;
        const country = input.startsWith('+33') ? 'FR' : input.startsWith('+1') ? 'US' : undefined;
        return { status: 'incomplete', formatted: input, ...(country ? { country } : {}) };
      },
    };
    const el = await fixture<LyraPhoneInput>(html`<lr-phone-input default-country="LU" .adapter=${detecting}></lr-phone-input>`);
    await settle(el);
    parses = 0;
    type(el, '+3361');
    await settle(el);
    expect([el.country, parses]).to.deep.equal(['FR', 1]);
    parses = 0;
    type(el, '+1202');
    await settle(el);
    expect([el.country, parses], 'an unoffered detected country resolves to the default').to.deep.equal(['LU', 1]);
  });

  it('blurs the focused country selector through the host', async () => {
    const el = await mount();
    await settle(el);
    native(el).select.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('country-select');
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('clears a finished composition at the next keystroke so an unchanged edit still reports lr-input', async () => {
    const plain: LyraPhoneNumberAdapter = {
      parse: (input) => (input ? { status: 'incomplete', formatted: input } : { status: 'empty' }),
    };
    const el = await fixture<LyraPhoneInput>(html`<lr-phone-input .adapter=${plain}></lr-phone-input>`);
    await settle(el);
    const { input } = native(el);
    let lrInputs = 0;
    el.addEventListener('lr-input', () => { lrInputs += 1; });
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, composed: true }));
    input.value = '09';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, isComposing: true, data: '09' }));
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, composed: true, data: '09' }));
    expect(lrInputs).to.equal(1);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true, composed: true }));
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertFromPaste' }));
    expect(lrInputs).to.equal(2);
  });

  it('does not retain an out-of-catalog parsed country in explicitCountry when the catalog later expands', async () => {
    const detecting: LyraPhoneNumberAdapter = {
      countries: [{ code: 'US', callingCode: '1' }, { code: 'GB', callingCode: '44' }],
      parse: (input) => {
        if (!input) return { status: 'empty', formatted: '' };
        return { status: 'incomplete', formatted: input, ...(input.startsWith('+33') ? { country: 'FR' } : {}) };
      },
    };
    const el = await fixture<LyraPhoneInput>(html`<lr-phone-input default-country="US" .adapter=${detecting}></lr-phone-input>`);
    await settle(el);
    type(el, '+3361');
    await settle(el);
    expect(el.country).to.equal('US');
    type(el, '');
    await settle(el);
    el.countries = [
      { code: 'US', callingCode: '1' },
      { code: 'GB', callingCode: '44' },
      { code: 'FR', callingCode: '33' },
    ];
    await settle(el);
    expect(el.country).to.equal('US');
  });
});
