import type { ReactiveElement } from 'lit';
import type { LyraAliasMapping, LyraDeprecatedAliases } from './deprecated-alias-types.js';

export interface AliasLink {
  readonly partner: string;
  readonly map: LyraAliasMapping | undefined;
  readonly deprecated: boolean;
  readonly keepAttribute?: boolean;
}

export type AliasHost = ReactiveElement & Record<string, unknown>;
export type AliasConstructor = typeof ReactiveElement & { deprecatedAliases?: LyraDeprecatedAliases };

const linkCache = /* @__PURE__ */ new WeakMap<object, Map<string, AliasLink[]>>();

/** Every alias and canonical property of `ctor` with its partners, inherited tables included. */
export function linksFor(ctor: AliasConstructor): Map<string, AliasLink[]> {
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
      const keepAttribute = typeof entry === 'object' && 'keepAttribute' in entry;
      const [canonical, toCanonical, toAlias] = typeof entry === 'string' ? [entry] : keepAttribute ? [entry.canonical] : entry;
      add(alias, { partner: canonical, map: toCanonical, deprecated: true, keepAttribute });
      add(canonical, { partner: alias, map: toAlias, deprecated: false });
    }
  }
  linkCache.set(ctor, links);
  return links;
}
