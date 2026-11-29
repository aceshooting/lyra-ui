/**
 * Returns the element visible as `event.target` to this listener when it is an instance
 * of the supplied class, including subclasses. Returns `null` for a different target
 * or an event that has never been dispatched. Shadow DOM retargeting applies.
 */
export function getLyraEventTarget<Class extends abstract new () => HTMLElement>(
  event: Event,
  elementClass: Class,
): InstanceType<Class> | null;
export function getLyraEventTarget(
  event: Event,
  elementClass: abstract new () => HTMLElement,
): HTMLElement | null {
  const target = event.target;
  return target instanceof elementClass ? target : null;
}
