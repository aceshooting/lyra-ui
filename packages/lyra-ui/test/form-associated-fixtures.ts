import { html } from '@open-wc/testing';
import { nothing } from 'lit';
import { LyraElement } from '../src/internal/lyra-element.js';
import { createStringArrayFormDataState, FormAssociated, readStringArrayFormDataState, type FormValueAdapter } from '../src/internal/form-associated.js';
import { SET_ANCHORED_VALIDITY } from '../src/internal/anchored-validity.js';

export class Ctl extends FormAssociated(LyraElement) {
  override render() {
    return html``;
  }
}

/** A mixin consumer that carries the (non-mixin) `readonly` property every editable wrapper has. */
export class ReadonlyCtl extends FormAssociated(LyraElement) {
  static override properties = { readonly: { type: Boolean, reflect: true } };
  readonly = false;
  override render() {
    return html``;
  }
}

/**
 * A mixin consumer shaped like `<lr-input>`: its constraints live on an inner native input that
 * Lit writes on its own async cycle, and its `updateValidity()` override reads that input back.
 */
export class NativeCtl extends FormAssociated(LyraElement) {
  static override properties = { pattern: { reflect: true } };
  pattern = '';
  override render() {
    return html`<input pattern=${this.pattern || nothing} .value=${this.value} />`;
  }
  protected override updateValidity(): void {
    const native = this.renderRoot?.querySelector('input');
    if (!native) return;
    native.value = this.value;
    const validity = native.validity;
    this[SET_ANCHORED_VALIDITY](
      validity.valid ? {} : { patternMismatch: validity.patternMismatch },
      native.validationMessage,
    );
  }
}

// --- non-string value types through the same mixin ----------------------------------------------
//
// The mixin is generic over its value type; these two demo elements are the proof, and they are
// deliberately defined here rather than by converting a shipped control: the point under test is
// the PRIMITIVE (every guarantee the string case has, reached by a `Date` and a `string[]`), not a
// migration. `Date | null` covers a value with no useful "empty" instance and a non-trivial
// attribute round-trip; `string[]` covers a value for which `=== ''` is not merely wrong but not
// even type-correct, and which needs a session state shaped differently from its submission entry.

export const isoDateAdapter: FormValueAdapter<Date | null> = {
  empty: null,
  toFormValue: (value) => value?.toISOString() ?? null,
  isEmpty: (value) => value === null,
  fromAttribute: (attribute) => {
    const parsed = new Date(attribute);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  },
  toAttribute: (value) => value?.toISOString() ?? null,
  fromFormState: (state) => (typeof state === 'string' && state ? new Date(state) : null),
};

export class DateCtl extends FormAssociated(LyraElement, isoDateAdapter) {
  override render() {
    return html``;
  }
}

export const EMPTY_TAGS: readonly string[] = Object.freeze([]);

export const tagListAdapter: FormValueAdapter<readonly string[]> = {
  empty: EMPTY_TAGS,
  // One submission entry keyed by the control's own `name` (a joined string), but a name-independent
  // FormData for the restored state -- exactly the split `toFormState` exists for.
  toFormValue: (value) => (value.length > 0 ? value.join(',') : null),
  toFormState: (value) => createStringArrayFormDataState('value', value),
  isEmpty: (value) => value.length === 0,
  fromAttribute: (attribute) => attribute.split(',').filter((entry) => entry !== ''),
  toAttribute: (value) => (value.length > 0 ? value.join(',') : null),
  fromFormState: (state) => readStringArrayFormDataState(state),
};

export class TagsCtl extends FormAssociated(LyraElement, tagListAdapter) {
  override render() {
    return html``;
  }
}

export const objectValueAdapter: FormValueAdapter<object> = {
  empty: Object.freeze({}),
  toFormValue: () => 'object',
  fromAttribute: () => Object.freeze({}),
  toAttribute: () => null,
};

export class ObjectCtl extends FormAssociated(LyraElement, objectValueAdapter) {
  override render() {
    return html``;
  }
}

export const minimalAdapter: FormValueAdapter<unknown> = {
  empty: null,
  toFormValue: (value) => (value === null ? null : String(value)),
};

export class MinimalAdapterCtl extends FormAssociated(LyraElement, minimalAdapter) {
  override render() {
    return html``;
  }
}

// `internals.states` (CustomStateSet) reached Chromium 125 / Safari 17.4 / Firefox 126. The mixin
// no-ops where it is missing, so these assertions are skipped rather than failed on an older engine.
export const supportsCustomStates = (() => {
  try {
    return typeof CustomStateSet === 'function';
  } catch {
    return false;
  }
})();
