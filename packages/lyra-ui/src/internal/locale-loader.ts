import { canonicalizeLocaleTag } from './locale-tag.js';

/** Shared loader signature for opt-in catalog loading. Loading does not select the active locale. */
export type LyraLocaleLoader = (locale: string) => Promise<void>;

/** Options for a loader with an application-selected catalog inventory. */
export interface LyraLocaleLoaderOptions {
  /** Exact aliases for configured catalog tags or English, for example `{ pt: 'pt-BR' }`. */
  readonly aliases?: Readonly<Record<string, string>> | undefined;
}

function canonicalTag(locale: string): string {
  if (typeof locale !== 'string' || locale.length === 0 || locale.length > 255) {
    throw new TypeError('A supported locale tag is required.');
  }
  return canonicalizeLocaleTag(locale.replaceAll('_', '-'));
}

/**
 * Loads only the supplied catalogs, without changing the active locale.
 * The locale table and optional aliases are validated and captured when the loader is created.
 * Requests for the same canonical target share a promise, and rejection allows a subsequent retry.
 * English resolves without importing a catalog.
 */
export function createLocaleLoader(
  loaders: Readonly<Record<string, () => Promise<unknown>>>,
  options: LyraLocaleLoaderOptions = {},
): LyraLocaleLoader {
  const catalogs = new Map<string, () => Promise<unknown>>();
  for (const [locale, load] of Object.entries(loaders)) {
    const tag = canonicalTag(locale);
    if (typeof load !== 'function') throw new TypeError(`The catalog loader for ${tag} must be a function.`);
    if (catalogs.has(tag)) throw new RangeError(`A catalog loader for ${tag} is already configured.`);
    catalogs.set(tag, load);
  }

  const aliases = new Map<string, string>();
  for (const [locale, destination] of Object.entries(options.aliases ?? {})) {
    const tag = canonicalTag(locale);
    const target = canonicalTag(destination);
    if (target !== 'en' && !catalogs.has(target)) {
      throw new RangeError(`The locale alias ${tag} targets an unconfigured catalog: ${target}.`);
    }
    if (tag === target) continue;
    if (tag === 'en' || catalogs.has(tag) || (aliases.has(tag) && aliases.get(tag) !== target)) {
      throw new RangeError(`The locale alias ${tag} conflicts with an existing catalog or alias.`);
    }
    aliases.set(tag, target);
  }

  const pending = new Map<string, Promise<void>>();
  const english = Promise.resolve();
  return (locale) => {
    let canonical: string;
    try {
      canonical = canonicalTag(locale);
    } catch (error) {
      return Promise.reject(error);
    }
    const target = aliases.get(canonical) ?? canonical;
    if (target === 'en') return english;
    const load = catalogs.get(target);
    if (!load) return Promise.reject(new RangeError(`No catalog is available for ${canonical}.`));
    const existing = pending.get(target);
    if (existing) return existing;
    const promise = Promise.resolve()
      .then(() => load())
      .then(() => undefined)
      .catch((error: unknown) => {
        pending.delete(target);
        throw error;
      });
    pending.set(target, promise);
    return promise;
  };
}
