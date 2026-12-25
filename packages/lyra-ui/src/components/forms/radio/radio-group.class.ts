import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { FormControlController, reflectFormName } from '../../../internal/form-control-controller.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import {
  html,
  nothing,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { tag } from '../../../internal/prefix.js';
import { sizes } from '../../../internal/sizes.styles.js';
import {
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
  type LyraSize,
} from '../../../internal/variants.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import { groupStyles } from './radio-group.styles.js';
import type { LyraRadio } from './radio.class.js';
import { dispatchNativeEvent } from '../../../internal/native-event-relay.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { isStaticValidityCheckInProgress } from '../../../internal/invalid-event-alias.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { syncValidityStates } from '../../../internal/custom-states.js';
import {
  getFormOwner,
  isBarredFromValidation,
  setFormOwner,
  type FormOwnerValue,
  isLiveDisabled,
} from '../../../internal/form-associated.js';
import {
  literalSetConverter,
  omittedEmptyStringConverter,
} from '../../../internal/converters.js';
import { isAccessibilitySubtreeExcluded } from '../../../internal/accessibility-exposure.js';
import { isAriaTrue } from '../../../internal/aria-values.js';
import { composedParentElement, deepActiveElementIn } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/overlay-stack.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { AdjacentRunScheduler, measureAdjacentRuns, type AdjacentRunPosition } from '../../../internal/adjacent-runs.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_radioRequired } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

installFormControlLabelSupport();

/** The selection a user activation proposes, while `value` still holds the current one. */
export interface LyraRadioGroupChangeRequestDetail {
  /** The value the group would take. */
  readonly value: string;
  /** The value the group holds while the request dispatches. */
  readonly previousValue: string;
  /** The radio the user activated, kept by identity. */
  readonly option: LyraRadio;
  /** Equal alias of `option`. */
  readonly radio: LyraRadio;
}

export interface LyraRadioGroupEventMap {
  input: Event;
  change: Event;
  'lr-change-request': CustomEvent<LyraRadioGroupChangeRequestDetail>;
  'lr-input': CustomEvent<{ value: string; option: LyraRadio; radio: LyraRadio }>;
  'lr-change': CustomEvent<{ value: string; previousValue?: string; option: LyraRadio; radio: LyraRadio }>;
  'lr-activate': CustomEvent<{ value: string; option: LyraRadio; radio: LyraRadio }>;
  'lr-invalid': CustomEvent<null>;
}

export type RadioGroupOrientation = LyraOrientation;

// The two tags a group manages. `<lr-radio-button>` is a `LyraRadio` subclass, so every group
// behaviour applies to it unchanged -- but discovery is by local name (an `instanceof` check would
// force this module to import the subclass, and with it the button chrome, into every app that only
// uses plain radios), so both names have to be listed. Computed rather than frozen at module scope
// so the prefix stays the single source of truth.
const RADIO_TAGS = (): string[] => [tag('radio'), tag('radio-button')];

const RADIO_GROUP_ORIENTATION = literalSetConverter<RadioGroupOrientation>(
  ['horizontal', 'vertical'],
  'vertical',
);
// Closed sets: an unsupported attribute or property write resolves to the declared default, so the
// reflected attribute, the projected option size and the label chrome never carry it.
const RADIO_GROUP_SIZE = requiredSizeConverter;
const RADIO_GROUP_LABEL_DISPLAY = labelDisplayConverter;
const RADIO_GROUP_LABEL_PLACEMENT = labelPlacementConverter;

/**
 * `<lr-radio-group>` — a labeled, keyboard-navigable group of radios.
 * A required but pristine group exposes `aria-invalid="false"`; intrinsic invalidity is projected
 * to the radiogroup only after user interaction (selecting a radio, blurring the group) or
 * interactive validation (`reportValidity()`, or a submission attempt), while explicit error
 * chrome remains immediate. `checkValidity()` alone is a silent query and never marks a pristine
 * group interacted.
 *
 * Host `aria-describedby` references resolve onto the internal radiogroup before local hint/error
 * guidance. References track target replacement/removal, reconnect and document adoption.
 *
 * Deliberately no `readonly`: the native radio group has no read-only state either, so this control
 * offers `disabled` alone (which also leaves form submission). A read-only form view renders the
 * committed value as text, with a hidden input when it must still submit.
 *
 * In the `lr-change-request`, `lr-input`, `lr-change` and `lr-activate` details, `option`
 * identifies the acted-on radio; `radio` remains an equal compatibility alias.
 *
 * @customElement lr-radio-group
 * @slot - Radio controls.
 * @slot label - Visible group label.
 * @slot toolbar - Supplementary controls between the label and the options.
 * @slot hint - Supporting text.
 * @slot help-text - Shoelace alias for `hint`.
 * @slot error - Validation text.
 * @event {Event} input - Native event fired from the group when its selected value changes.
 * @event {Event} change - Native event fired after `input` for the same group selection.
 * @event lr-change-request - A user activation (click, Space or an arrow/Home/End
 * key) is about to select an unselected radio; `detail: { value, previousValue, option, radio }`
 * carries the proposed value while `value` still holds the current one. Cancelable: calling
 * `preventDefault()` keeps the current selection, and none of `input`/`lr-input`/`change`/`lr-change`
 * fire. A listener may instead resolve the request by assigning `value` (or a radio's `checked`)
 * itself, which also suppresses the built-in commit. A refused or redirected request emits no
 * `lr-activate` and, from the keyboard, leaves focus on the radio it started from.
 * @event lr-input - Prefixed alias for `input`; `detail: { value, option, radio }`.
 * @event lr-change - A radio was selected. `detail: { value, previousValue, option, radio }`.
 * @event lr-activate - An available radio was activated by click, Space or an arrow/Home/End key,
 * whether or not the selection moved; emitted after `lr-change` when it did, and not at all when
 * `lr-change-request` was refused or redirected.
 * `detail: { value, option, radio }`.
 * @event lr-invalid - The group's owned validity control failed a validity check. Cancelable:
 * calling `preventDefault()` also cancels the native `invalid` event behind it, suppressing the
 * browser's own validation bubble so an app can present the failure its own way.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set.
 * @cssstate optional - Matches while `required` is not set.
 * @cssstate valid - Matches while the aggregate value satisfies every constraint.
 * @cssstate invalid - Matches while the aggregate value fails a constraint.
 * @cssstate user-valid - Matches `valid` after user interaction (selecting a radio, blurring the
 * group) or interactive validation (`reportValidity()`, or a submission attempt); not after a
 * silent `checkValidity()` alone.
 * @cssstate user-invalid - Matches `invalid` after that same interaction or interactive validation;
 * not after a silent `checkValidity()` alone.
 * @csspart base - The radiogroup wrapper.
 * @csspart form-control - Mapped form-control wrapper.
 * @csspart label - The group label.
 * @cssprop [--lr-form-control-font-size] - Size-tier font size used by the field label.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-form-control-font-size)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=var(--lr-color-text)] - Text color of the field label.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first
 *   line of a taller field. Also the base unit of the default row and option gaps.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default the group's row gap, `--lr-radio-group-row-gap`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @csspart form-control-label - Mapped name on the same group label.
 * @csspart toolbar - Container for the supplementary controls.
 * @csspart radios - WA option collection.
 * @csspart form-control-input - Mapped name on the same option collection.
 * @csspart button-group - Shoelace segmented-option collection alias.
 * @csspart button-group__base - Shoelace alias on the same collection.
 * @csspart hint - Supporting text.
 * @csspart form-control-help-text - Shoelace name on the same supporting text.
 * @csspart error - Validation text.
 * @cssprop [--lr-radio-group-row-gap=calc(var(--lr-form-control-height) * 0.1)] - Vertical gap
 * between the group's label, options and messages, scaled by `size`.
 * @cssprop [--lr-radio-group-option-gap=calc(var(--lr-form-control-height) * 0.2)] - Gap between
 * adjacent options, scaled by `size`.
 * @cssprop [--lr-radio-group-invalid-border-color=var(--lr-color-danger)] - Border around the option
 * collection while the group matches `:state(user-invalid)`. Unset, it follows the shared
 * `--lr-form-control-invalid-border-color`.
 * @cssprop [--lr-form-control-required-content=' *'] - The required marker appended to
 * `form-control-label` while `required` is set. Set it to `''` to suppress the marker, or to any
 * other quoted string (`' (required)'`, a localized word) to replace it.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required-marker color,
 * themeable independently of error text and invalid borders.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * required marker.
 * @status stable
 * @since 4.0.0
 */
export class LyraRadioGroup extends LyraFormControlElement<LyraRadioGroupEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    radioRequired: LYRA_DEFAULT_radioRequired,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-change-request',
    'lr-input',
    'lr-change',
    'lr-activate',
  ]);
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-change-request': Object.freeze(['option', 'radio']),
    'lr-input': Object.freeze(['option', 'radio']),
    'lr-change': Object.freeze(['option', 'radio']),
    'lr-activate': Object.freeze(['option', 'radio']),
  });
  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraRadioGroup>[] {
    return [currentValidityValidator('required', 'disabled', 'value')];
  }
  static formAssociated = true;
  static override styles = [LyraElement.styles, sizes, groupStyles];
  static override properties = {
    name: { reflect: true, noAccessor: true, converter: omittedEmptyStringConverter },
    value: { attribute: false, noAccessor: true },
    defaultValue: {
      attribute: 'value',
      reflect: true,
      useDefault: true,
      noAccessor: true,
    },
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
    required: { type: Boolean, reflect: true, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    orientation: { reflect: true, noAccessor: true, converter: RADIO_GROUP_ORIENTATION },
    form: { noAccessor: true },
    shoelaceDefaultValue: { attribute: 'default-value', noAccessor: true },
  };
  /**
   * Size of the group's own chrome, on the library's shared ladder. Accepts both spellings of every
   * tier — `2xs`/`xs`/`s`/`m`/`l`/`xl` and Web Awesome's `small`/`medium`/`large` — so migrating
   * either way is a tag rename. Scales the group's label type size and the gaps around and between
   * its options off the same `--lr-form-control-*` values the controls themselves use, and
   * projects the effective tier to owned options without rewriting their authored `size` state.
   * An unsupported value resolves to `m`.
   * @default 'm'
   */
  @property({ reflect: true, converter: RADIO_GROUP_SIZE })
  get size(): LyraSize { return this._size; }
  set size(next: LyraSize) {
    const normalized = RADIO_GROUP_SIZE.normalizeReflected(this, 'size', next);
    const old = this._size;
    if (old === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', old);
  }
  private _size: LyraSize = 'm';
  /** Option layout and `aria-orientation`. Arrow keys move in either axis; Left/Right are mirrored
   *  under RTL. An unsupported value resolves to `vertical`.
   * @default 'vertical' */
  get orientation(): RadioGroupOrientation { return this._orientation; }
  set orientation(next: RadioGroupOrientation) {
    const normalized = RADIO_GROUP_ORIENTATION.normalizeReflected(this, 'orientation', next);
    const old = this._orientation;
    if (old === normalized) return;
    this._orientation = normalized;
    this.requestUpdate('orientation', old);
  }
  private _orientation: RadioGroupOrientation = 'vertical';
  @property() label = '';
  /** Visually hide the group label while preserving its accessible name. An unsupported value
   *  resolves to `visible`.
   * @default 'visible' */
  @property({ attribute: 'label-display', reflect: true, useDefault: true, converter: RADIO_GROUP_LABEL_DISPLAY })
  get labelDisplay(): LyraLabelDisplay { return this._labelDisplay; }
  set labelDisplay(next: LyraLabelDisplay) {
    const normalized = RADIO_GROUP_LABEL_DISPLAY.normalizeReflected(this, 'label-display', next);
    const old = this._labelDisplay;
    if (old === normalized) return;
    this._labelDisplay = normalized;
    this.requestUpdate('labelDisplay', old);
  }
  private _labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column of
   * `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * With `start` the toolbar moves below the options. An unsupported value resolves to `top`.
   * @attr label-placement
   * @default 'top'
   */
  @property({ attribute: 'label-placement', reflect: true, useDefault: true, converter: RADIO_GROUP_LABEL_PLACEMENT })
  get labelPlacement(): LyraLabelPlacement { return this._labelPlacement; }
  set labelPlacement(next: LyraLabelPlacement) {
    const normalized = RADIO_GROUP_LABEL_PLACEMENT.normalizeReflected(this, 'label-placement', next);
    const old = this._labelPlacement;
    if (old === normalized) return;
    this._labelPlacement = normalized;
    this.requestUpdate('labelPlacement', old);
  }
  private _labelPlacement: LyraLabelPlacement = 'top';
  @property() hint = '';
  /** Shoelace alias for {@link hint}. `hint` wins when both are supplied. */
  @property({ attribute: 'help-text' }) helpText = '';
  private _shoelaceDefaultValue = '';
  /** Shoelace's separate spelling for the reset default. Applied synchronously, like `value`, so
   *  `value`, `defaultValue` and `FormData` read it as soon as the element upgrades. */
  private get shoelaceDefaultValue(): string { return this._shoelaceDefaultValue; }
  private set shoelaceDefaultValue(next: string | null) {
    const old = this._shoelaceDefaultValue;
    this._shoelaceDefaultValue = next ?? '';
    this.applyShoelaceDefaultValue();
    this.requestUpdate('shoelaceDefaultValue', old);
  }
  /** Mirrors the alias into `defaultValue` while the attribute is present, and once on removal. */
  private applyShoelaceDefaultValue(): void {
    const present = this.hasAttribute('default-value');
    if (present || this.hadShoelaceDefaultValue) {
      this.hadShoelaceDefaultValue = present;
      this.defaultValue = this.shoelaceDefaultValue;
    }
  }
  /** SSR slot-presence hints used before light-DOM assignment can be inspected. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  @property({ attribute: 'error-text' }) errorText = '';
  /** Accessible-name override forwarded to the internal radiogroup. Attribute presence wins,
   * including an explicitly empty `aria-label`, which also suppresses visible-label linkage. */
  @property({ attribute: 'aria-label' }) accessibleLabel = '';
  private readonly slotPresence = new SlotPresenceController(this);
  private get hasLabelSlot(): boolean { return this.slotPresence.has('label'); }
  private readonly labelId = 'radio-group-label';
  private readonly supportingId = 'radio-group';
  private managedRadios = new Set<LyraRadio>();
  private syncingRadios = false;
  private membershipObserver?: OwnedMutationObserver;
  private membershipObserverGeneration = 0;
  private readonly runs = new AdjacentRunScheduler(this, () => this.projectButtonRuns());
  private internals: ElementInternals;
  private validityController: FormControlController;
  private _name = '';
  private _value: string | null = null;
  private _defaultValue = '';
  private _hasDefaultValue = false;
  private _valueDirty = false;
  private reflectingDefaultValue = false;
  private _required = false;
  private _disabled = false;
  private _fieldsetDisabled = false;
  private hasInteracted = false;
  private selectedRadio?: LyraRadio;
  // A host selection no owned radio matches yet. It survives until a radio with that value
  // arrives, or a user/host selection, reset or restore supersedes it, so a renderer that assigns
  // the group before its options' own values still lands on the intended radio.
  private pendingSelection?: string | null;
  private hadShoelaceDefaultValue = false;
  private trackedFocus?: { readonly radio: LyraRadio; readonly snapshot: ComposedFocusRepairSnapshot };

  /** Submitted form-data key. Lyra defaults to empty, unlike `<sl-radio-group>`'s `"option"`;
   *  the migration codemod inserts `name="option"`, while a manual tag rename must set it
   *  explicitly to preserve Shoelace's default.
   * @default '' */
  get name(): string { return this._name; }
  set name(next: string | null) {
    const old = this._name;
    this._name = next ?? '';
    reflectFormName(this, this._name);
    this.syncFormState();
    this.requestUpdate('name', old);
  }

  /** Value of the selected radio; empty when none is selected. Setting it selects the matching radio
   *  and unselects the others. `null` (or `undefined`) clears the selection; `''` is a value like any
   *  other and selects a `<lr-radio value="">`, now or once one arrives. */
  get value(): string { return this._value ?? ''; }
  set value(next: string | null) {
    // Unconditional, including the value already held: the guard records that a write happened.
    markVetoGuardWrite(this.selectGuard);
    this._valueDirty = true;
    this.selectValue(next ?? null);
  }

  /** Reflected current reset default; changing it never overwrites a dirty live selection. An
   *  authored `value=""` attribute is an empty-string default that selects (and on `form.reset()`
   *  restores) a `<lr-radio value="">`; an absent attribute, or a property write of `''` without
   *  one, means no default. */
  get defaultValue(): string { return this._defaultValue; }
  set defaultValue(next: string) {
    if (this.reflectingDefaultValue) return;
    const old = this._defaultValue;
    this._defaultValue = next ?? '';
    // An empty string is a default only while the authored attribute itself says so.
    this._hasDefaultValue = this._defaultValue !== '' || (next === '' && this.getAttribute('value') === '');
    this.reflectingDefaultValue = true;
    try {
      if (this._hasDefaultValue) this.setAttribute('value', this._defaultValue);
      else this.removeAttribute('value');
    } finally {
      this.reflectingDefaultValue = false;
    }
    if (!this._valueDirty) {
      this.selectValue(this._hasDefaultValue ? this._defaultValue : null);
      this._valueDirty = false;
    }
    this.requestUpdate('defaultValue', old);
  }

  /** Consumer-supplied validation message reflected through `custom-error`. */
  declare customError: string | null;

  get required(): boolean { return this._required; }
  set required(next: boolean) {
    const old = this._required;
    this._required = Boolean(next);
    this.toggleAttribute('required', this._required);
    this.syncRadios();
    this.updateValidity();
    this.requestUpdate('required', old);
  }

  get disabled(): boolean { return this._disabled; }
  set disabled(next: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.toggleAttribute('disabled', this._disabled);
    this._fieldsetDisabled =
      this.validityController?.fieldsetDisabled(this._fieldsetDisabled) ?? this._fieldsetDisabled;
    // `syncRadios()` recomputes validity itself, but only once radios exist -- an empty or
    // not-yet-upgraded group still has to drop its own barred violation synchronously.
    this.syncRadios();
    this.updateValidity();
    this.requestUpdate('disabled', old);
  }

  /** Whether the group is disabled, either through its own `disabled` or an ancestor disabled `<fieldset>`. */
  get effectiveDisabled(): boolean { return this.disabled || this._fieldsetDisabled; }
  get form(): HTMLFormElement | null { return getFormOwner(this.internals); }
  set form(owner: FormOwnerValue) { setFormOwner(this, owner); }

  constructor() {
    super();
    this.validityController = new FormControlController(this, {
      customError: () => this.validityController.customValidityMessage,
    });
    this.internals = this.validityController.formInternals;
    // `invalid` does not bubble, but its capture phase reaches the light-DOM group. Listening here
    // lets the group own the public alias while one of its radios temporarily owns native validity;
    // it also covers a host-targeted event when the group itself becomes the aggregate FACE owner.
    this.addEventListener('invalid', this.onInvalid, true);
    this.syncFormState();
    this.updateValidity();
  }

  private onInvalid = (event: Event): void => {
    const target = event.target;
    if (
      target !== this &&
      !((target as Partial<Node> | null)?.nodeType === 1 && this.ownsRadio(target as Element))
    ) {
      return;
    }
    // Native validity APIs dispatch `invalid` from ElementInternals, and form-level validation
    // bypasses this element's public methods entirely. The event does not identify which validity
    // API initiated the check, so it is the shared observable signal that validation was revealed.
    // Group-owned children are valid while aggregated, so a form-level pass still reaches this
    // branch exactly once through the FACE host.
    // `checkValidity()` is the one silent path: it wraps its own `internals.checkValidity()` call
    // in `withStaticValidityCheck()`, which is what this checks for -- a pristine group must not
    // become interacted just because something asked it whether it's valid.
    if (!isStaticValidityCheckInProgress(this)) this.hasInteracted = true;
    this.reflectValidityStates();
    this.requestUpdate();
    // A real veto point, exactly as in `installInvalidEventAlias()`: cancelling the alias cancels
    // the native `invalid` behind it, so an app presenting the failure its own way can suppress
    // the browser's validation bubble.
    const alias = this.emit('lr-invalid', null, { cancelable: true });
    if (alias.defaultPrevented) event.preventDefault();
  };

  private readonly description = new HostDescriptionController(
    this, () => this.renderRoot?.querySelector<HTMLElement>('[role="radiogroup"]') ?? null,
  );

  override connectedCallback(): void {
    super.connectedCallback();
    this.syncRadios();
    this.armMembershipObserver();
    this.runs.schedule();
  }

  private isButtonRadio(radio: LyraRadio): boolean {
    return (
      radio.localName === tag('radio-button') || radio.appearance === 'button'
    );
  }

  private projectButtonRuns(): void {
    const radios = this.radios();
    let buttonCount = 0;
    for (const radio of radios) {
      if (this.isButtonRadio(radio)) {
        buttonCount += 1;
        if (buttonCount >= 2) break;
      }
    }
    // Vertical groups and groups with fewer than two button radios never join: skip layout and
    // direction reads entirely.
    const positions = this.orientation === 'horizontal' && buttonCount >= 2
      ? measureAdjacentRuns(radios, {
        direction: this.effectiveDirection,
        joinable: (radio) => this.isButtonRadio(radio as LyraRadio),
      })
      : radios.map((): AdjacentRunPosition => 'standalone');
    radios.forEach((radio, index) => radio.setButtonRunPosition(positions[index]!));
  }

  private armMembershipObserver(): void {
    if (this.membershipObserver?.active || !this.isConnected || !this.ownerDocument.defaultView?.MutationObserver) return;
    const observer = new OwnedMutationObserver(this, (records) => {
      // An empty batch carries no evidence either way, so it reconciles like any membership change.
      if (!records.length || records.some((record) => this.affectsMembership(record))) this.scheduleMembershipSync();
    });
    this.membershipObserver = observer;
    observer.observe(this, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: [
        'slot',
        'checked',
        'disabled',
        'value',
        'size',
        'appearance',
        'hidden',
        'inert',
        'aria-hidden',
        'aria-disabled',
        'class',
        'style',
      ],
    });
  }
  override disconnectedCallback(): void {
    this.trackedFocus = undefined;
    this.resetMembershipObserver();
    this.runs.dispose();
    this.releaseRadios(this.managedRadios);
    this.managedRadios.clear();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.description.adopted();
    this.resetMembershipObserver();
    this.runs.adopted();
    if (this.isConnected) {
      this.armMembershipObserver();
      this.syncRadios();
      this.runs.schedule();
    }
  }

  private resetMembershipObserver(): void {
    this.membershipObserverGeneration += 1;
    // A sync queued for the retired generation is skipped; let the new one queue its own.
    this.membershipSyncQueued = false;
    this.membershipObserver?.disconnect();
    this.membershipObserver = undefined;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('size') || changed.has('orientation')) this.syncRadios();
  }

  private radioGroupOwner(element: Element): Element | null {
    const group = element.closest(tag('radio-group'));
    if (!group) return null;
    let topLevelChild = element;
    while (topLevelChild.parentElement && topLevelChild.parentElement !== group) {
      topLevelChild = topLevelChild.parentElement;
    }
    if (topLevelChild.parentElement !== group) return null;
    const slot = topLevelChild.getAttribute('slot');
    return slot ? null : group;
  }

  /** @internal Whether this group owns the radio through its default option slot and, when requested, can activate it. */
  ownsRadio(element: Element, requireAvailable = false): element is LyraRadio {
    return (
      RADIO_TAGS().includes(element.localName) && this.radioGroupOwner(element) === this &&
      (!requireAvailable || this.isRadioAvailable(element as LyraRadio))
    );
  }

  private radios(): LyraRadio[] {
    // The document-less Lit server host has no light-DOM query API. Non-default attributes still
    // run these synchronous setter paths during SSR, where an empty option collection is the only
    // state available; connection and slot reconciliation restore normal browser propagation.
    const querySelectorAll = (this as unknown as {
      querySelectorAll?: (selectors: string) => NodeListOf<Element>;
    }).querySelectorAll;
    if (typeof querySelectorAll !== 'function') return [];
    return [...querySelectorAll.call(this, RADIO_TAGS().join(','))].filter(
      (radio) => this.ownsRadio(radio) && typeof (radio as Partial<LyraRadio>).setGroupOwner === 'function',
    ) as LyraRadio[];
  }

  /** `blocked` memoizes the per-ancestor style reads shared by the radios of one pass. */
  private isRadioAvailable(radio: LyraRadio, blocked = new Map<Element, boolean>()): boolean {
    if (radio.effectiveDisabled || radio.matches(':disabled')) return false;
    for (let current: Element | null = radio; current; current = composedParentElement(current)) {
      let excluded = blocked.get(current);
      if (excluded === undefined) {
        excluded = isAccessibilitySubtreeExcluded(current) || isAriaTrue(current.getAttribute('aria-disabled'));
        blocked.set(current, excluded);
      }
      if (excluded) return false;
      if (current === this) break;
    }
    return true;
  }

  // User selections are proposed through the cancelable `lr-change-request` before anything
  // commits (see `selectRadio()`); there is no separate "deselect" request because no user path
  // empties a radio group: `<lr-radio>`'s own `select()` only ever checks the activated radio, and
  // clearing the previously checked one happens here, as a side effect of a NEW selection. A
  // required-but-empty group is reachable only before first interaction, which `lr-invalid`'s veto
  // already covers.
  private selectValue(desired: string | null): void {
    const radios = this.radios();
    if (radios.length === 0) {
      const old = this._value;
      this.selectedRadio = undefined;
      // `null` is "nothing selected"; `''` is a pending selection like any other string.
      this._value = desired;
      this.pendingSelection = desired;
      this.syncFormState();
      this.updateValidity();
      this.requestUpdate('value', old);
      return;
    }
    const match = radios.find((radio) => radio.value === desired);
    this.syncingRadios = true;
    try {
      // Owner synchronization leaves unchanged pristine options eligible for default propagation.
      for (const radio of radios) {
        if (radio.checked !== (radio === match)) radio.checked = radio === match;
      }
    } finally {
      this.syncingRadios = false;
    }
    this.pendingSelection = match || desired === null ? undefined : desired;
    this.syncRadios(match);
  }

  private syncRadios(preferred?: LyraRadio): void {
    // The server cannot see the radios. They read `value` from here, so it must survive a sync that
    // would find none.
    if (this.syncingRadios || typeof Node === 'undefined') return;
    this.syncingRadios = true;
    try {
      const radios = this.radios();
      const current = new Set(radios);
      this.releaseRadios([...this.managedRadios].filter((radio) => !current.has(radio)));
      for (const radio of radios) {
        radio.setGroupOwner(this);
      }
      const membershipChanged = current.size !== this.managedRadios.size || radios.some((radio) => !this.managedRadios.has(radio));
      this.managedRadios = current;
      if (membershipChanged) this.runs.observe(radios);
      for (const radio of radios) radio.setGroupDisabled(this.effectiveDisabled);
      const availability = new Map<Element, boolean>();
      const enabled = radios.filter((radio) => this.isRadioAvailable(radio, availability));
      let checked = radios.filter((radio) => radio.checked);
      let checkedRadio: LyraRadio | undefined;
      if (this.pendingSelection !== undefined && radios.length > 0) {
        checkedRadio = radios.find((radio) => radio.value === this.pendingSelection);
        for (const radio of radios) {
          if (radio.checked !== (radio === checkedRadio)) radio.checked = radio === checkedRadio;
        }
        checked = checkedRadio ? [checkedRadio] : [];
        if (checkedRadio || this.pendingSelection === null) this.pendingSelection = undefined;
      } else {
        checkedRadio = preferred?.checked && current.has(preferred)
          ? preferred
          : checked[checked.length - 1];
      }
      for (const radio of checked) {
        if (radio !== checkedRadio) radio.checked = false;
      }
      const tabbableRadio = checkedRadio && this.isRadioAvailable(checkedRadio, availability)
        ? checkedRadio
        : enabled[0];
      for (const radio of radios) {
        radio.setGroupSize(this.size);
        radio.setGroupRequired(this.required && !this.effectiveDisabled);
        radio.setGroupTabbable(radio === tabbableRadio);
      }
      this.repairFocus(radios, tabbableRadio, availability);
      const oldValue = this._value;
      this.selectedRadio = checkedRadio;
      this._value = checkedRadio?.value ?? null;
      this.syncFormState();
      this.updateValidity();
      if (oldValue !== this._value) this.requestUpdate();
      this.runs.schedule();
    } finally {
      this.syncingRadios = false;
    }
  }
  private releaseRadios(radios: Iterable<LyraRadio>): void {
    for (const radio of radios) {
      radio.releaseGroupOwner(this);
      radio.setButtonRunPosition('standalone');
    }
  }
  /** @internal Reconciles one radio's synchronous DOM reparenting before observer delivery. */
  reconcileRadio(radio: LyraRadio): boolean {
    if (!this.ownsRadio(radio)) return false;
    this.syncRadios(radio.checked ? radio : undefined);
    return true;
  }
  /** @internal Releases one radio before a previous group's observer sees its removal. */
  releaseRadio(radio: LyraRadio): void {
    if (!this.managedRadios.has(radio)) return;
    this.releaseRadios([radio]);
    this.managedRadios.delete(radio);
    this.syncRadios();
  }
  /** @internal Reconciles silent programmatic, reset, and restored checked-state changes. */
  radioCheckedChanged(radio: LyraRadio): void {
    if (this.syncingRadios || !this.ownsRadio(radio)) return;
    markVetoGuardWrite(this.selectGuard);
    this._valueDirty = true;
    if (radio.checked) this.pendingSelection = undefined;
    this.syncRadios(radio.checked ? radio : undefined);
  }
  // A listener that answers `lr-change-request` by writing `value` (or a radio's
  // `checked`) finishes before the built-in commit runs; the guard records that it wrote at all.
  private readonly selectGuard = new VetoWriteGuard();

  /** @internal */
  selectRadio(radio: LyraRadio): boolean {
    if (isLiveDisabled(this) || !this.ownsRadio(radio) || !this.isRadioAvailable(radio)) return false;
    const requestedValue = radio.value;
    const detail = Object.freeze({ value: requestedValue, option: radio, radio });
    if (!radio.checked) {
      const previousValue = this.value;
      const { isConnected, ownerDocument } = this;
      requestThenCommit({
        requestDetail: { value: requestedValue, previousValue, option: radio, radio },
        emitRequest: (request, init: { cancelable: true }) =>
          this.emit('lr-change-request', request, init),
        guard: this.selectGuard,
        commit: () => {
          // A listener that changed the radio's value during the request changed the proposal
          // itself: what was approved is no longer what would commit, so nothing commits.
          // So did one that detached the group or moved it to another document.
          if (isLiveDisabled(this) || !this.ownsRadio(radio) || !this.isRadioAvailable(radio) || radio.checked ||
              radio.value !== requestedValue || this.isConnected !== isConnected ||
              this.ownerDocument !== ownerDocument) return;
          this._valueDirty = true;
          this.hasInteracted = true;
          this.pendingSelection = undefined;
          this.syncingRadios = true;
          try {
            for (const candidate of this.radios()) {
              if (candidate.checked !== (candidate === radio)) candidate.checked = candidate === radio;
            }
          } finally {
            this.syncingRadios = false;
          }
          this.syncRadios();
          dispatchNativeEvent(this, 'input');
          this.emit('lr-input', detail);
          dispatchNativeEvent(this, 'change');
          this.emit('lr-change', { ...detail, previousValue });
        },
      });
      // Refused, or resolved by the listener to another radio: not an activation of this one.
      if (!radio.checked) return false;
    }
    this.emit('lr-activate', detail);
    return true;
  }
  /** Remembers which owned radio holds focus, so `syncRadios()` can hand focus to the new tab stop
   *  when that radio is removed, disabled, hidden or inerted instead of letting it fall to the body. */
  private onFocusIn = (event: FocusEvent): void => {
    const radio = event.target as Partial<Node> | null;
    if (radio?.nodeType !== 1 || !this.ownsRadio(radio as Element)) return;
    const snapshot = captureComposedFocusRepair(radio as LyraRadio, radio as LyraRadio);
    this.trackedFocus = snapshot ? { radio: radio as LyraRadio, snapshot } : undefined;
  };

  /** Hands focus lost with the tracked radio to the current tab stop. A move to any other target is
   *  the user's own and is never undone. */
  private repairFocus(radios: readonly LyraRadio[], stop: LyraRadio | undefined, availability: Map<Element, boolean>): void {
    const tracked = this.trackedFocus;
    if (!tracked) return;
    if (radios.includes(tracked.radio) && this.isRadioAvailable(tracked.radio, availability)) return;
    if (stop && !stop.hasUpdated) {
      // A replacement radio has nothing focusable until its first render: keep the snapshot and
      // repair against whichever radio is the tab stop by then.
      void stop.updateComplete.then(() => {
        if (this.trackedFocus === tracked && this.isConnected) this.syncRadios();
      });
      return;
    }
    this.trackedFocus = undefined;
    const target = stop?.[VALIDITY_ANCHOR]();
    if (target) applyComposedFocusRepair(tracked.snapshot, [target]);
  }

  private onFocusOut = (event: FocusEvent): void => {
    this.releaseTrackedFocus();
    // `:disabled` leads `effectiveDisabled` while a fieldset's forced blur is being delivered.
    const radio = event.target as Element;
    if (!this.ownsRadio(radio) || this.hasInteracted || isLiveDisabled(this) || radio.matches(':disabled')) return;
    this.hasInteracted = true;
    this.reflectValidityStates();
    this.requestUpdate();
  };
  /** Keeps the tracked radio only while focus was lost to the document together with it (removed
   *  or made unavailable); focus that moved anywhere else is no longer this group's to repair. */
  private releaseTrackedFocus(): void {
    const tracked = this.trackedFocus;
    if (!tracked) return;
    queueMicrotask(() => {
      if (this.trackedFocus !== tracked) return;
      const active = deepActiveElementIn(this.ownerDocument);
      if (active !== null && composedContains(tracked.radio, active)) return;
      const lost = active === null || active === this.ownerDocument.body || active === this.ownerDocument.documentElement;
      const vanished = !tracked.radio.isConnected || !this.isRadioAvailable(tracked.radio);
      if (!lost || !vanished) this.trackedFocus = undefined;
    });
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return;
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    if (this.effectiveDisabled) return;
    // Toolbar controls share this keydown path; only an owned option moves the selection.
    const target = event.target as Partial<Node> | null;
    if (target?.nodeType !== 1 || !this.ownsRadio(target as Element)) return;
    const current = target as LyraRadio;
    const availability = new Map<Element, boolean>();
    if (!this.isRadioAvailable(current, availability)) return;
    const radios = this.radios().filter((radio) => this.isRadioAvailable(radio, availability));
    const index = radios.indexOf(current);
    if (index < 0 || radios.length === 0) return;
    const nextIndex = resolveListMove(event, {
      count: radios.length,
      current: index,
      orientation: 'both',
      direction: this.effectiveDirection,
    });
    if (nextIndex === null) return;
    event.preventDefault();
    // safe: radios is non-empty (guarded above) and nextIndex is a modulo/clamp into range.
    const next = radios[nextIndex]!;
    // Route through the radio's own activation path, not selectRadio() directly: that path is
    // what emits `input`/`change`. Committing here instead would fire only the group's
    // `lr-change`, so a consumer bound to the native-mirroring events would miss every keyboard
    // selection while still receiving them for click and Space. Native <input type=radio> fires
    // both on arrow navigation. The request runs first, so a refused one leaves focus in place.
    if (next.activateFromGroup()) next.focus();
  };
  private onRadioSlotChange = (): void => {
    this.syncRadios();
    this.scheduleMembershipSync();
  };

  /** Whether one observed mutation can change which radios this group owns or their availability.
   *  Content inside a named slot (`label`, `toolbar`, `hint`, `error`, ...) never holds an owned
   *  radio, so its styling and structure churn is ignored; only the `slot` attribute of a top-level
   *  child itself (moving it into or out of the option slot) still counts. `slot=""` is the option
   *  slot, as in `radioGroupOwner()`. */
  private affectsMembership(record: MutationRecord): boolean {
    if (record.target === this) return true;
    let topLevel: Node | null = record.target;
    while (topLevel && topLevel.parentNode !== this) topLevel = topLevel.parentNode;
    // The group itself (children added or removed) or a detached target: always reconcile.
    if (!topLevel || topLevel.nodeType !== 1 || !(topLevel as Element).getAttribute('slot')) return true;
    return record.target === topLevel && record.attributeName === 'slot';
  }

  private membershipSyncQueued = false;

  /** At most one queued membership sync per microtask, however many slot changes and observer
   *  deliveries ask for one in the meantime. */
  private scheduleMembershipSync(): void {
    if (this.membershipSyncQueued) return;
    const ownerDocument = this.ownerDocument;
    const generation = this.membershipObserverGeneration;
    const ownerWindow = ownerDocument?.defaultView;
    if (!ownerWindow) return;
    this.membershipSyncQueued = true;
    ownerWindow.queueMicrotask(() => {
      // A retired generation's flag was already reset; a newer one may have queued its own sync.
      if (this.membershipObserverGeneration !== generation) return;
      this.membershipSyncQueued = false;
      if (this.isConnected && this.ownerDocument === ownerDocument) this.syncRadios();
    });
  }

  /** Moves focus to the selected enabled option, or the first enabled option when empty. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    this.firstAvailableRadio()?.focus(options);
  }

  /** Removes focus from whichever owned option currently contains the deep active element. */
  override blur(): void {
    this.radios().find((radio) => radio.matches(':focus-within'))?.blur();
  }

  /** Activates the selected/first enabled option, matching host click semantics on the internal
   *  radio collection rather than leaving `<lr-radio-group>` a no-op. */
  override click(): void {
    if (isLiveDisabled(this)) return;
    this.firstAvailableRadio()?.click();
  }

  /** The selected available option, else the first available one. */
  private firstAvailableRadio(): LyraRadio | undefined {
    const availability = new Map<Element, boolean>();
    const enabled = this.radios().filter((radio) => this.isRadioAvailable(radio, availability));
    return enabled.find((radio) => radio.checked) ?? enabled[0];
  }

  /** @internal Native validation is anchored to the owned radiogroup, not an individual option. */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.renderRoot?.querySelector('[part~="base"]') ?? null;
  }

  private syncFormState(): void {
    if (!this.internals) return;
    this.internals.setFormValue(this.name && !this.selectedRadio?.effectiveDisabled ? this._value : null, this._value);
  }

  /** Shared with every other form control: disabled (own or fieldset-cascaded) bars validation. */
  private get barredFromValidation(): boolean {
    return isBarredFromValidation(this, this.internals);
  }

  private updateValidity(): void {
    if (!this.validityController) return;
    // A barred group reports no violation at all, exactly like a native disabled control.
    const missing = !this.barredFromValidation && this.required && this._value === null;
    this.validityController.setValidity(
      missing ? { valueMissing: true } : {},
      missing ? () => this.localize('radioRequired') : '',
    );
    this.reflectValidityStates();
  }

  /** Republishes the six validity custom states from whatever `ElementInternals` currently holds. */
  private reflectValidityStates(): void {
    syncValidityStates(this.internals, {
      required: this.required,
      hasInteracted: this.hasInteracted,
      barred: this.barredFromValidation,
    });
  }

  /** Re-reads the owned radios first, so a same-task membership change (a checked radio removed
   *  before the membership observer reports it) is already reflected in the answer. */
  checkValidity(): boolean {
    return this.validityController.checkValidity(() => this.syncRadios());
  }
  reportValidity(): boolean {
    return this.validityController.reportValidity(() => {
      this.syncRadios();
      this.updateValidity();
      // A group barred from validation (own or fieldset-cascaded `disabled`) reveals nothing, so
      // re-enabling it later must not open in `user-invalid`.
      if (!this.barredFromValidation) this.hasInteracted = true;
      this.reflectValidityStates();
      this.requestUpdate();
    });
  }
  setCustomValidity(message: string = ''): void {
    this.validityController.setCustomValidity(message);
    this.reflectValidityStates();
  }
  /** Clears consumer-supplied validity and restores the current required/value constraint. */
  resetValidity(): void {
    this.setCustomValidity('');
    this.updateValidity();
  }
  formResetCallback(): void {
    this._valueDirty = false;
    this.pendingSelection = undefined;
    this.syncingRadios = true;
    try {
      for (const radio of this.radios()) radio.resetFromGroup();
    } finally {
      this.syncingRadios = false;
    }
    if (this._hasDefaultValue) this.pendingSelection = this._defaultValue;
    this.hasInteracted = false;
    this.syncRadios();
    this.requestUpdate();
  }
  formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    this._valueDirty = true;
    this.hasInteracted = false;
    this.selectValue(typeof state === 'string' ? state : null);
    this.requestUpdate();
  }
  formDisabledCallback(disabled: boolean): void {
    if (this.validityController?.reflectingDisabled) return;
    const wasDisabled = this.effectiveDisabled;
    this._fieldsetDisabled = disabled;
    if (wasDisabled === this.effectiveDisabled) return;
    // Cascaded disablement bars constraint validation exactly like the group's own `disabled`.
    this.syncRadios();
    this.updateValidity();
    this.requestUpdate();
  }

  override render(): TemplateResult {
    const hasNamedLabel = this.hasLabelSlot || Boolean(normalizeLabel(this.label));
    const hasLabel = hasNamedLabel || this.withLabel;
    const accessibleLabel = hostAriaLabel(this);
    const supporting = formControlSupportingState({
      presence: this.slotPresence, idPrefix: this.supportingId, hint: this.hint,
      errorText: this.errorText, withHint: this.withHint, helpText: this.helpText,
    });
    const describedBy = supporting.describedBy;
    // Flush at both ends: the host is a block box, so template whitespace beside the base would
    // render as blank lines under an inherited preserving `white-space`.
    return html`<div part="base" role="radiogroup"
        aria-label=${accessibleLabel ?? nothing}
        aria-labelledby=${accessibleLabel === null && hasNamedLabel ? this.labelId : nothing}
        aria-describedby=${describedBy ?? nothing}
        aria-required=${this.required ? 'true' : 'false'}
        aria-disabled=${this.effectiveDisabled ? 'true' : 'false'}
        aria-orientation=${this.orientation}
        aria-invalid=${supporting.hasError ||
          (!this.barredFromValidation && this.hasInteracted && !this.internals.validity.valid) ? 'true' : 'false'}
        @keydown=${this.onKeyDown}
        @focusin=${this.onFocusIn}
        @focusout=${this.onFocusOut}
        ><div part="form-control">
          <div part="label form-control-label" id=${this.labelId} ?hidden=${!hasLabel}>${this.label}<slot name="label"></slot></div>
          <div part="toolbar" data-form-control-row ?hidden=${!this.slotPresence.has('toolbar')}><slot name="toolbar"></slot></div>
          <div part="radios form-control-input button-group button-group__base">
            <slot @slotchange=${this.onRadioSlotChange}></slot>
          </div>
          ${renderFormControlHintError({
          ...supporting, idPrefix: this.supportingId, hint: this.hint || this.helpText,
          errorText: this.errorText, helpTextSlot: true,
        })}
        </div
      ></div>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-radio-group': LyraRadioGroup; } }
