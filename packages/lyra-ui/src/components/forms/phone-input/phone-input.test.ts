import { aTimeout, expect, fixture, html, oneEvent } from '@open-wc/testing';
import { type LyraPhoneInput, type LyraPhoneNumberAdapter, loadLibphonenumberAdapter } from '../../lr-phone-input.js';
import '../../lr-phone-input.js';
import '../../lr-button.js';
import { setFlagUrlResolver } from '../../media/flag/flag.class.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fr/forms.js';
import { TEST_FLAG_SRC, adapter } from '../../../../test/phone-input-fixtures.js';

setFlagUrlResolver(async () => TEST_FLAG_SRC);

it('inherits public row geometry from an ancestor across size and pill fallbacks', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-phone-input-padding-block: 7px; --lr-phone-input-font-size: 18px; --lr-phone-input-flag-size: 22px; --lr-phone-input-glyph-size: 20px; --lr-phone-input-gap: 13px; --lr-phone-input-radius: 17px; --lr-phone-input-control-min-height: 49px">
      <lr-phone-input size="2xs" pill flags default-country="LU" .adapter=${adapter}></lr-phone-input>
    </div>
  `);
  const el = wrapper.querySelector('lr-phone-input') as LyraPhoneInput;
  await el.updateComplete;
  const row = el.shadowRoot!.querySelector('[part="input-wrapper"]') as HTMLElement;
  const trigger = el.shadowRoot!.querySelector('[part="country-trigger"]') as HTMLElement;
  const input = el.shadowRoot!.querySelector('[part="input"]') as HTMLElement;
  const computed = getComputedStyle(row);
  expect(computed.minBlockSize).to.equal('49px');
  expect(computed.borderTopLeftRadius).to.equal('17px');
  expect(getComputedStyle(input).paddingTop).to.equal('7px');
  expect(getComputedStyle(input).fontSize).to.equal('18px');
  expect(getComputedStyle(trigger).gap).to.equal('13px');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="flag"]') as HTMLElement).fontSize).to.equal('22px');
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="expand-icon"]') as HTMLElement).fontSize).to.equal('20px');
});

it("restores its nonempty native and validation defaults after attribute removal", async () => {
  const el = (await fixture(html`
    <lr-phone-input
      size="xl"
      country-label="Country"
      incomplete-text="Incomplete"
      invalid-text="Invalid"
      autocomplete="off"
      inputmode="numeric"
    ></lr-phone-input>
  `)) as LyraPhoneInput;
  for (const name of [
    "size",
    "country-label",
    "incomplete-text",
    "invalid-text",
    "autocomplete",
    "inputmode",
  ]) {
    el.removeAttribute(name);
  }
  await el.updateComplete;
  expect(el.size).to.equal("m");
  expect(el.countryLabel).to.equal("Country");
  expect(el.incompleteText).to.equal("This phone number is incomplete.");
  expect(el.invalidText).to.equal("Enter a valid phone number.");
  expect(el.autocomplete).to.equal("tel");
  expect(el.inputmode).to.equal("tel");
});

it('shares the text-field native passthrough shape: boolean autocorrect, inputMode aliases, name', async () => {
  const el = (await fixture(html`<lr-phone-input name="phone" autocorrect="off" inputmode="numeric"></lr-phone-input>`)) as LyraPhoneInput;
  const native = () => el.shadowRoot!.querySelector('input[part="input"]') as HTMLInputElement;
  expect(el.autocorrect).to.equal(false);
  expect(native().getAttribute('autocorrect')).to.equal('off');
  expect(el.inputMode).to.equal('numeric');
  el.inputmode = 'text';
  el.enterkeyhint = 'go';
  await el.updateComplete;
  expect(el.inputMode).to.equal('text');
  expect(native().getAttribute('enterkeyhint')).to.equal('go');
  expect(native().getAttribute('name')).to.equal('phone');
  el.inputMode = 'decimal';
  el.enterKeyHint = 'next';
  await el.updateComplete;
  expect(el.inputmode).to.equal('decimal');
  expect(el.enterkeyhint).to.equal('next');
  expect(native().getAttribute('inputmode')).to.equal('decimal');
  expect(native().getAttribute('enterkeyhint')).to.equal('next');
  Reflect.set(el, 'inputmode', null);
  Reflect.set(el, 'enterkeyhint', null);
  await el.updateComplete;
  expect(el.inputmode).to.equal('tel');
  expect(el.enterkeyhint).to.equal('');
  expect(native().getAttribute('inputmode')).to.equal('tel');
  expect(native().hasAttribute('enterkeyhint')).to.equal(false);
});

it('normalizes live user input to an E.164 form value through an injected adapter', async () => {
  const form = (await fixture(html`
    <form>
      <lr-phone-input
        name="phone"
        label="Phone number"
        default-country="LU"
        .adapter=${adapter}
      ></lr-phone-input>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;
  const eventPromise = Promise.all([oneEvent(el, 'input'), oneEvent(el, 'lr-input')]);

  input.value = '621123456';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  const [nativeEvent, event] = await eventPromise;

  expect(el.value).to.equal('+352621123456');
  expect(new FormData(form).get('phone')).to.equal('+352621123456');
  expect(input.value).to.equal('621 123 456');
  expect(nativeEvent instanceof InputEvent).to.be.true;
  expect(event.detail).to.deep.include({
    value: '+352621123456',
    inputValue: '621 123 456',
    country: 'LU',
    valid: true,
  });
});

it('reconciles country, visible selection, canonical value, and FormData when countries are replaced', async () => {
  const form = (await fixture(html`
    <form>
      <lr-phone-input name="phone" default-country="LU" .adapter=${adapter}></lr-phone-input>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
  el.countries = [
    { code: 'LU', callingCode: '352' },
    { code: 'FR', callingCode: '33' },
  ];
  el.value = '+352621123456';
  await el.updateComplete;
  expect(el.country).to.equal('LU');

  el.countries = [{ code: 'FR', callingCode: '33' }];
  await el.updateComplete;
  const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;
  expect(el.country).to.equal('FR');
  expect(select.value).to.equal('FR');
  expect(el.value).to.equal('+33621123456');
  expect(new FormData(form).get('phone')).to.equal('+33621123456');

  el.countries = [];
  el.adapter = undefined;
  await el.updateComplete;
  expect(el.country).to.equal('');
});

it('uses one valid catalog country for every initial projection and parser call', async () => {
  const parsedCountries: Array<string | undefined> = [];
  const localAdapter: LyraPhoneNumberAdapter = {
    countries: adapter.countries,
    parse(input, country) {
      parsedCountries.push(country);
      return { status: 'valid', e164: '+33621123456', formatted: input, country: 'LU' };
    },
  };
  const el = await fixture<LyraPhoneInput>(html`
    <lr-phone-input
      country="LU"
      default-country="LU"
      .countries=${[{ code: 'FR', callingCode: '33' }]}
      .adapter=${localAdapter}
    ></lr-phone-input>
  `);
  el.value = '621123456';
  await el.updateComplete;

  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="country-select"]')!;
  expect(el.country).to.equal('FR');
  expect(select.value).to.equal('FR');
  expect(el.shadowRoot!.querySelector('[part="country-code"]')!.textContent!.trim()).to.equal('FR');
  expect(el.shadowRoot!.querySelector('[part="calling-code"]')!.textContent!.trim()).to.equal('+33');
  expect(parsedCountries.at(-1)).to.equal('FR');
  expect(el.country, 'an out-of-catalog detected country cannot split the projection').to.equal('FR');
});

it('treats an explicitly empty countries catalog as authoritative over adapter metadata', async () => {
  const parsedCountries: Array<string | undefined> = [];
  const localAdapter: LyraPhoneNumberAdapter = {
    countries: adapter.countries,
    parse(_input, country) {
      parsedCountries.push(country);
      return { status: 'incomplete' };
    },
  };
  const el = await fixture<LyraPhoneInput>(html`
    <lr-phone-input
      default-country="LU"
      .countries=${[]}
      .adapter=${localAdapter}
    ></lr-phone-input>
  `);
  el.value = '123';
  await el.updateComplete;

  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="country-select"]')!;
  expect(el.country).to.equal('');
  expect(select.disabled).to.be.true;
  expect([...select.options].map((option) => option.value)).to.deep.equal(['']);
  expect(el.shadowRoot!.querySelector('[part="calling-code"]') === null).to.be.true;
  expect(parsedCountries.at(-1)).to.equal(undefined);
});

it('owns frozen snapshots of explicit and adapter-provided country catalogs', async () => {
  const explicit = [{ code: 'LU', callingCode: '352', label: 'Luxembourg' }];
  const automatic = [{ code: 'FR', callingCode: '33', label: 'France' }];
  const localAdapter: LyraPhoneNumberAdapter = {
    countries: automatic,
    parse: () => ({ status: 'empty' }),
  };
  const el = await fixture<LyraPhoneInput>(html`
    <lr-phone-input .countries=${explicit} .adapter=${localAdapter}></lr-phone-input>
  `);
  explicit[0]!.label = 'Forged';
  explicit.push({ code: 'DE', callingCode: '49', label: 'Germany' });
  automatic[0]!.label = 'Forged adapter';
  expect(el.countries).to.deep.equal([{ code: 'LU', callingCode: '352', label: 'Luxembourg' }]);
  expect(Object.isFrozen(el.countries)).to.be.true;
  expect(Object.isFrozen(el.countries![0])).to.be.true;

  el.countries = undefined;
  await el.updateComplete;
  const options = [...el.shadowRoot!.querySelectorAll<HTMLOptionElement>('[part="country-select"] option')];
  expect(options.map((option) => option.value)).to.deep.equal(['FR']);
  expect(options[0]!.textContent).to.contain('France');
});

it('suppresses host click/focus in the same task that fieldset disablement starts', async () => {
  const form = (await fixture(html`
    <form><fieldset><lr-phone-input></lr-phone-input></fieldset></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
  const fieldset = form.querySelector('fieldset') as HTMLFieldSetElement;
  const input = el.shadowRoot!.querySelector('input[part="input"]') as HTMLInputElement;
  let clicks = 0;
  input.addEventListener('click', () => clicks++);

  el.click();
  expect(clicks).to.equal(1);
  fieldset.disabled = true;
  el.click();
  el.focus();
  expect(clicks).to.equal(1);
  expect(el.shadowRoot!.activeElement === null).to.be.true;
});

it('keeps an incomplete number editable while excluding it from the canonical form value', async () => {
  const form = (await fixture(html`
    <form>
      <lr-phone-input
        name="phone"
        label="Phone number"
        default-country="LU"
        .adapter=${adapter}
      ></lr-phone-input>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;

  input.value = '621';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;

  expect(input.value).to.equal('621');
  expect(el.inputValue).to.equal('621');
  expect(el.value).to.equal('');
  expect(new FormData(form).get('phone')).to.equal('');
  expect(el.phoneStatus).to.equal('incomplete');
  expect(el.internals.validity.badInput).to.be.true;
});

it('distinguishes incomplete and invalid committed numbers in validity state', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;

  input.value = '123';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.internals.validity.badInput).to.be.true;
  expect(el.internals.validity.typeMismatch).to.be.false;

  input.value = '000000';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.internals.validity.badInput).to.be.false;
  expect(el.internals.validity.typeMismatch).to.be.true;
});

it('gives incomplete and invalid numbers distinct validation messages', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;

  input.value = '123';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.internals.validationMessage).to.equal('This phone number is incomplete.');

  input.value = '000000';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.internals.validationMessage).to.equal('Enter a valid phone number.');
});

it('uses the registered phoneInputInvalid catalog message and allows .strings overrides', async () => {
  const el = await fixture<LyraPhoneInput>(html`
    <lr-phone-input label="Téléphone" locale="fr" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `);
  await el.updateComplete;
  const input = el.input!;

  input.value = '000000';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.validationMessage).to.equal('Saisissez un numéro de téléphone valide.');

  el.strings = { phoneInputInvalid: 'Format de numéro incorrect.' };
  await el.updateComplete;
  expect(el.validationMessage).to.equal('Format de numéro incorrect.');
});

it('supports international E.164 values without an adapter as a graceful fallback', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" value="+352 621 123 456"></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;

  expect(el.value).to.equal('+352621123456');
  expect(el.input!.value).to.equal('+352 621 123 456');
  expect(el.checkValidity()).to.be.true;
});

it('keeps programmatic value changes silent', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  let inputEvents = 0;
  let changeEvents = 0;
  el.addEventListener('input', () => inputEvents++);
  el.addEventListener('change', () => changeEvents++);

  el.value = '+352621123456';
  await el.updateComplete;

  expect(inputEvents).to.equal(0);
  expect(changeEvents).to.equal(0);
  expect(el.value).to.equal('+352621123456');
});

it('renders localized country names and updates the selected country', async () => {
  const el = (await fixture(html`
    <lr-phone-input
      label="Téléphone"
      locale="fr"
      default-country="LU"
      .adapter=${adapter}
    ></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;
  const optionText = [...select.options].map((option) => option.textContent);
  expect(el.country).to.equal('LU');
  expect(optionText).to.include(`${new Intl.DisplayNames(['fr'], { type: 'region' }).of('FR')} (\u2066+33\u2069)`);

  select.value = 'FR';
  const eventPromise = oneEvent(el, 'change');
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await eventPromise;
  expect(el.country).to.equal('FR');
});

it('projects label, hint, and error chrome and names the actual native controls', async () => {
  const el = (await fixture(html`
    <lr-phone-input
      label="Mobile"
      hint="Include the area code"
      error-text="That number cannot be used"
      country-label="Calling country"
    ></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;
  const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;
  const descriptionIds = input.getAttribute('aria-describedby')!.split(' ');

  const label = el.shadowRoot!.querySelector('label[part="form-control-label"]') as HTMLLabelElement;
  expect(input.getAttribute('aria-label')).to.equal(null);
  expect(label.htmlFor).to.equal(input.id);
  expect(select.getAttribute('aria-label')).to.equal('Calling country');
  expect(descriptionIds).to.include(el.shadowRoot!.querySelector('[part="hint"]')!.id);
  const error = el.shadowRoot!.querySelector('[part="error"]')!;
  expect(descriptionIds).to.include(error.id);
  expect(error.getAttribute('role')).to.equal(null);
  expect(el.shadowRoot!.querySelectorAll('[role="alert"], [role="status"], [aria-live]').length).to.equal(0);
});

it('allows a host aria-label to name the internal telephone input', async () => {
  const el = (await fixture(html`
    <lr-phone-input aria-label="Account mobile" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  expect(el.input!.getAttribute('aria-label')).to.equal('Account mobile');
});

it('gives a host aria-label precedence over phone-label, label, and placeholder defaults', async () => {
  const el = (await fixture(html`
    <lr-phone-input
      aria-label="Account mobile"
      phone-label="Telephone"
      label="Mobile"
      placeholder="621 123 456"
      .adapter=${adapter}
    ></lr-phone-input>
  `)) as LyraPhoneInput;

  expect(el.input!.getAttribute('aria-label')).to.equal('Account mobile');
});

it('lets a slotted label name the telephone input instead of the localized fallback', async () => {
  const el = (await fixture(html`
    <lr-phone-input .adapter=${adapter}>
      <span slot="label">Mobile number</span>
    </lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  await el.updateComplete;

  const input = el.input!;
  const label = el.shadowRoot!.querySelector('label[part="form-control-label"]') as HTMLLabelElement;
  expect(input.getAttribute('aria-label')).to.equal(null);
  expect(label.hasAttribute('hidden')).to.equal(false);
  expect(label.htmlFor).to.equal(input.id);
});

it('lets phone-label keep explicit precedence over a slotted label', async () => {
  const el = (await fixture(html`
    <lr-phone-input phone-label="Work" .adapter=${adapter}>
      <span slot="label">Mobile number</span>
    </lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  await el.updateComplete;

  expect(el.input!.getAttribute('aria-label')).to.equal('Work');
});

it('exposes selection and range-editing APIs while keeping editable and form values synchronized', async () => {
  const form = (await fixture(html`
    <form><lr-phone-input name="phone" value="+352621123456"></lr-phone-input></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-phone-input') as LyraPhoneInput;

  el.setSelectionRange(4, 7, 'forward');
  expect(el.selectionStart).to.equal(4);
  expect(el.selectionEnd).to.equal(7);
  expect(el.selectionDirection).to.equal('forward');

  el.selectionStart = 1;
  el.selectionEnd = 4;
  expect(el.input!.selectionStart).to.equal(1);
  expect(el.input!.selectionEnd).to.equal(4);

  el.setRangeText('+33123456789', 0, el.inputValue.length, 'end');
  expect(el.inputValue).to.equal('+33123456789');
  expect(el.value).to.equal('+33123456789');
  expect(new FormData(form).get('phone')).to.equal('+33123456789');

  el.select();
  expect(el.selectionStart).to.equal(0);
  expect(el.selectionEnd).to.equal(el.inputValue.length);
});

it('keeps the caret at the same digit offset across a mid-string edit instead of jumping to the end', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;

  input.value = '621123456';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;
  expect(input.value).to.equal('621 123 456');

  // Insert a digit between the 4th and 5th characters of "123" ("621 1|23 456"),
  // exactly as the browser would after a real keystroke: the new character is
  // already present in `.value` and the caret already sits right after it.
  input.value = '621 1' + '9' + '23 456';
  input.setSelectionRange(6, 6);
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;

  // Reformatted around the new digit ("6211923456" grouped in 3s) rather than
  // left as the raw un-formatted string.
  expect(input.value).to.equal('621 192 345 6');
  // The 5th digit typed so far was the inserted "9" -- the caret must land
  // right after it in the reformatted string, not at the string's end.
  expect(input.selectionStart).to.equal(6);
  expect(input.selectionEnd).to.equal(6);
});

it('leaves a same-string reformat (the no-adapter fallback path) untouched, including the caret', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number"></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;

  input.value = '+352 621 123';
  input.setSelectionRange(6, 6);
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;

  expect(input.value).to.equal('+352 621 123');
  expect(input.selectionStart).to.equal(6);
});

it('relays focus and blur once as native FocusEvents with relatedTarget, and never lr-focus/lr-blur', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;

  const outside = document.createElement('button');
  const aliases: string[] = [];
  el.addEventListener('lr-focus', () => aliases.push('lr-focus'));
  el.addEventListener('lr-blur', () => aliases.push('lr-blur'));

  const focusPromise = oneEvent(el, 'focus');
  el.input!.dispatchEvent(new FocusEvent('focus', { relatedTarget: outside }));
  const focus: Event = await focusPromise;
  if (!(focus instanceof FocusEvent)) throw new Error('The relayed focus event was not a FocusEvent.');
  expect(focus.relatedTarget === outside).to.be.true;

  const blurPromise = oneEvent(el, 'blur');
  el.input!.dispatchEvent(new FocusEvent('blur', { relatedTarget: outside }));
  const blur: Event = await blurPromise;
  if (!(blur instanceof FocusEvent)) throw new Error('The relayed blur event was not a FocusEvent.');
  expect(blur.relatedTarget === outside).to.be.true;
  // v9 dropped the v8 lr-focus/lr-blur compatibility aliases -- only the native pair remains.
  expect(aliases).to.deep.equal([]);
});

it('does not mark touched from a blur caused by the control itself becoming disabled', async () => {
  // Regression test: disabling a focused native form control forces
  // the browser to blur it -- plain platform behavior, nothing to do with custom elements. That is
  // not a real user interaction, so it must not mark the field touched; unconditionally doing so
  // could reenter an in-flight Lit update and trip Lit's dev-mode "scheduled an update after an
  // update completed" warning.
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;

  el.input!.focus();
  // Never chai-compare DOM nodes directly (hangs the whole file) -- compare identity as a plain
  // boolean instead.
  expect(
    el.shadowRoot!.activeElement === el.input,
    'the telephone input must be focused before disabling it',
  ).to.be.true;

  el.disabled = true;
  await el.updateComplete;
  await aTimeout(0);

  expect(
    (el as unknown as { touched: boolean }).touched,
    'a disable-forced blur must not mark touched',
  ).to.equal(false);
});

it('still marks touched from a real blur that is not caused by disabling', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;

  el.input!.focus();
  el.input!.blur();
  await el.updateComplete;

  expect(
    (el as unknown as { touched: boolean }).touched,
    'a genuine blur must still mark touched',
  ).to.equal(true);
});

it('participates in required validation, disabled fieldsets, and form reset', async () => {
  const form = (await fixture(html`
    <form>
      <fieldset>
        <lr-phone-input
          name="phone"
          label="Phone number"
          required
          value="+352621123456"
          default-country="LU"
          .adapter=${adapter}
        ></lr-phone-input>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const fieldset = form.querySelector('fieldset')!;
  const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
  await el.updateComplete;

  el.input!.value = '';
  el.input!.dispatchEvent(new InputEvent('input', { bubbles: true }));
  expect(form.checkValidity()).to.be.false;

  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal('+352621123456');

  fieldset.disabled = true;
  await el.updateComplete;
  expect(el.input!.disabled).to.be.true;
});

it('dims the input-wrapper part via the :disabled pseudo-class when disabled only through an ancestor fieldset', async () => {
  // effectiveDisabled correctly gates the country select/telephone input
  // underneath even when disabled purely by fieldset cascading, but that
  // alone doesn't prove the *visual* treatment follows -- the wrapper's
  // opacity/cursor styling is keyed off a CSS selector (:host(:disabled)),
  // not effectiveDisabled, so it needs its own assertion. Mirrors
  // lr-chat-composer's identical fieldset/computed-style coverage.
  const form = (await fixture(html`
    <form>
      <fieldset disabled>
        <lr-phone-input name="phone" label="Phone number" default-country="LU" .adapter=${adapter}></lr-phone-input>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
  await el.updateComplete;
  const wrapper = el.shadowRoot!.querySelector('[part="input-wrapper"]') as HTMLElement;

  expect(el.disabled).to.be.false;
  expect(el.input!.disabled).to.be.true;
  expect(getComputedStyle(wrapper).opacity).to.equal('0.5');
  expect(getComputedStyle(wrapper).cursor).to.equal('not-allowed');
});

it('anchors native validation feedback on the telephone input rather than the country selector', async () => {
  const form = (await fixture(html`
    <form>
      <button type="button">Before</button>
      <lr-phone-input
        name="phone"
        label="Phone number"
        required
        default-country="LU"
        .adapter=${adapter}
      ></lr-phone-input>
    </form>
  `)) as HTMLFormElement;
  const sentinel = form.querySelector('button')!;
  const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
  await el.updateComplete;
  sentinel.focus();

  expect(el.reportValidity()).to.be.false;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('input');
});

it('loads a libphonenumber-compatible module only when explicitly requested', async () => {
  let loads = 0;
  const loaded = await loadLibphonenumberAdapter(async () => {
    loads += 1;
    return {
      getCountries: () => ['LU'],
      getCountryCallingCode: () => '352',
      parsePhoneNumberFromString: () => ({
        number: '+352621123456',
        country: 'LU',
        isValid: () => true,
        isPossible: () => true,
        formatNational: () => '621 123 456',
        formatInternational: () => '+352 621 123 456',
      }),
    };
  });

  expect(loads).to.equal(1);
  expect(loaded.countries).to.deep.equal([{ code: 'LU', callingCode: '352' }]);
  expect(Object.isFrozen(loaded.countries)).to.be.true;
  expect(Object.isFrozen(loaded.countries?.[0])).to.be.true;
  expect(loaded.parse('621123456', 'LU')).to.deep.include({
    status: 'valid',
    e164: '+352621123456',
    country: 'LU',
  });
});
