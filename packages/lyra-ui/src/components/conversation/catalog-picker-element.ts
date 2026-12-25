import type { PropertyDeclarations, PropertyValues, TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { nextId } from '../../internal/a11y.js';
import { VALIDITY_ANCHOR } from '../../internal/anchored-validity.js';
import {
  formControlSupportingState,
  renderFormControlHintError,
  type FormControlSupportingState,
} from '../../internal/form-control-template.js';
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
  type LyraLabelDisplay,
  type LyraLabelPlacement,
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

interface CatalogPickerEditing {
  readonly input: HTMLInputElement | null;
  readonly open: boolean;
  suppressControlEvents: boolean;
  show(): void;
  resetValue(): void;
  restoreState(state: string | File | FormData | null): void;
  connected(hasUpdated: boolean): void;
  disconnected(): void;
  adopted(): void;
  updated(reposition: boolean): void;
  handleControlBlur(event: FocusEvent): void;
  handleControlFocus(event: FocusEvent): void;
  handleTriggerKeyDown(event: KeyboardEvent): void;
  handleComboMouseDown(event: MouseEvent): void;
  handleInputFocus(event: FocusEvent): void;
  handleInput(event: Event): void;
  handleInputKeyDown(event: KeyboardEvent): void;
  handleListboxMouseDown(event: MouseEvent): void;
  handleListboxClick(event: MouseEvent): void;
  click(): void;
  focus(options?: FocusOptions): void;
  blur(): void;
  hide(): void;
  select(): void;
  setSelectionRange(start: number | null, end: number | null, direction?: LyraSelectionDirection): void;
  setRangeText(replacement: string): void;
  setRangeText(replacement: string, start: number, end: number, selectMode?: SelectionMode): void;
}

/** Shared native-control and form projection for catalog-backed model and voice fields. */
export abstract class LyraCatalogPickerElement<Events> extends LyraFormControlElement<Events> {
  static override properties: PropertyDeclarations = {
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    required: { type: Boolean, reflect: true, noAccessor: true },
    readonly: { type: Boolean, reflect: true, noAccessor: true },
    name: { reflect: true, noAccessor: true, converter: omittedEmptyStringConverter },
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

  protected abstract readonly idPrefix: string;
  protected abstract get catalogEditing(): CatalogPickerEditing;
  /** The localized `valueMissing` message. */
  protected abstract requiredMessage(): string;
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
  }

  private emitUntyped(name: string, init: { cancelable: true }): CustomEvent<unknown> {
    return (this.emit as unknown as (n: string, d: null, i: { cancelable: true }) => CustomEvent<unknown>).call(this, name, null, init);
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

  /** The associated form, including an explicit external form owner. */
  get form(): HTMLFormElement | null { return getFormOwner(this.formInternals); }
  set form(owner: FormOwnerValue) { setFormOwner(this, owner); }
}
