import type { PropertyValues, TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import {
  deferredPlaceReady,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  blankNumberConverter,
  falseDefaultSpellcheckConverter,
  normalizeAutocorrect,
  declaredDefaultConverter,
  optionalStringConverter,
} from '../../../internal/converters.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import {
  FormAssociated,
  isBarredFromValidation,
  isEditEcho,
  isLiveDisabled,
} from '../../../internal/form-associated.js';
import { formControlSupportingState } from '../../../internal/form-control-template.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { isHandledOrComposingKey, isModifiedOrComposingKey } from '../../../internal/key-guards.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { LyraElement, type LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import {
  AutocorrectState,
  installNativeInputModeAliases,
  installNativeSelectionAccessors,
  nativeAutocorrectAttribute,
  setNativeRangeText,
} from '../../../internal/native-text-control.js';
import { activateOverlay, type OverlayHandle } from '../../../internal/overlay-manager.js';
import { outsidePressHandler } from '../../../internal/popup-controller.js';
import { revealRow } from '../../../internal/reveal-row.js';
import type { LyraSelectionDirection } from '../../../internal/shared-unions.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { submitOnEnter } from '../../../internal/submit-on-enter.js';
import { emitValueEvents } from '../../../internal/value-events.js';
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
import { renderSearchQueryInput } from './search-query-input-render.js';
import { styles } from './search-query-input.styles.js';
import {
  buildSearchSuggestions,
  extractActiveDraftSegment,
  extractCommittedFacetsFromDraft,
  formatFacetToken,
  normalizeMaxSearchTokens,
  normalizeSearchQueryTokens,
  parseSearchQuery,
  scanSearchQuery,
  sanitizeSearchFacets,
  serializeSearchQuery,
  splitTokensToChipsAndDraft,
  type LyraSearchFacet,
  type LyraSearchFacetToken,
  type LyraSearchQueryToken,
  type LyraSearchSuggestion,
} from './search-query-parser.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_searchQueryLabel, LYRA_DEFAULT_searchQuerySuggestions, LYRA_DEFAULT_searchQueryTokenRemoved, LYRA_DEFAULT_searchQueryTokensLimit } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_removeWithContext, LYRA_DEFAULT_search, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export {
  DEFAULT_MAX_SEARCH_TOKENS,
  LYRA_SEARCH_OPERATORS,
  MAX_ALLOWED_SEARCH_TOKENS,
  parseSearchQuery,
  serializeSearchQuery,
  type LyraSearchFacet,
  type LyraSearchFacetOption,
  type LyraSearchFacetToken,
  type LyraSearchOperator,
  type LyraSearchQueryToken,
} from './search-query-parser.js';

const SEARCH_QUERY_APPEARANCE = appearanceConverter('outlined');
const EMPTY_FACETS: readonly LyraSearchFacet[] = Object.freeze([]);
const EMPTY_TOKENS: readonly LyraSearchQueryToken[] = Object.freeze([]);
const EMPTY_CHIPS: readonly LyraSearchFacetToken[] = Object.freeze([]);

/** Detail of `lr-input` and `lr-change` from `<lr-search-query-input>`. */
export interface LyraSearchQueryEventDetail {
  readonly value: string;
  readonly tokens: readonly LyraSearchQueryToken[];
}

/** Detail of `lr-search` from `<lr-search-query-input>`. */
export interface LyraSearchQuerySearchDetail extends LyraSearchQueryEventDetail {
  /** The search text. */
  readonly query: string;
  /** @deprecated Use `query`. */
  readonly value: string;
}

export interface LyraSearchQueryInputEventMap {
  input: Event;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-invalid': CustomEvent<null>;
  'lr-input': CustomEvent<LyraEventDetailSnapshot<LyraSearchQueryEventDetail>>;
  'lr-change': CustomEvent<LyraEventDetailSnapshot<LyraSearchQueryEventDetail>>;
  'lr-search': CustomEvent<LyraEventDetailSnapshot<LyraSearchQuerySearchDetail>>;
  'lr-clear': CustomEvent<null>;
}

class LyraSearchQueryInputBase extends LyraElement<LyraSearchQueryInputEventMap> {}

/**
 * `<lr-search-query-input>` — a form-associated tokenized facet search query bar supporting
 * structured `facet:op:value` chips (such as `status:open`, `-level:debug`, `latency:>=250`,
 * `author:"Ada Lovelace"`) alongside free-text search terms and contextual autocomplete.
 *
 * Bidirectional synchronization keeps `value` (the canonical serialized query string submitted in
 * `FormData`) and `tokens` (the parsed frozen token array) aligned synchronously. Programmatic
 * writes to `value` or `tokens` remain silent; user edits emit native `input`/`change` paired with
 * `lr-input`/`lr-change`, and Enter (when no suggestion is active) or the submit button emits
 * `lr-search`.
 *
 * Contextual autocomplete opens in a managed nonmodal listbox positioned via `positioner.ts` and
 * `activateOverlay()`, suggesting matching `facets` before a delimiter and operators/options after
 * a facet key. `ArrowDown`/`ArrowUp` move the active suggestion (`aria-activedescendant`),
 * `Enter`/`Tab` accept the active suggestion, `Backspace` on an empty draft removes the last chip
 * with a polite light-DOM announcement, and `Escape` dismisses the popup.
 *
 * @customElement lr-search-query-input
 * @slot label - Custom label content.
 * @slot hint - Supporting hint text.
 * @slot error - Validation error message.
 * @slot error-text - Deprecated. Use the `error` slot, which is shown instead when both have content.
 * @slot start - Leading adornment inside the query bar before tokens.
 * @slot end - Trailing adornment inside the query bar after the text input.
 * @slot clear-icon - Replaces the built-in clear button icon.
 * @slot submit-icon - Replaces the built-in search submit icon.
 * @event {Event} input - Bubbling, composed, non-cancelable native notification fired when the user edits the query or modifies chips.
 * @event {Event} change - Bubbling, composed, non-cancelable native notification fired when the user commits a query change.
 * @event {FocusEvent} focus - Native `FocusEvent` relayed from the internal search input.
 * @event {FocusEvent} blur - Native `FocusEvent` relayed from the internal search input.
 * @event lr-invalid - Fired when constraint validation fails. Cancelable: calling `preventDefault()` cancels the native `invalid` event and suppresses the browser bubble.
 * @event lr-input - Fired on live query edits; detail is `{ value, tokens }` with a frozen token snapshot.
 * @event lr-change - Fired when a query change commits (chip add/remove, clear, blur, or submit); detail is `{ value, tokens }`.
 * @event lr-search - Fired on Enter (when no popup suggestion is being accepted) or when clicking the submit button; detail is `{ query, tokens }`, and the deprecated `value` repeats `query`.
 * @event lr-clear - Fired after the clear button empties the query and its chips.
 * @csspart form-control - Outer wrapper around label, query bar, listbox, error, and hint.
 * @csspart form-control-label - The visible `<label>` element.
 * @csspart input-wrapper - The bordered query bar container and popup positioning anchor.
 * @csspart tokens - Container around committed facet chips (`display: contents` by default).
 * @csspart token - An individual committed facet chip (`data-negated` when negated).
 * @csspart token-key - Facet key and operator label inside a token chip.
 * @csspart token-value - Facet value text inside a token chip.
 * @csspart token-remove - Remove button inside a token chip.
 * @csspart input - The internal native `<input role="combobox">` element.
 * @csspart start - Wrapper around the `start` adornment slot; hidden when empty.
 * @csspart end - Wrapper around the `end` adornment slot; hidden when empty.
 * @csspart clear-button - Clear query button shown when `clearable` or `with-clear` is set and the query is non-empty.
 * @csspart submit-button - Search submit action button.
 * @csspart listbox - The floating autocomplete suggestions popover.
 * @csspart option - An individual suggestion row inside the listbox.
 * @csspart option-label - Primary label text inside a suggestion row.
 * @csspart option-description - Secondary description text inside a suggestion row.
 * @csspart option-meta - Trailing key/operator metadata badge inside a suggestion row.
 * @csspart hint - Supporting hint text container.
 * @csspart error - Validation error text container.
 * @cssprop [--lr-search-query-input-fill=var(--lr-color-surface)] - Resting background of the query bar.
 * @cssprop [--lr-search-query-input-border-color=var(--lr-color-border)] - Resting border color of the query bar.
 * @cssprop [--lr-search-query-input-focus-border-color=var(--lr-color-brand)] - Border color while focus is within the query bar.
 * @cssprop [--lr-search-query-input-invalid-border-color=var(--lr-color-danger)] - Border color while matching `:state(user-invalid)`.
 * @cssprop [--lr-search-query-input-radius=var(--lr-form-control-radius)] - Corner radius of the query bar and action buttons (`pill` sets `--lr-radius-pill`).
 * @cssprop [--lr-search-query-input-padding] - Padding inside the query bar, scaled by `size`.
 * @cssprop [--lr-search-query-input-gap=var(--lr-space-xs)] - Flex gap inside the query bar.
 * @cssprop [--lr-search-query-input-font-size=var(--lr-form-control-font-size)] - Font size of the query bar.
 * @cssprop [--lr-search-query-input-control-min-height=var(--lr-form-control-height)] - Minimum block size of the query bar.
 * @cssprop --lr-search-query-input-control-height - Exact block size override for the query bar; unset by default.
 * @cssprop [--lr-search-query-input-input-inline-size=var(--lr-size-8rem)] - Flex basis of the inline draft `<input>`.
 * @cssprop [--lr-search-query-input-min-input-inline-size=var(--lr-size-4rem)] - Minimum inline size of the inline draft `<input>`.
 * @cssprop [--lr-search-query-input-placeholder-color=var(--lr-color-text-quiet)] - Placeholder text color.
 * @cssprop [--lr-search-query-input-token-bg=var(--lr-color-brand-quiet)] - Background of positive facet chips.
 * @cssprop [--lr-search-query-input-token-color=var(--lr-color-text)] - Text color of positive facet chips.
 * @cssprop [--lr-search-query-input-token-key-color=inherit] - Text color of the facet key/operator inside chips.
 * @cssprop [--lr-search-query-input-negated-token-bg=var(--lr-color-danger-quiet)] - Background of negated (`-facet:value`) chips.
 * @cssprop [--lr-search-query-input-negated-token-color=var(--lr-color-text)] - Text color of negated chips.
 * @cssprop [--lr-search-query-input-token-padding] - Padding inside facet chips, scaled by `size`.
 * @cssprop [--lr-search-query-input-token-gap=var(--lr-space-2xs)] - Gap inside facet chips.
 * @cssprop [--lr-search-query-input-token-radius=var(--lr-radius)] - Corner radius of facet chips (`pill` sets `--lr-radius-pill`).
 * @cssprop [--lr-search-query-input-action-hover-bg=var(--lr-color-surface-raised)] - Hover background of clear and submit buttons.
 * @cssprop [--lr-search-query-input-option-hover-bg=var(--lr-color-brand-quiet)] - Hover and keyboard-active background of suggestion rows.
 * @cssprop [--lr-search-query-input-shadow=var(--lr-overlay-shadow-anchored,var(--lr-shadow-m))] - Box shadow of the suggestions listbox.
 * @cssprop [--lr-form-control-focus-shadow=none] - Shared additive focus halo box-shadow.
 * @cssprop [--lr-form-control-transition=none] - Shared opt-in field border/halo transition.
 * @cssprop [--lr-form-control-focus-outline=var(--lr-focus-ring-width) solid var(--lr-focus-ring-color)] - Opt-in replacement focus outline.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Shared invalid resting border color.
 * @cssprop [--lr-form-control-required-content=' *'] - Consumer-overridable required indicator appended to the label.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required marker color.
 * @cssprop [--lr-form-control-required-offset=0] - Inline offset before the required marker.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Field label font size.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Field label font weight.
 * @cssprop [--lr-form-control-label-color=inherit] - Field label text color.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Field label line height.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Field label text alignment.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Field label text transform.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width under `label-placement="start"`.
 * @cssprop [--lr-form-control-label-gap] - Space between label and field.
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Width below which start-placed labels stack above the field.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Touch-pointer minimum font size preventing mobile zoom on focus.
 * @cssprop [--lr-form-control-font-size=var(--lr-font-size-sm)] - Shared form-control font size.
 * @cssprop [--lr-form-control-height=var(--lr-size-2-5rem)] - Shared form-control minimum block size.
 * @cssprop [--lr-form-control-padding-block=var(--lr-space-xs)] - Shared form-control block padding.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-overlay)] - Shared overlay surface background.
 * @cssprop [--lr-overlay-border=var(--lr-color-border)] - Shared overlay surface border color.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared overlay surface border radius.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Shared anchored overlay box shadow.
 * @cssprop [--lr-select-listbox-padding=var(--lr-space-2xs)] - Shared listbox inner padding.
 * @cssprop [--lr-select-option-min-block-size=var(--lr-icon-button-size)] - Shared suggestion option minimum height.
 * @cssprop [--lr-select-option-padding=var(--lr-space-xs) var(--lr-space-s)] - Shared suggestion option padding.
 * @cssprop [--lr-select-option-radius=var(--lr-radius-xs)] - Shared suggestion option corner radius.
 * @cssstate disabled - Matches while disabled directly or via an ancestor `<fieldset disabled>`.
 * @cssstate blank - Matches while the serialized query is empty.
 * @cssstate readonly - Matches while `readonly` is set.
 * @cssstate required - Matches while `required` is set.
 * @cssstate optional - Matches while `required` is not set.
 * @cssstate valid - Matches while constraint validation succeeds.
 * @cssstate invalid - Matches while constraint validation fails.
 * @cssstate user-valid - Matches `valid` after user interaction or `reportValidity()`.
 * @cssstate user-invalid - Matches `invalid` after user interaction or `reportValidity()`.
 * @status experimental
 * @since 38.3.0
 */
export class LyraSearchQueryInput extends FormAssociated(LyraSearchQueryInputBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    removeWithContext: LYRA_DEFAULT_removeWithContext,
    search: LYRA_DEFAULT_search,
    searchQueryLabel: LYRA_DEFAULT_searchQueryLabel,
    searchQuerySuggestions: LYRA_DEFAULT_searchQuerySuggestions,
    searchQueryTokenRemoved: LYRA_DEFAULT_searchQueryTokenRemoved,
    searchQueryTokensLimit: LYRA_DEFAULT_searchQueryTokensLimit,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails: readonly string[] = Object.freeze([
    'lr-input',
    'lr-change',
    'lr-search',
  ]);

  /** Intrinsic validator catalog for `<lr-form>` integration. */
  static get validators(): LyraFormValidator<LyraSearchQueryInput>[] {
    return [currentValidityValidator('required', 'disabled', 'readonly', 'value')];
  }

  static override styles = [LyraElement.styles, sizes, styles];

  static {
    installNativeSelectionAccessors(this.prototype, (host) => host.inputEl, { methods: false });
    installNativeInputModeAliases(this.prototype);
  }

  /** Visible label text rendered above or beside the search query bar. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Controls whether the label renders visibly or stays screen-reader-only (`hidden`).
   *  @attr label-display */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';

  /** Positions the label above (`top`) or inline-start beside (`start`) the query bar.
   *  @attr label-placement */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';

  /** Supporting hint text displayed below the query bar. */
  @property({ converter: declaredDefaultConverter('') }) hint = '';

  /** Validation error message displayed below the query bar and linked via `aria-describedby`. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';

  /** Placeholder displayed in the text input when no draft text is present. */
  @property({ converter: optionalStringConverter }) placeholder?: string;

  /** Host `aria-label` forwarded to the internal combobox input. */
  @property({ attribute: 'aria-label', converter: declaredDefaultConverter('') }) accessibleLabel = '';

  /** Shows a clear button while the query is non-empty and editable. */
  @property({ type: Boolean, reflect: true, attribute: 'with-clear' }) withClear = false;

  /** Synced non-reflected alias for {@link withClear}.
   *  @default false */
  @property({ type: Boolean })
  get clearable(): boolean {
    return this.withClear;
  }
  set clearable(next: boolean) {
    this.withClear = Boolean(next);
  }

  /** Visual size from the shared `2xs`–`xl` form-control ladder (`small`/`medium`/`large` accepted). */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Surface appearance from the shared Lyra form-control vocabulary. */
  @property({ reflect: true, converter: SEARCH_QUERY_APPEARANCE })
  appearance: LyraAppearance = 'outlined';

  /** Rounds the query bar and facet chips into full pill shapes. */
  @property({ type: Boolean, reflect: true }) pill = false;

  /** Prevents editing, chip removal, clearing, and autocomplete while keeping the query focusable and submittable. */
  @property({ type: Boolean, reflect: true }) readonly = false;

  /** Maximum number of tokens retained per query. Blank or non-finite values fall back to `50`.
   *  @attr max-tokens */
  // numeric-guard-exempt: normalized through normalizeMaxSearchTokens() -> finiteInteger().
  @property({ attribute: 'max-tokens', converter: blankNumberConverter(50) })
  maxTokens = 50;

  /** Native autocomplete hint forwarded to the internal input. */
  @property({ useDefault: true }) autocomplete = 'off';

  /** Native virtual-keyboard mode forwarded to the internal input. */
  @property({ attribute: 'inputmode', useDefault: true }) override inputMode = '';

  /** Native virtual-keyboard Enter action hint forwarded to the internal input. */
  @property({ attribute: 'enterkeyhint', useDefault: true }) override enterKeyHint = 'search';

  /** Native spellcheck state forwarded using explicit `'true'`/`'false'` attributes. */
  @property({ converter: falseDefaultSpellcheckConverter }) override spellcheck = false;

  /** Native autocapitalize hint forwarded to the internal input. */
  @property({ converter: declaredDefaultConverter('none') }) override autocapitalize = 'none';

  private readonly autocorrectState = new AutocorrectState(this, false);

  /** Native autocorrect state forwarded to the internal input.
   *  @default false */
  @property({ converter: { fromAttribute: (value: string | null) => value !== null && normalizeAutocorrect(value) } })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }

  /** Lowercase compatibility alias for `inputMode`. */
  declare inputmode: string;
  /** Lowercase compatibility alias for `enterKeyHint`. */
  declare enterkeyhint: string;
  /** Start offset of the active text selection inside the draft input, or `null`. */
  declare selectionStart: number | null;
  /** End offset of the active text selection inside the draft input, or `null`. */
  declare selectionEnd: number | null;
  /** Direction of the active text selection inside the draft input, or `null`. */
  declare selectionDirection: LyraSelectionDirection | null;

  private _facets: readonly LyraSearchFacet[] = EMPTY_FACETS;
  private _tokens: readonly LyraSearchQueryToken[] = EMPTY_TOKENS;
  private _committedTokens: readonly LyraSearchFacetToken[] = EMPTY_CHIPS;
  private internalValueSync = false;
  /** The draft is text the user is still typing, which may differ from its part of `value`. */
  private editingDraft = false;
  private lastCommittedValue = '';
  private repairingInternalFocus = false;

  @state() private draft = '';
  /** The text of the input as last written or read. Other text was typed and waits for `onInput()`. */
  private inputText?: string;
  @state() private popupOpen = false;
  private _popupPositioned = false;
  /** Applied to the popup directly: placing it needs no render of the host. */
  private get popupPositioned(): boolean { return this._popupPositioned; }
  private set popupPositioned(next: boolean) {
    if (this._popupPositioned === next) return;
    this._popupPositioned = next;
    this.listboxEl?.toggleAttribute('data-positioned', next && this.popupOpen);
  }
  @state() private activeIndex = -1;

  @query('#search-query-input') private inputEl?: HTMLInputElement;
  @query('[part="input-wrapper"]') private wrapperEl?: HTMLElement;
  @query('[part="listbox"]') private listboxEl?: HTMLElement;

  private readonly inputId = 'search-query-input';
  private readonly labelId = 'search-query-label';
  private readonly listboxId = 'search-query-listbox';
  private readonly supportingId = 'search-query';
  private readonly slotPresence = new SlotPresenceController(this);
  private readonly hostDescription = new HostDescriptionController(this, () => this.inputEl ?? null);
  private readonly announcer = new AnnouncementSinkController(this);
  private readonly outsidePointer: DocumentPointerListener;
  private overlayHandle?: OverlayHandle;
  private positionCleanup?: DeferredOperationHandle;

  constructor() {
    super();
    new GlassScrollLayer(this, '[part="listbox"]', () => this.popupOpen);
    this.outsidePointer = new DocumentPointerListener(
      this,
      outsidePressHandler(this, {
        overlay: () => this.overlayHandle,
        dismiss: this.dismissPopupWithoutFocus,
      }),
    );
  }

  private readonly dismissPopupWithoutFocus = (): void => {
    this.closePopup(false);
  };

  /** Configured facet definitions powering contextual autocomplete and operator/negation parsing. */
  @property({ attribute: false })
  get facets(): readonly LyraSearchFacet[] {
    return this._facets;
  }
  set facets(next: readonly LyraSearchFacet[]) {
    if (Object.is(next, this._facets)) return;
    const previous = this._facets;
    this._facets = sanitizeSearchFacets(next, this.ownerDocument?.defaultView);
    this.requestUpdate('facets', previous);
  }

  /** Full serialized query string, kept synchronously in sync with `tokens` and `FormData`. */
  override get value(): string {
    return super.value;
  }
  override set value(next: string | null) {
    const normalized = next == null ? '' : String(next);
    // New facets can respell a filter between the edit and the write that hands it back.
    const echo = !this.internalValueSync && (isEditEcho(this, normalized) ||
      (this.editingDraft && isEditEcho(this, this.submittedQuery(normalized))));
    const repeated = normalized === super.value;
    super.value = normalized;
    if (!this.internalValueSync && !echo) {
      this.syncFromExternalValue(normalized, repeated);
      this.lastCommittedValue = normalized;
    }
  }

  /** Structured frozen array of parsed query tokens; assigning `tokens` serializes synchronously to `value`. */
  @property({ attribute: false })
  get tokens(): readonly LyraSearchQueryToken[] {
    return this._tokens;
  }
  set tokens(next: readonly LyraSearchQueryToken[]) {
    const previous = this._tokens;
    const normalized = normalizeSearchQueryTokens(
      next,
      this._facets,
      this.resolvedMaxTokens,
      this.ownerDocument?.defaultView,
    );
    const serialized = serializeSearchQuery(normalized);
    const split = splitTokensToChipsAndDraft(normalized);
    this._tokens = normalized;
    this._committedTokens = split.committed;
    this.writeDraft(split.draft);
    this.editingDraft = false;
    this.lastCommittedValue = serialized;
    this.writeValueInternally(serialized);
    this.requestUpdate('tokens', previous);
  }

  private get resolvedMaxTokens(): number {
    return normalizeMaxSearchTokens(this.maxTokens);
  }

  private get isShowClearButton(): boolean {
    return (
      this.withClear &&
      !this.effectiveDisabled &&
      !this.readonly &&
      (this._committedTokens.length > 0 || this.draft.length > 0)
    );
  }

  private get currentSuggestions(): readonly LyraSearchSuggestion[] {
    if (this.effectiveDisabled || this.readonly) return [];
    return buildSearchSuggestions(this.draft, this._facets, this.listboxId);
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.inputEl ?? null;
  }

  protected override isMissingValue(): boolean {
    return this.value.trim().length === 0;
  }

  protected override publishCustomStates(): void {
    super.publishCustomStates();
    setCustomState(this.internals, 'blank', this.value.length === 0);
    setCustomState(this.internals, 'readonly', this.readonly);
  }

  protected override interactionChanged(): void {
    this.requestUpdate();
  }

  protected override countsAsInteraction(event: Event): boolean {
    return !this.repairingInternalFocus && super.countsAsInteraction(event);
  }

  override formResetCallback(): void {
    this.closePopup(false);
    super.formResetCallback();
    this.lastCommittedValue = super.value;
  }

  override formDisabledCallback(disabled: boolean): void {
    super.formDisabledCallback(disabled);
    if (this.effectiveDisabled) this.closePopup(false);
  }

  override disconnectedCallback(): void {
    this.closePopup(false);
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.closePopup(false);
    this.announcer.adopted();
    this.hostDescription.adopted();
    super.adoptedCallback();
  }

  /** @internal A new `max-tokens` or new `facets` change the tokens and the form entry at once, as a
   *  new `value` does, so that Enter or leaving the field in the same task keeps every term. */
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    super.requestUpdate(...args);
    if ((args[0] === 'maxTokens' || args[0] === 'facets') && super.value) {
      if (this.editingDraft && this.draft) this.rereadEditedQuery();
      else this.syncFromExternalValue(super.value, true);
      this.commitFormValue(super.value);
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('value') || changed.has('maxTokens') || changed.has('facets')) this.syncSubmittedQuery();
    if ((this.effectiveDisabled || this.readonly) && this.popupOpen) {
      this.closePopup(false);
    }
    if (this.popupOpen) {
      const suggestions = this.currentSuggestions;
      if (suggestions.length === 0) {
        this.closePopup(false);
      } else if (this.activeIndex >= suggestions.length) {
        this.activeIndex = suggestions.length - 1;
      }
    }
  }

  protected override update(changed: PropertyValues): void {
    const activeBefore = shadowFocusTarget(this);
    const hadFocus = activeBefore !== null && composedContains(this, activeBefore);
    const hadButtonFocus =
      hadFocus && isHtmlElement(activeBefore) && activeBefore.localName === 'button';
    const removedTokenIndex =
      hadButtonFocus && activeBefore.getAttribute('part') === 'token-remove'
        ? Number(activeBefore.parentElement?.getAttribute('data-token-index') ?? '0')
        : -1;
    if (hadFocus) this.repairingInternalFocus = true;
    try {
      super.update(changed);
      if (hadButtonFocus && !isLiveDisabled(this)) {
        let fallback: HTMLElement | null | undefined = this.inputEl;
        if (removedTokenIndex >= 0) {
          const buttons = Array.from(
            this.renderRoot.querySelectorAll<HTMLButtonElement>('[part="token-remove"]:not(:disabled)'),
          );
          if (buttons.length > 0 && Number.isFinite(removedTokenIndex)) {
            fallback =
              buttons[Math.min(Math.max(0, removedTokenIndex), buttons.length - 1)] ?? this.inputEl;
          }
        }
        restoreComposedFocus(this, true, fallback);
      }
    } finally {
      this.repairingInternalFocus = false;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.inputEl?.value === this.draft) this.inputText = this.draft;
    if (this.popupOpen && !this.positionCleanup) {
      this.startPopupPositioning();
    }
  }

  /** Focuses the internal combobox input; synchronous no-op while disabled. */
  override focus(options?: FocusOptions): void {
    if (isLiveDisabled(this)) return;
    if (this.inputEl) {
      this.inputEl.focus(options);
    } else {
      this.deferFocusUntilRendered(options);
    }
  }

  /** Blurs the active shadow control and closes any open suggestions popup. */
  override blur(): void {
    const active = shadowFocusTarget(this);
    if (isHtmlElement(active)) active.blur();
    else this.inputEl?.blur();
    super.blur();
  }

  /** Forwards host clicks to the internal combobox input; synchronous no-op while disabled. */
  override click(): void {
    if (isLiveDisabled(this) || deferClick(this, this, true)) return;
    if (this.inputEl) {
      this.inputEl.focus();
      this.inputEl.click();
    }
  }

  /** Selects the current editable draft text in the internal input. */
  select(): void {
    this.inputEl?.select();
  }

  /** Forwards selection range updates to the internal draft input. */
  setSelectionRange(
    start: number | null,
    end: number | null,
    direction: LyraSelectionDirection = 'none',
  ): void {
    this.inputEl?.setSelectionRange(start, end, direction);
  }

  /** Replaces a range of the draft input silently and synchronizes `value`, `tokens`, and validity. */
  setRangeText(
    replacement: string,
    start?: number,
    end?: number,
    selectionMode: SelectionMode = 'preserve',
  ): void {
    const input = this.inputEl;
    if (!input) return;
    setNativeRangeText(input, replacement, start, end, selectionMode);
    this.draft = this.inputText = input.value;
    this.recomputeTokensFromParts();
    this.lastCommittedValue = super.value;
  }

  private writeValueInternally(next: string): void {
    this.internalValueSync = true;
    try {
      super.value = next;
    } finally {
      this.internalValueSync = false;
    }
  }

  /** Writes the input at once, so that a selection or range edit in the same task finds the new text.
   *  A `reread` of the same query keeps typed text that waits. */
  private writeDraft(next: string, reread = false): void {
    this.draft = next;
    const input = this.inputEl;
    if (!input || (reread && this.waitingText !== undefined)) return;
    if (input.value !== next) input.value = next;
    this.inputText = next;
  }

  private get waitingText(): string | undefined {
    const text = this.inputEl?.value;
    return this.inputText !== undefined && text !== this.inputText ? text : undefined;
  }

  private syncFromExternalValue(raw: string, reread = false): void {
    const parsed = parseSearchQuery(raw, this._facets, this.resolvedMaxTokens);
    const split = splitTokensToChipsAndDraft(parsed);
    this._tokens = parsed;
    this._committedTokens = split.committed;
    this.writeDraft(split.draft, reread);
    this.editingDraft = false;
  }

  /** Reads the chips again for a new `facets` or `max-tokens`. The unfinished text stays as typed. */
  private rereadEditedQuery(): void {
    const unchanged = this.lastCommittedValue === super.value;
    const chips = splitTokensToChipsAndDraft(
      parseSearchQuery(serializeSearchQuery(this._committedTokens), this._facets, this.resolvedMaxTokens),
    );
    this._committedTokens = chips.committed;
    if (chips.draft) this.writeDraft(`${chips.draft} ${this.draft}`, true);
    this.recomputeTokensFromParts();
    if (unchanged) this.lastCommittedValue = super.value;
  }

  /** Preserve the supplied text unless the token limit or the spelling of a facet key changes it. */
  private submittedQuery(value: string): string {
    if (!value) return value;
    const { tokens, overflow } = scanSearchQuery(value, this._facets, this.resolvedMaxTokens);
    const changedKey = tokens.some(token => token.kind === 'facet' && !token.raw.startsWith(token.key, token.negated ? 1 : 0));
    return overflow || changedKey ? serializeSearchQuery(tokens) : value;
  }

  /** Submit the parsed query immediately, keeping the original text until the update in case the
   *  limit rises in the same task. Edits made from the tokens are already serialized. */
  protected override commitFormValue(value: string): void {
    super.commitFormValue(this.internalValueSync ? value : this.submittedQuery(value));
  }

  /** A change of schema or limit is not an edit. Preserve dirty state and any pending user change. */
  private syncSubmittedQuery(): void {
    const value = this.submittedQuery(super.value);
    if (value === super.value) return;
    if (this.lastCommittedValue === super.value) this.lastCommittedValue = value;
    this.restoreLiveValueCheckpoint({ value, dirty: this.captureLiveValueCheckpoint().dirty });
  }

  private recomputeTokensFromParts(): void {
    const max = this.resolvedMaxTokens;
    const chips = this._committedTokens.slice(0, max);
    const remaining = Math.max(0, max - chips.length);
    const draftTokens =
      remaining > 0 ? parseSearchQuery(this.draft, this._facets, remaining) : EMPTY_TOKENS;
    const combined: readonly LyraSearchQueryToken[] =
      chips.length === 0 && draftTokens.length === 0
        ? EMPTY_TOKENS
        : Object.freeze([...chips, ...draftTokens]);
    const serialized = serializeSearchQuery(combined);
    this._committedTokens = chips.length === this._committedTokens.length ? this._committedTokens : Object.freeze(chips);
    this._tokens = combined;
    this.writeValueInternally(serialized);
  }

  private currentEventDetail(): LyraSearchQueryEventDetail {
    return { value: this.value, tokens: this._tokens };
  }

  private emitLiveInput(): void {
    const detail = this.currentEventDetail();
    emitValueEvents(this, 'input', detail, (captured) => {
      this.emit('lr-input', captured);
    });
  }

  private emitCommitChange(): void {
    this.lastCommittedValue = this.value;
    const detail = this.currentEventDetail();
    emitValueEvents(this, 'change', detail, (captured) => {
      this.emit('lr-change', captured);
    });
  }

  private openPopup(): void {
    if (isLiveDisabled(this) || this.readonly || !this.isConnected) return;
    if (this.currentSuggestions.length === 0) {
      this.closePopup(false);
      return;
    }
    if (!this.popupOpen) {
      this.popupOpen = true;
      this.popupPositioned = false;
      this.activeIndex = -1;
      this.overlayHandle = activateOverlay({
        host: this,
        panel: () => this.listboxEl ?? null,
        modal: false,
        trapFocus: false,
        onEscape: () => this.closePopup(true),
        onBackdrop: this.dismissPopupWithoutFocus,
        restoreFocusTo: () => this.inputEl ?? null,
      });
      this.outsidePointer.bind();
    }
  }

  private startPopupPositioning(): void {
    const anchor = this.wrapperEl;
    const listbox = this.listboxEl;
    if (!anchor || !listbox) return;
    const operation = deferredPlaceReady(anchor, listbox, {
      placement: 'bottom-start',
      sync: 'width',
      offset: 4,
      onPlaced: () => {
        this.popupPositioned = true;
      },
    });
    this.positionCleanup = operation;
    void operation.ready.then((positioned) => {
      // Suggestions that cannot be placed stay invisible, so Enter must not pick from them.
      if (!positioned && this.positionCleanup === operation && this.popupOpen) this.closePopup(false);
    });
  }

  private closePopup(restoreFocus: boolean): void {
    this.positionCleanup?.();
    this.positionCleanup = undefined;
    this.outsidePointer.unbind();
    const handle = this.overlayHandle;
    this.overlayHandle = undefined;
    if (handle) handle.deactivate({ restoreFocus });
    this.popupOpen = false;
    this.popupPositioned = false;
    this.activeIndex = -1;
  }

  private acceptSuggestion(suggestion: LyraSearchSuggestion): void {
    if (isLiveDisabled(this) || this.readonly) return;
    const { prefix } = extractActiveDraftSegment(this.draft);
    if (suggestion.kind === 'facet' || suggestion.kind === 'operator') {
      this.draft = `${prefix}${suggestion.insertText}`;
      this.recomputeTokensFromParts();
      this.activeIndex = -1;
      this.openPopup();
      this.inputEl?.focus();
      this.emitLiveInput();
      return;
    }

    const { tokens, overflow } = this.scanFreeText(prefix);
    if (overflow || this._committedTokens.length + tokens.length >= this.resolvedMaxTokens) {
      this.announceLimit();
      this.closePopup(true);
      return;
    }

    const newChip: LyraSearchFacetToken = Object.freeze({
      kind: 'facet',
      key: suggestion.key,
      operator: suggestion.operator,
      value: suggestion.value,
      negated: suggestion.negated,
      raw: formatFacetToken({
        key: suggestion.key,
        operator: suggestion.operator,
        value: suggestion.value,
        negated: suggestion.negated,
      }),
    });
    this._committedTokens = Object.freeze([...this._committedTokens, newChip]);
    this.draft = prefix;
    this.recomputeTokensFromParts();
    this.closePopup(true);
    this.inputEl?.focus();
    this.emitLiveInput();
    this.emitCommitChange();
  }

  /** The terms of `text` that still fit beside the chips, and whether others do not. */
  private scanFreeText(text: string): ReturnType<typeof scanSearchQuery> {
    const room = this.resolvedMaxTokens - this._committedTokens.length;
    return room > 0
      ? scanSearchQuery(text, this._facets, room)
      : { tokens: EMPTY_TOKENS, overflow: text.trim().length > 0 };
  }

  /** The text may exceed `max-tokens` while it is edited. Once it is committed, the field shows only
   *  the terms that the value and the form entry have. */
  private dropDraftBeyondLimit(): void {
    const { tokens, overflow } = this.scanFreeText(this.draft);
    if (!overflow) return;
    this.draft = serializeSearchQuery(tokens);
    this.announceLimit();
  }

  private announceLimit(): void {
    this.announcer.announcePolite(
      this.localize('searchQueryTokensLimit', undefined, {
        max: this.formatLocaleNumber(this.resolvedMaxTokens),
      }),
    );
  }

  private promoteDraftFacets(commitTrailing: boolean): boolean {
    if (commitTrailing) this.dropDraftBeyondLimit();
    // A filter past the limit must not take the place of a term before it.
    const remainingCapacity = this.scanFreeText(this.draft).overflow
      ? 0
      : Math.max(0, this.resolvedMaxTokens - this._committedTokens.length);
    const extracted = extractCommittedFacetsFromDraft(
      this.draft,
      this._facets,
      remainingCapacity,
      commitTrailing,
    );
    if (extracted.hitLimit) this.announceLimit();
    if (extracted.promoted.length === 0) return false;
    this._committedTokens = Object.freeze([...this._committedTokens, ...extracted.promoted]);
    this.draft = extracted.remainingDraft;
    return true;
  }

  private removeCommittedToken(index: number, focusTarget: 'input' | 'adjacent'): void {
    if (isLiveDisabled(this) || this.readonly) return;
    if (index < 0 || index >= this._committedTokens.length) return;
    const keepsFocus = captureFocusContinuity(this);
    const removed = this._committedTokens[index]!;
    const next = [
      ...this._committedTokens.slice(0, index),
      ...this._committedTokens.slice(index + 1),
    ];
    this._committedTokens = next.length > 0 ? Object.freeze(next) : EMPTY_CHIPS;
    this.recomputeTokensFromParts();
    this.announcer.announcePolite(
      this.localize('searchQueryTokenRemoved', undefined, { token: removed.raw }),
    );
    this.emitLiveInput();
    this.emitCommitChange();

    void this.updateComplete.then(() => {
      // A listener that moved the focus, or the update that repaired it, has the last word.
      if (isLiveDisabled(this) || !keepsFocus()) return;
      if (focusTarget === 'adjacent' && this._committedTokens.length > 0) {
        const nextIndex = Math.min(index, this._committedTokens.length - 1);
        const button = this.renderRoot.querySelector<HTMLButtonElement>(
          `[part='token'][data-token-index='${nextIndex}'] [part='token-remove']`,
        );
        if (button && !button.disabled) {
          button.focus();
          return;
        }
      }
      this.inputEl?.focus();
    });
  }

  private onWrapperMouseDown = (event: MouseEvent): void => {
    if (isLiveDisabled(this) || event.button !== 0) return;
    if (event.composedPath()[0] === this.inputEl) {
      if (shadowFocusTarget(this) === this.inputEl && !this.popupOpen && !this.readonly) {
        this.openPopup();
      }
      return;
    }
    const origin = event.target as Node | null;
    const target = isElementNode(origin) ? origin : origin?.parentElement;
    if (target?.closest('button')) return;
    event.preventDefault();
    this.inputEl?.focus();
    if (!this.readonly) this.openPopup();
  };

  private onTokenRemoveClick = (index: number): void => {
    this.removeCommittedToken(index, 'adjacent');
  };

  private onTokenRemoveKeyDown = (event: KeyboardEvent, index: number): void => {
    if (event.defaultPrevented || isModifiedOrComposingKey(event)) return;
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      // A held key removes one filter, not the whole row.
      if (!event.repeat) this.removeCommittedToken(index, 'adjacent');
      return;
    }
    if (
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    const buttons = Array.from(
      this.renderRoot.querySelectorAll<HTMLButtonElement>('[part="token-remove"]:not(:disabled)'),
    );
    if (buttons.length === 0) return;
    const direction = this.effectiveDirection;
    const isForwardKey = event.key === (direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
    if (isForwardKey && index === buttons.length - 1) {
      event.preventDefault();
      this.inputEl?.focus();
      return;
    }
    const nextIndex = resolveListMove(event, {
      count: buttons.length,
      current: index,
      orientation: 'horizontal',
      direction,
      wrap: false,
    });
    if (nextIndex !== null) {
      event.preventDefault();
      buttons[nextIndex]?.focus();
    }
  };

  private onInput = (event: Event): void => {
    event.stopPropagation();
    const input = event.target as HTMLInputElement;
    this.inputText = input.value;
    if (isLiveDisabled(this) || this.readonly) return;
    this.draft = input.value;
    this.editingDraft = true;
    const promoted = this.promoteDraftFacets(false);
    this.recomputeTokensFromParts();
    this.activeIndex = -1;
    if (this.currentSuggestions.length > 0) this.openPopup();
    else this.closePopup(false);
    this.emitLiveInput();
    if (promoted) this.emitCommitChange();
  };

  private onInputKeyDown = (event: KeyboardEvent): void => {
    if (isHandledOrComposingKey(event) || isLiveDisabled(this)) return;
    if (event.key !== 'Enter' && isModifiedOrComposingKey(event)) return;
    const suggestions = this.currentSuggestions;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (this.readonly || suggestions.length === 0) return;
      event.preventDefault();
      if (!this.popupOpen) {
        this.openPopup();
        this.activeIndex = event.key === 'ArrowDown' ? 0 : suggestions.length - 1;
      } else {
        const next = resolveListMove(event, {
          count: suggestions.length,
          current: this.activeIndex,
          orientation: 'vertical',
          wrap: true,
        });
        if (next !== null) this.activeIndex = next;
      }
      this.revealActiveOption();
      return;
    }

    if (event.key === 'Tab' && this.popupOpen && this.activeIndex >= 0 && !this.readonly) {
      const suggestion = suggestions[this.activeIndex];
      if (suggestion) {
        event.preventDefault();
        this.acceptSuggestion(suggestion);
      }
      return;
    }

    if (event.key === 'Enter') {
      if (this.popupOpen && this.activeIndex >= 0 && !this.readonly) {
        const suggestion = suggestions[this.activeIndex];
        if (suggestion) {
          event.preventDefault();
          this.acceptSuggestion(suggestion);
          return;
        }
      }
      this.runSearchSubmission(event);
      return;
    }

    if (
      event.key === 'Backspace' &&
      !this.readonly &&
      this.draft.length === 0 &&
      this._committedTokens.length > 0
    ) {
      event.preventDefault();
      if (!event.repeat) this.removeCommittedToken(this._committedTokens.length - 1, 'input');
      return;
    }

    // Move from the start of an empty draft onto the last chip's remove button using direction-aware arrow.
    if (
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
      this.draft.length === 0 &&
      this._committedTokens.length > 0
    ) {
      const backwardKey = this.effectiveDirection === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
      if (event.key === backwardKey) {
        const lastRemove = this.renderRoot.querySelector<HTMLButtonElement>(
          `[part='token'][data-token-index='${this._committedTokens.length - 1}'] [part='token-remove']:not(:disabled)`,
        );
        if (lastRemove) {
          event.preventDefault();
          lastRemove.focus();
        }
      }
    }
  };

  private revealActiveOption(): void {
    void this.updateComplete.then(() => {
      const listbox = this.listboxEl;
      const active = listbox?.querySelector<HTMLElement>('[part="option"][data-active]');
      if (listbox && active) revealRow(listbox, active);
    });
  }

  private runSearchSubmission(keyboardEvent?: KeyboardEvent): void {
    if (isLiveDisabled(this)) return;
    if (!this.readonly) {
      const promoted = this.promoteDraftFacets(true);
      this.recomputeTokensFromParts();
      if (promoted) this.emitLiveInput();
    }
    this.closePopup(false);
    if (this.value !== this.lastCommittedValue) {
      this.emitCommitChange();
    }
    this.emit('lr-search', { query: this.value, ...this.currentEventDetail() });
    if (keyboardEvent && !this.readonly) {
      submitOnEnter(this, keyboardEvent);
    }
  }

  /** Whether focus moves within the field, slotted `start` and `end` controls included. A link in the
   *  label or the hint is outside: going there leaves the field. */
  private isRelatedInside(event: FocusEvent): boolean {
    const related = event.relatedTarget;
    if (!isElementNode(related)) return false;
    return this.renderRoot.contains(related) || (this.wrapperEl != null && composedContains(this.wrapperEl, related));
  }

  private onInputFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this) || this.repairingInternalFocus) {
      event.stopPropagation();
      return;
    }
    if (!this.readonly && this.currentSuggestions.length > 0) {
      this.openPopup();
    }
    if (this.isRelatedInside(event)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  /** Slotted controls are inside the focus boundary. Keep their own focus events intact. */
  private onSlotFocusChange = (event: FocusEvent): void => {
    const view = this.ownerDocument.defaultView;
    if (!view || this.isRelatedInside(event)) return;
    const entering = event.type === 'focusin';
    const source = new view.FocusEvent(entering ? 'focus' : 'blur', { relatedTarget: event.relatedTarget, view });
    if (entering) this.onControlFocus(source);
    else this.onControlBlur(source);
  };

  private onControlFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this) || this.repairingInternalFocus || this.isRelatedInside(event)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onControlBlur = (event: FocusEvent): void => {
    if (this.repairingInternalFocus || this.isRelatedInside(event)) {
      event.stopPropagation();
      return;
    }
    if (!this.readonly && !isLiveDisabled(this)) {
      const promoted = this.promoteDraftFacets(true);
      if (promoted) {
        this.recomputeTokensFromParts();
        this.emitLiveInput();
      }
      if (this.value !== this.lastCommittedValue) {
        this.emitCommitChange();
      }
    }
    this.editingDraft = false;
    this.closePopup(false);
    relayNativeEvent(this, event);
  };

  private onClearClick = (): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    if (this._committedTokens.length === 0 && this.draft.length === 0) return;
    const keepsFocus = captureFocusContinuity(this);
    this._committedTokens = EMPTY_CHIPS;
    this._tokens = EMPTY_TOKENS;
    this.draft = '';
    this.writeValueInternally('');
    this.closePopup(false);
    this.emitLiveInput();
    this.emitCommitChange();
    this.emit('lr-clear', null);
    if (keepsFocus()) this.inputEl?.focus();
  };

  private onSubmitClick = (): void => {
    this.runSearchSubmission();
  };

  private onOptionMouseDown = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private onOptionClick = (suggestion: LyraSearchSuggestion): void => {
    this.acceptSuggestion(suggestion);
  };

  override render(): TemplateResult {
    const hasLabel = this.slotPresence.has('label') || normalizeLabel(this.label) !== undefined;
    const supporting = formControlSupportingState({
      errorTextSlot: true,
      presence: this.slotPresence,
      idPrefix: this.supportingId,
      hint: this.hint ?? '',
      errorText: this.errorText ?? '',
      helpTextSlot: false,
    });
    const { hasHint, hasError, hasResolvedError, describedBy } = supporting;

    const explicitAriaLabel = hostAriaLabel(this) ?? undefined;
    const inputAriaLabel =
      explicitAriaLabel ??
      (hasLabel
        ? undefined
        : normalizeLabel(this.placeholder) ?? this.localize('searchQueryLabel'));

    const isAriaInvalid =
      hasResolvedError ||
      (this.hasInteracted && !this.validity.valid && !isBarredFromValidation(this, this.internals));

    return renderSearchQueryInput({
      inputId: this.inputId,
      labelId: this.labelId,
      listboxId: this.listboxId,
      supportingId: this.supportingId,
      label: this.label ?? '',
      hasLabel,
      errorTextSlot: !this.slotPresence.hasResolved('error'),
      hasStart: this.slotPresence.has('start'),
      hasEnd: this.slotPresence.has('end'),
      hasHint,
      hasError,
      hint: this.hint ?? '',
      errorText: this.errorText ?? '',
      describedBy,
      inputAriaLabel,
      placeholder: this.placeholder ?? '',
      draft: this.waitingText ?? this.draft,
      committedTokens: this._committedTokens,
      suggestions: this.currentSuggestions,
      popupOpen: this.popupOpen,
      popupPositioned: this.popupPositioned,
      activeIndex: this.activeIndex,
      effectiveDisabled: this.effectiveDisabled,
      readonly: this.readonly,
      required: this.required,
      isAriaInvalid,
      showClearButton: this.isShowClearButton,
      autocomplete: this.autocomplete,
      inputMode: this.inputMode,
      enterKeyHint: this.enterKeyHint,
      spellcheck: this.spellcheck ? 'true' : 'false',
      autocapitalize: this.autocapitalize,
      autocorrectAttr: nativeAutocorrectAttribute(this, this.autocorrect),
      clearLabel: this.localize('clear'),
      submitLabel: this.localize('search'),
      suggestionsLabel: this.localize('searchQuerySuggestions'),
      removeTokenLabel: (token) => this.localize('removeWithContext', undefined, { label: token.raw }),
      onWrapperMouseDown: this.onWrapperMouseDown,
      onTokenRemoveClick: this.onTokenRemoveClick,
      onTokenRemoveKeyDown: this.onTokenRemoveKeyDown,
      onInput: this.onInput,
      onInputKeyDown: this.onInputKeyDown,
      onInputFocus: this.onInputFocus,
      onSlotFocusChange: this.onSlotFocusChange,
      onControlFocus: this.onControlFocus,
      onControlBlur: this.onControlBlur,
      onClearClick: this.onClearClick,
      onSubmitClick: this.onSubmitClick,
      onOptionMouseDown: this.onOptionMouseDown,
      onOptionClick: this.onOptionClick,
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-search-query-input': LyraSearchQueryInput;
  }
}
