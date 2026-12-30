import { countLines, splitLines } from '../../../internal/text-lines.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { RecordCopyFeedback, type CopyOutcome } from '../../../internal/record-copy-feedback.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { highlightToHtml, highlightToTokens, type HighlightedCodeTokens } from '../../../internal/shiki/tokenize.js';
/**
 * Everything `<lr-code-block>` and `<lr-code-block-core>` render and compute identically:
 * localized label helpers, line addressing (`highlight-lines`/`highlights` parsing,
 * `line-range` anchor scrolling), the gutter's roving-tabindex keyboard contract, selection
 * anchoring, the shiki transformer plus the `codeToHtml()` call around it, and
 * the header/body templates themselves.
 *
 * The two components differ in exactly one axis -- *which* shiki loader they reach for (the full
 * ~200-language dynamic-import table vs. `shiki/core` seeded from a pre-supplied `languages` map),
 * which is why `connectedCallback()` and `syncHighlight()` stay on each class.
 *
 * Nothing here may `import` a *value* from `code-loader.js`'s full-table half
 * (`loadShikiHighlighter`/`loadShikiLanguage`): `<lr-code-block-core>`'s build-leanness claim rests
 * on its own module graph never reaching that call, and this module is in that graph.
 */

import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { captureFocusContinuity, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { checkIcon, chevronIcon, copyIcon, errorCircleIcon } from '../../../internal/icons.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { styleMap } from '../../../internal/style-map.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { observeTextSelection } from '../../../internal/text-selection-observer.js';
import { ref } from 'lit/directives/ref.js';
import {
  normalizeShikiLanguage,
  supportsDirectShikiTokens,
  type ShikiGrammarToken,
  type ShikiHighlighterCore,
  type ShikiThemedToken,
  type ShikiTransformer,
} from '../../../internal/shiki/core.js';
import type {
  LyraAnchor,
  LyraHighlight,
  TextSelectRect,
} from '../../../internal/document-anchors.js';
import { resolveIsDarkTheme } from '../../../internal/shiki/dark-theme.js';

const INVALID_HIGHLIGHT_LINES_WARNING_KEY = 'lyra-code-block-invalid-highlight-lines';
const INVALID_HIGHLIGHT_LINES_WARNING =
  '<lr-code-block> and <lr-code-block-core>: invalid highlight-lines entries are ignored; use one-based line numbers or ranges such as `3-5,7`.';

/** Matches `LyraElement.localize()`'s signature so either component's bound
 *  method can be passed straight through. */
type LyraLocalizeFn = (
  key: string,
  fallback?: string,
  values?: Record<string, string | number>
) => string;

/** The copy-to-clipboard header button's `aria-label`. */
function codeBlockCopyLabel(
  localize: LyraLocalizeFn,
  justCopied: boolean,
  copyFailed: boolean
): string {
  if (copyFailed) return localize('copyFailed');
  return justCopied ? localize('copiedToClipboard') : localize('copyCode');
}

/** The icon-appearance copy glyph for the current outcome, each wrapped in its own part. */
function codeBlockCopyGlyph(justCopied: boolean, copyFailed: boolean): TemplateResult {
  if (copyFailed) return html`<span part="copy-button__error-icon" class="copy-glyph" aria-hidden="true">${errorCircleIcon()}</span>`;
  if (justCopied) return html`<span part="copy-button__success-icon" class="copy-glyph" aria-hidden="true">${checkIcon()}</span>`;
  return html`<span part="copy-button__copy-icon" class="copy-glyph" aria-hidden="true">${copyIcon()}</span>`;
}

/** The `[part="body"]` region's `aria-label`: the filename when set, else a
 *  language-aware "Code" region label. */
function codeBlockBodyLabel(
  localize: LyraLocalizeFn,
  filename: string,
  language: string
): string {
  return (
    normalizeLabel(filename) ??
    (language
      ? localize('codeRegionWithLanguage', undefined, { language })
      : localize('codeRegion'))
  );
}

function addBoundedLineRange(
  lines: Set<number>,
  start: number,
  end: number,
  maxLine: number
): void {
  if (!Number.isFinite(start) || !Number.isFinite(end) || maxLine < 1) return;
  const low = Math.max(1, Math.min(Math.trunc(start), Math.trunc(end)));
  const high = Math.min(
    Math.trunc(maxLine),
    Math.max(Math.trunc(start), Math.trunc(end))
  );
  for (let line = low; line <= high; line++) lines.add(line);
}

/** Keeps the roving-tabindex gutter's focused line inside `[1, lineCount]` after a `code` change
 *  shrinks the document out from under it. */
export function clampCodeBlockFocusedLine(
  focusedLine: number,
  lineCount: number
): number {
  return Math.min(Math.max(1, focusedLine), lineCount);
}

interface CodeBlockLineFocusHost extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
}

/** Whether real focus currently sits on one of the rendered roving line controls. */
export function codeBlockLineHasFocus(host: CodeBlockLineFocusHost): boolean {
  return (
    shadowFocusTarget(host)?.matches(
      '[data-line][part~="line-button"]'
    ) ?? false
  );
}

/** Restores focus after Lit replaces a focused line node, but never overrides focus that moved
 *  to another internal or external control while the update was pending. */
export function restoreCodeBlockLineFocus(
  host: CodeBlockLineFocusHost,
  line: number
): boolean {
  const shadowActive = shadowFocusTarget(host);
  if (shadowActive)
    return shadowActive.matches('[data-line][part~="line-button"]');

  if (!mayRestoreHostFocus(host)) return false;

  const target = host.renderRoot.querySelector<HTMLElement>(
    `[data-line="${line}"][part~="line-button"]`
  );
  target?.focus();
  return shadowFocusTarget(host) === target;
}

/** The merged set of one-based line numbers to emphasize: the `highlight-lines` spec plus the
 *  `line-range` slice of `highlights`. Shared by both the shiki transformer options and the
 *  plain-text fallback path so their emphasis is always identical. */
export function codeBlockLineHighlightSet(
  highlightLines: string,
  highlights: readonly LyraHighlight[],
  maxLine: number
): Set<number> {
  const merged = parseHighlightLines(highlightLines, maxLine);
  if (!Array.isArray(highlights)) return merged;
  for (const highlight of highlights) {
    const anchor = lineRangeAnchor(highlight);
    if (!anchor) continue;
    const end = anchor.end ?? anchor.start;
    addBoundedLineRange(merged, anchor.start, end, maxLine);
  }
  return merged;
}

type LineRangeAnchor = Extract<LyraAnchor, { kind: 'line-range' }>;

function lineRangeAnchor(value: unknown): LineRangeAnchor | undefined {
  try {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const anchor = (value as Record<string, unknown>)['anchor'];
    if (anchor === null || typeof anchor !== 'object' || Array.isArray(anchor)) return undefined;
    return (anchor as Record<string, unknown>)['kind'] === 'line-range'
      ? anchor as LineRangeAnchor
      : undefined;
  } catch {
    return undefined;
  }
}

function lineRangeAnchorById(
  highlights: unknown,
  id: string | null,
): LineRangeAnchor | undefined {
  if (!Array.isArray(highlights)) return undefined;
  for (const highlight of highlights) {
    try {
      if (
        highlight !== null &&
        typeof highlight === 'object' &&
        (highlight as { id?: unknown }).id === id
      ) {
        const anchor = lineRangeAnchor(highlight);
        if (anchor) return anchor;
      }
    } catch {
      // Keep looking when one malformed record exposes a hostile identity getter.
    }
  }
  return undefined;
}

/** The line numbers covered by the `highlights` entry matching `activeHighlightId`, if any. */
export function codeBlockActiveHighlightLineSet(
  highlights: readonly LyraHighlight[],
  activeHighlightId: string | null,
  maxLine: number
): Set<number> {
  const result = new Set<number>();
  const anchor = lineRangeAnchorById(highlights, activeHighlightId);
  if (!anchor) return result;
  const end = anchor.end ?? anchor.start;
  addBoundedLineRange(result, anchor.start, end, maxLine);
  return result;
}

/** A pre-supplied grammar match together with the map key it was resolved under (needed when a
 *  concrete grammar map uses a non-normalized author key registered in Shiki's `langAlias`). */
export interface ResolvedCodeBlockGrammar<T> {
  readonly key: string;
  readonly source: T;
}

/** Resolves the own `languages` entry for `language` (checking the normalized id first, then the
 *  raw value). Using `Object.hasOwn` prevents `Object.prototype` properties such as `constructor`
 *  or `toString` from matching as grammar loaders. */
export function resolveCodeBlockPreSuppliedGrammar<T>(
  languages: Readonly<Record<string, T>> | undefined,
  language: string
): ResolvedCodeBlockGrammar<T> | undefined {
  if (!languages) return undefined;
  const normalized = normalizeShikiLanguage(language);
  if (normalized && Object.hasOwn(languages, normalized)) {
    const source = languages[normalized];
    if (source !== undefined) return { key: normalized, source };
  }
  if (language && Object.hasOwn(languages, language)) {
    const source = languages[language];
    if (source !== undefined) return { key: language, source };
  }
  return undefined;
}

/** The `languages` entry for the *current* `language`, if any -- looked up under both the
 *  shiki-normalized id and the raw property value, so `willUpdate()`/`updated()`/`render()`/
 *  `syncHighlight()` on either component all agree on whether the fine-grained path applies.
 *  Generic over the entry type so `<lr-code-block-core>` can look up a
 *  `ShikiLanguageInput | ShikiLanguageLoader` map through the same function `<lr-code-block>`
 *  uses for its plain-grammar-only one, without widening the latter's inferred return type. */
export function codeBlockPreSuppliedGrammar<T>(
  languages: Readonly<Record<string, T>> | undefined,
  language: string
): T | undefined {
  return resolveCodeBlockPreSuppliedGrammar(languages, language)?.source;
}

/** The LitElement surface `scrollCodeBlockToAnchor()` reads -- everything it touches is public on
 *  both components, so neither needs to widen a private field to route through this. */
interface CodeBlockAnchorHost {
  readonly sourceCode: string;
  readonly highlights: readonly LyraHighlight[];
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly updateComplete: Promise<boolean>;
}

/** Resolves a `line-range` anchor (or a `highlights` id string resolving to one) by scrolling its
 *  start line into view within `[part="body"]`. Resolves `false` when the anchor isn't a
 *  `line-range`, the id isn't found, or the start line is out of bounds. */
export async function scrollCodeBlockToAnchor(
  host: CodeBlockAnchorHost,
  target: LyraAnchor | string
): Promise<boolean> {
  const anchor =
    typeof target === 'string'
      ? lineRangeAnchorById(host.highlights, target)
      : target;
  if (!anchor || anchor.kind !== 'line-range') return false;
  const { start } = anchor;
  if (!Number.isInteger(start) || start < 1) return false;
  // Before first connection an impossible target must not wait for a render that may never run.
  if (!host.renderRoot && start > countLines(host.sourceCode ?? '')) return false;
  // Every displayed source line has a data-line, even with the gutter off. The rendered
  // rows decide the upper bound after a pending source change, including slotted text.
  await host.updateComplete;
  const body = host.renderRoot.querySelector<HTMLElement>('[part="body"]');
  const lineEl = body?.querySelector<HTMLElement>(`[data-line="${start}"]`);
  if (!body || !lineEl) return false;
  const offset =
    body.scrollTop +
    (lineEl.getBoundingClientRect().top - body.getBoundingClientRect().top) -
    body.clientHeight / 2;
  const ownerWindow = body.ownerDocument.defaultView;
  const behavior = ownerWindow ? motionScrollBehavior(body) : 'instant';
  body.scrollTo({
    top: Math.max(0, offset),
    behavior,
  });
  return true;
}

/** The one-based gutter line an event originated in, or `null` when it didn't come from a line
 *  button at all.
 * @internal
 */
export function codeBlockEventLine(e: Event): number | null {
  const target = e.composedPath()[0];
  if (
    typeof target !== 'object' ||
    target === null ||
    (target as Node).nodeType !== 1 ||
    typeof (target as Element).localName !== 'string' ||
    typeof (target as Element).closest !== 'function'
  ) {
    return null;
  }
  const lineElement = (target as Element).closest<HTMLElement>(
    '[data-line][part~="line-button"]'
  );
  const line = Number(lineElement?.dataset['line']);
  return Number.isInteger(line) && line >= 1 ? line : null;
}

/** What a keystroke on a gutter line button means. `null` covers both an unhandled key and a
 *  movement key that would land on the line already focused -- neither of which may
 *  `preventDefault()`, so the caller must not treat them differently. */
type CodeBlockLineKeyAction =
  | { kind: 'activate' }
  | { kind: 'move'; line: number }
  | null;

/** The roving-tabindex keyboard contract for the (`line-numbers`-gated) gutter. */
function codeBlockLineKeyAction(
  key: string,
  line: number,
  total: number
): CodeBlockLineKeyAction {
  if (key === 'Enter' || key === ' ') return { kind: 'activate' };
  let next: number | null = null;
  if (key === 'ArrowDown') next = Math.min(total, line + 1);
  else if (key === 'ArrowUp') next = Math.max(1, line - 1);
  else if (key === 'Home') next = 1;
  else if (key === 'End') next = total;
  if (next === null || next === line) return null;
  return { kind: 'move', line: next };
}

/** An `lr-text-select` payload for a selection ending inside `[part="body"]`. */
interface CodeBlockSelection {
  readonly text: string;
  readonly anchor: LyraAnchor;
  readonly rects: readonly TextSelectRect[];
}

function lineElementOf(node: Node): Element | null {
  const el =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node.parentElement;
  return el?.closest('.line[data-line]') ?? el?.closest('[data-line]') ?? null;
}

function lineNumberOf(el: Element | null): number | null {
  const attr = el?.getAttribute('data-line');
  if (attr === null || attr === undefined || attr === '') return null;
  const line = Number(attr);
  return Number.isInteger(line) && line >= 1 ? line : null;
}

function endsBeforeLineContent(lineEl: Element, container: Node, offset: number): boolean {
  const source = lineEl.querySelector('.line-source') ?? lineEl;
  const probe = lineEl.ownerDocument.createRange();
  probe.setStart(source, 0);
  if (probe.comparePoint(container, offset) <= 0) return true;
  if (offset !== 0) return false;
  probe.setEnd(container, offset);
  return probe.toString().length === 0;
}

/** @internal Resolves a non-collapsed DOM `Range` inside a code block to its 1-based `line-range` anchor. */
export function codeBlockLineAnchor(range: Range): LyraAnchor | null {
  if (range.collapsed) return null;
  const startLineEl = lineElementOf(range.startContainer);
  const endLineEl = lineElementOf(range.endContainer);

  let start: number | null;
  let end: number | null;
  let resolvedEndEl: Element | null = endLineEl;

  if (startLineEl && endLineEl) {
    start = lineNumberOf(startLineEl);
    end = lineNumberOf(endLineEl);
  } else {
    const ancestor = range.commonAncestorContainer;
    const root =
      ancestor.nodeType === Node.ELEMENT_NODE
        ? (ancestor as Element)
        : ancestor.parentElement;
    if (!root) return null;
    const lineWrappers = root.querySelectorAll('.line[data-line]');
    const candidates = lineWrappers.length > 0 ? lineWrappers : root.querySelectorAll('[data-line]');
    start = lineNumberOf(startLineEl);
    end = lineNumberOf(endLineEl);
    for (const candidate of candidates) {
      if (!range.intersectsNode(candidate)) continue;
      const line = lineNumberOf(candidate);
      if (line === null) continue;
      if (start === null || line < start) start = line;
      if (end === null || line > end) {
        end = line;
        resolvedEndEl = candidate;
      }
    }
  }

  if (start === null || end === null) return null;
  if (end < start) [start, end] = [end, start];
  if (
    end > start &&
    endLineEl !== null &&
    resolvedEndEl === endLineEl &&
    endsBeforeLineContent(endLineEl, range.endContainer, range.endOffset)
  ) {
    end = Math.max(start, end - 1);
  }
  return { kind: 'line-range', start, end };
}

/** Every property whose change invalidates the cached `highlightedHtml`. */
function codeBlockNeedsHighlightResync(
  changed: PropertyValues,
  usesSlottedCode: boolean
): boolean {
  return (
    changed.has('code') ||
    (usesSlottedCode && changed.has('slottedCode')) ||
    changed.has('language') ||
    changed.has('languages') ||
    changed.has('languageLoaders') ||
    changed.has('lineNumbers') ||
    changed.has('activatableLines')
  );
}

/**
 * Whether the `<lr-skeleton>` placeholder stands in for the code this render. Both components gate
 * it on "a highlighter this instance is actually waiting for hasn't settled yet, and there's a
 * `language` worth highlighting" -- they differ only in *which* loader that is, which is what
 * `loaderPending` carries: `<lr-code-block>` passes `!preSuppliedGrammar` (it is
 * waiting on the shared full-table singleton), `<lr-code-block-core>` passes `!!preSuppliedGrammar`
 * (it is waiting on the fine-grained `languages` highlighter, its only one). Called from both
 * `updated()` and `render()` on each class so the `aria-busy` host attribute can never disagree
 * with what is actually on screen.
 */
export function codeBlockShowsSkeleton(
  shikiReady: boolean,
  language: string,
  loaderPending: boolean
): boolean {
  return !shikiReady && !!language && loaderPending;
}

/** Mirrors the skeleton state onto the host as `aria-busy`, so assistive tech knows the code
 *  region is still resolving. */
export function applyCodeBlockAriaBusy(
  host: Element,
  showingSkeleton: boolean
): void {
  if (showingSkeleton) host.setAttribute('aria-busy', 'true');
  else host.removeAttribute('aria-busy');
}

interface CodeBlockTokenizeOptions
  extends CodeBlockLineTransformerOptions {
  code: string;
  lang: string;
}

/** Whether brackets, also those in strings and comments, nest deeper than in any real code. The scopes of every token list all levels around it,
 *  so such a source could block the page for seconds; it keeps its colours but gets no scopes. */
function nestsTooDeeply(code: string): boolean {
  let depth = 0;
  for (const [bracket] of code.matchAll(/[()[\]{}]/g)) {
    if (!'([{'.includes(bracket)) depth = Math.max(0, depth - 1);
    else if (++depth > 200) return true;
  }
  return false;
}

const HTML_TEXT_ESCAPE = /[&<]/g;
const HTML_ATTR_ESCAPE = /[\u0000"&'`]/g;
const HTML_ENTITIES: Record<string, string> = {
  '\u0000': '&#x0;',
  '"': '&#x22;',
  '&': '&#x26;',
  "'": '&#x27;',
  '<': '&#x3C;',
  '`': '&#x60;',
};
const escapeEntity = (ch: string): string => HTML_ENTITIES[ch]!;
const escapeShikiText = (value: string): string => value.replace(HTML_TEXT_ESCAPE, escapeEntity);
const escapeShikiAttr = (value: string): string => value.replace(HTML_ATTR_ESCAPE, escapeEntity);

function formatStyleAttribute(declarations: string): string {
  // policy-allow(inline-style): mirrors Shiki's dual-theme per-token inline style serialization (the deliberate theme-data exception documented on tokenizeCodeBlock).
  return `style="${escapeShikiAttr(declarations)}"`;
}

function isWhitespaceCode(code: number): boolean {
  if (code === 32 || (code >= 9 && code <= 13)) return true;
  return code >= 128 && /\s/u.test(String.fromCharCode(code));
}

function isWhitespaceOnly(text: string): boolean {
  const len = text.length;
  for (let i = 0; i < len; i += 1) {
    if (!isWhitespaceCode(text.charCodeAt(i))) return false;
  }
  return len > 0;
}

function nonWhitespaceCount(line: string, start: number, end: number): number {
  let count = 0;
  for (let i = start; i < end; i += 1) {
    if (!isWhitespaceCode(line.charCodeAt(i))) count += 1;
  }
  return count;
}

type CodeBlockTokenVisitor = (
  content: string,
  htmlStyle: Readonly<Record<string, string>> | undefined,
  category: LyraCodeTokenCategory | undefined,
  lightColor: string | undefined,
) => void;

/** Mirrors Shiki's default whitespace-token merging and classifies each emitted token from the
 *  aligned `grammar.tokenizeLine()` scopes by largest non-whitespace piece weight. */
function visitMergedLineTokens(
  lineText: string,
  lineTokens: readonly ShikiThemedToken[],
  lineOffset: number,
  scopeTokens: readonly ShikiGrammarToken[] | undefined,
  scopeCache: Map<string, LyraCodeTokenCategory | null>,
  visit: CodeBlockTokenVisitor,
): void {
  const len = lineTokens.length;
  let carry = '';
  let scopeIndex = 0;
  for (let ti = 0; ti < len; ti += 1) {
    const token = lineTokens[ti]!;
    if (ti + 1 < len && isWhitespaceOnly(token.content)) {
      carry += token.content;
      continue;
    }
    const content = carry ? carry + token.content : token.content;
    carry = '';
    let category: LyraCodeTokenCategory | undefined;
    if (scopeTokens) {
      const tokStart = token.offset - lineOffset;
      const tokEnd = tokStart + token.content.length;
      while (scopeIndex < scopeTokens.length && scopeTokens[scopeIndex]!.endIndex <= tokStart) {
        scopeIndex += 1;
      }
      let weight = 0;
      for (let si = scopeIndex; si < scopeTokens.length; si += 1) {
        const piece = scopeTokens[si]!;
        if (piece.startIndex >= tokEnd) break;
        const ovStart = piece.startIndex > tokStart ? piece.startIndex : tokStart;
        const ovEnd = piece.endIndex < tokEnd ? piece.endIndex : tokEnd;
        const size = nonWhitespaceCount(lineText, ovStart, ovEnd);
        if (size > weight) {
          const matched = codeTokenCategory(piece.scopes, scopeCache);
          if (matched) {
            category = matched;
            weight = size;
          }
        }
        if (piece.endIndex <= tokEnd) scopeIndex = si + 1;
      }
    }
    const htmlStyle = token.htmlStyle;
    const lightColor = htmlStyle?.['color']?.trim();
    visit(content, htmlStyle, category, lightColor);
  }
}

/** Serializes structured tokens directly to Shiki-compatible HTML without building a HAST tree. */
function serializeHighlightedCodeHtml(
  data: HighlightedCodeTokens,
  options: CodeBlockTokenizeOptions,
): string {
  const preClass = options.lineNumbers ? `shiki ${data.themeName} line-numbers` : `shiki ${data.themeName}`;
  const preStyle = data.rootStyle ?? `background-color:${data.bg};color:${data.fg}`;
  const interactive = options.activatableLines && options.lineNumbers;
  const scopeCache = new Map<string, LyraCodeTokenCategory | null>();
  let out = `<pre class="${escapeShikiAttr(preClass)}" ${formatStyleAttribute(preStyle)} part="pre"><code part="code">`;
  let lineOffset = 0;

  for (let li = 0; li < data.tokens.length; li += 1) {
    if (li > 0) out += '\n';
    const lineNumber = li + 1;
    const lineNumberStr = String(lineNumber);
    out += `<span class="line" data-line="${lineNumberStr}"`;
    if (options.highlightedLines.has(lineNumber)) out += ' part="line-highlight" data-highlighted=""';
    if (options.activeLines.has(lineNumber)) out += ' data-active=""';
    out += '>';

    if (interactive) {
      // hit-area-exempt: the same line buttons as in the templates below, held to the code line's height.
      out += `<button type="button" class="line-gutter" part="line-button" data-line="${lineNumberStr}" tabindex="${options.focusedLine === lineNumber ? '0' : '-1'}" aria-label="${escapeShikiAttr(options.lineLabel(lineNumber))}">${escapeShikiText(options.lineNumberText(lineNumber))}</button>`;
    } else if (options.lineNumbers) {
      out += `<span class="line-number" aria-hidden="true">${escapeShikiText(options.lineNumberText(lineNumber))}</span>`;
    }

    out += '<span class="line-source">';
    const lineText = data.lines[li] ?? '';
    visitMergedLineTokens(
      lineText,
      data.tokens[li]!,
      lineOffset,
      data.scopes?.[li],
      scopeCache,
      (content, htmlStyle, category, lightColor) => {
        let styleText = '';
        if (htmlStyle) {
          for (const key in htmlStyle) {
            const value = htmlStyle[key];
            if (value) styleText = styleText ? `${styleText};${key}:${value}` : `${key}:${value}`;
          }
        }
        if (category && styleText && lightColor) styleText = `${styleText};--_lr-token-color:${lightColor}`;
        out += '<span';
        if (styleText) out += ` ${formatStyleAttribute(styleText)}`;
        if (category) out += ` data-token="${category}"`;
        out += `>${escapeShikiText(content)}</span>`;
      },
    );
    out += '</span></span>';
    lineOffset += lineText.length + 1;
  }

  return `${out}</code></pre>`;
}

/**
 * The highlighting call both components make once their own loader has produced a highlighter.
 * `hl` is deliberately typed as the fine-grained `ShikiHighlighterCore` -- it and
 * `ShikiHighlighter` are the same structural type (see `code-loader.ts`), and naming the
 * fine-grained one keeps this module free of any reference to the full-table half.
 *
 * shiki's generated per-token colors are theme-specific inline styles/CSS variables (from
 * `SHIKI_THEMES`'s github-light/github-dark theme data), not this library's `--lr-*` design tokens
 * -- the one deliberate exception to every other color in these components being a `--lr-*` token.
 * See the dark-mode override in `code-block.styles.ts` for how the dark half of this activates.
 *
 * Uses Shiki's merged single-scan `codeToTokens()` plus at most one `grammar.tokenizeLine()` scope
 * scan when `hl` exposes those public APIs (2 scans instead of 4), falling back to `codeToHtml()`
 * for custom or wrapped highlighters. Returns `null` on malformed input for the grammar or any
 * other shiki-internal failure, so the caller falls back to plain text rather than a blank block.
 */
export function tokenizeCodeBlock(
  hl: ShikiHighlighterCore,
  options: CodeBlockTokenizeOptions
): string | null {
  const withScopes = !nestsTooDeeply(options.code);
  if (supportsDirectShikiTokens(hl)) {
    const data = highlightToTokens(hl, options.code, options.lang, withScopes);
    return data ? serializeHighlightedCodeHtml(data, options) : null;
  }
  return highlightToHtml(
    hl,
    options.code,
    options.lang,
    [codeBlockLineTransformer(options), codeBlockTokenTransformer()],
    withScopes ? { includeExplanation: 'scopeName' } : {},
  );
}

/** The syntax categories a highlighted token can carry as `data-token`, each recolored by the
 *  same-named `--<category>-color` custom property. */
type LyraCodeTokenCategory =
  | 'comment'
  | 'keyword'
  | 'operator'
  | 'string'
  | 'constant'
  | 'function'
  | 'type'
  | 'variable'
  | 'property'
  | 'tag'
  | 'selector'
  | 'inserted'
  | 'deleted';

// TextMate scope prefixes, most specific first. A scope matches a prefix when it equals it or
// continues it with a dot, so `string` matches `string.quoted.double.json` but not `stringify`.
const CODE_TOKEN_SCOPES: readonly (readonly [string, LyraCodeTokenCategory])[] = [
  ['markup.inserted', 'inserted'],
  ['markup.deleted', 'deleted'],
  ['comment', 'comment'],
  ['punctuation.definition.comment', 'comment'],
  ['markup.quote', 'comment'],
  ['entity.other.attribute-name.class', 'selector'],
  ['entity.other.attribute-name.id', 'selector'],
  ['entity.other.attribute-name.pseudo-class', 'selector'],
  ['entity.other.attribute-name.pseudo-element', 'selector'],
  ['meta.selector', 'selector'],
  ['entity.other.attribute-name', 'property'],
  ['entity.name.tag', 'tag'],
  ['support.type.property-name', 'property'],
  ['meta.object-literal.key', 'property'],
  ['variable.other.property', 'property'],
  ['variable.other.object.property', 'property'],
  ['entity.name.function', 'function'],
  ['support.function', 'function'],
  ['meta.decorator', 'function'],
  ['variable.parameter.keyframe-list', 'function'],
  ['entity.name.type', 'type'],
  ['entity.name.class', 'type'],
  ['entity.name.namespace', 'type'],
  ['entity.other.inherited-class', 'type'],
  ['support.type', 'type'],
  ['support.class', 'type'],
  ['string.regexp', 'string'],
  ['string', 'string'],
  ['markup.underline.link', 'string'],
  ['markup.inline.raw', 'string'],
  ['markup.raw', 'string'],
  ['constant', 'constant'],
  ['support.constant', 'constant'],
  ['keyword.other.unit', 'constant'],
  ['punctuation.definition.template-expression', 'variable'],
  ['punctuation.section.embedded', 'variable'],
  ['variable', 'variable'],
  ['keyword.operator', 'operator'],
  ['punctuation', 'operator'],
  ['keyword', 'keyword'],
  ['storage', 'keyword'],
  ['meta.tag.sgml.doctype', 'keyword'],
  ['markup.heading', 'keyword'],
  ['entity.name.section', 'keyword'],
];

function scopeCategory(
  scope: string,
  cache?: Map<string, LyraCodeTokenCategory | null>,
): LyraCodeTokenCategory | undefined {
  if (cache) {
    const cached = cache.get(scope);
    if (cached !== undefined) return cached ?? undefined;
  }
  let matched: LyraCodeTokenCategory | null = null;
  for (const [prefix, category] of CODE_TOKEN_SCOPES) {
    if (scope === prefix || (scope.startsWith(prefix) && scope.charAt(prefix.length) === '.')) {
      matched = category;
      break;
    }
  }
  cache?.set(scope, matched);
  return matched ?? undefined;
}

/** Classifies one token from its scope stack (outermost first). The innermost scope that maps to a
 *  category decides, so a string's quotes and its text can disagree; the caller weighs pieces. */
function codeTokenCategory(
  scopes: readonly string[],
  cache?: Map<string, LyraCodeTokenCategory | null>,
): LyraCodeTokenCategory | undefined {
  for (let index = scopes.length - 1; index >= 0; index -= 1) {
    const category = scopeCategory(scopes[index]!, cache);
    if (category) return category;
  }
  return undefined;
}

const LIGHT_COLOR = /(?:^|;)\s*color\s*:\s*([^;]+)/u;

/**
 * Tags each highlighted token with its syntax category (`data-token`) and copies the light theme's
 * color into `--_lr-token-color`, so `code-block.styles.ts` can let a `--<category>-color`
 * override win in either theme while an unset property keeps the theme's own color. A merged
 * token can span several scoped pieces (a string's quotes and its text); the piece with the most
 * non-whitespace characters decides.
 */
function codeBlockTokenTransformer(): ShikiTransformer {
  return {
    name: 'lr-code-block-tokens',
    span(node, _line, _col, _lineElement, token) {
      let best: LyraCodeTokenCategory | undefined;
      let weight = 0;
      for (const piece of token.explanation ?? []) {
        const size = piece.content.replace(/\s+/gu, '').length;
        if (size <= weight) continue;
        const category = codeTokenCategory(piece.scopes.map((scope) => scope.scopeName));
        if (!category) continue;
        best = category;
        weight = size;
      }
      if (!best) return;
      node.properties['data-token'] = best;
      const style = node.properties['style'];
      if (typeof style !== 'string') return;
      const light = LIGHT_COLOR.exec(style)?.[1]?.trim();
      if (light) node.properties['style'] = `${style};--_lr-token-color:${light}`;
    },
  };
}

/**
 * Parses a `highlight-lines` attribute value (e.g. `"3-5,7"`) into the set of one-based line
 * numbers it addresses: comma-separated segments, each either a single line number or an
 * inclusive range, whitespace around commas/dashes tolerated, a reversed range (`"5-3"`)
 * normalized to ascending order. An invalid segment is skipped rather than throwing or discarding
 * the otherwise-valid segments around it.
 * @internal
 */
export function parseHighlightLines(
  spec: string,
  maxLine = Number.MAX_SAFE_INTEGER
): Set<number> {
  const lines = new Set<number>();
  for (const raw of spec.split(',')) {
    const segment = raw.trim();
    if (!segment) continue;
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(segment);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      addBoundedLineRange(lines, a, b, maxLine);
      continue;
    }
    const single = /^(\d+)$/.exec(segment);
    if (single) {
      addBoundedLineRange(lines, Number(single[1]), Number(single[1]), maxLine);
      continue;
    }
    devWarnOnce(
      INVALID_HIGHLIGHT_LINES_WARNING_KEY,
      INVALID_HIGHLIGHT_LINES_WARNING
    );
  }
  return lines;
}

interface CodeBlockLineTransformerOptions {
  lineNumbers: boolean;
  activatableLines: boolean;
  focusedLine: number;
  highlightedLines: Set<number>;
  activeLines: Set<number>;
  lineLabel: (line: number) => string;
  lineNumberText: (line: number) => string;
}

/**
 * A shiki transformer shared by `<lr-code-block>` and `<lr-code-block-core>` — rewrites
 * shiki's generated `<pre>`/`<code>`/per-line hast nodes so the highlighted output carries this
 * library's own `part="pre"`/`part="code"` hooks plus, per line, `data-line`, and (only for a
 * highlighted/active line) `data-highlighted`/`data-active` and `part="line-highlight"`. Also
 * strips shiki's own default `tabindex="0"` from `<pre>` — each component's own `[part="body"]`
 * wrapper is the single scrollable/focusable region.
 * @internal
 */
export function codeBlockLineTransformer(
  options: CodeBlockLineTransformerOptions
): ShikiTransformer {
  return {
    name: 'lr-code-block-parts',
    pre(node) {
      node.properties.part = ['pre'];
      if (options.lineNumbers) {
        const classValue = node.properties['class'];
        const classes = Array.isArray(classValue)
          ? classValue.map(String)
          : classValue
          ? [String(classValue)]
          : [];
        node.properties['class'] = [...classes, 'line-numbers'];
      }
      delete node.properties['tabindex'];
    },
    code(node) {
      node.properties.part = ['code'];
    },
    line(node, line: number) {
      node.properties['data-line'] = String(line);
      const contentNode = node as unknown as { children?: unknown[] };
      let gutter: unknown;
      if (options.activatableLines && options.lineNumbers) {
        gutter = {
          type: 'element',
          tagName: 'button',
          properties: {
            type: 'button',
            class: ['line-gutter'],
            part: ['line-button'],
            'data-line': String(line),
            tabindex: String(options.focusedLine === line ? 0 : -1),
            'aria-label': options.lineLabel(line),
          },
          children: [{ type: 'text', value: options.lineNumberText(line) }],
        };
      } else if (options.lineNumbers) {
        gutter = {
          type: 'element',
          tagName: 'span',
          properties: {
            class: ['line-number'],
            'aria-hidden': 'true',
          },
          children: [{ type: 'text', value: options.lineNumberText(line) }],
        };
      }
      const source = {
        type: 'element',
        tagName: 'span',
        properties: { class: ['line-source'] },
        children: contentNode.children ?? [],
      };
      contentNode.children = gutter ? [gutter, source] : [source];
      if (options.highlightedLines.has(line)) {
        node.properties.part = ['line-highlight'];
        node.properties['data-highlighted'] = '';
      }
      if (options.activeLines.has(line)) node.properties['data-active'] = '';
    },
  };
}

interface CodeBlockPlainCodeOptions extends CodeBlockLineTransformerOptions {
  code: string;
  /** Document used to build chunked DOM directly without per-line Lit parts; pass `null` for template fallback. */
  ownerDocument?: Document | null;
}

const CODE_BLOCK_CHUNK_THRESHOLD = 400;
const CODE_BLOCK_CHUNK_SIZE = 100;

/** Builds a chunked `<code part="code">` DOM tree directly so multi-thousand-line blocks skip
 *  per-line Lit parts and comment markers while keeping exact textContent, parts, and gutters. */
function buildChunkedPlainCodeElement(
  lines: readonly string[],
  options: CodeBlockPlainCodeOptions,
  doc: Document,
): HTMLElement {
  const interactive = options.activatableLines && options.lineNumbers;
  const codeEl = doc.createElement('code');
  codeEl.setAttribute('part', 'code');
  if (options.lineNumbers) codeEl.className = 'line-numbered-code';

  const linePrototype = doc.createElement('span');
  linePrototype.className = 'line';
  if (interactive) {
    const gutter = doc.createElement('button');
    gutter.type = 'button';
    gutter.className = 'line-gutter';
    gutter.setAttribute('part', 'line-button');
    linePrototype.appendChild(gutter);
  } else if (options.lineNumbers) {
    const gutter = doc.createElement('span');
    gutter.className = 'line-number';
    gutter.setAttribute('aria-hidden', 'true');
    linePrototype.appendChild(gutter);
  }
  const sourcePrototype = doc.createElement('span');
  sourcePrototype.className = 'line-source';
  linePrototype.appendChild(sourcePrototype);

  const hasHighlighted = options.highlightedLines.size > 0;
  const hasActive = options.activeLines.size > 0;
  for (let start = 0; start < lines.length; start += CODE_BLOCK_CHUNK_SIZE) {
    if (start > 0) codeEl.appendChild(doc.createTextNode('\n'));
    const end = Math.min(lines.length, start + CODE_BLOCK_CHUNK_SIZE);
    const count = end - start;
    const chunkEl = doc.createElement('span');
    chunkEl.className = 'line-chunk';
    if (count < CODE_BLOCK_CHUNK_SIZE) {
      chunkEl.style.setProperty('contain-intrinsic-block-size', `auto ${count * 1.5}em`);
    }
    for (let index = start; index < end; index += 1) {
      if (index > start) chunkEl.appendChild(doc.createTextNode('\n'));
      const lineNumber = index + 1;
      const lineEl = linePrototype.cloneNode(true) as HTMLSpanElement;
      const lineNumberStr = String(lineNumber);
      lineEl.setAttribute('data-line', lineNumberStr);
      if (hasHighlighted && options.highlightedLines.has(lineNumber)) {
        lineEl.setAttribute('part', 'line-highlight');
        lineEl.setAttribute('data-highlighted', '');
      }
      if (hasActive && options.activeLines.has(lineNumber)) {
        lineEl.setAttribute('data-active', '');
      }
      if (interactive) {
        const gutter = lineEl.firstChild as HTMLButtonElement;
        gutter.setAttribute('data-line', lineNumberStr);
        gutter.setAttribute('aria-label', options.lineLabel(lineNumber));
        gutter.setAttribute('tabindex', options.focusedLine === lineNumber ? '0' : '-1');
        gutter.textContent = options.lineNumberText(lineNumber);
        (lineEl.lastChild as HTMLSpanElement).textContent = lines[index]!;
      } else if (options.lineNumbers) {
        (lineEl.firstChild as HTMLSpanElement).textContent = options.lineNumberText(lineNumber);
        (lineEl.lastChild as HTMLSpanElement).textContent = lines[index]!;
      } else {
        (lineEl.firstChild as HTMLSpanElement).textContent = lines[index]!;
      }
      chunkEl.appendChild(lineEl);
    }
    codeEl.appendChild(chunkEl);
  }
  return codeEl;
}

/**
 * The plain-text (non-shiki) fallback `<code>` rendering shared by `<lr-code-block>` and
 * `<lr-code-block-core>`. Always splits into per-line spans/buttons (not just while `lineNumbers`
 * is set) -- the per-line wrapper is what `highlight-lines`/`highlights`/`activatable-lines` attach
 * to. `.split()` consumes each newline character, so a literal `'\n'` text node is re-inserted
 * between lines to keep the non-line-numbered case's visual output (relying on `[part='pre']`'s
 * `white-space: pre`) identical to a single-text-node rendering. That text node is NOT inert in the
 * line-numbered case: inside a block container each whitespace run becomes its own anonymous
 * block, which rendered a blank row between every line (a 3-line block laid out 5 rows). The
 * container is `display: grid` (`code-block.styles.ts`), which drops whitespace-only runs instead
 * of boxing them, so one row is painted per line in both modes. The gutter is a
 * separate real button, leaving source text selectable in both plain and highlighted output.
 * Past `CODE_BLOCK_CHUNK_THRESHOLD` lines, lines are grouped into `CODE_BLOCK_CHUNK_SIZE`-line
 * `.line-chunk` blocks carrying `content-visibility: auto` so off-screen chunks skip layout and
 * paint while preserving exact `textContent`, native selection, line numbers, wrap, and highlights.
 */
export function renderCodeBlockPlainCode(
  options: CodeBlockPlainCodeOptions
): TemplateResult {
  const lines = splitLines(options.code);
  const interactive = options.activatableLines && options.lineNumbers;
  const renderLine = (line: string, index: number): TemplateResult => {
    const lineNumber = index + 1;
    const isHighlighted = options.highlightedLines.has(lineNumber);
    const isActive = options.activeLines.has(lineNumber);
    const part = isHighlighted ? 'line-highlight' : nothing;
    // hit-area-exempt: line-gutter buttons stay at the code line's 24px minimum row height
    // (`line-height: max(1lh, var(--lr-size-1-5rem))`) so activatable lines keep source rows
    // aligned, while retaining `min-inline-size: var(--lr-icon-button-size)`.
    const gutter = interactive
      ? html`<button
          type="button"
          class="line-gutter"
          part="line-button"
          data-line=${lineNumber}
          aria-label=${options.lineLabel(lineNumber)}
          tabindex=${options.focusedLine === lineNumber ? 0 : -1}
        >${options.lineNumberText(lineNumber)}</button>`
      : options.lineNumbers
      ? html`<span class="line-number" aria-hidden="true"
          >${options.lineNumberText(lineNumber)}</span
        >`
      : nothing;
    return html`<span
      class="line"
      part=${part}
      data-line=${lineNumber}
      ?data-highlighted=${isHighlighted}
      ?data-active=${isActive}
      >${gutter}<span class="line-source">${line}</span></span
    >`;
  };
  if (lines.length > CODE_BLOCK_CHUNK_THRESHOLD) {
    const doc = options.ownerDocument === undefined
      ? (typeof document !== 'undefined' ? document : null)
      : options.ownerDocument;
    if (doc) return html`${buildChunkedPlainCodeElement(lines, options, doc)}`;
    const chunks: TemplateResult[] = [];
    for (let start = 0; start < lines.length; start += CODE_BLOCK_CHUNK_SIZE) {
      const end = Math.min(lines.length, start + CODE_BLOCK_CHUNK_SIZE);
      const count = end - start;
      const chunkLines: TemplateResult[] = [];
      for (let index = start; index < end; index += 1) {
        const lineTemplate = renderLine(lines[index]!, index);
        chunkLines.push(index > start ? html`${'\n'}${lineTemplate}` : lineTemplate);
      }
      const chunk = html`<span
        class="line-chunk"
        style=${styleMap(count < CODE_BLOCK_CHUNK_SIZE ? { 'contain-intrinsic-block-size': `auto ${count * 1.5}em` } : {})}
        >${chunkLines}</span
      >`;
      chunks.push(start > 0 ? html`${'\n'}${chunk}` : chunk);
    }
    return html`<code
      part="code"
      class=${options.lineNumbers ? 'line-numbered-code' : nothing}
      >${chunks}</code
    >`;
  }
  // The `>` sits on its own line right before the expression (and `</code` right after it, closing
  // on the following line) so no incidental whitespace text node lands inside <code> -- its
  // textContent must be exactly the concatenated line text, matching a single-text-node rendering.
  return html`<code
    part="code"
    class=${options.lineNumbers ? 'line-numbered-code' : nothing}
    >${lines.map((line, index) => {
      const lineTemplate = renderLine(line, index);
      return index > 0 ? html`${'\n'}${lineTemplate}` : lineTemplate;
    })}</code
  >`;
}

/**
 * How the header's copy control presents itself. `'text'` (the default) is the labelled button
 * this component has always rendered; `'icon'` is the compact glyph form for a dense header, where
 * the localized Copy/Copied/failure string becomes the accessible name instead of visible text.
 */
export type LyraCodeBlockCopyAppearance = 'text' | 'icon';

/** `lr-toggle-request`/`lr-toggle` detail of `<lr-code-block>` and `<lr-code-block-core>`. */
export interface LyraCodeBlockToggleDetail {
  /** Whether the code region is shown in the resulting (on `lr-toggle-request`, the proposed)
   *  state. */
  expanded: boolean;
}

interface CodeBlockHeaderOptions {
  collapsible: boolean;
  collapsed: boolean;
  /** `id` of `[part="body"]`, for the toggle's `aria-controls`. */
  bodyId: string;
  filename: string;
  language: string;
  copyable: boolean;
  copyAppearance: LyraCodeBlockCopyAppearance;
  /** Whether a light-DOM child is assigned to the `header-actions` slot. Stamps `hidden` on the
   *  wrapper when nothing is: `[part="header"]` is a flex row with a `gap`, and a flex gap applies
   *  between adjacent items regardless of their size, so an always-rendered empty wrapper would
   *  push the trailing copy control one gap away from the padding edge on every header that slots
   *  nothing -- which is nearly all of them. Same collapse `button.styles.ts` gives its adornment
   *  wrappers; `:empty` cannot do it, because a bare `<slot>` is itself an element child. */
  hasHeaderActions: boolean;
  justCopied: boolean;
  copyFailed: boolean;
  strings?: Partial<LyraLocaleStrings>;
  localize: LyraLocalizeFn;
  onToggle: () => void;
  onCopy: () => void;
}

/**
 * The header row above the code (filename/language/copy/toggle) shared by `<lr-code-block>` and
 * `<lr-code-block-core>`. `aria-expanded` renders both `"true"` and `"false"` rather than being
 * conditionally omitted -- the collapse toggle's state is meaningless to assistive tech otherwise.
 */
function renderCodeBlockHeader(
  options: CodeBlockHeaderOptions
): TemplateResult {
  // Keep direction inference inside bdi; changing the filename flex item's direction would
  // change its automatic margin and move the header controls in an RTL interface.
  // Indented two levels deeper than this function body on purpose: the literal text between these
  // tags becomes real whitespace text nodes, so keeping the exact indentation both class files
  // used before the extraction keeps the rendered DOM byte-identical (see renderCodeBlockShell()
  // below, where the same whitespace lands inside a `white-space`-sensitive region).
  // prettier-ignore
  return html`
      <div part="header">
        ${options.collapsible
          ? html`
              <button
                part="toggle"
                type="button"
                aria-expanded=${options.collapsed ? 'false' : 'true'}
                aria-controls=${options.bodyId}
                aria-label=${options.localize('codeBlockToggle')}
                @click=${options.onToggle}
              >
                <span class="chevron" aria-hidden="true">${chevronIcon()}</span>
              </button>
            `
          : nothing}
        ${options.filename ? html`<span part="filename"><bdi>${options.filename}</bdi></span>` : nothing}
        ${options.language ? html`<span part="language">${options.language}</span>` : nothing}
        ${options.copyable
          ? html`
              <lr-icon-button
                .strings=${options.strings}
                part=${options.copyAppearance === 'icon' ? 'copy-button copy-button-icon' : 'copy-button copy-button-text'}
                exportparts="button:copy-button-control, button:copy-button__button"
                aria-label=${codeBlockCopyLabel(
                  options.localize,
                  options.justCopied,
                  options.copyFailed
                )}
                @click=${options.onCopy}
              >
                ${options.copyAppearance === 'icon'
                  ? codeBlockCopyGlyph(options.justCopied, options.copyFailed)
                  : options.copyFailed
                    ? options.localize('copyFailed')
                    : options.justCopied
                      ? options.localize('copied')
                      : options.localize('copy')}
              </lr-icon-button>
              <span part="copy-button__feedback" class="copy-feedback" aria-hidden="true">${options.copyFailed
                ? options.localize('copyFailed')
                : options.justCopied
                  ? options.localize('copiedToClipboard')
                  : ''}</span>
            `
          : nothing}
        <span part="header-actions" ?hidden=${!options.hasHeaderActions}><slot name="header-actions"></slot></span>
      </div>
    `;
}

interface CodeBlockShellOptions {
  filename: string;
  language: string;
  copyable: boolean;
  copyAppearance: LyraCodeBlockCopyAppearance;
  /** Whether a light-DOM child is assigned to the `header-actions` slot, so the header renders for
   *  a code block that has nothing else to put in it. */
  hasHeaderActions: boolean;
  collapsible: boolean;
  collapsed: boolean;
  justCopied: boolean;
  copyFailed: boolean;
  bodyId: string;
  /** Wins over the filename/language-derived default -- the host's own `aria-label`. */
  accessibleLabel: string | null;
  maxHeight: string;
  isDarkTheme: boolean;
  showSkeleton: boolean;
  highlightLimited?: boolean;
  /** shiki's own markup for this render, or `null` for the plain-text fallback path. */
  highlightedHtml: string | null;
  lineNumbers: boolean;
  strings?: Partial<LyraLocaleStrings>;
  localize: LyraLocalizeFn;
  renderPlainCode: () => TemplateResult;
  onToggle: () => void;
  onCopy: () => void;
  bindSelectionBody: (body: Element | undefined) => void;
  onBodyClick: (e: MouseEvent) => void;
  onBodyKeyDown: (e: KeyboardEvent) => void;
  onBodyFocusIn: (e: FocusEvent) => void;
}

/**
 * The whole rendered tree for both components: the header (only when there's anything to put in
 * it) plus the scrollable code body.
 *
 * `[part="body"]` is `tabindex="0"` because it's the scrollable region for arbitrarily-wide/tall
 * code (`max-height`, plus horizontal overflow from long lines) -- a scrollable region with no
 * other focusable content of its own is otherwise unreachable by keyboard, the same reasoning
 * `<lr-virtual-list>`'s own `[part="base"]` documents for its identical tabindex. `role="group"`
 * (rather than e.g. `region`, a page landmark role) plus `aria-label` gives it an accessible name
 * without claiming landmark/navigation significance for what is, structurally, just one small piece
 * of a larger document.
 */
export function renderCodeBlockShell(
  options: CodeBlockShellOptions
): TemplateResult {
  const hasHeader =
    !!options.filename ||
    !!options.language ||
    options.copyable ||
    options.collapsible ||
    options.hasHeaderActions;
  const bodyHidden = options.collapsible && options.collapsed;
  const bodyLabel =
    normalizeLabel(options.accessibleLabel) ??
    codeBlockBodyLabel(options.localize, options.filename, options.language);

  // `maxHeight` is a free-form public string on both <lr-code-block> and <lr-code-block-core>;
  // interpolating it into a declaration list would let `max-height="1px;background-image:url(...)"`
  // inject declarations here.
  const safeMaxHeight = sanitizeCssLength(options.maxHeight);

  // Indentation preserved from both class files' own render() -- see renderCodeBlockHeader() above.
  // prettier-ignore
  return html`
      <div part="base">
        ${hasHeader
          ? renderCodeBlockHeader(options)
          : nothing}
        <div
          part="body"
          id=${options.bodyId}
          role="group"
          aria-label=${bodyLabel}
          tabindex="0"
          ?hidden=${bodyHidden}
          data-dark-theme=${options.isDarkTheme ? 'true' : nothing}
          style=${styleMap(safeMaxHeight ? { '--lr-code-block-max-height': safeMaxHeight } : {})}
          ${ref(options.bindSelectionBody)}
          @click=${options.onBodyClick}
          @keydown=${options.onBodyKeyDown}
          @focusin=${options.onBodyFocusIn}
        >
          ${options.showSkeleton
            ? html`<lr-skeleton shape="rect" .announce=${false} .strings=${options.strings}></lr-skeleton>`
            : options.highlightedHtml !== null
              ? unsafeHTML(options.highlightedHtml)
              : html`<pre part="pre" class=${options.lineNumbers ? 'line-numbers' : nothing}>${options.renderPlainCode()}</pre>`}
          ${options.highlightLimited ? html`<div part="limit" role="note">${options.localize('codeBlockHighlightLimit')}</div>` : nothing}
        </div>
      </div>
    `;
}

/** The element surface {@linkcode CodeBlockInteractionController} reads. Every member is either
 *  native to `HTMLElement` or already public on both code-block variants, so routing through the
 *  controller widens neither component's own API. */
interface CodeBlockInteractionHost extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly updateComplete: Promise<boolean>;
  /** The authored `code` property; kept on this published host contract. */
  readonly code: string;
  /** The effective source (the `code` property, else the slotted text) the interactions read. */
  readonly sourceCode: string;
}

/** Reactive writes and typed events supplied by the code-block host. */
interface CodeBlockInteractionOptions {
  host: CodeBlockInteractionHost;
  setFocusedLine: (line: number) => void;
  setJustCopied: (value: boolean) => void;
  setCopyFailed: (value: boolean) => void;
  setDarkTheme: (value: boolean) => void;
  emitLineActivate: (line: number) => void;
  reportCopy: (outcome: CopyOutcome) => void;
  emitTextSelect: (selection: CodeBlockSelection) => void;
}

/** Owns gutter navigation, selection, copy and theme interactions for both code blocks. */
export class CodeBlockInteractionController {
  private lineButtons = new Map<number, HTMLElement>();
  private lineSource?: Element | null;
  private focusedLine = 1;
  private countedCode?: string;
  private countedLines = 1;
  private highlightedLocale?: string;
  private highlightedLineLabel?: string;

  /** Localized gutter markup is cached with the effective catalog label and number locale. */
  needsHighlightResync(changed: PropertyValues, locale: string, lineLabel: string): boolean {
    const localizationChanged = this.highlightedLocale !== locale || this.highlightedLineLabel !== lineLabel;
    this.highlightedLocale = locale;
    this.highlightedLineLabel = lineLabel;
    return localizationChanged || codeBlockNeedsHighlightResync(changed, (this.options.host.code ?? '') === '');
  }

  private readonly feedback: RecordCopyFeedback;

  constructor(private readonly options: CodeBlockInteractionOptions) {
    this.feedback = new RecordCopyFeedback(options.host, () => options.host.sourceCode, options.reportCopy, status => {
      options.setJustCopied(status === 'success');
      options.setCopyFailed(status === 'error');
    });
  }

  copy = (): Promise<void> => this.feedback.write(this.options.host.sourceCode);

  disconnect(): void {
    this.feedback.reset();
  }


  /** Re-resolves token colors after an imperative CSSOM/adopted-stylesheet theme change. */
  refreshTheme(): void {
    this.options.setDarkTheme(resolveIsDarkTheme(this.options.host));
  }

  /** Moves the roving tab stop to `line`, both in the component's state and on the rendered
   *  gutter buttons (which Lit will not have re-rendered yet). */
  setFocusedLine(line: number): void {
    if (line === this.focusedLine) return;
    this.lineButtons.get(this.focusedLine)?.setAttribute('tabindex', '-1');
    this.focusedLine = line;
    this.options.setFocusedLine(line);
    this.lineButtons.get(line)?.setAttribute('tabindex', '0');
  }

  /** Rebuilds the gutter index only when the source DOM is replaced and interactive gutters exist. */
  syncLineButtons(focusedLine: number, force = false, interactive = true): void {
    const source = this.options.host.renderRoot.querySelector('code');
    if (!force && source === this.lineSource) return;
    this.lineSource = source;
    this.lineButtons.clear();
    this.focusedLine = focusedLine;
    if (!interactive || !source) return;
    for (const button of source.querySelectorAll<HTMLElement>('[part~="line-button"][data-line]')) {
      const line = Number(button.dataset['line']);
      this.lineButtons.set(line, button);
      button.tabIndex = line === focusedLine ? 0 : -1;
    }
    this.countedCode = this.options.host.sourceCode;
    this.countedLines = this.lineButtons.size;
  }

  onLineActivate = (line: number): void => {
    this.setFocusedLine(line);
    this.options.emitLineActivate(line);
  };

  // Roving-tabindex keyboard navigation across the gutter's line buttons (only rendered while
  // activatableLines && lineNumbers are both set).
  onLineKeyDown = (e: KeyboardEvent, line: number): void => {
    if (e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    if ((e.key === 'Enter' || e.key === ' ') && isRepeatedActivationKey(e)) {
      e.preventDefault();
      return;
    }
    const { host } = this.options;
    // A controlled write can precede this key in the same task, before its rows are rendered.
    if (host.sourceCode !== this.countedCode) {
      this.countedCode = host.sourceCode;
      this.countedLines = countLines(host.sourceCode);
    }
    const action = codeBlockLineKeyAction(e.key, line, this.countedLines);
    if (action === null) return;
    e.preventDefault();
    if (action.kind === 'activate') {
      this.onLineActivate(line);
      return;
    }
    const next = action.line;
    this.setFocusedLine(next);
    const mayFocus = captureFocusContinuity(host);
    void host.updateComplete.then(() => {
      if (!host.isConnected || this.focusedLine !== next || !mayFocus()) return;
      this.lineButtons.get(next)?.focus();
    });
  };

  onBodyClick = (e: MouseEvent): void => {
    const line = codeBlockEventLine(e);
    if (line !== null) this.onLineActivate(line);
  };

  onBodyKeyDown = (e: KeyboardEvent): void => {
    const line = codeBlockEventLine(e);
    if (line !== null) this.onLineKeyDown(e, line);
  };

  onBodyFocusIn = (e: FocusEvent): void => {
    const line = codeBlockEventLine(e);
    if (line !== null) this.setFocusedLine(line);
  };

  private releaseSelection?: () => void;

  readonly bindSelectionBody = (body: Element | undefined): void => {
    this.releaseSelection?.();
    this.releaseSelection = body && observeTextSelection(this.options.host, body, (range, text, rects) => {
      const anchor = codeBlockLineAnchor(range);
      if (anchor) this.options.emitTextSelect({ text, anchor, rects });
    }, undefined, { mouseup: true, legacyFallback: true });
  };

}
