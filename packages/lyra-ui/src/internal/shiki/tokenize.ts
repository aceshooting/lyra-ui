import { splitLines } from '../text-lines.js';
import {
  SHIKI_SOURCE_MAX_CODE_UNITS,
  SHIKI_THEMES,
  type ShikiHighlighter,
  type ShikiTransformer,
} from './core.js';

/** Milliseconds after which Shiki leaves the rest of a line plain. */
const LINE_LIMIT = 500;
/** Milliseconds after which the rest of the source stays plain, however many slow lines it has. */
const SOURCE_LIMIT = 1000;
/** A single step this long is a grammar rule being compiled, which happens once. */
const COMPILE_STEP = 100;
/**
 * The first use of a grammar compiles it, which can take longer than the limits and would leave that
 * code plain, so this much source runs without them.
 */
const UNLIMITED_CODE_UNITS = 500;
const preparedLanguages = new WeakMap<ShikiHighlighter, Set<string>>();

type LimitedHighlight = (tokenizeTimeLimit: unknown, withScopes: boolean) => string;

/** One run within both limits. `markup` is undefined when Shiki threw after a limit had passed. */
function limitedRun(highlight: LimitedHighlight, withScopes: boolean): { markup: string | undefined; compiled: boolean } {
  const start = Date.now();
  let last = start;
  let longestStep = 0;
  const limit = {
    // Shiki compares the limit with the time of the current line before every step.
    valueOf(): number {
      const now = Date.now();
      longestStep = Math.max(longestStep, now - last);
      last = now;
      return now - start < SOURCE_LIMIT ? LINE_LIMIT : -1;
    },
  };
  let markup: string | undefined;
  try {
    markup = highlight(limit, withScopes);
  } catch (error) {
    if (last - start <= LINE_LIMIT) throw error;
  }
  return { markup, compiled: last - start > LINE_LIMIT && longestStep >= COMPILE_STEP };
}

/**
 * Highlights within both limits. An embedded language first met here is still compiled and can use them
 * up; the code is then highlighted once more, with that work done. With scope names Shiki scans every
 * line twice and throws when a limit ends only the first scan early, so the last run goes without them.
 */
function highlightWithinLimits(highlight: LimitedHighlight, withScopes: boolean): string | undefined {
  let run = limitedRun(highlight, withScopes);
  if (run.compiled) run = limitedRun(highlight, withScopes);
  if (run.markup === undefined && withScopes) run = limitedRun(highlight, false);
  return run.markup;
}

/**
 * Highlights `code` as dual-theme markup, with every line break as `\n`: Shiki does not break a line at
 * a lone `\r`, and the plain views do. Returns `null` past {@link SHIKI_SOURCE_MAX_CODE_UNITS},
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
    const source = code.replace(/\r\n?/g, '\n');
    const highlight: LimitedHighlight = (tokenizeTimeLimit, withScopes) => highlighter.codeToHtml(source, {
      lang: language,
      themes: SHIKI_THEMES,
      tokenizeTimeLimit,
      ...(transformers && { transformers: [...transformers] }),
      ...(withScopes && options),
    });
    const short = code.length <= UNLIMITED_CODE_UNITS;
    let prepared = preparedLanguages.get(highlighter);
    if (!prepared) preparedLanguages.set(highlighter, prepared = new Set());
    if (!short && !prepared.has(language)) {
      highlighter.codeToHtml(source.slice(0, UNLIMITED_CODE_UNITS), { lang: language, themes: SHIKI_THEMES, tokenizeTimeLimit: 0 });
    }
    // Streamed code that grows past the limit has prepared its grammar already.
    if (code.length > UNLIMITED_CODE_UNITS / 2) prepared.add(language);
    const markup = short ? highlight(0, true) : highlightWithinLimits(highlight, options.includeExplanation !== undefined);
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
