import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { getListFormat } from '../../../internal/intl-cache.js';
import { writeCatalogProperty, type SelectionCatalogEntry, type SelectionCatalogRow } from '../../../internal/selection-catalog.js';
import { LyraCatalogPickerBase, type LyraCatalogPickerChangeDetail, type LyraCatalogPickerEventMap } from '../catalog-picker-base.js';
import { styles } from '../catalog-picker-base.styles.js';
import { DEFAULT_CURRENCY_ENTRIES, normalizeCurrencyCatalog, normalizeCurrencyValue } from './currency-catalog.js';
import { resolveCurrencyPresentation } from './currency-presentation.js';
import type { LyraCurrencyCatalog } from './currency-types.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_catalogPickerSearchLoadFailed, LYRA_DEFAULT_currencyPickerLabel } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_catalogPickerInputLimit, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_notInCatalog, LYRA_DEFAULT_retry, LYRA_DEFAULT_select, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraCurrencyCatalog, LyraCurrencyEntry } from './currency-types.js';
export type LyraCurrencyChangeDetail = LyraCatalogPickerChangeDetail;
export interface LyraCurrencyPickerEventMap extends LyraCatalogPickerEventMap {}

/**
 * `<lr-currency-picker>` — a form-associated currency-code selector.
 *
 * The trigger shows the committed ISO code; options pair code-only type-ahead with localized
 * names and symbols. Omission uses a pinned catalog of 176 currency, fund and metal codes.
 * Supply `currencies` for an ordered application subset, literal display overrides or contiguous
 * groups. Opt into `searchable` for code, localized name and regular/narrow symbol filtering.
 * Filter text is transient: typing never commits a currency or emits selection events.
 * As in the composed combobox, text equal to the selected code keeps the full list available.
 *
 * Empty values remain uncommitted. Unknown, malformed and subsequently disabled values remain
 * visible and invalid until replaced or cleared. Programmatic changes, catalog updates, locale
 * changes and form reset are silent. A user commit emits input, lr-input, change and lr-change
 * exactly once, after the value and outer form state have changed.
 *
 * The outer field owns form submission, defaults and validation. The composed select or combobox supplies
 * supported keyboard, popup and field chrome behavior. Selection does not convert amounts,
 * persist a preference, fetch exchange rates or change the page locale.
 *
 * @customElement lr-currency-picker
 * @slot start - Decorative adornment before the selected value or search input.
 * @slot end - Decorative adornment after the selected value or search input.
 * @slot label - Custom field label.
 * @slot hint - Custom field guidance.
 * @slot error - Custom validation guidance.
 * @csspart form-control - The field wrapper.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for an unset
 *   `positioningStrategy`, read from computed style when the list opens; an explicit
 *   `positioning-strategy` on the instance always wins.
 * @csspart form-control-label - The field label.
 * @csspart select-trigger - The select trigger or searchable input container.
 * @csspart select-display-input - The selected code or editable filter input.
 * @csspart select-listbox - The currency listbox.
 * @csspart select-option-overflow - Count of rows outside the 1,000-option popup ceiling; searchable mode can filter to them.
 * @csspart select-option - A currency option.
 * @csspart select-option-sub - The option descriptive subtext.
 * @csspart select-group-label - A caller-supplied contiguous group heading.
 * @csspart select-clear-button - The optional clear action.
 * @csspart limit - Catalog input-loss notice, separate from the popup render-window overflow.
 * @csspart search-error - Localized notice when the optional filter cannot be loaded.
 * @csspart search-retry - Button that retries loading the filter.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Invalid resting border color.
 * @event lr-load-error - The optional filter could not be loaded. `detail: { error }` carries the underlying load failure. The compact picker remains available.
 * @event lr-show - Cancelable request to open the options.
 * @event lr-hide - Request to close the options; an ordinary transition can be vetoed.
 * @event lr-after-show - The options finished opening.
 * @event lr-after-hide - The options finished closing.
 * @event lr-activate - An enabled option was activated, including a repeated selection.
 * @event lr-clear - The clear action emptied the selection.
 * @csspart hint - Field guidance.
 * @csspart error - Validation guidance.
 * @event {Event} input - Fired after a user selection updates the committed value and form state.
 * @event lr-input - User selection changed the committed value.
 * @event {Event} change - Fired once after an accepted user selection or clear.
 * @event lr-change - User selection changed the committed value.
 * @event lr-change-request - A user selection or clear is about to change the value;
 *   `detail: { value, previousValue }` carries the proposed code while `value` still holds the
 *   current one. Cancelable: `preventDefault()` keeps the current value and none of
 *   `input`/`lr-input`/`change`/`lr-change`/`lr-clear` follow. A listener may resolve it by
 *   assigning `value` itself, which supersedes the proposal (a same-value write included).
 *   Programmatic writes, reset/restoration and re-picking the current option emit no request.
 * @event lr-invalid - Native invalid alias. Cancelable: preventDefault() suppresses validation UI.
 * @event {FocusEvent} focus - Re-dispatched from the visible control as a bubbling, composed event.
 * @event {FocusEvent} blur - Re-dispatched from the visible control as a bubbling, composed event.
 * @status stable
 * @since 25.5.0
 */
export class LyraCurrencyPicker extends LyraCatalogPickerBase {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    catalogPickerInputLimit: LYRA_DEFAULT_catalogPickerInputLimit,
    catalogPickerSearchLoadFailed: LYRA_DEFAULT_catalogPickerSearchLoadFailed,
    currencyPickerLabel: LYRA_DEFAULT_currencyPickerLabel,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    notInCatalog: LYRA_DEFAULT_notInCatalog,
    retry: LYRA_DEFAULT_retry,
    select: LYRA_DEFAULT_select,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];
  private _currencies?: readonly SelectionCatalogEntry[];
  /** Clone-owned, bounded catalog snapshot. Undefined/null restores defaults; [] stays empty. */
  @property({ attribute: false })
  get currencies(): LyraCurrencyCatalog | undefined { return this._currencies; }
  set currencies(next: LyraCurrencyCatalog | null | undefined) {
    writeCatalogProperty(this, 'currencies', this._currencies,
      () => normalizeCurrencyCatalog(next),
      catalog => { this._currencies = catalog; },
      () => this.updateValidity());
  }
  protected override get entries(): readonly SelectionCatalogEntry[] { return this._currencies ?? DEFAULT_CURRENCY_ENTRIES; }
  protected override get pickerLabel(): string { return this.localize('currencyPickerLabel'); }
  protected override normalizeValue(value: unknown): string { return normalizeCurrencyValue(value); }
  protected override resolveRows(): readonly SelectionCatalogRow[] { return resolveCurrencyPresentation(this.entries, this.effectiveLocale); }
  protected override resolveSingleRow(entry: SelectionCatalogEntry): SelectionCatalogRow | undefined {
    return resolveCurrencyPresentation([entry], this.effectiveLocale)[0];
  }
  protected override optionDisplay(row: SelectionCatalogRow): { label: string; sub: string } {
    // The code is the option label already: a name or symbol that fell back to it (a custom code)
    // repeats nothing new, nor does a symbol equal to the name.
    const parts = [...new Set([row.label, row.symbol])]
      .filter((text): text is string => Boolean(text) && text !== row.code);
    return {
      label: row.code,
      sub: parts.length <= 1 ? parts[0] ?? '' : getListFormat(this.effectiveLocale, { type: 'unit', style: 'narrow' }).format(parts),
    };
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-currency-picker': LyraCurrencyPicker; } }
