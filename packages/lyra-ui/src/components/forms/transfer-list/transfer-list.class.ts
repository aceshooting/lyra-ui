import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import {
  reflectTrueDefaultBoolean,
  trueDefaultBooleanConverter,
  declaredDefaultConverter,
} from '../../../internal/converters.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import {
  FormAssociated,
  createStringArrayFormDataState,
  isBarredFromValidation,
  isLiveDisabled,
  readStringArrayFormDataState,
  type FormValueAdapter,
} from '../../../internal/form-associated.js';
import {
  describesUnexposedRequired,
  formControlSupportingState,
  renderFormControlHintError,
} from '../../../internal/form-control-template.js';
import { createInputMemo } from '../../../internal/input-memo.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import {
  acquireNativeControlDescription,
  type NativeControlDescriptionLease,
} from '../../../internal/native-control-description.js';
import {
  dispatchNativeEvent,
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { revealRow } from '../../../internal/reveal-row.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  labelDisplayConverter,
  labelPlacementConverter,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
} from '../../../internal/variants.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import {
  DEFAULT_VIEWPORT_HEIGHT,
  EMPTY_TRANSFER_CATALOG,
  EMPTY_TRANSFER_VALUES,
  TRANSFER_LIST_MAX_VALUES,
  VIRTUAL_ROW_HEIGHT,
  applyRangeSelection,
  canReorderSelectedValues,
  computeScrollTopForIndex,
  computeSelectAllState,
  computeVirtualWindow,
  filterTransferItems,
  findNextEnabledIndex,
  normalizeTransferItems,
  normalizeTransferValues,
  parseTransferValueAttribute,
  partitionTransferItems,
  reorderSelectedValues,
  transferValues,
  type LyraTransferDirection,
  type LyraTransferEventDetail,
  type LyraTransferItem,
  type LyraTransferValueDetail,
  type NormalizedTransferItem,
  type TransferCatalog,
  type TransferPaneId,
} from './transfer-list-model.js';
import { renderItemLimit } from '../../../internal/item-limit-notice.js';
import { renderTransferActions, renderTransferPane } from './transfer-list-render.js';
import { styles } from './transfer-list.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_checkboxGroupRequired, LYRA_DEFAULT_transferListActions, LYRA_DEFAULT_transferListAvailable, LYRA_DEFAULT_transferListCountSelected, LYRA_DEFAULT_transferListLabel, LYRA_DEFAULT_transferListMoveAll, LYRA_DEFAULT_transferListMoveSelected, LYRA_DEFAULT_transferListMoved, LYRA_DEFAULT_transferListReorderActions, LYRA_DEFAULT_transferListReordered, LYRA_DEFAULT_transferListSearchAvailable, LYRA_DEFAULT_transferListSearchPlaceholder, LYRA_DEFAULT_transferListSearchSelected, LYRA_DEFAULT_transferListSelectAllAvailable, LYRA_DEFAULT_transferListSelectAllSelected, LYRA_DEFAULT_transferListSelected } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_moveDown, LYRA_DEFAULT_moveUp, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_reorderItemMoved, LYRA_DEFAULT_toolParamMaxItems, LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraTransferDirection,
  LyraTransferEventDetail,
  LyraTransferItem,
  LyraTransferValueDetail,
};

/** Events dispatched by `<lr-transfer-list>`. */
export interface LyraTransferListEventMap {
  'lr-input': CustomEvent<LyraTransferValueDetail>;
  'lr-change': CustomEvent<LyraTransferValueDetail>;
  'lr-transfer': CustomEvent<LyraTransferEventDetail>;
  'lr-invalid': CustomEvent<null>;
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
}

const EMPTY_CHECKED_SET: ReadonlySet<string> = new Set<string>();

const transferListFormValueAdapter: FormValueAdapter<readonly string[]> = {
  empty: EMPTY_TRANSFER_VALUES,
  toFormValue: () => null,
  isEmpty: (values) => values.length === 0,
  fromAttribute: parseTransferValueAttribute,
  toAttribute: (values) => (values.length > 0 ? values.join(',') : null),
  fromFormState: (state) => {
    const entries = readStringArrayFormDataState(state);
    return entries.length > 0 ? normalizeTransferValues(entries) : EMPTY_TRANSFER_VALUES;
  },
};

function safeString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

class LyraTransferListBase extends LyraElement<LyraTransferListEventMap> {}

/**
 * `<lr-transfer-list>` — a form-associated dual-pane shuttle transfer picker for assigning items
 * between Available and Selected lists. Supports built-in windowed rendering for panes with more
 * than 100 items, per-pane search filtering, select-all/none checkboxes, Shift+Click range select,
 * keyboard navigation, optional target-pane reordering, multi-entry `FormData` submission, RTL
 * directional mirroring, and narrow container vertical stacking.
 *
 * @customElement lr-transfer-list
 * @summary Form-associated dual-pane shuttle transfer picker with windowed rendering and search.
 * @attr value - Comma-separated reset default values.
 * @slot label - Custom label content.
 * @slot hint - Supporting hint text.
 * @slot error - Custom validation error content.
 * @slot error-text - Deprecated. Use the `error` slot, which is shown instead when both have content.
 * @event lr-input - Fired on user selection or reorder changes with `{ value }`.
 * @event lr-change - Fired after `lr-input` on user selection or reorder changes with `{ value }`.
 * @event lr-transfer - Fired when items move between panes with `{ direction, moved, value }`.
 * @event lr-invalid - Cancelable event fired when constraint validation fails.
 * @event input - Native `InputEvent` dispatched on user selection or reorder changes.
 * @event change - Native `Event` dispatched on user selection or reorder changes.
 * @event focus - Relayed when focus enters the control from outside.
 * @event blur - Relayed when focus leaves the control to outside.
 * @cssstate disabled - Matches while disabled directly or via an ancestor `<fieldset disabled>`.
 * @cssstate readonly - Matches while `readonly` is set.
 * @cssstate blank - Matches while no items are selected.
 * @cssstate required - Matches while `required` is set.
 * @cssstate optional - Matches while `required` is not set.
 * @cssstate valid - Matches while constraint validation succeeds.
 * @cssstate invalid - Matches while constraint validation fails.
 * @cssstate user-valid - Matches `valid` after user interaction.
 * @cssstate user-invalid - Matches `invalid` after user interaction.
 * @csspart form-control - Outer wrapper containing label, shuttle grid, error, and hint.
 * @csspart form-control-label - The visible field label element for the control.
 * @csspart label - Alias token on the field label element.
 * @csspart base - Dual-pane grid container (`role="group"`).
 * @csspart pane - Shared token on both panes.
 * @csspart available-pane - Source pane containing unassigned items.
 * @csspart selected-pane - Target pane containing assigned items.
 * @csspart pane-header - Header row of a pane with select-all checkbox, heading, and count.
 * @csspart select-all - Label wrapping the pane select-all checkbox and heading.
 * @csspart select-all-checkbox - Native checkbox toggling all visible enabled items in a pane.
 * @csspart pane-title - Heading text of a pane.
 * @csspart pane-count - Item/checked count summary inside a pane header.
 * @csspart reorder-actions - Reorder button group shown when `reorderable` is set.
 * @csspart reorder-button - Shared token on `move-up` and `move-down` buttons.
 * @csspart move-up - Moves checked selected items earlier in the selected list.
 * @csspart move-down - Moves checked selected items later in the selected list.
 * @csspart reorder-icon - Directional chevron wrapper inside reorder buttons.
 * @csspart search - Search bar wrapper rendered inside each pane when `searchable` is set.
 * @csspart search-icon - Magnifier glyph inside the search bar.
 * @csspart search-input - Native search `<input>` filtering a pane.
 * @csspart search-clear - Button that clears a pane's active search query.
 * @csspart list-viewport - Fixed-height scroll viewport wrapping each pane's listbox.
 * @csspart list - Shared token on both `role="listbox"` item containers.
 * @csspart available-list - Scrollable listbox of available items.
 * @csspart selected-list - Scrollable listbox of selected items.
 * @csspart group - `role="group"` wrapper around items sharing a `group` name in flat rendering.
 * @csspart group-label - Group heading rendered inside a grouped listbox section.
 * @csspart item - One `role="option"` item row.
 * @csspart item-checkbox - Visual checkbox box inside an item row.
 * @csspart item-checkbox-checked - Checked state token on the visual item checkbox.
 * @csspart item-checkbox--checked - Compatibility alias of `item-checkbox-checked`.
 * @csspart item-checkbox-icon - Checkmark glyph inside a checked visual checkbox.
 * @csspart item-content - Text column inside an item row.
 * @csspart item-label - Primary item label.
 * @csspart item-description - Optional secondary item description.
 * @csspart item-group - Inline group label shown on virtualized rows when `group` is set.
 * @csspart empty - Empty or no-matches message shown when a pane has no visible items.
 * @csspart actions - Shuttle button group between the two panes.
 * @csspart action-button - Shared token on the four shuttle action buttons.
 * @csspart move-selected-right - Moves checked available items to Selected.
 * @csspart move-all-right - Moves all visible available items to Selected.
 * @csspart move-selected-left - Moves checked selected items to Available.
 * @csspart move-all-left - Moves all visible selected items to Available.
 * @csspart action-icon - Directional glyph wrapper inside shuttle action buttons.
 * @csspart limit - Localized notice shown when `items` has more than 10,000 entries.
 * @csspart hint - Supporting hint text container.
 * @csspart error - Validation error text container.
 * @cssprop [--lr-transfer-list-gap=var(--lr-space-s)] - Gap between panes and shuttle actions.
 * @cssprop [--lr-transfer-list-radius=var(--lr-radius-container)] - Corner radius of each pane.
 * @cssprop [--lr-transfer-list-pane-bg=var(--lr-color-surface)] - Background of each pane.
 * @cssprop [--lr-transfer-list-pane-border-color=var(--lr-color-border)] - Border color of each pane.
 * @cssprop [--lr-transfer-list-header-bg=var(--lr-color-surface-raised)] - Pane header background.
 * @cssprop [--lr-transfer-list-pane-height=var(--lr-size-18rem)] - Fixed block size of each scrollable listbox.
 * @cssprop [--lr-transfer-list-item-selected-bg=var(--lr-color-brand-quiet)] - Checked item fill.
 * @cssprop [--lr-transfer-list-item-selected-border-color=var(--lr-color-brand)] - Checked item border color.
 * @cssprop [--lr-transfer-list-item-active-border-color=var(--lr-color-brand)] - Active keyboard row border color.
 * @cssprop [--lr-transfer-list-item-hover-bg=var(--lr-color-brand-quiet)] - Hovered item fill.
 * @cssprop [--lr-transfer-list-item-active-bg] - Pressed item fill.
 * @cssprop [--lr-transfer-list-action-bg=var(--lr-color-surface)] - Resting shuttle/reorder button fill.
 * @cssprop [--lr-transfer-list-action-border-color=var(--lr-color-border)] - Resting shuttle/reorder button border.
 * @cssprop [--lr-transfer-list-action-hover-bg=var(--lr-color-brand-quiet)] - Hovered shuttle/reorder button fill.
 * @cssprop [--lr-transfer-list-action-hover-border-color=var(--lr-color-brand)] - Hovered shuttle/reorder button border.
 * @cssprop [--lr-transfer-list-action-active-bg] - Pressed shuttle/reorder button fill.
 * @cssprop [--lr-transfer-list-search-clear-hover-bg=var(--lr-color-brand-quiet)] - Hovered search-clear button fill.
 * @cssprop [--lr-form-control-required-content=' *'] - Marker appended to required field labels.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required marker color.
 * @cssprop [--lr-form-control-required-offset=0] - Inline offset before the required marker.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Invalid resting pane border color.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Field label font size.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Field label font weight.
 * @cssprop [--lr-form-control-label-color=inherit] - Field label text color.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Field label line height.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Field label text alignment.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Field label text transform.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width under `label-placement="start"`.
 * @cssprop [--lr-form-control-label-gap] - Space between label and shuttle grid.
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Width below which start-placed labels stack above the field.
 * @cssprop [--lr-form-control-height] - Shared form-control height for pane search inputs.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Touch-pointer minimum font size for search inputs.
 * @status experimental
 * @since 38.3.0
 */
export class LyraTransferList extends FormAssociated(
  LyraTransferListBase,
  transferListFormValueAdapter,
) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    checkboxGroupRequired: LYRA_DEFAULT_checkboxGroupRequired,
    clear: LYRA_DEFAULT_clear,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    moveDown: LYRA_DEFAULT_moveDown,
    moveUp: LYRA_DEFAULT_moveUp,
    noData: LYRA_DEFAULT_noData,
    noMatches: LYRA_DEFAULT_noMatches,
    reorderItemMoved: LYRA_DEFAULT_reorderItemMoved,
    toolParamMaxItems: LYRA_DEFAULT_toolParamMaxItems,
    transferListActions: LYRA_DEFAULT_transferListActions,
    transferListAvailable: LYRA_DEFAULT_transferListAvailable,
    transferListCountSelected: LYRA_DEFAULT_transferListCountSelected,
    transferListLabel: LYRA_DEFAULT_transferListLabel,
    transferListMoveAll: LYRA_DEFAULT_transferListMoveAll,
    transferListMoveSelected: LYRA_DEFAULT_transferListMoveSelected,
    transferListMoved: LYRA_DEFAULT_transferListMoved,
    transferListReorderActions: LYRA_DEFAULT_transferListReorderActions,
    transferListReordered: LYRA_DEFAULT_transferListReordered,
    transferListSearchAvailable: LYRA_DEFAULT_transferListSearchAvailable,
    transferListSearchPlaceholder: LYRA_DEFAULT_transferListSearchPlaceholder,
    transferListSearchSelected: LYRA_DEFAULT_transferListSearchSelected,
    transferListSelectAllAvailable: LYRA_DEFAULT_transferListSelectAllAvailable,
    transferListSelectAllSelected: LYRA_DEFAULT_transferListSelectAllSelected,
    transferListSelected: LYRA_DEFAULT_transferListSelected,
    treeLimit: LYRA_DEFAULT_treeLimit,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-input',
    'lr-change',
    'lr-transfer',
  ]);

  /** Intrinsic validator catalog for `<lr-form>` integration. */
  static get validators(): LyraFormValidator<LyraTransferList>[] {
    return [currentValidityValidator('required', 'disabled', 'readonly', 'value')];
  }

  static override styles = [LyraElement.styles, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    allowReorder: 'reorderable',
  };

  private _catalog: TransferCatalog = EMPTY_TRANSFER_CATALOG;
  /** Every scroll, click and key press asks for the panes again, mostly with nothing changed. */
  private readonly partition = createInputMemo(partitionTransferItems);
  private readonly filterAvailable = createInputMemo(filterTransferItems);
  private readonly filterSelected = createInputMemo(filterTransferItems);
  private _readonly = false;
  private showCountsWritten = false;
  private _virtualRowHeight = VIRTUAL_ROW_HEIGHT;

  @state() private _availableQuery = '';
  @state() private _selectedQuery = '';
  @state() private _availableChecked: ReadonlySet<string> = EMPTY_CHECKED_SET;
  @state() private _selectedChecked: ReadonlySet<string> = EMPTY_CHECKED_SET;
  @state() private _availableActiveIndex = 0;
  @state() private _selectedActiveIndex = 0;
  @state() private _availableAnchor?: string;
  @state() private _selectedAnchor?: string;
  @state() private _availableScrollTop = 0;
  @state() private _selectedScrollTop = 0;
  @state() private _availableViewportHeight = DEFAULT_VIEWPORT_HEIGHT;
  @state() private _selectedViewportHeight = DEFAULT_VIEWPORT_HEIGHT;

  private readonly idPrefix = 'transfer-list';
  private readonly availableListId = 'transfer-available';
  private readonly selectedListId = 'transfer-selected';
  private readonly availableRowPrefix = 'transfer-avail-row';
  private readonly selectedRowPrefix = 'transfer-sel-row';

  private readonly slotPresence = new SlotPresenceController(this);
  private readonly announcer = new AnnouncementSinkController(this);
  private readonly scrollRevealFrame = new OwnedFrame(this);
  private readonly rowMeasureFrame = new OwnedFrame(this);
  private localDescriptionIds = '';
  private baseDescriptionLease?: NativeControlDescriptionLease;
  private availableListDescriptionLease?: NativeControlDescriptionLease;
  private selectedListDescriptionLease?: NativeControlDescriptionLease;

  constructor() {
    super();
    repairControlFocusOnUpdate(this, (control) => this.buttonFocusFallbacks(control));
  }

  /** Full catalog of assignable items. Detached and frozen on write. */
  @property({ attribute: false })
  get items(): readonly LyraTransferItem[] {
    return this._catalog.publicItems;
  }
  set items(next: readonly LyraTransferItem[]) {
    const old = this._catalog.publicItems;
    this._catalog = normalizeTransferItems(next);
    this._availableChecked = this.pruneChecked(this._availableChecked, 'available');
    this._selectedChecked = this.pruneChecked(this._selectedChecked, 'selected');
    this._availableAnchor = undefined;
    this._selectedAnchor = undefined;
    this.requestUpdate('items', old);
  }

  /** Selected item values in order. Submits one `FormData` entry per value under `name`. */
  override get value(): readonly string[] {
    return super.value;
  }
  override set value(next: readonly string[] | null) {
    super.value = next == null ? EMPTY_TRANSFER_VALUES : normalizeTransferValues(next);
  }

  /** Reset default selected values. Mirrors the comma-separated `value` content attribute. */
  override get defaultValue(): readonly string[] {
    return super.defaultValue;
  }
  override set defaultValue(next: readonly string[] | null) {
    super.defaultValue = next == null ? null : normalizeTransferValues(next);
  }

  /** Submission name. Rebuilds multi-entry `FormData` synchronously when changed. */
  override get name(): string {
    return super.name;
  }
  override set name(next: string | null) {
    super.name = next;
    this.commitFormValue(this.value);
  }

  /** Enables per-pane search inputs for filtering available and selected items. */
  @property({ type: Boolean, reflect: true }) searchable = false;

  /** Enables move-up and move-down reordering controls inside the selected pane. */
  @property({ type: Boolean, reflect: true }) reorderable = false;

  /**
   * Enables move-up and move-down reordering controls inside the selected pane.
   * @deprecated Use `reorderable` instead.
   */
  @property({ type: Boolean, attribute: 'allow-reorder' }) allowReorder = false;

  /** Custom heading text for the available pane (defaults to localized `'Available'`). */
  @property({ attribute: 'available-label', converter: declaredDefaultConverter('') }) availableLabel = '';

  /** Custom heading text for the selected pane (defaults to localized `'Selected'`). */
  @property({ attribute: 'selected-label', converter: declaredDefaultConverter('') }) selectedLabel = '';

  /** Hides the item/checked counts inside each pane header. */
  @property({ type: Boolean, attribute: 'without-counts', reflect: true }) withoutCounts = false;

  /** Displays item/checked counts inside each pane header. A written value is reflected.
   * @default true
   * @deprecated Use `withoutCounts` (`without-counts`), which has the opposite meaning. */
  @property({
    type: Boolean,
    attribute: 'show-counts',
    converter: trueDefaultBooleanConverter,
    noAccessor: true,
  })
  get showCounts(): boolean {
    return !this.withoutCounts;
  }
  set showCounts(value: boolean) {
    warnDeprecatedUsage(this, 'property', 'showCounts', 'without-counts');
    this.showCountsWritten = true;
    const old = this.showCounts;
    this.withoutCounts = !value;
    this.requestUpdate('showCounts', old);
  }

  /** Prevents interactive transfers and reordering while keeping panes browsable and focusable. */
  @property({ type: Boolean, reflect: true })
  get readonly(): boolean {
    return this._readonly;
  }
  set readonly(next: boolean) {
    const old = this._readonly;
    const resolved = Boolean(next);
    if (old === resolved) return;
    this._readonly = resolved;
    this.requestUpdate('readonly', old);
  }

  /** Visible field label rendered above or beside the shuttle panes. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Supporting hint text rendered below the control. */
  @property({ converter: declaredDefaultConverter('') }) hint = '';

  /** Author-supplied error text rendered below the control. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';

  /** Explicit accessible name forwarded from host `aria-label`. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Controls whether the label renders visibly or as screen-reader-only text. */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';

  /** Controls whether the label sits above (`top`) or inline-start beside (`start`) the panes. */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.primaryFocusTarget();
  }

  /** Focuses the primary interactive element inside the control unless disabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    this.primaryFocusTarget()?.focus(options);
  }

  /** Blurs the currently focused element inside this control, if any. */
  override blur(): void {
    const active = shadowFocusTarget(this);
    if (isHtmlElement(active)) active.blur();
  }

  /** Forwards host clicks to the primary interactive element unless disabled. */
  override click(): void {
    if (!isLiveDisabled(this)) this.focus();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncExternalDescription();
  }

  override disconnectedCallback(): void {
    this.scrollRevealFrame.cancel();
    this.rowMeasureFrame.cancel();
    this.releaseExternalDescription();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.scrollRevealFrame.cancel();
    this.rowMeasureFrame.cancel();
    this.releaseExternalDescription();
    if (this.hasUpdated) this.syncExternalDescription();
  }

  override formResetCallback(): void {
    this.setPaneQuery('available', '');
    this.setPaneQuery('selected', '');
    this._availableChecked = EMPTY_CHECKED_SET;
    this._selectedChecked = EMPTY_CHECKED_SET;
    super.formResetCallback();
  }

  protected override commitFormValue(value: readonly string[]): void {
    const state = createStringArrayFormDataState(this.name, value);
    if (!this.name || value.length === 0) {
      this.internals.setFormValue(transferListFormValueAdapter.toFormValue(value), state);
      return;
    }
    const data = new FormData();
    for (const entry of value) data.append(this.name, entry);
    this.internals.setFormValue(data, state);
  }

  protected requiredMessage(): string {
    return this.localize('checkboxGroupRequired');
  }

  protected override publishCustomStates(): void {
    super.publishCustomStates();
    setCustomState(this.internals, 'blank', this.isMissingValue());
    setCustomState(this.internals, 'readonly', this._readonly);
  }

  protected override countsAsInteraction(event: Event): boolean {
    const path = event.composedPath();
    const isSearchEvent = path.some(
      (node) => isHtmlElement(node) && node.getAttribute('part') === 'search-input',
    );
    if (isSearchEvent) return event.type === 'focusout';
    return true;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('searchable') && !this.searchable) {
      if (this._availableQuery) this.setPaneQuery('available', '');
      if (this._selectedQuery) this.setPaneQuery('selected', '');
    }
    if (changed.has('value') || changed.has('items')) {
      // The browser moves a list that shrank, and a list without virtual rows does not store it.
      this._availableScrollTop = this.viewportElementFor('available')?.scrollTop ?? 0;
      this._selectedScrollTop = this.viewportElementFor('selected')?.scrollTop ?? 0;
      this._availableChecked = this.pruneChecked(this._availableChecked, 'available');
      this._selectedChecked = this.pruneChecked(this._selectedChecked, 'selected');
    }
  }

  protected override update(changed: PropertyValues): void {
    const focused = shadowFocusTarget(this);
    const hadNonButtonFocus =
      isHtmlElement(focused) &&
      focused.localName !== 'button' &&
      composedContains(this, focused);
    const focusedPane: TransferPaneId | null = hadNonButtonFocus
      ? focused.closest('[part~="selected-pane"]')
        ? 'selected'
        : focused.closest('[part~="available-pane"]')
          ? 'available'
          : null
      : null;
    super.update(changed);
    if (hadNonButtonFocus && !isLiveDisabled(this)) {
      restoreComposedFocus(this, true, this.nonButtonFocusFallback(focusedPane));
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.showCountsWritten) reflectTrueDefaultBoolean(this, 'show-counts', this.showCounts);
    this.syncExternalDescription();
    if (this.renderRoot.querySelector('[part="item"][data-virtualized]')) {
      const measured = this.measureVirtualRowHeight();
      if (measured !== this._virtualRowHeight) {
        this.rowMeasureFrame.schedule(() => {
          const liveHeight = this.measureVirtualRowHeight();
          if (liveHeight !== this._virtualRowHeight) {
            this._virtualRowHeight = liveHeight;
            this.requestUpdate();
          }
        });
      }
    }
  }

  private measureVirtualRowHeight(scope?: ParentNode | null): number {
    const row = (scope ?? this.renderRoot)?.querySelector<HTMLElement>('[part="item"][data-virtualized]');
    if (!row) return this._virtualRowHeight;
    const view = this.ownerDocument?.defaultView;
    const computed = view ? Number.parseFloat(view.getComputedStyle(row).blockSize) : Number.NaN;
    if (Number.isFinite(computed) && computed >= 1) return computed;
    return row.offsetHeight >= 1 ? row.offsetHeight : this._virtualRowHeight;
  }

  private visibleListElementFor(pane: TransferPaneId): HTMLElement | null {
    const viewport = this.viewportElementFor(pane);
    if (!viewport || viewport.hidden) return null;
    return this.listElementFor(pane);
  }

  private buttonFocusFallbacks(control: HTMLElement): (HTMLElement | null | undefined)[] {
    if (control.getAttribute('part') === 'search-clear') {
      const pane: TransferPaneId = control.dataset['pane'] === 'selected'
        ? 'selected'
        : 'available';
      const paneSelector =
        pane === 'available' ? '[part~="available-pane"]' : '[part~="selected-pane"]';
      return [
        this.renderRoot.querySelector<HTMLElement>(`${paneSelector} [part="search-input"]`),
        this.visibleListElementFor(pane),
        this.primaryFocusTarget(),
      ];
    }
    if (control.matches('[part~="reorder-button"]')) {
      return [this.visibleListElementFor('selected'), this.primaryFocusTarget()];
    }
    if (control.matches('[part~="move-selected-right"], [part~="move-all-right"]')) {
      return [
        this.visibleListElementFor('selected'),
        this.visibleListElementFor('available'),
        this.primaryFocusTarget(),
      ];
    }
    return [
      this.visibleListElementFor('available'),
      this.visibleListElementFor('selected'),
      this.primaryFocusTarget(),
    ];
  }

  private nonButtonFocusFallback(pane: TransferPaneId | null): HTMLElement | null {
    if (pane !== null) {
      const otherPane: TransferPaneId = pane === 'available' ? 'selected' : 'available';
      const otherList = this.visibleListElementFor(otherPane);
      if (otherList) return otherList;
      const paneSelector =
        pane === 'available' ? '[part~="available-pane"]' : '[part~="selected-pane"]';
      const search = this.renderRoot.querySelector<HTMLElement>(
        `${paneSelector} [part="search-input"]:not(:disabled)`,
      );
      if (search) return search;
    }
    return this.primaryFocusTarget();
  }

  private primaryFocusTarget(): HTMLElement | null {
    const root = this.renderRoot;
    if (!root) return null;
    const availViewport = root.querySelector<HTMLElement>('[part~="available-pane"] [part="list-viewport"]:not([hidden])');
    if (availViewport) {
      const availList = availViewport.querySelector<HTMLElement>('[part~="available-list"]');
      if (availList && availList.tabIndex >= 0) return availList;
    }
    const selViewport = root.querySelector<HTMLElement>('[part~="selected-pane"] [part="list-viewport"]:not([hidden])');
    if (selViewport) {
      const selList = selViewport.querySelector<HTMLElement>('[part~="selected-list"]');
      if (selList && selList.tabIndex >= 0) return selList;
    }
    return (
      root.querySelector<HTMLElement>(
        '[part="search-input"]:not(:disabled), [part="select-all-checkbox"]:not(:disabled), button:not(:disabled)',
      ) ?? null
    );
  }

  private syncDescriptionLease(
    current: NativeControlDescriptionLease | undefined,
    target: HTMLElement,
  ): NativeControlDescriptionLease {
    if (!current) {
      return acquireNativeControlDescription(this, target, () => this.localDescriptionIds);
    }
    current.update(target);
    return current;
  }

  private syncExternalDescription(): void {
    this.baseDescriptionLease = this.syncDescriptionLease(
      this.baseDescriptionLease,
      this.renderRoot.querySelector<HTMLElement>('[part="base"]')!,
    );
    this.availableListDescriptionLease = this.syncDescriptionLease(
      this.availableListDescriptionLease,
      this.listElementFor('available')!,
    );
    this.selectedListDescriptionLease = this.syncDescriptionLease(
      this.selectedListDescriptionLease,
      this.listElementFor('selected')!,
    );
  }

  private releaseExternalDescription(): void {
    this.baseDescriptionLease?.release();
    this.baseDescriptionLease = undefined;
    this.availableListDescriptionLease?.release();
    this.availableListDescriptionLease = undefined;
    this.selectedListDescriptionLease?.release();
    this.selectedListDescriptionLease = undefined;
  }

  private paneHeading(pane: TransferPaneId): string {
    if (pane === 'available') {
      const custom = safeString(this.availableLabel).trim();
      return custom.length > 0 ? custom : this.localize('transferListAvailable');
    }
    const custom = safeString(this.selectedLabel).trim();
    return custom.length > 0 ? custom : this.localize('transferListSelected');
  }

  private isInteractionBlocked(): boolean {
    return isLiveDisabled(this) || this._readonly;
  }

  private currentPartitions(): {
    readonly available: readonly NormalizedTransferItem[];
    readonly selected: readonly NormalizedTransferItem[];
    readonly visibleAvailable: readonly NormalizedTransferItem[];
    readonly visibleSelected: readonly NormalizedTransferItem[];
  } {
    const { available, selected } = this.partition(this._catalog, this.value);
    const locale = this.effectiveLocale;
    return {
      available,
      selected,
      visibleAvailable: this.filterAvailable(available, this._availableQuery, locale),
      visibleSelected: this.filterSelected(selected, this._selectedQuery, locale),
    };
  }

  private pruneChecked(checked: ReadonlySet<string>, pane: TransferPaneId): ReadonlySet<string> {
    if (checked.size === 0) return EMPTY_CHECKED_SET;
    const selectedSet = new Set(this.value);
    const next = new Set<string>();
    for (const val of checked) {
      const item = this._catalog.byValue.get(val);
      if (!item || item.disabled) continue;
      const inPane = pane === 'selected' ? selectedSet.has(val) : !selectedSet.has(val);
      if (inPane) next.add(val);
    }
    return next.size === 0 ? EMPTY_CHECKED_SET : next;
  }

  private listElementFor(pane: TransferPaneId): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>(
      pane === 'available' ? '[part~="available-list"]' : '[part~="selected-list"]',
    );
  }

  private viewportElementFor(pane: TransferPaneId): HTMLElement | null {
    const paneSelector =
      pane === 'available' ? '[part~="available-pane"]' : '[part~="selected-pane"]';
    return this.renderRoot?.querySelector<HTMLElement>(`${paneSelector} [part="list-viewport"]`) ?? null;
  }

  private formatPaneCount(checkedCount: number, totalCount: number): string {
    const total = this.formatLocaleNumber(totalCount);
    if (checkedCount <= 0) return total;
    return this.localize('transferListCountSelected', undefined, {
      selected: this.formatLocaleNumber(checkedCount),
      total,
    });
  }

  private commitUserValue(
    nextValue: readonly string[],
    transfer?: { readonly direction: LyraTransferDirection; readonly moved: readonly string[] },
  ): void {
    this.value = nextValue;
    this.setInteracted(true);
    const frozenValue = this.value;
    if (transfer) {
      const detail: LyraTransferEventDetail = Object.freeze({
        direction: transfer.direction,
        moved: Object.freeze([...transfer.moved]),
        value: frozenValue,
      });
      this.emit('lr-transfer', detail);
    }
    const valueDetail: LyraTransferValueDetail = Object.freeze({ value: frozenValue });
    dispatchNativeInputEvent(this, { inputType: 'insertReplacementText' });
    this.emit('lr-input', valueDetail);
    dispatchNativeEvent(this, 'change');
    this.emit('lr-change', valueDetail);
  }

  private capacityMessage(): string {
    return this.localize('toolParamMaxItems', undefined, {
      count: this.formatLocaleNumber(TRANSFER_LIST_MAX_VALUES),
      pluralCount: TRANSFER_LIST_MAX_VALUES,
    });
  }

  private announceTransfer(count: number, direction: LyraTransferDirection): void {
    const target = this.paneHeading(direction === 'to-selected' ? 'selected' : 'available');
    const message = this.localize('transferListMoved', undefined, {
      count: this.formatLocaleNumber(count),
      pluralCount: count,
      target,
    });
    this.announcer.announcePolite(message);
  }

  private performTransfer(direction: LyraTransferDirection, valuesToMove: readonly string[]): void {
    if (this.isInteractionBlocked() || valuesToMove.length === 0) return;
    const { value: nextValue, moved } = transferValues(this.value, valuesToMove, direction);

    if (!moved.length) {
      if (direction === 'to-selected' && this.value.length >= TRANSFER_LIST_MAX_VALUES) {
        this.announcer.announcePolite(this.capacityMessage());
      }
      return;
    }
    const movedSet = new Set(moved);
    if (direction === 'to-selected') {
      const remaining = new Set<string>();
      for (const val of this._availableChecked) {
        if (!movedSet.has(val)) remaining.add(val);
      }
      this._availableChecked = remaining.size === 0 ? EMPTY_CHECKED_SET : remaining;
      this._availableAnchor = undefined;
    } else {
      const remaining = new Set<string>();
      for (const val of this._selectedChecked) {
        if (!movedSet.has(val)) remaining.add(val);
      }
      this._selectedChecked = remaining.size === 0 ? EMPTY_CHECKED_SET : remaining;
      this._selectedAnchor = undefined;
    }

    this.commitUserValue(nextValue, { direction, moved });
    this.announceTransfer(moved.length, direction);
  }

  private performReorder(direction: 'up' | 'down', explicitValues?: ReadonlySet<string>): void {
    if (!this.reorderable || this.isInteractionBlocked() || this._selectedQuery.trim().length > 0) {
      return;
    }
    const targets = explicitValues ?? this._selectedChecked;
    const result = reorderSelectedValues(this.value, this._catalog, targets, direction);
    if (!result.changed) return;

    const { selected } = partitionTransferItems(this._catalog, result.value);
    this._selectedActiveIndex = result.firstMovedIndex;
    this.revealIndexInPane('selected', result.firstMovedIndex, selected.length);

    this.commitUserValue(result.value);
    if (result.movedCount === 1) {
      this.announcer.announcePolite(
        this.localize('reorderItemMoved', undefined, {
          index: this.formatLocaleNumber(result.firstMovedIndex + 1),
          total: this.formatLocaleNumber(selected.length),
        }),
      );
    } else {
      this.announcer.announcePolite(
        this.localize('transferListReordered', undefined, {
          count: this.formatLocaleNumber(result.movedCount),
          pluralCount: result.movedCount,
        }),
      );
    }
  }

  private setPaneChecked(pane: TransferPaneId, next: ReadonlySet<string>): void {
    if (pane === 'available') this._availableChecked = next;
    else this._selectedChecked = next;
  }

  private setPaneActive(pane: TransferPaneId, next: number, totalCount: number): void {
    if (pane === 'available') this._availableActiveIndex = next;
    else this._selectedActiveIndex = next;
    this.revealIndexInPane(pane, next, totalCount);
  }

  /** Scrolls back to an active row that wheel scrolling moved out of the rendered window. The key
   *  that asked for it acts on the next press, when the user can see and hear the row. */
  private revealUnrenderedRow(pane: TransferPaneId, index: number, totalCount: number): boolean {
    const [scrollTop, viewport] = pane === 'available'
      ? [this._availableScrollTop, this._availableViewportHeight]
      : [this._selectedScrollTop, this._selectedViewportHeight];
    const range = computeVirtualWindow(totalCount, scrollTop, viewport, this._virtualRowHeight);
    if (!range.virtualized || (index >= range.startIndex && index < range.endIndex)) return false;
    this.setPaneActive(pane, index, totalCount);
    return true;
  }

  private revealIndexInPane(pane: TransferPaneId, index: number, totalCount: number): void {
    const viewportEl = this.viewportElementFor(pane);
    const viewport =
      viewportEl?.clientHeight ||
      (pane === 'available' ? this._availableViewportHeight : this._selectedViewportHeight);
    if (pane === 'available') this._availableViewportHeight = viewport;
    else this._selectedViewportHeight = viewport;

    const rowHeight = this.measureVirtualRowHeight(viewportEl);
    this._virtualRowHeight = rowHeight;
    const currentScroll = pane === 'available' ? this._availableScrollTop : this._selectedScrollTop;
    const windowRange = computeVirtualWindow(totalCount, currentScroll, viewport, rowHeight);
    if (windowRange.virtualized) {
      const nextScroll = computeScrollTopForIndex(index, currentScroll, viewport, totalCount, rowHeight);
      if (pane === 'available') this._availableScrollTop = nextScroll;
      else this._selectedScrollTop = nextScroll;
      if (viewportEl && viewportEl.scrollTop !== nextScroll) viewportEl.scrollTop = nextScroll;
      return;
    }

    this.scrollRevealFrame.schedule(() => {
      const container = this.viewportElementFor(pane)!;
      const row = container.querySelector<HTMLElement>(`[part="item"][data-index="${index}"]`);
      if (row) revealRow(container, row);
    });
  }

  private handleSelectAllChange(pane: TransferPaneId, event: Event): void {
    event.stopPropagation();
    if (this.isInteractionBlocked()) return;
    const { visibleAvailable, visibleSelected } = this.currentPartitions();
    const visible = pane === 'available' ? visibleAvailable : visibleSelected;
    const currentChecked = pane === 'available' ? this._availableChecked : this._selectedChecked;
    const summary = computeSelectAllState(visible, currentChecked);
    const next = new Set(currentChecked);
    if (summary.checked) {
      for (const item of visible) {
        if (!item.disabled) next.delete(item.value);
      }
    } else {
      for (const item of visible) {
        if (!item.disabled) next.add(item.value);
      }
    }
    this.setPaneChecked(pane, next.size === 0 ? EMPTY_CHECKED_SET : next);
  }

  private handleSearchInput(pane: TransferPaneId, event: Event): void {
    event.stopPropagation();
    if (isLiveDisabled(this)) return;
    this.setPaneQuery(pane, (event.target as HTMLInputElement).value);
  }

  private setPaneQuery(pane: TransferPaneId, query: string): void {
    if (pane === 'available') {
      this._availableQuery = query;
      this._availableActiveIndex = 0;
      this._availableAnchor = undefined;
      this._availableScrollTop = 0;
    } else {
      this._selectedQuery = query;
      this._selectedActiveIndex = 0;
      this._selectedAnchor = undefined;
      this._selectedScrollTop = 0;
    }
    const viewportEl = this.viewportElementFor(pane);
    if (viewportEl) viewportEl.scrollTop = 0;
  }

  private handleSearchClear(pane: TransferPaneId, event: Event): void {
    event.stopPropagation();
    if (isLiveDisabled(this)) return;
    this.setPaneQuery(pane, '');
    const paneSelector = pane === 'available' ? '[part~="available-pane"]' : '[part~="selected-pane"]';
    this.renderRoot.querySelector<HTMLInputElement>(`${paneSelector} [part="search-input"]`)?.focus();
  }

  private handleListScroll(pane: TransferPaneId, event: Event): void {
    const target = event.currentTarget as HTMLElement;
    const { visibleAvailable, visibleSelected } = this.currentPartitions();
    const count = pane === 'available' ? visibleAvailable.length : visibleSelected.length;
    const nextScroll = target.scrollTop;
    const nextViewport = target.clientHeight || DEFAULT_VIEWPORT_HEIGHT;
    const prevScroll = pane === 'available' ? this._availableScrollTop : this._selectedScrollTop;
    const prevViewport = pane === 'available' ? this._availableViewportHeight : this._selectedViewportHeight;
    const rowHeight = this.measureVirtualRowHeight(target);
    this._virtualRowHeight = rowHeight;

    const prevWindow = computeVirtualWindow(count, prevScroll, prevViewport, rowHeight);
    const nextWindow = computeVirtualWindow(count, nextScroll, nextViewport, rowHeight);
    if (
      !nextWindow.virtualized ||
      (prevWindow.startIndex === nextWindow.startIndex &&
        prevWindow.endIndex === nextWindow.endIndex &&
        prevViewport === nextViewport)
    ) {
      return;
    }
    if (pane === 'available') {
      this._availableScrollTop = nextScroll;
      this._availableViewportHeight = nextViewport;
    } else {
      this._selectedScrollTop = nextScroll;
      this._selectedViewportHeight = nextViewport;
    }
  }

  private readonly onAvailableListClick = (event: MouseEvent): void => {
    this.handleListClick('available', event);
  };

  private readonly onAvailableListDoubleClick = (event: MouseEvent): void => {
    this.handleListDoubleClick('available', event);
  };

  private readonly onSelectedListClick = (event: MouseEvent): void => {
    this.handleListClick('selected', event);
  };

  private readonly onSelectedListDoubleClick = (event: MouseEvent): void => {
    this.handleListDoubleClick('selected', event);
  };

  private resolveListItemFromEvent(
    pane: TransferPaneId,
    event: MouseEvent,
  ): { index: number; item: NormalizedTransferItem } | undefined {
    const rawTarget = event.target as Partial<Node> | null;
    const element = isElementNode(rawTarget) ? rawTarget : rawTarget?.parentElement ?? null;
    const row = element?.closest<HTMLElement>('[part="item"]');
    if (!row || row.getRootNode() !== this.renderRoot) return undefined;
    const index = Number(row.dataset['index']);
    const { visibleAvailable, visibleSelected } = this.currentPartitions();
    const visible = pane === 'available' ? visibleAvailable : visibleSelected;
    if (!Number.isInteger(index) || index < 0 || index >= visible.length) return undefined;
    const item = visible[index]!;
    if (row.dataset['value'] !== item.value) return undefined;
    return { index, item };
  }

  private handleListClick(pane: TransferPaneId, event: MouseEvent): void {
    const resolved = this.resolveListItemFromEvent(pane, event);
    if (!resolved) return;
    this.handleItemClick(pane, resolved.index, resolved.item, event);
  }

  private handleListDoubleClick(pane: TransferPaneId, event: MouseEvent): void {
    const resolved = this.resolveListItemFromEvent(pane, event);
    if (!resolved) return;
    this.handleItemDoubleClick(pane, resolved.item, event);
  }

  /** Position of the row a Shift selection starts from, or -1: rows above it may come and go. */
  private anchorIndex(pane: TransferPaneId, visible: readonly NormalizedTransferItem[]): number {
    const anchor = pane === 'available' ? this._availableAnchor : this._selectedAnchor;
    return visible.findIndex((item) => item.value === anchor);
  }

  private handleItemClick(
    pane: TransferPaneId,
    index: number,
    item: NormalizedTransferItem,
    event: MouseEvent,
  ): void {
    if (isLiveDisabled(this)) return;
    const { visibleAvailable, visibleSelected } = this.currentPartitions();
    const visible = pane === 'available' ? visibleAvailable : visibleSelected;
    this.setPaneActive(pane, index, visible.length);
    this.listElementFor(pane)?.focus();

    if (this._readonly || item.disabled) return;
    const currentChecked = pane === 'available' ? this._availableChecked : this._selectedChecked;
    const anchor = this.anchorIndex(pane, visible);

    if (event.shiftKey && anchor >= 0) {
      const next = applyRangeSelection(visible, currentChecked, anchor, index);
      this.setPaneChecked(pane, next);
      return;
    }

    const next = new Set(currentChecked);
    if (next.has(item.value)) next.delete(item.value);
    else next.add(item.value);
    this.setPaneChecked(pane, next.size === 0 ? EMPTY_CHECKED_SET : next);
    if (pane === 'available') this._availableAnchor = item.value;
    else this._selectedAnchor = item.value;
  }

  private handleItemDoubleClick(
    pane: TransferPaneId,
    item: NormalizedTransferItem,
    event: MouseEvent,
  ): void {
    event.preventDefault();
    if (this.isInteractionBlocked() || item.disabled) return;
    this.performTransfer(pane === 'available' ? 'to-selected' : 'to-available', [item.value]);
  }

  private handleListKeyDown(pane: TransferPaneId, event: KeyboardEvent): void {
    if (event.defaultPrevented || isLiveDisabled(this)) return;
    const { visibleAvailable, visibleSelected } = this.currentPartitions();
    const visible = pane === 'available' ? visibleAvailable : visibleSelected;
    if (visible.length === 0) return;

    const rawActive = pane === 'available' ? this._availableActiveIndex : this._selectedActiveIndex;
    // The row the last render marked: the stored index can lie past the end of a list that shrank.
    const activeIndex = Math.min(Math.max(0, rawActive), visible.length - 1);

    if (event.altKey && pane === 'selected' && this.reorderable && !this._readonly) {
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        // Checked rows are an explicit choice; the active row must be visible before it moves.
        if (this._selectedChecked.size === 0 && this.revealUnrenderedRow(pane, activeIndex, visible.length)) return;
        const activeItem = visible[activeIndex];
        const targets =
          this._selectedChecked.size > 0
            ? this._selectedChecked
            : activeItem && !activeItem.disabled
            ? new Set([activeItem.value])
            : EMPTY_CHECKED_SET;
        this.performReorder(event.key === 'ArrowUp' ? 'up' : 'down', targets);
        return;
      }
    }

    if (event.altKey || event.ctrlKey || event.metaKey) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = findNextEnabledIndex(visible, activeIndex, 1);
      if (next >= 0) this.setPaneActive(pane, next, visible.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const next = findNextEnabledIndex(visible, activeIndex, -1);
      if (next >= 0) this.setPaneActive(pane, next, visible.length);
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      const first = findNextEnabledIndex(visible, -1, 1);
      if (first >= 0) this.setPaneActive(pane, first, visible.length);
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      const last = findNextEnabledIndex(visible, visible.length, -1);
      if (last >= 0) this.setPaneActive(pane, last, visible.length);
      return;
    }
    if (event.key === ' ') {
      event.preventDefault();
      if (this._readonly || this.revealUnrenderedRow(pane, activeIndex, visible.length)) return;
      const item = visible[activeIndex];
      if (!item || item.disabled) return;
      const currentChecked = pane === 'available' ? this._availableChecked : this._selectedChecked;
      const anchor = this.anchorIndex(pane, visible);
      if (event.shiftKey && anchor >= 0) {
        this.setPaneChecked(pane, applyRangeSelection(visible, currentChecked, anchor, activeIndex));
        return;
      }
      const next = new Set(currentChecked);
      if (next.has(item.value)) next.delete(item.value);
      else next.add(item.value);
      this.setPaneChecked(pane, next.size === 0 ? EMPTY_CHECKED_SET : next);
      if (pane === 'available') this._availableAnchor = item.value;
      else this._selectedAnchor = item.value;
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (this._readonly || this.revealUnrenderedRow(pane, activeIndex, visible.length)) return;
      const item = visible[activeIndex];
      if (!item || item.disabled) return;
      this.performTransfer(pane === 'available' ? 'to-selected' : 'to-available', [item.value]);
    }
  }

  private handleMoveSelectedRight = (): void => {
    const { visibleAvailable } = this.currentPartitions();
    const toMove = visibleAvailable
      .filter((item) => !item.disabled && this._availableChecked.has(item.value))
      .map((item) => item.value);
    this.performTransfer('to-selected', toMove);
  };

  private handleMoveAllRight = (): void => {
    const { visibleAvailable } = this.currentPartitions();
    const toMove = visibleAvailable.filter((item) => !item.disabled).map((item) => item.value);
    this.performTransfer('to-selected', toMove);
  };

  private handleMoveSelectedLeft = (): void => {
    const { visibleSelected } = this.currentPartitions();
    const toMove = visibleSelected
      .filter((item) => !item.disabled && this._selectedChecked.has(item.value))
      .map((item) => item.value);
    this.performTransfer('to-available', toMove);
  };

  private handleMoveAllLeft = (): void => {
    const { visibleSelected } = this.currentPartitions();
    const toMove = visibleSelected.filter((item) => !item.disabled).map((item) => item.value);
    this.performTransfer('to-available', toMove);
  };

  private handleInternalFocus = (event: FocusEvent): void => {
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

  private handleInternalBlur = (event: FocusEvent): void => {
    const related = event.relatedTarget;
    if (isElementNode(related) && composedContains(this, related)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  override render(): TemplateResult {
    const labelText = safeString(this.label);
    const hintText = safeString(this.hint);
    const errorText = safeString(this.errorText);
    const hasLabel = labelText.length > 0 || this.slotPresence.has('label');
    const requiredCue = this.required ? this.localize('checkboxGroupRequired') : false;
    const requiredTextId = describesUnexposedRequired(requiredCue, errorText)
      ? `${this.idPrefix}-required`
      : '';
    const full = this.value.length >= TRANSFER_LIST_MAX_VALUES;
    const capacityId = full ? `${this.idPrefix}-capacity` : '';
    const supporting = formControlSupportingState({
      errorTextSlot: true,
      presence: this.slotPresence,
      idPrefix: this.idPrefix,
      hint: hintText,
      errorText,
      helpTextSlot: false,
      extraDescribedBy: [requiredTextId, capacityId],
    });
    this.localDescriptionIds = supporting.describedBy ?? '';
    const describedBy = supporting.describedBy;
    const invalid =
      supporting.hasError ||
      (!isBarredFromValidation(this, this.internals) && this.hasInteracted && !this.validity.valid);

    const labelId = `${this.idPrefix}-label`;
    const explicitAriaLabel =
      this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel);
    const groupAriaLabel =
      explicitAriaLabel !== undefined
        ? explicitAriaLabel
        : hasLabel
        ? undefined
        : this.localize('transferListLabel');
    const groupAriaLabelledBy = explicitAriaLabel === undefined && hasLabel ? labelId : undefined;

    const { selected, visibleAvailable, visibleSelected } = this.currentPartitions();
    const availSelectAll = computeSelectAllState(visibleAvailable, this._availableChecked);
    const selSelectAll = computeSelectAllState(visibleSelected, this._selectedChecked);

    const availActive =
      visibleAvailable.length === 0
        ? -1
        : Math.min(Math.max(0, this._availableActiveIndex), visibleAvailable.length - 1);
    const selActive =
      visibleSelected.length === 0
        ? -1
        : Math.min(Math.max(0, this._selectedActiveIndex), visibleSelected.length - 1);

    const availWindow = computeVirtualWindow(
      visibleAvailable.length,
      this._availableScrollTop,
      this._availableViewportHeight,
      this._virtualRowHeight,
    );
    const selWindow = computeVirtualWindow(
      visibleSelected.length,
      this._selectedScrollTop,
      this._selectedViewportHeight,
      this._virtualRowHeight,
    );

    const availableHeading = this.paneHeading('available');
    const selectedHeading = this.paneHeading('selected');
    const blocked = this.effectiveDisabled || this._readonly;
    const canReorder = this.reorderable && !blocked && this._selectedQuery.trim().length === 0;

    return html`<div part="form-control">
      <div
        id=${labelId}
        part="label form-control-label"
        ?hidden=${!hasLabel}
      >${labelText}<slot name="label"></slot></div>
      <div
        part="base"
        role="group"
        aria-label=${ifDefined(groupAriaLabel)}
        aria-labelledby=${ifDefined(groupAriaLabelledBy)}
        aria-describedby=${ifDefined(describedBy)}
      >
        ${renderTransferPane({
          pane: 'available',
          listId: this.availableListId,
          headingId: `${this.idPrefix}-available-heading`,
          rowIdPrefix: this.availableRowPrefix,
          heading: availableHeading,
          countText: this.formatPaneCount(availSelectAll.checkedCount, visibleAvailable.length),
          withoutCounts: this.withoutCounts,
          searchable: this.searchable,
          searchQuery: this._availableQuery,
          searchPlaceholder: this.localize('transferListSearchPlaceholder'),
          searchAriaLabel: this.localize('transferListSearchAvailable'),
          clearLabel: this.localize('clear'),
          selectAllAriaLabel: this.localize('transferListSelectAllAvailable'),
          selectAll: availSelectAll,
          disabled: this.effectiveDisabled,
          readonly: this._readonly,
          required: this.required,
          invalid,
          items: visibleAvailable,
          checkedValues: this._availableChecked,
          activeIndex: availActive,
          windowRange: availWindow,
          emptyText:
            this._availableQuery.trim().length > 0
              ? this.localize('noMatches')
              : this.localize('noData'),
          describedBy,
          reorderable: false,
          canMoveUp: false,
          canMoveDown: false,
          reorderGroupLabel: '',
          moveUpLabel: '',
          moveDownLabel: '',
          onSelectAllChange: (event) => this.handleSelectAllChange('available', event),
          onSearchInput: (event) => this.handleSearchInput('available', event),
          onSearchClear: (event) => this.handleSearchClear('available', event),
          onListScroll: (event) => this.handleListScroll('available', event),
          onListKeyDown: (event) => this.handleListKeyDown('available', event),
          onListFocus: this.handleInternalFocus,
          onListBlur: this.handleInternalBlur,
          onListClick: this.onAvailableListClick,
          onListDoubleClick: this.onAvailableListDoubleClick,
        })}
        ${renderTransferActions({
          groupLabel: this.localize('transferListActions'),
          moveSelectedRightLabel: this.localize('transferListMoveSelected', undefined, {
            target: selectedHeading,
          }),
          moveAllRightLabel: this.localize('transferListMoveAll', undefined, {
            target: selectedHeading,
          }),
          moveSelectedLeftLabel: this.localize('transferListMoveSelected', undefined, {
            target: availableHeading,
          }),
          moveAllLeftLabel: this.localize('transferListMoveAll', undefined, {
            target: availableHeading,
          }),
          canMoveSelectedRight: !blocked && !full && availSelectAll.checkedCount > 0,
          canMoveAllRight: !blocked && !full && availSelectAll.enabledCount > 0,
          canMoveSelectedLeft: !blocked && selSelectAll.checkedCount > 0,
          canMoveAllLeft: !blocked && selSelectAll.enabledCount > 0,
          onMoveSelectedRight: this.handleMoveSelectedRight,
          onMoveAllRight: this.handleMoveAllRight,
          onMoveSelectedLeft: this.handleMoveSelectedLeft,
          onMoveAllLeft: this.handleMoveAllLeft,
          onFocus: this.handleInternalFocus,
          onBlur: this.handleInternalBlur,
        })}
        ${renderTransferPane({
          pane: 'selected',
          listId: this.selectedListId,
          headingId: `${this.idPrefix}-selected-heading`,
          rowIdPrefix: this.selectedRowPrefix,
          heading: selectedHeading,
          countText: this.formatPaneCount(selSelectAll.checkedCount, visibleSelected.length),
          withoutCounts: this.withoutCounts,
          searchable: this.searchable,
          searchQuery: this._selectedQuery,
          searchPlaceholder: this.localize('transferListSearchPlaceholder'),
          searchAriaLabel: this.localize('transferListSearchSelected'),
          clearLabel: this.localize('clear'),
          selectAllAriaLabel: this.localize('transferListSelectAllSelected'),
          selectAll: selSelectAll,
          disabled: this.effectiveDisabled,
          readonly: this._readonly,
          required: this.required,
          invalid,
          items: visibleSelected,
          checkedValues: this._selectedChecked,
          activeIndex: selActive,
          windowRange: selWindow,
          emptyText:
            this._selectedQuery.trim().length > 0
              ? this.localize('noMatches')
              : this.localize('noData'),
          describedBy,
          reorderable: this.reorderable,
          canMoveUp: canReorder && canReorderSelectedValues(selected, this._selectedChecked, 'up'),
          canMoveDown:
            canReorder && canReorderSelectedValues(selected, this._selectedChecked, 'down'),
          reorderGroupLabel: this.localize('transferListReorderActions'),
          moveUpLabel: this.localize('moveUp'),
          moveDownLabel: this.localize('moveDown'),
          onSelectAllChange: (event) => this.handleSelectAllChange('selected', event),
          onSearchInput: (event) => this.handleSearchInput('selected', event),
          onSearchClear: (event) => this.handleSearchClear('selected', event),
          onListScroll: (event) => this.handleListScroll('selected', event),
          onListKeyDown: (event) => this.handleListKeyDown('selected', event),
          onListFocus: this.handleInternalFocus,
          onListBlur: this.handleInternalBlur,
          onListClick: this.onSelectedListClick,
          onListDoubleClick: this.onSelectedListDoubleClick,
          onMoveUp: () => this.performReorder('up'),
          onMoveDown: () => this.performReorder('down'),
        })}
      </div>
      ${full ? html`<div id=${capacityId}>${this.capacityMessage()}</div>` : nothing}
      ${this._catalog.limitReached ? renderItemLimit(this, this._catalog.items.length) : nothing}
      ${renderFormControlHintError({
        errorTextSlot: !this.slotPresence.hasResolved('error'),
        idPrefix: this.idPrefix,
        hint: hintText,
        errorText,
        hasHint: supporting.hasHint,
        hasError: supporting.hasError,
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
    'lr-transfer-list': LyraTransferList;
  }
}
