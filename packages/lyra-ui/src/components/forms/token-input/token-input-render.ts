import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { closeIcon } from '../../../internal/icons.js';

/** Props for rendering a token's remove button. */
export interface TokenRemoveButtonProps {
  readonly label: string;
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly onMouseDown: (event: MouseEvent) => void;
}

/** Renders the per-token remove button with compatibility part aliases. */
export function renderTokenRemoveButton(props: TokenRemoveButtonProps): TemplateResult {
  return html`<button
    part="remove tag__remove-button tag__remove-button__button"
    type="button"
    aria-label=${props.label}
    ?disabled=${props.disabled}
    aria-disabled=${props.readonly ? 'true' : nothing}
    @mousedown=${props.onMouseDown}
  >
    ${closeIcon()}
  </button>`;
}

/** Props for rendering an inline editable token (either editor input or roving button). */
export interface EditableTokenRenderProps {
  readonly token: string;
  readonly index: number;
  readonly isEditing: boolean;
  readonly editDraft: string;
  readonly isActiveTabStop: boolean;
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly editLabel: string;
  readonly removeButton: TemplateResult;
  readonly autocomplete: string;
  readonly inputMode: string;
  readonly enterKeyHint: string;
  readonly spellcheck: boolean;
  readonly autocapitalize: string;
  readonly autocorrectAttr: 'on' | 'off' | typeof nothing;
  readonly onEditInput: (event: Event) => void;
  readonly onStopChange: (event: Event) => void;
  readonly onEditKeyDown: (event: KeyboardEvent) => void;
  readonly onEditFocus: (event: FocusEvent) => void;
  readonly onEditBlur: (event: FocusEvent) => void;
}

/** Renders one token chip when `editable` is enabled. */
export function renderEditableTokenItem(props: EditableTokenRenderProps): TemplateResult {
  if (props.isEditing) {
    return html`<span part="token tag"
      ><input
        part="token-editor"
        dir=${props.editDraft ? 'auto' : nothing}
        .value=${live(props.editDraft)}
        aria-label=${props.editLabel}
        ?disabled=${props.disabled}
        ?readonly=${props.readonly}
        autocomplete=${props.autocomplete || nothing}
        inputmode=${props.inputMode || nothing}
        enterkeyhint=${props.enterKeyHint || nothing}
        spellcheck=${props.spellcheck}
        autocapitalize=${props.autocapitalize || nothing}
        autocorrect=${props.autocorrectAttr}
        @input=${props.onEditInput}
        @change=${props.onStopChange}
        @keydown=${props.onEditKeyDown}
        @focus=${props.onEditFocus}
        @blur=${props.onEditBlur}
      />${props.removeButton}</span
    >`;
  }
  return html`<span part="token tag"
    ><span
      part="token-label tag__content"
      role="button"
      tabindex=${props.disabled ? nothing : props.isActiveTabStop ? 0 : -1}
      aria-disabled=${String(props.disabled || props.readonly)}
      aria-label=${props.editLabel}
      >${props.token}</span
    >${props.removeButton}</span
  >`;
}

/** Renders one non-editable token chip. */
export function renderStaticTokenItem(token: string, removeButton: TemplateResult): TemplateResult {
  return html`<span part="token tag"
    ><span part="tag__content">${token}</span>${removeButton}</span
  >`;
}

/** Props for pagination controls shown when tokens exceed `max-tokens-visible`. */
export interface TokenOverflowControlsProps {
  readonly overflowLabel: string;
  readonly previousLabel: string;
  readonly nextLabel: string;
  readonly disabled: boolean;
  readonly atStart: boolean;
  readonly atEnd: boolean;
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly onPrevious: (event: MouseEvent) => void;
  readonly onNext: (event: MouseEvent) => void;
}

/** Renders the overflow badge and previous/next page buttons for windowed token lists. */
export function renderTokenOverflowControls(props: TokenOverflowControlsProps): TemplateResult {
  return html`
    <span part="token-overflow">${props.overflowLabel}</span>
    <button
      part="previous-page"
      type="button"
      ?disabled=${props.disabled}
      aria-disabled=${String(props.disabled || props.atStart)}
      @pointerdown=${props.onPointerDown}
      @click=${props.onPrevious}
    >${props.previousLabel}</button>
    <button
      part="next-page"
      type="button"
      ?disabled=${props.disabled}
      aria-disabled=${String(props.disabled || props.atEnd)}
      @pointerdown=${props.onPointerDown}
      @click=${props.onNext}
    >${props.nextLabel}</button>
  `;
}

/** Props for rendering the draft text input inside the token row. */
export interface TokenDraftInputProps {
  readonly draft: string;
  readonly placeholder: string;
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly autocomplete: string;
  readonly inputMode: string;
  readonly enterKeyHint: string;
  readonly spellcheck: boolean;
  readonly autocapitalize: string;
  readonly autocorrectAttr: 'on' | 'off' | typeof nothing;
  readonly ariaLabel: string | typeof nothing;
  readonly ariaLabelledBy: string | typeof nothing;
  readonly ariaDescribedBy: string | undefined;
  readonly onInput: (event: Event) => void;
  readonly onStopChange: (event: Event) => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onBlur: (event: FocusEvent) => void;
  readonly onFocus: (event: FocusEvent) => void;
}

/** Renders the main draft `<input>` inside `[part="input-wrapper"]`. */
export function renderTokenDraftInput(props: TokenDraftInputProps): TemplateResult {
  return html`<input
    id="input"
    part="input"
    dir=${props.draft ? 'auto' : nothing}
    .value=${live(props.draft)}
    placeholder=${props.placeholder}
    ?disabled=${props.disabled}
    ?readonly=${props.readonly}
    autocomplete=${props.autocomplete || nothing}
    inputmode=${props.inputMode || nothing}
    enterkeyhint=${props.enterKeyHint || nothing}
    spellcheck=${props.spellcheck}
    autocapitalize=${props.autocapitalize || nothing}
    autocorrect=${props.autocorrectAttr}
    aria-label=${props.ariaLabel}
    aria-labelledby=${props.ariaLabelledBy}
    aria-describedby=${props.ariaDescribedBy ?? nothing}
    aria-required=${props.required ? 'true' : 'false'}
    aria-invalid=${props.invalid ? 'true' : 'false'}
    @input=${props.onInput}
    @change=${props.onStopChange}
    @keydown=${props.onKeyDown}
    @blur=${props.onBlur}
    @focus=${props.onFocus}
  />`;
}

/** Renders the opt-in clear button for `with-clear`/`clearable`. */
export function renderTokenClearButton(
  clearLabel: string,
  onMouseDown: (event: MouseEvent) => void,
  onClick: (event: MouseEvent) => void,
): TemplateResult {
  return html`<span class="clear-action"><button
    part="clear-button"
    type="button"
    aria-label=${clearLabel}
    @mousedown=${onMouseDown}
    @click=${onClick}
  >
    <span aria-hidden="true" inert><slot name="clear-icon">${closeIcon()}</slot></span>
  </button></span>`;
}
