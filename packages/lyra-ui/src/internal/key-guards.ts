/** Event guards every keyboard handler shares, apart from the list navigation most components never use. */

/** Whether a keydown belongs to an input method composition (or carries the legacy 229 marker). */
function isComposingKey(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}

/** Whether a keydown was already claimed by an earlier listener or belongs to a composition. Text
 *  editing keys use this where Alt, Ctrl or Meta are part of the key's own meaning. */
export function isHandledOrComposingKey(event: KeyboardEvent): boolean {
  return event.defaultPrevented || isComposingKey(event);
}

/** Alt+ArrowDown opens an attached picker unless composition, an earlier handler, or a system chord owns it. */
export function isPopupOpenShortcut(event: KeyboardEvent): boolean {
  return event.key === 'ArrowDown' && event.altKey && !event.ctrlKey && !event.metaKey && !isHandledOrComposingKey(event);
}

/** Navigation yields to a key an earlier listener already claimed (`preventDefault()`), to
 *  composition, and to browser or system shortcuts. */
export function shouldIgnoreNavigationKey(event: KeyboardEvent): boolean {
  return event.defaultPrevented || isModifiedOrComposingKey(event);
}

/** Composition or an Alt/Ctrl/Meta chord, without the already-handled check: for key helpers a
 *  handler calls after it has claimed the key itself. */
export function isModifiedOrComposingKey(event: KeyboardEvent): boolean {
  return isComposingKey(event) || event.altKey || event.ctrlKey || event.metaKey;
}

/** True when a click carries a browser-navigation modifier (new tab/window/download) or non-primary button. */
export function isModifiedLinkClick(event: MouseEvent): boolean {
  return event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
}

/** Whether a keydown is the browser's auto-repeat of a held key. */
export function isRepeatedActivationKey(event: KeyboardEvent): boolean {
  return event.repeat === true;
}

/** Keydown listener for a button that decides something: a held Enter or Space presses it once, and
 *  does not go on to press a button that takes the focus meanwhile. */
export function preventHeldPress(event: KeyboardEvent): void {
  if (isRepeatedActivationKey(event) && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
}

/** One guard for a one-shot Enter/Space/Arrow activation: composition and browser or system
 *  shortcuts (see `shouldIgnoreNavigationKey`) plus auto-repeat, so a held key activates once. */
export function shouldIgnoreActivationKey(event: KeyboardEvent): boolean {
  return shouldIgnoreNavigationKey(event) || isRepeatedActivationKey(event);
}
