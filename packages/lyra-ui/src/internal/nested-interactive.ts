/** Content that owns its own clicks and keys, so a row, cell, card, item or tile wrapping it must
 *  not reinterpret them as its own activation, selection or drag. One vocabulary for every owner. */
export const NESTED_INTERACTIVE_SELECTOR = [
  'a[href]', 'area[href]', 'button', 'input', 'select', 'textarea', 'summary', 'label',
  // The clickable row of a Lyra control whose role sits on a sibling of the label text.
  '[data-lr-control-row]',
  'audio[controls]', 'video[controls]', '[contenteditable]:not([contenteditable="false" i])',
  '[tabindex]:not([tabindex="-1"])', '[role="button"]', '[role="link"]', '[role="checkbox"]',
  '[role="combobox"]', '[role="listbox"]', '[role="menu"]', '[role="menuitem"]',
  '[role="menuitemcheckbox"]', '[role="menuitemradio"]', '[role="option"]',
  '[role="radio"]', '[role="searchbox"]', '[role="separator"][tabindex]:not([tabindex="-1"])',
  '[role="slider"]', '[role="spinbutton"]', '[role="switch"]', '[role="tab"]',
  '[role="textbox"]', '[role="treeitem"]',
].join(',');

/** The first nested interactive element on `event`'s composed path before the first target that
 *  `isBoundary` accepts, so controls inside open shadow roots count too. */
export function nestedInteractiveTarget(
  event: Event,
  isBoundary: (target: EventTarget) => boolean,
): Element | null {
  for (const target of event.composedPath()) {
    if (isBoundary(target)) return null;
    const element = target as Partial<Element>;
    if (element.nodeType === 1 && typeof element.matches === 'function' &&
        element.matches(NESTED_INTERACTIVE_SELECTOR)) return target as Element;
  }
  return null;
}

/** Examine the composed path up to the interaction owner, including a slotted control's shadow. */
export function containsNestedInteractive(event: Event, root: EventTarget | null): boolean {
  return nestedInteractiveTarget(event, (target) => target === root) !== null;
}

/** Set by a component whose stretched link or button lies beside its content, so a press on that
 *  content does not pass the control: whether such a control exists, enabled or not. */
export const OWNS_CONTENT_PRESS: unique symbol = Symbol.for('@aceshooting/lyra-ui.owns-content-press.v1');

/** Whether `event` aims at a control inside its current target, a nested whole-surface one included. */
export function aimsAtNestedControl(event: Event): boolean {
  if (containsNestedInteractive(event, event.currentTarget)) return true;
  const path = event.composedPath();
  return path.slice(0, path.indexOf(event.currentTarget!))
    .some((node) => (node as { [OWNS_CONTENT_PRESS]?: boolean })[OWNS_CONTENT_PRESS] === true);
}
