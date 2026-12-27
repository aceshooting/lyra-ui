import { composedContains } from './composed-tree.js';
import { isElementNode } from './dom-guards.js';
import { relayNativeEvent } from './native-event-relay.js';

/**
 * Relays a focus or blur of an internal control as an event of `host`. A move between two controls
 * inside the host is no focus change of the host, so that event stops here.
 */
export function relayFocusEvent(host: HTMLElement, event: FocusEvent): void {
  const related = event.relatedTarget;
  if (isElementNode(related) && composedContains(host, related)) event.stopPropagation();
  else relayNativeEvent(host, event);
}
