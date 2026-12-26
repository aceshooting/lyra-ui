import { html, nothing, type PropertyDeclarations, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { hostAriaLabel, nextId } from '../../internal/a11y.js';
import { AnnouncementSinkController } from '../../internal/announcer.js';
import { VALIDITY_ANCHOR } from '../../internal/anchored-validity.js';
import {
  CatalogPickerController,
  type DisplayCatalogEntry,
  type LyraCatalog,
  type LyraCatalogEntry,
} from '../../internal/catalog-picker.js';
import { renderCatalogInput, renderCatalogLabel } from '../../internal/catalog-picker-template.js';
import { collectionSupport, publicCollectionTruncation } from '../../internal/collection-snapshot.js';
import { installFormControlLabelSupport } from '../../internal/form-control-labels.js';
import {
  formControlSupportingState,
  renderFormControlHintError,
  type FormControlSupportingState,
} from '../../internal/form-control-template.js';
import { chevronIcon } from '../../internal/icons.js';
import { InputLimitAnnouncement } from '../../internal/input-limit-announcement.js';
import { emitPopupEvent } from '../../internal/popup-controller.js';
import { SlotPresenceController } from '../../internal/slot-presence-controller.js';
import { AutocorrectState } from '../../internal/native-text-control.js';
import {
  autocorrectConverter,
  omittedEmptyStringConverter,
  spellcheckFromAttributeConverter,
} from '../../internal/converters.js';
import {
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
  type LyraSize,
} from '../../internal/variants.js';
import { LyraFormControlElement } from '../../internal/form-control-element.js';
import {
  getFormOwner,
  isBarredFromValidation,
  isLiveDisabled,
  setFormOwner,
  type FormOwnerValue,
} from '../../internal/form-associated.js';
import { FormControlController, reflectFormName } from '../../internal/form-control-controller.js';
import { GlassScrollLayer } from '../../internal/glass-scroll-layer.js';
import { syncValidityStates } from '../../internal/custom-states.js';
import type { LyraSelectionDirection } from '../../internal/shared-unions.js';
import { shadowFocusTarget } from '../../internal/active-element.js';
import {
  acquireNativeControlDescription,
  type NativeControlDescriptionLease,
} from '../../internal/native-control-description.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  isComposedFocusAvailable,
  type ComposedFocusRepairSnapshot,
} from '../../internal/focus-navigation.js';

installFormControlLabelSupport();

const EMPTY_GUARD_DEPS: readonly unknown[] = Object.freeze([]);

/** Per-subclass hooks for {@link LyraCatalogPickerElement.createCatalogPicker}. */
export interface CatalogPickerHooks<Entry extends LyraCatalogEntry> {
  searchableFields(entry: Entry): readonly string[];
  searchableCatalog?: () => boolean;
  onEmitInput?: (detail: { value: string; inCatalog: boolean; query?: string }) => void;
  beforeValueChange?: (value: string, oldValue: string) => void;
  beforeActiveIndexChange?: (next: number) => void;
  afterQueryChange?: () => void;
  onOpenChange?: (open: boolean) => void;
}

/** Shared native-control, form, and template projection for catalog-backed model and voice fields. */
export abstract class LyraCatalogPickerElement<
  Events,
  Entry extends LyraCatalogEntry = LyraCatalogEntry,
> extends LyraFormControlElement<Events> {
  static formAssociated = true;

  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['catalog']);
  protected static readonly ownedCollectionLimits = { catalog: { entries: 1024 } };

  static override properties: PropertyDeclarations = {
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    required: { type: Boolean, reflect: true, noAccessor: true },
    readonly: { type: Boolean, reflect: true, noAccessor: true },
    name: { reflect: true, noAccessor: true, converter: omittedEmptyStringConverter },
    value: { attribute: false, noAccessor: true },
    defaultValue: {
      attribute: 'value',
      // The controller accessor owns reflection synchronously so clearing an explicit empty
      // default removes the attribute before any update rather than post-commit in updated().
      reflect: false,
      useDefault: true,
      noAccessor: true,
    },
  };

  /** Informational only (e.g. `'ollama'`, `'elevenlabs'`); rendered as a small leading badge. */
  @property() provider = '';
  /** Let the user type/commit a value that isn't in `catalog`, even when `catalog` is non-empty. */
  @property({ type: Boolean, reflect: true, attribute: 'allow-custom' }) allowCustom = false;
  /**
   * Optional visible title above the control, rendered alongside the `label` slot in a
   * `part="form-control-label"` `<label>` paired with the active control's id. A host `aria-label`
   * remains authoritative by presence; otherwise either visible-label source supplies the native
   * associated name.
   */
  @property() label: string | null = '';
  private _labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  get labelDisplay(): LyraLabelDisplay {
    return this._labelDisplay;
  }
  set labelDisplay(next: LyraLabelDisplay) {
    const normalized = labelDisplayConverter.normalizeReflected(this, 'label-display', next);
    const old = this._labelDisplay;
    if (old === normalized) return;
    this._labelDisplay = normalized;
    this.requestUpdate('labelDisplay', old);
  }
  private _labelPlacement: LyraLabelPlacement = 'top';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  get labelPlacement(): LyraLabelPlacement {
    return this._labelPlacement;
  }
  set labelPlacement(next: LyraLabelPlacement) {
    const normalized = labelPlacementConverter.normalizeReflected(this, 'label-placement', next);
    const old = this._labelPlacement;
    if (old === normalized) return;
    this._labelPlacement = normalized;
    this.requestUpdate('labelPlacement', old);
  }
  /** Rounds the trigger or combobox to a pill shape without rounding the popup listbox or options. */
  @property({ type: Boolean, reflect: true }) pill = false;
  /** Hint text below the field. Unset (the default): no hint chrome renders. */
  @property() hint: string | null = '';
  /** Error text below the field (overridden by slotted `error` content). Unset (the default): no
   *  error chrome renders. */
  @property({ attribute: 'error-text' }) errorText: string | null = '';
  /** Text shown in the trigger while no value is selected; also the accessible-name fallback when no label is set. */
  @property() placeholder = '';
  /** Forwarded to the free-text mode's native `<input>`'s own `spellcheck`. Defaults to `true`,
   *  matching the native element's own default. No effect in closed-dropdown mode (no native text
   *  input there). `spellcheck="false"` is parsed as `false`. */
  @property({ converter: spellcheckFromAttributeConverter }) override spellcheck = true;
  /** Forwarded to the free-text mode's native `<input>`'s own `autocapitalize`. Empty string omits
   *  the attribute (browser default). */
  @property() override autocapitalize = '';
  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Native editing-assistance state forwarded as canonical `autocorrect="on"|"off"`. Reads are
   *  boolean; writes accept the boolean IDL and the `'on'`/`'off'` vocabulary.
   * @default true
   */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }
  /** Native editing and virtual-keyboard hints forwarded to free-text mode's input. */
  @property() autocomplete = 'off';
  @property({ attribute: 'inputmode' }) override inputMode = '';
  @property({ attribute: 'enterkeyhint' }) override enterKeyHint = '';
  /**
   * Shows the open listbox in the browser top layer wherever the native Popover API exists, so it
   * paints above every page layer whatever the stacking contexts around it. Use it inside a fixed
   * or sticky header, toolbar or rail with its own `z-index` that a sibling surface stacked higher
   * would otherwise cover. While set, the listbox is placed with the `fixed` strategy; no DOM node
   * moves, so anchoring, RTL placement, focus and Escape are unchanged. Without native Popover API
   * support the listbox keeps its ordinary `z-index` stacking. Same contract as `<lr-select>`'s
   * `top-layer`. Changes apply live while open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;

  /** Whether the catalog popup is open. Effectively disabled controls reject direct reopen
   *  attempts, including a synchronous fieldset cascade.
   *  @default false */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this.catalogPicker.open;
  }
  set open(next: boolean) {
    this.catalogPicker.setOpen(next);
  }

  private _size: LyraSize = 'm';
  /** Visual size on the shared six-step ladder (`2xs`–`xl`). `small`/`medium`/`large` are
   *  accepted spellings of `s`/`m`/`l` and render identically.
   *  @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize {
    return this._size;
  }
  set size(next: LyraSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    const old = this._size;
    if (old === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', old);
  }

  /** The current selected catalog id (empty string when nothing is selected). */
  get value(): string {
    return this.catalogPicker.value;
  }
  set value(next: string) {
    this.catalogPicker.value = next;
  }

  /** Reflected current reset default; changing it never overwrites a dirty live `value`. */
  get defaultValue(): string {
    return this.catalogPicker.defaultValue;
  }
  set defaultValue(next: string) {
    this.catalogPicker.defaultValue = next;
  }

  protected abstract catalog?: LyraCatalog<Entry>;
  protected abstract readonly idPrefix: string;
  protected abstract readonly catalogPicker: CatalogPickerController<Entry>;
  protected get catalogEditing(): CatalogPickerController<Entry> {
    return this.catalogPicker;
  }
  /** The localized `valueMissing` message. */
  protected abstract requiredMessage(): string;
  /** The localized fallback accessible name when neither `aria-label`, `label`, nor `placeholder` is set. */
  protected abstract fallbackControlLabel(): string;
  /** The localized empty-listbox label in closed catalog mode. */
  protected abstract emptyCatalogLabel(): string;
  /** @internal Renders the option rows inside `[part="listbox"]`. */
  protected abstract renderOptionRows(rows: DisplayCatalogEntry<Entry>[], activeId: string): TemplateResult[];
  protected readonly announcements = new AnnouncementSinkController(this);
  /** Set on first blur; gates the `data-invalid` reflection so validity styling never flashes. */
  @state() protected touched = false;
  // `[part]:empty` never matches because each wrapper contains a literal slot. The shared
  // controller keeps label/hint/error presence hydration-safe and progressively visible in SSR.
  private readonly slotPresence = new SlotPresenceController(this);
  private _listId?: string;
  private _controlId?: string;
  protected get listId(): string { return (this._listId ??= nextId(`${this.idPrefix}-list`)); }
  protected get controlId(): string { return (this._controlId ??= nextId(`${this.idPrefix}-control`)); }
  protected internals: ElementInternals;
  private validityController: FormControlController;
  /** Consumer-supplied validation message reflected through `custom-error`. */
  declare customError: string | null;
  protected _fieldsetDisabled = false;
  private _name = '';
  private _disabled = false;
  private _required = false;
  private _readonly = false;
  private reflectingName = false;
  private reflectingDisabled = false;
  private reflectingRequired = false;
  private reflectingReadonly = false;
  protected suppressControlBlur = false;
  protected modeFocusRepair?: ComposedFocusRepairSnapshot;
  protected focusedModeRepair?: ComposedFocusRepairSnapshot;
  protected focusReturnTarget?: HTMLElement;
  private modeFocusGeneration = 0;
  private catalogControlId?: string;
  private externalDescriptionLease?: NativeControlDescriptionLease;

  constructor() {
    super();
    this.validityController = new FormControlController(this, {
      invalid: (init) => this.emitUntyped('lr-invalid', init),
      interacted: this.markInteracted,
      customError: () => this.validityController.customValidityMessage,
    });
    this.internals = this.validityController.formInternals;
    new GlassScrollLayer(this, '[part="listbox"]', () => (this as unknown as { open: boolean }).open);
    // A native input always submits "" from construction, so an untouched control is still in FormData.
    this.internals.setFormValue('');
    this.requestUpdate('labelDisplay', undefined);
    this.requestUpdate('labelPlacement', undefined);
    this.requestUpdate('size', undefined);
    new InputLimitAnnouncement(this, {
      limited: () => this.inputLimited,
      announce: () => this.announcements.announcePolite(this.localize('catalogPickerInputLimit')),
    });
  }

  private emitUntyped(name: string, init: { cancelable: true }): CustomEvent<unknown> {
    return (this.emit as unknown as (n: string, d: null, i: { cancelable: true }) => CustomEvent<unknown>).call(this, name, null, init);
  }

  private emitCatalogEvent(name: string, detail: unknown, init?: { cancelable: true }): CustomEvent<unknown> {
    return (this.emit as unknown as (n: string, d: unknown, i?: { cancelable: true }) => CustomEvent<unknown>).call(this, name, detail, init);
  }

  /** Builds the shared {@link CatalogPickerController} with subclass-specific hooks. */
  protected createCatalogPicker(hooks: CatalogPickerHooks<Entry>): CatalogPickerController<Entry> {
    return new CatalogPickerController<Entry>(this, {
      catalog: () => this.catalog,
      allowCustom: () => this.allowCustom,
      ...(hooks.searchableCatalog ? { searchableCatalog: hooks.searchableCatalog } : {}),
      isReadonly: () => this.readonly,
      locale: () => this.effectiveLocale,
      searchableFields: hooks.searchableFields,
      emitInput: (detail) => {
        hooks.onEmitInput?.(detail);
        this.emitCatalogEvent('lr-input', detail);
      },
      emitChange: (detail) => this.emitCatalogEvent('lr-change', detail),
      emitChangeRequest: (detail, init: { cancelable: true }) => this.emitCatalogEvent('lr-change-request', detail, init),
      emitPopup: (name, cancelable) => emitPopupEvent(this, name, cancelable),
      ...(hooks.beforeValueChange ? { beforeValueChange: hooks.beforeValueChange } : {}),
      ...(hooks.beforeActiveIndexChange ? { beforeActiveIndexChange: hooks.beforeActiveIndexChange } : {}),
      ...(hooks.afterQueryChange ? { afterQueryChange: hooks.afterQueryChange } : {}),
      onValueChange: (value, oldValue) => {
        this.internals.setFormValue(value);
        this.updateValidity();
        this.requestUpdate('value', oldValue);
      },
      onDefaultValueChange: (_value, oldValue) => this.requestUpdate('defaultValue', oldValue, { reflect: false }),
      onStateChange: (nextState, oldValue) => {
        if (nextState === 'open') {
          hooks.onOpenChange?.(this.catalogPicker.open);
          this.requestUpdate('open', oldValue);
        } else {
          this.requestUpdate();
        }
      },
      onControlFocus: (event) => this.captureModeFocus(event),
      onControlBlur: (event) => {
        if (!isLiveDisabled(this)) this.touched = true;
        this.retireModeFocusAfterBlur(event);
      },
      forwardFreeInputClick: true,
    });
  }

  protected get activeIndex(): number { return this.catalogPicker.activeIndex; }
  protected get query(): string { return this.catalogPicker.query; }
  protected get closedMode(): boolean { return this.catalogPicker.closedMode; }
  /** @internal */
  protected get effectiveEntries(): DisplayCatalogEntry<Entry>[] { return this.catalogPicker.effectiveEntries; }
  /** @internal */
  protected get filteredEntries(): DisplayCatalogEntry<Entry>[] { return this.catalogPicker.filteredEntries; }
  protected labelFor(id: string): string { return this.catalogPicker.labelFor(id); }
  protected get inputLimited(): boolean { return publicCollectionTruncation(this, 'catalog') !== undefined; }

  protected activeOptionValue(): string | undefined {
    return typeof this.renderRoot?.querySelector === 'function'
      ? this.renderRoot.querySelector<HTMLElement>('[part="option"][data-active]')?.dataset['value']
      : undefined;
  }

  protected get formInternals(): ElementInternals { return this.internals; }

  /** The form submission key, reflected synchronously for native form APIs. */
  get name(): string { return this._name; }
  set name(next: string) {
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

  get disabled(): boolean { return this._disabled; }
  set disabled(next: boolean) {
    if (this.reflectingDisabled) return;
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.reflectingDisabled = true;
    try {
      this.toggleAttribute('disabled', this._disabled);
    } finally {
      this.reflectingDisabled = false;
    }
    this._fieldsetDisabled =
      this.validityController?.fieldsetDisabled(this._fieldsetDisabled) ?? this._fieldsetDisabled;
    if (this._disabled) this.releaseOnDisable();
    // Disabling bars constraint validation, so the violation is dropped synchronously with it.
    this.updateValidity();
    this.requestUpdate('disabled', old, { reflect: false });
  }

  get required(): boolean { return this._required; }
  set required(next: boolean) {
    if (this.reflectingRequired) return;
    const old = this._required;
    this._required = Boolean(next);
    this.reflectingRequired = true;
    try {
      this.toggleAttribute('required', this._required);
    } finally {
      this.reflectingRequired = false;
    }
    this.updateValidity();
    this.requestUpdate('required', old, { reflect: false });
  }

  /** Keeps user edits and catalog commits from changing `value` while retaining focus, popup
   *  navigation, selection/copy, form submission, reset, and programmatic writes.
   *  @default false */
  get readonly(): boolean { return this._readonly; }
  set readonly(next: boolean) {
    if (this.reflectingReadonly) return;
    const old = this._readonly;
    this._readonly = Boolean(next);
    this.reflectingReadonly = true;
    try {
      this.toggleAttribute('readonly', this._readonly);
    } finally {
      this.reflectingReadonly = false;
    }
    this.updateValidity();
    this.requestUpdate('readonly', old, { reflect: false });
  }

  /** Whether the control is disabled explicitly or by an ancestor fieldset. */
  get effectiveDisabled(): boolean { return this.disabled || this._fieldsetDisabled; }

  /** Closes the popup when the control becomes disabled; hosts extend it to stop their own work. */
  protected releaseOnDisable(): void { this.catalogEditing.hide(); }

  /** Own `disabled`/`readonly` and a disabled fieldset bar constraint validation. */
  protected get barredFromValidation(): boolean { return isBarredFromValidation(this, this.internals); }

  /** Whether a touched control presents its violation. `ElementInternals` keeps a custom error while
   *  validation is barred, so `validity` alone would still read invalid. */
  protected get showsInvalid(): boolean {
    return !this.barredFromValidation && this.touched && !this.internals.validity.valid;
  }

  /** `''` is the one "nothing committed" sentinel here (a catalog id is never blank), so `!value` is exact. */
  protected updateValidity(): void {
    if (this.barredFromValidation) {
      this.validityController.setValidity({});
    } else if (this.required && !(this as unknown as { value: string }).value) {
      this.validityController.setValidity({ valueMissing: true }, () => this.requiredMessage());
    } else {
      this.validityController.setValidity({});
    }
    this.publishValidityStates();
  }

  /** Republishes the validity custom states; `ElementInternals` is driven directly, not through `FormAssociated`. */
  protected publishValidityStates(): void {
    syncValidityStates(this.internals, {
      required: this.required,
      hasInteracted: this.touched,
      barred: this.barredFromValidation,
    });
  }

  protected formDisabledChanged(disabled: boolean): void {
    if (this.validityController?.reflectingDisabled) return;
    const wasDisabled = this.effectiveDisabled;
    this._fieldsetDisabled = disabled;
    if (wasDisabled === this.effectiveDisabled) return;
    if (disabled) this.releaseOnDisable();
    // Cascaded disablement bars constraint validation exactly like the control's own `disabled`.
    this.updateValidity();
    this.requestUpdate();
  }

  protected markInteracted = (): void => {
    if (this.touched) return;
    this.touched = true;
    this.publishValidityStates();
  };

  checkValidity(): boolean {
    return this.validityController.checkValidity(() => this.updateValidity());
  }
  reportValidity(): boolean {
    return this.validityController.reportValidity(() => {
      // A barred control is not validated, so reporting it does not mark it interacted.
      if (!this.barredFromValidation) this.touched = true;
      this.updateValidity();
    });
  }

  /**
   * Sets or clears a consumer-supplied validation error, e.g. a server-side rejection. A non-empty
   * `message` raises `customError` and becomes `validationMessage`; `''` clears it and restores the
   * computed validity. It survives intrinsic recomputation and `form.reset()`. Used verbatim, never
   * localized.
   */
  setCustomValidity(message: string): void {
    this.validityController.setCustomValidity(message);
    this.publishValidityStates();
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.renderRoot?.querySelector('[part="trigger"], [part="combobox-input"]') ?? null;
  }

  formResetCallback(): void {
    this.touched = false;
    this.catalogEditing.resetValue();
    // `resetValue()` short-circuits when the live value already equals the default, so republish
    // custom states and presentation unconditionally to drop stale `:state(user-invalid)` / `aria-invalid`.
    this.publishValidityStates();
    this.requestUpdate();
  }
  formStateRestoreCallback(
    state: string | File | FormData | null,
    _mode?: 'restore' | 'autocomplete',
  ): void {
    this.catalogEditing.restoreState(state);
  }
  formDisabledCallback(disabled: boolean): void {
    this.formDisabledChanged(disabled);
  }

  protected get supportingState(): FormControlSupportingState {
    return formControlSupportingState({
      presence: this.slotPresence,
      idPrefix: this.idPrefix,
      hint: this.hint,
      errorText: this.errorText,
      helpTextSlot: false,
    });
  }

  protected get hasVisibleLabel(): boolean {
    return (this.label ?? '').length > 0 || this.slotPresence.has('label');
  }

  protected renderHintError(hasError: boolean, hasHint: boolean): TemplateResult {
    return renderFormControlHintError({
      idPrefix: this.idPrefix,
      hint: this.hint,
      errorText: this.errorText,
      hasHint,
      hasError,
    });
  }

  protected shouldRepositionPopup(changed: PropertyValues): boolean {
    return (
      changed.has('open') ||
      (this.catalogEditing.open &&
        (changed.has('catalog') || changed.has('allowCustom') || changed.has('topLayer')))
    );
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncCatalogDescription();
    this.updateValidity();
    this.catalogEditing.connected(this.hasUpdated);
  }

  override disconnectedCallback(): void {
    this.releaseCatalogDescription();
    this.clearModeFocus();
    super.disconnectedCallback();
    this.catalogEditing.disconnected();
  }

  override adoptedCallback(): void {
    this.releaseCatalogDescription();
    this.clearModeFocus();
    super.adoptedCallback();
    this.announcements.adopted();
    if (this.hasUpdated) this.syncCatalogDescription();
    this.catalogEditing.adopted();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncCatalogDescription(this.controlId);
    this.catalogEditing.updated(this.shouldRepositionPopup(changed));
    if (changed.has('readonly')) this.updateValidity();
    this.toggleAttribute('data-invalid', this.showsInvalid);
    // Unconditional so the first update also publishes `optional`/`valid` (or `required`/`invalid`)
    // and `data-invalid` never goes stale when `disabled`, fieldset state, or `customError` flips.
    this.publishValidityStates();
    this.catalogEditing.suppressControlEvents = false;
    this.finishModeFocus(`${this.idPrefix}-mode-focus`);
  }

  private localCatalogDescriptionIds(): string {
    const ids: string[] = [];
    for (const part of ['error', 'hint']) {
      const el = this.renderRoot?.querySelector<HTMLElement>(`[part="${part}"]`);
      if (el && !el.hidden && el.id) ids.push(el.id);
    }
    return ids.join(' ');
  }

  protected syncCatalogDescription(controlId = this.catalogControlId): void {
    if (controlId) this.catalogControlId = controlId;
    if (!this.isConnected || !this.catalogControlId) return;
    const control = this.renderRoot?.querySelector<HTMLElement>(`#${CSS.escape(this.catalogControlId)}`);
    if (!control) return;
    if (this.externalDescriptionLease) this.externalDescriptionLease.update(control);
    else {
      this.externalDescriptionLease = acquireNativeControlDescription(
        this,
        control,
        () => this.localCatalogDescriptionIds(),
      );
    }
  }

  private releaseCatalogDescription(): void {
    this.externalDescriptionLease?.release();
    this.externalDescriptionLease = undefined;
  }

  protected prepareModeFocus(closedMode: boolean): boolean {
    if (!this.hasUpdated) return false;
    const renderedControl = this.renderRoot.querySelector<HTMLElement>(
      '[part="trigger"], [part="combobox-input"]',
    );
    const changed = (renderedControl?.getAttribute('part') === 'trigger') !== closedMode;
    this.suppressControlBlur = changed;
    this.modeFocusRepair = changed && renderedControl !== null &&
      shadowFocusTarget(this) === renderedControl
      ? captureComposedFocusRepair(this, this.modeFocusFallback() ?? renderedControl) ?? undefined
      : changed ? this.focusedModeRepair : undefined;
    return changed;
  }

  protected finishModeFocus(key: string): void {
    this.suppressControlBlur = false;
    const repair = this.modeFocusRepair;
    this.modeFocusRepair = undefined;
    if (!repair) return;
    const generation = ++this.modeFocusGeneration;
    this.scheduleAfterUpdate(() => {
      if (
        generation !== this.modeFocusGeneration ||
        !this.isConnected ||
        repair.document !== this.ownerDocument
      ) {
        return;
      }
      const replacement = this.renderRoot.querySelector<HTMLElement>('[part="trigger"], [part="combobox-input"]');
      const target = replacement && isComposedFocusAvailable(replacement)
        ? replacement : this.modeFocusFallback();
      applyComposedFocusRepair(repair, target);
      if (this.focusedModeRepair === repair) this.focusedModeRepair = undefined;
    }, key);
  }

  protected clearModeFocus(): void {
    this.modeFocusGeneration += 1;
    this.modeFocusRepair = undefined;
    this.focusedModeRepair = undefined;
    this.focusReturnTarget = undefined;
  }

  protected captureModeFocus(event: FocusEvent): void {
    const related = event.relatedTarget;
    if (related && (related as Node).nodeType === 1 && isComposedFocusAvailable(related as Element)) {
      this.focusReturnTarget = related as HTMLElement;
    }
    const control = event.currentTarget;
    if (!control || (control as Node).nodeType !== 1) return;
    this.focusedModeRepair = captureComposedFocusRepair(
      this,
      this.modeFocusFallback() ?? control as HTMLElement,
    ) ?? undefined;
  }

  protected retireModeFocusAfterBlur(event: FocusEvent): void {
    if (event.relatedTarget && (event.relatedTarget as Node).nodeType === 1) {
      this.focusedModeRepair = undefined;
      return;
    }
    queueMicrotask(() => {
      if (!this.suppressControlBlur && !isLiveDisabled(this) && !this.hasAttribute('inert')) {
        this.focusedModeRepair = undefined;
      }
    });
  }

  protected modeFocusFallback(): HTMLElement | null {
    if (this.focusReturnTarget && isComposedFocusAvailable(this.focusReturnTarget)) {
      return this.focusReturnTarget;
    }
    const owner = this.renderRoot.querySelector<HTMLElement>('[part="form-control"]');
    return owner && isComposedFocusAvailable(owner) ? owner : null;
  }

  // Template handlers, resolved through `catalogEditing` at event time.
  protected readonly onTriggerClick = (): void => {
    if (isLiveDisabled(this)) return;
    const editing = this.catalogEditing;
    if (editing.open) editing.hide(); else editing.show();
  };
  protected readonly onControlBlur = (event: FocusEvent): void => this.catalogEditing.handleControlBlur(event);
  protected readonly onControlFocus = (event: FocusEvent): void => this.catalogEditing.handleControlFocus(event);
  protected readonly onTriggerKeyDown = (event: KeyboardEvent): void => this.catalogEditing.handleTriggerKeyDown(event);
  protected readonly onComboMouseDown = (event: MouseEvent): void => this.catalogEditing.handleComboMouseDown(event);
  protected readonly onInputFocus = (event: FocusEvent): void => this.catalogEditing.handleInputFocus(event);
  protected readonly onInput = (event: Event): void => this.catalogEditing.handleInput(event);
  protected readonly onInputKeyDown = (event: KeyboardEvent): void => this.catalogEditing.handleInputKeyDown(event);
  protected readonly onListboxMouseDown = (event: MouseEvent): void => this.catalogEditing.handleListboxMouseDown(event);
  protected readonly onListboxClick = (event: MouseEvent): void => this.catalogEditing.handleListboxClick(event);

  /** Clicks the active trigger or editable input; the free-text path also focuses it. */
  override click(): void { this.catalogEditing.click(); }
  /** Focuses the active trigger or editable input. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.catalogEditing.focus(options);
  }
  /** Blurs the active trigger or editable input. */
  override blur(): void { this.catalogEditing.blur(); }

  /** The native editable input, or null in closed catalog mode and before render. */
  get input(): HTMLInputElement | null { return this.catalogEditing.input; }
  /** Native selection start in free-text mode; null otherwise. */
  get selectionStart(): number | null { return this.input?.selectionStart ?? null; }
  set selectionStart(value: number | null) { if (this.input) this.input.selectionStart = value; }
  /** Native selection end in free-text mode; null otherwise. */
  get selectionEnd(): number | null { return this.input?.selectionEnd ?? null; }
  set selectionEnd(value: number | null) { if (this.input) this.input.selectionEnd = value; }
  /** Native selection direction in free-text mode; null otherwise. */
  get selectionDirection(): LyraSelectionDirection | null {
    return (this.input?.selectionDirection as LyraSelectionDirection | undefined) ?? null;
  }
  set selectionDirection(value: LyraSelectionDirection | null) {
    if (this.input) this.input.selectionDirection = value;
  }
  /** Selects all editable text in free-text mode; otherwise a no-op. */
  select(): void { this.catalogEditing.select(); }
  /** Sets the native selection range in free-text mode; otherwise a no-op. */
  setSelectionRange(start: number | null, end: number | null, direction?: LyraSelectionDirection): void {
    this.catalogEditing.setSelectionRange(start, end, direction);
  }
  /** Replaces editable text and synchronizes value, form data, and validity without input events.
   * This is a no-op in closed catalog mode and before render. */
  setRangeText(replacement: string): void;
  setRangeText(replacement: string, start: number, end: number, selectMode?: SelectionMode): void;
  setRangeText(replacement: string, start?: number, end?: number, selectMode?: SelectionMode): void {
    if (start === undefined || end === undefined) this.catalogEditing.setRangeText(replacement);
    else this.catalogEditing.setRangeText(replacement, start, end, selectMode);
  }

  /** Extra `guard()` dependencies for subclass option rows (e.g. voice preview state). */
  protected optionGuardDeps(): readonly unknown[] {
    return EMPTY_GUARD_DEPS;
  }

  /** Wraps the trigger or combobox surface (e.g. to append an inline preview button). */
  protected wrapControlSurface(control: TemplateResult): TemplateResult {
    return control;
  }

  protected controlName(hasLabel: boolean): string | typeof nothing {
    return hostAriaLabel(this) ?? (hasLabel ? nothing : this.placeholder || this.fallbackControlLabel());
  }

  /** @internal */
  protected renderListbox(
    rows: DisplayCatalogEntry<Entry>[],
    activeId: string,
    emptyText: () => string,
  ): TemplateResult {
    return html`
      <div
        part="listbox"
        ?hidden=${this.catalogPicker.listboxHidden}
        id=${this.listId}
        role="listbox"
        @mousedown=${this.onListboxMouseDown}
        @click=${this.onListboxClick}
      >
        <span class="glass-scroll-layer" aria-hidden="true"></span>
        ${this.catalogPicker.listboxHidden ? nothing : rows.length === 0
          ? html`<div part="empty" role="option" aria-selected="false" aria-disabled="true">${emptyText()}</div>`
          : guard(
              [
                rows,
                this.value,
                this.effectiveLocale,
                this.strings,
                rows.some((entry) => entry.synthetic) ? this.localize('notInCatalog') : '',
                ...this.optionGuardDeps(),
              ],
              () => this.renderOptionRows(rows, activeId),
            )}
      </div>
    `;
  }

  protected renderClosed(): TemplateResult {
    const rows = this.effectiveEntries;
    const activeId = this.activeIndex >= 0 && rows[this.activeIndex] ? `${this.listId}-opt-${this.activeIndex}` : '';
    const hasValue = this.value.length > 0;
    const hasLabel = this.hasVisibleLabel;
    const { hasHint, hasError, describedBy } = this.supportingState;
    const trigger = html`
      <button
        id=${this.controlId}
        part="trigger"
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded=${this.open ? 'true' : 'false'}
        aria-controls=${this.listId}
        aria-activedescendant=${activeId}
        aria-label=${this.controlName(hasLabel)}
        aria-describedby=${describedBy || nothing}
        aria-required=${this.required ? 'true' : 'false'}
        aria-readonly=${this.readonly ? 'true' : 'false'}
        aria-invalid=${hasError || this.showsInvalid ? 'true' : 'false'}
        ?disabled=${this.effectiveDisabled}
        @click=${this.onTriggerClick}
        @keydown=${this.onTriggerKeyDown}
        @focus=${this.onControlFocus}
        @blur=${this.onControlBlur}
      >
        ${this.provider ? html`<span part="provider-badge">${this.provider}</span>` : ''}
        <span class="trigger-label" ?data-placeholder=${!hasValue}
          >${hasValue ? this.labelFor(this.value) : this.placeholder}</span
        >
        <span part="expand-icon" aria-hidden="true" inert>${chevronIcon()}</span>
      </button>
    `;
    return html`
      ${renderCatalogLabel(this.controlId, this.label, hasLabel)}
      ${this.wrapControlSurface(trigger)}
      ${this.renderListbox(rows, activeId, () => this.emptyCatalogLabel())}
      ${this.renderHintError(hasError, hasHint)}
    `;
  }

  protected renderFreeText(): TemplateResult {
    const rows = this.filteredEntries;
    const activeId = this.activeIndex >= 0 && rows[this.activeIndex] ? `${this.listId}-opt-${this.activeIndex}` : '';
    const hasLabel = this.hasVisibleLabel;
    const { hasHint, hasError, describedBy } = this.supportingState;
    const combobox = html`
      <div part="combobox" @mousedown=${this.onComboMouseDown}>
        ${this.provider ? html`<span part="provider-badge">${this.provider}</span>` : ''}
        ${renderCatalogInput({
          host: this,
          id: this.controlId,
          listId: this.listId,
          activeId,
          open: this.open,
          value: this.open ? this.query : this.labelFor(this.value),
          name: this.controlName(hasLabel),
          describedBy,
          invalid: hasError || this.showsInvalid,
          onInput: this.onInput,
          onKeyDown: this.onInputKeyDown,
          onFocus: this.onInputFocus,
          onBlur: this.onControlBlur,
        })}
        <span part="expand-icon" aria-hidden="true" inert>${chevronIcon()}</span>
      </div>
    `;
    return html`
      ${renderCatalogLabel(this.controlId, this.label, hasLabel)}
      ${this.wrapControlSurface(combobox)}
      ${this.renderListbox(rows, activeId, () => this.localize('noMatches'))}
      ${this.renderHintError(hasError, hasHint)}
    `;
  }

  override render(): TemplateResult {
    return html`<div part="form-control" tabindex="-1">
      ${this.inputLimited ? html`<p part="limit" data-form-control-row>${this.localize('catalogPickerInputLimit')}</p>` : nothing}
      ${this.closedMode ? this.renderClosed() : this.renderFreeText()}
    </div>`;
  }

  /** The associated form, including an explicit external form owner. */
  get form(): HTMLFormElement | null { return getFormOwner(this.formInternals); }
  set form(owner: FormOwnerValue) { setFormOwner(this, owner); }
}
