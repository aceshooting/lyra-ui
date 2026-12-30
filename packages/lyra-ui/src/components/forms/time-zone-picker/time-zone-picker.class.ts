import { html, nothing, svg, type SVGTemplateResult, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { setCustomState, hasCustomState } from '../../../internal/custom-states.js';
import { describesUnexposedRequired } from '../../../internal/form-control-template.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { isLiveDisabled } from '../../../internal/form-associated.js';
import { iconFrame } from '../../../internal/icons.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { writeCatalogProperty, normalizeSelectionValue, snapshotSelectionCatalog, type SelectionCatalogEntry, type SelectionCatalogRow } from '../../../internal/selection-catalog.js';
import { getTimeZoneCodes, type LyraTimeZoneCatalog } from '../../../time-zones.js';
import { LyraCatalogPickerBase, type LyraCatalogPickerChangeDetail, type LyraCatalogPickerEventMap } from '../catalog-picker-base.js';
import { styles } from '../catalog-picker-base.styles.js';
import { timeZonePickerStyles } from './time-zone-picker.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_catalogPickerSearchLoadFailed, LYRA_DEFAULT_timeZonePickerLabel } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_catalogPickerInputLimit, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_notInCatalog, LYRA_DEFAULT_retry, LYRA_DEFAULT_select, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraTimeZoneCatalog, LyraTimeZoneEntry } from '../../../time-zones.js';
export type LyraTimeZoneChangeDetail = LyraCatalogPickerChangeDetail;
/** How default option labels format IANA identifiers: readable spaces (`'display'`) or raw codes (`'iana'`). */
export type LyraTimeZoneLabelFormat = 'display' | 'iana';
/** Trigger layout mode: standard full display-input (`'full'`) or compact icon-only expandable trigger (`'compact'`). */
export type LyraTimeZoneTriggerDisplay = 'full' | 'compact';
export interface LyraTimeZonePickerEventMap extends LyraCatalogPickerEventMap {}
const TIME_ZONE_LABEL_FORMAT = literalSetConverter<LyraTimeZoneLabelFormat>(['display', 'iana'], 'display');
const TIME_ZONE_TRIGGER_DISPLAY = literalSetConverter<LyraTimeZoneTriggerDisplay>(['full', 'compact'], 'full');
let defaultEntries: readonly SelectionCatalogEntry[] | undefined;

function timeZoneGlobeIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="12" cy="12" r="9"></circle><path d="M3 12h18"></path><path d="M12 3a13.5 13.5 0 0 1 0 18a13.5 13.5 0 0 1 0-18Z"></path>`);
}

/**
 * `<lr-time-zone-picker>` — a form-associated time-zone identifier selector.
 * Defaults to UTC and the runtime's supported IANA identifiers without choosing a zone.
 * Default labels retain the identifier, replacing underscores with spaces for readability.
 * Supply an explicit catalog to keep server and client inventories identical.
 * Opt-in searchable filters identifiers and labels without changing the committed form value.
 * Catalogs preserve caller order and contiguous groups. Identifiers are trimmed, case-sensitive
 * and never canonicalized. Unavailable or disabled values remain visible and invalid.
 * Programmatic changes and reset emit no selection events. Selection does not change the
 * application's time zone or calculate offsets, clocks or daylight-saving transitions.
 *
 * @customElement lr-time-zone-picker
 * @slot start - Decorative adornment before the selected value or search input.
 * @slot end - Decorative adornment after the selected value or search input.
 * @slot compact-icon - Replaces the built-in globe icon in `trigger-display="compact"` mode.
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
 * @csspart select-trigger - The visible trigger or filter frame.
 * @csspart select-display-input - The committed name or optional filter input.
 * @csspart compact-trigger - Compact icon-only toggle button rendered while collapsed in `trigger-display="compact"` mode.
 * @csspart compact-icon - Icon wrapper inside `compact-trigger`.
 * @cssprop [--lr-time-zone-picker-compact-bg=var(--lr-color-surface)] - Resting background of `compact-trigger`.
 * @cssprop [--lr-time-zone-picker-compact-border-color=var(--lr-color-border)] - Resting border color of `compact-trigger`.
 * @cssprop [--lr-time-zone-picker-compact-color=var(--lr-color-text)] - Icon color of `compact-trigger`.
 * @cssprop [--lr-time-zone-picker-compact-radius=var(--lr-form-control-radius)] - Corner radius of `compact-trigger`.
 * @cssprop [--lr-time-zone-picker-compact-hover-bg=var(--lr-color-brand-quiet)] - Hover background of `compact-trigger`.
 * @cssprop [--lr-time-zone-picker-compact-hover-border-color=var(--lr-time-zone-picker-compact-border-color)] - Hover border color of `compact-trigger`.
 * @cssprop --lr-time-zone-picker-compact-active-bg - Pressed background of `compact-trigger`; derived from hover when unset.
 * @cssprop [--lr-time-zone-picker-expanded-inline-size=var(--lr-size-16rem)] - Inline size of the expanded display-input wrapper in `trigger-display="compact"` mode.
 * @cssstate expanded - Matches while `trigger-display="compact"` is expanded to show the display-input.
 * @csspart select-listbox - The offered time zones.
 * @csspart select-option-overflow - Count of rows outside the 1,000-option popup ceiling; searchable mode can filter to them.
 * @csspart select-option - A time-zone option.
 * @csspart select-option-sub - The time-zone identifier.
 * @csspart select-group-label - A caller-provided group heading.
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
 * @event {Event} input - User selection changed the committed value and form state.
 * @event lr-input - User selection changed the committed value.
 * @event {Event} change - Fired once after a user selection or clear.
 * @event lr-change - User selection changed the committed value.
 * @event lr-change-request - A user selection or clear is about to change the value;
 *   `detail: { value, previousValue }` carries the proposed code while `value` still holds the
 *   current one. Cancelable: `preventDefault()` keeps the current value and none of
 *   `input`/`lr-input`/`change`/`lr-change`/`lr-clear` follow. A listener may resolve it by
 *   assigning `value` itself, which supersedes the proposal (a same-value write included).
 *   Programmatic writes, reset/restoration and re-picking the current option emit no request.
 * @event lr-invalid - Native invalid alias. Cancelable: preventDefault suppresses validation UI.
 * @event {FocusEvent} focus - Re-dispatched from the visible control, bubbling and composed.
 * @event {FocusEvent} blur - Re-dispatched from the visible control, bubbling and composed.
 * @status stable
 * @since 25.5.0
 */
export class LyraTimeZonePicker extends LyraCatalogPickerBase {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    catalogPickerInputLimit: LYRA_DEFAULT_catalogPickerInputLimit,
    catalogPickerSearchLoadFailed: LYRA_DEFAULT_catalogPickerSearchLoadFailed,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    notInCatalog: LYRA_DEFAULT_notInCatalog,
    retry: LYRA_DEFAULT_retry,
    select: LYRA_DEFAULT_select,
    timeZonePickerLabel: LYRA_DEFAULT_timeZonePickerLabel,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, srOnly, styles, timeZonePickerStyles];
  private _timeZones?: readonly SelectionCatalogEntry[];
  private _triggerDisplay: LyraTimeZoneTriggerDisplay = 'full';
  private _allowUnknownValue = false;
  @state() private compactExpanded = false;
  private compactTransitioning = false;
  private compactExpandToken = 0;
  private compactReturnFocusOnHide = true;
  /** A press on the retry action closes the list, but the action must stay mounted to take the click. */
  private pressingRetry = false;
  private readonly compactPointer = new DocumentPointerListener(this, (event) => {
    if (!this.compactExpanded) return;
    const path = event.composedPath();
    if (path.includes(this)) {
      this.pressingRetry = Boolean(this.control?.open) && path.some((node) => isElementNode(node) && node.matches('[part="search-retry"]'));
      return;
    }
    this.compactReturnFocusOnHide = false;
    if (!this.control?.open) void this.collapseCompact(false);
  });

  /** Trigger presentation: `'full'` (default) renders the full display-input immediately;
   *  `'compact'` renders an icon-only button that expands into the display-input and opens the
   *  options on activation, then collapses back and returns focus on Escape or selection.
   * @attr trigger-display
   * @default 'full' */
  @property({ attribute: 'trigger-display', reflect: true, converter: TIME_ZONE_TRIGGER_DISPLAY })
  get triggerDisplay(): LyraTimeZoneTriggerDisplay { return this._triggerDisplay; }
  set triggerDisplay(next: LyraTimeZoneTriggerDisplay) {
    const normalized = TIME_ZONE_TRIGGER_DISPLAY.normalizeReflected(this, 'trigger-display', next);
    const old = this._triggerDisplay;
    if (old === normalized) return;
    this._triggerDisplay = normalized;
    if (normalized !== 'compact') this.resetCompactState();
    this.requestUpdate('triggerDisplay', old);
  }

  /** How default labels without a caller `label` override are formatted: `'display'` replaces
   *  underscores with spaces (`'America/New York'`); `'iana'` keeps the raw IANA identifier
   *  (`'America/New_York'`). Both forms remain searchable.
   * @attr label-format
   * @default 'display' */
  @property({ attribute: 'label-format', reflect: true, converter: TIME_ZONE_LABEL_FORMAT })
  labelFormat: LyraTimeZoneLabelFormat = 'display';

  /** Accepts and displays committed identifiers absent from the catalog (such as legacy IANA
   *  aliases) as valid values instead of raising a `customError` catalog mismatch. Explicit
   *  disabled catalog entries remain invalid.
   * @attr allow-unknown-value
   * @default false */
  @property({ type: Boolean, attribute: 'allow-unknown-value', reflect: true })
  get allowUnknownValue(): boolean { return this._allowUnknownValue; }
  set allowUnknownValue(next: boolean) {
    const normalized = Boolean(next);
    const old = this._allowUnknownValue;
    if (old === normalized) return;
    this._allowUnknownValue = normalized;
    this.updateValidity();
    this.requestUpdate('allowUnknownValue', old);
  }

  /** Clone-owned ordered catalog, capped at 1024 rows. Undefined/null restores runtime defaults; [] stays empty. */
  @property({ attribute: false })
  get timeZones(): LyraTimeZoneCatalog | undefined { return this._timeZones; }
  set timeZones(value: LyraTimeZoneCatalog | null | undefined) {
    writeCatalogProperty(this, 'timeZones', this._timeZones,
      () => snapshotSelectionCatalog(value, normalizeSelectionValue),
      catalog => { this._timeZones = catalog; },
      () => this.updateValidity());
  }

  protected override get allowsUnknownValue(): boolean { return this._allowUnknownValue; }
  protected override get rowCacheKey(): string { return `${this.effectiveLocale}\u0000${this.labelFormat}`; }
  protected override get entries(): readonly SelectionCatalogEntry[] {
    return this._timeZones ?? (defaultEntries ??= Object.freeze(getTimeZoneCodes().map((code) => Object.freeze({ code }))));
  }
  protected override get pickerLabel(): string { return this.localize('timeZonePickerLabel'); }
  protected override resolveSingleRow(entry: SelectionCatalogEntry): SelectionCatalogRow {
    const readableName = entry.code.replace(/_/g, ' ');
    const defaultLabel = this.labelFormat === 'iana' ? entry.code : readableName;
    const label = entry.label ?? defaultLabel;
    return Object.freeze({ ...entry, label, searchText: [entry.code, readableName, label].join(' ') });
  }
  protected override resolveRows(): readonly SelectionCatalogRow[] {
    return Object.freeze(this.entries.map((entry) => this.resolveSingleRow(entry)));
  }

  private get isCompactCollapsed(): boolean {
    return this._triggerDisplay === 'compact' && !this.compactExpanded;
  }

  private get compactTriggerEl(): HTMLButtonElement | null {
    return this.renderRoot?.querySelector<HTMLButtonElement>('[part="compact-trigger"]') ?? null;
  }

  private get currentCompactValueLabel(): string {
    if (!this.value) return '';
    const entry = this.entries.find((candidate) => candidate.code === this.value);
    if (entry) return this.resolveSingleRow(entry).label;
    if (this._allowUnknownValue) return this.resolveSingleRow(Object.freeze({ code: this.value })).label;
    return this.value;
  }

  private syncExpandedState(): void {
    setCustomState(this.internals, 'expanded', this.compactExpanded);
  }

  private resetCompactState(): void {
    this.compactExpandToken += 1;
    this.compactTransitioning = false;
    this.compactReturnFocusOnHide = true;
    this.compactPointer.unbind();
    if (this.compactExpanded) {
      this.compactExpanded = false;
      this.syncExpandedState();
    }
  }

  /** @internal */
  override [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.isCompactCollapsed ? this.compactTriggerEl : super[VALIDITY_ANCHOR]();
  }

  override focus(options?: FocusOptions): void {
    if (this.isCompactCollapsed) {
      if (this.deferFocusUntilRendered(options)) return;
      if (!isLiveDisabled(this)) this.compactTriggerEl?.focus(options);
      return;
    }
    super.focus(options);
  }

  override blur(): void {
    if (this.isCompactCollapsed) {
      this.compactTriggerEl?.blur();
      return;
    }
    super.blur();
  }

  override click(): void {
    if (deferClick(this)) return;
    if (this.isCompactCollapsed) {
      if (!isLiveDisabled(this)) this.compactTriggerEl?.click();
      return;
    }
    super.click();
  }

  override disconnectedCallback(): void {
    this.resetCompactState();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.resetCompactState();
    super.adoptedCallback();
  }

  override formResetCallback(): void {
    this.resetCompactState();
    super.formResetCallback();
  }

  override formDisabledCallback(disabled: boolean): void {
    if (disabled) this.resetCompactState();
    super.formDisabledCallback(disabled);
  }

  protected override interactionChanged(): void {
    super.interactionChanged();
    if (!this.isCompactCollapsed) return;
    if (this.compactTransitioning) {
      void this.updateComplete.then(() => {
        if (this.isConnected && this.isCompactCollapsed) {
          const invalid = this.slots.hasResolved('error') || Boolean(this.errorText) || hasCustomState(this.internals, 'user-invalid');
          this.compactTriggerEl?.setAttribute('aria-invalid', invalid ? 'true' : 'false');
        }
      });
      return;
    }
    this.requestUpdate('compactValidation', null);
  }

  private readonly expandCompact = async (): Promise<void> => {
    if (!this.isCompactCollapsed || isLiveDisabled(this)) return;
    const token = ++this.compactExpandToken;
    this.compactTransitioning = true;
    this.compactReturnFocusOnHide = true;
    this.compactExpanded = true;
    this.syncExpandedState();
    this.compactPointer.bind();
    try {
      await this.updateComplete;
      if (token !== this.compactExpandToken || !this.isConnected || !this.compactExpanded || isLiveDisabled(this)) return;
      const child = this.control;
      if (!child) return;
      await child.updateComplete;
      if (token !== this.compactExpandToken || !this.isConnected || !this.compactExpanded || isLiveDisabled(this)) return;
      child.focus({ preventScroll: true });
      await child.show();
    } finally {
      if (token === this.compactExpandToken) this.compactTransitioning = false;
    }
  };

  private readonly collapseCompact = async (returnFocus: boolean): Promise<void> => {
    if (!this.compactExpanded) return;
    const token = ++this.compactExpandToken;
    this.compactTransitioning = true;
    this.compactPointer.unbind();
    this.compactExpanded = false;
    this.syncExpandedState();
    try {
      await this.updateComplete;
      if (token !== this.compactExpandToken || !this.isConnected || this.compactExpanded) return;
      if (returnFocus && !isLiveDisabled(this)) this.compactTriggerEl?.focus({ preventScroll: true });
    } finally {
      if (token === this.compactExpandToken) this.compactTransitioning = false;
    }
  };

  private readonly onCompactTriggerClick = (): void => {
    void this.expandCompact();
  };

  private readonly onCompactTriggerKeyDown = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      void this.expandCompact();
    }
  };

  private readonly onCompactTriggerFocus = (event: FocusEvent): void => {
    if (!this.compactTransitioning) relayNativeEvent(this, event);
  };

  private readonly onCompactTriggerBlur = (event: FocusEvent): void => {
    if (!this.compactTransitioning) relayNativeEvent(this, event);
  };

  private readonly onExpandedHide = (event: Event): void => {
    if (!this.compactExpanded || event.target !== this.control) return;
    if (this.pressingRetry) {
      this.pressingRetry = false;
      return;
    }
    queueMicrotask(() => {
      if (this.compactExpanded && !this.control?.open) void this.collapseCompact(this.compactReturnFocusOnHide);
    });
  };

  private readonly onExpandedKeyDown = (event: KeyboardEvent): void => {
    if (!this.compactExpanded || event.isComposing || event.key !== 'Escape') return;
    if (!this.control?.open) {
      event.preventDefault();
      event.stopPropagation();
      void this.collapseCompact(true);
    }
  };

  private onExpandedFocusIn(): void {
    // Focus can return to the same control after an outside dismissal was vetoed.
    this.compactReturnFocusOnHide = true;
  }

  private readonly onExpandedFocusOut = (event: FocusEvent): void => {
    if (this.compactTransitioning || !this.compactExpanded) return;
    const next = event.relatedTarget;
    if (!isElementNode(next) || composedContains(this, next)) return;
    this.compactReturnFocusOnHide = false;
    const control = this.control;
    // Scripted focus moves can reach focusout before the child has offered its cancelable hide.
    void control?.updateComplete.then(() => {
      if (!this.compactReturnFocusOnHide && control === this.control && !control.open) void this.collapseCompact(false);
    });
  };

  override render(): TemplateResult {
    if (this._triggerDisplay !== 'compact') return super.render();
    if (this.compactExpanded) {
      return html`<div
        class="compact-expanded"
        @lr-hide=${this.onExpandedHide}
        @keydown=${this.onExpandedKeyDown}
        @focusin=${this.onExpandedFocusIn}
        @focusout=${this.onExpandedFocusOut}
      >${super.render()}</div>`;
    }
    const normalizedLabel = normalizeLabel(this.label);
    const hostName = hostAriaLabel(this);
    const hasLabelSlot = this.slots.has('label');
    const usesLabelSlot = hostName === null && this.slots.hasResolved('label');
    const accessibleName = hostName ?? normalizedLabel ?? this.pickerLabel;
    const currentLabel = this.currentCompactValueLabel;
    const tooltipName = usesLabelSlot ? '' : accessibleName;
    const tooltip = tooltipName && currentLabel ? `${tooltipName}: ${currentLabel}` : currentLabel || tooltipName;
    const hasErrorSlot = this.slots.has('error');
    const hasHintSlot = this.slots.has('hint');
    const hasResolvedErrorSlot = this.slots.hasResolved('error');
    const hasResolvedHintSlot = this.slots.hasResolved('hint');
    const hasError = hasErrorSlot || Boolean(this.errorText);
    const hasHint = hasHintSlot || Boolean(this.hint);
    const requiredCue = this.required && this.localize('fieldRequired');
    const requiredTextId = describesUnexposedRequired(requiredCue, hasResolvedErrorSlot ? undefined : this.errorText) ? 'compact-required' : '';
    const describedBy = [
      currentLabel ? 'compact-value' : '',
      hasError ? 'compact-error' : '',
      hasHint ? 'compact-hint' : '',
      requiredTextId,
    ].filter(Boolean).join(' ');
    const invalid = hasResolvedErrorSlot || Boolean(this.errorText) || hasCustomState(this.internals, 'user-invalid');
    return html`<button
      part="compact-trigger"
      type="button"
      aria-label=${accessibleName}
      aria-labelledby=${usesLabelSlot ? 'compact-label' : nothing}
      aria-describedby=${describedBy || nothing}
      aria-invalid=${invalid ? 'true' : 'false'}
      aria-expanded="false"
      aria-haspopup="listbox"
      title=${tooltip || nothing}
      ?disabled=${this.effectiveDisabled}
      @click=${this.onCompactTriggerClick}
      @keydown=${this.onCompactTriggerKeyDown}
      @focus=${this.onCompactTriggerFocus}
      @blur=${this.onCompactTriggerBlur}
    ><span part="compact-icon" aria-hidden="true"><slot name="compact-icon">${timeZoneGlobeIcon()}</slot></span></button>${hostName === null && hasLabelSlot
      ? html`<span id="compact-label" hidden><slot name="label"></slot></span>`
      : nothing}${currentLabel
      ? html`<span id="compact-value" class="sr-only">${currentLabel}</span>`
      : nothing}${hasError
      ? html`<span id="compact-error" class="sr-only"><slot name="error">${hasResolvedErrorSlot ? nothing : this.errorText}</slot></span>`
      : nothing}${hasHint
      ? html`<span id="compact-hint" class="sr-only"><slot name="hint">${hasResolvedHintSlot ? nothing : this.hint}</slot></span>`
      : nothing}${requiredTextId
      ? html`<span id=${requiredTextId} class="sr-only">${requiredCue}</span>`
      : nothing}`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-time-zone-picker': LyraTimeZonePicker; } }
