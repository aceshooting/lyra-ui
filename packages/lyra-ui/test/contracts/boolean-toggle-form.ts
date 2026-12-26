import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import type { LyraElement } from '../../src/internal/lyra-element.js';
import { assertCallsBaseWillUpdate } from './form-lifecycle.js';
import { assertNativeFocusBlurPair } from './native-focus-blur.js';

export type BooleanToggleControl = LyraElement & {
  checked: boolean;
  defaultChecked: boolean;
  disabled: boolean;
  readonly effectiveDisabled: boolean;
  required: boolean;
  name: string | null;
  value: string | null;
  readonly validity: ValidityState;
  checkValidity(): boolean;
  reportValidity(): boolean;
  click(): void;
  focus(): void;
  blur(): void;
};

export interface BooleanToggleFormContractOptions {
  readonly tagName: 'lr-checkbox' | 'lr-switch';
  readonly role: 'checkbox' | 'switch';
  readonly ownerPart: 'checkbox' | 'switch';
  readonly focusPartTokens: readonly string[];
}

export function describeBooleanToggleFormContracts(options: BooleanToggleFormContractOptions): void {
  const { tagName, role, ownerPart, focusPartTokens } = options;

  async function mount(attrs: Record<string, string | boolean> = {}, text = 'Label'): Promise<BooleanToggleControl> {
    const el = document.createElement(tagName) as BooleanToggleControl;
    for (const [key, val] of Object.entries(attrs)) {
      if (val === true) el.setAttribute(key, '');
      else if (typeof val === 'string') el.setAttribute(key, val);
    }
    if (text) el.textContent = text;
    return fixture<BooleanToggleControl>(el);
  }

  async function mountInForm(
    controls: Array<{ attrs?: Record<string, string | boolean>; text?: string }>,
    options?: { fieldset?: boolean; beforeButton?: boolean; submitButton?: boolean },
  ): Promise<HTMLFormElement> {
    const form = document.createElement('form');
    if (options?.beforeButton) {
      const before = document.createElement('button');
      before.type = 'button';
      before.id = 'sentinel';
      before.textContent = 'Before';
      form.append(before);
    }
    const container: HTMLElement = options?.fieldset ? document.createElement('fieldset') : form;
    if (container !== form) form.append(container);
    for (const item of controls) {
      const el = document.createElement(tagName) as BooleanToggleControl;
      for (const [key, val] of Object.entries(item.attrs ?? {})) {
        if (val === true) el.setAttribute(key, '');
        else if (typeof val === 'string') el.setAttribute(key, val);
      }
      if (item.text) el.textContent = item.text;
      container.append(el);
    }
    if (options?.submitButton) {
      const submit = document.createElement('button');
      submit.type = 'submit';
      submit.textContent = 'Submit';
      form.append(submit);
    }
    const mounted = await fixture<HTMLFormElement>(form);
    await Promise.all(
      Array.from(mounted.querySelectorAll<BooleanToggleControl>(tagName), el => el.updateComplete),
    );
    return mounted;
  }

  it(`defaults to unchecked with role="${role}" and aria-checked="false"`, async () => {
    const el = await mount();
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(el.checked).to.be.false;
    expect(base.getAttribute('role')).to.equal(role);
    expect(base.getAttribute('aria-checked')).to.equal('false');
  });

  it('keeps live checked out of the default attribute while updating aria-checked', async () => {
    const el = await mount();
    el.checked = true;
    await el.updateComplete;
    expect(el.hasAttribute('checked')).to.be.false;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.getAttribute('aria-checked')).to.equal('true');
  });

  it('toggles and emits lr-change with detail.checked on click', async () => {
    const el = await mount();
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

    setTimeout(() => base.click());
    let ev = await oneEvent(el, 'lr-change');
    expect(ev.detail.checked).to.be.true;
    expect(el.checked).to.be.true;

    setTimeout(() => base.click());
    ev = await oneEvent(el, 'lr-change');
    expect(ev.detail.checked).to.be.false;
    expect(el.checked).to.be.false;
  });

  it('toggles on Space but not Enter keydown', async () => {
    const el = await mount();
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

    setTimeout(() =>
      base.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })),
    );
    const ev = await oneEvent(el, 'lr-change');
    expect(ev.detail.checked).to.be.true;

    let changes = 0;
    el.addEventListener('lr-change', () => (changes += 1));
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    base.dispatchEvent(enter);
    expect(changes).to.equal(0);
    expect(enter.defaultPrevented).to.be.false;
  });

  it('preventDefault()s the Space keydown so the page does not scroll', async () => {
    const el = await mount();
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const ev = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    base.dispatchEvent(ev);
    expect(ev.defaultPrevented).to.be.true;
  });

  it('ignores click and keydown activation while disabled, and is not focusable', async () => {
    const el = await mount({ disabled: true });
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.getAttribute('tabindex')).to.equal('-1');
    expect(base.getAttribute('aria-disabled')).to.equal('true');

    let fired = false;
    el.addEventListener('lr-change', () => (fired = true));
    base.click();
    base.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(fired).to.be.false;
    expect(el.checked).to.be.false;
  });

  it('is focusable (tabindex 0) when enabled', async () => {
    const el = await mount();
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.getAttribute('tabindex')).to.equal('0');
  });

  it('exposes explicit false aria-required/aria-disabled states by default and aria-required="true" when required', async () => {
    const el = await mount();
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.getAttribute('aria-required')).to.equal('false');
    expect(base.getAttribute('aria-disabled')).to.equal('false');

    const req = await mount({ required: true });
    const reqBase = req.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(reqBase.getAttribute('aria-required')).to.equal('true');
  });

  it('forwards host click() to the internal control, toggling checked, and ignores while disabled', async () => {
    const el = await mount();
    expect(el.checked).to.be.false;
    const event = oneEvent(el, 'lr-change');
    el.click();
    const result = await event;
    expect(result.detail.checked).to.be.true;
    expect(el.checked).to.be.true;

    const disabled = await mount({ disabled: true });
    disabled.click();
    expect(disabled.checked).to.be.false;
  });

  it('forwards focus/blur and relays exactly one native pair, never lr-focus/lr-blur', async () => {
    const el = await mount();
    const nativeEvents: FocusEvent[] = [];
    const aliases: string[] = [];
    el.addEventListener('focus', event => nativeEvents.push(event as FocusEvent));
    el.addEventListener('blur', event => nativeEvents.push(event as FocusEvent));
    el.addEventListener('lr-focus', () => aliases.push('lr-focus'));
    el.addEventListener('lr-blur', () => aliases.push('lr-blur'));

    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')?.split(/\s+/)).to.include.members([...focusPartTokens]);
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    assertNativeFocusBlurPair(el, nativeEvents, aliases);
  });

  it('calls super.willUpdate so a future LyraElement/mixin lifecycle hook stays wired in', async () => {
    await assertCallsBaseWillUpdate(tagName, () => mount());
  });

  it(`forwards host aria-label onto the inner role="${role}" element and preserves empty/absent states`, async () => {
    const named = await mount({ 'aria-label': 'Explicit control name' }, '');
    expect(named.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.getAttribute('aria-label')).to.equal(
      'Explicit control name',
    );

    const unnamed = await mount();
    expect(unnamed.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.hasAttribute('aria-label')).to.be.false;

    const empty = await mount({ 'aria-label': '' }, 'Visible label');
    const emptyBase = empty.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(emptyBase.hasAttribute('aria-label')).to.be.true;
    expect(emptyBase.getAttribute('aria-label')).to.equal('');
  });

  it('un-hides the label part when a slotted text node mutates in place', async () => {
    const el = await mount({}, '');
    const assigned = el.ownerDocument.createTextNode(' ');
    el.append(assigned);
    await new Promise(resolve => setTimeout(resolve, 0));
    await el.updateComplete;
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
    expect(label.hidden).to.be.true;

    assigned.data = 'Updated label';
    await new Promise(resolve => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(label.hidden).to.be.false;
  });

  it('tracks visual label presence through a forwarding slot without exposing its fallback', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const assigned = wrapper.ownerDocument.createTextNode(' ');
    wrapper.append(assigned);
    const root = wrapper.attachShadow({ mode: 'open' });
    root.innerHTML = `<${tagName} aria-label="Explicit host name"><slot><span>Unrendered fallback</span></slot></${tagName}>`;
    const el = root.querySelector(tagName) as BooleanToggleControl;
    await el.updateComplete;
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const settle = async (): Promise<void> => {
      await new Promise(resolve => setTimeout(resolve, 0));
      await el.updateComplete;
    };

    await settle();
    expect(label.hidden, 'an empty assignment suppresses both itself and slot fallback').to.be.true;
    expect(base.getAttribute('aria-label')).to.equal('Explicit host name');

    assigned.data = 'Forwarded label';
    await settle();
    expect(label.hidden).to.be.false;

    assigned.data = ' ';
    await settle();
    expect(label.hidden).to.be.true;

    const visual = wrapper.ownerDocument.createElement('span');
    visual.setAttribute('aria-label', 'Screen-reader override');
    assigned.replaceWith(visual);
    await settle();
    expect(label.hidden, 'an element-only visual such as an icon keeps the wrapper').to.be.false;

    visual.textContent = 'Decorative visual glyph';
    visual.setAttribute('aria-hidden', ' TRUE ');
    await settle();
    expect(label.hidden, 'aria-hidden content can still be intentionally visual').to.be.false;

    visual.removeAttribute('aria-hidden');
    visual.style.display = 'none';
    await settle();
    expect(label.hidden, 'real assigned elements retain visual slot presence').to.be.false;

    visual.style.removeProperty('display');
    visual.hidden = true;
    await settle();
    expect(label.hidden).to.be.false;

    visual.hidden = false;
    await settle();
    expect(label.hidden).to.be.false;
    expect(base.getAttribute('aria-label'), 'consumer host naming remains authoritative').to.equal('Explicit host name');
  });

  it('constructs its label observer in the adopted owner realm', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameWindow = frame.contentWindow!;
    const frameDocument = frame.contentDocument!;
    const observerDescriptor = Object.getOwnPropertyDescriptor(frameWindow, 'MutationObserver');
    const NativeMutationObserver = frameWindow.MutationObserver;
    let constructions = 0;
    let adoptedTarget: BooleanToggleControl | undefined;
    let labelHostObservations = 0;
    class TrackingMutationObserver extends NativeMutationObserver {
      constructor(callback: MutationCallback) {
        super(callback);
        constructions += 1;
      }
      override observe(target: Node, observeOptions?: MutationObserverInit): void {
        if (target === adoptedTarget && observeOptions?.childList && observeOptions.characterData && observeOptions.subtree) {
          labelHostObservations += 1;
        }
        super.observe(target, observeOptions);
      }
    }
    Object.defineProperty(frameWindow, 'MutationObserver', { configurable: true, value: TrackingMutationObserver });
    const el = await mount({}, '');
    const span = document.createElement('span');
    span.textContent = 'Parent label';
    el.append(span);
    await el.updateComplete;
    adoptedTarget = el;
    el.remove();
    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      expect(constructions, 'the base observer and label observer both use the adopted realm').to.be.greaterThan(1);
      expect(labelHostObservations, 'the adopted-realm label observer binds the control host').to.be.greaterThan(0);
      expect(el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!.hidden).to.be.false;
    } finally {
      el.remove();
      if (observerDescriptor) Object.defineProperty(frameWindow, 'MutationObserver', observerDescriptor);
      else Reflect.deleteProperty(frameWindow, 'MutationObserver');
      frame.remove();
    }
  });

  it('participates in a form: submits value under name only when checked, using "on" as default', async () => {
    const form = await mountInForm([{ attrs: { name: 'notify', value: 'yes' }, text: 'Notify me' }]);
    const el = form.querySelector(tagName) as BooleanToggleControl;
    expect(new FormData(form).get('notify')).to.equal(null);

    el.checked = true;
    await el.updateComplete;
    expect(new FormData(form).get('notify')).to.equal('yes');

    el.checked = false;
    await el.updateComplete;
    expect(new FormData(form).get('notify')).to.equal(null);

    const defaultValForm = await mountInForm([{ attrs: { name: 'notify', checked: true }, text: 'Notify me' }]);
    expect(new FormData(defaultValForm).get('notify')).to.equal('on');
  });

  it('updates form value, validity, name, and required state synchronously', async () => {
    const form = await mountInForm([{ attrs: { name: 'notify', value: 'yes', required: true }, text: 'Notify me' }]);
    const el = form.querySelector(tagName) as BooleanToggleControl;
    expect(el.checkValidity()).to.be.false;

    el.checked = true;
    expect(new FormData(form).get('notify')).to.equal('yes');
    expect(el.checkValidity()).to.be.true;

    el.value = 'updated';
    expect(new FormData(form).get('notify')).to.equal('updated');

    el.checked = false;
    expect(new FormData(form).get('notify')).to.equal(null);
    expect(el.checkValidity()).to.be.false;

    el.required = false;
    expect(el.checkValidity()).to.be.true;
    el.required = true;
    expect(el.checkValidity()).to.be.false;

    const nameForm = await mountInForm([{ attrs: { value: 'yes', checked: true }, text: 'Notify me' }]);
    const named = nameForm.querySelector(tagName) as BooleanToggleControl;
    named.name = 'first';
    expect(named.getAttribute('name')).to.equal('first');
    expect(new FormData(nameForm).get('first')).to.equal('yes');
    named.name = 'second';
    const renamed = new FormData(nameForm);
    expect(renamed.has('first')).to.be.false;
    expect(renamed.get('second')).to.equal('yes');
    named.name = '';
    expect(named.hasAttribute('name')).to.be.false;
    expect(named.name).to.equal('');
    expect(new FormData(nameForm).has('second')).to.be.false;
    named.setAttribute('name', 'from-attribute');
    expect(named.name).to.equal('from-attribute');
    expect(new FormData(nameForm).get('from-attribute')).to.equal('yes');
    named.removeAttribute('name');
    expect(named.name).to.equal('');
    expect(new FormData(nameForm).has('from-attribute')).to.be.false;
  });

  it('blocks a required unchecked control from submitting and focuses its inner owner on failure', async () => {
    const form = await mountInForm([{ attrs: { name: 'terms', required: true }, text: 'Agree' }], {
      beforeButton: true,
      submitButton: true,
    });
    const el = form.querySelector(tagName) as BooleanToggleControl;
    const sentinel = form.querySelector<HTMLButtonElement>('#sentinel')!;
    expect(form.reportValidity()).to.be.false;

    sentinel.focus();
    expect(el.reportValidity()).to.be.false;
    expect(document.activeElement?.localName).to.equal(tagName);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')?.split(/\s+/)).to.include.members([...focusPartTokens]);

    let submits = 0;
    form.addEventListener('submit', event => {
      event.preventDefault();
      submits += 1;
    });
    sentinel.focus();
    form.requestSubmit();
    expect(submits).to.equal(0);
    expect(document.activeElement?.localName).to.equal(tagName);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')?.split(/\s+/)).to.include.members([...focusPartTokens]);

    el.checked = true;
    await el.updateComplete;
    expect(form.reportValidity()).to.be.true;
  });

  it('applies and removes explicit disabled form state synchronously and bars constraint validation while disabled', async () => {
    const form = await mountInForm([
      { attrs: { id: 'submitted', name: 'notify', value: 'yes', checked: true }, text: 'Notify me' },
      { attrs: { id: 'invalid', name: 'terms', required: true }, text: 'Agree' },
    ]);
    const submitted = form.querySelector<BooleanToggleControl>('#submitted')!;
    const invalid = form.querySelector<BooleanToggleControl>('#invalid')!;

    expect(new FormData(form).get('notify')).to.equal('yes');
    expect(invalid.checkValidity()).to.be.false;

    submitted.disabled = true;
    invalid.disabled = true;
    expect(submitted.hasAttribute('disabled')).to.be.true;
    expect(invalid.hasAttribute('disabled')).to.be.true;
    expect(new FormData(form).has('notify')).to.be.false;
    expect(invalid.validity.valueMissing).to.be.false;
    expect(invalid.checkValidity()).to.be.true;

    submitted.disabled = false;
    invalid.disabled = false;
    expect(submitted.hasAttribute('disabled')).to.be.false;
    expect(invalid.hasAttribute('disabled')).to.be.false;
    expect(new FormData(form).get('notify')).to.equal('yes');
    expect(invalid.validity.valueMissing).to.be.true;
    expect(invalid.checkValidity()).to.be.false;
  });

  it('restores declared default checked state on form.reset() and does not freeze pre-connect assignments', async () => {
    const declaredForm = await mountInForm([
      { attrs: { name: 'notify', value: 'yes', checked: true, required: true }, text: 'Notify me' },
    ]);
    const declared = declaredForm.querySelector(tagName) as BooleanToggleControl;
    expect(declared.checked).to.be.true;
    declared.checked = false;
    await declared.updateComplete;
    expect(declared.checked).to.be.false;
    expect(new FormData(declaredForm).get('notify')).to.equal(null);
    expect(declared.checkValidity()).to.be.false;

    declaredForm.reset();
    expect(declared.checked, 'reset must restore the declared default, not blank/false').to.be.true;
    expect(new FormData(declaredForm).get('notify')).to.equal('yes');
    expect(declared.checkValidity()).to.be.true;

    const bareForm = await mountInForm([{ attrs: { name: 'notify' }, text: 'Notify me' }]);
    const bare = bareForm.querySelector(tagName) as BooleanToggleControl;
    bare.checked = true;
    await bare.updateComplete;
    expect(new FormData(bareForm).get('notify')).to.equal('on');
    bareForm.reset();
    expect(bare.checked).to.be.false;
    expect(new FormData(bareForm).get('notify')).to.equal(null);

    const preForm = document.createElement('form');
    const preEl = document.createElement(tagName) as BooleanToggleControl;
    preEl.checked = true;
    preForm.append(preEl);
    document.body.append(preForm);
    try {
      await preEl.updateComplete;
      preForm.reset();
      expect(preEl.checked).to.be.false;
    } finally {
      preForm.remove();
    }
  });

  it('temporarily disables through a fieldset without overwriting the author disabled state', async () => {
    const form = await mountInForm(
      [
        { attrs: { name: 'notify', value: 'yes', checked: true }, text: 'Notify me' },
        { attrs: { name: 'always-disabled', value: 'yes', checked: true, disabled: true }, text: 'Always disabled' },
      ],
      { fieldset: true },
    );
    const el = form.querySelector(tagName) as BooleanToggleControl;
    const explicitlyDisabled = form.querySelector<BooleanToggleControl>('[name="always-disabled"]')!;
    const fieldset = form.querySelector('fieldset')!;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

    expect(el.disabled).to.be.false;
    expect(el.effectiveDisabled).to.be.false;
    expect(new FormData(form).get('notify')).to.equal('yes');

    fieldset.disabled = true;
    await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
    expect(el.disabled, 'fieldset state must not mutate the public property').to.be.false;
    expect(el.hasAttribute('disabled')).to.be.false;
    expect(el.effectiveDisabled).to.be.true;
    expect(base.getAttribute('tabindex')).to.equal('-1');
    expect(base.getAttribute('aria-disabled')).to.equal('true');
    expect(getComputedStyle(base).cursor).to.equal('not-allowed');
    expect(new FormData(form).get('notify')).to.equal(null);

    base.click();
    expect(el.checked, 'inherited disabled state blocks activation').to.be.true;

    fieldset.disabled = false;
    await Promise.all([el.updateComplete, explicitlyDisabled.updateComplete]);
    expect(el.disabled).to.be.false;
    expect(el.effectiveDisabled).to.be.false;
    expect(base.getAttribute('tabindex')).to.equal('0');
    expect(base.getAttribute('aria-disabled')).to.equal('false');
    expect(new FormData(form).get('notify')).to.equal('yes');

    expect(explicitlyDisabled.disabled, 'an explicit disabled state survives the fieldset cycle').to.be.true;
    expect(explicitlyDisabled.effectiveDisabled).to.be.true;
    expect(new FormData(form).get('always-disabled')).to.equal(null);
  });

  it('exposes checkValidity()/reportValidity() through ElementInternals', async () => {
    const el = await mount({ required: true });
    expect(el.checkValidity(), 'required and unchecked is invalid').to.be.false;
    expect(el.reportValidity()).to.be.false;
    el.checked = true;
    await el.updateComplete;
    expect(el.checkValidity()).to.be.true;
    expect(el.reportValidity()).to.be.true;
  });

  it(`exposes the row wrapper holding the ${ownerPart} owner and label, and lets ::part(row) stretch`, async () => {
    const el = await mount({}, 'Row label');
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="row"]');
    expect(row !== null, 'the row wrapper carries a part of its own').to.equal(true);
    const owner = el.shadowRoot!.querySelector<HTMLElement>(`[part~="${ownerPart}"]`)!;
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
    expect(owner.parentElement === row, `the ${ownerPart} owner is a child of the row`).to.be.true;
    expect(label.parentElement === row, 'the label is a child of the same row').to.be.true;

    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 300px"></div>`);
    const style = document.createElement('style');
    style.textContent = `${tagName}::part(row) { display: flex; inline-size: 100%; justify-content: space-between; }`;
    const stretched = document.createElement(tagName) as BooleanToggleControl;
    stretched.style.display = 'block';
    stretched.textContent = 'Stretched label';
    wrapper.append(style, stretched);
    await stretched.updateComplete;
    expect(stretched.shadowRoot!.querySelector<HTMLElement>('[part~="row"]')!.getBoundingClientRect().width).to.be.closeTo(
      300,
      1,
    );
  });
}
