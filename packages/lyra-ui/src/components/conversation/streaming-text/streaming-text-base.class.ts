import { html as staticHtml, type StaticValue } from 'lit/static-html.js';
import { combineShikiLanguageSources } from '../../../internal/shiki-language-sources.js';
import type { LyraClipboardWriteSuccess, LyraClipboardWriteFailure } from '../../../internal/clipboard.js';
import { html, isServer, noChange, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { blankNumberConverter, literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';
import { awaitLazyChildren, loadLazyChildren, trackLazyChildLoad } from '../../../internal/lazy-children.js';
import { tag } from '../../../internal/prefix.js';
import { isDefinedForRoot } from '../../../internal/definition-registry.js';
import { Announcer } from '../../../internal/announcer.js';
import { finiteDuration } from '../../../internal/numbers.js';
import type { ShikiLanguageInput, ShikiLanguageLoader, ShikiLanguageSource } from '../../lr-code-block.js';
import type { MarkdownFenceRenderers, MarkdownHtmlMode, MarkdownMathFilter, MarkdownStreamingRender } from '../../../internal/markdown-render-types.js';
import { streamingTailText } from '../../../internal/markdown-streaming-tail.js';
import { styles } from './streaming-text.styles.js';
import { IncrementalMarkdownDetector } from './markdown-detection.js';
export { looksLikeMarkdown } from './markdown-detection.js';

const DEFAULT_COALESCE_MS = 50;

export type StreamingTextContentMode = 'auto' | 'plain' | 'markdown';

const STREAMING_TEXT_CONTENT_MODE = literalSetConverter<StreamingTextContentMode>(
  ['auto', 'plain', 'markdown'],
  'auto',
);

export interface LyraStreamingTextEventMap {
  'lr-content-settled': CustomEvent<null>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-link-activate': CustomEvent<{ href: string }>;
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
}

/**
 * Shared runtime for `<lr-streaming-text>`/`<lr-streaming-text-core>` -- token coalescing,
 * `contentMode` auto-detection, and the blinking cursor -- factored out so neither variant
 * duplicates it. The two leaf classes differ only in which Markdown element `renderMarkdown()`
 * composes: `<lr-markdown>` for the default variant, `<lr-markdown-core>` for the build-lean one.
 *
 * Deliberately not tagged internal: both concrete streaming-text tags publicly extend this class,
 * so stripping it would leave both concrete classes' `extends` clauses naming a type absent from
 * the shipped `.d.ts`, breaking the package's own build.
 */
export abstract class StreamingTextRuntimeBase extends LyraElement<LyraStreamingTextEventMap> {
  static override styles = [LyraElement.styles, styles];

  /** The full current text so far -- always the complete string, never a
   *  delta to append. */
  @property({ converter: declaredDefaultConverter('') }) content = '';

  /** Shows the blinking cursor after the rendered text. Reflects, so a host
   *  can also target `[streaming]` in CSS. */
  @property({ type: Boolean, reflect: true }) streaming = false;

  /** Forwarded to the composed Markdown element. `progressive` (the default) renders
   * Markdown as it arrives; `plain` shows its source as text until streaming ends.
   * Use `progressive` with `content-mode="markdown"`: in `auto` mode the element switches from plain text to
   * Markdown when detection first succeeds, which replaces the displayed reply once, mid-stream. */
  @property({ attribute: 'streaming-render', converter: declaredDefaultConverter('progressive') })
  streamingRender: MarkdownStreamingRender = 'progressive';

  // Declared by each concrete tag, as the Markdown elements do, so each tag's own manifest entry
  // carries the header option.
  abstract codeBlockHeader: boolean;
  protected abstract readonly lazyChildrenOwner: string;

  /** Trailing-edge coalesce window, in ms, for `content` updates -- see the
   *  class doc. */
  @property({ converter: blankNumberConverter(DEFAULT_COALESCE_MS), attribute: 'coalesce-ms' }) coalesceMs = DEFAULT_COALESCE_MS;

  /** Rendering mode. `auto` uses `looksLikeMarkdown`; the other values force
   *  their named mode regardless of content.
   *  @default 'auto' */
  @property({ reflect: true, attribute: 'content-mode', converter: STREAMING_TEXT_CONTENT_MODE })
  contentMode: StreamingTextContentMode = 'auto';

  /** Forwarded verbatim to the composed Markdown element's own `languages` -- a fine-grained,
   *  explicit language-grammar bundle scoping shiki's build output to just those grammars. Unset
   *  leaves the composed element's own default untouched: the full variant falls back to its
   *  ~200-language dynamic-import table, the core variant renders unmatched fences as plain text. */
  @property({ attribute: false }) languages?: Readonly<Record<string, ShikiLanguageInput>>;

  /** Lazy grammar loaders forwarded with `languages` to the composed Markdown element. Concrete
   * entries win on duplicate keys. Unset forwards `languages` verbatim; the combined map is reused
   * until either input map changes. Only requested loaders execute. Assign a new map object after edits. */
  @property({ attribute: false }) languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>>;

  protected get markdownLanguages(): Readonly<Record<string, ShikiLanguageSource>> | undefined {
    return combineShikiLanguageSources(this.languages, this.languageLoaders);
  }

  /** Forwarded verbatim to the composed Markdown element's own `tabSize` -- the tab-stop width
   *  used to expand tabs in leading indentation before parsing. `4` (the default) matches the
   *  composed element's own default. */
  // numeric-guard-exempt: forwarded verbatim, never used for math here -- the composed Markdown
  // element clamps it at its point of use (`finiteInteger(this.tabSize, 4, 1, 32)` in
  // markdown-base.class.ts). A second guard here would duplicate that range and could diverge.
  @property({ attribute: 'tab-size', converter: blankNumberConverter(4) }) tabSize = 4;

  /** Forwarded verbatim to the composed Markdown element's own `htmlMode` -- how authored raw
   *  HTML is handled (`'sanitize'`, `'escape'`, or `'trusted'`). `'sanitize'` (the default)
   *  matches the composed element's own default. */
  @property({ attribute: 'html-mode', converter: declaredDefaultConverter('sanitize') }) htmlMode: MarkdownHtmlMode = 'sanitize';

  /** Forwarded verbatim to the composed Markdown element's own `withoutGfm` -- disables
   *  GitHub-flavored Markdown (tables, strikethrough, autolinks, task lists). Unset (the default)
   *  matches the composed element's own default. */
  @property({ type: Boolean, attribute: 'without-gfm' }) withoutGfm = false;

  /** Forwarded verbatim to the composed Markdown element's own `withoutImages` -- renders every
   *  image as its alt text so untrusted output (a streamed language-model answer, for example)
   *  never makes the page load an image. Unset (the default) matches the composed element's own
   *  default. */
  @property({ type: Boolean, attribute: 'without-images' }) withoutImages = false;

  /** Forwarded verbatim to the composed Markdown element's own `linkTarget` -- the `target`
   *  applied to every rendered `<a>`, with `rel="noopener noreferrer"` always added by the
   *  composed element alongside it whenever a `target` is emitted. `'_blank'` (the default)
   *  matches the composed element's own default; set to `null` (or the empty string, e.g. via the
   *  `link-target=""` attribute) to omit `target`/`rel` entirely so rendered links open in the
   *  same tab. */
  @property({ attribute: 'link-target' }) linkTarget: string | null = '_blank';

  /** Forwarded verbatim to the composed Markdown element's own `linkSchemes` -- narrows which link
   *  destinations may become anchors (for example `link-schemes="https"`); a refused link renders
   *  as plain text. Unset keeps the standard allowlist. */
  @property({ attribute: 'link-schemes', converter: optionalStringConverter }) linkSchemes?: string;

  /** Forwarded verbatim to the composed Markdown element's own `fenceRenderers` -- renders fenced code
   *  blocks of the given languages, such as diagrams. Unset shows every fence as a code block. */
  @property({ attribute: false }) fenceRenderers?: MarkdownFenceRenderers;

  /** Forwarded verbatim to the composed Markdown element's own `internalLinkPrefix`. Empty (the
   *  default) matches the composed element's own default -- every link is treated as external. */
  @property({ attribute: 'internal-link-prefix', converter: declaredDefaultConverter('') }) internalLinkPrefix = '';

  /** Forwarded verbatim to the composed Markdown element's own `headingOffset`. `0` (the
   *  default) matches the composed element's own default. */
  // numeric-guard-exempt: forwarded verbatim, never used for math here -- the composed Markdown
  // element clamps it at its point of use (`finiteInteger(this.headingOffset, 0, 0, 6)` in
  // markdown-base.class.ts). A second guard here would duplicate that range and could diverge.
  @property({ converter: blankNumberConverter(0), attribute: 'heading-offset' }) headingOffset = 0;

  /** Forwarded verbatim to the composed Markdown element's own `withoutSyntaxHighlighting` --
   *  turns off fenced-code syntax highlighting. Unset (the default) matches the composed element's
   *  own default. */
  @property({ type: Boolean, attribute: 'without-syntax-highlighting' })
  withoutSyntaxHighlighting = false;

  /** Forwarded verbatim to the composed Markdown element's own `headingAnchors`. `false` (the
   *  default) matches the composed element's own default. */
  @property({ type: Boolean, attribute: 'heading-anchors' }) headingAnchors = false;

  /** Forwarded verbatim to the composed Markdown element's own `math`. `false` (the default)
   *  matches the composed element's own default. */
  @property({ type: Boolean }) math = false;

  /** Forwarded verbatim to the composed Markdown element's own `mathFilter` -- decides which `$...$`
   *  spans are formulas. Unset accepts every span the delimiter rules accept. */
  @property({ attribute: false }) mathFilter?: MarkdownMathFilter;

  /** Forwarded verbatim to the composed Markdown element's own `maxHeight`. Empty (the default)
   *  matches the composed element's own default -- the rendered document never scrolls
   *  internally. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';

  // The coalesced value actually rendered -- lags `content` by up to
  // `coalesceMs` (or zero, for the immediate-flush cases documented above).
  @state() protected displayedContent = '';

  // Cache pair for the Markdown auto-detect heuristic, keyed on the
  // `displayedContent` value it was last run against. `effectiveMarkdown` is
  // read on every render pass, including ones triggered only by `streaming`
  // toggling with no actual `displayedContent` change -- re-scanning the
  // whole string on those passes would rerun the entire regex battery for a
  // result that can't possibly have changed since the last scan.
  private lastScannedContent?: string;
  private lastScannedResult = false;
  private markdownDetector?: IncrementalMarkdownDetector;
  private markdownLoadFailed = false;
  /** Renders again as soon as the Markdown element is defined: it shows the text itself from then on. */
  private readonly markdownUpgrade = new CustomElementUpgradeObserver(() => this.requestUpdate());

  private readonly coalescer: Announcer;

  /** `coalesceMs` normalized to a finite, non-negative timer delay before it ever reaches
   *  `Announcer.throttleMs` (and, from there, a raw `setTimeout()` call) -- a `NaN`/negative raw
   *  value would otherwise feed the platform a nonsensical delay (clamped to `0` by the
   *  browser, firing on every burst instead of ever actually coalescing) rather than falling
   *  back to this component's own constructed default. */
  private get safeCoalesceMs(): number {
    return finiteDuration(this.coalesceMs, DEFAULT_COALESCE_MS, 0);
  }

  constructor() {
    super();
    // Built in the constructor (not a class-field initializer) so it reads
    // `this.coalesceMs` only after that property's own field initializer has
    // already run and set the declared default -- same ordering rationale as
    // lr-live-region's identical constructor-built Announcer.
    this.coalescer = new Announcer({
      throttleMs: this.safeCoalesceMs,
      onFlush: (text) => {
        this.displayedContent = text;
      },
    });
  }

  /** `content` as text: removing the attribute (Lit's `null`) or assigning a non-string renders
   *  empty text, while the property itself keeps the value it was given. */
  private get contentText(): string {
    return typeof this.content === 'string' ? this.content : '';
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.coalescer.setTimerHost(this.ownerDocument.defaultView ?? undefined);
    if (this.hasUpdated && this.displayedContent !== this.contentText) {
      this.coalescer.announce(this.contentText, { force: true });
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('coalesceMs')) {
      this.coalescer.throttleMs = this.safeCoalesceMs;
    }
    // Neither a stream finishing nor a stream (re)starting on a reused
    // element may leave stale content stranded inside an in-progress
    // coalescing window -- force whatever `content` currently holds through
    // immediately in both directions. Without the restart side of this, a
    // reused element would keep showing the *previous* stream's final
    // content for up to a full coalesce-ms window after a new stream had
    // already begun. `changed.get('streaming')` is only defined for a real
    // transition (never the initial mount value, per Lit's documented
    // first-change semantics), so this can't misfire on connect.
    const streamingTransition =
      changed.has('streaming') &&
      changed.get('streaming') !== undefined &&
      changed.get('streaming') !== this.streaming;
    // A detached element keeps no coalescing timer: `disconnectedCallback()` has already cancelled
    // the window, and reconnecting force-flushes whatever `content` holds by then.
    if ((changed.has('content') || streamingTransition) && (this.isConnected || !this.hasUpdated)) {
      // The very first content assignment after mount always flushes
      // immediately -- an already-complete message (or the first chunk of a
      // new one) shouldn't show an artificial startup delay just because a
      // coalescing window technically applies to it.
      this.coalescer.announce(this.contentText, { force: !this.hasUpdated || streamingTransition });
    }
    if (this.contentMode !== 'plain' && this.contentMode !== 'markdown' && this.displayedContent !== this.lastScannedContent) {
      this.lastScannedContent = this.displayedContent;
      this.lastScannedResult = (this.markdownDetector ??= new IncrementalMarkdownDetector()).update(this.displayedContent);
    }
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.effectiveMarkdown) {
      if (this.markdownUnavailable) {
        const markdown = this.renderRoot.querySelector(this.markdownTag);
        if (markdown) this.markdownUpgrade.observeElement(markdown);
      }
      this.loadMarkdown();
    }
    // A defined Markdown element announces its own settled content.
    if (changed.has('displayedContent') && (!this.effectiveMarkdown || this.markdownUnavailable) && this.isConnected) {
      this.emit('lr-content-settled', null);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.coalescer.setTimerHost(undefined);
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    // Timers follow the new document's window; a windowless document cancels and releases any prior window.
    this.coalescer.setTimerHost(this.ownerDocument.defaultView ?? undefined);
  }

  /** Whether Markdown mode is actually in effect right now, resolving the
   *  `contentMode` property against the memoized `looksLikeMarkdown`
   *  result for the currently-displayed content (see `lastScannedContent`/
   *  `lastScannedResult` above). */
  protected get effectiveMarkdown(): boolean {
    if (this.contentMode === 'markdown') return true;
    if (this.contentMode === 'plain') return false;
    return this.lastScannedResult;
  }

  private get markdownTag(): string {
    return tag(this.lazyChildrenOwner === 'streaming-text' ? 'markdown' : 'markdown-core');
  }

  /** Whether the Markdown element has no definition (yet), so it would show nothing. Server markup
   *  never carries the text beside it, and the render that adopts that markup must match. */
  private get markdownUnavailable(): boolean {
    return !isServer && !this.hydratingRender && !isDefinedForRoot(this.renderRoot as ShadowRoot, this.markdownTag);
  }

  /** Loads the Markdown element and renders again once that ends; a failure is retried once here,
   *  then with each later update. */
  private loadMarkdown(): void {
    const load = loadLazyChildren(this.lazyChildrenOwner, this.renderRoot);
    if (!load) return;
    trackLazyChildLoad(this, load.then((loaded) => {
      if (!loaded && this.markdownLoadFailed) return undefined;
      this.markdownLoadFailed = !loaded;
      this.requestUpdate();
      return super.getUpdateComplete();
    }));
  }

  protected stopOwnedEvent(event: Event): void {
    event.stopPropagation();
  }

  /** Renders the Markdown-mode composed element for `displayedContent` -- `<lr-markdown>` for
   *  `LyraStreamingText`, `<lr-markdown-core>` for `LyraStreamingTextCore`. The only difference
   *  between the two leaf classes. */
  protected renderMarkdownElement(
    element: StaticValue,
    languages: Readonly<Record<string, ShikiLanguageSource>> | undefined,
    loaders: Readonly<Record<string, ShikiLanguageLoader>> | undefined | typeof noChange,
  ): TemplateResult {
    return staticHtml`<${element}
      exportparts="content, heading, paragraph, list, code-block, code-block-header, code-block-language, code-block-copy, inline-code, link, table, blockquote, img, math, task-list, task-item, task-item-checked, task-checkbox, table-wrapper, code-block-frame, code-block-copy-success, code-block-copy-error, streaming-tail"
      .content=${this.displayedContent}
      .streaming=${this.streaming}
      .streamingRender=${this.streamingRender}
      .codeBlockHeader=${this.codeBlockHeader}
      .languages=${languages}
      .languageLoaders=${loaders}
      .tabSize=${this.tabSize}
      .htmlMode=${this.htmlMode}
      .withoutGfm=${this.withoutGfm}
      .withoutImages=${this.withoutImages}
      .linkTarget=${this.linkTarget}
      .linkSchemes=${this.linkSchemes}
      .fenceRenderers=${this.fenceRenderers}
      .internalLinkPrefix=${this.internalLinkPrefix}
      heading-offset=${this.headingOffset}
      .withoutSyntaxHighlighting=${this.withoutSyntaxHighlighting}
      .headingAnchors=${this.headingAnchors}
      .math=${this.math}
      .mathFilter=${this.mathFilter}
      .maxHeight=${this.maxHeight}
      .strings=${this.strings}
      @lr-highlight-activate=${this.stopOwnedEvent}
      @lr-text-select=${this.stopOwnedEvent}
      @lr-anchor-result=${this.stopOwnedEvent}
      @lr-error=${this.stopOwnedEvent}
    ></${element}>`;
  }

  protected abstract renderMarkdown(): TemplateResult;

  override render(): TemplateResult {
    const cursor = this.streaming ? html`<span part="cursor" aria-hidden="true"></span>` : nothing;
    // Flush on purpose, and kept away from formatters: a host placed under an inherited
    // preserving white-space value (a pre-wrap chat bubble) would otherwise render this
    // template's indentation. The single space before the plain-mode cursor is deliberate; it is
    // the one space the collapsed indentation always produced there.
    // prettier-ignore
    return html`<div part="base"
      >${this.effectiveMarkdown
        ? html`${this.renderMarkdown()}${this.markdownUnavailable
          ? html`<span class="plain" dir="auto">${streamingTailText(this.displayedContent)}</span> ` : nothing}${cursor}`
        : html`<span class="plain" dir="auto">${streamingTailText(this.displayedContent)}</span> ${cursor}`}</div
    >`;
  }
}
