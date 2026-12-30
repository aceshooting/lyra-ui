import { expect, fixture, html } from '@open-wc/testing';
import type { LitElement } from 'lit';
import { tag, defineElement } from './prefix.js';
import { FormControlController } from './form-control-controller.js';
import { FormControlCoreController } from './form-control-controller-core.js';
import { LyraElement } from './lyra-element.js';
import { LyraFormControlElement } from './form-control-element.js';
import { VALIDITY_ANCHOR } from './anchored-validity.js';
import { LyraCheckbox } from '../components/lr-checkbox.js';
import '../components/lr-switch.js';
import '../components/lr-radio.js';
import '../components/lr-radio-group.js';
import '../components/lr-checkbox-group.js';
import '../components/lr-select.js';
import '../components/lr-combobox.js';
import '../components/lr-locale-picker.js';
import '../components/lr-token-input.js';
import '../components/lr-slider.js';
import '../components/lr-time-range.js';
import '../components/lr-rubric-form.js';
import '../components/lr-button.js';
import '../components/lr-input.js';
import '../components/lr-rating.js';
import '../components/lr-file-input.js';
import '../components/lr-model-select.js';
import '../components/lr-voice-picker.js';
import '../components/lr-tool-param-form.js';
import '../components/lr-graph-query-builder.js';

interface Control extends LitElement {
  name: string | null;
  disabled: boolean;
  readonly effectiveDisabled: boolean;
  readonly form: HTMLFormElement | null;
  readonly validationMessage: string;
  readonly validity: ValidityState;
  checkValidity(): boolean;
  setCustomValidity(message: string): void;
}

const controls = [
  'checkbox', 'switch', 'radio', 'radio-group', 'checkbox-group', 'select', 'combobox',
  'locale-picker', 'token-input', 'slider', 'time-range', 'rubric-form', 'button',
  'rating', 'file-input', 'model-select', 'voice-picker', 'tool-param-form',
  'graph-query-builder', 'input',
] as const;

for (const name of controls) {
  it(`${name} preserves custom errors, silent validation and synchronous disabled/name state`, async () => {
    const form = await fixture<HTMLFormElement>(html`<form><fieldset></fieldset></form>`);
    const fieldset = form.querySelector('fieldset')!;
    const control = document.createElement(tag(name)) as unknown as Control;
    if (name === 'locale-picker') control.setAttribute('without-flags', '');
    fieldset.append(control);
    await control.updateComplete;
    // The bare range participates in validation but intentionally has no named form value.
    if (name !== 'time-range') {
      control.name = 'entry';
      expect(control.getAttribute('name')).to.equal('entry');
    }
    expect(control.form === form).to.equal(true);
    let aliases = 0;
    control.addEventListener('lr-invalid', (event) => { aliases++; event.preventDefault(); });
    control.setCustomValidity('Review this value');
    expect(control.checkValidity()).to.equal(false);
    expect(aliases).to.equal(1);
    expect(control.matches(':state(user-invalid)')).to.equal(false);
    form.reset();
    expect(control.validationMessage).to.equal('Review this value');
    control.disabled = true;
    expect(control.effectiveDisabled).to.equal(true);
    if (name === 'button') expect(control.matches(':state(disabled)')).to.equal(true);
    expect(control.checkValidity()).to.equal(true);
    fieldset.disabled = true;
    control.disabled = false;
    expect(control.hasAttribute('disabled')).to.equal(false);
    expect(control.effectiveDisabled).to.equal(true);
    expect(control.checkValidity()).to.equal(true);
    fieldset.disabled = false;
    expect(control.effectiveDisabled).to.equal(false);
    control.setAttribute('disabled', '');
    expect(control.effectiveDisabled).to.equal(true);
    control.removeAttribute('disabled');
    expect(control.effectiveDisabled).to.equal(false);
    control.setCustomValidity('');
    expect(control.validity.customError).to.equal(false);
    if (name !== 'time-range') {
      control.name = '';
      expect(control.hasAttribute('name')).to.equal(false);
    }
  });
}

for (const name of controls.filter((entry) => entry !== 'input')) {
  it(`${name} reads the native form surface from the shared base instead of its own copy`, async () => {
    const control = document.createElement(tag(name)) as unknown as Control & { labels: NodeList; getForm(): HTMLFormElement | null };
    if (name === 'locale-picker') control.setAttribute('without-flags', '');
    const form = await fixture<HTMLFormElement>(html`<form></form>`);
    form.append(control);
    await control.updateComplete;
    // Checked controls (`CheckedFormAssociated`) and value controls migrated onto
    // `FormAssociated(LyraElement, ...)` (`select`, `combobox`) inherit the native form surface
    // from their shared mixin instead of `LyraFormControlElement`; either way it comes from a
    // shared base, never from the class itself.
    const mixinBase = ['checkbox', 'switch', 'radio', 'select', 'combobox', 'model-select', 'voice-picker'].includes(name);
    expect(control instanceof LyraFormControlElement).to.equal(!mixinBase);
    const own = Object.getPrototypeOf(control);
    if (mixinBase) {
      for (const member of ['getForm', 'labels', 'validity', 'validationMessage', 'willValidate']) {
        let owner: object | null = own;
        while (owner && !Object.prototype.hasOwnProperty.call(owner, member)) owner = Object.getPrototypeOf(owner);
        expect(owner !== null && owner !== own && owner !== LyraElement.prototype, `${name}.${member} comes from the shared mixin`).to.equal(true);
      }
    }
    for (const member of ['getForm', 'labels', 'validity', 'validationMessage', 'willValidate']) {
      expect(Object.prototype.hasOwnProperty.call(own, member), `${name}.${member}`).to.equal(false);
    }
    expect(control.getForm() === form).to.equal(true);
    expect(control.labels.length).to.equal(0);
    expect(control.validity === (control as unknown as { internals: ElementInternals }).internals.validity).to.equal(true);
  });
}

it('lets the browser reject missing attribute arguments without mutating the control', async () => {
  const control = await fixture<LyraCheckbox>(html`<lr-checkbox></lr-checkbox>`);
  expect(() => Reflect.apply(control.setAttribute, control, ['disabled'])).to.throw(TypeError);
  expect(control.disabled).to.equal(false);
  expect(() => Reflect.apply(control.removeAttribute, control, [])).to.throw(TypeError);
  expect(() => Reflect.apply(control.toggleAttribute, control, [])).to.throw(TypeError);
  // An explicit undefined still counts as a supplied value.
  Reflect.apply(control.setAttribute, control, ['data-value', undefined]);
  expect(control.getAttribute('data-value')).to.equal('undefined');
  control.setAttribute('disabled', '');
  expect(control.effectiveDisabled).to.equal(true);
  control.removeAttribute('disabled');
  expect(control.effectiveDisabled).to.equal(false);
});

it('preserves native toggleAttribute behavior while ignoring disabled-reaction echoes', async () => {
  const control = await fixture<LyraCheckbox>(html`<lr-checkbox required></lr-checkbox>`);
  const internals = control as unknown as { updateValidity(): void };
  const original = internals.updateValidity;
  let updates = 0;
  internals.updateValidity = function () { updates++; original.call(this); };
  try {
    control.toggleAttribute('disabled');
    const disableUpdates = updates;
    expect(control.disabled).to.equal(true);
    expect(disableUpdates).to.equal(1);
    control.toggleAttribute('disabled');
    expect(control.disabled).to.equal(false);
    expect(updates - disableUpdates).to.equal(1);
    expect(control.validity.valueMissing).to.equal(true);
    control.setAttribute('DISABLED', '');
    expect(control.disabled).to.equal(true);
    control.removeAttribute('DISABLED');
    expect(control.disabled).to.equal(false);
    expect(control.effectiveDisabled).to.equal(false);
    expect(control.toggleAttribute('data-example')).to.equal(true);
    expect(control.toggleAttribute('data-example')).to.equal(false);
  } finally {
    internals.updateValidity = original;
  }
});

it('keeps checked defaults and submitted tokens independent through reset', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <lr-checkbox name="accepted" value="yes" checked></lr-checkbox>
  </form>`);
  const checkbox = form.querySelector<LyraCheckbox>(tag('checkbox'))!;
  await checkbox.updateComplete;
  checkbox.checked = false;
  expect(new FormData(form).has('accepted')).to.equal(false);
  checkbox.value = 'confirmed';
  form.reset();
  expect(checkbox.checked).to.equal(true);
  expect(new FormData(form).get('accepted')).to.equal('confirmed');
});

class FallbackCheckbox extends LyraCheckbox {
  override attachInternals(): ElementInternals {
    throw new DOMException('Unavailable', 'NotSupportedError');
  }
}
defineElement('form-core-fallback-checkbox', FallbackCheckbox);

it('constructs safely with unavailable native internals and retains custom validity', async () => {
  const control = await fixture<FallbackCheckbox>(html`<lr-form-core-fallback-checkbox></lr-form-core-fallback-checkbox>`);
  control.setCustomValidity('Review this value');
  expect(control.validity.customError).to.equal(true);
  expect(control.validationMessage).to.equal('Review this value');
  control.formResetCallback();
  expect(control.validationMessage).to.equal('Review this value');
  control.setCustomValidity('');
  expect(control.validity.customError).to.equal(false);
});

class NativeConstraintControl extends LyraElement {
  static formAssociated = true;
  static override properties = { pattern: {} };
  pattern = '.*';
  readonly toggleArgumentCounts: number[] = [];
  override toggleAttribute(...args: Parameters<HTMLElement['toggleAttribute']>): boolean {
    this.toggleArgumentCounts.push(args.length);
    return super.toggleAttribute(...args);
  }
  private readonly validation = new FormControlController(this);
  [VALIDITY_ANCHOR](): HTMLElement | null { return this.renderRoot.querySelector('input'); }
  setCustomValidity(message: string): void { this.validation.setCustomValidity(message); }
  checkValidity(): boolean {
    return this.validation.checkValidity(() => {
      const input = this.renderRoot.querySelector('input')!;
      this.validation.setValidity(
        input.validity.valid ? {} : { patternMismatch: input.validity.patternMismatch },
        input.validationMessage,
      );
    });
  }
  override render() { return html`<input pattern=${this.pattern} value="abc">`; }
}
defineElement('form-core-native-constraint', NativeConstraintControl);

it('flushes changed native constraints before synchronous validation', async () => {
  const control = await fixture<NativeConstraintControl>(html`<lr-form-core-native-constraint></lr-form-core-native-constraint>`);
  expect(control.checkValidity()).to.equal(true);
  control.pattern = '[0-9]+';
  expect(control.checkValidity()).to.equal(false);
  control.pattern = '[a-z]+';
  expect(control.checkValidity()).to.equal(true);
});

it('honors the first legend exception when own disabled state changes', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset disabled>
    <legend><lr-checkbox></lr-checkbox></legend>
    <lr-checkbox></lr-checkbox>
  </fieldset>`);
  const [legend, ordinary] = [...fieldset.querySelectorAll<LyraCheckbox>(tag('checkbox'))];
  await Promise.all([legend!.updateComplete, ordinary!.updateComplete]);
  for (const control of [legend!, ordinary!]) {
    control.disabled = true;
    control.disabled = false;
  }
  expect(legend!.effectiveDisabled).to.equal(false);
  expect(ordinary!.effectiveDisabled).to.equal(true);
});

it('preserves toggleAttribute argument counts through a subclass override', async () => {
  const control = await fixture<NativeConstraintControl>(html`<lr-form-core-native-constraint></lr-form-core-native-constraint>`);
  control.toggleArgumentCounts.length = 0;
  expect(control.toggleAttribute('data-example')).to.equal(true);
  expect(control.toggleAttribute('data-example')).to.equal(false);
  control.toggleAttribute('data-example', undefined);
  control.toggleAttribute('data-example', true);
  expect(control.toggleArgumentCounts).to.deep.equal([1, 1, 2, 2]);
});

it('installs disabled attribute guards on the prototype instead of per-instance closures', async () => {
  const first = await fixture<LyraCheckbox>(html`<lr-checkbox></lr-checkbox>`);
  const second = await fixture<LyraCheckbox>(html`<lr-checkbox></lr-checkbox>`);
  for (const method of ['setAttribute', 'removeAttribute', 'toggleAttribute'] as const) {
    expect(Object.prototype.hasOwnProperty.call(first, method), `first own ${method}`).to.equal(false);
    expect(Object.prototype.hasOwnProperty.call(second, method), `second own ${method}`).to.equal(false);
    expect(first[method] === second[method], `shared prototype ${method}`).to.equal(true);
  }
});

it('guards only instances that own a controller and accepts coercible attribute names', () => {
  class Shared extends HTMLElement {
    addController(): void {}
    removeController(): void {}
    requestUpdate(): void {}
  }
  customElements.define('lr-controller-shared-prototype', Shared);
  const guarded = new Shared();
  const plain = new Shared();
  const bare = Object.assign(document.createElement('lr-controller-never-defined'), { addController() {}, removeController() {}, requestUpdate() {} });
  new FormControlController(guarded as never);
  new FormControlController(bare as never);
  plain.setAttribute('disabled', '');
  plain.removeAttribute('disabled');
  expect(plain.toggleAttribute('disabled')).to.equal(true);
  expect(plain.toggleAttribute('disabled', false)).to.equal(false);
  const name = { toString: () => 'DISABLED' } as unknown as string;
  expect(guarded.toggleAttribute(name)).to.equal(true);
  expect(guarded.hasAttribute('disabled')).to.equal(true);
  expect(Object.hasOwn(bare, 'setAttribute')).to.equal(true);
  bare.setAttribute('disabled', '');
  expect(bare.hasAttribute('disabled')).to.equal(true);
});

it('supports lean FormControlCoreController directly for controls without native form inputs', async () => {
  class BareControl extends LyraElement {
    static formAssociated = true;
    private readonly ctrl = new FormControlCoreController(this);
    setCustomValidity(message: string): void { this.ctrl.setCustomValidity(message); }
    checkValidity(): boolean { return this.ctrl.checkValidity(); }
    reportValidity(): boolean { return this.ctrl.reportValidity(); }
    get validationMessage(): string { return this.ctrl.formInternals.validationMessage; }
    override render() { return html`<button type="button">Act</button>`; }
  }
  const name = tag('form-core-bare-controller');
  if (!customElements.get(name)) customElements.define(name, BareControl);
  const el = await fixture<BareControl>(`<${name}></${name}>`);
  expect(el.checkValidity()).to.equal(true);
  el.setCustomValidity('Blocked');
  expect(el.checkValidity()).to.equal(false);
  expect(el.validationMessage).to.equal('Blocked');
  expect(el.reportValidity()).to.equal(false);
  el.setCustomValidity('');
  expect(el.checkValidity()).to.equal(true);
});
