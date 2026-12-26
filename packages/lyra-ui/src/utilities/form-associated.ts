/**
 * The form-association mixin and its interface: `FormAssociated()`, `attachInternalsSafely()`,
 * `createFallbackInternals()`.
 *
 * This is the helper an application reaches for when it builds its own form-associated control
 * alongside Lyra's, so that the control participates in a form, restores on reset, and reports
 * validity the same way every `lr-` control does.
 */
export { createStringArrayFormDataState, FormAssociated, isEmptyFormValue, readStringArrayFormDataState, stringFormValueAdapter } from '../internal/form-associated.js';
export { attachInternalsSafely, createFallbackInternals } from '../internal/element-internals.js';
export type {
  FormAssociatedInterface,
  FormAssociatedSubclassInterface,
  FormOwnerValue,
  FormSubmissionValue,
  FormValueAdapter,
} from '../internal/form-associated.js';
