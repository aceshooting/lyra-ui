import type { DialogCloseReason } from './dialog.class.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraSize } from '../../../internal/variants.js';
import type { LyraHeadingLevel } from '../../../internal/heading-level.js';
import {
  appendTransientDescription,
  createTransientAction,
  createTransientDialog,
  registerTransientElements,
  transientActionLabel,
} from './transient-dialog.js';

export interface ConfirmOptions {
  /** Dialog title, rendered as the dialog's own header title (`[part~="heading"]`), which also
   *  names the dialog. */
  title: string;
  /** Optional supporting text rendered in the dialog body. */
  description?: string | undefined;
  /** Confirm button label. Defaults to the localized `'confirm'` message (`'Confirm'` in English). */
  confirmLabel?: string | undefined;
  /** Cancel button label. Defaults to the localized `'cancel'` message (`'Cancel'` in English). */
  cancelLabel?: string | undefined;
  /** `'danger'` renders the confirm action as `<lr-button variant="danger">` instead of
   *  `variant="brand"` -- for destructive actions. */
  variant?: 'neutral' | 'danger' | undefined;
  /** Width tier of the dialog, forwarded to `<lr-dialog size>`. Defaults to `'m'`. */
  size?: LyraSize | undefined;
  /** Semantic level of the header title, forwarded to `<lr-dialog heading-level>`. Defaults to
   *  `'2'`; `'none'` renders visual-only title text. */
  headingLevel?: LyraHeadingLevel | undefined;
  /** Space-separated classes added to the transient `<lr-dialog>`, so application styles can
   *  scope `--lr-dialog-*` and `--lr-button-*` tokens to confirmations. */
  className?: string | undefined;
  /** Document the dialog mounts into. Defaults to the current document. Another document (an
   *  iframe or popup) must have the Lyra dialog elements registered in its own window; otherwise
   *  the promise rejects. */
  ownerDocument?: Document | undefined;
}

// Zero-specificity defaults, so any application rule (for example through `className`) wins.
const DESCRIPTION_ATTRIBUTE = `data-${tag('confirm-description')}`;
const ACTION_ATTRIBUTE = `data-${tag('confirm-action')}`;
const DESCRIPTION_STYLE = `:where([${DESCRIPTION_ATTRIBUTE}]) { margin: 0; color: var(--lr-color-text-quiet); }`;

/**
 * Show a confirmation modal, resolving `true` only when the confirm button
 * is pressed -- Escape, a backdrop click, and the cancel button all resolve
 * `false`. A drop-in replacement for `window.confirm()`.
 *
 * Mounts a transient `<lr-dialog>` for the duration of the call and
 * removes it once settled, rather than reusing a persistent page-level
 * region (contrast `lr-toast`'s `toaster.ts`). Concurrent calls remain distinct dialogs in the
 * shared overlay stack, each with a lifetime tied to its own returned promise and nothing left
 * mounted after that request settles.
 *
 * Every dismissal path (confirm button, cancel button, Escape, backdrop
 * click) funnels through `<lr-dialog>`'s own `close()`/`lr-close`
 * event, so there is exactly one place that resolves the promise; the dialog
 * is removed after its exit animation. Veto through `lr-hide` or
 * `lr-close-request` to keep the confirmation open.
 *
 * The dialog code loads on the first call, so the dialog mounts asynchronously: never look for it in
 * the same task as the call. The promise rejects when that code fails to load.
 *
 * Styling: the title is the dialog's own header title, so `--lr-dialog-heading-*` and
 * `::part(heading)` apply. Both actions are `<lr-button>` elements in the `footer` slot (cancel is
 * `appearance="outlined"`, confirm is `appearance="accent"` with `variant="brand"` or
 * `variant="danger"`), so every `--lr-button-*` token applies; each carries
 * `data-lr-confirm-action="cancel" | "confirm"`. The description is a `<p data-lr-confirm-description>`
 * with zero-specificity defaults. `className` adds classes to the dialog to scope those rules.
 *
 * @example
 * const ok = await confirm({
 *   title: 'Delete conversation?',
 *   description: 'This cannot be undone.',
 *   confirmLabel: 'Delete',
 *   variant: 'danger',
 * });
 * if (ok) deleteConversation();
 */
export async function confirm(options: ConfirmOptions): Promise<boolean> {
  const { title, description, confirmLabel, cancelLabel, variant, size, headingLevel, className } = options;
  const ownerDocument = options.ownerDocument ?? document;
  // The elements load and register in this window only. A document of another window, or one with
  // no window, must already define them; otherwise the call rejects without loading anything.
  if (ownerDocument.defaultView === globalThis) await registerTransientElements();

  return new Promise<boolean>((resolve) => {
    const dialog = createTransientDialog({ title, size, headingLevel, className }, ownerDocument);
    if (description) appendTransientDescription(dialog, description, DESCRIPTION_ATTRIBUTE, DESCRIPTION_STYLE);

    dialog.addEventListener('lr-close', (event) => {
      if (event.target === dialog) resolve((event as CustomEvent<{ reason: DialogCloseReason }>).detail.reason === 'confirm');
    });

    dialog.append(
      createTransientAction(ownerDocument, ACTION_ATTRIBUTE, 'cancel', transientActionLabel('cancel', cancelLabel, ownerDocument), 'neutral', () => void dialog.close('cancel')),
      createTransientAction(
        ownerDocument,
        ACTION_ATTRIBUTE,
        'confirm',
        transientActionLabel('confirm', confirmLabel, ownerDocument),
        variant === 'danger' ? 'danger' : 'brand',
        () => void dialog.close('confirm'),
      ),
    );

    dialog.open = true;
    ownerDocument.body.appendChild(dialog);
  });
}
