import type { PropertyValues } from 'lit';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';

/** The properties besides the value that decide the validity of a native text field. */
const VALIDITY_RECHECK_PROPS = [
  'required', 'readonly', 'type', 'pattern', 'min', 'max', 'step', 'minlength', 'maxlength',
] as const;

export function hasValidityRecheckChange(changed: PropertyValues): boolean {
  for (const key of VALIDITY_RECHECK_PROPS) {
    if (changed.has(key)) return true;
  }
  return false;
}

export function createInputValidators<T extends { readonly validity: ValidityState; readonly validationMessage: string }>(): LyraFormValidator<T>[] {
  return [currentValidityValidator('disabled', 'value', ...VALIDITY_RECHECK_PROPS)];
}
