/**
 * Lets a composing viewer ask an `lr-virtual-list` to hold its active row in view.
 *
 * Rows of some viewers (PDF pages) change height long after they mount, so a jump to one is only
 * finished once every later measurement has been corrected for. A held list keeps its active row in
 * place through them, aligned to the row's start when it does not fit, until the reader scrolls.
 * The request lives here rather than on the element: it is a contract between two components of this
 * library, and a member of the list's class would be public API.
 */
const requested = new WeakSet<Element>();
const probes = new WeakMap<Element, () => boolean>();

/** Called by the list: `isCorrecting` tells whether it still corrects towards its active row. */
export function provideActiveItemHold(list: Element, isCorrecting: () => boolean): void {
  probes.set(list, isCorrecting);
}

/** Called by the viewer: from now on `list` holds its active row after each jump. */
export function requestActiveItemHold(list: Element): void {
  requested.add(list);
}

export function wantsActiveItemHold(list: Element): boolean {
  return requested.has(list);
}

/** Whether the active row is held right now, so a range change is not the reader's. */
export function holdsActiveItem(list: Element): boolean {
  return requested.has(list) && probes.get(list)?.() === true;
}
