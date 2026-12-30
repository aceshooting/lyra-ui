import { ALL_RAMP_PROPERTIES } from './before-paint.js';
import { readStyleOwnership, type StyleOwnership } from './style-ownership.js';
import { TOKEN_ENTRY_MAX, TOKEN_SYNTHESIZED_MAX, isLyraThemeTokenName } from './theme-tokens.js';

const STYLE_OWNERSHIP = Symbol.for('@aceshooting/lyra-ui.style-ownership.v1');
/** The ownership list's cap: every map entry plus the on-* partners the floor can synthesize. */
const TOKEN_OWNERSHIP_MAX = TOKEN_ENTRY_MAX + TOKEN_SYNTHESIZED_MAX;
/** `Symbol.for` key of the list of token names last written on `<html>`, shared with the bootstrap. */
const TOKEN_OWNERSHIP_SYMBOL = '@aceshooting/lyra-ui.theme-tokens.v1';
const styleOwnershipFallback = new WeakMap<Element, StyleOwnership>();
const detachedStyleOwnership = new WeakMap<Element, { source: unknown; ownership: StyleOwnership }>();

function publishStyleOwnership(element: Element, ownership: StyleOwnership): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(element, STYLE_OWNERSHIP);
  if (descriptor && (!('value' in descriptor) || !descriptor.writable)) return false;
  // Do not expose the mutable ownership record to application-defined accessor setters.
  return Reflect.defineProperty(element, STYLE_OWNERSHIP, {
    value: ownership, writable: true,
    enumerable: descriptor?.enumerable ?? true, configurable: descriptor?.configurable ?? true,
  });
}

/** What Lyra wrote on an element, with the values of its author from before. */
export function ownershipFor(element: Element): StyleOwnership {
  const node = element as unknown as Record<symbol, unknown>;
  try {
    const source = node[STYLE_OWNERSHIP];
    const detached = detachedStyleOwnership.get(element);
    // A read-only expando cannot hold the validated copy as its attributes and tokens change.
    if (detached && detached.source === source) return detached.ownership;
    detachedStyleOwnership.delete(element);
    const existing = readStyleOwnership(source);
    if (existing) {
      styleOwnershipFallback.set(element, existing);
      try {
        if (!publishStyleOwnership(element, existing)) detachedStyleOwnership.set(element, { source, ownership: existing });
      } catch { detachedStyleOwnership.set(element, { source, ownership: existing }); }
      return existing;
    }
  } catch { /* A hostile getter cannot prevent applying or restoring a style. */ }
  const fallback = styleOwnershipFallback.get(element);
  if (fallback) return fallback;
  const record: StyleOwnership = { attributes: new Map(), properties: new Map() };
  styleOwnershipFallback.set(element, record);
  try { publishStyleOwnership(element, record); } catch { /* The local weak map retains ownership. */ }
  return record;
}

/** Writes exactly these attributes; earlier ones that are not among them get the value of the author back. */
export function writeStyleAttributes(element: Element, desired: Readonly<Record<string, string>>): void {
  const ownership = ownershipFor(element).attributes;
  for (const [name, value] of ownership) {
    if (Object.hasOwn(desired, name)) continue;
    if (element.getAttribute(name) === value.written) {
      if (value.before === null) element.removeAttribute(name); else element.setAttribute(name, value.before);
    }
    ownership.delete(name);
  }
  for (const [name, value] of Object.entries(desired)) {
    if (!ownership.has(name)) ownership.set(name, { before: element.getAttribute(name), priority: '', written: value });
    if (element.getAttribute(name) !== value) element.setAttribute(name, value);
    ownership.get(name)!.written = value;
  }
}

/** Writes exactly these inline properties; earlier ones that are not among them get the value of the author back. */
export function writeStyleProperties(element: Element, desired: ReadonlyMap<string, string>): void {
  const style = (element as HTMLElement | SVGElement).style;
  if (!style) return;
  const ownership = ownershipFor(element).properties;
  for (const [name, value] of ownership) {
    if (desired.has(name)) continue;
    if (style.getPropertyValue(name) === value.written && style.getPropertyPriority(name) === '') {
      if (value.before) style.setProperty(name, value.before, value.priority); else style.removeProperty(name);
    }
    ownership.delete(name);
  }
  for (const [name, value] of desired) {
    if (!ownership.has(name)) ownership.set(name, { before: style.getPropertyValue(name), priority: style.getPropertyPriority(name), written: null });
    const record = ownership.get(name)!;
    if (style.getPropertyPriority(name) !== '' ||
      (style.getPropertyValue(name) !== value && !(record.requested === value && record.written === style.getPropertyValue(name)))) {
      // WebKit retains an existing important priority unless the declaration is removed first.
      if (style.getPropertyPriority(name)) style.removeProperty(name);
      style.setProperty(name, value, '');
    }
    record.requested = value;
    record.written = style.getPropertyValue(name);
  }
}

/** The validated ownership list another copy of this runtime (or the bootstrap) left on `<html>`. */
function readOwnershipList(): string[] {
  try {
    const list = (document.documentElement as unknown as Record<symbol, unknown>)[Symbol.for(TOKEN_OWNERSHIP_SYMBOL)];
    if (!Array.isArray(list)) return [];
    const names: string[] = [];
    const length = Math.min(list.length, TOKEN_OWNERSHIP_MAX);
    for (let index = 0; index < length; index += 1) {
      const name: unknown = list[index];
      if (isLyraThemeTokenName(name)) names.push(name);
    }
    return names;
  } catch {
    return [];
  }
}

/** Takes over what version 1 of the bootstrap painted on `<html>`. */
export function adoptLegacyOwnership(root: HTMLElement): void {
  // Bootstrap v1 stored only the names it painted. Adopt once before the v2 writer takes over.
  const symbol = Symbol.for(TOKEN_OWNERSHIP_SYMBOL);
  const node = root as unknown as Record<symbol, unknown>;
  try { if (!Array.isArray(node[symbol])) return; } catch { return; }
  const ownership = ownershipFor(root).properties;
  for (const name of [...readOwnershipList(), ...ALL_RAMP_PROPERTIES, '--lr-theme-accent']) {
    if (ownership.has(name) || !root.style.getPropertyValue(name)) continue;
    ownership.set(name, { before: null, priority: '', written: root.style.getPropertyValue(name) });
  }
  try { delete node[symbol]; } catch { /* Ownership remains available on a sealed root. */ }
}
