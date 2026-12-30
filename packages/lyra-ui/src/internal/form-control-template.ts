import { html, nothing, type TemplateResult } from 'lit';

/** Shared supporting text with stable ids, slots and optional compatibility aliases. */
export function renderFormControlHintError(options: {
  idPrefix: string;
  hint: string | null | undefined;
  errorText: string | null | undefined;
  hasHint: boolean;
  hasError: boolean;
  helpTextSlot?: boolean;
  /**
   * Renders the deprecated `error-text` slot, hidden when `false`. Pass whether the `error` slot is
   * empty; an empty slot that a wrapper forwards into it would suppress native fallback content.
   */
  errorTextSlot?: boolean;
  errorPart?: string;
  hintPart?: string;
}): TemplateResult {
  const errorPart = options.errorPart ?? 'error';
  const hintPart = options.hintPart ?? (options.helpTextSlot ? 'hint form-control-help-text' : 'hint');
  return html`<div id=${`${options.idPrefix}-error`} part=${errorPart} ?hidden=${!options.hasError}
    >${options.errorText}<slot name="error"></slot>${options.errorTextSlot === undefined ? nothing : html`<slot name="error-text" ?hidden=${!options.errorTextSlot}></slot>`}</div
  ><div id=${`${options.idPrefix}-hint`}
    part=${hintPart}
    ?hidden=${!options.hasHint}
    >${options.hint}<slot name="hint"></slot>${options.helpTextSlot ? html`<slot name="help-text"></slot>` : nothing}</div>`;
}

/**
 * Whether a control that exposes `aria-required` describes itself with its hidden "this field is required" sentence. A visible
 * error replaces it: after a failed submit that error is usually the same sentence, which assistive
 * technology would then announce twice.
 */
export function describesRequired(required: boolean, hasError: boolean): boolean {
  return required && !hasError;
}

/**
 * {@linkcode describesRequired} for a control whose role cannot carry `aria-required` (a button, a
 * fieldset). There the sentence is the only sign of requiredness, so it gives way only to error
 * text that says the same. Slotted error content is not compared: the description stays. Pass no
 * `sentence` while the control is optional, so its message is not resolved for nothing.
 */
export function describesUnexposedRequired(
  sentence: string | false,
  errorText: string | null | undefined,
): boolean {
  return Boolean(sentence) && errorText?.trim() !== (sentence as string).trim();
}

/** What {@linkcode formControlSupportingState} reads from a control. */
export interface FormControlSupportingInput {
  /** The control's `SlotPresenceController` (or any `has(name)` answer). */
  presence: { has(name: string): boolean; hasResolved?(name: string): boolean };
  /** Same prefix handed to {@linkcode renderFormControlHintError}; ids become `<prefix>-hint|error`. */
  idPrefix: string;
  hint?: string | null;
  helpText?: string | null;
  errorText?: string | null;
  /** Reserves hint space even when empty (`with-hint`). */
  withHint?: boolean;
  /**
   * Whether the control renders the `help-text` compatibility slot. Pass `false` when it does
   * not, so content assigned to that unrendered slot cannot reveal an empty hint. Default `true`.
   */
  helpTextSlot?: boolean;
  /** Whether the control renders the deprecated `error-text` slot. Default `false`. */
  errorTextSlot?: boolean;
  /** Extra ids appended after hint/error, for controls with their own description. */
  extraDescribedBy?: readonly (string | false | null | undefined)[];
}

/** Hint/error presence and the matching `aria-describedby`, computed once per render. */
export interface FormControlSupportingState {
  hasHint: boolean;
  /** Whether the error region stays mounted for projection (includes unresolved server slots). */
  hasError: boolean;
  /** Whether a real error is known to be present (resolved slot content or non-empty `errorText`). */
  hasResolvedError: boolean;
  hintId: string;
  errorId: string;
  /** Space-joined ids in DOM order (error, then hint, then extras); `undefined` when empty. */
  describedBy: string | undefined;
}

/**
 * The single computation of hint/error presence and `aria-describedby` that every form control
 * repeated beside {@linkcode renderFormControlHintError}. Error comes first, matching that
 * template's DOM order, so reading order and description order agree.
 */
export function formControlSupportingState(o: FormControlSupportingInput): FormControlSupportingState {
  const hasHint = o.presence.has('hint') || (o.helpTextSlot !== false && o.presence.has('help-text'))
    || (o.hint ?? '').length > 0 || (o.helpText ?? '').length > 0 || o.withHint === true;
  const hasErrorText = (o.errorText ?? '').length > 0;
  const hasError = hasErrorText || o.presence.has('error') || (o.errorTextSlot === true && o.presence.has('error-text'));
  // An unresolved slot keeps its region open for projection, but cannot by itself signal an error.
  const hasResolvedError = hasErrorText || (hasError && (!o.presence.hasResolved || o.presence.hasResolved('error')
    || (o.errorTextSlot === true && o.presence.hasResolved('error-text'))));
  const hintId = `${o.idPrefix}-hint`;
  const errorId = `${o.idPrefix}-error`;
  const ids = [hasError && errorId, hasHint && hintId, ...(o.extraDescribedBy ?? [])].filter(Boolean) as string[];
  return { hasHint, hasError, hasResolvedError, hintId, errorId, describedBy: ids.length > 0 ? ids.join(' ') : undefined };
}
