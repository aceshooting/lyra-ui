import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { aTimeout, fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-otp-input.js';
import '../../lr-input.js';
import '../../lr-button.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import type { LyraOtpInput } from './otp-input.class.js';
import { controlOf, segmentsOf, requiredItem, partOf, key, type } from '../../../../test/otp-input-fixtures.js';

describe('lr-otp-input custom validity', () => {
  it('raises and clears a consumer-supplied error', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    await type(el, '1234');
    expect(el.validity.valid).to.equal(true);

    el.setCustomValidity('That code has expired.');
    expect(el.validity.customError, 'customError').to.equal(true);
    expect(el.validationMessage).to.equal('That code has expired.');
    expect(el.checkValidity()).to.equal(false);

    el.setCustomValidity('');
    expect(el.validity.valid, 'cleared').to.equal(true);
  });

  it('keeps the custom error across the intrinsic recomputation every keystroke runs', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    el.setCustomValidity('That code has expired.');
    await type(el, '12');
    expect(el.validity.customError, 'survives an incomplete entry').to.equal(true);
    await type(el, '1234');
    expect(el.validity.customError, 'survives a complete entry').to.equal(true);
    expect(el.validationMessage).to.equal('That code has expired.');
  });

  it('does not let a cleared custom error mark an intrinsically invalid control valid', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" required></lr-otp-input>`);
    el.setCustomValidity('Server said no.');
    el.setCustomValidity('');
    expect(el.validity.valueMissing, 'still required and empty').to.equal(true);
    expect(el.validity.valid).to.equal(false);
  });

  it('resetValidity() clears the consumer error and restores intrinsic validity', async () => {
    const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" required></lr-otp-input> `);
    el.setCustomValidity('Server said no.');
    expect(el.validity.customError).to.equal(true);

    el.resetValidity();

    expect(el.validity.customError).to.equal(false);
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.validationMessage).to.equal('This field is required.');
  });
});

// `internals.states` (CustomStateSet) reached Chromium 125 / Safari 17.4 / Firefox 126, and the
// `:state()` SELECTOR landed separately from the API. Both are guarded because the states are a
// styling convenience that no-ops where either is missing -- an unguarded assertion fails on
// WebKit rather than skipping.
const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === 'function';
  } catch {
    return false;
  }
})();

const supportsStateSelector = (() => {
  try {
    document.createElement('div').matches(':state(x)');
    return true;
  } catch {
    return false;
  }
})();

describe('lr-otp-input validity custom states', () => {
  it('publishes mapped blank/filled, disabled, and readonly states', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = await fixture<LyraOtpInput>(html`
      <lr-otp-input label="Code" length="3" readonly disabled></lr-otp-input>
    `);
    expect(el.matches(':state(--blank)'), '--blank').to.equal(true);
    expect(el.matches(':state(--filled)'), '--filled').to.equal(false);
    expect(el.matches(':state(disabled)'), 'disabled').to.equal(true);
    expect(el.matches(':state(readonly)'), 'readonly').to.equal(true);

    el.disabled = false;
    el.readonly = false;
    el.value = '123';
    await el.updateComplete;
    expect(el.matches(':state(--blank)'), '--blank after fill').to.equal(false);
    expect(el.matches(':state(--filled)'), '--filled after fill').to.equal(true);
    expect(el.matches(':state(disabled)'), 'enabled').to.equal(false);
    expect(el.matches(':state(readonly)'), 'editable').to.equal(false);
  });

  it('publishes required/optional and valid/invalid from the first render', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" required></lr-otp-input>`);
    expect(el.matches(':state(required)'), 'required').to.equal(true);
    expect(el.matches(':state(optional)'), 'optional').to.equal(false);
    expect(el.matches(':state(invalid)'), 'invalid').to.equal(true);
    expect(el.matches(':state(valid)'), 'valid').to.equal(false);

    const optional = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    expect(optional.matches(':state(optional)'), 'optional').to.equal(true);
    expect(optional.matches(':state(required)'), 'required').to.equal(false);
    expect(optional.matches(':state(valid)'), 'valid').to.equal(true);
  });

  it('withholds user-valid/user-invalid until the user has actually typed', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" required></lr-otp-input>`);
    expect(el.matches(':state(invalid)')).to.equal(true);
    expect(el.matches(':state(user-invalid)'), 'pristine required must not read as an error').to.equal(false);

    await type(el, '12');
    expect(el.matches(':state(user-invalid)'), 'an incomplete code after typing').to.equal(true);
    await type(el, '1234');
    expect(el.matches(':state(user-valid)'), 'user-valid once complete').to.equal(true);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
  });

  it('counts a reportValidity() call -- what a submit attempt runs -- as interaction', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" required></lr-otp-input>`);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    el.reportValidity();
    expect(el.matches(':state(user-invalid)')).to.equal(true);
  });

  it('reveals intrinsic ARIA and segment invalid styling after reportValidity()', async () => {
    const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" required></lr-otp-input> `);
    expect(controlOf(el).getAttribute('aria-invalid')).to.equal('false');
    expect(segmentsOf(el).some((segment) => segment.getAttribute('part')!.split(/\s+/).includes('invalid'))).to.equal(
      false
    );

    el.reportValidity();
    await el.updateComplete;

    expect(controlOf(el).getAttribute('aria-invalid')).to.equal('true');
    expect(segmentsOf(el).every((segment) => segment.getAttribute('part')!.split(/\s+/).includes('invalid'))).to.equal(
      true
    );
  });

  it('tracks a custom error in valid/invalid', async function () {
    if (!supportsCustomStates || !supportsStateSelector) this.skip();
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
    await type(el, '1234');
    expect(el.matches(':state(valid)')).to.equal(true);
    el.setCustomValidity('Server said no.');
    expect(el.matches(':state(invalid)'), 'a custom error is an invalid control').to.equal(true);
    expect(el.matches(':state(user-invalid)'), 'the user has already typed').to.equal(true);
  });
});

describe('explicitly empty host aria-label', () => {
  it('keeps the control explicitly unnamed instead of substituting the localized fallback', async () => {
    const explicit = (await fixture(
      html`<lr-otp-input length="4" aria-label=""></lr-otp-input>`,
    )) as LyraOtpInput;
    await explicit.updateComplete;
    const control = controlOf(explicit);
    expect(control.hasAttribute('aria-label')).to.equal(true);
    expect(control.getAttribute('aria-label')).to.equal('');

    const omitted = (await fixture(html`<lr-otp-input length="4"></lr-otp-input>`)) as LyraOtpInput;
    await omitted.updateComplete;
    expect(controlOf(omitted).getAttribute('aria-label')).to.equal('Verification code');
  });

  it('still points a visible label at the control through aria-labelledby when the host name is explicitly empty', async () => {
    const el = (await fixture(
      html`<lr-otp-input length="4" label="Code" aria-label=""></lr-otp-input>`,
    )) as LyraOtpInput;
    await el.updateComplete;
    const control = controlOf(el);
    expect(control.getAttribute('aria-label')).to.equal('');
    expect(control.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('[part~="label"]')!.id);
  });
});

describe('value/length assignment order (regression)', () => {
  it('keeps a native key edit when length grows and still honors later controlled changes', async () => {
    const el = await fixture<LyraOtpInput>(html`<lr-otp-input value="123"></lr-otp-input>`);
    const control = controlOf(el);
    await focusByKeyboard(control);
    key(el, '4');
    expect(control.value).to.equal('1234');

    el.length = 7;
    await el.updateComplete;
    expect(el.value).to.equal('1234');
    expect(control.value).to.equal('1234');
    expect(segmentsOf(el)).to.have.lengthOf(7);

    el.length = 2;
    await el.updateComplete;
    expect(control.value).to.equal('12');

    el.value = '98765';
    el.length = 5;
    await el.updateComplete;
    expect(control.value).to.equal('98765');
  });

  it('does not permanently truncate a value assigned before a widening length in the same update', async () => {
    const el = (await fixture(html`<lr-otp-input></lr-otp-input>`)) as LyraOtpInput;
    await el.updateComplete;
    // Same microtask, value assigned first against the still-default length=6 -- must not
    // permanently discard the trailing digits once length widens to 8 in the same batched update.
    el.value = '12345678';
    el.length = 8;
    await el.updateComplete;
    expect(el.value).to.equal('12345678');
  });

  it('does not permanently truncate a value assigned before length in a lit template binding order', async () => {
    const el = (await fixture(
      html`<lr-otp-input .value=${'12345678'} .length=${8}></lr-otp-input>`,
    )) as LyraOtpInput;
    await el.updateComplete;
    expect(el.value).to.equal('12345678');
  });
});

describe('collecting an already-slotted label/hint/error without relying on the initial slotchange', () => {
  it('shows the already-slotted label when the initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow that one event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to the <slot> itself,
    // before the slot's own bubble-phase `@slotchange` binding (`onLabelSlotChange`) ever sees it.
    const labelSpan = document.createElement('span');
    labelSpan.slot = 'label';
    labelSpan.textContent = 'Verification code';
    const el = document.createElement('lr-otp-input') as LyraOtpInput;
    el.append(labelSpan);
    document.body.append(el);
    // Synchronously after connect: `renderRoot` already exists (created in the constructor,
    // before the first render), well before the browser can dispatch the initial event.
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true, once: true },
    );
    try {
      await el.updateComplete;
      // Give a real initial slotchange (queued around slot assignment) time to arrive and be
      // swallowed, so the assertions below only see whatever `firstUpdated()` alone collected.
      await waitUntil(() => intercepted === 1, 'the initial slotchange was intercepted');
      expect(
        intercepted,
        "a real browser does fire the slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all",
      ).to.equal(1);
      const label = partOf(el, 'label');
      expect(
        label.hidden,
        "firstUpdated() collected the already-slotted label content, so the label wrapper is not hidden, with no slotchange ever reaching the component's own listener",
      ).to.equal(false);
      expect(controlOf(el).getAttribute('aria-labelledby')).to.equal(label.id);
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection leaves the label/hint/error state unchanged', async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed
    // initial `slotchange` fire for the same batch. The diagnostic listener below proves the
    // second (real) firing actually happened, so this test exercises the double-invocation path
    // it claims to, rather than accidentally passing because the browser only fired the event
    // once.
    const labelSpan = document.createElement('span');
    labelSpan.slot = 'label';
    labelSpan.textContent = 'Verification code';
    const hintSpan = document.createElement('span');
    hintSpan.slot = 'hint';
    hintSpan.textContent = 'Sent by SMS';
    const el = document.createElement('lr-otp-input') as LyraOtpInput;
    el.append(labelSpan, hintSpan);
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener('slotchange', () => realSlotchangeCount++, { capture: true });
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the real initial slotchange fired');
      expect(
        realSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation',
      ).to.be.greaterThan(0);
      const label = partOf(el, 'label');
      const hint = partOf(el, 'hint');
      // `.textContent` on the wrapper would not see the slotted content either way -- a `<slot>`
      // does not reparent its assigned nodes into its own DOM children, only projects them for
      // rendering -- so the meaningful, fix-specific assertion is the `hidden` state (and the
      // aria wiring it drives), not the wrapper's own text.
      expect(label.hidden, 'label stays shown, not flipped back off by the second (real) collection').to.equal(false);
      expect(hint.hidden, 'hint stays shown, not flipped back off by the second (real) collection').to.equal(false);
      expect(controlOf(el).getAttribute('aria-labelledby')).to.equal(label.id);
      expect(controlOf(el).getAttribute('aria-describedby')!.split(/\s+/)).to.include(hint.id);
      expect(
        requiredItem(label.querySelector('slot')!.assignedElements(), 0, 'assigned label element').textContent,
      ).to.equal('Verification code');
      expect(
        requiredItem(hint.querySelector('slot')!.assignedElements(), 0, 'assigned hint element').textContent,
      ).to.equal('Sent by SMS');
    } finally {
      el.remove();
    }
  });
});

describe('lr-otp-input segment hover feedback', () => {
  it('steps the border of a hovered idle segment through the hover token and leaves a disabled one alone', async () => {
    const el = await fixture<LyraOtpInput>(html`
      <lr-otp-input data-lr-theme-scope
        label="Code"
        style="--lr-transition-fast: 0s; --lr-otp-input-hover-border-color: rgb(1, 2, 3)"
      ></lr-otp-input>
    `);
    const segments = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')];
    const idle = segments[segments.length - 1]!;
    const resting = getComputedStyle(idle).borderTopColor;
    try {
      await hoverUntilMatched(el.shadowRoot!.querySelector<HTMLElement>('[part~="field"]')!, 'the pointer reached the field');
      await waitUntil(() => getComputedStyle(idle).borderTopColor === 'rgb(1, 2, 3)', 'hover border applied');
      expect(resting).to.not.equal('rgb(1, 2, 3)');
      el.disabled = true;
      await el.updateComplete;
      await aTimeout(50);
      expect(getComputedStyle(idle).borderTopColor).to.not.equal('rgb(1, 2, 3)');
    } finally {
      await resetMouse();
    }
  });
});
