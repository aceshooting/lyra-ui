import { LyraDialog } from './dialog.class.js';
import { defineElement, tag } from '../../../internal/prefix.js';
import { LYRA_DEFAULT_cancel, LYRA_DEFAULT_confirm } from '../../../internal/default-strings/shared.generated.js';
import { resolveLyraString } from '../../../internal/localization-runtime.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { LyraButton } from '../../forms/button/button.class.js';
import type { LyraSize } from '../../../internal/variants.js';
import type { LyraHeadingLevel } from '../../../internal/heading-level.js';

// The chrome `confirm()` and `prompt()` share: one transient `<lr-dialog>` per call, titled by its
// own header, dismissed by Escape and the backdrop, with `<lr-button>` actions in its footer, and
// removed once its exit animation has finished.

const ACTION_DEFAULT_STRINGS = Object.freeze({
  cancel: LYRA_DEFAULT_cancel,
  confirm: LYRA_DEFAULT_confirm,
});

export interface TransientDialogOptions {
  title: string;
  size?: LyraSize | undefined;
  headingLevel?: LyraHeadingLevel | undefined;
  className?: string | undefined;
}

/** Registers what the helpers render, then builds a closed dialog that removes itself after its
 *  exit animation. Registration belongs to invocation, so a bare root import stays pure. */
export function createTransientDialog(options: TransientDialogOptions): LyraDialog {
  defineElement('dialog', LyraDialog);
  defineElement('button', LyraButton);
  const dialog = document.createElement(tag('dialog')) as LyraDialog;
  // `<lr-dialog>` makes backdrop dismissal opt-in (matching `wa-dialog`); these helpers document
  // Escape, the backdrop and the cancel button as equal dismissal paths.
  dialog.lightDismiss = true;
  // Cancel, Escape and the backdrop already dismiss, so the header carries only the title.
  dialog.withoutCloseButton = true;
  dialog.label = options.title;
  dialog.headingLevel = options.headingLevel ?? '2';
  if (options.size) dialog.size = options.size;
  if (options.className) dialog.classList.add(...options.className.split(/\s+/).filter(Boolean));
  dialog.addEventListener('lr-after-hide', (event) => {
    if (event.target === dialog) dialog.remove();
  });
  return dialog;
}

/** Appends a `<p>` carrying `attribute` with `description` as its text. `style` holds the
 *  zero-specificity defaults, adopted as a constructed sheet rather than a `<style>` element so it
 *  applies under a style-src Content-Security-Policy without 'unsafe-inline'. */
export function appendTransientDescription(
  dialog: LyraDialog,
  description: string,
  attribute: string,
  style: string,
): void {
  adoptStyles(document, style);
  const paragraph = document.createElement('p');
  paragraph.textContent = description;
  paragraph.setAttribute(attribute, '');
  dialog.append(paragraph);
}

/** The localized default label of a footer action, unless the caller supplied its own. The dialog
 *  is still detached here, so the language is resolved from where it is about to be mounted. */
export function transientActionLabel(action: 'cancel' | 'confirm', label: string | undefined): string {
  const host = document.body ?? document.documentElement;
  return resolveLyraString(host, action, undefined, label, undefined, ACTION_DEFAULT_STRINGS);
}

/** A footer `<lr-button>` for `action`, marked with `attribute` for application styling. */
export function createTransientAction(
  attribute: string,
  action: 'cancel' | 'confirm',
  label: string,
  variant: 'neutral' | 'brand' | 'danger',
  onClick: () => void,
): LyraButton {
  const button = document.createElement(tag('button')) as LyraButton;
  button.variant = variant;
  button.appearance = action === 'cancel' ? 'outlined' : 'accent';
  button.textContent = label;
  button.slot = 'footer';
  button.setAttribute(attribute, action);
  button.addEventListener('click', onClick);
  return button;
}
