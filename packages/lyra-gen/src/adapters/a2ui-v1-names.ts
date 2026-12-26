import { conditionallyRequiredName } from '../accessible-name.js';
import type { LyraGenCatalog, LyraGenComponent, LyraGenSchema } from '../types.js';

/** UAX #31 identifier rule shared by candidate component, property and ID names. */
export const A2UI_CANDIDATE_IDENTIFIER = /^[\p{XID_Start}_][\p{XID_Continue}]*$/u;

/** Properties the host owns or drives at runtime; models never author them on the wire. */
export function a2uiExcludedProperties(component: LyraGenComponent): ReadonlySet<string> {
  return new Set([...(component.hostOwned ?? []), ...(component.hostState ?? [])]);
}

/** Model-authorable catalog properties, excluding `hostOwned` and `hostState`. */
export function a2uiModelProperties(component: LyraGenComponent): (readonly [string, LyraGenSchema])[] {
  const excluded = a2uiExcludedProperties(component);
  return Object.entries(component.properties).filter(([key]) => !excluded.has(key));
}

/** Required model-authorable property names, excluding `hostOwned`, `hostState`, and ancestor-inheritable names. */
export function a2uiModelRequired(component: LyraGenComponent): string[] {
  const excluded = a2uiExcludedProperties(component);
  return (component.required ?? []).filter(key => !excluded.has(key) && !conditionallyRequiredName(component, key));
}

/** Non-empty named slots declared by a parent component. */
export function a2uiDeclaredNamedSlots(component: LyraGenComponent): string[] {
  return [...new Set((component.slots ?? []).filter(slot => slot !== ''))].sort();
}

/** Sorted unique non-empty named slots that any valid parent in `catalog` accepts for `role`. */
export function a2uiAllowedSlotsForRole(catalog: LyraGenCatalog, role: string): string[] {
  const slots = new Set<string>();
  for (const parent of Object.values(catalog.components)) {
    if (!parent.slots?.length) continue;
    if (parent.children === true || (Array.isArray(parent.children) && parent.children.includes(role))) {
      for (const slot of parent.slots) if (slot !== '') slots.add(slot);
    }
  }
  return [...slots].sort();
}

/** Deterministic role-to-wire names: hyphens become underscores, collisions and `Surface` fail. */
export function a2uiCandidateComponentNames(catalog: LyraGenCatalog): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const name of Object.keys(catalog.components)) {
    const wireName = name.replaceAll('-', '_');
    if (!A2UI_CANDIDATE_IDENTIFIER.test(wireName)) throw new TypeError('Invalid candidate component identifier.');
    if (wireName === 'Surface') throw new TypeError('Surface is reserved by the candidate protocol.');
    if (used.has(wireName)) throw new TypeError('Candidate component identifier collision.');
    used.add(wireName);
    names.set(name, wireName);
  }
  return names;
}
