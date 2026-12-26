import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import type { PropertyDeclaration, PropertyValues, TemplateResult } from 'lit';
import { resolveIsDarkTheme } from '../../../internal/shiki/dark-theme.js';
import { normalizeShikiLanguage, type ShikiLanguageSource } from '../../../internal/shiki/core.js';
import { property, state } from 'lit/decorators.js';
import { blankNumberConverter } from '../../../internal/converters.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { parseLinkSchemes } from '../../../internal/safe-url.js';
import {
  DocumentAnchorTargetBase,
  type LyraAnchorTargetEventMap,
} from '../../../internal/anchor-target-base.js';
import { observeTextSelection } from '../../../internal/text-selection-observer.js';
import type { IncrementalTextQuoteScope, TextQuoteScope } from '../../../internal/text-quote.js';
import type { TextQuoteIndex } from '../../../internal/text-quote-index.js';
import type {
  ResolvedHighlightRange,
  HighlightHandle,
} from '../../../internal/text-highlights.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import type { Slugger } from '../../../internal/slugger.js';
import type { LyraClipboardWriteSuccess, LyraClipboardWriteFailure } from '../../../internal/clipboard.js';
import type { MarkdownCodeHeaderController } from './markdown-code-header.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { MarkdownFallbackCodeScanner } from './markdown-fallback-code.js';
import {
  MARKDOWN_CODE_HEADER_MAX,
  markdownFenceLanguages,
  matchMarkdownFenceLine,
  sanitizeCodeLanguageLabel,
  type MarkdownCodeBlockRecord,
} from './markdown-fence.js';
import type { MarkdownFenceController } from './markdown-fence-controller.js';
import type { MarkdownFenceRenderers, MarkdownMathFilter } from '../../../internal/markdown-render-types.js';
import type {
  LyraAnchor,
  LyraAnchorKind,
} from '../../../internal/document-anchors.js';
import type {
  LyraMarkedParser,
  MarkdownDeps,
  MarkedModule,
} from './markdown-loader.js';
import type { MarkdownProgressiveSession, MarkdownProgressiveStats, MarkdownTail } from './markdown-progressive.js';
import type { MarkdownLiveView } from './markdown-live-blocks.js';
import {
  addFailedHighlightKey,
  applyMarkdownAriaBusy,
  beginMarkdownDepsLoad,
  clearCachedHighlights,
  getCachedHighlight,
  HIGHLIGHT_CACHE_MAX,
  internalLinkHrefFrom,
  markdownAnchorFromTarget,
  markdownTableRegionLabel,
  markdownHasTableWrappers,
  markdownHasUnlabeledTable,
  labelMarkdownTableWrappers,
  markdownHighlightConfigChanged,
  markdownMathPeerError,
  markdownNeedsReparse,
  MarkdownOwnedAnimationFrameController,
  MarkdownParserController,
  normalizeMarkdownHtmlMode,
  normalizeMarkdownStreamingRender,
  createMarkdownRenderContext,
  finishMarkdownHtml,
  markdownSanitizerPolicy,
  type ParseMarkdownOptions,
  normalizeMarkdownLeadingTabs,
  parseMarkdownDocument,
  processPendingHighlights,
  renderMarkdownContent,
  renderMarkdownDocument,
  setCachedHighlight,
  type MarkdownHeadingItem,
  type MarkdownHtmlMode,
  type MarkdownKatexState,
  type MarkdownStreamingRender,
  type PendingHighlight,
} from './markdown-shared.js';
import { deepActiveElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_codeRegion, LYRA_DEFAULT_codeRegionIndexed, LYRA_DEFAULT_codeRegionWithLanguage, LYRA_DEFAULT_codeRegionWithLanguageIndexed, LYRA_DEFAULT_copyCode, LYRA_DEFAULT_copyCodeIndexed, LYRA_DEFAULT_markdownTableRegionIndexed } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_copiedToClipboard, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_markdownTableRegion } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

type MarkdownProgressiveRuntime = typeof import('./markdown-progressive-runtime.js');
type MarkdownQuoteRuntime = typeof import('./markdown-quote-runtime.js');
type MarkdownCodeHeaderModule = typeof import('./markdown-code-header.js');
type MarkdownFenceControllerModule = typeof import('./markdown-fence-controller.js');

const defaultRuntimeLoaders = {
  progressive: (): Promise<MarkdownProgressiveRuntime> => import('./markdown-progressive-runtime.js'),
  quote: (): Promise<MarkdownQuoteRuntime> => import('./markdown-quote-runtime.js'),
  codeHeader: (): Promise<MarkdownCodeHeaderModule> => import('./markdown-code-header.js'),
  fenceController: (): Promise<MarkdownFenceControllerModule> => import('./markdown-fence-controller.js'),
};
let runtimeLoaders = defaultRuntimeLoaders;
let progressiveRuntime: MarkdownProgressiveRuntime | undefined;
let progressiveRuntimeLoad: Promise<MarkdownProgressiveRuntime> | undefined;
let quoteRuntime: MarkdownQuoteRuntime | undefined;
let quoteRuntimeLoad: Promise<MarkdownQuoteRuntime> | undefined;
let codeHeaderModule: MarkdownCodeHeaderModule | undefined;
let codeHeaderModuleLoad: Promise<MarkdownCodeHeaderModule> | undefined;
let fenceControllerModule: MarkdownFenceControllerModule | undefined;
let fenceControllerModuleLoad: Promise<MarkdownFenceControllerModule> | undefined;

/** @internal Resets cached lazy runtime modules and optionally overrides dynamic loaders for tests. */
export function setMarkdownRuntimeLoadersForTest(overrides?: Partial<typeof defaultRuntimeLoaders>): void {
  progressiveRuntime = undefined;
  progressiveRuntimeLoad = undefined;
  quoteRuntime = undefined;
  quoteRuntimeLoad = undefined;
  codeHeaderModule = undefined;
  codeHeaderModuleLoad = undefined;
  fenceControllerModule = undefined;
  fenceControllerModuleLoad = undefined;
  runtimeLoaders = overrides ? { ...defaultRuntimeLoaders, ...overrides } : defaultRuntimeLoaders;
}

interface MarkdownTextQuoteEntry {
  readonly root: Element;
  readonly locale: string;
  scope: TextQuoteScope;
  index?: TextQuoteIndex;
  mappingDirty: boolean;
}

function loadProgressiveRuntime(): Promise<MarkdownProgressiveRuntime> {
  progressiveRuntimeLoad ??= runtimeLoaders.progressive().then(
    (module) => (progressiveRuntime = module),
    (error: unknown) => { progressiveRuntimeLoad = undefined; throw error; },
  );
  return progressiveRuntimeLoad;
}

function loadQuoteRuntime(): Promise<MarkdownQuoteRuntime> {
  quoteRuntimeLoad ??= runtimeLoaders.quote().then(
    (module) => (quoteRuntime = module),
    (error: unknown) => { quoteRuntimeLoad = undefined; throw error; },
  );
  return quoteRuntimeLoad;
}

function loadCodeHeaderModule(): Promise<MarkdownCodeHeaderModule> {
  codeHeaderModuleLoad ??= runtimeLoaders.codeHeader().then(
    (module) => (codeHeaderModule = module),
    (error: unknown) => { codeHeaderModuleLoad = undefined; throw error; },
  );
  return codeHeaderModuleLoad;
}

function loadFenceControllerModule(): Promise<MarkdownFenceControllerModule> {
  fenceControllerModuleLoad ??= runtimeLoaders.fenceController().then(
    (module) => (fenceControllerModule = module),
    (error: unknown) => { fenceControllerModuleLoad = undefined; throw error; },
  );
  return fenceControllerModuleLoad;
}


/** Per-tag parser state shared by the full and core Markdown elements. */
export interface MarkdownVariantContext {
  readonly tag: 'lr-markdown' | 'lr-markdown-core';
  readonly connectedInstances: Set<MarkdownRuntimeBase>;
  readonly sharedParser: MarkdownParserController;
  readonly katexState: MarkdownKatexState;
}

export function createMarkdownVariantContext(
  tag: MarkdownVariantContext['tag'],
  katexState: MarkdownKatexState
): MarkdownVariantContext {
  return {
    tag,
    connectedInstances: new Set(),
    sharedParser: new MarkdownParserController(),
    katexState,
  };
}

/** One more frame between two previews of the unsettled end for this many characters of it. */
const PREVIEW_UNITS_PER_FRAME = 2048;
const PREVIEW_WAIT_MAX = 60;
const HIGHLIGHT_FAILURE_WARNING_KEY = 'lyra-markdown-highlight-failed';
const HIGHLIGHT_FAILURE_WARNING =
  '<lr-markdown>/<lr-markdown-core>: Syntax highlighting could not complete. Code is rendered as plain text.';

function keyboardHighlightIdFrom(
  ranges: readonly ResolvedHighlightRange[],
  event: MouseEvent
): string | null {
  const coordinateLess =
    event.clientX === 0 &&
    event.clientY === 0 &&
    event.screenX === 0 &&
    event.screenY === 0;
  // A keyboard-originated activation carries no pointing-device coordinates. Some engines retain
  // a nonzero click count for it, so recognize both the conventional detail=0 and coordinate-less
  // forms rather than treating keyboard activation as an ordinary off-highlight click.
  if (event.detail !== 0 && !coordinateLess) return null;
  const anchor = event.composedPath().find(
    (target): target is HTMLAnchorElement => markdownAnchorFromTarget(target) !== undefined,
  );
  if (!anchor) return null;
  for (let index = ranges.length - 1; index >= 0; index--) {
    const range = ranges[index]!;
    if (range.range.intersectsNode(anchor)) return range.id;
  }
  return null;
}

// Deliberately not tagged internal. This is the event
// map of LyraMarkdownRuntimeElement, the un-exported base the public MarkdownRuntimeBase extends;
// stripping it would leave that public class's inherited addEventListener overloads naming a type
// absent from the shipped .d.ts, breaking the package's own build (surfaced as
// `error TS2304: Cannot find name 'MarkdownRuntimeEventMap'` in a consumer's declaration check).
export interface MarkdownRuntimeEventMap extends LyraAnchorTargetEventMap {
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-link-activate': CustomEvent<{ href: string }>;
  'lr-content-settled': CustomEvent<null>;
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
}

/** Markdown behavior while a Markdown source is still arriving. */
export type MarkdownStreamingRenderMode = MarkdownStreamingRender;

// The Lyra-prefixed owner is intentional: the default-string slice generator attributes helper
// lookups in this `.class.ts` module to its sole Lyra class, and both concrete Markdown tags inherit
// that generated slice through the runtime base below.
class LyraMarkdownRuntimeElement extends LyraElement<MarkdownRuntimeEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    codeRegion: LYRA_DEFAULT_codeRegion,
    codeRegionIndexed: LYRA_DEFAULT_codeRegionIndexed,
    codeRegionWithLanguage: LYRA_DEFAULT_codeRegionWithLanguage,
    codeRegionWithLanguageIndexed: LYRA_DEFAULT_codeRegionWithLanguageIndexed,
    copiedToClipboard: LYRA_DEFAULT_copiedToClipboard,
    copyCode: LYRA_DEFAULT_copyCode,
    copyCodeIndexed: LYRA_DEFAULT_copyCodeIndexed,
    copyFailed: LYRA_DEFAULT_copyFailed,
    markdownTableRegion: LYRA_DEFAULT_markdownTableRegion,
    markdownTableRegionIndexed: LYRA_DEFAULT_markdownTableRegionIndexed,
  };
  // GENERATED DEFAULT-STRING SLICE: END
}

// Deliberately not tagged internal. MarkdownRuntimeBase's
// own tokenizePendingHighlight abstract method returns Promise<MarkdownHighlightAttempt>.
/** `undefined` means an async attempt became stale; `null` means the current attempt cannot be
 * highlighted; a string is cacheable highlighted HTML. */
export type MarkdownHighlightAttempt = string | null | undefined;

const sharedHighlightCache = new Map<string, string>();
const liveMarkdownInstances = new Set<MarkdownRuntimeBase>();
const highlightGrammarIds = new WeakMap<object, number>();
let nextHighlightGrammarId = 1;
function highlightGrammarKey(languages: object | undefined, key: string): string {
  if (!languages) return `default:${key}`;
  let id = highlightGrammarIds.get(languages);
  if (id === undefined) { id = nextHighlightGrammarId++; highlightGrammarIds.set(languages, id); }
  return `${id}:${key}`;
}

// Deliberately not tagged internal -- lr-markdown and
// lr-markdown-core publicly extend this class, so stripping it would leave both concrete classes'
// extends clauses naming a type absent from the shipped .d.ts, breaking the package's own build.
/**
 * Peer-neutral implementation shared by both Markdown tags. It owns the common reactive fields
 * and render lifecycle. Concrete tags own source and grammar configuration, with the full language
 * table loaded only from the full variant.
 */
export abstract class MarkdownRuntimeBase extends DocumentAnchorTargetBase(
  LyraMarkdownRuntimeElement
) {
  abstract content: string;
  abstract languages?: Readonly<Record<string, ShikiLanguageSource>>;

  /** Tab-stop width used when converting tabs in leading indentation to spaces before parsing.
   *  Defaults to `4`; non-finite values fall back to that default and finite values are truncated
   *  and clamped to `[1, 32]` before use. This does not change tabs inside ordinary text or the
   *  separate `--lr-code-block-tab-size` used to display rendered code. */
  @property({ attribute: 'tab-size', converter: blankNumberConverter(4) }) tabSize = 4;

  /** How authored raw HTML is handled: sanitized through DOMPurify (default), escaped as visible
   * text, or deliberately trusted. Sanitize mode also removes authored form controls and the
   * attributes that retarget a submission, keeping only disabled checkboxes among inputs, so
   * untrusted content cannot submit a request to the page's origin. In escape mode, a consumer `renderer.text` or `renderer.html`
   * override replaces the escaping and is the consumer's responsibility. Independently of this,
   * every markdown-native link/image `href`/`src` is always scheme-validated
   * (`http:`/`https:`/`blob:`/`mailto:`, plus `data:` for images) unless `htmlMode` is `trusted`
   * -- a rejected scheme drops the anchor/image, rendering only its text/alt content. The scheme
   * allowlist still admits any http(s), relative or `data:` image; set `withoutImages` for untrusted
   * content that must not load images at all. */
  @property({ attribute: 'html-mode' }) htmlMode: MarkdownHtmlMode =
    'sanitize';

  /** Disables GitHub-flavored Markdown (tables, strikethrough, autolinks, task lists). */
  @property({ type: Boolean, attribute: 'without-gfm' }) withoutGfm = false;

  /** Untrusted-content switch for every `htmlMode`: renders each image as its alt text, exactly as
   *  a refused `src` is rendered, so displaying the document never loads an image element.
   *  It covers Markdown images and, after sanitization, raw HTML: `<img>` and
   *  `<input type="image">` become their alt text, `<picture>` sources and SVG `<image>`/`<feImage>`
   *  are removed, MathML `<mglyph>` becomes its alt text, `<audio>` and `<video>` lose their sources,
   *  tracks and `poster`, a table its `background`, and an SVG shape any attribute that names an
   *  external resource. In `sanitize` mode authored `<style>` elements
   *  are removed too; `trusted` mode does not inspect authored CSS. Set it for language-model output
   *  or other content that should not trigger requests to arbitrary URLs. */
  @property({ type: Boolean, attribute: 'without-images' }) withoutImages = false;

  /** `target` applied to every rendered `<a>`, with `rel="noopener
   *  noreferrer"` always added alongside it whenever a `target` is emitted.
   *  `'_blank'` (the default) emits `target="_blank"`. Set to `null`
   *  (or the empty string, e.g. via the `link-target=""` attribute) to omit
   *  `target`/`rel` entirely, so rendered links open in the same tab. */
  @property({ attribute: 'link-target' }) linkTarget: string | null =
    '_blank';

  /** Narrows which link destinations may become anchors: a space- or comma-separated list of
   *  `http`, `https`, `blob`, `mailto` and `relative` (a URL with no scheme of its own: a path,
   *  query, fragment or scheme-relative `//host` URL), e.g. `link-schemes="https"`. Unset (the
   *  default) keeps the standard allowlist. Tokens are case-insensitive and may end in `:`; any
   *  other token is ignored, so this can only narrow that allowlist, never widen it, and a list with
   *  no recognised token (including the empty string) allows no link at all. A refused link fails
   *  closed: it renders as its plain text, never as an anchor. When set, it applies in every
   *  `htmlMode` (`trusted` included) to Markdown links, autolinks and, after sanitization, raw HTML
   *  `<a>`/`<area>` elements and MathML references. Images are governed separately by `withoutImages`. */
  @property({ attribute: 'link-schemes' }) linkSchemes?: string;

  /** When set, a rendered link whose `href` starts with this prefix is
   *  treated as internal — its click is intercepted and reported via
   *  `lr-link-activate` instead of navigating. Empty (the default) means
   *  every link is treated as external. */
  @property({ attribute: 'internal-link-prefix' }) internalLinkPrefix =
    '';

  /** Added to every rendered heading's source `token.depth` before emitting
   *  `<h${depth}>` — e.g. `heading-offset="2"` renders a source `#` as
   *  `<h3>` and a source `##` as `<h4>`. The result is clamped to `[1, 6]`
   *  (a source `######` with a positive offset stays at `<h6>` rather than
   *  overflowing past the HTML heading levels; the floor at `1` is
   *  defensive, since this property is meant to be additive-only). `0`
   *  (the default) emits plain `<h${token.depth}>`. */
  @property({ converter: blankNumberConverter(0), attribute: 'heading-offset' })
  headingOffset = 0;

  /** Signals that `content` is still arriving incrementally. The default progressive mode
   *  renders Markdown as it arrives; plain mode keeps the accumulated source as text;
   *  the host remains `aria-busy="true"` so assistive technology knows the rendered document is
   *  not final.
   *  Reflects for styling either tag through its `[streaming]` attribute. */
  @property({ type: Boolean, reflect: true }) streaming = false;

  /** How content is displayed while `streaming` is true. `progressive` (the default)
   * renders Markdown as it arrives: finished top-level blocks keep their nodes, the unfinished end
   * shows as the Markdown it is becoming, and an open fenced block as unhighlighted code. A long
   * unfinished block is rendered again less often the longer it gets. `plain` keeps the accumulated
   * source as plain text. Once `streaming` becomes false the complete document is parsed, including
   * cross-block reference links. */
  @property({ attribute: 'streaming-render' })
  streamingRender: MarkdownStreamingRenderMode = 'progressive';

  /** Adds a language label and source-copy button to the first 200 non-empty built-in code blocks.
   * Custom code renderers and pre-escaped code bypass the header. Sanitize mode always strips
   * authored style elements; trusted mode has no guarantee against authored visual copy deception. */
  @property({ type: Boolean, attribute: 'code-block-header' })
  codeBlockHeader = false;

  /** Syntax highlighting admits the first 100 distinct language/code pairs per document and
   *  blocks of at most 8,192 UTF-16 code units (including their terminal newline). Later or larger
   *  blocks remain readable plain code. The shared page cache holds at most 100 entries / 2 MiB.
   *  Output evicted by the byte budget stays plain until the highlighting configuration changes.
   *  Turns off syntax highlighting of fenced code blocks, keeping plain output even when `shiki`
   *  is installed. Unset (the default), eligible fenced blocks are upgraded from plain `<pre><code>`
   *  through Shiki when a grammar is available. The full tag can use the default loader; the core
   *  tag requires a matching entry in its map. Plain streaming defers highlighting until
   *  completion; progressive mode highlights settled blocks. */
  @property({ type: Boolean, attribute: 'without-syntax-highlighting' })
  withoutSyntaxHighlighting = false;

  /** Stamps a computed slug as `id` on every rendered heading. `getHeadingTree()` computes the
   *  same slugs regardless of this property -- it only controls whether the `id` attribute is
   *  emitted into the rendered DOM. `false` (the default) emits no heading `id`.
   *
   *  When `htmlMode` is `sanitize` (the default), a slug whose *value* collides with a real
   *  `document` property name (e.g. a heading literally titled "Title", "Location", or "Forms"
   *  slugs to `title`/`location`/`forms`) has its `id` silently stripped by DOMPurify's DOM-
   *  clobbering protection (`SANITIZE_DOM`) -- `getHeadingTree()` still reports that heading's slug
   *  either way, but `scrollToAnchor({ kind: 'fragment', id })` still resolves it correctly even
   *  without a DOM `id` present, via its own position-based fallback lookup. */
  @property({ type: Boolean, attribute: 'heading-anchors' })
  headingAnchors = false;

  /** Renders `$...$`/`$$...$$` TeX via the optional `katex` peer, as MathML. An inline `$` opens
   *  only before a non-space and not after a digit or a cased letter, and closes only after a
   *  non-space when no digit follows, so prose such as `$500 and $200` or `10$ et 20$` stays text;
   *  `\$` escapes a literal dollar. `false` (the default)
   *  renders `$...$` literally, unparsed. */
  @property({ type: Boolean }) math = false;

  /** With `math`, decides for each `$...$` and `$$...$$` span whether it is a formula. Return `false`
   *  to keep the source text, for example for shell variables (`$HOME/$USER`), which no delimiter rule
   *  can tell from TeX. Must be synchronous and side-effect-free; a filter that throws accepts the
   *  span. Keep the function stable: assigning another one parses the document again. */
  @property({ attribute: false }) mathFilter?: MarkdownMathFilter;

  /** A CSS length (e.g. `"20rem"`); once set, the rendered document scrolls internally past this
   * height instead of growing the page. Invalid values are ignored. */
  @property({ attribute: 'max-height' }) maxHeight = '';

  /** Renders fenced code blocks of the given languages your own way, for example
   *  `{ mermaid: createDiagramFenceRenderer() }`. Keys match the fence's language as written, then in
   *  lower case. Each renderer receives the untrusted `language` and `source`, whether the fence is
   *  `closed`, and the `host` element. It returns a template or node, or `nothing`, `null` or
   *  `undefined` to keep the ordinary code block; the code block also shows while a returned promise
   *  is pending and when the renderer fails, which fires `lr-render-error`. It applies anywhere in the
   *  document, lists and quotes included, to the first 200 matching fences. A fence still arriving in a
   *  stream shows as code until it settles.
   *
   *  The output is your trusted code: it is not sanitized, so never insert `source` as HTML. It renders in
   *  its own shadow root and is kept, not rebuilt, while other content changes. Define the map once:
   *  a new function for a language runs again for every matching fence. Unset (the default), every fence
   *  is a code block. */
  @property({ attribute: false }) fenceRenderers?: MarkdownFenceRenderers;

  /** Anchor kinds resolved by both concrete Markdown tags. */
  override readonly anchorKinds: readonly LyraAnchorKind[] = [
    'fragment',
    'text-quote',
  ];

  protected abstract get markdownVariant(): MarkdownVariantContext;

  /** Effective grammar identities used to keep shared highlighted output scoped to its inputs. */
  protected get highlightLanguageSources(): Readonly<Record<string, ShikiLanguageSource>> | undefined {
    return this.languages;
  }

  /** Performs only the variant-specific Shiki loading/tokenization step. */
  protected abstract tokenizePendingHighlight(
    pending: PendingHighlight,
    languages: Readonly<Record<string, ShikiLanguageSource>> | undefined,
    isCurrent: () => boolean
  ): Promise<MarkdownHighlightAttempt>;

  /** Pre-warms Shiki and the grammar for a fenced language seen while streaming without rendering tokens. */
  protected abstract warmStreamingLanguage(lang: string): void;

  @state() private renderedHtml: string | null = null;
  @state() private renderedBlocks: Array<{ id: string; html: string }> = [];
  /** The unsettled end while it can only show as text; otherwise `liveView` holds it, rendered. */
  @state() private streamingTail: string | null = null;
  private readonly liveView: MarkdownLiveView = { provisional: null, touched: [], reset: false, provisionalStart: null };
  private provisionalCode: readonly MarkdownCodeBlockRecord[] = [];
  /** What the shown preview was rendered from, and the frames an updated one still waits. */
  private preview?: { source: string; end: number; frames: number };
  private provisionalCodeRevision = 0;
  private previewWaiting = false;
  private previewing = false;
  private progressiveRendering = false;
  @state() private progressiveRevision = 0;
  private progressiveChangedFrom = 0;
  @state() private isDarkTheme = false;
  private fenceLanguages = '';

  private readonly boundLocalize = this.localize.bind(this);
  private tableRegionLabel: string | undefined;
  private tableRegionStrings: unknown;
  /** Localized names by ordinal, so a further table does not localize them all again; entry 0 is
   *  the pattern and locale they were made from. */
  private tableRegionNames: string[] = [];
  private hasTableWrappers = false;
  private readonly fallbackCode = new MarkdownFallbackCodeScanner();
  private deps?: MarkdownDeps;
  private readonly parser = new MarkdownParserController();
  private headingTree: MarkdownHeadingItem[] = [];
  private highlightHandle?: HighlightHandle;
  private textQuoteIndexCache?: MarkdownTextQuoteEntry;
  private quoteRuntimePending?: Promise<unknown>;
  private progressiveRuntimePending?: Promise<unknown>;
  private codeHeaderPending?: Promise<unknown>;
  private fencesPending?: Promise<unknown>;
  private fencesLoadFailed = false;
  private markdownSelectionCleanup?: () => void;
  private instanceNonce?: string;
  private untypedUpdateGeneration = 0;
  private textQuoteLocale?: string;
  private markdownTextScopeBuilds = 0;
  private resolvedHighlightRanges: ResolvedHighlightRange[] = [];
  private mathFailureReported = false;
  private readonly highlightCache = sharedHighlightCache;
  private completedHighlights = new Map<string, string>();
  /** Highlighted output the latest render read. The next highlight pass keeps it available, because
   *  the results of that pass can push it out of the page-wide cache. */
  private usedHighlights = new Map<string, string>();
  private highlightToken = 0;
  private streamingRenderRaf?: number;
  private readonly streamingRenderFrames =
    new MarkdownOwnedAnimationFrameController();
  private failedHighlightKeys = new Set<string>();
  private inFlightHighlightKeys = new Map<string, number>();
  private warmedStreamingLanguages = new Set<string>();
  private progressiveSession?: MarkdownProgressiveSession;
  private progressiveAdopted = false;
  private progressiveRebuild = false;
  private progressiveInputGeneration = 0;
  private rememberedFocus?: { node: HTMLElement; index: number; selector: string };
  private codeHeader?: MarkdownCodeHeaderController;
  private fences?: MarkdownFenceController;
  private codeBlocks: MarkdownCodeBlockRecord[] = [];
  private renderGeneration = 0;

  private readonly handleKatexResolved = (): void => {
    if (!this.isConnected) return;
    if (this.progressiveSession && this.streaming) {
      this.progressiveSession.invalidateMath();
      this.preview = undefined;
      this.scheduleStreamingRender();
    } else this.renderMarkdown();
  };

  constructor() {
    super();
    new ThemeWatcher(this, () => this.refreshTheme());
  }

  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: PropertyDeclaration): void {
    if (name === undefined) this.untypedUpdateGeneration++;
    super.requestUpdate(name, oldValue, options);
  }

  private ensureInstanceNonce(): string {
    if (!this.instanceNonce) {
      const values = new Uint32Array(4);
      if (typeof globalThis.crypto?.getRandomValues === 'function') globalThis.crypto.getRandomValues(values);
      else for (let i = 0; i < values.length; i++) values[i] = Math.floor(Math.random() * 0x100000000);
      this.instanceNonce = Array.from(values, (value) => value.toString(16).padStart(8, '0')).join('');
    }
    return this.instanceNonce;
  }

  // @renderController MarkdownCodeHeaderController
  private createCodeHeaderController(mod: MarkdownCodeHeaderModule): MarkdownCodeHeaderController {
    const host = this;
    const controller = new mod.MarkdownCodeHeaderController(this, {
      nonce: () => this.ensureInstanceNonce(),
      isEnabled: () => this.codeBlockHeader,
      getChangedRoots: () => this.changedMarkdownRoots(),
      contentVersion: () => this.progressiveSession ? this.progressiveRevision + this.provisionalCodeRevision : this.renderedHtml,
      getContentRoot: () => this.contentRoot(),
      // Read per call, so a `localize` replaced on the element later is honoured.
      get localize() { return host.localize.bind(host); },
      formatIndex: (index) => getNumberFormat(this.effectiveLocale).format(index),
      buildHeader: (frame, language) => mod.renderMarkdownCodeHeader(frame, language),
      emit: (name, detail) => {
        if (name === 'lr-copy') this.emit('lr-copy', detail as LyraClipboardWriteSuccess);
        else this.emit('lr-copy-error', detail as LyraClipboardWriteFailure);
      },
      getLocale: () => this.effectiveLocale,
      getStrings: () => this.strings,
      getLocalizationGeneration: () => this.untypedUpdateGeneration,
    });
    if (this.progressiveSession) {
      controller.setBlocks(this.progressiveSession.records);
      if (this.provisionalCode.length) controller.setProvisional(this.progressiveSession.records.length, this.provisionalCode);
    } else if (this.codeBlocks.length) {
      controller.setBlocks(this.codeBlocks);
    }
    return controller;
  }

  private ensureCodeHeader(): void {
    if (!this.codeBlockHeader || this.codeHeader) return;
    if (codeHeaderModule) {
      this.codeHeader = this.createCodeHeaderController(codeHeaderModule);
      return;
    }
    this.codeHeaderPending ??= loadCodeHeaderModule().then((mod) => {
      this.codeHeaderPending = undefined;
      if (!this.codeBlockHeader || this.codeHeader) return;
      this.codeHeader = this.createCodeHeaderController(mod);
      if (this.isConnected) this.requestUpdate();
    }, () => {
      this.codeHeaderPending = undefined;
    });
  }

  private createFenceController(mod: MarkdownFenceControllerModule): MarkdownFenceController {
    const controller = new mod.MarkdownFenceController(this, {
      nonce: () => this.ensureInstanceNonce(),
      getChangedRoots: () => this.changedMarkdownRoots(),
      contentVersion: () => this.progressiveSession ? this.progressiveRevision : this.renderedHtml,
      getContentRoot: () => this.contentRoot() as HTMLElement | null,
      changed: (deferred) => {
        if (this.textQuoteIndexCache) this.textQuoteIndexCache.mappingDirty = true;
        if (deferred && this.isConnected) this.emit('lr-content-settled', null);
      },
      failed: (error) => this.reportRenderError(error),
      hasHeldMarkup: () => Boolean(this.progressiveSession?.hasHeldMarkup),
    });
    controller.setRenderers(this.fenceRenderers);
    return controller;
  }

  private ensureFences(): void {
    if (!this.fenceLanguages || this.fences || this.fencesLoadFailed) return;
    if (fenceControllerModule) {
      this.fences = this.createFenceController(fenceControllerModule);
      return;
    }
    this.fencesPending ??= loadFenceControllerModule().then((mod) => {
      this.fencesPending = undefined;
      if (!this.fenceLanguages || this.fences) return;
      this.fences = this.createFenceController(mod);
      if (!this.isConnected || !this.deps) return;
      if (this.streaming && normalizeMarkdownStreamingRender(this.streamingRender) === 'progressive') {
        this.progressiveRebuild = Boolean(this.progressiveSession);
        this.scheduleStreamingRender();
      } else {
        this.renderMarkdown();
      }
    }, (error: unknown) => {
      this.fencesPending = undefined;
      this.fencesLoadFailed = true;
      if (!this.isConnected) return;
      this.reportRenderError(error);
      if (this.deps) this.renderMarkdown();
    });
  }

  private ensureProgressiveRuntime(): MarkdownProgressiveRuntime | undefined {
    if (progressiveRuntime) return progressiveRuntime;
    this.progressiveRuntimePending ??= loadProgressiveRuntime().then(() => {
      this.progressiveRuntimePending = undefined;
      if (this.isConnected && this.deps && this.streaming && normalizeMarkdownStreamingRender(this.streamingRender) === 'progressive') {
        this.scheduleStreamingRender();
      }
    }, () => {
      this.progressiveRuntimePending = undefined;
    });
    return undefined;
  }

  private ensureQuoteRuntime(): MarkdownQuoteRuntime | undefined {
    if (quoteRuntime) return quoteRuntime;
    this.quoteRuntimePending ??= loadQuoteRuntime().then(() => {
      this.quoteRuntimePending = undefined;
      if (this.isConnected && this.highlights.length > 0) this.repaintHighlights();
    }, () => {
      this.quoteRuntimePending = undefined;
    });
    return undefined;
  }

  /** This instance's configurable parser, once the optional parser peer is available. */
  get marked(): LyraMarkedParser | undefined {
    return this.parser.get(this.deps?.marked);
  }

  /** Recomputes Shiki palette selection after an imperative theme change. */
  refreshTheme(): void {
    this.isDarkTheme = resolveIsDarkTheme(this);
  }

  private readonly teardown = new DeferredTeardown(() => this.releaseHighlightState());
  private repaintAfterConnect = false;
  private connectedRenderInputs?: readonly unknown[];

  private renderInputSnapshot(): readonly unknown[] {
    return [
      this.content,
      this.fenceLanguages,
      this.streaming,
      this.streamingRender,
      this.htmlMode,
      this.withoutGfm,
      this.withoutImages,
      this.math,
      this.mathFilter,
      this.headingOffset,
      this.headingAnchors,
      this.linkTarget,
      this.tabSize,
      this.codeBlockHeader,
      this.linkSchemes,
      this.withoutSyntaxHighlighting,
      this.isDarkTheme,
      this.highlightLanguageSources,
      this.marked,
    ];
  }

  private matchesConnectedRenderInputs(snapshot: readonly unknown[]): boolean {
    const current = this.renderInputSnapshot();
    for (let i = 0; i < current.length; i++) {
      if (!Object.is(current[i], snapshot[i])) return false;
    }
    return true;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    liveMarkdownInstances.add(this);
    this.markdownVariant.connectedInstances.add(this);
    if (this.hasUpdated) {
      this.refreshTheme();
      const contentRoot = this.contentRoot();
      if (contentRoot) this.bindTextSelection(contentRoot);
    }
    this.repaintAfterConnect = this.hasUpdated && this.highlights.length > 0;
    if (this.repaintAfterConnect) {
      this.textQuoteIndexCache = undefined;
      this.requestUpdate();
    }
    const moved = this.teardown.cancel();
    this.fencesLoadFailed = false;
    // willUpdate() finds no difference any more, so carry the change to it.
    if (this.syncFenceRenderers()) this.fenceLanguagesPending = true;
    if (this.codeBlockHeader) this.ensureCodeHeader();
    if (this.streaming && normalizeMarkdownStreamingRender(this.streamingRender) === 'progressive') {
      this.ensureProgressiveRuntime();
    }
    beginMarkdownDepsLoad(this, (resolved) => {
      const retained = moved && this.deps === resolved;
      this.deps = resolved;
      if (retained) {
        if (this.progressiveSession && this.streaming) this.scheduleStreamingRender();
        return;
      }
      this.renderMarkdown();
      if (!this.hasUpdated) this.connectedRenderInputs = this.renderInputSnapshot();
      // A failed/missing peer can leave renderedHtml at the same fallback value. The dependency
      // settlement still changes aria-busy, so it must independently schedule an update.
      this.requestUpdate();
    });
  }

  override disconnectedCallback(): void {
    this.markdownVariant.connectedInstances.delete(this);
    super.disconnectedCallback();
    this.rememberedFocus = undefined;
    this.cancelStreamingRender();
    this.cancelHighlightRepaint();
    this.teardown.schedule();
  }

  private releaseHighlightState(): void {
    this.rememberedFocus = undefined;
    this.connectedRenderInputs = undefined;
    this.highlightToken++;
    this.completedHighlights = new Map();
    this.usedHighlights = new Map();
    this.failedHighlightKeys.clear();
    this.warmedStreamingLanguages.clear();
    this.codeBlocks = [];
    this.resolvedHighlightRanges = [];
    this.highlightHandle?.release();
    this.highlightHandle = undefined;
    this.textQuoteIndexCache = undefined;
    this.quoteScope?.builder.disconnect(); this.quoteScope = undefined;
    this.cancelHighlightRepaint();
    this.fallbackCode.reset();
    if (!this.isConnected) {
      this.progressiveSession = undefined;
      this.progressiveAdopted = false;
      this.progressiveRebuild = false;
      this.progressiveChangedFrom = 0;
      this.renderedBlocks.length = 0;
      this.inFlightHighlightKeys.clear();
      this.codeHeader?.setBlocks([]);
      this.fences?.reset();
      liveMarkdownInstances.delete(this);
      if (liveMarkdownInstances.size === 0) clearCachedHighlights(sharedHighlightCache);
    }
  }

  override adoptedCallback(): void {
    this.teardown.cancel();
    this.releaseHighlightState();
    super.adoptedCallback();
    this.codeHeader?.hostAdopted();
    this.cancelStreamingRender();
    if (this.isConnected && this.streaming && this.progressiveSession) this.scheduleStreamingRender();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    const contentRoot = this.renderRoot.querySelector('[part="content"]');
    if (contentRoot && this.isConnected) {
      (
        this as unknown as { bindTextSelection(root: Element): void }
      ).bindTextSelection(contentRoot);
    }
  }

  protected override bindTextSelection(contentRoot: Element): void {
    this.unbindTextSelection();
    this.markdownSelectionCleanup = observeTextSelection(
      this,
      contentRoot,
      (range, text, rects) => {
        if (quoteRuntime) {
          const anchor = this.computeSelectionAnchor(range, text);
          this.emit('lr-text-select', { text, anchor, rects });
          return;
        }
        const snapshot = range.cloneRange();
        void loadQuoteRuntime().then(
          () => {
            if (!this.isConnected || this.contentRoot() !== contentRoot) return;
            const anchor = this.computeSelectionAnchor(snapshot, text);
            this.emit('lr-text-select', { text, anchor, rects });
          },
          () => {
            if (this.isConnected) this.emit('lr-text-select', { text, anchor: null, rects });
          },
        );
      },
      () => this.selectionShadowRoots(contentRoot),
    );
  }

  protected override unbindTextSelection(): void {
    this.markdownSelectionCleanup?.();
    this.markdownSelectionCleanup = undefined;
    super.unbindTextSelection();
  }

  private fenceLanguagesPending = false;

  private syncFenceRenderers(): boolean {
    const next = markdownFenceLanguages(this.fenceRenderers);
    const changed = next !== this.fenceLanguages;
    this.fenceLanguages = next;
    this.fences?.setRenderers(this.fenceRenderers);
    if (next) this.ensureFences();
    return changed;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.seedFirstRenderState(() => this.refreshTheme());
    if (this.codeBlockHeader) this.ensureCodeHeader();
    const active = shadowFocusTarget(this) as HTMLElement | null;
    const selector = '[part~="code-block"], [part~="table-wrapper"]';
    if (active?.matches(selector)) {
      this.rememberedFocus = { node: active, index: [...this.renderRoot.querySelectorAll(selector)].indexOf(active), selector };
    }
    if (this.hasUpdated && changed.has('math')) this.mathFailureReported = false;
    // Not for every streamed token: a missing chunk would be requested again for each.
    if (changed.has('fenceRenderers') || (!this.streaming && (changed.has('content') || changed.has('streaming')))) this.fencesLoadFailed = false;
    const fenceLanguagesChanged = (changed.has('fenceRenderers') && this.syncFenceRenderers()) || this.fenceLanguagesPending;
    this.fenceLanguagesPending = false;
    const connectedInputs = this.connectedRenderInputs;
    this.connectedRenderInputs = undefined;
    if (!this.hasUpdated && connectedInputs && this.matchesConnectedRenderInputs(connectedInputs)) return;
    if (!this.deps || (!fenceLanguagesChanged && !markdownNeedsReparse(changed))) return;
    const progressive = normalizeMarkdownStreamingRender(this.streamingRender) === 'progressive';
    const configurationChanged = fenceLanguagesChanged || [...changed.keys()].some((key) =>
      key !== 'content' && key !== 'streaming' && markdownNeedsReparse(new Map([[key, undefined]])));
    if (markdownHighlightConfigChanged(changed) || (!progressive ? changed.has('content') || changed.has('streaming') : changed.has('content') && !changed.has('streaming') && !this.streaming)) this.highlightToken++;
    if (markdownHighlightConfigChanged(changed)) {
      this.failedHighlightKeys.clear();
      this.completedHighlights = new Map();
      this.usedHighlights = new Map();
      this.warmedStreamingLanguages.clear();
    }
    if (!progressive) this.resetProgressiveMarkdown();
    else if (configurationChanged) this.progressiveRebuild = true;
    if (changed.has('content')) this.progressiveInputGeneration++;
    if (this.streaming) {
      if (this.progressiveAdopted) { this.progressiveSession?.resume(); this.progressiveAdopted = false; }
      this.progressiveSession?.update(this.content ?? '');
      if (this.progressiveSession) this.syncProgressiveMarkdown(this.progressiveSession);
      if (progressive) {
        this.ensureProgressiveRuntime();
        this.scheduleStreamingRender();
      } else {
        this.cancelStreamingRender();
        this.renderMarkdown();
      }
    } else {
      this.cancelStreamingRender();
      if (changed.has('content') && !changed.has('streaming') || configurationChanged) this.resetProgressiveMarkdown();
      this.renderingDuringUpdate = true;
      try { this.renderMarkdown(); }
      finally { this.renderingDuringUpdate = false; }
    }
  }

  private cancelStreamingRender(): void {
    const handle = this.streamingRenderRaf;
    this.streamingRenderRaf = undefined;
    if (!this.streamingRenderFrames.cancel() && handle !== undefined) {
      this.ownerDocument.defaultView?.cancelAnimationFrame(handle);
    }
  }

  private scheduleStreamingRender(): void {
    if (this.streamingRenderRaf !== undefined) return;
    const view = this.ownerDocument.defaultView;
    if (!view) {
      if (this.isConnected) this.runStreamingFrame();
      return;
    }
    const handle = this.streamingRenderFrames.request(view, () => {
      this.streamingRenderRaf = undefined;
      if (this.isConnected && this.ownerDocument.defaultView === view)
        this.runStreamingFrame();
    });
    if (handle === undefined) {
      if (this.isConnected) this.runStreamingFrame();
    } else if (this.streamingRenderFrames.handle === handle) {
      this.streamingRenderRaf = handle;
    }
  }

  private runStreamingFrame(): void {
    this.renderProgressiveMarkdown();
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    await super.getUpdateComplete();
    const generation = this.progressiveInputGeneration;
    const remaining = (this.content?.length ?? 0) - (this.progressiveSession?.end ?? 0);
    const cap = Math.ceil(Math.max(0, remaining) / 65_536) + 2 + Math.min(PREVIEW_WAIT_MAX, Math.floor(remaining / PREVIEW_UNITS_PER_FRAME));
    let frames = 0;
    for (let round = 0; round < cap + 6; round++) {
      const pending = [
        this.progressiveRuntimePending,
        this.quoteRuntimePending,
        this.codeHeaderPending,
        this.fencesPending,
      ].filter((item): item is Promise<unknown> => item !== undefined);
      if (pending.length > 0) {
        await Promise.allSettled(pending);
        await super.getUpdateComplete();
        continue;
      }
      if (frames < cap && this.streamingRenderRaf !== undefined) {
        frames++;
        await this.streamingRenderFrames.settled;
        await super.getUpdateComplete();
        if (generation !== this.progressiveInputGeneration) break;
        continue;
      }
      break;
    }
    return super.getUpdateComplete();
  }

  /** What the latest render changed, as the roots its followers have to look at. */
  private changedMarkdownRoots(): readonly ParentNode[] {
    const root = this.contentRoot();
    if (!root) return [];
    return this.progressiveRendering && this.isConnected && !this.liveView.reset ? this.liveView.touched : [root];
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    applyMarkdownAriaBusy(this, !this.deps || this.streaming);
    // Resolve the table label only while the rendered document actually holds a wrapper: a
    // table-free document under a `lang` with no registered catalog would otherwise raise the
    // dev-mode locale-fallback warning on every update. Wrappers arrive only through the rendered
    // HTML/blocks, so the (cheap) existence probe reruns only when those change.
    const renderedChanged = changed.has('renderedHtml') || changed.has('renderedBlocks') || changed.has('progressiveRevision') || changed.has('livePreview');
    const changedRoots = renderedChanged ? this.changedMarkdownRoots() : [];
    if (renderedChanged) this.hasTableWrappers = changedRoots.includes(this.contentRoot()!)
      ? markdownHasTableWrappers(this.contentRoot())
      : this.hasTableWrappers || changedRoots.some(root => markdownHasTableWrappers(root));
    if (!this.hasTableWrappers) {
      this.tableRegionLabel = undefined;
    } else {
      const tableLabel = markdownTableRegionLabel(this.boundLocalize);
      // Ordinals depend on every table in the document, so the whole content root is relabeled,
      // but only when the label text changed or a changed root actually holds a table.
      const labelKey = `${tableLabel}\n${this.effectiveLocale}`;
      const tablesChanged = renderedChanged && (this.liveView.reset || changedRoots.some(root => markdownHasUnlabeledTable(root)));
      if (tablesChanged || labelKey !== this.tableRegionLabel || this.strings !== this.tableRegionStrings) {
        this.tableRegionLabel = labelKey;
        this.tableRegionStrings = this.strings;
        labelMarkdownTableWrappers(this.contentRoot(), (index, total) => {
          if (total === 1) return tableLabel;
          if (index === 1) {
            const key = `${this.localize('markdownTableRegionIndexed', undefined, { index: '' })}\n${this.effectiveLocale}`;
            if (key !== this.tableRegionNames[0]) this.tableRegionNames = [key];
          }
          return this.tableRegionNames[index] ??= this.localize('markdownTableRegionIndexed', undefined, { index: getNumberFormat(this.effectiveLocale).format(index) });
        });
      }
    }
    const remembered = this.rememberedFocus;
    this.rememberedFocus = undefined;
    if (remembered && !remembered.node.isConnected) {
      const active = deepActiveElementIn(this.ownerDocument);
      if (!active || active === this.ownerDocument.body || active === this.ownerDocument.documentElement) {
        const target = this.renderRoot.querySelectorAll<HTMLElement>(remembered.selector)[remembered.index];
        if (target) (target.hidden ? this.contentRoot() as HTMLElement : target).focus({ preventScroll: true });
        // A closing fence removes the open-fence preview one update before the settled block that
        // replaces it is committed; keep the target pending while the stream can still commit it.
        else if (this.streaming) this.rememberedFocus = remembered;
      }
    }
    const locale = this.effectiveLocale;
    const localeChanged = this.textQuoteLocale !== undefined && this.textQuoteLocale !== locale;
    this.textQuoteLocale = locale;
    const renderedContentChanged =
      changed.has('renderedHtml') || changed.has('renderedBlocks') || changed.has('streamingTail') || changed.has('progressiveRevision') || changed.has('livePreview');
    if (localeChanged || renderedContentChanged || changed.has('content')) {
      if (this.progressiveSession && !localeChanged && this.textQuoteIndexCache) this.textQuoteIndexCache.mappingDirty = true;
      else this.textQuoteIndexCache = undefined;
    }
    if (
      this.repaintAfterConnect || renderedContentChanged ||
      changed.has('highlights') ||
      changed.has('activeHighlightId') ||
      (localeChanged && this.highlights.length > 0) ||
      (changed.has('streaming') && !this.streaming)
    ) {
      this.repaintAfterConnect = false;
      if (this.streaming && this.progressiveSession && renderedContentChanged &&
        !changed.has('highlights') && !changed.has('activeHighlightId') && !localeChanged) this.scheduleHighlightRepaint();
      else { this.cancelHighlightRepaint(); this.repaintHighlights(); }
    }
    // Signals a settle point -- new content (including the transient plain-text fallback shown
    // while `streaming` or before the optional parser peer resolves, and a later async highlight
    // upgrade) actually reached the rendered DOM.
    const sourceRenderedImmediately = changed.has('content') &&
      !(this.streaming && normalizeMarkdownStreamingRender(this.streamingRender) === 'progressive' && this.renderedHtml !== null);
    if ((sourceRenderedImmediately || renderedContentChanged) && this.isConnected) {
      this.emit('lr-content-settled', null);
    }
  }

  private canAdoptProgressiveSession(
    session: MarkdownProgressiveSession,
    deps: MarkdownDeps,
    mode: MarkdownHtmlMode,
  ): boolean {
    if (!deps.marked || (mode === 'sanitize' && !deps.DOMPurify)) return false;
    if (session.failed || !session.isComplete || session.blocks.length === 0) return false;
    if (this.math && session.hadMathFallback && this.markdownVariant.katexState.getIfLoaded() !== null) return false;
    if (session.blocks.some((block) => block.hasRawHtml || !block.balanced)) return false;
    const configurations = [this.markdownVariant.sharedParser.get(deps.marked)?.defaults, this.marked?.defaults];
    for (const configuration of configurations) {
      if (!configuration || typeof configuration !== 'object') continue;
      if (
        configuration['pedantic'] === true ||
        configuration['async'] === true ||
        configuration['renderer'] != null ||
        configuration['hooks'] != null ||
        configuration['extensions'] != null ||
        configuration['tokenizer'] != null
      ) {
        return false;
      }
    }
    return true;
  }

  /** Immediately refreshes source, preserving unchanged settled groups during progressive rendering. */
  renderMarkdown(): void {
    if (this.streaming) {
      if (normalizeMarkdownStreamingRender(this.streamingRender) === 'progressive') {
        this.progressiveRebuild = Boolean(this.progressiveSession);
        this.scheduleStreamingRender();
        return;
      }
      this.renderedHtml = null;
      this.resetProgressiveMarkdown();
      this.headingTree = [];
      this.codeHeader?.setBlocks([]);
      if (!this.withoutSyntaxHighlighting && this.isConnected) this.warmStreamingFenceLanguages();
      return;
    }
    const deps = this.deps;
    if (!deps) return;
    if (this.fenceLanguages && !this.fences && !this.fencesLoadFailed) {
      this.ensureFences();
      if (!this.fences) return;
    }
    const mode = normalizeMarkdownHtmlMode(this.htmlMode);
    const session = this.progressiveSession;
    this.usedHighlights = new Map();
    session?.update(this.content ?? '');
    session?.step(true, true);
    this.codeBlocks = [];
    const generation = ++this.renderGeneration;
    if (session && this.canAdoptProgressiveSession(session, deps, mode)) {
      this.headingTree = [...session.headings];
      this.progressiveAdopted = true;
      this.syncProgressiveMarkdown(session);
      this.renderedHtml = '';
      this.completedHighlights = new Map();
      const pending = session.drainHighlights();
      const mathFailed = session.hadMathFallback && this.markdownVariant.katexState.isConfirmedMissing();
      session.suspend();
      if (mathFailed) this.reportMathFailure();
      this.requestHighlights(pending);
      return;
    }
    const outcome = renderMarkdownDocument({
      tag: this.markdownVariant.tag, deps, htmlMode: mode, math: this.math,
      withoutImages: this.withoutImages, linkSchemes: parseLinkSchemes(this.linkSchemes),
      parse: (marked, pendingKeys, headingTreeOut) => this.parseMarkdown(marked, pendingKeys, headingTreeOut),
      onParsed: () => this.maybeLoadKatex(),
      isKatexConfirmedMissing: () => this.markdownVariant.katexState.isConfirmedMissing(),
    });
    // WebKit can run pending microtasks inside the synchronous sanitizer, so a Lit update may have
    // rendered newer content re-entrantly; this older outcome must not overwrite it.
    if (generation !== this.renderGeneration) return;
    if (outcome.headingTree) this.headingTree = outcome.headingTree;
    if (outcome.status === 'fallback') {
      this.renderedHtml = null;
      this.resetProgressiveMarkdown();
      this.codeHeader?.setBlocks([]);
      this.reportRenderError(outcome.error);
      return;
    }
    const adopt = session && !session.failed && session.blocks.map((block) => block.html).join('') === outcome.html &&
      (mode !== 'trusted' || !session.blocks.some((block) => block.hasRawHtml)) &&
      (mode === 'sanitize' || session.blocks.slice(0, -1).every((block) => block.balanced));
    if (adopt) { this.progressiveAdopted = true; this.syncProgressiveMarkdown(session); }
    else this.resetProgressiveMarkdown();
    this.renderedHtml = outcome.html;
    this.completedHighlights = new Map();
    this.codeHeader?.setBlocks(this.codeBlocks);
    if (adopt) session.suspend();
    if (outcome.mathFailed) this.reportMathFailure();
    this.requestHighlights(outcome.pendingKeys);
  }

  private warmFenceLanguage(language: string): void {
    const normalized = normalizeShikiLanguage(language);
    if (this.withoutSyntaxHighlighting || !this.isConnected || !normalized) return;
    if (this.warmedStreamingLanguages.size >= 16 || this.warmedStreamingLanguages.has(normalized)) return;
    this.warmedStreamingLanguages.add(normalized);
    this.warmStreamingLanguage(language);
  }

  private warmStreamingFenceLanguages(): void {
    if (this.warmedStreamingLanguages.size >= 16) return;
    const segments = this.fallbackCode.segments(this.content ?? '');
    if (!segments) return;
    for (const segment of segments) {
      if (segment.kind !== 'block') continue;
      const newline = segment.text.indexOf('\n');
      if (newline < 0) continue;
      const opener = matchMarkdownFenceLine(segment.text.slice(0, newline));
      const lang = opener?.info.trim().split(/\s+/)[0];
      if (!lang) continue;
      this.warmFenceLanguage(lang);
      if (this.warmedStreamingLanguages.size >= 16) return;
    }
  }

  private resetProgressiveMarkdown(): void {
    this.progressiveSession = undefined;
    this.progressiveAdopted = false;
    this.progressiveRebuild = false;
    this.progressiveChangedFrom = 0;
    if (this.renderedBlocks.length) this.renderedBlocks = [];
    this.clearTail();
  }

  private createProgressiveSession(
    runtime: MarkdownProgressiveRuntime,
    previous?: MarkdownProgressiveSession,
  ): MarkdownProgressiveSession | undefined {
    const deps = this.deps;
    const mode = normalizeMarkdownHtmlMode(this.htmlMode);
    if (!deps?.marked || mode === 'sanitize' && !deps.DOMPurify) return undefined;
    const activeHighlightKeys = new Set<string>();
    const baseOptions = this.markdownParseOptions(deps.marked, '', [], [], undefined, []);
    baseOptions.activeHighlightKeys = activeHighlightKeys;
    baseOptions.highlightCodeOption = !this.withoutSyntaxHighlighting;
    // A fence still arriving shows as code: its renderer is only asked once the fence has settled.
    const claimFence = baseOptions.claimFence;
    if (claimFence) baseOptions.claimFence = (...fence) => this.previewing ? undefined : claimFence(...fence);
    const context = createMarkdownRenderContext(baseOptions);
    if (!runtime.markdownProgressiveEligible(context.instance, !this.withoutGfm)) {
      devWarnOnce('lyra-markdown-progressive-unavailable', '<lr-markdown>: this parser configuration uses plain streaming.');
      return undefined;
    }
    const withoutImages = this.withoutImages;
    const linkSchemes = parseLinkSchemes(this.linkSchemes);
    const policy = markdownSanitizerPolicy({ htmlMode: mode, math: this.math });
    // The block a preview settles into often renders to the very markup sanitized for that preview.
    let clean: { html: string; hasRawHtml: boolean; result: string } | undefined;
    const session = new runtime.MarkdownProgressiveSession({
      parser: context.instance, gfm: !this.withoutGfm, tabSize: finiteInteger(this.tabSize, 4, 1, 32),
      render: (source, rawSource, links, state, slugger, prefix, preview = false) => {
        this.previewing = preview;
        const pendingKeys: PendingHighlight[] = [], headings: MarkdownHeadingItem[] = [];
        const records: MarkdownCodeBlockRecord[] = [];
        const result = context.render(source, {
          links,
          state,
          slugger,
          pendingKeys,
          headingTreeOut: headings,
          codeBlocksOut: records,
          codeBlockIndexOffset: prefix,
          rawContent: rawSource,
          cachedKatex: this.math ? this.markdownVariant.katexState.getIfLoaded() : null,
        });
        this.maybeLoadKatex();
        if (clean?.html !== result.html || clean.hasRawHtml !== result.hasRawHtml) {
          clean = { html: result.html, hasRawHtml: result.hasRawHtml, result: finishMarkdownHtml(deps, policy, result.html, result.hasRawHtml, withoutImages, linkSchemes) };
        }
        return { ...result, rawHtml: result.html, html: clean.result, headings, codeBlocks: records, pendingKeys };
      },
    }, previous?.blocks);
    session.update(this.content ?? '');
    if (previous) session.step(false, true, previous.end);
    return session;
  }

  private renderProgressiveMarkdown(): void {
    const runtime = this.ensureProgressiveRuntime();
    if (!runtime) return;
    if (this.fenceLanguages && !this.fences && !this.fencesLoadFailed) {
      this.ensureFences();
      if (!this.fences) return;
    }
    this.usedHighlights = new Map();
    const previous = this.progressiveSession;
    if (!previous || this.progressiveRebuild) {
      this.progressiveSession = this.createProgressiveSession(runtime, previous);
      this.progressiveRebuild = false;
      this.preview = undefined;
    }
    const session = this.progressiveSession;
    if (!session) {
      this.renderedHtml = null;
      this.renderedBlocks = [];
      this.clearTail();
      this.headingTree = [];
      this.codeHeader?.setBlocks([]);
      return;
    }
    session.update(this.content ?? '');
    session.step();
    this.renderedHtml = '';
    this.syncProgressiveMarkdown(session, runtime);
    if (!session.pending) this.completedHighlights = new Map();
    const pending = session.nextHighlight();
    this.requestHighlights(pending ? [pending] : []);
    if (session.pending || this.previewWaiting) this.scheduleStreamingRender();
  }

  /** Between frames only what needs no parsing follows the source. */
  private syncProgressiveMarkdown(session: MarkdownProgressiveSession, runtime?: MarkdownProgressiveRuntime): void {
    // A rebuilt session that settles nothing reports no change, but earlier blocks are still shown.
    const start = session.takeChangedFrom() ??
      (this.renderedBlocks.length > session.blocks.length ? session.blocks.length : undefined);
    if (start !== undefined) {
      this.progressiveChangedFrom = Math.min(this.progressiveChangedFrom, start);
      for (let index = start; index < session.blocks.length; index++) {
        this.renderedBlocks[index] = { id: `stream-${index}`, html: session.blocks[index]!.html };
      }
      this.renderedBlocks.length = session.blocks.length;
      this.progressiveRevision++;
      this.headingTree = session.headings;
      this.codeHeader?.setBlocks(session.records, session.recordOffset(start));
      if (this.provisionalCode.length) this.codeHeader?.setProvisional(session.records.length, this.provisionalCode);
    }
    this.syncTail(session, session.tail, runtime);
  }

  private clearTail(): void {
    this.streamingTail = null;
    this.preview = undefined;
    this.previewWaiting = false;
    this.setProvisional(null, []);
  }

  private setProvisional(next: MarkdownLiveView['provisional'], code: readonly MarkdownCodeBlockRecord[], follow = false): void {
    const settled = this.progressiveSession?.records.length ?? 0;
    if (code.length || this.provisionalCode.length) this.codeHeader?.setProvisional(settled, code);
    if (!follow && (code.length || this.provisionalCode.length)) this.provisionalCodeRevision++;
    this.provisionalCode = code;
    if (next === this.liveView.provisional) return;
    this.liveView.provisional = next;
    this.requestUpdate('livePreview', null);
  }

  private syncTail(session: MarkdownProgressiveSession, tail: MarkdownTail | null, runtime?: MarkdownProgressiveRuntime): void {
    if (!tail) { this.clearTail(); return; }
    const shown = this.liveView.provisional;
    if (tail.kind === 'open-fence') {
      this.streamingTail = null;
      this.preview = undefined;
      this.previewWaiting = false;
      const { text, language } = tail;
      const source = text.replace(/\n$/, '');
      const index = session.records.length;
      const framed = this.codeBlockHeader && source.length > 0 && index < MARKDOWN_CODE_HEADER_MAX;
      const frame = framed ? `${this.ensureInstanceNonce()}:${index}` : undefined;
      const previous = shown && 'fence' in shown ? shown.fence : undefined;
      const follow = previous !== undefined && previous.frame === frame && previous.language === language;
      if (follow && previous.text === text && this.provisionalCode.length === (framed ? 1 : 0)) return;
      if (!follow && language) this.warmFenceLanguage(language);
      this.setProvisional({ fence: { text, language, frame } },
        framed ? [{ language: sanitizeCodeLanguageLabel(language), source, ordinal: 0 }] : [], follow);
      return;
    }
    if (session.failed) {
      this.clearTail();
      this.streamingTail = tail.text;
      return;
    }
    if (!runtime) {
      if (this.streamingTail !== null) this.streamingTail = tail.text;
      return;
    }
    const { preview } = this;
    if (preview && preview.end === session.end) {
      if (preview.source === tail.text) { this.previewWaiting = false; return; }
      // One long list or table is parsed again as a whole: the longer it is, the fewer frames do so.
      if (preview.frames++ < Math.min(PREVIEW_WAIT_MAX, Math.floor(tail.text.length / PREVIEW_UNITS_PER_FRAME))) {
        this.previewWaiting = true;
        return;
      }
    }
    this.previewWaiting = false;
    const result = session.preview((source) => runtime.completeStreamingMarkdown(source, { gfm: !this.withoutGfm, math: this.math }));
    if (!result) {
      this.clearTail();
      this.streamingTail = tail.text;
      return;
    }
    this.streamingTail = null;
    this.preview = { source: tail.text, end: session.end, frames: 0 };
    this.setProvisional(!result.html ? null : shown && 'html' in shown && shown.html === result.html ? shown : { html: result.html }, result.codeBlocks);
  }

  /** @internal Deterministic counters for bounded progressive work. */
  protected progressiveStats(): MarkdownProgressiveStats | undefined { return this.progressiveSession?.stats; }

  private maybeLoadKatex(): void {
    if (this.math)
      this.markdownVariant.katexState.startLoad(this.handleKatexResolved);
  }

  private renderingDuringUpdate = false;

  private reportRenderError(error: unknown): void {
    const notify = () => this.emit('lr-render-error', { error });
    if (!this.hasUpdated || this.renderingDuringUpdate) this.scheduleAfterUpdate(notify, 'lr-render-error');
    else notify();
  }

  private reportMathFailure(): void {
    if (this.mathFailureReported) return;
    this.mathFailureReported = true;
    this.reportRenderError(markdownMathPeerError(this.markdownVariant.tag));
  }

  private grammarCacheKey(key: string): string {
    const language = key.slice(0, key.indexOf(':'));
    const languages = this.highlightLanguageSources;
    const normalized = normalizeShikiLanguage(language);
    const authored = languages
      ? (Object.hasOwn(languages, language) ? languages[language] : undefined)
        ?? (Object.hasOwn(languages, normalized) ? languages[normalized] : undefined)
      : undefined;
    return highlightGrammarKey(languages, `${authored ? 'authored' : this.markdownVariant.tag}:${key}`);
  }

  private getCachedHighlight(key: string): string | undefined {
    const highlighted = this.completedHighlights.get(key) ?? getCachedHighlight(this.highlightCache, this.grammarCacheKey(key));
    if (highlighted !== undefined) this.usedHighlights.set(key, highlighted);
    return highlighted;
  }

  private setCachedHighlight(key: string, html: string): boolean {
    return setCachedHighlight(
      this.highlightCache,
      this.grammarCacheKey(key),
      html,
      HIGHLIGHT_CACHE_MAX
    );
  }

  private requestHighlights(pending: PendingHighlight[]): void {
    if (pending.length > 0 && !this.withoutSyntaxHighlighting) void this.highlightPending(pending);
    else this.usedHighlights = new Map();
  }

  private async highlightPending(
    pendingKeys: PendingHighlight[]
  ): Promise<void> {
    const work = pendingKeys.filter(
      ({ key }) => this.inFlightHighlightKeys.get(key) !== this.highlightToken
    );
    if (work.length === 0) return;
    const token = this.highlightToken;
    for (const { key } of work) this.inFlightHighlightKeys.set(key, token);
    const languages = this.languages;
    const languageSources = this.highlightLanguageSources;
    const completed = new Map<string, string>();
    const isCurrent = (): boolean =>
      token === this.highlightToken && this.isConnected && languageSources === this.highlightLanguageSources;

    const tokenizeOne = async (pending: PendingHighlight): Promise<void> => {
      const html = await this.tokenizePendingHighlight(
        pending,
        languages,
        isCurrent
      );
      if (!isCurrent() || html === undefined) return;
      // Only a real failure, or a result too large to retain at all, is recorded as failed. A
      // success that the shared cache later evicts is tokenized again on a later render.
      if (html === null || !setCachedHighlight(completed, pending.key, html)) {
        addFailedHighlightKey(this.failedHighlightKeys, pending.key);
        return;
      }
      this.setCachedHighlight(pending.key, html);
    };

    try {
      await processPendingHighlights(work, tokenizeOne);
    } catch {
      // tokenizePendingHighlight()'s own layers (loadShikiHighlighter()/loadShikiHighlighterCore()'s
      // load-time capability validation, shikiHasLoadedLanguage()'s tolerant check,
      // tokenizeMarkdownHighlight()'s own try/catch) already absorb every failure mode they know
      // about into a `null`/`false` result, not a throw -- this is the last-resort backstop for
      // anything unexpected that still escapes that pipeline. Swallowed here rather than surfaced
      // as an `lr-render-error` because a single pending block's tokenization failure isn't a
      // document-level render failure; the block simply keeps (or falls through to) its plain-text
      // fallback. Without this catch, `void this.highlightPending(...)`'s fire-and-forget call in
      // `renderMarkdown()` would leave an unhandled rejection AND skip the `renderMarkdown()` call
      // below, silently withholding every other already-tokenized block's highlighted output too.
      //
      // The batch's keys are recorded as failed here as well. `tokenizeOne` only records a failure
      // it observed as a `null`/`false` result, so a rejection that escapes it leaves its key
      // neither cached nor failed -- and the `renderMarkdown()` below would then re-queue that key
      // into the very same rejection on every render. With a memoized loader failure
      // (ensureShikiLanguageLoaded() caches each key's settled promise) that re-queue never waits
      // on anything, so the component spun in a microtask-tight loop that never yielded to the
      // page. A key that did tokenize before the batch rejected keeps its cached HTML: the cache
      // is consulted before the failed set.
      for (const { key } of work) addFailedHighlightKey(this.failedHighlightKeys, key);
      devWarnOnce(HIGHLIGHT_FAILURE_WARNING_KEY, HIGHLIGHT_FAILURE_WARNING);
    } finally {
      for (const { key } of work) if (this.inFlightHighlightKeys.get(key) === token) this.inFlightHighlightKeys.delete(key);
    }
    if (!isCurrent()) return;
    this.retainDocumentHighlights(work, completed);
    if (this.progressiveSession) {
      this.progressiveSession.invalidateHighlights(work.map(({ key }) => key));
      this.preview = undefined;
      if (this.streaming) this.scheduleStreamingRender();
      else this.renderMarkdown();
    } else this.renderMarkdown();
  }

  /** Hands the next render this pass's results together with the output the document already shows,
   *  within the cache budget. What fits neither here nor in the page-wide cache stays plain for this
   *  configuration: tokenizing it again would only push out another fence of the same document. */
  private retainDocumentHighlights(work: readonly PendingHighlight[], completed: ReadonlyMap<string, string>): void {
    const used = this.usedHighlights;
    // Already shown output goes in last, so it is the last to be evicted.
    for (const source of [completed, used]) {
      for (const [key, html] of source) setCachedHighlight(this.completedHighlights, key, html);
    }
    for (const key of new Set([...work.map((item) => item.key), ...used.keys()])) {
      if (this.getCachedHighlight(key) === undefined) addFailedHighlightKey(this.failedHighlightKeys, key);
    }
  }

  private parseMarkdown(marked: MarkedModule, pendingKeys: PendingHighlight[], headingTreeOut: MarkdownHeadingItem[]): { html: string; hadMathFallback: boolean } {
    const source = this.content ?? '';
    this.fences?.beginDocument();
    const parsed = parseMarkdownDocument(this.markdownParseOptions(marked,
      normalizeMarkdownLeadingTabs(source, finiteInteger(this.tabSize, 4, 1, 32)), pendingKeys, headingTreeOut, undefined, this.codeBlocks, source));
    this.fences?.endDocument();
    return parsed;
  }

  private markdownParseOptions(marked: MarkedModule, content: string, pendingKeys: PendingHighlight[], headingTreeOut: MarkdownHeadingItem[],
    slugger?: Slugger, codeBlocksOut: MarkdownCodeBlockRecord[] = [], rawContent = content): ParseMarkdownOptions {
    const variant = this.markdownVariant;
    const fences = this.fences;
    return {
      marked, slugger, content, pendingKeys, headingTreeOut, codeBlocksOut, rawContent,
      markedConfigurations: [variant.sharedParser.get(marked)?.defaults, this.marked?.defaults],
      gfm: !this.withoutGfm, linkTarget: this.linkTarget, headingOffset: finiteInteger(this.headingOffset, 0, 0, 6),
      escapeHtmlOption: normalizeMarkdownHtmlMode(this.htmlMode) === 'escape',
      trustedHtmlOption: normalizeMarkdownHtmlMode(this.htmlMode) === 'trusted',
      withoutImagesOption: this.withoutImages,
      linkSchemesOption: parseLinkSchemes(this.linkSchemes),
      urlOwner: this,
      codeBlockHeaderOption: this.codeBlockHeader,
      codeFrameNonce: this.codeBlockHeader ? this.ensureInstanceNonce() : undefined, tabSize: finiteInteger(this.tabSize, 4, 1, 32),
      highlightCodeOption: !this.withoutSyntaxHighlighting && !this.streaming,
      getCachedHighlight: (key) => this.getCachedHighlight(key), failedHighlightKeys: this.failedHighlightKeys,
      headingAnchorsOption: this.headingAnchors, mathOption: this.math, mathFilterOption: typeof this.mathFilter === 'function' ? this.mathFilter : undefined,
      claimFence: this.fenceLanguages && fences ? (language, source, closed) => fences.claim(language, source, closed) : undefined,
      cachedKatex: this.math ? variant.katexState.getIfLoaded() : null,
    };
  }

  /** Returns a defensive copy of the latest document-ordered heading outline. During a progressive
   *  stream it returns the headings of settled blocks. */
  getHeadingTree(): MarkdownHeadingItem[] {
    return [...this.headingTree];
  }

  private contentRoot(): Element | null {
    return this.renderRoot.querySelector('[part="content"]');
  }

  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const root = this.contentRoot();
    if (!root) return false;
    if (anchor.kind === 'fragment') {
      const runtime = quoteRuntime ?? await loadQuoteRuntime();
      if (this.contentRoot() !== root) return false;
      return runtime.applyMarkdownFragmentAnchor(root, anchor, this.headingTree);
    }
    if (anchor.kind === 'text-quote') {
      const runtime = quoteRuntime ?? await loadQuoteRuntime();
      if (this.contentRoot() !== root) return false;
      const index = this.markdownTextIndex(root, runtime);
      return runtime.applyMarkdownTextQuoteAnchor(root, anchor, index);
    }
    return false;
  }

  protected override computeSelectionAnchor(range: Range, _text?: string): LyraAnchor | null {
    const root = this.contentRoot();
    if (!root) return null;
    if (!quoteRuntime) {
      this.ensureQuoteRuntime();
      return null;
    }
    return quoteRuntime.buildQuoteAnchor(range, this.markdownTextScope(root, quoteRuntime).scope);
  }

  private ensureHighlightHandle(runtime: MarkdownQuoteRuntime): HighlightHandle {
    this.highlightHandle ??= runtime.acquireHighlightHandle(this, this.ownerDocument, { part: 'highlight' });
    return this.highlightHandle;
  }

  private quoteScope?: { root: Element; builder: IncrementalTextQuoteScope };
  private highlightRepaintTimer?: { view: Window; id: number };
  private cancelHighlightRepaint(): void {
    const timer = this.highlightRepaintTimer; this.highlightRepaintTimer = undefined;
    if (timer) timer.view.clearTimeout(timer.id);
  }
  private scheduleHighlightRepaint(): void {
    if (this.highlights.length === 0 || this.highlightRepaintTimer) return;
    const view = this.ownerDocument.defaultView;
    if (!view) { this.repaintHighlights(); return; }
    const timer = { view, id: 0 };
    timer.id = view.setTimeout(() => {
      this.highlightRepaintTimer = undefined;
      if (this.isConnected && this.ownerDocument.defaultView === view) this.repaintHighlights();
    }, 100);
    this.highlightRepaintTimer = timer;
  }

  /** The cached scope entry for the rendered content, rebuilt after a content or locale change. */
  private markdownTextScope(root: Element, runtime: MarkdownQuoteRuntime): MarkdownTextQuoteEntry {
    const locale = this.effectiveLocale;
    const cached = this.textQuoteIndexCache;
    if (cached?.root === root && cached.locale === locale && !cached.mappingDirty) {
      return cached;
    }
    let scope;
    if (this.progressiveSession) {
      if (this.quoteScope?.root !== root) {
        this.quoteScope?.builder.disconnect();
        // At most 2,000 settled groups and the unsettled end, with two Lit markers each, and fixed markers.
        this.quoteScope = { root, builder: new runtime.IncrementalTextQuoteScope(root, { maxTraversalNodes: runtime.TEXT_QUOTE_LIMITS.maxTraversalNodes + 4010 }) };
      }
      scope = this.quoteScope.builder.update(
        this.streamingTail !== null ? root.lastElementChild : this.liveView.provisional ? this.liveView.provisionalStart : null);
    } else {
      this.quoteScope?.builder.disconnect(); this.quoteScope = undefined;
      scope = runtime.scopeFromElement(root);
    }
    this.markdownTextScopeBuilds++;
    if (
      cached?.root === root
      && cached.locale === locale
      && (!cached.index || cached.index.rebindScope(scope))
    ) {
      cached.scope = scope;
      cached.mappingDirty = false;
      return cached;
    }
    const entry: MarkdownTextQuoteEntry = { root, locale, scope, mappingDirty: false };
    this.textQuoteIndexCache = entry;
    return entry;
  }

  /** The occurrence index over the rendered content. */
  private markdownTextIndex(root: Element, runtime: MarkdownQuoteRuntime): TextQuoteIndex {
    const entry = this.markdownTextScope(root, runtime);
    if (entry.index) return entry.index;
    entry.index = runtime.createTextQuoteIndex(entry.scope, entry.locale);
    return entry.index;
  }

  /** @internal Focused-test seam for one scope per rendered-content generation. */
  protected markdownTextScopeBuildCount(): number {
    return this.markdownTextScopeBuilds;
  }

  /** @internal Focused-test seam for occurrence reuse across quote highlights. */
  protected markdownTextQuoteScanCount(): number {
    return this.textQuoteIndexCache?.index?.scanCount ?? 0;
  }

  private repaintHighlights(): void {
    this.resolvedHighlightRanges = [];
    const root = this.contentRoot();
    if (!root) return;
    if (this.highlights.length === 0) {
      if (this.highlightHandle?.prepareRepaint() && this.textQuoteIndexCache) {
        this.textQuoteIndexCache.mappingDirty = true;
      }
      this.highlightHandle?.release();
      this.highlightHandle = undefined;
      return;
    }
    const runtime = this.ensureQuoteRuntime();
    if (!runtime) return;
    if (this.streaming && this.progressiveSession && !runtime.supportsCustomHighlights(this.ownerDocument)) {
      if (this.highlightHandle?.prepareRepaint() && this.textQuoteIndexCache) {
        this.textQuoteIndexCache.mappingDirty = true;
      }
      this.highlightHandle?.release();
      this.highlightHandle = undefined;
      return;
    }
    const handle = this.ensureHighlightHandle(runtime);
    if (handle.prepareRepaint() && this.textQuoteIndexCache) {
      this.textQuoteIndexCache.mappingDirty = true;
    }
    const index = this.markdownTextIndex(root, runtime);
    this.resolvedHighlightRanges = runtime.paintResolvedHighlights({
      handle,
      highlights: this.highlights,
      activeHighlightId: this.activeHighlightId,
      index,
    });
    if (!runtime.supportsCustomHighlights(this.ownerDocument) && this.textQuoteIndexCache) {
      this.textQuoteIndexCache.mappingDirty = true;
    }
  }

  private readonly onContentClick = (event: MouseEvent): void => {
    if (this.codeHeader?.handleClick(event)) return;
    const href = internalLinkHrefFrom(event, this.internalLinkPrefix);
    if (href !== null) event.preventDefault();
    const highlightId = this.resolvedHighlightRanges.length > 0 && quoteRuntime
      ? quoteRuntime.hitTestHighlightRanges(
          this.resolvedHighlightRanges,
          event.clientX,
          event.clientY,
        ) ?? keyboardHighlightIdFrom(this.resolvedHighlightRanges, event)
      : null;
    if (highlightId) this.emit('lr-highlight-activate', { highlightId });
    if (href !== null) {
      this.emit('lr-link-activate', { href });
    }
  };

  override render(): TemplateResult {
    const runtime = progressiveRuntime;
    const progressiveRendering =
      Boolean(this.progressiveSession && runtime && (this.streaming || this.progressiveAdopted));
    this.progressiveRendering = progressiveRendering;
    const changedFrom = this.progressiveChangedFrom; this.progressiveChangedFrom = Infinity;
    return renderMarkdownContent({
      content: this.content ?? '',
      sanitized: normalizeMarkdownHtmlMode(this.htmlMode) === 'sanitize',
      renderedHtml: this.renderedHtml,
      fallbackSegments: !progressiveRendering && this.renderedHtml === null
        ? this.fallbackCode.segments(this.content ?? '') : this.fallbackCode.reset(),
      progressive: progressiveRendering && runtime
        ? {
            blocks: this.renderedBlocks,
            renderBlocks: runtime.progressiveMarkdownBlocks,
            tail: this.streamingTail,
            view: this.liveView,
            revision: this.progressiveRevision,
            changedFrom,
          }
        : null,
      hostAriaLabel: this.getAttribute('aria-label'),
      isDarkTheme: this.isDarkTheme,
      onClick: this.onContentClick,
      liveRegion: this.renderAnchorLiveRegion(),
      maxHeight: this.maxHeight,
    });
  }
}
