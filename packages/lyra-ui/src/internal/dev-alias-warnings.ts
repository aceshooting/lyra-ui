import type { ReactiveElement } from 'lit';
import { linksFor, type AliasConstructor, type AliasHost } from './deprecated-alias-links.js';
import { warnDeprecatedUsage } from './dev-warning.js';

/**
 * Development-only bookkeeping for deprecated alias writes, reached through the package's
 * development condition; the production entry carries a no-op of each exported function.
 */

interface PendingInitWarning {
  readonly canonical: string;
  readonly replacement: string;
  superseded?: boolean;
}

const pendingInitWarnings = new WeakMap<object, Map<string, PendingInitWarning>>();

function attributeName(ctor: AliasConstructor, property: string): string {
  const attribute = ctor.elementProperties.get(property)?.attribute;
  return typeof attribute === 'string' ? attribute : attribute === false ? property : property.toLowerCase();
}

/** Reports the alias writes made between construction and the first update. */
export function flushAliasWarnings(host: ReactiveElement): void {
  const pending = pendingInitWarnings.get(host);
  if (!pending) return;
  pendingInitWarnings.delete(host);
  for (const [alias, info] of pending) {
    warnDeprecatedUsage(host, 'property', alias, info.replacement);
  }
}

/**
 * A field initializer confirmed the value a property already had. When a deprecated alias field
 * initializer ran before its canonical partner's own initializer inside the constructor, the
 * canonical initializer arrives here: clear the tentative warning for that alias, because both
 * sides were class defaults. Likewise, when a subclass overrides a superclass default on both the
 * canonical property and its deprecated alias, the alias's own initializer confirms the superseded
 * value here.
 */
export function settleAliasDefault(host: AliasHost, name: string, constructed: boolean): void {
  const pending = constructed ? undefined : pendingInitWarnings.get(host);
  if (!pending) return;
  if (pending.get(name)?.superseded) pending.delete(name);
  for (const [alias, info] of pending) {
    if (info.canonical === name) pending.delete(alias);
  }
  if (pending.size === 0) pendingInitWarnings.delete(host);
}

/** A later initializer changed a canonical property whose alias has a tentative warning. */
export function supersedeAliasDefault(host: AliasHost, name: string, constructed: boolean): void {
  if (constructed) return;
  for (const info of pendingInitWarnings.get(host)?.values() ?? []) {
    if (info.canonical === name) info.superseded = true;
  }
}

/** Reports a write to the deprecated `alias`, just before `next` reaches its canonical `partner`. */
export function warnAliasWrite(
  host: AliasHost,
  alias: string,
  partner: string,
  next: unknown,
  oldValue: unknown,
  constructed: boolean,
): void {
  const replacement = attributeName(host.constructor as AliasConstructor, partner);
  if (constructed || oldValue !== undefined) {
    warnDeprecatedUsage(host, 'property', alias, replacement);
  } else if (!Object.is(host[partner], next)) {
    // Detached synchronous write right after construction vs alias-before-canonical field
    // initializer: warn once construction settles unless the canonical initializer confirms the
    // same default value.
    let pending = pendingInitWarnings.get(host);
    if (!pending) pendingInitWarnings.set(host, (pending = new Map()));
    pending.set(alias, { canonical: partner, replacement });
  }
}

/**
 * Warns whenever an authored attribute targets a deprecated alias outside Lit's reflection pass,
 * including attributes whose value matches the property's default (e.g. `<lr-sheet show-handle>`).
 * Reflection runs inside `update()` and never warns.
 */
export function warnAliasAttribute(
  host: ReactiveElement,
  attribute: string,
  value: string | null,
  reflecting: boolean,
): void {
  const ctor = host.constructor as AliasConstructor;
  if (reflecting || value === null || !ctor.deprecatedAliases) return;
  for (const [property, links] of linksFor(ctor)) {
    const link = links.find((candidate) => candidate.deprecated);
    if (!link || attributeName(ctor, property) !== attribute) continue;
    warnDeprecatedUsage(host, 'property', property, attributeName(ctor, link.partner));
    return;
  }
}
