import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { SET_ANCHORED_VALIDITY, VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { collectionSupport, warnRejectedEntries, type CollectionTruncation } from '../../../internal/collection-snapshot.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { autocorrectConverter, blankNumberConverter, trueDefaultSpellcheckConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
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
import { chevronIcon, closeIcon, eyeIcon, eyeOffIcon, plusIcon } from '../../../internal/icons.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isApplyingEarlyValues, noteWrite } from '../../../internal/early-property-writes.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import {
  dispatchNativeEvent,
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import { AutocorrectState, nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  appearanceConverter,
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraAppearance,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
  type LyraSize,
} from '../../../internal/variants.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import {
  EMPTY_ROWS,
  VALUE_FORMAT_CONVERTER,
  createKeyValueRow,
  editShownValue,
  parseEnvText,
  parseSerializedValue,
  reorderKeyValueRows,
  serializeKeyValueEntries,
  shownValue,
  snapshotKeyValueEntries,
  toPublicEntries,
  toPublicEntry,
  validateKeyValueRows,
  type KeyValueRow,
  type KeyValueValidation,
  type LyraKeyValueChangeDetail,
  type LyraKeyValueEntry,
  type LyraKeyValueEntryEventDetail,
  type LyraKeyValueInputEventMap,
  type LyraKeyValueValueFormat,
} from './key-value-model.js';
import { styles } from './key-value-input.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_keyValueInputAdd, LYRA_DEFAULT_keyValueInputDuplicateKey, LYRA_DEFAULT_keyValueInputEnableKey, LYRA_DEFAULT_keyValueInputEnableRow, LYRA_DEFAULT_keyValueInputEntriesPasted, LYRA_DEFAULT_keyValueInputEntryRemoved, LYRA_DEFAULT_keyValueInputEntryRemovedNamed, LYRA_DEFAULT_keyValueInputHideValue, LYRA_DEFAULT_keyValueInputHideValueForKey, LYRA_DEFAULT_keyValueInputKeyLabel, LYRA_DEFAULT_keyValueInputKeyPlaceholder, LYRA_DEFAULT_keyValueInputLabel, LYRA_DEFAULT_keyValueInputMoveDownKey, LYRA_DEFAULT_keyValueInputMoveUpKey, LYRA_DEFAULT_keyValueInputShowValue, LYRA_DEFAULT_keyValueInputShowValueForKey, LYRA_DEFAULT_keyValueInputTooMany, LYRA_DEFAULT_keyValueInputValueForKey, LYRA_DEFAULT_keyValueInputValueLabel, LYRA_DEFAULT_keyValueInputValuePlaceholder } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_envListLimit, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_inputPatternMismatch, LYRA_DEFAULT_keyValueInputLimitReached, LYRA_DEFAULT_moveDown, LYRA_DEFAULT_moveUp, LYRA_DEFAULT_remove, LYRA_DEFAULT_removeWithContext, LYRA_DEFAULT_reorderItemMoved, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraKeyValueChangeDetail,
  LyraKeyValueEntry,
  LyraKeyValueEntryEventDetail,
  LyraKeyValueInputEventMap,
  LyraKeyValueValueFormat,
};

const KEY_VALUE_APPEARANCE = appearanceConverter('outlined');

type FocusSurface = 'key' | 'value' | 'enable' | 'secret' | 'move-up' | 'move-down' | 'remove';

const SURFACE_BY_PART: Readonly<Record<string, FocusSurface>> = Object.freeze({
  'key-input': 'key',
  'value-input': 'value',
  'enable-checkbox': 'enable',
  'secret-button': 'secret',
  'move-up-button': 'move-up',
  'move-down-button': 'move-down',
  'remove-button': 'remove',
});

const SELECTOR_BY_SURFACE: Readonly<Record<FocusSurface, string>> = Object.freeze({
  key: '[part="key-input"]',
  value: '[part="value-input"]',
  enable: '[part="enable-checkbox"]',
  secret: '[part="secret-button"]',
  'move-up': '[part="move-up-button"]',
  'move-down': '[part="move-down-button"]',
  remove: '[part="remove-button"]',
});

type PendingFocusRepair =
  | { readonly kind: 'add'; readonly index: number; readonly rowId: string; readonly keepsFocus: () => boolean }
  | {
      readonly kind: 'reorder';
      readonly repair: ComposedFocusRepairSnapshot | null;
      readonly rowId: string;
      readonly surface: FocusSurface;
    }
  | {
      readonly kind: 'delete';
      readonly repair: ComposedFocusRepairSnapshot | null;
      readonly index: number;
      readonly surface: FocusSurface;
    };

class LyraKeyValueInputBase extends LyraElement<LyraKeyValueInputEventMap> {}

/**
 * `<lr-key-value-input>` — a form-associated editable key-value pair editor for environment
 * variables, HTTP headers, MCP configuration, and metadata records.
 *
 * Supports `.env` bulk paste into an empty key input, duplicate-key and `key-pattern` validation,
 * per-row enable/disable toggles (`allow-disable`), secret masking and reveal (`allow-secret`),
 * and button + `Alt+ArrowUp`/`Alt+ArrowDown` keyboard reordering (`reorderable`).
 *
 * `entries` returns a detached, frozen snapshot of all rows (including disabled or incomplete
 * rows). `value` holds the serialized enabled non-empty-key entries in `value-format` (`'json'`
 * or `'env'`) and stays synchronously aligned with `ElementInternals` and `FormData`.
 *
 * Removing `label`, `hint`, `error-text`, `key-placeholder`, `value-placeholder`, or `key-pattern`
 * safely resets that presentation without throwing. `formResetCallback()` restores the initial
 * default value/entries, clears interaction and reveal states, and preserves any `setCustomValidity()`
 * error. Own and same-task `<fieldset disabled>` disablement synchronously block interactive
 * actions and `focus()`/`click()`.
 *
 * @customElement lr-key-value-input
 * @slot label - Custom label content.
 * @slot hint - Supporting hint text.
 * @slot error - Validation error content.
 * @slot error-text - Deprecated. Use the `error` slot, which is shown instead when both have content.
 * @event lr-input - Emitted after user edits, toggles, additions, removals, reorders, or bulk pastes.
 *   Frozen detail: `{ entries, value }`.
 * @event lr-change - Emitted when an edit commits or a row action mutates the list.
 *   Frozen detail: `{ entries, value }`.
 * @event lr-entry-add - Emitted when a row is added via the Add button or `.env` bulk paste.
 *   Frozen detail: `{ entry, index, entries, value }`.
 * @event lr-entry-remove - Emitted when a row is removed via its remove button.
 *   Frozen detail: `{ entry, index, entries, value }`.
 * @event lr-invalid - Emitted when constraint validation fails. Cancelable: `preventDefault()`
 *   also cancels the native `invalid` event and suppresses the browser validation bubble.
 * @event input - Native `InputEvent` emitted when entries change through user interaction.
 * @event change - Native `Event` emitted when an edit commits or a row action mutates the list.
 * @event focus - Native `FocusEvent` relayed once when focus enters the control from outside.
 * @event blur - Native `FocusEvent` relayed once when focus leaves the control.
 * @csspart form-control - Outer wrapper around label, field container, error, and hint.
 * @csspart form-control-label - Visible label element.
 * @csspart base - Bordered group container holding the rows list and footer.
 * @csspart rows - List container for all key-value rows.
 * @csspart row - Individual key-value row; carries `data-disabled`, `data-invalid`, and `data-readonly`.
 * @csspart enable-checkbox - Per-row enable checkbox, rendered only while `allow-disable` is set.
 * @csspart key-input - Native text input for the entry key.
 * @csspart value-input - Native text or password input for the entry value.
 * @csspart row-actions - Container for per-row action buttons.
 * @csspart secret-button - Per-row mask/reveal toggle button, rendered only while `allow-secret` is set.
 * @csspart move-up-button - Per-row move-up button, rendered only while `reorderable` is set.
 * @csspart move-down-button - Per-row move-down button, rendered only while `reorderable` is set.
 * @csspart remove-button - Per-row remove button.
 * @csspart description - Per-row description note, rendered when `entry.description` is non-empty.
 * @csspart row-error - Per-row inline validation error for duplicate keys or pattern mismatches.
 * @csspart footer - Bottom bar inside `base` holding the Add button and limit note.
 * @csspart add-button - Button that appends a new empty entry row.
 * @csspart limit - Quiet note shown when `max-entries` has been reached.
 * @csspart hint - Supporting hint text.
 * @csspart error - Validation error text.
 * @cssprop [--lr-key-value-input-fill=var(--lr-color-surface)] - Resting background of `base`.
 * @cssprop [--lr-key-value-input-border-color=var(--lr-color-border)] - Resting border color of `base`.
 * @cssprop [--lr-key-value-input-radius=var(--lr-form-control-radius)] - Corner radius of `base`.
 * @cssprop [--lr-key-value-input-padding=var(--lr-space-s)] - Inner padding of `base`.
 * @cssprop [--lr-key-value-input-gap=var(--lr-space-xs)] - Vertical gap between `rows` and `footer`.
 * @cssprop [--lr-key-value-input-row-gap=var(--lr-space-xs)] - Vertical gap between rows.
 * @cssprop [--lr-key-value-input-field-fill=var(--lr-color-surface)] - Background of key/value inputs.
 * @cssprop [--lr-key-value-input-field-border-color=var(--lr-color-border)] - Border color of key/value inputs.
 * @cssprop [--lr-key-value-input-field-radius=var(--lr-form-control-radius)] - Corner radius of key/value inputs.
 * @cssprop [--lr-key-value-input-font-family=var(--lr-font-mono)] - Font family of key/value inputs.
 * @cssprop [--lr-key-value-input-font-size=var(--lr-form-control-font-size)] - Font size of key/value inputs.
 * @cssprop [--lr-key-value-input-placeholder-color=var(--lr-color-text-quiet)] - Placeholder text color.
 * @cssprop [--lr-key-value-input-hover-border-color=var(--lr-color-brand)] - Hovered key/value input border color.
 * @cssprop [--lr-key-value-input-focus-border-color=var(--lr-color-brand)] - Focused key/value input border color.
 * @cssprop [--lr-key-value-input-invalid-border-color=var(--lr-color-danger)] - Invalid border color for `base` and conflicting key inputs.
 * @cssprop [--lr-form-control-focus-shadow=none] - Shared additive focus halo painted on focused inputs.
 * @cssprop [--lr-form-control-transition=border-color var(--lr-transition-fast)] - Opt-in transition for field borders and halos.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Shared invalid border color fallback.
 * @cssprop [--lr-form-control-required-content=' *'] - Required-field marker appended to `form-control-label`.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required-field marker color.
 * @cssprop [--lr-form-control-required-offset=0] - Inline offset before the required-field marker.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Label font size.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Label font weight.
 * @cssprop [--lr-form-control-label-color=inherit] - Label text color.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Label line height.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Label text alignment.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Label text transform.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width for `label-placement="start"`.
 * @cssprop [--lr-form-control-label-gap] - Space between label and field.
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Width below which `label-placement="start"` stacks.
 * @cssprop [--lr-form-control-height] - Shared form-control row height for inputs.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Coarse-pointer font-size floor for inputs.
 * @cssprop --lr-icon-button-bg - Resting background of inline row icon buttons.
 * @cssprop --lr-icon-button-hover-bg - Hover background of inline row icon buttons.
 * @cssprop --lr-icon-button-active-bg - Pressed background of inline row icon buttons.
 * @cssprop --lr-icon-button-border - Resting border of inline row icon buttons.
 * @cssprop --lr-icon-button-hover-border - Hover border of inline row icon buttons.
 * @cssprop --lr-icon-button-active-border - Pressed border of inline row icon buttons.
 * @cssprop --lr-icon-button-color - Resting foreground color of inline row icon buttons.
 * @cssprop --lr-icon-button-hover-color - Hover foreground color of inline row icon buttons.
 * @cssprop --lr-icon-button-active-color - Pressed foreground color of inline row icon buttons.
 * @cssprop --lr-icon-button-radius - Corner radius of inline row icon buttons.
 * @cssstate disabled - Matches while disabled directly or by an ancestor `<fieldset disabled>`.
 * @cssstate blank - Matches while no enabled non-empty-key entries exist.
 * @cssstate readonly - Matches while `readonly` is set.
 * @cssstate required - Matches while `required` is set.
 * @cssstate optional - Matches while `required` is not set.
 * @cssstate valid - Matches while constraints and custom validity are satisfied.
 * @cssstate invalid - Matches while invalid.
 * @cssstate user-valid - Matches while valid after user interaction.
 * @cssstate user-invalid - Matches while invalid after user interaction.
 * @status experimental
 * @since 38.3.0
 */
export class LyraKeyValueInput extends FormAssociated(LyraKeyValueInputBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    envListLimit: LYRA_DEFAULT_envListLimit,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    inputPatternMismatch: LYRA_DEFAULT_inputPatternMismatch,
    keyValueInputAdd: LYRA_DEFAULT_keyValueInputAdd,
    keyValueInputDuplicateKey: LYRA_DEFAULT_keyValueInputDuplicateKey,
    keyValueInputEnableKey: LYRA_DEFAULT_keyValueInputEnableKey,
    keyValueInputEnableRow: LYRA_DEFAULT_keyValueInputEnableRow,
    keyValueInputEntriesPasted: LYRA_DEFAULT_keyValueInputEntriesPasted,
    keyValueInputEntryRemoved: LYRA_DEFAULT_keyValueInputEntryRemoved,
    keyValueInputEntryRemovedNamed: LYRA_DEFAULT_keyValueInputEntryRemovedNamed,
    keyValueInputHideValue: LYRA_DEFAULT_keyValueInputHideValue,
    keyValueInputHideValueForKey: LYRA_DEFAULT_keyValueInputHideValueForKey,
    keyValueInputKeyLabel: LYRA_DEFAULT_keyValueInputKeyLabel,
    keyValueInputKeyPlaceholder: LYRA_DEFAULT_keyValueInputKeyPlaceholder,
    keyValueInputLabel: LYRA_DEFAULT_keyValueInputLabel,
    keyValueInputLimitReached: LYRA_DEFAULT_keyValueInputLimitReached,
    keyValueInputMoveDownKey: LYRA_DEFAULT_keyValueInputMoveDownKey,
    keyValueInputMoveUpKey: LYRA_DEFAULT_keyValueInputMoveUpKey,
    keyValueInputShowValue: LYRA_DEFAULT_keyValueInputShowValue,
    keyValueInputShowValueForKey: LYRA_DEFAULT_keyValueInputShowValueForKey,
    keyValueInputTooMany: LYRA_DEFAULT_keyValueInputTooMany,
    keyValueInputValueForKey: LYRA_DEFAULT_keyValueInputValueForKey,
    keyValueInputValueLabel: LYRA_DEFAULT_keyValueInputValueLabel,
    keyValueInputValuePlaceholder: LYRA_DEFAULT_keyValueInputValuePlaceholder,
    moveDown: LYRA_DEFAULT_moveDown,
    moveUp: LYRA_DEFAULT_moveUp,
    remove: LYRA_DEFAULT_remove,
    removeWithContext: LYRA_DEFAULT_removeWithContext,
    reorderItemMoved: LYRA_DEFAULT_reorderItemMoved,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override readonly collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-input',
    'lr-change',
    'lr-entry-add',
    'lr-entry-remove',
  ]);

  /** Intrinsic validator catalog for form-level validation inspection. */
  static get validators(): LyraFormValidator<LyraKeyValueInput>[] {
    return [
      currentValidityValidator(
        'required',
        'disabled',
        'readonly',
        'value',
        'allow-duplicates',
        'key-pattern',
        'max-entries',
      ),
    ];
  }

  static override styles = [LyraElement.styles, sizes, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    allowReorder: 'reorderable',
  };

  private _rows: readonly KeyValueRow[] = EMPTY_ROWS;
  private _publicEntries: readonly LyraKeyValueEntry[] = toPublicEntries(EMPTY_ROWS);
  private _defaultEntries: readonly KeyValueRow[] | null = null;
  private _valueFormat: LyraKeyValueValueFormat = 'json';
  private syncingValueFromRows = false;
  private rowCounter = 0;
  private pendingFocus?: PendingFocusRepair;
  private hadFocusBeforeUpdate = false;
  private focusedRowIndexBeforeUpdate = -1;

  @state() private revealedIds: ReadonlySet<string> = new Set();

  @query('[part="base"]') private baseEl?: HTMLElement;
  @query('[part="add-button"]') private addButtonEl?: HTMLButtonElement;

  private readonly labelId = 'kv-label';
  private readonly supportingId = 'kv';
  private readonly slotPresence = new SlotPresenceController(this, { namedOnly: true });
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly hostDescription = new HostDescriptionController(this, () => this.baseEl ?? null);

  private inputLoss?: CollectionTruncation;
  private defaultInputLoss?: CollectionTruncation;
  /** The first edit by the user accepts the entries that were kept. */
  private inputLossAccepted = false;

  private rowIdAllocator(): () => string {
    // A replacement must not inherit a previous row's reveal or focus by accident.
    const current = new Set(this._rows.map(row => row.id));
    return () => {
      let id: string;
      do { id = `${this.supportingId}-row-${++this.rowCounter}`; } while (current.has(id));
      return id;
    };
  }

  /** Detached, frozen snapshot of all editable entries. Reassign a new array to replace rows. */
  @property({ attribute: false })
  get entries(): readonly LyraKeyValueEntry[] {
    return this._publicEntries;
  }

  set entries(next: readonly LyraKeyValueEntry[]) {
    const previous = this._publicEntries;
    const captureRepair = this.captureRowDisappearanceRepair();
    let loss: CollectionTruncation | undefined;
    const rows = snapshotKeyValueEntries(
      next,
      this.rowIdAllocator(),
      Math.max(this.effectiveMaxEntries, 1_000),
      this.ownerDocument?.defaultView,
      report => { loss = report; },
      report => warnRejectedEntries(this, 'entries', report),
    );
    this.inputLoss = loss;
    this.inputLossAccepted = false;
    // The default is the first assignment; one from before the definition arrives here late.
    if (!this.hasUpdated && !this.hasAttribute('value') && (this._defaultEntries === null || isApplyingEarlyValues(this))) {
      this._defaultEntries = rows;
      this.defaultInputLoss = this.inputLoss;
    }
    this.applyRows(rows, { markDirty: this.hasUpdated, assigned: true, captureRepair, previous });
  }

  /** Serialized string of enabled non-empty-key entries synchronized with `ElementInternals` and `FormData`. */
  override get value(): string {
    return super.value;
  }

  override set value(next: string | null) {
    const text = typeof next === 'string' ? next : '';
    if (this.syncingValueFromRows) {
      super.value = text;
      return;
    }
    const captureRepair = this.captureRowDisappearanceRepair();
    let loss: CollectionTruncation | undefined;
    const parsed = parseSerializedValue(
      text,
      this._valueFormat,
      this.rowIdAllocator(),
      Math.max(this.effectiveMaxEntries, 1_000),
      this.ownerDocument?.defaultView,
      report => { loss = report; },
    );
    this.inputLoss = loss;
    this.inputLossAccepted = false;
    this._rows = parsed;
    this._publicEntries = toPublicEntries(parsed);
    this.pruneRevealedIds(parsed);
    const canonical = serializeKeyValueEntries(parsed, this._valueFormat);
    super.value = canonical;
    if (captureRepair && !parsed.some((row) => row.id === captureRepair.rowId)) {
      this.pendingFocus = {
        kind: 'delete',
        repair: captureRepair.snapshot,
        index: Math.min(captureRepair.index, Math.max(0, parsed.length - 1)),
        surface: captureRepair.surface,
      };
    }
    this.requestUpdate('entries');
  }

  /**
   * Serialization format used for `value` and form submission: `'json'` (JSON object string) or
   * `'env'` (`KEY=VALUE` lines). Invalid values normalize to `'json'`.
   * @attr value-format
   */
  @property({ attribute: 'value-format', reflect: true, converter: VALUE_FORMAT_CONVERTER })
  get valueFormat(): LyraKeyValueValueFormat {
    return this._valueFormat;
  }

  set valueFormat(next: LyraKeyValueValueFormat) {
    const previous = this._valueFormat;
    const normalized = VALUE_FORMAT_CONVERTER.normalizeReflected(this, 'value-format', next);
    if (previous === normalized) return;
    this._valueFormat = normalized;
    this.syncValueFromCurrentRows(false);
    this.requestUpdate('valueFormat', previous);
  }

  /** Allows duplicate non-empty keys among enabled rows without raising a validation error. */
  @property({ type: Boolean, reflect: true, attribute: 'allow-duplicates' }) allowDuplicates = false;

  /** Renders a per-row checkbox so individual entries can be disabled and omitted from `value`. */
  @property({ type: Boolean, reflect: true, attribute: 'allow-disable' }) allowDisable = false;

  /** Renders a per-row mask/reveal toggle button switching the value input between password and text. */
  @property({ type: Boolean, reflect: true, attribute: 'allow-secret' }) allowSecret = false;

  /** Renders per-row move up/down buttons and enables `Alt+ArrowUp`/`Alt+ArrowDown` keyboard reordering. */
  @property({ type: Boolean, reflect: true }) reorderable = false;

  /**
   * Renders per-row move up/down buttons and enables `Alt+ArrowUp`/`Alt+ArrowDown` keyboard reordering.
   * @deprecated Use `reorderable` instead.
   */
  @property({ type: Boolean, attribute: 'allow-reorder' }) allowReorder = false;

  /** Maximum number of entry rows allowed for additions, `.env` paste, and constraint validation. */
  @property({ attribute: 'max-entries', converter: blankNumberConverter(100) }) maxEntries = 100;

  /** Normalized finite integer row ceiling in `[1, 10_000]`. */
  private get effectiveMaxEntries(): number {
    return finiteInteger(this.maxEntries, 100, 1, 10_000);
  }

  /** Placeholder text for key inputs; falls back to localized "Key" when unset or removed. */
  @property({ attribute: 'key-placeholder', converter: optionalStringConverter }) keyPlaceholder?: string;

  /** Placeholder text for value inputs; falls back to localized "Value" when unset or removed. */
  @property({ attribute: 'value-placeholder', converter: optionalStringConverter }) valuePlaceholder?: string;

  /** Full-string ECMA-262 regular expression validated against each enabled entry's key. */
  @property({ attribute: 'key-pattern', converter: optionalStringConverter }) keyPattern?: string;

  /** Spelling checks in the key and value inputs; set `spellcheck="false"` for identifiers. */
  @property({ converter: trueDefaultSpellcheckConverter }) override spellcheck = true;

  /** Forwarded to the key and value inputs. Empty string leaves the browser default. */
  @property({ converter: declaredDefaultConverter('') }) override autocapitalize = '';

  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Forwarded to the key and value inputs as `autocorrect="on"|"off"`. Writes accept a boolean or
   *  `'on'`/`'off'`.
   *  @default true */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }

  /** Prevents user edits while keeping inputs focusable, selectable, and submitted with the form. */
  @property({ type: Boolean, reflect: true }) readonly = false;

  /** Visible label text rendered above or beside the field. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /**
   * Controls whether the label renders visually (`'visible'`) or is visually hidden while remaining
   * in the accessibility tree (`'hidden'`).
   * @attr label-display
   */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';

  /**
   * Label layout placement: `'top'` above the field or `'start'` in an inline-start column that
   * collapses above the field below `--lr-form-control-label-collapse-inline-size`.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';

  /** Supporting hint text rendered below the control. */
  @property({ converter: declaredDefaultConverter('') }) hint = '';

  /** External error text rendered below the control. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';

  /** SSR hint reserving the label row before slotted content is observed. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;

  /** SSR hint reserving the hint row before slotted content is observed. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;

  /** Explicit accessible name forwarded from host `aria-label`. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Visual size on the shared form-control ladder (`2xs`–`xl`, plus `small`/`medium`/`large`). */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Visual appearance treatment matching `<lr-input>` and `<lr-textarea>`. */
  @property({ reflect: true, converter: KEY_VALUE_APPEARANCE })
  appearance: LyraAppearance = 'outlined';

  override disconnectedCallback(): void {
    this.revealedIds = new Set();
    this.pendingFocus = undefined;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.hostDescription.adopted();
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    this.firstFocusableControl()?.focus(options);
  }

  override blur(): void {
    const active = shadowFocusTarget(this);
    if (isHtmlElement(active)) active.blur();
  }

  override click(): void {
    if (isLiveDisabled(this) || deferClick(this)) return;
    this.firstFocusableControl()?.click();
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.firstFocusableControl();
  }

  /** Restores default entries/value, clears interaction and reveal state, and preserves `setCustomValidity()`. */
  override formResetCallback(): void {
    this.resetEntries();
    noteWrite(this, 'entries', () => this.resetEntries());
  }

  private resetEntries(): void {
    this.revealedIds = new Set();
    this.pendingFocus = undefined;
    if (this._defaultEntries !== null && !this.hasAttribute('value')) {
      this._rows = this._defaultEntries;
      this.inputLoss = this.defaultInputLoss;
      this.inputLossAccepted = false;
      this._publicEntries = toPublicEntries(this._rows);
      const serialized = serializeKeyValueEntries(this._rows, this._valueFormat);
      this.restoreLiveValueCheckpoint({ value: serialized, dirty: false });
      this.setInteracted(false);
      this.updateValidity();
      this.syncValidityStates();
      this.requestUpdate('entries');
      return;
    }
    super.formResetCallback();
    this.updateValidity();
    this.syncValidityStates();
  }

  protected override interactionChanged(): void {
    this.syncInvalidPresentation();
  }

  protected override publishCustomStates(): void {
    super.publishCustomStates();
    setCustomState(this.internals, 'blank', this.value === '');
    setCustomState(this.internals, 'readonly', this.readonly);
    this.syncInvalidPresentation();
  }

  protected override get validityFollowsRender(): boolean {
    return false;
  }

  protected override updateValidity(): void {
    if (isBarredFromValidation(this, this.internals)) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    const validation = this.currentValidation();
    if (this.required && !validation.hasActiveEntry) {
      this[SET_ANCHORED_VALIDITY]({ valueMissing: true }, () => this.localize('fieldRequired'));
      return;
    }
    if (this.inputLoss && !this.inputLossAccepted) {
      this[SET_ANCHORED_VALIDITY]({ badInput: true }, () => this.localize('valueInvalid'));
      return;
    }
    if (validation.overLimit) {
      const max = this.effectiveMaxEntries;
      this[SET_ANCHORED_VALIDITY]({ rangeOverflow: true }, () =>
        this.localize('keyValueInputTooMany', undefined, {
          count: this.formatLocaleNumber(max),
          pluralCount: max,
        }),
      );
      return;
    }
    if (validation.firstDuplicateKey !== null) {
      const duplicateKey = validation.firstDuplicateKey;
      this[SET_ANCHORED_VALIDITY]({ badInput: true }, () =>
        this.localize('keyValueInputDuplicateKey', undefined, { key: duplicateKey }),
      );
      return;
    }
    if (validation.patternMismatchRowIds.size > 0) {
      this[SET_ANCHORED_VALIDITY]({ patternMismatch: true }, () =>
        this.localize('inputPatternMismatch'),
      );
      return;
    }
    this[SET_ANCHORED_VALIDITY]({});
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('allowSecret') && !this.allowSecret && this.revealedIds.size > 0) {
      this.revealedIds = new Set();
    }
    if (changed.has('defaultValue') && this.hasAttribute('value')) {
      this._defaultEntries = null;
    }
  }

  protected override update(changed: PropertyValues): void {
    const activeBefore = shadowFocusTarget(this);
    this.hadFocusBeforeUpdate = activeBefore !== null && composedContains(this, activeBefore);
    this.focusedRowIndexBeforeUpdate = this.hadFocusBeforeUpdate
      ? (this.focusedRowPosition()?.index ?? -1)
      : -1;
    super.update(changed);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (
      changed.has('allowDuplicates') ||
      changed.has('keyPattern') ||
      changed.has('maxEntries') ||
      changed.has('readonly')
    ) {
      this.updateValidity();
    }
    this.syncInvalidPresentation();
    this.applyPendingFocusRepair();
    const hadFocus = this.hadFocusBeforeUpdate;
    const focusedIndex = this.focusedRowIndexBeforeUpdate;
    this.hadFocusBeforeUpdate = false;
    this.focusedRowIndexBeforeUpdate = -1;
    if (hadFocus && !isLiveDisabled(this)) {
      const clampedIndex = this._rows.length > 0 && focusedIndex >= 0
        ? Math.min(focusedIndex, this._rows.length - 1)
        : -1;
      const fallback = clampedIndex >= 0
        ? this.rowControlFor(clampedIndex, 'key') ?? this.firstFocusableControl()
        : this.firstFocusableControl();
      restoreComposedFocus(this, true, fallback);
    }
  }

  private currentValidation(): KeyValueValidation {
    return validateKeyValueRows(this._rows, {
      allowDuplicates: this.allowDuplicates,
      keyPattern: typeof this.keyPattern === 'string' ? this.keyPattern : undefined,
      maxEntries: this.effectiveMaxEntries,
    });
  }

  private syncInvalidPresentation(): void {
    if (!this.hasUpdated) return;
    const invalid =
      !isBarredFromValidation(this, this.internals) &&
      this.hasInteracted &&
      !this.internals.validity.valid;
    this.toggleAttribute('data-invalid', invalid);
  }

  private firstFocusableControl(): HTMLElement | null {
    const firstInput = this.renderRoot?.querySelector<HTMLElement>(
      '[part="key-input"]:not(:disabled), [part="value-input"]:not(:disabled), [part="add-button"]:not(:disabled)',
    );
    return firstInput ?? this.addButtonEl ?? null;
  }

  private rowControlFor(rowIndex: number, surface: FocusSurface): HTMLElement | null {
    const rowEl = this.renderRoot?.querySelectorAll<HTMLElement>('[part="row"]')[rowIndex];
    return rowEl?.querySelector<HTMLElement>(SELECTOR_BY_SURFACE[surface]) ?? null;
  }

  private focusedRowPosition(): { readonly index: number; readonly surface: FocusSurface } | null {
    const active = shadowFocusTarget(this);
    if (!isHtmlElement(active) || !this.renderRoot) return null;
    const rowEl = active.closest<HTMLElement>('[part="row"]');
    if (!rowEl) return null;
    const index = [...this.renderRoot.querySelectorAll<HTMLElement>('[part="row"]')].indexOf(rowEl);
    const surface = SURFACE_BY_PART[active.getAttribute('part') ?? ''] ?? 'key';
    return { index, surface };
  }

  private captureRowDisappearanceRepair(): {
    readonly index: number;
    readonly rowId: string;
    readonly surface: FocusSurface;
    readonly previousCount: number;
    readonly snapshot: ComposedFocusRepairSnapshot;
  } | null {
    const focused = this.focusedRowPosition();
    if (!focused) return null;
    const rowId = this._rows[focused.index]?.id ?? '';
    const snapshot = captureComposedFocusRepair(this, () => this.addButtonEl ?? this.firstFocusableControl());
    if (!snapshot) return null;
    return { ...focused, rowId, previousCount: this._rows.length, snapshot };
  }

  private applyPendingFocusRepair(): void {
    const pending = this.pendingFocus;
    if (!pending) return;
    this.pendingFocus = undefined;

    if (pending.kind === 'add') {
      if (pending.keepsFocus() && this._rows[pending.index]?.id === pending.rowId) {
        this.rowControlFor(pending.index, 'key')?.focus();
      }
      return;
    }

    if (!pending.repair) return;

    if (pending.kind === 'reorder') {
      const targetIndex = this._rows.findIndex((row) => row.id === pending.rowId);
      if (targetIndex < 0) return;
      const preferred = this.rowControlFor(targetIndex, pending.surface);
      const fallbackMove = pending.surface === 'move-up'
        ? this.rowControlFor(targetIndex, 'move-down')
        : pending.surface === 'move-down'
          ? this.rowControlFor(targetIndex, 'move-up')
          : null;
      applyComposedFocusRepair(pending.repair, [
        preferred,
        fallbackMove,
        this.rowControlFor(targetIndex, 'key'),
        this.addButtonEl,
      ]);
      return;
    }

    const clampedIndex = this._rows.length > 0 ? Math.min(pending.index, this._rows.length - 1) : -1;
    const candidates: (HTMLElement | null | undefined)[] = clampedIndex >= 0
      ? [
          this.rowControlFor(clampedIndex, pending.surface),
          this.rowControlFor(clampedIndex, 'key'),
          this.rowControlFor(clampedIndex, 'remove'),
          this.addButtonEl,
        ]
      : [this.addButtonEl];
    applyComposedFocusRepair(pending.repair, candidates);
  }

  private pruneRevealedIds(rows: readonly KeyValueRow[]): void {
    if (this.revealedIds.size === 0) return;
    const validIds = new Set(rows.map((row) => row.id));
    let changed = false;
    const next = new Set<string>();
    for (const id of this.revealedIds) {
      if (validIds.has(id)) next.add(id);
      else changed = true;
    }
    if (changed) this.revealedIds = next;
  }

  private syncValueFromCurrentRows(markDirty: boolean): void {
    const serialized = serializeKeyValueEntries(this._rows, this._valueFormat);
    if (!markDirty) {
      const checkpoint = this.captureLiveValueCheckpoint();
      this.restoreLiveValueCheckpoint({ value: serialized, dirty: checkpoint.dirty });
      return;
    }
    this.syncingValueFromRows = true;
    try {
      this.value = serialized;
    } finally {
      this.syncingValueFromRows = false;
    }
  }

  private applyRows(
    rows: readonly KeyValueRow[],
    options: {
      readonly markDirty: boolean;
      readonly assigned?: boolean;
      readonly captureRepair?: ReturnType<LyraKeyValueInput['captureRowDisappearanceRepair']>;
      readonly previous?: readonly LyraKeyValueEntry[];
    },
  ): void {
    const previous = options.previous ?? this._publicEntries;
    this._rows = rows;
    if (!options.assigned) this.inputLossAccepted = true;
    this._publicEntries = toPublicEntries(rows);
    this.pruneRevealedIds(rows);
    this.syncValueFromCurrentRows(options.markDirty);
    if (options.captureRepair && !rows.some((row) => row.id === options.captureRepair!.rowId)) {
      this.pendingFocus = {
        kind: 'delete',
        repair: options.captureRepair.snapshot,
        index: Math.min(options.captureRepair.index, Math.max(0, rows.length - 1)),
        surface: options.captureRepair.surface,
      };
    }
    this.requestUpdate('entries', previous);
  }

  private changeDetail(): LyraKeyValueChangeDetail {
    return Object.freeze({
      entries: this._publicEntries,
      value: this.value,
    });
  }

  private entryEventDetail(entry: KeyValueRow, index: number): LyraKeyValueEntryEventDetail {
    return Object.freeze({
      entry: toPublicEntry(entry),
      index,
      entries: this._publicEntries,
      value: this.value,
    });
  }

  private emitMutationEvents(options: { readonly commit: boolean; readonly nativeEvent?: Event }): void {
    const detail = this.changeDetail();
    if (options.nativeEvent) {
      relayNativeEvent(this, options.nativeEvent);
    } else {
      dispatchNativeInputEvent(this);
    }
    this.emit('lr-input', detail);
    if (options.commit) {
      if (!options.nativeEvent) dispatchNativeEvent(this, 'change');
      this.emit('lr-change', detail);
    }
  }

  private onLabelClick = (): void => {
    if (isLiveDisabled(this)) return;
    this.focus();
  };

  private onControlFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    const related = event.relatedTarget;
    if (isElementNode(related) && composedContains(this, related)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onControlBlur = (event: FocusEvent): void => {
    const related = event.relatedTarget;
    if (isElementNode(related) && composedContains(this, related)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onKeyInput(index: number, event: InputEvent): void {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    const row = this._rows[index];
    if (!row || this.readonly || row.readonly) return;
    const input = event.currentTarget as HTMLInputElement;
    const nextRows = [...this._rows];
    nextRows[index] = createKeyValueRow(row.id, { ...row, key: input.value });
    this.applyRows(Object.freeze(nextRows), { markDirty: true });
    this.emitMutationEvents({ commit: false, nativeEvent: event });
  }

  /** Whether the edit in progress replaces everything the value field shows, line breaks included. */
  private replacesValue = false;

  private onValueBeforeInput = (event: InputEvent): void => {
    const input = event.currentTarget as HTMLInputElement;
    // Undo and a drop from elsewhere do not replace the selected text.
    this.replacesValue = !/^history|^insertFromDrop$/.test(event.inputType) &&
      input.selectionStart === 0 && input.selectionEnd === input.value.length;
  };

  private onValueInput(index: number, event: InputEvent): void {
    const { replacesValue } = this;
    this.replacesValue = false;
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    const row = this._rows[index];
    if (!row || this.readonly || row.readonly) return;
    const input = event.currentTarget as HTMLInputElement;
    const nextRows = [...this._rows];
    nextRows[index] = createKeyValueRow(row.id, { ...row, value: replacesValue ? input.value : editShownValue(row.value, input.value) });
    this.applyRows(Object.freeze(nextRows), { markDirty: true });
    this.emitMutationEvents({ commit: false, nativeEvent: event });
  }

  private onFieldChange(index: number, field: 'key' | 'value', event: Event): void {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    const row = this._rows[index];
    if (row && !this.readonly && !row.readonly) {
      const input = event.currentTarget as HTMLInputElement;
      const next = field === 'value' ? editShownValue(row.value, input.value) : input.value;
      if (row[field] !== next) {
        const nextRows = [...this._rows];
        nextRows[index] = createKeyValueRow(row.id, { ...row, [field]: next });
        this.applyRows(Object.freeze(nextRows), { markDirty: true });
      }
    }
    relayNativeEvent(this, event);
    this.emit('lr-change', this.changeDetail());
  }

  private onKeyPaste(index: number, event: ClipboardEvent): void {
    if (event.defaultPrevented || isLiveDisabled(this) || this.readonly) return;
    const row = this._rows[index];
    if (!row || row.readonly || row.key.trim().length > 0) return;
    const pasted = event.clipboardData?.getData('text/plain') ?? '';
    if (!/[\r\n]/.test(pasted)) return;

    const max = this.effectiveMaxEntries;
    const replaceCurrent = row.value.length === 0;
    const capacity = replaceCurrent ? max - this._rows.length + 1 : max - this._rows.length;
    if (capacity <= 0) return;

    let omitted = 0;
    const pairs = parseEnvText(pasted, capacity, (loss) => { omitted = loss.source - loss.retained; });
    if (pairs.length === 0) return;

    event.preventDefault();
    const allocateRowId = this.rowIdAllocator();
    const inserted = pairs.map((pair, offset) =>
      createKeyValueRow(replaceCurrent && offset === 0 ? row.id : allocateRowId(), pair),
    );
    const nextRows = [...this._rows];
    const insertStart = replaceCurrent ? index : index + 1;
    nextRows.splice(insertStart, replaceCurrent ? 1 : 0, ...inserted);
    if (omitted > 0) this.inputLoss = { kept: 'oldest', retained: nextRows.length, source: nextRows.length + omitted };
    this.applyRows(Object.freeze(nextRows), { markDirty: true });

    inserted.forEach((entry, offset) => {
      this.emit('lr-entry-add', this.entryEventDetail(entry, insertStart + offset));
    });
    this.emitMutationEvents({ commit: true });
    this.announcements.announcePolite(
      this.localize('keyValueInputEntriesPasted', undefined, {
        count: this.formatLocaleNumber(inserted.length),
        pluralCount: inserted.length,
      }),
    );
  }

  private onToggleEnabled(index: number, event: Event): void {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    const row = this._rows[index];
    if (!row || this.readonly || row.readonly) return;
    const checkbox = event.currentTarget as HTMLInputElement;
    const nextRows = [...this._rows];
    nextRows[index] = createKeyValueRow(row.id, { ...row, enabled: checkbox.checked });
    this.applyRows(Object.freeze(nextRows), { markDirty: true });
    event.stopPropagation();
    this.emitMutationEvents({ commit: true });
  }

  private onToggleSecret(index: number): void {
    if (isLiveDisabled(this) || !this.allowSecret) return;
    const row = this._rows[index];
    if (!row) return;
    if (row.secret) {
      const next = new Set(this.revealedIds);
      if (next.has(row.id)) next.delete(row.id);
      else next.add(row.id);
      this.revealedIds = next;
      return;
    }
    if (this.readonly || row.readonly) return;
    const nextRows = [...this._rows];
    nextRows[index] = createKeyValueRow(row.id, { ...row, secret: true });
    this.applyRows(Object.freeze(nextRows), { markDirty: true });
    this.emitMutationEvents({ commit: true });
  }

  private onMoveRow(index: number, delta: -1 | 1, viaKeyboard = false): void {
    if (isLiveDisabled(this) || this.readonly || !this.reorderable) return;
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= this._rows.length) return;
    const movedRow = this._rows[index]!;
    const focused = this.focusedRowPosition();
    const surface: FocusSurface = viaKeyboard
      ? (focused?.surface ?? 'key')
      : delta < 0
        ? 'move-up'
        : 'move-down';
    const repair = captureComposedFocusRepair(this, () => this.addButtonEl ?? this.firstFocusableControl());
    const nextRows = reorderKeyValueRows(this._rows, index, targetIndex);
    this.pendingFocus = {
      kind: 'reorder',
      repair,
      rowId: movedRow.id,
      surface,
    };
    this.applyRows(nextRows, { markDirty: true });
    this.emitMutationEvents({ commit: true });
    this.announcements.announcePolite(
      this.localize('reorderItemMoved', undefined, {
        index: this.formatLocaleNumber(targetIndex + 1),
        total: this.formatLocaleNumber(nextRows.length),
      }),
    );
  }

  private onRowKeyDown(index: number, event: KeyboardEvent): void {
    if (event.defaultPrevented || isLiveDisabled(this) || this.readonly || !this.reorderable) return;
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
    if (event.key === 'ArrowUp') {
      if (index > 0) {
        event.preventDefault();
        this.onMoveRow(index, -1, true);
      }
    } else if (event.key === 'ArrowDown') {
      if (index < this._rows.length - 1) {
        event.preventDefault();
        this.onMoveRow(index, 1, true);
      }
    }
  }

  private onRemoveRow(index: number): void {
    if (isLiveDisabled(this) || this.readonly) return;
    const row = this._rows[index];
    if (!row || row.readonly) return;
    const repair = captureComposedFocusRepair(this, () => this.addButtonEl ?? this.firstFocusableControl());
    const nextRows = [...this._rows];
    nextRows.splice(index, 1);
    this.pendingFocus = {
      kind: 'delete',
      repair,
      index: Math.min(index, Math.max(0, nextRows.length - 1)),
      surface: 'remove',
    };
    this.applyRows(Object.freeze(nextRows), { markDirty: true });
    this.emit('lr-entry-remove', this.entryEventDetail(row, index));
    this.emitMutationEvents({ commit: true });
    this.announcements.announcePolite(
      row.key.trim().length > 0
        ? this.localize('keyValueInputEntryRemovedNamed', undefined, { key: row.key })
        : this.localize('keyValueInputEntryRemoved'),
    );
  }

  private onAddRow = (): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    if (this._rows.length >= this.effectiveMaxEntries) return;
    const allocateRowId = this.rowIdAllocator();
    const row = createKeyValueRow(allocateRowId());
    const nextIndex = this._rows.length;
    const nextRows = Object.freeze([...this._rows, row]);
    this.pendingFocus = { kind: 'add', index: nextIndex, rowId: row.id, keepsFocus: captureFocusContinuity(this) };
    this.applyRows(nextRows, { markDirty: true });
    this.emit('lr-entry-add', this.entryEventDetail(row, nextIndex));
    this.emitMutationEvents({ commit: true });
  };

  private renderRow(
    row: KeyValueRow,
    index: number,
    validation: KeyValueValidation,
    disabled: boolean,
  ): TemplateResult {
    const rowNum = this.formatLocaleNumber(index + 1);
    const trimmedKey = row.key.trim();
    const rowReadonly = this.readonly || row.readonly;
    const isDuplicate = !disabled && !this.readonly && validation.duplicateRowIds.has(row.id);
    const isPatternMismatch = !disabled && !this.readonly && validation.patternMismatchRowIds.has(row.id);
    const rowErrorMessage = isDuplicate
      ? this.localize('keyValueInputDuplicateKey', undefined, { key: row.key })
      : isPatternMismatch
        ? this.localize('inputPatternMismatch')
        : '';
    const rowErrorId = `${row.id}-error`;
    const rowDescId = `${row.id}-desc`;
    const keyDescribedBy = [
      rowErrorMessage ? rowErrorId : '',
      row.description ? rowDescId : '',
    ].filter(Boolean).join(' ') || undefined;
    const valueDescribedBy = row.description ? rowDescId : undefined;

    const keyPlaceholder = typeof this.keyPlaceholder === 'string'
      ? this.keyPlaceholder
      : this.localize('keyValueInputKeyPlaceholder');
    const valuePlaceholder = typeof this.valuePlaceholder === 'string'
      ? this.valuePlaceholder
      : this.localize('keyValueInputValuePlaceholder');

    const isMasked = row.secret && !this.revealedIds.has(row.id);
    const isRevealed = row.secret && this.revealedIds.has(row.id);
    const secretLabel = this.allowSecret
      ? isMasked
        ? trimmedKey
          ? this.localize('keyValueInputShowValueForKey', undefined, { key: trimmedKey })
          : this.localize('keyValueInputShowValue')
        : trimmedKey
          ? this.localize('keyValueInputHideValueForKey', undefined, { key: trimmedKey })
          : this.localize('keyValueInputHideValue')
      : '';
    const secretDisabled = disabled || (!row.secret && rowReadonly);

    const moveUpLabel = this.reorderable
      ? trimmedKey
        ? this.localize('keyValueInputMoveUpKey', undefined, { key: trimmedKey })
        : this.localize('moveUp')
      : '';
    const moveDownLabel = this.reorderable
      ? trimmedKey
        ? this.localize('keyValueInputMoveDownKey', undefined, { key: trimmedKey })
        : this.localize('moveDown')
      : '';
    const removeLabel = trimmedKey
      ? this.localize('removeWithContext', undefined, { label: trimmedKey })
      : this.localize('remove');

    return html`
      <div
        part="row"
        role="listitem"
        ?data-disabled=${!row.enabled}
        ?data-invalid=${rowErrorMessage.length > 0}
        ?data-readonly=${rowReadonly}
        @keydown=${(event: KeyboardEvent) => this.onRowKeyDown(index, event)}
      >
        ${this.allowDisable
          ? html`
              <label class="enable-cell" ?data-disabled=${disabled || rowReadonly}>
                <input
                  part="enable-checkbox"
                  type="checkbox"
                  aria-label=${trimmedKey
                    ? this.localize('keyValueInputEnableKey', undefined, { key: trimmedKey })
                    : this.localize('keyValueInputEnableRow', undefined, { index: rowNum })}
                  .checked=${liveBooleanProperty(row.enabled)}
                  ?disabled=${disabled || rowReadonly}
                  @input=${(event: Event) => event.stopPropagation()}
                  @change=${(event: Event) => this.onToggleEnabled(index, event)}
                  @focus=${this.onControlFocus}
                  @blur=${this.onControlBlur}
                />
              </label>
            `
          : nothing}
        <input
          part="key-input"
          type="text"
          dir=${row.key ? 'auto' : nothing}
          placeholder=${keyPlaceholder}
          spellcheck=${this.spellcheck ? nothing : 'false'}
          autocapitalize=${this.autocapitalize || nothing}
          autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
          aria-label=${this.localize('keyValueInputKeyLabel', undefined, { index: rowNum })}
          aria-invalid=${rowErrorMessage ? 'true' : 'false'}
          aria-describedby=${keyDescribedBy ?? nothing}
          .value=${live(row.key)}
          ?disabled=${disabled}
          ?readonly=${rowReadonly}
          @input=${(event: InputEvent) => this.onKeyInput(index, event)}
          @change=${(event: Event) => this.onFieldChange(index, 'key', event)}
          @paste=${(event: ClipboardEvent) => this.onKeyPaste(index, event)}
          @focus=${this.onControlFocus}
          @blur=${this.onControlBlur}
        />
        <input
          part="value-input"
          type=${isMasked ? 'password' : 'text'}
          dir=${row.value ? 'auto' : nothing}
          placeholder=${valuePlaceholder}
          spellcheck=${this.spellcheck ? nothing : 'false'}
          autocapitalize=${this.autocapitalize || nothing}
          autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
          aria-label=${trimmedKey
            ? this.localize('keyValueInputValueForKey', undefined, { key: trimmedKey })
            : this.localize('keyValueInputValueLabel', undefined, { index: rowNum })}
          aria-describedby=${valueDescribedBy ?? nothing}
          .value=${live(shownValue(row.value))}
          ?disabled=${disabled}
          ?readonly=${rowReadonly}
          @beforeinput=${this.onValueBeforeInput}
          @input=${(event: InputEvent) => this.onValueInput(index, event)}
          @change=${(event: Event) => this.onFieldChange(index, 'value', event)}
          @focus=${this.onControlFocus}
          @blur=${this.onControlBlur}
        />
        <div part="row-actions">
          ${this.allowSecret
            ? html`
                <button
                  part="secret-button"
                  type="button"
                  aria-label=${secretLabel}
                  aria-pressed=${isRevealed ? 'true' : 'false'}
                  ?disabled=${secretDisabled}
                  @click=${() => this.onToggleSecret(index)}
                  @focus=${this.onControlFocus}
                  @blur=${this.onControlBlur}
                >
                  ${isMasked ? eyeIcon() : eyeOffIcon()}
                </button>
              `
            : nothing}
          ${this.reorderable
            ? html`
                <button
                  part="move-up-button"
                  type="button"
                  aria-label=${moveUpLabel}
                  ?disabled=${disabled || this.readonly || index === 0}
                  @click=${() => this.onMoveRow(index, -1)}
                  @focus=${this.onControlFocus}
                  @blur=${this.onControlBlur}
                >
                  <span class="move-up-icon" aria-hidden="true">${chevronIcon()}</span>
                </button>
                <button
                  part="move-down-button"
                  type="button"
                  aria-label=${moveDownLabel}
                  ?disabled=${disabled || this.readonly || index === this._rows.length - 1}
                  @click=${() => this.onMoveRow(index, 1)}
                  @focus=${this.onControlFocus}
                  @blur=${this.onControlBlur}
                >
                  <span class="move-down-icon" aria-hidden="true">${chevronIcon()}</span>
                </button>
              `
            : nothing}
          <button
            part="remove-button"
            type="button"
            aria-label=${removeLabel}
            ?disabled=${disabled || rowReadonly}
            @click=${() => this.onRemoveRow(index)}
            @focus=${this.onControlFocus}
            @blur=${this.onControlBlur}
          >
            ${closeIcon()}
          </button>
        </div>
        ${row.description || rowErrorMessage
          ? html`
              <div class="row-meta">
                ${rowErrorMessage
                  ? html`<p id=${rowErrorId} part="row-error">${rowErrorMessage}</p>`
                  : nothing}
                ${row.description
                  ? html`<p id=${rowDescId} part="description">${row.description}</p>`
                  : nothing}
              </div>
            `
          : nothing}
      </div>
    `;
  }

  override render(): TemplateResult {
    const labelText = typeof this.label === 'string' ? this.label : '';
    const hintText = typeof this.hint === 'string' ? this.hint : '';
    const errorText = typeof this.errorText === 'string' ? this.errorText : '';

    const hasNamedLabel = this.slotPresence.has('label') || Boolean(normalizeLabel(labelText));
    const hasLabel = hasNamedLabel || this.withLabel;
    const requiredCue = this.required ? this.localize('fieldRequired') : false;
    const requiredTextId = describesUnexposedRequired(requiredCue, errorText)
      ? `${this.supportingId}-required`
      : '';
    const supporting = formControlSupportingState({
      errorTextSlot: true,
      presence: this.slotPresence,
      idPrefix: this.supportingId,
      hint: hintText,
      errorText,
      withHint: this.withHint,
      helpTextSlot: false,
      extraDescribedBy: [requiredTextId],
    });
    const describedBy = supporting.describedBy;

    const hostLabel = hostAriaLabel(this);
    const explicitAriaLabel = hostLabel === '' ? '' : normalizeLabel(hostLabel);
    const groupAriaLabel = explicitAriaLabel ?? (hasNamedLabel ? undefined : this.localize('keyValueInputLabel'));
    const groupAriaLabelledBy = explicitAriaLabel === undefined && hasNamedLabel ? this.labelId : undefined;

    const disabled = this.effectiveDisabled;
    const max = this.effectiveMaxEntries;
    const atLimit = this._rows.length >= max;
    const validation = this.currentValidation();

    return html`
      <div part="form-control">
        <div
          id=${this.labelId}
          part="form-control-label"
          ?hidden=${!hasLabel}
          @click=${this.onLabelClick}
        >${labelText}<slot name="label"></slot></div>
        <div
          part="base"
          role="group"
          aria-label=${groupAriaLabel ?? nothing}
          aria-labelledby=${groupAriaLabelledBy ?? nothing}
          aria-describedby=${describedBy ?? nothing}
        >
          ${this._rows.length > 0
            ? html`
                <div part="rows" role="list">
                  ${repeat(
                    this._rows,
                    (row) => row.id,
                    (row, index) => this.renderRow(row, index, validation, disabled),
                  )}
                </div>
              `
            : nothing}
          <div part="footer">
            <button
              part="add-button"
              type="button"
              ?disabled=${disabled || this.readonly || atLimit}
              @click=${this.onAddRow}
              @focus=${this.onControlFocus}
              @blur=${this.onControlBlur}
            >
              ${plusIcon()}
              <span>${this.localize('keyValueInputAdd')}</span>
            </button>
            ${this.inputLoss
              ? html`<p part="limit" role="note">${this.localize('envListLimit', undefined, {
                  count: this.formatLocaleNumber(this.inputLoss.retained),
                  omitted: this.formatLocaleNumber(this.inputLoss.source - this.inputLoss.retained),
                })}</p>`
              : atLimit
                ? html`<p part="limit">${this.localize('keyValueInputLimitReached', undefined, {
                    max: this.formatLocaleNumber(max),
                  })}</p>`
                : nothing}
          </div>
        </div>
        ${renderFormControlHintError({
          errorTextSlot: !this.slotPresence.hasResolved('error'),
          idPrefix: this.supportingId,
          hint: hintText,
          errorText,
          hasHint: supporting.hasHint,
          hasError: supporting.hasError,
          helpTextSlot: false,
        })}
        ${requiredTextId
          ? html`<span id=${requiredTextId} hidden>${requiredCue}</span>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-key-value-input': LyraKeyValueInput;
  }
}
