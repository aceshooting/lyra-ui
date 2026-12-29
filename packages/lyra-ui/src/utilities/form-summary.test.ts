import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-input.js';
import '../components/lr-checkbox.js';
import type { LyraInput } from '../components/lr-input.js';
import type { LyraCheckbox } from '../components/lr-checkbox.js';
import {
  FormErrorSummaryController,
  collectFormErrors,
  focusFormError,
  type FormErrorSummaryEntry,
} from './form-summary.js';

describe('collectFormErrors', () => {
  it('collects invalid native and Lyra controls in DOM order without dispatching events', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <label for="first-name">First name</label>
        <input id="first-name" name="firstName" required />

        <lr-input id="work-email" name="email" label="Work email" type="email" required></lr-input>

        <input id="optional-note" name="note" />

        <input id="disabled-field" name="disabledField" required disabled />

        <label>
          Accept policy
          <input id="policy" name="policy" type="checkbox" required />
        </label>

        <lr-checkbox id="terms" name="terms" required>
          Service terms
        </lr-checkbox>
      </form>
    `);

    const invalidEvents: string[] = [];
    form.addEventListener('invalid', () => invalidEvents.push('invalid'), true);
    form.addEventListener('lr-invalid', () => invalidEvents.push('lr-invalid'), true);

    const errors = collectFormErrors(form);
    expect(invalidEvents).to.deep.equal([]);
    expect(errors.map((entry) => entry.element.id)).to.deep.equal([
      'first-name',
      'work-email',
      'policy',
      'terms',
    ]);
    expect(errors.map((entry) => entry.name)).to.deep.equal([
      'firstName',
      'email',
      'policy',
      'terms',
    ]);
    expect(errors.map((entry) => entry.label)).to.deep.equal([
      'First name',
      'Work email',
      'Accept policy',
      'Service terms',
    ]);
    for (const entry of errors) {
      expect(entry.message.length).to.be.greaterThan(0);
    }
    expect(Object.isFrozen(errors)).to.equal(true);
    expect(Object.isFrozen(errors[0])).to.equal(true);
  });

  it('resolves accessible label precedence across aria-labelledby, aria-label, label prop/slot, <label>, and placeholder', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <span id="ext-heading">Account code</span>
        <input id="by-labelledby" name="a" aria-labelledby="ext-heading" aria-label="Fallback" required />
        <lr-input id="by-aria-label" name="b" label="Visible label" aria-label="Override label" required></lr-input>
        <lr-input id="by-slot" name="c" required><span slot="label">Slotted label</span></lr-input>
        <input id="by-placeholder" name="d" placeholder="Search query" required />
        <input id="unlabeled" name="e" required />
      </form>
    `);

    const errors = collectFormErrors(form);
    expect(errors.map((entry) => [entry.element.id, entry.label])).to.deep.equal([
      ['by-labelledby', 'Account code'],
      ['by-aria-label', 'Override label'],
      ['by-slot', 'Slotted label'],
      ['by-placeholder', 'Search query'],
      ['unlabeled', ''],
    ]);
  });

  it('excludes controls barred by readonly or ancestor disabled fieldset and respects maxControls', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <input id="ro" name="ro" required readonly />
        <fieldset disabled>
          <input id="fs-disabled" name="fsDisabled" required />
          <lr-input id="fs-lr-disabled" name="fsLrDisabled" label="Blocked" required></lr-input>
        </fieldset>
        <input id="live-1" name="live1" aria-label="Live 1" required />
        <input id="live-2" name="live2" aria-label="Live 2" required />
      </form>
    `);

    const all = collectFormErrors(form);
    expect(all.map((entry) => entry.element.id)).to.deep.equal(['live-1', 'live-2']);

    const capped = collectFormErrors(form, { maxControls: 5 });
    expect(capped.map((entry) => entry.element.id)).to.deep.equal(['live-1']);

    const zero = collectFormErrors(form, { maxControls: 0 });
    expect(zero).to.deep.equal([]);
  });

  it('survives DOM clobbering on form properties and cross-realm forms in iframes', async () => {
    const clobbered = await fixture<HTMLFormElement>(html`
      <form>
        <input id="clobber-elements" name="elements" aria-label="Elements field" required />
        <input id="clobber-add" name="addEventListener" aria-label="Listener field" required />
      </form>
    `);

    const clobberedErrors = collectFormErrors(clobbered);
    expect(clobberedErrors.map((entry) => entry.name)).to.deep.equal(['elements', 'addEventListener']);

    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const doc = iframe.contentDocument!;
      doc.body.innerHTML = '<form><label for="f-mail">Frame email</label><input id="f-mail" name="frameEmail" required /></form>';
      const frameForm = doc.querySelector('form')!;
      const frameErrors = collectFormErrors(frameForm);
      expect(frameErrors.length).to.equal(1);
      expect(frameErrors[0]!.name).to.equal('frameEmail');
      expect(frameErrors[0]!.label).to.equal('Frame email');
    } finally {
      iframe.remove();
    }

    expect(collectFormErrors(null as unknown as HTMLFormElement)).to.deep.equal([]);
    expect(collectFormErrors({} as unknown as HTMLFormElement)).to.deep.equal([]);
  });
});

describe('focusFormError', () => {
  it('scrolls and focuses both native controls and Lyra form controls cleanly', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <input id="native-target" name="native" aria-label="Native" required />
        <lr-input id="lyra-target" name="lyra" label="Lyra field" required></lr-input>
      </form>
    `);

    const errors = collectFormErrors(form);
    expect(errors.length).to.equal(2);

    const nativeFocused = focusFormError(errors[0]!);
    expect(nativeFocused).to.equal(true);
    expect(document.activeElement?.id).to.equal('native-target');

    const lyraFocused = focusFormError(errors[1]!);
    expect(lyraFocused).to.equal(true);
    expect(document.activeElement?.id).to.equal('lyra-target');
  });

  it('returns false for null, disconnected, or disabled targets without throwing', async () => {
    expect(focusFormError(null)).to.equal(false);
    expect(focusFormError(undefined)).to.equal(false);

    const detached = document.createElement('input');
    expect(focusFormError(detached)).to.equal(false);

    const disabled = await fixture<HTMLInputElement>(html`<input disabled />`);
    expect(focusFormError(disabled)).to.equal(false);
  });

  it('respects prefers-reduced-motion from the element owner window when scrolling', async () => {
    const input = await fixture<HTMLInputElement>(html`<input id="motion-input" required />`);
    const scrollCalls: unknown[] = [];
    input.scrollIntoView = ((arg?: boolean | ScrollIntoViewOptions) => {
      scrollCalls.push(arg);
    }) as typeof input.scrollIntoView;

    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    try {
      expect(focusFormError(input)).to.equal(true);
      expect(scrollCalls.length).to.equal(1);
      expect((scrollCalls[0] as ScrollIntoViewOptions).behavior).to.equal('auto');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

describe('FormErrorSummaryController', () => {
  it('captures native invalid and lr-invalid events in DOM order without duplicating a Lyra control', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <input id="first" name="first" aria-label="First" required />
        <lr-input id="second" name="second" label="Second" required></lr-input>
        <input id="third" name="third" aria-label="Third" required />
      </form>
    `);

    const snapshots: string[][] = [];
    const controller = new FormErrorSummaryController(form, {
      onChange: (errors) => snapshots.push(errors.map((entry) => entry.element.id)),
    });

    // Zero side effects before connect().
    expect(controller.connected).to.equal(false);
    form.checkValidity();
    expect(controller.errors).to.deep.equal([]);
    expect(snapshots).to.deep.equal([]);

    controller.connect();
    expect(controller.connected).to.equal(true);

    // Fire out of DOM order to prove sorting does not rely on arrival order.
    const third = form.querySelector<HTMLInputElement>('#third')!;
    const second = form.querySelector<LyraInput>('#second')!;
    const first = form.querySelector<HTMLInputElement>('#first')!;
    third.checkValidity();
    second.checkValidity();
    first.checkValidity();

    expect(controller.errors.map((entry) => entry.element.id)).to.deep.equal([
      'first',
      'second',
      'third',
    ]);
    // Exactly one notification per distinct control (no duplicate for native invalid + lr-invalid).
    expect(snapshots.length).to.equal(3);

    controller.disconnect();
    expect(controller.connected).to.equal(false);
  });

  it('clears entries automatically on input, change, and reset, and updates changed messages live', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <input id="short-code" name="code" aria-label="Code" required minlength="3" />
        <lr-input id="email-field" name="email" label="Email" required></lr-input>
        <lr-checkbox id="agree-field" name="agree" required>
          <span slot="label">Agree</span>
        </lr-checkbox>
      </form>
    `);

    const controller = new FormErrorSummaryController(form);
    controller.connect();

    form.checkValidity();
    expect(controller.errors.map((entry) => entry.element.id)).to.deep.equal([
      'short-code',
      'email-field',
      'agree-field',
    ]);

    const codeInput = form.querySelector<HTMLInputElement>('#short-code')!;
    codeInput.value = 'abc';
    codeInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(controller.errors.map((entry) => entry.element.id)).to.deep.equal([
      'email-field',
      'agree-field',
    ]);

    const emailField = form.querySelector<LyraInput>('#email-field')!;
    emailField.value = 'user@example.com';
    emailField.dispatchEvent(new Event('change', { bubbles: true }));
    expect(controller.errors.map((entry) => entry.element.id)).to.deep.equal([
      'agree-field',
    ]);

    const agreeField = form.querySelector<LyraCheckbox>('#agree-field')!;
    expect(agreeField.required).to.equal(true);
    form.reset();
    expect(controller.errors).to.deep.equal([]);
    expect(controller.hasErrors).to.equal(false);
    expect(controller.count).to.equal(0);

    controller.disconnect();
  });

  it('keeps errors when a reset event is prevented by another listener', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <input id="keep-field" name="keep" aria-label="Keep" required />
      </form>
    `);
    form.addEventListener('reset', (event) => event.preventDefault());

    const controller = new FormErrorSummaryController(form);
    controller.connect();
    form.checkValidity();
    expect(controller.count).to.equal(1);

    form.reset();
    expect(controller.count).to.equal(1);
    controller.disconnect();
  });

  it('clears after the first of two resets when only the second is canceled', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><input aria-label="Keep" required /></form>`);
    const controller = new FormErrorSummaryController(form);
    controller.connect();
    form.checkValidity();
    let resets = 0;
    form.addEventListener('reset', (event) => { if (++resets === 2) event.preventDefault(); });
    form.reset();
    form.reset();
    expect(controller.count).to.equal(0);
    controller.disconnect();
  });

  for (const canceled of [false, true]) {
    it(`${canceled ? 'keeps' : 'clears'} errors when a listener of a ${canceled ? 'canceled' : 'valid'} reset disconnects`, async () => {
      const form = await fixture<HTMLFormElement>(html`<form><input aria-label="Keep" required /></form>`);
      const controller = new FormErrorSummaryController(form);
      controller.connect();
      form.checkValidity();
      form.addEventListener('reset', (event) => {
        if (canceled) event.preventDefault();
        controller.disconnect();
      });
      form.reset();
      expect(controller.count).to.equal(canceled ? 1 : 0);
      controller.connect();
      expect(controller.count).to.equal(canceled ? 1 : 0);
      controller.disconnect();
    });
  }

  it('waits for the end of a reset whose listener disconnects before another one can cancel it', async () => {
    for (const canceled of [true, false]) for (const by of ['script', 'click']) {
      const root = await fixture<HTMLElement>(html`<div><form><input aria-label="Keep" required /><button type="reset">Reset</button></form></div>`);
      const form = root.querySelector('form')!;
      const counts: number[] = [];
      const controller = new FormErrorSummaryController(form, { onChange: (errors) => counts.push(errors.length) });
      controller.connect();
      form.checkValidity();
      counts.length = 0;
      form.addEventListener('reset', () => controller.disconnect());
      root.addEventListener('reset', (event) => { if (canceled) event.preventDefault(); });
      if (by === 'script') form.reset();
      else root.querySelector('button')!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(counts, `${by}, canceled: ${canceled}`).to.deep.equal(canceled ? [] : [0]);
      expect(controller.count).to.equal(canceled ? 1 : 0);
    }
  });

  it('keeps errors when a later listener or an ancestor cancels the reset', async () => {
    for (const later of ['form', 'ancestor', 'none']) {
      const root = await fixture<HTMLElement>(html`<div><form><input aria-label="Keep" required /><button type="reset">Reset</button></form></div>`);
      const form = root.querySelector('form')!;
      const counts: number[] = [];
      const controller = new FormErrorSummaryController(form, { onChange: (errors) => counts.push(errors.length) });
      controller.connect();
      form.checkValidity();
      const target = later === 'form' ? form : root;
      if (later !== 'none') target.addEventListener('reset', (event) => event.preventDefault());
      const expected = later === 'none' ? 0 : 1;
      form.reset();
      expect(controller.count, `${later}: read at once`).to.equal(expected);
      form.checkValidity();
      expect(controller.count, `${later}: a newer error stays`).to.equal(1);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(controller.count).to.equal(1);
      counts.length = 0;
      root.querySelector('button')!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(counts, `${later}: reported without a read`).to.deep.equal(later === 'none' ? [0] : []);
      controller.disconnect();
    }
  });

  it('leaves a field of another form alone', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <form><input form="other-form" aria-label="Other" required /></form><form id="other-form"></form>
    </div>`);
    const [outer, other] = [...root.querySelectorAll('form')];
    const controller = new FormErrorSummaryController(outer!, { suppressNativeValidation: true });
    controller.connect();
    let prevented = false;
    root.addEventListener('invalid', (event) => queueMicrotask(() => { prevented = event.defaultPrevented; }), true);
    other!.checkValidity();
    await Promise.resolve();
    expect([controller.count, prevented]).to.deep.equal([0, false]);
    controller.disconnect();
  });

  it('leaves validation alone while the field points to an empty or missing form id', async () => {
    const form = await fixture<HTMLFormElement>(html`<form id="owner"><input required /></form>`);
    const field = form.querySelector('input')!;
    const controller = new FormErrorSummaryController(form, { suppressNativeValidation: true });
    controller.connect();
    const prevented: boolean[] = [];
    field.addEventListener('invalid', (event) => prevented.push(event.defaultPrevented));
    for (const id of ['', 'missing-form', 'owner']) {
      field.setAttribute('form', id);
      field.checkValidity();
      expect(controller.count).to.equal(id === 'owner' ? 1 : 0);
    }
    expect(prevented).to.deep.equal([false, false, true]);
    controller.disconnect();
  });

  it('optionally suppresses native validation UI when suppressNativeValidation is true', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <input id="native-field" name="native" aria-label="Native" required />
        <lr-input id="lyra-field" name="lyra" label="Lyra" required></lr-input>
      </form>
    `);

    const controller = new FormErrorSummaryController(form, { suppressNativeValidation: true });
    controller.connect();

    const prevented: boolean[] = [];
    const nativeInput = form.querySelector<HTMLInputElement>('#native-field')!;
    nativeInput.addEventListener('invalid', (event) => prevented.push(event.defaultPrevented));
    const lyraInput = form.querySelector<LyraInput>('#lyra-field')!;
    lyraInput.addEventListener('lr-invalid', (event) => prevented.push(event.defaultPrevented));

    form.checkValidity();
    expect(prevented).to.deep.equal([true, true]);
    expect(controller.count).to.equal(2);
    controller.disconnect();
  });

  it('leaves native invalid events uncanceled by default and updates messages live on input', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <input id="custom-msg" name="customMsg" aria-label="Custom field" />
      </form>
    `);
    const input = form.querySelector<HTMLInputElement>('#custom-msg')!;
    input.setCustomValidity('First error');

    const controller = new FormErrorSummaryController(form);
    controller.connect();

    const prevented: boolean[] = [];
    input.addEventListener('invalid', (event) => prevented.push(event.defaultPrevented));
    form.checkValidity();
    expect(prevented).to.deep.equal([false]);
    expect(controller.errors[0]?.message).to.equal('First error');

    input.setCustomValidity('Second error');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(controller.errors[0]?.message).to.equal('Second error');

    input.setCustomValidity('');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(controller.errors).to.deep.equal([]);
    controller.disconnect();
  });

  it('operates across realms inside an iframe form', () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const doc = iframe.contentDocument!;
      doc.body.innerHTML =
        '<form><label for="if-name">Full name</label><input id="if-name" name="fullName" required /></form>';
      const frameForm = doc.querySelector('form')!;
      const frameInput = doc.querySelector<HTMLInputElement>('#if-name')!;
      const controller = new FormErrorSummaryController(frameForm);
      controller.connect();

      frameForm.checkValidity();
      expect(controller.errors.length).to.equal(1);
      expect(controller.errors[0]!.name).to.equal('fullName');
      expect(controller.errors[0]!.label).to.equal('Full name');
      expect(controller.focusError(0)).to.equal(true);
      expect(doc.activeElement?.id).to.equal('if-name');

      frameInput.value = 'Ada Lovelace';
      frameInput.dispatchEvent(new iframe.contentWindow!.Event('input', { bubbles: true }));
      expect(controller.errors).to.deep.equal([]);
      controller.disconnect();
    } finally {
      iframe.remove();
    }
  });

  it('focuses errors via entry, index, default first error, or element and stops observing after disconnect or adoption', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <input id="err-a" name="a" aria-label="A" required />
        <input id="err-b" name="b" aria-label="B" required />
      </form>
    `);

    const controller = new FormErrorSummaryController(form);
    controller.connect();
    const collected: readonly FormErrorSummaryEntry[] = controller.collect();
    expect(collected.map((entry) => entry.element.id)).to.deep.equal(['err-a', 'err-b']);

    expect(controller.focusError(1)).to.equal(true);
    expect(document.activeElement?.id).to.equal('err-b');

    expect(controller.focusError()).to.equal(true);
    expect(document.activeElement?.id).to.equal('err-a');

    controller.clear();
    expect(controller.errors).to.deep.equal([]);
    expect(controller.focusError()).to.equal(false);

    // Owner-document guard: adopting into a foreign document ignores stale events.
    const foreignDoc = document.implementation.createHTMLDocument('foreign');
    foreignDoc.adoptNode(form);
    const errA = form.querySelector<HTMLInputElement>('#err-a')!;
    errA.dispatchEvent(new Event('invalid', { cancelable: true }));
    expect(controller.errors).to.deep.equal([]);

    controller.disconnect();
  });

  it('works cleanly with DOM-clobbered form controls and custom lr-invalid events', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <input id="clobber-btn" name="addEventListener" aria-label="Clobbered" required />
      </form>
    `);

    const controller = new FormErrorSummaryController(form);
    controller.connect();
    form.checkValidity();
    expect(controller.errors.map((entry) => entry.element.id)).to.deep.equal(['clobber-btn']);

    const input = form.querySelector<HTMLInputElement>('#clobber-btn')!;
    input.value = 'filled';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(controller.errors).to.deep.equal([]);
    controller.disconnect();
  });
});

class FormSummaryComposite extends HTMLElement {
  static formAssociated = true;
  readonly internals = this.attachInternals();
  readonly innerInput: HTMLInputElement;
  overrideValidationMessage: string | null = null;
  customError = '';
  errorText = '';
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    this.innerInput = document.createElement('input');
    this.innerInput.type = 'text';
    root.append(this.innerInput);
    this.internals.setValidity({ customError: true }, 'Composite invalid');
  }
  get validity(): ValidityState {
    return this.internals.validity;
  }
  get validationMessage(): string {
    return this.overrideValidationMessage ?? this.internals.validationMessage;
  }
}
if (!customElements.get('form-summary-composite')) {
  customElements.define('form-summary-composite', FormSummaryComposite);
}

class FormSummaryUnassociated extends HTMLElement {
  invalid = true;
  get validity(): { valid: boolean } {
    return { valid: !this.invalid };
  }
  get validationMessage(): string {
    return this.invalid ? 'Unassociated error' : '';
  }
}
if (!customElements.get('form-summary-unassociated')) {
  customElements.define('form-summary-unassociated', FormSummaryUnassociated);
}

describe('form-summary edge cases and behavioral coverage', () => {
  it('handles unnamed controls, customError precedence, label walk limits, and detached or shadow aria-labelledby', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);

    // Connected form covering unnamed controls, customError vs errorText, aria-hidden, multi-label,
    // whitespace/self/empty aria-labelledby, and checked custom control default slot filtering.
    const form = document.createElement('form');
    form.innerHTML = `
      <span id="empty-ref">   </span>
      <input id="unnamed-input" aria-labelledby="   " placeholder="Unnamed placeholder" required />
      <input id="self-ref" name="selfRef" aria-labelledby="self-ref empty-ref" placeholder="After self ref" required />
      <label for="multi-label">Primary</label>
      <label for="multi-label">Secondary <span aria-hidden="true">Hidden</span><noscript>Skip</noscript></label>
      <input id="multi-label" name="multi" required />
      <form-summary-composite id="custom-err"></form-summary-composite>
      <form-summary-composite id="checked-slot" name="checkedSlot">   <span slot="hint">Hint</span><span></span><!-- comment --><span>Visible choice</span></form-summary-composite>
      <form-summary-composite id="throwing-checked" name="throwingChecked" placeholder="Checked fallback">Ignored</form-summary-composite>
    `;
    host.append(form);

    const customErr = form.querySelector<FormSummaryComposite>('#custom-err')!;
    customErr.overrideValidationMessage = '';
    customErr.customError = '  Custom  validation  problem  ';
    customErr.errorText = 'Should not override customError';
    Object.defineProperty(customErr, 'name', { configurable: true, value: '' });

    const checkedSlot = form.querySelector<FormSummaryComposite>('#checked-slot')!;
    checkedSlot.overrideValidationMessage = '';
    Object.defineProperty(checkedSlot, 'checked', { configurable: true, value: false });
    checkedSlot.errorText = 'Check required';

    const throwingChecked = form.querySelector<FormSummaryComposite>('#throwing-checked')!;
    throwingChecked.overrideValidationMessage = '';
    Object.defineProperty(throwingChecked, 'checked', {
      configurable: true,
      get(): never {
        throw new Error('checked getter threw');
      },
    });
    throwingChecked.errorText = 'Fallback message';

    const errors = collectFormErrors(form);
    expect(errors.map((entry) => [entry.element.id, entry.name, entry.label, entry.message])).to.deep.equal([
      ['unnamed-input', '', 'Unnamed placeholder', form.querySelector<HTMLInputElement>('#unnamed-input')!.validationMessage],
      ['self-ref', 'selfRef', 'After self ref', form.querySelector<HTMLInputElement>('#self-ref')!.validationMessage],
      ['multi-label', 'multi', 'Primary Secondary', form.querySelector<HTMLInputElement>('#multi-label')!.validationMessage],
      ['custom-err', '', '', 'Custom validation problem'],
      ['checked-slot', 'checkedSlot', 'Visible choice', 'Check required'],
      ['throwing-checked', 'throwingChecked', 'Checked fallback', 'Fallback message'],
    ]);

    // Deeply nested label exceeds MAX_LABEL_WALK_DEPTH without throwing.
    const deepForm = document.createElement('form');
    const deepLabel = document.createElement('label');
    deepLabel.append(document.createTextNode('Top '));
    let cursor: HTMLElement = deepLabel;
    for (let depth = 0; depth < 70; depth++) {
      const next = document.createElement('span');
      cursor.append(next);
      cursor = next;
    }
    cursor.textContent = 'TooDeep';
    const deepInput = document.createElement('input');
    deepInput.required = true;
    deepLabel.append(deepInput);
    deepForm.append(deepLabel);
    host.append(deepForm);
    const deepErrors = collectFormErrors(deepForm);
    expect(deepErrors.length).to.equal(1);
    expect(deepErrors[0]!.label).to.equal('Top');

    // Detached form: getRootNode() returns the form itself (no getElementById), so aria-labelledby
    // falls through cleanly to placeholder.
    const detachedForm = document.createElement('form');
    detachedForm.innerHTML = '<input id="det" name="det" aria-labelledby="missing-id" placeholder="Detached fallback" required />';
    const detachedErrors = collectFormErrors(detachedForm);
    expect(detachedErrors.length).to.equal(1);
    expect(detachedErrors[0]!.label).to.equal('Detached fallback');

    // ShadowRoot with throwing getElementById falls through cleanly to placeholder.
    const shadowHost = document.createElement('div');
    const shadow = shadowHost.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<form><span id="sh-lbl">Shadow label</span><input id="sh-in" name="sh" aria-labelledby="sh-lbl" placeholder="Shadow fallback" required /></form>';
    host.append(shadowHost);
    const shadowForm = shadow.querySelector('form')!;
    expect(collectFormErrors(shadowForm)[0]!.label).to.equal('Shadow label');

    Object.defineProperty(shadow, 'getElementById', {
      configurable: true,
      value(): never {
        throw new Error('getElementById failed');
      },
    });
    expect(collectFormErrors(shadowForm)[0]!.label).to.equal('Shadow fallback');

    // Non-finite maxControls falls back to the default ceiling; negative clamps to 0.
    expect(collectFormErrors(form, { maxControls: Number.NaN }).length).to.equal(6);
    expect(collectFormErrors(form, { maxControls: Number.POSITIVE_INFINITY }).length).to.equal(6);
    expect(collectFormErrors(form, { maxControls: -5 }).length).to.equal(0);
  });

  it('covers focusFormError options, inert/unfocusable targets, throwing DOM methods, and composite focus fallback', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);

    // Invalid object shapes and inert element return false.
    expect(focusFormError({} as unknown as FormErrorSummaryEntry)).to.equal(false);
    expect(focusFormError({ element: null } as unknown as FormErrorSummaryEntry)).to.equal(false);

    const inertInput = document.createElement('input');
    inertInput.setAttribute('inert', '');
    host.append(inertInput);
    expect(focusFormError(inertInput)).to.equal(false);

    // scroll: false skips scrollIntoView; explicit behavior/block/preventScroll are forwarded.
    const input = document.createElement('input');
    input.id = 'focus-opts-input';
    host.append(input);
    const scrollArgs: unknown[] = [];
    input.scrollIntoView = ((arg?: boolean | ScrollIntoViewOptions) => {
      scrollArgs.push(arg);
    }) as typeof input.scrollIntoView;
    expect(focusFormError(input, { scroll: false, preventScroll: true })).to.equal(true);
    expect(scrollArgs.length).to.equal(0);

    expect(focusFormError(input, { block: 'start', behavior: 'instant' })).to.equal(true);
    expect(scrollArgs).to.deep.equal([{ block: 'start', behavior: 'instant' }]);

    // matchMedia throwing falls back to 'smooth'.
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (() => {
      throw new Error('matchMedia unavailable');
    }) as typeof window.matchMedia;
    try {
      scrollArgs.length = 0;
      expect(focusFormError(input)).to.equal(true);
      expect(scrollArgs).to.deep.equal([{ block: 'center', behavior: 'smooth' }]);
    } finally {
      window.matchMedia = originalMatchMedia;
    }

    // scrollIntoView throwing on options object falls back to zero-arg call; double throw still focuses.
    let noArgScrollCalls = 0;
    input.scrollIntoView = ((arg?: boolean | ScrollIntoViewOptions) => {
      if (arg !== undefined) throw new Error('options unsupported');
      noArgScrollCalls += 1;
    }) as typeof input.scrollIntoView;
    expect(focusFormError(input)).to.equal(true);
    expect(noArgScrollCalls).to.equal(1);

    input.scrollIntoView = (() => {
      throw new Error('scroll failed completely');
    }) as typeof input.scrollIntoView;
    expect(focusFormError(input)).to.equal(true);

    // focus() throwing on options object falls back to zero-arg focus(); double throw fails closed.
    const nativeFocus = HTMLElement.prototype.focus;
    let noArgFocusCalls = 0;
    input.focus = ((opts?: FocusOptions) => {
      if (opts !== undefined) throw new Error('preventScroll unsupported');
      noArgFocusCalls += 1;
      nativeFocus.call(input);
    }) as typeof input.focus;
    input.blur();
    expect(focusFormError(input)).to.equal(true);
    expect(noArgFocusCalls).to.equal(1);

    input.focus = (() => {
      throw new Error('focus failed completely');
    }) as typeof input.focus;
    input.blur();
    expect(focusFormError(input)).to.equal(false);

    // Composite custom element whose host is unfocusable delegates to firstFormControlFocusTarget.
    const composite = document.createElement('form-summary-composite') as FormSummaryComposite;
    composite.id = 'composite-focus';
    host.append(composite);
    expect(focusFormError(composite)).to.equal(true);
    expect(composite.shadowRoot!.activeElement === composite.innerInput).to.equal(true);

    // Composite whose inner target refuses focus returns false.
    composite.innerInput.blur();
    composite.innerInput.focus = (() => {}) as typeof composite.innerInput.focus;
    expect(focusFormError(composite)).to.equal(false);

    // Completely unfocusable element with no focusable descendants returns false.
    const plainDiv = document.createElement('div');
    plainDiv.textContent = 'Not focusable';
    host.append(plainDiv);
    expect(focusFormError(plainDiv)).to.equal(false);
  });

  it('covers controller lifecycle edges, DOM order ties, unassociated/hostile ownership, caps, and adoption reconnect', async () => {
    // Non-form target cannot connect.
    const notAForm = document.createElement('div') as unknown as HTMLFormElement;
    const badController = new FormErrorSummaryController(notAForm);
    badController.connect();
    expect(badController.connected).to.equal(false);
    badController.disconnect();

    const form = await fixture<HTMLFormElement>(html`
      <form>
        <input id="ord-1" name="ord1" aria-label="First" required />
        <input id="ord-2" name="ord2" aria-label="Second" required />
        <form-summary-unassociated id="unassoc" name="unassoc" aria-label="Unassociated"></form-summary-unassociated>
        <form-summary-unassociated id="throw-form" name="throwForm" aria-label="Throwing form"></form-summary-unassociated>
        <svg id="non-html"></svg>
      </form>
    `);

    const throwFormEl = form.querySelector<FormSummaryUnassociated>('#throw-form')!;
    Object.defineProperty(throwFormEl, 'form', {
      configurable: true,
      get(): never {
        throw new Error('hostile form getter');
      },
    });
    const unassoc = form.querySelector<FormSummaryUnassociated>('#unassoc')!;
    Object.defineProperty(unassoc, 'form', { configurable: true, value: {} });

    const notifications: number[] = [];
    const controller = new FormErrorSummaryController(form, {
      maxControls: 3,
      onChange: (entries) => notifications.push(entries.length),
    });

    // disconnect() and clear() when already empty/disconnected are silent no-ops.
    controller.disconnect();
    controller.clear();
    expect(notifications).to.deep.equal([]);

    // connect() is idempotent on the same ownerDocument.
    controller.connect();
    controller.connect();
    expect(controller.connected).to.equal(true);

    // Live edit while tracked is empty is a no-op.
    const ord1 = form.querySelector<HTMLInputElement>('#ord-1')!;
    const ord2 = form.querySelector<HTMLInputElement>('#ord-2')!;
    ord1.dispatchEvent(new Event('input', { bubbles: true }));
    expect(notifications).to.deep.equal([]);

    // Non-HTML target dispatching invalid inside the form is ignored.
    form.querySelector('svg')!.dispatchEvent(new Event('invalid', { bubbles: false, cancelable: true }));
    expect(controller.count).to.equal(0);

    // Fire invalid in forward DOM order so sort exercises DOCUMENT_POSITION_PRECEDING (return 1),
    // plus unassociated and throwing-form custom elements owned via DOM containment.
    ord1.checkValidity();
    ord2.checkValidity();
    unassoc.dispatchEvent(new CustomEvent('lr-invalid', { bubbles: true, cancelable: true }));
    expect(controller.errors.map((entry) => entry.element.id)).to.deep.equal([
      'ord-1',
      'ord-2',
      'unassoc',
    ]);

    // maxControls cap (3): fourth distinct control is ignored, while re-invalidating an existing
    // control still updates it.
    throwFormEl.dispatchEvent(new CustomEvent('lr-invalid', { bubbles: true, cancelable: true }));
    expect(controller.count).to.equal(3);

    // Removing a tracked element prunes it on the next edit, freeing capacity for throwFormEl.
    ord2.remove();
    unassoc.dispatchEvent(new Event('input', { bubbles: true }));
    expect(controller.errors.map((entry) => entry.element.id)).to.deep.equal(['ord-1', 'unassoc']);

    throwFormEl.dispatchEvent(new CustomEvent('lr-invalid', { bubbles: true, cancelable: true }));
    expect(controller.errors.map((entry) => entry.element.id)).to.deep.equal([
      'ord-1',
      'unassoc',
      'throw-form',
    ]);

    // focusError supports entry objects, raw elements, and rejects invalid numeric indices.
    expect(controller.focusError(-1)).to.equal(false);
    expect(controller.focusError(1.5)).to.equal(false);
    expect(controller.focusError(Number.NaN)).to.equal(false);
    expect(controller.focusError(99)).to.equal(false);
    expect(controller.focusError(controller.errors[0]!)).to.equal(true);
    expect(document.activeElement?.id).to.equal('ord-1');
    ord1.blur();
    expect(controller.focusError(ord1)).to.equal(true);
    expect(document.activeElement?.id).to.equal('ord-1');

    // Adopting into a foreign document ignores stale input and reset until connect() rebinds.
    const foreignDoc = document.implementation.createHTMLDocument('adopted');
    foreignDoc.adoptNode(form);
    ord1.value = 'fixed-before-rebind';
    ord1.dispatchEvent(new Event('input', { bubbles: true }));
    expect(controller.count).to.equal(3);
    form.dispatchEvent(new Event('reset', { cancelable: true }));
    expect(controller.count).to.equal(3);

    // Re-calling connect() on the adopted form detaches old doc tracking and binds the new doc.
    controller.connect();
    expect(controller.connected).to.equal(true);
    form.dispatchEvent(new Event('reset', { cancelable: true }));
    expect(controller.count).to.equal(0);

    controller.disconnect();
    expect(controller.connected).to.equal(false);
  });
});
