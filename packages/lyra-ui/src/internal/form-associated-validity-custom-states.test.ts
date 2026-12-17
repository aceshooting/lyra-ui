import { fixture, expect, html } from '@open-wc/testing';
import { LyraElement } from './lyra-element.js';
import { isBarredFromValidation } from './form-associated.js';
import { tag } from './prefix.js';
import { LyraTextarea } from '../components/lr-textarea.js';
import '../components/lr-checkbox.js';
import '../components/lr-select.js';
import '../components/lr-rating.js';
import type { LyraCheckbox } from '../components/lr-checkbox.js';
import type { LyraSelect } from '../components/lr-select.js';
import type { LyraRating } from '../components/lr-rating.js';
import { Ctl, ReadonlyCtl, NativeCtl, DateCtl, TagsCtl, ObjectCtl, MinimalAdapterCtl, supportsCustomStates } from '../../test/form-associated-fixtures.js';

customElements.define(tag('demo-ctl'), Ctl);

customElements.define(tag('demo-readonly-ctl'), ReadonlyCtl);

customElements.define(tag('demo-native-ctl'), NativeCtl);

customElements.define(tag('demo-date-ctl'), DateCtl);

customElements.define(tag('demo-tags-ctl'), TagsCtl);

customElements.define(tag('demo-object-ctl'), ObjectCtl);

customElements.define(tag('demo-minimal-adapter-ctl'), MinimalAdapterCtl);

describe('setCustomValidity()', () => {
  it('marks the control invalid with a `customError` flag carrying the supplied message', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-demo-ctl name="x"></lr-demo-ctl></form>`);
    const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
    expect(ctl.checkValidity()).to.be.true;

    ctl.setCustomValidity('That username is already taken.');

    expect(ctl.validity.customError).to.be.true;
    expect(ctl.validity.valid).to.be.false;
    expect(ctl.validationMessage).to.equal('That username is already taken.');
    expect(ctl.checkValidity()).to.be.false;
    expect(form.checkValidity()).to.be.false;
    expect((ctl as unknown as HTMLElement).matches(':invalid')).to.be.true;
  });

  it("clears on '' by restoring the control's own computed validity, never by forcing it valid", async () => {
    const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
    // Intrinsically invalid to begin with: required and empty.
    expect(ctl.validity.valueMissing).to.be.true;

    ctl.setCustomValidity('Rejected by the server.');
    expect(ctl.validity.customError).to.be.true;
    expect(ctl.validationMessage).to.equal('Rejected by the server.');

    ctl.setCustomValidity('');
    expect(ctl.validity.customError).to.be.false;
    // The intrinsic violation must come back, message and all -- not a blanket "valid".
    expect(ctl.validity.valueMissing).to.be.true;
    expect(ctl.validity.valid).to.be.false;
    expect(ctl.validationMessage).to.equal('This field is required.');
    expect(ctl.checkValidity()).to.be.false;

    ctl.value = 'filled in';
    expect(ctl.validity.valid).to.be.true;
    expect(ctl.validationMessage).to.equal('');
  });

  it('resetValidity() clears the custom layer and recomputes intrinsic validity', async () => {
    const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
    ctl.setCustomValidity('Rejected by the server.');
    expect(ctl.validity.customError).to.be.true;

    ctl.resetValidity();

    expect(ctl.validity.customError).to.be.false;
    expect(ctl.validity.valueMissing).to.be.true;
    expect(ctl.validationMessage).to.equal('This field is required.');
  });

  it('survives every intrinsic validity recomputation until explicitly cleared', async () => {
    const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
    ctl.setCustomValidity('Rejected by the server.');

    // Each of these drives `updateValidity()` -> `[SET_ANCHORED_VALIDITY](flags, message)`, which
    // must layer the custom error back on top instead of overwriting it.
    ctl.value = 'filled in';
    expect(ctl.validity.customError).to.be.true;
    expect(ctl.validationMessage).to.equal('Rejected by the server.');

    ctl.required = false;
    expect(ctl.validity.customError).to.be.true;

    ctl.value = 'changed again';
    expect(ctl.validity.customError).to.be.true;
    expect(ctl.checkValidity()).to.be.false;

    ctl.setCustomValidity('');
    expect(ctl.validity.valid).to.be.true;
    expect(ctl.validationMessage).to.equal('');
  });

  it('stacks on top of an intrinsic violation, with the custom message winning', async () => {
    const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
    ctl.setCustomValidity('Rejected by the server.');
    expect(ctl.validity.valueMissing).to.be.true;
    expect(ctl.validity.customError).to.be.true;
    expect(ctl.validationMessage).to.equal('Rejected by the server.');
  });

  it('survives a form reset, exactly like a native control', async () => {
    const form = await fixture<HTMLFormElement>(
      html`<form><lr-demo-ctl name="x" value="start"></lr-demo-ctl></form>`,
    );
    const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
    ctl.setCustomValidity('Rejected by the server.');
    ctl.value = 'edited';
    form.reset();
    expect(ctl.value).to.equal('start');
    expect(ctl.validity.customError).to.be.true;
    expect(ctl.validationMessage).to.equal('Rejected by the server.');
  });

  it("changes nothing while never called, and an '' call is a no-op", async () => {
    const ctl = (await fixture(html`<lr-demo-ctl></lr-demo-ctl>`)) as unknown as Ctl;
    expect(ctl.validity.customError).to.be.false;
    expect(ctl.validity.valid).to.be.true;
    ctl.setCustomValidity('');
    expect(ctl.validity.customError).to.be.false;
    expect(ctl.validity.valid).to.be.true;
    expect(ctl.validationMessage).to.equal('');
    expect(ctl.checkValidity()).to.be.true;
  });

  it('reaches a real component that recomputes validity from a native input on every change (lr-textarea)', async () => {
    const el = await fixture<LyraTextarea>(html`<lr-textarea name="notes" minlength="5"></lr-textarea>`);
    el.setCustomValidity('Rejected by the server.');
    expect(el.validity.customError).to.be.true;
    expect(el.checkValidity()).to.be.false;

    // `lr-textarea`'s own `updateValidity()` override calls `[SET_ANCHORED_VALIDITY]` several
    // times per change; none of those may drop the consumer's custom error.
    el.value = 'ok';
    await el.updateComplete;
    expect(el.validity.customError).to.be.true;
    expect(el.validity.tooShort).to.be.true;
    expect(el.validationMessage).to.equal('Rejected by the server.');

    el.value = 'long enough';
    await el.updateComplete;
    expect(el.validity.customError).to.be.true;
    expect(el.checkValidity()).to.be.false;

    el.setCustomValidity('');
    expect(el.validity.valid).to.be.true;
    expect(el.checkValidity()).to.be.true;
    expect(el.validationMessage).to.equal('');
  });
});

// A control barred from constraint validation matches NEITHER `:valid` NOR `:invalid` natively
// (verified against a real `<input required disabled>` / `<input required readonly>` in Chromium),
// so the six custom states must go quiet the same way rather than painting a disabled required
// field with the documented `:state(user-invalid)` error styling.
describe('barred from constraint validation', () => {
  it('honors platform willValidate from a genuine foreign-realm ElementInternals only', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameWindow = frame.contentWindow!;
      const frameDocument = frame.contentDocument!;
      // Construct the class with the iframe's Function intrinsic so its constructor realm, not
      // only its HTMLElement base class, is genuinely foreign in every engine.
      const ForeignValidationControl = frameWindow.Function(`
        return class extends HTMLElement {
          static formAssociated = true;
          faceInternals = this.attachInternals();
        };
      `)() as CustomElementConstructor;
      frameWindow.customElements.define('x-foreign-validation-control', ForeignValidationControl);

      const fieldset = frameDocument.createElement('fieldset');
      fieldset.disabled = true;
      const control = frameDocument.createElement('x-foreign-validation-control') as HTMLElement & {
        faceInternals: ElementInternals;
      };
      fieldset.append(control);
      frameDocument.body.append(fieldset);
      expect(control.faceInternals instanceof frameWindow.ElementInternals, 'the creator-realm brand').to.be.true;
      expect(control.faceInternals instanceof ElementInternals, 'not the ambient-realm brand').to.be.false;
      expect(control.faceInternals.willValidate, 'barred by the disabled fieldset').to.be.false;
      expect(isBarredFromValidation({}, control.faceInternals)).to.be.true;

      const lookalike = { willValidate: false } as ElementInternals;
      expect(isBarredFromValidation({}, lookalike), 'a fallback/lookalike cannot suppress validation').to.be.false;

      const runtime = globalThis as unknown as { ElementInternals?: typeof ElementInternals };
      const NativeElementInternals = runtime.ElementInternals;
      try {
        runtime.ElementInternals = undefined;
        expect(
          isBarredFromValidation({}, control.faceInternals),
          'without a brand-checking intrinsic, local constraint validation remains enabled',
        ).to.be.false;
      } finally {
        runtime.ElementInternals = NativeElementInternals;
      }
    } finally {
      frame.remove();
    }
  });

  it('drops the intrinsic violation and both validity states while the control is disabled', async function () {
    if (!supportsCustomStates) this.skip();
    const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
    const host = ctl as unknown as HTMLElement;
    host.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(ctl.internals.states.has('user-invalid'), 'user-invalid before disabling').to.be.true;

    ctl.disabled = true;
    expect(ctl.validity.valueMissing, 'valueMissing while disabled').to.be.false;
    expect(ctl.validity.valid, 'validity.valid while disabled').to.be.true;
    expect(ctl.internals.states.has('invalid'), 'invalid while disabled').to.be.false;
    expect(ctl.internals.states.has('user-invalid'), 'user-invalid while disabled').to.be.false;
    expect(ctl.internals.states.has('valid'), 'valid while disabled').to.be.false;
    expect(ctl.internals.states.has('user-valid'), 'user-valid while disabled').to.be.false;
    // `required`/`optional` describe the attribute, not the validation outcome, and stay published.
    expect(ctl.internals.states.has('required'), 'required while disabled').to.be.true;

    ctl.disabled = false;
    expect(ctl.validity.valueMissing, 'valueMissing once re-enabled').to.be.true;
    expect(ctl.internals.states.has('invalid'), 'invalid once re-enabled').to.be.true;
    expect(ctl.internals.states.has('user-invalid'), 'user-invalid once re-enabled').to.be.true;
  });

  it('re-runs validity when an ancestor <fieldset disabled> toggles', async function () {
    if (!supportsCustomStates) this.skip();
    const form = await fixture<HTMLFormElement>(html`
      <form><fieldset><lr-demo-ctl name="x" required></lr-demo-ctl></fieldset></form>
    `);
    const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
    const fieldset = form.querySelector('fieldset')!;
    expect(ctl.internals.states.has('invalid'), 'invalid to begin with').to.be.true;

    fieldset.disabled = true;
    expect(ctl.effectiveDisabled, 'effectiveDisabled').to.be.true;
    expect(ctl.validity.valueMissing, 'valueMissing under a disabled fieldset').to.be.false;
    expect(ctl.internals.states.has('invalid'), 'invalid under a disabled fieldset').to.be.false;

    fieldset.disabled = false;
    expect(ctl.validity.valueMissing, 'valueMissing once the fieldset re-enables').to.be.true;
    expect(ctl.internals.states.has('invalid'), 'invalid once the fieldset re-enables').to.be.true;
  });

  it('bars a `readonly` control through the shared predicate, without each wrapper copy-pasting it', async function () {
    if (!supportsCustomStates) this.skip();
    const ctl = (await fixture(
      html`<lr-demo-readonly-ctl required readonly></lr-demo-readonly-ctl>`,
    )) as unknown as ReadonlyCtl;
    expect(isBarredFromValidation(ctl), 'isBarredFromValidation()').to.be.true;
    expect(ctl.validity.valueMissing, 'valueMissing while readonly').to.be.false;
    expect(ctl.checkValidity(), 'checkValidity() while readonly').to.be.true;
    expect(ctl.internals.states.has('invalid'), 'invalid while readonly').to.be.false;

    ctl.readonly = false;
    // The platform reads the reflected `readonly` *attribute* when it answers `willValidate`, and
    // Lit reflects on its own update cycle -- so the control is writable again one render later.
    await (ctl as unknown as LyraElement).updateComplete;
    expect(ctl.validity.valueMissing, 'valueMissing once writable').to.be.true;
    expect(ctl.internals.states.has('invalid'), 'invalid once writable').to.be.true;
  });

  it('reaches <lr-rating readonly>, whose validity never barred on readonly at all', async function () {
    if (!supportsCustomStates) this.skip();
    const rating = await fixture<LyraRating>(
      html`<lr-rating required readonly aria-label="Score"></lr-rating>`,
    );
    expect(rating.validity.valueMissing, 'valueMissing while readonly').to.be.false;
    expect(rating.checkValidity(), 'checkValidity() while readonly').to.be.true;
    expect(rating.matches(':state(invalid)'), ':state(invalid) while readonly').to.be.false;

    rating.readonly = false;
    await rating.updateComplete;
    expect(rating.validity.valueMissing, 'valueMissing once writable').to.be.true;
    expect(rating.matches(':state(invalid)'), ':state(invalid) once writable').to.be.true;
  });

  it('reaches the direct-ElementInternals controls (lr-checkbox, lr-select, lr-rating)', async function () {
    if (!supportsCustomStates) this.skip();
    const checkbox = await fixture<LyraCheckbox>(html`<lr-checkbox required>Accept</lr-checkbox>`);
    const select = await fixture<LyraSelect>(html`<lr-select required label="Fruit"></lr-select>`);
    const rating = await fixture<LyraRating>(html`<lr-rating required aria-label="Score"></lr-rating>`);
    for (const control of [checkbox, select, rating]) {
      expect(control.matches(':state(invalid)'), `${control.localName} invalid to begin with`).to.be.true;
      control.disabled = true;
      await control.updateComplete;
      expect(control.validity.valueMissing, `${control.localName} valueMissing while disabled`).to.be.false;
      expect(control.matches(':state(invalid)'), `${control.localName} invalid while disabled`).to.be.false;
      expect(control.matches(':state(valid)'), `${control.localName} valid while disabled`).to.be.false;
      control.disabled = false;
      await control.updateComplete;
      expect(control.matches(':state(invalid)'), `${control.localName} invalid once re-enabled`).to.be.true;
    }
  });
});

describe('checkValidity()/reportValidity()', () => {
  it('answers from constraints assigned in the same synchronous block, not the previous Lit cycle', async () => {
    const ctl = (await fixture(html`<lr-demo-native-ctl></lr-demo-native-ctl>`)) as unknown as NativeCtl;
    ctl.value = 'abc';
    ctl.pattern = '[0-9]+';

    expect(ctl.checkValidity(), 'checkValidity() after a same-tick constraint change').to.be.false;
    expect(ctl.validity.patternMismatch, 'patternMismatch').to.be.true;

    ctl.value = '123';
    expect(ctl.checkValidity(), 'checkValidity() once the value matches').to.be.true;
  });

  it('recomputes for reportValidity() too', async () => {
    const ctl = (await fixture(html`<lr-demo-native-ctl></lr-demo-native-ctl>`)) as unknown as NativeCtl;
    ctl.value = 'abc';
    ctl.pattern = '[0-9]+';
    expect(ctl.reportValidity(), 'reportValidity() after a same-tick constraint change').to.be.false;
  });
});

// `:state()` SELECTOR landed separately from the API. Both are guarded because the helper no-ops
// where either is missing -- an unguarded assertion fails on WebKit rather than skipping.
const supportsStateSelector = (() => {
  try {
    document.createElement('div').matches(':state(x)');
    return true;
  } catch {
    return false;
  }
})();

describe('validity custom states', () => {
  it('exposes required/optional and valid/invalid, kept in sync with validity', async function () {
    if (!supportsCustomStates) this.skip();
    const ctl = (await fixture(html`<lr-demo-ctl></lr-demo-ctl>`)) as unknown as Ctl;
    expect(ctl.internals.states.has('optional')).to.be.true;
    expect(ctl.internals.states.has('required')).to.be.false;
    expect(ctl.internals.states.has('valid')).to.be.true;
    expect(ctl.internals.states.has('invalid')).to.be.false;

    ctl.required = true;
    expect(ctl.internals.states.has('required')).to.be.true;
    expect(ctl.internals.states.has('optional')).to.be.false;
    expect(ctl.internals.states.has('invalid')).to.be.true;
    expect(ctl.internals.states.has('valid')).to.be.false;

    ctl.value = 'filled in';
    expect(ctl.internals.states.has('valid')).to.be.true;
    expect(ctl.internals.states.has('invalid')).to.be.false;
  });

  it('withholds user-valid/user-invalid until the user has actually interacted', async function () {
    if (!supportsCustomStates) this.skip();
    const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
    const host = ctl as unknown as HTMLElement;
    expect(ctl.internals.states.has('invalid')).to.be.true;
    expect(ctl.internals.states.has('user-invalid')).to.be.false;
    expect(ctl.internals.states.has('user-valid')).to.be.false;

    host.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(ctl.internals.states.has('user-invalid')).to.be.true;
    expect(ctl.internals.states.has('user-valid')).to.be.false;

    ctl.value = 'filled in';
    expect(ctl.internals.states.has('user-valid')).to.be.true;
    expect(ctl.internals.states.has('user-invalid')).to.be.false;
  });

  it('does not count a focusout while the host is already :disabled as interaction', async function () {
    if (!supportsCustomStates) this.skip();
    const form = await fixture<HTMLFormElement>(
      html`<form><fieldset disabled><lr-demo-ctl required></lr-demo-ctl></fieldset></form>`,
    );
    const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
    (ctl as unknown as HTMLElement).dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
    expect(ctl.internals.states.has('user-invalid')).to.be.false;
  });

  it('counts an explicit reportValidity() call as interaction', async function () {
    if (!supportsCustomStates) this.skip();
    const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
    expect(ctl.internals.states.has('user-invalid')).to.be.false;
    ctl.reportValidity();
    expect(ctl.internals.states.has('user-invalid')).to.be.true;
  });

  it('never counts a silent checkValidity() call as interaction, however invalid the control already is', async function () {
    if (!supportsCustomStates) this.skip();
    const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
    const host = ctl as unknown as HTMLElement;
    expect(ctl.checkValidity(), 'checkValidity() itself').to.be.false;
    expect(ctl.internals.states.has('user-invalid'), 'user-invalid').to.be.false;
    expect(ctl.internals.states.has('user-valid'), 'user-valid').to.be.false;
    if (supportsStateSelector) {
      expect(host.matches(':state(user-invalid)'), ':state(user-invalid)').to.be.false;
      expect(host.matches(':state(user-valid)'), ':state(user-valid)').to.be.false;
    }
  });

  it('counts a blocked native submission attempt as interaction, even though it never calls reportValidity()', async () => {
    const form = await fixture<HTMLFormElement>(
      html`<form><lr-demo-ctl name="x" required></lr-demo-ctl><button type="submit">Go</button></form>`,
    );
    // Defensive only: a truly invalid required field never reaches the `submit` event at all --
    // the platform's interactive validation aborts submission before it is dispatched.
    form.addEventListener('submit', (event) => event.preventDefault());
    const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
    const host = ctl as unknown as HTMLElement;
    const button = form.querySelector('button') as HTMLButtonElement;

    if (supportsCustomStates) expect(ctl.internals.states.has('user-invalid')).to.be.false;
    if (supportsStateSelector) expect(host.matches(':state(user-invalid)')).to.be.false;

    button.click();

    if (supportsCustomStates) expect(ctl.internals.states.has('user-invalid')).to.be.true;
    if (supportsStateSelector) expect(host.matches(':state(user-invalid)')).to.be.true;
  });

  it('goes pristine again after a form reset', async function () {
    if (!supportsCustomStates) this.skip();
    const form = await fixture<HTMLFormElement>(
      html`<form><lr-demo-ctl name="x" required></lr-demo-ctl></form>`,
    );
    const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
    (ctl as unknown as HTMLElement).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(ctl.internals.states.has('user-invalid')).to.be.true;
    form.reset();
    expect(ctl.internals.states.has('user-invalid')).to.be.false;
    expect(ctl.internals.states.has('invalid')).to.be.true;
  });

  it('goes pristine again after a form reset, even when interaction came from a blocked submission attempt', async function () {
    if (!supportsCustomStates) this.skip();
    const form = await fixture<HTMLFormElement>(
      html`<form><lr-demo-ctl name="x" required></lr-demo-ctl><button type="submit">Go</button></form>`,
    );
    form.addEventListener('submit', (event) => event.preventDefault());
    const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
    (form.querySelector('button') as HTMLButtonElement).click();
    expect(ctl.internals.states.has('user-invalid')).to.be.true;
    form.reset();
    expect(ctl.internals.states.has('user-invalid')).to.be.false;
    expect(ctl.internals.states.has('invalid')).to.be.true;
  });

  it('treats a blur (focusout) as interaction, like native :user-invalid', async function () {
    if (!supportsCustomStates) this.skip();
    const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
    const host = ctl as unknown as HTMLElement;
    expect(ctl.internals.states.has('user-invalid')).to.be.false;
    host.dispatchEvent(new Event('focusout', { bubbles: true, composed: true }));
    expect(ctl.internals.states.has('user-invalid')).to.be.true;
  });

  it('does not treat focusout while disabled as interaction after re-enabling', async function () {
    if (!supportsCustomStates) this.skip();
    const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
    const host = ctl as unknown as HTMLElement;

    ctl.disabled = true;
    host.dispatchEvent(new Event('focusout', { bubbles: true, composed: true }));
    ctl.disabled = false;

    expect(ctl.internals.states.has('user-invalid')).to.be.false;
  });

  it('reflects a custom error in the invalid state and matches :state() in CSS', async function () {
    if (!supportsCustomStates) this.skip();
    const ctl = (await fixture(html`<lr-demo-ctl></lr-demo-ctl>`)) as unknown as Ctl;
    const host = ctl as unknown as HTMLElement;
    ctl.setCustomValidity('Rejected by the server.');
    expect(ctl.internals.states.has('invalid')).to.be.true;
    expect(ctl.internals.states.has('valid')).to.be.false;

    let supportsStateSelector = true;
    try {
      document.createElement('div').matches(':state(x)');
    } catch {
      supportsStateSelector = false;
    }
    if (supportsStateSelector) {
      expect(host.matches(':state(invalid)')).to.be.true;
      expect(host.matches(':state(optional)')).to.be.true;
    }

    ctl.setCustomValidity('');
    expect(ctl.internals.states.has('valid')).to.be.true;
  });

  it('keeps a real component in sync too (lr-textarea)', async function () {
    if (!supportsCustomStates) this.skip();
    const el = await fixture<LyraTextarea>(html`<lr-textarea required name="notes"></lr-textarea>`);
    expect(el.internals.states.has('required')).to.be.true;
    expect(el.internals.states.has('invalid')).to.be.true;
    el.value = 'filled in';
    await el.updateComplete;
    expect(el.internals.states.has('valid')).to.be.true;
    expect(el.internals.states.has('invalid')).to.be.false;
  });
});

// `createFallbackInternals()` (the hand-rolled, inert `ElementInternals` substitute defined in
// this file) only ever runs when `this.attachInternals()` is missing, returns falsy, or throws --
// never in this repo's real Chromium test environment, where `attachInternals()` is natively
// implemented. Driven through the real `<lr-textarea>` component (not the local `Ctl` demo class
// above) so this proves the fallback actually integrates with a production component's own
// render/validity plumbing, not just the mixin in isolation. `<lr-textarea>`'s own
// `updateValidity()` override answers the required-and-empty case first and with the same
// localized message as the base mixin, so the flows exercised below are the base mixin's own
// behavior reaching a real component unchanged.
//
// Stubbing is scoped to `LyraTextarea.prototype` (rather than the global `HTMLElement.prototype`,
// as several component-level "attachInternals guard" tests elsewhere in this repo do for their own
// hand-rolled fallbacks) so it cannot leak into any other custom element constructed while these
// tests run. The stub is always removed in a `finally` block, even if an assertion above throws.
describe('fallback ElementInternals when attachInternals() is unavailable', () => {
  it('constructs without throwing, and threads required+empty through a working validity/checkValidity/reportValidity, when attachInternals() throws', async () => {
    const proto = LyraTextarea.prototype as unknown as { attachInternals: () => ElementInternals };
    const original = proto.attachInternals;
    proto.attachInternals = () => {
      throw new DOMException('attachInternals is not supported', 'NotSupportedError');
    };
    try {
      // The try/catch in the mixin's constructor (form-associated.ts:138-143) must swallow the
      // failure and install the fallback instead of letting construction itself throw.
      let bare: LyraTextarea | undefined;
      expect(() => {
        bare = document.createElement(tag('textarea')) as unknown as LyraTextarea;
      }).to.not.throw();
      // No flags set -> valid, proving the fallback's checkValidity()/reportValidity() reflect
      // validity.valid correctly rather than being permanently broken.
      expect(bare!.checkValidity()).to.be.true;
      expect(bare!.reportValidity()).to.be.true;

      // Drive a fully-rendered instance through required+empty -> invalid -> filled -> valid, to
      // prove setValidity() on the fallback actually threads flags through the validity getters
      // (form-associated.ts:55-61), not just that construction didn't crash.
      const el = await fixture<LyraTextarea>(html`<lr-textarea required name="notes"></lr-textarea>`);
      expect(el.validity.valueMissing).to.be.true;
      expect(el.checkValidity()).to.be.false;
      expect(el.reportValidity()).to.be.false;
      expect(el.internals.checkValidity()).to.be.false;
      expect(el.internals.reportValidity()).to.be.false;
      expect(el.internals.validationMessage).to.equal('This field is required.');

      // Assigning `.value` drives `setFormValue()` and must not throw even though the fallback's
      // own `setFormValue()` is a no-op.
      expect(() => {
        el.value = 'filled in';
      }).to.not.throw();
      expect(el.validity.valueMissing).to.be.false;
      expect(el.checkValidity()).to.be.true;
      expect(el.reportValidity()).to.be.true;
      expect(el.internals.validationMessage).to.equal('');

      // Inert defaults documented on createFallbackInternals().
      expect(el.internals.form === null).to.equal(true);
      expect(el.internals.labels.length).to.equal(0);
      expect(el.form === null).to.equal(true);
      expect(el.labels.length).to.equal(0);
      // `states` (the CustomStateSet substitute) is a real Set-backed store: it can't drive CSS
      // `:state()` matching in an environment with no ElementInternals, but every component that
      // reads its own states back (`internals.states.has(...)`) behaves identically to a browser.
      expect(el.internals.states.has('checked')).to.be.false;
      expect(() => {
        el.internals.states.add('checked');
      }).to.not.throw();
      expect(el.internals.states.has('checked')).to.be.true;
      expect(el.internals.states.delete('checked')).to.be.true;
      expect(el.internals.states.has('checked')).to.be.false;
      // The mixin's own validity states are maintained through the fallback as well.
      expect(el.internals.states.has('required')).to.be.true;
      expect(el.internals.states.has('valid')).to.be.true;
    } finally {
      proto.attachInternals = original;
    }
  });

  it('falls back the same way when attachInternals() returns a falsy value instead of throwing (form-associated.ts:140)', async () => {
    const proto = LyraTextarea.prototype as unknown as { attachInternals: () => ElementInternals };
    const original = proto.attachInternals;
    // Returns `undefined` *without* throwing -- exercises the `internals ?? createFallbackInternals()`
    // branch directly, distinct from the try/catch branch covered above.
    proto.attachInternals = () => undefined as unknown as ElementInternals;
    try {
      let bare: LyraTextarea | undefined;
      expect(() => {
        bare = document.createElement(tag('textarea')) as unknown as LyraTextarea;
      }).to.not.throw();
      expect(bare!.checkValidity()).to.be.true;
      expect(bare!.reportValidity()).to.be.true;

      const el = await fixture<LyraTextarea>(html`<lr-textarea required name="notes"></lr-textarea>`);
      expect(el.validity.valueMissing).to.be.true;
      expect(el.checkValidity()).to.be.false;
      expect(el.internals.checkValidity()).to.be.false;

      expect(() => {
        el.value = 'filled in';
      }).to.not.throw();
      expect(el.validity.valueMissing).to.be.false;
      expect(el.checkValidity()).to.be.true;

      expect(el.internals.form === null).to.equal(true);
      expect(el.internals.labels.length).to.equal(0);
      expect(el.form === null).to.equal(true);
      expect(el.labels.length).to.equal(0);
    } finally {
      proto.attachInternals = original;
    }
  });

  it('threads setCustomValidity() through the fallback with the same layering as a real ElementInternals', async () => {
    const proto = LyraTextarea.prototype as unknown as { attachInternals: () => ElementInternals };
    const original = proto.attachInternals;
    proto.attachInternals = () => {
      throw new DOMException('attachInternals is not supported', 'NotSupportedError');
    };
    try {
      const el = await fixture<LyraTextarea>(html`<lr-textarea required name="notes"></lr-textarea>`);
      el.setCustomValidity('Rejected by the server.');
      expect(el.validity.customError).to.be.true;
      expect(el.validity.valueMissing).to.be.true;
      expect(el.validationMessage).to.equal('Rejected by the server.');
      expect(el.checkValidity()).to.be.false;

      el.value = 'filled in';
      await el.updateComplete;
      expect(el.validity.customError).to.be.true;
      expect(el.checkValidity()).to.be.false;

      el.setCustomValidity('');
      expect(el.validity.customError).to.be.false;
      expect(el.checkValidity()).to.be.true;
      expect(el.validationMessage).to.equal('');
      expect(el.internals.states.has('valid')).to.be.true;
      expect(el.internals.states.has('invalid')).to.be.false;
    } finally {
      proto.attachInternals = original;
    }
  });
});
