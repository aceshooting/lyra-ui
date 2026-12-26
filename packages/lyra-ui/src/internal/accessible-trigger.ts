import { firstComposedFocusTarget } from './focus-navigation.js';
import { hasAttributeOf } from './safe-dom-read.js';

export interface ResolveAccessibleTriggerOptions {
  /** Skip walking composed ancestors above `trigger` when caller already verified visibility. */
  readonly skipRootAncestorValidation?: boolean;
}

/** Resolves a trigger to its first programmatic focus target across shadow roots and slots.
 * A native control or explicitly focusable host owns its own accessible description. */
export function resolveAccessibleTrigger(
  trigger: HTMLElement,
  options?: ResolveAccessibleTriggerOptions,
): HTMLElement {
  if (hasAttributeOf(trigger, 'tabindex') || trigger.tabIndex >= 0) return trigger;
  const focusable = firstComposedFocusTarget(trigger, {
    includeRoot: false,
    skipRootAncestorValidation: options?.skipRootAncestorValidation,
  });
  return focusable ?? trigger;
}
