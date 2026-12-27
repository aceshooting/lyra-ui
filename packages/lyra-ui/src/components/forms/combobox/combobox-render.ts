import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { renderDataState } from '../../../internal/data-state-renderer.js';
import {
  formControlSupportingState,
  renderFormControlHintError,
  type FormControlSupportingState,
} from '../../../internal/form-control-template.js';
import { chevronIcon, closeIcon, spinnerIcon } from '../../../internal/icons.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { resolveComboboxStatusText, type ComboboxStatusKey } from './combobox-keyboard.js';
import type { ComboboxLifecycleController } from './combobox-lifecycle.js';
import type { ComboboxListbox } from './combobox-listbox.js';
import type { ComboboxOptionCatalog } from './combobox-option-catalog.js';
import { renderComboboxRows, renderComboboxTag } from './combobox-options-template.js';
import type { ComboboxSourceRow } from './combobox-types.js';

interface ComboboxRenderParams {
  readonly host: LyraElement & HTMLElement;
  readonly catalog: ComboboxOptionCatalog;
  readonly listbox: ComboboxListbox;
  readonly slotPresence: SlotPresenceController;
  readonly listId: string;
  readonly inputId: string;
  readonly label: string;
  readonly hint: string;
  readonly helpText: string;
  readonly errorText: string;
  readonly placeholder: string;
  readonly open: boolean;
  readonly multiple: boolean;
  readonly required: boolean;
  readonly readonly: boolean;
  readonly effectiveDisabled: boolean;
  readonly clearable: boolean;
  readonly withClear: boolean;
  readonly withoutExpandIcon: boolean;
  readonly autocomplete: string;
  readonly inputMode: string;
  readonly enterKeyHint: string;
  readonly spellcheck: boolean;
  readonly autocapitalize: string;
  readonly autocorrect: boolean;
  readonly effectiveLocale: string;
  readonly query: string;
  readonly displayValue: string;
  readonly hasLabel: boolean;
  readonly hasValue: boolean;
  readonly hasVisibleQuery: boolean;
  readonly singleValueUnknown: boolean;
  readonly shownTags: readonly string[];
  readonly extraTagCount: number;
  readonly describedBy: string;
  readonly invalid: boolean;
  readonly pending: boolean;
  readonly sourceErrorShown: boolean;
  readonly hidesStaleSourceResults: boolean;
  readonly showLoadingRow: boolean;
  readonly loadingRowShown: boolean;
  readonly listboxHidden: boolean;
  readonly listboxPositioned: boolean;
  readonly listboxRendered: boolean;
  readonly rows: readonly ComboboxSourceRow[];
  readonly overflow: number;
  readonly activeId: string;
  readonly rowHtml: ReadonlyMap<ComboboxSourceRow, string>;
  readonly rowHtmlUnavailable: boolean;
  readonly emptyText: string | undefined;
  readonly loadingText: string | undefined;
  readonly overflowText: string | undefined;
  readonly supporting: FormControlSupportingState;
  readonly localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string;
  readonly statusText: (key: ComboboxStatusKey, override: string | undefined, values?: Record<string, string | number>) => string;
  readonly onRemoveValueAt: (index: number) => void;
  readonly onClear: () => boolean;
  readonly onInput: (e: Event) => void;
  readonly onKeyDown: (e: KeyboardEvent) => void;
  readonly onInputBlur: (e: FocusEvent) => void;
  readonly onListboxClick: (e: MouseEvent) => void;
  readonly emitRetryRequest: (detail: null, init: { cancelable: true }) => CustomEvent<null>;
}

function renderComboboxTemplate(p: ComboboxRenderParams): TemplateResult {
  const {
    host,
    catalog,
    listbox,
    slotPresence,
    listId,
    inputId,
    supporting,
    localize,
    statusText,
  } = p;

  return html`<div part="form-control"
      ><label
        part="form-control-label"
        for=${inputId}
        ?hidden=${!p.hasLabel}
        ><span part="label">${p.label}<slot name="label"></slot></span
      ></label
      ><div
        part="combobox"
        @mousedown=${listbox.onComboMouseDown}
        @focusout=${listbox.onComboFocusOut}
        ><span part="form-control-input" class="control-contents"
          ><span part="start" ?hidden=${!slotPresence.has('start')}
            ><slot name="start"></slot
          ></span
          ><div part="tags"
            >${p.shownTags.map((value, index) => renderComboboxTag(catalog, value, index, p.onRemoveValueAt, listbox.focusInputSilently))
            }${p.extraTagCount > 0
              ? html`<span part="tag tag-overflow" aria-hidden="true"
                  >${localize('comboboxSelectedOverflow', undefined, {
                    n: getNumberFormat(p.effectiveLocale).format(p.extraTagCount),
                  })}</span
                >`
              : ''
          }</div
          >${p.multiple && p.hasValue
            ? html`<span id="combobox-value" class="sr-only"
                >${catalog.selectedLabels}</span
              >`
            : ''
          }<input
            id=${inputId}
            part="combobox-input"
            dir=${p.displayValue ? 'auto' : nothing}
            role="combobox"
            aria-label=${hostAriaLabel(host) ??
            (p.hasLabel
              ? nothing
              : p.placeholder || localize('comboboxLabel'))}
            aria-describedby=${p.describedBy || nothing}
            aria-expanded=${p.open ? 'true' : 'false'}
            aria-controls=${listId}
            aria-haspopup=${p.sourceErrorShown ? 'dialog' : nothing}
            aria-activedescendant=${p.activeId || nothing}
            aria-autocomplete="list"
            aria-required=${p.required ? 'true' : 'false'}
            aria-invalid=${p.invalid ? 'true' : 'false'}
            autocomplete=${p.autocomplete || nothing}
            inputmode=${p.inputMode || nothing}
            enterkeyhint=${p.enterKeyHint || nothing}
            spellcheck=${p.spellcheck}
            autocapitalize=${p.autocapitalize || nothing}
            autocorrect=${nativeAutocorrectAttribute(host, p.autocorrect)}
            .value=${live(p.displayValue)}
            placeholder=${p.hasValue && !p.multiple ? '' : p.placeholder}
            ?disabled=${p.effectiveDisabled}
            ?readonly=${p.readonly}
            ?data-unknown-value=${p.singleValueUnknown}
            @input=${p.onInput}
            @keydown=${p.onKeyDown}
            @focus=${listbox.onInputFocus}
            @blur=${p.onInputBlur}
          >${p.singleValueUnknown
            ? html`<span part="unknown-value">${localize('notInCatalog')}</span>`
            : ''
          }${(p.clearable || p.withClear) &&
          (p.hasValue || p.hasVisibleQuery)
            ? html`<span class="clear-action"><button
                part="clear-button"
                type="button"
                ?disabled=${p.effectiveDisabled || p.readonly}
                aria-label=${localize('clear')}
                @mousedown=${(e: MouseEvent) => e.preventDefault()}
                @click=${(e: Event) => {
                  e.stopPropagation();
                  const retainsFocus = captureFocusContinuity(host);
                  p.onClear();
                  if (!retainsFocus()) return;
                  listbox.focusInputSilently();
                }}
                ><span aria-hidden="true" inert
                  ><slot name="clear-icon">${closeIcon()}</slot></span
              ></button></span>`
            : ''
          }${p.pending && !p.loadingRowShown
            ? html`<span part="spinner" aria-hidden="true" inert>${spinnerIcon()}</span>`
            : ''
          }<span part="end" ?hidden=${!slotPresence.has('end')}
            ><slot name="end"></slot
          ></span
          >${p.withoutExpandIcon
            ? nothing
            : html`<span part="expand-icon" aria-hidden="true" inert
                ><slot name="expand-icon">${chevronIcon()}</slot></span
              >`
        }</span
      ></div
      ><div
        part="listbox"
        ?hidden=${p.listboxHidden}
        ?data-positioned=${live(p.listboxPositioned)}
        id=${listId}
        role=${p.sourceErrorShown ? 'dialog' : 'listbox'}
        aria-busy=${String(p.hidesStaleSourceResults && p.pending)}
        aria-label=${p.sourceErrorShown ? localize('comboboxLoadError') : nothing}
        aria-multiselectable=${p.sourceErrorShown
          ? nothing
          : p.multiple
          ? 'true'
          : 'false'}
        @mousedown=${listbox.onListboxMouseDown}
        @focusout=${listbox.onListboxFocusOut}
        @click=${p.onListboxClick}
        ><span class="glass-scroll-layer" aria-hidden="true"></span
        >${!p.listboxRendered
          ? nothing
          : p.showLoadingRow
          ? html`<div class="loading" part="status loading" role="option" aria-selected="false" aria-disabled="true"
              ><slot name="loading">${statusText('loading', p.loadingText)}</slot></div
            >`
          : p.sourceErrorShown
          ? html`<div class="source-error" part="source-error-row" role="presentation"
              >${renderDataState(
                host,
                {
                  loading: false,
                  error: true,
                  empty: false,
                  errorHeading: localize('comboboxLoadError'),
                  compact: true,
                  headingLevel: 'none',
                  onRetry: () => listbox.retrySource(),
                  emitRetryRequest: p.emitRetryRequest,
                  slotNames: { error: 'source-error' },
                },
                { error: 'source-error' },
                'lr-retry-request',
              )
            }</div>`
          : p.rows.length === 0
          ? p.query === ''
            ? html`<div class="empty" part="status empty" role="option" aria-selected="false" aria-disabled="true"
                ><slot name="empty">${statusText('noMatches', p.emptyText)}</slot></div
              >`
            : html`<div class="empty" part="status no-results" role="option" aria-selected="false" aria-disabled="true"
                ><slot name="no-results">${statusText('noMatches', p.emptyText)}</slot></div
              >`
          : html`${renderComboboxRows(catalog, listId, p.rowHtml, p.rows, p.activeId)
            }${p.overflow > 0
              ? html`<div part="option-overflow">${statusText(
                    'comboboxOverflow',
                    p.overflowText,
                    {
                      n: getNumberFormat(p.effectiveLocale).format(p.overflow),
                    },
                  )}</div>`
              : ''
            }${p.rowHtmlUnavailable && p.rows.some((row) => row.html !== undefined)
              ? html`<div part="option-html-fallback">${localize('comboboxRichContentUnavailable')}</div>`
              : ''}`
      }</div
      >${renderFormControlHintError({
        ...supporting,
        idPrefix: 'combobox',
        hint: p.hint || p.helpText,
        errorText: slotPresence.has('error') ? '' : p.errorText,
        helpTextSlot: true,
      })
    }</div
    ><slot
      @slotchange=${catalog.collectOptions}
      @lr-option-change=${catalog.onOptionChange}
      hidden
    ></slot>`;
}

export interface ComboboxRenderHost extends LyraElement {
  readonly label: string;
  readonly hint: string;
  readonly helpText: string;
  readonly errorText: string;
  readonly placeholder: string;
  readonly open: boolean;
  readonly multiple: boolean;
  readonly required: boolean;
  readonly readonly: boolean;
  readonly effectiveDisabled: boolean;
  readonly clearable: boolean;
  readonly withClear: boolean;
  readonly withLabel: boolean;
  readonly withHint: boolean;
  readonly withoutExpandIcon: boolean;
  readonly autocomplete: string;
  readonly inputMode: string;
  readonly enterKeyHint: string;
  readonly spellcheck: boolean;
  readonly autocapitalize: string;
  readonly autocorrect: boolean;
  readonly maxOptionsVisible: number;
  readonly emptyText?: string;
  readonly loadingText?: string;
  readonly overflowText?: string;
}

/** Derives per-render combobox presentation state and renders the full shadow template. */
export function buildAndRenderCombobox(
  host: ComboboxRenderHost,
  ctrl: ComboboxLifecycleController,
): TemplateResult {
  const { catalog, validity, slotPresence, state } = ctrl;
  const { rows, overflow } = state.listboxRendered ? ctrl.renderedRows : { rows: [], overflow: 0 };
  ctrl.clickRows = rows;
  const navigable = catalog.navigableRows(rows);
  const active = navigable[state.activeIndex];
  const activeId = active ? `${ctrl.listId}-opt-${rows.indexOf(active)}` : '';
  const shownTags = host.multiple ? catalog.selected.slice(0, host.maxOptionsVisible) : [];
  const extraTagCount = host.multiple ? catalog.selected.length - shownTags.length : 0;
  const hasValue = catalog.selected.length > 0;
  const singleValueUnknown =
    !host.multiple &&
    !host.open &&
    !ctrl.explicitInputValue &&
    hasValue &&
    catalog.isUnknownValue(catalog.selected[0]!);
  const hasVisibleQuery = state.query !== '' && (host.open || host.multiple);
  const supporting = formControlSupportingState({
    presence: slotPresence,
    idPrefix: 'combobox',
    hint: host.hint,
    errorText: host.errorText,
    withHint: host.withHint,
    helpText: host.helpText,
  });
  const hasLabel = host.withLabel || slotPresence.has('label') || (host.label ?? '').length > 0;
  const describedBy = (validity.localDescriptionIds = [
    host.multiple && hasValue ? 'combobox-value' : '',
    supporting.describedBy,
  ]
    .filter(Boolean)
    .join(' '));
  const invalid =
    supporting.hasError ||
    (!validity.barredFromValidation && state.touched && !state.internals.validity.valid);
  const pending = ctrl.pending;
  const sourceErrorShown = ctrl.sourceErrorShown;
  const showLoadingRow = pending && rows.length === 0;
  validity.loadingRowShown = state.listboxRendered && host.open && showLoadingRow;

  return renderComboboxTemplate({
    host,
    catalog,
    listbox: ctrl.listbox,
    slotPresence,
    listId: ctrl.listId,
    inputId: ctrl.inputId,
    label: host.label,
    hint: host.hint,
    helpText: host.helpText,
    errorText: host.errorText,
    placeholder: host.placeholder,
    open: host.open,
    multiple: host.multiple,
    required: host.required,
    readonly: host.readonly,
    effectiveDisabled: host.effectiveDisabled,
    clearable: host.clearable,
    withClear: host.withClear,
    withoutExpandIcon: host.withoutExpandIcon,
    autocomplete: host.autocomplete,
    inputMode: host.inputMode,
    enterKeyHint: host.enterKeyHint,
    spellcheck: host.spellcheck,
    autocapitalize: host.autocapitalize,
    autocorrect: host.autocorrect,
    effectiveLocale: state.effectiveLocale,
    query: state.query,
    displayValue: ctrl.displayValue,
    hasLabel,
    hasValue,
    hasVisibleQuery,
    singleValueUnknown,
    shownTags,
    extraTagCount,
    describedBy,
    invalid,
    pending,
    sourceErrorShown,
    hidesStaleSourceResults: ctrl.hidesStaleSourceResults,
    showLoadingRow,
    loadingRowShown: validity.loadingRowShown,
    listboxHidden: state.listboxHidden,
    listboxPositioned: state.listboxPositioned,
    listboxRendered: state.listboxRendered,
    rows,
    overflow,
    activeId,
    rowHtml: state.rowHtml,
    rowHtmlUnavailable: state.rowHtmlUnavailable,
    emptyText: host.emptyText,
    loadingText: host.loadingText,
    overflowText: host.overflowText,
    supporting,
    localize: state.localize,
    statusText: (key, override, values) => resolveComboboxStatusText(state.localize, key, override, values),
    onRemoveValueAt: ctrl.removeValueAt,
    onClear: () => ctrl.selectionActions.clear(),
    onInput: ctrl.onInput,
    onKeyDown: ctrl.onKeyDown,
    onInputBlur: ctrl.onInputBlur,
    onListboxClick: ctrl.onListboxClick,
    emitRetryRequest: (detail, init) => state.emitEvent('lr-retry-request', detail, init) as CustomEvent<null>,
  });
}
