import {
  hasFocusExcludingAttributes,
  isNativeAction,
  rendersAsFocusTarget,
  styleExcludesFocusSubtree,
} from './focus-candidates.js';

const MAX_FOCUS_NODES = 10_000;

function composedChildren(element: Element): HTMLElement[] {
  if (element.localName === 'slot' && 'assignedElements' in element) {
    const assigned = (element as HTMLSlotElement).assignedElements({ flatten: true });
    if (assigned.length > 0) return assigned as HTMLElement[];
  }
  // A closed native disclosure renders only its summary; the rest of its content takes no focus.
  if (element.localName === 'details' && !element.hasAttribute('open')) {
    const summary = [...element.children].find((child) => child.localName === 'summary');
    return summary ? [summary as HTMLElement] : [];
  }
  const shadow = element.shadowRoot;
  return [...(shadow?.children ?? element.children)] as HTMLElement[];
}

function unavailableSubtree(element: HTMLElement, style: CSSStyleDeclaration | undefined): boolean {
  if (!element.isConnected || hasFocusExcludingAttributes(element)) return true;
  return styleExcludesFocusSubtree(style);
}

function unavailableTarget(element: HTMLElement, style: CSSStyleDeclaration | undefined): boolean {
  if (element.matches(':disabled')) return true;
  return !rendersAsFocusTarget(element, style?.visibility);
}

function isTabTarget(element: HTMLElement): boolean {
  if (element.hasAttribute('tabindex')) return element.tabIndex >= 0;
  return isNativeAction(element);
}

/** Finds the first live sequential focus target in one form control's composed subtree. */
export function firstFormControlFocusTarget(host: HTMLElement): HTMLElement | null {
  const root = host.shadowRoot ?? host;
  const pending = ([...root.children] as HTMLElement[]).reverse();
  const visited = new Set<Element>();
  let candidate: HTMLElement | null = null;

  while (pending.length > 0 && visited.size < MAX_FOCUS_NODES) {
    const element = pending.pop();
    if (!element || visited.has(element)) continue;
    visited.add(element);
    // One computed-style object serves both reads.
    const style = element.ownerDocument.defaultView?.getComputedStyle(element);
    if (unavailableSubtree(element, style)) continue;
    if ('focus' in element && isTabTarget(element) && !unavailableTarget(element, style)) {
      const tabIndex = element.tabIndex;
      if (tabIndex === 1) return element;
      if (
        !candidate ||
        (tabIndex > 0 && (candidate.tabIndex <= 0 || tabIndex < candidate.tabIndex))
      ) {
        candidate = element;
      }
    }
    if (element.shadowRoot && element.hasAttribute('tabindex') && element.tabIndex < 0) continue;
    const children = composedChildren(element);
    for (let index = children.length - 1; index >= 0; index--) pending.push(children[index]!);
  }

  return candidate;
}
