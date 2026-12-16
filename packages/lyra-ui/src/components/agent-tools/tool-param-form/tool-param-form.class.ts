export type {} from '../../forms/select/select.class.js';
import { omittedEmptyStringConverter } from '../../../internal/converters.js';
export type {} from '../../forms/combobox/option.class.js';
export type {} from '../../forms/input/number-input.class.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { StructuredFormValidityController } from '../../../internal/form-validator-runtime.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { FormControlController, reflectFormName } from '../../../internal/form-control-controller.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { tag } from '../../../internal/prefix.js';
import { html, noChange, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import {
  LyraElement,
  type LyraEventDetailSnapshot,
} from '../../../internal/lyra-element.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import {
  resolveValidityAnchor,
  VALIDITY_ANCHOR,
} from '../../../internal/anchored-validity.js';
import { syncValidityStates } from '../../../internal/custom-states.js';
import { styles } from './tool-param-form.styles.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { EMPTY_SCHEMA, MAX_ENUM_OPTIONS, MAX_SCHEMA_FIELDS, snapshotFormValue, snapshotSchema, type SchemaSnapshot } from './tool-param-snapshot.js';
import { toolParamChoices, toolParamConstraintFailure, validToolParamConstraints } from './tool-param-constraints.js';
import type { FlatToolParamSchema, ToolParamFormProperty, ToolParamFormValue } from './tool-param-types.js';
export type { FlatToolParamSchema, ToolParamFormProperty, ToolParamFormPropertyType, ToolParamFormPrimitive, ToolParamFormValue, ToolParamStringFormat, ToolParamEnumOption, ToolParamEnumItems } from './tool-param-types.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraNumberInput } from '../../forms/input/number-input.class.js';
import { getListFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import {
  getFormOwner,
  isBarredFromValidation,
  isLiveDisabled,
  setFormOwner,
  type FormOwnerValue,
} from '../../../internal/form-associated.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_fieldMustBeBoolean, LYRA_DEFAULT_fieldMustBeInteger, LYRA_DEFAULT_fieldMustBeNumber, LYRA_DEFAULT_fieldMustBeOneOf, LYRA_DEFAULT_fieldMustBeString, LYRA_DEFAULT_fieldMustEqual, LYRA_DEFAULT_schemaMustBeObject, LYRA_DEFAULT_schemaPropertiesMustBeFlat, LYRA_DEFAULT_toolParamBooleanFalse, LYRA_DEFAULT_toolParamBooleanTrue, LYRA_DEFAULT_toolParamBooleanUnset, LYRA_DEFAULT_toolParamFormat, LYRA_DEFAULT_toolParamInvalidConstraint, LYRA_DEFAULT_toolParamInvalidSelection, LYRA_DEFAULT_toolParamMaxItems, LYRA_DEFAULT_toolParamMaxLength, LYRA_DEFAULT_toolParamMaximum, LYRA_DEFAULT_toolParamMinItems, LYRA_DEFAULT_toolParamMinLength, LYRA_DEFAULT_toolParamMinimum, LYRA_DEFAULT_toolParamMissingProperty, LYRA_DEFAULT_toolParamSchemaLimit, LYRA_DEFAULT_valueMustBeSerializable } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_noData, LYRA_DEFAULT_unsupportedFieldType } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

installFormControlLabelSupport();

/** A single-choice selection error names its choices only up to this many. */
const MAX_LISTED_CHOICES = 10;

function sameErrors(left: Record<string, string>, right: Record<string, string>): boolean {
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length
    && keys.every((key) => Object.hasOwn(right, key) && left[key] === right[key]);
}

function sameSchema(left: FlatToolParamSchema, right: FlatToolParamSchema): boolean {
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

export interface LyraToolParamFormEventMap {
  'lr-invalid': CustomEvent<null>;
  'lr-validity-change': CustomEvent<LyraEventDetailSnapshot<{
    readonly valid: boolean;
    readonly errors: Readonly<Record<string, string>>;
  }>>;
  'lr-input': CustomEvent<LyraEventDetailSnapshot<{ readonly value: ToolParamFormValue }>>;
  'lr-change': CustomEvent<LyraEventDetailSnapshot<{ readonly value: ToolParamFormValue }>>;
  input: Event;
  change: Event;
  blur: FocusEvent;
  focus: FocusEvent;
}
/**
 * `<lr-tool-param-form>` — renders one form control per top-level property
 * of a JSON Schema object, for ad hoc tool invocation or approval-editing UIs
 * (e.g. "the agent wants to call `create_event(title, attendees, allDay)` —
 * let the user tweak the arguments before running it").
 *
 * **Scope limitation (intentional, not accidental):** this renderer only
 * understands a *flat* object schema — every `properties` entry must be
 * `'string'`, `'number'`, `'integer'`, `'boolean'`, or a bounded string-enum array.
 * It validates Unicode string lengths, email/URI/date/date-time formats, numeric minimum/maximum,
 * and minItems/maxItems. String `oneOf` and array `items.anyOf` accept only titled string constants;
 * `enumNames` remains supported for existing schemas. Primitive `const` is enforced.
 * Nested objects, arbitrary arrays/combinators, `$ref`, patterns and schema-valued
 * `additionalProperties` are not read. A full
 * JSON-Schema-to-form renderer is
 * out of scope for this component; a property whose `type` isn't one of the
 * supported shapes renders a visible "Unsupported field type" note and marks the
 * form invalid instead of silently dropping it or throwing.
 * A schema is additionally bounded to 100 fields and 500 enum choices per field. Exceeding either
 * ceiling fails the form closed with a localized form-wide error while the bounded prefix remains
 * available for inspection; malformed null/array property definitions fail as schema errors rather
 * than being misreported as value-serialization failures.
 *
 * Fields render in `Object.keys(schema.properties)` order (insertion order,
 * which is reliable for a plain object's string keys). A nonblank field title labels its control, with the property key as the fallback; `description` renders as helper text below
 * the control; a key listed in `required` gets a visible `*`. The outer component owns validation
 * because JSON Schema `required` means property presence, unlike HTML controls' nonempty/must-check
 * semantics. Boolean fields therefore expose explicit unset/true/false values instead of
 * conflating an absent property with `false`.
 *
 * Deliberately no top-level `label`/`hint`/`errorText` chrome (unlike
 * `<lr-checkbox-group>`'s own trio, despite both being compound, multi-item
 * form controls): every field already carries its own per-field
 * `label`/`description`/`error` parts above, and this whole control is
 * meant to be composed inside a consumer's own dialog/section (e.g. "Approve
 * `create_event` call?") that already supplies the surrounding heading and
 * context — a second, redundant outer label here would just repeat it. A
 * form-wide validation summary is still available via the `error` part
 * (`class="form-error"`), driven by `reportValidity()`.
 * The `base` wrapper is always the accessible `role="group"`, so a native external `<label for>`
 * pointing at this form-associated host can name it via the external-label bridge. A host
 * `aria-label` wins by attribute presence (including an explicitly empty value), forwarded onto
 * that same `base` wrapper — matching `<lr-rubric-form>`'s identical pattern. Every generated field
 * retains its own more specific name either way.
 *
 * This component owns no Submit/Cancel/Approve chrome — a consumer composes
 * it inside their own dialog (e.g. a tool-approval dialog) and reads
 * `.value`/`.errors`/`checkValidity()` (or calls `reportValidity()` right
 * before acting, which also reveals any inline errors that user interaction
 * hasn't surfaced yet).
 *
 * `value` is exactly what the consumer last set it to — a field with no
 * entry in `value` but a schema `default` displays (and is *emitted*, via
 * `lr-input`) as that default, but the `value` *property* itself is left
 * alone until the user actually edits that field. This mirrors an
 * uncontrolled `<input placeholder>` not writing to `.value`, and means the
 * very first `lr-input` a consumer receives already carries every default
 * resolved, so round-tripping `e.detail.value` back into `.value` converges
 * after one edit. JSON Schema defines `default` as an annotation; this form
 * renderer deliberately materializes it before validation and submission,
 * so a valid default can satisfy `required` here.
 *
 * Optional native `<form>` participation is implemented via `ElementInternals`
 * attached directly (this component's value is a whole object, not a plain
 * string, so the `FormAssociated` string-value mixin doesn't fit — same
 * shape as `<lr-combobox>`'s array-valued case). This is a nice-to-have
 * layered on top of the primary integration contract (`value` +
 * `lr-input`/`lr-validity-change`), not a requirement: a consumer that
 * never puts this inside a `<form>` loses nothing.
 * The first render captures the bound value as the native reset default.
 * `form.reset()` restores a fresh clone of that default, clears touched and
 * interaction state, and preserves any consumer-set custom validity message,
 * matching native controls' separation between reset state and custom errors.
 *
 * @customElement lr-tool-param-form
 * @event {Event} input - Native notification after a user edits the aggregate value.
 * @event {Event} change - Native notification after a user commits an aggregate value edit.
 * @event lr-change - A user committed an edit; detail is `{ value }` with the complete value snapshot.
 * @event lr-input - A field's value changed. `detail: { value }` — the
 * full current value object (every property, defaults resolved), not just
 * the field that changed.
 * @event lr-validity-change - Effective native validity or errors changed. The frozen
 * `detail: { valid, errors }` includes custom errors and own/fieldset validation barring.
 * @event {FocusEvent} focus - Re-dispatched when a generated native `'string'` text input receives focus.
 * Composed controls (`<lr-select>`, `<lr-number-input>`) already expose their own bubbling,
 * composed bridge.
 * @event {FocusEvent} blur - Re-dispatched when a generated native `'string'` text input loses focus.
 * @event lr-invalid - The complete parameter form failed a validity check. Cancelable;
 * preventing it also prevents the native `invalid` event's default validation UI.
 * @csspart base - The outer wrapper around all fields.
 * @csspart field - One property's wrapper (label + control + description + error).
 * @csspart label - A field's label.
 * @csspart control - The native `<input>` for a `'string'` (non-enum) field, or the composed
 * `<lr-number-input>` for a `'number'`/`'integer'` field (its own increment/decrement steppers
 * replace the field type's native spin buttons — see `<lr-number-input>`'s own docs for its
 * further-forwarded parts). Not present on the `'boolean'`/enum (`<lr-select>`) or
 * unsupported-type fallback branches.
 * @csspart description - A text field's helper text; composed controls show their own hint.
 * @csspart error - A text field's or the form's validation message; composed controls show their own.
 * @csspart unsupported - The fallback note rendered in place of a control for
 * a property whose `type` is outside this renderer's scope.
 * @csspart empty - The message shown when `schema.properties` has no entries.
 * @cssprop [--lr-form-control-required-content=' *'] - The required-field marker rendered after the
 * `label` part of every field whose key is listed in the schema's `required` array — per field
 * here, not per host, because this control's value is a whole object. Set it to `''` to suppress
 * the marker, or to any other quoted string (`' (required)'`, a localized word) to replace it.
 * Caller-supplied content, so it is never localized here.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Color of that marker,
 * retunable without touching any other danger-coloured surface.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * marker.
 * @cssprop [--lr-tool-param-form-invalid-border-color=var(--lr-color-danger)] - Border color of
 * an invalid generated native text input (number and integer fields compose `<lr-number-input>`).
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - The schema declares at least one required property. Requiredness is
 * per-property here (the value is an object), so this is the whole-control reading: "this form
 * demands something of the user".
 * @cssstate optional - The schema declares no required property.
 * @cssstate valid - Every field currently satisfies the supported schema subset, whether or not the
 * user has touched anything.
 * @cssstate invalid - At least one field, or the schema shape itself, is currently in error.
 * @cssstate user-valid - `valid`, and the user has interacted: edited a field, left one,
 * `reportValidity()`, or a submission attempt. Not after a silent `checkValidity()` alone.
 * @cssstate user-invalid - `invalid`, and the user has interacted. A pristine required field is
 * invalid but deliberately does not match this, so a consumer's `:state(user-invalid)` styling
 * cannot paint the form red before the user has typed anything. A form reset makes it pristine
 * again.
 * @cssprop [--lr-tool-param-form-control-hover-border-color=var(--lr-color-brand)] - Border color of a hovered, editable text control; read-only fields keep their resting edge.
 * @status stable
 * @since 4.0.0
 */
export class LyraToolParamForm extends LyraFormControlElement<LyraToolParamFormEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldMustBeBoolean: LYRA_DEFAULT_fieldMustBeBoolean,
    fieldMustBeInteger: LYRA_DEFAULT_fieldMustBeInteger,
    fieldMustBeNumber: LYRA_DEFAULT_fieldMustBeNumber,
    fieldMustBeOneOf: LYRA_DEFAULT_fieldMustBeOneOf,
    fieldMustBeString: LYRA_DEFAULT_fieldMustBeString,
    fieldMustEqual: LYRA_DEFAULT_fieldMustEqual,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    noData: LYRA_DEFAULT_noData,
    schemaMustBeObject: LYRA_DEFAULT_schemaMustBeObject,
    schemaPropertiesMustBeFlat: LYRA_DEFAULT_schemaPropertiesMustBeFlat,
    toolParamBooleanFalse: LYRA_DEFAULT_toolParamBooleanFalse,
    toolParamBooleanTrue: LYRA_DEFAULT_toolParamBooleanTrue,
    toolParamBooleanUnset: LYRA_DEFAULT_toolParamBooleanUnset,
    toolParamFormat: LYRA_DEFAULT_toolParamFormat,
    toolParamInvalidConstraint: LYRA_DEFAULT_toolParamInvalidConstraint,
    toolParamInvalidSelection: LYRA_DEFAULT_toolParamInvalidSelection,
    toolParamMaxItems: LYRA_DEFAULT_toolParamMaxItems,
    toolParamMaxLength: LYRA_DEFAULT_toolParamMaxLength,
    toolParamMaximum: LYRA_DEFAULT_toolParamMaximum,
    toolParamMinItems: LYRA_DEFAULT_toolParamMinItems,
    toolParamMinLength: LYRA_DEFAULT_toolParamMinLength,
    toolParamMinimum: LYRA_DEFAULT_toolParamMinimum,
    toolParamMissingProperty: LYRA_DEFAULT_toolParamMissingProperty,
    toolParamSchemaLimit: LYRA_DEFAULT_toolParamSchemaLimit,
    unsupportedFieldType: LYRA_DEFAULT_unsupportedFieldType,
    valueMustBeSerializable: LYRA_DEFAULT_valueMustBeSerializable,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static formAssociated = true;
  static override styles = [LyraElement.styles, sizes, styles];
  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-validity-change',
    'lr-input',
    'lr-change',
  ]);

  static override properties = {
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
    // An empty name stays absent from markup when Lit reflects it, as `reflectFormName()` leaves it.
    name: { reflect: true, noAccessor: true, converter: omittedEmptyStringConverter },
    schema: { attribute: false, noAccessor: true },
    value: { attribute: false, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
  };

  // The true (touched-independent) per-field error set, recomputed by the
  // synchronous schema/value accessors so native validity APIs and the next
  // render observe the same state. Exposed publicly (read-only) via the
  // `errors` getter below, under a leading underscore so the getter itself
  // can be named plain `errors` without a collision.
  @state() private _errors: Record<string, string> = Object.create(null);
  @state() private _formError = '';
  @state() private showFormError = false;
  // Which fields have been visited (focusout'd) at least once — gates only
  // the *visual* error/aria-invalid presentation, matching every other
  // form control in this library (lr-select/lr-combobox/lr-model-select
  // all avoid flashing red before the user has touched anything).
  @state() private touchedFields = new Set<string>();

  private internals: ElementInternals;
  private validityController: FormControlController;
  /** Consumer-supplied validation message reflected through `custom-error`. */
  declare customError: string | null;
  private baseId = nextId('tool-param-form');
  private _fieldsetDisabled = false;
  private _name = '';
  private _schema: FlatToolParamSchema = EMPTY_SCHEMA;
  private schemaInputShapeError: SchemaSnapshot['shapeError'] = '';
  private schemaInputExceededLimits = false;
  private _value: ToolParamFormValue = Object.freeze({});
  /** Last caller-assigned inputs: a parent re-committing the same binding is not a change. */
  private lastSchemaInput: unknown = EMPTY_SCHEMA;
  private lastValueInput: unknown = this._value;
  private valueInputInvalid = false;
  private valueInputTruncated = false;
  private defaultValueSnapshot: ToolParamFormValue = Object.freeze({});
  private validationLocale = '';
  private validationCatalog = '';
  private _effectiveValue: ToolParamFormValue = Object.freeze({});
  private _validityFlags: ValidityStateFlags = {};
  private _disabled = false;
  private readonly structuredValidity = new StructuredFormValidityController(this, {
    baseErrorMessage: () => this.validityController.customValidityMessage || this._formError,
    fieldErrors: () => this._errors,
    validityController: () => this.validityController,
    reveal: () => this.revealErrors(),
    emit: snapshot => this.emit('lr-validity-change', snapshot),
    barred: () => this.barredFromValidation,
  });
  // Gates the `user-valid`/`user-invalid` custom states only. Deliberately
  // separate from `touchedFields`: that set is per-field and is also filled
  // wholesale by `reportValidity()` *when there are errors*, so a
  // `reportValidity()` that passes would leave it empty and a valid form
  // could never reach `user-valid`. This flag answers the different
  // question "has the user done anything at all here yet" -- set on a field edit/blur, or by
  // interactive validation (`reportValidity()` or a submission attempt, via
  // `installInteractionOnInvalid()`); a silent `checkValidity()` alone never sets it.
  private hasInteracted = false;
  private readonly errorAnnouncements = new AnnouncementSinkController(this, {eager: ['assertive']});
  private visibleErrorSnapshot = new Map<string, string>();
  private suppressNextErrorAnnouncement = true;
  // Active `<lr-number-input>` edits keyed by property name; `true` marks an unparseable draft
  // (`validity.badInput`). Kept while editing so re-renders do not overwrite partial localized text.
  private numberDrafts = new Map<string, boolean>();
  private pendingNestedValueSync = false;
  private reportValidityGeneration = 0;

  constructor() {
    super();
    this.validityController = new FormControlController(this, {
      invalid: (init) => this.emit('lr-invalid', null, init),
      interacted: this.markInteracted,
      customError: () => this.validityController.customValidityMessage,
    });
    this.internals = this.validityController.formInternals;
    this.syncFormState();
  }

  get form(): HTMLFormElement | null {
    return getFormOwner(this.internals);
  }
  set form(owner: FormOwnerValue) {
    setFormOwner(this, owner);
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | undefined {
    const field = this.firstInvalidField();
    if (field) {
      const input = field.querySelector<HTMLElement>('input.control');
      if (input) return input;
      for (const child of field.children) {
        const anchor = resolveValidityAnchor(child);
        if (anchor) return anchor;
      }
    }
    return this.firstMissingPropertyError();
  }

  private firstInvalidField(): HTMLElement | undefined {
    if (!this.renderRoot) return undefined;
    const [firstKey, ...remainingKeys] = Object.keys(this._errors);
    if (firstKey === undefined) return undefined;
    const fields = Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[part="field"]'));
    const first = fields.find((candidate) => candidate.dataset['key'] === firstKey);
    if (first || remainingKeys.length === 0) return first;
    const byKey = new Map<string, HTMLElement>();
    for (const field of fields) {
      const key = field.dataset['key'];
      if (key !== undefined && !byKey.has(key)) byKey.set(key, field);
    }
    for (const key of remainingKeys) {
      const field = byKey.get(key);
      if (field) return field;
    }
    return undefined;
  }

  private get missingRequiredKeys(): string[] {
    const properties = this.schemaProperties;
    return this.requiredKeys.filter(
      (key) => !Object.hasOwn(properties, key) && Object.hasOwn(this._errors, key) && Boolean(this._errors[key]),
    );
  }

  private firstMissingPropertyError(): HTMLElement | undefined {
    if (!this.renderRoot) return undefined;
    const errors = new Map(Array.from(
      this.renderRoot.querySelectorAll<HTMLElement>('[part="error"][data-missing-property]'),
      (error) => [error.dataset['key'], error],
    ));
    for (const key of Object.keys(this._errors)) {
      const error = errors.get(key);
      if (error) return error;
    }
    return undefined;
  }

  private focusFirstControl(options?: FocusOptions): void {
    if (!this.renderRoot) return;
    const controls = this.renderRoot.querySelectorAll<HTMLElement>(`input.control, ${tag('select')}, ${tag('number-input')}`);
    for (const control of controls) {
      const disabled = (control as HTMLElement & { disabled?: boolean }).disabled
        || control.getAttribute('aria-disabled') === 'true';
      if (!disabled) {
        control.focus(options);
        return;
      }
    }
  }

  /** Forwards host clicks to the first rendered form field so the component behaves like a regular
   *  control from caller code and event re-dispatch paths.
   */
  override click(): void {
    if (isLiveDisabled(this)) return;
    this.focusFirstControl();
  }

  /** Moves focus to the first enabled rendered field, mirroring {@link click}, so the host behaves
   *  like a regular focusable control -- see the class doc's "behaves like a regular control" note.
   */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    this.focusFirstControl(options);
  }

  /** Blurs whichever nested field currently holds focus. */
  override blur(): void {
    const active = deepActiveElementIn(this.isConnected ? this.shadowRoot : null);
    if (active && typeof (active as HTMLElement).blur === 'function') {
      (active as HTMLElement).blur();
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.errorAnnouncements.adopted();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.suppressNextErrorAnnouncement = true;
      this.requestUpdate();
    }
    // Seed `errors`/`internals` validity synchronously at connect time —
    // `checkValidity()`/a wrapping `<form>`'s own `reportValidity()` must
    // see the correct answer even if called before Lit's first (async)
    // update has run, mirroring lr-select's/lr-checkbox's identical
    // connectedCallback -> updateValidity() call.
    this.syncFormState();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.reportValidityGeneration += 1;
    this.suppressNextErrorAnnouncement = true;
  }

  /** `value`, with any property missing from it filled in from `schema`'s own `default` — see the class doc. */
  get effectiveValue(): ToolParamFormValue {
    return this._effectiveValue;
  }

  private get schemaProperties(): Readonly<Record<string, ToolParamFormProperty>> {
    return this._schema.properties;
  }

  private get requiredKeys(): readonly string[] {
    return this._schema.required ?? Object.freeze([]);
  }

  /** The value a schema property takes while its key is absent from `value`: `const` wins over
   * `default` only for controls rendered read-only (non-enum string text inputs and number/integer
   * fields), so a boolean or choice `const` still requires explicit confirmation. */
  private schemaFallback(prop: ToolParamFormProperty): unknown {
    const supportsConstFallback =
      (prop.type === 'string' && !toolParamChoices(prop)?.length) ||
      prop.type === 'number' ||
      prop.type === 'integer';
    return supportsConstFallback && prop.const !== undefined ? prop.const : prop.default;
  }

  private resolveEffectiveValue(): ToolParamFormValue {
    const props = this.schemaProperties;
    const out: Record<string, unknown> = { ...this.value };
    for (const [key, prop] of Object.entries(props)) {
      // `hasOwnProperty`, not `out[key] === undefined` — a number field the
      // user has explicitly cleared is `{ days: undefined }` (a real own
      // property, via the `{...this.value, [key]: val}` spread in
      // setFieldValue()), and must stay cleared rather than silently
      // snapping back to its default just because its current value also
      // happens to be `undefined`. Only a key genuinely absent from `value`
      // (never touched, or reset back to `{}`) falls back to a default.
      const fallback = this.schemaFallback(prop);
      if (!Object.prototype.hasOwnProperty.call(this.value, key) && fallback !== undefined) {
        Object.defineProperty(out, key, {
          configurable: true,
          enumerable: true,
          writable: true,
          value: fallback,
        });
      }
    }
    return snapshotFormValue(out).value;
  }

  /** Detached, deeply frozen schema snapshot. At most 100 fields, 100 required keys, and 500 enum
   * choices per field are retained. Oversized assignments remain invalid until replaced; reassign
   * the schema after changing it; re-assigning the same object is not a change. A structurally
   * different schema starts a fresh form: visited fields and revealed errors are cleared, so a
   * same-named field of the new schema stays quiet until the user touches it. */
  get schema(): FlatToolParamSchema {
    return this._schema;
  }
  set schema(next: FlatToolParamSchema) {
    if (next === this._schema || next === this.lastSchemaInput) return;
    this.lastSchemaInput = next;
    const old = this._schema;
    const snapshot = snapshotSchema(next);
    this._schema = snapshot.schema;
    this.schemaInputShapeError = snapshot.shapeError;
    this.schemaInputExceededLimits = snapshot.exceededLimits;
    // A different schema is a different form: what the user visited on the old one says nothing
    // about a same-named field of the new one, so its errors stay hidden until touched again. A
    // structurally identical re-assignment (a template literal rebuilt every host render) keeps
    // the interaction state. Cleared before syncFormState() so user-invalid drops with it.
    if (!sameSchema(snapshot.schema, old)) this.clearInteraction();
    this.syncFormState();
    this.requestUpdate('schema', old);
  }

  /** Detached, deeply frozen argument snapshot, bounded to 10,000 entries per array/plain record,
   * 50,000 total nodes, and 16 nested levels. Reassign after changing it; re-assigning the same
   * object is not a change and keeps the user's edits. A new object that leaves a number field's
   * value unchanged (such as a host writing `lr-input`'s `detail.value` back) keeps the partial or
   * unparseable text being typed there. A changed value for that field replaces it, including a
   * schema `default` that applies because the new object omits the key, and so does an object that
   * cannot be retained. Every control shows the new value, even when it is assigned while the
   * user's edit is still being reported. */
  get value(): ToolParamFormValue {
    return this._value;
  }
  set value(next: ToolParamFormValue) {
    if (next === this._value || next === this.lastValueInput) return;
    this.lastValueInput = next;
    const snapshot = snapshotFormValue(next);
    // An unusable value leaves every field without one, so no draft still describes its field.
    if (snapshot.invalid || snapshot.truncated) this.clearNumberDrafts(true);
    else this.dropChangedNumberDrafts(snapshot.value);
    this.applyValue(next, snapshot);
    // A rejected edit leaves the binding unchanged, so Lit alone would keep the user's choice.
    this.pendingNestedValueSync = true;
  }

  /** A host echoing `lr-input`'s `detail.value` back assigns a fresh object on every keystroke;
   * only a field whose value changes loses its in-progress number draft. Both sides resolve the
   * schema fallback for an absent key, so `{}` brings a cleared field's default back. */
  private dropChangedNumberDrafts(incoming: ToolParamFormValue): void {
    if (this.numberDrafts.size === 0) return;
    const props = this.schemaProperties;
    const read = (record: ToolParamFormValue, key: string): unknown => {
      if (Object.hasOwn(record, key)) return record[key];
      return Object.hasOwn(props, key) ? this.schemaFallback(props[key]!) : undefined;
    };
    const changed: string[] = [];
    for (const key of this.numberDrafts.keys()) {
      if (!Object.is(read(incoming, key), read(this._value, key))) changed.push(key);
    }
    if (changed.length === 0) return;
    for (const key of changed) this.numberDrafts.delete(key);
    if (!this.renderRoot) return;
    for (const fieldEl of this.renderRoot.querySelectorAll<HTMLElement>('[part="field"]')) {
      const key = fieldEl.dataset['key'];
      if (key === undefined || !changed.includes(key)) continue;
      const control = fieldEl.querySelector<LyraNumberInput>(tag('number-input'));
      // Writing `.value` back clears any unparsed or partial localized `draftText` even when the
      // canonical string value (`''`) matches the incoming bound value.
      if (control) control.value = control.value;
    }
  }

  private clearNumberDrafts(resetControls = false): void {
    if (this.numberDrafts.size === 0) return;
    this.numberDrafts.clear();
    if (!resetControls || !this.renderRoot) return;
    for (const control of this.renderRoot.querySelectorAll<LyraNumberInput>(tag('number-input'))) {
      // Writing `.value` back clears any unparsed or partial localized `draftText` even when the
      // canonical string value (`''`) matches the incoming bound value.
      control.value = control.value;
    }
  }

  /** Own writes (edits, reset, restore) leave the caller's last input untouched. */
  private applyValue(next: ToolParamFormValue, snapshot = snapshotFormValue(next)): void {
    const old = this._value;
    this._value = snapshot.value;
    this.valueInputInvalid = snapshot.invalid;
    this.valueInputTruncated = snapshot.truncated;
    this.syncFormState();
    this.requestUpdate('value', old);
  }

  /** Submission key for the optional native `<form>` participation, reflected synchronously. */
  get name(): string {
    return this._name;
  }
  set name(next: string) {
    const old = this._name;
    this._name = next ?? '';
    reflectFormName(this, this._name);
    this.requestUpdate('name', old);
  }

  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.toggleAttribute('disabled', this._disabled);
    this._fieldsetDisabled =
      this.validityController?.fieldsetDisabled(this._fieldsetDisabled) ?? this._fieldsetDisabled;
    // Disabling bars constraint validation, so the published validity and `:state()` hooks change
    // even though the value did not.
    this.applyValidity();
    this.requestUpdate('disabled', old);
  }

  /** Whether the form is disabled explicitly or by an ancestor fieldset. */
  get effectiveDisabled(): boolean {
    return this.disabled || this._fieldsetDisabled;
  }

  /** The current effective validation errors. Intrinsic errors are keyed by their property;
   * a whole-control or caller-supplied custom error is keyed by the `base` part. */
  get errors(): Readonly<Record<string, string>> {
    return this.structuredValidity.errors;
  }

  /** A schema-wide or JSON-serialization error that cannot be assigned to one field. */
  get formError(): string {
    return this._formError;
  }

  /** Names a short single-choice list by its displayed labels, else a generic selection error. */
  private selectionMessage(prop: ToolParamFormProperty): string {
    const choices = prop.type === 'string' ? toolParamChoices(prop) : undefined;
    if (!choices || choices.length === 0 || choices.length > MAX_LISTED_CHOICES) {
      return this.localize('toolParamInvalidSelection');
    }
    return this.localize('fieldMustBeOneOf', undefined, {
      values: getListFormat(this.effectiveLocale, { style: 'long', type: 'disjunction' })
        .format(choices.map((choice) => choice.label)),
    });
  }

  /**
   * Computes the supported flat JSON Schema subset against the exact value
   * that will be submitted. Defaults are already materialized in `effective`.
   */
  private computeValidation(effective: Record<string, unknown>): {
    errors: Record<string, string>;
    flags: ValidityStateFlags;
  } {
    const props = this.schemaProperties;
    const required = new Set(this.requiredKeys);
    const out: Record<string, string> = Object.create(null);
    const flags: ValidityStateFlags = {};
    const addError = (key: string, message: string): void => {
      Object.defineProperty(out, key, {
        configurable: true,
        enumerable: true,
        writable: true,
        value: message,
      });
    };

    for (const [key, prop] of Object.entries(props)) {
      const type = (prop as unknown as { type?: unknown })?.type;
      if (type !== 'string' && type !== 'number' && type !== 'integer' && type !== 'boolean' && type !== 'array') {
        addError(key, this.localize('unsupportedFieldType', undefined, { type: String(type) }));
        flags.customError = true;
        continue;
      }

      if (!validToolParamConstraints(prop)) {
        addError(key, this.localize('toolParamInvalidConstraint'));
        flags.customError = true;
        continue;
      }
      if ((type === 'number' || type === 'integer') && this.numberDrafts.get(key) === true) {
        addError(key, this.localize(type === 'integer' ? 'fieldMustBeInteger' : 'fieldMustBeNumber'));
        flags.badInput = true;
        continue;
      }
      const present = Object.prototype.hasOwnProperty.call(effective, key) && effective[key] !== undefined;
      if (!present) {
        if (required.has(key)) {
          addError(key, this.localize('fieldRequired'));
          flags.valueMissing = true;
        }
        continue;
      }

      const v = effective[key];
      if (type === 'string' && typeof v !== 'string') {
        addError(key, this.localize('fieldMustBeString'));
        flags.typeMismatch = true;
        continue;
      }
      if (type === 'number' && (typeof v !== 'number' || !Number.isFinite(v))) {
        addError(key, this.localize('fieldMustBeNumber'));
        flags.typeMismatch = true;
        continue;
      }
      if (type === 'integer' && (typeof v !== 'number' || !Number.isFinite(v))) {
        addError(key, this.localize('fieldMustBeInteger'));
        flags.typeMismatch = true;
        continue;
      }
      if (type === 'integer' && !Number.isInteger(v)) {
        addError(key, this.localize('fieldMustBeInteger'));
        flags.stepMismatch = true;
        continue;
      }
      if (type === 'boolean' && typeof v !== 'boolean') {
        addError(key, this.localize('fieldMustBeBoolean'));
        flags.typeMismatch = true;
        continue;
      }

      const constraint = toolParamConstraintFailure(prop, v);
      if (constraint) {
        const number = getNumberFormat(this.effectiveLocale);
        const message = constraint === 'minLength' ? this.localize('toolParamMinLength', undefined, { count: number.format(prop.minLength!) })
          : constraint === 'maxLength' ? this.localize('toolParamMaxLength', undefined, { count: number.format(prop.maxLength!) })
          : constraint === 'minimum' ? this.localize('toolParamMinimum', undefined, { value: number.format(prop.minimum!) })
          : constraint === 'maximum' ? this.localize('toolParamMaximum', undefined, { value: number.format(prop.maximum!) })
          : constraint === 'minItems' ? this.localize('toolParamMinItems', undefined, { count: number.format(prop.minItems!) })
          : constraint === 'maxItems' ? this.localize('toolParamMaxItems', undefined, { count: number.format(prop.maxItems!) })
          : constraint === 'format' ? this.localize('toolParamFormat', undefined, { format: prop.format! })
          : this.selectionMessage(prop);
        addError(key, message);
        flags.customError = true;
        continue;
      }
      if (prop.const !== undefined && v !== prop.const) {
        addError(key, this.localize('fieldMustEqual', undefined, { value: JSON.stringify(prop.const) }));
        flags.customError = true;
      }
    }

    for (const key of required) {
      if (Object.prototype.hasOwnProperty.call(props, key)) continue;
      if (!Object.prototype.hasOwnProperty.call(effective, key) || effective[key] === undefined) {
        addError(key, this.localize('fieldRequired'));
        flags.valueMissing = true;
      }
    }

    return { errors: out, flags };
  }

  private markInteracted = (): void => {
    if (this.hasInteracted) return;
    this.hasInteracted = true;
    this.syncValidityCustomStates();
  };

  /** Resynchronizes validity without revealing inline errors. */
  checkValidity(): boolean {
    return this.validityController.checkValidity(() => this.syncFormState());
  }

  /**
   * Reveals every current field/root error (as if each field had been
   * visited) and returns overall validity — the hook a
   * consumer's own Submit/Approve button should call right before acting,
   * mirroring a native `<form>`'s `reportValidity()`.
   */
  reportValidity(): boolean {
    const generation = ++this.reportValidityGeneration;
    const valid = this.structuredValidity.reportValidity();
    if (!valid && !this.firstInvalidField() && this.missingRequiredKeys.length > 0) {
      void this.updateComplete.then(() => {
        if (
          generation !== this.reportValidityGeneration
          || !this.isConnected
          || this.barredFromValidation
          || this.missingRequiredKeys.length === 0
        ) {
          return;
        }
        const error = this.firstMissingPropertyError();
        this.validityController.refreshAnchor();
        error?.focus();
      });
    }
    return valid;
  }

  private revealErrors(): void {
    this.hasInteracted = true;
    this.syncFormState();
    if (Object.keys(this._errors).length > 0) {
      this.touchedFields = new Set([...this.touchedFields, ...Object.keys(this._errors)]);
    }
    if (this._formError) this.showFormError = true;
    this.requestUpdate();
  }

  /**
   * Sets or clears a consumer-supplied validation error — the standard channel for a rejection the
   * schema cannot express ("the tool rejected these arguments"). A non-empty `message` raises
   * `customError` and becomes `validationMessage`, so the form fails `checkValidity()`, blocks
   * submission, and matches `:state(invalid)`; `''` clears it.
   *
   * Two layers, not one: this control already raises `customError` intrinsically for a malformed
   * schema or an unsupported field type, and `setCustomValidity('')` clears only the consumer's own
   * layer — a still-malformed schema stays invalid, with its own message restored. Clearing
   * likewise never forces a form with an unmet `required` property valid, and the consumer's error
   * survives every intrinsic recomputation in between (each field edit re-runs `syncFormState()`)
   * and a `form.reset()`, matching a native control.
   *
   * Whole-control state: the message is exposed as `errors.base`, keyed to this control's `base`
   * part. It is caller-supplied content, so it is used verbatim and never localized here.
   */
  setCustomValidity(message: string): void {
    this.validityController.setCustomValidity(message ?? '');
    this.syncValidityCustomStates();
    this.structuredValidity.publish();
    this.requestUpdate();
  }

  private resetNestedControls(): void {
    if (!this.renderRoot) return;
    const controls = this.renderRoot.querySelectorAll<HTMLElement & { formResetCallback?: () => void }>(
      `${tag('select')}, ${tag('number-input')}`,
    );
    for (const control of controls) {
      if (typeof control.formResetCallback === 'function') control.formResetCallback();
    }
    if (controls.length > 0) this.pendingNestedValueSync = true;
  }

  private syncNestedControlValues(): void {
    if (!this.renderRoot) return;
    const props = this.schemaProperties;
    const fields = this.renderRoot.querySelectorAll<HTMLElement>('[part="field"]');
    for (const fieldEl of fields) {
      const key = fieldEl.dataset['key'];
      if (key === undefined || !Object.hasOwn(props, key)) continue;
      const prop = props[key]!;
      const effective = Object.hasOwn(this._effectiveValue, key) ? this._effectiveValue[key] : undefined;
      const select = fieldEl.querySelector<LyraSelect>(tag('select'));
      if (select) {
        if (prop.type === 'array') {
          const next = Array.isArray(effective) ? (effective as string[]) : [];
          const shown = select.value as unknown as readonly string[];
          if (shown.length !== next.length || shown.some((entry, index) => entry !== next[index])) select.value = next;
        } else {
          const next = prop.type === 'boolean'
            ? effective === true ? 'true' : effective === false ? 'false' : ''
            : typeof effective === 'string' ? effective : null;
          // `value` reads '' both for a selected empty option and for no selection.
          const shown = (select.value as unknown as string) || (select.selectedOptions.length > 0 ? '' : null);
          if (shown !== next) select.value = next;
        }
      }
      const numberInput = fieldEl.querySelector<LyraNumberInput>(tag('number-input'));
      if (numberInput && !this.numberDrafts.has(key)) {
        numberInput.value = typeof effective === 'number' && Number.isFinite(effective) ? String(effective) : '';
      }
    }
  }

  private clearInteraction(): void {
    this.reportValidityGeneration += 1;
    this.hasInteracted = false;
    this.touchedFields = new Set();
    this.showFormError = false;
    this.visibleErrorSnapshot = new Map();
    this.suppressNextErrorAnnouncement = true;
    this.numberDrafts.clear();
    this.resetNestedControls();
  }

  formResetCallback(): void {
    // Cleared before the `value` assignment below, whose setter is what republishes the custom
    // states — a reset form is pristine again, so `user-valid`/`user-invalid` must drop off it.
    this.reportValidityGeneration += 1;
    this.hasInteracted = false;
    this.numberDrafts.clear();
    this.resetNestedControls();
    this.applyValue(this.defaultValueSnapshot);
    this.touchedFields = new Set();
    this.showFormError = false;
    this.visibleErrorSnapshot = new Map();
    this.pendingNestedValueSync = false;
    this.syncNestedControlValues();
    this.requestUpdate();
  }
  formStateRestoreCallback(
    state: string | File | FormData | null,
    _mode?: 'restore' | 'autocomplete',
  ): void {
    let restored: Record<string, unknown> = {};
    if (typeof state === 'string') {
      try {
        const parsed: unknown = JSON.parse(state);
        if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
          restored = parsed as Record<string, unknown>;
        }
      } catch {
        // Invalid persisted state restores the safe empty object.
      }
    }
    this.clearNumberDrafts(true);
    this.applyValue(restored);
    this.pendingNestedValueSync = true;
  }
  formDisabledCallback(disabled: boolean): void {
    if (this.validityController?.reflectingDisabled) return;
    const wasDisabled = this.effectiveDisabled;
    this._fieldsetDisabled = disabled;
    if (wasDisabled === this.effectiveDisabled) return;
    this.applyValidity();
    this.requestUpdate();
  }

  private schemaShapeError(): string {
    if (this.schemaInputShapeError === 'object') {
      return this.localize('schemaMustBeObject');
    }
    if (this.schemaInputShapeError === 'properties') {
      return this.localize('schemaPropertiesMustBeFlat');
    }
    if (this.schemaInputExceededLimits) {
      return this.localize('toolParamSchemaLimit', undefined, {
        fields: getNumberFormat(this.effectiveLocale).format(MAX_SCHEMA_FIELDS),
        options: getNumberFormat(this.effectiveLocale).format(MAX_ENUM_OPTIONS),
      });
    }
    return '';
  }

  private serializeEffectiveValue(effective: ToolParamFormValue): string {
    const serialized = JSON.stringify(effective, (_key, value: unknown) => {
      if (typeof value === 'number' && !Number.isFinite(value)) {
        throw new TypeError('Non-finite numbers are not JSON values.');
      }
      return value;
    });
    if (typeof serialized !== 'string') throw new TypeError('Value did not serialize to JSON.');
    return serialized;
  }

  /**
   * Shared with every other form control in the library: own `disabled` and a `<fieldset disabled>`
   * ancestor both bar constraint validation, so a barred form reports no failure and publishes
   * neither `:state(invalid)` nor `:state(user-invalid)` — see `internal/custom-states.ts`.
   */
  private get barredFromValidation(): boolean {
    return isBarredFromValidation(this, this.internals);
  }

  /** Pushes the already-computed snapshot into `ElementInternals`. */
  private syncInternals(formValue: string | null): void {
    this.internals.setFormValue(formValue, formValue);
    this.applyValidity();
  }

  /**
   * Publishes the current constraint state. Split out of {@linkcode syncInternals} because
   * becoming (or ceasing to be) barred changes the answer without changing the submitted value.
   */
  private applyValidity(): void {
    if (!this.validityController) return;
    if (this.barredFromValidation || Object.keys(this._validityFlags).length === 0) {
      this.validityController.setValidity({});
    } else {
      // Every branch that sets a _validityFlags flag (this else-branch's precondition) also sets
      // a matching entry in _errors or a truthy _formError, so one of these two is always present.
      const firstMessage = Object.values(this._errors)[0] ?? this._formError;
      this.validityController.setValidity(this._validityFlags, firstMessage);
    }
    this.syncValidityCustomStates();
    this.structuredValidity.publish();
  }

  /**
   * Republishes the six `:state()` validity hooks — see `internal/custom-states.ts`. Called from
   * `syncInternals()` (so every validity recomputation carries them) and from `markTouched()` (the
   * one interaction that changes the answer without touching validity).
   *
   * `required` here means "the schema declares at least one required property", which is the only
   * whole-control reading available: this control's value is an object, so requiredness is per
   * property, and a consumer styling `lr-tool-param-form:state(required)` is asking "does this form
   * demand anything of the user".
   */
  private syncValidityCustomStates(): void {
    syncValidityStates(this.internals, {
      required: this.requiredKeys.length > 0,
      hasInteracted: this.hasInteracted,
      barred: this.barredFromValidation,
    });
  }

  private syncFormState(): void {
    let effective: ToolParamFormValue = Object.freeze({});
    let errors: Record<string, string> = Object.create(null);
    let flags: ValidityStateFlags = {};
    let formError = '';
    let formValue: string | null = null;

    try {
      formError = this.schemaShapeError();
      if (this.valueInputInvalid || this.valueInputTruncated) {
        throw new TypeError('The value could not be retained within the public snapshot boundary.');
      }
      effective = this.resolveEffectiveValue();
      const validation = this.computeValidation(effective);
      errors = validation.errors;
      flags = validation.flags;
      formValue = this.serializeEffectiveValue(effective);
    } catch {
      formError = this.localize('valueMustBeSerializable');
      formValue = null;
    }

    if (formError) {
      flags.customError = true;
      formValue = null;
    }
    this._effectiveValue = effective;
    if (!sameErrors(this._errors, errors)) this._errors = errors;
    this._formError = formError;
    this._validityFlags = flags;
    this.syncInternals(formValue);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated) this.defaultValueSnapshot = this._value;
    const locale = this.renderMessageLocale;
    const catalog = lyraLocaleCatalogVersion(locale);
    if (locale !== this.validationLocale || catalog !== this.validationCatalog || changed.has('strings')) {
      this.validationLocale = locale;
      this.validationCatalog = catalog;
      this.syncFormState();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.pendingNestedValueSync) {
      this.pendingNestedValueSync = false;
      this.syncNestedControlValues();
    }
    this.structuredValidity.publish();
    if (changed.has('value') || changed.has('schema') || changed.has('_errors') || changed.has('_formError')) {
      const nestedUpdates = Array.from(this.firstInvalidField()?.children ?? [])
        .filter((element) => typeof (element as unknown as Record<PropertyKey, unknown>)[VALIDITY_ANCHOR] === 'function')
        .map((element) => (element as HTMLElement & { updateComplete?: Promise<unknown> }).updateComplete)
        .filter((update): update is Promise<unknown> => update !== undefined);
      if (nestedUpdates.length > 0) {
        void Promise.all(nestedUpdates).then(() => {
          if (this.isConnected) this.validityController.refreshAnchor();
        });
      }
    }

    const currentErrors = this.visibleErrors();
    if (!this.suppressNextErrorAnnouncement) {
      const freshMessages: string[] = [];
      for (const [key, text] of currentErrors) {
        if (this.visibleErrorSnapshot.get(key) !== text && !freshMessages.includes(text)) {
          freshMessages.push(text);
        }
      }
      // A submit attempt can reveal several fields in one render. Speak that as one concise
      // addition instead of firing a burst of competing assertive announcements.
      if (freshMessages.length > 0) this.errorAnnouncements.announceAssertive(freshMessages.join(' '));
    }
    this.visibleErrorSnapshot = currentErrors;
    this.suppressNextErrorAnnouncement = false;
  }

  /** Shown errors by key, from the model: composed controls render theirs in their own shadow. */
  private visibleErrors(): Map<string, string> {
    const visible = new Map<string, string>();
    for (const key of Object.keys(this.schemaProperties)) {
      const message = this.touchedFields.has(key) && Object.hasOwn(this._errors, key)
        ? this._errors[key]
        : undefined;
      if (message) visible.set(`field:${key}`, message);
    }
    for (const key of this.missingRequiredKeys) {
      if (this.touchedFields.has(key)) {
        visible.set(`missing:${key}`, this.localize('toolParamMissingProperty', undefined, { key }));
      }
    }
    if (this.showFormError && this._formError) visible.set('form', this._formError);
    return visible;
  }

  private setFieldValue(key: string, val: unknown, committed = false): void {
    if (isLiveDisabled(this)) return;
    // Set before the `value` assignment, whose setter republishes the custom states.
    this.hasInteracted = true;
    this.applyValue({ ...this.value, [key]: val });
    const detail = { value: this.effectiveValue };
    emitValueEvents(this, 'input', detail, detail => this.emit('lr-input', detail));
    if (committed) emitValueEvents(this, 'change', detail, detail => this.emit('lr-change', detail));
  }

  private markTouched(key: string): void {
    // Visiting a field is interaction even if the user changed nothing, so this runs before the
    // early return below — and republishes explicitly, since nothing here touches validity.
    this.hasInteracted = true;
    this.syncValidityCustomStates();
    if (this.touchedFields.has(key)) return;
    this.touchedFields = new Set(this.touchedFields).add(key);
  }

  private onTextInput(key: string, e: Event): void {
    e.stopPropagation();
    this.setFieldValue(key, (e.target as HTMLInputElement).value);
  }

  private onNumberInput(key: string, e: Event): void {
    // Mirrors onSelectChange's boundary: the composed <lr-number-input>'s own native-style
    // `input` is this field's real driver, so it's stopped here rather than left to bubble
    // out of <lr-tool-param-form> alongside this component's own separately-emitted `lr-input`.
    e.stopPropagation();
    if (isLiveDisabled(this)) return;
    const raw = e.target as LyraNumberInput;
    const badInput = raw.validity.badInput;
    this.numberDrafts.set(key, badInput);
    const n = raw.valueAsNumber;
    this.setFieldValue(key, !badInput && Number.isFinite(n) ? n : undefined);
  }

  private onSelectChange(key: string, e: Event): void {
    e.stopPropagation();
    this.setFieldValue(key, (e.target as LyraSelect).value, true);
  }

  private onBooleanSelectChange(key: string, e: Event): void {
    e.stopPropagation();
    const value = (e.target as LyraSelect).value;
    if (value === '') {
      if (isLiveDisabled(this)) return;
      this.hasInteracted = true;
      if (Object.hasOwn(this.schemaProperties, key) && this.schemaProperties[key]?.default !== undefined) {
        this.applyValue({ ...this.value, [key]: undefined });
      } else {
        const next = { ...this.value };
        Reflect.deleteProperty(next, key);
        this.applyValue(next);
      }
      const detail = { value: this.effectiveValue };
      emitValueEvents(this, 'input', detail, detail => this.emit('lr-input', detail));
      emitValueEvents(this, 'change', detail, detail => this.emit('lr-change', detail));
      return;
    }
    this.setFieldValue(key, value === 'true', true);
  }

  private onValueCommit = (event: Event): void => {
    event.stopPropagation();
    if (!isLiveDisabled(this)) emitValueEvents(this, 'change', { value: this.effectiveValue }, detail => this.emit('lr-change', detail));
  };

  private stopNestedControlEvent = (e: Event): void => {
    e.stopPropagation();
  };

  private onFieldFocus = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };
  private onFieldBlur = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private renderControl(
    key: string,
    prop: ToolParamFormProperty,
    fieldId: string,
    label: string,
    required: boolean,
    describedBy: string,
    errorMessage: string,
    effective: unknown,
  ): TemplateResult {
    const choices = toolParamChoices(prop);
    if ((prop.type === 'string' || prop.type === 'array') && choices && choices.length > 0) {
      return html`<lr-select
        .strings=${this.strings}
        id=${fieldId}
        .label=${label}
        .hint=${prop.description ?? ''}
        .errorText=${errorMessage}
        .required=${required}
        aria-required=${required ? 'true' : 'false'}
        .multiple=${prop.type === 'array'}
        .value=${prop.type === 'array' ? (Array.isArray(effective) ? effective : []) : (typeof effective === 'string' ? effective : null)}
        ?disabled=${this.effectiveDisabled}
        @input=${this.stopNestedControlEvent}
        @lr-input=${this.stopNestedControlEvent}
        @lr-activate=${this.stopNestedControlEvent}
        @change=${(e: Event) => this.onSelectChange(key, e)}
        @lr-change=${this.stopNestedControlEvent}
        @lr-show=${this.stopNestedControlEvent}
        @lr-after-show=${this.stopNestedControlEvent}
        @lr-hide=${this.stopNestedControlEvent}
        @lr-after-hide=${this.stopNestedControlEvent}
        @lr-option-change=${this.stopNestedControlEvent}
        @lr-change-request=${this.stopNestedControlEvent}
      >
        ${choices.map((choice) => html`<lr-option value=${choice.value}>${choice.label}</lr-option>`)}
      </lr-select>`;
    }
    if (prop.type === 'string') {
      return html`<input
        class="control"
        part="control"
        type="text"
        id=${fieldId}
        aria-describedby=${describedBy || nothing}
        aria-required=${required ? 'true' : 'false'}
        aria-invalid=${errorMessage ? 'true' : 'false'}
        autocomplete=${prop.autocomplete || nothing}
        .spellcheck=${prop.spellcheck ?? true}
        autocapitalize=${prop.autocapitalize || nothing}
        autocorrect=${prop.autoCorrect || nothing}
        inputmode=${prop.inputMode || nothing}
        enterkeyhint=${prop.enterKeyHint || nothing}
        .value=${live(typeof effective === 'string' ? effective : '')}
        ?disabled=${this.effectiveDisabled}
        ?readonly=${prop.const !== undefined}
        @input=${(e: Event) => this.onTextInput(key, e)}
        @change=${this.onValueCommit}
        @focus=${this.onFieldFocus}
        @blur=${this.onFieldBlur}
      />`;
    }
    if (prop.type === 'number' || prop.type === 'integer') {
      const numValue = typeof effective === 'number' && Number.isFinite(effective) ? String(effective) : '';
      return html`<lr-number-input localized
        .strings=${this.strings}
        part="control"
        id=${fieldId}
        .label=${label}
        .hint=${prop.description ?? ''}
        .errorText=${errorMessage}
        .required=${required}
        aria-required=${required ? 'true' : 'false'}
        .min=${prop.minimum !== undefined && Number.isFinite(prop.minimum) ? (prop.type === 'integer' ? Math.ceil(prop.minimum) : prop.minimum) : undefined}
        .max=${prop.maximum !== undefined && Number.isFinite(prop.maximum) ? (prop.type === 'integer' ? Math.floor(prop.maximum) : prop.maximum) : undefined}
        .step=${prop.type === 'integer' ? 1 : 'any'}
        .value=${live(this.numberDrafts.has(key) ? noChange : numValue)}
        ?disabled=${this.effectiveDisabled}
        .readonly=${prop.const !== undefined}
        @input=${(e: Event) => this.onNumberInput(key, e)}
        @lr-input=${this.stopNestedControlEvent}
        @change=${this.onValueCommit}
        @lr-change=${this.stopNestedControlEvent}
        @lr-change-request=${this.stopNestedControlEvent}
      ></lr-number-input>`;
    }
    if (prop.type === 'boolean') {
      const selected = effective === true ? 'true' : effective === false ? 'false' : '';
      return html`<lr-select
        .strings=${this.strings}
        id=${fieldId}
        .label=${label}
        .hint=${prop.description ?? ''}
        .errorText=${errorMessage}
        .required=${required}
        aria-required=${required ? 'true' : 'false'}
        .value=${selected}
        ?disabled=${this.effectiveDisabled}
        @input=${this.stopNestedControlEvent}
        @lr-input=${this.stopNestedControlEvent}
        @lr-activate=${this.stopNestedControlEvent}
        @change=${this.stopNestedControlEvent}
        @lr-change=${(e: Event) => this.onBooleanSelectChange(key, e)}
        @lr-show=${this.stopNestedControlEvent}
        @lr-after-show=${this.stopNestedControlEvent}
        @lr-hide=${this.stopNestedControlEvent}
        @lr-after-hide=${this.stopNestedControlEvent}
        @lr-option-change=${this.stopNestedControlEvent}
        @lr-change-request=${this.stopNestedControlEvent}
      >
        <lr-option value="">${this.localize('toolParamBooleanUnset')}</lr-option>
        <lr-option value="true">${this.localize('toolParamBooleanTrue')}</lr-option>
        <lr-option value="false">${this.localize('toolParamBooleanFalse')}</lr-option>
      </lr-select>`;
    }
    // Defensive fallback for a schema property outside this renderer's scope
    // (see the class doc) — render a visible note instead of silently
    // dropping the field or throwing. Still carries id=fieldId like every
    // other control-slot render, since renderField's shared, non-boolean
    // branch above always renders a <label for=fieldId> pointing at it.
    return html`<p part="unsupported" class="unsupported" id=${fieldId}>${this.localize('unsupportedFieldType', undefined, { type: String((prop as { type?: unknown }).type) })}</p>`;
  }

  private renderField(key: string, prop: ToolParamFormProperty, index: number, required: boolean): TemplateResult {
    const label = normalizeLabel(prop.title) ?? key;
    const fieldId = `${this.baseId}-f${index}`;
    const descId = prop.description ? `${fieldId}-desc` : '';
    const fieldError = Object.hasOwn(this._errors, key) ? this._errors[key] : undefined;
    const errId = fieldError ? `${fieldId}-err` : '';
    const describedBy = [descId, this.touchedFields.has(key) ? errId : ''].filter(Boolean).join(' ');
    const hasError = this.touchedFields.has(key) && Boolean(fieldError);
    const errorMessage = hasError ? fieldError! : '';
    const effective = Object.hasOwn(this._effectiveValue, key) ? this._effectiveValue[key] : undefined;
    const isBoolean = prop.type === 'boolean';
    const isComposedSelect = (prop.type === 'string' || prop.type === 'array') && Boolean(toolParamChoices(prop)?.length);
    // number/integer fields compose <lr-number-input>, which renders its own label/hint/error
    // from the props passed in renderControl -- same reasoning as the isComposedSelect branch.
    const isComposedNumber = prop.type === 'number' || prop.type === 'integer';
    // Boolean fields compose an <lr-select> too, which already renders the hint and error.
    const ownsChrome = !isBoolean && !isComposedSelect && !isComposedNumber;

    return html`
      <div part="field" class="field" data-key=${key} data-type=${prop.type} ?data-required=${required}
        @focusout=${() => this.markTouched(key)}
      >
        ${ownsChrome ? html`<label part="label" for=${fieldId}>${label}</label>` : nothing}
        ${this.renderControl(key, prop, fieldId, label, required, describedBy, errorMessage, effective)}
        ${prop.description && ownsChrome
          ? html`<p part="description" id=${descId}>${prop.description}</p>`
          : nothing}
        ${hasError && ownsChrome
          ? html`<p part="error" id=${errId}>${fieldError}</p>`
          : nothing}
      </div>
    `;
  }

  override render(): TemplateResult {
    const props = this.schemaProperties;
    const entries = Object.entries(props);
    const required = entries.length > 1 ? new Set(this.requiredKeys) : undefined;
    const missingRequiredKeys = this.missingRequiredKeys.filter((key) => this.touchedFields.has(key));
    const hostLabel = hostAriaLabel(this);
    const groupInvalid = this.hasInteracted
      && !this.barredFromValidation
      && !this.internals.validity.valid;
    return html`<div
      part="base"
      role="group"
      aria-label=${hostLabel ?? nothing}
      aria-invalid=${groupInvalid ? 'true' : 'false'}
    >
      ${entries.length === 0
        ? html`<p part="empty">${this.localize('noData')}</p>`
        : entries.map(([key, prop], i) => this.renderField(
          key, prop, i, required ? required.has(key) : this.requiredKeys.includes(key),
        ))}
      ${missingRequiredKeys.map(
        (key) => html`<p
          part="error"
          class="form-error missing-property-error"
          data-missing-property
          data-key=${key}
          tabindex="-1"
        >${this.localize('toolParamMissingProperty', undefined, { key })}</p>`,
      )}
      ${this.showFormError && this._formError
        ? html`<p part="error" class="form-error">${this._formError}</p>`
        : nothing}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-tool-param-form': LyraToolParamForm;
  }
}
