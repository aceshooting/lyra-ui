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
