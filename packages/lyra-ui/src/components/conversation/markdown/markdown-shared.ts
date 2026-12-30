import { dropOutsideSvgReferences, markupLinkHref } from '../../../internal/markup-links.js';
import type { MarkdownHtmlMode, MarkdownMathFilter, MarkdownStreamingRender } from '../../../internal/markdown-render-types.js';
import {
  isMarkdownFenceClosed,
  MARKDOWN_CODE_HEADER_MAX,
  MARKDOWN_FENCE_ATTRIBUTE,
  sanitizeCodeLanguageLabel,
  type MarkdownCodeBlockRecord,
} from './markdown-fence.js';
import { escapeHtml } from '../../../internal/escape-html.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { MarkdownLiveView, progressiveMarkdownBlocks } from './markdown-live-blocks.js';
import { streamingTailText } from '../../../internal/markdown-streaming-tail.js';
/**
 * Pure parsing, rendering, cache, anchor, and highlight helpers shared by `<lr-markdown>` and
 * `<lr-markdown-core>`. Their common reactive lifecycle and DOM orchestration live in
 * `markdown-base.class.ts`; the concrete classes supply only their distinct Shiki loading
 * strategies and public reactive-property declarations.
 *
 * Nothing in this shared module may `import` a *value* from `code-loader.js`'s full-table half
 * (`loadShikiHighlighter`/`loadShikiLanguage`): `<lr-markdown-core>`'s build-leanness claim rests on
 * its own module graph never reaching that call, and this module is in that graph.
 */

import type { MarkdownFallbackSegment } from './markdown-fallback-code.js';
import { html, nothing, type TemplateResult } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { styleMap } from '../../../internal/style-map.js';
import { Slugger } from '../../../internal/slugger.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { isUnsafeSvgPresentationValue, SVG_URL_PRESENTATION_ATTRIBUTES } from '../../../internal/safe-svg.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { safeLinkHref, safeLinkHrefWithin, safeMediaSrcFor, trimUrl, type UrlOwner } from '../../../internal/safe-url.js';
import { normalizeShikiLanguage, type ShikiHighlighter, type ShikiTransformer } from '../../../internal/shiki/core.js';
import { highlightToHtml } from '../../../internal/shiki/tokenize.js';
import {
  loadMarkdownDeps,
  getMarkdownDepsIfLoaded,
  type LyraMarkedParser,
  type MarkdownDeps,
  type MarkedParserContext,
  type MarkedModule,
  type MarkedRenderer,
} from './markdown-loader.js';
import { getKatex, type KatexApi } from './katex-loader.js';

/** @internal Creates a parser owned by one component instance. */
export function createMarkdownParser(marked: MarkedModule | undefined): LyraMarkedParser | undefined {
  if (!marked || (typeof marked !== 'object' && typeof marked !== 'function') || typeof marked.Marked !== 'function') {
    return undefined;
  }
  return new marked.Marked() as unknown as LyraMarkedParser;
}

/** Owns one configurable parser and replaces it only when the resolved optional-peer module
 * changes. Full and core use the same controller without sharing instance configuration. */
export class MarkdownParserController {
  private module?: MarkedModule;
  private parser?: LyraMarkedParser;

  get(marked: MarkedModule | undefined): LyraMarkedParser | undefined {
    if (!marked) return undefined;
    if (this.module !== marked) {
      this.module = marked;
      this.parser = createMarkdownParser(marked);
    }
    return this.parser;
  }
}

/** Converts tabs only in a line's indentation to spaces at real tab stops. Markdown treats four
 * leading spaces as an indented code block, so a fixed replacement is wrong after existing spaces;
 * the next stop depends on the current indentation column. Shared by both Markdown variants so
 * their source parsing differs only in the documented syntax-highlighting loader. */
export function normalizeMarkdownLeadingTabs(content: string, tabSize: number): string {
  const width = finiteInteger(tabSize, 4, 1, 32);
  return content.replace(/^[\t ]+/gm, (indentation) => {
    let column = 0;
    let normalized = '';
    for (const character of indentation) {
      const spaces = character === '\t' ? width - (column % width) : 1;
      normalized += ' '.repeat(spaces);
      column += spaces;
    }
    return normalized;
  });
}

/** One owner-window animation frame plus a settlement promise that cleanup can resolve. */
interface MarkdownOwnedAnimationFrame {
  owner: Window;
  handle?: number;
  fallback?: number;
  settled: Promise<void>;
  resolve(): void;
}

/** Owns the single coalesced animation frame shared by each Markdown variant's streaming path. */
export class MarkdownOwnedAnimationFrameController {
  private pending?: MarkdownOwnedAnimationFrame;

  get handle(): number | undefined {
    return this.pending?.handle;
  }

  get settled(): Promise<void> | undefined {
    return this.pending?.settled;
  }

  request(owner: Window, callback: () => void): number | undefined {
    if (this.pending) return this.pending.handle;
    let resolveFrame!: () => void;
    const settled = new Promise<void>((resolve) => {
      resolveFrame = resolve;
    });
    const pending: MarkdownOwnedAnimationFrame = {
      owner,
      settled,
      resolve: resolveFrame,
    };
    this.pending = pending;
    // Settles only after the frame's work: WebKit can drain microtasks inside synchronous DOM
    // parsing, so settling first lets an `updateComplete` waiter resume before the frame renders.
    const run = (): void => {
      try { callback(); } finally { pending.resolve(); }
    };
    try {
      pending.handle = owner.requestAnimationFrame(() => {
        if (this.pending !== pending) return;
        this.pending = undefined;
        owner.clearTimeout(pending.fallback);
        run();
      });
      if (this.pending === pending) {
        // Background documents can stop receiving animation frames.
        pending.fallback = owner.setTimeout(() => {
          if (this.pending !== pending) return;
          this.pending = undefined;
          owner.cancelAnimationFrame(pending.handle!);
          run();
        }, 100);
      }
    } catch {
      if (this.pending === pending) this.pending = undefined;
      pending.resolve();
      return undefined;
    }
    return pending.handle;
  }

  cancel(): boolean {
    const pending = this.pending;
    if (!pending) return false;
    this.pending = undefined;
    try {
      pending.owner.clearTimeout(pending.fallback);
      if (pending.handle !== undefined) pending.owner.cancelAnimationFrame(pending.handle);
    } catch {
      // The owner browsing context may already be gone; clearing `pending` above keeps any late
      // callback inert, and settlement remains mandatory for `updateComplete` callers.
    } finally {
      pending.resolve();
    }
    return true;
  }
}

/** Marked preserves existing character references in prose. */
function escapeMarkdownText(text: string): string {
  return escapeHtml(text).replace(/&amp;((?:#\d{1,7}|#[Xx][a-fA-F0-9]{1,6}|\w+);)/g, '&$1');
}

/**
 * Mirrors marked's own default `link()` renderer's `cleanUrl()`: a malformed
 * percent-escape or lone UTF-16 surrogate in the raw href throws inside
 * `encodeURI`, and marked's default renderer responds by dropping the anchor
 * (rendering the link text alone) rather than emitting a broken `href` —
 * returning `null` here lets the caller do the same. The
 * `.replace(/%25/g, '%')` compensates for `encodeURI` re-escaping the `%` of
 * an href that was already percent-encoded (the common case for a real
 * markdown link) — without it, every existing `%XX` escape would become
 * `%25XX`, double-encoding it.
 */
function cleanHref(href: string): string | null {
  try {
    return encodeURI(href).replace(/%25/g, '%');
  } catch {
    return null;
  }
}

/** One pending fenced-code block discovered during a `parseMarkdownDocument()` pass whose
 *  `(lang, code)` pair wasn't already in the highlight cache -- collected as a side effect of the
 *  `code()` renderer so the caller (`renderMarkdown()`) knows what to highlight next, without a
 *  second pass over the source. `key` is the highlight cache's own lookup key for this pair. */
export interface PendingHighlight {
  key: string;
  lang: string;
  code: string;
}

/** One entry of `getHeadingTree()`'s document-ordered outline. `level` already reflects
 *  `heading-offset` -- it always matches the rendered `<h${level}>` tag, not the source `#` count. */
export interface MarkdownHeadingItem {
  id: string;
  label: string;
  level: number;
}

/** Page-wide LRU entry bound, also the per-document distinct highlight admission ceiling. */
export const HIGHLIGHT_CACHE_MAX = 100;
const MARKDOWN_HIGHLIGHT_SOURCE_MAX = 8192;
/** @internal */
export const HIGHLIGHT_CACHE_MAX_BYTES = 2 * 1024 * 1024;
const HIGHLIGHT_CACHE_ENTRY_MAX_BYTES = 512 * 1024;
/** @internal */
export const FAILED_HIGHLIGHT_MAX = 256;

/** Bounded content key: raw source never remains retained merely because it was used as a cache
 * key. Two 32-bit FNV streams plus source length make accidental collisions vanishingly unlikely.
 * @internal
 */
export function markdownHighlightKey(language: string, code: string): string {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  const input = `${language}\0${code}`;
  for (let index = 0; index < input.length; index++) {
    const unit = input.charCodeAt(index);
    a = Math.imul(a ^ unit, 0x01000193) >>> 0;
    b = Math.imul(b ^ unit, 0x85ebca6b) >>> 0;
  }
  return `${language}:${code.length}:${a.toString(36)}:${b.toString(36)}`;
}

export function addFailedHighlightKey(failed: Set<string>, key: string): void {
  if (failed.has(key)) return;
  if (failed.size >= FAILED_HIGHLIGHT_MAX) {
    const oldest = failed.values().next().value;
    if (oldest !== undefined) failed.delete(oldest);
  }
  failed.add(key);
}

/** Runs each unique highlight key once with bounded parallelism so one large document cannot
 * fan out hundreds of simultaneous grammar/tokenization jobs. */
export async function processPendingHighlights(
  pending: readonly PendingHighlight[],
  worker: (item: PendingHighlight) => Promise<void>,
  concurrency = 4,
): Promise<void> {
  const unique = [...new Map(pending.map((item) => [item.key, item])).values()];
  let next = 0;
  const run = async (): Promise<void> => {
    while (next < unique.length) {
      const item = unique[next++];
      if (item) await worker(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, unique.length) }, () => run()));
}

/** LRU read: a hit is re-inserted so Map iteration order (insertion order) keeps the first key
 *  the least recently used one -- the entry `setCachedHighlight()` evicts when full. */
export function getCachedHighlight(cache: Map<string, string>, key: string): string | undefined {
  const cached = cache.get(key);
  if (cached !== undefined) {
    cache.delete(key);
    cache.set(key, cached);
  }
  return cached;
}

const cacheBytes = new WeakMap<Map<string, string>, number>();

/** Empties a highlight cache and resets its incremental byte accounting. */
export function clearCachedHighlights(cache: Map<string, string>): void {
  cache.clear();
  cacheBytes.delete(cache);
}

/** Byte accounting assumes every entry arrived through this function: use {@link clearCachedHighlights} to empty it. */
export function setCachedHighlight(
  cache: Map<string, string>,
  key: string,
  html: string,
  max: number = HIGHLIGHT_CACHE_MAX,
  maxBytes: number = HIGHLIGHT_CACHE_MAX_BYTES,
): boolean {
  const entryBytes = (key.length + html.length) * 2;
  if (entryBytes > HIGHLIGHT_CACHE_ENTRY_MAX_BYTES || entryBytes > maxBytes) return false;
  let retainedBytes = cacheBytes.get(cache) ?? 0;
  const evict = (evictedKey: string): void => {
    retainedBytes -= (evictedKey.length + (cache.get(evictedKey) ?? '').length) * 2;
    cache.delete(evictedKey);
  };
  if (cache.has(key)) evict(key);
  while (cache.size >= max || retainedBytes + entryBytes > maxBytes) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    evict(oldest);
  }
  cache.set(key, html);
  cacheBytes.set(cache, retainedBytes + entryBytes);
  return true;
}

// -- math (KaTeX) -----------------------------------------------------------------------------

// Pandoc-style inline delimiters: the opening `$` is followed by a non-space, the closing `$` is
// preceded by a non-space and not followed by a digit (or another `$`). This keeps prose such as
// "$500 and $200" out of TeX while `\$` still escapes a literal dollar inside a span. The opening `$`
// also must not follow a digit or a cased letter ("10$/an et 20$", "US$5"). Uncased scripts stay out of
// that rule: Chinese, Japanese, Thai or Arabic prose joins a formula to the word before it.
const MATH_INLINE_RE = /^\$(?![\s$])((?:\\\$|[^$])*?(?:\\\$|[^$\s\\]))\$(?![$\d])/;

const MATH_NOT_OPENED_AFTER_RE = /[\p{Lu}\p{Ll}\p{Lt}\p{N}]$/u;

interface MathToken {
  type: 'math';
  raw: string;
  tex: string;
  display: boolean;
}

/** A marked inline-level extension recognizing `$...$` and `$$...$$` TeX. Tokenizing is
 *  synchronous (matching marked's own parse pass); actual KaTeX rendering happens in `renderMath`
 *  against whatever katex state the caller already resolved. `renderer` is
 *  bundled directly into this same extension object (not marked's separate top-level `.use({
 *  renderer })` override hook -- that hook only recognizes the *built-in* renderer method names;
 *  a custom token type introduced via `.use({ extensions })` supplies its own renderer the same way). */
function mathExtension(renderMath: (token: MathToken) => string, filter?: MarkdownMathFilter) {
  const accepted = (token: MathToken): MathToken | undefined => {
    try {
      return filter?.(token.tex, { display: token.display }) === false ? undefined : token;
    } catch {
      return token;
    }
  };
  return {
    name: 'math',
    level: 'inline' as const,
    start(src: string): number | undefined {
      const index = src.indexOf('$');
      return index === -1 ? undefined : index;
    },
    tokenizer(src: string, before: readonly { raw?: unknown }[] = []): MathToken | undefined {
      if (src.startsWith('$$')) {
        const close = src.indexOf('$$', 2);
        if (close > 2) {
          const raw = src.slice(0, close + 2);
          const tex = src.slice(2, close).trim();
          if (tex) {
            return accepted({ type: 'math', raw, tex, display: true });
          }
        }
      }
      const previous = before.at(-1)?.raw;
      if (typeof previous === 'string' && MATH_NOT_OPENED_AFTER_RE.test(previous.slice(-2))) return undefined;
      const inline = MATH_INLINE_RE.exec(src);
      return inline
        ? accepted({ type: 'math', raw: inline[0], tex: inline[1]!.replace(/\\\$/g, '$').trim(), display: false })
        : undefined;
    },
    renderer(token: unknown): string {
      return renderMath(token as MathToken);
    },
  };
}

/** Everything `parseMarkdownDocument()` needs that would otherwise come from `this` on either
 *  `LyraMarkdown` or `LyraMarkdownCore` -- both components resolve identical inputs from their own
 *  properties/state and pass them through unchanged, so this is the single parsing contract for
 *  both. */
export interface ParseMarkdownOptions {
  marked: MarkedModule;
  /** Ordered snapshots of parser defaults. Later entries override earlier entries. */
  markedConfigurations?: readonly (Record<string, unknown> | undefined)[];
  content: string;
  gfm: boolean;
  linkTarget: string | null;
  /** Raw, possibly-unnormalized `headingOffset` property value -- `finiteInteger()`-guarded
   *  internally. */
  headingOffset: number;
  /** Optional document-level slugger reused when independently parsing progressive blocks. */
  slugger?: Slugger;
  /** Frames parser-owned fenced and indented blocks with the opt-in code-block header. */
  codeBlockHeaderOption?: boolean;
  codeFrameNonce?: string;
  codeBlocksOut?: MarkdownCodeBlockRecord[];
  codeBlockIndexOffset?: number;
  rawContent?: string;
  tabSize?: number;
  /** Marks a fence a host renderer claims: the returned id is stamped on its `<pre>`. */
  claimFence?: (language: string, source: string, closed: boolean) => string | undefined;
  escapeHtmlOption: boolean;
  /** `htmlMode === 'trusted'` -- a deliberate, fully-documented opt-out of every safety net this
   *  parser applies, `link()`/`image()`'s scheme allowlist included. `sanitize` and `escape` both
   *  validate; only `trusted` bypasses, matching `renderMarkdownDocument()`'s own DOMPurify skip. */
  trustedHtmlOption: boolean;
  /** `withoutImages` -- every markdown-native image renders its alt text, exactly as a refused
   *  `src` does, so the parser never emits an `<img>`. */
  withoutImagesOption?: boolean;
  /** Parsed `linkSchemes` allowlist (`parseLinkSchemes()`), or `null` when unset. When set it
   *  narrows every markdown-native link in every `htmlMode`, `trusted` included. */
  linkSchemesOption?: ReadonlySet<string> | null;
  /** The element whose document the images load in (default: the current document). */
  urlOwner?: UrlOwner;
  /** Already combines `!withoutSyntaxHighlighting && !streaming` -- computed by the caller since that
   *  combination differs by call site only in name, never in meaning. */
  highlightCodeOption: boolean;
  /** Bound LRU accessor (not the raw map): reads must go through it so a hit refreshes its recency. */
  getCachedHighlight: (key: string) => string | undefined;
  failedHighlightKeys: Set<string>;
  /** Shared admission set when several groups belong to the same document. */
  activeHighlightKeys?: Set<string>;
  headingAnchorsOption: boolean;
  mathOption: boolean;
  mathFilterOption?: MarkdownMathFilter;
  /** Already-resolved katex module (or `null`) -- each component keeps its own katex-loading
   *  singleton (unrelated to this shared parsing logic), so the caller resolves it before calling
   *  in. */
  cachedKatex: KatexApi | null;
  pendingKeys: PendingHighlight[];
  headingTreeOut: MarkdownHeadingItem[];
}

const MARKDOWN_SANITIZER_WARNING_KEY = 'lyra-markdown-dompurify-unavailable';
const MARKDOWN_SANITIZER_WARNING =
  '<lr-markdown>/<lr-markdown-core>: HTML sanitization is unavailable because the optional DOMPurify peer could not load. Content is rendered as plain text unless trusted HTML is explicitly selected.';

function warnMarkdownSanitizerUnavailable(): void {
  devWarnOnce(MARKDOWN_SANITIZER_WARNING_KEY, MARKDOWN_SANITIZER_WARNING);
}

interface MarkdownRendererOverrides extends Partial<MarkedRenderer> {
  listitem(
    this: MarkedParserContext,
    token: { tokens: unknown[]; task?: boolean; checked?: boolean },
  ): string;
  checkbox(this: MarkedParserContext, token: { checked: boolean }): string;
  /** Returns `false` to defer to marked's default text renderer. */
  text(this: MarkedParserContext, token: { text: string; escaped?: boolean; tokens?: unknown[] }): string | false;
}

function isTaskListItem(item: unknown): boolean {
  return typeof item === 'object' && item !== null && (item as { task?: unknown }).task === true;
}

function taskItemCheckboxLabel(
  context: MarkedParserContext,
  tokens: readonly unknown[],
): string | null {
  for (const candidate of tokens) {
    if (typeof candidate !== 'object' || candidate === null) continue;
    const token = candidate as { type?: unknown; tokens?: unknown };
    if (
      (token.type !== 'text' && token.type !== 'paragraph')
      || !Array.isArray(token.tokens)
    ) continue;
    const inlineTokens = token.tokens.filter((inline) => {
      if (typeof inline !== 'object' || inline === null) return true;
      return (inline as { type?: unknown }).type !== 'checkbox';
    });
    const label = context.parser
      .parseInline(inlineTokens, context.parser.textRenderer)
      .replace(/\s+/g, ' ')
      .trim();
    if (label) return label;
  }
  return null;
}

export interface MarkdownLexicalState { inLink: boolean; inRawBlock: boolean }
export interface MarkdownDefinition { href: string; title?: string | null }
export interface MarkdownLexToken {
  type: string; raw: string; text?: string; lang?: string; title?: string | null;
  [key: string]: unknown;
}
type MarkdownLexTokens = MarkdownLexToken[] & { links: Record<string, MarkdownDefinition> };
interface MarkdownBlockLexer {
  tokens: MarkdownLexTokens;
  state: MarkdownLexicalState;
  options: { tokenizer?: { def?: (source: string) => MarkdownLexToken | undefined } };
  blockTokens(source: string, tokens: MarkdownLexTokens): MarkdownLexTokens;
  lex(source: string): MarkdownLexTokens;
}
export interface MarkdownParserCapabilities extends LyraMarkedParser {
  Lexer: new (options: Record<string, unknown>) => MarkdownBlockLexer;
  Tokenizer: new (...args: unknown[]) => object;
  Hooks: new (...args: unknown[]) => object;
  parser(tokens: MarkdownLexTokens, options: Record<string, unknown>): string;
  walkTokens(tokens: unknown[], visit: unknown): unknown;
}
interface MarkdownGroupSeed {
  links: Record<string, MarkdownDefinition>;
  state: MarkdownLexicalState;
  slugger?: Slugger;
  pendingKeys?: PendingHighlight[];
  headingTreeOut?: MarkdownHeadingItem[];
  codeBlocksOut?: MarkdownCodeBlockRecord[];
  codeBlockIndexOffset?: number;
  rawContent?: string;
  cachedKatex?: KatexApi | null;
}
interface MarkdownGroupResult {
  html: string;
  hadMathFallback: boolean;
  hasRawHtml: boolean;
  state: MarkdownLexicalState;
}
interface MarkdownRenderContext {
  instance: MarkdownParserCapabilities;
  render(source: string, seed?: MarkdownGroupSeed): MarkdownGroupResult;
}

/**
 * Parses `options.content` into sanitizer-ready HTML via a fresh `marked` renderer.
 * Every `part="..."` injected into the output, the `heading-offset`/`link-target`/
 * `internal-link-prefix`-driven behavior, and the math-token extension are documented on
 * `LyraMarkdown`'s own class doc -- this function's contract is exactly that doc.
 */
export function parseMarkdownDocument(options: ParseMarkdownOptions): MarkdownGroupResult {
  return createMarkdownRenderContext(options).render(options.content);
}

/** A fresh configured renderer used by both whole documents and independently settled groups. */
export function createMarkdownRenderContext(options: ParseMarkdownOptions): MarkdownRenderContext {
  const {
    marked,
    gfm,
    linkTarget,
    escapeHtmlOption,
    trustedHtmlOption,
    withoutImagesOption = false,
    linkSchemesOption = null,
    urlOwner = { ownerDocument: globalThis.document },
    highlightCodeOption,
    getCachedHighlight: getCached,
    failedHighlightKeys,
    headingAnchorsOption,
    mathOption,
  } = options;
  // A raw NaN (e.g. an invalid `heading-offset` attribute) would otherwise flow straight into
  // `token.depth + headingOffset` below, producing a NaN heading depth and an invalid `<hNaN>`
  // tag -- finiteInteger() normalizes it back to the documented `0` (additive-only) default.
  const headingOffset = finiteInteger(options.headingOffset, 0);
  let currentSlugger = options.slugger ?? new Slugger();
  const activeHighlightKeys = options.activeHighlightKeys ?? new Set<string>();
  let currentPendingKeys = options.pendingKeys;
  let currentPendingHighlightKeys = new Set(options.pendingKeys.map(({ key }) => key));
  let currentHeadingTreeOut = options.headingTreeOut;
  let currentCodeBlocksOut = options.codeBlocksOut;
  let currentCodeBlockIndexOffset = options.codeBlockIndexOffset ?? 0;
  let currentRawContent = options.rawContent;
  let currentCachedKatex = options.cachedKatex;
  const taskItemCheckboxLabels: Array<string | null> = [];
  const baseHasRawHtml = (options.markedConfigurations ?? []).some(configuration => Boolean(configuration?.['renderer'] || configuration?.['hooks'] || configuration?.['extensions']));
  let hadMathFallback = false;
  let hasRawHtml = baseHasRawHtml;
  let codeInvocations = 0;
  let codeHasSourceTabs = false;
  const tabSize = options.tabSize ?? 4;
  const createTabProbe = (raw: string | undefined, normalized: string): ((envelope: string | undefined) => boolean) | undefined =>
    options.codeBlockHeaderOption === true && raw !== undefined && /^[\t ]*\t/m.test(raw)
      ? rawCodeTabProbe(raw, normalized, tabSize)
      : undefined;
  let probeCodeTabs = createTabProbe(options.rawContent, options.content);
  let headerEnabled = options.codeBlockHeaderOption === true && Boolean(options.codeFrameNonce && currentCodeBlocksOut);
  const wrapCode = (inner: string, token: { text: string; escaped: boolean; raw?: string }, lang: string): string => {
    const ordinal = codeInvocations++;
    const source = token.text.replace(/\n$/, '');
    const hasSourceTabs = probeCodeTabs?.(token.raw) ?? false;
    const records = currentCodeBlocksOut;
    if (!headerEnabled || !records || !source || token.escaped || records.length + currentCodeBlockIndexOffset >= MARKDOWN_CODE_HEADER_MAX) return inner;
    const index = records.length + currentCodeBlockIndexOffset;
    if (/^ +/m.test(source) && hasSourceTabs) codeHasSourceTabs = true;
    records.push({ language: sanitizeCodeLanguageLabel(lang), source, ordinal });
    return `<div part='code-block-frame' data-lr-code-frame='${options.codeFrameNonce}:${index}'>${inner.replace(/\n$/, '')}</div>\n`;
  };
  // Only the id reaches the markup, so host output never mixes with (or bypasses) the sanitized document.
  const claimFence = (pre: string, token: { text: string; escaped: boolean; raw?: string }, lang: string): string => {
    if (!options.claimFence || !lang || token.escaped || !token.raw) return pre;
    const id = options.claimFence(lang, token.text.replace(/\n$/, ''), isMarkdownFenceClosed(token.raw));
    return id === undefined ? pre : pre.replace(/^<pre(?=[\s>])/, `<pre ${MARKDOWN_FENCE_ATTRIBUTE}='${id}'`);
  };
  const instance = new marked.Marked();
  if (mathOption) {
    instance.use({
      extensions: [
        mathExtension((token) => {
          if (!currentCachedKatex) {
            hadMathFallback = true;
            return escapeHtml(token.display ? `$$${token.tex}$$` : `$${token.tex}$`);
          }
          try {
            const mathml = currentCachedKatex.renderToString(token.tex, {
              output: 'mathml',
              throwOnError: false,
              trust: false,
              maxSize: 20,
              maxExpand: 1000,
              strict: 'ignore',
            });
            // hit-area-exempt: a block formula takes focus only to scroll; it is not a control.
            return `<span part='math' ${token.display ? "data-display='block' tabindex='0'" : "data-display='inline'"}>${mathml}</span>`;
          } catch {
            // throwOnError: false already handles a malformed-TeX render internally (KaTeX's own
            // inline error form); this catch only guards against an unexpected non-KaTeX failure,
            // e.g. a broken/incompatible peer version -- same literal fallback, no event fired.
            return escapeHtml(token.display ? `$$${token.tex}$$` : `$${token.tex}$`);
          }
        }, options.mathFilterOption),
      ],
    });
  }
  // A fresh renderer per parse (rather than a shared/cached one) so it
  // always closes over the *current* `linkTarget`/`headingOffset` — these
  // properties can change between renders, and marked's `.use()` otherwise
  // persists whatever renderer it was given for the lifetime of the
  // instance.
  instance.use({
    renderer: {
      heading(token) {
        const depth = Math.min(6, Math.max(1, token.depth + headingOffset));
        // Rendered through the plain textRenderer so markup never leaks into the slug -- an
        // inline <code>/<em> inside a heading collapses to plain text for slugging purposes.
        const label = this.parser.parseInline(token.tokens, this.parser.textRenderer) as string;
        const slug = currentSlugger.slug(label);
        currentHeadingTreeOut.push({ id: slug, label, level: depth });
        const idAttr = headingAnchorsOption && slug ? ` id='${escapeHtml(slug)}'` : '';
        return `<h${depth} part='heading'${idAttr}>${this.parser.parseInline(token.tokens)}</h${depth}>\n`;
      },
      paragraph(token) {
        return `<p part='paragraph'>${this.parser.parseInline(token.tokens)}</p>\n`;
      },
      list(token) {
        const ordered = token.ordered;
        const start = token.start;
        const allTaskItems = token.items.length > 0 && token.items.every(isTaskListItem);
        let body = '';
        for (const item of token.items) body += this.listitem(item);
        const tag = ordered ? 'ol' : 'ul';
        const startAttr = ordered && start !== 1 ? ` start='${start}'` : '';
        const listAttrs = !allTaskItems ? ` part='list'`
          : ordered ? ` part='list task-list'` : ` part='list task-list' role='list'`;
        return `<${tag}${listAttrs}${startAttr}>\n${body}</${tag}>\n`;
      },
      listitem(token) {
        const isTaskItem = token.task === true;
        const label = token.task === true
          ? taskItemCheckboxLabel(this, token.tokens)
          : null;
        taskItemCheckboxLabels.push(label);
        try {
          return isTaskItem
            ? `<li${token.checked === true ? ` part='task-item task-item-checked'` : ` part='task-item'`}>${this.parser.parse(token.tokens)}</li>\n`
            : `<li>${this.parser.parse(token.tokens)}</li>\n`;
        } finally {
          taskItemCheckboxLabels.pop();
        }
      },
      checkbox(token) {
        const label = taskItemCheckboxLabels.at(-1);
        const checked = token.checked ? ` checked=''` : '';
        const labelAttr = label ? ` aria-label='${escapeHtml(label)}'` : '';
        return `<input part='task-checkbox'${checked} disabled='' type='checkbox'${labelAttr}>`;
      },
      code(token) {
        const lang = (token.lang ?? '').trim().split(/\s+/)[0]!;
        const body = `${token.text.replace(/\n$/, '')}\n`;
        const text = token.escaped ? body : escapeHtml(body);
        if (highlightCodeOption && lang && body.length <= MARKDOWN_HIGHLIGHT_SOURCE_MAX) {
          const key = markdownHighlightKey(lang, body);
          const admitted = activeHighlightKeys.has(key) || activeHighlightKeys.size < HIGHLIGHT_CACHE_MAX;
          if (admitted) {
            activeHighlightKeys.add(key);
            const cached = getCached(key);
            if (cached !== undefined) return wrapCode(claimFence(cached, token, lang), token, lang);
            if (!failedHighlightKeys.has(key) && !currentPendingHighlightKeys.has(key)) {
              currentPendingHighlightKeys.add(key);
              currentPendingKeys.push({ key, lang, code: body });
            }
          }
        }
        const cls = lang ? ` class='language-${escapeHtml(lang)}'` : '';
        return wrapCode(claimFence(`<pre part='code-block' tabindex='0'><code${cls}>${text}</code></pre>\n`, token, lang), token, lang);
      },
      codespan(token) {
        // Mirrors marked's own default codespan() renderer's escaping exactly (it does not
        // pre-escape token.text itself) -- only the added part='inline-code' differs.
        return `<code part='inline-code'>${escapeHtml(token.text)}</code>`;
      },
      blockquote(token) {
        return `<blockquote part='blockquote'>\n${this.parser.parse(token.tokens)}</blockquote>\n`;
      },
      table(token) {
        // Built directly here (rather than delegating to the inherited
        // tablecell()) so a scope='col' can be added -- marked's own
        // default tablecell() never emits it, and without it a screen
        // reader can't reliably associate a data cell with its column
        // header beyond the simplest table.
        let headerRow = '';
        for (const cell of token.header) {
          const text = this.parser.parseInline(cell.tokens);
          const alignAttr = cell.align ? ` align='${cell.align}'` : '';
          headerRow += `<th scope='col'${alignAttr}>${text}</th>`;
        }
        let bodyRows = '';
        for (const row of token.rows) {
          let rowHtml = '';
          for (const cell of row) rowHtml += this.tablecell(cell);
          bodyRows += this.tablerow({ text: rowHtml });
        }
        const thead = `<thead>\n${this.tablerow({
          text: headerRow,
        })}</thead>\n`;
        const tbody = bodyRows ? `<tbody>${bodyRows}</tbody>\n` : '';
        return `<div part='table-wrapper' role='group' tabindex='0'><table part='table'>\n${thead}${tbody}</table></div>\n`;
      },
      link(token) {
        const text = this.parser.parseInline(token.tokens);
        const href = cleanHref(token.href);
        if (href === null) return text;
        // Scheme-validated the same way `<lr-button>`/`<lr-breadcrumb-item>` validate an authored
        // `href` before it ever reaches an `<a>` -- `javascript:`/`vbscript:`/etc. never survive to
        // become a clickable payload, regardless of `htmlMode`. `trusted` is the sole, documented
        // full bypass: it already skips the DOMPurify pass below in `renderMarkdownDocument()`, so
        // gating this check the same way keeps the two behaviors consistent instead of `trusted`
        // getting an unvalidated `href` while everything else downstream of it stays raw.
        // A configured `linkSchemes` narrows that allowlist further and, being an explicit opt-in,
        // applies under `trusted` too; a refused link renders its text, never an anchor.
        const safeHref = linkSchemesOption
          ? safeLinkHrefWithin(href, linkSchemesOption)
          : trustedHtmlOption ? href : safeLinkHref(href);
        if (safeHref === null) return text;
        const titleAttr = token.title ? ` title='${escapeHtml(token.title)}'` : '';
        const targetAttr = linkTarget ? ` target='${escapeHtml(linkTarget)}' rel='noopener noreferrer'` : '';
        return `<a part='link' href='${escapeHtml(safeHref)}'${titleAttr}${targetAttr}>${text}</a>`;
      },
      image(token) {
        // Mirrors marked's own default image() renderer (alt text
        // re-rendered through the plain textRenderer so nested emphasis/
        // strong/etc. inside the alt collapses to plain text, href run
        // through the same cleanHref() the link() override above uses)
        // with a part='img' added.
        const altText = this.parser.parseInline(token.tokens, this.parser.textRenderer);
        // `withoutImages` renders the alt text exactly as a refused `src` does below.
        if (withoutImagesOption) return escapeHtml(altText);
        const href = cleanHref(token.href);
        if (href === null) return escapeHtml(altText);
        // Same scheme allowlist rationale as link() above, using the media-src allowlist (which
        // also admits `data:` -- inline base64 images are ordinary, legitimate markdown content).
        const safeHref = trustedHtmlOption ? href : safeMediaSrcFor(urlOwner, href);
        if (safeHref === null) return escapeHtml(altText);
        const titleAttr = token.title ? ` title='${escapeHtml(token.title)}'` : '';
        return `<img part='img' src='${escapeHtml(safeHref)}' alt='${escapeHtml(altText)}'${titleAttr}>`;
      },
      html(token) {
        hasRawHtml = true;
        return escapeHtmlOption ? escapeHtml(token.text) : token.text;
      },
      text(token) {
        // Within an inline raw run (pre, code, kbd or script), marked marks text as escaped
        // and its default renderer emits it verbatim. Escape mode skips the sanitizer, so that
        // text must be escaped here, including across block boundaries with older peers. Returning
        // false keeps marked's default for every other token and for sanitize and trusted modes.
        if (escapeHtmlOption && token.escaped === true && !token.tokens) {
          return escapeMarkdownText(token.text);
        }
        return false;
      },
    } as MarkdownRendererOverrides,
  });
  // Both Markdown variants expose a shared configurable parser, but this function still creates a
  // fresh internal instance so its renderer closures always capture current component properties.
  // Apply the public parser's current defaults last: consumer hooks/extensions are meaningful,
  // and sanitization still runs over the resulting HTML in `renderMarkdownDocument()`.
  for (const configuration of options.markedConfigurations ?? []) {
    if (!configuration || typeof configuration !== 'object') continue;
    // A pristine `Marked#defaults` contains `renderer: null`, `hooks: null`, and similar reset
    // sentinels. Passing those through `.use()` after our renderer would erase the part-bearing
    // overrides above. Keep meaningful configured values (including `false`) and discard only
    // nullish defaults; once a consumer installs a real renderer/hook, that object survives.
    const configuredDefaults = Object.fromEntries(Object.entries(configuration).filter(([, value]) => value != null));
    if (Object.keys(configuredDefaults).length > 0) instance.use(configuredDefaults as never);
  }
  const capable = instance as MarkdownParserCapabilities;
  return {
    instance: capable,
    render(source, seed) {
      hadMathFallback = false;
      hasRawHtml = baseHasRawHtml;
      codeInvocations = 0;
      codeHasSourceTabs = false;
      taskItemCheckboxLabels.length = 0;
      if (seed) {
        if (seed.slugger !== undefined) currentSlugger = seed.slugger;
        if (seed.pendingKeys !== undefined) {
          currentPendingKeys = seed.pendingKeys;
          currentPendingHighlightKeys = new Set(seed.pendingKeys.map(({ key }) => key));
        }
        if (seed.headingTreeOut !== undefined) currentHeadingTreeOut = seed.headingTreeOut;
        if (seed.codeBlocksOut !== undefined) currentCodeBlocksOut = seed.codeBlocksOut;
        if (seed.codeBlockIndexOffset !== undefined) currentCodeBlockIndexOffset = seed.codeBlockIndexOffset;
        if (seed.rawContent !== undefined) {
          currentRawContent = seed.rawContent;
          probeCodeTabs = createTabProbe(currentRawContent, source);
        }
        if ('cachedKatex' in seed) currentCachedKatex = seed.cachedKatex ?? null;
        headerEnabled = options.codeBlockHeaderOption === true && Boolean(options.codeFrameNonce && currentCodeBlocksOut);
      }
      let html: string;
      let state: MarkdownLexicalState = { inLink: false, inRawBlock: false };
      if (seed) {
        const defaults = { ...instance.defaults, gfm, async: false };
        const lexer = new capable.Lexer(defaults);
        Object.assign(lexer.tokens.links, seed.links);
        Object.assign(lexer.state, seed.state);
        const tokens = lexer.lex(source);
        state = { inLink: lexer.state.inLink, inRawBlock: lexer.state.inRawBlock };
        if (instance.defaults['walkTokens']) capable.walkTokens(tokens, instance.defaults['walkTokens'] as never);
        html = capable.parser(tokens, defaults);
      } else html = instance.parse(source, { gfm, async: false });
      if (typeof html !== 'string') throw new TypeError('The Markdown parser returned non-string markup.');
      if (headerEnabled && currentRawContent !== undefined && options.tabSize !== undefined && codeHasSourceTabs) {
        restoreMarkdownCodeTabs(instance, { ...options, rawContent: currentRawContent, codeBlocksOut: currentCodeBlocksOut }, codeInvocations);
      }
      return { html, hadMathFallback, hasRawHtml, state };
    },
  };
}

/** Pairs ordinary parser code envelopes with original lines without a second document lex. */
function rawCodeTabProbe(raw: string, normalized: string, tabSize: number): (envelope: string | undefined) => boolean {
  let cursor = 0;
  let lines: Array<{ normalized: number; raw: number; end: number }> | undefined;
  return envelope => {
    if (!envelope) return true;
    const start = normalized.indexOf(envelope, cursor);
    if (start < 0) return true;
    cursor = start + envelope.length;
    if (!lines) {
      lines = []; let offset = 0;
      for (const match of raw.matchAll(/[^\r\n\u2028\u2029]*(?:\r\n|[\r\n\u2028\u2029]|$)/g)) {
        if (!match[0]) continue;
        lines.push({ normalized: offset, raw: match.index, end: match.index + match[0].length });
        offset += normalizeMarkdownLeadingTabs(match[0], tabSize).length;
      }
      if (offset !== normalized.length) return true;
    }
    const locate = (offset: number): number => {
      let low = 0, high = lines!.length;
      while (low + 1 < high) { const middle = (low + high) >>> 1; if (lines![middle]!.normalized <= offset) low = middle; else high = middle; }
      return low;
    };
    const first = lines[locate(start)], last = lines[locate(Math.max(start, cursor - 1))];
    return !first || !last || /^[\t ]*\t/m.test(raw.slice(first.raw, last.end));
  };
}

function restoreMarkdownCodeTabs(instance: LyraMarkedParser, options: ParseMarkdownOptions, invocations: number): void {
  const parser = instance as LyraMarkedParser & {
    lexer?: (source: string, options: Record<string, unknown>) => unknown;
    walkTokens?: (tokens: unknown[], visit: (token: { type?: string; text?: string }) => void) => unknown;
  };
  if (typeof parser.lexer !== 'function' || typeof parser.walkTokens !== 'function') return;
  try {
    const defaults: Record<string, unknown> = { ...instance.defaults, gfm: options.gfm, async: false };
    const hooks = defaults['hooks'] as { preprocess?: (source: string) => unknown; processAllTokens?: (tokens: unknown) => unknown } | undefined;
    const source = hooks?.preprocess ? hooks.preprocess(options.rawContent!) : options.rawContent!;
    if (typeof source !== 'string') return;
    let tokens = parser.lexer(source, defaults);
    if (hooks?.processAllTokens) tokens = hooks.processAllTokens(tokens);
    if (!Array.isArray(tokens)) return;
    const originals: string[] = [];
    parser.walkTokens(tokens, (token) => {
      if (token.type === 'code' && typeof token.text === 'string') originals.push(token.text.replace(/\n$/, ''));
    });
    if (originals.length !== invocations) return;
    for (const record of options.codeBlocksOut ?? []) {
      const candidate = originals[record.ordinal];
      if (candidate !== undefined && normalizeMarkdownLeadingTabs(candidate, options.tabSize!) === record.source) record.source = candidate;
    }
  } catch { /* A custom parser can decline source pairing; displayed text remains the safe source. */ }
}

// -- katex resolution state -------------------------------------------------------------------

/**
 * One variant's `katex` bookkeeping. Deliberately *per-variant* rather than one process-wide
 * singleton: each of `<lr-markdown>`/`<lr-markdown-core>` creates exactly one of these at its own
 * module scope. Sharing a single instance across both would also share `loadStarted`, so a
 * `<lr-markdown>` that started the load would suppress a `<lr-markdown-core>`'s own
 * re-render-on-resolve on the same page (and vice versa). The underlying `getKatex()` promise is
 * page-cached anyway, so two states cost one load.
 */
export interface MarkdownKatexState {
  /** The katex module to render this pass's math with, or `null` for the literal-TeX fallback
   *  (peer missing *or* still loading -- the fallback is the same either way). */
  getIfLoaded(): KatexApi | null;
  /** Whether the load has definitively finished with no peer available -- distinct from
   *  `getIfLoaded()` returning falsy, which also covers a load that's merely still in flight. Used
   *  only to decide whether a literal fallback should also report `lr-render-error`. */
  isConfirmedMissing(): boolean;
  /** Subscribes one instance to the shared page-wide `getKatex()` load and kicks that load off the
   *  first time math needs it. Reusing the same callback is idempotent, so repeated renders while
   *  the peer is pending do not produce duplicate completion work.
   *  `onResolved` runs after the module lands; the caller still guards its own liveness. */
  startLoad(onResolved: () => void): void;
}

const KATEX_OVERRIDE = Symbol.for('@aceshooting/lyra-ui/markdown-katex-override');

function readKatexOverride(): { present: boolean; value: KatexApi | null } {
  return Reflect.has(globalThis, KATEX_OVERRIDE)
    ? {
        present: true,
        value: Reflect.get(globalThis, KATEX_OVERRIDE) as KatexApi | null,
      }
    : { present: false, value: null };
}

export function createMarkdownKatexState(): MarkdownKatexState {
  // `undefined` means no load has been kicked off yet, `null` that one finished but the peer isn't
  // installed -- kept distinguishable from `loadStarted` so "in flight' and 'confirmed missing"
  // never collapse into the same falsy value.
  let resolved: KatexApi | null | undefined;
  let loadStarted = false;
  let notifying = false;
  const subscribers = new Set<() => void>();
  return {
    getIfLoaded() {
      const override = readKatexOverride();
      return override.present ? override.value : resolved ?? null;
    },
    isConfirmedMissing() {
      const override = readKatexOverride();
      return (override.present ? override.value : resolved) === null;
    },
    startLoad(onResolved) {
      if (readKatexOverride().present || resolved || notifying) return;
      subscribers.add(onResolved);
      if (loadStarted) return;
      loadStarted = true;
      void getKatex().then((katex) => {
        loadStarted = false;
        const changed = resolved !== katex;
        resolved = katex;
        const pending = [...subscribers];
        subscribers.clear();
        if (!changed) return;
        notifying = true;
        try {
          for (const subscriber of pending) subscriber();
        } finally {
          notifying = false;
        }
      });
    },
  };
}

// -- fenced-code highlighting -------------------------------------------------------------------

/**
 * Rewrites shiki's generated `<pre>`/`<code>` hast nodes so the highlighted output keeps the
 * markdown viewers' own `part="code-block"` hook and a `language-${lang}` class on `<code>` --
 * matching the plain-render output shape exactly, so existing consumer CSS targeting either keeps
 * working whether or not a given block ended up highlighted. A separate, purpose-built function
 * from `code-block-shared.ts`'s own `codeBlockLineTransformer` -- that one targets
 * `<lr-code-block>`'s `part="pre"`/`part="code"`/line-numbers contract, which doesn't apply here.
 */
function markdownCodeTransformer(lang: string): ShikiTransformer {
  return {
    name: 'lr-markdown-code-block',
    pre(node) {
      node.properties.part = ['code-block'];
      node.properties['tabindex'] = '0';
    },
    code(node) {
      const classValue = node.properties['class'];
      const classes = Array.isArray(classValue) ? classValue.map(String) : classValue ? [String(classValue)] : [];
      node.properties['class'] = [...classes, `language-${lang}`];
    },
  };
}

const SHIKI_COLOR = /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i;
const SHIKI_STYLE_TO_DATA: Readonly<Record<string, string>> = {
  color: 'data-lr-shiki-light',
  'background-color': 'data-lr-shiki-light-bg',
  '--shiki-light': 'data-lr-shiki-light',
  '--shiki-light-bg': 'data-lr-shiki-light-bg',
  '--shiki-dark': 'data-lr-shiki-dark',
  '--shiki-dark-bg': 'data-lr-shiki-dark-bg',
};
const SHIKI_DATA_TO_STYLE: Readonly<Record<string, string>> = Object.assign(Object.create(null) as Record<string, string>, {
  'data-lr-shiki-light': 'color',
  'data-lr-shiki-light-bg': 'background-color',
  'data-lr-shiki-dark': '--shiki-dark',
  'data-lr-shiki-dark-bg': '--shiki-dark-bg',
});

/**
 * Converts Shiki's generated inline palette into inert data before it shares a sanitizer pass
 * with authored Markdown HTML. Only literal hex theme colors survive; layout, resource, and other
 * declarations are discarded even if a future or compromised highlighter emits them.
 */
function encodeMarkdownHighlightStyles(markup: string): string {
  // Hex-escaped quotes: check:source-policy reads a literal quote inside a regex as a string.
  return markup.replace(/<[a-z][^<>]*>/gi, (openingTag) =>
    openingTag.replace(/\sstyle=([\x22\x27])(.*?)\1/gi, (_attribute, _quote: string, value: string) => {
      const attributes: string[] = [];
      for (const declaration of value.split(';')) {
        const separator = declaration.indexOf(':');
        if (separator < 0) continue;
        const property = declaration.slice(0, separator).trim().toLowerCase();
        const color = declaration.slice(separator + 1).trim();
        const dataAttribute = SHIKI_STYLE_TO_DATA[property];
        if (dataAttribute && SHIKI_COLOR.test(color)) attributes.push(`${dataAttribute}="${color}"`);
      }
      return attributes.length > 0 ? ` ${attributes.join(' ')}` : '';
    }),
  );
}

const SHIKI_HIGHLIGHT_SELECTOR = 'pre[part="code-block"], pre[part="code-block"] span';

/** Rehydrates only the inert, strict-color Shiki palette inside rendered code blocks via DOM APIs
 *  after DOMPurify has removed every style attribute. Operating on parsed elements rather than raw
 *  HTML strings ensures attribute values and text nodes can never be rewritten into live markup,
 *  and authored elements outside `[part="code-block"]` never gain inline styles. */
function restoreMarkdownHighlightStylesInRoot(root: DocumentFragment): boolean {
  let changed = false;
  for (const element of root.querySelectorAll(SHIKI_HIGHLIGHT_SELECTOR)) {
    if (!isHtmlElement(element)) continue;
    const attributes = element.attributes;
    for (let index = attributes.length - 1; index >= 0; index -= 1) {
      const attribute = attributes[index]!;
      const property = SHIKI_DATA_TO_STYLE[attribute.name];
      if (!property) continue;
      const color = attribute.value;
      if (!SHIKI_COLOR.test(color)) continue;
      element.removeAttribute(attribute.name);
      element.style.setProperty(property, color);
      changed = true;
    }
  }
  return changed;
}

/** SVG presentation attributes that can name an image or an external resource with `url(...)`. */
const SVG_RESOURCE_SELECTOR = [...SVG_URL_PRESENTATION_ATTRIBUTES].map((name) => `[${name}]`).join();
const MARKDOWN_IMAGE_MARKUP = new RegExp(
  `<(?:img|svg|image|feimage|input|source|video|audio|track|mglyph)\\b|\\b(?:background|${[...SVG_URL_PRESENTATION_ATTRIBUTES].join('|')})\\s*=`, 'i',
);

/**
 * `withoutImages` enforcement over the finished markup, whatever produced it (raw HTML in any mode,
 * or a consumer parser extension). Runs inside an inert `<template>`, so no image ever loads:
 * `<img>` and `<input type="image">` become their alt text (as a refused Markdown image does),
 * MathML `<mglyph>` too; `<picture>` sources and SVG `<image>`/`<feImage>` are removed, `<audio>` and
 * `<video>` lose their sources, tracks and poster, and the
 * `background` attribute and an SVG attribute that names an external resource are dropped, as is the
 * reference of any SVG element but a link to another file.
 */
function stripMarkdownImagesInRoot(root: DocumentFragment): boolean {
  const doc = root.ownerDocument;
  let changed = false;
  for (const element of root.querySelectorAll('img, input, mglyph')) {
    if (element.localName === 'input' && element.getAttribute('type')?.trim().toLowerCase() !== 'image') continue;
    element.replaceWith(doc.createTextNode(element.getAttribute('alt') ?? ''));
    changed = true;
  }
  for (const element of root.querySelectorAll('picture source, audio source, video source, track, image, feImage')) {
    element.remove();
    changed = true;
  }
  for (const element of root.querySelectorAll('audio[src], video[src], video[poster]')) {
    element.removeAttribute('src');
    element.removeAttribute('poster');
    changed = true;
  }
  for (const element of root.querySelectorAll('[background]')) {
    element.removeAttribute('background');
    changed = true;
  }
  for (const element of root.querySelectorAll(SVG_RESOURCE_SELECTOR)) {
    for (const name of element.getAttributeNames()) {
      if (!isUnsafeSvgPresentationValue(name, element.getAttribute(name)!)) continue;
      element.removeAttribute(name);
      changed = true;
    }
  }
  return dropOutsideSvgReferences(root) || changed;
}

const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';

/** Whether an address that stays as written is allowed. One that starts with white space the browser
 *  keeps is relative, whatever follows. */
const allowsWrittenHref = (href: string, allowed: ReadonlySet<string>): boolean => {
  const address = trimUrl(href);
  return safeLinkHrefWithin(/^\s/.test(address) ? `./${address}` : address, allowed) !== null;
};

/**
 * `linkSchemes` enforcement over the finished markup, whatever produced it (raw HTML in any mode,
 * or a consumer renderer or extension). Runs inside an inert `<template>`: an `<a>` (HTML or SVG)
 * whose `href`/`xlink:href` falls outside the allowlist is replaced by its own children, so its
 * text stays and no anchor survives; such an `<area>` is removed. A MathML element, which can be a
 * link itself, only loses the reference.
 */
function enforceMarkdownLinkSchemesInRoot(root: DocumentFragment, allowed: ReadonlySet<string>): boolean {
  let changed = false;
  for (const link of root.querySelectorAll('a, area')) {
    const hrefs = [link.getAttribute('href'), link.getAttributeNS(XLINK_NAMESPACE, 'href')];
    if (hrefs.every((href) => href === null || allowsWrittenHref(href, allowed))) continue;
    if (link.localName === 'area') link.remove();
    else link.replaceWith(...link.childNodes);
    changed = true;
  }
  for (const element of root.querySelectorAll('math, math *')) {
    for (const attribute of [...element.attributes]) {
      if (attribute.localName !== 'href' && attribute.name.toLowerCase() !== 'xlink:href') continue;
      if (element.localName === 'a' || allowsWrittenHref(attribute.value, allowed)) continue;
      element.removeAttributeNode(attribute);
      changed = true;
    }
  }
  return changed;
}

/** Applies the target policy to navigation elements authored as raw HTML. */
function enforceMarkdownAnchorRelGuardInRoot(root: DocumentFragment): boolean {
  let changed = false;
  for (const link of root.querySelectorAll('a[target],area[target],form[target]')) {
    const rel = resolveGuardedRel(link.getAttribute('rel'), 'target')!;
    if (rel === link.getAttribute('rel')) continue;
    link.setAttribute('rel', rel);
    changed = true;
  }
  return changed;
}

/**
 * Tokenizes one pending fenced block with an already-resolved highlighter and returns the exact
 * string to cache (trailing newline included, matching the plain `code()` renderer's own output).
 * `null` means "leave this key uncached" -- the caller records it in `failedHighlightKeys` so the
 * block keeps its plain fallback permanently rather than being rediscovered as pending forever.
 */
export function tokenizeMarkdownHighlight(
  hl: ShikiHighlighter,
  pending: PendingHighlight,
  grammarKey = normalizeShikiLanguage(pending.lang),
): string | null {
  const highlighted = highlightToHtml(hl, pending.code, grammarKey, [markdownCodeTransformer(pending.lang)]);
  return highlighted === null ? null : `${encodeMarkdownHighlightStyles(highlighted)}\n`;
}

// -- the render pipeline ------------------------------------------------------------------------

const markdownDepsLoadGenerations = new WeakMap<object, number>();

/**
 * `connectedCallback()`'s optional-peer load for both variants. A settled shared cache is always
 * adopted synchronously; {@link loadMarkdownDeps} / `preloadMarkdown()` is the sole eager-loading
 * API when a consumer wants the first instance to avoid the dynamic-import window.
 *
 * The (module-cached, page-lifetime) `loadMarkdownDeps()` promise can resolve after the instance
 * was removed from the DOM -- e.g. a markdown viewer inside a conditionally-rendered chat message
 * or a virtualized list. Without the `isConnected` guard, a detached instance would still have its
 * deps applied and a render scheduled that no one will ever see. A per-host connection generation
 * also invalidates the earlier subscription when the same instance reconnects before the shared
 * promise settles, so one settlement cannot apply twice to the current connection.
 */
export function beginMarkdownDepsLoad(
  host: object & { readonly isConnected: boolean },
  apply: (deps: MarkdownDeps) => void,
): void {
  const generation = (markdownDepsLoadGenerations.get(host) ?? 0) + 1;
  markdownDepsLoadGenerations.set(host, generation);
  const alreadyLoaded = getMarkdownDepsIfLoaded();
  if (alreadyLoaded) {
    apply(alreadyLoaded);
    return;
  }
  void loadMarkdownDeps().then((resolved) => {
    if (!host.isConnected || markdownDepsLoadGenerations.get(host) !== generation) return;
    apply(resolved);
  });
}

/** Every property whose change means the document has to be reparsed. */
export function markdownNeedsReparse(changed: Map<PropertyKey, unknown>): boolean {
  return (
    changed.has('content') ||
    changed.has('tabSize') ||
    changed.has('htmlMode') ||
    changed.has('withoutGfm') ||
    changed.has('withoutImages') ||
    changed.has('linkTarget') ||
    changed.has('linkSchemes') ||
    changed.has('headingOffset') ||
    changed.has('streaming') ||
    changed.has('headingAnchors') ||
    changed.has('math') || changed.has('mathFilter') ||
    changed.has('withoutSyntaxHighlighting') ||
    changed.has('languages') || changed.has('languageLoaders') ||
    changed.has('codeBlockHeader') || changed.has('streamingRender')
  );
}

/** Whether the *highlighting* configuration changed, invalidating in-flight work and the
 *  permanently-failed key set. */
export function markdownHighlightConfigChanged(changed: Map<PropertyKey, unknown>): boolean {
  return changed.has('withoutSyntaxHighlighting') || markdownLanguageSetChanged(changed) || changed.has('codeBlockHeader');
}

/** @internal Whether the *grammar set* changed, additionally invalidating already-highlighted output. */
export function markdownLanguageSetChanged(changed: Map<PropertyKey, unknown>): boolean {
  return changed.has('languages') || changed.has('languageLoaders');
}

/** The rendered outcome of one `renderMarkdownDocument()` pass. `headingTree` is non-`null`
 *  whenever the parse itself succeeded -- including the `fallback` produced by a missing
 *  `dompurify`, which still computed a real outline before refusing to render. */
type MarkdownRenderOutcome =
  | {
      status: 'fallback';
      error: unknown;
      headingTree: MarkdownHeadingItem[] | null;
    }
  | {
      status: 'rendered';
      html: string;
      fragment?: DocumentFragment;
      fragmentSignature?: string;
      headingTree: MarkdownHeadingItem[];
      /** A math token rendered its literal TeX fallback *and* the peer is confirmed missing --
       *  worth one `lr-render-error`. A fallback while the load is merely still in flight is the
       *  same one-microtask transient window every other optional peer here has, and reporting it
       *  would be a false positive. */
      mathFailed: boolean;
      pendingKeys: PendingHighlight[];
    };

export type { MarkdownHtmlMode, MarkdownStreamingRender };
export type {
  MarkdownFence, MarkdownFenceContent, MarkdownFenceRenderer, MarkdownFenceRenderers, MarkdownMathFilter,
} from '../../../internal/markdown-render-types.js';
export function normalizeMarkdownStreamingRender(value: unknown): MarkdownStreamingRender {
  return value === 'plain' ? 'plain' : 'progressive';
}

export function normalizeMarkdownHtmlMode(value: unknown): MarkdownHtmlMode {
  return value === 'escape' || value === 'trusted' ? value : 'sanitize';
}

interface RenderMarkdownOptions {
  /** This variant's own tag, for the peer-failure diagnostics below. */
  tag: 'lr-markdown' | 'lr-markdown-core';
  deps: MarkdownDeps;
  htmlMode: MarkdownHtmlMode;
  math: boolean;
  /** Renders every image as its alt text, after sanitization as well as in the parser. */
  withoutImages?: boolean;
  /** Parsed `linkSchemes` allowlist, enforced over the finished markup; `null` when unset. */
  linkSchemes?: ReadonlySet<string> | null;
  /** Keeps the sanitized DOM fragment directly when running in a browser document. */
  preferFragment?: boolean;
  /** The instance's own `parseMarkdown()` -- see `ParseMarkdownOptions` for what it resolves. */
  parse: (
    marked: MarkedModule,
    pendingKeys: PendingHighlight[],
    headingTreeOut: MarkdownHeadingItem[],
  ) => { html: string; hadMathFallback: boolean; hasRawHtml?: boolean };
  /** Runs immediately after a successful parse, before sanitization -- where each instance kicks
   *  off its variant's katex load. */
  onParsed: () => void;
  isKatexConfirmedMissing: () => boolean;
}

/**
 * Sanitize mode renders untrusted content inside the consumer's page, where a form submits to
 * that page's own origin with the viewer's credentials. Markdown never produces form controls, so
 * authored ones are removed (their text content stays) along with the attributes that retarget a
 * submission. `<input>` survives the policy only because GFM task items render a disabled checkbox;
 * `neutralizeMarkdownInputsInRoot()` removes every other input after sanitizing.
 */
const MARKDOWN_FORBIDDEN_FORM_TAGS = ['form', 'button', 'select', 'option', 'optgroup', 'datalist', 'textarea'];
const MARKDOWN_FORBIDDEN_FORM_ATTRIBUTES = [
  'form', 'formaction', 'formenctype', 'formmethod', 'formnovalidate', 'formtarget',
];
const MARKDOWN_FORBIDDEN_INTERACTIVE_TAGS = ['dialog', 'slot'];
const MARKDOWN_FORBIDDEN_INTERACTIVE_ATTRIBUTES = [
  'data-lr-fence-output',
  'popover',
  'popovertarget',
  'popovertargetaction',
  'command',
  'commandfor',
];

/** Keeps only inert checkboxes (the GFM task-item shape) among sanitized `<input>` elements. */
function neutralizeMarkdownInputsInRoot(root: DocumentFragment): boolean {
  const doc = root.ownerDocument;
  let changed = false;
  for (const input of root.querySelectorAll('input')) {
    const type = input.getAttribute('type')?.trim().toLowerCase();
    if (type === 'image') {
      // Same outcome as `withoutImages`: an image button reads as its alt text.
      input.replaceWith(doc.createTextNode(input.getAttribute('alt') ?? ''));
      changed = true;
    } else if (type !== 'checkbox') {
      input.remove();
      changed = true;
    } else if (!input.hasAttribute('disabled')) {
      input.setAttribute('disabled', '');
      changed = true;
    }
  }
  return changed;
}

export function markdownSanitizerPolicy(options: {
  htmlMode: MarkdownHtmlMode; math: boolean;
}): Record<string, unknown> | null {
  if (options.htmlMode !== 'sanitize') return null;
  return {
    ADD_ATTR: ['target'],
    FORBID_ATTR: [
      'style',
      'data-lr-code-chrome',
      ...MARKDOWN_FORBIDDEN_FORM_ATTRIBUTES,
      ...MARKDOWN_FORBIDDEN_INTERACTIVE_ATTRIBUTES,
    ],
    // An authored style element would apply to the whole shadow root: it could restyle or hide the
    // component's own chrome, overlay the page and fetch resources through CSS. Dialogs and slots
    // would escape the markdown container or project the host's own light DOM.
    FORBID_TAGS: [
      ...MARKDOWN_FORBIDDEN_FORM_TAGS,
      ...MARKDOWN_FORBIDDEN_INTERACTIVE_TAGS,
      'style',
    ],
    ...(options.math ? { ADD_TAGS: ['semantics', 'annotation'] } : {}),
  };
}

/**
 * The optional-peer load / parse / sanitize / fallback pipeline both variants run, returning what
 * changed rather than mutating the instance -- the caller owns every `@state` assignment and every
 * event, so this stays a pure function of its inputs.
 *
 * Rendering never ships unsanitized or broken markup silently: a missing/throwing `marked`, or a
 * missing/throwing `dompurify` in `sanitize` mode both fall back to plain text plus
 * `lr-render-error`.
 */
export function renderMarkdownDocument(options: RenderMarkdownOptions): MarkdownRenderOutcome {
  const { deps, tag } = options;
  if (!deps.marked) {
    // markdown-loader.ts already logged the specific import failure.
    return {
      status: 'fallback',
      error: new Error(`<${tag}> could not render: the "marked" peer dependency failed to load.`),
      headingTree: null,
    };
  }

  const pendingKeys: PendingHighlight[] = [];
  const headingTree: MarkdownHeadingItem[] = [];
  let rawHtml: string;
  let hadMathFallback: boolean;
  let hasRawHtml = true;
  try {
    const parsed = options.parse(deps.marked, pendingKeys, headingTree);
    rawHtml = parsed.html;
    hadMathFallback = parsed.hadMathFallback;
    hasRawHtml = parsed.hasRawHtml !== false;
  } catch (error) {
    return { status: 'fallback', error, headingTree: null };
  }
  options.onParsed();
  const mathFailed = hadMathFallback && options.isKatexConfirmedMissing();

  const policy = markdownSanitizerPolicy(options);
  const withoutImages = options.withoutImages ?? false;
  const linkSchemes = options.linkSchemes ?? null;
  if (policy === null) {
    // Shiki palette data is trusted output from Lyra's highlighter, not authored HTML. Restore its
    // strict color-only declarations in both escape and trusted modes as well as after DOMPurify.
    // `enforceMarkdownAnchorRelGuardInRoot` is this branch's only `rel`/`target` guard: it is the sole
    // pass a raw-HTML anchor authored under the `trusted` bypass ever reaches.
    return {
      status: 'rendered',
      html: finishMarkdownHtml(deps, null, rawHtml, hasRawHtml, withoutImages, linkSchemes),
      headingTree,
      mathFailed,
      pendingKeys,
    };
  }

  if (!deps.DOMPurify) {
    const error = new Error(
      `<${tag}> could not render: sanitize is enabled (the default) but the "dompurify" peer ` +
        'dependency failed to load — refusing to render unsanitized HTML. Install it with `pnpm add ' +
        'dompurify`, or set html-mode="trusted" to explicitly opt out of sanitization.',
    );
    warnMarkdownSanitizerUnavailable();
    return { status: 'fallback', error, headingTree };
  }

  let finished: MarkdownFinishedOutput;
  try {
    finished = finishMarkdownOutput(deps, policy, rawHtml, hasRawHtml, withoutImages, linkSchemes, options.preferFragment === true);
  } catch (error) {
    warnMarkdownSanitizerUnavailable();
    return { status: 'fallback', error, headingTree };
  }
  return {
    status: 'rendered',
    html: finished.html,
    ...(finished.fragment ? { fragment: finished.fragment, fragmentSignature: finished.fragmentSignature } : {}),
    headingTree,
    mathFailed,
    pendingKeys,
  };
}

type MarkdownFinishedOutput =
  | { html: string; fragment?: undefined; fragmentSignature?: undefined }
  | { html: ''; fragment: DocumentFragment; fragmentSignature: string };

function appendChildrenSig(parent: ParentNode, out: string[]): void {
  let text = '';
  for (let child = parent.firstChild; child; child = child.nextSibling) {
    if (child.nodeType === 3) {
      if (child.nodeValue) text += child.nodeValue;
      continue;
    }
    if (text) { out.push(`N3:${text.length}:${text}`); text = ''; }
    if (child.nodeType === 1) {
      const el = child as Element;
      const ns = String(el.namespaceURI);
      const attrs = el.attributes;
      out.push(`E${ns.length}:${ns}${el.localName.length}:${el.localName}#${attrs.length}:`);
      for (let i = 0; i < attrs.length; i += 1) {
        const a = attrs[i]!;
        const ans = String(a.namespaceURI);
        out.push(`${ans.length}:${ans}${a.localName.length}:${a.localName}=${a.value.length}:${a.value}`);
      }
      appendChildrenSig(el, out);
      if (el.localName === 'template' && ns === 'http://www.w3.org/1999/xhtml') {
        out.push('T');
        appendChildrenSig((el as HTMLTemplateElement).content, out);
        out.push('/');
      }
      out.push('/');
    } else {
      const data = String(child.nodeValue);
      out.push(`N${child.nodeType}:${data.length}:${data}`);
    }
  }
  if (text) out.push(`N3:${text.length}:${text}`);
}

function fragmentTreeSignature(root: DocumentFragment): string {
  const out: string[] = [];
  appendChildrenSig(root, out);
  return out.join('');
}

/** Applies the same sanitizer, Shiki palette restoration, and link guards to every render path. */
export function finishMarkdownHtml(
  deps: MarkdownDeps, policy: Record<string, unknown> | null, rawHtml: string, hasRawHtml = true, withoutImages = false,
  linkSchemes: ReadonlySet<string> | null = null,
): string {
  return finishMarkdownOutput(deps, policy, rawHtml, hasRawHtml, withoutImages, linkSchemes, false).html;
}

function finishMarkdownOutput(
  deps: MarkdownDeps, policy: Record<string, unknown> | null, rawHtml: string, hasRawHtml = true, withoutImages = false,
  linkSchemes: ReadonlySet<string> | null = null, preferFragment = false,
): MarkdownFinishedOutput {
  if (typeof rawHtml !== 'string') throw new TypeError('The Markdown parser returned non-string markup.');
  const hasDocument = typeof document !== 'undefined' && typeof document.createElement === 'function';
  if (policy === null) {
    return { html: postProcessMarkdownHtmlString(rawHtml, false, hasRawHtml, withoutImages, linkSchemes, hasDocument) };
  }
  if (!deps.DOMPurify) throw new Error('The HTML sanitizer is unavailable.');
  const mayNeedInputs = /<input\b/i.test(rawHtml);
  const mayNeedHighlights = /data-lr-shiki-/i.test(rawHtml);
  const mayNeedRelGuard = hasRawHtml && /target/i.test(rawHtml);
  const mayNeedLinkSchemes = linkSchemes !== null && /<(?:a|area|math)[\s/>]/i.test(rawHtml);
  const mayNeedStripImages = withoutImages && MARKDOWN_IMAGE_MARKUP.test(rawHtml);
  const useFragment = hasDocument && (preferFragment || mayNeedInputs || mayNeedHighlights || mayNeedRelGuard || mayNeedLinkSchemes || mayNeedStripImages);
  const sanitized = deps.DOMPurify.sanitize(rawHtml, useFragment ? { ...policy, RETURN_DOM_FRAGMENT: true } : policy);
  if (useFragment && typeof sanitized === 'object' && sanitized !== null && (sanitized as Partial<Node>).nodeType === 11) {
    const root = sanitized as DocumentFragment;
    if (mayNeedInputs) neutralizeMarkdownInputsInRoot(root);
    if (mayNeedHighlights) restoreMarkdownHighlightStylesInRoot(root);
    if (mayNeedRelGuard) enforceMarkdownAnchorRelGuardInRoot(root);
    if (mayNeedLinkSchemes && linkSchemes) enforceMarkdownLinkSchemesInRoot(root, linkSchemes);
    if (mayNeedStripImages) stripMarkdownImagesInRoot(root);
    if (preferFragment) return { html: '', fragment: root, fragmentSignature: fragmentTreeSignature(root) };
    const template = document.createElement('template');
    template.content.appendChild(root);
    return { html: template.innerHTML };
  }
  if (typeof sanitized !== 'string') throw new TypeError('The HTML sanitizer returned non-string markup.');
  return { html: postProcessMarkdownHtmlString(sanitized, true, hasRawHtml, withoutImages, linkSchemes, hasDocument) };
}

function postProcessMarkdownHtmlString(
  result: string,
  sanitized: boolean,
  hasRawHtml: boolean,
  withoutImages: boolean,
  linkSchemes: ReadonlySet<string> | null,
  hasDocument: boolean,
): string {
  const needInputs = sanitized && /<input\b/i.test(result);
  const needHighlights = /data-lr-shiki-/i.test(result);
  const needRelGuard = hasRawHtml && /target/i.test(result);
  const needLinkSchemes = linkSchemes !== null && /<(?:a|area|math)[\s/>]/i.test(result);
  const needStripImages = withoutImages && MARKDOWN_IMAGE_MARKUP.test(result);
  if (!needInputs && !needHighlights && !needRelGuard && !needLinkSchemes && !needStripImages) {
    return result;
  }
  if (!hasDocument) {
    if (needInputs || needRelGuard || needLinkSchemes || needStripImages) {
      throw new Error('Markdown HTML post-processing requires a document.');
    }
    // Fail closed without a DOM parser: keep data-lr-shiki-* inert instead of rewriting HTML via regex.
    return result;
  }
  const template = document.createElement('template');
  template.innerHTML = result;
  const root = template.content;
  let changed = false;
  if (needInputs && neutralizeMarkdownInputsInRoot(root)) changed = true;
  if (needHighlights && restoreMarkdownHighlightStylesInRoot(root)) changed = true;
  if (needRelGuard && enforceMarkdownAnchorRelGuardInRoot(root)) changed = true;
  if (needLinkSchemes && linkSchemes && enforceMarkdownLinkSchemesInRoot(root, linkSchemes)) changed = true;
  if (needStripImages && stripMarkdownImagesInRoot(root)) changed = true;
  return changed ? template.innerHTML : result;
}

/** The `lr-render-error` payload for a permanently-missing `katex` peer while `math` is set. */
export function markdownMathPeerError(tag: 'lr-markdown' | 'lr-markdown-core'): Error {
  return new Error(
    `<${tag}> needs the optional peer dependency \`katex\` to render math (the \`math\` property is set) — install it with \`pnpm add katex\`.`,
  );
}

/** Mirrors "the document is not final" onto the host as `aria-busy`, so assistive technology knows
 *  the rendered output is still resolving (peers loading, or `streaming` still on). */
export function applyMarkdownAriaBusy(host: Element, busy: boolean): void {
  if (busy) host.setAttribute('aria-busy', 'true');
  else host.removeAttribute('aria-busy');
}

// -- rendering ------------------------------------------------------------------------------------

const nativeElementGetAttribute =
  typeof Element === 'undefined' ? undefined : Element.prototype.getAttribute;

/** The address of a composed-path entry that is a link, in HTML, SVG or MathML, and `null` for any
 * other one. The captured native call brand-checks foreign and adopted elements, so a hostile or
 * structural lookalike is rejected without trusting candidate-owned realm metadata. */
export function markdownLinkHref(target: unknown): string | null {
  if ((typeof target !== 'object' && typeof target !== 'function') || target === null) return null;
  if (!nativeElementGetAttribute) return null;
  try {
    nativeElementGetAttribute.call(target as Element, 'data-lr-brand-probe');
    return markupLinkHref(target as Element);
  } catch {
    return null;
  }
}

/** The `href` of the rendered link a click landed on, when `internal-link-prefix` claims it --
 *  `null` for every other click, including one on an ordinary external link.
 *
 *  Compared against the raw `href` *attribute*, not the `.href` IDL property: the property is
 *  always browser-resolved to an absolute URL (e.g. "https://example.com/docs") even for a
 *  relative/prefixed path, which would never match a relative `internal-link-prefix`. */
export function internalLinkHrefFrom(e: MouseEvent, prefix: string): string | null {
  if (!prefix || e.defaultPrevented || e.button > 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return null;
  for (const target of e.composedPath()) {
    const href = markdownLinkHref(target);
    if (href !== null) return href.startsWith(prefix) ? href : null;
  }
  return null;
}

/** Resolves the shared accessible name without baking locale into parsed HTML. */
export function markdownTableRegionLabel(localize: (key: string) => string): string {
  return localize('markdownTableRegion');
}

const MARKDOWN_TABLE_WRAPPER_SELECTOR = '[part="table-wrapper"][role="group"]';

/** Whether `root` holds at least one wrapper {@link labelMarkdownTableWrappers} would name. */
export function markdownHasTableWrappers(root: ParentNode | null): boolean {
  return root?.nodeType === 1 && (root as Element).matches(MARKDOWN_TABLE_WRAPPER_SELECTOR) || root?.querySelector(MARKDOWN_TABLE_WRAPPER_SELECTOR) != null;
}

/** Whether `root` holds a table no pass has named yet. */
export function markdownHasUnlabeledTable(root: ParentNode): boolean {
  const selector = `${MARKDOWN_TABLE_WRAPPER_SELECTOR}:not([aria-label])`;
  return root.nodeType === 1 && (root as Element).matches(selector) || root.querySelector(selector) !== null;
}

/** Names only the exact styled wrapper whose group role allows an accessible name. A function
 *  label receives each wrapper's 1-based position and the wrapper count under `root`, so several
 *  tables can carry their own identity. */
export function labelMarkdownTableWrappers(
  root: ParentNode | null,
  label: string | ((index: number, total: number) => string),
): void {
  if (!root) return;
  const wrappers = [...(root?.nodeType === 1 && (root as Element).matches(MARKDOWN_TABLE_WRAPPER_SELECTOR) ? [root as Element] : []), ...root.querySelectorAll<HTMLElement>(MARKDOWN_TABLE_WRAPPER_SELECTOR)];
  wrappers.forEach((wrapper, index) => {
    const name = typeof label === 'string' ? label : label(index + 1, wrappers.length);
    if (wrapper.getAttribute('aria-label') !== name) wrapper.setAttribute('aria-label', name);
  });
}

interface MarkdownContentOptions {
  fallbackSegments?: readonly MarkdownFallbackSegment[] | null;
  /** The Markdown source -- also the plain-text fallback rendering when `renderedHtml` is `null`. */
  content: string;
  /** Whether the rendered document passed through DOMPurify. Unsanitized content gets an explicit
   *  paint-containment boundary in the shared stylesheet. */
  sanitized: boolean;
  /** Sanitized (or deliberately unsanitized) HTML, or `null` for the plain-text fallback: peers
   *  still loading, or a render attempt just fell back after a failure. The two states look
   *  identical on purpose -- a consumer distinguishes them via `lr-render-error`. */
  renderedHtml: string | null;
  /** Sanitized DOM fragment committed directly in browser builds to avoid string re-parsing. */
  renderedFragment?: DocumentFragment | null;
  /** Independently sanitized settled groups and the unsettled end: rendered through `view`, or as
   *  plain text in `tail` when it cannot be. */
  progressive?: {
    blocks: readonly { html: string }[];
    renderBlocks?: typeof progressiveMarkdownBlocks;
    revision?: number;
    changedFrom?: number;
    view?: MarkdownLiveView;
    tail: string | null;
  } | null;
  /** The host's own `aria-label`, forwarded to the element that actually owns `role="document"` --
   *  a host `aria-label` doesn't reach shadow internals on its own. */
  hostAriaLabel: string | null;
  /** Whether the host's *resolved* `--lr-color-*` palette is a dark scheme. Shiki's dual-theme
   *  output carries its light colors as plain inline `color`/`background-color` and its dark ones
   *  in `--shiki-dark`/`--shiki-dark-bg`; the stylesheet's `[data-dark-theme='true']` rule is what
   *  swaps them, so without this flag every highlighted block paints light on a dark page. */
  isDarkTheme: boolean;
  onClick: (e: MouseEvent) => void;
  /** `DocumentAnchorTarget`'s `renderAnchorLiveRegion()` output. */
  liveRegion: unknown;
  /** A CSS length (e.g. `"20rem"`); once set, `[part="content"]` scrolls internally past this
   *  height instead of growing the page. Invalid values are ignored. */
  maxHeight: string;
}

/** The rendered tree both variants produce: one `[part="content"]` wrapper plus the anchor-target
 *  live region. Only non-empty content is focusable -- an empty document is not a scrollable region
 *  worth a tab stop. */
export function renderMarkdownContent(options: MarkdownContentOptions): TemplateResult {
  const isFallback = !options.progressive && options.renderedHtml === null && !options.renderedFragment;
  const tail = options.progressive?.tail;
  const sanitizedMaxHeight = sanitizeCssLength(options.maxHeight);
  // Flush on purpose, and kept away from formatters. While [part='content'] shows the plain-text
  // fallback it is white-space: pre-wrap (markdown.styles.ts), so template text between the tags
  // and the binding would render: a blank first line, an indented first line and a blank last
  // line. The fallback must show exactly `content`. The template carries no whitespace outside
  // the tags either, so a host that inherits a preserving white-space value renders none of it.
  // hit-area-exempt: a document-sized reading and scroll region, not an icon-sized control.
  // prettier-ignore
  return html`<div
        part="content"
        role="document"
        tabindex=${options.content.trim() ? '0' : nothing}
        aria-label=${normalizeLabel(options.hostAriaLabel) ?? nothing}
        ?data-fallback=${isFallback}
        ?data-unsanitized=${!options.sanitized}
        data-dark-theme=${options.isDarkTheme ? 'true' : nothing}
        style=${styleMap(sanitizedMaxHeight ? { '--lr-markdown-max-height': sanitizedMaxHeight } : {})}
        @click=${options.onClick}
      >${options.progressive
        ? html`${options.progressive.renderBlocks
            ? options.progressive.renderBlocks(options.progressive.blocks, options.progressive.revision ?? 0, options.progressive.changedFrom ?? 0, options.progressive.view)
            : options.progressive.blocks.map((block) => unsafeHTML(block.html))}${!tail ? nothing
            : html`<div part="streaming-tail">${streamingTailText(tail)}</div>`}`
        : isFallback ? options.fallbackSegments?.map((segment) => segment.kind === 'prose' ? streamingTailText(segment.text)
          : segment.kind === 'block' ? html`<span class="fallback-code">${streamingTailText(segment.text)}</span>`
          : html`<span class="fallback-inline-code">${streamingTailText(segment.text)}</span>`) ?? streamingTailText(options.content)
        : options.renderedFragment ?? unsafeHTML(options.renderedHtml)}</div>${options.liveRegion}`;
}
