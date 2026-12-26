import type { ReactiveElement } from 'lit';
import { DEV_DIAGNOSTICS, warnDeprecatedUsage } from './dev-mode-attribute-warning.js';
import { registerDeprecatedAliasSupport } from './lyra-element.js';
import type { LyraAliasMapping, LyraDeprecatedAliases } from './deprecated-alias-types.js';

export type { LyraAliasMapping, LyraDeprecatedAliases } from './deprecated-alias-types.js';

interface AliasLink {
  readonly partner: string;
  readonly map: LyraAliasMapping | undefined;
  readonly deprecated: boolean;
}

interface PendingInitWarning {
  readonly canonical: string;
  readonly replacement: string;
  superseded?: boolean;
}

type AliasHost = ReactiveElement & Record<string, unknown>;
type AliasConstructor = typeof ReactiveElement & { deprecatedAliases?: LyraDeprecatedAliases };

const linkCache = new WeakMap<object, Map<string, AliasLink[]>>();
const syncing = new WeakSet<object>();
const pendingInitWarnings = new WeakMap<object, Map<string, PendingInitWarning>>();

/** Install alias synchronization only in bundles containing a class with a deprecated alias table. */
export function installDeprecatedAliases(): void {
  registerDeprecatedAliasSupport(
    (host, name, oldValue, constructed) =>
      syncDeprecatedAlias(host as unknown as AliasHost, name, oldValue, constructed),
    DEV_DIAGNOSTICS
      ? (host, attribute, value, reflecting) =>
          warnAuthoredAliasAttribute(host, attribute, value, reflecting)
      : undefined,
    DEV_DIAGNOSTICS
      ? (host) => flushPendingInitWarnings(host as unknown as AliasHost)
      : undefined,
  );
}

function linksFor(ctor: AliasConstructor): Map<string, AliasLink[]> {
  let links = linkCache.get(ctor);
  if (links) return links;
  links = new Map();
  const add = (name: string, link: AliasLink): void => {
    const list = links!.get(name);
    if (list) list.push(link);
    else links!.set(name, [link]);
  };
  const seen = new Set<string>();
  for (let current: unknown = ctor; current; current = Object.getPrototypeOf(current)) {
    if (!Object.hasOwn(current as object, 'deprecatedAliases')) continue;
    const table = (current as AliasConstructor).deprecatedAliases ?? {};
    for (const [alias, entry] of Object.entries(table)) {
      if (seen.has(alias)) continue;
      seen.add(alias);
      const [canonical, toCanonical, toAlias] = typeof entry === 'string' ? [entry] : entry;
      add(alias, { partner: canonical, map: toCanonical, deprecated: true });
      add(canonical, { partner: alias, map: toAlias, deprecated: false });
    }
  }
  linkCache.set(ctor, links);
  return links;
}

function attributeName(ctor: AliasConstructor, property: string): string {
  const attribute = ctor.elementProperties.get(property)?.attribute;
  return typeof attribute === 'string' ? attribute : attribute === false ? property : property.toLowerCase();
}

function flushPendingInitWarnings(host: AliasHost): void {
  const pending = pendingInitWarnings.get(host);
  if (!pending) return;
  pendingInitWarnings.delete(host);
  for (const [alias, info] of pending) {
    warnDeprecatedUsage(host, 'property', alias, info.replacement);
  }
}

/**
 * Keeps a written alias or canonical property in step with its partners. Called from
 * `LyraElement.requestUpdate()` for every changed reactive property. Field initializers during
 * construction and writes made by this sync never warn; post-construction writes (including
 * pre-update writes to `undefined`-default aliases) warn in dev builds.
 */
function syncDeprecatedAlias(
  host: AliasHost,
  name: PropertyKey | undefined,
  oldValue: unknown,
  constructed: boolean,
): void {
  if (typeof name !== 'string') return;
  const ctor = host.constructor as AliasConstructor;
  // Nearly every class declares no aliases: test that before touching the shared WeakSet.
  if (!ctor.deprecatedAliases || syncing.has(host)) return;
  const links = linksFor(ctor);
  const own = links.get(name);
  if (!own) return;
  const value = host[name];
  if (Object.is(value, oldValue)) {
    // When a deprecated alias field initializer ran before its canonical partner's own initializer
    // inside the constructor, the canonical initializer arrives here with `Object.is(value, oldValue)`.
    // Clear the tentative warning for that alias because both sides were class defaults. Likewise,
    // when a subclass overrides a superclass default on both the canonical property and its
    // deprecated alias, the alias's own initializer confirms the superseded value here.
    if (DEV_DIAGNOSTICS && !constructed) {
      const pending = pendingInitWarnings.get(host);
      if (pending) {
        if (pending.get(name)?.superseded) pending.delete(name);
        for (const [alias, info] of pending) {
          if (info.canonical === name) pending.delete(alias);
        }
        if (pending.size === 0) pendingInitWarnings.delete(host);
      }
    }
    return;
  }
  if (DEV_DIAGNOSTICS && !constructed) {
    const pending = pendingInitWarnings.get(host);
    if (pending) {
      for (const info of pending.values()) {
        if (info.canonical === name) info.superseded = true;
      }
    }
  }
  const assign = (property: string, next: unknown): void => {
    if (!Object.is(host[property], next)) host[property] = next;
  };
  syncing.add(host);
  try {
    for (const link of own) {
      if (!link.deprecated) {
        assign(link.partner, link.map ? link.map(value) : value);
        continue;
      }
      const nextCanonical = link.map ? link.map(value) : value;
      const changedCanonical = !Object.is(host[link.partner], nextCanonical);
      if (DEV_DIAGNOSTICS) {
        const replacement = attributeName(ctor, link.partner);
        if (constructed || oldValue !== undefined) {
          warnDeprecatedUsage(host, 'property', name, replacement);
        } else if (changedCanonical) {
          // Detached synchronous write right after construction vs alias-before-canonical
          // field initializer: warn once construction settles unless the canonical initializer
          // confirms the same default value.
          let pending = pendingInitWarnings.get(host);
          if (!pending) pendingInitWarnings.set(host, (pending = new Map()));
          pending.set(name, { canonical: link.partner, replacement });
        }
      }
      assign(link.partner, nextCanonical);
      // The canonical property's other aliases follow it.
      const canonical = host[link.partner];
      for (const sibling of links.get(link.partner) ?? []) {
        if (sibling.partner !== name) assign(sibling.partner, sibling.map ? sibling.map(canonical) : canonical);
      }
    }
  } finally {
    syncing.delete(host);
  }
}

/** The deprecated alias property that `attribute` sets on `host`, if any. */
function deprecatedAliasForAttribute(host: ReactiveElement, attribute: string): string | undefined {
  const ctor = host.constructor as AliasConstructor;
  if (!ctor.deprecatedAliases) return undefined;
  for (const [property, links] of linksFor(ctor)) {
    if (links.some((link) => link.deprecated) && attributeName(ctor, property) === attribute) return property;
  }
  return undefined;
}

/**
 * Warns in dev builds whenever an authored attribute targets a deprecated alias outside Lit's
 * reflection pass, including attributes whose value matches the property's default (e.g.
 * `<lr-sheet show-handle>`). Reflection runs inside `update()` and never warns.
 */
function warnAuthoredAliasAttribute(
  host: ReactiveElement,
  attribute: string,
  value: string | null,
  reflecting: boolean,
): void {
  if (reflecting || value === null) return;
  const alias = deprecatedAliasForAttribute(host, attribute);
  if (!alias) return;
  const ctor = host.constructor as AliasConstructor;
  const canonical = linksFor(ctor).get(alias)?.find((link) => link.deprecated)?.partner;
  if (canonical) warnDeprecatedUsage(host, 'property', alias, attributeName(ctor, canonical));
}
