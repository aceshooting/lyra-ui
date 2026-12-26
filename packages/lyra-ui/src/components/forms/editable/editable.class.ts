import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  autocorrectConverter,
  blankNumberConverter,
  literalSetConverter,
  spellcheckConverter,
  trueDefaultBooleanConverter,
} from '../../../internal/converters.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { isComposedFocusAvailable } from '../../../internal/focus-navigation.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import {
  FormAssociated,
  isBarredFromValidation,
  isLiveDisabled,
} from '../../../internal/form-associated.js';
import {
  describesUnexposedRequired,
  formControlSupportingState,
  renderFormControlHintError,
} from '../../../internal/form-control-template.js';
import { checkIcon, closeIcon, pencilIcon } from '../../../internal/icons.js';
import { installInteractionOnInvalid } from '../../../internal/invalid-event-alias.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import {
  dispatchNativeEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import {
  AutocorrectState,
  NativeTextSync,
  nativeAutocorrectAttribute,
} from '../../../internal/native-text-control.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { SERVER_TEXTAREA_TEXT } from '../../../internal/server-textarea.js';
import type { LyraTextWrap } from '../../../internal/shared-unions.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  labelDisplayConverter,
  labelPlacementConverter,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
} from '../../../internal/variants.js';
import {
  currentValidityValidator,
  type LyraFormValidator,
} from '../form-validator.js';
import { styles } from './editable.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_editableCancelled, LYRA_DEFAULT_editableSubmitted, LYRA_DEFAULT_inputLabel } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_cancel, LYRA_DEFAULT_confirm, LYRA_DEFAULT_edit, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** How pointer or focus interaction enters edit mode (`activation-mode`). */
export type LyraEditableActivationMode = 'click' | 'dblclick' | 'focus';

/** Which interaction commits the active draft (`submit-mode`). */
export type LyraEditableSubmitMode = 'both' | 'enter' | 'blur' | 'none';

/** Detail payload for `lr-edit-start`, `lr-input`, and `lr-change`. */
export interface LyraEditableValueDetail {
  readonly value: string;
}

/** Detail payload for `lr-submit` and `lr-cancel`. */
export interface LyraEditableCommitDetail {
  readonly value: string;
  readonly previousValue: string;
}

/** Events emitted by `<lr-editable>`. */
export interface LyraEditableEventMap {
  'lr-edit-start': CustomEvent<LyraEditableValueDetail>;
  'lr-input': CustomEvent<LyraEditableValueDetail>;
  'lr-change': CustomEvent<LyraEditableValueDetail>;
  'lr-submit': CustomEvent<LyraEditableCommitDetail>;
  'lr-cancel': CustomEvent<LyraEditableCommitDetail>;
  'lr-invalid': CustomEvent<null>;
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
}

const ACTIVATION_MODE = literalSetConverter<LyraEditableActivationMode>(
  ['click', 'dblclick', 'focus'],
  'click',
);

const SUBMIT_MODE = literalSetConverter<LyraEditableSubmitMode>(
  ['both', 'enter', 'blur', 'none'],
  'both',
);

const WRAP_MODE = literalSetConverter<LyraTextWrap>(
  ['soft', 'hard', 'off'],
  'soft',
);

function safeString(value: string | null | undefined): string {
  return typeof value === 'string' ? value : '';
}

interface ValueCheckpoint {
  readonly value: string;
  readonly dirty: boolean;
}

class LyraEditableBase extends LyraElement<LyraEditableEventMap> {}

/**
 * `<lr-editable>` — a form-associated inline display-to-edit text primitive for renaming titles,
 * headings, labels, and table cells without heavy form chrome.
 *
 * At rest the element renders an interactive display preview (`[part="preview"]`). Activating it
 * via `activation-mode` (`'click'`, `'dblclick'`, or `'focus'`), via keyboard (`Enter`, `Space`,
 * or `F2`), via the optional edit button (`with-controls`), or via `edit()` swaps in a native
 * `<input type="text">` (or `<textarea>` when `multiline` is set) bound with Lit's `live()`
 * directive. Pressing `Escape` (or activating Cancel) discards the draft, restores the prior value
 * and dirty state, and returns focus to `[part="preview"]`.
 *
 * Participates in native `<form>` submission, constraint validation (`required`,
 * `setCustomValidity()`, `checkValidity()`, `reportValidity()`), `<fieldset disabled>`, and
 * `form.reset()` (preserving any `setCustomValidity()` message). Ships opt-in `label`, `hint`,
 * and `error-text` chrome with matching named slots.
 *
 * @customElement lr-editable
 * @event lr-edit-start - Fired when the control enters edit mode. Non-cancelable. `detail: { value }`.
 * @event lr-input - Fired on every user edit while in edit mode. Non-cancelable. `detail: { value }`.
 * @event lr-change - Fired when a committed edit changes the value from its pre-edit value. Non-cancelable. `detail: { value }`.
 * @event lr-submit - Fired whenever an active edit commits (Enter/Ctrl+Enter, blur, Submit button, or `submit()`). Non-cancelable. `detail: { value, previousValue }`.
 * @event lr-cancel - Fired when an active edit is cancelled (Escape, Cancel button, or `cancel()`). Non-cancelable. `detail: { value, previousValue }`.
 * @event lr-invalid - Fired when a validity check finds the control invalid. Cancelable: `preventDefault()` suppresses the native validation bubble and `reportValidity()`'s focus/scroll.
 * @event input - Native-style composed `InputEvent` relayed on user edits while editing.
 * @event change - Native-style composed `Event` dispatched when a committed edit changes the value.
 * @event focus - Re-dispatched from the active internal preview or editor control when it gains focus.
 * @event blur - Re-dispatched when focus leaves the control entirely.
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot error - Custom error content.
 * @slot preview - Custom display content shown inside `[part="preview-text"]` when not editing.
 * @slot edit-icon - Custom icon for `[part="edit-button"]`.
 * @slot submit-icon - Custom icon for `[part="submit-button"]`.
 * @slot cancel-icon - Custom icon for `[part="cancel-button"]`.
 * @csspart form-control - Outer wrapper around label, editable control, error, and hint.
 * @csspart form-control-label - The `<label>` element carrying the required marker when `required`.
 * @csspart label - Wrapper around visible label text and the `label` slot.
 * @csspart base - Main inline container wrapping the preview or editor and optional action controls.
 * @csspart preview - Interactive display trigger (`<button>` when editable, `role="textbox"` when `readonly`).
 * @csspart preview-text - Text container inside `preview` holding the live value, placeholder, or `preview` slot.
 * @csspart input - The native `<input type="text">` rendered while `editing` and `!multiline`.
 * @csspart textarea - The native `<textarea>` rendered while `editing` and `multiline`.
 * @csspart controls - Container around inline edit, submit, and cancel icon buttons when `with-controls` is set.
 * @csspart edit-button - Icon button that enters edit mode when `with-controls` is set and `!editing && !readonly`.
 * @csspart submit-button - Icon button that commits the draft when `with-controls` is set and `editing`.
 * @csspart cancel-button - Icon button that cancels the draft when `with-controls` is set and `editing`.
 * @csspart hint - Supporting hint message below the control.
 * @csspart error - Error message below the control.
 * @cssprop [--lr-editable-padding=var(--lr-space-xs) var(--lr-space-s)] - Padding of the preview and editing surfaces.
 * @cssprop [--lr-editable-radius=var(--lr-radius)] - Corner radius of the preview and editing surfaces.
 * @cssprop [--lr-editable-preview-bg=transparent] - Resting background of the preview trigger.
 * @cssprop [--lr-editable-preview-hover-bg=var(--lr-color-surface-raised)] - Hover background of the preview trigger.
 * @cssprop [--lr-editable-preview-border-color=transparent] - Resting border color of the preview trigger.
 * @cssprop [--lr-editable-input-bg=var(--lr-color-surface)] - Background of the editing input or textarea.
 * @cssprop [--lr-editable-input-border-color=var(--lr-color-border)] - Resting border color of the editing input or textarea.
 * @cssprop [--lr-editable-focus-border-color=var(--lr-color-brand)] - Border color of the editing input or textarea while hovered or focused.
 * @cssprop [--lr-editable-placeholder-color=var(--lr-color-text-quiet)] - Color of placeholder text in preview and edit modes.
 * @cssprop [--lr-editable-font-family=inherit] - Font family of the preview and editing text surfaces.
 * @cssprop [--lr-form-control-label-gap=var(--lr-space-xs)] - Space between the label and the control.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width under `label-placement="start"`.
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Width below which `label-placement="start"` stacks above the field.
 * @cssprop [--lr-form-control-height=var(--lr-size-2-5rem)] - Reference row height used to align start-placed labels.
 * @cssprop [--lr-form-control-required-content=' *'] - Required-field marker rendered after the label.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Color of the required-field marker.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between label text and the required-field marker.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Resting border while matching `:state(user-invalid)`.
 * @cssprop [--lr-form-control-focus-shadow=none] - Additive focus halo painted as a `box-shadow` while the editor is focused.
 * @cssprop [--lr-form-control-transition=border-color var(--lr-transition-fast)] - Opt-in transition for the editor's border and focus halo.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Minimum font size of the editing surface under coarse pointers.
 * @cssprop --lr-icon-button-bg - Resting background of the inline action buttons.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the inline action buttons.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the inline action buttons.
 * @cssprop --lr-icon-button-border - Resting border of the inline action buttons.
 * @cssprop --lr-icon-button-hover-border - Hover border of the inline action buttons.
 * @cssprop --lr-icon-button-active-border - Pressed border of the inline action buttons.
 * @cssprop --lr-icon-button-color - Resting foreground color of the inline action buttons.
 * @cssprop --lr-icon-button-hover-color - Hover foreground color of the inline action buttons.
 * @cssprop --lr-icon-button-active-color - Pressed foreground color of the inline action buttons.
 * @cssprop --lr-icon-button-radius - Corner radius of the inline action buttons.
 * @cssstate editing - Matches while edit mode is active.
 * @cssstate blank - Matches while `value` is empty.
 * @cssstate disabled - Matches while disabled by own `disabled` or an ancestor `<fieldset disabled>`.
 * @cssstate required - Matches while `required` is set.
 * @cssstate optional - Matches while `required` is not set.
 * @cssstate valid - Matches while valid (never while disabled or readonly).
 * @cssstate invalid - Matches while invalid (never while disabled or readonly).
 * @cssstate user-valid - Matches while valid after user interaction or `reportValidity()`.
 * @cssstate user-invalid - Matches while invalid after user interaction or `reportValidity()`.
 * @status experimental
 * @since 38.3.0
 */
export class LyraEditable extends FormAssociated(LyraEditableBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    cancel: LYRA_DEFAULT_cancel,
    confirm: LYRA_DEFAULT_confirm,
    edit: LYRA_DEFAULT_edit,
    editableCancelled: LYRA_DEFAULT_editableCancelled,
    editableSubmitted: LYRA_DEFAULT_editableSubmitted,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    inputLabel: LYRA_DEFAULT_inputLabel,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Intrinsic validator descriptor for `<lr-form>` integration. */
  static get validators(): LyraFormValidator<LyraEditable>[] {
    return [currentValidityValidator('required', 'disabled', 'readonly', 'value')];
  }

  static override styles = [LyraElement.styles, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    showControls: 'withControls',
    selectOnFocus: ['withoutSelectOnFocus', (value) => !value, (value) => !value],
  };

  /** Placeholder text displayed when `value` is empty and forwarded to the internal editor. */
  @property() placeholder = '';

  /** Whether the element is currently displaying its editable `<input>` or `<textarea>`. */
  @property({ type: Boolean, reflect: true }) editing = false;

  private _activationMode: LyraEditableActivationMode = 'click';
  /** How pointer or focus interaction enters edit mode (`'click'`, `'dblclick'`, or `'focus'`).
   *  Keyboard `Enter`, `Space`, and `F2` on the preview always enter edit mode.
   *  @attr activation-mode
   *  @default 'click' */
  @property({ attribute: 'activation-mode', reflect: true, converter: ACTIVATION_MODE })
  get activationMode(): LyraEditableActivationMode {
    return this._activationMode;
  }
  set activationMode(next: LyraEditableActivationMode) {
    const previous = this._activationMode;
    const normalized = ACTIVATION_MODE.normalizeReflected(this, 'activation-mode', next);
    if (previous === normalized) return;
    this._activationMode = normalized;
    this.requestUpdate('activationMode', previous);
  }

  private _submitMode: LyraEditableSubmitMode = 'both';
  /** Which interaction commits edits: `'both'` (Enter and blur), `'enter'`, `'blur'`, or `'none'`
   *  (explicit Submit button or `submit()` only). `Escape` always cancels.
   *  @attr submit-mode
   *  @default 'both' */
  @property({ attribute: 'submit-mode', reflect: true, converter: SUBMIT_MODE })
  get submitMode(): LyraEditableSubmitMode {
    return this._submitMode;
  }
  set submitMode(next: LyraEditableSubmitMode) {
    const previous = this._submitMode;
    const normalized = SUBMIT_MODE.normalizeReflected(this, 'submit-mode', next);
    if (previous === normalized) return;
    this._submitMode = normalized;
    this.requestUpdate('submitMode', previous);
  }

  /** Renders a multiline `<textarea>` instead of `<input type="text">` while editing, preserves
   *  line breaks in the preview, and commits via `Ctrl+Enter`/`Cmd+Enter` when Enter submission is enabled. */
  @property({ type: Boolean, reflect: true }) multiline = false;

  /** Visible rows for the multiline `<textarea>` editor. Clamped to `[1, 100]`. */
  @property({ converter: blankNumberConverter(3), useDefault: true }) rows = 3;

  /** Places the caret at the end instead of selecting the entire value when entering edit mode. */
  @property({ attribute: 'without-select-on-focus', type: Boolean, reflect: true })
  withoutSelectOnFocus = false;

  /**
   * Selects the entire value when entering edit mode. Defaults to `true`.
   * @deprecated Use `without-select-on-focus` (`withoutSelectOnFocus`), which has the opposite meaning.
   */
  @property({
    attribute: 'select-on-focus',
    converter: trueDefaultBooleanConverter,
  })
  selectOnFocus = true;

  /** Renders inline edit, submit, and cancel icon buttons alongside the field. */
  @property({ attribute: 'with-controls', type: Boolean, reflect: true }) withControls = false;

  /**
   * Renders inline edit, submit, and cancel icon buttons alongside the field.
   * @deprecated Use `with-controls` (`withControls`) instead.
   */
  @property({ attribute: 'show-controls', type: Boolean }) showControls = false;

  /** Prevents entering edit mode and suspends constraint validation while keeping the preview focusable and form-submittable. */
  @property({ type: Boolean, reflect: true }) readonly = false;

  /** Visible label text rendered above or beside the control. Hidden when unset and no `label` slot is provided. */
  @property() label = '';

  private _labelDisplay: LyraLabelDisplay = 'visible';
  /** Controls whether the label renders visibly (`'visible'`) or stays screen-reader-only (`'hidden'`).
   *  @attr label-display
   *  @default 'visible' */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  get labelDisplay(): LyraLabelDisplay {
    return this._labelDisplay;
  }
  set labelDisplay(next: LyraLabelDisplay) {
    const previous = this._labelDisplay;
    const normalized = labelDisplayConverter.normalizeReflected(this, 'label-display', next);
    if (previous === normalized) return;
    this._labelDisplay = normalized;
    this.requestUpdate('labelDisplay', previous);
  }

  private _labelPlacement: LyraLabelPlacement = 'top';
  /** Positions the label above (`'top'`) or inline-start beside (`'start'`) the control.
   *  @attr label-placement
   *  @default 'top' */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  get labelPlacement(): LyraLabelPlacement {
    return this._labelPlacement;
  }
  set labelPlacement(next: LyraLabelPlacement) {
    const previous = this._labelPlacement;
    const normalized = labelPlacementConverter.normalizeReflected(this, 'label-placement', next);
    if (previous === normalized) return;
    this._labelPlacement = normalized;
    this.requestUpdate('labelPlacement', previous);
  }

  /** Supporting hint text rendered below the control. */
  @property() hint = '';

  /** Validation or guidance error text rendered below the control. */
  @property({ attribute: 'error-text' }) errorText = '';

  /** Explicit host `aria-label` forwarded onto the active preview or editor control. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Forwarded to the internal editor's native `spellcheck` attribute. Defaults to `true`. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;

  /** Forwarded to the internal editor's native `autocapitalize` attribute; empty omits the attribute. */
  @property() override autocapitalize = '';

  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Native editing-assistance state forwarded as `autocorrect="on"|"off"` when explicitly configured.
   *  @default true */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }

  private _wrap: LyraTextWrap = 'soft';
  /** Native `<textarea>` line-wrapping mode (`'soft'`, `'hard'`, or `'off'`) when `multiline` is set.
   *  @default 'soft' */
  @property({ converter: WRAP_MODE })
  get wrap(): LyraTextWrap {
    return this._wrap;
  }
  set wrap(next: LyraTextWrap) {
    const previous = this._wrap;
    const normalized = WRAP_MODE.normalize(next);
    if (previous === normalized) return;
    this._wrap = normalized;
    this.requestUpdate('wrap', previous);
  }

  @state() private touched = false;

  @query('[part="preview"]') private previewEl?: HTMLElement;
  @query('[part="input"], [part="textarea"]')
  private editorEl?: HTMLInputElement | HTMLTextAreaElement;

  private readonly slotPresence = new SlotPresenceController(this);
  private readonly announcementSink = new AnnouncementSinkController(this);
  private readonly hostDescription = new HostDescriptionController(this, () => this.activeControlEl);
  private readonly nativeText = new NativeTextSync();

  private editCheckpoint?: ValueCheckpoint;
  private suppressFocusActivation = false;
  private renderedSupportingError = false;
  private inTemplateUpdate = false;

  constructor() {
    super();
    installInteractionOnInvalid(this, () => {
      this.touched = true;
    });
  }

  /** The currently active inner control (the editor while editing, otherwise the preview trigger). */
  private get activeControlEl(): HTMLElement | null {
    return (this.editing ? this.editorEl : this.previewEl) ?? null;
  }

  private get submitsOnEnter(): boolean {
    return this.submitMode === 'both' || this.submitMode === 'enter';
  }

  private get submitsOnBlur(): boolean {
    return this.submitMode === 'both' || this.submitMode === 'blur';
  }

  /** Enters edit mode if enabled and not readonly, capturing the current value for Escape rollback. */
  edit(): boolean {
    return this.beginEdit(true);
  }

  /** Commits the current draft if in edit mode and exits back to the preview state. */
  submit(): boolean {
    return this.commitEdit(false);
  }

  /** Cancels editing, restores the pre-edit value and dirty state, and exits back to preview. */
  cancel(): boolean {
    return this.cancelEdit(false);
  }

  /** Selects all text in the active internal `<input>` or `<textarea>` while editing. */
  select(): void {
    this.editorEl?.select();
  }

  /** Forwards `focus()` to the active internal editor or preview trigger when not disabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    this.activeControlEl?.focus(options);
  }

  /** Blurs the active shadow control. */
  override blur(): void {
    const active = this.shadowRoot?.activeElement as HTMLElement | null;
    (active ?? this.activeControlEl)?.blur();
  }

  /** Forwards `click()` to the active internal editor or preview trigger when not disabled. */
  override click(): void {
    if (isLiveDisabled(this)) return;
    this.activeControlEl?.click();
  }

  /** Cleans up transient focus suppression state on disconnect. */
  override disconnectedCallback(): void {
    this.suppressFocusActivation = false;
    super.disconnectedCallback();
  }

  /** Rebinds light-DOM announcement and description controllers after cross-document adoption. */
  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcementSink.adopted();
    this.hostDescription.adopted();
  }

  /** Exits edit mode when an ancestor `<fieldset disabled>` disables the control. */
  override formDisabledCallback(disabled: boolean): void {
    super.formDisabledCallback(disabled);
    if (this.effectiveDisabled && this.editing) {
      this.editing = false;
      this.editCheckpoint = undefined;
    }
  }

  /** Exits edit mode, restores `defaultValue`, clears interaction state, and preserves any custom validity message. */
  override formResetCallback(): void {
    this.editing = false;
    this.editCheckpoint = undefined;
    this.touched = false;
    this.nativeText.invalidate();
    super.formResetCallback();
    this.syncInvalidPresentation();
  }

  protected override updateValidity(): void {
    if (this.editorEl) this.nativeText.write(this.editorEl, safeString(this.value));
    super.updateValidity();
  }

  protected override publishCustomStates(): void {
    super.publishCustomStates();
    setCustomState(this.internals, 'editing', this.editing);
    setCustomState(this.internals, 'blank', safeString(this.value) === '');
    this.syncInvalidPresentation();
  }

  protected override countsAsInteraction(event: Event): boolean {
    if (this.inTemplateUpdate || !this.isConnected) return false;
    return super.countsAsInteraction(event);
  }

  protected override update(changed: PropertyValues): void {
    const activeBefore = shadowFocusTarget(this);
    const hadFocus = activeBefore !== null && composedContains(this, activeBefore);
    this.inTemplateUpdate = true;
    try {
      super.update(changed);
    } finally {
      this.inTemplateUpdate = false;
    }
    if (hadFocus && !isLiveDisabled(this)) {
      const activeAfter = shadowFocusTarget(this);
      if (!activeAfter || !isComposedFocusAvailable(activeAfter)) {
        this.suppressFocusActivation = !this.editing;
        try {
          restoreComposedFocus(this, true, this.activeControlEl);
        } finally {
          this.suppressFocusActivation = false;
        }
      }
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.editing && (isLiveDisabled(this) || this.readonly)) {
      this.editing = false;
      this.editCheckpoint = undefined;
    } else if (changed.has('editing')) {
      if (this.editing) {
        this.editCheckpoint ??= this.captureLiveValueCheckpoint();
      } else {
        this.editCheckpoint = undefined;
      }
    }
  }

  protected override updated(changed: PropertyValues): void {
    this.nativeText.rendered(this.editorEl, safeString(this.value));
    super.updated(changed);
    if (changed.has('editing') || changed.has('value')) {
      this.publishCustomStates();
    } else {
      this.syncInvalidPresentation();
    }
  }

  private syncInvalidPresentation(): void {
    if (!this.hasUpdated) return;
    const invalid =
      !isBarredFromValidation(this, this.internals) &&
      this.touched &&
      !this.internals.validity.valid;
    this.toggleAttribute('data-invalid', invalid);
    const ariaInvalid = invalid || this.renderedSupportingError ? 'true' : 'false';
    if (this.editorEl) {
      this.editorEl.setAttribute('aria-invalid', ariaInvalid);
    } else if (this.readonly && this.previewEl) {
      this.previewEl.setAttribute('aria-invalid', ariaInvalid);
    }
  }

  private beginEdit(focusEditor: boolean): boolean {
    if (this.editing || isLiveDisabled(this) || this.readonly) return false;
    this.editCheckpoint = this.captureLiveValueCheckpoint();
    this.editing = true;
    this.emit('lr-edit-start', Object.freeze({ value: safeString(this.value) }));
    if (focusEditor) {
      this.scheduleAfterUpdate(() => this.focusEditorAfterEnter(), 'editable-focus');
    }
    return true;
  }

  private focusEditorAfterEnter(): void {
    if (!this.isConnected || !this.editing || isLiveDisabled(this)) return;
    const editor = this.editorEl!;
    editor.focus();
    if (!this.withoutSelectOnFocus) {
      editor.select();
    } else {
      const end = editor.value.length;
      editor.setSelectionRange(end, end);
    }
  }

  private focusPreviewAfterExit(): void {
    if (!this.isConnected || this.editing || isLiveDisabled(this)) return;
    this.suppressFocusActivation = true;
    try {
      this.previewEl!.focus();
    } finally {
      this.suppressFocusActivation = false;
    }
  }

  private commitEdit(restoreFocus: boolean): boolean {
    if (!this.editing) return false;
    const previousValue = this.editCheckpoint?.value ?? safeString(this.value);
    const nextValue = this.editorEl ? this.editorEl.value : safeString(this.value);
    if (nextValue !== this.value) {
      this.value = nextValue;
    }
    this.editCheckpoint = undefined;
    this.editing = false;
    this.touched = true;
    this.setInteracted(true);
    const changed = nextValue !== previousValue;
    if (changed) {
      dispatchNativeEvent(this, 'change');
      this.emit('lr-change', Object.freeze({ value: nextValue }));
    }
    this.emit('lr-submit', Object.freeze({ value: nextValue, previousValue }));
    if (changed) {
      this.announcementSink.announcePolite(this.localize('editableSubmitted'));
    }
    if (restoreFocus) {
      this.scheduleAfterUpdate(() => this.focusPreviewAfterExit(), 'editable-focus');
    }
    return true;
  }

  private cancelEdit(restoreFocus: boolean): boolean {
    if (!this.editing) return false;
    const discardedValue = this.editorEl ? this.editorEl.value : safeString(this.value);
    const checkpoint = this.editCheckpoint;
    this.editCheckpoint = undefined;
    if (checkpoint) {
      this.nativeText.invalidate();
      this.restoreLiveValueCheckpoint(checkpoint);
    }
    this.editing = false;
    this.emit(
      'lr-cancel',
      Object.freeze({ value: safeString(this.value), previousValue: discardedValue }),
    );
    this.announcementSink.announcePolite(this.localize('editableCancelled'));
    if (restoreFocus) {
      this.scheduleAfterUpdate(() => this.focusPreviewAfterExit(), 'editable-focus');
    }
    return true;
  }

  private isRelatedTargetInside(event: FocusEvent): boolean {
    const related = event.relatedTarget;
    return Boolean(
      related &&
        typeof related === 'object' &&
        'nodeType' in related &&
        (related as Node).nodeType === 1 &&
        composedContains(this, related as Element),
    );
  }

  private readonly onLabelClick = (): void => {
    if (isLiveDisabled(this) || this.editing) return;
    this.focus();
  };

  private readonly onPreviewClick = (): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    if (this.activationMode === 'click') {
      this.beginEdit(true);
    }
  };

  private readonly onPreviewDblClick = (): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    if (this.activationMode === 'dblclick') {
      this.beginEdit(true);
    }
  };

  private readonly onPreviewKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'F2') {
      event.preventDefault();
      this.beginEdit(true);
    }
  };

  private readonly onPreviewFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this) || this.suppressFocusActivation) {
      event.stopPropagation();
      return;
    }
    if (!this.readonly && this.activationMode === 'focus') {
      event.stopPropagation();
      this.beginEdit(true);
      return;
    }
    relayNativeEvent(this, event);
  };

  private readonly onPreviewBlur = (event: FocusEvent): void => {
    if (this.inTemplateUpdate || !this.isConnected || this.editing || this.isRelatedTargetInside(event)) {
      event.stopPropagation();
      return;
    }
    if (!isLiveDisabled(this)) this.touched = true;
    relayNativeEvent(this, event);
  };

  private readonly onEditorInput = (event: InputEvent): void => {
    if (isLiveDisabled(this) || this.readonly) {
      event.stopPropagation();
      return;
    }
    const editor = event.currentTarget as HTMLInputElement | HTMLTextAreaElement;
    const nextValue = editor.value;
    this.value = nextValue;
    relayNativeEvent(this, event);
    this.emit('lr-input', Object.freeze({ value: nextValue }));
  };

  private readonly onNativeChange = (event: Event): void => {
    event.stopPropagation();
  };

  private readonly onEditorFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private readonly onEditingNodeBlur = (event: FocusEvent): void => {
    if (this.inTemplateUpdate || !this.isConnected || !this.editing || this.isRelatedTargetInside(event)) {
      event.stopPropagation();
      return;
    }
    if (!isLiveDisabled(this)) this.touched = true;
    if (this.submitsOnBlur) {
      this.commitEdit(false);
    }
    relayNativeEvent(this, event);
  };

  private readonly onEditorAreaKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || this.readonly) {
      event.stopPropagation();
      return;
    }
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.cancelEdit(true);
      return;
    }
    if (event.key !== 'Enter' || event.target !== this.editorEl) return;
    if (!this.multiline) {
      if (!event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        if (this.submitsOnEnter) this.commitEdit(true);
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      event.preventDefault();
      if (this.submitsOnEnter) this.commitEdit(true);
    }
  };

  private readonly onControlMouseDown = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private readonly onEditButtonClick = (): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    this.beginEdit(true);
  };

  private readonly onSubmitClick = (): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    this.commitEdit(true);
  };

  private readonly onCancelClick = (): void => {
    if (isLiveDisabled(this)) return;
    this.cancelEdit(true);
  };

  /** @internal */
  [SERVER_TEXTAREA_TEXT](): string {
    return this.editing && this.multiline ? safeString(this.value) : '';
  }

  override render(): TemplateResult {
    const valueText = safeString(this.value);
    const placeholderText = safeString(this.placeholder);
    const labelText = safeString(this.label);
    const hintText = safeString(this.hint);
    const errorText = safeString(this.errorText);
    const autocapitalizeText = safeString(this.autocapitalize);

    const requiredCue =
      this.required && !this.editing && !this.readonly ? this.localize('fieldRequired') : false;
    const requiredTextId = describesUnexposedRequired(requiredCue, errorText)
      ? 'editable-required'
      : '';
    const supporting = {
      presence: this.slotPresence,
      idPrefix: 'editable',
      hint: hintText,
      errorText,
      helpTextSlot: false,
      extraDescribedBy: [requiredTextId],
    };
    const { hasHint, hasError, describedBy } = formControlSupportingState(supporting);
    this.renderedSupportingError = hasError;

    const hasNamedLabel = this.slotPresence.has('label') || Boolean(normalizeLabel(labelText));
    const accessibleLabel =
      this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel);
    const editorAriaLabel =
      accessibleLabel ??
      (hasNamedLabel ? nothing : normalizeLabel(placeholderText) ?? this.localize('inputLabel'));

    const isPlaceholder = valueText.length === 0 && !this.slotPresence.has('preview');
    const displayText = valueText.length > 0 ? valueText : placeholderText;
    const hasVisiblePreviewText =
      this.slotPresence.has('preview') || Boolean(normalizeLabel(displayText));
    const groupAriaLabel = accessibleLabel ? accessibleLabel : nothing;
    const groupLabelledBy =
      accessibleLabel === undefined && hasNamedLabel ? 'editable-label' : nothing;
    const readonlyAriaLabel =
      accessibleLabel ??
      (hasNamedLabel || hasVisiblePreviewText ? nothing : this.localize('inputLabel'));
    const readonlyLabelledBy =
      accessibleLabel === undefined && hasNamedLabel ? 'editable-label' : nothing;
    const buttonPreviewAriaLabel = hasVisiblePreviewText
      ? nothing
      : accessibleLabel || this.localize('edit');

    const invalid =
      hasError ||
      (!isBarredFromValidation(this, this.internals) &&
        this.touched &&
        !this.internals.validity.valid);
    const ariaInvalid = invalid ? 'true' : 'false';
    const editorDir = valueText ? 'auto' : nothing;
    const safeRows = finiteInteger(this.rows, 3, 1, 100);
    const editLabel = this.localize('edit');
    const confirmLabel = this.localize('confirm');
    const cancelLabel = this.localize('cancel');

    const previewContent = html`<span id="editable-preview-value" part="preview-text" dir=${!isPlaceholder ? 'auto' : nothing} ?data-placeholder=${isPlaceholder}><slot name="preview">${displayText}</slot></span>`;

    const body = this.editing
      ? html`<div part="base" @keydown=${this.onEditorAreaKeyDown}>
          ${this.multiline
            ? html`<textarea
                id="editable-editor"
                part="textarea"
                dir=${editorDir}
                name=${safeString(this.name) || nothing}
                rows=${safeRows}
                placeholder=${placeholderText}
                aria-label=${editorAriaLabel}
                aria-describedby=${describedBy || nothing}
                aria-required=${this.required ? 'true' : 'false'}
                aria-invalid=${ariaInvalid}
                spellcheck=${this.spellcheck}
                autocapitalize=${autocapitalizeText || nothing}
                autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
                wrap=${this.wrap}
                .value=${live(valueText)}
                ?required=${this.required}
                ?disabled=${this.effectiveDisabled}
                ?readonly=${this.readonly}
                @input=${this.onEditorInput}
                @change=${this.onNativeChange}
                @focus=${this.onEditorFocus}
                @blur=${this.onEditingNodeBlur}
              ></textarea>`
            : html`<input
                id="editable-editor"
                part="input"
                type="text"
                dir=${editorDir}
                name=${safeString(this.name) || nothing}
                placeholder=${placeholderText}
                aria-label=${editorAriaLabel}
                aria-describedby=${describedBy || nothing}
                aria-required=${this.required ? 'true' : 'false'}
                aria-invalid=${ariaInvalid}
                spellcheck=${this.spellcheck}
                autocapitalize=${autocapitalizeText || nothing}
                autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
                .value=${live(valueText)}
                ?required=${this.required}
                ?disabled=${this.effectiveDisabled}
                ?readonly=${this.readonly}
                @input=${this.onEditorInput}
                @change=${this.onNativeChange}
                @focus=${this.onEditorFocus}
                @blur=${this.onEditingNodeBlur}
              />`}
          ${this.withControls
            ? html`<div part="controls">
                <button
                  type="button"
                  part="submit-button"
                  aria-label=${confirmLabel}
                  title=${confirmLabel}
                  ?disabled=${this.effectiveDisabled}
                  @mousedown=${this.onControlMouseDown}
                  @click=${this.onSubmitClick}
                  @blur=${this.onEditingNodeBlur}
                ><slot name="submit-icon">${checkIcon()}</slot></button>
                <button
                  type="button"
                  part="cancel-button"
                  aria-label=${cancelLabel}
                  title=${cancelLabel}
                  ?disabled=${this.effectiveDisabled}
                  @mousedown=${this.onControlMouseDown}
                  @click=${this.onCancelClick}
                  @blur=${this.onEditingNodeBlur}
                ><slot name="cancel-icon">${closeIcon()}</slot></button>
              </div>`
            : nothing}
        </div>`
      : this.readonly
        ? html`<div part="base">
            <div
              id="editable-preview"
              part="preview"
              role="textbox"
              aria-readonly="true"
              aria-multiline=${this.multiline ? 'true' : 'false'}
              aria-required=${this.required ? 'true' : 'false'}
              aria-disabled=${this.effectiveDisabled ? 'true' : 'false'}
              aria-invalid=${ariaInvalid}
              aria-label=${readonlyAriaLabel}
              aria-labelledby=${readonlyLabelledBy}
              aria-describedby=${describedBy || nothing}
              tabindex=${this.effectiveDisabled ? '-1' : '0'}
              @focus=${this.onPreviewFocus}
              @blur=${this.onPreviewBlur}
            >${previewContent}</div>
          </div>`
        : html`<div
            part="base"
            role="group"
            aria-label=${groupAriaLabel}
            aria-labelledby=${groupLabelledBy}
          >
            <button
              id="editable-preview"
              type="button"
              part="preview"
              ?disabled=${this.effectiveDisabled}
              aria-label=${buttonPreviewAriaLabel}
              aria-describedby=${describedBy || nothing}
              @click=${this.onPreviewClick}
              @dblclick=${this.onPreviewDblClick}
              @keydown=${this.onPreviewKeyDown}
              @focus=${this.onPreviewFocus}
              @blur=${this.onPreviewBlur}
            >${previewContent}</button>
            ${this.withControls
              ? html`<div part="controls">
                  <button
                    type="button"
                    part="edit-button"
                    aria-label=${editLabel}
                    title=${editLabel}
                    ?disabled=${this.effectiveDisabled}
                    @click=${this.onEditButtonClick}
                  ><slot name="edit-icon">${pencilIcon()}</slot></button>
                </div>`
              : nothing}
          </div>`;

    return html`<div part="form-control">
      <label
        id="editable-label"
        part="form-control-label"
        for=${this.editing ? 'editable-editor' : nothing}
        ?hidden=${!hasNamedLabel}
        @click=${this.onLabelClick}
      ><span part="label">${labelText}<slot name="label"></slot></span></label>
      ${body}
      ${renderFormControlHintError({
        ...supporting,
        hasHint,
        hasError,
        hint: hintText,
        errorText,
        helpTextSlot: false,
      })}
      ${requiredTextId
        ? html`<span id=${requiredTextId} hidden>${requiredCue}</span>`
        : nothing}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-editable': LyraEditable;
  }
}
