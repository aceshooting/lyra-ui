/**
 * CSS custom states (`:state()`), and the six validity states every form-associated control in the
 * library publishes.
 *
 * These functions exist standalone because not every form-associated control uses the
 * `FormAssociated` mixin — some drive `ElementInternals` directly or through
 * `FormControlController`, because they own a checked, aggregate or submitter lifecycle the mixin's
 * value adapters do not model. Without one shared helper the
 * validity states would be reachable on some controls and silently absent on others, which is
 * worse than absent everywhere: a consumer writes `lr-thing:state(user-invalid) { … }`, sees it
 * work on `lr-input`, and ships a stylesheet that quietly does nothing on `lr-checkbox`.
 */

/**
 * Each element's `CustomStateSet`, held strongly for as long as its `ElementInternals` lives.
 * WebKit can garbage-collect the set's script wrapper when nothing references it, and the
 * replacement wrapper then reads back empty (`has()` answers false) while `:state()` still matches,
 * so every read must go through the first wrapper this module saw.
 */
const retainedStates = new WeakMap<ElementInternals, CustomStateSet>();

function statesOf(internals: ElementInternals | undefined): CustomStateSet | undefined {
  if (!internals) return undefined;
  const retained = retainedStates.get(internals);
  if (retained) return retained;
  const states: CustomStateSet | undefined = internals.states;
  if (states) retainedStates.set(internals, states);
  return states;
}

/**
 * Adds or removes one CSS custom state, tolerating every environment that cannot take it: a DOM
 * with no `ElementInternals` at all (`states` undefined behind a shim), and the engines that
 * shipped `CustomStateSet` accepting only dashed idents. A custom state is a styling convenience,
 * so a rejected state name must never break the validity it describes.
 */
export function setCustomState(internals: ElementInternals | undefined, name: string, present: boolean): void {
  const states = statesOf(internals);
  if (!states) return;
  try {
    if (present) states.add(name);
    else states.delete(name);
  } catch {
    /* Engine rejected the state name; styling hooks are optional, validity is not. */
  }
}

/**
 * Reads one CSS custom state through the same guards as {@link setCustomState}: an environment
 * without `ElementInternals`/`CustomStateSet`, or an engine that rejects the name, reads as absent
 * instead of throwing out of the caller's `render()`/`updated()`.
 */
export function hasCustomState(internals: ElementInternals | undefined, name: string): boolean {
  try {
    return statesOf(internals)?.has(name) === true;
  } catch {
    return false;
  }
}

/**
 * Publishes the six validity custom states — `required`/`optional`, `valid`/`invalid`,
 * `user-valid`/`user-invalid` — so a consumer can style a control's validation state with
 * `lr-thing:state(user-invalid) { … }` without reaching into its shadow root.
 *
 * `valid` mirrors `validity.valid`. The `user-*` pair additionally requires that the user has
 * INTERACTED (an `input`/`change`/blur on this control, or a `reportValidity()` call, which is what
 * a submit attempt runs) — that is the whole point of the pair: a pristine required field is
 * invalid, but styling it red before the user has typed anything is hostile.
 *
 * `barred` (see `isBarredFromValidation()` in `internal/form-associated.ts`) silences BOTH pairs:
 * a control barred from constraint validation — disabled, fieldset-disabled, readonly — matches
 * neither `:valid` nor `:invalid` natively, and publishing `invalid`/`user-invalid` from one is
 * what made the documented `lr-input:state(user-invalid) { border-color: red }` rule paint every
 * disabled required field red. `required`/`optional` describe the attribute rather than the
 * validation outcome, so they keep publishing exactly like native `:required`/`:optional`.
 */
export function syncValidityStates(
  internals: ElementInternals | undefined,
  options: { required: boolean; hasInteracted: boolean; barred?: boolean },
): void {
  const { required, hasInteracted, barred = false } = options;
  const valid = !barred && internals?.validity?.valid !== false;
  const invalid = !barred && internals?.validity?.valid === false;
  setCustomState(internals, 'required', required);
  setCustomState(internals, 'optional', !required);
  setCustomState(internals, 'valid', valid);
  setCustomState(internals, 'invalid', invalid);
  setCustomState(internals, 'user-valid', valid && hasInteracted);
  setCustomState(internals, 'user-invalid', invalid && hasInteracted);
}
