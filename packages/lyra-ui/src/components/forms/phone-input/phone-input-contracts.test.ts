import { expect, fixture, html } from '@open-wc/testing';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import '../../lr-phone-input.js';
import type { LyraPhoneInput } from '../../lr-phone-input.js';
import type { LyraFlag } from '../../lr-flag.js';

expectLocaleFallback('ar', ['countryPickerLabel']);

describe('lr-phone-input contracts', () => {
  it('clears pending IME composition on reset, programmatic write, blur, and disconnect', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-phone-input
          name="phone"
          label="Phone"
          default-country="LU"
          .countries=${[{ code: 'LU', callingCode: '352' }]}
          value="+352621123456"
        ></lr-phone-input>
      </form>
    `);
    const el = form.querySelector<LyraPhoneInput>('lr-phone-input')!;
    await el.updateComplete;
    const input = el.input!;

    let inputs = 0;
    el.addEventListener('lr-input', () => { inputs++; });

    // Form reset clears compositionPending.
    input.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }));
    form.reset();
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    expect(inputs).to.equal(0);

    // Programmatic value write clears compositionPending.
    input.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }));
    el.value = '';
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    expect(inputs).to.equal(0);

    // Blur clears compositionPending.
    input.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }));
    input.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    expect(inputs).to.equal(0);

    // Disconnect clears compositionPending.
    input.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }));
    el.remove();
    form.append(el);
    await el.updateComplete;
    el.input!.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    expect(inputs).to.equal(0);
  });

  it('isolates calling codes with LTR marks in RTL options and forwards strings to inner flags', async () => {
    const overrides = { flagLoadError: 'Drapeau indisponible' };
    const el = await fixture<LyraPhoneInput>(html`
      <lr-phone-input
        dir="rtl"
        lang="ar"
        label="الهاتف"
        flags
        default-country="EG"
        .countries=${[{ code: 'EG', callingCode: '20' }]}
        .strings=${overrides}
      ></lr-phone-input>
    `);
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="country-select"]')!;
    expect(select.options[0]!.textContent).to.include('(\u2066+20\u2069)');

    const flag = el.shadowRoot!.querySelector<LyraFlag>('lr-flag');
    expect(flag !== null).to.equal(true);
    expect(flag!.strings).to.deep.equal(overrides);
  });

  it('normalizes invalid reflected closed-set attributes and restores defaults on removal', async () => {
    const el = await fixture<LyraPhoneInput>(html`
      <lr-phone-input
        label="Phone"
        size="bogus"
        appearance="bogus"
        label-display="bogus"
        label-placement="bogus"
      ></lr-phone-input>
    `);
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.appearance).to.equal('outlined');
    expect(el.getAttribute('appearance')).to.equal('outlined');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.getAttribute('label-display')).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.getAttribute('label-placement')).to.equal('top');

    el.size = 'l';
    el.appearance = 'filled';
    el.labelDisplay = 'hidden';
    el.labelPlacement = 'start';
    await el.updateComplete;
    el.removeAttribute('size');
    el.removeAttribute('appearance');
    el.removeAttribute('label-display');
    el.removeAttribute('label-placement');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.appearance).to.equal('outlined');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
  });

  it('re-synchronizes native input DOM value with live() after direct DOM tampering', async () => {
    const el = await fixture<LyraPhoneInput>(html`
      <lr-phone-input
        label="Phone"
        default-country="LU"
        .countries=${[{ code: 'LU', callingCode: '352' }]}
        value="+352621123456"
      ></lr-phone-input>
    `);
    await el.updateComplete;
    const expected = el.input!.value;
    el.input!.value = 'stale-dom-text';
    el.requestUpdate();
    await el.updateComplete;
    expect(el.input!.value).to.equal(expected);
  });
});
