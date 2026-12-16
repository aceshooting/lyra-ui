import { isRuntimeArray } from '../../../internal/object-guards.js';
import { omittedEmptyStringConverter } from '../../../internal/converters.js';
import { HostChildrenObserver } from '../../../internal/owned-observer.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { FormControlController, reflectFormName } from '../../../internal/form-control-controller.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { tag } from '../../../internal/prefix.js';
import { html, nothing, type PropertyValues, type ReactiveController, type TemplateResult } from 'lit';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import {
  resolveValidityAnchor,
  VALIDITY_ANCHOR,
} from '../../../internal/anchored-validity.js';
import { syncValidityStates } from '../../../internal/custom-states.js';
import { hostAriaLabel, nextId, srOnly } from '../../../internal/a11y.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { sizes } from '../../../internal/sizes.styles.js';
import type { LyraLabelDisplay, LyraLabelPlacement, LyraSize } from '../../../internal/variants.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import { styles } from './checkbox-group.styles.js';
import type { LyraCheckbox } from '../checkbox/checkbox.class.js';
import {
  createStringArrayFormDataState,
  getFormOwner,
  isBarredFromValidation,
  readStringArrayFormDataState,
  setFormOwner,
  type FormOwnerValue,
  isLiveDisabled,
} from '../../../internal/form-associated.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_checkboxGroupRequired } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

installFormControlLabelSupport();

const DUPLICATE_VALUE_WARNING_KEY = 'lyra-checkbox-group-duplicate-child-values';
const DUPLICATE_VALUE_WARNING =
  '<lr-checkbox-group>: duplicate child values make submitted FormData ambiguous; give each child a distinct value.';

/** Whether an owned option has upgraded; before that it has no reactive surface to drive. */
function isUpgradedOption(box: LyraCheckbox): boolean {
  return typeof (box as Partial<LyraCheckbox>).addController === 'function';
}

/** An option's submitted value; its content attribute stands in until the option upgrades. */
function optionValue(box: LyraCheckbox): string {
  return box.value ?? (box as Element).getAttribute('value') ?? 'on';
}

/** The group-level proposal one owned checkbox's pending toggle translates into. */
export interface LyraCheckboxGroupToggleRequestDetail {
  /** The group value that would result from the proposed toggle, in DOM order. */
  readonly value: readonly string[];
  /** The group value as it stands while the request is dispatched. */
  readonly previousValue: readonly string[];
  /** The checkbox the user acted on. */
  readonly option: LyraCheckbox;
}

export interface LyraCheckboxGroupEventMap {
  'lr-invalid': CustomEvent<null>;
  input: Event;
  'lr-input': CustomEvent<Readonly<{ value: readonly string[] }>>;
  change: Event;
  'lr-change': CustomEvent<Readonly<{ value: readonly string[]; previousValue?: readonly string[]; option?: LyraCheckbox }>>;
  'lr-checkbox-group-toggle-request': CustomEvent<
    LyraEventDetailSnapshot<LyraCheckboxGroupToggleRequestDetail>
  >;
}

export type CheckboxGroupOrientation = LyraOrientation;

/**
 * `<lr-checkbox-group>` — a form-associated group of `<lr-checkbox>` elements.
 * Long label/hint/error content and horizontal option labels remain contained in a 320px LTR or
 * RTL allocation; options wrap without shrinking their checkbox targets.
 * Its fieldset owns aggregate `aria-invalid` state and, while required, a localized hidden
 * requiredness description that composes with existing hint/error relationships without marking
 * every child checkbox required. A host `aria-describedby` is resolved onto that fieldset before
 * its own hint/error/required descriptions, preserving external guidance across the shadow
 * boundary. Host `aria-labelledby` is deliberately not projected: the native legend supplies the
 * group's visible label relationship.
 *
 * Deliberately no `readonly`: the native checkbox set has no read-only state either, so this control
 * offers `disabled` alone (which also leaves form submission). A read-only form view renders the
 * committed value as text, with a hidden input when it must still submit.
 *
 * @customElement lr-checkbox-group
 * @slot - `<lr-checkbox>` children.
 * @slot label - Visible group label.
 * @slot toolbar - Supplementary controls between the label and the options.
 * @slot hint - Supporting text.
 * @slot help-text - Additional supporting text alongside the hint.
 * @slot error - Custom validation message.
 * @event {Event} input - User selection changed.
 * @event lr-input - Typed edit notification; `detail: { value: string[] }`.
 * @event {Event} change - User selection changed.
 * @event lr-change - User selection changed; detail is `{ value, previousValue, option }`. Not fired for a
 * toggle a listener refused through `lr-checkbox-group-toggle-request`.
 * @event lr-checkbox-group-toggle-request - One owned checkbox is about to toggle;
 * `detail: { value, previousValue, option }` carries the group value that *would* result, the
 * value as it stands right now, and the checkbox the user acted on. Cancelable: calling
 * `preventDefault()` keeps the current state, so the option never flips at all rather than
 * flipping and snapping back -- which is what lets a host refuse "uncheck the last remaining
 * option" (`detail.value.length === 0`) with no flicker -- and no `input`/`change`/`lr-change`
 * follows. A listener may instead resolve the request by assigning the group's `value` itself
 * during the dispatch, which suppresses the option's own write the same way; a listener that
 * disables, detaches or adopts the group, or moves, disables or removes the option, cancels it. The owned checkbox's
 * `lr-checkbox-toggle-request` is consumed and republished as this event, exactly as the group
 * already translates a child's `input`/`change`/`lr-change` into its own.
 * @event lr-invalid - The aggregate checkbox group failed a validity check. Cancelable: calling
 * `preventDefault()` also cancels the native `invalid` event behind it, suppressing the
 * browser's own validation bubble so an app can present the failure its own way.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set. Style with
 * `lr-checkbox-group:state(required)`.
 * @cssstate optional - Matches while `required` is not set — the complement of `required`.
 * @cssstate valid - Matches while the group satisfies its constraints, including any
 * `setCustomValidity()` error.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything.
 * @cssstate user-valid - `valid`, but only after the user has interacted: toggling one of the
 * group's checkboxes, a blur, `reportValidity()`, or a submission attempt. Not after a silent
 * `checkValidity()` alone.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`: a pristine required group is genuinely invalid, but colouring it red
 * before the user has done anything is hostile.
 * @csspart form-control - Group wrapper.
 * @cssprop [--lr-form-control-font-size] - Size-tier font size used by the field label.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-form-control-font-size)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=var(--lr-color-text)] - Text color of the field label.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the
 * first line of a taller field, and the base unit of the default row and option gaps.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @csspart form-control-label - Label.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default `0px`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @csspart toolbar - Container for the supplementary controls.
 * @csspart options - Checkbox collection.
 * @csspart form-control-input - WA name for the same checkbox collection.
 * @csspart hint - Supporting text.
 * @csspart form-control-help-text - Alias for the hint container.
 * @csspart error - Validation message.
 * @cssprop [--lr-checkbox-group-row-gap=calc(var(--lr-form-control-height) * 0.1)] - Vertical gap
 * between the group's label, options and messages, scaled by `size`.
 * @cssprop [--lr-checkbox-group-option-gap=calc(var(--lr-form-control-height) * 0.2)] - Gap between
 * adjacent options, scaled by `size`.
 * @cssprop [--lr-checkbox-group-option-row-gap=var(--lr-checkbox-group-option-gap)] - Block-axis gap
 * between wrapped option rows (`orientation="horizontal"`) or stacked options; wins over `--gap`.
 * @cssprop [--lr-checkbox-group-option-column-gap=var(--lr-checkbox-group-option-gap)] - Inline-axis
 * gap between options sharing a row; wins over `--gap`.
 * @cssprop [--lr-checkbox-group-invalid-border-color=var(--lr-color-danger)] - Border around the option
 * collection while invalid chrome is visible.
 * @cssprop [--gap=var(--lr-checkbox-group-option-gap)] - WA-compatible option gap.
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
export class LyraCheckboxGroup extends LyraFormControlElement<LyraCheckboxGroupEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    checkboxGroupRequired: LYRA_DEFAULT_checkboxGroupRequired,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  // The proposal detail carries two value arrays; they are detached and frozen before dispatch so
  // a listener cannot mutate the group's own bookkeeping through them. `option` is the exception
  // the snapshot boundary keeps by identity -- naming which checkbox is toggling is the whole
  // point of that field, and a detached copy of it would name nothing.
  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-checkbox-group-toggle-request',
    'lr-input',
    'lr-change',
  ]);
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-change': Object.freeze(['option']),
    'lr-checkbox-group-toggle-request': Object.freeze(['option']),
  });

  static formAssociated = true;
  static override styles = [LyraElement.styles, sizes, srOnly, styles];

  static override properties = {
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
    // An empty name stays absent from markup when Lit reflects it, as `reflectFormName()` leaves it.
    name: { reflect: true, noAccessor: true, converter: omittedEmptyStringConverter },
    required: { type: Boolean, reflect: true, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    size: { reflect: true },
    orientation: { reflect: true },
    value: { attribute: false, noAccessor: true },
  };

  /**
   * Size of the group's own chrome, on the library's shared ladder. Accepts both spellings of every
   * tier — `2xs`/`xs`/`s`/`m`/`l`/`xl` and Web Awesome's `small`/`medium`/`large` — so migrating
   * either way is a tag rename. Scales the group's label type size and the gaps around and between
   * its options off the same `--lr-form-control-*` values the controls themselves use, and
   * propagates the selected tier to every owned checkbox so the aggregate control stays coherent.
   *
   * When omitted, each checkbox keeps its authored size, matching the mirrored upstream default.
   * An explicit group size temporarily overrides every owned checkbox; removal/reparenting restores
   * the latest author value rather than leaving owner state behind.
   */
  size?: LyraSize;

  /** Option flow and the matching WA public attribute. */
  orientation: CheckboxGroupOrientation = 'vertical';

  @property() label = '';
  /** Visually hide the group label while preserving its accessible name. */
  @property({ attribute: 'label-display', reflect: true, useDefault: true }) labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column of
   * `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * With `start` the toolbar moves below the options, and a plain element named through
   * `aria-labelledby` replaces the legend (the accessible name is unchanged).
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, useDefault: true }) labelPlacement: LyraLabelPlacement = 'top';
  @property() hint = '';
  /** Supporting text used when the hint property is empty. */
  @property({ attribute: 'help-text' }) helpText = '';
  /** SSR slot-presence hint for label content unavailable before hydration. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  /** SSR slot-presence hint for hint content unavailable before hydration. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  @property({ attribute: 'error-text' }) errorText = '';
  /** Accessible name of the group, bound to the host's `aria-label` attribute; used instead of the visible `label` when set. */
  @property({ attribute: 'aria-label' }) accessibleLabel = '';
  /** Whether the user has acted on this group yet, which gates `user-valid`/`user-invalid`, the
   *  `data-invalid` hook and intrinsic `aria-invalid`: toggling a child checkbox is an interaction
   *  the instant it happens, and so is interactive validation — `reportValidity()` and a submission
   *  attempt alike, via `installInteractionOnInvalid()` — as for native `:user-invalid`. A silent
   *  `checkValidity()` alone never counts. */
  @state() private hasInteracted = false;
  private readonly slotPresence = new SlotPresenceController(this);
  private get hasLabelSlot(): boolean { return this.slotPresence.has('label'); }

  private internals: ElementInternals;
  private validityController: FormControlController;
  /** Consumer-supplied validation message reflected through `custom-error`. */
  declare customError: string | null;
  private labelId = nextId('checkbox-group-label');
  private readonly supportingId = nextId('checkbox-group');
  private requiredDescriptionId = nextId('checkbox-group-required');
  /** Host `aria-describedby` ahead of the fieldset's own descriptions, plus the required text. */
  private readonly descriptions = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('fieldset'),
    () => {
      const description = this.required
        ? this.renderRoot.querySelector(`#${this.requiredDescriptionId}`)
        : null;
      return description ? [description] : [];
    },
  );
  /** Re-reconciles once options that were still undefined when first seen upgrade. */
  private readonly optionUpgrades = new CustomElementUpgradeObserver(() => {
    if (this.isConnected) this.onSlotChange();
  });
  // Inherited from an ancestor `<fieldset disabled>` via `formDisabledCallback()`.
  // Tracked separately from the consumer's own `disabled` (see `effectiveDisabled`)
  // so a consumer's explicit `disabled` survives the fieldset re-enabling instead
  // of being permanently overwritten -- mirrors `<lr-checkbox>`'s identical
  // `_fieldsetDisabled`/`effectiveDisabled` pattern.
  private _fieldsetDisabled = false;
  private _name = '';
  private _required = false;
  private _disabled = false;
  private _value: string[] = [];
  private pendingRestoreValues?: string[];
  /** A `value` assignment some entry of which no owned checkbox carries yet (including one made
   *  before any checkbox existed). It is applied again whenever a checkbox arrives or changes its
   *  `value`, until every entry matches or a user toggle, a direct `checked` write, a newer
   *  assignment, a reset or a restore supersedes it, so a renderer that assigns the group before
   *  its options' own values still lands on the intended boxes. */
  private pendingValues?: string[];
  /** Each box's `value`/`checked` as the last `applyValues()` left them, to tell a box gaining the
   *  pending value apart from a direct `checked` write. */
  private appliedOptionStates = new WeakMap<LyraCheckbox, { value: string; checked: boolean }>();
  private childControllers = new Map<LyraCheckbox, ReactiveController>();
  // Shared with every other veto point in this library: `emit()` is synchronous, so a host that
  // answers `lr-checkbox-group-toggle-request` by assigning `value` itself finishes before the
  // child's pending commit runs, and a before/after value compare reads "unchanged" whenever it
  // assigned the value the group already held. The guard records that a write happened.
  private toggleGuard = new VetoWriteGuard();
  private authoredChildSizes = new Map<LyraCheckbox, LyraSize>();

  /** The form submission key each checked child checkbox's value is grouped under in the group's
   *  own `FormData` entry (see `sync()`). Reflected synchronously for native form APIs; renaming
   *  rebuilds that `FormData` in the same tick -- mirrors `<lr-token-input>`'s identical `name` setter. */
  get name(): string { return this._name; }
  set name(next: string) {
    const old = this._name;
    this._name = next ?? '';
    reflectFormName(this, this._name);
    this.sync();
    this.requestUpdate('name', old);
  }

  /** Checked child values, in DOM order. Reading returns a frozen defensive snapshot, so mutating
   *  the returned array never changes the group -- assign a new array instead.
   *
   *  Assigning mirrors the array onto the owned checkboxes: a child whose `value` (defaulting to
   *  `'on'`) appears in the array becomes checked, every other child becomes unchecked, and
   *  duplicate entries check that many same-valued children. Assignment is controlled input, so it
   *  emits no `lr-change`; only user interaction does. A value naming no child stays pending: a
   *  child that later arrives with, or is given, that value becomes checked, until a user toggle,
   *  a direct child `checked` write, a newer assignment, a form reset or a restore supersedes it.
   *
   *  This used to be a getter with no setter. Reading it was fine, but `.value=${...}` -- the
   *  binding every other form control in this library accepts -- compiles to a plain property
   *  assignment that `readonly` cannot catch at the binding site, so it threw
   *  "Cannot set property value ... which has only a getter" from inside lit-html during a *later*
   *  render, pointing at framework internals rather than the offending line. */
  get value(): readonly string[] { return Object.freeze([...this._value]); }

  set value(next: readonly string[] | null | undefined) {
    // Unconditional, including an assignment of the value already held, and before the deferral
    // below: the guard tracks that a write happened, not that a value differs. See
    // {@link toggleGuard}.
    markVetoGuardWrite(this.toggleGuard);
    const requested = isRuntimeArray(next)
      ? next.filter((entry): entry is string => typeof entry === 'string')
      : [];
    // Children may not have upgraded yet -- a template binding runs before slotted content is
    // assigned. Defer exactly like a form restore does, and let the slotchange pass apply it.
    if (this.boxes.length === 0) {
      this.pendingValues = requested;
      return;
    }
    this.pendingValues = this.applyValues(requested) ? undefined : requested;
  }

  get required(): boolean { return this._required; }
  set required(next: boolean) {
    const old = this._required;
    this._required = Boolean(next);
    this.toggleAttribute('required', this._required);
    this.sync();
    this.requestUpdate('required', old);
  }

  get disabled(): boolean { return this._disabled; }
  set disabled(next: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.toggleAttribute('disabled', this._disabled);
    this._fieldsetDisabled =
      this.validityController?.fieldsetDisabled(this._fieldsetDisabled) ?? this._fieldsetDisabled;
    this.propagateDisabled();
    // Disabling bars constraint validation, so the violation itself is recomputed here -- not just
    // the child boxes told about it.
    this.sync();
    this.requestUpdate('disabled', old);
  }

  constructor() {
    super();
    new HostChildrenObserver(this, {
      subtree: true,
      attributeFilter: ['checked', 'value', 'disabled', 'size', 'slot'],
      onChange: records => this.onChildMutations(records),
    });
    this.validityController = new FormControlController(this, {
      invalid: (init) => this.emit('lr-invalid', null, init),
      interacted: this.markInteracted,
      customError: () => this.validityController.customValidityMessage,
    });
    this.internals = this.validityController.formInternals;
  }

  private markInteracted = (): void => {
    if (this.hasInteracted) return;
    this.hasInteracted = true;
    this.reflectValidityStates();
  };

  private checkboxGroupOwner(element: Element): Element | null {
    const group = element.closest(tag('checkbox-group'));
    if (!group) return null;
    let topLevelChild = element;
    while (topLevelChild.parentElement && topLevelChild.parentElement !== group) {
      topLevelChild = topLevelChild.parentElement;
    }
    if (topLevelChild.parentElement !== group) return null;
    const slot = topLevelChild.getAttribute('slot');
    return slot ? null : group;
  }

  private ownsCheckbox(element: Element): element is LyraCheckbox {
    return (
      element.localName === tag('checkbox') && this.checkboxGroupOwner(element) === this
    );
  }

  private get boxes(): LyraCheckbox[] {
    // Lit's server element shim intentionally omits light-DOM traversal. Attribute hydration still
    // invokes the synchronous `required`/`disabled` setters, so treat that pre-hydration shape as
    // an empty option collection; the browser-side connect/slot paths reconcile real children.
    const querySelectorAll = (this as unknown as {
      querySelectorAll?: (selectors: string) => NodeListOf<LyraCheckbox>;
    }).querySelectorAll;
    if (typeof querySelectorAll !== 'function') return [];
    return Array.from(querySelectorAll.call(this, tag('checkbox'))).filter((box) => this.ownsCheckbox(box));
  }

  private cachedBoxes?: LyraCheckbox[];

  /** The owned checkboxes, shared by the child-driven syncs of one task; DOM changes drop it. */
  private syncBoxes(): LyraCheckbox[] {
    if (!this.cachedBoxes) {
      this.cachedBoxes = this.boxes;
      queueMicrotask(() => { this.cachedBoxes = undefined; });
    }
    return this.cachedBoxes;
  }

  /** Whether the group is disabled explicitly or by an ancestor fieldset. */
  get effectiveDisabled(): boolean {
    return this.disabled || this._fieldsetDisabled;
  }

  // Propagates this group's effective (explicit-or-inherited) disabled state
  // to every child `<lr-checkbox>` through its internal `setGroupDisabled()`
  // channel -- never the child's own public `disabled` property/attribute,
  // which would permanently corrupt an explicitly-disabled child once the
  // group (or an ancestor fieldset) re-enables. Mirrors `<lr-radio-group>`'s
  // identical `setGroupDisabled()` propagation to `<lr-radio>`.
  private propagateDisabled(): void {
    const effective = this.effectiveDisabled;
    this.boxes.forEach((box) => box.setGroupDisabled?.(effective));
  }

  private propagateSize(): void {
    for (const box of this.boxes) {
      // An option that has not upgraded has no authored size to capture yet, and a size written now
      // would shadow it; the reconciliation that follows its upgrade sizes it.
      if (!isUpgradedOption(box)) continue;
      if (!this.authoredChildSizes.has(box)) this.authoredChildSizes.set(box, box.size);
      if (this.size === undefined || this.size === null) {
        const authored = this.authoredChildSizes.get(box);
        if (authored !== undefined && box.size !== authored) box.size = authored;
        this.authoredChildSizes.delete(box);
      } else if (box.size !== this.size) {
        box.size = this.size;
      }
    }
  }

  private sync(): void {
    const next: string[] = [];
    const data = new FormData();
    // Children sharing a `value` (the default `'on'` makes that the easy mistake) produce
    // indistinguishable FormData entries. The content attribute is read too, so an un-upgraded child
    // still counts.
    const seen = new Set<string>();
    for (const box of this.syncBoxes()) {
      const value = optionValue(box);
      if (seen.has(value)) devWarnOnce(DUPLICATE_VALUE_WARNING_KEY, DUPLICATE_VALUE_WARNING);
      seen.add(value);
      if (box.checked) {
        next.push(value);
        if (this.name && !box.matches(':disabled')) data.append(this.name, value);
      }
    }
    const old = this._value;
    // A reconciliation that leaves the selection as it was (a child render, a blur) keeps the same
    // array and skips the render; validity changes that matter re-render through their own setters.
    if (next.length !== old.length || next.some((value, index) => value !== old[index])) {
      this._value = next;
      this.requestUpdate('value', old);
    }
    this.internals.setFormValue(
      this.name ? data : null,
      createStringArrayFormDataState(this.name, next),
    );
    // A barred group reports no violation at all, exactly like a native disabled control --
    // leaving `valueMissing` raised is what leaked `:state(invalid)` onto disabled required groups,
    // and with it the documented `:state(user-invalid)` error styling.
    if (!this.barredFromValidation && this.required && next.length === 0) this.validityController.setValidity({ valueMissing: true }, () => this.localize('checkboxGroupRequired'));
    else this.validityController.setValidity({});
    this.reflectValidityStates();
  }

  private syncQueued = false;

  /** Coalesces the render-driven child syncs of one task into a single reconciliation. */
  private scheduleSync(): void {
    if (this.syncQueued) return;
    this.syncQueued = true;
    queueMicrotask(() => {
      this.syncQueued = false;
      if (this.isConnected) this.sync();
    });
  }

  // Set around a loop that writes `checked`/`indeterminate` on multiple owned checkboxes in the
  // same task (applyValues(), formResetCallback()) so each child's own resulting
  // notifyCheckboxStateChange() call is a no-op instead of an independent, uncached O(N)
  // sync() -- the loop's own trailing sync() call already reconciles the aggregate once. An
  // isolated single-checkbox write outside such a loop still syncs immediately.
  private suppressCheckboxSync = false;

  /** @internal Same-task child-to-owner state transaction; emits no user event. */
  notifyCheckboxStateChange(checkbox: LyraCheckbox): void {
    if (this.suppressCheckboxSync) return;
    if (!this.isConnected || !this.ownsCheckbox(checkbox)) return;
    if (this.pendingValues !== undefined) {
      const applied = this.appliedOptionStates.get(checkbox);
      // A box gaining (or changing) its value may now carry a pending entry.
      if (!applied || applied.value !== optionValue(checkbox)) {
        this.applyPendingValues();
        return;
      }
      // A direct `checked` write supersedes the pending assignment, like a user toggle does.
      if (applied.checked !== checkbox.checked) this.pendingValues = undefined;
    }
    this.sync();
  }

  /** Shared with every other form control: disabled (own or fieldset-cascaded) bars validation. */
  private get barredFromValidation(): boolean {
    return isBarredFromValidation(this, this.internals);
  }

  /** Republishes the six validity custom states (`required`/`optional`, `valid`/`invalid`,
   *  `user-valid`/`user-invalid`) from whatever `ElementInternals` currently holds, and the
   *  `data-invalid` styling hook alongside them. Called from every path that can move either
   *  validity or the interaction flag. */
  private reflectValidityStates(): void {
    const barred = this.barredFromValidation;
    this.toggleAttribute('data-invalid', !barred && this.hasInteracted && !this.internals.validity.valid);
    syncValidityStates(this.internals, {
      required: this.required,
      hasInteracted: this.hasInteracted,
      barred,
    });
  }

  private isOwnedCheckbox(target: EventTarget | null): target is LyraCheckbox {
    return (
      (target as Partial<Node> | null)?.nodeType === 1 &&
      this.ownsCheckbox(target as Element)
    );
  }

  private onChildEvent = (event: Event): void => {
    // Only the public events emitted by a directly-owned checkbox are translated. In particular,
    // leave nested groups and interactive content slotted inside a checkbox untouched.
    if (!this.isOwnedCheckbox(event.target)) return;
    event.stopImmediatePropagation();
    if (event.type !== 'change' || isLiveDisabled(this)) return;
    this.hasInteracted = true;
    this.pendingValues = undefined;
    this.sync();
    const value = this.value;
    const option = event.target;
    const previousValue = this.previousValues.get(option) ?? value;
    this.previousValues.delete(option);
    const detail = Object.freeze({ value: Object.freeze([...value]), previousValue, option });
    emitValueEvents(this, 'input', { value: detail.value }, detail => this.emit('lr-input', detail));
    emitValueEvents(this, 'change', detail, detail => this.emit('lr-change', detail));
  };

  /** The group value that would result if `option` took `proposed`, in DOM order. */
  private projectedValue(option: LyraCheckbox, proposed: boolean): readonly string[] {
    return Object.freeze(
      this.boxes
        .filter((box) => (box === option ? proposed : box.checked))
        .map(optionValue),
    );
  }

  private readonly previousValues = new WeakMap<LyraCheckbox, readonly string[]>();

  private onChildToggleRequest = (event: Event): void => {
    // Same ownership boundary as `onChildEvent`: nested groups, and interactive content slotted
    // inside a checkbox, stay untouched.
    if (!this.isOwnedCheckbox(event.target)) return;
    // The group is this aggregate's public event surface, so the child's own request is consumed
    // here and republished below under the group's name -- exactly what already happens to the
    // child's `input`/`change`/`lr-change` (see `connectedCallback()` for why capture phase is
    // what makes that interception reliable). Stopping propagation does not clear the canceled
    // flag, so the veto this handler may apply still reaches the child that dispatched it.
    event.stopImmediatePropagation();
    if (isLiveDisabled(this)) {
      event.preventDefault();
      return;
    }
    const option = event.target;
    const proposed = (event as CustomEvent<{ checked: boolean }>).detail.checked;
    let allowed = false;
    const previousValue = this.value;
    const initialDocument = this.ownerDocument;
    const wasConnected = this.isConnected;
    requestThenCommit({
      requestDetail: {
        value: this.projectedValue(option, proposed),
        previousValue,
        option,
      },
      emitRequest: (detail, init: { cancelable: true }) =>
        this.emit('lr-checkbox-group-toggle-request', detail, init),
      guard: this.toggleGuard,
      // The group writes nothing of its own here: committing means letting the child's pending
      // write run. A flag set inside `commit` is the only reading that stays correct alongside a
      // guard -- a listener that resolved the request by assigning `value` leaves
      // `defaultPrevented` false while still suppressing the commit.
      // A listener that disabled, detached or adopted the group, or moved, disabled or removed
      // the option, withdrew the toggle it was asked about.
      commit: () => {
        allowed = !isLiveDisabled(this) &&
          this.isConnected === wasConnected &&
          this.ownerDocument === initialDocument &&
          this.ownsCheckbox(option) &&
          !isLiveDisabled(option);
      },
    });
    if (allowed) this.previousValues.set(option, previousValue);
    else event.preventDefault();
  };

  private reconcileChildControllers(): void {
    const current = new Set(this.boxes);
    for (const [box, controller] of this.childControllers) {
      if (current.has(box)) continue;
      box.removeController(controller);
      this.childControllers.delete(box);
      const authoredSize = this.authoredChildSizes.get(box);
      if (authoredSize !== undefined && box.size !== authoredSize) box.size = authoredSize;
      this.authoredChildSizes.delete(box);
      // A checkbox removed from every group must not retain this group's disabled state. If it
      // moved directly into another group, that new owner is responsible for its own state. A
      // checkbox moved into this group's label/hint/error subtree still has this as its closest
      // group, but is no longer an option, so release the inherited disabled state here.
      const nextOwner = this.checkboxGroupOwner(box);
      if (!nextOwner || nextOwner === this) box.setGroupDisabled?.(false);
    }
    for (const box of current) {
      if (this.childControllers.has(box)) continue;
      if (!isUpgradedOption(box)) {
        this.optionUpgrades.observeElement(box);
        continue;
      }
      // The group's render-driven naming (an associated external label) resolves against an
      // option's rendered semantic owner, and a reconciliation that leaves the selection unchanged
      // does not render the group, so the group renders once when a newly owned option is ready.
      let rendered = box.hasUpdated;
      const controller: ReactiveController = {
        hostUpdated: () => {
          if (!this.isConnected || !this.ownsCheckbox(box)) return;
          this.scheduleSync();
          if (!rendered) {
            rendered = true;
            this.requestUpdate();
          }
        },
      };
      box.addController(controller);
      this.childControllers.set(box, controller);
      if (rendered) this.requestUpdate();
    }
  }

  private onChildMutations = (records: MutationRecord[]): void => {
    if (records.some((record) => record.type === 'childList' || record.attributeName === 'slot')) {
      this.onSlotChange();
      return;
    }
    for (const record of records) {
      if (record.attributeName !== 'size' || !this.isOwnedCheckbox(record.target)) continue;
      const box = record.target;
      if (this.size !== undefined && box.size !== this.size) {
        this.authoredChildSizes.set(box, box.size);
      }
    }
    if (records.some((record) => record.attributeName === 'size' && this.isOwnedCheckbox(record.target))) {
      this.propagateSize();
    }
    if (records.some((record) => this.isOwnedCheckbox(record.target))) {
      // A `value` attribute that arrives before its box upgrades never reaches the owner hook.
      const valueChanged = records.some((record) => record.attributeName === 'value');
      if (!valueChanged || !this.applyPendingValues()) this.sync();
    }
  };

  private onSlotChange = (): void => {
    this.cachedBoxes = undefined;

    this.reconcileChildControllers();
    if (!this.applyPendingRestore() && !this.applyPendingValues()) this.sync();
    this.propagateDisabled();
    this.propagateSize();
  };

  /** Checks exactly the children named by `values`, matching duplicates one-for-one, then re-syncs
   *  the owned value/validity. Shared by the `value` setter and by form restore. */
  /** Returns whether every entry of `values` found a child. */
  private applyValues(values: readonly string[]): boolean {
    const remaining = new Map<string, number>();
    for (const value of values) remaining.set(value, (remaining.get(value) ?? 0) + 1);
    let unmatched = values.length;
    this.suppressCheckboxSync = true;
    try {
      for (const box of this.boxes) {
        const value = optionValue(box);
        const count = remaining.get(value) ?? 0;
        box.checked = count > 0;
        this.appliedOptionStates.set(box, { value, checked: count > 0 });
        if (count > 0) {
          remaining.set(value, count - 1);
          unmatched -= 1;
        }
      }
    } finally {
      this.suppressCheckboxSync = false;
    }
    this.sync();
    return unmatched === 0;
  }

  /** Applies a restore only once real option children exist; FACE callbacks may run before them. */
  private applyPendingRestore(): boolean {
    if (this.pendingRestoreValues === undefined || this.boxes.length === 0) return false;
    const values = this.pendingRestoreValues;
    this.pendingRestoreValues = undefined;
    this.pendingValues = undefined;
    // A restore is not user interaction, so it clears the interacted flag; a plain `value`
    // assignment deliberately does not.
    this.hasInteracted = false;
    this.applyValues(values);
    return true;
  }

  /** Re-applies a `value` assignment not every entry of which has found a child yet. */
  private applyPendingValues(): boolean {
    if (this.pendingValues === undefined || this.boxes.length === 0) return false;
    const values = this.pendingValues;
    this.pendingValues = this.applyValues(values) ? undefined : values;
    return true;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Capture phase, not the default bubble phase: a bubble-phase listener here would only
    // out-race a *bubble-phase* listener a consumer registers on this same node, and same-
    // node/same-phase listeners fire in registration order -- a Lit `@lr-change=${...}`
    // template binding attaches its listener while the element is still a disconnected
    // fragment, i.e. before this connectedCallback ever runs, so it would see the checkbox's
    // own raw (unstopped) event first. Capture always runs before any bubble-phase listener
    // on the same node regardless of registration order, so onChildEvent's
    // stopImmediatePropagation() reliably intercepts the child's event before it can ever
    // reach an ancestor listener -- this group's own, or one further up the tree.
    this.cachedBoxes = undefined;
    this.addEventListener('input', this.onChildEvent, { capture: true });
    this.addEventListener('lr-input', this.onChildEvent, { capture: true });
    this.addEventListener('change', this.onChildEvent, { capture: true });
    this.addEventListener('lr-change', this.onChildEvent, { capture: true });
    this.addEventListener('lr-checkbox-toggle-request', this.onChildToggleRequest, {
      capture: true,
    });
    // Initialize light-DOM-derived state before the first render. Doing this in firstUpdated()
    // schedules a redundant follow-up update and triggers Lit's change-in-update warning.
    if (this.hasUpdated) {
      // A reconnect is no longer a hydration boundary, so refresh immediately from the new tree.
      this.onSlotChange();
    } else {
      this.reconcileChildControllers();
      if (!this.applyPendingRestore() && !this.applyPendingValues()) this.sync();
      this.propagateDisabled();
      this.propagateSize();
    }
  }

  override disconnectedCallback(): void {
    this.optionUpgrades.disconnect();
    this.cachedBoxes = undefined;
    this.removeEventListener('input', this.onChildEvent, { capture: true });
    this.removeEventListener('lr-input', this.onChildEvent, { capture: true });
    this.removeEventListener('change', this.onChildEvent, { capture: true });
    this.removeEventListener('lr-change', this.onChildEvent, { capture: true });
    this.removeEventListener('lr-checkbox-toggle-request', this.onChildToggleRequest, {
      capture: true,
    });
    for (const [box, controller] of this.childControllers) {
      box.removeController(controller);
      box.setGroupDisabled?.(false);
      const authoredSize = this.authoredChildSizes.get(box);
      if (authoredSize !== undefined && box.size !== authoredSize) box.size = authoredSize;
    }
    this.childControllers.clear();
    this.authoredChildSizes.clear();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.descriptions.adopted();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Capture phase: a native `blur` does not bubble, but it is composed, so a capture listener
    // on the group still observes one fired deep inside an owned `<lr-checkbox>`'s shadow tree, as
    // well as the `blur` that checkbox's own `onBlur` relays from its host (bubbles + composed).
    this.addEventListener('blur', (event) => {
      // Disabling a focused checkbox -- its own `disabled`, or an ancestor `<fieldset disabled>`
      // cascading down -- makes the platform force-blur it, exactly like a focused native
      // input/select/textarea/button becoming disabled. That is not a real user interaction, and
      // marking the group touched for it could reenter an in-flight Lit update.
      //
      // `event.target` is the blurred `<lr-checkbox>` (shadow-retargeted from outside its tree, or
      // the direct target of its own relayed dispatch). Its live `:disabled` match is checked
      // rather than this library's own `effectiveDisabled` bookkeeping -- on either the box or the
      // group -- because the browser applies an ancestor fieldset's disabling, and the forced blur
      // that comes with it, natively and synchronously, *before* `formDisabledCallback()` (what
      // updates `effectiveDisabled`) runs; at exactly this moment `effectiveDisabled` would still
      // read `false`. `:disabled` has no such lag, and also covers a single child disabled directly
      // (independently of the group). Supplementary controls have independent interaction and validation lifecycles.
      // The native blur and the relayed host blur of one focus change both arrive here, so the
      // aggregate re-check is coalesced; the interaction states themselves publish immediately.
      if (!this.isOwnedCheckbox(event.target)) return;
      if (!event.target.matches(':disabled') && !this.matches(':disabled') && !this.effectiveDisabled) {
        this.markInteracted();
      }
      this.scheduleSync();
    }, true);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('size')) this.propagateSize();
  }

  /** @internal Aggregate validation targets the first enabled checkbox's focusable semantic owner. */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    const first = this.firstEnabledBox();
    return resolveValidityAnchor(first) ?? first ?? null;
  }
  get form(): HTMLFormElement | null { return getFormOwner(this.internals); }
  set form(owner: FormOwnerValue) { setFormOwner(this, owner); }
  checkValidity(): boolean { return this.validityController.checkValidity(); }
  reportValidity(): boolean {
    this.validityController.syncConstraints();
    // Marked explicitly rather than left to the `installInteractionOnInvalid()` listener: that
    // listener only fires when the check actually fails, but a `reportValidity()` call on an
    // already-valid control still counts as interaction (native `:user-valid` matches on it too).
    // A submission attempt reaches the same listener without ever calling this method at all --
    // it drives `ElementInternals` directly. `checkValidity()` deliberately marks neither path:
    // it is the silent query, and wraps its own call in `withStaticValidityCheck()` accordingly.
    this.hasInteracted = true;
    this.reflectValidityStates();
    return this.internals.reportValidity();
  }

  /**
   * Sets or clears a consumer-supplied validation error — the standard channel for a server-side
   * rejection ("that combination of topics is not available") that no client-side constraint can
   * express. A non-empty `message` raises `customError` and becomes `validationMessage`, so the
   * group fails `checkValidity()`, blocks form submission, and matches `:state(invalid)`; `''`
   * clears it.
   *
   * Clearing restores the group's own computed validity rather than forcing it valid: a required
   * group with nothing checked stays `valueMissing`. The custom error also survives every
   * intrinsic recomputation in between (`sync()` re-runs on each child toggle, slot change and
   * `name`/`required` change) and a form reset, exactly like a native control — only another
   * `setCustomValidity('')` clears it.
   *
   * The message is caller-supplied content, so it is used verbatim and never localized here.
   */
  setCustomValidity(message: string): void {
    this.validityController.setCustomValidity(message ?? '');
    this.reflectValidityStates();
    // `aria-invalid` is rendered from `internals.validity`, which the call above just moved.
    this.requestUpdate();
  }


  private firstEnabledBox(): LyraCheckbox | undefined {
    return this.boxes.find((box) => !box.effectiveDisabled && !box.matches(':disabled'));
  }

  /** Moves focus to the first enabled checkbox. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    this.firstEnabledBox()?.focus(options);
  }

  /** Removes focus from whichever owned checkbox currently contains the deep active element. */
  override blur(): void {
    this.boxes.find((box) => box.matches(':focus-within'))?.blur();
  }

  /** Activates the first enabled checkbox, matching native `click()` rather than acting as focus. */
  override click(): void {
    if (isLiveDisabled(this)) return;
    this.firstEnabledBox()?.click();
  }

  formResetCallback(): void {
    this.pendingValues = undefined;
    this.suppressCheckboxSync = true;
    try {
      // An option that has not upgraded yet has no reset hook; its own upgrade reads its defaults.
      this.boxes.forEach((box) => box.resetFromGroup?.());
    } finally {
      this.suppressCheckboxSync = false;
    }
    this.hasInteracted = false;
    this.sync();
  }
  formStateRestoreCallback(
    state: string | File | FormData | null,
    _mode?: 'restore' | 'autocomplete',
  ): void {
    this.pendingRestoreValues = readStringArrayFormDataState(state);
    this.applyPendingRestore();
  }
  formDisabledCallback(disabled: boolean): void {
    if (this.validityController?.reflectingDisabled) return;
    const wasDisabled = this.effectiveDisabled;
    this._fieldsetDisabled = disabled;
    if (wasDisabled === this.effectiveDisabled) return;
    this.propagateDisabled();
    // Cascaded disablement bars constraint validation exactly like the group's own `disabled`.
    this.sync();
    this.requestUpdate();
  }

  override render(): TemplateResult {
    const hasLabel = this.hasLabelSlot || Boolean(this.label) || this.withLabel;
    // A fieldset's rendered legend is not a flex item, and engines disagree on whether floating it
    // frees it. In the label-beside layout a plain element named through aria-labelledby takes its
    // place, which keeps the same accessible name.
    const start = this.labelPlacement === 'start';
    const supporting = formControlSupportingState({
      presence: this.slotPresence, idPrefix: this.supportingId, hint: this.hint,
      errorText: this.errorText, withHint: this.withHint, helpText: this.helpText,
    });
    const describedBy = supporting.describedBy;
    // Barred exactly like reflectValidityStates(): a disabled group keeps a retained custom error in
    // its validity, but neither data-invalid nor aria-invalid reports it.
    const invalid = supporting.hasError ||
      (!this.barredFromValidation && this.hasInteracted && !this.internals.validity.valid);
    return html`<fieldset
      part="form-control"
      ?disabled=${this.effectiveDisabled}
      aria-label=${hostAriaLabel(this) ?? nothing}
      aria-labelledby=${start && hasLabel && hostAriaLabel(this) == null ? this.labelId : nothing}
      aria-describedby=${describedBy ?? nothing}
      aria-invalid=${invalid ? 'true' : 'false'}
    >
      ${start
        ? html`<div part="form-control-label" id=${this.labelId} ?hidden=${!hasLabel}>${this.label}<slot name="label"></slot></div>`
        : html`<legend part="form-control-label" id=${this.labelId} ?hidden=${!hasLabel}>${this.label}<slot name="label"></slot></legend>`}
      <div part="toolbar" data-form-control-row ?hidden=${!this.slotPresence.has('toolbar')}><slot name="toolbar"></slot></div>
      <div part="options form-control-input">
        <slot @slotchange=${this.onSlotChange}></slot>
      </div>
      ${renderFormControlHintError({
          ...supporting, idPrefix: this.supportingId, hint: this.hint || this.helpText,
          errorText: this.errorText, helpTextSlot: true,
        })}
      <span
        id=${this.requiredDescriptionId}
        class="sr-only"
        data-required-description
        ?hidden=${!this.required}
      >${this.localize('checkboxGroupRequired')}</span>
    </fieldset>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-checkbox-group': LyraCheckboxGroup; } }
