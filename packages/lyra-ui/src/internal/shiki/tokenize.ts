import { splitLines } from '../text-lines.js';
import {
  SHIKI_SOURCE_MAX_CODE_UNITS,
  SHIKI_THEMES,
  type ShikiHighlighter,
  type ShikiTransformer,
} from './core.js';

/**
 * Shiki stops a line after 500 ms, which bounds hostile input. The first use of a grammar also compiles
 * it and can take longer, which would leave that code plain, so this much source runs without the limit.
 */
const UNLIMITED_CODE_UNITS = 500;
const preparedLanguages = new WeakMap<ShikiHighlighter, Set<string>>();

/**
 * Highlights `code` as dual-theme markup. Returns `null` past {@link SHIKI_SOURCE_MAX_CODE_UNITS},
 * for a non-string result, or when the grammar or highlighter throws, so callers fall back to
 * plain text instead of a blank surface.
 */
export function highlightToHtml(
  highlighter: ShikiHighlighter,
  code: string,
  language: string,
  transformers?: readonly ShikiTransformer[],
  options: { readonly includeExplanation?: 'scopeName' } = {},
): string | null {
  if (code.length > SHIKI_SOURCE_MAX_CODE_UNITS) return null;
  try {
    const base = { lang: language, themes: SHIKI_THEMES };
    const unlimited = { ...base, tokenizeTimeLimit: 0 };
    const short = code.length <= UNLIMITED_CODE_UNITS;
    let prepared = preparedLanguages.get(highlighter);
    if (!prepared) preparedLanguages.set(highlighter, prepared = new Set());
    if (!short && !prepared.has(language)) {
      highlighter.codeToHtml(code.slice(0, UNLIMITED_CODE_UNITS), unlimited);
    }
    // Streamed code that grows past the limit has prepared its grammar already.
    if (code.length > UNLIMITED_CODE_UNITS / 2) prepared.add(language);
    const markup = highlighter.codeToHtml(code, {
      ...(short ? unlimited : base),
      ...(transformers && { transformers: [...transformers] }),
      ...options,
    });
    return typeof markup === 'string' ? markup : null;
  } catch {
    return null;
  }
}

const LINE_CLASS = '<span class="line"';
const LINE = /^(?:\s[^>]*)?>([\s\S]*)<\/span>$/;

// Token text is escaped and never holds a line break, so the classic structure's newline
// separators split it into exactly the rendered lines without a second HTML parse.
function markupLines(markup: string): string[] | null {
  const code = markup.indexOf('<code');
  const open = code < 0 ? -1 : markup.indexOf('>', code);
  const close = markup.lastIndexOf('</code>');
  if (open < 0 || close < open) return null;
  const body = markup.slice(open + 1, close);
  if (body === '') return [];
  const lines: string[] = [];
  for (const segment of body.split('\n')) {
    const line = segment.startsWith(LINE_CLASS) && LINE.exec(segment.slice(LINE_CLASS.length));
    if (!line) return null;
    lines.push(line[1]!);
  }
  return lines;
}

/**
 * Tokenizes `text` as one document (so multi-line tokens survive) and returns each source line's
 * inner markup, normalized to exactly `splitLines(text).length` entries. Returns `null` whenever
 * {@link highlightToHtml} does. An owner document preserves browser parsing for custom highlighters;
 * without one, only classic Shiki line markup is supported.
 */
export function tokenizeToLines(
  highlighter: ShikiHighlighter,
  text: string,
  language: string,
  ownerDocument?: Document,
): string[] | null {
  const markup = highlightToHtml(highlighter, text, language);
  if (markup === null) return null;
  let lines: string[] | null;
  if (ownerDocument) {
    const Parser = ownerDocument.defaultView?.DOMParser;
    if (!Parser) return null;
    try {
      const parsed = new Parser().parseFromString(markup, 'text/html');
      lines = Array.from(parsed.querySelectorAll('code > .line'), (line) => line.innerHTML);
    } catch {
      return null;
    }
  } else {
    lines = markupLines(markup);
  }
  if (!lines) return null;
  const expected = splitLines(text).length;
  if (lines.length > expected) lines.length = expected;
  while (lines.length < expected) lines.push('');
  return lines;
}
