import type { DialogCloseReason } from './dialog.class.js';
import { defineElement, tag } from '../../../internal/prefix.js';
import { isHandledOrComposingKey } from '../../../internal/list-navigation.js';
import type { LyraInput } from '../../forms/input/input.class.js';
import type { LyraSize } from '../../../internal/variants.js';
import type { LyraHeadingLevel } from '../../../internal/heading-level.js';
import {
  appendTransientDescription,
  createTransientAction,
  createTransientDialog,
  registerTransientElements,
  transientActionLabel,
} from './transient-dialog.js';

export interface PromptOptions {
  /** Dialog title, rendered as the dialog's own header title (`[part~="heading"]`), which also
   *  names the dialog. */
  title: string;
  /** Visible label of the text field, which also names it. */
  label: string;
  /** Optional supporting text rendered in the dialog body, above the field. */
  description?: string | undefined;
  /** Initial value of the text field. Defaults to `''`. */
  value?: string | undefined;
  /** Placeholder of the text field. */
  placeholder?: string | undefined;
  /** Called with the current value when the user submits (the confirm button or Enter in the
   *  field). Return a message to reject the value: the message renders as the field's error text,
   *  the field is marked invalid and keeps focus, and the dialog stays open. Return `null`,
   *  `undefined` or `''` to accept it. The message is shown as given, so localize it yourself. */
  validate?: ((value: string) => string | null | undefined) | undefined;
  /** Confirm button label. Defaults to the localized `'confirm'` message (`'Confirm'` in English). */
  confirmLabel?: string | undefined;
  /** Cancel button label. Defaults to the localized `'cancel'` message (`'Cancel'` in English). */
  cancelLabel?: string | undefined;
  /** Width tier of the dialog, forwarded to `<lr-dialog size>`. Defaults to `'m'`. */
  size?: LyraSize | undefined;
  /** Semantic level of the header title, forwarded to `<lr-dialog heading-level>`. Defaults to
   *  `'2'`; `'none'` renders visual-only title text. */
  headingLevel?: LyraHeadingLevel | undefined;
  /** Space-separated classes added to the transient `<lr-dialog>`, so application styles can
   *  scope `--lr-dialog-*`, `--lr-input-*` and `--lr-button-*` tokens to prompts. */
  className?: string | undefined;
  /** Document the dialog mounts into. Defaults to the current document. Another document (an
   *  iframe or popup) must have the Lyra dialog elements registered in its own window; otherwise
   *  the promise rejects. */
  ownerDocument?: Document | undefined;
}

// Zero-specificity defaults, so any application rule (for example through `className`) wins.
const DESCRIPTION_ATTRIBUTE = `data-${tag('prompt-description')}`;
const ACTION_ATTRIBUTE = `data-${tag('prompt-action')}`;
const FIELD_ATTRIBUTE = `data-${tag('prompt-field')}`;
const PROMPT_STYLE = `:where([${DESCRIPTION_ATTRIBUTE}]) { margin-block: 0 var(--lr-space-m); margin-inline: 0; color: var(--lr-color-text-quiet); }`;

let inputRegistered: Promise<void> | undefined;

/** Loads and registers everything a prompt renders; see `registerTransientElements()`. */
function registerPromptElements(): Promise<void> {
  inputRegistered ??= Promise.all([
    import('../../forms/input/input.class.js'),
    registerTransientElements(),
  ]).then(([{ LyraInput }]) => {
    defineElement('input', LyraInput);
  }).catch((error: unknown) => {
    inputRegistered = undefined;
    throw error;
  });
  return inputRegistered;
}

/**
 * Ask for one line of text in a modal, resolving the submitted string, or `null` when the prompt
 * is dismissed -- Escape, a backdrop click, the cancel button and removal all resolve `null`. A
 * drop-in async replacement for `window.prompt()`, and the text-entry sibling of `confirm()`.
 *
 * The dialog holds one labelled `<lr-input>` that starts with `value` and receives focus when the
 * dialog opens. Submitting -- the confirm button, or Enter in the field -- runs `validate()` first;
 * a returned message renders as the field's error text, marks it invalid and keeps the dialog
 * open, and typing clears it again. Like `confirm()`, it mounts a transient `<lr-dialog>` for the
 * duration of the call and removes it after the exit animation, and every dismissal funnels
 * through the dialog's own `close()`/`lr-close` path. Veto through `lr-hide` or `lr-close-request`
 * to keep it open. Focus returns to the opener once it settles.
 *
 * The dialog code loads on the first call, so the dialog mounts asynchronously: never look for it in
 * the same task as the call. The promise rejects when that code fails to load.
 *
 * Styling: the title is the dialog's own header title, so `--lr-dialog-heading-*` and
 * `::part(heading)` apply. The field is an `<lr-input data-lr-prompt-field>`, so every
 * `--lr-input-*` token applies. Both actions are `<lr-button>` elements in the `footer` slot
 * (cancel is `appearance="outlined"`, confirm is `appearance="accent"` with `variant="brand"`),
 * each carrying `data-lr-prompt-action="cancel" | "confirm"`. The description is a
 * `<p data-lr-prompt-description>` with zero-specificity defaults. `className` adds classes to the
 * dialog to scope those rules.
 *
 * @example
 * const name = await prompt({
 *   title: 'Rename conversation',
 *   label: 'Name',
 *   value: conversation.name,
 *   validate: (value) => (value.trim() ? null : 'Enter a name'),
 * });
 * if (name !== null) renameConversation(name);
 */
export async function prompt(options: PromptOptions): Promise<string | null> {
  const {
    title,
    label,
    description,
    value,
    placeholder,
    validate,
    confirmLabel,
    cancelLabel,
    size,
    headingLevel,
    className,
  } = options;
  const ownerDocument = options.ownerDocument ?? document;
  // The elements load and register in this window only. A document of another window, or one with
  // no window, must already define them; otherwise the call rejects without loading anything.
  if (ownerDocument.defaultView === globalThis) await registerPromptElements();

  return new Promise<string | null>((resolve) => {
    const dialog = createTransientDialog({ title, size, headingLevel, className }, ownerDocument, ['dialog', 'button', 'input']);
    if (description) appendTransientDescription(dialog, description, DESCRIPTION_ATTRIBUTE, PROMPT_STYLE);

    const field = ownerDocument.createElement(tag('input')) as LyraInput;
    field.label = label;
    field.value = value ?? '';
    if (placeholder) field.placeholder = placeholder;
    field.setAttribute(FIELD_ATTRIBUTE, '');
    dialog.append(field);

    // The value the accepted submission validated, so a late edit during the exit animation can
    // never change what the promise resolves with.
    let accepted: string | null = null;
    const submit = (): void => {
      if (!dialog.open) return;
      const current = field.value;
      const error = validate?.(current);
      if (error) {
        field.errorText = error;
        field.focus();
        return;
      }
      field.errorText = '';
      accepted = current;
      void dialog.close('confirm');
      // A vetoed close keeps the prompt open; a later close must not resolve this stale value.
      if (dialog.open) accepted = null;
    };

    field.addEventListener('lr-input', () => {
      accepted = null;
      if (field.errorText) field.errorText = '';
    });
    field.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || isHandledOrComposingKey(event)) return;
      event.preventDefault();
      submit();
    });

    // The dialog's initial focus runs before the transient field has rendered its native control,
    // so its body-first search would find nothing and settle on the panel. Taking over that one
    // movement through the public veto hands focus to the field, which defers it to its native
    // control until that control has rendered.
    dialog.addEventListener('lr-initial-focus', (event) => {
      if (event.target !== dialog) return;
      event.preventDefault();
      field.focus();
    });
    dialog.addEventListener('lr-close', (event) => {
      if (event.target !== dialog) return;
      const reason = (event as CustomEvent<{ reason: DialogCloseReason }>).detail.reason;
      resolve(reason === 'confirm' ? (accepted ?? field.value) : null);
    });

    dialog.append(
      createTransientAction(ownerDocument, ACTION_ATTRIBUTE, 'cancel', transientActionLabel('cancel', cancelLabel, ownerDocument), 'neutral', () => void dialog.close('cancel')),
      createTransientAction(ownerDocument, ACTION_ATTRIBUTE, 'confirm', transientActionLabel('confirm', confirmLabel, ownerDocument), 'brand', submit),
    );

    dialog.open = true;
    ownerDocument.body.appendChild(dialog);
  });
}
