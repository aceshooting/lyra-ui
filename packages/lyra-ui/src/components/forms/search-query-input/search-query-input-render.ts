import { html, nothing, type TemplateResult } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
import { renderFormControlHintError } from '../../../internal/form-control-template.js';
import { closeIcon, searchIcon } from '../../../internal/icons.js';
import type { LyraSearchFacetToken, LyraSearchSuggestion } from './search-query-parser.js';

export interface SearchQueryInputRenderModel {
  readonly inputId: string;
  readonly labelId: string;
  readonly listboxId: string;
  readonly supportingId: string;
  readonly label: string;
  readonly hasLabel: boolean;
  readonly hasStart: boolean;
  readonly hasEnd: boolean;
  readonly hasHint: boolean;
  readonly hasError: boolean;
  readonly hint: string;
  readonly errorText: string;
  readonly errorTextSlot: boolean;
  readonly describedBy: string | undefined;
  readonly inputAriaLabel: string | undefined;
  readonly placeholder: string;
  readonly draft: string;
  readonly committedTokens: readonly LyraSearchFacetToken[];
  readonly suggestions: readonly LyraSearchSuggestion[];
  readonly popupOpen: boolean;
  readonly popupPositioned: boolean;
  readonly activeIndex: number;
  readonly effectiveDisabled: boolean;
  readonly readonly: boolean;
  readonly required: boolean;
  readonly isAriaInvalid: boolean;
  readonly showClearButton: boolean;
  readonly autocomplete: string;
  readonly inputMode: string;
  readonly enterKeyHint: string;
  readonly spellcheck: 'true' | 'false';
  readonly autocapitalize: string;
  readonly autocorrectAttr: 'on' | 'off' | typeof nothing;
  readonly clearLabel: string;
  readonly submitLabel: string;
  readonly suggestionsLabel: string;
  readonly removeTokenLabel: (token: LyraSearchFacetToken) => string;
  readonly onWrapperMouseDown: (event: MouseEvent) => void;
  readonly onTokenRemoveClick: (index: number) => void;
  readonly onTokenRemoveKeyDown: (event: KeyboardEvent, index: number) => void;
  readonly onInput: (event: Event) => void;
  readonly onInputKeyDown: (event: KeyboardEvent) => void;
  readonly onInputFocus: (event: FocusEvent) => void;
  readonly onSlotFocusChange: (event: FocusEvent) => void;
  readonly onControlFocus: (event: FocusEvent) => void;
  readonly onControlBlur: (event: FocusEvent) => void;
  readonly onClearClick: () => void;
  readonly onSubmitClick: () => void;
  readonly onOptionMouseDown: (event: MouseEvent) => void;
  readonly onOptionClick: (suggestion: LyraSearchSuggestion) => void;
}

function renderTokenChip(
  token: LyraSearchFacetToken,
  index: number,
  model: SearchQueryInputRenderModel,
): TemplateResult {
  const keyText = `${token.negated ? '-' : ''}${token.key}${token.operator === ':' ? ':' : `:${token.operator}`}`;
  const removeDisabled = model.effectiveDisabled || model.readonly;
  return html`<span
    part="token"
    ?data-negated=${token.negated}
    data-token-index=${String(index)}
  ><span part="token-key">${keyText}</span><span part="token-value" dir="auto">${token.value}</span><button
      type="button"
      part="token-remove"
      aria-label=${model.removeTokenLabel(token)}
      ?disabled=${removeDisabled}
      @click=${() => model.onTokenRemoveClick(index)}
      @keydown=${(event: KeyboardEvent) => model.onTokenRemoveKeyDown(event, index)}
      @focus=${model.onControlFocus}
      @blur=${model.onControlBlur}
    >${closeIcon()}</button></span>`;
}

function renderSuggestionRow(
  suggestion: LyraSearchSuggestion,
  index: number,
  model: SearchQueryInputRenderModel,
): TemplateResult {
  const isActive = index === model.activeIndex;
  const metaText =
    suggestion.kind === 'facet'
      ? `${suggestion.negated ? '-' : ''}${suggestion.key}:`
      : suggestion.kind === 'operator'
        ? suggestion.operator
        : suggestion.value !== suggestion.label
          ? suggestion.value
          : '';
  return html`<div
    id=${suggestion.id}
    part="option"
    role="option"
    aria-selected=${isActive ? 'true' : 'false'}
    ?data-active=${isActive}
    @mousedown=${model.onOptionMouseDown}
    @click=${() => model.onOptionClick(suggestion)}
  ><span class="option-main"><span part="option-label">${suggestion.label}</span>${suggestion.description
    ? html`<span part="option-description">${suggestion.description}</span>`
    : nothing}</span>${metaText ? html`<span part="option-meta">${metaText}</span>` : nothing}</div>`;
}

/** Renders the complete shadow DOM tree of `<lr-search-query-input>`. */
export function renderSearchQueryInput(model: SearchQueryInputRenderModel): TemplateResult {
  const activeSuggestion =
    model.popupOpen && model.activeIndex >= 0 ? model.suggestions[model.activeIndex] : undefined;
  const showListbox = model.popupOpen && model.suggestions.length > 0;

  return html`<div part="form-control"><label
      id=${model.labelId}
      part="form-control-label"
      for=${model.inputId}
      ?hidden=${!model.hasLabel}
    >${model.label}<slot name="label"></slot></label><div
      part="input-wrapper"
      @mousedown=${model.onWrapperMouseDown}
    ><span part="start" ?hidden=${!model.hasStart}><slot name="start" @focusin=${model.onSlotFocusChange} @focusout=${model.onSlotFocusChange}></slot></span><span
        part="tokens"
      >${model.committedTokens.map((token, index) => renderTokenChip(token, index, model))}</span><input
        id=${model.inputId}
        part="input"
        type="text"
        role="combobox"
        dir="auto"
        aria-autocomplete="list"
        aria-expanded=${showListbox ? 'true' : 'false'}
        aria-controls=${model.listboxId}
        aria-activedescendant=${ifDefined(activeSuggestion?.id)}
        aria-label=${ifDefined(model.inputAriaLabel)}
        aria-describedby=${ifDefined(model.describedBy)}
        aria-invalid=${model.isAriaInvalid ? 'true' : 'false'}
        aria-required=${model.required ? 'true' : 'false'}
        .value=${live(model.draft)}
        placeholder=${model.placeholder}
        ?disabled=${model.effectiveDisabled}
        ?readonly=${model.readonly}
        autocomplete=${ifDefined(model.autocomplete || undefined)}
        inputmode=${ifDefined(model.inputMode || undefined)}
        enterkeyhint=${ifDefined(model.enterKeyHint || undefined)}
        spellcheck=${model.spellcheck}
        autocapitalize=${ifDefined(model.autocapitalize || undefined)}
        autocorrect=${model.autocorrectAttr}
        @input=${model.onInput}
        @keydown=${model.onInputKeyDown}
        @focus=${model.onInputFocus}
        @blur=${model.onControlBlur}
      /><span part="end" ?hidden=${!model.hasEnd}><slot name="end" @focusin=${model.onSlotFocusChange} @focusout=${model.onSlotFocusChange}></slot></span><span
        class="actions"
      >${model.showClearButton
        ? html`<button
            type="button"
            part="clear-button"
            aria-label=${model.clearLabel}
            ?disabled=${model.effectiveDisabled}
            @click=${model.onClearClick}
            @focus=${model.onControlFocus}
            @blur=${model.onControlBlur}
          ><slot name="clear-icon">${closeIcon()}</slot></button>`
        : nothing}<button
          type="button"
          part="submit-button"
          aria-label=${model.submitLabel}
          ?disabled=${model.effectiveDisabled}
          @click=${model.onSubmitClick}
          @focus=${model.onControlFocus}
          @blur=${model.onControlBlur}
        ><slot name="submit-icon">${searchIcon()}</slot></button></span></div><div
      id=${model.listboxId}
      part="listbox"
      data-lr-glass-surface="scroll"
      role="listbox"
      aria-label=${model.suggestionsLabel}
      ?hidden=${!showListbox}
      ?data-positioned=${live(showListbox && model.popupPositioned)}
    ><span class="glass-scroll-layer" aria-hidden="true"></span>${showListbox
      ? model.suggestions.map((suggestion, index) => renderSuggestionRow(suggestion, index, model))
      : nothing}</div>${renderFormControlHintError({
        errorTextSlot: model.errorTextSlot,
        idPrefix: model.supportingId,
        hint: model.hint,
        errorText: model.errorText,
        hasHint: model.hasHint,
        hasError: model.hasError,
        helpTextSlot: false,
      })}</div>`;
}
