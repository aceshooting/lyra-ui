import type { LyraGenComponent } from './types.js';

/** Whether a role declares a binding the reader fills in, as opposed to only opt-in selection bindings. */
export function hasFieldBindings(component: LyraGenComponent): boolean {
  for (const binding of Object.values(component.bindings ?? {})) if (binding.kind !== 'selection') return true;
  return false;
}
