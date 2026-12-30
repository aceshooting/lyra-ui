import {
  ensureShikiLanguageLoaded,
  normalizeShikiLanguage,
  loadShikiHighlighterCore,
  resolvedShikiLanguages,
  type ShikiHighlighterCore,
  type ShikiLanguageSource,
} from './core.js';

/** A pre-supplied grammar match together with the map key it was resolved under (needed when a
 *  concrete grammar map uses a non-normalized author key registered in Shiki's `langAlias`). */
interface ResolvedShikiGrammar<T> {
  readonly key: string;
  readonly source: T;
}

/** Resolves the own `languages` entry for `language` (checking the normalized id first, then the
 *  raw value). Using `Object.hasOwn` prevents `Object.prototype` properties such as `constructor`
 *  or `toString` from matching as grammar loaders. */
export function resolveShikiGrammar<T>(
  languages: Readonly<Record<string, T>> | undefined,
  language: string
): ResolvedShikiGrammar<T> | undefined {
  if (!languages) return undefined;
  const normalized = normalizeShikiLanguage(language);
  if (normalized && Object.hasOwn(languages, normalized)) {
    const source = languages[normalized];
    if (source !== undefined) return { key: normalized, source };
  }
  if (language && language !== normalized && Object.hasOwn(languages, language)) {
    const source = languages[language];
    if (source !== undefined) return { key: language, source };
  }
  return undefined;
}

/** Acquire a supplied grammar. Undefined means the request was superseded; null means that
 * the grammar could not be loaded and should render as plain text. */
export async function acquireMappedShikiHighlighter(
  languages: Readonly<Record<string, ShikiLanguageSource>>,
  language: string,
  source: ShikiLanguageSource,
  isCurrent: () => boolean,
): Promise<ShikiHighlighterCore | null | undefined> {
  const highlighter = await loadShikiHighlighterCore(resolvedShikiLanguages(languages));
  if (!isCurrent()) return undefined;
  if (!highlighter) return null;
  const loaded = await ensureShikiLanguageLoaded(highlighter, language, source);
  if (!isCurrent()) return undefined;
  return loaded ? highlighter : null;
}
