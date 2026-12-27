import {
  flushAliasWarnings,
  settleAliasDefault,
  supersedeAliasDefault,
  warnAliasAttribute,
  warnAliasWrite,
} from './dev-mode-attribute-warning.js';
import { linksFor, type AliasConstructor, type AliasHost } from './deprecated-alias-links.js';
import { registerDeprecatedAliasSupport } from './lyra-element.js';

export type { LyraAliasMapping, LyraDeprecatedAliases } from './deprecated-alias-types.js';

const syncing = /* @__PURE__ */ new WeakSet<object>();

/** Install alias synchronization only in bundles containing a class with a deprecated alias table. */
export function installDeprecatedAliases(): void {
  registerDeprecatedAliasSupport(
    (host, name, oldValue, constructed) =>
      syncDeprecatedAlias(host as unknown as AliasHost, name, oldValue, constructed),
    warnAliasAttribute,
    flushAliasWarnings,
  );
}

/** Hosts that use an alias with `keepAttribute`, with those aliases. */
const keptAttributes = /* @__PURE__ */ new WeakMap<AliasHost, Set<string>>();

/** Reflects the old attributes of `host` from its next update on. */
function keepAliasAttribute(host: AliasHost, alias: string): void {
  let aliases = keptAttributes.get(host);
  if (!aliases) {
    const kept = aliases = new Set<string>();
    keptAttributes.set(host, kept);
    host.addController({
      hostUpdate() {
        for (const name of kept) {
          const { attribute } = (host.constructor as AliasConstructor).elementProperties.get(name)!;
          const on = Boolean(host[name]);
          if (host.hasAttribute(attribute as string) === on) continue;
          if (on) host.setAttribute(attribute as string, '');
          else host.removeAttribute(attribute as string);
        }
      },
    });
  }
  aliases.add(alias);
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
  // A field initializer sets the default, `false`; anything else is a use of the old name.
  if (own.some((link) => link.keepAttribute) && (constructed || value)) keepAliasAttribute(host, name);
  if (Object.is(value, oldValue)) {
    settleAliasDefault(host, name, constructed);
    return;
  }
  supersedeAliasDefault(host, name, constructed);
  const assign = (property: string, next: unknown): void => {
    if (!Object.is(host[property], next)) host[property] = next;
  };
  syncing.add(host);
  try {
    for (const link of own) {
      const next = link.map ? link.map(value) : value;
      if (!link.deprecated) {
        assign(link.partner, next);
        continue;
      }
      warnAliasWrite(host, name, link.partner, next, oldValue, constructed);
      assign(link.partner, next);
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
