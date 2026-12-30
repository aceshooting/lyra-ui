import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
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
import { noteWrite, writeDefault } from '../../../internal/early-property-writes.js';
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
import { reflectAttribute } from '../../../internal/form-control-controller-core.js';
import { SET_ANCHORED_VALIDITY, VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import {
  FormAssociated,
  isLiveDisabled,
  type FormSubmissionValue,
  type FormValueAdapter,
} from '../../../internal/form-associated.js';
import { literalSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { isRovingItemExposed, type RovingItemStates } from '../../../internal/accessibility-exposure.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { AdjacentRunScheduler, measureAdjacentRuns, type AdjacentRunPosition } from '../../../internal/adjacent-runs.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import { attributeOf, nodeTypeOf, parentElementOf, parentNodeOf } from '../../../internal/safe-dom-read.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_radioRequired } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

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
// uses plain radios), so both names have to be listed. Built once from the constant prefix, because
// every ownership check of every radio reads them.
const RADIO_TAGS: readonly string[] = [/* @__PURE__ */ tag('radio'), /* @__PURE__ */ tag('radio-button')];
const RADIO_SELECTOR = /* @__PURE__ */ RADIO_TAGS.join(',');

const RADIO_GROUP_ORIENTATION = literalSetConverter<RadioGroupOrientation>(
  ['horizontal', 'vertical'],
  'vertical',
);
// Closed sets: an unsupported attribute or property write resolves to the declared default, so the
// reflected attribute, the projected option size and the label chrome never carry it.
const RADIO_GROUP_SIZE = requiredSizeConverter;
const RADIO_GROUP_LABEL_DISPLAY = labelDisplayConverter;
const RADIO_GROUP_LABEL_PLACEMENT = labelPlacementConverter;

class LyraRadioGroupBase extends LyraFormControlElement<LyraRadioGroupEventMap> {}

const radioGroupFormValueAdapter: FormValueAdapter<string> = {
  empty: '',
  toFormValue: (value) => value || null,
  isEmpty: (value) => value === '',
  fromAttribute: (attribute) => attribute,
  toAttribute: (value) => value,
  fromFormState: (state) => (typeof state === 'string' ? state : ''),
};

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
export class LyraRadioGroup extends FormAssociated(
  LyraRadioGroupBase,
  radioGroupFormValueAdapter,
) {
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
  static override styles = [LyraElement.styles, sizes, groupStyles];
  static override properties = {
    value: { attribute: false, noAccessor: true },
    defaultValue: {
      attribute: 'value',
      reflect: true,
      useDefault: true,
      noAccessor: true,
    },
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
  size: LyraSize = 'm';
  /** Option layout and `aria-orientation`. Arrow keys move in either axis; Left/Right are mirrored
   *  under RTL. An unsupported value resolves to `vertical`.
   * @default 'vertical' */
  @property({ reflect: true, converter: RADIO_GROUP_ORIENTATION })
  orientation: RadioGroupOrientation = 'vertical';
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Visually hide the group label while preserving its accessible name. An unsupported value
   *  resolves to `visible`.
   * @default 'visible' */
  @property({ attribute: 'label-display', reflect: true, useDefault: true, converter: RADIO_GROUP_LABEL_DISPLAY })
  labelDisplay: LyraLabelDisplay = 'visible';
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
  labelPlacement: LyraLabelPlacement = 'top';
  @property({ converter: declaredDefaultConverter('') }) hint = '';
  /** Shoelace alias for {@link hint}. `hint` wins when both are supplied. */
  @property({ attribute: 'help-text', converter: declaredDefaultConverter('') }) helpText = '';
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
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';
  /** Accessible-name override forwarded to the internal radiogroup. Attribute presence wins,
   * including an explicitly empty `aria-label`, which also suppresses visible-label linkage. */
  @property({ attribute: 'aria-label', converter: declaredDefaultConverter('') }) accessibleLabel = '';
  private readonly slotPresence = new SlotPresenceController(this);
  private get hasLabelSlot(): boolean { return this.slotPresence.has('label'); }
  private readonly labelId = 'radio-group-label';
  private readonly supportingId = 'radio-group';
  private managedRadios = new Set<LyraRadio>();
  private syncingRadios = false;
  private syncedSize?: LyraSize;
  private syncedOrientation?: LyraOrientation;
  private membershipObserver?: OwnedMutationObserver;
  private membershipObserverGeneration = 0;
  private readonly runs = new AdjacentRunScheduler(this, () => this.projectButtonRuns());
  private _radioValue: string | null = null;
  private _radioDefaultValue = '';
  private _hasDefaultValue = false;
  private _radioValueDirty = false;
  private reflectingRadioDefaultValue = false;
  private selectedRadio?: LyraRadio;
  // A host selection no owned radio matches yet. It survives until a radio with that value
  // arrives, or a user/host selection, reset or restore supersedes it, so a renderer that assigns
  // the group before its options' own values still lands on the intended radio.
  private pendingSelection?: string | null;
  /** Whether the selection was set on the group or by a later choice, not only by authored `checked`. */
  private selectionDecided = false;
  /** Radios in the markup that were not defined yet when the group connected. */
  private readonly undefinedRadios = new WeakSet<Element>();
  private hadShoelaceDefaultValue = false;
  private trackedFocus?: { readonly radio: LyraRadio; readonly snapshot: ComposedFocusRepairSnapshot };

  /** Submitted form-data key. Lyra defaults to empty, unlike `<sl-radio-group>`'s `"option"`;
   *  the migration codemod inserts `name="option"`, while a manual tag rename must set it
   *  explicitly to preserve Shoelace's default.
   * @default '' */
  override get name(): string { return super.name; }
  override set name(next: string | null) {
    super.name = next;
    this.syncFormState();
  }

  /** Value of the selected radio; empty when none is selected. Setting it selects the matching radio
   *  and unselects the others. `null` (or `undefined`) clears the selection; `''` is a value like any
   *  other and selects a `<lr-radio value="">`, now or once one arrives. */
  override get value(): string { return this._radioValue ?? ''; }
  override set value(next: string | null) {
    // Unconditional, including the value already held: the guard records that a write happened.
    markVetoGuardWrite(this.selectGuard);
    this._radioValueDirty = true;
    this.selectionDecided = true;
    this.selectValue(next ?? null);
    noteWrite(this, 'value', () => { this.value = next; });
  }

  /** @internal What a server-rendered radio follows: `null` clears, `undefined` leaves its own state. */
  get serverSelection(): string | null | undefined { return this.pendingSelection; }

  /** Reflected current reset default; changing it never overwrites a dirty live selection. An
   *  authored `value=""` attribute is an empty-string default that selects (and on `form.reset()`
   *  restores) a `<lr-radio value="">`; an absent attribute, or a property write of `''` without
   *  one, means no default. */
  override get defaultValue(): string { return this._radioDefaultValue; }
  override set defaultValue(next: string | null) {
    if (this.reflectingRadioDefaultValue) return;
    const old = this._radioDefaultValue;
    this._radioDefaultValue = next ?? '';
    // An empty string is a default only while the authored attribute itself says so.
    this._hasDefaultValue = this._radioDefaultValue !== '' || (next === '' && this.getAttribute('value') === '');
    this.reflectingRadioDefaultValue = true;
    try {
      reflectAttribute(this, 'value', this._hasDefaultValue ? this._radioDefaultValue : null);
    } finally {
      this.reflectingRadioDefaultValue = false;
    }
    if (!this._radioValueDirty) {
      this.selectionDecided = this._hasDefaultValue;
      writeDefault(this, () => this.selectValue(this._hasDefaultValue ? this._radioDefaultValue : null));
      this._radioValueDirty = false;
    }
    this.requestUpdate('defaultValue', old, { reflect: false });
  }

  override get required(): boolean { return super.required; }
  override set required(next: boolean) {
    super.required = next;
    this.syncRadios();
  }

  override get disabled(): boolean { return super.disabled; }
  override set disabled(next: boolean) {
    super.disabled = next;
    // `syncRadios()` recomputes validity itself, but only once radios exist -- an empty or
    // not-yet-upgraded group still has to drop its own barred violation synchronously.
    this.syncRadios();
  }

  constructor() {
    super();
    // `invalid` does not bubble, but its capture phase reaches the light-DOM group. Listening here
    // lets the group bridge a child radio's native `invalid` event while `FormAssociated` handles
    // host-targeted `invalid` directly.
    this.addEventListener('invalid', this.onInvalid, true);
    this.syncFormState();
    this.updateValidity();
  }

  protected override countsAsInteraction(): boolean {
    return false;
  }

  protected override interactionChanged(): void {
    this.requestUpdate();
  }

  private onInvalid = (event: Event): void => {
    const target = event.target;
    if (
      target === this ||
      !((target as Partial<Node> | null)?.nodeType === 1 && this.ownsRadio(target as Element))
    ) {
      return;
    }
    if (!isStaticValidityCheckInProgress(this)) this.setInteracted(true);
    this.syncValidityStates();
    this.requestUpdate();
    const alias = this.emit('lr-invalid', null, { cancelable: true });
    if (alias.defaultPrevented) event.preventDefault();
  };

  private readonly description = new HostDescriptionController(
    this, () => this.renderRoot?.querySelector<HTMLElement>('[role="radiogroup"]') ?? null,
  );

  override connectedCallback(): void {
    super.connectedCallback();
    for (const radio of this.radioElements()) {
      if (typeof (radio as Partial<LyraRadio>).setGroupOwner !== 'function') this.undefinedRadios.add(radio);
    }
    this.syncRadios(undefined, undefined, this.awaitsFirstSlotChange);
    this.armMembershipObserver();
  }

  /** The first render brings a `slotchange`, unless the server already rendered the slot. */
  private get awaitsFirstSlotChange(): boolean {
    return !this.hasUpdated && !this.renderRoot?.hasChildNodes();
  }

  private isButtonRadio(radio: LyraRadio): boolean {
    return (
      radio.localName === tag('radio-button') || radio.appearance === 'button'
    );
  }

  /** Vertical groups and groups with fewer than two button radios never join. */
  private mayJoin(radios: readonly LyraRadio[]): boolean {
    return this.orientation === 'horizontal' &&
      radios.filter((radio) => this.isButtonRadio(radio)).length >= 2;
  }

  /** Follows the size of radios that may join. The others need no observer and no frame. */
  private syncButtonRuns(radios: readonly LyraRadio[]): void {
    if (this.mayJoin(radios)) {
      this.runs.observe(radios);
      this.runs.schedule();
    } else {
      this.runs.dispose();
      for (const radio of radios) radio.setButtonRunPosition('standalone');
    }
  }

  private projectButtonRuns(): void {
    const radios = this.radios();
    const positions = this.mayJoin(radios)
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
    // The first update reports the defaults, which the radios already follow.
    if (this.size !== this.syncedSize || this.orientation !== this.syncedOrientation) this.syncRadios();
  }

  private radioGroupOwner(element: Element): Element | null {
    if (parentElementOf(element) === this) return attributeOf(element, 'slot') ? null : this;
    const group = element.closest(tag('radio-group'));
    if (!group) return null;
    let topLevelChild = element;
    let parent = parentElementOf(topLevelChild);
    while (parent && parent !== group) parent = parentElementOf((topLevelChild = parent));
    if (!parent) return null;
    const slot = attributeOf(topLevelChild, 'slot');
    return slot ? null : group;
  }

  /** @internal Whether this group owns the radio through its default option slot and, when requested, can activate it. */
  ownsRadio(element: Element, requireAvailable = false): element is LyraRadio {
    return (
      RADIO_TAGS.includes(element.localName) && this.radioGroupOwner(element) === this &&
      (!requireAvailable || this.isRadioAvailable(element as LyraRadio))
    );
  }

  private radioElements(): Element[] {
    // The document-less Lit server host has no light-DOM query API. Non-default attributes still
    // run these synchronous setter paths during SSR, where an empty option collection is the only
    // state available; connection and slot reconciliation restore normal browser propagation.
    const querySelectorAll = (this as unknown as {
      querySelectorAll?: (selectors: string) => NodeListOf<Element>;
    }).querySelectorAll;
    if (typeof querySelectorAll !== 'function') return [];
    return [...querySelectorAll.call(this, RADIO_SELECTOR)];
  }

  private radios(): LyraRadio[] {
    return this.radioElements().filter(
      (radio) => this.ownsRadio(radio) && typeof (radio as Partial<LyraRadio>).setGroupOwner === 'function',
    ) as LyraRadio[];
  }

  /** `states` shares the style reads of one pass between its radios. */
  private isRadioAvailable(radio: LyraRadio, states?: RovingItemStates, authoredOnly = false): boolean {
    const enabled = (candidate: LyraRadio): boolean => !candidate.effectiveDisabled && !candidate.matches(':disabled');
    return enabled(radio) &&
      isRovingItemExposed(radio, this, states, { authoredOnly, items: () => this.radios().filter(enabled) });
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
      const old = this._radioValue;
      this.selectedRadio = undefined;
      // `null` is "nothing selected"; `''` is a pending selection like any other string.
      this._radioValue = desired;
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
    this.syncRadios(match, radios);
  }

  /** `authoredOnly` lets only attributes, not rendered styles, decide which radios the tab stop skips. */
  private syncRadios(
    preferred?: LyraRadio, known?: LyraRadio[], authoredOnly = false,
  ): void {
    // The server cannot see the radios. They read `value` from here, so it must survive a sync that
    // would find none.
    if (this.syncingRadios || typeof Node === 'undefined') return;
    this.syncingRadios = true;
    try {
      const radios = known ?? this.radios();
      const current = new Set(radios);
      this.releaseRadios([...this.managedRadios].filter((radio) => !current.has(radio)));
      for (const radio of radios) {
        radio.setGroupOwner(this);
      }
      this.managedRadios = current;
      this.syncedSize = this.size;
      this.syncedOrientation = this.orientation;
      for (const radio of radios) radio.setGroupDisabled(this.effectiveDisabled);
      const availability: RovingItemStates = new Map();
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
      const tabbableRadio = checkedRadio && this.isRadioAvailable(checkedRadio, availability, authoredOnly)
        ? checkedRadio
        : radios.find((radio) => this.isRadioAvailable(radio, availability, authoredOnly));
      for (const radio of radios) {
        radio.setGroupSize(this.size);
        radio.setGroupRequired(this.required && !this.effectiveDisabled);
        radio.setGroupTabbable(radio === tabbableRadio);
      }
      this.repairFocus(radios, tabbableRadio, availability);
      const oldValue = this._radioValue;
      this.selectedRadio = checkedRadio;
      this._radioValue = checkedRadio?.value ?? null;
      this.syncFormState();
      this.updateValidity();
      if (oldValue !== this._radioValue) this.requestUpdate();
      this.syncButtonRuns(radios);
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
    if (this.keepsSelectionOver(radio)) return true;
    // Radios connect one by one. Until the first render only their attributes count; reading the
    // rendered styles for each of them would compute the styles of the document every time. The
    // sync after the first render reads them once.
    const early = !radio.hasUpdated && !this.trackedFocus;
    if (early && !this.awaitsFirstSlotChange) this.scheduleMembershipSync();
    if (!early || !this.awaitsFirstSlotChange || !this.admitRadio(radio)) {
      this.syncRadios(radio.checked ? radio : undefined, undefined, early);
    }
    return true;
  }
  /** Takes in a radio that joins before the first render, with the result of a whole pass but
   *  without visiting the others. `false` when the radio may change the selection or the tab stop. */
  private admitRadio(radio: LyraRadio): boolean {
    const selected = this.selectedRadio;
    if (this.syncingRadios || radio.checked || this.pendingSelection !== undefined ||
        this.orientation !== 'vertical' || this.orientation !== this.syncedOrientation || this.size !== this.syncedSize ||
        (selected && !(selected.checked && this.ownsRadio(selected)))) return false;
    let stop: LyraRadio | undefined;
    for (const other of this.managedRadios) {
      if (other.groupTabbable) { stop = other; break; }
    }
    if (!stop || !this.ownsRadio(stop) || !this.isRadioAvailable(stop, undefined, true) ||
        !(stop.checked || stop.compareDocumentPosition(radio) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
    radio.setGroupOwner(this);
    this.managedRadios.add(radio);
    radio.setGroupDisabled(this.effectiveDisabled);
    radio.setGroupSize(this.size);
    radio.setGroupRequired(this.required && !this.effectiveDisabled);
    radio.setGroupTabbable(false);
    return true;
  }
  /** @internal A fieldset tells the group and each radio one after the other, so the tab stop is
   *  chosen again once all of them know. The sync after the first render covers earlier changes. */
  radioDisabledChanged(): void {
    if (!this.awaitsFirstSlotChange) this.scheduleMembershipSync();
  }
  /** @internal Releases one radio before a previous group's observer sees its removal. */
  releaseRadio(radio: LyraRadio): void {
    if (!this.managedRadios.has(radio)) return;
    this.releaseRadios([radio]);
    this.managedRadios.delete(radio);
    this.syncRadios();
  }
  /** The `checked` attribute of a radio defined after the group is as old as the group's own
   *  selection, which decides on the server too. Restores that selection and returns `true`. */
  private keepsSelectionOver(radio: LyraRadio): boolean {
    if (this.syncingRadios || !this.selectionDecided || radio.hasUpdated ||
        !radio.checkedByAttribute || (this.hasUpdated && !this.undefinedRadios.has(radio))) return false;
    if (radio.checked) this.selectValue(this.pendingSelection === undefined ? this._radioValue : this.pendingSelection);
    return true;
  }
  /** @internal Reconciles silent programmatic, reset, and restored checked-state changes. */
  radioCheckedChanged(radio: LyraRadio, changed = true): void {
    if (this.syncingRadios || !this.ownsRadio(radio) || (changed && this.keepsSelectionOver(radio))) return;
    markVetoGuardWrite(this.selectGuard);
    if (!changed) return;
    this._radioValueDirty = true;
    if (!radio.checkedByAttribute) this.selectionDecided = true;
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
          this._radioValueDirty = true;
          this.setInteracted(true);
          this.selectionDecided = true;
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
  private repairFocus(radios: readonly LyraRadio[], stop: LyraRadio | undefined, availability: RovingItemStates): void {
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
    if (!target) return;
    applyComposedFocusRepair(tracked.snapshot, [target]);
    // A focus listener can change the selection, which the running pass does not take up, and even
    // send the focus elsewhere.
    this.scheduleMembershipSync();
  }

  private onFocusOut = (event: FocusEvent): void => {
    this.releaseTrackedFocus();
    // `:disabled` leads `effectiveDisabled` while a fieldset's forced blur is being delivered.
    const radio = event.target as Element;
    if (!this.ownsRadio(radio) || this.hasInteracted || isLiveDisabled(this) || radio.matches(':disabled')) return;
    this.setInteracted(true);
  };
  /** Keeps the tracked radio only while focus was lost to the document together with it (removed
   *  or made unavailable); focus that moved anywhere else is no longer this group's to repair. */
  private releaseTrackedFocus(): void {
    const tracked = this.trackedFocus;
    if (!tracked) return;
    queueMicrotask(() => {
      if (this.trackedFocus !== tracked) return;
      const active = activeFocusFromHost(this);
      if (active !== null && composedContains(tracked.radio, active)) return;
      const lost = active === null || active === this.ownerDocument.body || active === this.ownerDocument.documentElement;
      const vanished = !tracked.radio.isConnected || !this.isRadioAvailable(tracked.radio);
      if (!lost || !vanished) this.trackedFocus = undefined;
    });
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return;
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    if (isLiveDisabled(this)) return;
    // Toolbar controls share this keydown path; only an owned option moves the selection.
    const target = event.target as Partial<Node> | null;
    if (target?.nodeType !== 1 || !this.ownsRadio(target as Element)) return;
    const current = target as LyraRadio;
    const availability: RovingItemStates = new Map();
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
    // This pass reads whatever an already queued one was asked for. Requests made during it still count.
    this.membershipSyncQueued = false;
    this.syncRadios();
  };

  /** Whether one observed mutation can change which radios this group owns or their availability.
   *  Content inside a named slot (`label`, `toolbar`, `hint`, `error`, ...) never holds an owned
   *  radio, so its styling and structure churn is ignored; only the `slot` attribute of a top-level
   *  child itself (moving it into or out of the option slot) still counts. `slot=""` is the option
   *  slot, as in `radioGroupOwner()`. */
  private affectsMembership(record: MutationRecord): boolean {
    if (record.target === this) return true;
    let topLevel: Node | null = record.target;
    while (topLevel) {
      const parent: ParentNode | null = parentNodeOf(topLevel);
      if (parent === this) break;
      topLevel = parent;
    }
    // The group itself (children added or removed) or a detached target: always reconcile.
    if (!topLevel || nodeTypeOf(topLevel) !== 1 || !attributeOf(topLevel, 'slot')) return true;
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
      if (this.membershipObserverGeneration !== generation || !this.membershipSyncQueued) return;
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
    if (isLiveDisabled(this) || deferClick(this)) return;
    this.firstAvailableRadio()?.click();
  }

  /** The selected available option, else the first available one. */
  private firstAvailableRadio(): LyraRadio | undefined {
    const availability: RovingItemStates = new Map();
    const enabled = this.radios().filter((radio) => this.isRadioAvailable(radio, availability));
    return enabled.find((radio) => radio.checked) ?? enabled[0];
  }

  /** @internal Native validation is anchored to the owned radiogroup, not an individual option. */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.renderRoot?.querySelector('[part~="base"]') ?? null;
  }

  private syncFormState(): void {
    if (!this.internals) return;
    const current = this._radioValue ?? null;
    this.internals.setFormValue(this.name && !this.selectedRadio?.effectiveDisabled ? current : null, current);
  }

  protected override updateValidity(): void {
    if (!this.internals || !(this as unknown as { validityController?: unknown }).validityController) return;
    // A barred group reports no violation at all, exactly like a native disabled control.
    const missing = !this.validationBarred && this.required && (this._radioValue === null || this._radioValue === undefined);
    this[SET_ANCHORED_VALIDITY](
      missing ? { valueMissing: true } : {},
      missing ? () => this.localize('radioRequired') : '',
    );
  }

  /** Re-reads the owned radios first, so a same-task membership change (a checked radio removed
   *  before the membership observer reports it) is already reflected in the answer. */
  override checkValidity(): boolean {
    return this.checkValidityWith(() => this.syncRadios());
  }
  override reportValidity(): boolean {
    return this.reportValidityWith(() => {
      this.syncRadios();
      this.updateValidity();
      // A group barred from validation (own or fieldset-cascaded `disabled`) reveals nothing, so
      // re-enabling it later must not open in `user-invalid`.
      if (!this.validationBarred) this.setInteracted(true);
      this.syncValidityStates();
      this.requestUpdate();
    });
  }
  override setCustomValidity(message: string = ''): void {
    super.setCustomValidity(message);
  }
  override formResetCallback(): void {
    this._radioValueDirty = false;
    this.pendingSelection = undefined;
    this.syncingRadios = true;
    try {
      for (const radio of this.radios()) radio.resetFromGroup();
    } finally {
      this.syncingRadios = false;
    }
    if (this._hasDefaultValue) this.pendingSelection = this._radioDefaultValue;
    this.selectionDecided = this._hasDefaultValue;
    this.setInteracted(false);
    this.syncRadios();
    this.requestUpdate();
    noteWrite(this, 'value', () => LyraRadioGroup.prototype.formResetCallback.call(this));
  }
  override formStateRestoreCallback(
    state: FormSubmissionValue,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    this._radioValueDirty = true;
    this.selectionDecided = true;
    this.setInteracted(false);
    this.selectValue(typeof state === 'string' ? state : null);
    noteWrite(this, 'value', () => LyraRadioGroup.prototype.formStateRestoreCallback.call(this, state, reason));
    this.requestUpdate();
  }
  override formDisabledCallback(disabled: boolean): void {
    const wasDisabled = this.effectiveDisabled;
    super.formDisabledCallback(disabled);
    if (wasDisabled === this.effectiveDisabled) return;
    // Cascaded disablement bars constraint validation exactly like the group's own `disabled`.
    this.syncRadios();
    this.updateValidity();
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
        aria-invalid=${supporting.hasResolvedError ||
          (!this.validationBarred && this.hasInteracted && !this.internals.validity.valid) ? 'true' : 'false'}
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
