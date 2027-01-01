import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { renderDataState } from '../../../internal/data-state-renderer.js';
import {
  formControlSupportingState,
  renderFormControlHintError,
} from '../../../internal/form-control-template.js';
import { chevronIcon, closeIcon, spinnerIcon } from '../../../internal/icons.js';
import { formatPlainInteger } from '../../../internal/intl-cache.js';
import { nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import { resolveComboboxStatusText, type ComboboxStatusKey } from './combobox-keyboard.js';
import type { ComboboxLifecycleController } from './combobox-lifecycle.js';
import { renderComboboxRows, renderComboboxTag } from './combobox-options-template.js';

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
  const { catalog, listbox, listId, inputId, validity, slotPresence, state } = ctrl;
  const { localize } = state;
  const statusText = (
    key: ComboboxStatusKey,
    override: string | undefined,
    values?: Record<string, string | number>,
  ): string => resolveComboboxStatusText(localize, key, override, values);
  const { rows, overflow } = state.listboxRendered ? ctrl.renderedRows : { rows: [], overflow: 0 };
  ctrl.clickRows = rows;
  const navigable = catalog.navigableRows(rows);
  const active = navigable[state.activeIndex];
  const activeId = active ? `${listId}-opt-${rows.indexOf(active)}` : '';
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
  const invalid = supporting.hasResolvedError || validity.showsInvalid;
  const { displayValue, pending, sourceErrorShown } = ctrl;
  const showLoadingRow = pending && rows.length === 0;
  validity.loadingRowShown = state.listboxRendered && host.open && showLoadingRow;

  return html`<div part="form-control"
      ><label
        part="form-control-label"
        for=${inputId}
        ?hidden=${!hasLabel}
        ><span part="label">${host.label}<slot name="label"></slot></span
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
            >${shownTags.map((value, index) => renderComboboxTag(catalog, value, index, ctrl.removeValueAt, listbox.focusInputSilently))
            }${extraTagCount > 0
              ? html`<span part="tag tag-overflow" aria-hidden="true"
                  >${localize('comboboxSelectedOverflow', undefined, {
                    n: formatPlainInteger(state.effectiveLocale, extraTagCount),
                  })}</span
                >`
              : ''
          }</div
          >${host.multiple && hasValue
            ? html`<span id="combobox-value" class="sr-only"
                >${catalog.selectedLabels}</span
              >`
            : ''
          }<input
            id=${inputId}
            part="combobox-input"
            dir=${displayValue ? 'auto' : nothing}
            role="combobox"
            aria-label=${hostAriaLabel(host) ??
            (hasLabel
              ? nothing
              : host.placeholder || localize('comboboxLabel'))}
            aria-describedby=${describedBy || nothing}
            aria-expanded=${host.open ? 'true' : 'false'}
            aria-controls=${listId}
            aria-haspopup=${sourceErrorShown ? 'dialog' : nothing}
            aria-activedescendant=${activeId || nothing}
            aria-autocomplete="list"
            aria-required=${host.required ? 'true' : 'false'}
            aria-invalid=${invalid ? 'true' : 'false'}
            autocomplete=${host.autocomplete || nothing}
            inputmode=${host.inputMode || nothing}
            enterkeyhint=${host.enterKeyHint || nothing}
            spellcheck=${host.spellcheck}
            autocapitalize=${host.autocapitalize || nothing}
            autocorrect=${nativeAutocorrectAttribute(host, host.autocorrect)}
            .value=${live(displayValue)}
            placeholder=${hasValue && !host.multiple ? '' : host.placeholder}
            ?disabled=${host.effectiveDisabled}
            ?readonly=${host.readonly}
            ?data-unknown-value=${singleValueUnknown}
            @beforeinput=${ctrl.onBeforeInput}
            @input=${ctrl.onInput}
            @keydown=${ctrl.onKeyDown}
            @focus=${listbox.onInputFocus}
            @blur=${ctrl.onInputBlur}
          >${singleValueUnknown
            ? html`<span part="unknown-value">${localize('notInCatalog')}</span>`
            : ''
          }${(host.clearable || host.withClear) &&
          (hasValue || hasVisibleQuery)
            ? html`<span class="clear-action"><button
                part="clear-button"
                type="button"
                ?disabled=${host.effectiveDisabled || host.readonly}
                aria-label=${localize('clear')}
                @mousedown=${(e: MouseEvent) => e.preventDefault()}
                @click=${(e: Event) => {
                  e.stopPropagation();
                  const retainsFocus = captureFocusContinuity(host);
                  ctrl.selectionActions.clear();
                  if (!retainsFocus()) return;
                  listbox.focusInputSilently();
                }}
                ><span aria-hidden="true" inert
                  ><slot name="clear-icon">${closeIcon()}</slot></span
              ></button></span>`
            : ''
          }${pending && !validity.loadingRowShown
            ? html`<span part="spinner" aria-hidden="true" inert>${spinnerIcon()}</span>`
            : ''
          }<span part="end" ?hidden=${!slotPresence.has('end')}
            ><slot name="end"></slot
          ></span
          >${host.withoutExpandIcon
            ? nothing
            : html`<span part="expand-icon" aria-hidden="true" inert
                ><slot name="expand-icon">${chevronIcon()}</slot></span
              >`
        }</span
      ></div
      ><div
        part="listbox"
        ?hidden=${state.listboxHidden}
        ?data-positioned=${live(state.listboxPositioned)}
        id=${listId}
        role=${sourceErrorShown ? 'dialog' : 'listbox'}
        aria-busy=${String(ctrl.hidesStaleSourceResults && pending)}
        aria-label=${sourceErrorShown ? localize('comboboxLoadError') : nothing}
        aria-multiselectable=${sourceErrorShown
          ? nothing
          : host.multiple
          ? 'true'
          : 'false'}
        @mousedown=${listbox.onListboxMouseDown}
        @focusout=${listbox.onListboxFocusOut}
        @click=${ctrl.onListboxClick}
        ><span class="glass-scroll-layer" aria-hidden="true"></span
        >${!state.listboxRendered
          ? nothing
          : showLoadingRow
          ? html`<div class="loading" part="status loading" role="option" aria-selected="false" aria-disabled="true"
              ><slot name="loading">${statusText('loading', host.loadingText)}</slot></div
            >`
          : sourceErrorShown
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
                  emitRetryRequest: (detail, init) => state.emitEvent('lr-retry-request', detail, init) as CustomEvent<null>,
                  slotNames: { error: 'source-error' },
                },
                { error: 'source-error' },
                'lr-retry-request',
              )
            }</div>`
          : rows.length === 0
          ? state.query === ''
            ? html`<div class="empty" part="status empty" role="option" aria-selected="false" aria-disabled="true"
                ><slot name="empty">${statusText('noMatches', host.emptyText)}</slot></div
              >`
            : html`<div class="empty" part="status no-results" role="option" aria-selected="false" aria-disabled="true"
                ><slot name="no-results">${statusText('noMatches', host.emptyText)}</slot></div
              >`
          : html`${renderComboboxRows(catalog, listId, state.rowHtml, rows, activeId)
            }${overflow > 0
              ? html`<div part="option-overflow">${statusText(
                    'comboboxOverflow',
                    host.overflowText,
                    {
                      n: formatPlainInteger(state.effectiveLocale, overflow),
                    },
                  )}</div>`
              : ''
            }${state.rowHtmlUnavailable && rows.some((row) => row.html !== undefined)
              ? html`<div part="option-html-fallback">${localize('comboboxRichContentUnavailable')}</div>`
              : ''}`
      }</div
      >${renderFormControlHintError({
        ...supporting,
        idPrefix: 'combobox',
        hint: host.hint || host.helpText,
        errorText: slotPresence.hasResolved('error') ? '' : host.errorText,
        helpTextSlot: true,
      })
    }</div
    ><slot
      @slotchange=${catalog.collectOptions}
      @lr-option-change=${catalog.onOptionChange}
      hidden
    ></slot>`;
}
