import { installFormControlLabelSupport } from './form-control-labels.js';
import { FormControlController } from './form-control-controller.js';
import { reflectAttribute, reflectFormName } from './form-control-controller-core.js';
import type { ComplexAttributeConverter, LitElement, PropertyValues } from 'lit';
import { FLAG_IN_PERFORM, type LyraElement, type LyraEventMap } from './lyra-element.js';
import { createLyraEvent } from './lyra-event.js';
import { noteWrite, writeDefault } from './early-property-writes.js';
import { LYRA_DEFAULT_fieldRequired } from './default-strings/shared.generated.js';
import { resolveLyraString } from './localization-runtime.js';
import type { LyraLocaleStrings } from './localization-types.js';
import {
  SET_ANCHORED_VALIDITY,
  type IntrinsicValidityMessage,
  VALIDITY_ANCHOR,
} from './anchored-validity.js';
import { setCustomState, syncValidityStates } from './custom-states.js';
import { shadowFocusTarget } from './active-element.js';
import { composedContains } from './composed-tree.js';
import { safeNodeType } from './safe-dom-read.js';
import { isPlainDataRecord } from './data-descriptors.js';
import { omittedEmptyStringConverter } from './converters.js';
import {
  getFormOwner,
  setFormOwner,
  type FormOwnerValue,
} from './direct-form-associated.js';
export type { FormOwnerValue };

type Constructor<T> = new (...args: any[]) => T;

/** Properties that decide the validity a form reads from the control without asking it. */
const FORM_READ_CONSTRAINTS: ReadonlySet<string> = new Set([
  'readonly', 'type', 'pattern', 'min', 'max', 'step', 'minlength', 'maxlength', 'length', 'format', 'unit', 'match', 'timeZone', 'validators',
  'minTags', 'maxTags', 'maxEntries', 'keyPattern', 'allowDuplicates', 'valuePresent', 'nonRetaining',
  'disabledDates', 'disabledDaysOfWeek', 'isDateDisabled', 'minRange', 'maxRange', 'today',
]);

interface FormAssociatedInteractionHost extends HTMLElement {
  readonly effectiveDisabled: boolean;
  countsAsInteraction(event: Event): boolean;
  setInteracted(next: boolean): void;
}

/** Shared host listener for `input`/`change` interaction tracking; avoids 2 closures per instance. */
const handleFormAssociatedInputOrChange = (event: Event): void => {
  const host = event.currentTarget as FormAssociatedInteractionHost | null;
  if (host?.countsAsInteraction(event)) host.setInteracted(true);
};

/** Shared host listener for `focusout` interaction tracking; avoids 1 closure per instance. */
const handleFormAssociatedFocusOut = (event: Event): void => {
  const host = event.currentTarget as FormAssociatedInteractionHost | null;
  if (!host || isLiveDisabled(host)) return;
  const related = (event as FocusEvent).relatedTarget;
  if (
    safeNodeType(related) === 1 &&
    composedContains(host, related as Element)
  ) {
    return;
  }
  if (host.countsAsInteraction(event)) host.setInteracted(true);
};

const FORM_ASSOCIATED_DEFAULT_STRINGS = Object.freeze({ fieldRequired: LYRA_DEFAULT_fieldRequired });

/**
 * Builds the session-history/autofill state for a control whose public value is a string array.
 * The state is private to one FACE control, so its key only needs to remain self-consistent; using
 * the current submission name keeps direct callback tests and browser diagnostics intuitive while
 * the reader below intentionally treats the entries as name-independent.
 */
export function createStringArrayFormDataState(name: string, values: readonly string[]): FormData {
  const state = new FormData();
  const key = name || 'value';
  for (const value of values) state.append(key, value);
  return state;
}

/**
 * Reads a string-array FACE state without depending on the control's current `name`. A form owner
 * can rename a control between persistence and restoration; the browser still restores the state
 * that belongs to that element. Wrong state shapes fail closed to an empty value.
 */
export function readStringArrayFormDataState(
  state: string | File | FormData | null,
): string[] {
  if (typeof FormData !== 'function') return [];
  let entries: FormDataEntryValue[];
  try {
    // Invoke the intrinsic rather than an instance-supplied method. Web IDL's FormData brand check
    // accepts a genuine object from another realm while rejecting structural/Symbol.toStringTag
    // lookalikes, and it keeps this restoration path fail-closed when the callback receives a
    // malformed state object.
    entries = [...FormData.prototype.values.call(state as FormData)];
  } catch {
    return [];
  }
  if (entries.some((entry) => typeof entry !== 'string')) return [];
  return entries as string[];
}

/**
 * What `ElementInternals.setFormValue()` accepts for both the submission entry and the
 * session-history/autofill state.
 */
export type FormSubmissionValue = File | string | FormData | null;

/**
 * The seam that lets {@linkcode FormAssociated} carry a value of any type.
 *
 * The mixin owns the *behaviour* (synchronous accessors, dirty/default tracking, the interaction
 * signal, barred-validation short-circuiting, anchored validity layering, reset and state
 * restoration); an adapter supplies only the type-dependent facts the behaviour needs — what
 * "empty" is, how the value reaches `setFormValue()`, whether a given value counts as missing, and
 * how it round-trips through the reflected `value` content attribute. Every member except
 * {@linkcode empty} and {@linkcode toFormValue} has a documented default, so the smallest useful
 * adapter is two lines.
 */
export interface FormValueAdapter<TValue> {
  /**
   * The value of a control that has never been assigned one, the value a form reset falls back to
   * when no `value` attribute is present, and the substitute for a `null`/`undefined` assignment.
   *
   * Handed to every instance by reference, so it must be treated as immutable — freeze an array or
   * object empty value rather than letting one instance's mutation reach every other.
   */
  readonly empty: TValue;

  /**
   * Serializes the live value into the entry the owning `<form>` submits. Returning `null` omits
   * the control from `FormData` entirely, exactly as an unchecked native checkbox does.
   */
  toFormValue(value: TValue): FormSubmissionValue;

  /**
   * Serializes the session-history/autofill state, when it must differ from the submission entry —
   * an unchecked checkbox submits nothing but still has to *restore* as unchecked, and a
   * multi-valued control submits one entry per value but restores from a single `FormData`
   * ({@linkcode createStringArrayFormDataState} builds that shape).
   *
   * Omitted entirely means "the state is the submission value", which is `setFormValue()`'s own
   * one-argument behaviour — not the same as returning `null`, which would erase the state.
   */
  toFormState?(value: TValue): FormSubmissionValue;

  /**
   * Whether this value counts as missing for `valueMissing`. Defaults to
   * {@linkcode isEmptyFormValue}. Override it whenever the default is wrong for the type — a `0`-valued rating is empty,
   * an epoch `Date` is not.
   */
  isEmpty?(value: TValue): boolean;

  /**
   * Parses the reflected `value` content attribute (never `null` — an absent attribute is handled
   * by the mixin and does not reach here). Defaults to the identity, which is only correct when
   * `TValue` is `string`; any other type must supply one or its declarative markup is ignored.
   */
  fromAttribute?(attribute: string): TValue;

  /**
   * Serializes the reset default back to the `value` content attribute. Returning `null` removes
   * the attribute. Defaults to `String(value)`, which is only meaningful when `TValue` is `string`.
   */
  toAttribute?(value: TValue): string | null;

  /**
   * Reads back what {@linkcode toFormState} (or {@linkcode toFormValue}) persisted, for
   * `formStateRestoreCallback`. Defaults to "a string state restores verbatim, anything else falls
   * back to {@linkcode empty}" — the string mixin's long-standing behaviour, which fails closed
   * rather than restoring a wrongly-shaped state.
   */
  fromFormState?(state: FormSubmissionValue): TValue;
}

/** An adapter with every optional member resolved, so the mixin never branches on `undefined`. */
type ResolvedFormValueAdapter<TValue> = Required<Omit<FormValueAdapter<TValue>, 'toFormState'>> &
  Pick<FormValueAdapter<TValue>, 'toFormState'>;

/**
 * The default `valueMissing` emptiness test: `null`/`undefined`, the empty string, an empty array,
 * and an empty plain object are missing; everything else — including `0`, `false`, a `Date`, a
 * `File`, and any class instance — is a real value.
 *
 * Deliberately conservative about objects: only a *plain* object is inspected by key count, because
 * `Object.keys()` reports `0` for a populated `FormData`, `Map` or `Set` and would silently call a
 * filled-in control empty. Reflection is guarded because this is a public helper and the default
 * adapter path accepts consumer-defined values: a revoked or hostile Proxy is a real, non-empty
 * value rather than permission to abort the control's validation/update transaction.
 */
export function isEmptyFormValue(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === 'string') return value === '';
  if (typeof value === 'object') {
    try {
      if (Array.isArray(value)) return value.length === 0;
      // Cross-realm exact: an iframe's plain object counts, a class instance or custom chain never.
      if (isPlainDataRecord(value)) return Object.keys(value).length === 0;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * The string adapter — the mixin's default, and a byte-for-byte statement of the behaviour every
 * existing consumer already has. Exported so a control that wraps or extends the string contract
 * can spread it rather than restating it.
 */
export const stringFormValueAdapter: ResolvedFormValueAdapter<string> = {
  empty: '',
  toFormValue: (value) => value,
  isEmpty: (value) => value === '',
  fromAttribute: (attribute) => attribute,
  toAttribute: (value) => value,
  fromFormState: (state) => (typeof state === 'string' ? state : ''),
};

/** Fills an adapter's optional members with their documented defaults. */
function resolveFormValueAdapter<TValue>(
  adapter: FormValueAdapter<TValue> | undefined,
): ResolvedFormValueAdapter<TValue> {
  if (adapter === undefined) {
    return stringFormValueAdapter as unknown as ResolvedFormValueAdapter<TValue>;
  }
  return {
    empty: adapter.empty,
    toFormValue: (value) => adapter.toFormValue(value),
    ...(adapter.toFormState ? { toFormState: (value: TValue) => adapter.toFormState!(value) } : {}),
    isEmpty: adapter.isEmpty ? (value) => adapter.isEmpty!(value) : isEmptyFormValue,
    fromAttribute: adapter.fromAttribute
      ? (attribute) => adapter.fromAttribute!(attribute)
      : (attribute) => attribute as unknown as TValue,
    toAttribute: adapter.toAttribute
      ? (value) => adapter.toAttribute!(value)
      : (value) => (value == null ? null : String(value)),
    fromFormState: adapter.fromFormState
      ? (state) => adapter.fromFormState!(state)
      : (state) => (typeof state === 'string' ? (state as unknown as TValue) : adapter.empty),
  };
}

/**
 * The shape {@linkcode isBarredFromValidation} reads. Every member is optional because the same
 * predicate answers for the mixin and for the eighteen controls that drive `ElementInternals`
 * directly, and those differ in which barring conditions they can even express (`<lr-checkbox>`
 * has no `readonly`, `<lr-rating>` has no fieldset-independent `effectiveDisabled`, and a control
 * constructed under a DOM shim has no real `ElementInternals` at all).
 */
export interface ValidationCandidate {
  /** Own `disabled` OR any inherited disablement (fieldset, owning group). Preferred over `disabled`. */
  readonly effectiveDisabled?: boolean;
  readonly disabled?: boolean;
  readonly readonly?: boolean;
}

/**
 * Whether constraint validation must not run for this control — the single predicate behind every
 * "barred from constraint validation" condition, so no control can implement three of the four and
 * silently miss the fourth.
 *
 * A barred control is neither `:valid` nor `:invalid` natively — verified against a real
 * `<input required disabled>` and `<input required readonly>`, both of which match neither — so
 * publishing `:state(invalid)`/`:state(user-invalid)` from a disabled required field is what makes
 * the documented `lr-input:state(user-invalid) { border-color: red }` rule paint every disabled
 * field red.
 *
 * `internals.willValidate` is consulted last and only for a real `ElementInternals`: it folds in the
 * platform conditions this library does not model itself (fieldset cascading, a `<datalist>`
 * ancestor), but the `createFallbackInternals()` substitute reports `false` unconditionally, and
 * treating that as "barred" would silently disable validation everywhere `attachInternals()` is
 * missing.
 */
export function isBarredFromValidation(
  host: ValidationCandidate,
  internals?: ElementInternals,
): boolean {
  if (host.effectiveDisabled ?? host.disabled) return true;
  if (host.readonly) return true;
  if (internals) {
    const willValidate = readNativeWillValidate(internals);
    if (willValidate !== undefined) return !willValidate;
  }
  return false;
}

/**
 * Whether a public action (`focus()`, `click()`, clear, steppers, typing) must refuse right now.
 * Reads the component's own `effectiveDisabled` AND the UA's synchronous `:disabled` fieldset
 * cascade, which leads `formDisabledCallback()` by a tick. Replaces the per-class `liveDisabled`
 * getter without adding a member that would collide with subclasses that still declare their own.
 * Server rendering runs lifecycle hooks against a DOM shim without `matches()`, where only the
 * component's own state can answer.
 */
export function isLiveDisabled(host: Element & { readonly effectiveDisabled: boolean }): boolean {
  return host.effectiveDisabled || (typeof host.matches === 'function' && host.matches(':disabled'));
}

/**
 * Whether a `value` write only hands back what the control being edited already holds. A controlled
 * host writes every reported value back, so such a write must leave unfinished text or a running
 * drag alone. A different value, a write after blur and a restored default still replace them.
 */
export function isEditEcho<T>(
  host: Element & { readonly value: T },
  written: T,
  editing = shadowFocusTarget(host) !== null,
): boolean {
  return editing && Object.is(host.value, written) &&
    !(host as unknown as { settingDefaultValue?: boolean }).settingDefaultValue;
}

/** Writes an editor's `value` and always replaces its unfinished text, for the field composing it. */
export const REPLACE_VALUE = Symbol('replace-value');

/** Reads the branded platform value while rejecting {@linkcode createFallbackInternals}'s stand-in. */
function readNativeWillValidate(internals: ElementInternals): boolean | undefined {
  if (typeof ElementInternals !== 'function') return undefined;
  try {
    if (internals instanceof ElementInternals) {
      const value = internals.willValidate;
      return typeof value === 'boolean' ? value : undefined;
    }
    if (Object.getPrototypeOf(internals) === Object.prototype) return undefined;
    const getter = Object.getOwnPropertyDescriptor(ElementInternals.prototype, 'willValidate')?.get;
    if (typeof getter !== 'function') return undefined;
    const value = getter.call(internals);
    return typeof value === 'boolean' ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Mixin members a control can leave out, because its own value model replaces or lacks them. */
export type FormAssociatedOptionalMember = 'value' | 'defaultValue' | 'required';

export interface FormAssociatedValueMember<TValue> {
  /** Reads the current value; writing `null` restores the control's empty/default value. */
  get value(): TValue;
  set value(next: TValue | null);
}

export interface FormAssociatedDefaultValueMember<TValue> {
  /** Reset default on read; null on write removes its markup value. */
  get defaultValue(): TValue;
  set defaultValue(next: TValue | null);
}

export interface FormAssociatedRequiredMember {
  get required(): boolean;
  set required(next: boolean);
}

/** The members every form control has, whatever its value model. */
export interface FormAssociatedCoreInterface<TName extends string | null> {
  get name(): TName;
  set name(next: string | null);
  get customError(): string | null;
  set customError(next: string | null);
  get disabled(): boolean;
  set disabled(next: boolean);
  get effectiveDisabled(): boolean;
  /** Browser-resolved owner on read; accepts an owner id, form element, or `null` on write. */
  get form(): HTMLFormElement | null;
  set form(owner: FormOwnerValue);
  readonly labels: NodeList;
  readonly validity: ValidityState;
  readonly validationMessage: string;
  readonly willValidate: boolean;
  getForm(): HTMLFormElement | null;
  checkValidity(): boolean;
  reportValidity(): boolean;
  setCustomValidity(message: string): void;
  resetValidity(): void;
  formResetCallback(): void;
  formDisabledCallback(disabled: boolean): void;
  formStateRestoreCallback(
    state: FormSubmissionValue,
    reason: 'autocomplete' | 'restore',
  ): void;
  /** @internal */
  [SET_ANCHORED_VALIDITY](flags: ValidityStateFlags, message?: IntrinsicValidityMessage): void;
}

/**
 * Public surface a `FormAssociated`-mixed element exposes to consumers and subclasses.
 *
 * `TValue` defaults to `string`, so every existing reference to the bare
 * `FormAssociatedInterface` keeps its exact former meaning.
 */
export interface FormAssociatedInterface<TValue = string, TName extends string | null = string>
  extends FormAssociatedCoreInterface<TName>,
    FormAssociatedValueMember<TValue>,
    FormAssociatedDefaultValueMember<TValue>,
    FormAssociatedRequiredMember {
  internals: ElementInternals;
  setFormValue(next: TValue): void;
}

/**
 * `internals` of a control that omits members: for its own class only.
 *
 * @public Exported because the declarations of those controls must be able to name it (TS4094).
 */
export declare class FormAssociatedProtectedInternals {
  protected internals: ElementInternals;
}

/** What `FormAssociated()` adds when it omits `Omitted`; `internals` and `setFormValue()` go too. */
export type FormAssociatedWithout<
  TValue,
  TName extends string | null,
  Omitted extends FormAssociatedOptionalMember,
> = FormAssociatedCoreInterface<TName> &
  FormAssociatedProtectedInternals &
  ('value' extends Omitted ? unknown : FormAssociatedValueMember<TValue>) &
  ('defaultValue' extends Omitted ? unknown : FormAssociatedDefaultValueMember<TValue>) &
  ('required' extends Omitted ? unknown : FormAssociatedRequiredMember);

/** Subclass-only transaction seam retained in the mixin's explicit constructor return type. */
export declare class FormAssociatedSubclassInterface<TValue = string> {
  protected captureLiveValueCheckpoint(): {
    readonly value: TValue;
    readonly dirty: boolean;
  };
  protected restoreLiveValueCheckpoint(checkpoint: {
    readonly value: TValue;
    readonly dirty: boolean;
  }): void;
  protected commitFormValue(value: TValue): void;
  protected isMissingValue(): boolean;
  protected get hasInteracted(): boolean;
  protected setInteracted(next: boolean): void;
  protected interactionChanged(): void;
  /** Runs when a non-static native `invalid` event marks this control interacted. */
  protected onInvalidInteraction(): void;
  /** Recomputes intrinsic validity; a control with constraints of its own overrides it. */
  protected updateValidity(): void;
  /** Publishes the shared validity custom states from the current validity. */
  protected syncValidityStates(): void;
  /** Whether a host-level `input`, `change` or `focusout` counts as the user acting on the control. */
  protected countsAsInteraction(event: Event): boolean;
  /** Custom states published after every validity sync; a subclass overriding it calls `super`. */
  protected publishCustomStates(): void;
  /** Consumer-supplied custom validation message, or `''` when none is active. */
  protected get customValidityMessage(): string;
  /** Whether constraint validation is currently barred (delegates to `isBarredFromValidation()`). */
  protected get validationBarred(): boolean;
  /** Re-applies the active validity anchor without changing the reported flags. */
  protected refreshValidityAnchor(): void;
  /** Runs `ElementInternals.checkValidity()` behind the static-check guard after `update`. */
  protected checkValidityWith(update?: () => void): boolean;
  /** Flushes constraints, runs `prepare`, then reports validity through `ElementInternals`. */
  protected reportValidityWith(prepare?: () => void): boolean;
  /** Flushes pending Lit updates so native constraints are current before validity checks. */
  protected syncConstraintsToNative(): void;
  /** Whether validity is read from native controls that only a render updates. Default `true`. */
  protected get validityFollowsRender(): boolean;
}

/**
 * Type-only generic base for form-associated components whose class type parameters appear in
 * their event map or value type (such as `LyraCombobox<Multiple>`). Erased completely at compile
 * time; pair with a single `const Base = FormAssociated(LyraElement, adapter) as unknown as typeof FormAssociatedElementBase`
 * binding so runtime behavior and static checks both see the shared mixin.
 */
export declare abstract class FormAssociatedElementBase<
  Events = LyraEventMap,
  TValue = string,
  TName extends string | null = string,
> extends LyraElement<Events> {
  static formAssociated: boolean;
  internals: ElementInternals;
  get name(): TName;
  set name(next: string | null);
  get value(): TValue;
  set value(next: TValue | null);
  get defaultValue(): TValue;
  set defaultValue(next: TValue | null);
  get customError(): string | null;
  set customError(next: string | null);
  get disabled(): boolean;
  set disabled(next: boolean);
  get required(): boolean;
  set required(next: boolean);
  get effectiveDisabled(): boolean;
  get form(): HTMLFormElement | null;
  set form(owner: FormOwnerValue);
  readonly labels: NodeList;
  readonly validity: ValidityState;
  readonly validationMessage: string;
  readonly willValidate: boolean;
  setFormValue(next: TValue): void;
  getForm(): HTMLFormElement | null;
  checkValidity(): boolean;
  reportValidity(): boolean;
  setCustomValidity(message: string): void;
  resetValidity(): void;
  formResetCallback(): void;
  formDisabledCallback(disabled: boolean): void;
  formStateRestoreCallback(
    state: FormSubmissionValue,
    reason: 'autocomplete' | 'restore',
  ): void;
  /** @internal */
  [SET_ANCHORED_VALIDITY](flags: ValidityStateFlags, message?: IntrinsicValidityMessage): void;
  protected captureLiveValueCheckpoint(): { readonly value: TValue; readonly dirty: boolean };
  protected restoreLiveValueCheckpoint(checkpoint: {
    readonly value: TValue;
    readonly dirty: boolean;
  }): void;
  protected commitFormValue(value: TValue): void;
  protected isMissingValue(): boolean;
  protected get hasInteracted(): boolean;
  protected setInteracted(next: boolean): void;
  protected interactionChanged(): void;
  protected onInvalidInteraction(): void;
  protected updateValidity(): void;
  protected syncValidityStates(): void;
  protected countsAsInteraction(event: Event): boolean;
  protected publishCustomStates(): void;
  protected get customValidityMessage(): string;
  protected get validationBarred(): boolean;
  protected refreshValidityAnchor(): void;
  protected checkValidityWith(update?: () => void): boolean;
  protected reportValidityWith(prepare?: () => void): boolean;
  protected syncConstraintsToNative(): void;
  protected get validityFollowsRender(): boolean;
}

/**
 * Mixin that turns a Lit component into a form-associated custom element via
 * `ElementInternals`, so it participates in native `<form>` submission,
 * validation, and reset — matching Web Awesome's free form controls.
 *
 * `value` uses a hand-written accessor (`noAccessor`) so `setFormValue` runs
 * synchronously on assignment rather than on the async update cycle.
 *
 * The value type is a parameter, not a fixture. `FormAssociated(Base)` is the string control every
 * existing consumer already has — `TValue` defaults to `string` and the supplied-adapter branches
 * below all collapse to the literal code that shipped before. `FormAssociated(Base, adapter)`
 * carries any other type through the same one implementation: `Date`, `string[]`, a structured
 * record. See {@linkcode FormValueAdapter} for the facts an adapter supplies; everything else
 * — the synchronous `noAccessor` accessors, dirty/default tracking, the `input`/`change`/`focusout`
 * interaction signal, `isBarredFromValidation()` short-circuiting, anchored intrinsic/custom
 * validity layering, `formResetCallback` (restores the default, clears dirty and interacted, and
 * deliberately preserves a `setCustomValidity()` message) — is type-independent and is not
 * reimplemented per value type.
 *
 * The explicit return-type annotation is required so TypeScript can emit a
 * declaration file for the (otherwise anonymous) mixin class (avoids TS4094).
 */
export function FormAssociated<
  T extends Constructor<LitElement>,
  TValue = string,
  TName extends string | null = string,
>(
  Base: T,
  valueAdapter?: FormValueAdapter<TValue>,
): T & Constructor<FormAssociatedInterface<TValue, TName> & FormAssociatedSubclassInterface<TValue>>;
/**
 * @internal For a control whose own value model replaces or lacks some members. Those in `omitted`,
 * and `setFormValue()`, do not exist on it, and `internals` is protected. The class then overrides
 * every hook that would read an omitted member: reset, restore, `updateValidity()`,
 * `reportsRequired()`.
 */
export function FormAssociated<
  T extends Constructor<LitElement>,
  TValue,
  TName extends string | null = string,
  Omitted extends FormAssociatedOptionalMember = never,
>(
  Base: T,
  valueAdapter: FormValueAdapter<TValue>,
  omitted: readonly Omitted[],
): T & Constructor<FormAssociatedWithout<TValue, TName, Omitted> & FormAssociatedSubclassInterface<TValue>>;
export function FormAssociated<
  T extends Constructor<LitElement>,
  TValue = string,
  TName extends string | null = string,
>(
  Base: T,
  valueAdapter?: FormValueAdapter<TValue>,
  omitted?: readonly FormAssociatedOptionalMember[],
): T & Constructor<FormAssociatedInterface<TValue, TName> & FormAssociatedSubclassInterface<TValue>> {
  installFormControlLabelSupport();
  const adapter = resolveFormValueAdapter<TValue>(valueAdapter);

  // Installed ONLY when a caller supplied an adapter. The string case keeps Lit's own default
  // converter, byte for byte, rather than an equivalent-looking hand-written one: the reflected
  // `value` attribute is the reset default of every shipped control, and "equivalent-looking" is
  // how a `null` (attribute removed) quietly becomes `''` (attribute set to empty).
  const defaultValueConverter: ComplexAttributeConverter<TValue | null> = {
    fromAttribute: (attribute) => (attribute === null ? null : adapter.fromAttribute(attribute)),
    toAttribute: (value) => (value == null ? null : adapter.toAttribute(value)),
  };

  class FormAssociatedElement extends Base {
    static formAssociated = true;

    // Every subclass reaches `fieldRequired` through `requiredMessage()`, so the mixin adds it to the
    // inherited English defaults that `localize()` reads (subclasses spread `super.defaultStrings`).
    static {
      const inherited = (this as { defaultStrings?: Readonly<LyraLocaleStrings> }).defaultStrings;
      if (inherited && !Object.hasOwn(inherited, 'fieldRequired')) {
        // Writable like an ordinary static field: subclasses assign their own `defaultStrings`.
        Object.defineProperty(this, 'defaultStrings', {
          configurable: true,
          writable: true,
          enumerable: true,
          value: Object.freeze({ ...inherited, ...FORM_ASSOCIATED_DEFAULT_STRINGS }),
        });
      }
    }

    static properties = {
      name: { reflect: true, noAccessor: true, converter: omittedEmptyStringConverter },
      value: { attribute: false, noAccessor: true },
      defaultValue: {
        attribute: 'value',
        reflect: true,
        useDefault: true,
        noAccessor: true,
        ...(valueAdapter ? { converter: defaultValueConverter } : {}),
      },
      customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
      form: { noAccessor: true },
      disabled: { type: Boolean, reflect: true, noAccessor: true },
      required: { type: Boolean, reflect: true, noAccessor: true },
    };

    internals: ElementInternals;
    private validityController: FormControlController;

    private _fieldsetDisabled = false;
    private _disabled = false;
    // Set when the fieldset-derived disabled state flips; `updated()` then recomputes validity
    // against the freshly rendered native field.
    private revalidateAfterRender = false;

    // Hand-written accessor (mirrors `value`/`required` below): native form
    // submission for a form-associated custom element keys its `FormData`
    // entry off the `name` *content attribute*, read synchronously at
    // submission time — an async (Lit-scheduled) reflection would leave a
    // property-only assignment like `el.name = 'foo'` invisible to a
    // same-tick `new FormData(form)`/submit.
    private _name = '';

    private _value: TValue = adapter.empty;
    // What native `defaultValue`/`form.reset()` restores to. Mirrors the
    // `value` *content attribute* only (see `attributeChangedCallback`
    // below) — exactly like native `<input>`: setting the `.value` IDL
    // property (whether from a user typing, a picker commit, or a
    // consumer's own script) never touches `defaultValue`, only
    // `setAttribute('value', ...)`/declarative markup does. Using the
    // property setter itself to capture "whichever assignment happens
    // first" would wrongly let a user's first-ever edit become permanent
    // (a required field could never be reset back to blank again).
    private _defaultValue: TValue = adapter.empty;
    private _valueDirty = false;
    private settingDefaultValue = false;
    private reflectingName = false;
    private reflectingDefaultValue = false;
    private reflectingCustomError = false;
    private reflectingFormOwner = false;
    private reflectingDisabled = false;
    private reflectingRequired = false;

    private _required = false;

    // Gates `:state(user-valid)`/`:state(user-invalid)`, which must stay off a pristine control
    // however invalid it already is — a required-and-empty field is not a user error until the
    // user has had a turn. Mirrors native `:user-invalid`.
    private _hasInteracted = false;
    /** Counts the passes that published the validity states, so that none runs twice in a row. */
    #statePasses = 0;

    constructor(...args: any[]) {
      super(...args);
      const markInteracted = (): void => this.setInteracted(true);
      this.validityController = new FormControlController(this, {
        invalid: (init) => {
          const host = this as unknown as {
            emit?(name: string, detail: null, options: { cancelable: true }): CustomEvent<null>;
          };
          if (typeof host.emit === 'function') return host.emit('lr-invalid', null, init);
          // A plain LitElement has no Lyra emitter. Keep the same event brand and veto semantics.
          const event = createLyraEvent(this.ownerDocument.defaultView?.CustomEvent ?? CustomEvent, 'lr-invalid', null, init);
          this.dispatchEvent(event);
          return event;
        },
        interacted: () => {
          markInteracted();
          this.onInvalidInteraction();
        },
      });
      this.internals = this.validityController.formInternals;
      // Native <input> always has a submission value ("") from construction —
      // without this, a control whose `value` is never touched is entirely
      // absent from FormData instead of present as "". An adapter whose empty
      // value serializes to `null` (an unchecked checkbox's shape) opts out of
      // that on purpose, which is the platform's own behaviour for it.
      this.commitFormValue(this._value);
      // Interaction signals, listened for on the host itself so subclasses need no wiring:
      // `input`/`change` from an internal native control are composed and reach the host (as are
      // the components' own re-emitted copies), and `focusout` is the blur signal — native `blur`
      // neither bubbles nor crosses a shadow boundary, so it can never be observed here.
      // Registered once, in the constructor, so reconnecting cannot stack duplicates.
      // Idempotent: a drag-driven control (`lr-slider`) fires `input` per pointermove, and only
      // the first one can change anything here.

      this.addEventListener('input', handleFormAssociatedInputOrChange);
      this.addEventListener('change', handleFormAssociatedInputOrChange);
      this.addEventListener('focusout', handleFormAssociatedFocusOut);
      this.syncValidityStates();
    }

    get form(): HTMLFormElement | null {
      return getFormOwner(this.internals);
    }

    set form(owner: FormOwnerValue) {
      if (this.reflectingFormOwner) return;
      this.reflectingFormOwner = true;
      try {
        setFormOwner(this, owner);
      } finally {
        this.reflectingFormOwner = false;
      }
    }

    getForm(): HTMLFormElement | null {
      return getFormOwner(this.internals);
    }

    get labels(): NodeList {
      return this.internals.labels;
    }

    get validity(): ValidityState {
      return this.internals.validity;
    }

    get validationMessage(): string {
      return this.internals.validationMessage;
    }

    get willValidate(): boolean {
      return this.internals.willValidate;
    }

    /** @internal */
    [VALIDITY_ANCHOR](): HTMLElement | null {
      return this.renderRoot?.querySelector(
        "input:not([type='hidden']), textarea, select, button, [tabindex]:not([tabindex='-1'])",
      ) ?? null;
    }

    /** @internal */
    [SET_ANCHORED_VALIDITY](flags: ValidityStateFlags, message: IntrinsicValidityMessage = ''): void {
      this.validityController.setValidity(flags, message);
      this.syncValidityStates();
    }

    protected get customValidityMessage(): string {
      return this.validityController.customValidityMessage;
    }

    protected get validationBarred(): boolean {
      return this.isBarredFromValidation();
    }

    protected refreshValidityAnchor(): void {
      this.validityController.refreshAnchor();
    }

    protected checkValidityWith(update?: () => void): boolean {
      return this.validityController.checkValidity(update);
    }

    protected reportValidityWith(prepare?: () => void): boolean {
      return this.validityController.reportValidity(prepare);
    }

    private commitCustomValidity(message: string | null | undefined): void {
      const old = this.customError;
      const normalized = message ?? '';
      this.validityController.setCustomValidity(normalized);
      this.syncValidityStates();

      this.reflectingCustomError = true;
      try {
        reflectAttribute(this, 'custom-error', normalized || null);
      } finally {
        this.reflectingCustomError = false;
      }
      this.requestUpdate('customError', old, { reflect: false });
    }

    /**
     * Sets or clears a consumer-supplied validation error — the standard channel for a
     * server-side rejection ("that email is already registered") that no client-side constraint
     * can express. A non-empty `message` raises `customError` and becomes `validationMessage`,
     * so the control fails `checkValidity()`, blocks submission, and matches `:invalid`; `''`
     * clears it.
     *
     * Clearing restores the control's own computed validity rather than forcing it valid: a
     * required-and-empty field whose custom error is cleared stays `valueMissing`. The custom
     * error also survives every intrinsic recomputation in between (each `value`/constraint
     * change re-runs `updateValidity()`), and a form reset, exactly like a native control —
     * only another `setCustomValidity('')` clears it.
     *
     * The message is caller-supplied content, so it is used verbatim and never localized here.
     */
    setCustomValidity(message: string): void {
      this.commitCustomValidity(message);
    }

    /** Clears consumer-supplied validity and restores the current intrinsic constraints. */
    resetValidity(): void {
      this.commitCustomValidity('');
      this.#settleValidity();
    }

    /** Publishes the six validity states shared by value-adapted and direct FACE controls. */
    protected syncValidityStates(): void {
      this.#statePasses += 1;
      syncValidityStates(this.internals, {
        required: this.reportsRequired(),
        hasInteracted: this._hasInteracted,
        barred: this.isBarredFromValidation(),
      });
      setCustomState(this.internals, 'disabled', this.effectiveDisabled);
      this.publishCustomStates();
    }

    /** Recomputes validity. The states follow with it, unless `updateValidity()` found nothing to set. */
    #settleValidity(): void {
      const passes = this.#statePasses;
      this.updateValidity();
      if (this.#statePasses === passes) this.syncValidityStates();
    }

    /** Hook: whether the `required`/`optional` states report required (a group can require it). */
    protected reportsRequired(): boolean {
      return this.required;
    }

    /** Hook: custom states a subclass publishes next to the six shared validity states. */
    protected publishCustomStates(): void {}

    /** Whether the user has acted on this control yet (gates the `user-*` states). */
    protected get hasInteracted(): boolean {
      return this._hasInteracted;
    }

    /**
     * Records or clears the interaction flag, republishes the validity states and tells a subclass
     * that renders from the flag (an `aria-invalid` that waits for the user) to re-render.
     */
    protected setInteracted(next: boolean): void {
      if (this._hasInteracted === next) return;
      this._hasInteracted = next;
      this.syncValidityStates();
      this.interactionChanged();
    }

    /** Hook: the interaction flag changed. */
    protected interactionChanged(): void {}

    /** Hook: a non-static native `invalid` event marked this control interacted. */
    protected onInvalidInteraction(): void {}

    /**
     * Whether a host-level `input`, `change` or `focusout` counts as the user acting on this
     * control. A control that shows its own focus target inside a wider host (a label with
     * interactive content) narrows it to the events its own control produced.
     */
    protected countsAsInteraction(event: Event): boolean {
      void event;
      return true;
    }

    /** Hook: disablement a subclass inherits from an owner (a group) beyond its own and the fieldset's. */
    protected isDisabledByOwner(): boolean {
      return false;
    }

    /** The `valueMissing` message; a subclass with its own catalog key overrides it. */
    protected requiredMessage(): string {
      // `localize()` honours an unreflected `.locale` and subscribes to catalog changes.
      const localize = (this as unknown as { localize?: (key: string) => string }).localize;
      const resolved = typeof localize === 'function'
        ? localize.call(this, 'fieldRequired')
        : resolveLyraString(
            this,
            'fieldRequired',
            (this as unknown as { strings?: LyraLocaleStrings }).strings,
            undefined,
            undefined,
            FORM_ASSOCIATED_DEFAULT_STRINGS,
          );
      if (resolved.trim()) return resolved;
      const registered = resolveLyraString(
        this,
        'fieldRequired',
        undefined,
        undefined,
        undefined,
        FORM_ASSOCIATED_DEFAULT_STRINGS,
      );
      if (registered.trim()) return registered;
      // The shared default is a plain string, not a plural table.
      return LYRA_DEFAULT_fieldRequired as string;
    }

    /**
     * Whether constraint validation is currently barred — own `disabled`, an ancestor
     * `<fieldset disabled>`, a subclass's `readonly`, or any platform condition `willValidate`
     * knows about. Subclasses read this instead of rebuilding the condition list; overriding it is
     * how a control with an extra barring channel of its own extends the set.
     */
    protected isBarredFromValidation(): boolean {
      return isBarredFromValidation(this as ValidationCandidate, this.internals);
    }

    get name(): string {
      return this._name;
    }

    set name(next: string | null) {
      if (this.reflectingName) return;
      const old = this._name;
      this._name = next ?? '';
      this.reflectingName = true;
      try {
        reflectFormName(this, this._name);
      } finally {
        this.reflectingName = false;
      }
      this.requestUpdate('name', old, { reflect: false });
    }

    /**
     * Pushes `value` to `ElementInternals` through the adapter. The two-argument form is used only
     * when the adapter distinguishes the restored state from the submitted entry — passing
     * `undefined` as a second argument is NOT the same as omitting it (it erases the state), so the
     * call is branched rather than parameterised.
     */
    protected commitFormValue(value: TValue): void {
      const submitted = adapter.toFormValue(value);
      if (adapter.toFormState) this.internals.setFormValue(submitted, adapter.toFormState(value));
      else this.internals.setFormValue(submitted);
    }

    get value(): TValue {
      return this._value;
    }

    set value(next: TValue | null) {
      const old = this._value;
      this._value = next ?? adapter.empty;
      if (!this.settingDefaultValue) this._valueDirty = true;
      this.commitFormValue(this._value);
      this.updateValidity();
      this.requestUpdate('value', old);
    }

    /**
     * Captures the live value together with its native dirty/default relationship so a subclass
     * can offer a reversible preview without turning that preview into a permanent value write.
     * The value itself is retained by identity; callers whose value type is mutable must snapshot
     * that mutable payload before changing it.
     */
    protected captureLiveValueCheckpoint(): { readonly value: TValue; readonly dirty: boolean } {
      return { value: this._value, dirty: this._valueDirty };
    }

    /** Restores a reversible preview without emitting events or changing default-value ownership. */
    protected restoreLiveValueCheckpoint(checkpoint: {
      readonly value: TValue;
      readonly dirty: boolean;
    }): void {
      const old = this._value;
      this._value = checkpoint.value;
      this._valueDirty = checkpoint.dirty;
      this.commitFormValue(this._value);
      this.updateValidity();
      this.requestUpdate('value', old);
    }

    /** The reflected reset default. Changing it does not overwrite a dirty live value. */
    get defaultValue(): TValue {
      return this._defaultValue;
    }

    set defaultValue(next: TValue | null) {
      if (this.reflectingDefaultValue) return;
      const old = this._defaultValue;
      this._defaultValue = next ?? adapter.empty;

      this.reflectingDefaultValue = true;
      try {
        // `next == null` is the "attribute removed" signal and must remove it rather than serialize
        // the empty value; a non-null value whose adapter serializes to `null` (a value with no
        // markup representation) removes it too, which is what Lit's own reflection would do.
        reflectAttribute(this, 'value', next == null ? null : adapter.toAttribute(this._defaultValue));
      } finally {
        this.reflectingDefaultValue = false;
      }

      if (!this._valueDirty) this.restoreLiveValueFromDefault();
      // The synchronous setter owns reflection, including null's absent attribute. A second
      // queued reflection would serialize the normalized empty value and recreate that attribute.
      this.requestUpdate('defaultValue', old, { reflect: false });
    }

    /** Consumer-supplied validity message, reflected through `custom-error`. */
    get customError(): string | null {
      return this.validityController.customValidityMessage || null;
    }

    set customError(next: string | null) {
      if (this.reflectingCustomError) return;
      this.commitCustomValidity(next);
    }

    get disabled(): boolean {
      return this._disabled;
    }

    set disabled(next: boolean) {
      if (this.reflectingDisabled) return;
      const old = this._disabled;
      this._disabled = Boolean(next);
      // FACE omission and barred validation are driven by the live host
      // attribute, so reflection must happen before same-tick form APIs run.
      this.reflectingDisabled = true;
      try {
        this.toggleAttribute('disabled', this._disabled);
      } finally {
        this.reflectingDisabled = false;
      }
      // A fieldset may become disabled while our own attribute already bars the control,
      // producing no separate effective-state reaction. Once the own attribute is absent,
      // the native pseudo-class reveals the remaining cascade, including the first legend.
      if (!this._disabled && typeof this.matches === 'function') {
        this._fieldsetDisabled = this.matches(':disabled');
      }
      // Disabling bars constraint validation, so the intrinsic violation and the `invalid`/
      // `user-invalid` states have to go with it — synchronously, for the same reason the
      // attribute does.
      this.#settleValidity();
      this.requestUpdate('disabled', old, { reflect: false });
    }

    get required(): boolean {
      return this._required;
    }

    set required(next: boolean) {
      if (this.reflectingRequired) return;
      const old = this._required;
      this._required = Boolean(next);
      // A bare `toggleAttribute(name, undefined)` would flip the attribute instead of clearing it.
      this.reflectingRequired = true;
      try {
        this.toggleAttribute('required', this._required);
      } finally {
        this.reflectingRequired = false;
      }
      // `required`/`optional` must flip even for a subclass whose `updateValidity()` override
      // short-circuits without touching validity.
      this.#settleValidity();
      this.requestUpdate('required', old, { reflect: false });
    }

    /** Effective disabled state: this element's own `disabled` OR an ancestor
     *  `<fieldset disabled>`'s inherited state — mirrors native `<input>`, whose
     *  own `disabled` IDL property/attribute is never mutated by a fieldset. */
    get effectiveDisabled(): boolean {
      return this.disabled || this._fieldsetDisabled || this.isDisabledByOwner();
    }

    /** Programmatically set the submitted value (alias kept for clarity). */
    setFormValue(next: TValue): void {
      this.value = next;
    }

    protected isMissingValue(): boolean {
      return adapter.isEmpty(this._value);
    }

    /**
     * Recomputes `ElementInternals`'s validity state. Without this,
     * `internals` defaults to permanently "valid" and `required` never
     * blocks form submission.
     *
     * A control barred from constraint validation (disabled, fieldset-disabled, readonly) reports
     * no violation at all, exactly like a native control: the browser already refuses to *enforce*
     * such a state, and leaving `valueMissing` raised anyway is what leaked `:state(invalid)` onto
     * every disabled required field. Subclasses that override this must start with the same guard;
     * `isBarredFromValidation()` is shared for exactly that reason.
     */
    protected updateValidity(): void {
      if (this.isBarredFromValidation()) {
        this[SET_ANCHORED_VALIDITY]({});
        return;
      }
      // Emptiness is the adapter's answer, never `=== ''`: a `[]`, a `null` date and a `0` rating
      // are each "missing" for their own control and none of them is the empty string.
      if (this.required && this.isMissingValue()) {
        this[SET_ANCHORED_VALIDITY]({ valueMissing: true }, () => this.requiredMessage());
      } else {
        this[SET_ANCHORED_VALIDITY]({});
      }
    }

    /**
     * Pushes any constraint change still queued in Lit's async update onto the internal native
     * control, so a validity query answers from the constraints the consumer has *already* set
     * rather than from the previous render's.
     *
     * `pattern`/`min`/`max`/`step`/`minlength`/`maxlength` reach the inner `<input>`/`<textarea>`
     * through the component's own template, one Lit cycle after assignment — so
     * `el.pattern = '[0-9]+'; el.checkValidity()` in one synchronous block used to answer from the
     * pre-change constraints. Flushing the pending render is what makes them current, rather than
     * re-writing a hand-listed set of attributes here: the template is the only place that knows
     * which constraints a control actually forwards, and several forward a *computed* value
     * (`<lr-time-input>` converts `step` before handing it to its native input), which a blind
     * attribute copy would silently overwrite with the wrong one.
     *
     * Only ever flushes an already-rendered control: forcing the FIRST render early (from the
     * `connectedCallback()` validity pass, say) would move every control's `firstUpdated`/
     * `slotchange` timing, which is not this method's business.
     */
    protected syncConstraintsToNative(): void {
      this.validityController.syncConstraints();
    }

    protected override performUpdate(): void {
      const element = this as unknown as LyraElement;
      const hydrating = element.hydratingServerShadow === true && !this.hasUpdated;
      // Plain Lit has no perform flag. A derived constraint in willUpdate belongs to this render.
      const applying = this.applyingConstraint;
      if (element._lf === undefined) this.applyingConstraint = true;
      try {
        super.performUpdate();
      } finally {
        this.applyingConstraint = applying;
        this.constraintsStale = false;
      }
      // While the update hydrated server markup, a native control kept what the visitor entered.
      // Only now does it hold this element's value, which its validity is read from.
      if (!hydrating || !this.hasUpdated) return;
      this.#settleValidity();
    }

    protected get validityFollowsRender(): boolean {
      return true;
    }

    /** A constraint that no render has applied yet, written where no form could read it. */
    private constraintsStale = false;
    private applyingConstraint = false;

    /**
     * A form reads the stored validity and the `readonly` attribute directly, without asking the
     * control. So a constraint applies in the task that writes it, or as soon as the control has a form. A
     * control that computes validity from its own state keeps the other writes of the task pending.
     */
    override requestUpdate(...args: Parameters<LitElement['requestUpdate']>): void {
      super.requestUpdate(...args);
      const name = args[0];
      // Before the first connect there is no render root, and in the constructor no fields either.
      // Events replayed after a hydrating update are later than that update, so they count.
      if (!FORM_READ_CONSTRAINTS.has(name as string) || !this.renderRoot || this.applyingConstraint ||
          ((this as unknown as LyraElement)._lf & FLAG_IN_PERFORM) !== 0) return;
      this.applyingConstraint = true;
      try {
        if (name === 'readonly' &&
            (this.constructor as typeof LitElement).elementProperties.get('readonly')?.reflect === true) {
          this.toggleAttribute('readonly', Boolean((this as { readonly?: boolean }).readonly));
        }
        if (this.validityFollowsRender) {
          // The first render is still to come; the control then answers from its own properties.
          if (this.hasUpdated && !this.isUpdatePending) return;
          if (!this.getForm()) {
            this.constraintsStale = true;
            return;
          }
          this.syncConstraintsToNative();
        }
        this.#settleValidity();
      } finally {
        this.applyingConstraint = false;
      }
    }

    checkValidity(): boolean {
      return this.validityController.checkValidity(() => this.updateValidity());
    }

    reportValidity(): boolean {
      return this.validityController.reportValidity(() => {
        this.updateValidity();
        // Reporting is what a submit attempt does, and a failed submit is precisely when native
        // `:user-invalid` starts matching — so it counts as interaction only while the control
        // participates in constraint validation.
        if (!this.isBarredFromValidation()) this.setInteracted(true);
        this.syncValidityStates();
      });
    }

    formResetCallback(): void {
      // Restore the constructed default value (native `defaultValue`
      // semantics).
      this._valueDirty = false;
      this.restoreLiveValueFromDefault();
      noteWrite(this, 'value', () => this.restoreLiveValueFromDefault());
      // A reset form is pristine again: drop the interaction flag so the `user-*` states stop
      // matching. The custom error deliberately survives (native `setCustomValidity()` semantics).
      this.setInteracted(false);
      this.syncValidityStates();
      // Controls write this mark with their render; a reset field shows no error from now on.
      this.removeAttribute('data-invalid');
    }

    private restoreLiveValueFromDefault(): void {
      this.settingDefaultValue = true;
      try {
        writeDefault(this, () => { this.value = this._defaultValue; });
      } finally {
        this.settingDefaultValue = false;
      }
      this._valueDirty = false;
    }

    formStateRestoreCallback(
      state: FormSubmissionValue,
      reason: 'autocomplete' | 'restore',
    ): void {
      void reason;
      this.value = adapter.fromFormState(state);
    }

    /**
     * Called by the browser whenever the FACE-computed disabled state changes — an ancestor
     * `<fieldset disabled>` toggling, but ALSO the element's own `disabled` content attribute
     * being added or removed directly. The platform enqueues this as a second, independent
     * custom-element reaction to the same attribute mutation that also drives the `disabled`
     * property setter below. `_fieldsetDisabled` is tracked
     * separately from the consumer's own `disabled` (see `effectiveDisabled`) — a native
     * `<input>`'s own `disabled` IDL property/attribute is never mutated by fieldset cascading, so
     * a consumer's explicit `disabled` must survive the fieldset re-enabling.
     *
     * Skipped entirely while `FormControlController.reflectingDisabled` is set — this call is then guaranteed
     * to be a synchronous echo of a `disabled`-attribute mutation this instance itself is performing
     * (see the shared controller's attribute guard), regardless of whether the
     * platform delivered it before or after this element's own `disabled` property setter ran.
     *
     * Otherwise, only recomputes when doing so would actually change `effectiveDisabled`. Own
     * `disabled` changing already ran this exact validity/state/render sequence via its own setter
     * in the same synchronous tick — redoing it here for a callback that turns out to just be an
     * echo of that same transition was pure redundant work, and, being a second call site, could
     * land inside a *different* in-flight update's `updated()`/`hostUpdated()` window and trip
     * Lit's dev-mode "scheduled an update after an update completed" warning for a render nothing
     * observable ever needed.
     */
    formDisabledCallback(fieldsetDisabled: boolean): void {
      if (this.validityController?.reflectingDisabled) return;
      const before = this.effectiveDisabled;
      this._fieldsetDisabled = fieldsetDisabled;
      if (this.effectiveDisabled === before) return;
      // Cascaded disablement bars constraint validation exactly like the control's own `disabled`,
      // so validity has to be recomputed here rather than merely re-rendered.
      this.#settleValidity();
      // A control that bridges its validity from a rendered native field (`lr-input`'s inner
      // `<input>`) reads that field while it still carries the previous render's `disabled`, which
      // bars it from validation: re-enabling would report no `valueMissing` until the next edit.
      // Recompute once more after the render that hands the new state to the native field.
      this.revalidateAfterRender = true;
      this.requestUpdate();
    }

    /**
     * Recomputes validity after a barring-relevant property has been reflected. `disabled` has a
     * hand-written setter that already does this synchronously; a subclass's `readonly` is a plain
     * reactive property, and the platform reads its reflected *attribute* when it answers
     * `internals.willValidate`, so the recomputation can only be correct once `update()` has run.
     */
    protected override updated(changed: PropertyValues): void {
      super.updated(changed);
      const revalidate = this.revalidateAfterRender;
      this.revalidateAfterRender = false;
      if (!revalidate && !changed.has('readonly') && !changed.has('disabled')) return;
      this.#settleValidity();
    }

    override connectedCallback(): void {
      super.connectedCallback();
      // `required` may already be set from an attribute by the time this
      // runs; reflect validity from the start, not only after the first
      // `value` write.
      if (this.constraintsStale && this.getForm()) this.syncConstraintsToNative();
      this.#settleValidity();
    }

    /** The form that now owns this control reads its validity without asking, so it has to be current. */
    formAssociatedCallback(): void {
      if (!this.constraintsStale || !this.getForm()) return;
      this.syncConstraintsToNative();
      this.#settleValidity();
    }
  }

  if (omitted) {
    // This class belongs to this one call, and Lit has not read `properties` yet.
    const { prototype, properties } = FormAssociatedElement;
    for (const name of [...omitted, 'setFormValue']) {
      Reflect.deleteProperty(prototype, name);
      Reflect.deleteProperty(properties, name);
    }
  }

  return FormAssociatedElement as unknown as T &
    Constructor<FormAssociatedInterface<TValue, TName> & FormAssociatedSubclassInterface<TValue>>;
}

/** Public surface `CheckedFormAssociated` adds: the live and reset-default checked state. */
export interface CheckedFormAssociatedInterface {
  checked: boolean;
  /** Reset default on read; reflects the `checked` attribute. */
  get defaultChecked(): boolean;
  set defaultChecked(next: boolean);
}

/** The slice of the shared validity controller a checked subclass with its own error channel uses. */
export interface CheckedValidityChannel {
  readonly customValidityMessage: string;
  setCustomValidity(message: string): void;
}

/**
 * Subclass-only seams of `CheckedFormAssociated`. Every hook has a default that is correct for a
 * plain checkbox-shaped control; a subclass overrides only what its own owner (a group, a
 * tri-state) changes.
 */
export declare class CheckedFormAssociatedSubclassInterface {
  /** The shared controller, for a subclass that owns a custom-validity channel of its own. */
  protected readonly validityController: CheckedValidityChannel;
  protected updateValidity(): void;
  protected syncValidityStates(): void;
  protected isBarredFromValidation(): boolean;
  /** Whether the user has acted on this control yet (gates the `user-*` states and `aria-invalid`). */
  protected get hasInteracted(): boolean;
  /** Records or clears the interaction flag, republishing the states and re-rendering. */
  protected setInteracted(next: boolean): void;
  /** Disablement inherited from an owning group, on top of own and fieldset disablement. */
  protected isDisabledByOwner(): boolean;
  /** Whether the `required`/`optional` states report required. */
  protected reportsRequired(): boolean;
  /** The `valueMissing` message. */
  protected requiredMessage(): string;
  /** Custom states published next to the shared validity states; override and call `super`. */
  protected publishCustomStates(): void;
  /** Return `false` to ignore a `checked` write that changes nothing (a radio). Default `true`. */
  protected acceptsCheckedWrite(previous: boolean, next: boolean): boolean;
  /** Runs after every accepted `checked` write (veto-guard bookkeeping, owner notification). */
  protected checkedWritten(previous: boolean): void;
  /** Runs after every `value` write. */
  protected valueWritten(previous: string): void;
  /** Updates live checkedness on behalf of a peer without making a pristine control dirty. */
  protected setCheckedPreservingDirty(value: boolean): void;
  /** Restores the live checked state from the reset default and clears the dirty flag. */
  protected restoreCheckedFromDefault(): void;
}

/** The base mixin's members the checked layer calls; they are not part of its public typing. */
interface CheckedBaseMembers {
  updateValidity(): void;
  syncValidityStates(): void;
  setInteracted(next: boolean): void;
}
const baseOf = (element: object): CheckedBaseMembers => element as unknown as CheckedBaseMembers;

/**
 * `FormAssociated` for checkbox, switch and radio shaped controls: the string `value` (default
 * `'on'`, mirrored to the `value` attribute like a native checkbox) is submitted only while
 * `checked`, `checked` has native dirty/default semantics, reset and restore round-trip it, and
 * `required` means "must be checked".
 *
 * Group-owned controls extend it through the {@linkcode CheckedFormAssociatedSubclassInterface}
 * hooks: `isDisabledByOwner()` for group disablement, `acceptsCheckedWrite()` /
 * `checkedWritten()` / `valueWritten()` for veto-guard and owner bookkeeping,
 * `updateValidity()` / `requiredMessage()` for the violation and its message, and
 * `publishCustomStates()` for extra `:state()` flags. Interaction is the subclass's own signal (the
 * internal control's blur, a committed toggle), so host-level `input`/`change`/`focusout` never
 * count.
 */
export function CheckedFormAssociated<T extends Constructor<LitElement>>(
  Base: T,
): T &
  Constructor<
    FormAssociatedInterface &
      FormAssociatedSubclassInterface &
      CheckedFormAssociatedInterface &
      CheckedFormAssociatedSubclassInterface
  > {
  class CheckedElement extends FormAssociated(Base) {
    static properties = {
      checked: { attribute: false, noAccessor: true },
      defaultChecked: {
        attribute: 'checked',
        type: Boolean,
        reflect: true,
        useDefault: true,
        noAccessor: true,
      },
      // `value` is the content attribute, exactly as on a native checkbox; the base mixin's
      // separate reset-default channel does not apply to a checked control.
      defaultValue: { attribute: false, noAccessor: true },
      value: { reflect: true, noAccessor: true },
    };

    private _checked = false;
    private _checkedValue = 'on';
    private _defaultChecked = false;
    private _checkedDirty = false;
    private settingDefaultChecked = false;
    private reflectingDefaultChecked = false;
    private reflectingValue = false;

    get checked(): boolean {
      return this._checked;
    }

    set checked(next: boolean) {
      const old = this._checked;
      const value = Boolean(next);
      if (!this.settingDefaultChecked) this._checkedDirty = true;
      if (!this.acceptsCheckedWrite(old, value)) {
        noteWrite(this, 'checked');
        return;
      }
      this._checked = value;
      this.commitFormValue(this.value);
      baseOf(this).updateValidity();
      this.requestUpdate('checked', old);
      this.checkedWritten(old);
    }

    get defaultChecked(): boolean {
      return this._defaultChecked;
    }

    set defaultChecked(next: boolean) {
      if (this.reflectingDefaultChecked) return;
      const old = this._defaultChecked;
      this._defaultChecked = Boolean(next);
      this.reflectingDefaultChecked = true;
      try {
        this.toggleAttribute('checked', this._defaultChecked);
      } finally {
        this.reflectingDefaultChecked = false;
      }
      if (!this._checkedDirty) this.restoreCheckedFromDefault();
      this.requestUpdate('defaultChecked', old, { reflect: false });
    }

    /** The submitted value while checked; `null` restores the absent-attribute default `'on'`. */
    override get value(): string {
      return this._checkedValue;
    }

    override set value(next: string | null) {
      if (this.reflectingValue) return;
      const old = this._checkedValue;
      this._checkedValue = next ?? 'on';
      this.reflectingValue = true;
      try {
        if (next == null) {
          if (this.hasAttribute('value')) this.removeAttribute('value');
        } else if (this.getAttribute('value') !== this._checkedValue) {
          this.setAttribute('value', this._checkedValue);
        }
      } finally {
        this.reflectingValue = false;
      }
      this.commitFormValue(this._checkedValue);
      baseOf(this).updateValidity();
      this.valueWritten(old);
      // Reflection is synchronous and source-sensitive above. Keep Lit's public reflection
      // metadata, but never queue a second reflection that could turn a same-tick null reset back
      // into `on`.
      this.requestUpdate('value', old, { reflect: false });
    }

    /** Native `defaultValue` of a checkbox is the `value` attribute itself. */
    override get defaultValue(): string {
      return this.value;
    }

    override set defaultValue(next: string | null) {
      this.value = next;
    }

    protected acceptsCheckedWrite(previous: boolean, next: boolean): boolean {
      void previous;
      void next;
      return true;
    }

    protected checkedWritten(previous: boolean): void {
      void previous;
    }

    protected valueWritten(previous: string): void {
      void previous;
    }

    protected override interactionChanged(): void {
      this.requestUpdate();
    }

    protected override countsAsInteraction(): boolean {
      return false;
    }

    protected override publishCustomStates(): void {
      setCustomState(this.internals, 'checked', Boolean(this._checked));
    }

    protected override commitFormValue(value: string): void {
      const checked = Boolean(this._checked);
      this.internals.setFormValue(checked ? value : null, checked ? 'checked' : 'unchecked');
    }

    protected override isMissingValue(): boolean {
      return !this._checked;
    }

    protected setCheckedPreservingDirty(value: boolean): void {
      const previous = this.settingDefaultChecked;
      this.settingDefaultChecked = true;
      try {
        this.checked = value;
      } finally {
        this.settingDefaultChecked = previous;
      }
    }

    protected restoreCheckedFromDefault(): void {
      writeDefault(this, () => this.setCheckedPreservingDirty(this._defaultChecked));
      this._checkedDirty = false;
    }

    override formResetCallback(): void {
      this.restoreCheckedFromDefault();
      noteWrite(this, 'checked', () => this.restoreCheckedFromDefault());
      // A reset form is pristine again; the custom error deliberately survives.
      baseOf(this).setInteracted(false);
      baseOf(this).syncValidityStates();
    }

    override formStateRestoreCallback(
      state: FormSubmissionValue,
      reason: 'autocomplete' | 'restore',
    ): void {
      void reason;
      this.checked = state === 'checked';
    }
  }

  return CheckedElement as unknown as T &
    Constructor<
      FormAssociatedInterface &
        FormAssociatedSubclassInterface &
        CheckedFormAssociatedInterface &
        CheckedFormAssociatedSubclassInterface
    >;
}
