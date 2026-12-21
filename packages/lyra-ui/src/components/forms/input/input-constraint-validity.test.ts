import { fixture, expect, html } from '@open-wc/testing';
import { assertInvalidAlias } from '../../../../test/contracts/invalid-alias.js';
import '../../lr-input.js';
import '../../lr-button.js';
import type { LyraInput } from './input.class.js';

describe('lr-input', () => {

  it('emits one cancelable lr-invalid for a failed check and stays silent once valid', async () => {
    const el = (await fixture(html`<lr-input required aria-label="Name"></lr-input>`)) as LyraInput;
    const aliases = assertInvalidAlias(el, { native: 'ignore' });

    el.value = 'Ada';
    expect(el.checkValidity()).to.be.true;
    expect(aliases).to.have.lengthOf(1);
  });

  it('forwards preventDefault() on lr-invalid to the native invalid event', async () => {
    const el = (await fixture(html`<lr-input required aria-label="Name"></lr-input>`)) as LyraInput;
    assertInvalidAlias(el, { alias: 'cancel', native: 'cancelled', nativeCancelable: true });
  });

  it('leaves the native invalid event alone when the alias is not cancelled', async () => {
    const el = (await fixture(html`<lr-input required aria-label="Name"></lr-input>`)) as LyraInput;
    assertInvalidAlias(el, { alias: 'ignore' });
  });

  it('bars constraint validation while disabled, fieldset-disabled or readonly', async () => {
    // A native <input required disabled> and <input required readonly> match neither :valid nor
    // :invalid, so a barred lyra control must not raise valueMissing or publish
    // :state(invalid)/:state(user-invalid) either -- otherwise the documented
    // `lr-input:state(user-invalid) { ... }` error styling paints every disabled required field.
    const el = (await fixture(
      html`<lr-input required aria-label="Name" disabled></lr-input>`,
    )) as LyraInput;
    expect(el.validity.valueMissing, 'disabled + required').to.be.false;
    expect(el.validity.valid).to.be.true;
    expect(el.matches(':state(invalid)'), 'disabled must not be :state(invalid)').to.be.false;
    el.reportValidity();
    expect(el.matches(':state(user-invalid)'), 'disabled must not be :state(user-invalid)').to.be.false;

    el.disabled = false;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'enabled again').to.be.true;
    expect(el.matches(':state(invalid)')).to.be.true;

    el.readonly = true;
    await el.updateComplete;
    expect(el.validity.valueMissing, 'readonly + required').to.be.false;
    expect(el.matches(':state(invalid)'), 'readonly must not be :state(invalid)').to.be.false;

    el.readonly = false;
    await el.updateComplete;
    const form = (await fixture(html`
      <form>
        <fieldset disabled>
          <lr-input required aria-label="Nested" name="nested"></lr-input>
        </fieldset>
      </form>
    `)) as HTMLFormElement;
    const nested = form.querySelector('lr-input') as LyraInput;
    await nested.updateComplete;
    expect(nested.disabled, 'a fieldset never mutates the control own disabled').to.be.false;
    expect(nested.validity.valueMissing, 'fieldset-disabled + required').to.be.false;
    expect(nested.matches(':state(invalid)')).to.be.false;
  });

  describe('validity', () => {
    it('type="email" rejects a malformed address via native constraint validation', async () => {
      const el = (await fixture(html`<lr-input type="email"></lr-input>`)) as LyraInput;
      el.value = 'not-an-email';
      expect(el.checkValidity()).to.be.false;
      el.value = 'ada@example.com';
      expect(el.checkValidity()).to.be.true;
    });

    it('type="number" enforces min/max/step', async () => {
      const el = (await fixture(
        html`<lr-input type="number" min="1" max="10" step="1"></lr-input>`,
      )) as LyraInput;
      el.value = '99';
      expect(el.checkValidity()).to.be.false;
      el.value = '5';
      expect(el.checkValidity()).to.be.true;
    });

    it('required + empty is invalid, matching every other FormAssociated control', async () => {
      const el = (await fixture(html`<lr-input required></lr-input>`)) as LyraInput;
      expect(el.checkValidity()).to.be.false;
      el.value = 'anything';
      expect(el.checkValidity()).to.be.true;
    });

    it('type="number" rejects a non-numeric value silently sanitized away by the native input', async () => {
      const el = (await fixture(html`<lr-input type="number"></lr-input>`)) as LyraInput;
      el.value = 'not-a-number';
      expect(el.checkValidity()).to.be.false;
    });

    it('recomputes validity when max narrows below the current value without a value write', async () => {
      const el = (await fixture(
        html`<lr-input type="number" max="10" value="5"></lr-input>`,
      )) as LyraInput;
      expect(el.checkValidity()).to.be.true;
      el.max = 3;
      await el.updateComplete;
      expect(el.checkValidity()).to.be.false;
    });

    it('does not reassign native.value (and reset the caret) when it already agrees with the reactive value', async () => {
      // Regression test for an unconditional `native.value = this.value` write on every keystroke:
      // even when the two already agree, reassigning `.value` moves the caret to the end in every
      // browser, so a user editing in the middle of a number got bounced to the end on every keypress.
      const el = (await fixture(html`<lr-input value="12345"></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      native.setSelectionRange(2, 2);
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(native.selectionStart).to.equal(2);
    });

    it('forwards minlength/maxlength/pattern onto the native input', async () => {
      const el = (await fixture(
        html`<lr-input minlength="2" maxlength="8" pattern="[a-z]+"></lr-input>`,
      )) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(el.minlength).to.equal(2);
      expect(el.maxlength).to.equal(8);
      expect(el.pattern).to.equal('[a-z]+');
      expect(native.minLength).to.equal(2);
      expect(native.maxLength).to.equal(8);
      expect(native.pattern).to.equal('[a-z]+');
    });

    it('bridges tooLong to the host validity', async () => {
      const el = (await fixture(html`<lr-input maxlength="3"></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      native.focus();
      native.value = 'abcdef';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;

      expect(el.validity.tooLong).to.equal(true);
      expect(el.checkValidity()).to.equal(false);
    });

    it('bridges tooShort to the host validity', async () => {
      const el = (await fixture(html`<lr-input minlength="5"></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      native.focus();
      native.value = 'ab';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;

      expect(el.validity.tooShort).to.equal(true);
      expect(el.checkValidity()).to.equal(false);
      // Native `minlength` never fires on an empty value -- an empty optional field stays valid.
      native.value = '';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(el.validity.tooShort).to.equal(false);
      expect(el.checkValidity()).to.equal(true);
    });

    it('bridges patternMismatch to the host validity', async () => {
      const el = (await fixture(html`<lr-input pattern="[a-z]+"></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      native.focus();
      native.value = 'ABC123';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;

      expect(el.validity.patternMismatch).to.equal(true);
      expect(el.checkValidity()).to.equal(false);
      native.value = 'abc';
      native.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(el.validity.patternMismatch).to.equal(false);
      expect(el.checkValidity()).to.equal(true);
    });

    it('reports a programmatically assigned over-length value as invalid, despite the native dirty-value flag', async () => {
      const el = (await fixture(html`<lr-input maxlength="3"></lr-input>`)) as LyraInput;
      el.value = 'abcdef';
      expect(el.validity.tooLong).to.equal(true);
      expect(el.checkValidity()).to.equal(false);
      el.value = 'ab';
      expect(el.validity.tooLong).to.equal(false);
      expect(el.checkValidity()).to.equal(true);
    });

    it('recomputes validity when maxlength narrows below the current value without a value write', async () => {
      const el = (await fixture(html`<lr-input value="abcdef"></lr-input>`)) as LyraInput;
      expect(el.checkValidity()).to.equal(true);
      el.maxlength = 3;
      await el.updateComplete;
      expect(el.validity.tooLong).to.equal(true);
      expect(el.checkValidity()).to.equal(false);
    });

    it('leaves maxlength inert on type="number", exactly as the platform does', async () => {
      // The platform ignores minlength/maxlength on number/time, so the script-value supplement
      // must ignore them there too rather than being stricter than the control it wraps --
      // otherwise `lr-number-input` would reject values a native <input type="number"> accepts.
      const numeric = (await fixture(
        html`<lr-input type="number" maxlength="3"></lr-input>`,
      )) as LyraInput;
      numeric.value = '123456';
      expect(numeric.validity.tooLong).to.equal(false);
      expect(numeric.checkValidity()).to.equal(true);

      // The same limit and the same value length on a text input is the contrasting case that
      // proves the assertion above is about the type, not about the constraint being unwired.
      const text = (await fixture(html`<lr-input type="text" maxlength="3"></lr-input>`)) as LyraInput;
      text.value = '123456';
      expect(text.validity.tooLong).to.equal(true);
      expect(text.checkValidity()).to.equal(false);
    });

    it('unset regression: renders and validates exactly as before when minlength/maxlength/pattern are unset', async () => {
      const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(el.minlength).to.equal(undefined);
      expect(el.maxlength).to.equal(undefined);
      expect(el.pattern).to.equal(undefined);
      expect(native.hasAttribute('minlength')).to.equal(false);
      expect(native.hasAttribute('maxlength')).to.equal(false);
      expect(native.hasAttribute('pattern')).to.equal(false);
      // -1 / '' are the native "no constraint" sentinels for the absent attributes.
      expect(native.minLength).to.equal(-1);
      expect(native.maxLength).to.equal(-1);
      expect(native.pattern).to.equal('');

      el.value = 'a value far longer than any plausible default limit would ever allow';
      expect(el.checkValidity()).to.equal(true);
      expect(el.validity.tooLong).to.equal(false);
      expect(el.validity.tooShort).to.equal(false);
      expect(el.validity.patternMismatch).to.equal(false);
      expect(el.validationMessage).to.equal('');
    });

    it('accepts step="any" instead of coercing to NaN and blocking decimals', async () => {
      const el = (await fixture(
        html`<lr-input type="number" step="any" value="1.5"></lr-input>`,
      )) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(native.getAttribute('step')).to.equal('any');
      expect(el.checkValidity()).to.be.true;
    });
  });

  describe('touched state', () => {
    it('reportValidity() on an untouched required input marks it invalid', async () => {
      const el = (await fixture(html`<lr-input required></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(native.getAttribute('aria-invalid')).to.equal('false');
      el.reportValidity();
      await el.updateComplete;
      expect(native.getAttribute('aria-invalid')).to.equal('true');
    });

    it('clears touched (and aria-invalid) on form reset', async () => {
      const form = (await fixture(html`
        <form><lr-input name="x" required></lr-input></form>
      `)) as HTMLFormElement;
      const el = form.querySelector('lr-input') as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      native.dispatchEvent(new Event('blur', { bubbles: true }));
      await el.updateComplete;
      expect(native.getAttribute('aria-invalid')).to.equal('true');
      form.reset();
      await el.updateComplete;
      expect(native.getAttribute('aria-invalid')).to.equal('false');
    });

    it('does not mark touched from a blur caused by the control itself becoming disabled', async () => {
      // Regression test: the browser force-blurs a focused
      // descendant when a form-associated custom element's own `disabled` state becomes true --
      // confirmed via a captured marker showing the native `blur` event firing synchronously
      // inside the `disabled` property setter, before Lit's own async re-render has even reached
      // the internal native <input>'s own `disabled` attribute. That is not a user interaction:
      // onBlur() unconditionally marking `touched = true` for it was, depending on exactly when in
      // the update cycle the blur landed, capable of reentering an in-flight update and tripping
      // Lit's dev-mode "scheduled an update after an update completed" warning for a state flip
      // nothing observable needed in that instant (a disabled control is barred from validation
      // regardless). Proven observably here: re-enabling afterwards must still see the field as
      // untouched, not retroactively user-invalid from a blur the user never actually caused.
      const el = (await fixture(html`<lr-input required></lr-input>`)) as LyraInput;
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      const isTouched = () => (el as unknown as { touched: boolean }).touched;
      native.focus();
      await new Promise((resolve) => setTimeout(resolve, 0));

      el.disabled = true;
      expect(isTouched(), 'a disable-forced blur must not mark touched').to.be.false;
      await el.updateComplete;
      el.disabled = false;
      await el.updateComplete;
      expect(isTouched(), 'still not touched after re-enabling').to.be.false;

      // A genuine user-driven blur (not caused by disablement) still marks touched, unchanged.
      native.dispatchEvent(new Event('blur', { bubbles: true }));
      expect(isTouched(), 'a real blur still marks touched').to.be.true;
    });
  });

  describe('sr-only required description and the error part', () => {
    it('keeps the required description visually hidden when a prefilled input is valid', async () => {
      const el = await fixture<LyraInput>(html`
        <lr-input label="Name" required value="Ada"></lr-input>
      `);
      const required = el.shadowRoot!.querySelector<HTMLElement>('[data-required-description]')!;
      const input = el.shadowRoot!.querySelector('input')!;
      const requiredStyles = getComputedStyle(required);

      expect(el.validity.valueMissing).to.be.false;
      expect(input.getAttribute('aria-invalid')).to.equal('false');
      expect(required.hidden).to.be.false;
      expect(required.textContent).to.equal('This field is required.');
      expect(requiredStyles.position).to.equal('absolute');
      expect(requiredStyles.clipPath).to.not.equal('none');
      expect(required.getBoundingClientRect().width).to.be.at.most(1);
      expect(input.getAttribute('aria-describedby')).to.include(required.id);
      await expect(el).to.be.accessible();
    });

    it('clips the required-field description to the shared sr-only geometry on a pristine input, keeps the error part hidden, and reveals a real validation error only after a failed submission attempt', async () => {
      // Regression test for the sr-only class rendering as ordinary visible text: composing the
      // shared `srOnly` export into this component's own `static override styles` is what
      // actually clips the required-field description -- the class name alone does nothing (see
      // check-visually-hidden.mjs).
      const form = (await fixture(html`
        <form><lr-input name="name" label="Name" required></lr-input></form>
      `)) as HTMLFormElement;
      const el = form.querySelector('lr-input') as LyraInput;
      const required = el.shadowRoot!.querySelector('#input-required') as HTMLElement;
      const errorPart = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;

      // Pristine: the required-field description exists for assistive tech but is not visible
      // (rendered result, not `hidden` -- it is deliberately never `?hidden` while required), and
      // no error is shown yet.
      expect(required.hidden, 'the description is present, not display:none-hidden').to.be.false;
      expect(required.textContent).to.equal('This field is required.');
      const requiredStyles = getComputedStyle(required);
      expect(requiredStyles.position).to.equal('absolute');
      expect(requiredStyles.clipPath).to.not.equal('none');
      expect(required.getBoundingClientRect().width).to.be.at.most(1);
      expect(errorPart.hidden, 'no error is authored yet').to.be.true;

      // A failed submission attempt: the empty required field blocks native constraint
      // validation, so `submit` never fires and `invalid` does -- exactly the signal a real
      // consumer wires to its own error message.
      let submits = 0;
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        submits += 1;
      });
      el.addEventListener('invalid', () => {
        el.errorText = 'Name is required.';
      });
      form.requestSubmit();
      await el.updateComplete;

      expect(submits, 'the empty required field blocks submission').to.equal(0);
      expect(errorPart.hidden, 'the wired-up error is now shown').to.be.false;
      expect(errorPart.textContent).to.contain('Name is required.');
    });
  });});
