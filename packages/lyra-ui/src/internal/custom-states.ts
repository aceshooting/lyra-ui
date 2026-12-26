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

/**
 * Bitmask of applied common custom states per `ElementInternals`, avoiding redundant DOM-bridge
 * `CustomStateSet.add()`/`delete()` calls during mount and repeated validity syncs.
 */
const trackedStateMasks = new WeakMap<ElementInternals, number>();

const VALIDITY_STATE_NAMES = [
  'required',
  'optional',
  'valid',
  'invalid',
  'user-valid',
  'user-invalid',
] as const;

function trackedStateBit(name: string): number {
  switch (name) {
    case 'required': return 1;
    case 'optional': return 2;
    case 'valid': return 4;
    case 'invalid': return 8;
    case 'user-valid': return 16;
    case 'user-invalid': return 32;
    case 'disabled': return 64;
    case 'blank': return 128;
    case 'checked': return 256;
    case 'indeterminate': return 512;
    case 'icon-button': return 1024;
    case 'link': return 2048;
    case 'loading': return 4096;
    default: return 0;
  }
}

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
  const bit = trackedStateBit(name);
  if (bit !== 0) {
    const mask = trackedStateMasks.get(internals!) ?? 0;
    if (((mask & bit) !== 0) === present) return;
    try {
      if (present) states.add(name);
      else states.delete(name);
      trackedStateMasks.set(internals!, present ? mask | bit : mask & ~bit);
    } catch {
      /* Engine rejected the state name; styling hooks are optional, validity is not. */
    }
    return;
  }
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
  const states = statesOf(internals);
  if (!states) return;
  const { required, hasInteracted, barred = false } = options;
  const valid = !barred && internals!.validity?.valid !== false;
  const invalid = !barred && internals!.validity?.valid === false;
  const nextValidity =
    (required ? 1 : 2) |
    (valid ? 4 : 0) |
    (invalid ? 8 : 0) |
    (valid && hasInteracted ? 16 : 0) |
    (invalid && hasInteracted ? 32 : 0);
  const currentMask = trackedStateMasks.get(internals!) ?? 0;
  const diff = (currentMask & 63) ^ nextValidity;
  if (diff === 0) return;
  let updatedMask = currentMask;
  for (let bit = 0; bit < 6; bit += 1) {
    const flag = 1 << bit;
    if ((diff & flag) === 0) continue;
    const present = (nextValidity & flag) !== 0;
    try {
      if (present) states.add(VALIDITY_STATE_NAMES[bit]!);
      else states.delete(VALIDITY_STATE_NAMES[bit]!);
      updatedMask = present ? updatedMask | flag : updatedMask & ~flag;
    } catch {
      /* Engine rejected the state name; styling hooks are optional, validity is not. */
    }
  }
  trackedStateMasks.set(internals!, updatedMask);
}
