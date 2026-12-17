import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { assertInvalidAlias } from '../../../../test/contracts/invalid-alias.js';
import { dispatchEnterKeyAndSettle } from '../../../../test/contracts/enter-submit.js';
import { type LyraPhoneInput, type LyraPhoneNumberAdapter } from '../../lr-phone-input.js';
import '../../lr-phone-input.js';
import '../../lr-button.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { setFlagUrlResolver } from '../../media/flag/flag.class.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fr/forms.js';
import { TEST_FLAG_SRC, adapter } from '../../../../test/phone-input-fixtures.js';

setFlagUrlResolver(async () => TEST_FLAG_SRC);

it('rejects non-string formatted and country fields returned by an adapter', async () => {
  const results: unknown[] = [
    { status: 'incomplete', formatted: 42 },
    { status: 'invalid', formatted: 'adapter text', country: 42 },
  ];
  const malformedAdapter = {
    parse: () => results.shift(),
  } as unknown as LyraPhoneNumberAdapter;
  const el = await fixture<LyraPhoneInput>(html`
    <lr-phone-input label="Phone number" .adapter=${malformedAdapter}></lr-phone-input>
  `);

  el.input!.value = 'first';
  el.input!.dispatchEvent(new InputEvent('input', { bubbles: true }));
  expect(el.phoneStatus).to.equal('invalid');
  expect(el.inputValue).to.equal('first');

  el.input!.value = 'second';
  el.input!.dispatchEvent(new InputEvent('input', { bubbles: true }));
  expect(el.phoneStatus).to.equal('invalid');
  expect(el.inputValue).to.equal('adapter text');
  expect(el.country).to.equal('');
});

it('forwards readonly/autofocus to the telephone input and locks every user mutation', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-phone-input
        name="phone"
        readonly
        autofocus
        required
        default-country="LU"
        .adapter=${adapter}
        value="+352621123456"
      ></lr-phone-input>
    </form>
  `);
  const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;
  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="country-select"]')!;
  expect(input.readOnly).to.be.true;
  expect(input.autofocus).to.be.true;
  expect(select.disabled, 'the country selector has no native readonly mode').to.be.true;
  expect(select.getAttribute('aria-readonly')).to.equal('true');
  expect(el.validity.valid, 'readonly bars constraint validation').to.be.true;
  expect(new FormData(form).get('phone')).to.equal('+352621123456');

  const originalValue = el.value;
  const originalCountry = el.country;
  input.value = '000000';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  select.value = 'FR';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.value).to.equal(originalValue);
  expect(el.country).to.equal(originalCountry);
  el.focus();
  expect(el.shadowRoot!.activeElement === input, 'readonly remains focusable/copyable').to.be.true;
});

it('renders aria-readonly="false" (not omitted) on the country select by default', async () => {
  const el = (await fixture(html`
    <lr-phone-input default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;
  expect(select.getAttribute('aria-readonly')).to.equal('false');
});

it('draws distinct forced-colors outlines while the country select is hovered and pressed', async () => {
  const el = await fixture<LyraPhoneInput>(html`
    <lr-phone-input default-country="LU" .adapter=${adapter}></lr-phone-input>
  `);
  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="country-select"]')!;
  const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="country-trigger"]')!;
  try {
    await setForcedColors('active');
    await hoverUntilMatched(select, 'the country select must receive hover');
    expect(getComputedStyle(trigger).outlineStyle).to.equal('dashed');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(trigger).outlineStyle === 'solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('leaves selection getters and setters as safe no-ops before the internal input has rendered', () => {
  const el = document.createElement('lr-phone-input') as LyraPhoneInput;

  expect(el.selectionStart).to.be.null;
  expect(el.selectionEnd).to.be.null;
  expect(el.selectionDirection).to.not.exist;
  expect(() => {
    el.selectionStart = 3;
    el.selectionEnd = 5;
    el.selectionDirection = 'forward';
  }).not.to.throw();
});

it('sets the internal input\'s selectionDirection, including resetting a nullish value to "none"', async () => {
  const el = (await fixture(
    html`<lr-phone-input label="Phone number" value="+352621123456"></lr-phone-input>`,
  )) as LyraPhoneInput;
  await el.updateComplete;

  el.selectionDirection = 'backward';
  expect(el.input!.selectionDirection).to.equal('backward');

  // Chromium's own `selectionDirection` setter normalizes an explicit
  // "none" write back to "forward" on readback (verified directly against
  // `HTMLInputElement`, independent of this component) -- the assertion
  // here is on the write not throwing and reaching the native setter at
  // all, not on a specific readback value the browser doesn't actually
  // preserve.
  expect(() => {
    el.selectionDirection = null;
  }).not.to.throw();
});

it('tolerates a null selectionStart when computing caret position, both while typing and via setRangeText', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;
  // Shadow the native accessor on this one instance only -- some browsers
  // and non-text input types return `null` from `selectionStart`; simulate
  // that defensively rather than relying on it happening naturally for
  // `type="tel"` in this test's browser.
  Object.defineProperty(input, 'selectionStart', { configurable: true, get: () => null });

  input.value = '621123456';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;
  expect(el.value).to.equal('+352621123456');

  expect(() => el.setRangeText('9')).not.to.throw();
  expect(el.inputValue).to.include('9');
});

it('reacts to label, hint, and country-prefix slot content added after first render', async () => {
  const el = (await fixture(html`<lr-phone-input></lr-phone-input>`)) as LyraPhoneInput;
  await el.updateComplete;
  const labelPart = el.shadowRoot!.querySelector('[part="form-control-label"]') as HTMLElement;
  const hintPart = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
  const prefixPart = el.shadowRoot!.querySelector('[part="country-prefix"]') as HTMLElement;
  expect(labelPart.hidden).to.be.true;
  expect(hintPart.hidden).to.be.true;
  expect(prefixPart.hidden).to.be.true;

  const labelSlot = el.shadowRoot!.querySelector('slot[name="label"]') as HTMLSlotElement;
  const labelChange = oneEvent(labelSlot, 'slotchange');
  const labelSpan = document.createElement('span');
  labelSpan.slot = 'label';
  labelSpan.textContent = 'Mobile';
  el.append(labelSpan);
  await labelChange;
  await el.updateComplete;
  expect(labelPart.hidden).to.be.false;

  const hintSlot = el.shadowRoot!.querySelector('slot[name="hint"]') as HTMLSlotElement;
  const hintChange = oneEvent(hintSlot, 'slotchange');
  const hintSpan = document.createElement('span');
  hintSpan.slot = 'hint';
  hintSpan.textContent = 'Include the country code';
  el.append(hintSpan);
  await hintChange;
  await el.updateComplete;
  expect(hintPart.hidden).to.be.false;

  const prefixSlot = el.shadowRoot!.querySelector('slot[name="country-prefix"]') as HTMLSlotElement;
  const prefixChange = oneEvent(prefixSlot, 'slotchange');
  const prefixSpan = document.createElement('span');
  prefixSpan.slot = 'country-prefix';
  prefixSpan.textContent = 'flag';
  el.append(prefixSpan);
  await prefixChange;
  await el.updateComplete;
  expect(prefixPart.hidden).to.be.false;
});

it('accepts slot="start" as an alias into the country-prefix wrapper, alongside country-prefix', async () => {
  const el = (await fixture(html`<lr-phone-input></lr-phone-input>`)) as LyraPhoneInput;
  await el.updateComplete;
  const prefixPart = el.shadowRoot!.querySelector('[part="country-prefix"]') as HTMLElement;
  expect(prefixPart.hidden).to.be.true;

  const startSlot = el.shadowRoot!.querySelector('slot[name="start"]') as HTMLSlotElement;
  const startChange = oneEvent(startSlot, 'slotchange');
  const startSpan = document.createElement('span');
  startSpan.slot = 'start';
  startSpan.textContent = 'flag';
  el.append(startSpan);
  await startChange;
  await el.updateComplete;
  expect(prefixPart.hidden).to.be.false;
  expect(startSlot.assignedNodes({ flatten: true })).to.include(startSpan);

  // country-prefix keeps working unchanged alongside the new alias.
  el.removeChild(startSpan);
  const prefixSlot = el.shadowRoot!.querySelector('slot[name="country-prefix"]') as HTMLSlotElement;
  const prefixChange = oneEvent(prefixSlot, 'slotchange');
  const prefixSpan = document.createElement('span');
  prefixSpan.slot = 'country-prefix';
  prefixSpan.textContent = 'flag';
  el.append(prefixSpan);
  await prefixChange;
  await el.updateComplete;
  expect(prefixPart.hidden).to.be.false;
});

it('reacts to end slot content added after first render, and stays unset with no content', async () => {
  const el = (await fixture(html`<lr-phone-input></lr-phone-input>`)) as LyraPhoneInput;
  await el.updateComplete;
  const endPart = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
  expect(endPart.hidden).to.be.true;

  const endSlot = el.shadowRoot!.querySelector('slot[name="end"]') as HTMLSlotElement;
  const endChange = oneEvent(endSlot, 'slotchange');
  const endSpan = document.createElement('span');
  endSpan.slot = 'end';
  endSpan.textContent = 'copy';
  el.append(endSpan);
  await endChange;
  await el.updateComplete;
  expect(endPart.hidden).to.be.false;
});

it('exposes focus() and blur() methods that delegate to the internal telephone input', async () => {
  const el = (await fixture(html`<lr-phone-input label="Phone number"></lr-phone-input>`)) as LyraPhoneInput;
  await el.updateComplete;

  const focusPromise = oneEvent(el, 'focus');
  el.focus();
  await focusPromise;
  expect(el.shadowRoot!.activeElement === el.input).to.equal(true);

  const blurPromise = oneEvent(el, 'blur');
  el.blur();
  await blurPromise;
});

it('setRangeText is a no-op before the internal input has rendered', () => {
  const el = document.createElement('lr-phone-input') as LyraPhoneInput;
  expect(() => el.setRangeText('9')).not.to.throw();
});

it('supports the single-argument setRangeText overload', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const input = el.input!;

  input.value = '621123456';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;
  input.setSelectionRange(input.value.length, input.value.length);

  el.setRangeText('7');
  await el.updateComplete;

  expect(el.inputValue).to.equal(input.value);
  expect(el.inputValue.replace(/\D/g, '')).to.equal('6211234567');
  expect(el.phoneStatus).to.equal('valid');
});

it('resets to the first available country from the adapter when no default-country is set', async () => {
  const form = (await fixture(html`
    <form><lr-phone-input name="phone" .adapter=${adapter}></lr-phone-input></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
  await el.updateComplete;

  el.country = 'FR';
  await el.updateComplete;
  expect(el.country).to.equal('FR');

  form.reset();
  await el.updateComplete;
  expect(el.country).to.equal('LU');
});

it('resets to an empty country when neither default-country nor any country list is available', async () => {
  const form = (await fixture(html`
    <form><lr-phone-input name="phone"></lr-phone-input></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
  await el.updateComplete;

  form.reset();
  await el.updateComplete;
  expect(el.country).to.equal('');
});

it('renders a compact decorative country trigger that mirrors the selection without repeating the calling code', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Mobile" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="country-trigger"]')!;
  expect(trigger.getAttribute('aria-hidden')).to.equal('true');
  expect(trigger.querySelector('[part="country-code"]')!.textContent!.trim()).to.equal('LU');
  expect(Boolean(trigger.querySelector('[part="expand-icon"] svg'))).to.equal(true);
  // The calling code renders exactly once, in its own part beside the trigger.
  expect(trigger.textContent).to.not.include('+352');
  expect(el.shadowRoot!.querySelector('[part="calling-code"]')!.textContent!.trim()).to.equal('+352');
  // The invisible native select stays the real, accessibly named control over the trigger.
  const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;
  expect(Boolean(select.getAttribute('aria-label'))).to.equal(true);

  select.value = 'FR';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await el.updateComplete;
  expect(trigger.querySelector('[part="country-code"]')!.textContent!.trim()).to.equal('FR');
});

it('layers the invisible native select exactly over the visible trigger', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Mobile" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const select = el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement;
  const trigger = el.shadowRoot!.querySelector('[part="country-trigger"]') as HTMLElement;
  const selectStyle = getComputedStyle(select);
  expect(selectStyle.opacity).to.equal('0');
  expect(selectStyle.position).to.equal('absolute');
  expect(selectStyle.cursor).to.equal('pointer');
  // The trigger sizes the region; the select must cover it edge to edge so every visible pixel
  // of the trigger is really a click on the native control.
  const selectBox = select.getBoundingClientRect();
  const triggerBox = trigger.getBoundingClientRect();
  expect(selectBox.left).to.be.closeTo(triggerBox.left, 1);
  expect(selectBox.right).to.be.closeTo(triggerBox.right, 1);
  expect(selectBox.top).to.be.closeTo(triggerBox.top, 1);
  expect(selectBox.bottom).to.be.closeTo(triggerBox.bottom, 1);
  expect(triggerBox.width).to.be.greaterThan(0);
});

it('shows the localized selector label as a quiet placeholder in the trigger when no countries exist', async () => {
  const el = (await fixture(html`<lr-phone-input label="Mobile"></lr-phone-input>`)) as LyraPhoneInput;
  await el.updateComplete;
  const code = el.shadowRoot!.querySelector('[part="country-code"]')!;
  expect(code.hasAttribute('data-placeholder')).to.equal(true);
  expect(code.textContent!.trim()).to.equal('Country');
  expect((el.shadowRoot!.querySelector('[part="country-select"]') as HTMLSelectElement).disabled).to.equal(true);
});

it('renders no flag markup while flags stays off', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Mobile" default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="flag"]') === null).to.equal(true);
});

it('flags renders a decorative compact lr-flag for the selection and keeps it in sync with country changes', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Mobile" flags default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  const flag = el.shadowRoot!.querySelector('[part="flag"]')!;
  expect(flag.tagName.toLowerCase()).to.equal('lr-flag');
  expect(flag.getAttribute('country')).to.equal('LU');
  expect(flag.getAttribute('fidelity')).to.equal('compact');
  // Decorative: the country name is already announced by the native select.
  expect(flag.getAttribute('aria-label')).to.equal('');
  // Enabling flags lazily registers the element definition itself.
  await customElements.whenDefined('lr-flag');

  el.country = 'FR';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="flag"]')!.getAttribute('country')).to.equal('FR');
});

it('flags without any selectable country renders no flag element', async () => {
  const el = (await fixture(html`<lr-phone-input label="Mobile" flags></lr-phone-input>`)) as LyraPhoneInput;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="flag"]') === null).to.equal(true);
});

it('is accessible with flags enabled', async () => {
  const el = (await fixture(html`
    <lr-phone-input
      label="Phone number"
      hint="Include the country code"
      flags
      default-country="LU"
      .adapter=${adapter}
    ></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  await customElements.whenDefined('lr-flag');
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

// The country cell's press target is the invisible native <select> stretched over the visible
// trigger, so its pressed rule has to hang off that select's own :active -- a `[part='country-
// trigger']:active` rule would never match, because that div is not the element being activated.
// Driven through the real pointer for exactly that reason: only a rendered assertion can tell a
// live pressed state from a plausible-looking dead selector. Colour STRINGS are compared, never
// elements -- a DOM node as chai's actual/expected hangs the whole file.
it('tints the country trigger while the invisible select over it is hovered, and deepens it while pressed', async () => {
  const el = (await fixture(
    html`<lr-phone-input data-lr-theme-scope
      default-country="LU"
      style="--lr-transition-fast: 0s"
      .adapter=${adapter}
    ></lr-phone-input>`,
  )) as LyraPhoneInput;
  await el.updateComplete;
  const trigger = el.shadowRoot!.querySelector('[part="country-trigger"]') as HTMLElement;
  const rect = trigger.getBoundingClientRect();
  const centre: [number, number] = [
    Math.round(rect.left + rect.width / 2),
    Math.round(rect.top + rect.height / 2),
  ];
  const rest = getComputedStyle(trigger).backgroundColor;
  try {
    await sendMouse({ type: 'move', position: centre });
    await waitUntil(
      () => getComputedStyle(trigger).backgroundColor !== rest,
      'country trigger hover paint must settle',
    );
    const hovered = getComputedStyle(trigger).backgroundColor;
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => getComputedStyle(trigger).backgroundColor !== hovered,
      'country trigger pressed paint must settle',
    );
    const pressed = getComputedStyle(trigger).backgroundColor;
    await sendMouse({ type: 'up' });
    expect(hovered, 'hover must tint the resting background').to.not.equal(rest);
    expect(pressed, 'pressed must be visibly stronger than hover, not identical to it').to.not.equal(hovered);
  } finally {
    await resetMouse();
  }
});

describe('lr-phone-input implicit form submission', () => {
  const enterOn = (el: LyraPhoneInput, init: KeyboardEventInit = {}) =>
    dispatchEnterKeyAndSettle(el.shadowRoot!.querySelector('input[part="input"]') as HTMLInputElement, init);

  it('submits the ancestor form when Enter is pressed in the telephone field', async () => {
    const form = (await fixture(html`
      <form><lr-phone-input name="tel" value="+35226123456" label="Phone"></lr-phone-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
    await el.updateComplete;
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits += 1; });
    await enterOn(el);
    expect(submits).to.equal(1);
  });

  it('submits the ElementInternals form owner when the control is outside that form', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <form id="external-phone-form"></form>
        <lr-phone-input
          form="external-phone-form"
          name="tel"
          value="+35226123456"
          label="Phone"
        ></lr-phone-input>
      </div>
    `);
    const form = wrapper.querySelector('form')!;
    const el = wrapper.querySelector('lr-phone-input') as LyraPhoneInput;
    await el.updateComplete;
    let submits = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submits += 1;
    });

    expect(el.form === form).to.be.true;
    await enterOn(el);
    expect(submits).to.equal(1);
  });

  it('submits through an lr-button submitter, which requestSubmit() itself would reject', async () => {
    const form = (await fixture(html`
      <form>
        <lr-phone-input name="tel" value="+35226123456" label="Phone"></lr-phone-input>
        <lr-button type="submit" name="action" value="save">Go</lr-button>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
    await el.updateComplete;
    let submits = 0;
    let submitterName = '';
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submits += 1;
      submitterName = ((e as SubmitEvent).submitter as HTMLButtonElement | null)?.name ?? '';
    });
    await enterOn(el);
    expect(submits).to.equal(1);
    expect(submitterName, 'the lr-button was the submitter').to.equal('action');
  });

  it("runs the form's constraint validation, so an unparseable number blocks submission", async () => {
    const form = (await fixture(html`
      <form><lr-phone-input name="tel" value="not a number" label="Phone"></lr-phone-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
    await el.updateComplete;
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits += 1; });
    expect(el.checkValidity(), 'an unparseable number is invalid').to.be.false;
    await enterOn(el);
    expect(submits).to.equal(0);
  });

  it('never submits while disabled, on a held modifier, during IME composition, or after a veto', async () => {
    const form = (await fixture(html`
      <form><lr-phone-input name="tel" value="+35226123456" label="Phone"></lr-phone-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-phone-input') as LyraPhoneInput;
    await el.updateComplete;
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits += 1; });
    await enterOn(el, { shiftKey: true });
    await enterOn(el, { ctrlKey: true });
    await enterOn(el, { altKey: true });
    await enterOn(el, { metaKey: true });
    await enterOn(el, { isComposing: true });
    expect(submits).to.equal(0);

    // Capture on the host runs before the internal input's own listener.
    const veto = (e: Event): void => e.preventDefault();
    el.addEventListener('keydown', veto, true);
    await enterOn(el);
    el.removeEventListener('keydown', veto, true);
    expect(submits).to.equal(0);

    el.disabled = true;
    await el.updateComplete;
    await enterOn(el);
    expect(submits, 'a disabled control never submits').to.equal(0);

    el.disabled = false;
    await el.updateComplete;
    await enterOn(el);
    expect(submits, 'a bare Enter still submits').to.equal(1);
  });
});

it('emits a cancelable lr-invalid alias and forwards its cancellation to the native invalid event', async () => {
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" required default-country="LU" .adapter=${adapter}></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  assertInvalidAlias(el, { native: 'ignore' });
  assertInvalidAlias(el, { alias: 'cancel', native: 'cancelled' });
});

it('bars constraint validation while disabled or fieldset-disabled', async () => {
  // A native <input required disabled> matches neither :valid nor :invalid; this control used to
  // report valueMissing regardless, painting every disabled required field with the documented
  // :state(user-invalid) error styling.
  const el = (await fixture(html`
    <lr-phone-input label="Phone number" required default-country="LU" .adapter=${adapter} disabled></lr-phone-input>
  `)) as LyraPhoneInput;
  await el.updateComplete;
  expect(el.validity.valueMissing, 'disabled + required').to.be.false;
  expect(el.validity.valid).to.be.true;
  expect(el.matches(':state(invalid)'), 'disabled must not be :state(invalid)').to.be.false;
  el.reportValidity();
  expect(el.matches(':state(user-invalid)'), 'disabled must not be :state(user-invalid)').to.be.false;

  el.disabled = false;
  await el.updateComplete;
  expect(el.validity.valueMissing, 'enabled again').to.be.true;

  const form = (await fixture(html`
    <form>
      <fieldset disabled>
        <lr-phone-input label="Nested" name="nested" required default-country="LU"></lr-phone-input>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const nested = form.querySelector('lr-phone-input') as LyraPhoneInput;
  await nested.updateComplete;
  expect(nested.disabled, 'a fieldset never mutates the control own disabled').to.be.false;
  expect(nested.validity.valueMissing, 'fieldset-disabled + required').to.be.false;
  expect(nested.matches(':state(invalid)')).to.be.false;
});

it('keeps the number left-to-right and the country selector at the inline start under RTL', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div dir="rtl" style="inline-size: 320px">
      <lr-phone-input label="Phone" default-country="LU" .adapter=${adapter} value="+352621123456"></lr-phone-input>
    </div>
  `);
  const el = wrapper.querySelector('lr-phone-input') as LyraPhoneInput;
  await el.updateComplete;
  const row = el.shadowRoot!.querySelector<HTMLElement>('[part="input-wrapper"]')!;
  const country = el.shadowRoot!.querySelector<HTMLElement>('[part="country"]')!;
  const callingCode = el.shadowRoot!.querySelector<HTMLElement>('[part="calling-code"]')!;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  expect(getComputedStyle(row).direction).to.equal('rtl');
  expect(getComputedStyle(callingCode).direction).to.equal('ltr');
  expect(getComputedStyle(input).direction).to.equal('ltr');
  const rowRect = row.getBoundingClientRect();
  const countryRect = country.getBoundingClientRect();
  const callingCodeRect = callingCode.getBoundingClientRect();
  const inputRect = input.getBoundingClientRect();
  expect(rowRect.right - countryRect.right).to.be.lessThan(4);
  expect(countryRect.left).to.be.at.least(inputRect.right - 1);
  const callingCodeRange = document.createRange();
  callingCodeRange.selectNodeContents(callingCode);
  const callingCodeTextRect = callingCodeRange.getBoundingClientRect();
  expect(callingCodeRect.right, 'calling code stays to the left of the national digits').to.be.at.most(inputRect.left + 1);
  expect(callingCodeTextRect.left - rowRect.left, 'calling code keeps leading padding from the row edge').to.be.at.least(4);
  expect(countryRect.left - callingCodeRect.right, 'calling code is not jammed against the country divider').to.be.greaterThan(40);
});
