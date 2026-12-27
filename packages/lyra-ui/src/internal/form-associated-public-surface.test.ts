import { expect, fixture, html } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../components/lr-checkbox.js';
import '../components/lr-checkbox-group.js';
import '../components/lr-file-input.js';
import '../components/lr-graph-query-builder.js';
import '../components/lr-rubric-form.js';
import '../components/lr-signature-pad.js';
import '../components/lr-tool-param-form.js';
import type { LyraToolParamForm } from '../components/agent-tools/tool-param-form/tool-param-form.class.js';
import type { LyraGraphQueryBuilder } from '../components/data/graph-query-builder/graph-query-builder.class.js';
import type { LyraCheckboxGroup } from '../components/forms/checkbox-group/checkbox-group.class.js';
import type { LyraRubricForm } from '../components/forms/rubric-form/rubric-form.class.js';
import type { LyraSignaturePad } from '../components/forms/signature-pad/signature-pad.class.js';
import type { LyraFileInput } from '../components/media/file-input/file-input.class.js';
import { FormAssociated, type FormAssociatedInterface, type FormSubmissionValue } from './form-associated.js';
import { LyraElement } from './lyra-element.js';

/** The names a consumer can use on `T`; a removed or protected member is not among them. */
type Lacks<T, Names extends string> = [keyof T & Names] extends [never] ? true : false;

// `internals` stays an own field at runtime, so only the types can say that it is not public.
const absentInTypes: true[] = [
  true satisfies Lacks<LyraFileInput, 'internals' | 'setFormValue' | 'value' | 'defaultValue'>,
  true satisfies Lacks<LyraToolParamForm, 'internals' | 'setFormValue' | 'defaultValue' | 'required'>,
  true satisfies Lacks<LyraGraphQueryBuilder, 'internals' | 'setFormValue' | 'defaultValue' | 'required'>,
  true satisfies Lacks<LyraRubricForm, 'internals' | 'setFormValue' | 'required'>,
  true satisfies Lacks<LyraCheckboxGroup, 'internals' | 'setFormValue' | 'defaultValue'>,
  true satisfies Lacks<LyraSignaturePad, 'internals' | 'setFormValue' | 'defaultValue'>,
];

/**
 * Every public member of the shared mixin. A new one appears on each form control of the library,
 * also where it does nothing: before adding it here, check it on the controls that keep their own
 * value or requiredness, and omit it there (the third argument of `FormAssociated()`).
 */
const PUBLIC_MEMBERS: Record<Extract<keyof FormAssociatedInterface, string>, true> = {
  checkValidity: true, customError: true, defaultValue: true, disabled: true,
  effectiveDisabled: true, form: true, formDisabledCallback: true, formResetCallback: true,
  formStateRestoreCallback: true, getForm: true, internals: true, labels: true, name: true,
  reportValidity: true, required: true, resetValidity: true, setCustomValidity: true,
  setFormValue: true, validationMessage: true, validity: true, value: true, willValidate: true,
};
const SUBCLASS_MEMBERS = [
  'captureLiveValueCheckpoint', 'checkValidityWith', 'commitCustomValidity', 'commitFormValue',
  'connectedCallback', 'constructor', 'countsAsInteraction', 'customValidityMessage',
  'hasInteracted', 'interactionChanged', 'isBarredFromValidation', 'isDisabledByOwner',
  'isMissingValue', 'onInvalidInteraction', 'publishCustomStates', 'refreshValidityAnchor',
  'reportValidityWith', 'reportsRequired', 'requiredMessage', 'restoreLiveValueCheckpoint',
  'restoreLiveValueFromDefault', 'setInteracted', 'syncConstraintsToNative',
  'validityFollowsRender', 'syncValidityStates',
  'updateValidity', 'updated', 'validationBarred',
  // Called by the browser when the form owner changes.
  'formAssociatedCallback',
  // Lit's own update methods, overridden.
  'performUpdate', 'requestUpdate',
];

it('adds no public member to every form control unnoticed', () => {
  const own = Object.getOwnPropertyNames(FormAssociated(LyraElement).prototype);
  const { internals: _ownField, ...onPrototype } = PUBLIC_MEMBERS;
  expect(own.sort()).to.deep.equal([...Object.keys(onPrototype), ...SUBCLASS_MEMBERS].sort());
  expect(absentInTypes.every(Boolean)).to.equal(true);
});

type Control = LyraElement & Omit<FormAssociatedInterface, 'internals' | 'setFormValue' | 'value' | 'defaultValue' | 'required'>;

interface ControlCase {
  name: string;
  absent: string[];
  template: TemplateResult;
  fill(element: Control): void;
  value(element: Control): unknown;
  empty: unknown;
  filled: unknown;
  submitted: string;
  state(): FormSubmissionValue;
}

const entry = (key: string, value: string): FormData => {
  const data = new FormData();
  data.append(key, value);
  return data;
};
const PATH = [[[0.1, 0.1], [0.5, 0.5]]] as const;
const QUERY: LyraGraphQueryBuilder['value'] = { startId: 'a', endId: '', relationshipTypes: [], nodeTypes: [], direction: 'both', minHops: 1, maxHops: 1 };
const RUBRIC_KEYS = [{ key: 'note', type: 'comment', required: true }] as const;
const SCHEMA = { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } as const;

const CASES: ControlCase[] = [
  {
    name: 'lr-file-input', absent: ['value', 'defaultValue', 'setFormValue'],
    template: html`<lr-file-input id="c" name="c" label="Files" required></lr-file-input>`,
    fill: (el) => { (el as unknown as LyraFileInput).files = [new File(['x'], 'a.txt')]; },
    value: (el) => (el as unknown as LyraFileInput).files.map((file) => file.name),
    empty: [], filled: ['a.txt'], submitted: 'a.txt',
    state: () => new File(['x'], 'a.txt'),
  },
  {
    name: 'lr-checkbox-group', absent: ['defaultValue', 'setFormValue'],
    template: html`<lr-checkbox-group id="c" name="c" label="Topics" required><lr-checkbox value="a">A</lr-checkbox></lr-checkbox-group>`,
    fill: (el) => { (el as unknown as LyraCheckboxGroup).value = ['a']; },
    value: (el) => (el as unknown as LyraCheckboxGroup).value,
    empty: [], filled: ['a'], submitted: 'a',
    state: () => entry('c', 'a'),
  },
  {
    name: 'lr-signature-pad', absent: ['defaultValue', 'setFormValue'],
    template: html`<lr-signature-pad id="c" name="c" label="Signature" required></lr-signature-pad>`,
    fill: (el) => { (el as unknown as LyraSignaturePad).strokes = PATH; },
    value: (el) => (el as unknown as LyraSignaturePad).strokes,
    empty: [], filled: PATH, submitted: 'data:image/png',
    state: () => JSON.stringify(PATH),
  },
  {
    name: 'lr-rubric-form', absent: ['required', 'setFormValue'],
    template: html`<lr-rubric-form id="c" name="c" label="Review" .keys=${RUBRIC_KEYS}></lr-rubric-form>`,
    fill: (el) => { (el as unknown as LyraRubricForm).value = { note: 'good' }; },
    value: (el) => (el as unknown as LyraRubricForm).value,
    empty: {}, filled: { note: 'good' }, submitted: '{"note":"good"}',
    state: () => '{"note":"good"}',
  },
  {
    name: 'lr-tool-param-form', absent: ['defaultValue', 'required', 'setFormValue'],
    template: html`<lr-tool-param-form id="c" name="c" .schema=${SCHEMA}></lr-tool-param-form>`,
    fill: (el) => { (el as unknown as LyraToolParamForm).value = { city: 'Rome' }; },
    value: (el) => (el as unknown as LyraToolParamForm).value,
    empty: {}, filled: { city: 'Rome' }, submitted: '{"city":"Rome"}',
    state: () => '{"city":"Rome"}',
  },
  {
    name: 'lr-graph-query-builder', absent: ['defaultValue', 'required', 'setFormValue'],
    template: html`<lr-graph-query-builder id="c" name="c" label="Query"></lr-graph-query-builder>`,
    fill: (el) => { (el as unknown as LyraGraphQueryBuilder).value = QUERY; },
    value: (el) => (el as unknown as LyraGraphQueryBuilder).value.startId,
    empty: '', filled: 'a', submitted: '"startId":"a"',
    state: () => JSON.stringify(QUERY),
  },
];

for (const control of CASES) {
  describe(`<${control.name}> form surface`, () => {
    let form: HTMLFormElement;
    let element: Control;
    const submitted = (): string => {
      const value = new FormData(form).get('c');
      return value instanceof File ? value.name : value ?? '';
    };
    beforeEach(async () => {
      form = await fixture<HTMLFormElement>(html`<form><label for="c">Outer</label><fieldset>${control.template}</fieldset></form>`);
      element = form.querySelector<Control>('#c')!;
      await element.updateComplete;
    });

    it('has no member that it does not support', () => {
      expect(control.absent.filter((name) => name in element)).to.deep.equal([]);
      const observed = (element.constructor as typeof LyraElement).observedAttributes;
      expect(observed.includes('required')).to.equal(!control.absent.includes('required'));
      expect(observed.includes('value')).to.equal(false);
    });

    it('submits, resets, restores and validates its own value', async () => {
      expect(control.value(element)).to.deep.equal(control.empty);
      expect(form.checkValidity()).to.equal(false);
      expect(element.validity.valueMissing).to.equal(true);

      control.fill(element);
      await element.updateComplete;
      expect(submitted()).to.contain(control.submitted);
      expect(form.checkValidity()).to.equal(true);

      form.reset();
      await element.updateComplete;
      expect(control.value(element)).to.deep.equal(control.empty);
      expect(form.checkValidity()).to.equal(false);

      element.formStateRestoreCallback(control.state(), 'restore');
      await element.updateComplete;
      expect(control.value(element)).to.deep.equal(control.filled);
      expect(submitted()).to.contain(control.submitted);
      expect(form.checkValidity()).to.equal(true);

      element.setCustomValidity('Rejected');
      expect(element.validationMessage).to.equal('Rejected');
      element.resetValidity();
      expect(element.checkValidity()).to.equal(true);
    });

    it('follows its fieldset, its label and focus()', async () => {
      control.fill(element);
      await element.updateComplete;
      expect(element.labels.length).to.equal(1);
      expect(element.getForm() === form).to.equal(true);
      element.focus();
      expect(element.matches(':focus-within')).to.equal(true);
      element.blur();

      const fieldset = form.querySelector('fieldset')!;
      fieldset.disabled = true;
      await element.updateComplete;
      expect([element.effectiveDisabled, element.disabled, element.willValidate]).to.deep.equal([true, false, false]);
      expect(new FormData(form).has('c')).to.equal(false);
      fieldset.disabled = false;
      await element.updateComplete;
      expect(element.effectiveDisabled).to.equal(false);
      expect(submitted()).to.contain(control.submitted);
    });
  });
}
