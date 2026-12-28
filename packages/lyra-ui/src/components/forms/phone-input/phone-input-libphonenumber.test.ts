import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { type LyraPhoneInput, type LyraPhoneNumberAdapter, loadLibphonenumberAdapter } from '../../lr-phone-input.js';
import '../../lr-phone-input.js';
import '../../lr-button.js';
import { setFlagUrlResolver } from '../../media/flag/flag.class.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fr/forms.js';
import { TEST_FLAG_SRC, adapter } from '../../../../test/phone-input-fixtures.js';

setFlagUrlResolver(async () => TEST_FLAG_SRC);

it('unwraps a { default: {...} } module namespace for the libphonenumber-js peer, matching real CJS/ESM interop', async () => {
  // Some bundler/CJS-interop configurations resolve a default-shaped peer as `{ default: {...} }`
  // rather than flat named exports on the module namespace -- the same shape map-loader.ts and
  // spreadsheet-loader.ts already normalize for their own optional peers.
  const namedApi = {
    getCountries: () => ['LU'],
    getCountryCallingCode: () => '352',
    parsePhoneNumberFromString: () => undefined,
  };
  const loaded = await loadLibphonenumberAdapter(() => Promise.resolve({ default: namedApi }));
  expect(loaded.countries).to.deep.equal([{ code: 'LU', callingCode: '352' }]);
});

it('rejects a malformed libphonenumber-js peer with a clear Error instead of throwing deep inside .getCountries()', async () => {
  let rejected: unknown;
  try {
    await loadLibphonenumberAdapter(() => Promise.resolve({ getCountries: () => ['LU'] }));
  } catch (error) {
    rejected = error;
  }
  expect(rejected instanceof TypeError, 'rejected with a TypeError').to.be.true;
  expect((rejected as TypeError).message).to.contain('libphonenumber-js');
});

it('adapts the real libphonenumber-js package, not just a hand-written fake shape', async function () {
  // The only test in this file that pulls the REAL optional peer over the dev server rather than a
  // fake: `libphonenumber-js/min` is a large module, and under the full 710-file suite the server
  // is serving many of them at once. It passes in isolation in well under a second and timed out
  // at mocha's suite-wide 6000ms default (web-test-runner.config.js) only in a full-suite run --
  // a load-sensitive threshold, not a hang, so it gets a margined one rather than a retry.
  this.timeout(30000);
  const loaded = await loadLibphonenumberAdapter(() => import('libphonenumber-js/min'));
  if (!loaded.countries) throw new Error('The adapter did not expose its country catalog.');

  expect(loaded.countries.length).to.be.greaterThan(100);
  expect(loaded.countries).to.deep.include({ code: 'LU', callingCode: '352' });
  expect(Object.isFrozen(loaded.countries)).to.be.true;
  expect(Object.isFrozen(loaded.countries?.[0])).to.be.true;
  expect(loaded.parse('621123456', 'LU')).to.deep.include({
    status: 'valid',
    e164: '+352621123456',
    country: 'LU',
  });
  expect(loaded.parse('123', 'LU').status).to.equal('incomplete');
});

it('spellcheck defaults to true on the internal telephone input', async () => {
  const el = (await fixture(html`<lr-phone-input></lr-phone-input>`)) as LyraPhoneInput;
  await el.updateComplete;
  expect(el.input!.spellcheck).to.be.true;
});

it('forwards spellcheck=false, autocapitalize, and autocorrect onto the internal telephone input', async () => {
  const el = (await fixture(html`
    <lr-phone-input spellcheck="false" autocapitalize="off" autocorrect="off"></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;
  expect(input.spellcheck).to.be.false;
  expect(input.getAttribute('autocapitalize')).to.equal('off');
  expect(input.getAttribute('autocorrect')).to.equal('off');
});

it('uses string overrides for the country-select label and both validation messages', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  el.strings = {
    countryPickerLabel: 'Choisir',
    phoneInputIncomplete: 'Numéro incomplet.',
    phoneInputInvalid: 'Numéro invalide.',
  };
  await el.updateComplete;
  const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;
  const input = el.input!;

  expect(select.getAttribute('aria-label')).to.equal('Choisir');

  input.value = '123';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.internals.validationMessage).to.equal('Numéro incomplet.');

  input.value = '000000';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.internals.validationMessage).to.equal('Numéro invalide.');
});

it('passes non-default country-label, incomplete-text, and invalid-text attributes through verbatim', async () => {
  // A consumer-supplied non-default value must pass through verbatim -- the localize()
  // fallback is only reached while each property still holds its documented default.
  const el = (await fixture(html`
    <lr-phone-input
      label="Phone number"
      default-country="LU"
      country-label="Calling country"
      incomplete-text="Keep typing"
      invalid-text="Not a number"
      .adapter=${adapter}
    ></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;
  const input = el.input!;

  expect(select.getAttribute('aria-label')).to.equal('Calling country');

  input.value = '123';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.internals.validationMessage).to.equal('Keep typing');

  input.value = '000000';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.internals.validationMessage).to.equal('Not a number');
});

it('defaults to size "m" and reflects a size attribute', async () => {
  const defaultEl = (await fixture(html`<lr-phone-input></lr-phone-input>`)) as LyraPhoneInput;
  expect(defaultEl.size).to.equal('m');
  const el = (await fixture(html`<lr-phone-input size="s"></lr-phone-input>`)) as LyraPhoneInput;
  expect(el.getAttribute('size')).to.equal('s');
  expect(el.size).to.equal('s');
});

it("matches lr-input's own row height at every shared size tier", async () => {
  const expected: Record<string, string> = {
    '2xs': '20px',
    xs: '24px',
    s: '32px',
    m: '36px',
    l: '40px',
    xl: '56px',
  };
  for (const [size, px] of Object.entries(expected)) {
    const el = await fixture(html`<lr-phone-input size=${size}></lr-phone-input>`);
    const wrapper = el.shadowRoot!.querySelector('[part="input-wrapper"]') as HTMLElement;
    expect(getComputedStyle(wrapper).minBlockSize, `size=${size}`).to.equal(px);
  }
});

it('keeps country-selector rows on the shared hit-floor-aware height ladder', async () => {
  const expected: Record<string, number> = { '2xs': 38, xs: 38, s: 38, m: 38, l: 40, xl: 56 };
  for (const [size, height] of Object.entries(expected)) {
    const el = await fixture(html`<lr-phone-input size=${size}></lr-phone-input>`);
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="input-wrapper"]')!;
    expect(wrapper.getBoundingClientRect().height, `size=${size}`).to.equal(height);
  }
});

it('accepts the Web Awesome size spellings, rendering small/medium/large as s/m/l', async () => {
  const pairs: ReadonlyArray<readonly [string, string]> = [
    ['small', 's'],
    ['medium', 'm'],
    ['large', 'l'],
  ];
  const row = (el: Element) => el.shadowRoot!.querySelector('[part="input-wrapper"]') as HTMLElement;
  for (const [alias, step] of pairs) {
    const aliasEl = await fixture(html`<lr-phone-input size=${alias}></lr-phone-input>`);
    const stepEl = await fixture(html`<lr-phone-input size=${step}></lr-phone-input>`);
    expect(getComputedStyle(row(aliasEl)).minBlockSize, `min-block-size for ${alias}`).to.equal(
      getComputedStyle(row(stepEl)).minBlockSize,
    );
    expect(getComputedStyle(row(aliasEl)).fontSize, `font-size for ${alias}`).to.equal(
      getComputedStyle(row(stepEl)).fontSize,
    );
    expect(row(aliasEl).getBoundingClientRect().height, `laid-out height for ${alias}`).to.equal(
      row(stepEl).getBoundingClientRect().height,
    );
  }
});

it('rounds the field to a pill without a ::part() rule', async () => {
  const plain = (await fixture(html`<lr-phone-input></lr-phone-input>`)) as LyraPhoneInput;
  const pill = (await fixture(html`<lr-phone-input pill></lr-phone-input>`)) as LyraPhoneInput;
  const radius = (el: LyraPhoneInput) =>
    Number.parseFloat(
      getComputedStyle(el.shadowRoot!.querySelector('[part="input-wrapper"]') as HTMLElement)
        .borderStartStartRadius,
    );
  expect(pill.pill).to.be.true;
  expect(pill.getAttribute('pill')).to.equal('');
  expect(radius(pill)).to.be.greaterThan(radius(plain));
});

it('scales the flag and expand glyphs with the phone-input size tier', async () => {
  const small = (await fixture(html`
    <lr-phone-input size="2xs" flags default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  const large = (await fixture(html`
    <lr-phone-input size="xl" flags default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await customElements.whenDefined('lr-flag');
  expect(
    parseFloat(getComputedStyle(large.shadowRoot!.querySelector('[part="flag"]')!).fontSize),
  ).to.be.greaterThan(
    parseFloat(getComputedStyle(small.shadowRoot!.querySelector('[part="flag"]')!).fontSize),
  );
  expect(
    parseFloat(getComputedStyle(large.shadowRoot!.querySelector('[part="expand-icon"]')!).fontSize),
  ).to.be.greaterThan(
    parseFloat(getComputedStyle(small.shadowRoot!.querySelector('[part="expand-icon"]')!).fontSize),
  );
});

it('is accessible', async () => {
  const el = (await fixture(html`
    <lr-phone-input
      label="Phone number"
      hint="Include the country code"
      default-country="LU"
      .adapter=${adapter}
    ></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('names the telephone input even with no label, phone-label, aria-label or placeholder set', async () => {
  const el = (await fixture(html`<lr-phone-input></lr-phone-input>`)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input[type="tel"]') as HTMLInputElement;
  expect((input.getAttribute('aria-label') ?? '').length > 0).to.equal(true);
  await expect(el).to.be.accessible();
});

it('lets every explicit label source outrank the generic fallback name', async () => {
  const el = (await fixture(html`<lr-phone-input></lr-phone-input>`)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input[type="tel"]') as HTMLInputElement;
  const fallback = input.getAttribute('aria-label');

  el.placeholder = '+352 …';
  await el.updateComplete;
  expect(input.getAttribute('aria-label')).to.equal('+352 …');
  el.label = 'Mobile';
  await el.updateComplete;
  expect(input.getAttribute('aria-label')).to.equal(null);
  expect((el.shadowRoot!.querySelector('label[part="form-control-label"]') as HTMLLabelElement).htmlFor).to.equal(
    input.id,
  );
  el.phoneLabel = 'Work number';
  await el.updateComplete;
  expect(input.getAttribute('aria-label')).to.equal('Work number');
  el.accessibleLabel = 'Contact number';
  await el.updateComplete;
  expect(input.getAttribute('aria-label')).to.equal('Contact number');
  el.accessibleLabel = '';
  await el.updateComplete;
  expect(input.getAttribute('aria-label'), 'an explicitly empty host label still wins').to.equal('');

  // Clearing every source falls back to the same localized name again, never to no name at all.
  el.accessibleLabel = null;
  el.phoneLabel = '';
  el.label = '';
  el.placeholder = '';
  await el.updateComplete;
  expect(input.getAttribute('aria-label')).to.equal(fallback);
});

it('routes the fallback name through registerLyraLocale rather than a hardcoded literal', async () => {
  const el = (await fixture(html`<lr-phone-input></lr-phone-input>`)) as LyraPhoneInput;
  el.strings = { phoneInputLabel: 'Téléphone' };
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input[type="tel"]') as HTMLInputElement;
  expect(input.getAttribute('aria-label')).to.equal('Téléphone');
});

it('treats an empty string as empty and infers a missing phone from length or dial-like punctuation, via a fake libphonenumber-compatible module', async () => {
  const loaded = await loadLibphonenumberAdapter(async () => ({
    getCountries: () => ['LU'],
    getCountryCallingCode: () => '352',
    parsePhoneNumberFromString: () => undefined,
    validatePhoneNumberLength: (input: string) =>
      input === '619' ? 'TOO_SHORT' : undefined,
  }));

  expect(loaded.parse('')).to.deep.equal({ status: 'empty' });
  // No country argument at all -- exercises the country-less lookup path.
  expect(loaded.parse('619')).to.deep.include({ status: 'incomplete', formatted: '619' });
  // Dial-like punctuation with no length verdict still reads as incomplete.
  expect(loaded.parse('+1')).to.deep.include({ status: 'incomplete', formatted: '+1' });
  // Letters are neither TOO_SHORT nor dial-like, so the input reads as invalid.
  expect(loaded.parse('abc')).to.deep.include({ status: 'invalid', formatted: 'abc' });
});

it('formats a "+"-prefixed match internationally, falls back to the passed-in country when libphonenumber omits one, and separates TOO_SHORT/impossible/plain-invalid outcomes', async () => {
  const phones: Record<
    string,
    { number: string; country?: string; valid: boolean; possible: boolean; national: string; international: string;
    }
  > = {
    '+352621123456': {
      number: '+352621123456',
      valid: true,
      possible: true,
      national: '621 123 456',
      international: '+352 621 123 456',
    },
    '000111': { number: '+352000111', valid: false, possible: true, national: '000 111', international: '+352 000 111' },
    '222333': {
      number: '+352222333',
      country: 'FR',
      valid: false,
      possible: false,
      national: '222 333',
      international: '+352 222 333',
    },
    '444555': {
      number: '+352444555',
      country: 'FR',
      valid: false,
      possible: true,
      national: '444 555',
      international: '+352 444 555',
    },
  };
  const lengths: Record<string, string | undefined> = { '000111': 'TOO_SHORT', '444555': 'TOO_LONG' };

  const loaded = await loadLibphonenumberAdapter(async () => ({
    getCountries: () => ['LU'],
    getCountryCallingCode: () => '352',
    parsePhoneNumberFromString: (input: string) => {
      const p = phones[input];
      if (!p) return undefined;
      return {
        number: p.number,
        country: p.country,
        isValid: () => p.valid,
        isPossible: () => p.possible,
        formatNational: () => p.national,
        formatInternational: () => p.international,
      };
    },
    validatePhoneNumberLength: (input: string) => lengths[input],
  }));

  // "+"-prefixed valid input formats internationally and, lacking its own
  // country, falls back to the country that was passed in.
  expect(loaded.parse('+352621123456', 'LU')).to.deep.include({
    status: 'valid',
    formatted: '+352 621 123 456',
    country: 'LU',
  });
  // A TOO_SHORT length verdict wins over isPossible(), and the missing
  // country again falls back to the one passed in.
  expect(loaded.parse('000111', 'LU')).to.deep.include({ status: 'incomplete', country: 'LU' });
  // No length verdict and an impossible number reads as incomplete; the
  // parsed phone's own country takes precedence over the one passed in.
  expect(loaded.parse('222333', 'LU')).to.deep.include({ status: 'incomplete', country: 'FR' });
  // A length verdict that isn't TOO_SHORT overrides isPossible() and reads
  // as invalid outright.
  expect(loaded.parse('444555', 'LU')).to.deep.include({ status: 'invalid', country: 'FR' });
});

it('falls back to dial-like/letters heuristics for status when no adapter is supplied', async () => {
  const el = (await fixture(html`<lr-phone-input label="Phone number"></lr-phone-input>`)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;

  input.value = '621 123 456';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  expect(el.phoneStatus).to.equal('incomplete');

  input.value = 'call me';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  expect(el.phoneStatus).to.equal('invalid');

  input.value = '';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  expect(el.phoneStatus).to.equal('empty');
  expect(el.value).to.equal('');
});

it("lands the caret at the reformatted string's end when the reformat removes more digits than the caret had counted", async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;

  // All 12 digits are before the caret, but the adapter strips the 3-digit
  // calling-code prefix, so the reformatted string only has 9 digits left --
  // no digit follows the caret and it stays at the end.
  input.value = '352621123456';
  input.setSelectionRange(12, 12);
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;

  expect(input.value).to.equal('621 123 456');
  expect(input.selectionStart).to.equal(11);
});

it('keeps the caret at the very start when no digits precede it, even after a reformat', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;

  input.value = '621123456';
  input.setSelectionRange(0, 0);
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;

  expect(input.value).to.equal('621 123 456');
  expect(input.selectionStart).to.equal(0);
});

it('lets an explicit countries list take precedence over the adapter, applies custom labels, and skips malformed or duplicate codes', async () => {
  const el = (await fixture(html`
    <lr-phone-input
      label="Phone number"
      .adapter=${adapter}
      .countries=${[
        { code: 'lu', callingCode: '352', label: 'Luxembourg (custom)' },
        { code: 'LU', callingCode: '352' },
        { code: 'usa', callingCode: '1' },
        { code: 'FR', callingCode: '33' },
      ]}
    ></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;
  const optionValues = [...select.options].map((option) => option.value);
  const optionText = [...select.options].map((option) => option.textContent);

  // The adapter's own [LU, FR] list would have rendered plain "Luxembourg"
  // for LU -- seeing the custom label proves `.countries` won the tie, not
  // `.adapter.countries`.
  expect(optionText).to.include('Luxembourg (custom) (\u2066+352\u2069)');
  // Normalizes to uppercase, then drops the exact duplicate and the
  // 3-letter code that fails the 2-letter region format.
  expect(optionValues).to.deep.equal(['LU', 'FR']);
});

it('keeps an empty automatic catalog empty when no adapter metadata is available', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" default-country="LU"></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;

  expect(el.country).to.equal('');
  expect(select.disabled).to.be.true;
  expect([...select.options].map((option) => option.value)).to.deep.equal(['']);
  expect(el.shadowRoot!.querySelector('[part="calling-code"]') == null).to.be.true;
});

it('rejects malformed catalog rows and hostile getters without aborting the remaining catalog', async () => {
  const hostile = {} as { code: string; callingCode: string };
  Object.defineProperty(hostile, 'code', {
    get() {
      throw new Error('hostile code getter');
    },
  });
  const el = (await fixture(html`
    <lr-phone-input
      label="Phone number"
      .countries=${[
        { code: 'LU' },
        hostile,
        { code: 'FR', callingCode: 'not-a-code' },
        { code: 'DE', callingCode: '49', label: 42 },
        { code: 'be', callingCode: '+32' },
      ] as unknown as Array<{ code: string; callingCode: string }>}
    ></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;

  expect([...select.options].map((option) => option.value)).to.deep.equal(['BE']);
  expect(el.country).to.equal('BE');
  expect(el.shadowRoot!.querySelector('[part="calling-code"]')!.textContent!.trim()).to.equal('+32');
});

it('fails closed when a country catalog exposes a hostile length getter', async () => {
  const hostileLength = new Proxy([], {
    get(target, property, receiver) {
      if (property === 'length') throw new Error('hostile catalog length');
      return Reflect.get(target, property, receiver);
    },
  }) as unknown as LyraPhoneNumberAdapter['countries'];
  const el = await fixture<LyraPhoneInput>(html`
    <lr-phone-input label="Phone number" .countries=${hostileLength}></lr-phone-input>
  `);
  await el.updateComplete;

  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="country-select"]')!;
  expect([...select.options].map((option) => option.value)).to.deep.equal(['']);
  expect(el.country).to.equal('');
  expect(select.disabled).to.be.true;
});

it('falls back to the raw code if Intl.DisplayNames.prototype.of ever returns a nullish value', async () => {
  const original = Intl.DisplayNames.prototype.of;
  Intl.DisplayNames.prototype.of = function (this: Intl.DisplayNames, code: string) {
    return code === 'LU' ? (undefined as unknown as string) : original.call(this, code);
  };
  try {
    const el = (await fixture(html`
      <lr-phone-input
        label="Phone number"
        default-country="LU"
        .countries=${[{ code: 'LU', callingCode: '352' }]}
      ></lr-phone-input>
    `)) as LyraPhoneInput;
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;

    // `getDisplayNames(...).of('LU')` was stubbed to return `undefined`; the
    // `?? row.code` fallback in `countryName()` must still resolve to 'LU'
    // rather than rendering "undefined".
    expect(select.options[0]!.textContent).to.equal('LU (\u2066+352\u2069)');
  } finally {
    Intl.DisplayNames.prototype.of = original;
  }
});

it('falls back to the raw code if Intl.DisplayNames throws for a country', async () => {
  const original = Intl.DisplayNames.prototype.of;
  Intl.DisplayNames.prototype.of = function (this: Intl.DisplayNames, code: string) {
    if (code === 'LU') throw new RangeError('region data unavailable');
    return original.call(this, code);
  };
  try {
    const el = await fixture<LyraPhoneInput>(html`
      <lr-phone-input
        label="Phone number"
        default-country="LU"
        .countries=${[{ code: 'LU', callingCode: '352' }]}
      ></lr-phone-input>
    `);
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="country-select"]')!;
    expect(select.options[0]!.textContent).to.equal('LU (\u2066+352\u2069)');
  } finally {
    Intl.DisplayNames.prototype.of = original;
  }
});

it('normalizes a nullish country assignment to the empty string instead of throwing', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;

  el.country = 'FR';
  expect(el.country).to.equal('FR');

  el.country = null as unknown as string;
  await el.updateComplete;
  // With the explicit assignment cleared back to nullish, `country` falls
  // through to `default-country` again.
  expect(el.country).to.equal('LU');
});

it('normalizes a nullish value assignment to the empty string instead of throwing', async () => {
  const el = (await fixture(html`<lr-phone-input label="Phone number"></lr-phone-input>`)) as LyraPhoneInput;

  el.value = null as unknown as string;
  await el.updateComplete;

  expect(el.value).to.equal('');
  expect(el.phoneStatus).to.equal('empty');
});

it('coerces an adapter result claiming "valid" status without a proper E.164 value into invalid', async () => {
  const badAdapter = {
    parse: (input: string) => ({ status: 'valid', formatted: input === '123' ? 'nope' : undefined, country: 'LU' }),
  } as unknown as LyraPhoneNumberAdapter;
  const el = (await fixture(
    html`<lr-phone-input label="Phone number" .adapter=${badAdapter}></lr-phone-input>`,
  )) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;

  input.value = '123';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  expect(el.phoneStatus).to.equal('invalid');
  expect(el.value).to.equal('');
  expect(el.inputValue).to.equal('nope');

  // No `formatted` from the adapter at all -- falls back to the raw input
  // text rather than surfacing `undefined`.
  input.value = '456';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  expect(el.phoneStatus).to.equal('invalid');
  expect(el.inputValue).to.equal('456');
});

it('fails closed when an adapter throws instead of accepting a value through the fallback parser', async () => {
  const throwingAdapter: LyraPhoneNumberAdapter = {
    parse: () => {
      throw new Error('adapter exploded');
    },
  };
  const el = (await fixture(
    html`<lr-phone-input label="Phone number" .adapter=${throwingAdapter}></lr-phone-input>`,
  )) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;

  input.value = '+352621123456';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));

  expect(el.phoneStatus).to.equal('invalid');
  expect(el.value).to.equal('');
  expect(el.validity.typeMismatch).to.be.true;
});

it('fails closed on unknown discriminators and hostile parse-result getters', async () => {
  const results: unknown[] = [
    { status: 'mystery', e164: '+352621123456' },
    Object.defineProperty({}, 'status', {
      get() {
        throw new Error('hostile status getter');
      },
    }),
  ];
  const badAdapter = {
    parse: () => results.shift(),
  } as unknown as LyraPhoneNumberAdapter;
  const el = await fixture<LyraPhoneInput>(html`
    <lr-phone-input required .adapter=${badAdapter}></lr-phone-input>
  `);

  for (const inputValue of ['123', '456']) {
    el.input!.value = inputValue;
    el.input!.dispatchEvent(new InputEvent('input', { bubbles: true }));
    expect(el.phoneStatus).to.equal('invalid');
    expect(el.value).to.equal('');
    expect(el.validity.typeMismatch).to.be.true;
  }
});

for (const [country, typed, e164] of [
  ['DE', '30123456', '+4930123456'],
  ['AT', '6641234567', '+436641234567'],
  ['FR', '612345678', '+33612345678'],
] as const) {
  it(`keeps the order of the digits when a ${country} number is typed without its leading zero`, async function () {
    this.timeout(30000);
    const libphonenumber = await loadLibphonenumberAdapter(() => import('libphonenumber-js/min'));
    const el = await fixture<LyraPhoneInput>(html`
      <lr-phone-input label="Phone number" default-country=${country} .adapter=${libphonenumber}></lr-phone-input>
    `);
    const input = el.input!;
    el.focus();
    await sendKeys({ type: typed });
    expect([el.value, input.value.replace(/\D/g, ''), input.selectionStart])
      .to.deep.equal([e164, `0${typed}`, input.value.length]);
    await sendKeys({ press: 'Backspace' });
    expect(input.value.replace(/\D/g, '')).to.equal(`0${typed.slice(0, -1)}`);
    el.setRangeText(typed, 0, input.value.length, 'end');
    expect(input.selectionStart).to.equal(input.value.length);
    // Before the last three digits.
    input.value = typed;
    input.setSelectionRange(typed.length - 3, typed.length - 3);
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    expect(input.value.slice(input.selectionStart!).replace(/\D/g, '')).to.equal(typed.slice(-3));
  });
}
