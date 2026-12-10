import {
  normalizeShikiLanguage,
  type ShikiHighlighter,
  type ShikiLanguageInput,
  type ShikiLanguageLoader,
} from '../../../internal/shiki/core.js';
import { combineShikiLanguageSources } from '../../../internal/shiki-language-sources.js';
import { loadShikiHighlighter, loadShikiLanguage } from '../../../internal/shiki/full.js';
import { acquireMappedShikiHighlighter } from '../../../internal/shiki/mapped-language.js';
import { tokenizeToLines } from '../../../internal/shiki/tokenize.js';

export { resolveIsDarkTheme } from '../../../internal/shiki/dark-theme.js';
export { ThemeWatcher } from '../../../internal/theme-watcher.js';

/** A highlighter ready for one language, under the id that highlighter knows it by. */
export interface CodeEditorHighlighter {
  readonly highlighter: ShikiHighlighter;
  readonly language: string;
}

/**
 * Resolves a highlighter for `language`. A `languages` grammar or `languageLoaders` entry takes
 * the fine-grained path, which never reaches the optional peer's full language table; any other
 * id goes through the shared full-peer loader and its bundled grammars. Resolves `undefined` when
 * superseded and `null` when highlighting is unavailable, so the editor stays plain text.
 */
export async function acquireCodeEditorHighlighter(
  languages: Readonly<Record<string, ShikiLanguageInput>> | undefined,
  languageLoaders: Readonly<Record<string, ShikiLanguageLoader>> | undefined,
  language: string,
  isCurrent: () => boolean,
): Promise<CodeEditorHighlighter | null | undefined> {
  const sources = combineShikiLanguageSources(languages, languageLoaders);
  const normalized = normalizeShikiLanguage(language);
  if (!normalized) return null;
  for (const key of [normalized, language]) {
    if (!sources || !key || !Object.hasOwn(sources, key)) continue;
    const source = sources[key];
    if (source === undefined) continue;
    const highlighter = await acquireMappedShikiHighlighter(sources, key, source, isCurrent);
    return highlighter ? { highlighter, language: key } : highlighter;
  }
  const highlighter = await loadShikiHighlighter();
  if (!isCurrent()) return undefined;
  if (!highlighter) return null;
  const loaded = await loadShikiLanguage(highlighter, normalized);
  if (!isCurrent()) return undefined;
  return loaded ? { highlighter, language: normalized } : null;
}

/** Highlighted markup for the whole source, one source line per `\n`-joined entry, or `null`
 *  when tokenization is unavailable or over the shared synchronous ceiling. */
export function highlightCodeEditorSource(
  resolved: CodeEditorHighlighter,
  source: string,
  ownerDocument: Document,
): string | null {
  return tokenizeToLines(resolved.highlighter, source, resolved.language, ownerDocument)?.join('\n') ?? null;
}
