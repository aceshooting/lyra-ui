import { fixture, expect, html } from '@open-wc/testing';
import { LyraElement } from './lyra-element.js';
import { CheckedFormAssociated, createStringArrayFormDataState, FormAssociated, stringFormValueAdapter } from './form-associated.js';
import { isEmptyFormValue } from '../utilities/form-associated.js';
import { tag } from './prefix.js';
import { registerLyraLocale } from './localization-runtime.js';
import '../components/lr-textarea.js';
import '../components/lr-checkbox.js';
import '../components/lr-select.js';
import '../components/lr-rating.js';
import { Ctl, ReadonlyCtl, NativeCtl, DateCtl, TagsCtl, ObjectCtl, MinimalAdapterCtl, supportsCustomStates } from '../../test/form-associated-fixtures.js';

customElements.define(tag('demo-ctl'), Ctl);

customElements.define(tag('demo-readonly-ctl'), ReadonlyCtl);

customElements.define(tag('demo-native-ctl'), NativeCtl);

customElements.define(tag('demo-date-ctl'), DateCtl);

customElements.define(tag('demo-tags-ctl'), TagsCtl);

customElements.define(tag('demo-object-ctl'), ObjectCtl);

customElements.define(tag('demo-minimal-adapter-ctl'), MinimalAdapterCtl);

// A control whose value is a `Date` or a `string[]` must get EVERY guarantee the string control
// has, from the same one implementation -- that is the whole point of parameterising the mixin
// rather than hand-rolling `ElementInternals` a nineteenth time. Each block below re-asserts a
// specific guarantee named in the mixin's own contract.
describe('a non-string value type through the same mixin', () => {
  describe('Date-valued', () => {
    it('parses the reflected `value` attribute into the reset default and submits the serialized form', async () => {
      const form = await fixture<HTMLFormElement>(html`
        <form><lr-demo-date-ctl name="due" value="2026-01-02T03:04:05.000Z"></lr-demo-date-ctl></form>
      `);
      const ctl = form.querySelector('lr-demo-date-ctl') as unknown as DateCtl;

      expect(ctl.defaultValue?.toISOString()).to.equal('2026-01-02T03:04:05.000Z');
      expect(ctl.value?.toISOString()).to.equal('2026-01-02T03:04:05.000Z');
      expect(new FormData(form).get('due')).to.equal('2026-01-02T03:04:05.000Z');
    });

    it('restores the constructed default on form.reset(), and keeps a dirty live value until then', async () => {
      const form = await fixture<HTMLFormElement>(html`
        <form><lr-demo-date-ctl name="due" value="2026-01-02T03:04:05.000Z"></lr-demo-date-ctl></form>
      `);
      const ctl = form.querySelector('lr-demo-date-ctl') as unknown as DateCtl;

      ctl.value = new Date('2030-06-07T08:09:10.000Z');
      expect(new FormData(form).get('due')).to.equal('2030-06-07T08:09:10.000Z');

      // A default change must not overwrite a dirty live value (the string case's rule, unchanged).
      ctl.defaultValue = new Date('2027-02-03T00:00:00.000Z');
      expect((ctl as unknown as HTMLElement).getAttribute('value')).to.equal('2027-02-03T00:00:00.000Z');
      expect(ctl.value?.toISOString()).to.equal('2030-06-07T08:09:10.000Z');

      form.reset();
      expect(ctl.value?.toISOString()).to.equal('2027-02-03T00:00:00.000Z');
    });

    it('reports valueMissing from the adapter`s emptiness, never from `=== ""`', async () => {
      const ctl = (await fixture(html`<lr-demo-date-ctl required></lr-demo-date-ctl>`)) as unknown as DateCtl;
      expect(ctl.value).to.equal(null);
      expect(ctl.validity.valueMissing, 'valueMissing while unset').to.be.true;
      expect(ctl.validationMessage).to.equal('This field is required.');

      ctl.value = new Date('2026-01-02T03:04:05.000Z');
      expect(ctl.validity.valueMissing, 'valueMissing once filled').to.be.false;
      expect(ctl.checkValidity()).to.be.true;

      // A null assignment falls back to the adapter's empty value, exactly as `next ?? ''` does.
      ctl.value = null;
      expect(ctl.value).to.equal(null);
      expect(ctl.validity.valueMissing, 'valueMissing once cleared again').to.be.true;
    });

    it('omits the control from FormData entirely when its empty value serializes to null', async () => {
      const form = await fixture<HTMLFormElement>(html`
        <form><lr-demo-date-ctl name="due"></lr-demo-date-ctl></form>
      `);
      expect(new FormData(form).has('due')).to.be.false;
    });

    it('keeps the barred-validation short-circuit and the synchronous `disabled`/`required` accessors', async () => {
      const form = await fixture<HTMLFormElement>(html`
        <form><lr-demo-date-ctl name="due" required></lr-demo-date-ctl></form>
      `);
      const ctl = form.querySelector('lr-demo-date-ctl') as unknown as DateCtl;
      const host = ctl as unknown as HTMLElement;
      expect(ctl.checkValidity(), 'invalid to begin with').to.be.false;

      ctl.disabled = true;
      expect(host.hasAttribute('disabled'), 'disabled reflected synchronously').to.be.true;
      expect(ctl.validity.valueMissing, 'valueMissing while barred').to.be.false;
      expect(ctl.checkValidity(), 'checkValidity() while barred').to.be.true;

      ctl.disabled = false;
      expect(ctl.checkValidity(), 'invalid again once unbarred').to.be.false;
      ctl.required = false;
      expect(ctl.checkValidity(), 'valid once optional, with no await').to.be.true;
    });

    it('restores a serialized state through the adapter, and survives setCustomValidity across a reset', async () => {
      const form = await fixture<HTMLFormElement>(html`
        <form><lr-demo-date-ctl name="due" value="2026-01-02T03:04:05.000Z"></lr-demo-date-ctl></form>
      `);
      const ctl = form.querySelector('lr-demo-date-ctl') as unknown as DateCtl & {
        formStateRestoreCallback(state: string | File | FormData | null, reason: 'restore'): void;
      };

      ctl.formStateRestoreCallback('2031-12-25T00:00:00.000Z', 'restore');
      expect(ctl.value?.toISOString()).to.equal('2031-12-25T00:00:00.000Z');

      ctl.setCustomValidity('Rejected by the server.');
      form.reset();
      expect(ctl.value?.toISOString(), 'reset restores the default').to.equal('2026-01-02T03:04:05.000Z');
      expect(ctl.validity.customError, 'the custom error survives a reset').to.be.true;
      expect(ctl.validationMessage).to.equal('Rejected by the server.');

      ctl.setCustomValidity('');
      expect(ctl.validity.valid).to.be.true;
    });
  });

  describe('string[]-valued', () => {
    it('treats an empty array as missing for `required`, and a populated one as present', async () => {
      const ctl = (await fixture(html`<lr-demo-tags-ctl required></lr-demo-tags-ctl>`)) as unknown as TagsCtl;
      expect(ctl.value.length).to.equal(0);
      expect(ctl.validity.valueMissing, 'valueMissing while empty').to.be.true;
      expect(ctl.validationMessage).to.equal('This field is required.');

      ctl.value = ['alpha', 'beta'];
      expect(ctl.validity.valueMissing, 'valueMissing once populated').to.be.false;
      expect(ctl.checkValidity()).to.be.true;

      ctl.value = [];
      expect(ctl.validity.valueMissing, 'valueMissing once emptied again').to.be.true;
    });

    it('round-trips through the `value` attribute and submits one entry keyed by `name`', async () => {
      const form = await fixture<HTMLFormElement>(html`
        <form><lr-demo-tags-ctl name="tags" value="alpha,beta"></lr-demo-tags-ctl></form>
      `);
      const ctl = form.querySelector('lr-demo-tags-ctl') as unknown as TagsCtl;
      expect([...ctl.defaultValue]).to.deep.equal(['alpha', 'beta']);
      expect([...ctl.value]).to.deep.equal(['alpha', 'beta']);
      expect(new FormData(form).get('tags')).to.equal('alpha,beta');

      ctl.value = ['gamma'];
      expect(new FormData(form).get('tags')).to.equal('gamma');

      form.reset();
      expect([...ctl.value]).to.deep.equal(['alpha', 'beta']);
    });

    it('restores from the FormData state shape `toFormState` persisted, not from the submission entry', async () => {
      const ctl = (await fixture(html`<lr-demo-tags-ctl name="tags"></lr-demo-tags-ctl>`)) as unknown as TagsCtl & {
        formStateRestoreCallback(state: string | File | FormData | null, reason: 'restore'): void;
      };
      ctl.formStateRestoreCallback(createStringArrayFormDataState('value', ['one', 'two']), 'restore');
      expect([...ctl.value]).to.deep.equal(['one', 'two']);

      // A wrongly-shaped state fails closed to the empty value rather than throwing.
      ctl.formStateRestoreCallback('not-a-form-data', 'restore');
      expect([...ctl.value]).to.deep.equal([]);
    });

    it('removes the `value` attribute when the default serializes to null instead of writing an empty one', async () => {
      const ctl = (await fixture(
        html`<lr-demo-tags-ctl value="alpha"></lr-demo-tags-ctl>`,
      )) as unknown as TagsCtl;
      const host = ctl as unknown as HTMLElement;
      expect(host.getAttribute('value')).to.equal('alpha');
      ctl.defaultValue = [];
      expect(host.hasAttribute('value')).to.be.false;
      expect([...ctl.defaultValue]).to.deep.equal([]);
    });

    it('publishes the same validity custom states, gated on the same interaction signal', async function () {
      if (!supportsCustomStates) this.skip();
      const ctl = (await fixture(html`<lr-demo-tags-ctl required></lr-demo-tags-ctl>`)) as unknown as TagsCtl;
      const host = ctl as unknown as HTMLElement;
      expect(ctl.internals.states.has('required')).to.be.true;
      expect(ctl.internals.states.has('invalid')).to.be.true;
      expect(ctl.internals.states.has('user-invalid'), 'pristine control').to.be.false;

      host.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      expect(ctl.internals.states.has('user-invalid')).to.be.true;

      ctl.value = ['alpha'];
      expect(ctl.internals.states.has('user-valid')).to.be.true;
      expect(ctl.internals.states.has('user-invalid')).to.be.false;
    });
  });

  it('never mutates the shared empty value across instances', async () => {
    const first = (await fixture(html`<lr-demo-tags-ctl></lr-demo-tags-ctl>`)) as unknown as TagsCtl;
    const second = (await fixture(html`<lr-demo-tags-ctl></lr-demo-tags-ctl>`)) as unknown as TagsCtl;
    first.value = ['alpha'];
    expect([...second.value], 'the second instance still starts empty').to.deep.equal([]);
  });
});

describe('the default (string) adapter', () => {
  it('states the exact behaviour the mixin shipped with, so the default path stays a no-op', () => {
    expect(stringFormValueAdapter.empty).to.equal('');
    expect(stringFormValueAdapter.toFormValue('hello')).to.equal('hello');
    expect(stringFormValueAdapter.isEmpty('')).to.be.true;
    expect(stringFormValueAdapter.isEmpty('0')).to.be.false;
    expect(stringFormValueAdapter.fromAttribute('hello')).to.equal('hello');
    expect(stringFormValueAdapter.toAttribute('')).to.equal('');
    expect(stringFormValueAdapter.fromFormState('hello')).to.equal('hello');
    expect(stringFormValueAdapter.fromFormState(null)).to.equal('');
    expect(stringFormValueAdapter.fromFormState(new FormData())).to.equal('');
  });

  it('is what an adapter-less mixin application still uses -- the string control is unchanged', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-demo-ctl name="x" required></lr-demo-ctl></form>`);
    const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
    // Present as "" from construction (the native-<input> guarantee), and missing for `required`.
    expect(new FormData(form).get('x')).to.equal('');
    expect(ctl.validity.valueMissing).to.be.true;
    ctl.value = '0';
    expect(ctl.validity.valueMissing, '"0" is a real value, not emptiness').to.be.false;
  });
});

describe('isEmptyFormValue()', () => {
  it('answers emptiness for the value shapes a form control actually carries', () => {
    expect(isEmptyFormValue(null), 'null').to.be.true;
    expect(isEmptyFormValue(undefined), 'undefined').to.be.true;
    expect(isEmptyFormValue(''), 'empty string').to.be.true;
    expect(isEmptyFormValue([]), 'empty array').to.be.true;
    expect(isEmptyFormValue({}), 'empty plain object').to.be.true;
    expect(isEmptyFormValue(Object.create(null)), 'empty null-prototype object').to.be.true;

    expect(isEmptyFormValue('x'), 'non-empty string').to.be.false;
    expect(isEmptyFormValue(['x']), 'non-empty array').to.be.false;
    expect(isEmptyFormValue({ a: 1 }), 'non-empty plain object').to.be.false;
    const nullPrototypeValue = Object.create(null) as Record<string, unknown>;
    nullPrototypeValue['answer'] = 42;
    expect(isEmptyFormValue(nullPrototypeValue), 'non-empty null-prototype object').to.be.false;
    // A real value, however falsy or however key-less: `0`/`false` are choices a user made, and
    // `Object.keys()` reports 0 for a populated FormData/Map/Set, so those are never key-counted.
    expect(isEmptyFormValue(0), 'zero').to.be.false;
    expect(isEmptyFormValue(false), 'false').to.be.false;
    expect(isEmptyFormValue(new Date(0)), 'the epoch Date').to.be.false;
    const populated = new FormData();
    populated.append('a', '1');
    expect(isEmptyFormValue(populated), 'a populated FormData').to.be.false;
    expect(isEmptyFormValue(new FormData()), 'an empty FormData is not key-counted').to.be.false;
    expect(isEmptyFormValue(new Map([['a', 1]])), 'a populated Map').to.be.false;
  });

  it('recognizes foreign-realm plain objects without key-counting class instances', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameWindow = frame.contentWindow!;
      const empty = frameWindow.JSON.parse('{}') as Record<string, unknown>;
      const populated = frameWindow.JSON.parse('{"answer":42}') as Record<string, unknown>;
      const ForeignValue = frameWindow.Function('return class Value {}')() as new () => object;
      expect(Object.getPrototypeOf(empty) === Object.prototype, 'not the ambient Object prototype').to.be.false;
      expect(isEmptyFormValue(empty), 'foreign empty plain object').to.be.true;
      expect(isEmptyFormValue(populated), 'foreign populated plain object').to.be.false;
      expect(isEmptyFormValue(new ForeignValue()), 'foreign class instance').to.be.false;
    } finally {
      frame.remove();
    }
  });

  it('treats values with hostile array-length, prototype, or own-key reflection as non-empty', () => {
    const hostileArray = new Proxy([], {
      get(target, property, receiver) {
        if (property === 'length') throw new Error('length trap');
        return Reflect.get(target, property, receiver);
      },
    });
    const hostilePrototype = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error('prototype trap');
        },
      },
    );
    const hostileOwnKeys = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('ownKeys trap');
        },
      },
    );

    expect(() => isEmptyFormValue(hostileArray)).to.not.throw();
    expect(() => isEmptyFormValue(hostilePrototype)).to.not.throw();
    expect(() => isEmptyFormValue(hostileOwnKeys)).to.not.throw();
    expect(isEmptyFormValue(hostileArray), 'uninspectable array').to.be.false;
    expect(isEmptyFormValue(hostilePrototype), 'uninspectable prototype').to.be.false;
    expect(isEmptyFormValue(hostileOwnKeys), 'uninspectable own keys').to.be.false;
  });

  it('keeps required mixin validity operational when its default emptiness adapter sees a hostile value', async () => {
    const control = (await fixture(
      html`<lr-demo-object-ctl required></lr-demo-object-ctl>`,
    )) as unknown as ObjectCtl;
    const hostile = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error('prototype trap');
        },
      },
    );

    expect(() => {
      control.value = hostile;
    }).to.not.throw();
    expect(control.validity.valueMissing).to.be.false;
    expect(control.checkValidity()).to.be.true;
  });
});

describe('module side effects', () => {
  it('installs the external-label bridge when the mixin is applied, not when the module is imported', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const frameWindow = frame.contentWindow!;
      const frameDocument = frame.contentDocument!;
      const moduleUrl = (path: string) => JSON.stringify(new URL(path, import.meta.url).href);
      const outcome = new Promise<{ afterImport?: boolean; afterMixin?: boolean; error?: string }>((resolve) => {
        frameWindow.addEventListener('message', (event) => resolve(event.data), { once: true });
      });
      const script = frameDocument.createElement('script');
      script.type = 'module';
      // A fresh realm evaluates its own module instances, so this probe sees exactly what importing
      // the module does on its own, independent of everything this test page already imported.
      script.textContent = `
        try {
          const [{ LyraElement }, formAssociated, { ExternalLabelController }] = await Promise.all([
            import(${moduleUrl('./lyra-element.ts')}),
            import(${moduleUrl('./form-associated.ts')}),
            import(${moduleUrl('./form-control-labels.ts')}),
          ]);
          const bridged = (name) => {
            class Probe extends LyraElement {
              static formAssociated = true;
            }
            let installed = false;
            const addController = Probe.prototype.addController;
            Probe.prototype.addController = function (controller) {
              if (controller instanceof ExternalLabelController) installed = true;
              return addController.call(this, controller);
            };
            customElements.define(name, Probe);
            document.createElement(name);
            return installed;
          };
          const afterImport = bridged('lr-label-side-effect-import');
          formAssociated.FormAssociated(LyraElement);
          const afterMixin = bridged('lr-label-side-effect-mixin');
          postMessage({ afterImport, afterMixin }, '*');
        } catch (error) {
          postMessage({ error: String(error) }, '*');
        }
      `;
      frameDocument.head.append(script);
      const { afterImport, afterMixin, error } = await outcome;
      expect(error).to.equal(undefined);
      expect(afterImport, 'importing the module installs nothing').to.equal(false);
      expect(afterMixin, 'applying the mixin installs the bridge').to.equal(true);
    } finally {
      frame.remove();
    }
  });
});

describe('CheckedFormAssociated', () => {
  class Chk extends CheckedFormAssociated(LyraElement) {
    override render() {
      return html``;
    }
  }
  customElements.define(tag('demo-chk'), Chk);

  const mount = async (markup: ReturnType<typeof html>) => {
    const form = (await fixture(html`<form>${markup}</form>`)) as HTMLFormElement;
    return { form, el: form.querySelector(tag('demo-chk')) as Chk };
  };

  it('submits value only while checked, tracking later value writes', async () => {
    const { form, el } = await mount(html`<lr-demo-chk name="c"></lr-demo-chk>`);
    expect(new FormData(form).has('c')).to.equal(false);
    el.checked = true;
    expect(new FormData(form).get('c')).to.equal('on');
    el.value = 'yes';
    expect(new FormData(form).get('c')).to.equal('yes');
    el.checked = false;
    expect(new FormData(form).has('c')).to.equal(false);
  });

  it('treats required as must-be-checked', async () => {
    const { el } = await mount(html`<lr-demo-chk name="c" required></lr-demo-chk>`);
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.valueMissing).to.equal(true);
    el.checked = true;
    expect(el.checkValidity()).to.equal(true);
  });

  it('resets to the checked attribute, keeping a dirty value independent of defaults', async () => {
    const { form, el } = await mount(html`<lr-demo-chk name="c" checked></lr-demo-chk>`);
    expect(el.checked).to.equal(true);
    expect(el.defaultChecked).to.equal(true);
    el.checked = false;
    el.defaultChecked = false;
    expect(el.checked, 'a dirty live state survives a default change').to.equal(false);
    el.defaultChecked = true;
    form.reset();
    expect(el.checked).to.equal(true);
    expect(el.hasAttribute('checked')).to.equal(true);
  });

  it('restores checked from form state and a dirty-free default follows the attribute', async () => {
    const { el } = await mount(html`<lr-demo-chk name="c"></lr-demo-chk>`);
    el.formStateRestoreCallback('checked', 'restore');
    expect(el.checked).to.equal(true);
    el.formStateRestoreCallback('unchecked', 'restore');
    expect(el.checked).to.equal(false);
    const fresh = (await fixture(html`<lr-demo-chk></lr-demo-chk>`)) as Chk;
    fresh.defaultChecked = true;
    expect(fresh.checked, 'an untouched control follows its default').to.equal(true);
  });

  it('does not mark a disabled or readonly control interacted when reportValidity() runs', async () => {
    const ctl = (await fixture(html`<lr-demo-ctl required disabled></lr-demo-ctl>`)) as unknown as Ctl & {
      disabled: boolean;
    };
    const host = ctl as unknown as HTMLElement;
    expect(ctl.reportValidity()).to.equal(true);
    ctl.disabled = false;
    expect(host.matches(':state(user-invalid)')).to.equal(false);
    expect(ctl.reportValidity()).to.equal(false);
    expect(host.matches(':state(user-invalid)')).to.equal(true);
  });

  it('guards synchronous attribute reflection against setter re-entry and invokes valueWritten once with the true previous value', async () => {
    const writes: string[] = [];
    class SpyChk extends CheckedFormAssociated(LyraElement) {
      override render() {
        return html``;
      }
      protected override valueWritten(previous: string): void {
        writes.push(previous);
      }
    }
    const spyTag = tag('demo-chk-reentry-spy');
    if (!customElements.get(spyTag)) customElements.define(spyTag, SpyChk);

    const el = (await fixture(html`<lr-demo-chk-reentry-spy></lr-demo-chk-reentry-spy>`)) as SpyChk;
    await el.updateComplete;
    writes.length = 0;

    el.value = 'yes';
    expect(writes).to.deep.equal(['on']);
    expect(el.getAttribute('value')).to.equal('yes');

    el.value = null;
    expect(writes).to.deep.equal(['on', 'yes']);
    expect(el.hasAttribute('value')).to.equal(false);
    expect(el.value).to.equal('on');
    await el.updateComplete;
    expect(el.hasAttribute('value'), 'queued update does not re-reflect cleared value').to.equal(false);

    el.setAttribute('value', 'from-attr');
    expect(writes).to.deep.equal(['on', 'yes', 'on']);
  });

  it('guards name, disabled, and required synchronous reflection against re-entry and skips redundant async reflection', async () => {
    const ctl = (await fixture(html`<lr-demo-ctl></lr-demo-ctl>`)) as unknown as Ctl;
    const host = ctl as unknown as HTMLElement;
    await ctl.updateComplete;

    const calls: Array<{ name: PropertyKey | undefined; oldValue: unknown; reflect: boolean | undefined }> = [];
    const originalRequestUpdate = ctl.requestUpdate.bind(ctl);
    (ctl as unknown as { requestUpdate: typeof originalRequestUpdate }).requestUpdate = (
      name,
      oldValue,
      options,
    ) => {
      calls.push({ name, oldValue, reflect: options?.reflect });
      return originalRequestUpdate(name, oldValue, options);
    };

    ctl.name = 'alpha';
    ctl.disabled = true;
    ctl.required = true;
    expect(calls).to.deep.equal([
      { name: 'name', oldValue: '', reflect: false },
      { name: 'disabled', oldValue: false, reflect: false },
      { name: 'required', oldValue: false, reflect: false },
    ]);

    let asyncAttrWrites = 0;
    const origSet = host.setAttribute.bind(host);
    const origRemove = host.removeAttribute.bind(host);
    const origToggle = host.toggleAttribute.bind(host);
    host.setAttribute = (...args) => { asyncAttrWrites += 1; return origSet(...args); };
    host.removeAttribute = (...args) => { asyncAttrWrites += 1; return origRemove(...args); };
    host.toggleAttribute = (...args) => { asyncAttrWrites += 1; return origToggle(...args); };
    try {
      await ctl.updateComplete;
      expect(asyncAttrWrites, 'no second reflection during update()').to.equal(0);
    } finally {
      host.setAttribute = origSet;
      host.removeAttribute = origRemove;
      host.toggleAttribute = origToggle;
    }
  });

  it('does not mark a control interacted when focus moves between slotted children and its shadow field', async function () {
    if (!supportsCustomStates) this.skip();
    class SlottedFieldCtl extends FormAssociated(LyraElement) {
      override render() {
        return html`<slot name="prefix"></slot><slot name="start"></slot><input part="input" />`;
      }
    }
    const slottedTag = tag('demo-slotted-focus-ctl');
    if (!customElements.get(slottedTag)) customElements.define(slottedTag, SlottedFieldCtl);

    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-demo-slotted-focus-ctl required>
        <button id="prefix-btn" slot="prefix" type="button">Prefix</button>
        <button id="start-btn" slot="start" type="button">Start</button>
      </lr-demo-slotted-focus-ctl>
      <button id="outside-btn" type="button">Outside</button>
    </div>`);
    const ctl = wrapper.querySelector(slottedTag) as SlottedFieldCtl;
    await ctl.updateComplete;
    const prefixBtn = wrapper.querySelector<HTMLButtonElement>('#prefix-btn')!;
    const startBtn = wrapper.querySelector<HTMLButtonElement>('#start-btn')!;
    const outsideBtn = wrapper.querySelector<HTMLButtonElement>('#outside-btn')!;
    const innerInput = ctl.shadowRoot!.querySelector<HTMLInputElement>('input')!;

    prefixBtn.focus();
    innerInput.focus();
    expect(ctl.internals.states.has('user-invalid'), 'slotted prefix to shadow input stays pristine').to.equal(false);

    startBtn.focus();
    expect(ctl.internals.states.has('user-invalid'), 'shadow input to slotted start stays pristine').to.equal(false);

    innerInput.focus();
    expect(ctl.internals.states.has('user-invalid'), 'slotted start to shadow input stays pristine').to.equal(false);

    outsideBtn.focus();
    expect(ctl.internals.states.has('user-invalid'), 'leaving the control marks interaction').to.equal(true);
  });
});

describe('required message localization', () => {
  before(() => registerLyraLocale('x-form-required', { fieldRequired: 'Champ obligatoire' }));

  it('follows an element locale set as a property', async () => {
    for (const name of [tag('demo-ctl'), tag('textarea')]) {
      const el = await fixture<HTMLElement & { required: boolean; value: string; locale: string; validationMessage: string }>(
        `<${name} required${name === tag('textarea') ? ' label="Field"' : ''}></${name}>`);
      el.locale = 'x-form-required';
      (el as unknown as { updateValidity(): void }).updateValidity();
      expect(el.validationMessage, name).to.equal('Champ obligatoire');
    }
  });

  it('answers a catalog with a blank message in English', async () => {
    registerLyraLocale('x-form-blank', { fieldRequired: ' ' });
    const name = tag('demo-ctl');
    const el = await fixture<HTMLElement & { locale: string; validationMessage: string }>(`<${name} required></${name}>`);
    el.locale = 'x-form-blank';
    (el as unknown as { updateValidity(): void }).updateValidity();
    expect(el.validationMessage).to.equal('This field is required.');
  });

  it('falls back to the English message, never the key, for a control without its own catalog entry', async () => {
    const el = await fixture<Ctl & { required: boolean; value: string }>(`<${tag('demo-ctl')} required></${tag('demo-ctl')}>`);
    el.value = '';
    expect((el as unknown as { validationMessage: string }).validationMessage).to.equal('This field is required.');
  });
});
