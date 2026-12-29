import { revealInOwnScroller } from '../../../internal/reveal-row.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { ViewerSourceHostController } from '../../../internal/viewer-source-host.js';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { tag } from '../../../internal/prefix.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { TextViewerTarget, type LyraTextViewerTargetEventMap } from '../../../internal/text-viewer-target.js';
import { fileIcon, folderIcon } from '../../../internal/icons.js';
import { buildQuoteAnchor, scopeFromElement, type TextQuoteScope } from '../../../internal/text-quote.js';
import { normalizeQuoteText, TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import { caseFold } from '../../../internal/search-haystack.js';
import { createTextQuoteIndex, type TextQuoteWorkBudget } from '../../../internal/text-quote-index.js';
import { formatFileSize } from '../../../internal/bytes.js';
import { resolveIntlLocale } from '../../../internal/intl-cache.js';
import type { LyraAnchor } from '../../../internal/document-anchors.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { assertZipArchiveMetadataWithinLimits } from '../../../internal/zip-resource-guard.js';
import { styles, virtualListHighlightStyles } from './archive-viewer.styles.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import { viewerFrameStyles } from '../viewer-frame.js';
import { viewerHostOwnsName, viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { DEFAULT_MAX_RESOURCE_BYTES, resolveMaxResourceBytes } from '../../../internal/resource-loader.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { boundedViewerSearchQuery, ViewerSearchWorkBudget } from '../viewer-search-limits.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_loading } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_archiveViewerEmpty, LYRA_DEFAULT_archiveViewerFile, LYRA_DEFAULT_archiveViewerFolder, LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_loadingDocument } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export interface ArchiveEntry { name: string; dir: boolean; size: number; }
type ArchiveState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'loaded'; entries: ArchiveEntry[] } | { kind: 'error'; message: () => string };
export interface LyraArchiveViewerEventMap extends LyraTextViewerTargetEventMap { 'lr-load': CustomEvent<null>;
  'lr-render-error': CustomEvent<{ error: unknown }>; }

const MAX_ARCHIVE_ENTRIES = 10_000;
type QuoteAnchor = Extract<LyraAnchor, { kind: 'text-quote' }>;

/** Classifies a string for zero-ICU ASCII matching: 0 lowercase ASCII, 1 mixed ASCII, -1 non-ASCII. */
function classifyAscii(value: string): -1 | 0 | 1 {
  let hasUpper = false;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code > 0x7f) return -1;
    if (code >= 65 && code <= 90) hasUpper = true;
  }
  return hasUpper ? 1 : 0;
}

/** True when locale lower-casing agrees with plain ASCII `toLowerCase()` (false for tr/az). */
function isAsciiFoldSafeLocale(locale: string): boolean {
  return 'I'.toLocaleLowerCase(resolveIntlLocale(locale)) === 'i';
}

/** Reads a caller-supplied quote anchor's fields once, so an accessor cannot answer each entry
 *  differently; undefined when a field is unreadable, mistyped or over the query ceiling. */
function snapshotQuoteAnchor(anchor: QuoteAnchor): QuoteAnchor | undefined {
  try {
    const { quote, prefix, suffix }: { quote: unknown; prefix?: unknown; suffix?: unknown } = anchor;
    const bounded = (value: unknown): value is string =>
      typeof value === 'string' && value.length <= TEXT_QUOTE_LIMITS.maxQueryCodeUnits;
    if (!bounded(quote) || (prefix != null && !bounded(prefix)) || (suffix != null && !bounded(suffix))) return undefined;
    return { kind: 'text-quote', quote, ...(prefix == null ? {} : { prefix }), ...(suffix == null ? {} : { suffix }) };
  } catch {
    return undefined;
  }
}
/** Shared, never-mutated style maps, so rendering a row allocates none. */
const EMPTY_STYLE: Readonly<Record<string, string>> = Object.freeze({});
const LAST_ENTRY_STYLE: Readonly<Record<string, string>> = Object.freeze({ '--_lr-archive-viewer-entry-divider': '0' });
// The listing never inflates, so a declared expanded size is not a resource.
const MAX_ARCHIVE_UNCOMPRESSED_BYTES = Number.POSITIVE_INFINITY;
class LyraArchiveViewerBase extends LyraElement<LyraArchiveViewerEventMap> {}
const ArchiveTextViewerTargetBase = TextViewerTarget(LyraArchiveViewerBase, 'highlight');

/** Lists names and declared uncompressed sizes in a ZIP archive without rendering entry contents
 * or loading an archive parser. One owned central-directory parser is the listing and validation
 * authority: it enforces the 10,000-entry ceiling, validates local header bounds and supported
 * compression methods, and never inflates entry bodies.
 * Fragment anchors use the exact ZIP entry path as their `id`; rendered rows do not expose that
 * path as a DOM `id`, so the viewer resolves entry metadata before mounting and scrolling the
 * matching virtual row. A ZIP central directory may legally repeat an entry path across multiple
 * entries; because a fragment id names only the path, resolution always targets that path's
 * first central-directory occurrence -- a later duplicate is not independently addressable
 * through the fragment/anchor API. In-component search treats duplicate-named entries as
 * distinct matches and correctly follows the true active occurrence (including its virtualized
 * `aria-current` row), since each match is tracked by object identity and row position rather
 * than by name alone. Text-quote anchors resolve against each complete entry path. Text
 * selections and painted highlights are likewise scoped to entry paths in the nested virtual list.
 *
 * @customElement lr-archive-viewer
 * @event lr-load - Fired after rendering a successfully parsed document. Bubbles and is composed with a `null` detail.
 * @event lr-render-error - Fired when fetching or parsing the archive fails.
 * @event lr-search-change - Fired when archive-path search state or its active match changes,
 *   including source-reset and effective-locale re-evaluation.
 *   Search accepts at most 4,096 query code units and scans at most 4,000,000 path code units;
 *   `detail.matchCountExact=false` identifies a ceiling-truncated lower bound.
 * @event lr-text-select - Fired after a selection within one entry path. `detail: { text, anchor,
 *   rects }`; `anchor` is an entry-scoped text quote, or `null` when it cannot be anchored.
 * @event lr-anchor-result - Fired after an `anchor` assignment or `scrollToAnchor()` call is
 *   applied. `detail: { found }`.
 * @csspart base - The root container with explicit `aria-busy` loading state.
 * @csspart body - The archive listing body.
 * @csspart entry - An archive entry row.
 * @csspart entry-icon - The decorative folder or file icon.
 * @csspart entry-kind - Visually hidden "File"/"Folder" text for assistive technology.
 * @csspart entry-name - The entry path.
 * @csspart entry-name-dir - The entry path of a directory row (also carries `entry-name`).
 * @csspart entry-size - The human-readable file size.
 * @csspart highlight - A painted entry-path highlight (`<mark>` fallback path only).
 * @csspart spinner - The visible tokenized loading treatment and ordinary text label.
 * @csspart error - The error region.
 * @cssprop [--lr-archive-viewer-max-height=none] - Maximum block size of the scrollable body. Unset, the
 *   virtualized listing still stops at `--lr-virtual-list-height` (default `24rem`).
 *   Also settable via the `max-height` property.
 * @cssprop --lr-archive-viewer-highlight-accent-bg - Accent highlight background.
 * @cssprop --lr-archive-viewer-highlight-success-bg - Success highlight background.
 * @cssprop --lr-archive-viewer-highlight-warning-bg - Warning highlight background.
 * @cssprop --lr-archive-viewer-highlight-danger-bg - Danger highlight background.
 * @cssprop --lr-archive-viewer-highlight-neutral-bg - Neutral highlight background.
 * @cssprop --lr-archive-viewer-highlight-active-bg - Active highlight background.
 * @cssprop --lr-archive-viewer-highlight-active-outline - Active fallback-highlight outline.
 * @status stable
 * @since 4.0.0
 */
export class LyraArchiveViewer extends ArchiveTextViewerTargetBase {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    archiveViewerEmpty: LYRA_DEFAULT_archiveViewerEmpty,
    archiveViewerFile: LYRA_DEFAULT_archiveViewerFile,
    archiveViewerFolder: LYRA_DEFAULT_archiveViewerFolder,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    loading: LYRA_DEFAULT_loading,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerFrameStyles, viewerLoadingStyles];
  /** URL to fetch and parse as a ZIP archive. */
  @property({ converter: declaredDefaultConverter('') }) src = '';
  /** Maximum source bytes; defaults to 25 MiB and can be raised to 250 MiB.
   * @default 26214400 */
  // numeric-guard-exempt: resolveMaxResourceBytes bounds the byte budget before reading.
  @property({ converter: blankNumberConverter(DEFAULT_MAX_RESOURCE_BYTES), attribute: 'max-bytes' }) maxBytes: number = DEFAULT_MAX_RESOURCE_BYTES;
  /** Display name used on the shadow listing owner when host `aria-label` is absent. A non-empty
   *  host label remains on the host; an explicitly empty one is preserved on the shadow owner. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  /** A CSS `max-height` for the scrollable archive body; invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';

  /** Case-insensitive search over loaded entry paths, with next/previous navigation that scrolls
   * the active virtualized row into view. Queries are capped at 4,096 code units and one pass scans
   * at most 4,000,000 path code units; `matchCountExact=false` identifies a truncated lower bound. */
  override async search(query: string): Promise<number> {
    const mark = this.anchorMark();
    const run = ++this.archiveSearchRun;
    this.archiveSearchQuery = typeof query === 'string' ? query : '';
    this.lastSearchLocale = this.effectiveLocale;
    this.recomputeArchiveSearch();
    await this.updateComplete;
    this.scrollActiveArchiveMatch(mark, run);
    return this.archiveSearchMatches.length;
  }

  /** Moves to the next path match, wrapping from the last to the first; resolves `false` when there are no matches. */
  override async searchNext(): Promise<boolean> {
    if (!this.archiveSearchMatches.length) return false;
    const mark = this.anchorMark();
    const run = ++this.archiveSearchRun;
    this.archiveSearchActiveIndex =
      (this.archiveSearchActiveIndex + 1) % this.archiveSearchMatches.length;
    this.emitArchiveSearchChange();
    await this.updateComplete;
    this.scrollActiveArchiveMatch(mark, run);
    return true;
  }

  /** Moves to the previous path match, wrapping from the first to the last; resolves `false` when there are no matches. */
  override async searchPrevious(): Promise<boolean> {
    if (!this.archiveSearchMatches.length) return false;
    const mark = this.anchorMark();
    const run = ++this.archiveSearchRun;
    this.archiveSearchActiveIndex =
      (this.archiveSearchActiveIndex - 1 + this.archiveSearchMatches.length)
      % this.archiveSearchMatches.length;
    this.emitArchiveSearchChange();
    await this.updateComplete;
    this.scrollActiveArchiveMatch(mark, run);
    return true;
  }

  /** Clears the search query and matches and emits the search-change event. */
  override clearSearch(): void {
    this.archiveSearchQuery = '';
    this.archiveSearchMatches = [];
    this.archiveSearchMatchCountExact = true;
    this.archiveSearchActiveIndex = -1;
    this.emitArchiveSearchChange();
  }

  @state() private fetchState: ArchiveState = { kind: 'idle' };
  /** Indexes into the loaded entries, so the active row needs no per-render lookup. */
  @state() private archiveSearchMatches: number[] = [];
  @state() private archiveSearchActiveIndex = -1;
  private archiveSearchMatchCountExact = true;
  private readonly sourceHost = new ViewerSourceHostController<string>(this, {
    localize: this.localize.bind(this),
    currentSource: () => this.src,
    load: (response, token) => this.readDocument(response, token),
    onError: ({ failure, message }) => {
      this.fetchState = { kind: 'error', message };
      this.emit('lr-render-error', { error: failure });
    },
    onDetached: () => this.releaseDetachedArchive(),
  });
  private archiveSearchQuery = '';
  private archiveSearchRun = 0;
  private lastSearchLocale = '';
  private pendingSearchResetEvent = false;
  private styledVirtualListRoot: ShadowRoot | null = null;
  private archiveNestedUpdatePending = false;
  private boundArchiveTextRoot: Element | null = null;
  private fragmentIndex: Map<string, number> | null = null;
  private rowRenderLocale = '';
  private rowRenderStrings?: LyraLocaleStrings;
  private rowCatalogVersion?: string;
  private cachedFileLabel?: string;
  private cachedFolderLabel?: string;
  private rowRenderItem: (item: unknown, index: number) => TemplateResult = (item, index) => this.renderEntry(item, index);
  // A ZIP central directory may legally repeat a filename across two distinct entries (the
  // component's own zip-resource-guard.ts performs no name-uniqueness check). The bare name alone
  // is therefore not a safe <lr-virtual-list> row identity: two rows sharing one `keyFunction`
  // result would collapse to the same `activeItemId`/`aria-current` target. Appending the row's
  // own array index -- delimited by U+0000, which zip-resource-guard.ts already rejects from
  // every loaded entry name, so it can never appear inside `name` itself -- makes the key
  // occurrence-safe without touching the public fragment-anchor id syntax, which still addresses
  // entries by bare path alone (see applyAnchor()'s class-level JSDoc note on duplicate names).
  private readonly archiveEntryKey = (item: unknown, index: number): string => (
    `${(item as ArchiveEntry).name}\u0000${index}`
  );

  protected override willUpdate(changed: PropertyValues): void {
    // Replacing or clearing an archive retires navigation aimed at it. This runs before the
    // inherited hook applies a declarative anchor assigned in the same update, which must survive.
    if (changed.has('src') && changed.get('src')) this.cancelFormerAnchor();
    super.willUpdate(changed);
    if (changed.has('src')) {
      this.pendingSearchResetEvent ||= this.archiveSearchQuery !== ''
        || this.archiveSearchMatches.length > 0
        || !this.archiveSearchMatchCountExact
        || this.archiveSearchActiveIndex !== -1;
      this.archiveSearchQuery = '';
      this.archiveSearchMatches = [];
      this.archiveSearchMatchCountExact = true;
      this.archiveSearchActiveIndex = -1;
      this.fragmentIndex = null;
      this.fetchState = this.src ? { kind: 'loading' } : { kind: 'idle' };
    } else if (changed.has('maxBytes') && this.src) {
      // The matches describe the listing that is being replaced. The query is kept and runs again
      // once the reload succeeds.
      if (this.archiveSearchMatches.length > 0) {
        this.pendingSearchResetEvent = true;
        this.archiveSearchMatches = [];
        this.archiveSearchMatchCountExact = true;
        this.archiveSearchActiveIndex = -1;
      }
      this.fragmentIndex = null;
      this.fetchState = { kind: 'loading' };
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.sourceHost.announceLoad(this.fetchState);
    this.syncArchiveNestedRoot();
    this.boundArchiveTextRoot = this.isConnected ? this.textContentRoot() : null;
    if (changed.has('src') || (changed.has('maxBytes') && this.src)) {
      // Retire the previous source now, so its late result cannot commit or emit before the
      // successor starts once the update settles.
      this.sourceHost.cancel();
      this.scheduleAfterUpdate(() => { void this.load(); });
    }
    if (this.pendingSearchResetEvent) {
      this.pendingSearchResetEvent = false;
      this.emitArchiveSearchChange();
    }
    const locale = this.effectiveLocale;
    if (locale !== this.lastSearchLocale) {
      const shouldRecompute = this.archiveSearchQuery !== '';
      this.lastSearchLocale = locale;
      if (shouldRecompute) {
        this.scheduleAfterUpdate(() => {
          void this.search(this.archiveSearchQuery);
        }, 'search');
      }
    }
    if (this.isConnected && changed.has('fetchState') && this.fetchState.kind === 'loaded') this.emit('lr-load', null);
  }

  private releaseDetachedArchive(): void {
    this.sourceHost.cancel();
    this.fragmentIndex = null;
    this.styledVirtualListRoot = null;
    this.boundArchiveTextRoot = null;
    this.archiveSearchMatches = [];
    this.archiveSearchActiveIndex = -1;
    this.fetchState = { kind: 'idle' };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const moved = this.sourceHost.connect();
    if (this.hasUpdated && this.src && (!moved || this.fetchState.kind === 'loading')) this.scheduleAfterUpdate(() => { void this.load(); });
  }

  override disconnectedCallback(): void {
    this.sourceHost.disconnect();
    super.disconnectedCallback();
    this.sourceHost.scheduleDetach();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sourceHost.adopted(); // a move into another document reloads there
  }

  /** The rows' real DOM lives inside the embedded virtual list, not the archive viewer's own body. */
  protected override textContentRoot(): Element | null {
    return this.archiveVirtualList()?.shadowRoot?.querySelector('[part="spacer"]') ?? null;
  }

  /** Quotes, highlights and selections address entry paths only: the decorative icon and the
   *  visually hidden kind and size text are not part of the quotable text. */
  protected override buildTextScope(root: Element): TextQuoteScope {
    return scopeFromElement(root, undefined, (element) => {
      const part = element.getAttribute('part');
      return part === 'entry-icon' || part === 'entry-kind' || part === 'entry-size';
    });
  }

  /** Resolves a `fragment` anchor's `id` against the exact ZIP entry path (see the class-level
   *  JSDoc) via `Array.prototype.findIndex`, so a duplicate-named entry's `id` always resolves to
   *  its first central-directory occurrence -- the same first-occurrence precedent as
   *  `document.getElementById()`/`:target` for a duplicated DOM `id`. A `text-quote` anchor is
   *  unaffected: it resolves by quote content, not by name, so it can reach any occurrence whose
   *  rendered text actually contains the quote. */
  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    if (this.fetchState.kind !== 'loaded') return false;
    // Captured before any await so the post-wait checks below can tell a completed jump apart from
    // one whose archive was replaced underneath it by a concurrent `src` reassignment.
    const loadGeneration = this.sourceHost.generation;
    const jumpGeneration = this.anchorGeneration;
    let index = -1;
    let resolvedName: string | undefined;
    let textAnchor = anchor;
    if (anchor.kind === 'fragment') {
      if (!this.fragmentIndex) {
        const lookup = new Map<string, number>();
        const entries = this.fetchState.entries;
        for (let entryIndex = 0; entryIndex < entries.length; entryIndex++) {
          const entryName = entries[entryIndex]!.name;
          if (!lookup.has(entryName)) lookup.set(entryName, entryIndex);
        }
        this.fragmentIndex = lookup;
      }
      index = this.fragmentIndex.get(anchor.id) ?? -1;
      resolvedName = this.fetchState.entries[index]?.name;
    } else if (anchor.kind === 'text-quote') {
      const snapshot = snapshotQuoteAnchor(anchor);
      if (!snapshot) return false;
      textAnchor = snapshot;
      const locale = this.effectiveLocale;
      const quote = normalizeQuoteText(snapshot.quote);
      if (!quote) return false;
      const foldedQuote = caseFold(quote, locale);
      const asciiSafeLocale = isAsciiFoldSafeLocale(locale);
      const probe = this.ownerDocument.createElement('span');
      const probeText = this.ownerDocument.createTextNode('');
      probe.append(probeText);
      const workBudget: TextQuoteWorkBudget = {
        remainingCodeUnits: TEXT_QUOTE_LIMITS.maxSearchWorkCodeUnits,
      };
      // The quote is folded once above. Only an entry whose name holds it pays for a full probe,
      // which normalizes the anchor's own fields again.
      const anchorCost = snapshot.quote.length + (snapshot.prefix?.length ?? 0) + (snapshot.suffix?.length ?? 0);
      for (let candidateIndex = 0; candidateIndex < this.fetchState.entries.length; candidateIndex++) {
        const entry = this.fetchState.entries[candidateIndex]!;
        const nameCost = Math.max(1, entry.name.length);
        if (nameCost > workBudget.remainingCodeUnits) break;
        workBudget.remainingCodeUnits -= nameCost;
        const name = normalizeQuoteText(entry.name);
        if (!name.includes(quote)) {
          const ascii = asciiSafeLocale ? classifyAscii(name) : -1;
          const foldedName = ascii === 0 ? name : ascii === 1 ? name.toLowerCase() : caseFold(name, locale);
          if (!foldedName.includes(foldedQuote)) continue;
        }
        if (anchorCost > workBudget.remainingCodeUnits) break;
        workBudget.remainingCodeUnits -= anchorCost;
        probeText.data = entry.name;
        const match = createTextQuoteIndex(scopeFromElement(probe), locale)
          .resolve(snapshot, workBudget);
        if (match) {
          index = candidateIndex;
          break;
        }
      }
    }
    if (index < 0) return false;
    const list = this.archiveVirtualList();
    if (!list || !this.claimForAnchor(jumpGeneration)) return false;
    list.scrollToIndex(index, { align: 'auto', behavior: 'auto' });
    if (!await this.waitForArchiveRow(list, index)) return false;
    this.requestUpdate();
    await this.updateComplete;
    // A `src` reassignment landing inside either wait above (a citation/file-tab click on top of a
    // still-resolving jump) reruns load(), replacing `fetchState.entries` -- so the index and name
    // resolved from the previous archive address nothing in the one now rendered. Reporting
    // success here would stop the shared retry loop and fire `lr-anchor-result: { found: true }`
    // for a row that was never located, let alone scrolled to.
    if (loadGeneration !== this.sourceHost.generation || this.fetchState.kind !== 'loaded') return false;
    if (!this.claimForAnchor(jumpGeneration)) return false;
    if (anchor.kind === 'fragment') {
      // Resolved entirely here rather than delegating to the shared base's own fragment handling:
      // that generic path finds its target by DOM `id === anchor.id`, and `anchor.id` is this
      // same attacker-controlled entry.name -- entry rows deliberately carry no `id` attribute
      // (DOM-clobbering hazard; see renderEntry's own comment), so match the already
      // data-resolved entry by its rendered text content instead, scoped to the row this method
      // already confirmed is mounted.
      const root = this.textContentRoot();
      const name = root?.querySelector<HTMLElement>(`[data-row-index="${index}"] [part~="entry-name"]`);
      const target = name?.textContent === resolvedName ? name : null;
      // The optional call is a silent no-op when nothing matched, so the found-state of this query
      // -- not an unconditional `true` -- is this branch's real result.
      if (target) revealInOwnScroller(target, 'nearest', motionScrollBehavior(this, 'auto'));
      return target != null;
    }
    const applyTextAnchor = (
      ArchiveTextViewerTargetBase.prototype as unknown as {
        applyAnchor(target: LyraAnchor): Promise<boolean>;
      }
    ).applyAnchor;
    return applyTextAnchor.call(this, textAnchor);
  }

  /** A quote emitted from selection is scoped to one entry path; a cross-row selection is not a
   * stable archive anchor because either endpoint may be unmounted by virtualization. */
  protected override computeSelectionAnchor(range: Range): LyraAnchor | null {
    const entryName = (node: Node): Element | null => {
      const elementNode = Node.ELEMENT_NODE;
      const element = node.nodeType === elementNode ? node as Element : node.parentElement;
      return element?.closest('[part~="entry-name"]') ?? null;
    };
    const start = entryName(range.startContainer);
    const end = entryName(range.endContainer);
    if (!start || start !== end) return null;
    return buildQuoteAnchor(range, scopeFromElement(start));
  }

  private load(): Promise<void> {
    this.fetchState = this.src ? { kind: 'loading' } : { kind: 'idle' };
    return this.sourceHost.begin(this.src);
  }

  private async readDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    const buffer = await this.sourceHost.readArrayBuffer(response, resolveMaxResourceBytes(this.maxBytes));
    if (this.sourceHost.isStale(token)) return;
    const metadata = assertZipArchiveMetadataWithinLimits(buffer, {
      description: 'ZIP',
      maxEntries: MAX_ARCHIVE_ENTRIES,
      maxUncompressedBytes: MAX_ARCHIVE_UNCOMPRESSED_BYTES,
      signal: token.signal,
      // Only names and sizes are listed and no entry reaches a peer, so a signed archive's
      // signing block before the central directory is accepted.
      permissiveLayout: true,
    });
    const entries = metadata!.entries.map(({ name, dir, uncompressedBytes }) => ({
      name,
      dir,
      size: uncompressedBytes,
    }));
    this.fragmentIndex = null;
    this.fetchState = { kind: 'loaded', entries };
    if (this.archiveSearchQuery) this.recomputeArchiveSearch();
  }

  private renderEntry = (item: unknown, index: number): TemplateResult => {
    const entry = item as ArchiveEntry;
    // The list shrinks to its content, so the last row sits on the frame's own bottom border; its
    // divider would double that edge.
    const last = this.fetchState.kind === 'loaded' && index === this.fetchState.entries.length - 1;
    const kind = entry.dir
      ? (this.cachedFolderLabel ??= this.localize('archiveViewerFolder'))
      : (this.cachedFileLabel ??= this.localize('archiveViewerFile'));
    // entry.name is an attacker-controlled ZIP central-directory filename -- never bind it as a
    // DOM id (the canonical DOM-clobbering primitive). applyAnchor() resolves a fragment anchor
    // by matching entry.name against the loaded DATA and then, for the exact scroll target,
    // against rendered text content -- never against a DOM id -- so no id was ever needed here.
    return html`<div part="entry" data-dir=${entry.dir ? 'true' : 'false'} style=${styleMap(last ? LAST_ENTRY_STYLE : EMPTY_STYLE)}><span part="entry-icon">${entry.dir ? folderIcon() : fileIcon()}</span><span part="entry-kind">${kind}</span><span part=${entry.dir ? 'entry-name entry-name-dir' : 'entry-name'} dir="auto" title=${entry.name}>${entry.name}</span>${entry.dir ? nothing : html`<span part="entry-size" dir="auto">${formatFileSize(entry.size, this.rowRenderLocale)}</span>`}</div>`;
  };

  /** Windowing events only need a host update until the nested list's text root and highlight
   *  stylesheet are bound; later row changes reach the text root's own content observer. */
  private stopVirtualListEvent(event: Event): void {
    event.stopPropagation();
    const list = this.archiveVirtualList();
    if (this.archiveNestedUpdatePending || (list?.shadowRoot === this.styledVirtualListRoot && this.textContentRoot() === this.boundArchiveTextRoot)) return;
    this.archiveNestedUpdatePending = true;
    queueMicrotask(() => {
      this.archiveNestedUpdatePending = false;
      if (this.isConnected) this.requestUpdate();
    });
  }

  private archiveVirtualList(): LyraVirtualList | null {
    return this.renderRoot.querySelector(tag('virtual-list')) as LyraVirtualList | null;
  }

  private async waitForArchiveRow(list: LyraVirtualList, index: number): Promise<boolean> {
    const view = this.ownerDocument.defaultView;
    for (let attempt = 0; attempt < 5; attempt++) {
      await list.updateComplete;
      if (list.shadowRoot?.querySelector(`[data-row-index="${index}"]`)) return true;
      if (!view) return false;
      if (this.ownerDocument.hidden || typeof view.requestAnimationFrame !== 'function') {
        await new Promise<void>((resolve) => view.setTimeout(() => resolve(), 0));
      } else {
        await new Promise<void>((resolve) => view.requestAnimationFrame(() => resolve()));
      }
    }
    return false;
  }

  /** Keeps nested-list highlight styling in sync with the text content root. */
  private syncArchiveNestedRoot(): void {
    const listRoot = this.archiveVirtualList()?.shadowRoot ?? null;
    if (listRoot === this.styledVirtualListRoot) return;
    if (listRoot) {
      // A constructed sheet, shared per document and adopted once per root, rather than a
      // `<style>` element: a style-src CSP without 'unsafe-inline' refuses the element.
      adoptStyles(listRoot, virtualListHighlightStyles.cssText);
    }
    // Also `null`: a removed list would keep its entries reachable.
    this.styledVirtualListRoot = listRoot;
  }

  private recomputeArchiveSearch(): void {
    const entries = this.fetchState.kind === 'loaded' ? this.fetchState.entries : [];
    const locale = this.effectiveLocale;
    const boundedQuery = boundedViewerSearchQuery(this.archiveSearchQuery, locale);
    const query = boundedQuery.needle;
    const matches: number[] = [];
    const budget = new ViewerSearchWorkBudget();
    if (boundedQuery.accepted && query) {
      const asciiSafeLocale = isAsciiFoldSafeLocale(locale);
      const queryIsAscii = classifyAscii(query) >= 0;
      for (let index = 0; index < entries.length; index++) {
        const name = entries[index]!.name;
        if (asciiSafeLocale && name.length > 0 && budget.remainingWork >= name.length * 2) {
          const ascii = classifyAscii(name);
          if (ascii >= 0) {
            budget.consume(name);
            budget.consume(name);
            if (queryIsAscii && (ascii === 0 ? name : name.toLowerCase()).includes(query)) {
              matches.push(index);
            }
            continue;
          }
        }
        if (budget.includes(name, query, locale)) matches.push(index);
        if (!budget.complete) break;
      }
    }
    this.archiveSearchMatches = matches;
    this.archiveSearchMatchCountExact = boundedQuery.accepted && budget.complete;
    this.archiveSearchActiveIndex = this.archiveSearchMatches.length > 0 ? 0 : -1;
    this.emitArchiveSearchChange();
  }

  private emitArchiveSearchChange(): void {
    this.emit('lr-search-change', {
      query: this.archiveSearchQuery,
      matchCount: this.archiveSearchMatches.length,
      matchCountExact: this.archiveSearchMatchCountExact,
      activeIndex: this.archiveSearchActiveIndex,
    });
  }

  private scrollActiveArchiveMatch(mark: number, run: number): void {
    // The newest search or step scrolls to the active match; `mark` ranks it among the jumps.
    if (this.fetchState.kind !== 'loaded' || run !== this.archiveSearchRun) return;
    const index = this.archiveSearchMatches[this.archiveSearchActiveIndex];
    if (index === undefined || !this.claimFromAnchors(mark)) return;
    this.archiveVirtualList()?.scrollToIndex(index, { behavior: 'auto' });
  }

  /** The active search match's row identity, keyed the same occurrence-safe way as
   *  `archiveEntryKey` so it addresses the true active occurrence -- not a duplicate-named
   *  entry's first occurrence -- for `<lr-virtual-list>`'s `activeItemId`/`aria-current`. */
  private activeArchiveMatchKey(entries: readonly ArchiveEntry[]): string {
    const index = this.archiveSearchMatches[this.archiveSearchActiveIndex];
    if (index === undefined) return '';
    const match = entries[index];
    return match ? this.archiveEntryKey(match, index) : '';
  }

  private renderBody(): TemplateResult {
    switch (this.fetchState.kind) {
      // Rows read strings and locale while the entries array is unchanged; rotate renderItem only
      // when those resolved inputs actually change so search stepping does not re-render rows.
      case 'loaded': {
        if (!this.fetchState.entries.length) {
          return html`<p class="empty-note">${this.localize('archiveViewerEmpty')}</p>`;
        }
        const locale = this.effectiveLocale;
        const catalogVersion = lyraLocaleCatalogVersion(this.renderMessageLocale);
        if (locale !== this.rowRenderLocale || this.strings !== this.rowRenderStrings || catalogVersion !== this.rowCatalogVersion) {
          this.rowRenderLocale = locale;
          this.rowRenderStrings = this.strings;
          this.rowCatalogVersion = catalogVersion;
          this.cachedFileLabel = undefined;
          this.cachedFolderLabel = undefined;
          this.rowRenderItem = (item: unknown, index: number) => this.renderEntry(item, index);
        }
        return html`<lr-virtual-list exportparts="entry:entry, entry-icon:entry-icon, entry-kind:entry-kind, entry-name:entry-name, entry-name-dir:entry-name-dir, entry-size:entry-size, highlight:highlight" .items=${this.fetchState.entries} .renderItem=${this.rowRenderItem} .keyFunction=${this.archiveEntryKey} .activeItemId=${this.activeArchiveMatchKey(this.fetchState.entries)} @lr-visible-range-change=${this.stopVirtualListEvent} @lr-virtual-scroll=${this.stopVirtualListEvent}></lr-virtual-list>`;
      }
      case 'loading': return renderViewerLoading(this.localize('loadingDocument'));
      case 'error': return html`<div part="error">${this.fetchState.message()}</div>`;
      case 'idle': default: return html`<p class="empty-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeDocument') })}</p>`;
    }
  }

  override render(): TemplateResult {
    // `name` names the shadow listing region. A non-empty host label owns the overall semantics
    // itself, so the host takes the region role; with neither source there is nothing meaningful to
    // announce, so no region is added.
    const label = viewerSemanticLabel(this, normalizeLabel(this.name) ?? null);
    const role = viewerSemanticRole(this, label !== null || viewerHostOwnsName(this) ? 'region' : null);
    const maxHeight = sanitizeCssLength(this.maxHeight);
    return html`<div part="base" role=${role ?? nothing} aria-label=${label ?? nothing} aria-busy=${this.fetchState.kind === 'loading' ? 'true' : 'false'} style=${styleMap(maxHeight ? { '--lr-archive-viewer-max-height': maxHeight } : EMPTY_STYLE)}><div part="body">${this.renderBody()}</div>${this.renderAnchorLiveRegion()}</div>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-archive-viewer': LyraArchiveViewer; } }
