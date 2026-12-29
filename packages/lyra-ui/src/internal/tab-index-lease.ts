import { attributeOf, hasAttributeOf } from './safe-dom-read.js';

/** A temporary tabindex assignment that preserves later author writes. */
export interface TabIndexLease {
  set(element: HTMLElement | undefined, value: 0 | -1): void;
  release(): void;
  hasAuthored(element: HTMLElement): boolean;
}

/** Writes past the controls of a `<form>`, which can be named like the methods used here. */
const writeTabIndex = (element: HTMLElement, value: string | null): void => {
  if (value === null) Element.prototype.removeAttribute.call(element, 'tabindex');
  else Element.prototype.setAttribute.call(element, 'tabindex', value);
};

export function leaseTabIndex(): TabIndexLease {
  let element: HTMLElement | undefined;
  let authored: string | null = null;
  let lastManaged: string | null = null;
  let consumerOwns = false;

  const release = (): void => {
    if (element && !consumerOwns && attributeOf(element, 'tabindex') === lastManaged) writeTabIndex(element, authored);
    element = undefined;
    authored = null;
    lastManaged = null;
    consumerOwns = false;
  };

  return {
    set(next, value) {
      if (element !== next) {
        release();
        element = next;
        authored = next ? attributeOf(next, 'tabindex') : null;
      }
      if (!next) return;
      if (consumerOwns || (lastManaged !== null && attributeOf(next, 'tabindex') !== lastManaged)) {
        consumerOwns = true;
        return;
      }
      lastManaged = String(value);
      writeTabIndex(next, lastManaged);
    },
    release,
    hasAuthored(target) {
      if (target !== element || lastManaged === null || consumerOwns) return hasAttributeOf(target, 'tabindex');
      return attributeOf(target, 'tabindex') === lastManaged ? authored !== null : hasAttributeOf(target, 'tabindex');
    },
  };
}
