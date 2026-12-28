import type { MarkdownFenceRenderers } from '../../../internal/markdown-render-types.js';

export const MARKDOWN_CODE_HEADER_MAX = 200;
export const MARKDOWN_FENCE_ATTRIBUTE = 'data-lr-fence';

export interface MarkdownCodeBlockRecord {
  language: string;
  source: string;
  ordinal: number;
  /** Reads the code as written, for a copy, where `source` still has its leading tabs expanded. */
  original?: () => string;
}

export function sanitizeCodeLanguageLabel(language: string): string {
  return Array.from(language.replace(/[\p{Cc}\p{Cf}]/gu, '')).slice(0, 32).join('');
}

/** The output standing in for the code block that holds `node`, if a renderer replaced it. */
export function markdownFenceOutputFor(node: Node | null): Element | null {
  const element = node?.nodeType === 1 ? (node as Element) : node?.parentElement;
  const output = element?.closest('pre[hidden]')?.nextElementSibling;
  return output?.hasAttribute('data-lr-fence-output') ? output : null;
}

/** The claimed languages; a change of this set needs a reparse, a change of renderer does not. */
export function markdownFenceLanguages(renderers: MarkdownFenceRenderers | undefined): string {
  if (!renderers || (typeof renderers !== 'object' && typeof renderers !== 'function')) return '';
  let keys: string[];
  try {
    keys = Object.keys(renderers);
  } catch {
    return '';
  }
  const claimed: string[] = [];
  for (const key of keys) {
    try {
      if (typeof renderers[key] === 'function') claimed.push(key);
    } catch {
      // Ignore hostile or throwing getters.
    }
  }
  return claimed.sort().join('\n');
}

export interface MarkdownFenceLine {
  readonly char: '`' | '~';
  readonly length: number;
  readonly indent: number;
  readonly info: string;
}

/** Classifies a complete source line. The caller supplies its indentation policy. */
export function matchMarkdownFenceLine(line: string): MarkdownFenceLine | null {
  const match = /^([\t ]*)(`{3,}|~{3,})([^\r\n]*)\r?$/.exec(line);
  if (!match) return null;
  const run = match[2]!;
  const info = match[3]!;
  if (run[0] === '`' && info.includes('`')) return null;
  return { char: run[0] as '`' | '~', length: run.length, indent: match[1]!.length, info };
}

export function isMarkdownFenceCloser(opening: MarkdownFenceLine, line: MarkdownFenceLine): boolean {
  return line.char === opening.char && line.length >= opening.length && !/[^ \t]/.test(line.info);
}

/** Whether a parser's fence token, already free of list and quote markers, ends in its closing fence. */
export function isMarkdownFenceClosed(raw: string): boolean {
  let end = raw.length;
  while (end > 0 && raw[end - 1] === '\n') end--;
  const lines = raw.slice(0, end).split('\n');
  const opening = matchMarkdownFenceLine(lines[0]!);
  const closing = lines.length > 1 ? matchMarkdownFenceLine(lines.at(-1)!) : null;
  return Boolean(opening && closing && closing.indent <= 3 && isMarkdownFenceCloser(opening, closing));
}

/** Reads a completed top-level opener from normalized streaming source. */
export function parseMarkdownFenceOpener(source: string): (MarkdownFenceLine & { end: number }) | null {
  if (!/^ {0,3}[`~]/.test(source)) return null;
  const newline = source.indexOf('\n');
  if (newline < 0) return null;
  const opening = matchMarkdownFenceLine(source.slice(0, newline));
  return opening && { ...opening, end: newline + 1 };
}

/** Searches complete lines for a top-level closing fence. */
export function markdownFenceClosePattern(opening: MarkdownFenceLine): RegExp {
  return new RegExp(`^ {0,3}${opening.char}{${opening.length},}[ \t]*\r?$`, 'm');
}
