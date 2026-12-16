import type { LyraDialog } from './dialog.class.js';
import { defineElement, tag } from '../../../internal/prefix.js';
import { LYRA_DEFAULT_cancel, LYRA_DEFAULT_confirm } from '../../../internal/default-strings/shared.generated.js';
import { resolveLyraString } from '../../../internal/localization-runtime.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import type { LyraButton } from '../../forms/button/button.class.js';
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

let elementsRegistered: Promise<void> | undefined;

/** Imports and registers `<lr-dialog>` and `<lr-button>` once, on the first call, so importing a
 *  helper (or the package root, which re-exports both) never pulls the element classes into an
 *  eagerly loaded bundle. Concurrent calls share the pending import; a failed one is retried by the
 *  next call. */
export function registerTransientElements(): Promise<void> {
  elementsRegistered ??= Promise.all([
    import('./dialog.class.js'),
    import('../../forms/button/button.class.js'),
  ]).then(([dialog, button]) => {
    defineElement('dialog', dialog.LyraDialog);
    defineElement('button', button.LyraButton);
  }).catch((error: unknown) => {
    elementsRegistered = undefined;
    throw error;
  });
  return elementsRegistered;
}

/** Builds a closed dialog for `ownerDocument` that removes itself after its exit animation. Call
 *  {@link registerTransientElements} first. `elements` names every tag the helper renders. */
export function createTransientDialog(
  options: TransientDialogOptions,
  ownerDocument: Document,
  elements: readonly string[] = ['dialog', 'button'],
): LyraDialog {
  const registry = ownerDocument.defaultView?.customElements;
  if (!elements.every((name) => registry?.get(tag(name)))) {
    throw new TypeError('Dialog elements are not registered in the requested owner document.');
  }
  const dialog = ownerDocument.createElement(tag('dialog')) as LyraDialog;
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
  const ownerDocument = dialog.ownerDocument;
  adoptStyles(ownerDocument, style);
  const paragraph = ownerDocument.createElement('p');
  paragraph.textContent = description;
  paragraph.setAttribute(attribute, '');
  dialog.append(paragraph);
}

/** The localized default label of a footer action, unless the caller supplied its own. The dialog
 *  is still detached here, so the language is resolved from where it is about to be mounted. */
export function transientActionLabel(action: 'cancel' | 'confirm', label: string | undefined, ownerDocument: Document): string {
  const host = ownerDocument.body ?? ownerDocument.documentElement;
  return resolveLyraString(host, action, undefined, label, undefined, ACTION_DEFAULT_STRINGS);
}

/** A footer `<lr-button>` for `action`, marked with `attribute` for application styling. */
export function createTransientAction(
  ownerDocument: Document,
  attribute: string,
  action: 'cancel' | 'confirm',
  label: string,
  variant: 'neutral' | 'brand' | 'danger',
  onClick: () => void,
): LyraButton {
  const button = ownerDocument.createElement(tag('button')) as LyraButton;
  button.variant = variant;
  button.appearance = action === 'cancel' ? 'outlined' : 'accent';
  button.textContent = label;
  button.slot = 'footer';
  button.setAttribute(attribute, action);
  button.addEventListener('click', onClick);
  return button;
}
