import {
  ensureShikiLanguageLoaded,
  loadShikiHighlighterCore,
  resolvedShikiLanguages,
  type ShikiHighlighterCore,
  type ShikiLanguageSource,
} from './core.js';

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
