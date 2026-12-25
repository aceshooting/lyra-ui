import { fixture, expect, html } from '@open-wc/testing';
import { LyraElement } from './lyra-element.js';
import { readStringArrayFormDataState } from './form-associated.js';
import { tag } from './prefix.js';
import '../components/lr-textarea.js';
import '../components/lr-checkbox.js';
import '../components/lr-checkbox-group.js';
import '../components/lr-select.js';
import '../components/lr-rating.js';
import '../components/lr-file-input.js';
import '../components/lr-model-select.js';
import '../components/lr-voice-picker.js';
import '../components/lr-tool-param-form.js';
import '../components/lr-graph-query-builder.js';
import type { LyraCheckbox } from '../components/lr-checkbox.js';
import type { LyraCheckboxGroup } from '../components/lr-checkbox-group.js';
import type { LyraSelect } from '../components/lr-select.js';
import type { LyraRating } from '../components/lr-rating.js';
import type { LyraFileInput } from '../components/lr-file-input.js';
import type { LyraModelSelect } from '../components/lr-model-select.js';
import type { LyraVoicePicker } from '../components/lr-voice-picker.js';
import type { LyraToolParamForm } from '../components/lr-tool-param-form.js';
import type { LyraGraphQueryBuilder } from '../components/lr-graph-query-builder.js';
import { Ctl, ReadonlyCtl, NativeCtl, DateCtl, TagsCtl, ObjectCtl, MinimalAdapterCtl } from '../../test/form-associated-fixtures.js';

customElements.define(tag('demo-ctl'), Ctl);

customElements.define(tag('demo-readonly-ctl'), ReadonlyCtl);

customElements.define(tag('demo-native-ctl'), NativeCtl);

customElements.define(tag('demo-date-ctl'), DateCtl);

it('restores string-array state from a foreign-realm FormData without accepting lookalikes', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const frameWindow = frame.contentWindow!;
    const foreignState = new frameWindow.FormData();
    foreignState.append('old-name', 'alpha');
    foreignState.append('old-name', 'beta');
    expect(foreignState instanceof FormData, 'not the ambient-realm brand').to.be.false;
    expect(readStringArrayFormDataState(foreignState)).to.deep.equal(['alpha', 'beta']);

    const withFile = new frameWindow.FormData();
    withFile.append('value', new frameWindow.File(['unsafe'], 'value.txt'));
    expect(readStringArrayFormDataState(withFile), 'non-string entries still fail closed').to.deep.equal([]);

    const lookalike = {
      [Symbol.toStringTag]: 'FormData',
      values: () => ['spoofed'],
    } as unknown as FormData;
    expect(readStringArrayFormDataState(lookalike), 'a branded-looking object is not FormData').to.deep.equal([]);

    const runtime = globalThis as unknown as { FormData?: typeof FormData };
    const NativeFormData = runtime.FormData;
    try {
      runtime.FormData = undefined;
      expect(
        readStringArrayFormDataState(foreignState),
        'without a brand-checking intrinsic, restoration fails closed',
      ).to.deep.equal([]);
    } finally {
      runtime.FormData = NativeFormData;
    }
  } finally {
    frame.remove();
  }
});

customElements.define(tag('demo-tags-ctl'), TagsCtl);

customElements.define(tag('demo-object-ctl'), ObjectCtl);

customElements.define(tag('demo-minimal-adapter-ctl'), MinimalAdapterCtl);

it('supplies lossless defaults for every optional form-value adapter hook', async () => {
  const ctl = (await fixture(html`
    <lr-demo-minimal-adapter-ctl value="seed"></lr-demo-minimal-adapter-ctl>
  `)) as unknown as MinimalAdapterCtl;
  const host = ctl as unknown as HTMLElement;

  expect(ctl.value).to.equal('seed');
  ctl.defaultValue = 42;
  expect(host.getAttribute('value')).to.equal('42');

  ctl.formStateRestoreCallback('restored', 'restore');
  expect(ctl.value).to.equal('restored');

  ctl.formStateRestoreCallback(new FormData(), 'restore');
  expect(ctl.value).to.equal(null);
});

it('submits its value via the form and restores the constructed default value on reset', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-demo-ctl name="x" value="hello"></lr-demo-ctl></form>
  `);
  const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
  expect(new FormData(form).get('x')).to.equal('hello');

  ctl.value = 'changed';
  form.reset();
  expect(ctl.value).to.equal('hello');
  expect(new FormData(form).get('x')).to.equal('hello');
});

it('does not let a user/programmatic value change become the reset default (true native `defaultValue` semantics)', async () => {
  // Regression test: only the *content attribute* (construction-time/
  // declarative) feeds the reset default. Without a
  // `value` attribute, no amount of later `.value =` assignment — however
  // many, or however "first" — may become what `form.reset()` restores to,
  // exactly like a plain native `<input>` with no `value` attribute.
  const form = await fixture<HTMLFormElement>(html`<form><lr-demo-ctl name="x"></lr-demo-ctl></form>`);
  const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
  ctl.value = 'first-user-edit';
  ctl.value = 'second-user-edit';
  form.reset();
  expect(ctl.value).to.equal('');
});

it('reflects disabled and required as attributes', async () => {
  const ctl = (await fixture(html`<lr-demo-ctl></lr-demo-ctl>`)) as unknown as Ctl;
  ctl.disabled = true;
  ctl.required = true;
  await (ctl as unknown as LyraElement).updateComplete;
  expect((ctl as unknown as HTMLElement).hasAttribute('disabled')).to.be.true;
  expect((ctl as unknown as HTMLElement).hasAttribute('required')).to.be.true;
});

it('marks the control invalid via ElementInternals while required and empty, valid once filled', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-demo-ctl name="x" required></lr-demo-ctl></form>
  `);
  const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
  expect(form.reportValidity()).to.be.false;
  expect((ctl as unknown as HTMLElement).matches(':invalid')).to.be.true;

  ctl.value = 'hello';
  expect(form.reportValidity()).to.be.true;
  expect((ctl as unknown as HTMLElement).matches(':valid')).to.be.true;
});

it('keeps a cleared reset attribute absent after queued updates while preserving dirty values', async () => {
  for (const dirty of [false, true]) {
    const form = await fixture<HTMLFormElement>(html`<form><lr-demo-ctl name="field" value="initial"></lr-demo-ctl></form>`);
    const ctl = form.querySelector('lr-demo-ctl') as Ctl;
    if (dirty) ctl.value = 'edited';
    ctl.defaultValue = 'queued';
    ctl.defaultValue = null;
    expect(ctl.hasAttribute('value')).to.equal(false);
    expect(ctl.defaultValue).to.equal('');
    expect(ctl.value).to.equal(dirty ? 'edited' : '');
    await ctl.updateComplete;
    expect(ctl.hasAttribute('value')).to.equal(false);
    expect(new FormData(form).get('field')).to.equal(dirty ? 'edited' : '');
    form.reset();
    await ctl.updateComplete;
    expect(ctl.value).to.equal('');
    expect(ctl.hasAttribute('value')).to.equal(false);
    ctl.defaultValue = '';
    await ctl.updateComplete;
    expect(ctl.getAttribute('value')).to.equal('');
  }
});

it('restores the constructed default value on form.reset(), not blank', async () => {
  const form = await fixture<HTMLFormElement>(
    html`<form><lr-demo-ctl name="x" value="2026-07-15"></lr-demo-ctl></form>`,
  );
  const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
  ctl.value = 'changed';
  form.reset();
  expect(ctl.value).to.equal('2026-07-15');
});

it('cascades disablement from an ancestor <fieldset disabled> via formDisabledCallback', async () => {
  const form = await fixture<HTMLFormElement>(
    html`<form><fieldset><lr-demo-ctl name="x"></lr-demo-ctl></fieldset></form>`,
  );
  const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
  const fieldset = form.querySelector('fieldset')!;
  expect(ctl.effectiveDisabled).to.be.false;

  fieldset.disabled = true;
  expect(ctl.effectiveDisabled).to.be.true;

  fieldset.disabled = false;
  expect(ctl.effectiveDisabled).to.be.false;
});

it('does not redundantly requestUpdate() from formDisabledCallback when it merely echoes the element\'s own disabled attribute change', async () => {
  // Regression test: the browser invokes formDisabledCallback() not
  // only for ancestor <fieldset disabled> cascading (its doc comment's stated purpose) but also
  // whenever the element's OWN `disabled` content attribute is added/removed directly. The
  // platform fires it as a second, separate custom-element reaction to the same
  // toggleAttribute('disabled', ...) call that also drives the `disabled` property setter. That
  // setter already calls updateValidity()/syncValidityStates()/requestUpdate() for the same
  // transition, so formDisabledCallback's own unconditional, unguarded requestUpdate() was pure
  // redundant work reacting to a change it did not need to react to -- and, being a second
  // independent call site, capable of landing inside a different in-flight update's
  // updated()/hostUpdated() window and tripping Lit's dev-mode "scheduled an update after an
  // update completed" warning with nothing behavioral to show for it. It must stay a no-op
  // whenever the fieldset-cascade signal it received doesn't change the overall effectiveDisabled
  // outcome -- own `disabled` already accounts for it.
  //
  // The rising edge (false -> true) is the one that matters here: it is what a
  // `?disabled=${true}` lit-html binding produces, and the shape the update race actually needs
  // (own `disabled` and `value` changing together on a control that already has a completed
  // render behind it). It must cost exactly the one requestUpdate() the `disabled` setter itself
  // already made.
  const ctl = (await fixture(html`<lr-demo-ctl></lr-demo-ctl>`)) as unknown as Ctl;
  const host = ctl as unknown as HTMLElement;
  await ctl.updateComplete;

  let updateRequests = 0;
  const requestUpdate = ctl.requestUpdate.bind(ctl);
  (ctl as unknown as { requestUpdate: typeof requestUpdate }).requestUpdate = (
    ...args: Parameters<typeof requestUpdate>
  ) => {
    updateRequests += 1;
    return requestUpdate(...args);
  };

  // A real attribute mutation, exactly like a `?disabled=${true}` lit-html boolean-attribute
  // binding would perform -- this is what triggers formDisabledCallback as a second reaction,
  // in an engine-dependent order relative to attributeChangedCallback (Chromium delivers
  // attributeChangedCallback first; Firefox and WebKit were observed delivering
  // formDisabledCallback first). The _reflectingDisabledAttribute guard is order-independent, so
  // both edges cost exactly one requestUpdate() regardless of engine.
  host.toggleAttribute('disabled', true);
  expect(ctl.effectiveDisabled).to.be.true;
  expect(updateRequests, 'own disabled attribute change requests exactly one update').to.equal(1);

  host.toggleAttribute('disabled', false);
  expect(ctl.effectiveDisabled).to.be.false;
  expect(updateRequests, 'clearing it also requests exactly one more update').to.equal(2);
});

it('reflects a property-assigned `name` to the content attribute so form submission can key on it', async () => {
  const ctl = (await fixture(html`<lr-demo-ctl></lr-demo-ctl>`)) as unknown as Ctl;
  ctl.name = 'quantity';
  expect((ctl as unknown as HTMLElement).getAttribute('name')).to.equal('quantity');
  ctl.name = '';
  expect((ctl as unknown as HTMLElement).hasAttribute('name')).to.be.false;
  ctl.setFormValue('updated');
  expect(ctl.value).to.equal('updated');
});

it('submits an empty string, not a missing field, before `value` is ever assigned', async () => {
  const form = document.createElement('form');
  const ctl = document.createElement(tag('demo-ctl')) as unknown as Ctl;
  form.appendChild(ctl as unknown as Node);
  ctl.name = 'quantity';
  document.body.appendChild(form);
  const data = new FormData(form);
  expect(data.has('quantity')).to.be.true;
  expect(data.get('quantity')).to.equal('');
  form.remove();
});

it('coerces a non-boolean `required` assignment instead of toggling the attribute', () => {
  const ctl = document.createElement(tag('demo-ctl')) as unknown as Ctl;
  document.body.appendChild(ctl as unknown as Node);
  try {
    (ctl as unknown as { required: unknown }).required = undefined;
    expect((ctl as unknown as HTMLElement).hasAttribute('required')).to.be.false;
    expect(ctl.required).to.equal(false);
    (ctl as unknown as { required: unknown }).required = 1;
    (ctl as unknown as { required: unknown }).required = 'yes';
    expect((ctl as unknown as HTMLElement).hasAttribute('required')).to.be.true;
    expect(ctl.required).to.equal(true);
  } finally {
    (ctl as unknown as HTMLElement).remove();
  }
});

it('updates constraint validity synchronously when `required` is assigned, with no await', () => {
  const ctl = document.createElement(tag('demo-ctl')) as unknown as Ctl;
  document.body.appendChild(ctl as unknown as Node);
  ctl.required = true;
  expect(ctl.checkValidity()).to.be.false;
  ctl.required = false;
  expect(ctl.checkValidity()).to.be.true;
  (ctl as unknown as HTMLElement).remove();
});

it('applies `disabled` synchronously to its attribute, FormData entry, and barred validity state', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-demo-ctl name="quantity" required></lr-demo-ctl></form>
  `);
  const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl;
  const host = ctl as unknown as HTMLElement;
  expect(ctl.checkValidity()).to.be.false;
  expect(new FormData(form).has('quantity')).to.be.true;

  ctl.disabled = true;
  expect(host.hasAttribute('disabled')).to.be.true;
  expect(new FormData(form).has('quantity')).to.be.false;
  expect(ctl.checkValidity()).to.be.true;

  ctl.disabled = false;
  expect(host.hasAttribute('disabled')).to.be.false;
  expect(new FormData(form).get('quantity')).to.equal('');
  expect(ctl.checkValidity()).to.be.false;
});

it('restores its own explicit `disabled` after an ancestor fieldset re-enables, instead of forcing it false', async () => {
  const ctl = (await fixture(html`<lr-demo-ctl disabled></lr-demo-ctl>`)) as unknown as Ctl;
  const withFormDisabledCallback = ctl as unknown as { formDisabledCallback(d: boolean): void };
  expect(ctl.disabled).to.be.true;
  withFormDisabledCallback.formDisabledCallback(true);
  expect(ctl.effectiveDisabled).to.be.true;
  withFormDisabledCallback.formDisabledCallback(false);
  expect(ctl.effectiveDisabled).to.be.true; // own explicit disabled still applies
  expect(ctl.disabled).to.be.true; // never force-cleared by the fieldset
});

it('honors a per-instance fieldRequired string through the shared form mixin', async () => {
  const ctl = (await fixture(html`
    <lr-demo-ctl
      required
      .strings=${{ fieldRequired: 'Choose a value.' }}
    ></lr-demo-ctl>
  `)) as unknown as Ctl;
  await ctl.updateComplete;
  expect(ctl.validationMessage).to.equal('Choose a value.');
});

it('exposes native-like form ownership, label, and constraint-validation state', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form id="owner">
      <label id="caption" for="control">Quantity</label>
      <lr-demo-ctl id="control" name="quantity" required></lr-demo-ctl>
    </form>
  `);
  const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl & {
    form: HTMLFormElement | null;
    labels: NodeList;
    validity: ValidityState;
    validationMessage: string;
    willValidate: boolean;
  };

  expect(ctl.form?.id).to.equal('owner');
  // Assert labels.length (a number), never the NodeList itself: a *failing* chai assertion whose
  // `actual` is a DOM node/NodeList hangs the whole wtr session (wtr ships `err.actual` verbatim in
  // its session-finished message, which is serialized with structuredClone() -- DataCloneError on
  // any DOM value, so no result is ever reported and the run dies at testsFinishTimeout).
  expect(ctl.labels.length).to.equal(1);
  expect((ctl.labels.item(0) as HTMLElement | null)?.id).to.equal('caption');
  expect(ctl.validity.valueMissing).to.be.true;
  expect(ctl.validationMessage).to.equal('This field is required.');
  expect(ctl.willValidate).to.be.true;

  ctl.disabled = true;
  expect(ctl.willValidate).to.be.false;
});

it('accepts a string form-owner assignment while keeping reads element-valued', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <form id="external-owner"></form>
      <lr-demo-ctl name="quantity" value="4"></lr-demo-ctl>
    </div>
  `);
  const form = wrapper.querySelector('form')!;
  const ctl = wrapper.querySelector('lr-demo-ctl') as Ctl;

  ctl.form = 'external-owner';

  expect((ctl as unknown as HTMLElement).getAttribute('form')).to.equal('external-owner');
  expect((ctl.form as HTMLFormElement | null)?.id).to.equal('external-owner');
  expect(ctl.getForm()?.id).to.equal('external-owner');
  expect(new FormData(form).get('quantity')).to.equal('4');

  ctl.form = null;
  expect((ctl as unknown as HTMLElement).hasAttribute('form')).to.be.false;
  expect(ctl.form).to.equal(null);
  expect(ctl.getForm() === null).to.equal(true);
});

it('keeps live value dirty while the reflected default changes, then resets to the current default', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-demo-ctl name="quantity" value="initial"></lr-demo-ctl></form>
  `);
  const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl & { defaultValue: string };
  const host = ctl as unknown as HTMLElement;
  expect(ctl.defaultValue).to.equal('initial');

  ctl.value = 'live-edit';
  ctl.defaultValue = 'new-default';
  expect(host.getAttribute('value')).to.equal('new-default');
  expect(ctl.value).to.equal('live-edit');
  expect(new FormData(form).get('quantity')).to.equal('live-edit');

  form.reset();
  expect(ctl.value).to.equal('new-default');
  expect(ctl.defaultValue).to.equal('new-default');

  // Reset clears the dirty flag, so a later default change updates the live value too.
  ctl.defaultValue = 'latest-default';
  expect(ctl.value).to.equal('latest-default');
  expect(new FormData(form).get('quantity')).to.equal('latest-default');
});

it('treats direct value-attribute mutation as a default change without overwriting a dirty live value', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-demo-ctl name="quantity" value="initial"></lr-demo-ctl></form>
  `);
  const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl & { defaultValue: string };
  const host = ctl as unknown as HTMLElement;

  ctl.value = 'live-edit';
  host.setAttribute('value', 'attribute-default');
  expect(ctl.defaultValue).to.equal('attribute-default');
  expect(ctl.value).to.equal('live-edit');

  form.reset();
  expect(ctl.value).to.equal('attribute-default');
});

it('maps the reflected custom-error property to custom validity without losing intrinsic validity', async () => {
  const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl & {
    customError: string | null;
  };
  const host = ctl as unknown as HTMLElement;

  ctl.customError = 'Rejected by the server.';
  expect(host.getAttribute('custom-error')).to.equal('Rejected by the server.');
  expect(ctl.validity.customError).to.be.true;
  expect(ctl.validationMessage).to.equal('Rejected by the server.');

  ctl.customError = null;
  expect(host.hasAttribute('custom-error')).to.be.false;
  expect(ctl.validity.customError).to.be.false;
  expect(ctl.validity.valueMissing).to.be.true;
  expect(ctl.validationMessage).to.equal('This field is required.');
});

it('keeps the mixin validity method, property, and reflected attribute in one clearing transaction', async () => {
  const ctl = (await fixture(html`<lr-demo-ctl></lr-demo-ctl>`)) as unknown as Ctl & {
    customError: string | null;
  };
  const host = ctl as unknown as HTMLElement;

  ctl.setCustomValidity('Rejected by the server.');
  expect(ctl.customError).to.equal('Rejected by the server.');
  expect(host.getAttribute('custom-error')).to.equal('Rejected by the server.');

  ctl.setCustomValidity('');
  expect(ctl.customError).to.equal(null);
  expect(host.hasAttribute('custom-error')).to.equal(false);

  ctl.customError = 'Rejected again.';
  ctl.resetValidity();
  expect(ctl.customError).to.equal(null);
  expect(host.hasAttribute('custom-error')).to.equal(false);

  ctl.customError = '';
  expect(ctl.customError).to.equal(null);
  expect(host.hasAttribute('custom-error')).to.equal(false);
});

it('keeps direct-FACE validity methods and reflected custom-error state atomic across families', async () => {
  const controls = [
    await fixture<LyraCheckbox>(html`<lr-checkbox>Accept</lr-checkbox>`),
    await fixture<LyraSelect>(html`<lr-select label="Fruit"></lr-select>`),
    await fixture<LyraRating>(html`<lr-rating aria-label="Score"></lr-rating>`),
  ];

  for (const control of controls) {
    control.setCustomValidity('Rejected by the server.');
    expect(control.customError).to.equal('Rejected by the server.');
    expect(control.getAttribute('custom-error')).to.equal('Rejected by the server.');

    control.setCustomValidity('');
    expect(control.customError).to.equal(null);
    expect(control.hasAttribute('custom-error')).to.equal(false);

    control.customError = 'Rejected again.';
    control.resetValidity();
    expect(control.customError).to.equal(null);
    expect(control.hasAttribute('custom-error')).to.equal(false);

    control.customError = '';
    expect(control.customError).to.equal(null);
    expect(control.hasAttribute('custom-error')).to.equal(false);
  }
});

it('emits exactly one bubbling, composed, cancelable lr-invalid alias for a failed check', async () => {
  const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
  const aliases: CustomEvent[] = [];
  (ctl as unknown as HTMLElement).addEventListener('lr-invalid', (event) => aliases.push(event as CustomEvent));

  // A composed synthetic event from inside the shadow tree is retargeted to the host. The relay
  // must inspect the original composed-path target rather than mistaking that retargeting for the
  // FACE host's own native invalid notification.
  const inner = document.createElement('input');
  (ctl.renderRoot as ShadowRoot).append(inner);
  inner.dispatchEvent(new Event('invalid', { composed: true }));
  expect(aliases.length).to.equal(0);

  expect(ctl.checkValidity()).to.be.false;

  expect(aliases.length).to.equal(1);
  expect(aliases[0]?.target === ctl).to.equal(true);
  expect(aliases[0]?.bubbles).to.be.true;
  expect(aliases[0]?.composed).to.be.true;
  expect(aliases[0]?.cancelable).to.be.true;
});

it('lets a cancelled lr-invalid suppress the native invalid default (the browser validation bubble)', async () => {
  const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
  const host = ctl as unknown as HTMLElement;
  let nativeCancelable: boolean | undefined;
  let nativeDefaultPrevented: boolean | undefined;
  host.addEventListener('invalid', (event) => {
    nativeCancelable = event.cancelable;
    nativeDefaultPrevented = event.defaultPrevented;
  });
  host.addEventListener('lr-invalid', (event) => event.preventDefault());

  expect(ctl.reportValidity()).to.be.false;

  expect(nativeCancelable, 'the native invalid event is cancelable').to.be.true;
  expect(nativeDefaultPrevented, 'cancelling lr-invalid cancels the native invalid').to.be.true;
});

it('leaves the native invalid event alone when nothing cancels the alias', async () => {
  const ctl = (await fixture(html`<lr-demo-ctl required></lr-demo-ctl>`)) as unknown as Ctl;
  const host = ctl as unknown as HTMLElement;
  let nativeDefaultPrevented: boolean | undefined;
  host.addEventListener('invalid', (event) => {
    nativeDefaultPrevented = event.defaultPrevented;
  });

  expect(ctl.checkValidity()).to.be.false;

  expect(nativeDefaultPrevented, 'an uncancelled alias must not cancel the native event').to.be.false;
});

it('restores a string state synchronously without emitting a user event', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-demo-ctl name="quantity" value="initial"></lr-demo-ctl></form>
  `);
  const ctl = form.querySelector('lr-demo-ctl') as unknown as Ctl & {
    formStateRestoreCallback(
      state: string | File | FormData | null,
      reason: 'autocomplete' | 'restore',
    ): void;
  };

  ctl.value = 'changed';
  ctl.formStateRestoreCallback('restored', 'restore');

  expect(ctl.value).to.equal('restored');
  expect(new FormData(form).get('quantity')).to.equal('restored');
  expect(ctl.checkValidity()).to.be.true;
});

it('falls back to a non-empty validation message when .strings overrides fieldRequired with an empty string', async () => {
  const ctl = document.createElement('lr-demo-ctl') as unknown as Ctl & {
    strings: Record<string, string>;
    setCustomValidity(message: string): void;
  };
  document.body.append(ctl as unknown as Node);
  try {
    ctl.strings = { fieldRequired: '', valueInvalid: '' };
    expect(() => { ctl.required = true; }).to.not.throw();
    expect(ctl.validity.valueMissing).to.equal(true);
    expect(ctl.validationMessage.trim().length).to.be.greaterThan(0);

    ctl.setCustomValidity('Temporary error');
    expect(() => ctl.setCustomValidity('')).to.not.throw();
    expect(ctl.validity.valueMissing).to.equal(true);
    expect(ctl.validationMessage.trim().length).to.be.greaterThan(0);
  } finally {
    (ctl as unknown as Element).remove();
  }
});

it('drops the attribute for a null default and keeps a required message under a blank override', async () => {
  const ctl = (await fixture(html`
    <lr-demo-minimal-adapter-ctl value="seed" required></lr-demo-minimal-adapter-ctl>
  `)) as unknown as MinimalAdapterCtl;
  const host = ctl as unknown as HTMLElement & { strings: Record<string, string>; validationMessage: string };
  ctl.defaultValue = null;
  expect(host.hasAttribute('value')).to.equal(false);
  host.strings = { fieldRequired: ' ' };
  ctl.value = null;
  await ctl.updateComplete;
  expect(host.validationMessage.trim()).not.to.equal('');
});

describe('barred reportValidity() and direct-controller form lifecycle', () => {
  it('does not mark disabled or readonly controls interacted when reportValidity() runs while barred', async () => {
    const schema = {
      type: 'object',
      required: ['query'],
      properties: { query: { type: 'string', title: 'Query' } },
    };
    const wrap = await fixture<HTMLDivElement>(html`<div>
      <lr-checkbox-group label="Topics" required disabled><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>
      <lr-file-input label="Upload" required disabled></lr-file-input>
      <lr-rating label="Score" required disabled></lr-rating>
      <lr-rating id="readonly-rating" label="Score" required readonly></lr-rating>
      <lr-model-select label="Model" required disabled .models=${[{ id: 'm1', label: 'M1' }]}></lr-model-select>
      <lr-voice-picker label="Voice" required readonly .voices=${[{ id: 'v1', label: 'V1' }]}></lr-voice-picker>
      <lr-tool-param-form disabled .schema=${schema}></lr-tool-param-form>
      <lr-graph-query-builder label="Query" disabled></lr-graph-query-builder>
    </div>`);

    const group = wrap.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
    const fileInput = wrap.querySelector<LyraFileInput>('lr-file-input')!;
    const ratingDisabled = wrap.querySelector<LyraRating>('lr-rating:not(#readonly-rating)')!;
    const ratingReadonly = wrap.querySelector<LyraRating>('#readonly-rating')!;
    const modelSelect = wrap.querySelector<LyraModelSelect>('lr-model-select')!;
    const voicePicker = wrap.querySelector<LyraVoicePicker>('lr-voice-picker')!;
    const paramForm = wrap.querySelector<LyraToolParamForm>('lr-tool-param-form')!;
    const queryBuilder = wrap.querySelector<LyraGraphQueryBuilder>('lr-graph-query-builder')!;

    for (const el of [group, fileInput, ratingDisabled, ratingReadonly, modelSelect, voicePicker, paramForm, queryBuilder]) {
      await el.updateComplete;
      expect(el.reportValidity(), `${el.localName} barred reportValidity`).to.equal(true);
    }

    group.disabled = false;
    fileInput.disabled = false;
    ratingDisabled.disabled = false;
    ratingReadonly.readonly = false;
    modelSelect.disabled = false;
    voicePicker.readonly = false;
    paramForm.disabled = false;
    queryBuilder.disabled = false;

    for (const el of [group, fileInput, ratingDisabled, ratingReadonly, modelSelect, voicePicker, paramForm, queryBuilder]) {
      await el.updateComplete;
      expect(el.matches(':state(user-invalid)'), `${el.localName} stays pristine after re-enable`).to.equal(false);
      expect(el.hasAttribute('data-invalid'), `${el.localName} omits data-invalid after re-enable`).to.equal(false);
    }
    expect(fileInput.shadowRoot!.querySelector('[part="error"]')?.hasAttribute('hidden')).to.equal(true);
    expect(paramForm.shadowRoot!.querySelectorAll('[part="error"]:not([hidden])').length).to.equal(0);
    expect(queryBuilder.shadowRoot!.querySelectorAll('[part="error"]:not([hidden])').length).to.equal(0);
  });

  it('recomputes checkbox-group and model-select validity synchronously on checkValidity()', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`
      <lr-checkbox-group label="Topics" required><lr-checkbox value="a" checked>A</lr-checkbox></lr-checkbox-group>
    `);
    expect(group.checkValidity()).to.equal(true);
    group.querySelector('lr-checkbox')!.remove();
    expect(group.checkValidity(), 'same-task child removal invalidates group').to.equal(false);

    const model = await fixture<LyraModelSelect>(html`
      <lr-model-select label="Model" required .models=${[{ id: 'm1', label: 'M1' }]}></lr-model-select>
    `);
    expect(model.checkValidity()).to.equal(false);
    model.strings = { modelSelectRequired: 'Pick a model.' };
    expect(model.checkValidity()).to.equal(false);
    expect(model.validationMessage).to.equal('Pick a model.');
    model.readonly = true;
    expect(model.checkValidity()).to.equal(true);
  });

  it('clears :state(user-invalid) synchronously on form.reset() for empty required model-select and voice-picker', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-model-select name="model" label="Model" required .models=${[{ id: 'm1', label: 'M1' }]}></lr-model-select>
      <lr-voice-picker name="voice" label="Voice" required .voices=${[{ id: 'v1', label: 'V1' }]}></lr-voice-picker>
    </form>`);
    const model = form.querySelector<LyraModelSelect>('lr-model-select')!;
    const voice = form.querySelector<LyraVoicePicker>('lr-voice-picker')!;
    await Promise.all([model.updateComplete, voice.updateComplete]);

    expect(model.reportValidity()).to.equal(false);
    expect(voice.reportValidity()).to.equal(false);
    expect(model.matches(':state(user-invalid)')).to.equal(true);
    expect(voice.matches(':state(user-invalid)')).to.equal(true);

    form.reset();
    expect(model.matches(':state(user-invalid)'), 'model-select clears user-invalid synchronously').to.equal(false);
    expect(voice.matches(':state(user-invalid)'), 'voice-picker clears user-invalid synchronously').to.equal(false);
  });
});
